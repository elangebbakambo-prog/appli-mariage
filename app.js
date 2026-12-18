// Appli du mariage : chacun ouvre SON lien (…/?code=XXXX) et voit son programme et ses tâches.
// Les données viennent de Supabase (fonctions mon_espace et cocher, voir supabase/schema.sql),
// ou de demo.js tant que Supabase n'est pas branché.

const CFG = window.MARIAGE || {};
const DEMO_MODE = !CFG.supabaseUrl || !!window.DEMO_URL;
const avecDemo = q => (window.DEMO_URL ? q + "&demo=1" : q);   // garder ?demo=1 dans l'adresse
const app = document.getElementById("app");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hhmm = t => (t ? String(t).slice(0, 5).replace(":", "h") : "");
const maps = q => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);

// ---------- Le code perso : dans l'adresse, sinon mémorisé sur le téléphone ----------
const params = new URLSearchParams(location.search);
let code = params.get("code") || "";
try {
  if (code) STOCKAGE.setItem("mariage-code", code);
  else code = STOCKAGE.getItem("mariage-code") || "";
} catch (e) {}
if (code && !params.get("code")) history.replaceState(null, "", avecDemo("?code=" + encodeURIComponent(code)));
// Invité (QR code) : le code invités reste aussi dans l'adresse, pour l'icône de l'écran d'accueil
if (!code && LIVE.invite && !params.get("invite")) history.replaceState(null, "", avecDemo("?invite=" + encodeURIComponent(LIVE.invite)));
// Un invité n'a pas de lien perso : il ne voit que le live
const modeInvite = () => !code && !!LIVE.invite;

let data = null;         // ce que mon_espace renvoie
let onglet = "programme";
let erreur = "";

// ---------- Accès aux données ----------
// Réseau faible : au bout de 20 s on abandonne (sinon l'appli attend sans fin), et la copie du téléphone prend le relais
async function rpc(nom, corps) {
  const stop = typeof AbortController !== "undefined" ? new AbortController() : null;
  const minuteur = stop ? setTimeout(() => stop.abort(), 20000) : null;
  try {
    const r = await fetch(CFG.supabaseUrl + "/rest/v1/rpc/" + nom, {
      method: "POST",
      headers: { apikey: CFG.supabaseKey, "Content-Type": "application/json" },
      body: JSON.stringify(corps),
      cache: "no-store",
      signal: stop ? stop.signal : undefined
    });
    if (!r.ok) throw new Error("Supabase " + r.status + " " + (await r.text().catch(() => "")).slice(0, 300));
    return r.json();
  } finally { if (minuteur) clearTimeout(minuteur); }
}

// Même règle que la fonction SQL concerne()
const concerne = (pour, role, prenom, groupes) =>
  !pour || !pour.length || pour.some(r => [role.toLowerCase(), prenom.toLowerCase(), "tous", ...(groupes || []).map(g => g.toLowerCase())]
    .includes(r.trim().toLowerCase()));

