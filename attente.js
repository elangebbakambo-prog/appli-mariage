// Hors connexion : ce qu'on fait sans réseau est gardé sur le téléphone et part tout seul dès que ça capte.
//  - les petites actions (cocher une tâche, dire « dispo », réagir, commenter, livre d'or…) : dans le stockage du téléphone ;
//  - les photos et vidéos du live : dans la base du navigateur (IndexedDB), car elles sont trop lourdes pour le stockage simple.
// Ce fichier est chargé AVANT les autres ; il utilise rpc, code, LIVE, dessiner… seulement dans ses fonctions.

const ATTENTE = { cle: "mariage-attente", envoi: false, medias: 0, envoiMedias: false };

// Une erreur « réseau » (pas de connexion, réseau trop lent, serveur injoignable) : on garde et on réessaie plus tard.
// Une autre erreur (refusé par le serveur) : inutile de réessayer.
const estReseau = e => !!e && (e instanceof TypeError || e.name === "AbortError"
  || /reseau|timeout|Failed to fetch|NetworkError|Load failed|Supabase (0|5\d\d)\b/i.test(String(e.message)));

// ---------- Les petites actions ----------
function lireAttente() { try { return JSON.parse(STOCKAGE.getItem(ATTENTE.cle) || "[]"); } catch (e) { return []; } }
function ecrireAttente(l) { try { STOCKAGE.setItem(ATTENTE.cle, JSON.stringify(l)); } catch (e) {} }
// cle : une même chose ne garde que la dernière action (ex. cocher puis décocher la même tâche)
function mettreEnAttente(nom, corps, cle, tmp) {
  const l = lireAttente().filter(x => !cle || x.cle !== cle);
  l.push({ id: Date.now() + "-" + Math.random().toString(36).slice(2, 7), nom, corps, cle: cle || null, tmp: tmp || null });
  ecrireAttente(l);
}
// Essaie tout de suite ; sans réseau, garde pour plus tard. Renvoie { r } (réponse du serveur) ou { attente: true }.
async function rpcOuAttente(nom, corps, cle, tmp) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) { mettreEnAttente(nom, corps, cle, tmp); return { attente: true }; }
  try { return { r: await rpc(nom, corps) }; }
  catch (e) { if (!estReseau(e)) throw e; mettreEnAttente(nom, corps, cle, tmp); return { attente: true }; }
}
// Envoie ce qui attend, dans l'ordre. Renvoie le nombre d'actions envoyées.
async function viderAttente() {
  if (ATTENTE.envoi || DEMO_MODE || !lireAttente().length) return 0;
  ATTENTE.envoi = true;
  let n = 0;
  try {
    for (const x of lireAttente()) {
      try { await rpc(x.nom, x.corps); n++; }
      catch (e) { if (estReseau(e)) break; }          // toujours pas de réseau : on s'arrête là
      // envoyé (ou refusé pour de bon) : on l'enlève de la liste
      ecrireAttente(lireAttente().filter(y => y.id !== x.id));
      if (x.tmp && typeof LIVE !== "undefined" && LIVE.coms) LIVE.coms.delete(x.tmp);   // le vrai commentaire arrive avec le fil
    }
  } finally { ATTENTE.envoi = false; }
  return n;
}

// ---------- Les photos et vidéos ----------
let baseMedias = null;
function ouvrirBase() {
  return new Promise((ok, ko) => {
    if (baseMedias) return ok(baseMedias);
    if (!window.indexedDB) return ko(new Error("pas de base"));
    const r = indexedDB.open("mariage-envois", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("medias", { keyPath: "id" });
    r.onsuccess = () => ok(baseMedias = r.result);
    r.onerror = () => ko(r.error);
  });
}
async function idb(mode, f) {
  const db = await ouvrirBase();
  return new Promise((ok, ko) => {
    const tx = db.transaction("medias", mode), req = f(tx.objectStore("medias"));
    tx.oncomplete = () => ok(req && req.result);
    tx.onerror = tx.onabort = () => ko(tx.error || new Error("base"));
  });
}
const garderMedia = m => idb("readwrite", s => s.put(m)).then(compterMedias);
const oublierMedia = id => idb("readwrite", s => s.delete(id)).then(compterMedias);
const mediasEnAttente = () => idb("readonly", s => s.getAll()).catch(() => []);
async function compterMedias() {
  const avant = ATTENTE.medias;
  ATTENTE.medias = (await mediasEnAttente()).length;
  if (ATTENTE.medias !== avant && typeof dessiner === "function") dessiner();
}
// Envoie les photos et vidéos qui attendent (la plus ancienne d'abord). Renvoie le nombre envoyé.
async function viderMedias() {
  if (ATTENTE.envoiMedias || DEMO_MODE || (typeof LIVE !== "undefined" && LIVE.envoi)) return 0;
  const L = (await mediasEnAttente()).sort((a, b) => String(a.pris_le).localeCompare(String(b.pris_le)));
  if (!L.length) return 0;
  ATTENTE.envoiMedias = true;
  let n = 0;
  try {
    for (const m of L) {
      try { await envoyerPost(m); await oublierMedia(m.id); n++; }
      catch (e) {
        if (estReseau(e) || /trop de posts/.test(e.message)) break;   // on réessaiera plus tard
        if (/fichier invalide|413|too large/i.test(e.message)) await oublierMedia(m.id);   // jamais acceptée : on l'abandonne
        else break;
      }
    }
  } finally { ATTENTE.envoiMedias = false; }
  return n;
}

// ---------- Réessayer : quand le réseau revient, quand on revient sur l'appli, et toutes les 20 s ----------
async function relancerAttente() {
  if (DEMO_MODE) return;
  const a = await viderAttente(), b = await viderMedias();
  if (a || b) {
    if (b) alerte(b > 1 ? `📤 ${b} photos/vidéos en attente sont parties ✅` : "📤 Ta photo/vidéo en attente est partie ✅");
    if (typeof code !== "undefined" && code && typeof charger === "function") charger();
    else if (typeof chargerLive === "function") chargerLive();
  }
}
const enAttente = () => lireAttente().length + ATTENTE.medias;
window.addEventListener("online", relancerAttente);
document.addEventListener("visibilitychange", () => { if (!document.hidden && enAttente()) relancerAttente(); });
setInterval(() => { if (!document.hidden && enAttente()) relancerAttente(); }, 20000);
setTimeout(() => { compterMedias().catch(() => {}); if (lireAttente().length) relancerAttente(); }, 1500);
