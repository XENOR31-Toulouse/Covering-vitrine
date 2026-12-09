// Scène 3D de l'accueil : la voiture en studio.
// En haut de page, on essaie les finitions (la teinte se pose de l'avant vers l'arrière).
// Plus bas, la voiture reste à l'écran et chaque prestation se pose dessus au fil du défilement :
// covering, film de protection, vitres teintées, puis la lumière du studio pour l'esthétique.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

// Rendu de chaque finition : rugosité, métal, vernis (clearcoat) et rugosité du vernis
export const FINISHES = {
  brillant: { token: "--f-brillant", rough: 0.16, metal: 0.1, cc: 1, ccr: 0.03 },
  mat: { token: "--f-mat", rough: 0.78, metal: 0.05, cc: 0, ccr: 0.6 },
  satine: { token: "--f-satine", rough: 0.42, metal: 0.4, cc: 0.35, ccr: 0.3 },
  metallise: { token: "--f-metallise", rough: 0.26, metal: 0.85, cc: 1, ccr: 0.04 },
  chrome: { token: "--f-chrome", rough: 0.03, metal: 1, cc: 0.4, ccr: 0.02 },
  carbone: { token: "--f-carbone", rough: 0.32, metal: 0.5, cc: 1, ccr: 0.04 },
};

const css = getComputedStyle(document.documentElement);
const colorOf = (name) => new THREE.Color(css.getPropertyValue(FINISHES[name].token).trim()).convertSRGBToLinear();
const paramsOf = (name) => { const f = FINISHES[name]; return new THREE.Vector4(f.rough, f.metal, f.cc, f.ccr); };

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * (3 - 2 * t);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const lerp = (a, b, t) => a + (b - a) * t;
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Cadrages du parcours : distance (1 = cadrage du haut de page), hauteur de caméra, point visé,
// décalage latéral (pour garder la voiture dans le cadre en gros plan), rotation de la voiture.
// 0 = haut de page, puis une pose par prestation.
const POSES = [
  null,
  { dist: 0.86, y: 1.5, ty: 0.42, pan: 0, rot: -1.05 }, // covering : trois quarts avant, le film court sur tout le flanc
  { dist: 0.62, y: 0.75, ty: 0.4, pan: 0.3, rot: -0.45 }, // film de protection : au ras de la face avant
  { dist: 0.74, y: 2.0, ty: 0.6, pan: 0.15, rot: 1.9 }, // vitres teintées : trois quarts arrière, en surplomb, sur la lunette et les vitres arrière
  { dist: 0.8, y: 1.3, ty: 0.42, pan: 0.1, rot: 1.35 }, // esthétique : de profil, les reflets glissent sur le flanc
];

export async function createCarScene({ canvas, host, reducedMotion, onReady }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = reducedMotion ? 1 : 0;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  const target = new THREE.Vector3(0, 0.45, 0);

  // Sol : une tache de lumière douce sous la voiture, comme un studio photo
  const spot = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d"); const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    grd.addColorStop(0, "rgba(255,255,255,0.22)"); grd.addColorStop(0.5, "rgba(255,255,255,0.07)"); grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const floorMat = new THREE.MeshBasicMaterial({ map: spot, transparent: true, depthWrite: false, toneMapped: false, opacity: reducedMotion ? 1 : 0 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.001;
  scene.add(floor);

  // Carrosserie : MeshPhysicalMaterial dont la couleur et le rendu passent d'une finition à l'autre
  // le long de la voiture, avec une ligne de lumière là où le film se pose.
  const U = {
    uFromColor: { value: colorOf("mat") }, uToColor: { value: colorOf("mat") },
    uFrom: { value: paramsOf("mat") }, uTo: { value: paramsOf("mat") },
    uEdge: { value: 10 }, uSoft: { value: 0.04 }, uBand: { value: 0.06 }, uGlow: { value: 0 },
    uGlowColor: { value: new THREE.Color(0.85, 0.9, 1.0) }, uPattern: { value: 0 },
  };
  const body = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.5, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.05 });
  let axis = "x";
  body.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vAxis;\nvarying vec3 vPos;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvAxis = transformed.${axis};\nvPos = transformed;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
