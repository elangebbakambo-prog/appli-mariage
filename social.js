// Les ❤️, les commentaires et les « bulles » de stories du live (comme l'appli Vegas EVG).
// Chargé après live.js et avant app.js : utilise LIVE, story, prenomLive, rpc, esc… seulement dans ses fonctions.
const EMOJIS_LIVE = ["❤️", "😂", "😍", "🔥", "👏"];
LIVE.reac = new Map();   // post → Map(prénom en minuscules → { a, e })
LIVE.coms = new Map();   // id → { id, p, a, t, d, r (commentaire auquel il répond) }
LIVE.likes = new Map();  // commentaire → Map(prénom en minuscules → prénom)

function fusionnerSocial(r, complet) {
  if (complet) { LIVE.reac.clear(); LIVE.coms.clear(); LIVE.likes.clear(); }
  for (const l of r.com_likes || []) {
    const k = String(l.c); if (!LIVE.likes.has(k)) LIVE.likes.set(k, new Map());
    if (l.on) LIVE.likes.get(k).set(String(l.a).toLowerCase(), l.a); else LIVE.likes.get(k).delete(String(l.a).toLowerCase());
  }
  for (const x of r.reactions || []) {
    if (!LIVE.reac.has(x.p)) LIVE.reac.set(x.p, new Map());
    const m = LIVE.reac.get(x.p), k = String(x.a).toLowerCase();
    if (x.e) m.set(k, { a: x.a, e: x.e }); else m.delete(k);
  }
  for (const c of r.commentaires || []) { if (c.cache) LIVE.coms.delete(String(c.id)); else LIVE.coms.set(String(c.id), c); }
}
const signatureSocial = () => [...LIVE.reac].map(([p, m]) => p + ":" + [...m.values()].map(x => x.a + x.e).join(",")).join(";") + "#" + [...LIVE.coms.keys()].join(",") + "#" + [...LIVE.likes].map(([c, m]) => c + ":" + m.size).join(",");
const reactionsDe = id => [...(LIVE.reac.get(id) || new Map()).values()];
const comsDe = id => [...LIVE.coms.values()].filter(c => c.p === id).sort((a, b) => String(a.d).localeCompare(String(b.d)));
const maReaction = id => { const m = LIVE.reac.get(id); const r = m && m.get(String(prenomLive()).toLowerCase()); return r ? r.e : ""; };

function compteursVignette(id) {
  const n = reactionsDe(id).length, c = comsDe(id).length;
  if (!n && !c) return "";
  return `<span class="soc">${n ? `❤️ ${n}` : ""}${n && c ? " · " : ""}${c ? `💬 ${c}` : ""}</span>`;
}

// ---------- Déjà vu ----------
let VUS = new Set();
try { VUS = new Set(JSON.parse(STOCKAGE.getItem("mariage-vus") || "[]")); } catch (e) {}
function marquerVu(id) {
  if (VUS.has(id)) return; VUS.add(id);
  try { STOCKAGE.setItem("mariage-vus", JSON.stringify([...VUS].slice(-3000))); } catch (e) {}
}

