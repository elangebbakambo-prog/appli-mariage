// L'appli en vrai, dans un navigateur de téléphone, en mode démo (sans toucher à la vraie base).
const { test, expect } = require("@playwright/test");

const DEMO_CFG = `window.MARIAGE = { maries: "A & B", date: "2030-06-01", supabaseUrl: "", supabaseKey: "" };`;

test.beforeEach(async ({ page }) => {
  await page.route("**/config.js", r => r.fulfill({ contentType: "text/javascript", body: DEMO_CFG }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  page.erreurs = [];
  page.on("pageerror", e => page.erreurs.push(e.message));
});
test.afterEach(async ({ page }) => { expect(page.erreurs, "erreurs JavaScript").toEqual([]); });

test("Sans lien : on demande d'ouvrir son lien perso", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Ouvre le lien perso")).toBeVisible();
});

test("Un lien inconnu est refusé", async ({ page }) => {
  await page.goto("/?code=nimportequoi");
  await expect(page.locator(".err")).toContainText("pas reconnu");
  await expect(page.locator(".moment")).toHaveCount(0);
});

test("Un témoin ne voit que ce qui le concerne", async ({ page }) => {
  await page.goto("/?code=temoin");
  await expect(page.getByText("Salut")).toContainText("Témoin 1");
  await expect(page.locator("[data-onglet=equipe]")).toHaveCount(0);   // pas d'onglet Équipe
  await page.click("[data-onglet=taches]");
  await expect(page.locator(".tache")).toHaveCount(4);
  await expect(page.getByText("Tester le son")).toHaveCount(0);        // tâche du DJ
  await expect(page.locator(".sous", { hasText: "Vendredi" })).toBeVisible();  // tâche du groupe Team (rangée au vendredi)
});

test("Le DJ ne voit pas l'installation réservée aux témoins", async ({ page }) => {
  await page.goto("/?code=dj");
  await expect(page.locator(".moment")).toHaveCount(5);
  await expect(page.getByText("Installation de la salle")).toHaveCount(0);
});

test("Cocher une tâche, puis la retrouver cochée après rechargement", async ({ page }) => {
  await page.goto("/?code=temoin");
  await page.click("[data-onglet=taches]");
  await page.locator(".tache label").first().click();
  await expect(page.locator(".tache.faite")).toHaveCount(1);
  await page.reload();
  await page.click("[data-onglet=taches]");
  await expect(page.locator(".tache.faite")).toHaveCount(1);
});

test("La mariée (admin) voit tout et les liens de l'équipe", async ({ page }) => {
  await page.goto("/?code=mariee");
  await expect(page.locator(".moment")).toHaveCount(6);
  await page.click("[data-onglet=equipe]");
  await expect(page.locator(".perso")).toHaveCount(6);
});

test("Le code reste dans l'adresse (pour l'icône de l'écran d'accueil)", async ({ page }) => {
  await page.goto("/?code=temoin");
  await page.goto("/");
  await expect(page).toHaveURL(/\?code=temoin$/);
});

test("Un texte piégé dans la base s'affiche comme du texte, sans s'exécuter", async ({ page }) => {
  await page.route("**/demo.js", async r => {
    const piege = `<img src=x onerror="window.pirate=1">`;
    const body = (await (await r.fetch()).text()).replace(`"Installation de la salle"`, JSON.stringify(piege));
    r.fulfill({ contentType: "text/javascript", body });
  });
  await page.goto("/?code=mariee");
  await expect(page.getByText(`<img src=x onerror="window.pirate=1">`)).toBeVisible();
  expect(await page.evaluate(() => window.pirate)).toBeUndefined();
  await expect(page.locator(".corps img")).toHaveCount(0);
});

test.describe(() => {
test.use({ serviceWorkers: "allow" });
test("Hors ligne, l'appli s'ouvre encore", async ({ page, context }) => {
  await page.goto("/?code=temoin");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();   // le service worker contrôle maintenant la page
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".moment").first()).toBeVisible();
});
});

// ---------- Le live ----------
test("Un invité (QR code) donne son prénom et ne voit que le live", async ({ page }) => {
  await page.goto("/?invite=invites");
  await expect(page.getByText("Bienvenue au live")).toBeVisible();
  await page.fill("#champPrenom", "Léa");
  await page.click("#formPrenom button");
  await expect(page.getByText("Salut")).toContainText("Léa");
  await expect(page.locator("[data-onglet]")).toHaveCount(0);       // pas de programme ni de tâches
  await expect(page.getByText("Lance-toi")).toBeVisible();
});

test("Un mauvais QR code est refusé", async ({ page }) => {
  await page.goto("/?invite=faux");
  await expect(page.getByText("n'est plus valable")).toBeVisible();
});