function demoEspace(c) {
  const D = window.DEMO;
  const m = D.personnes.find(p => p.code === c);
  if (!m) return null;
  let coches = {};
  try { coches = JSON.parse(STOCKAGE.getItem("mariage-demo-coches") || "{}"); } catch (e) {}
  const pourQui = (t, q) => t.prenom ? t.prenom === q.prenom : t.role ? t.role.toLowerCase() === q.role.toLowerCase()
    : (t.pour || []).length > 0 && concerne(t.pour, q.role, q.prenom, q.groupes || []);
  const mien = t => m.admin || pourQui(t, m);
  const qui = t => D.personnes.filter(q => pourQui(t, q)).map(q => q.prenom).sort();
  return {
    moi: { prenom: m.prenom, role: m.role, admin: m.admin, photo: m.photo || null, groupes: m.groupes || [] },
    ma_table: m.nom_plan ? (() => { const p = (D.plan || []).find(x => x.nom === m.nom_plan); return p ? { nom: p.nom, detail: demoDetail(p.table) } : null; })() : null,
    moments: D.moments.filter(x => m.admin || concerne(x.pour, m.role, m.prenom, m.groupes))
      .map(x => (x.pour || []).length ? Object.assign({}, x, { qui: D.personnes.filter(q => concerne(x.pour, q.role, q.prenom, q.groupes || [])).map(q => q.prenom).sort() }) : x),
    taches: D.taches.filter(mien).map(t => Object.assign({ pour: t.prenom || t.role, fait: false }, t, { qui: qui(t) }, coches[t.id] || {})),
    fiches: (D.fiches || []).filter(f => m.admin || f.public || (f.pour.length && concerne(f.pour, m.role, m.prenom))),
    contacts: (D.contacts || []).filter(x => m.admin || concerne(x.pour, m.role, m.prenom, m.groupes)),
    equipe: m.admin ? D.personnes.map((p, i) => Object.assign({ notif: i % 2 === 0 }, p)) : null,
    annuaire: D.personnes.filter(p => p !== m).map(p => ({ prenom: p.prenom, role: p.role, photo: p.photo || null, groupes: p.groupes || [] })),
    invite: "invites"
  };
}

// Dernières données reçues, gardées sur le téléphone : l'appli marche même sans réseau
const CLE_COPIE = () => "mariage-copie-" + code;
function lireCopie() { try { return JSON.parse(STOCKAGE.getItem(CLE_COPIE()) || "null"); } catch (e) { return null; } }
function garderCopie() { try { STOCKAGE.setItem(CLE_COPIE(), JSON.stringify(data)); } catch (e) {} }
let horsLigne = false;

async function charger() {
  if (modeInvite()) { dessiner(); chargerInfos(); return chargerLive(); }
  if (!code) { data = null; return dessiner(); }
  if (!data) { data = lireCopie(); if (data) dessiner(); }
  try {
    await viderAttente();   // d'abord ce qui a été fait sans réseau, pour ne pas l'écraser
    const frais = DEMO_MODE ? demoEspace(code) : await rpc("mon_espace", { p_code: code });
    data = frais; horsLigne = false;
    erreur = data ? "" : "inconnu";
    if (data) garderCopie();
    if (data && data.invite) LIVE.invite = data.invite;
    if (data) { verifierWizz(); chargerInfos(true); }
  } catch (e) {
    horsLigne = !!data;
    erreur = data ? "" : "reseau";   // si on avait déjà des données, on les garde
  }
  dessiner();
}

async function cocher(id, fait) {
  const t = data.taches.find(x => x.id === id);
  if (!t) return;
  t.fait = fait; t.fait_par = fait ? data.moi.prenom : null; t.fait_le = fait ? new Date().toISOString() : null;
  dessiner();
  garderCopie();
  if (DEMO_MODE) {
    let c = {};
    try { c = JSON.parse(STOCKAGE.getItem("mariage-demo-coches") || "{}"); } catch (e) {}
    c[id] = { fait, fait_par: t.fait_par, fait_le: t.fait_le };
    try { STOCKAGE.setItem("mariage-demo-coches", JSON.stringify(c)); } catch (e) {}
    return;
  }
  try {
    const x = await rpcOuAttente("cocher", { p_code: code, p_tache: id, p_fait: fait }, "cocher-" + id);
    if (x.attente) { dessiner(); return alerte("📶 Pas de réseau : c'est gardé, ça s'enregistrera tout seul dès que ça capte."); }
    if (!x.r) throw new Error("refusé");
  } catch (e) {
    t.fait = !fait; garderCopie(); dessiner();
    alerte("Pas enregistré, réessaie.");
  }
}

