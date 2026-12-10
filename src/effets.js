// Effets des pages intérieures : échantillons qui accrochent la lumière, simulateur de teinte,
// photo à polir, impacts encaissés par le film, visionneuse des réalisations, petites touches
// sur l'atelier, le contact et la page 404.

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
const whenSeen = (el, fn, rootMargin = "0px 0px -15% 0px") => {
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); fn(); } }, { rootMargin });
  io.observe(el);
};
const ready = (img) => (img.complete && img.naturalWidth ? Promise.resolve() : new Promise((r) => img.addEventListener("load", r, { once: true })));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Tracés : coches et écussons se dessinent ----------
document.querySelectorAll(".checks .check path").forEach((p) => p.setAttribute("pathLength", "1"));
// les écussons gardent un trait de 2 px à toutes les tailles : leur longueur se mesure en pixels à l'écran
const shields = [...document.querySelectorAll(".shield")];
const measureShields = () => shields.forEach((svg) => {
  const k = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
  svg.querySelectorAll("path").forEach((p) => {
    p.style.transition = "none"; // la nouvelle longueur s'applique d'un coup, sans animation parasite
    p.style.setProperty("--len", `${Math.ceil(p.getTotalLength() * k) + 2}px`);
    void p.getBoundingClientRect();
    p.style.transition = "";
  });
});
measureShields();
addEventListener("resize", measureShields);
document.querySelectorAll(".checks").forEach((ul) => [...ul.children].forEach((li, i) => li.style.setProperty("--i", i)));
document.querySelectorAll(".stars").forEach((s) => [...s.children].forEach((svg, i) => svg.style.setProperty("--s", i)));

// ---------- Photo d'en-tête : légère profondeur au défilement ----------
const heads = [...document.querySelectorAll(".page-head__media")];
if (heads.length && !reduced) {
  let queued = false;
  const update = () => {
    queued = false;
    for (const f of heads) {
      const h = f.offsetHeight;
      f.style.setProperty("--py", `${Math.min(h * 0.045, Math.max(0, scrollY) * 0.12).toFixed(1)}px`);
    }
  };
  addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
  update();
}

// ---------- Échantillons : une source de lumière que la souris déplace ----------
const GLOSS = {
  brillant: [36, 0.75], mat: [95, 0.06], "satiné": [70, 0.28], "métallisé": [42, 0.6, "flake"], chrome: [20, 1],
  carbone: [55, 0.3, "weave"], polissage: [26, 0.9], "céramique": [32, 0.8, "beads"], "lavage complet": [60, 0.25],
};
document.querySelectorAll(".swatches").forEach((list) => {
  const hexes = [...list.querySelectorAll(".swatch__hex")];
  hexes.forEach((hex) => {
    const name = hex.parentElement.querySelector(".swatch__name")?.textContent.trim().toLowerCase();
    const [size, alpha, kind] = GLOSS[name] || [40, 0.55];
    hex.style.setProperty("--gs", `${size}%`);
    hex.style.setProperty("--ga", alpha);
    if (kind) hex.classList.add(`is-${kind}`);
  });
  let visible = false, pointer = null, lastMove = 0, lx = 0, ly = 0, t0 = performance.now();
  if (fine) addEventListener("pointermove", (e) => { pointer = [e.clientX, e.clientY]; lastMove = performance.now(); }, { passive: true });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) requestAnimationFrame(loop); }).observe(list);
  function loop(now) {
    if (!visible) return;
    const r = list.getBoundingClientRect();
    let tx, ty;
    const near = pointer && now - lastMove < 2500 && pointer[1] > r.top - 200 && pointer[1] < r.bottom + 200;
    if (near) [tx, ty] = pointer;
    else if (reduced) { tx = r.left + r.width * 0.3; ty = r.top; }
    else {
      const t = (now - t0) / 1000;
      tx = r.left + r.width * (0.5 + 0.45 * Math.sin(t * 0.55));
      ty = r.top + r.height * (0.25 + 0.3 * Math.sin(t * 0.9));
    }
    lx += (tx - lx) * 0.12; ly += (ty - ly) * 0.12;
    for (const hex of hexes) {
      const b = hex.getBoundingClientRect();
      const u = (lx - b.left) / b.width, v = (ly - b.top) / b.height;
      hex.style.setProperty("--lx", `${(u * 100).toFixed(1)}%`);
      hex.style.setProperty("--ly", `${(v * 100).toFixed(1)}%`);
      if (!reduced) {
        hex.style.setProperty("--ry", `${Math.max(-14, Math.min(14, (u - 0.5) * 10)).toFixed(2)}deg`);
        hex.style.setProperty("--rx", `${Math.max(-14, Math.min(14, (0.5 - v) * 8)).toFixed(2)}deg`);
      }
    }
    requestAnimationFrame(loop);
  }
});