test("Prendre une photo avec la caméra, la poster, puis l'ouvrir en story", async ({ page }) => {
  await page.goto("/?invite=invites");
  await page.fill("#champPrenom", "Léa"); await page.click("#formPrenom button");
  await page.click("[data-poster]");
  await expect(page.locator("#cam")).toBeVisible();
  await page.waitForFunction(() => document.getElementById("camV").videoWidth > 0);
  await page.locator("#camShut").focus(); await page.keyboard.press("Enter");     // une photo
  await expect(page.locator("#camEdit")).toBeVisible();
  await page.click("#camSend");
  await expect(page.locator(".vignette")).toHaveCount(1);
  await expect(page.locator(".vignette .qui")).toHaveText("Léa");
  await page.click(".vignette");
  await expect(page.locator("#story")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#story")).toBeHidden();
});

test("Filmer une vidéo (appui long) et la poster", async ({ page }) => {
  await page.goto("/?invite=invites");
  await page.fill("#champPrenom", "Léa"); await page.click("#formPrenom button");
  await page.click("[data-poster]");
  await page.waitForFunction(() => document.getElementById("camV").videoWidth > 0);
  const b = await page.locator("#camShut").boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down(); await page.waitForTimeout(1600); await page.mouse.up();
  await expect(page.locator("#camPV")).toBeVisible();
  await page.click("#camSend");
  await expect(page.locator(".vignette .lecture")).toHaveCount(1);
});

test("Poster une photo depuis la galerie", async ({ page }) => {
  await page.goto("/?invite=invites");
  await page.fill("#champPrenom", "Léa"); await page.click("#formPrenom button");
  await page.evaluate(() => choisirGalerie = () => {});            // pas de vraie fenêtre de fichiers en test
  await page.evaluate(() => { const f = document.createElement("input"); f.type = "file"; f.id = "galerieTest"; f.onchange = () => depuisGalerie(f.files[0]); document.body.appendChild(f); });
  await page.setInputFiles("#galerieTest", require("path").join(__dirname, "..", "icon-512.png"));
  await expect(page.locator(".vignette")).toHaveCount(1);
});

test("L'organisation a un onglet Live, et les admins le QR code des invités", async ({ page }) => {
  await page.goto("/?code=temoin");
  await page.click("[data-onglet=live]");
  await expect(page.locator("[data-poster]")).toBeVisible();
  await page.goto("/?code=mariee");
  await page.click("[data-onglet=equipe]");
  await expect(page.locator(".qr img")).toBeVisible();
  await expect(page.locator(".qr [data-copier]")).toHaveAttribute("data-copier", /\?invite=invites$/);
});

// ---------- Version 2 : programme des invités, Trouve ta table, fiches ----------
test("Un invité trouve sa table dès l'accueil, dans une pop-up, sans se soucier des accents", async ({ page }) => {
  await page.goto("/?invite=invites");
  await page.fill("#champPrenom", "Léa"); await page.click("#formPrenom button");
  await expect(page.locator("#champTable")).toBeVisible();                  // en haut de l'accueil, sans changer d'onglet
  await page.fill("#champTable", "chloe"); await page.press("#champTable", "Enter");
  await expect(page.locator("#popupTable .num-table")).toHaveText(/Table\s*1/);
  await expect(page.locator("#popupTable")).toContainText("Léa Martin");
  await page.click("#popupTable [data-fermer-popup]");
  await expect(page.locator("#popupTable")).toBeHidden();
  await page.fill("#champTable", "petit"); await page.click("#formTable button");
  await expect(page.locator("#popupTable .table-trouvee")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await page.fill("#champTable", "zzz"); await page.press("#champTable", "Enter");
  await expect(page.locator("#popupTable")).toContainText("Personne à ce nom");
});

test("Le programme des invités ne montre que les moments publics", async ({ page }) => {
  await page.goto("/?invite=invites");
  await page.fill("#champPrenom", "Léa"); await page.click("#formPrenom button");
  await page.click("[data-onglet-invite=programme]");
  await expect(page.locator(".moment")).toHaveCount(5);
  await expect(page.getByText("Installation de la salle")).toHaveCount(0);
  await page.click("[data-onglet-invite=infos]");
  await expect(page.locator(".fiche summary")).toHaveText(/Le bar/);
  await expect(page.getByText("Fiche DJ")).toHaveCount(0);
});

test("Le DJ a sa fiche ; un témoin voit le bar mais pas la fiche DJ", async ({ page }) => {
  await page.goto("/?code=dj");
  await page.click("[data-onglet=fiches]");
  await expect(page.locator(".fiche summary", { hasText: "Fiche DJ" })).toBeVisible();
  await expect(page.locator(".fiche-corps b").first()).toHaveText("21h00");
  await page.goto("/?code=temoin");
  await page.click("[data-onglet=fiches]");
  await expect(page.locator(".fiche summary", { hasText: "Le bar" })).toBeVisible();
  await expect(page.getByText("Fiche DJ")).toHaveCount(0);
});

test("Un texte piégé dans une fiche reste du texte", async ({ page }) => {
  await page.route("**/demo.js", async r => {
    const body = (await (await r.fetch()).text()).replace("Sans alcool", `<img src=x onerror=window.pirate=1> **<b>gras</b>**`);
    r.fulfill({ contentType: "text/javascript", body });
  });
  await page.goto("/?invite=invites");
  await page.fill("#champPrenom", "Léa"); await page.click("#formPrenom button");
  await page.click("[data-onglet-invite=infos]");
  await expect(page.locator(".fiche-corps")).toContainText("<img src=x");
  expect(await page.evaluate(() => window.pirate)).toBeUndefined();
  await expect(page.locator(".fiche-corps img")).toHaveCount(0);
});

// ---------- Version 3 : dessin des tables, ma place, photos ----------
test("La pop-up montre la table, qui est en face et à côté", async ({ page }) => {
  await page.goto("/?invite=invites");
  await page.fill("#champPrenom", "Léa"); await page.click("#formPrenom button");
  await page.fill("#champTable", "hugo"); await page.press("#champTable", "Enter");
  await expect(page.locator("#popupTable .t-siege")).toHaveCount(4);
  await expect(page.locator("#popupTable .t-siege.moi")).toHaveCount(1);
  // Table rectangle de 4 : Paul (1), Hugo (2) en haut ; Témoin Un (3), Marc (4) en bas → Hugo est en face de Marc, à côté de Paul
  await expect(page.locator("#popupTable .t-phrase")).toContainText("En face de toi : Marc Leroy");
  await expect(page.locator("#popupTable .t-phrase")).toContainText("À côté de toi : Paul Petit");
});

test("L'équipe a aussi « Trouve ta table » en haut de l'accueil", async ({ page }) => {
  await page.goto("/?code=temoin");
  await page.fill("#champTable", "paul"); await page.press("#champTable", "Enter");
  await expect(page.locator("#popupTable .num-table")).toHaveText(/Table\s*2/);
});

test("Un témoin voit sa place en haut de son programme", async ({ page }) => {
  await page.goto("/?code=temoin");
  await expect(page.locator(".ma-table summary")).toContainText("Table 2");
  await expect(page.locator(".ma-table .t-liste li.moi")).toContainText("Témoin Un");
  await expect(page.locator(".ma-table .t-phrase")).toContainText("En face de toi : Paul Petit");
});

test("Ajouter sa photo, et l'admin peut changer celle des autres", async ({ page }) => {
  await page.goto("/?code=temoin");
  const photo = require("path").join(__dirname, "..", "icon-512.png");
  const [choix] = await Promise.all([page.waitForEvent("filechooser"), page.click(".bonjour [data-photo]")]);
  await choix.setFiles(photo);
  await expect(page.locator(".bonjour .avatar img")).toBeVisible();
  await page.goto("/?code=mariee");
  await page.click("[data-onglet=equipe]");
  const [choix2] = await Promise.all([page.waitForEvent("filechooser"), page.click('[data-photo="DJ"]')]);
  await choix2.setFiles(photo);
  await expect(page.locator('[data-photo="DJ"] img')).toBeVisible();
});

// ---------- Lien de démo pour montrer l'appli sans donner de vrai code ----------
test.describe(() => {
  test("…/?demo=1 montre les données d'exemple même avec Supabase branché, sans toucher au vrai lien gardé", async ({ page }) => {
    await page.route("**/config.js", r => r.fulfill({ contentType: "text/javascript",
      body: `window.MARIAGE = { maries: "A & B", date: "2030-06-01", supabaseUrl: "https://test.supabase.co", supabaseKey: "x" };` }));
    let appels = 0;
    await page.route("https://test.supabase.co/**", r => { appels++; r.abort(); });
    await page.goto("/");
    await page.evaluate(() => localStorage.setItem("mariage-code", "VRAICODE"));
    await page.goto("/?demo=1&code=mariee");
    await expect(page.getByText("Mode démo")).toBeVisible();
    await expect(page.locator(".bonjour")).toContainText("La mariée");
    await page.reload();
    await expect(page).toHaveURL(/demo=1/);
    await expect(page.locator(".bonjour")).toContainText("La mariée");
    expect(await page.evaluate(() => localStorage.getItem("mariage-code"))).toBe("VRAICODE");
    expect(appels).toBe(0);
  });
});

// ---------- Le Wizz ----------
test("Envoyer un wizz à un groupe, puis recevoir un wizz qui fait trembler l'écran et y répondre", async ({ page }) => {
  await page.goto("/?code=mariee");
  await page.click("[data-wizz-ouvrir]");
  await page.click('[data-wizz-pour="Team"]');
  await page.click('[data-wizz-msg="Besoin de toi ici 🙏"]');
  await expect(page.locator(".toast").first()).toContainText("Wizz envoyé à 3 personnes");
  expect(await page.evaluate(() => window.DEMO.wizz.map(w => w.pour).sort())).toEqual(["Elange", "Témoin 1", "Témoin 2"]);
  // Un wizz arrive pour la mariée
  await page.evaluate(() => window.DEMO.wizz.push({ pour: "La mariée", de: "Témoin 1", message: "Tu es où ?" }));
  await page.evaluate(() => verifierWizz());
  await expect(page.locator("#wizz")).toBeVisible();
  await expect(page.locator("#wizz .wz-texte")).toHaveText("Tu es où ?");
  await expect(page.locator("#wizz.tremble")).toHaveCount(1);
  await page.click('#wizz [data-wizz-rep="J\'arrive 🏃"]');
  await expect(page.locator("#wizz")).toBeHidden();
  await page.evaluate(() => verifierWizz());
  await expect(page.locator("#wizz")).toBeHidden();       // déjà répondu : il ne revient pas
});

test("Un wizz sans destinataire ne part pas", async ({ page }) => {
  await page.goto("/?code=temoin");
  await page.click("[data-wizz-ouvrir]");
  await page.click('[data-wizz-msg="Tu es où ?"]');
  await expect(page.locator(".toast").first()).toContainText("Choisis d'abord");
});

test.describe(() => {
test.use({ serviceWorkers: "allow", permissions: ["camera", "microphone", "notifications"] });
test("Le bandeau « Activer les notifications » s'affiche pour l'équipe (pas en démo)", async ({ page }) => {
  await page.route("**/config.js", r => r.fulfill({ contentType: "text/javascript",
    body: `window.MARIAGE = { maries: "A & B", date: "2030-06-01", supabaseUrl: "https://test.supabase.co", supabaseKey: "x", vapidPub: "BOEhk" };` }));
  await page.route("https://test.supabase.co/**", r => {
    const u = r.request().url();
    const rep = u.includes("mon_espace") ? { moi: { prenom: "Eva", role: "Témoin", admin: false }, moments: [], taches: [], fiches: [], annuaire: [], invite: null }
      : u.includes("mes_wizz") ? { recus: [], reponses: [] } : null;
    r.fulfill({ contentType: "application/json", body: JSON.stringify(rep) });
  });
  // Chromium sans écran répond toujours « denied » : on simule un téléphone qui n'a pas encore répondu
  await page.addInitScript(() => Object.defineProperty(Notification, "permission", { get: () => "default" }));
  await page.goto("/?code=abc");
  await expect(page.locator(".notif-barre")).toContainText("Reçois les wizz");
  await expect(page.locator("[data-notif-on]")).toBeVisible();
  await page.goto("/?demo=1&code=temoin");
  await expect(page.locator(".bonjour")).toBeVisible();
  await expect(page.locator(".notif-barre")).toHaveCount(0);
});
});

test("Wizz avec un endroit : il s'affiche en gros chez la personne", async ({ page }) => {
  await page.goto("/?code=mariee");
  await page.click("[data-wizz-ouvrir]");
  await page.click('[data-wizz-pour="DJ"]');
  await page.click('[data-wizz-lieu="Salle du vin d\'honneur"]');
  await page.click('[data-wizz-msg="Besoin de toi ici 🙏"]');
  expect(await page.evaluate(() => window.DEMO.wizz[0].message)).toBe("Besoin de toi ici 🙏\n📍 Salle du vin d'honneur");
  await page.evaluate(() => { window.DEMO.wizz.push({ pour: "La mariée", de: "Témoin 1", message: "Viens vite !\n📍 Vestiaire" }); verifierWizz(); });
  await expect(page.locator("#wizz .wz-texte")).toHaveText("Viens vite !");
  await expect(page.locator("#wizz .wz-ou")).toHaveText("📍 Vestiaire");
});

test("Équipe : afficher le QR code du lien perso de quelqu'un", async ({ page }) => {
  await page.goto("/?code=mariee");
  await page.click("[data-onglet=equipe]");
  await page.click('[data-qr-nom="DJ"]');
  await expect(page.locator(".qr-perso h2")).toHaveText("DJ");
  await expect(page.locator(".qr-perso img")).toBeVisible();
});

// ---------- Annonces, Moment, livre d'or ----------
test("La mariée envoie une annonce et lance un Moment ; l'invité les voit", async ({ page }) => {
  page.on("dialog", d => d.accept());
  await page.goto("/?code=mariee");
  await page.click("[data-annonce-ouvrir]");
  await page.click('[data-annonce="📸 Photo de groupe dehors dans 5 min !"]');
  await expect(page.locator(".annonce-barre")).toContainText("Photo de groupe dehors");
  await page.click("[data-annonce-ouvrir]");
  await page.click('[data-moment="Entrée des mariés"]');
  await expect(page.locator(".moment-barre")).toContainText("MOMENT : Entrée des mariés");
  await expect(page.locator("#momentReste")).toHaveText(/^[12]:\d\d$/);
  // Côté invité (même téléphone, même démo)
  const annonces = await page.evaluate(() => window.DEMO.annonces);
  await page.goto("/?demo=1&invite=invites");
  await page.evaluate(A => { window.DEMO.annonces = A; STOCKAGE.setItem("mariage-prenom", "Léa"); }, annonces);
  await page.evaluate(() => chargerInfos());
  await expect(page.locator(".moment-barre")).toContainText("Entrée des mariés");
  await expect(page.locator(".annonce-barre")).toContainText("Photo de groupe");
  await page.click("[data-annonce-fermer]");
  await expect(page.locator(".annonce-barre")).toHaveCount(0);
});

test("Un témoin n'a pas le bouton d'annonce", async ({ page }) => {
  await page.goto("/?code=temoin");
  await expect(page.locator("[data-wizz-ouvrir]")).toBeVisible();
  await expect(page.locator("[data-annonce-ouvrir]")).toHaveCount(0);
});

test("Livre d'or : un invité écrit, la mariée lit", async ({ page }) => {
  await page.goto("/?invite=invites");
  await page.fill("#champPrenom", "Léa"); await page.click("#formPrenom button");
  await page.click("[data-onglet-invite=infos]");
  await page.fill("#champLivre", "Tous nos vœux ❤️");
  await page.click("#formLivre button");
  await expect(page.locator(".toast").first()).toContainText("Merci");
  const livre = await page.evaluate(() => window.DEMO.livre);
  await page.goto("/?code=mariee");
  await page.evaluate(L => { window.DEMO.livre = L; }, livre);
  await page.click("[data-onglet=fiches]");
  await page.click("#livreAdmin summary");
  await expect(page.locator("#livreAdmin .mot")).toContainText("Tous nos vœux ❤️");
  await expect(page.locator("#livreAdmin .mot cite")).toHaveText("Léa");
});

// ---------- Écran géant et souvenirs ----------
test("L'écran géant fait défiler les photos du live, avec le QR code et le bandeau du Moment", async ({ page }) => {
  const img = require("fs").readFileSync(require("path").join(__dirname, "..", "icon-192.png"));
  await page.route("**/config.js", r => r.fulfill({ contentType: "text/javascript",
    body: `window.MARIAGE = { maries: "Chaïna & Chris", date: "2030-06-01", supabaseUrl: "https://test.supabase.co", supabaseKey: "x" };` }));
  const now = new Date().toISOString(), fin = new Date(Date.now() + 90000).toISOString();
  await page.route("https://test.supabase.co/**", r => {
    const u = r.request().url();
    if (u.includes("/storage/")) return r.fulfill({ contentType: "image/png", body: img });
    if (u.includes("live_fil")) return r.fulfill({ contentType: "application/json", body: JSON.stringify({ maintenant: now, posts: [
      { id: "a", auteur: "Léa", type: "photo", fichier: "x/a.jpg", miniature: "x/a-m.jpg", cree_le: now, moment: "Entrée des mariés" }] }) });
    if (u.includes("infos_invites")) return r.fulfill({ contentType: "application/json", body: JSON.stringify({ maintenant: now, annonces: [{ id: 1, type: "moment", texte: "Entrée des mariés", fin }] }) });
    r.fulfill({ contentType: "application/json", body: "null" });
  });
  await page.goto("/ecran.html?invite=ABC");
  await expect(page.locator(".qr img")).toBeVisible();
  await expect(page.locator("#legende")).toContainText("Léa");
  await expect(page.locator("#bandeau")).toContainText("MOMENT : Entrée des mariés");
  await expect(page.locator("#scene .media.visible")).toHaveCount(1);
});

test("Les admins ont « Tout télécharger » et le lien de l'écran géant ; pas les témoins", async ({ page }) => {
  await page.goto("/?code=mariee");
  await page.click("[data-onglet=live]");
  await expect(page.locator("[data-souvenirs]")).toBeVisible();
  await page.click("[data-onglet=equipe]");
  await expect(page.locator("a", { hasText: "Ouvrir l'écran géant" })).toHaveAttribute("href", /ecran\.html\?invite=invites$/);
  await page.goto("/?code=temoin");
  await page.click("[data-onglet=live]");
  await expect(page.locator("[data-souvenirs]")).toHaveCount(0);
});

test("Fiches : les liens https marchent, les liens piégés non", async ({ page }) => {
  await page.route("**/demo.js", async r => {
    const body = (await (await r.fetch()).text()).replace("Sans alcool", `[Itinéraire](https://maps.google.com/?q=Bazas) [piège](javascript:alert(1)) [x](https://a.b/\\" onmouseover=\\"window.pirate=1)`);   // \\" : guillemet échappé dans demo.js
    r.fulfill({ contentType: "text/javascript", body });
  });
  await page.goto("/?invite=invites");
  await page.fill("#champPrenom", "Léa"); await page.click("#formPrenom button");
  await page.click("[data-onglet-invite=infos]");
  await expect(page.locator(".fiche-corps a", { hasText: "Itinéraire" })).toHaveAttribute("href", "https://maps.google.com/?q=Bazas");
  await expect(page.locator('.fiche-corps a[href^="javascript"]')).toHaveCount(0);
  await expect(page.locator(".fiche-corps a[onmouseover]")).toHaveCount(0);
});

// ---------- Le menu qui glisse ----------
test("Le menu ☰ mène direct au livre d'or et aux fiches", async ({ page }) => {
  await page.goto("/?code=mariee");
  await expect(page.locator(".moment")).toHaveCount(6);
  await page.click("#menuBtn");
  await expect(page.locator("#tiroir")).toHaveAttribute("aria-hidden", "false");
  await expect(page.locator('#tiroir [aria-current="page"]')).toContainText("Programme");
  await page.click('#tiroir [data-aller="livre"]');
  await expect(page.locator("#tiroir")).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator('[data-onglet="fiches"]')).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#champLivre")).toBeFocused();
  // une fiche fermée s'ouvre toute seule
  await page.click("#menuBtn");
  await page.click('#tiroir [data-aller="f:2"]');
  await expect(page.locator('[data-fiche="2"]')).toHaveAttribute("open", "");
  // l'admin a aussi Équipe ; Échap ferme
  await page.click("#menuBtn");
  await page.keyboard.press("Escape");
  await expect(page.locator("#tiroir")).toHaveAttribute("aria-hidden", "true");
  await page.click("#menuBtn");
  await page.click('#tiroir [data-aller="o:equipe"]');
  await expect(page.locator(".perso")).toHaveCount(6);
});

test("Le menu : un témoin n'a pas les entrées d'admin, un invité a le sien", async ({ page }) => {
  await page.goto("/?code=temoin");
  await page.click("#menuBtn");
  await expect(page.locator('#tiroir [data-aller="o:equipe"]')).toHaveCount(0);
  await expect(page.locator('#tiroir [data-aller="annonce"]')).toHaveCount(0);
  await page.click('#tiroir [data-aller="wizz"]');
  await expect(page.locator("#popupTable")).toContainText("À qui ?");

  await page.evaluate(() => localStorage.clear());          // un autre téléphone : celui d'un invité
  await page.goto("/?invite=invites");
  await expect(page.locator("#menuBtn")).toBeHidden();   // pas avant d'avoir donné son prénom
  await page.fill("#champPrenom", "Léa");
  await page.click("#formPrenom button");
  await page.click("#menuBtn");
  await page.click('#tiroir [data-aller="o:programme"]');
  await expect(page.locator('[data-onglet-invite="programme"]')).toHaveAttribute("aria-selected", "true");
});

test("Check-list des photos de groupe : on coche, ça passe dans « Déjà faites »", async ({ page }) => {
  await page.goto("/?code=temoin");
  await page.click("#menuBtn");
  await expect(page.locator('#tiroir [data-aller="o:photos"]')).toContainText("0/2");
  await page.click('#tiroir [data-aller="o:photos"]');
  await expect(page.locator(".ph")).toHaveCount(2);
  await expect(page.locator(".ph").first().locator(".ph-gens span")).toHaveText(["Les mariés", "Témoin 1", "Témoin 2"]);
  await page.locator(".ph label").first().click();
  await expect(page.locator(".ph.faite")).toHaveCount(1);
  await expect(page.locator(".ph.faite")).toContainText("Témoin 1");   // faite par…
  await expect(page.locator(".ph-tete .resume")).toContainText("1 faite sur 2");
  // et depuis l'onglet Tâches, la carte mène à la check-list
  await page.click("[data-onglet=taches]");
  await page.click(".lien-photos");
  await expect(page.locator(".ph-tete")).toBeVisible();
});

test("Numéros importants : appeler ou WhatsApp en un appui, la famille seulement pour la Team", async ({ page }) => {
  await page.goto("/?code=temoin");
  await page.click("#menuBtn");
  await page.click('#tiroir [data-aller="o:contacts"]');
  await expect(page.locator(".ct")).toHaveCount(3);
  const fleur = page.locator(".ct", { hasText: "Fleur" });
  await expect(fleur.locator(".ct-tel")).toHaveAttribute("href", "tel:+33600000001");
  await expect(fleur.locator(".ct-wa")).toHaveAttribute("href", "https://wa.me/33600000001");

  await page.evaluate(() => localStorage.clear());
  await page.goto("/?code=dj");
  await page.click("#menuBtn");
  await page.click('#tiroir [data-aller="o:contacts"]');
  await expect(page.locator(".ct")).toHaveCount(2);          // pas les numéros de la famille
  await expect(page.getByText("Papa de la mariée")).toHaveCount(0);
});

test("Wizz de rappel automatique : ⏰, le lieu, et un seul bouton « C'est noté »", async ({ page }) => {
  await page.goto("/?code=temoin");
  await expect(page.getByText("Salut")).toBeVisible();
  await page.evaluate(() => { window.DEMO.wizz = [{ pour: "Témoin 1", de: "Rappel", auto: true, message: "Dans 1 h (09h00) : Coiffure Louise\n📍 Chambre des filles" }]; });
  await page.evaluate(() => verifierWizz());
  await expect(page.locator("#wizz")).toContainText("Rappel");
  await expect(page.locator("#wizz .wz-ou")).toContainText("Chambre des filles");
  await expect(page.locator("#wizz [data-wizz-rep]")).toHaveCount(1);
  await page.click("#wizz [data-wizz-rep]");
  await expect(page.locator("#wizz")).toBeHidden();
});

test("« Es-tu dispo ? » : la question en wizz, et qui est dispo dans le programme", async ({ page }) => {
  await page.goto("/?code=temoin");
  await expect(page.getByText("Salut")).toBeVisible();
  await page.evaluate(() => { window.DEMO.wizz = [{ pour: "Témoin 1", de: "Question", auto: true, dispo: true, message: "Es-tu dispo 17/12 à 16h30 pour : Charger le camion ?\n📍 Chez Sobehk" }]; });
  await page.evaluate(() => verifierWizz());
  await expect(page.locator("#wizz")).toContainText("Es-tu dispo ?");
  await expect(page.locator("#wizz [data-wizz-rep]")).toHaveText(["✅ Je suis dispo", "❌ Pas dispo"]);
  await page.click('#wizz [data-wizz-rep="✅ Je suis dispo"]');
  await expect(page.locator("#wizz")).toBeHidden();
  await page.evaluate(() => { data.moments[0].dispo_pour = ["Garçons"]; data.moments[0].dispos = ["Isma", "Témoin 1"]; data.moments[0].ma_dispo = true; dessiner(); });
  await expect(page.locator(".dispos").first()).toContainText("Tu as dit que tu étais dispo");
  await expect(page.locator(".dispos").first()).toContainText("Isma, Témoin 1");
});

test("Mon calendrier : mes moments par jour et les rappels prévus", async ({ page }) => {
  await page.goto("/?code=temoin");
  await expect(page.getByText("Salut")).toBeVisible();
  await page.evaluate(() => {
    data.moments.push({ id: 90, jour: "2030-05-30", debut: "16:30", titre: "Charger le camion", lieu: "Chez Sobehk", pour: ["Témoin"], dispo_pour: ["Témoin"], ma_dispo: true },
                      { id: 91, jour: "2030-05-31", debut: "08:15", titre: "Montage du vendredi", pour: ["Témoin 1"], wizz_pour: ["Témoin 1"], wizz_minutes: 60, wizz_veille: true });
  });
  await page.click("#menuBtn");
  await page.click('#tiroir [data-aller="o:calendrier"]');
  await expect(page.locator(".cal-m", { hasText: "Charger le camion" }).locator(".cal-rap span")).toHaveText(["⚡ wizz la veille", "⚡ wizz 1 h avant", "🔔 10 min avant"]);
  await expect(page.locator(".cal-m", { hasText: "Montage du vendredi" }).locator(".cal-rap span")).toHaveText(["⚡ wizz la veille", "⚡ wizz 1 h avant", "🔔 10 min avant"]);
  await expect(page.locator(".cal-j.plein")).not.toHaveCount(0);
});

test("Répondre « dispo » directement depuis le calendrier", async ({ page }) => {
  await page.goto("/?code=temoin");
  await expect(page.getByText("Salut")).toBeVisible();
  await page.evaluate(() => { data.moments.push({ id: 92, jour: "2030-05-30", debut: "16:30", titre: "Charger le camion", pour: ["Témoin"], dispo_pour: ["Témoin"] }); });
  await page.click("#menuBtn");
  await page.click('#tiroir [data-aller="o:calendrier"]');
  const carte = page.locator(".cal-m", { hasText: "Charger le camion" });
  await expect(carte).toContainText("Es-tu dispo ?");
  await carte.locator('[data-dispo="1"]').click();
  await expect(carte.locator(".cal-rap span")).toHaveText(["⚡ wizz la veille", "⚡ wizz 1 h avant", "🔔 10 min avant"]);
  await expect(carte.locator('[data-dispo="1"]')).toHaveAttribute("aria-pressed", "true");
  await carte.locator('[data-dispo="0"]').click();
  await expect(carte).toContainText("Tu as dit pas dispo");
});

test("Équipe : qui a activé les notifications, et un bouton pour relancer les autres", async ({ page }) => {
  await page.goto("/?code=mariee");
  await page.click("[data-onglet=equipe]");
  await expect(page.locator(".notifs-equipe")).toContainText("3 / 6");
  await expect(page.locator(".perso .notif-ok")).toHaveCount(3);
  await expect(page.locator(".perso .notif-non")).toHaveCount(3);
  await expect(page.locator(".perso a.relance")).toHaveCount(3);
  await expect(page.locator(".perso a.relance").first()).toHaveAttribute("href", /activer%20les%20notifications/);
});

test("Affichette des tables : une image A6 avec le QR code des invités", async ({ page }) => {
  await page.goto("/?code=mariee");
  await page.click("[data-onglet=equipe]");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("[data-affichette]")]);
  expect(dl.suggestedFilename()).toBe("affichette-tables-mariage.png");
});