// ---------- Le temps : compte à rebours, et « maintenant » le jour J ----------
function jourJ() {
  const auj = new Date(); auj.setHours(0, 0, 0, 0);
  const j = new Date(CFG.date + "T00:00:00");
  return Math.round((j - auj) / 86400000);   // 0 = aujourd'hui
}
// ---------- Affichage ----------
function entete() {
  const j = jourJ();
  const quand = j > 1 ? `J-${j}` : j === 1 ? "C'est demain !" : j === 0 ? "C'est aujourd'hui ✨" : "";
  let date = "";
  try { date = new Date(CFG.date + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }); } catch (e) {}
  return `<header class="hero">
    <p class="eyebrow">Le mariage de</p>
    <h1>${esc(CFG.maries)}</h1>
    <p class="date">${esc(date)}${quand ? ` · <b>${quand}</b>` : ""}</p>
    ${DEMO_MODE ? `<p class="demo">Mode démo : les données sont des exemples.</p>` : ""}
  </header>`;
}

function ecranCode() {
  const msg = erreur === "inconnu" ? `<p class="err">Ce lien n'est pas reconnu. Vérifie que tu as bien ouvert le lien reçu en entier.</p>`
    : erreur === "reseau" ? `<p class="err">Impossible de charger : vérifie ta connexion.</p>` : "";
  return `${entete()}
  <section class="carte">
    <h2>Bienvenue 👋</h2>
    <p>Ouvre le lien perso que tu as reçu par message : il t'amène directement à ton programme.</p>
    ${msg}
    <form id="formCode" class="ligne">
      <input id="champCode" placeholder="Ou colle ton code ici" autocomplete="off" autocapitalize="off" required>
      <button class="btn plein" type="submit">Entrer</button>
    </form>
    ${DEMO_MODE ? `<p class="petit">Démo : essaie <a href="${avecDemo("?code=mariee")}">la mariée</a>, <a href="${avecDemo("?code=temoin")}">un témoin</a> ou <a href="${avecDemo("?code=dj")}">le DJ</a>.</p>` : ""}
  </section>`;
}

function vueProgramme() { return carteMaTable() + frise(data.moments, data.moi.admin); }

function ligneTache(t, badge) {
  const qui = t.fait && t.fait_par ? ` · fait par ${esc(t.fait_par)}` : "";
  return `<li class="tache ${t.fait ? "faite" : ""}">
    <label>
      <input type="checkbox" data-tache="${t.id}" ${t.fait ? "checked" : ""}>
      <span class="case" aria-hidden="true"></span>
      <span class="txt">
        ${badge && !t.fait ? `<em class="badge-t ${badge.cls}">${esc(badge.txt)}</em>` : ""}<b>${esc(t.titre)}</b>
        ${t.details ? `<small>${esc(t.details)}</small>` : ""}
        <small class="meta">${t.heure ? "🕒 " + hhmm(t.heure) : ""}${data.moi.admin && t.pour ? (t.heure ? " · " : "") + esc([].concat(t.pour).join(", ")) : ""}${qui}</small>
      </span>
    </label>
    ${avecQui(t.qui)}
  </li>`;
}

function vueTaches() {
  const T = data.taches.filter(t => t.section !== SECTION_PHOTOS);   // les photos de groupe ont leur check-list
  if (!T.length) return lienChecklistPhotos() + `<p class="vide">Rien à faire pour toi pour l'instant. Profite ! 🥂</p>`;
  const reste = T.filter(t => !t.fait).length;
  // Par section (« Vendredi · Salle principale »…), dans l'ordre d'arrivée ; sinon « Avant le jour J » / « Le jour J »
  const groupes = new Map();
  for (const t of T) {
    const g = t.section || (t.heure ? "Le jour J" : "Avant le jour J");
    if (!groupes.has(g)) groupes.set(g, []);
    groupes.get(g).push(t);
  }
  const parHeure = L => L.slice().sort((a, b) => (a.heure ? 1 : 0) - (b.heure ? 1 : 0) || String(a.heure || "").localeCompare(String(b.heure || "")));
  const vue = STOCKAGE.getItem("mariage-vue-taches") || "heure";
  const bascule = `<div class="bascule" role="group" aria-label="Ranger les tâches">
      <button type="button" data-vue-taches="heure" aria-pressed="${vue === "heure"}">🕒 Dans l'ordre</button>
      <button type="button" data-vue-taches="lieu" aria-pressed="${vue === "lieu"}">📍 Par lieu</button></div>`;
  const entete = `${lienChecklistPhotos()}${bascule}<p class="resume">${reste ? `<b>${reste}</b> à faire sur ${T.length}` : "Tout est fait 🎉"}</p>`;
  if (vue === "heure") return entete + tachesDansLOrdre(T);
  return `${entete}
    ${[...groupes].map(([g, L]) => {
      const faites = L.filter(t => t.fait).length;
      return `<h3 class="sous">${esc(g)} <small>${faites}/${L.length}</small></h3><ul class="taches">${parHeure(L).map(ligneTache).join("")}</ul>`;
    }).join("")}`;
}

