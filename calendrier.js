// « Mon calendrier » : la semaine du mariage, avec MES moments et les rappels que je vais recevoir.
// Les rappels eux-mêmes partent tout seuls depuis Supabase (envoyer_rappels) : ici on montre juste ce qui est prévu.
const moiConcerne = pour => !!(pour && pour.length && data && concerne(pour, data.moi.role, data.moi.prenom, data.moi.groupes || []));
const dureeTxt = min => min % 60 === 0 ? (min / 60) + " h" : min + " min";

// Mes moments : ceux qui me visent (pas les moments publics pour tout le monde) + ceux où l'on me demande ma dispo
function mesMoments() {
  return ((data && data.moments) || []).filter(x => moiConcerne(x.pour) || moiConcerne(x.dispo_pour));
}
// Les rappels prévus pour moi sur ce moment
function mesRappels(x) {
  const R = [];
  if (moiConcerne(x.dispo_pour)) {
    if (x.ma_dispo === true) R.push("⚡ wizz la veille", "⚡ wizz 1 h avant");
    else if (x.ma_dispo === false) return { etat: "❌ Tu as dit pas dispo", R };
    else return { etat: "🙋 Es-tu dispo ?", R };
  }
  else if (moiConcerne(x.wizz_pour)) {
    if (x.wizz_veille) R.push("⚡ wizz la veille");
    if (x.wizz_minutes) R.push("⚡ wizz " + dureeTxt(x.wizz_minutes) + " avant");
  }
  if (moiConcerne(x.pour)) R.push("🔔 10 min avant");
  return { etat: "", R };
}
// Les 7 jours autour du mariage (du lundi au dimanche), ou plus si un moment tombe en dehors
function joursSemaine(L) {
  const d0 = new Date(CFG.date + "T12:00:00");
  const lundi = new Date(d0); lundi.setDate(d0.getDate() - ((d0.getDay() + 6) % 7));
  const J = [];
  for (let i = 0; i < 7; i++) { const d = new Date(lundi); d.setDate(lundi.getDate() + i); J.push(d.toISOString().slice(0, 10)); }
  for (const x of L) if (!J.includes(jourDe(x))) J.push(jourDe(x));
  return J.sort();
}
function vueCalendrier() {
  const L = mesMoments();
  const parJour = new Map();
  for (const x of L) { const j = jourDe(x); if (!parJour.has(j)) parJour.set(j, []); parJour.get(j).push(x); }
  const n0 = new Date(), auj = `${n0.getFullYear()}-${String(n0.getMonth() + 1).padStart(2, "0")}-${String(n0.getDate()).padStart(2, "0")}`;
  const jours = joursSemaine(L);
  const court = iso => { const d = new Date(iso + "T12:00:00"); return { j: d.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", ""), n: d.getDate() }; };
  const bande = jours.map(j => {
    const c = court(j), nb = (parJour.get(j) || []).length;
    const cls = [nb ? "plein" : "", j === CFG.date ? "jj" : "", j === auj ? "auj" : ""].join(" ");
    return nb ? `<button type="button" class="cal-j ${cls}" data-cal="${esc(j)}" aria-label="${esc(nomJour(j))} : ${nb} moment${nb > 1 ? "s" : ""}"><small>${esc(c.j)}</small><b>${c.n}</b><i>${nb}</i></button>`
      : `<span class="cal-j ${cls}"><small>${esc(c.j)}</small><b>${c.n}</b></span>`;
  }).join("");
  const liste = [...parJour].sort((a, b) => a[0].localeCompare(b[0])).map(([j, M]) => `
    <h3 class="sous" id="cal-${esc(j)}">${esc(nomJour(j))}${j === CFG.date ? " · le jour J 💍" : ""}</h3>
    <ul class="cal-liste">${M.map(x => {
      const { etat, R } = mesRappels(x);
      return `<li class="cal-m">
        <span class="cal-h">${esc(hhmm(x.debut))}</span>
        <span class="cal-txt"><b>${esc(x.titre)}</b>${x.lieu ? `<small>📍 ${esc(x.lieu)}</small>` : ""}
          ${etat ? `<small class="cal-etat">${esc(etat)}</small>` : ""}
          ${R.length ? `<span class="cal-rap">${R.map(r => `<span>${esc(r)}</span>`).join("")}</span>` : ""}
          ${boutonsDispo(x)}</span>
      </li>`;
    }).join("")}</ul>`).join("");
  return `<section class="carte ph-tete"><h2>📆 Mon calendrier</h2>
      <p class="petit">Tes moments à toi, et les rappels que tu vas recevoir : ⚡ un wizz (l'écran tremble), 🔔 une notification.</p>
      <div class="cal-bande">${bande}</div></section>
    ${L.length ? liste : `<p class="vide">Rien de prévu pour toi en particulier.</p>`}`;
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-cal]"); if (!b) return;
  const h = document.getElementById("cal-" + b.dataset.cal);
  if (h) h.scrollIntoView({ behavior: "smooth", block: "start" });
});

// Les boutons « ✅ Je suis dispo / ❌ Pas dispo » (calendrier et programme) ; on peut changer d'avis
function boutonsDispo(x) {
  if (!x.id || !x.dispo_pour || !x.dispo_pour.length || !moiConcerne(x.dispo_pour)) return "";
  const b = (v, txt) => `<button type="button" class="btn ${x.ma_dispo === v ? "plein" : ""}" data-dispo="${v ? 1 : 0}" data-moment="${esc(x.id)}" aria-pressed="${x.ma_dispo === v}">${txt}</button>`;
  return `<span class="dispo-btns">${b(true, "✅ Je suis dispo")}${b(false, "❌ Pas dispo")}</span>`;
}
async function direDispo(id, v) {
  const x = (data.moments || []).find(m => String(m.id) === String(id)); if (!x) return;
  const avant = x.ma_dispo;
  x.ma_dispo = v;
  x.dispos = (x.dispos || []).filter(p => p !== data.moi.prenom).concat(v ? [data.moi.prenom] : []);
  dessiner();
  alerte(v ? "C'est noté : tu es dispo ✅ Tu auras un rappel la veille et 1 h avant." : "C'est noté : pas dispo ❌");
  if (DEMO_MODE) return;
  try {
    const r = await rpcOuAttente("dire_dispo", { p_code: code, p_moment: x.id, p_dispo: v }, "dispo-" + x.id);
    if (!r.attente && !r.r) throw new Error("refusé");
    garderCopie();
    if (r.attente) alerte("📶 Pas de réseau : ta réponse est gardée, elle partira toute seule.");
  }
  catch (e) { x.ma_dispo = avant; dessiner(); alerte("Pas enregistré : vérifie ta connexion et réessaie."); }
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-dispo]"); if (b) direDispo(b.dataset.moment, b.dataset.dispo === "1");
});