// ---------- Les bulles en haut du live : une par moment de la journée (⛪ Cérémonie, 🥂 Vin d'honneur…) ----------
// Les chapitres viennent du programme (moments qui ont un « chapitre ») ; une photo va dans le dernier chapitre commencé
// quand elle a été postée. Avant le premier : « ✨ Préparatifs ». Sans programme : une bulle par heure.
function chapitresProgramme() {
  const M = (modeInvite() ? (INFOS.data && INFOS.data.moments) : data && data.moments) || [];
  return M.filter(x => x.chapitre).map(x => ({ nom: x.chapitre, t: new Date(jourDe(x) + "T" + String(x.debut).slice(0, 5) + ":00").getTime() }))
    .filter(c => !isNaN(c.t)).sort((a, b) => a.t - b.t);
}
function chapitreDe(p, C) {
  const t = new Date(p.cree_le).getTime();
  if (C.length) { let c = null; for (const x of C) if (x.t <= t) c = x; return c ? c.nom : "✨ Préparatifs"; }
  try { return "🕒 " + new Date(p.cree_le).toLocaleTimeString("fr-FR", { hour: "2-digit" }).replace(/\D+$/, "") + "h"; } catch (e) { return "📸 Le live"; }
}
function groupesChapitres() {
  const C = chapitresProgramme(), G = new Map();
  for (const p of postsTries()) { const k = chapitreDe(p, C); p.chapitre = k; if (!G.has(k)) G.set(k, []); G.get(k).push(p); }
  // « En direct » : le chapitre dans lequel on est maintenant (s'il a commencé il y a moins de 6 h)
  const now = Date.now(); let direct = null;
  for (const c of C) if (c.t <= now && now - c.t < 6 * 3600000) direct = c.nom;
  return [...G].map(([nom, L]) => ({ nom, posts: L, dernier: L[L.length - 1], nouveau: L.some(p => !VUS.has(p.id)), direct: nom === direct }));
}
function bullesStories() {
  const G = groupesChapitres(); if (!G.length) return "";
  return `<div class="bulles" role="list">${G.map(g => `<button type="button" class="bulle ${g.nouveau ? "nouveau" : ""}" data-bulle="${esc(g.nom)}" role="listitem" aria-label="${esc(g.nom)} : ${g.posts.length} photo${g.posts.length > 1 ? "s" : ""}${g.nouveau ? ", nouveau" : ""}">
      <span class="anneau"><img src="${esc(urlMedia(g.dernier.miniature))}" alt="" loading="lazy" decoding="async">${g.direct ? `<em class="direct">En direct</em>` : ""}</span><small>${esc(g.nom)}</small></button>`).join("")}</div>`;
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-bulle]"); if (!b) return;
  const G = groupesChapitres(), liste = G.flatMap(g => g.posts);
  const g = G.find(x => x.nom === b.dataset.bulle); if (!g) return;
  const debut = g.posts.find(p => !VUS.has(p.id)) || g.posts[0];
  ouvrirStory(debut.id, liste);
});

// Les petits traits en haut de la story : un par photo du même chapitre (une seule barre s'il y en a beaucoup)
function segmentsStory() {
  if (!story) return "";
  const L = story.list, i = story.i, C = chapitresProgramme(), cle = p => p.chapitre || chapitreDe(p, C), k0 = cle(L[i]);
  let a = i, b = i;
  while (a > 0 && cle(L[a - 1]) === k0) a--;
  while (b < L.length - 1 && cle(L[b + 1]) === k0) b++;
  const titre = `<p class="st-chap">${esc(k0)} · ${i - a + 1} / ${b - a + 1}</p>`;
  if (b - a + 1 > 25) return `<div class="st-segs"><span class="seg"><i id="stBarre"></i></span></div>${titre}`;
  const segs = [];
  for (let k = a; k <= b; k++) segs.push(`<span class="seg ${k < i ? "fait" : ""}">${k === i ? `<i id="stBarre"></i>` : "<i></i>"}</span>`);
  return `<div class="st-segs">${segs.join("")}</div>${titre}`;
}

