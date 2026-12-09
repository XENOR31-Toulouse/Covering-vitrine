// Versions allégées des images. Chaque photo de public/photos/ et le logo sont déclinés en WebP,
// en plusieurs largeurs, dans public/img/ (dossier régénéré à chaque compilation, hors dépôt).
// Les balises <img> des pages reçoivent alors un srcset : le navigateur prend la plus petite
// version qui suffit à l'écran. L'image d'origine reste dans src, pour les navigateurs sans WebP.
// Pour changer une photo : remplacer le fichier dans public/photos/, rien d'autre à faire.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join, parse } from "node:path";

const LARGEURS_PHOTO = [480, 800, 1200, 1600];
const LARGEURS_LOGO = [160, 320, 640];
// Largeur affichée, pour les navigateurs qui ne savent pas la mesurer eux-mêmes (sizes="auto")
const TAILLE_PAR_DEFAUT = "(max-width: 60rem) 100vw, 50vw";

export function images(root) {
  const pub = join(root, "public");
  const out = join(pub, "img");

  // "/photos/x.jpg" → [{ w, url }], de la plus étroite à la plus large
  const generer = async () => {
    const variantes = new Map();
    let sharp;
    try { sharp = (await import("sharp")).default; } catch {
      console.warn("[images] sharp est absent : les images d'origine sont servies telles quelles.");
      return variantes;
    }
    mkdirSync(out, { recursive: true });
    const sources = [
      ...readdirSync(join(pub, "photos")).filter((f) => /\.jpe?g$/i.test(f)).map((f) => ["/photos/" + f, LARGEURS_PHOTO]),
      ["/logo.png", LARGEURS_LOGO],
    ];
    const garder = new Set();
    let creees = 0;
    await Promise.all(sources.map(async ([url, largeurs]) => {
      const octets = readFileSync(join(pub, url));
      // L'empreinte du contenu est dans le nom : une photo remplacée change d'adresse,
      // ce qui permet de garder ces fichiers un an en cache sans jamais servir l'ancienne.
      const empreinte = createHash("sha1").update(octets).digest("hex").slice(0, 8);
      const { width } = await sharp(octets).metadata();
      const cibles = [...new Set([...largeurs.filter((w) => w < width), Math.min(width, largeurs.at(-1))])];
      variantes.set(url, await Promise.all(cibles.map(async (w) => {
        const nom = `${parse(url).name}-${w}.${empreinte}.webp`;
        garder.add(nom);
        if (!existsSync(join(out, nom))) {
          await sharp(octets).rotate().resize({ width: w }).webp({ quality: url.endsWith(".png") ? 90 : 76 }).toFile(join(out, nom));
          creees++;
        }
        return { w, url: "/img/" + nom };
      })));
    }));
    for (const f of readdirSync(out)) if (!garder.has(f)) rmSync(join(out, f));
    if (creees) console.log(`[images] ${creees} version(s) allégée(s) créée(s) dans public/img/`);
    return variantes;
  };

  let travail;
  const pret = () => (travail ??= generer());

  return {
    name: "images-allegees",
    buildStart: () => pret().then(() => {}),
    transformIndexHtml: {
      order: "pre",
      async handler(html) {
        const variantes = await pret();
        return html.replace(/<img\b[^>]*>/g, (tag) => {
          const liste = variantes.get(tag.match(/\ssrc="([^"]+)"/)?.[1]);
          if (!liste || /\ssrcset=/.test(tag)) return tag;
          const srcset = liste.map((v) => `${v.url} ${v.w}w`).join(", ");
          const sizes = /\ssizes=/.test(tag) ? "" : ` sizes="${/\sloading="lazy"/.test(tag) ? "auto, " : ""}${TAILLE_PAR_DEFAUT}"`;
          return tag.replace(/\s*\/?>$/, ` srcset="${srcset}"${sizes}>`);
        });
      },
    },
  };
}