test("Calendrier : un moment avec des gens sûrs (wizz) et un « peut-être » (question dispo)", async ({ page }) => {
  await page.goto("/?code=temoin");
  await expect(page.getByText("Salut")).toBeVisible();
  await page.evaluate(() => { data.moments.push({ id: 93, jour: "2030-05-29", debut: "19:00", titre: "Coiffure chez Ambre", pour: ["Témoin 1", "Témoin 2"], wizz_pour: ["Témoin 1"], wizz_minutes: 60, dispo_pour: ["Témoin 2"] }); });
  await page.click("#menuBtn");
  await page.click('#tiroir [data-aller="o:calendrier"]');
  const carte = page.locator(".cal-m", { hasText: "Coiffure chez Ambre" });
  await expect(carte.locator(".cal-rap span")).toHaveText(["⚡ wizz 1 h avant", "🔔 10 min avant"]);
  await expect(carte.locator("[data-dispo]")).toHaveCount(0);   // Témoin 1 est sûr : pas de question
});

test("Live : une bulle par moment de la journée, ❤️ et commentaires", async ({ page }) => {
  await page.goto("/?invite=invites");
  await page.fill("#champPrenom", "Léa");
  await page.click("#formPrenom button");
  await page.evaluate(async () => {
    const img = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
    const h = (hh, mm) => new Date(CFG.date + "T" + hh + ":" + mm + ":00").toISOString();
    LIVE.demo = [
      { id: "p0", auteur: "Eva", type: "photo", fichier: img, miniature: img, cree_le: h("10", "00") },   // avant la cérémonie
      { id: "p1", auteur: "Tom", type: "photo", fichier: img, miniature: img, cree_le: h("14", "10") },   // cérémonie
      { id: "p2", auteur: "Inès", type: "photo", fichier: img, miniature: img, cree_le: h("14", "20") },
      { id: "p3", auteur: "Tom", type: "photo", fichier: img, miniature: img, cree_le: h("16", "30") }];  // vin d'honneur
    await chargerInfos(); await chargerLive(true);
  });
  await expect(page.locator(".bulle small")).toHaveText(["✨ Préparatifs", "⛪ Cérémonie", "🥂 Vin d'honneur"]);
  await expect(page.locator(".bulle.nouveau")).toHaveCount(3);
  await page.click('.bulle[data-bulle="⛪ Cérémonie"]');
  await expect(page.locator("#story .seg")).toHaveCount(2);              // 2 photos pendant la cérémonie
  await expect(page.locator("#story .st-chap")).toHaveText("⛪ Cérémonie · 1 / 2");
  await page.click('#story [data-re="❤️"]');
  await expect(page.locator('#story [data-re="❤️"]')).toHaveAttribute("aria-pressed", "true");
  await page.click("#story [data-st-coms]");
  await page.fill("#stCom", "Trop beau 😍");
  await page.press("#stCom", "Enter");
  await expect(page.locator("#story .st-coms li")).toContainText("Léa Trop beau 😍");
  await page.click("#stFermer");
  await expect(page.locator('.vignette[data-post="p1"] .soc')).toHaveText("❤️ 1 · 💬 1");
  // il reste une photo pas vue dans « Cérémonie » : on reprend là où on s'était arrêté
  await expect(page.locator('.bulle[data-bulle="⛪ Cérémonie"]')).toHaveClass(/nouveau/);
  await page.waitForTimeout(500);   // le « clic fantôme » de l'iPhone est ignoré 0,4 s après la fermeture
  await page.click('.bulle[data-bulle="⛪ Cérémonie"]');
  await expect(page.locator("#story .st-chap")).toHaveText("⛪ Cérémonie · 2 / 2");
  await page.click("#stFermer");
  await expect(page.locator('.bulle[data-bulle="⛪ Cérémonie"]')).not.toHaveClass(/nouveau/);
});