// ---------- Vitres teintées : on choisit une teinte, la vue depuis l'habitacle s'assombrit ----------
const tint = document.querySelector("[data-tint-demo]");
if (tint) {
  const TEINTES = [
    { vlt: 70, law: "Autorisé à l’avant" },
    { vlt: 50, law: "Vitres arrière et lunette" },
    { vlt: 35, law: "Vitres arrière et lunette" },
    { vlt: 20, law: "Vitres arrière et lunette" },
    { vlt: 5, law: "Vitres arrière et lunette" },
  ];
  const items = [...tint.parentElement.querySelectorAll(".swatch")];
  const film = tint.querySelector(".tint-demo__film");
  const out = { name: tint.querySelector("[data-tint-name]"), vlt: tint.querySelector("[data-tint-vlt]"), law: tint.querySelector("[data-tint-law]") };
  let auto = !reduced, current = 0;
  const buttons = items.map((li, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "swatch__btn";
    b.append(...li.childNodes);
    li.append(b);
    b.addEventListener("click", () => { auto = false; select(i); });
    return b;
  });
  function select(i) {
    current = i;
    const t = TEINTES[i] || TEINTES[0];
    buttons.forEach((b, k) => b.setAttribute("aria-pressed", String(k === i)));
    film.style.opacity = (1 - Math.pow(t.vlt / 100, 0.75)).toFixed(3);
    out.name.textContent = buttons[i].querySelector(".swatch__name").textContent;
    out.vlt.textContent = `Environ ${t.vlt} % de lumière`;
    out.law.textContent = t.law;
    tint.toggleAttribute("data-front-ok", i === 0);
  }
  select(0);
  whenSeen(tint, async () => {
    // Démonstration : la teinte fonce d'un cran à la fois, puis revient au plus clair
    for (const i of [1, 2, 3, 4, 0]) {
      await wait(1100);
      if (!auto) return;
      select(i);
    }
  });
}

