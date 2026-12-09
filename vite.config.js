import { defineConfig } from "vite";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Readable } from "node:stream";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

// Une entrée par page HTML du site
const pages = {
  accueil: "index.html",
  covering: "prestations/covering/index.html",
  film: "prestations/film-de-protection/index.html",
  vitres: "prestations/vitres-teintees/index.html",
  esthetique: "prestations/esthetique/index.html",
  realisations: "realisations/index.html",
  atelier: "atelier/index.html",
  contact: "contact/index.html",
  mentions: "mentions-legales/index.html",
  introuvable: "404.html",
};

// ---------- Menu et pied de page partagés ----------
// Dans une page : <!-- @nav atelier --> et <!-- @footer atelier -->. Le mot après @nav / @footer
// désigne la page en cours : le lien qui porte data-page="atelier" reçoit aria-current="page".
const partial = (name, current) =>
  readFileSync(join(root, "partials", `${name}.html`), "utf8")
    .replace(/ data-page="([^"]+)"/g, (_, page) => (page === current ? ' aria-current="page"' : ""))
    .trimEnd();
const partials = () => ({
  name: "partials",
  transformIndexHtml: {
    order: "pre",
    handler: (html) => html.replace(/[ \t]*<!--\s*@(nav|footer)(?:\s+([\w-]+))?\s*-->/g, (_, name, current) => partial(name, current)),
  },
  handleHotUpdate({ file, server }) {
    if (file.replace(/\\/g, "/").includes("/partials/")) server.ws.send({ type: "full-reload" });
  },
});

// ---------- En-tête de chaque page : aperçu des liens partagés, et intro du premier chargement ----------
// Adresse publique du site : à changer le jour où le nom de domaine sera branché.
const SITE = "https://covering-vitrine.axel-ibanez31000.workers.dev";
// L'intro (le blason qui se trace) ne se joue qu'une fois par visite, et jamais en mouvement réduit.
// Le script tourne avant le premier affichage, pour que la page n'apparaisse pas avant le voile.
// Il note aussi l'arrivée par une transition de page (vt-arrivee), pour que la photo d'en-tête soit déjà ouverte.
const INTRO = `<script>try{if(!sessionStorage.getItem("fc-intro")&&!matchMedia("(prefers-reduced-motion: reduce)").matches){document.documentElement.classList.add("avec-intro");sessionStorage.setItem("fc-intro","1")}}catch(e){}addEventListener("pagereveal",function(e){if(e.viewTransition)document.documentElement.classList.add("vt-arrivee")});</script>`;
const head = () => ({
  name: "en-tete",
  transformIndexHtml: {
    order: "pre",
    handler: (html, ctx) => {
      const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "Frenchy Cover";
      const desc = html.match(/<meta name="description" content="([^"]*)"/)?.[1];
      const path = ctx.path.replace(/index\.html$/, "");
      const tags = [
        INTRO,
        `<meta name="theme-color" content="#020202">`,
        `<meta property="og:type" content="website">`,
        `<meta property="og:site_name" content="Frenchy Cover">`,
        `<meta property="og:locale" content="fr_FR">`,
        `<meta property="og:title" content="${title}">`,
        desc && `<meta property="og:description" content="${desc}">`,
        !path.endsWith(".html") && `<meta property="og:url" content="${SITE}${path}">`,
        `<meta property="og:image" content="${SITE}/partage.jpg">`,
        `<meta property="og:image:width" content="1200">`,
        `<meta property="og:image:height" content="630">`,
        `<meta property="og:image:alt" content="Frenchy Cover : une berline en 3D dans un studio noir, et le titre « Votre voiture, sous son meilleur jour »">`,
        `<meta name="twitter:card" content="summary_large_image">`,
      ].filter(Boolean);
      return html.replace(/<\/head>/, "  " + tags.join("\n  ") + "\n</head>");
    },
  },
});