test("Live : liker un commentaire et y répondre", async ({ page }) => {
  await page.goto("/?invite=invites");
  await page.fill("#champPrenom", "Léa");
  await page.click("#formPrenom button");
  await page.evaluate(async () => {
    const img = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
    LIVE.demo = [{ id: "p1", auteur: "Tom", type: "photo", fichier: img, miniature: img, cree_le: new Date().toISOString() }];
    LIVE.demoComs = [{ id: 7, p: "p1", a: "Tom", t: "Regardez-moi ce sapin", d: new Date().toISOString() }];
    await chargerLive(true);
  });
  await page.click(".bulle");
  await page.click("#story [data-st-coms]");
  await page.click('#story [data-like-com="7"]');
  await expect(page.locator('#story [data-like-com="7"]')).toHaveText("❤️1");
  await page.click('#story [data-repondre="7"]');
  await expect(page.locator("#stCom")).toHaveAttribute("placeholder", "Répondre à Tom…");
  await page.fill("#stCom", "Il est magnifique");
  await page.press("#stCom", "Enter");
  await expect(page.locator("#story .st-coms li.rep")).toContainText("Léa @Tom Il est magnifique");
});

test("Tâches : on voit avec qui on est, et on peut tous les wizzer", async ({ page }) => {
  await page.goto("/?code=temoin");
  await page.click("[data-onglet=taches]");
  const avec = page.locator(".tache .avec").first();
  await expect(avec).toContainText("Avec");
  await expect(avec).not.toContainText("Témoin 1");          // pas soi-même
  if (await avec.locator("summary").count()) await avec.locator("summary").click();   // ouvrir s'il y a beaucoup de monde
  await avec.locator("[data-wizz-gens]").click();
  await expect(page.locator("#popupTable")).toContainText("À qui ?");
  await expect(page.locator('#popupTable .wz-puce.on').first()).toBeVisible();
});