varying float vAxis;
uniform vec3 uFromColor; uniform vec3 uToColor; uniform vec4 uFrom; uniform vec4 uTo;
uniform float uEdge; uniform float uSoft; uniform float uBand; uniform float uGlow; uniform vec3 uGlowColor; uniform float uPattern;
varying vec3 vPos;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
float side = smoothstep(uEdge - uSoft, uEdge + uSoft, vAxis);
diffuseColor.rgb = mix(uToColor, uFromColor, side);`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(uTo.x, uFrom.x, side);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = mix(uTo.y, uFrom.y, side);")
      .replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoat = mix(uTo.z, uFrom.z, side);
material.clearcoatRoughness = clamp(mix(uTo.w, uFrom.w, side), 0.0, 1.0);
#endif`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
float band = exp(-pow((vAxis - uEdge) / uBand, 2.0));
totalEmissiveRadiance += uGlowColor * band * uGlow;
// film de protection : une trame fine scintille autour du bord pendant que le film se pose
vec2 q = vec2(vPos.x, vPos.y + vPos.z) * 16.0;
float g = min(abs(fract(q.x) - 0.5), min(abs(fract(q.x * 0.5 + q.y * 0.866) - 0.5), abs(fract(-q.x * 0.5 + q.y * 0.866) - 0.5)));
float grid = 1.0 - smoothstep(0.0, 0.05, g);
float halo = exp(-pow((vAxis - uEdge) / (uBand * 5.0), 2.0));
totalEmissiveRadiance += uGlowColor * uPattern * grid * halo * uGlow * 1.4;`);
  };

  // Vitres : la teinte glisse de la lunette vers l'avant et s'arrête au montant central :
  // lunette et vitres arrière foncées, vitres avant et pare-brise clairs (sauf la bande pare-soleil),
  // comme l'impose la loi.
  const G = { uTint: { value: 0 }, uRear: { value: 2.3 }, uSplit: { value: 0 }, uBelt: { value: 0.85 }, uStrip: { value: 1.25 } };
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x2a3240, metalness: 0.1, roughness: 0.02, transparent: true, opacity: 0.32, depthWrite: false });
  glass.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, G);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGlass;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlass = transformed;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGlass; uniform float uTint; uniform float uRear; uniform float uSplit; uniform float uBelt; uniform float uStrip;")
      .replace("#include <color_fragment>", `#include <color_fragment>