// ---------- Adresses : /atelier → /atelier/, et vraie page 404 ----------
const slashRedirect = (req, res, base) => {
  const [path, query = ""] = req.url.split("?");
  if (path.endsWith("/") || /\.[a-z0-9]+$/i.test(path) || !existsSync(join(base, decodeURIComponent(path), "index.html"))) return false;
  res.statusCode = 301;
  res.setHeader("Location", path + "/" + (query ? "?" + query : ""));
  res.end();
  return true;
};
// Une adresse de page qui ne correspond à aucun fichier reçoit 404.html avec le statut 404,
// comme le fera l'hébergeur une fois en ligne.
const isMissingPage = (url, base) => {
  const path = decodeURIComponent(url.split(/[?#]/)[0]);
  if (path.startsWith("/@") || path.startsWith("/node_modules/") || path.startsWith("/src/")) return false;
  if (/\.[a-z0-9]+$/i.test(path) && !path.endsWith(".html")) return false; // fichiers (images, scripts…) : laissés à Vite
  const file = path.endsWith("/") ? join(base, path, "index.html") : join(base, path);
  return !existsSync(file) && !existsSync(join(base, path, "index.html")) && !existsSync(join(root, "public", path));
};
const wantsPage = (req) => req.method === "GET" && req.headers.accept?.includes("text/html");

const notFoundPage = () => ({
  name: "page-404",
  configureServer(server) {
    server.middlewares.use((req, res, next) => (slashRedirect(req, res, root) ? undefined : next()));
    return () => server.middlewares.use(async (req, res, next) => {
      if (!wantsPage(req) || !isMissingPage(req.url, root)) return next();
      const html = await server.transformIndexHtml(req.url, readFileSync(join(root, "404.html"), "utf8"), "/404.html");
      res.statusCode = 404;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(html);
    });
  },
  configurePreviewServer(server) {
    const dist = join(root, "dist");
    server.middlewares.use((req, res, next) => (slashRedirect(req, res, dist) ? undefined : next()));
    return () => server.middlewares.use((req, res, next) => {
      if (!wantsPage(req) || !isMissingPage(req.url, dist)) return next();
      res.statusCode = 404;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(readFileSync(join(dist, "404.html"), "utf8"));
    });
  },
});

// ---------- Formulaire de devis, en local ----------
// En ligne, public/envoi-devis.php envoie la demande par e-mail. Ici, sans PHP, le serveur de dev
// répond à sa place avec les mêmes contrôles, et range chaque demande dans demandes-locales/.
const PRESTATIONS = { covering: "Covering", "film-de-protection": "Film de protection", "vitres-teintees": "Vitres teintées", esthetique: "Esthétique" };
const inbox = join(root, "demandes-locales");
const fakeMailer = () => {
  const handle = async (req, res, next) => {
    if (req.url.split("?")[0] !== "/envoi-devis.php") return next();
    const reply = (code, body) => { res.statusCode = code; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify(body)); };
    if (req.method !== "POST") return reply(405, { ok: false, erreur: "Méthode non autorisée." });
    let data;
    try {
      data = await new Request("http://local" + req.url, { method: "POST", headers: req.headers, body: Readable.toWeb(req), duplex: "half" }).formData();
    } catch { return reply(400, { ok: false, erreur: "Demande illisible." }); }
    const text = (k, max) => String(data.get(k) ?? "").trim().slice(0, max);
    // Robots : réponse « envoyé », rien n’est rangé
    if (text("site_web", 200) || Number(text("t", 12)) < 3000) return reply(200, { ok: true });
    const f = { nom: text("nom", 100), telephone: text("telephone", 30), email: text("email", 150), annee: text("annee", 4), vehicule: text("vehicule", 150), projet: text("projet", 3000), page: text("page", 100) };
    const manque = [];
    if (!f.nom) manque.push("votre nom");
    if (!/^[0-9+().\s-]{6,30}$/.test(f.telephone)) manque.push("un numéro de téléphone valide");
    if (f.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) manque.push("une adresse e-mail valide");
    if (f.annee && !/^(19|20)\d{2}$/.test(f.annee)) manque.push("l’année sur quatre chiffres");
    if (manque.length) return reply(422, { ok: false, erreur: "Indiquez " + manque.join(", ") + "." });
    const prestations = [...data.getAll("prestations[]"), ...data.getAll("prestation")].map((v) => PRESTATIONS[v]).filter(Boolean);
    const photos = data.getAll("photos[]").filter((p) => typeof p === "object" && p.size > 0);
    if (photos.length > 5) return reply(422, { ok: false, erreur: "Cinq photos au maximum." });
    if (photos.some((p) => p.size > 8 * 1024 * 1024)) return reply(413, { ok: false, erreur: "Une photo est trop lourde (8 Mo au maximum)." });
    if (photos.reduce((t, p) => t + p.size, 0) > 20 * 1024 * 1024) return reply(413, { ok: false, erreur: "Les photos dépassent 20 Mo au total." });
    const bytes = await Promise.all(photos.map(async (p) => Buffer.from(await p.arrayBuffer())));
    const kinds = bytes.map((b) => (b[0] === 0xff && b[1] === 0xd8 ? "jpg" : b.subarray(0, 4).toString("hex") === "89504e47" ? "png" : null));
    if (kinds.includes(null)) return reply(422, { ok: false, erreur: "Les photos doivent être au format JPG ou PNG." });
    const now = new Date();
    const dir = join(inbox, now.toISOString().replace(/[:.]/g, "-").slice(0, 19) + "-" + f.nom.normalize("NFD").replace(/[^a-z0-9]+/gi, "-").toLowerCase().slice(0, 30));
    mkdirSync(dir, { recursive: true });
    bytes.forEach((b, i) => writeFileSync(join(dir, `photo-${i + 1}.${kinds[i]}`), b));
    writeFileSync(join(dir, "demande.txt"), [
      "Nouvelle demande de devis depuis le site Frenchy Cover.", "",
      "Nom : " + f.nom, "Téléphone : " + f.telephone, "E-mail : " + (f.email || "-"),
      "Véhicule : " + (f.vehicule || "-") + (f.annee ? " (" + f.annee + ")" : ""),
      "Prestations : " + (prestations.join(", ") || "-"), "", "Projet :", f.projet || "-", "",
      "Photos jointes : " + photos.length, "Envoyée depuis la page " + (f.page || "?") + ", le " + now.toLocaleString("fr-FR") + ".", "",
    ].join("\n"));
    console.log("[devis] demande rangée dans " + dir);
    reply(200, { ok: true });
  };
  return {
    name: "envoi-devis-local",
    configureServer: (server) => { server.middlewares.use(handle); },
    configurePreviewServer: (server) => { server.middlewares.use(handle); },
  };
};

export default defineConfig({
  appType: "mpa",
  plugins: [fakeMailer(), partials(), head(), notFoundPage()],
  server: { watch: { ignored: ["**/demandes-locales/**"] } },
  build: {
    rollupOptions: {
      input: Object.fromEntries(Object.entries(pages).map(([name, file]) => [name, join(root, file)])),
    },
  },
});