test("Tâches « dans l'ordre » : par jour et par heure, avec ce qui presse en premier", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-19T15:00:00"));   // loin de minuit : « dans 20 min » reste le même jour
  await page.goto("/?code=mariee");
  await expect(page.getByText("Salut")).toBeVisible();
  await page.evaluate(() => {
    const now = new Date(), hh = d => String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    CFG.date = now.toISOString().slice(0, 10);            // on fait comme si c'était le jour J
    data.taches = [
      { id: 1, titre: "Accueillir le DJ", heure: hh(new Date(now.getTime() + 20 * 60000)), section: "Louise", qui: [] },
      { id: 2, titre: "Allumer la cheminée", heure: hh(new Date(now.getTime() - 30 * 60000)), section: "Isma", qui: [] },
      { id: 3, titre: "Sortir les tables", section: "Vendredi · Salle principale", qui: [] },
      { id: 4, titre: "Payer l'hôtel", section: "Avant le mariage", qui: [] }];
    dessiner();
  });
  await page.click("[data-onglet=taches]");
  await expect(page.locator(".maintenant-t .tache b")).toHaveText(["Allumer la cheminée", "Accueillir le DJ"]);
  await expect(page.locator(".maintenant-t .badge-t").first()).toHaveText("⚠️ En retard");
  await expect(page.locator("h3.sous").first()).toContainText("Avant le mariage");
  await page.click('[data-vue-taches="lieu"]');
  await expect(page.locator(".maintenant-t")).toHaveCount(0);
  await expect(page.locator("h3.sous").first()).toContainText("Louise");
});