function vueEquipe() {
  const base = location.origin + location.pathname;
  const sans = data.equipe.filter(p => p.notif === false);
  const avec = data.equipe.filter(p => p.notif === true).length;
  return `<p class="petit">Chaque personne a son lien : envoie-le-lui, elle ne verra que ce qui la concerne.
    Ne partage pas les liens admin (ils voient et cochent tout).</p>
  ${sans.length + avec ? `<section class="carte notifs-equipe"><p><b>🔔 ${avec} / ${sans.length + avec}</b> ont activé les notifications (wizz et rappels).</p>
    ${sans.length ? `<p class="petit">🔕 Pas encore : ${esc(sans.map(p => p.prenom).join(", "))}. Relance-les avec le bouton « Relancer » à côté de leur nom.</p>` : `<p class="petit">Tout le monde est prêt ✅</p>`}</section>` : ""}
  <ul class="equipe">${data.equipe.map(p => {
    const lien = base + "?code=" + encodeURIComponent(p.code);
    // Ses tâches perso (ou de son rôle) ; les tâches de groupe (Team, Photo…) ne comptent pas ici
    const pourTxt = t => (Array.isArray(t.pour) ? t.pour.join(", ") : String(t.pour || "")).toLowerCase();
    const sesTaches = data.taches.filter(t => pourTxt(t) === p.prenom.toLowerCase() || pourTxt(t) === p.role.toLowerCase());
    const faites = sesTaches.filter(t => t.fait).length;
    const msg = `Salut ${p.prenom} ! Voici ton lien pour le mariage de ${CFG.maries} : ton programme et tes tâches sont dedans 👉 ${lien}`;
    const tel = (p.tel || "").replace(/[^\d]/g, "").replace(/^0/, "33");
    return `<li class="perso">
      <div class="qui">${avatar(p, 40, data.moi.admin ? `data-photo="${esc(p.prenom)}"` : "")}<b>${esc(p.prenom)}</b>${p.notif === true ? ` <span class="notif-ok" title="Notifications activées" aria-label="Notifications activées">🔔</span>` : p.notif === false ? ` <span class="notif-non" title="Notifications pas activées" aria-label="Notifications pas activées">🔕</span>` : ""} <span class="pastille ${p.admin ? "or" : ""}">${esc(p.role)}${p.admin ? " · admin" : ""}</span></div>
      ${sesTaches.length ? `<div class="barre" title="${faites} sur ${sesTaches.length}"><i style="width:${Math.round(100 * faites / sesTaches.length)}%"></i></div>
        <small>${faites} / ${sesTaches.length} tâches faites</small>` : `<small>Aucune tâche</small>`}
      <div class="actions">
        <button class="btn" type="button" data-qr-lien="${esc(lien)}" data-qr-nom="${esc(p.prenom)}">QR code</button>
        <button class="btn" type="button" data-copier="${esc(lien)}">Copier le lien</button>
        <a class="btn" href="https://wa.me/${tel}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">WhatsApp</a>
        ${p.notif === false ? `<a class="btn relance" href="https://wa.me/${tel}?text=${encodeURIComponent(`Salut ${p.prenom} ! Pense à activer les notifications dans l'appli du mariage : ouvre-la avec ton lien 👉 ${lien} puis appuie sur « 🔔 Activer ». Sinon tu ne recevras ni les wizz ni les rappels 😉`)}" target="_blank" rel="noopener">🔔 Relancer</a>` : ""}
      </div>
    </li>`;
  }).join("")}</ul>`;
}

// ---------- Installer l'appli sur l'écran d'accueil ----------
const installee = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const iphone = /iphone|ipad|ipod/i.test(navigator.userAgent);
let invite = null;   // Android : la proposition d'installation de Chrome
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); invite = e; dessiner(); });
function bandeauInstall() {
  let ferme = false;
  try { ferme = STOCKAGE.getItem("mariage-install-ferme") === "1"; } catch (e) {}
  if (installee() || ferme) return "";
  const comment = invite ? `<button class="btn plein" type="button" data-installer>Installer</button>`
    : iphone ? `<small>Touche <b>Partager</b> <span aria-hidden="true">⎙</span> en bas de Safari, puis <b>Sur l'écran d'accueil</b>.</small>`
    : `<small>Dans le menu du navigateur (⋮), choisis <b>Installer l'application</b> ou <b>Ajouter à l'écran d'accueil</b>.</small>`;
  return `<section class="install">
    <img src="icon-192.png" alt="" width="44" height="44">
    <div><b>Mets l'appli sur ton écran d'accueil</b>${comment}</div>
    <button class="fermer" type="button" data-fermer-install aria-label="Fermer">×</button>
  </section>`;
}