// ---------- Le bas de la story : réactions, commentaires ----------
function piedStory(id) {
  const R = reactionsDe(id), mien = maReaction(id), C = comsDe(id), admin = data && data.moi && data.moi.admin;
  const boutons = EMOJIS_LIVE.map(e => { const n = R.filter(r => r.e === e).length;
    return `<button type="button" class="re ${mien === e ? "on" : ""}" data-re="${e}" aria-pressed="${mien === e}" aria-label="Réagir ${e}">${e}${n ? `<small>${n}</small>` : ""}</button>`; }).join("");
  const ouvert = story && story.social;
  return `<div class="st-reacts">${boutons}<button type="button" class="re com ${ouvert ? "on" : ""}" data-st-coms aria-expanded="${!!ouvert}" aria-label="Commentaires">💬${C.length ? `<small>${C.length}</small>` : ""}</button></div>
    ${ouvert ? `<div class="st-coms">
      ${C.length ? `<ul>${filCommentaires(C, admin)}</ul>` : `<p class="st-vide">Pas encore de commentaire. Sois le premier !</p>`}
      ${story.repondA ? `<p class="st-rep">↪ Réponse à <b>${esc(story.repondA.a)}</b> <button type="button" class="st-com-x" data-rep-annuler aria-label="Annuler la réponse">✕</button></p>` : ""}
      <form class="st-form" id="stForm"><input id="stCom" maxlength="200" placeholder="${story.repondA ? "Répondre à " + esc(story.repondA.a) + "…" : "Ajouter un commentaire…"}" enterkeyhint="send" autocomplete="off" aria-label="Commentaire"><button type="submit" aria-label="Envoyer">➤</button></form>
    </div>` : ""}`;
}
// Les commentaires d'abord, chacun suivi de ses réponses (en retrait), avec ❤️ et « Répondre »
function filCommentaires(C, admin) {
  const ids = new Set(C.map(c => String(c.id)));
  const racines = C.filter(c => !c.r || !ids.has(String(c.r)));
  const ligne = (c, rep) => {
    const L = LIVE.likes.get(String(c.id)), n = L ? L.size : 0, moi = !!(L && L.has(String(prenomLive()).toLowerCase())), tmp = String(c.id).startsWith("tmp");
    return `<li class="${rep ? "rep" : ""}"><span class="st-com-txt"><b>${esc(c.a)}</b> ${esc(c.t)}${c.attente ? ` <small title="Partira dès que ça capte">⏳</small>` : ""}</span>
      <span class="st-com-act">${tmp ? "" : `<button type="button" class="st-like ${moi ? "on" : ""}" data-like-com="${esc(c.id)}" aria-pressed="${moi}" aria-label="J'aime ce commentaire">${moi ? "❤️" : "🤍"}${n ? `<small>${n}</small>` : ""}</button>
        <button type="button" class="st-repondre" data-repondre="${esc(c.id)}" data-repondre-a="${esc(c.a)}">Répondre</button>`}
        ${admin && !tmp ? `<button type="button" class="st-com-x" data-com-cacher="${esc(c.id)}" aria-label="Masquer ce commentaire">🚫</button>` : ""}</span></li>`;
  };
  return racines.map(c => ligne(c, false) + C.filter(x => String(x.r) === String(c.id)).map(x => ligne(x, true)).join("")).join("");
}
function brancherPied(id) {
  const pied = document.getElementById("stPied"); if (!pied) return;
  pied.onclick = ev => {
    const r = ev.target.closest("[data-re]"); if (r) return reagir(id, r.dataset.re, r);
    if (ev.target.closest("[data-st-coms]")) return basculerComs(id);
    const x = ev.target.closest("[data-com-cacher]"); if (x) return cacherCom(x.dataset.comCacher);
    const l = ev.target.closest("[data-like-com]"); if (l) return likerCom(l.dataset.likeCom, l);
    const rp = ev.target.closest("[data-repondre]");
    if (rp) { story.repondA = { id: rp.dataset.repondre, a: rp.dataset.repondreA }; redessinerPied(); const i = document.getElementById("stCom"); if (i) i.focus(); return; }
    if (ev.target.closest("[data-rep-annuler]")) { story.repondA = null; return redessinerPied(); }
  };
  const f = document.getElementById("stForm");
  if (f) f.onsubmit = ev => { ev.preventDefault(); const i = document.getElementById("stCom"); const t = i.value.trim(); if (!t) return; i.value = "";
    const rep = story.repondA; story.repondA = null; commenter(id, rep ? "@" + rep.a + " " + t : t, rep ? rep.id : null); };
}
function redessinerPied() {
  if (!story) return; const p = story.list[story.i], pied = document.getElementById("stPied"); if (!p || !pied) return;
  pied.innerHTML = piedStory(p.id); brancherPied(p.id);
  const l = pied.querySelector(".st-coms ul"); if (l) l.scrollTop = l.scrollHeight;
}
function majStorySocial() {
  if (!story) return; const a = document.activeElement;
  if (a && a.id === "stCom") return;   // quelqu'un écrit : on ne touche à rien
  redessinerPied();
}
function basculerComs(id) {
  if (!story) return;
  const v = document.getElementById("stVid");
  if (!story.social) { story.social = true; story.ecoule += Date.now() - story.t0; if (v) v.pause(); }
  else { story.social = false; story.t0 = Date.now(); if (v && v.paused && !v.ended) v.play().catch(() => {}); }
  redessinerPied();
  if (story.social) { const i = document.getElementById("stCom"); if (i && !("ontouchstart" in window)) i.focus(); }
}