// ---------- Hors connexion : ce qu'on fait sans réseau part tout seul quand ça capte ----------
const CFG_RESEAU = `window.MARIAGE = { maries: "A & B", date: "2030-06-01", supabaseUrl: "https://test.supabase.co", supabaseKey: "x" };`;
test("Sans réseau : une tâche cochée est gardée, puis envoyée quand le réseau revient", async ({ page }) => {
  await page.route("**/config.js", r => r.fulfill({ contentType: "text/javascript", body: CFG_RESEAU }));
  let reseau = true; const coches = [];
  await page.route("https://test.supabase.co/**", r => {
    const u = r.request().url();
    if (u.includes("mon_espace")) return reseau ? r.fulfill({ contentType: "application/json", body: JSON.stringify({
      moi: { prenom: "Léa", role: "Témoin", admin: false, groupes: [] }, moments: [], fiches: [], contacts: [], annuaire: [], invite: "ABC",
      taches: [{ id: 7, titre: "Allumer la cheminée", section: "Vendredi", fait: coches.length > 0, qui: [] }] }) }) : r.abort();
    if (u.includes("rpc/cocher")) { if (!reseau) return r.abort(); coches.push(JSON.parse(r.request().postData())); return r.fulfill({ contentType: "application/json", body: "true" }); }
    r.fulfill({ contentType: "application/json", body: "null" });
  });
  await page.goto("/?code=lea");
  await page.click("[data-onglet=taches]");
  reseau = false;
  await page.locator(".tache label", { hasText: "Allumer la cheminée" }).click();
  await expect(page.locator(".toast")).toContainText("Pas de réseau");
  expect(await page.evaluate(() => lireAttente().length)).toBe(1);
  await expect(page.locator("[data-tache='7']")).toBeChecked();
  reseau = true;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => coches.length).toBe(1);
  expect(coches[0]).toMatchObject({ p_tache: 7, p_fait: true });
  await expect.poll(() => page.evaluate(() => lireAttente().length)).toBe(0);
  await expect(page.locator("[data-tache='7']")).toBeChecked();
});

