// Animations du site (hors showroom 3D) : titres mot à mot avec reflet chromé, photos qui se dévoilent,
// avant/après qui se montre tout seul, bandeau défilant, barre de lecture, boutons aimantés.
// Tout reste lisible sans JavaScript et se fige si l'utilisateur demande moins d'animations.

document.documentElement.classList.add("js-motion"); // avant toute mesure de mise en page
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
const outsideShowroom = (el) => !el.closest("[data-showroom]");

const show = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    e.target.setAttribute("data-shown", "");
    e.target.dispatchEvent(new CustomEvent("shown"));
    show.unobserve(e.target);
  }
}, { rootMargin: "0px 0px -10% 0px" });

// ---------- Titres : chaque mot monte de sous sa ligne, puis un reflet passe sur le chrome ----------
function splitWords(el) {
  let i = 0;
  const word = (content) => {
    const outer = document.createElement("span");
    outer.className = "w";
    const inner = document.createElement("span");
    inner.className = "w__i";
    inner.style.setProperty("--i", i++);
    inner.append(content);
    outer.append(inner);
    return outer;
  };
  const out = [];
  for (const node of [...el.childNodes]) {
    if (node.nodeType === Node.TEXT_NODE) {
      node.textContent.split(/( +)/).forEach((part) => {
        if (!part) return;
        out.push(/^ +$/.test(part) ? document.createTextNode(" ") : word(part));
      });
    } else if (node.nodeName === "BR") out.push(node);
    else out.push(word(node));
  }
  el.replaceChildren(...out);
  el.setAttribute("data-split", "");
}
document.querySelectorAll("h1.display, h2.display").forEach((h) => {
  if (!outsideShowroom(h)) return;
  splitWords(h);
  const box = h.closest("[data-reveal]");
  if (box) box.classList.add("is-split");
  show.observe(h);
});

// ---------- Apparitions en cascade : les éléments voisins arrivent l'un après l'autre ----------
const parents = new Set([...document.querySelectorAll("[data-reveal]")].filter(outsideShowroom).map((el) => el.parentElement));
parents.forEach((p) => {
  const kids = [...p.children].filter((c) => c.hasAttribute("data-reveal"));
  if (kids.length > 1) kids.forEach((c, i) => c.style.setProperty("--i", i));
});
document.querySelectorAll("[data-steps] > li").forEach((li, i) => li.style.setProperty("--i", i));

// ---------- Photos : un volet s'ouvre et l'image se pose en reculant légèrement ----------
document.querySelectorAll(".shot img").forEach((img) => {
  const media = document.createElement("div");
  media.className = "shot__media";
  img.replaceWith(media);
  media.append(img);
});
const wipeTargets = new Map();
const wipeWatch = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    for (const el of wipeTargets.get(e.target) || []) { el.setAttribute("data-shown", ""); el.dispatchEvent(new CustomEvent("shown")); }
    wipeWatch.unobserve(e.target);
  }
}, { rootMargin: "0px 0px -10% 0px" });
const wipes = [".compare", ".shot__media", ".page-head__media", ".option__media", ".work figure", ".slot"];
document.querySelectorAll(wipes.join(",")).forEach((el) => {
  if (!outsideShowroom(el)) return;
  el.setAttribute("data-wipe", "");
  const siblings = [...el.parentElement.parentElement.children];
  const i = el.matches(".shot__media, .work figure") ? Math.max(0, siblings.indexOf(el.parentElement)) % 4 : 0;
  el.style.setProperty("--i", i);
  // le volet fermé rend l'élément invisible aux yeux d'IntersectionObserver : on surveille son parent
  const host = el.parentElement;
  (wipeTargets.get(host) || wipeTargets.set(host, []).get(host)).push(el);
  wipeWatch.observe(host);
});

// ---------- En-têtes des pages intérieures ----------
document.querySelectorAll("[data-page-head]").forEach((h) => show.observe(h));