// ---------- Envoyer ----------
function popEmoji(e, el) {
  try {
    const r = el.getBoundingClientRect();
    for (let k = 0; k < 5; k++) {
      const s = document.createElement("span"); s.className = "pop-emoji"; s.textContent = e;
      s.style.left = (r.left + r.width / 2 + (Math.random() - .5) * 120) + "px"; s.style.top = r.top + "px"; s.style.animationDelay = (k * 80) + "ms";
      document.body.appendChild(s); setTimeout(() => s.remove(), 1700);
    }
  } catch (err) {}
}
async function reagir(id, e, btn) {
  const a = prenomLive(); if (!a) return;
  const avant = maReaction(id), nouveau = avant === e ? "" : e;
  if (!LIVE.reac.has(id)) LIVE.reac.set(id, new Map());
  const m = LIVE.reac.get(id), k = a.toLowerCase();
  if (nouveau) m.set(k, { a, e: nouveau }); else m.delete(k);
  redessinerPied(); dessiner();
  if (nouveau && btn) popEmoji(nouveau, btn);
  if (DEMO_MODE) { (LIVE.demoReac = LIVE.demoReac || []).push({ p: id, a, e: nouveau || null }); return; }
  try { const x = await rpcOuAttente("live_reagir", { p_code: LIVE.invite, p_post: id, p_auteur: a, p_emoji: nouveau || null }, "reac-" + id); if (!x.attente && !x.r) throw 0; }
  catch (err) { if (avant) m.set(k, { a, e: avant }); else m.delete(k); redessinerPied(); alerte("Pas envoyé, réessaie."); }
}
async function commenter(id, t, reponse) {
  const a = prenomLive(); if (!a) return;
  const parent = reponse ? (LIVE.coms.get(String(reponse)) || {}).r || reponse : null;   // un seul niveau de réponses
  const tmp = { id: "tmp" + Date.now(), p: id, a, t: t.slice(0, 200), d: new Date().toISOString(), r: parent };
  LIVE.coms.set(tmp.id, tmp); redessinerPied(); dessiner();
  if (DEMO_MODE) { LIVE.coms.delete(tmp.id); const c = Object.assign({}, tmp, { id: "d" + Date.now() }); (LIVE.demoComs = LIVE.demoComs || []).push(c); LIVE.coms.set(String(c.id), c); redessinerPied(); return; }
  try {
    const x = await rpcOuAttente("live_commenter", { p_code: LIVE.invite, p_post: id, p_auteur: a, p_texte: tmp.t, p_reponse: reponse ? Number(reponse) : null }, null, tmp.id);
    if (x.attente) { tmp.attente = true; redessinerPied(); return alerte("📶 Pas de réseau : ton commentaire partira tout seul dès que ça capte."); }
    const n = x.r;
    if (!n) throw 0;
    LIVE.coms.delete(tmp.id); LIVE.coms.set(String(n), Object.assign(tmp, { id: n }));
  } catch (err) { LIVE.coms.delete(tmp.id); alerte("Commentaire pas envoyé, réessaie."); }
  redessinerPied();
}
async function cacherCom(cid) {
  if (!confirm("Masquer ce commentaire pour tout le monde ?")) return;
  if (!DEMO_MODE) { try { if (!(await rpc("live_cacher_com", { p_code: code, p_com: Number(cid) }))) throw 0; } catch (e) { return alerte("Pas réussi, réessaie."); } }
  LIVE.coms.delete(String(cid)); redessinerPied(); dessiner();
}

async function likerCom(cid, btn) {
  const a = prenomLive(); if (!a) return;
  const k = String(cid); if (!LIVE.likes.has(k)) LIVE.likes.set(k, new Map());
  const m = LIVE.likes.get(k), cle = a.toLowerCase(), on = !m.has(cle);
  if (on) m.set(cle, a); else m.delete(cle);
  redessinerPied();
  if (on && btn) popEmoji("❤️", btn);
  if (DEMO_MODE) return;
  try { const x = await rpcOuAttente("live_liker_com", { p_code: LIVE.invite, p_com: Number(cid), p_auteur: a, p_on: on }, "like-" + cid); if (!x.attente && !x.r) throw 0; }
  catch (e) { if (on) m.delete(cle); else m.set(cle, a); redessinerPied(); alerte("Pas envoyé, réessaie."); }
}