test("Sans réseau : une photo du live est gardée sur le téléphone, puis part toute seule avec son heure", async ({ page }) => {
  await page.route("**/config.js", r => r.fulfill({ contentType: "text/javascript", body: CFG_RESEAU }));
  await page.addInitScript(() => localStorage.setItem("mariage-prenom", "Léa"));
  let reseau = false; const posts = [], fichiers = [];
  await page.route("https://test.supabase.co/**", r => {
    const u = r.request().url();
    if (u.includes("/storage/")) { if (!reseau) return r.abort(); fichiers.push(u); return r.fulfill({ contentType: "application/json", body: "{}" }); }
    if (u.includes("live_poster")) { posts.push(JSON.parse(r.request().postData())); return r.fulfill({ contentType: "application/json", body: '"x"' }); }
    if (u.includes("live_fil")) return reseau ? r.fulfill({ contentType: "application/json", body: JSON.stringify({ maintenant: new Date().toISOString(), posts: [] }) }) : r.abort();
    reseau ? r.fulfill({ contentType: "application/json", body: "null" }) : r.abort();
  });
  await page.goto("/?invite=ABC");
  await page.evaluate(async () => {
    const b = await new Promise(ok => { const c = document.createElement("canvas"); c.width = c.height = 8; c.toBlob(ok, "image/jpeg"); });
    await publier({ type: "photo", fichier: b, miniature: b });
  });
  await expect(page.locator(".envoi.attente")).toContainText("1 photo/vidéo attend le réseau");
  expect(posts.length).toBe(0);
  // L'appli est fermée puis rouverte : la photo est toujours là
  await page.reload();
  await expect(page.locator(".envoi.attente")).toBeVisible();
  reseau = true;
  await page.click("[data-vider-medias]");
  await expect.poll(() => posts.length).toBe(1);
  expect(fichiers.length).toBe(2);   // la miniature puis la photo
  expect(posts[0].p_auteur).toBe("Léa");
  expect(posts[0].p_pris_le).toBeTruthy();
  await expect(page.locator(".envoi.attente")).toHaveCount(0);
});

