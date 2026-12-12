import "./motion.js";
import "./effets.js";
import "./decor.js";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
document.documentElement.classList.add("js-motion");

// ---------- Navigation : fond qui se pose au défilement, menu mobile (toutes les pages) ----------
const nav = document.querySelector("[data-nav]");
const toggle = document.querySelector("[data-menu-toggle]");
const onScroll = () => nav.toggleAttribute("data-solid", window.scrollY > 40);
onScroll();
addEventListener("scroll", onScroll, { passive: true });
const closeMenu = () => { nav.removeAttribute("data-open"); toggle.setAttribute("aria-expanded", "false"); };
toggle.addEventListener("click", () => {
  const open = toggle.getAttribute("aria-expanded") !== "true";
  toggle.setAttribute("aria-expanded", String(open));
  nav.toggleAttribute("data-open", open);
});
document.querySelectorAll("#menu a").forEach((a) => a.addEventListener("click", closeMenu));
addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });

// ---------- Sous-menu des prestations : survol ou clic sur ordinateur, toujours déplié sur téléphone ----------
const sub = document.querySelector("[data-sub]");
if (sub) {
  const btn = sub.querySelector("button");
  const etroit = matchMedia("(max-width: 60rem)");
  const survol = matchMedia("(hover: hover) and (pointer: fine)");
  let timer;
  const setOpen = (open) => {
    clearTimeout(timer);
    if (etroit.matches) open = false; // sur téléphone la liste est déjà visible dans le menu
    sub.toggleAttribute("data-open", open);
    btn.setAttribute("aria-expanded", String(open || etroit.matches));
  };
  // à la souris le survol ouvre déjà : le clic ne doit pas refermer
  btn.addEventListener("click", () => setOpen(survol.matches || !sub.hasAttribute("data-open")));
  sub.addEventListener("pointerenter", () => { if (survol.matches) setOpen(true); });
  sub.addEventListener("pointerleave", () => { if (survol.matches) timer = setTimeout(() => setOpen(false), 180); });
  sub.addEventListener("focusout", (e) => { if (!sub.contains(e.relatedTarget)) setOpen(false); });
  addEventListener("click", (e) => { if (!sub.contains(e.target)) setOpen(false); });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && sub.hasAttribute("data-open")) { setOpen(false); btn.focus(); } });
  etroit.addEventListener("change", () => setOpen(false));
  setOpen(false);
}

// ---------- Apparitions au défilement ----------
const io = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.setAttribute("data-shown", ""); io.unobserve(e.target); }
}, { rootMargin: "0px 0px -12% 0px" });
document.querySelectorAll("[data-reveal], .footer .filet, .section > .container > .filet, [data-steps]").forEach((el) => io.observe(el));

// ---------- En-têtes des pages intérieures : le filet se trace à l'arrivée ----------
// Une page préparée d'avance par le navigateur (préchargement au survol) attend d'être affichée pour jouer son arrivée.
const affichee = (fn) => (document.prerendering ? document.addEventListener("prerenderingchange", fn, { once: true }) : fn());
document.querySelectorAll("[data-page-head]").forEach((h) => affichee(() => setTimeout(() => h.setAttribute("data-ready", ""), 60)));