// ---------- Avant, après : la barre fait un aller-retour pour montrer qu'on peut la tirer ----------
const compare = document.querySelector("[data-compare]");
if (compare && !reduced) {
  const range = compare.querySelector("input");
  let touched = false;
  ["pointerdown", "keydown", "touchstart"].forEach((t) => range.addEventListener(t, () => { touched = true; }, { passive: true }));
  compare.addEventListener("shown", () => {
    const keys = [50, 18, 82, 50], seg = 900;
    let start = 0;
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
    const step = (now) => {
      if (touched) return;
      if (!start) start = now;
      const t = (now - start) / seg, k = Math.floor(t);
      if (k >= keys.length - 1) { range.value = 50; range.dispatchEvent(new Event("input")); return; }
      const a = keys[k], b = keys[k + 1];
      range.value = a + (b - a) * ease(t - k);
      range.dispatchEvent(new Event("input"));
      requestAnimationFrame(step);
    };
    setTimeout(() => requestAnimationFrame(step), 1300);
  }, { once: true });
}

// ---------- Chiffres de l'atelier : ceux qui sont connus comptent jusqu'à leur valeur ----------
document.querySelectorAll(".numbers .display").forEach((el) => {
  const m = el.textContent.match(/^(\d+)(.*)$/s);
  if (!m || reduced) return;
  const target = Number(m[1]), rest = m[2];
  const li = el.closest("li");
  const run = () => {
    const t0 = performance.now(), dur = 1600;
    const tick = (now) => {
      const t = Math.min(1, (now - t0) / dur);
      el.textContent = Math.round(target * (1 - (1 - t) ** 4)) + rest;
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  el.textContent = "0" + rest;
  const once = new IntersectionObserver(([e]) => { if (e.isIntersecting) { once.disconnect(); setTimeout(run, 200); } }, { rootMargin: "0px 0px -10% 0px" });
  once.observe(li);
});

// ---------- Bandeau défilant : avance tout seul, accélère et change de sens avec le défilement ----------
document.querySelectorAll("[data-marquee]").forEach((band) => {
  const track = band.querySelector(".marquee__track");
  const group = track.firstElementChild;
  for (let n = 0; n < 2; n++) track.append(group.cloneNode(true));
  if (reduced) return;
  let x = 0, dir = -1, boost = 0, lastY = scrollY, visible = false, last = 0;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { last = 0; requestAnimationFrame(loop); } }).observe(band);
  addEventListener("scroll", () => {
    const dy = scrollY - lastY; lastY = scrollY;
    if (dy) dir = dy > 0 ? -1 : 1;
    boost = Math.min(boost + Math.abs(dy) * 0.6, 900);
  }, { passive: true });
  function loop(now) {
    if (!visible) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
    boost *= Math.exp(-dt * 3);
    const w = group.offsetWidth;
    x += dir * (60 + boost) * dt;
    if (x <= -w) x += w;
    if (x > 0) x -= w;
    track.style.transform = `translate3d(${x}px,0,0)`;
    requestAnimationFrame(loop);
  }
});

// ---------- Barre de lecture tricolore en haut de l'écran ----------
const bar = document.createElement("div");
bar.className = "readbar";
bar.setAttribute("aria-hidden", "true");
document.body.append(bar);
let barQueued = false;
const setBar = () => {
  barQueued = false;
  const max = document.documentElement.scrollHeight - innerHeight;
  bar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
};
addEventListener("scroll", () => { if (!barQueued) { barQueued = true; requestAnimationFrame(setBar); } }, { passive: true });
addEventListener("resize", setBar);
setBar();

// ---------- Souris : boutons aimantés, photos qui s'inclinent ----------
if (finePointer && !reduced) {
  document.querySelectorAll(".btn--primary").forEach((b) => {
    b.addEventListener("pointermove", (e) => {
      const r = b.getBoundingClientRect();
      b.style.setProperty("--mx", `${((e.clientX - r.left) / r.width - 0.5) * 10}px`);
      b.style.setProperty("--my", `${((e.clientY - r.top) / r.height - 0.5) * 8}px`);
    });
    b.addEventListener("pointerleave", () => { b.style.setProperty("--mx", "0px"); b.style.setProperty("--my", "0px"); });
  });
  document.querySelectorAll(".shot, .work figure").forEach((card) => {
    card.addEventListener("pointermove", (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty("--ry", `${((e.clientX - r.left) / r.width - 0.5) * 7}deg`);
      card.style.setProperty("--rx", `${((e.clientY - r.top) / r.height - 0.5) * -6}deg`);
    });
    card.addEventListener("pointerleave", () => { card.style.setProperty("--rx", "0deg"); card.style.setProperty("--ry", "0deg"); });
  });
}