function dessiner() {
  majBoutonMenu();
  if (cam && cam.el && !cam.el.hidden) return;   // ne pas redessiner sous la caméra
  const actif = document.activeElement;            // ni pendant qu'on tape
  if (actif && ["champTable", "champPrenom", "champCode"].includes(actif.id)) return;
  if (modeInvite()) {
    app.innerHTML = `${entete()}${bandeauInstall()}${vueInvite()}`;
    return;
  }
  if (!data) { app.innerHTML = ecranCode(); return; }
  const reste = data.taches.filter(t => !t.fait && t.section !== SECTION_PHOTOS).length;
  const onglets = [["programme", "Programme"], ["taches", data.moi.admin ? "Tâches" : "Mes tâches", reste]];
  if (data.invite) onglets.splice(1, 0, ["live", "Live"]);
  if (data.fiches && data.fiches.length) onglets.push(["fiches", "Fiches"]);
  if (data.moi.admin && data.equipe) onglets.push(["equipe", "Équipe"]);
  if (!onglets.some(o => o[0] === onglet) && !(onglet === "photos" && photosGroupe().length) && !(onglet === "contacts" && mesContacts().length) && onglet !== "calendrier") onglet = "programme";
  const vue = onglet === "calendrier" ? vueCalendrier() : onglet === "contacts" ? vueContacts() : onglet === "photos" ? vuePhotos() : onglet === "taches" ? vueTaches() : onglet === "equipe" ? carteQr() + carteEcran() + vueEquipe()
    : onglet === "live" ? carteSouvenirs() + vueLive(false) : onglet === "fiches" ? vueLivreAdmin() + vueFiches(data.fiches) + carteLivreOr() : vueProgramme();
  app.innerHTML = `${entete()}
    ${horsLigne ? `<p class="horsligne">📶 Pas de réseau : tu vois la dernière version enregistrée.${lireAttente().length ? ` ${lireAttente().length} changement${lireAttente().length > 1 ? "s" : ""} partira${lireAttente().length > 1 ? "ont" : ""} dès que ça capte.` : ""}</p>` : ""}
    ${bandeauInstall()}
    <section class="bonjour">${avatar(data.moi, 46, 'data-photo=""')}<div>Salut <b>${esc(data.moi.prenom)}</b> <span class="pastille ${data.moi.admin ? "or" : ""}">${esc(data.moi.role)}</span>
      ${data.moi.photo ? "" : `<button type="button" class="lien" data-photo="">📷 Ajoute ta photo</button>`}</div><div class="boutons-bonjour">${boutonWizz()}${boutonAnnonce()}</div></section>
    ${bandeauxAnnonces()}
    ${bandeauNotif()}
    ${carteRecherche()}
    <nav class="onglets ${onglets.length > 4 ? "serres" : ""}" role="tablist">${onglets.map(([id, nom, n]) =>
      `<button type="button" role="tab" class="onglet" data-onglet="${id}" aria-selected="${id === onglet}">${nom}${n ? ` <span class="nb">${n}</span>` : ""}</button>`).join("")}
    </nav>
    <section class="vue">${vue}</section>`;
}