test("Sans réseau : le fil du live déjà vu reste affiché", async ({ page }) => {
  await page.route("**/config.js", r => r.fulfill({ contentType: "text/javascript", body: CFG_RESEAU }));
  await page.addInitScript(() => localStorage.setItem("mariage-prenom", "Léa"));
  let reseau = true; const now = new Date().toISOString();
  await page.route("https://test.supabase.co/**", r => {
    if (!reseau) return r.abort();
    const u = r.request().url();
    if (u.includes("live_fil")) return r.fulfill({ contentType: "application/json", body: JSON.stringify({ maintenant: now, posts: [
      { id: "p1", auteur: "Max", type: "photo", fichier: "ABC/p1.jpg", miniature: "ABC/p1-m.jpg", cree_le: now }] }) });
    r.fulfill({ contentType: "application/json", body: "null" });
  });
  await page.goto("/?invite=ABC");
  await expect(page.locator(".vignette")).toHaveCount(1);
  reseau = false;
  await page.reload();
  await expect(page.locator(".vignette")).toHaveCount(1);
  await expect(page.locator(".vignette .qui")).toHaveText("Max");
});

test("Pas d'internet : le wizz propose un SMS avec les numéros connus", async ({ page }) => {
  await page.route("**/config.js", r => r.fulfill({ contentType: "text/javascript", body: CFG_RESEAU }));
  await page.route("https://test.supabase.co/**", r => {
    const u = r.request().url();
    if (u.includes("mon_espace")) return r.fulfill({ contentType: "application/json", body: JSON.stringify({
      moi: { prenom: "Léa", role: "Témoin", admin: false, groupes: ["Team"] }, moments: [], fiches: [], taches: [], invite: "ABC",
      annuaire: [{ prenom: "Léa", groupes: ["Team"] }, { prenom: "Élodie", groupes: ["Team"] }, { prenom: "Max", groupes: ["Team"] }],
      contacts: [{ section: "Team", nom: "Elodie", role: "Témoin", tel: "06 11 22 33 44" }] }) });
    if (u.includes("envoyer_wizz")) return r.abort();
    r.fulfill({ contentType: "application/json", body: "null" });
  });
  await page.goto("/?code=lea");
  await page.click("[data-wizz-ouvrir]");
  await page.click('[data-wizz-pour="Team"]');
  await page.click('[data-wizz-msg="Tu es où ?"]');
  const sms = page.locator("a[data-sms]");
  await expect(sms).toContainText("Élodie");
  expect(await sms.getAttribute("href")).toMatch(/^sms:0611223344\?body=.*Wizz%20de%20L%C3%A9a/);
  await expect(page.getByText("Je n'ai pas le numéro de : Max")).toBeVisible();
});
