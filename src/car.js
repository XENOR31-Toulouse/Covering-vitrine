// Scène 3D du haut de page : la voiture en studio, et la teinte qui se pose
// de l'avant vers l'arrière quand on choisit une finition.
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

export async function createCarScene({ canvas, host, reducedMotion, onReady }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(4.6, 1.35, -5.1);
  const target = new THREE.Vector3(0, 0.45, 0);

  // Sol : une tache de lumière douce sous la voiture, comme un studio photo
  const spot = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d"); const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    grd.addColorStop(0, "rgba(255,255,255,0.22)"); grd.addColorStop(0.5, "rgba(255,255,255,0.07)"); grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshBasicMaterial({ map: spot, transparent: true, depthWrite: false, toneMapped: false }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.001;
  scene.add(floor);

  // Carrosserie : MeshPhysicalMaterial dont la couleur et le rendu passent d'une finition à l'autre
  // le long de la voiture, avec une ligne de lumière là où le film se pose.
  const U = {
    uFromColor: { value: colorOf("mat") }, uToColor: { value: colorOf("mat") },
    uFrom: { value: paramsOf("mat") }, uTo: { value: paramsOf("mat") },
    uEdge: { value: 10 }, uSoft: { value: 0.04 }, uBand: { value: 0.06 }, uGlow: { value: 0 },
  };
  const body = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.5, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.05 });
  let axis = "z", axisMin = -2.3, axisMax = 2.3, axisSign = 1;
  body.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vAxis;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvAxis = ${axisSign.toFixed(1)} * transformed.${axis};`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
varying float vAxis;
uniform vec3 uFromColor; uniform vec3 uToColor; uniform vec4 uFrom; uniform vec4 uTo;
uniform float uEdge; uniform float uSoft; uniform float uBand; uniform float uGlow;`)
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
totalEmissiveRadiance += vec3(0.85, 0.9, 1.0) * band * uGlow;`);
  };

  const details = new THREE.MeshStandardMaterial({ color: 0xd8dbe0, metalness: 1, roughness: 0.35 });
  const darkTrim = new THREE.MeshStandardMaterial({ color: 0x0d0e10, metalness: 0.3, roughness: 0.5 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0a0b0d, metalness: 0.2, roughness: 0.02, transmission: 0.2, transparent: true, opacity: 0.82 });

  const draco = new DRACOLoader().setDecoderPath("/draco/");
  const loader = new GLTFLoader().setDRACOLoader(draco);
  const [gltf, aoTex] = await Promise.all([
    loader.loadAsync("/models/ferrari.glb"),
    new THREE.TextureLoader().loadAsync("/models/ferrari_ao.png"),
  ]);
  const car = gltf.scene.children[0];
  const bodyMesh = car.getObjectByName("body");
  bodyMesh.material = body;
  bodyMesh.geometry.computeBoundingBox();
  const bb = bodyMesh.geometry.boundingBox, size = bb.getSize(new THREE.Vector3());
  axis = size.x > size.z ? "x" : "z";
  // Le film part de l’avant : l’avant de ce modèle est du côté des z négatifs
  axisSign = 1;
  axisMin = Math.min(axisSign * bb.min[axis], axisSign * bb.max[axis]);
  axisMax = Math.max(axisSign * bb.min[axis], axisSign * bb.max[axis]);
  const span = axisMax - axisMin;
  U.uSoft.value = span * 0.008; U.uBand.value = span * 0.012;
  U.uEdge.value = axisMax + span;

  for (const n of ["rim_fl", "rim_fr", "rim_rr", "rim_rl", "trim"]) { const o = car.getObjectByName(n); if (o) o.material = details; }
  // pas de logos ni de jaune de marque : caches de roue, écussons et filets passent en noir
  car.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material && o.material.name;
    if (["blue", "yellow_trim", "centre"].includes(o.name) || m === "Ferrari_Yellow" || m === "_0098_DodgerBlue") o.material = darkTrim;
  });
  const g = car.getObjectByName("glass"); if (g) g.material = glass;

  // Ombre portée fournie avec le modèle
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.655 * 4, 1.3 * 4),
    new THREE.MeshBasicMaterial({ map: aoTex, blending: THREE.MultiplyBlending, toneMapped: false, transparent: true, premultipliedAlpha: true }),
  );
  shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = 2;
  car.add(shadow);

  const turntable = new THREE.Group();
  turntable.add(car);
  turntable.rotation.y = -0.35;
  scene.add(turntable);

  // ---------- Pose de la teinte ----------
  let current = "mat", sweep = null;
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const settle = () => {
    U.uFromColor.value.copy(U.uToColor.value); U.uFrom.value.copy(U.uTo.value);
    U.uEdge.value = axisMax + span; U.uGlow.value = 0; sweep = null;
  };
  function setFinish(name, { instant = false } = {}) {
    if (!FINISHES[name] || name === current) return;
    if (sweep) settle();
    current = name;
    U.uToColor.value = colorOf(name); U.uTo.value = paramsOf(name);
    if (instant || reducedMotion) { U.uFromColor.value.copy(U.uToColor.value); U.uFrom.value.copy(U.uTo.value); U.uEdge.value = axisMax + span; wake(); return; }
    // tant que le bord n'est pas passé, l'ancienne teinte reste visible derrière
    U.uEdge.value = axisMin - span * 0.05;
    sweep = { t0: performance.now(), dur: 1700 };
    wake();
  }

  // ---------- Rotation : à la main, sinon lentement toute seule ----------
  let dragging = false, lastX = 0, velocity = 0, idleSince = performance.now();
  canvas.addEventListener("pointerdown", (e) => { dragging = true; lastX = e.clientX; velocity = 0; canvas.setPointerCapture(e.pointerId); wake(); });
  canvas.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX; lastX = e.clientX;
    velocity = dx * 0.006; turntable.rotation.y += velocity; idleSince = performance.now(); wake();
  });
  const release = () => { dragging = false; idleSince = performance.now(); };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  // ---------- Taille et cadrage : la voiture à droite sur grand écran ----------
  let wide = true;
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    wide = w >= 960;
    // Plus l’écran est étroit, plus la voiture glisse à droite pour laisser le texte respirer
    const shift = wide ? w * (w < 1280 ? 0.6 : 0.47) : 0;
    camera.aspect = (w + shift) / h;
    camera.fov = wide ? 28 : 36;
    camera.setViewOffset(w + shift, h, 0, 0, w, h);
    camera.position.set(wide ? 7.4 : 6.6, wide ? 1.95 : 2.1, wide ? -8.3 : -7.4);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    wake();
  }
  new ResizeObserver(resize).observe(host);

  // ---------- Boucle : ne tourne que si la scène est visible ----------
  let visible = true, running = false, last = performance.now();
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) wake(); }).observe(host);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });
  function wake() { if (!running && visible && !document.hidden) { running = true; last = performance.now(); requestAnimationFrame(frame); } }
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    let moving = false;
    if (sweep) {
      const t = Math.min((now - sweep.t0) / sweep.dur, 1), k = ease(t);
      U.uEdge.value = axisMin - span * 0.05 + (span * 1.1) * k;
      U.uGlow.value = Math.sin(Math.PI * t) * 1.6;
      if (t >= 1) settle(); else moving = true;
    }
    if (!dragging) {
      if (Math.abs(velocity) > 0.0002) { turntable.rotation.y += velocity; velocity *= 0.94; moving = true; }
      else if (!reducedMotion && now - idleSince > 1200) { turntable.rotation.y += dt * 0.12; moving = true; }
    } else moving = true;
    renderer.render(scene, camera);
    if (moving && visible && !document.hidden) requestAnimationFrame(frame); else running = false;
  }

  resize();
  renderer.render(scene, camera);
  onReady?.();
  wake();
  return { setFinish, get current() { return current; } };
}