function alerte(txt) {
  document.querySelectorAll(".toast").forEach(t => t.remove());   // un seul message à la fois
  const a = document.createElement("div");
  a.className = "toast"; a.textContent = txt;
  document.body.appendChild(a);
  setTimeout(() => a.remove(), 3000);
}

// ---------- Interactions ----------
app.addEventListener("click", async e => {
  const o = e.target.closest("[data-onglet]");
  if (o) { onglet = o.dataset.onglet; dessiner(); window.scrollTo({ top: 0 }); if (onglet === "live") chargerLive(); return; }
  if (e.target.closest("[data-installer]") && invite) { invite.prompt(); invite = null; return; }
  if (e.target.closest("[data-fermer-install]")) {
    try { STOCKAGE.setItem("mariage-install-ferme", "1"); } catch (err) {}
    dessiner(); return;
  }
  const c = e.target.closest("[data-copier]");
  if (c) {
    try { await navigator.clipboard.writeText(c.dataset.copier); alerte("Lien copié ✅"); }
    catch (err) { prompt("Copie ce lien :", c.dataset.copier); }
  }
});
app.addEventListener("change", e => {
  const b = e.target.closest("[data-tache]");
  if (b) cocher(Number(b.dataset.tache), b.checked);
});
app.addEventListener("submit", e => {
  if (e.target.id !== "formCode") return;
  e.preventDefault();
  const v = document.getElementById("champCode").value.trim();
  const m = v.match(/code=([^&\s]+)/);   // on accepte aussi le lien entier
  code = m ? decodeURIComponent(m[1]) : v;
  try { STOCKAGE.setItem("mariage-code", code); } catch (err) {}
  history.replaceState(null, "", avecDemo("?code=" + encodeURIComponent(code)));
  charger();
});

// Mise à jour toute seule : toutes les 30 s, et quand on revient sur l'appli
charger();
setInterval(() => { if (!document.hidden && data) charger(); }, 30000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && data) charger(); });
setInterval(() => { if (jourJ() <= 0 && ((data && onglet === "programme") || (modeInvite() && ongletInvite === "programme"))) dessiner(); }, 60000);
// Le live : les nouveaux posts toutes les 15 s (seulement les nouveautés, c'est tout petit)
setInterval(() => { if (!document.hidden && !story && (modeInvite() || (data && onglet === "live"))) chargerLive(); }, 15000);

// Mise à jour : dès qu'une nouvelle version de l'appli est installée, on recharge la page une fois (sinon l'iPhone garde l'ancienne)
const VERSION = "v38 · 18 déc.";
if ("serviceWorker" in navigator) {
  const avaitUnSW = !!navigator.serviceWorker.controller;
  let recharge = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (avaitUnSW && !recharge) { recharge = true; location.reload(); } });
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(reg => {
    reg.update().catch(() => {});
    document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
}

// « Avec qui ? » : les personnes sur la même tâche (ou le même moment), et un bouton pour toutes les wizzer
function avecQui(liste) {
  const moi = data && data.moi && data.moi.prenom;
  const L = (liste || []).filter(p => p !== moi);
  if (!L.length) return "";
  const nomsWizz = L.filter(p => (data.annuaire || []).some(a => a.prenom === p));
  const bouton = nomsWizz.length ? `<button type="button" class="btn avec-wizz" data-wizz-gens="${esc(nomsWizz.join("|"))}">⚡ Wizzer ${nomsWizz.length > 1 ? "les " + nomsWizz.length : esc(nomsWizz[0])}</button>` : "";
  if (L.length <= 3) return `<div class="avec"><span>👥 Avec ${esc(L.join(", "))}</span>${bouton}</div>`;
  return `<details class="avec"><summary>👥 Avec ${esc(L.slice(0, 2).join(", "))} et ${L.length - 2} autres</summary>
    <p>${L.map(p => `<span class="avec-nom">${esc(p)}</span>`).join("")}</p>${bouton}</details>`;
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-wizz-gens]"); if (!b) return;
  WIZZ.choix = new Set(b.dataset.wizzGens.split("|")); WIZZ.lieu = "";
  popupTable(composerWizz(), "Envoyer un wizz");
});