// ---------- Accueil : le showroom, la voiture en 3D ----------
const showroom = document.querySelector("[data-showroom]");
const hero = document.querySelector("[data-hero]");
if (showroom && hero) {
  setTimeout(() => hero.setAttribute("data-ready", ""), 60);

  // La teinte se choisit en deux temps : une couleur, puis une finition. Les échantillons de finition prennent la couleur choisie.
  const teintes = showroom.querySelector(".teintes");
  const finishButtons = [...teintes.querySelectorAll("[data-finish]")];
  const colorButtons = [...teintes.querySelectorAll("[data-color]")];
  // La teinte en cours est nommée partout : en haut (démonstration ou choix du visiteur), dans la visite et à la finale
  const NOMS = { brillant: "brillant", mat: "mat", satine: "satiné", metallise: "métallisé", chrome: "chrome", carbone: "carbone" };
  const etat = teintes.querySelector("[data-teinte-etat]");
  const press = ({ color, finish }, demo = false) => {
    colorButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.color === color)));
    finishButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.finish === finish)));
    showroom.style.setProperty("--teinte", `var(--c-${color})`);
    const couleur = colorButtons.find((b) => b.dataset.color === color)?.title.toLowerCase() ?? color;
    const nom = `${couleur} ${NOMS[finish] ?? finish}`;
    document.querySelectorAll("[data-teinte-nom]").forEach((el) => { el.textContent = nom; });
    if (etat) etat.innerHTML = demo ? `Démonstration&nbsp;: <b>${nom}</b>. Choisissez la vôtre.` : `Votre teinte&nbsp;: <b>${nom}</b>`;
  };
  press({ color: "rouge", finish: "brillant" }, !reducedMotion);

  // Avancement du parcours des prestations : 0 en haut de page, +1 par prestation traversée.
  // Une prestation commence quand son texte entre par le bas de l'écran (la caméra se place pendant qu'il monte),
  // et finit quand il repart : l'effet se joue donc pendant qu'il est ancré. Elle s'achève quand la suivante entre.
  const steps = [...showroom.querySelectorAll("[data-step]")].filter((el) => el !== showroom);
  const visite = showroom.querySelector("[data-visite]");
  const etapes = [...visite.querySelectorAll(".visite__etapes li")];
  const railCount = etapes.length; // les prestations ; la finale vient après
  const compte = visite.querySelector("[data-visite-compte]"), nomEtape = visite.querySelector("[data-visite-nom]");
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const progress = () => {
    const h = innerHeight;
    return steps.reduce((p, el) => {
      const r = el.getBoundingClientRect();
      // le texte s'efface en repartant vers le haut, sur une petite moitié d'écran
      el.style.setProperty("--sortie", clamp01((h - r.height - r.top) / (h * 0.45)).toFixed(3));
      return p + clamp01((h - r.top) / r.height);
    }, 0);
  };
  let onProgress = () => {};
  const track = () => {
    const p = progress();
    const k = p > 0 ? Math.min(steps.length, Math.ceil(p)) : 0;
    showroom.dataset.step = String(k);
    showroom.style.setProperty("--tour", (Math.min(p, railCount) / railCount).toFixed(4));
    // chaque étape de la navigation se remplit à son tour ; sur téléphone, le compte dit où l'on en est
    etapes.forEach((li, i) => {
      li.style.setProperty("--rempli", clamp01(p - i).toFixed(3));
      const a = li.firstElementChild;
      if (i + 1 === k) a.setAttribute("aria-current", "step"); else a.removeAttribute("aria-current");
    });
    if (k > railCount) { compte.textContent = "Visite terminée"; nomEtape.textContent = ""; }
    else if (k > 0) { compte.textContent = `0${k} / 0${railCount}`; nomEtape.textContent = etapes[k - 1].textContent.replace(/^\s*\d+\s*/, ""); }
    onProgress(p);
  };
  // Un clic sur une étape y mène, l'effet déjà joué ; « Passer la visite » mène à la suite de la page
  const aller = (top) => scrollTo({ top, behavior: reducedMotion ? "auto" : "smooth" });
  visite.addEventListener("click", (e) => {
    const a = e.target.closest("a[href^='#']");
    const cible = a && document.querySelector(a.getAttribute("href"));
    if (!cible) return;
    e.preventDefault();
    const r = cible.getBoundingClientRect();
    aller(cible.matches("[data-step]") ? scrollY + r.top - innerHeight + r.height * 0.9 : scrollY + r.top);
  });
  addEventListener("scroll", track, { passive: true });
  addEventListener("resize", track);
  track();

  const hasWebGL = () => {
    try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
  };

  if (hasWebGL()) {
    const canvas = showroom.querySelector("[data-canvas]");
    import("./car.js").then(({ createCarScene }) =>
      createCarScene({ canvas, host: canvas.parentElement, reducedMotion, avoid: hero.querySelector("h1"), onReady: () => showroom.setAttribute("data-3d", "on") })
        .then((car) => {
          onProgress = (p) => car.scrub(p);
          track();
          // Démonstration : une teinte par finition, dans cet ordre
          const DEMO = [["rouge", "brillant"], ["anthracite", "mat"], ["gris", "satine"], ["bleu", "metallise"], ["blanc", "chrome"], ["noir", "carbone"]];
          let auto = !reducedMotion, timer = null, demo = 0;
          const choose = (look) => { car.setLook(look); press(car.current, auto); };
          const byHand = (look) => { auto = false; clearInterval(timer); choose(look); };
          // Intro : la voiture arrive en mat pendant que le studio s'allume, puis le rouge brillant se pose
          const first = { color: DEMO[0][0], finish: DEMO[0][1] };
          if (reducedMotion) choose(first); else setTimeout(() => { if (auto) choose(first); }, 1300);
          colorButtons.forEach((b) => b.addEventListener("click", () => byHand({ color: b.dataset.color })));
          finishButtons.forEach((b) => b.addEventListener("click", () => byHand({ finish: b.dataset.finish })));
          // Covering partiel : le toit et les rétroviseurs passent en noir brillant
          const topButton = showroom.querySelector("[data-top]");
          topButton?.addEventListener("click", () => {
            const on = topButton.getAttribute("aria-pressed") !== "true";
            topButton.setAttribute("aria-pressed", String(on));
            car.setTop(on);
          });
          // Tant qu'on ne touche à rien, les teintes défilent
          if (auto) timer = setInterval(() => {
            if (!auto || document.hidden || car.inTour || window.scrollY > innerHeight * 0.5) return;
            demo = (demo + 1) % DEMO.length;
            choose({ color: DEMO[demo][0], finish: DEMO[demo][1] });
          }, 5200);
        }))
      .catch((err) => { console.error(err); showroom.setAttribute("data-3d", "off"); });
  } else {
    showroom.setAttribute("data-3d", "off");
  }
}