float front = mix(uRear, uSplit, uTint);
float rear = smoothstep(front - 0.06, front + 0.06, vGlass.z) * step(uBelt, vGlass.y);
float strip = (1.0 - step(uSplit - 0.4, vGlass.z)) * smoothstep(uStrip - 0.02, uStrip + 0.02, vGlass.y) * smoothstep(0.0, 0.25, uTint);
float k = uTint > 0.0 ? max(rear, strip) : 0.0;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.002), k);
diffuseColor.a = mix(diffuseColor.a, 0.96, k);`);
  };

  const draco = new DRACOLoader().setDecoderPath("/draco/");
  const loader = new GLTFLoader().setDRACOLoader(draco);
  const gltf = await loader.loadAsync("/models/mercedes.glb");

  // Toutes les pièces passent dans un même repère « voiture » : centrée, posée au sol, l'avant vers
  // les z négatifs, à la taille du studio. Les effets (film, vitres) se repèrent ainsi le long de z.
  const car = new THREE.Group();
  const meshes = [];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const m of meshes) {
    m.geometry.applyMatrix4(m.matrixWorld);
    m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.set(1, 1, 1);
    car.add(m);
  }
  const raw = new THREE.Box3().setFromObject(car);
  const center = raw.getCenter(new THREE.Vector3());
  const k = 4.6 / (raw.max.z - raw.min.z);
  for (const m of meshes) {
    m.geometry.translate(-center.x, -raw.min.y, -center.z);
    m.geometry.rotateY(Math.PI);
    m.geometry.scale(k, k, k);
    m.geometry.computeBoundingBox(); m.geometry.computeBoundingSphere();
    const name = m.material?.name;
    if (name === "sw222_paint") m.material = body;
    else if (name === "sw222_glass" || name === "sw222_glass.007") { m.material = glass; m.renderOrder = 1; }
  }
  axis = "z";
  const bb = new THREE.Box3().setFromObject(car);
  const axisMin = bb.min.z, axisMax = bb.max.z;
  const span = axisMax - axisMin;
  U.uSoft.value = span * 0.008; U.uBand.value = span * 0.012;
  U.uEdge.value = axisMax + span;
  G.uRear.value = axisMax;

  // Ombre douce sous la voiture
  const shadowTex = (() => {
    const c = document.createElement("canvas"); c.width = 128; c.height = 256;
    const g = c.getContext("2d"); const grd = g.createRadialGradient(64, 128, 10, 64, 128, 128);
    grd.addColorStop(0, "rgba(0,0,0,0.85)"); grd.addColorStop(0.55, "rgba(0,0,0,0.5)"); grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 128, 256);
    return new THREE.CanvasTexture(c);
  })();
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry((bb.max.x - bb.min.x) * 1.25, span * 1.12),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, toneMapped: false }),
  );
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.002; shadow.renderOrder = 0;
  car.add(shadow);

  const turntable = new THREE.Group();
  turntable.add(car);
  turntable.rotation.y = -0.35;
  scene.add(turntable);

  // ---------- Pose de la teinte (haut de page) ----------
  let current = "mat", sweep = null;
  const settle = () => {
    U.uFromColor.value.copy(U.uToColor.value); U.uFrom.value.copy(U.uTo.value);
    U.uEdge.value = axisMax + span; U.uGlow.value = 0; U.uPattern.value = 0; sweep = null;
  };
  function setFinish(name, { instant = false } = {}) {
    if (!FINISHES[name] || name === current || tour) return;
    if (sweep) settle();
    current = name;
    U.uToColor.value = colorOf(name); U.uTo.value = paramsOf(name);
    if (instant || reducedMotion) { settle(); wake(); return; }
    // tant que le bord n'est pas passé, l'ancienne teinte reste visible derrière
    U.uEdge.value = axisMin - span * 0.05;
    U.uGlowColor.value.setRGB(0.85, 0.9, 1.0); U.uBand.value = span * 0.012;
    sweep = { t0: performance.now(), dur: 1700 };
    wake();
  }

  // ---------- Parcours des prestations, piloté par le défilement ----------
  // p va de 0 (haut de page) à 4 (fin de l'esthétique). Chaque prestation occupe une unité :
  // la caméra rejoint sa pose sur la première moitié, l'effet se joue sur la suite.
  let pTarget = 0, p = 0, tour = null;
  const look = { dist: 1, y: 0, ty: 0.45, pan: 0, rot: -0.35 };
  const A = { color: new THREE.Color(), params: new THREE.Vector4() };
  const B = { color: new THREE.Color(), params: new THREE.Vector4() };
  const F = { color: new THREE.Color(), params: new THREE.Vector4() };
  const paint = (from, to, e, glow, glowColor, band) => {
    U.uFromColor.value.copy(from.color); U.uFrom.value.copy(from.params);
    U.uToColor.value.copy(to.color); U.uTo.value.copy(to.params);
    U.uEdge.value = axisMin - span * 0.05 + span * 1.1 * e;
    U.uGlow.value = e > 0 && e < 1 ? Math.sin(Math.PI * e) * glow : 0;
    U.uGlowColor.value.setRGB(...glowColor); U.uBand.value = span * band; U.uPattern.value = 0;
  };
  function enterTour() {
    if (sweep) settle();
    dragging = false; velocity = 0;
    // la teinte du haut de page devient la teinte « avant » ; le covering pose une teinte franche
    const to = current === "metallise" ? "brillant" : "metallise";
    A.color.copy(colorOf(current)); A.params.copy(paramsOf(current));
    B.color.copy(colorOf(to)); B.params.copy(paramsOf(to));
    // film de protection : même teinte, vernis plus profond et plus net
    F.color.copy(B.color); F.params.set(B.params.x * 0.45, B.params.y, 1, 0.01);
    tour = { rot: wrapAngle(turntable.rotation.y) };
  }
  function leaveTour() {
    tour = null;
    U.uFromColor.value.copy(A.color); U.uToColor.value.copy(A.color);
    U.uFrom.value.copy(A.params); U.uTo.value.copy(A.params);
    U.uEdge.value = axisMax + span; U.uGlow.value = 0;
    G.uTint.value = 0; envTour = 0; exposureBoost = 0;
    idleSince = performance.now();
  }
  let envTour = 0, exposureBoost = 0;
  function applyTour(q) {
    const k = Math.min(4, Math.max(1, Math.ceil(q)));
    const t = clamp01(q - (k - 1));
    // caméra : de la pose précédente à celle de la prestation
    const m = easeInOut(clamp01(t / 0.5));
    const from = k === 1 ? { dist: 1, y: base.y, ty: 0.45, pan: 0, rot: tour.rot } : POSES[k - 1];
    const to = POSES[k];
    look.dist = lerp(from.dist, to.dist, m);
    look.y = lerp(from.y, to.y, m);
    look.ty = lerp(from.ty, to.ty, m);
    look.pan = wide ? lerp(from.pan, to.pan, m) : 0;
    look.rot = from.rot + wrapAngle(to.rot - from.rot) * m;
    // effet de la prestation
    const e = smooth(clamp01((t - 0.3) / 0.55));
    if (k === 1) paint(A, B, e, 1.5, [0.85, 0.9, 1.0], 0.012);
    else if (k === 2) { paint(B, F, e, 0.55, [0.6, 0.8, 1.0], 0.02); U.uPattern.value = 1; }
    else if (k === 3) paint(F, F, 1, 0, [1, 1, 1], 0.012);
    else {
      // esthétique : un trait de lumière repasse de l'arrière vers l'avant
      paint(F, F, 1, 0, [1, 1, 1], 0.012);
      U.uEdge.value = axisMax + span * 0.05 - span * 1.1 * e;
      U.uGlow.value = e > 0 && e < 1 ? Math.sin(Math.PI * e) * 0.9 : 0;
      U.uGlowColor.value.setRGB(1, 0.92, 0.8); U.uBand.value = span * 0.006;
    }
    G.uTint.value = k < 3 ? 0 : k === 3 ? e : 1;
    // esthétique : les lumières du studio tournent autour de la voiture
    envTour = k === 4 ? e * Math.PI * 1.2 : 0;
    exposureBoost = k === 4 ? Math.sin(Math.PI * e) * 0.2 : 0;
  }
  function scrub(value) {
    pTarget = Math.min(4, Math.max(0, value));
    wake();
  }

  // ---------- Rotation : à la main, sinon lentement toute seule ----------
  let dragging = false, lastX = 0, velocity = 0, idleSince = performance.now();
  canvas.addEventListener("pointerdown", (e) => { if (tour) return; dragging = true; lastX = e.clientX; velocity = 0; canvas.setPointerCapture(e.pointerId); wake(); });
  canvas.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX; lastX = e.clientX;
    velocity = dx * 0.006; turntable.rotation.y += velocity; idleSince = performance.now(); wake();
  });
  const release = () => { dragging = false; idleSince = performance.now(); };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  // ---------- Reflets qui suivent la souris : les lumières du studio glissent sur la carrosserie ----------
  let pointerTarget = 0, pointer = 0;
  if (!reducedMotion && matchMedia("(pointer: fine)").matches) {
    addEventListener("pointermove", (e) => { pointerTarget = (e.clientX / innerWidth - 0.5) * 2; wake(); }, { passive: true });
  }

  // ---------- Taille et cadrage ----------
  // Grand écran : la voiture à droite, le texte à gauche. Téléphone : la voiture dans le haut de l'écran.
  let wide = true;
  const base = { d: 11.12, y: 1.95, dir: new THREE.Vector2(7.4, -8.3).normalize() };
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    wide = w >= 960;
    const shift = wide ? w * (w < 1280 ? 0.6 : 0.47) : 0;
    const lift = wide ? 0 : h * 0.34;
    camera.aspect = (w + shift) / (h + lift);
    camera.fov = wide ? 28 : 34;
    camera.setViewOffset(w + shift, h + lift, 0, lift, w, h);
    camera.updateProjectionMatrix();
    // écran étroit : plus il est haut et fin, plus la caméra recule pour que la voiture tienne en largeur
    base.d = wide ? 11.12 : 9.9 * (1 + (1 - Math.min(w / h, 1)) * 1.05);
    base.y = wide ? 1.95 : 2.1;
    if (!tour) look.y = base.y;
    wake();
  }
  new ResizeObserver(resize).observe(host);

  // ---------- Boucle : ne tourne que si la scène est visible et que quelque chose bouge ----------
  let visible = true, running = false, last = performance.now(), intro = null;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) wake(); }).observe(host);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });
  function wake() { if (!running && visible && !document.hidden) { running = true; last = performance.now(); requestAnimationFrame(frame); } }

  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    let moving = false;

    // défilement lissé : la voiture suit la page sans à-coups, même à la molette
    if (reducedMotion) p = pTarget > 0 ? Math.ceil(pTarget - 1e-6) : 0;
    else if (Math.abs(pTarget - p) > 0.0004) { p += (pTarget - p) * (1 - Math.exp(-dt * 6)); moving = true; }
    else p = pTarget;

    if (p > 0.0005) {
      if (!tour) enterTour();
      applyTour(p);
      turntable.rotation.y = look.rot;
    } else {
      if (tour) leaveTour();
      look.dist = 1; look.y = base.y; look.ty = 0.45; look.pan = 0;
      if (sweep) {
        const t = Math.min((now - sweep.t0) / sweep.dur, 1), k = easeInOut(t);
        U.uEdge.value = axisMin - span * 0.05 + (span * 1.1) * k;
        U.uGlow.value = Math.sin(Math.PI * t) * 1.6;
        if (t >= 1) settle(); else moving = true;
      }
      if (!dragging) {
        if (Math.abs(velocity) > 0.0002) { turntable.rotation.y += velocity; velocity *= 0.94; moving = true; }
        else if (!reducedMotion && now - idleSince > 1200) { turntable.rotation.y += dt * 0.12; moving = true; }
      } else moving = true;
    }

    // allumage du studio au chargement : la lumière monte, la caméra s'approche
    let dolly = 0;
    if (intro) {
      const t = clamp01((now - intro) / 2400), k = easeOut(t);
      scene.environmentIntensity = k; floorMat.opacity = k;
      dolly = (1 - k) * 0.22;
      if (t < 1) moving = true; else intro = null;
    }

    if (Math.abs(pointerTarget - pointer) > 0.001) { pointer += (pointerTarget - pointer) * (1 - Math.exp(-dt * 3)); moving = true; }
    scene.environmentRotation.y = pointer * 0.45 + envTour;
    renderer.toneMappingExposure = 1.05 + exposureBoost;

    const d = base.d * look.dist * (1 + dolly);
    // décalage latéral : caméra et point visé glissent ensemble vers la droite de l'image
    const px = base.dir.y * look.pan, pz = -base.dir.x * look.pan;
    camera.position.set(base.dir.x * d + px, look.y, base.dir.y * d + pz);
    target.set(px, look.ty, pz);
    camera.lookAt(target);

    renderer.render(scene, camera);
    if (moving && visible && !document.hidden) requestAnimationFrame(frame); else running = false;
  }

  resize();
  if (!reducedMotion) intro = performance.now();
  running = true; last = performance.now(); frame(last);
  onReady?.();
  return { setFinish, scrub, get current() { return current; }, get inTour() { return !!tour; } };
}