// ---------- Esthétique : la photo arrive terne et rayée, on la polit à la souris ou au doigt ----------
const polishFig = document.querySelector("[data-polish]");
if (polishFig) setupPolish(polishFig);
async function setupPolish(fig) {
  const img = fig.querySelector("img");
  await ready(img);
  const canvas = document.createElement("canvas");
  canvas.className = "polish";
  canvas.setAttribute("aria-hidden", "true");
  const hint = document.createElement("p");
  hint.className = "polish__hint";
  hint.textContent = fine ? "Passez la souris pour polir" : "Frottez la photo du doigt";
  fig.append(canvas, hint);
  const ctx = canvas.getContext("2d");
  const GRID = 24;
  let W = 0, H = 0, dpr = 1, cells = new Uint8Array(GRID * GRID), cleared = 0, done = false, started = false, last = null;

  const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  function paint() {
    const r = fig.getBoundingClientRect();
    dpr = Math.min(2, devicePixelRatio || 1);
    W = canvas.width = Math.round(r.width * dpr);
    H = canvas.height = Math.round(r.height * dpr);
    const s = Math.max(W / img.naturalWidth, H / img.naturalHeight);
    const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
    ctx.globalCompositeOperation = "source-over";
    ctx.filter = "saturate(0.35) contrast(0.72) brightness(0.7) blur(1.5px)";
    ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
    ctx.filter = "none";
    ctx.fillStyle = "rgba(175, 172, 165, 0.16)";
    ctx.fillRect(0, 0, W, H);
    // micro-rayures en cercles, comme sous un néon d'atelier
    const rand = rng(11);
    ctx.lineWidth = 0.8 * dpr;
    for (let k = 0; k < 7; k++) {
      const cx = rand() * W, cy = rand() * H;
      for (let j = 0; j < 46; j++) {
        const rad = 12 * dpr + rand() * Math.max(W, H) * 0.4, a0 = rand() * Math.PI * 2;
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.04 + rand() * 0.09})`;
        ctx.beginPath(); ctx.arc(cx, cy, rad, a0, a0 + 0.25 + rand() * 0.8); ctx.stroke();
      }
    }
    for (let k = 0; k < 260; k++) { // poussières
      ctx.fillStyle = `rgba(230, 225, 215, ${0.1 + rand() * 0.25})`;
      ctx.fillRect(rand() * W, rand() * H, (0.6 + rand() * 1.4) * dpr, (0.6 + rand() * 1.4) * dpr);
    }
    cells.fill(0); cleared = 0;
  }
  function dab(x, y) {
    const R = Math.max(46, Math.min(W, H) / dpr * 0.11) * dpr;
    ctx.globalCompositeOperation = "destination-out";
    const g = ctx.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, "rgba(0,0,0,0.9)"); g.addColorStop(0.6, "rgba(0,0,0,0.5)"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
    // suivi de la surface polie sur une grille grossière
    const cr = R * 0.6, gx0 = Math.max(0, Math.floor((x - cr) / W * GRID)), gx1 = Math.min(GRID - 1, Math.floor((x + cr) / W * GRID));
    const gy0 = Math.max(0, Math.floor((y - cr) / H * GRID)), gy1 = Math.min(GRID - 1, Math.floor((y + cr) / H * GRID));
    for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
      const k = gy * GRID + gx;
      if (cells[k] < 3 && ++cells[k] === 3) cleared++;
    }
    if (!done && cleared / cells.length > 0.5) finish();
  }
  function stroke(x, y) {
    if (last) {
      const dx = x - last[0], dy = y - last[1], n = Math.ceil(Math.hypot(dx, dy) / (14 * dpr));
      for (let i = 1; i <= n; i++) dab(last[0] + (dx * i) / n, last[1] + (dy * i) / n);
    } else dab(x, y);
    last = [x, y];
  }
  function finish() {
    done = true;
    fig.setAttribute("data-polished", "");
    hint.textContent = "Comme neuve.";
    setTimeout(() => hint.setAttribute("data-gone", ""), 2200);
  }
  const local = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };
  canvas.addEventListener("pointermove", (e) => {
    if (done) return;
    if (e.pointerType !== "mouse" && !e.pressure) return;
    if (!started) { started = true; hint.setAttribute("data-gone", ""); }
    stroke(...local(e));
  });
  canvas.addEventListener("pointerdown", (e) => e.preventDefault());
  canvas.addEventListener("pointerleave", () => { last = null; });
  canvas.addEventListener("pointerup", () => { last = null; });
  new ResizeObserver(() => { if (!started && !done) paint(); }).observe(fig);
  if (reduced) return;
  // Démonstration : un passage de polisseuse en spirale au centre, pour montrer le geste
  whenSeen(fig, async () => {
    await wait(2300);
    if (started || done) return;
    const t0 = performance.now(), dur = 1300;
    const step = (now) => {
      if (started) { last = null; return; }
      const t = Math.min(1, (now - t0) / dur), a = t * Math.PI * 3.2, rad = (0.05 + 0.1 * t) * Math.min(W, H);
      stroke(W * 0.5 + Math.cos(a) * rad, H * 0.48 + Math.sin(a) * rad);
      if (t < 1) requestAnimationFrame(step); else last = null;
    };
    requestAnimationFrame(step);
  }, "0px");
}

// ---------- Film de protection : chaque clic lance un gravillon, le film encaisse ----------
const impactFig = document.querySelector("[data-impact]");
if (impactFig) {
  let count = 0, touched = false;
  const hint = document.createElement("p");
  hint.className = "impact__hint";
  hint.textContent = fine ? "Cliquez sur la photo : le film encaisse" : "Touchez la photo : le film encaisse";
  const tally = document.createElement("p");
  tally.className = "impact__tally";
  tally.setAttribute("aria-live", "polite");
  impactFig.append(hint, tally);
  const hit = (x, y) => {
    count++;
    tally.textContent = `${count} impact${count > 1 ? "s" : ""} encaissé${count > 1 ? "s" : ""}, peinture intacte`;
    impactFig.setAttribute("data-hit", "");
    const at = (el) => { el.style.left = `${x}px`; el.style.top = `${y}px`; impactFig.append(el); return el; };
    for (const cls of ["impact__flash", "impact__ring", "impact__wave"]) {
      const el = at(document.createElement("span"));
      el.className = cls;
      el.addEventListener("animationend", () => el.remove(), { once: true });
    }
    if (reduced) return;
    for (let i = 0; i < 9; i++) {
      const chip = at(document.createElement("span"));
      chip.className = "impact__chip";
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3, v = 40 + Math.random() * 70;
      const dx = Math.cos(a) * v, dy = Math.sin(a) * v;
      chip.animate([
        { transform: "translate(-50%, -50%) rotate(0deg)", opacity: 1 },
        { transform: `translate(calc(-50% + ${dx * 0.6}px), calc(-50% + ${dy * 0.6}px)) rotate(${200 * Math.random()}deg)`, opacity: 1, offset: 0.45 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 70}px)) rotate(${400 * Math.random()}deg)`, opacity: 0 },
      ], { duration: 700 + Math.random() * 300, easing: "cubic-bezier(.2,.7,.4,1)" }).finished.then(() => chip.remove());
    }
  };
  impactFig.addEventListener("click", (e) => {
    touched = true;
    hint.setAttribute("data-gone", "");
    const r = impactFig.getBoundingClientRect();
    hit(e.clientX - r.left, e.clientY - r.top);
  });
  if (!reduced) whenSeen(impactFig, async () => {
    await wait(2300);
    for (const [u, v] of [[0.32, 0.58], [0.68, 0.44], [0.5, 0.7]]) {
      if (touched) return;
      hit(impactFig.offsetWidth * u, impactFig.offsetHeight * v);
      await wait(650);
    }
  }, "0px");
}

