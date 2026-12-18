// Service worker : l'appli s'ouvre même sans réseau (programme et tâches du dernier chargement).
// Pages et fichiers : on essaie le réseau d'abord (toujours la dernière version), sinon la copie gardée.
// Réseau faible : si le réseau ne répond pas en 4 s, on montre tout de suite la copie (et elle se met à jour derrière).
// Les miniatures du live sont gardées aussi (le fil s'affiche sans réseau). Les appels à Supabase ne sont jamais gardés.
const CACHE = "mariage-v38", MINIS = "mariage-minis";
const FICHIERS = ["./", "index.html", "style.css", "app.js", "config.js", "demo.js", "live.js", "social.js", "infos.js", "wizz.js", "annonces.js", "souvenirs.js", "menu.js", "photos.js", "contacts.js", "calendrier.js", "attente.js", "vendor/qrcode.js", "manifest.webmanifest", "icon-192.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE && n !== MINIS).map(n => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  // Miniatures du live (…-m.jpg) : elles ne changent jamais, on les garde et on les sert depuis le téléphone
  if (url.origin !== location.origin) {
    if (/\/storage\/v1\/object\/public\/live\/.+-m\.jpg$/.test(url.pathname)) {
      e.respondWith(caches.open(MINIS).then(c => c.match(e.request).then(m => m || fetch(e.request).then(r => {
        if (r.ok || r.type === "opaque") c.put(e.request, r.clone());
        return r;
      }))));
    }
    return;
  }
  const reseau = fetch(e.request, { cache: "no-cache" }).then(r => {   // « no-cache » : toujours demander si le fichier a changé
    if (r.ok) { const copie = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copie)); }
    return r;
  });
  e.respondWith(new Promise(ok => {
    let fini = false;
    const copie = () => caches.match(e.request, { ignoreSearch: true });
    const lent = setTimeout(() => copie().then(c => { if (c && !fini) { fini = true; ok(c); } }), 4000);
    reseau.then(r => { if (!fini) { fini = true; clearTimeout(lent); ok(r); } })
      .catch(() => copie().then(c => { if (!fini) { fini = true; clearTimeout(lent); ok(c || Response.error()); } }));
  }));
});

// Notifications (wizz) : la base envoie { title, body, tag, url } ; toucher la notification ouvre l'appli, qui affiche le wizz.
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "⚡ Wizz", {
    body: d.body || "Quelqu'un a besoin de toi !",
    icon: "icon-192.png", badge: "icon-192.png",
    tag: d.tag || "wizz", renotify: true, requireInteraction: true,
    vibrate: [300, 120, 300, 120, 600],
    data: { url: self.registration.scope }
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    const app = list.find(c => c.url.startsWith(self.registration.scope));
    return app ? app.focus() : self.clients.openWindow(self.registration.scope);
  }));
});