// ---------- Les tâches « dans l'ordre » : par jour, puis par heure ; ce qui presse en premier ----------
// Le jour vient de la section (« Vendredi · … », « Jeudi », « Dimanche », « Avant le mariage ») ; sinon c'est le jour J.
function jourTache(t) {
  const s = String(t.section || "").toLowerCase();
  const decale = n => { const d = new Date(CFG.date + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  if (s.startsWith("avant")) return "0-avant";
  if (s.startsWith("mercredi")) return decale(-3);
  if (s.startsWith("jeudi")) return decale(-2);
  if (s.startsWith("vendredi")) return decale(-1);
  if (s.startsWith("dimanche")) return decale(1);
  return CFG.date;
}
function badgeTache(t, jour) {
  if (t.fait || !t.heure || jour === "0-avant") return null;
  const quand = new Date(jour + "T" + String(t.heure).slice(0, 5) + ":00").getTime(), dt = quand - Date.now();
  if (isNaN(quand)) return null;
  if (dt < 0 && dt > -12 * 3600000) return { cls: "retard", txt: "⚠️ En retard" };
  if (dt >= 0 && dt <= 3600000) return { cls: "bientot", txt: "⏰ Dans " + Math.max(1, Math.round(dt / 60000)) + " min" };
  return null;
}
function tachesDansLOrdre(T) {
  const J = new Map();
  for (const t of T) { const j = jourTache(t); if (!J.has(j)) J.set(j, []); J.get(j).push(t); }
  const titreJour = j => j === "0-avant" ? "📝 Avant le mariage" : (j === CFG.date ? "💍 " : "") + nomJour(j);
  // « Maintenant » : les 3 prochaines tâches pas faites de la semaine (celles en retard d'abord)
  const toutes = [...J].sort((a, b) => a[0].localeCompare(b[0]))
    .flatMap(([j, L]) => L.slice().sort((a, b) => String(a.heure || "99").localeCompare(String(b.heure || "99"))).map(t => ({ t, j })));
  const urgentes = toutes.filter(({ t, j }) => badgeTache(t, j));
  const prochaines = urgentes.slice(0, 3);
  return `${prochaines.length ? `<section class="carte maintenant-t"><h3>⚡ Maintenant</h3><ul class="taches">${prochaines.map(({ t, j }) => ligneTache(t, badgeTache(t, j))).join("")}</ul></section>` : ""}
    ${[...J].sort((a, b) => a[0].localeCompare(b[0])).map(([j, L]) => {
      const avecH = L.filter(t => t.heure).sort((a, b) => String(a.heure).localeCompare(String(b.heure)));
      const sansH = L.filter(t => !t.heure);
      const ordre = L2 => L2.filter(t => !t.fait).concat(L2.filter(t => t.fait));   // ce qui est fait descend
      const faites = L.filter(t => t.fait).length;
      return `<h3 class="sous">${esc(titreJour(j))} <small>${faites}/${L.length}</small></h3>
        ${avecH.length ? `<ul class="taches">${avecH.map(t => ligneTache(t, badgeTache(t, j))).join("")}</ul>` : ""}
        ${sansH.length ? `${avecH.length ? `<p class="petit sans-h">Dans la journée, sans heure précise :</p>` : ""}<ul class="taches">${ordre(sansH).map(t => ligneTache(t)).join("")}</ul>` : ""}`;
    }).join("")}`;
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-vue-taches]"); if (!b) return;
  try { STOCKAGE.setItem("mariage-vue-taches", b.dataset.vueTaches); } catch (err) {}
  dessiner();
});