// ---------- Réalisations : le tri glisse, une photo s'ouvre en grand ----------
const works = document.querySelector("[data-works]");
const filters = document.querySelector("[data-filters]");
if (works && filters && !reduced) {
  filters.addEventListener("click", (e) => {
    if (!e.target.closest("[data-filter]")) return;
    const before = new Map([...works.children].filter((li) => !li.hidden).map((li) => [li, li.getBoundingClientRect()]));
    requestAnimationFrame(() => {
      [...works.children].filter((li) => !li.hidden).forEach((li, i) => {
        const was = before.get(li), now = li.getBoundingClientRect();
        if (was) {
          const dx = was.left - now.left, dy = was.top - now.top, sx = was.width / now.width, sy = was.height / now.height;
          if (dx || dy || sx !== 1 || sy !== 1) li.animate([{ transformOrigin: "0 0", transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` }, { transformOrigin: "0 0", transform: "none" }], { duration: 600, easing: "cubic-bezier(.16,1,.3,1)" });
        } else {
          li.animate([{ opacity: 0, transform: "translateY(24px) scale(.96)" }, { opacity: 1, transform: "none" }], { duration: 600, delay: i * 40, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" });
        }
      });
    });
  }, true);
}
if (works) {
  const box = document.createElement("dialog");
  box.className = "lightbox";
  box.setAttribute("aria-label", "Photo agrandie");
  box.innerHTML = `<figure class="lightbox__fig"><img alt=""><figcaption></figcaption>
      <div class="lb-compare" hidden>
        <img class="lb-compare__avant" alt="">
        <span class="compare__tag compare__tag--before" aria-hidden="true">Avant</span>
        <span class="compare__tag compare__tag--after" aria-hidden="true">Après</span>
        <span class="lb-compare__trait" aria-hidden="true"></span>
        <input type="range" min="0" max="100" value="50" step="0.5" aria-label="Position du curseur avant, après">
      </div></figure>
    <button type="button" class="lightbox__btn lightbox__close" aria-label="Fermer" autofocus><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    <button type="button" class="lightbox__btn lightbox__prev" aria-label="Photo précédente"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
    <button type="button" class="lightbox__btn lightbox__next" aria-label="Photo suivante"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
    <p class="lightbox__count" aria-live="polite"></p>`;
  document.body.append(box);
  const big = box.querySelector(".lightbox__fig > img"), cap = box.querySelector("figcaption"), count = box.querySelector(".lightbox__count");
  const figs = () => [...works.children].filter((li) => !li.hidden).map((li) => li.querySelector("figure"));
  // Avant, après : la photo « avant » se pose exactement sur la photo agrandie, coupée au curseur
  const cmp = box.querySelector(".lb-compare"), cmpImg = cmp.querySelector("img"), cmpRange = cmp.querySelector("input");
  let cmpDemo = 0;
  const setPos = (v) => { cmp.style.setProperty("--pos", `${v}%`); cmpRange.value = v; };
  const fitCompare = () => {
    if (cmp.hidden) return;
    Object.assign(cmp.style, { left: `${big.offsetLeft}px`, top: `${big.offsetTop}px`, width: `${big.offsetWidth}px`, height: `${big.offsetHeight}px` });
  };
  const demoCompare = () => {
    cancelAnimationFrame(cmpDemo);
    if (reduced) return setPos(50);
    const keys = [[0, 50], [700, 22], [1500, 78], [2200, 50]], t0 = performance.now() + 350;
    const step = (now) => {
      const t = now - t0;
      if (t >= 0) {
        const k = keys.findIndex(([at]) => at > t);
        if (k === -1) return setPos(50);
        const [a, va] = keys[k - 1] ?? keys[0], [b, vb] = keys[k], u = (t - a) / (b - a), e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
        setPos(va + (vb - va) * e);
      }
      cmpDemo = requestAnimationFrame(step);
    };
    cmpDemo = requestAnimationFrame(step);
  };
  cmpRange.addEventListener("input", () => { cancelAnimationFrame(cmpDemo); setPos(cmpRange.value); });
  cmpRange.addEventListener("pointerdown", () => cancelAnimationFrame(cmpDemo));
  addEventListener("resize", fitCompare);
  let index = 0;
  const show = (i, dir = 0) => {
    const list = figs();
    index = (i + list.length) % list.length;
    const f = list[index], src = f.querySelector("img");
    // La vignette, déjà chargée, s'affiche tout de suite à la taille de la visionneuse ;
    // la version assez fine pour l'écran prend sa place dès qu'elle est arrivée.
    const petit = src.currentSrc || src.src;
    const large = src.srcset.split(",").map((c) => c.trim().split(/\s+/)).find(([u]) => u && petit.endsWith(u))?.[1];
    big.sizes = "100vw";
    big.src = petit;
    if (large) {
      big.srcset = `${petit} ${large}`;
      const pre = new Image();
      pre.sizes = "100vw";
      pre.srcset = src.srcset;
      pre.decode().then(() => { if (figs()[index] === f) big.srcset = src.srcset; }, () => {});
    } else big.removeAttribute("srcset");
    big.alt = src.alt;
    cap.innerHTML = f.querySelector("figcaption").innerHTML;
    count.textContent = `${index + 1} / ${list.length}`;
    cancelAnimationFrame(cmpDemo);
    cmp.hidden = !f.dataset.avant;
    if (f.dataset.avant) {
      cmpImg.src = f.dataset.avant;
      setPos(50);
      ready(big).then(() => requestAnimationFrame(() => { fitCompare(); demoCompare(); }));
    }
    if (dir && !reduced) [big, cmp].forEach((el) => el.animate([{ opacity: 0, transform: `translateX(${dir * 40}px)` }, { opacity: 1, transform: "none" }], { duration: 420, easing: "cubic-bezier(.16,1,.3,1)" }));
  };
  const morph = (fn) => {
    if (!document.startViewTransition || reduced) return fn();
    const root = document.documentElement;
    root.classList.add("vt-photo");
    const t = document.startViewTransition(fn);
    t.ready.catch(() => {});
    t.finished.then(() => root.classList.remove("vt-photo"), () => root.classList.remove("vt-photo"));
    return t;
  };
  const open = (f) => {
    const thumb = f.querySelector("img");
    thumb.style.viewTransitionName = "photo";
    morph(() => {
      thumb.style.viewTransitionName = "";
      show(figs().indexOf(f));
      big.style.viewTransitionName = "photo";
      box.showModal();
    });
  };
  const close = () => {
    const f = figs()[index];
    morph(() => {
      big.style.viewTransitionName = "";
      box.close();
      if (f) f.querySelector("img").style.viewTransitionName = "photo";
    })?.finished?.then(() => { if (f) f.querySelector("img").style.viewTransitionName = ""; });
    if (!document.startViewTransition || reduced) f?.querySelector("img").style.removeProperty("view-transition-name");
  };
  works.querySelectorAll("figure").forEach((f) => {
    f.setAttribute("tabindex", "0");
    f.setAttribute("role", "button");
    f.setAttribute("aria-label", `Agrandir : ${f.querySelector("img").alt}`);
    f.addEventListener("click", () => open(f));
    f.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(f); } });
  });
  box.querySelector(".lightbox__close").addEventListener("click", close);
  box.querySelector(".lightbox__prev").addEventListener("click", () => show(index - 1, -1));
  box.querySelector(".lightbox__next").addEventListener("click", () => show(index + 1, 1));
  box.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  box.addEventListener("click", (e) => { if (e.target === box) close(); });
  box.addEventListener("keydown", (e) => {
    if (e.target === cmpRange) return; // les flèches déplacent le curseur avant, après
    if (e.key === "ArrowLeft") show(index - 1, -1);
    if (e.key === "ArrowRight") show(index + 1, 1);
  });
  let x0 = null;
  box.addEventListener("pointerdown", (e) => { x0 = e.target.closest(".lb-compare") ? null : e.clientX; });
  box.addEventListener("pointerup", (e) => {
    if (x0 === null) return;
    const dx = e.clientX - x0; x0 = null;
    if (Math.abs(dx) > 50) show(index + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
  });
}

// ---------- Contact : dépôt de photos qui réagit, repère de la carte qui pulse ----------
document.querySelectorAll(".dropzone").forEach((dz) => {
  let depth = 0;
  dz.addEventListener("dragenter", () => { depth++; dz.setAttribute("data-drag", ""); });
  dz.addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; dz.removeAttribute("data-drag"); } });
  dz.addEventListener("drop", () => { depth = 0; dz.removeAttribute("data-drag"); });
  dz.querySelector("input")?.addEventListener("change", () => { dz.removeAttribute("data-added"); void dz.offsetWidth; dz.setAttribute("data-added", ""); });
});
document.querySelectorAll(".slot.map").forEach((m) => {
  for (let i = 0; i < 2; i++) { const p = document.createElement("span"); p.className = "map__pulse"; p.style.animationDelay = `${i * 1.2}s`; m.append(p); }
});

// ---------- De la teinte essayée au devis : le lien suit la finition, et pré-remplit le formulaire ----------
const teintes = document.querySelector(".teintes");
const homeForm = document.querySelector("#contact [data-form]");
if (teintes && homeForm) {
  const NOMS = { brillant: "brillant", mat: "mat", satine: "satiné", metallise: "métallisé", chrome: "chrome", carbone: "carbone" };
  const link = document.createElement("a");
  link.className = "teintes__devis";
  link.href = "#contact";
  link.innerHTML = `<span>Un devis pour ce <b>rouge brillant</b>&nbsp;?</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;
  (teintes.querySelector(".teintes__hint") ?? teintes.lastElementChild).after(link);
  const word = link.querySelector("b");
  const pressed = (attr) => teintes.querySelector(`[${attr}][aria-pressed="true"]`);
  let current = "rouge brillant";
  const sync = () => {
    const couleur = pressed("data-color"), finition = pressed("data-finish");
    if (!couleur || !finition) return;
    const name = `${couleur.textContent.trim().toLowerCase()} ${NOMS[finition.dataset.finish] ?? finition.dataset.finish}`;
    if (name === current) return;
    current = name;
    word.previousSibling.nodeValue = /^[aeiou]/.test(name) ? "Un devis pour cet " : "Un devis pour ce "; // cet orange, cet anthracite
    word.textContent = name;
    word.classList.remove("is-new"); void word.offsetWidth; word.classList.add("is-new");
  };
  new MutationObserver(sync).observe(teintes, { subtree: true, attributes: true, attributeFilter: ["aria-pressed"] });
  sync();
  link.addEventListener("click", () => {
    const { prestation, projet, nom } = homeForm.elements;
    if (prestation) prestation.value = "covering";
    const partiel = teintes.querySelector("[data-top]")?.getAttribute("aria-pressed") === "true";
    const line = `Covering ${current}${partiel ? ", toit et rétros en noir brillant" : ""}.`;
    // on n'écrase jamais ce que le visiteur a tapé lui-même
    if (projet && (!projet.value.trim() || projet.value === projet.dataset.auto)) { projet.value = line; projet.dataset.auto = line; }
    [prestation, projet].forEach((el) => {
      const f = el?.closest(".field");
      if (f) { f.classList.remove("is-prefilled"); void f.offsetWidth; f.classList.add("is-prefilled"); }
    });
    setTimeout(() => nom?.focus({ preventScroll: true }), 900);
  });
}

// ---------- Barre du bas sur téléphone : appeler, demander un devis ----------
// Elle se range quand un bouton de devis est déjà à l'écran : premier écran, showroom, formulaire, pied de page.
const callbar = document.querySelector("[data-callbar]");
if (callbar) {
  const tel = (callbar.dataset.tel || "").trim();
  const telBtn = callbar.querySelector("[data-callbar-tel]");
  const devisBtn = callbar.querySelector("[data-callbar-devis]");
  if (tel) telBtn.href = "tel:" + tel.replace(/[^\d+]/g, "");
  else telBtn.remove();
  if (location.pathname.startsWith("/contact")) devisBtn.remove();
  else if (homeForm) devisBtn.href = "#contact";
  if (!callbar.querySelector("a")) callbar.remove();
  else {
    const visible = new Set();
    const update = () => callbar.classList.toggle("is-shown", visible.size === 0 && scrollY > innerHeight * 0.5);
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => (e.isIntersecting ? visible.add(e.target) : visible.delete(e.target)));
      update();
    });
    document.querySelectorAll("[data-showroom], [data-page-head], [data-form], .footer").forEach((el) => io.observe(el));
    addEventListener("scroll", update, { passive: true });
  }
}

// ---------- Prestation suivante : au clic, la photo du volet devient l'en-tête de la page d'arrivée ----------
const suite = document.querySelector("[data-suite]");
if (suite) {
  const photo = suite.querySelector("img");
  const enTetes = () => document.querySelectorAll(".page-head__media");
  let parti = false;
  suite.addEventListener("click", () => { parti = true; });
  // juste avant de quitter la page : c'est la photo du volet, et non celle du haut, qui fait le voyage
  addEventListener("pageswap", (e) => {
    if (!parti || !e.viewTransition) return;
    enTetes().forEach((m) => { m.style.viewTransitionName = "none"; });
    photo.style.viewTransitionName = "visuel";
  });
  // retour en arrière : la page retrouve son état normal
  addEventListener("pageshow", () => {
    parti = false;
    enTetes().forEach((m) => m.style.removeProperty("view-transition-name"));
    photo.style.removeProperty("view-transition-name");
  });
}