// ---------- Avant, après ----------
const compare = document.querySelector("[data-compare]");
if (compare) {
  const range = compare.querySelector("input");
  const setPos = () => compare.style.setProperty("--pos", `${range.value}%`);
  range.addEventListener("input", setPos);
  setPos();
}

// ---------- Formulaire de devis : envoi à envoi-devis.php, qui transmet la demande par e-mail ----------
const form = document.querySelector("[data-form]");
const PHOTOS_MAX = 5, PHOTO_MAX = 8 * 1024 * 1024, TOTAL_MAX = 20 * 1024 * 1024;
if (form) {
  const note = form.querySelector("[data-form-note]");
  const submit = form.querySelector("[type=submit]");
  const label = submit.textContent;
  const openedAt = Date.now();
  const say = (text, error = false) => { note.textContent = text; note.toggleAttribute("data-error", error); };
  // Message d'erreur sous le champ (s'il a sa ligne prévue, aria-describedby) ; la page d'accueil n'en a pas
  const errLine = (el) => document.getElementById((el.getAttribute("aria-describedby") || "").split(" ")[0]);
  const erreur = (el, msg) => {
    el.setAttribute(el.matches("fieldset") ? "data-invalid" : "aria-invalid", "true");
    const line = errLine(el);
    if (line?.classList.contains("field__err")) line.textContent = msg ? `Erreur : ${msg}` : "";
  };
  const effacer = (el) => {
    if (el.matches("fieldset")) el.removeAttribute("data-invalid"); else el.setAttribute("aria-invalid", "false");
    const line = errLine(el);
    if (line?.classList.contains("field__err")) line.textContent = "";
  };

  // Devis en trois étapes (page Contact) : une étape à la fois, chacune vérifiée avant de passer à la suivante
  const etapes = form.hasAttribute("data-etapes") ? [...form.querySelectorAll("[data-etape]")] : [];
  const suivi = [...form.querySelectorAll("[data-etapes-suivi] li")];
  const resume = form.querySelector("[data-form-resume]");
  const NOMBRES = ["une", "deux", "trois", "quatre"];
  let etape = 0;
  const montrer = (i, focus = true) => {
    etape = i;
    etapes.forEach((fs, k) => { fs.hidden = k !== i; });
    suivi.forEach((li, k) => {
      li.toggleAttribute("data-fait", k < i);
      if (k === i) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
    });
    if (resume) resume.hidden = true;
    say("");
    if (!focus) return;
    etapes[i].querySelector(".etape__titre")?.focus({ preventScroll: true });
    const top = form.getBoundingClientRect().top;
    if (top < 90) scrollBy({ top: top - 110, behavior: reducedMotion ? "auto" : "smooth" });
  };
  const valider = (i) => {
    const fs = etapes[i], pb = [];
    fs.querySelectorAll("[data-requis]").forEach((el) => { if (!el.value.trim()) pb.push([el, el.dataset.requis]); });
    const annee = fs.querySelector("[name=annee]");
    if (annee?.value.trim() && !/^(19|20)\d{2}$/.test(annee.value.trim())) pb.push([annee, "l’année s’écrit sur quatre chiffres, par exemple 2021."]);
    const groupe = fs.querySelector("[data-prestations]");
    if (groupe && !groupe.querySelector("input:checked")) pb.push([groupe, "choisissez au moins une prestation."]);
    pb.forEach(([el, msg]) => erreur(el, msg));
    if (!pb.length) return true;
    resume.textContent = `Il manque ${NOMBRES[pb.length - 1] ?? pb.length} information${pb.length > 1 ? "s" : ""} pour continuer.`;
    resume.hidden = false;
    const first = pb[0][0];
    (first.matches("fieldset") ? first.querySelector("input") : first).focus();
    return false;
  };
  if (etapes.length) {
    form.classList.add("form--js");
    montrer(0, false);
    // Réponses reprises de l'accueil (1re étape) ou d'une page prestation : ?vehicule=…&prestation=covering&etape=2
    const params = new URLSearchParams(location.search);
    params.getAll("prestation").forEach((p) => {
      const box = form.querySelector(`input[name="prestations[]"][value="${CSS.escape(p)}"]`);
      if (box) box.checked = true;
    });
    ["vehicule", "annee", "projet"].forEach((n) => { const v = params.get(n)?.trim(); if (v && form.elements[n]) form.elements[n].value = v.slice(0, 1000); });
    const etape1 = etapes[0];
    const complete = form.elements.vehicule?.value.trim() && etape1.querySelector("[data-prestations] input:checked")
      && (!form.elements.annee?.value.trim() || /^(19|20)\d{2}$/.test(form.elements.annee.value.trim()));
    if (params.get("etape") === "2" && complete) {
      montrer(1, false);
      etapes[1].querySelector(".etape__titre")?.focus({ preventScroll: true });
    }
    form.addEventListener("click", (e) => {
      if (e.target.closest("[data-retour]")) montrer(Math.max(0, etape - 1));
      else if (e.target.closest("[data-suivant]")) {
        const passer = e.target.closest(".etape__passer");
        if (passer || valider(etape)) montrer(Math.min(etapes.length - 1, etape + 1));
      }
    });
  }

  // Ce qu'on peut vérifier avant d'envoyer ; le serveur revérifie tout
  const check = () => {
    let first = null;
    const mark = (field, bad) => { field.setAttribute("aria-invalid", String(bad)); if (bad && !first) first = field; };
    form.querySelectorAll("[required]").forEach((f) => mark(f, !f.value.trim()));
    const tel = form.elements.telephone;
    if (tel.value.trim() && !/^[0-9+().\s-]{6,30}$/.test(tel.value.trim())) mark(tel, true);
    const mail = form.elements.email;
    if (mail) mark(mail, !!mail.value.trim() && !mail.checkValidity());
    const nom = form.elements.nom;
    if (nom.getAttribute("aria-invalid") === "true") erreur(nom, "indiquez votre nom.");
    if (tel.getAttribute("aria-invalid") === "true") erreur(tel, tel.value.trim() ? "ce numéro semble incomplet." : "indiquez un numéro pour qu’on vous rappelle.");
    if (mail?.getAttribute("aria-invalid") === "true") erreur(mail, "vérifiez l’adresse e-mail.");
    if (first) {
      first.focus();
      return first === mail ? "Vérifiez l’adresse e-mail." : "Indiquez au moins votre nom et un numéro de téléphone valide.";
    }
    const files = [...(form.querySelector("[data-photos]")?.files || [])];
    if (files.length > PHOTOS_MAX) return "Cinq photos au maximum.";
    if (files.some((f) => !/^image\/(jpeg|png)$/.test(f.type))) return "Les photos doivent être au format JPG ou PNG.";
    if (files.some((f) => f.size > PHOTO_MAX)) return "Une photo est trop lourde (8 Mo au maximum).";
    if (files.reduce((t, f) => t + f.size, 0) > TOTAL_MAX) return "Les photos dépassent 20 Mo au total.";
    return "";
  };
  const reprendre = (e) => {
    const t = e.target;
    if (t.getAttribute("aria-invalid") === "true") effacer(t);
    const groupe = t.closest("fieldset[data-invalid]");
    if (groupe && t.checked) effacer(groupe);
    if (resume && !form.querySelector("[aria-invalid='true'], [data-invalid]")) resume.hidden = true;
  };
  form.addEventListener("input", reprendre);
  form.addEventListener("change", reprendre);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (form.hasAttribute("aria-busy")) return;
    // Entrée dans un champ d'une étape intermédiaire : on passe à l'étape suivante, on n'envoie pas
    if (etapes.length && etape < etapes.length - 1) {
      if (valider(etape)) montrer(etape + 1);
      return;
    }
    const problem = check();
    if (problem) return say(problem, true);
    const data = new FormData(form);
    // Succès : le formulaire laisse place à un message
    const done = (demo) => {
      const box = document.createElement("div");
      box.className = "form__done";
      box.setAttribute("role", "status");
      box.setAttribute("tabindex", "-1");
      box.innerHTML = `<svg class="check" viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M4 12.5l5 5L20 6.5"/></svg><h3>Demande envoyée</h3><p>Merci ${escapeHtml(data.get("nom").trim().split(/\s+/)[0])}, on a bien reçu votre demande. On vous rappelle au ${escapeHtml(data.get("telephone").trim())} pour en parler.</p>`
        + (demo ? `<p class="form__demo">Site de démonstration&nbsp;: cette demande n’a été envoyée à personne.</p>` : "");
      if (etapes.length) {
        const prestations = [...form.querySelectorAll("[name='prestations[]']:checked")].map((c) => c.closest("label").textContent.trim());
        const n = data.getAll("photos[]").filter((p) => p.size > 0).length;
        const vehicule = [data.get("vehicule")?.trim(), data.get("annee")?.trim()].filter(Boolean).join(", ");
        const ligne = (k, v) => `<div><dt>${k}</dt><dd>${escapeHtml(v)}</dd></div>`;
        box.classList.add("form__done--etapes");
        box.querySelector("h3").outerHTML = `<h2 class="display">Demande envoyée</h2>`;
        box.insertAdjacentHTML("beforeend", `<dl class="recap">${ligne("Véhicule", vehicule || "Non précisé")}${ligne("Prestations", prestations.join(", ") || "Non précisé")}${ligne("Photos", n ? `${n} ajoutée${n > 1 ? "s" : ""}` : "Aucune")}${ligne("Rappel au", data.get("telephone").trim())}</dl>
          <div class="actions"><a class="btn btn--primary" href="/">Retour à l’accueil</a><a class="btn btn--ghost" href="/realisations/">Voir les réalisations</a></div>`);
      }
      form.replaceChildren(box);
      box.focus();
    };
    // Démo sans PHP (envoiFormulaire: false dans site.config.js) : rien n'est envoyé
    if (!form.dataset.endpoint) return done(true);

    data.set("t", String(Date.now() - openedAt));
    data.set("page", location.pathname);
    form.setAttribute("aria-busy", "true");
    submit.disabled = true;
    submit.textContent = "Envoi en cours…";
    say("");
    try {
      const res = await fetch(form.dataset.endpoint, { method: "POST", body: data, headers: { accept: "application/json" } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.ok) throw new Error(body.erreur || "");
      done(false);
    } catch (err) {
      say(`${err.message || "L’envoi n’a pas abouti."} Réessayez dans un instant, ou appelez-nous directement.`, true);
      submit.disabled = false;
      submit.textContent = label;
      form.removeAttribute("aria-busy");
    }
  });
}
function escapeHtml(s) { return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`); }

// ---------- Accueil : mosaïque des réalisations, filtrée par prestation ----------
const mosaique = document.querySelector("[data-mosaique]");
const mFiltres = document.querySelector("[data-mosaique-filtres]");
if (mosaique && mFiltres) {
  mFiltres.hidden = false;
  const items = [...mosaique.children];
  const tout = document.querySelector("[data-mosaique-tout]");
  const texte = tout.textContent;
  const statut = document.createElement("p");
  statut.className = "visually-hidden";
  statut.setAttribute("aria-live", "polite");
  mosaique.after(statut);
  const buttons = [...mFiltres.querySelectorAll("[data-filter]")];
  buttons.forEach((b) => b.addEventListener("click", () => {
    const key = b.dataset.filter;
    buttons.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    const shown = items.filter((li) => {
      const ok = key === "tout" || li.dataset.cat === key;
      li.hidden = !ok;
      li.classList.remove("is-une");
      return ok;
    });
    shown[0]?.classList.add("is-une"); // la première affichée prend la grande place
    mosaique.dataset.n = String(shown.length);
    mosaique.scrollLeft = 0;
    tout.href = key === "tout" ? "/realisations/" : `/realisations/?filtre=${key}`;
    tout.textContent = key === "tout" ? texte : `Toutes les réalisations : ${b.textContent.trim().toLowerCase()}`;
    statut.textContent = `${shown.length} réalisation${shown.length > 1 ? "s" : ""} affichée${shown.length > 1 ? "s" : ""}.`;
  }));
}

// ---------- Accueil : 1re étape du devis, vérifiée ici ; la suite s'ouvre sur la page Contact ----------
const express = document.querySelector("[data-express]");
if (express) {
  const { vehicule, annee } = express.elements;
  const groupe = express.querySelector("[data-prestations]");
  const marquer = (el, msg) => {
    if (el.matches("fieldset")) el.toggleAttribute("data-invalid", !!msg);
    else el.setAttribute("aria-invalid", String(!!msg));
    const line = document.getElementById(el.getAttribute("aria-describedby"));
    if (line) line.textContent = msg ? `Erreur : ${msg}` : "";
  };
  express.addEventListener("submit", (e) => {
    const pb = [];
    if (!vehicule.value.trim()) pb.push([vehicule, vehicule.dataset.requis]);
    if (annee.value.trim() && !/^(19|20)\d{2}$/.test(annee.value.trim())) pb.push([annee, "l’année s’écrit sur quatre chiffres, par exemple 2021."]);
    if (!groupe.querySelector("input:checked")) pb.push([groupe, "choisissez au moins une prestation."]);
    [vehicule, annee, groupe].forEach((el) => marquer(el, ""));
    pb.forEach(([el, msg]) => marquer(el, msg));
    if (!pb.length) return;
    e.preventDefault();
    const first = pb[0][0];
    (first.matches("fieldset") ? first.querySelector("input") : first).focus();
  });
  const reprendre = (e) => {
    const el = e.target.closest("fieldset[data-invalid]") || (e.target.getAttribute("aria-invalid") === "true" ? e.target : null);
    if (el && (!el.matches("fieldset") || el.querySelector("input:checked"))) marquer(el, "");
  };
  express.addEventListener("input", reprendre);
  express.addEventListener("change", reprendre);
}

// ---------- Réalisations : filtre par prestation, gardé dans l'adresse (?filtre=covering) ----------
const filters = document.querySelector("[data-filters]");
const works = document.querySelector("[data-works]");
if (filters && works) {
  const buttons = [...filters.querySelectorAll("[data-filter]")];
  const items = [...works.children];
  const count = document.querySelector("[data-works-count]");
  const apply = (key, push) => {
    if (!buttons.some((b) => b.dataset.filter === key)) key = "tout";
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filter === key)));
    let n = 0;
    items.forEach((li) => { const show = key === "tout" || li.dataset.cat === key; li.hidden = !show; if (show) n++; });
    count.textContent = `${n} réalisation${n > 1 ? "s" : ""}`;
    if (push) {
      const url = new URL(location.href);
      if (key === "tout") url.searchParams.delete("filtre"); else url.searchParams.set("filtre", key);
      history.replaceState(null, "", url);
    }
  };
  buttons.forEach((b) => b.addEventListener("click", () => apply(b.dataset.filter, true)));
  apply(new URLSearchParams(location.search).get("filtre") || "tout", false);
}

const photos = document.querySelector("[data-photos]");
if (photos) {
  const label = document.querySelector("[data-photos-label]");
  const initial = label.textContent;
  const liste = document.querySelector("[data-vignettes]");
  const majLabel = () => {
    const n = photos.files.length;
    label.textContent = n === 0 ? initial : n > 5 ? `${n} photos choisies : 5 au maximum` : `${n} photo${n > 1 ? "s" : ""} choisie${n > 1 ? "s" : ""}`;
  };
  // Page Contact : on peut ajouter des photos en plusieurs fois, et retirer celles en trop
  let choisies = [];
  const vignettes = () => {
    liste.querySelectorAll("img").forEach((img) => URL.revokeObjectURL(img.src));
    liste.replaceChildren(...choisies.map((f, i) => {
      const li = document.createElement("li");
      li.className = "vignette";
      const img = new Image();
      img.src = URL.createObjectURL(f);
      img.alt = "";
      const b = document.createElement("button");
      b.type = "button";
      b.className = "vignette__retirer";
      b.setAttribute("aria-label", `Retirer ${f.name}`);
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
      b.addEventListener("click", () => { choisies.splice(i, 1); poser(); photos.focus(); });
      li.append(img, b);
      return li;
    }));
  };
  const poser = () => {
    const dt = new DataTransfer();
    choisies.forEach((f) => dt.items.add(f));
    photos.files = dt.files;
    majLabel();
    vignettes();
  };
  photos.addEventListener("change", () => {
    if (!liste || typeof DataTransfer !== "function") return majLabel();
    const nouvelles = [...photos.files].filter((f) => !choisies.some((c) => c.name === f.name && c.size === f.size));
    choisies = [...choisies, ...nouvelles];
    poser();
  });
}

// ---------- Mentions légales : le sommaire suit la lecture ----------
const toc = document.querySelector("[data-toc]");
if (toc) {
  const links = [...toc.querySelectorAll("a")];
  const mark = (id) => links.forEach((a) => a.toggleAttribute("aria-current", a.hash === `#${id}`));
  const seen = new Map();
  const tio = new IntersectionObserver((entries) => {
    for (const e of entries) seen.set(e.target.id, e.isIntersecting);
    const first = links.map((a) => a.hash.slice(1)).find((id) => seen.get(id));
    if (first) mark(first);
  }, { rootMargin: "-20% 0px -55% 0px" });
  links.forEach((a) => { const s = document.getElementById(a.hash.slice(1)); if (s) tio.observe(s); });
}
