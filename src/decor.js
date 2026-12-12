// Décor au défilement, hors showroom 3D : halos tricolores et grands titres en filigrane derrière les sections,
// phrase qui s'allume mot à mot, et galerie de l'accueil qui avance à l'horizontale pendant qu'on descend.
// Tout est décoratif : sans JavaScript la page reste complète, et rien ne bouge en mouvement réduit.

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- Progression : --p va de 0 (le bloc entre par le bas de l'écran) à 1 (il sort par le haut) ----------
// La valeur est posée sur les éléments de décor eux-mêmes, pas sur la section : le reste de la page n'est pas recalculé.
const suivis = new Map(); // bloc mesuré → éléments qui reçoivent --p
const visibles = new Set();
let attente = false;
const maj = () => {
  attente = false;
  const h = innerHeight;
  for (const bloc of visibles) {
    const r = bloc.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (h - r.top) / (h + r.height))).toFixed(4);
    for (const el of suivis.get(bloc)) el.style.setProperty("--p", p);
  }
};
const vue = new IntersectionObserver((entries) => {
  for (const e of entries) e.isIntersecting ? visibles.add(e.target) : visibles.delete(e.target);
  maj();
}, { rootMargin: "15% 0px" });
const suivre = (bloc, cibles) => { if (reduced) return; suivis.set(bloc, cibles); vue.observe(bloc); };
addEventListener("scroll", () => { if (!attente) { attente = true; requestAnimationFrame(maj); } }, { passive: true });
addEventListener("resize", maj);

// ---------- Halos et filigranes ----------
// Chaque section reçoit un halo bleu et rouge qui glisse doucement. Un grand mot au trait passe derrière :
// le titre de la page dans les en-têtes, ou le mot donné par data-ghost sur une section.
const decor = (el, classe, texte) => {
  const s = document.createElement("span");
  s.className = classe;
  s.setAttribute("aria-hidden", "true");
  if (texte) s.textContent = texte;
  return s;
};
// data-halo="aucun" : section intercalée sans halo, qui ne décale pas l'alternance des suivantes.
let n = 0;
document.querySelectorAll("main > .section, main > .page-head").forEach((sec) => {
  sec.classList.add("has-decor");
  const cibles = sec.dataset.halo === "aucun" ? [] : [decor(sec, n++ % 2 ? "halo halo--b" : "halo")];
  const mot = sec.dataset.ghost || (sec.matches(".page-head") ? sec.querySelector("h1")?.textContent.trim() : "");
  if (mot) cibles.push(decor(sec, "ghost", mot));
  sec.prepend(...cibles);
  suivre(sec, cibles);
});

// ---------- Phrase qui s'allume mot à mot ----------
document.querySelectorAll("[data-scrub]").forEach((el) => {
  if (reduced) return;
  const mots = el.textContent.trim().split(" ").filter(Boolean);
  el.replaceChildren(...mots.flatMap((m, i) => {
    const s = document.createElement("span");
    s.textContent = m;
    s.style.setProperty("--w", (i / mots.length).toFixed(3));
    return [s, " "];
  }));
  el.classList.add("is-scrub");
  suivre(el, [el]);
});

// ---------- Réalisations de l'accueil : sur ordinateur, la galerie avance à l'horizontale pendant qu'on descend ----------
// La section devient plus haute de la distance à parcourir, son contenu reste collé à l'écran, et la rangée glisse.
// Sur téléphone, ou en mouvement réduit, la galerie garde son défilement au doigt.
const hote = document.querySelector("[data-pin-host]");
if (hote && !reduced) {
  const pin = hote.querySelector(".pin");
  const gallery = hote.querySelector(".gallery");
  const large = matchMedia("(min-width: 60.0625rem) and (min-height: 36rem)");
  const ALLURE = 0.7; // hauteur de page parcourue pour une largeur de galerie : en dessous de 1, la galerie file plus vite
  let travel = 0, queued = false;
  const place = () => {
    queued = false;
    if (travel) pin.style.setProperty("--pin", Math.min(1, Math.max(0, -hote.getBoundingClientRect().top / (travel * ALLURE))).toFixed(4));
  };
  const mesure = () => {
    hote.toggleAttribute("data-pin", large.matches);
    hote.style.setProperty("--travel", "0");
    // distance à parcourir : jusqu'à ce que la dernière carte s'aligne sur la marge de droite
    const fin = gallery.lastElementChild.getBoundingClientRect().right - gallery.getBoundingClientRect().left + parseFloat(getComputedStyle(gallery).paddingLeft);
    travel = large.matches ? Math.max(0, Math.round(fin - gallery.clientWidth)) : 0;
    if (travel < 160) { travel = 0; hote.removeAttribute("data-pin"); } // tout tient à l'écran : rien à faire défiler
    hote.style.setProperty("--travel", String(travel));
    hote.style.setProperty("--run", String(Math.round(travel * ALLURE)));
    if (travel) gallery.removeAttribute("tabindex"); else gallery.setAttribute("tabindex", "0");
    place();
  };
  addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(place); } }, { passive: true });
  // Au clavier : la carte qui reçoit le focus est amenée à l'écran en déplaçant la page d'autant.
  gallery.addEventListener("focusin", (e) => {
    const carte = e.target.closest("li");
    if (!travel || !carte) return;
    const debut = hote.getBoundingClientRect().top + scrollY;
    const cible = debut + Math.min(travel, carte.offsetLeft - gallery.firstElementChild.offsetLeft) * ALLURE;
    requestAnimationFrame(() => scrollTo({ top: cible, behavior: "instant" })); // après le défilement que le navigateur fait de lui-même
  });
  addEventListener("resize", mesure);
  large.addEventListener("change", mesure);
  mesure();
}
