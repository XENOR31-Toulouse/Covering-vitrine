// Scène 3D de l'accueil : la voiture en studio.
// En haut de page, on essaie les finitions (la teinte se pose de l'avant vers l'arrière).
// Plus bas, la voiture reste à l'écran et passe à l'atelier au fil du défilement, dans l'ordre des travaux :
// esthétique (la préparation), covering, film de protection, vitres teintées.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { HorizontalBlurShader } from "three/examples/jsm/shaders/HorizontalBlurShader.js";
import { VerticalBlurShader } from "three/examples/jsm/shaders/VerticalBlurShader.js";

// La teinte se choisit en deux temps : une couleur (jetons --c-* de tokens.css) et une finition.
// Rendu de chaque finition : rugosité, métal, vernis (clearcoat) et rugosité du vernis.
// lift : part des reflets dont les zones sombres sont éclaircies. Le chrome est un miroir : dans un
// studio sombre il ne renverrait presque que du noir, alors ses ombres sont relevées pour qu'il reste argenté.
// weave : trame tissée du carbone. flake : paillettes du métallisé, qui accrochent la lumière sous le vernis.
export const FINISHES = {
  brillant: { rough: 0.16, metal: 0.1, cc: 1, ccr: 0.03 },
  mat: { rough: 0.78, metal: 0.05, cc: 0, ccr: 0.6 },
  satine: { rough: 0.45, metal: 0.15, cc: 0.35, ccr: 0.3 },
  metallise: { rough: 0.26, metal: 0.85, cc: 1, ccr: 0.04, flake: 1 },
  chrome: { rough: 0.03, metal: 1, cc: 0.4, ccr: 0.02, lift: 1 },
  carbone: { rough: 0.32, metal: 0.5, cc: 1, ccr: 0.04, weave: 1 },
};
export const COLORS = ["rouge", "orange", "vert", "bleu", "blanc", "gris", "anthracite", "noir"];

const css = getComputedStyle(document.documentElement);
// (THREE.Color convertit déjà la couleur CSS vers l'espace de travail linéaire)
const colorOf = (name) => new THREE.Color(css.getPropertyValue(`--c-${name}`).trim());
const paramsOf = (name) => { const f = FINISHES[name]; return new THREE.Vector4(f.rough, f.metal, f.cc, f.ccr); };
// Effets propres à la finition : reflets relevés, trame, paillettes. Le dernier (voile de poussière) sert au parcours.
const fxOf = (name) => { const f = FINISHES[name]; return new THREE.Vector4(f.lift ?? 0, f.weave ?? 0, f.flake ?? 0, 0); };

// Film de protection : nombre de gravillons qui viennent rebondir sur la face avant
const STONES = 7;
// Anneaux lumineux : largeur de leur halo et rayon du tube, en mètres, puis éclat du tube (un néon est bien
// plus lumineux que le blanc de l'écran : son reflet reste vif même aminci par une surface vue de biais)
const RING_HALO = 0.4, RING_TUBE = 0.026, RING_LIGHT = 60;
// Carbone : largeur d'une mèche à l'écran, en pixels, quand la voiture est cadrée comme en haut de page
const WEAVE_PX = 1.6;

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * (3 - 2 * t);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const lerp = (a, b, t) => a + (b - a) * t;
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Cadrages du parcours : distance (1 = cadrage du haut de page), hauteur de caméra, point visé,
// rotation de la voiture. 0 = haut de page, puis une pose par prestation.
// Selon la taille de l'écran, chaque cadrage est ensuite recentré et reculé si besoin (voir fit()).
const POSES = [
  null,
  { dist: 0.8, y: 1.3, ty: 0.42, rot: 1.35 }, // esthétique : de profil, les reflets glissent sur le flanc
  { dist: 0.86, y: 1.5, ty: 0.42, rot: -1.05 }, // covering : trois quarts avant, le film court sur tout le flanc
  { dist: 0.62, y: 0.75, ty: 0.4, rot: -0.45 }, // film de protection : au ras de la face avant
  { dist: 0.74, y: 2.0, ty: 0.6, rot: 1.9 }, // vitres teintées : trois quarts arrière, en surplomb, sur la lunette et les vitres arrière
  // finale : la voiture se tourne vers nous, plan large un peu bas, comme une photo de catalogue. La caméra
  // passe d'abord par un gros plan sur le phare (voir applyTour). rot : l'angle du gros plan, la voiture
  // tournée de façon à ne laisser que le vide du studio derrière le texte ; fitRot : l'angle où elle
  // s'arrête, de trois quarts, celui qui sert à la cadrer
  { dist: 1.02, y: 1.15, ty: 0.4, rot: -0.95, fitRot: -0.2 },
];
const STEPS = POSES.length - 1; // prestations, puis la finale

// Direction de la caméra vue de dessus (x, z) : elle regarde toujours la voiture depuis ce côté du studio
const CAMERA_DIR = new THREE.Vector2(7.4, -8.3).normalize();

// Anneaux lumineux suspendus derrière et au-dessus de la voiture, comme dans un showroom.
// La caméra les voit de loin et d'assez bas : à plat, ils se réduiraient à un trait. Ils sont donc
// inclinés vers elle. back : distance derrière la voiture (vu de la caméra), side : décalage vers la
// droite de l'image, y : hauteur du centre, r : rayon, tilt : inclinaison.
const RINGS = [
  { back: 2.4, side: 0.2, y: 2.16, r: 1.15, tilt: 0.5 }, // le grand, juste derrière la voiture
  { back: 6.9, side: -1.5, y: 2.61, r: 0.95, tilt: 0.5 }, // plus loin, à gauche : il passe derrière le grand
  { back: 3.4, side: 2.4, y: 2.36, r: 0.7, tilt: 0.6 }, // le petit, à droite
  // le même plafond se poursuit au-dessus de la voiture et de la caméra : en haut de page ces deux-là sont
  // hors cadre, on ne les voit que par leur reflet sur le capot, les ailes et le pare-brise
  { back: -0.6, side: 0.3, y: 4.4, r: 1.5, tilt: 0 },
  { back: -4.5, side: -1.6, y: 4.2, r: 1.1, tilt: 0 },
];
// Reflet des anneaux, calculé rayon par rayon dans le repère de la caméra (l'environnement du studio, flou
// et vu d'un seul point, ne donnerait qu'un voile). p : le point de la carrosserie, r : le rayon réfléchi,
// blur : l'étalement du reflet, en angle. uRingC : centre et rayon, uRingN : axe et allumage.
// ringSpread : l'angle que balaie le rayon réfléchi d'un pixel à l'autre. Ajouté à l'étalement, il élargit et
// pâlit un trait plus fin qu'un pixel au lieu de le laisser scintiller ou se hacher en pointillés.
const RING_GLSL = `
uniform vec4 uRingC[${RINGS.length}]; uniform vec4 uRingN[${RINGS.length}];
float ringSpread(vec3 r) { return max(length(dFdx(r)), length(dFdy(r))); }
float ringGlint(vec3 p, vec3 r, float blur, float spread) {
  float sum = 0.0;
  for (int i = 0; i < ${RINGS.length}; i++) {
    vec3 c = uRingC[i].xyz, n = uRingN[i].xyz;
    // h : point du rayon le plus proche de l'anneau, q : point de l'anneau le plus proche du rayon. On part de
    // l'endroit où le rayon traverse le plan de l'anneau (ou, s'il le longe, du point le plus proche du centre).
    float dn = dot(r, n), t = abs(dn) > 0.03 ? dot(c - p, n) / dn : -1.0;
    vec3 h = p + r * (t > 0.0 ? t : max(dot(c - p, r), 0.0)), f, q;
    for (int k = 0; k < 2; k++) {
      f = h - c; f -= n * dot(f, n);
      q = c + uRingC[i].w * normalize(f + 1e-5);
      h = p + r * max(dot(q - p, r), 0.0);
    }
    // écart entre le rayon et le tube, en angle vu depuis la carrosserie
    float far = max(distance(q, p), 0.05), s = distance(q, h) / far;
    float w0 = ${RING_TUBE.toFixed(3)} / far, w = w0 + blur + spread;
    sum += uRingN[i].w * (w0 / w) * exp(-s * s / (w * w));
  }
  // sur une arête (bord de portière, jonc), le rayon part dans tous les sens d'un pixel à l'autre : pas de reflet
  return sum * ${RING_LIGHT.toFixed(1)} * (1.0 - smoothstep(0.1, 0.35, spread));
}`;
const placeRing = (o, { back, side, y, tilt }) => {
  // vu de dessus : away s'éloigne de la caméra, right va vers la droite de l'image
  const away = new THREE.Vector3(-CAMERA_DIR.x, 0, -CAMERA_DIR.y), right = new THREE.Vector3(CAMERA_DIR.y, 0, -CAMERA_DIR.x);
  o.position.copy(away).multiplyScalar(back).addScaledVector(right, side).setY(y);
  // l'anneau est dessiné à plat dans son plan (x, y) : le bord le plus loin de la caméra remonte
  const up = away.clone().multiplyScalar(Math.cos(tilt)).setY(Math.sin(tilt));
  o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, new THREE.Vector3().crossVectors(right, up)));
  return o;
};

// Studio photo : une pièce sombre, un grand softbox au plafond et de longues bandes de lumière
// sur les côtés. Ce sont elles qui tracent les reflets nets le long de la carrosserie.
function studioEnvironment(facing) {
  const env = new THREE.Scene();
  // murs sombres, un peu plus clairs vers l'horizon : le chrome et les teintes foncées gardent du modelé
  const roomGeo = new THREE.SphereGeometry(40, 32, 24);
  const pos = roomGeo.attributes.position, tints = [];
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i) / 40; // -1 (sol) à 1 (plafond)
    const k = 0.018 + 0.09 * Math.exp(-Math.pow((h - 0.05) / 0.22, 2));
    tints.push(k, k, k * 1.08);
  }
  roomGeo.setAttribute("color", new THREE.Float32BufferAttribute(tints, 3));
  env.add(new THREE.Mesh(roomGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  // sol : sombre sous la voiture, il s'éclaircit au loin pour rejoindre le bas des murs (un cyclo de studio).
  // C'est lui que reflètent les flancs.
  const floorGeo = new THREE.RingGeometry(0.01, 40, 48, 40);
  const fpos = floorGeo.attributes.position, ftints = [];
  for (let i = 0; i < fpos.count; i++) {
    const s = 1.2 / Math.hypot(fpos.getX(i), fpos.getY(i), 1.2); // sinus de l'angle sous l'horizon
    const k = 0.006 + 0.09 * Math.exp(-Math.pow(s / 0.25, 2));
    ftints.push(k, k, k * 1.08);
  }
  floorGeo.setAttribute("color", new THREE.Float32BufferAttribute(ftints, 3));
  const floor = new THREE.Mesh(floorGeo, new THREE.MeshBasicMaterial({ vertexColors: true }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -1.2;
  env.add(floor);
  const light = (w, h, power, [x, y, z], warm = 0) => {
    const color = new THREE.Color(1, 1 - warm * 0.08, 1 - warm * 0.18).multiplyScalar(power);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0.6, 0);
    env.add(m);
  };
  // filet d'horizon tout autour du studio : un trait net le long des flancs, sous tous les angles.
  // Il s'éteint presque en face de la caméra (derrière la voiture) : vus en lumière rasante, le capot,
  // le toit et le coffre le renverraient sinon en grand aplat blanc.
  const ring = (y, h, power) => {
    const geo = new THREE.CylinderGeometry(16, 16, h, 96, 1, true);
    const rpos = geo.attributes.position, rtints = [];
    for (let i = 0; i < rpos.count; i++) {
      const off = wrapAngle(Math.atan2(rpos.getZ(i), rpos.getX(i)) - facing);
      const k = power * (1 - 0.85 * Math.exp(-Math.pow(off / 0.95, 2)));
      rtints.push(k, k, k);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(rtints, 3));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }));
    m.position.y = y; env.add(m);
  };
  ring(1.6, 0.5, 2.2);
  ring(3.4, 0.16, 1.4);
  light(3, 12, 2.6, [0, 9, 0]); // softbox au plafond, dans la longueur de la voiture
  // panneaux verticaux : leurs reflets glissent sur la carrosserie quand la voiture tourne
  // (celui qui fait face à la caméra est plus étroit : le capot le renvoie en un trait fin, pas en aplat)
  for (const [a, power, w = 1.1] of [[0.6, 4], [2.3, 2.4, 0.35], [3.9, 3.5], [5.2, 2.5]]) light(w, 7, power, [Math.cos(a) * 11, 3.5, Math.sin(a) * 11]);
  light(7, 1.6, 2.2, [0, 3.5, -12], 1); // contre-jour chaud
  return env;
}

// Ombre de contact : on regarde la voiture par en dessous une seule fois au chargement, on garde ce
// qui est près du sol (les pneus, le bas de caisse), on floute, et on pose l'image au sol sous la voiture.
function bakeContactShadow(renderer, scene, car, bb, hide) {
  const w = (bb.max.x - bb.min.x) * 1.5, d = (bb.max.z - bb.min.z) * 1.25, height = 0.55;
  const size = 512;
  const rt = new THREE.WebGLRenderTarget(size, size), rtBlur = new THREE.WebGLRenderTarget(size, size);
  rt.texture.generateMipmaps = false; rtBlur.texture.generateMipmaps = false;

  const group = new THREE.Group();
  group.position.y = 0.003;
  car.add(group);
  const geo = new THREE.PlaneGeometry(w, d).rotateX(Math.PI / 2);
  const plane = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: rt.texture, transparent: true, depthWrite: false, toneMapped: false }));
  plane.scale.y = -1; plane.renderOrder = 0;
  group.add(plane);
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 0, height);
  cam.rotation.x = Math.PI / 2;
  group.add(cam);

  const depth = new THREE.MeshDepthMaterial();
  depth.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );",
      "gl_FragColor = vec4( vec3( 0.0 ), pow( 1.0 - fragCoordZ, 1.6 ) * 1.4 );",
    );
  };
  depth.depthTest = false; depth.depthWrite = false;

  const hBlur = new THREE.ShaderMaterial(HorizontalBlurShader), vBlur = new THREE.ShaderMaterial(VerticalBlurShader);
  hBlur.depthTest = vBlur.depthTest = false;
  const blurPlane = new THREE.Mesh(geo);
  group.add(blurPlane);
  const blur = (amount) => {
    blurPlane.material = hBlur; hBlur.uniforms.tDiffuse.value = rt.texture; hBlur.uniforms.h.value = amount / 256;
    renderer.setRenderTarget(rtBlur); renderer.render(blurPlane, cam);
    blurPlane.material = vBlur; vBlur.uniforms.tDiffuse.value = rtBlur.texture; vBlur.uniforms.v.value = amount / 256;
    renderer.setRenderTarget(rt); renderer.render(blurPlane, cam);
  };

  plane.visible = false; blurPlane.visible = false;
  hide.forEach((o) => (o.visible = false));
  scene.updateMatrixWorld(true);
  const clearAlpha = renderer.getClearAlpha();
  renderer.setClearAlpha(0);
  scene.overrideMaterial = depth;
  renderer.setRenderTarget(rt); renderer.render(scene, cam);
  scene.overrideMaterial = null;
  blurPlane.visible = true;
  blur(1.2); blur(0.5);
  blurPlane.visible = false;
  renderer.setRenderTarget(null);
  renderer.setClearAlpha(clearAlpha);
  hide.forEach((o) => (o.visible = true));
  plane.visible = true;

  group.remove(blurPlane, cam);
  rtBlur.dispose(); hBlur.dispose(); vBlur.dispose(); depth.dispose();
}

// avoid : le titre du haut de page, sous lequel la voiture ne doit pas passer
export async function createCarScene({ canvas, host, reducedMotion, avoid, onReady }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studioEnvironment(Math.atan2(-CAMERA_DIR.y, -CAMERA_DIR.x)), 0.02).texture;
  pmrem.dispose();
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

  // Anneaux lumineux : un tube blanc, un halo dans le plan de l'anneau, et trois câbles qui montent au plafond
  const ringGroup = new THREE.Group();
  scene.add(ringGroup);
  const cablePoints = [];
  const rings = RINGS.map((def) => {
    const g = placeRing(new THREE.Group(), def);
    const tube = new THREE.Mesh(new THREE.TorusGeometry(def.r, RING_TUBE, 8, 128), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    const halo = new THREE.Mesh(new THREE.RingGeometry(Math.max(def.r - RING_HALO, 0.01), def.r + RING_HALO, 128, 1), new THREE.ShaderMaterial({
      uniforms: { uR: { value: def.r }, uK: { value: 1 } },
      vertexShader: "varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `varying vec2 vP; uniform float uR; uniform float uK;
void main() { float a = pow(max(1.0 - abs(length(vP) - uR) / ${RING_HALO.toFixed(2)}, 0.0), 3.0); gl_FragColor = vec4(vec3(0.72, 0.8, 1.0) * uK, a * 0.42); }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));
    g.add(tube, halo);
    ringGroup.add(g);
    g.updateMatrixWorld(true);
    for (const a of [0.5, 2.6, 4.7]) {
      const at = g.localToWorld(new THREE.Vector3(Math.cos(a) * def.r, Math.sin(a) * def.r, 0));
      cablePoints.push(at, at.clone().setY(9));
    }
    return { g, tube, halo, r: def.r };
  });
  ringGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(cablePoints), new THREE.LineBasicMaterial({ color: 0x2c3036, toneMapped: false })));
  // pour le reflet : centre et rayon, axe et allumage de chaque anneau, dans le repère de la caméra
  const R = { uRingC: { value: RINGS.map(() => new THREE.Vector4()) }, uRingN: { value: RINGS.map(() => new THREE.Vector4(0, 0, 1, 1)) } };
  // k : 0 éteint, 1 allumé
  const lightRing = (i, k) => { rings[i].tube.material.color.setScalar(0.06 + 0.94 * k); rings[i].halo.material.uniforms.uK.value = k; R.uRingN.value[i].w = k; };
  if (!reducedMotion) rings.forEach((_, i) => lightRing(i, 0));
  const ringAt = new THREE.Vector3();
  const aimRings = () => {
    camera.updateMatrixWorld(); ringGroup.updateMatrixWorld(true);
    rings.forEach((ring, i) => {
      ringAt.setFromMatrixPosition(ring.g.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      R.uRingC.value[i].set(ringAt.x, ringAt.y, ringAt.z, ring.r);
      ringAt.set(0, 0, 1).transformDirection(ring.g.matrixWorld).transformDirection(camera.matrixWorldInverse);
      R.uRingN.value[i].set(ringAt.x, ringAt.y, ringAt.z, R.uRingN.value[i].w);
    });
  };

  // Carrosserie : MeshPhysicalMaterial dont la couleur et le rendu passent d'une finition à l'autre
  // le long de la voiture, avec une ligne de lumière là où le film se pose.
  const U = {
    uFromColor: { value: colorOf("anthracite") }, uToColor: { value: colorOf("anthracite") },
    uFrom: { value: paramsOf("mat") }, uTo: { value: paramsOf("mat") },
    uFromFx: { value: fxOf("mat") }, uToFx: { value: fxOf("mat") },
    uEdge: { value: 10 }, uSoft: { value: 0.04 }, uBand: { value: 0.06 }, uGlow: { value: 0 },
    uGlowColor: { value: new THREE.Color(0.85, 0.9, 1.0) }, uPattern: { value: 0 },
    // lumière de remplissage : le studio n'éclaire que par ses reflets, ce qui laisserait les teintes trop
    // sombres. La lumière diffuse reçue par la carrosserie est multipliée pour que sa couleur soit celle
    // de sa pastille (réglé en mat : la pastille tombe entre l'aile avant et le capot, le flanc est un peu plus sombre).
    uFill: { value: 2.5 },
    // carbone : nombre de mèches par mètre, réglé selon l'écran dans resize()
    uWeave: { value: 100 },
    // covering partiel : le toit et les rétroviseurs. uTop : bord du film noir le long de la voiture, hauteur
    // au-dessus de laquelle commence le toit, demi-largeur des portes (au-delà, ce sont les rétroviseurs), bas
    // des rétroviseurs. uTopZ : le toit va de x à y le long de la voiture, les rétroviseurs de z à w.
    // uTopF : l'antenne de toit (demi-largeur, hauteur de sa base, et de z à w le long de la voiture).
    uTop: { value: new THREE.Vector4(-10, 10, 10, 10) }, uTopZ: { value: new THREE.Vector4(0, 0, 0, 0) },
    uTopF: { value: new THREE.Vector4(0, 10, 0, 0) },
    // uTopM : au-dessus de la hauteur x, les portes rentrent vers les vitres, la limite des rétroviseurs les suit (pente y) ;
    // haut des coques (z) : plus haut, c'est le pied du pare-brise, qui garde la teinte
    uTopM: { value: new THREE.Vector3(10, 0, -10) },
    // film de protection : là où un gravillon touche la carrosserie (xyz) et l'âge de l'onde (w, de 0 à 1 ; éteinte sinon)
    uHit: { value: Array.from({ length: STONES }, () => new THREE.Vector4(0, 0, 0, -1)) },
  };
  const body = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.5, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.05 });
  let axis = "x";
  body.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U, R);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vAxis;\nvarying vec3 vPos;\nvarying vec3 vObjN;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvAxis = transformed.${axis};\nvPos = transformed;\nvObjN = normal;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
varying float vAxis; varying vec3 vPos; varying vec3 vObjN;
uniform vec3 uFromColor; uniform vec3 uToColor; uniform vec4 uFrom; uniform vec4 uTo; uniform vec4 uFromFx; uniform vec4 uToFx;
uniform float uEdge; uniform float uSoft; uniform float uBand; uniform float uGlow; uniform vec3 uGlowColor; uniform float uPattern;
uniform vec4 uTop; uniform vec4 uTopZ; uniform vec4 uTopF; uniform vec3 uTopM; uniform float uFill; uniform float uWeave;
uniform vec4 uHit[${STONES}];
#define LIFT_GAMMA 0.72
#define LIFT_GAIN 1.3
#define FLAKE 210.0
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// sergé 2/2 du carbone : x = mèche de chaîne (1) ou de trame (0), y = bombé de la mèche
vec2 twill(vec2 uv) {
  vec2 c = floor(uv), f = fract(uv);
  float warp = step(2.0, mod(c.x + c.y, 4.0));
  return vec2(warp, sin(mix(f.y, f.x, warp) * 3.14159));
}
// la trame est projetée selon la face la plus en vue
vec2 twill3(vec3 p, vec3 tri) { p *= uWeave; return twill(p.zy) * tri.x + twill(p.xz) * tri.y + twill(p.xy) * tri.z; }${RING_GLSL}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
float side = smoothstep(uEdge - uSoft, uEdge + uSoft, vAxis);
vec4 look = mix(uTo, uFrom, side);
vec4 fx = mix(uToFx, uFromFx, side);
diffuseColor.rgb = mix(uToColor, uFromColor, side);
// covering partiel : le toit et les rétroviseurs en noir brillant. Le toit, c'est ce qui regarde vers le
// haut au-dessus des vitres : les montants gardent la teinte, le film s'arrête là où la tôle plonge vers les côtés.
float roof = step(uTopZ.x, vPos.z) * step(vPos.z, uTopZ.y) * step(uTop.y, vPos.y) * smoothstep(0.62, 0.72, normalize(vObjN).y);
float mirrors = step(uTop.z - uTopM.y * max(0.0, vPos.y - uTopM.x), abs(vPos.x)) * step(uTop.w, vPos.y) * step(vPos.y, uTopM.z) * step(uTopZ.z, vPos.z) * step(vPos.z, uTopZ.w);
float fin = step(abs(vPos.x), uTopF.x) * step(uTopF.y, vPos.y) * step(uTopF.z, vPos.z) * step(vPos.z, uTopF.w);
float topZone = max(roof, max(mirrors, fin));
float top = topZone * (1.0 - smoothstep(uTop.x - uSoft, uTop.x + uSoft, vAxis));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.004), top);
look = mix(look, vec4(0.1, 0.0, 1.0, 0.03), top);
fx.xyz *= 1.0 - top;
// carbone : les mèches font à peine plus d'un pixel. Quatre lectures par pixel évitent le scintillement,
// et la trame s'efface là où elle devient trop fine pour être dessinée (surfaces vues de biais).
vec3 tri = pow(abs(normalize(vObjN)), vec3(4.0)); tri /= tri.x + tri.y + tri.z;
vec3 wx = dFdx(vPos), wy = dFdy(vPos);
vec2 tw = 0.25 * (twill3(vPos + 0.125 * wx + 0.375 * wy, tri) + twill3(vPos - 0.375 * wx + 0.125 * wy, tri) + twill3(vPos + 0.375 * wx - 0.125 * wy, tri) + twill3(vPos - 0.125 * wx - 0.375 * wy, tri));
float weave = fx.y * (1.0 - smoothstep(1.3, 2.6, length(fwidth(vPos)) * uWeave));
diffuseColor.rgb = mix(diffuseColor.rgb, max(diffuseColor.rgb, vec3(0.016)), fx.y); // même en noir, la trame reste lisible
diffuseColor.rgb *= mix(1.0, mix(0.45, 2.8, tw.x) * (0.45 + 0.55 * tw.y), weave);
look.x = mix(look.x, mix(0.5, 0.2, tw.x), weave);
// voile de poussière : la teinte grisaille par plaques, le vernis ne reflète plus (au-delà de 1, le voile s'épaissit)
float dust = fx.w * (0.5 + 0.5 * (vnoise(vPos * 2.6) * 0.6 + vnoise(vPos * 11.0) * 0.4));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.29, 0.27), min(dust * 0.45, 0.85));
look = mix(look, vec4(0.66, look.y * 0.35, 0.08, 0.6), min(dust, 1.0));`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = look.x;")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = look.y;")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
// métallisé : chaque paillette renvoie la lumière dans sa propre direction, sous le vernis qui reste lisse
// (de près, elles se divisent pour rester fines, d'environ deux pixels, au lieu de grossir en plaques)
float flakePx = length(fwidth(vPos)) * FLAKE, flakeLod = max(0.0, -log2(max(flakePx, 1e-4)) - 1.0);
vec3 flakeAt = vPos * FLAKE * exp2(floor(flakeLod));
normal = normalize(normal + (mix(hash33(floor(flakeAt)), hash33(floor(flakeAt * 2.0)), fract(flakeLod)) - 0.5) * 0.07 * fx.z * (1.0 - smoothstep(0.7, 1.8, flakePx)));`)
      .replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoat = look.z;
material.clearcoatRoughness = clamp(look.w, 0.0, 1.0);
#endif`)
      .replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>
iblIrradiance *= uFill;
radiance = mix(radiance, pow(max(radiance, vec3(0.0)), vec3(LIFT_GAMMA)) * LIFT_GAIN, fx.x);
#ifdef USE_CLEARCOAT
clearcoatRadiance = mix(clearcoatRadiance, pow(max(clearcoatRadiance, vec3(0.0)), vec3(LIFT_GAMMA)) * LIFT_GAIN, fx.x);
#endif`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
// anneaux lumineux : un trait net dans le vernis ; dessous, un miroir pour le chrome, une lueur étalée pour le mat
vec3 ringP = -vViewPosition, ringV = normalize(ringP);
vec3 ringF0 = mix(vec3(0.04), diffuseColor.rgb, look.y);
vec3 ringR = reflect(ringV, normal);
vec3 ringGlow = (ringF0 + (1.0 - ringF0) * pow(1.0 - clamp(dot(-ringV, normal), 0.0, 1.0), 5.0) * (1.0 - look.x)) * ringGlint(ringP, ringR, look.x * look.x * 0.5, ringSpread(ringR));
#ifdef USE_CLEARCOAT
float ringCoat = look.z * (0.04 + 0.96 * pow(1.0 - clamp(dot(-ringV, clearcoatNormal), 0.0, 1.0), 5.0));
ringR = reflect(ringV, clearcoatNormal);
ringGlow = ringGlow * (1.0 - ringCoat) + ringCoat * ringGlint(ringP, ringR, look.w * look.w * 0.5, ringSpread(ringR));
#endif
totalEmissiveRadiance += ringGlow;
float band = exp(-pow((vAxis - uEdge) / uBand, 2.0));
totalEmissiveRadiance += uGlowColor * band * uGlow;
// film de protection : une trame fine scintille autour du bord pendant que le film se pose
vec2 q = vec2(vPos.x, vPos.y + vPos.z) * 16.0;
float g = min(abs(fract(q.x) - 0.5), min(abs(fract(q.x * 0.5 + q.y * 0.866) - 0.5), abs(fract(-q.x * 0.5 + q.y * 0.866) - 0.5)));
float grid = 1.0 - smoothstep(0.0, 0.05, g);
float halo = exp(-pow((vAxis - uEdge) / (uBand * 5.0), 2.0));
totalEmissiveRadiance += uGlowColor * uPattern * grid * halo * uGlow * 1.4;
// un gravillon touche le film : un éclat, puis une onde qui s'élargit en révélant la trame du film
for (int i = 0; i < ${STONES}; i++) {
  float age = uHit[i].w;
  if (age > 0.0 && age < 1.0) {
    float d = distance(vPos, uHit[i].xyz);
    float ring = exp(-pow((d - age * 0.34) / 0.02, 2.0)) * (1.0 - age) * (1.0 - age);
    float inside = (1.0 - smoothstep(age * 0.34 - 0.02, age * 0.34, d)) * (1.0 - age) * (1.0 - age);
    float spark = exp(-pow(d / 0.045, 2.0)) * (1.0 - smoothstep(0.0, 0.3, age));
    totalEmissiveRadiance += vec3(0.55, 0.78, 1.0) * (ring * 1.1 + inside * grid * 0.9 + spark * 2.2);
  }
}`);
  };

  // Vitres : la teinte glisse de la lunette vers l'avant et s'arrête au montant central :
  // lunette et vitres arrière foncées, vitres avant et pare-brise clairs (sauf la bande pare-soleil),
  // comme l'impose la loi.
  const G = { uTint: { value: 0 }, uRear: { value: 2.3 }, uSplit: { value: 0.225 }, uBelt: { value: 0.85 }, uStrip: { value: 1.25 } };
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x2a3240, metalness: 0.1, roughness: 0.02, transparent: true, opacity: 0.32, depthWrite: false });
  glass.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, G, R);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGlass;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlass = transformed;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vGlass; uniform float uTint; uniform float uRear; uniform float uSplit; uniform float uBelt; uniform float uStrip;${RING_GLSL}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
float front = mix(uRear, uSplit, uTint);
float rear = smoothstep(front - 0.015, front + 0.015, vGlass.z) * step(uBelt, vGlass.y);
float strip = (1.0 - step(-0.4, vGlass.z)) * smoothstep(uStrip - 0.02, uStrip + 0.02, vGlass.y) * smoothstep(0.0, 0.25, uTint);
float k = uTint > 0.0 ? max(rear, strip) : 0.0;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.002), k);
diffuseColor.a = mix(diffuseColor.a, 0.96, k);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
// anneaux lumineux : leur reflet net sur le verre, qui devient opaque à cet endroit
vec3 ringP = -vViewPosition, ringV = normalize(ringP), ringR = reflect(ringV, normal);
float ringGlow = (0.05 + 0.95 * pow(1.0 - clamp(dot(-ringV, normal), 0.0, 1.0), 5.0)) * ringGlint(ringP, ringR, 0.0, ringSpread(ringR));
totalEmissiveRadiance += vec3(ringGlow);
diffuseColor.a = max(diffuseColor.a, clamp(ringGlow, 0.0, 1.0));`);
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

  // ---------- Roues avant : détachées pour pouvoir braquer ----------
  // Chaque pièce de roue (pneu, jante, disque, étrier…) est un seul maillage pour les quatre roues. Les
  // triangles des deux roues avant en sont retirés et confiés à un maillage à part, qui partage les mêmes
  // sommets et pivote autour de l'axe vertical de sa roue (mountFrontWheels).
  const WHEEL_PARTS = ["Scene_-_Root.001", "sw222_main_alt_2.028", "amdb11_brake.001", "amdb11_misc_chrome.001", "amdb11_misc.001", "amdb11_caliper.001"];
  const frontWheels = []; // { geometry, material, side } : side vaut -1 (gauche) ou 1 (droite)
  const wheelAt = new THREE.Vector3(); // centre de la roue avant droite ; la gauche est en face
  {
    const box = new THREE.Box3(), v = new THREE.Vector3();
    for (const m of meshes.filter((m) => WHEEL_PARTS.includes(m.material?.name) && m.geometry.index)) {
      const at = m.geometry.attributes.position, index = m.geometry.index.array;
      const keep = [], split = { [-1]: [], 1: [] };
      for (let i = 0; i < index.length; i += 3) {
        const x = at.getX(index[i]), front = at.getZ(index[i]) < 0;
        (front ? split[x < 0 ? -1 : 1] : keep).push(index[i], index[i + 1], index[i + 2]);
        // le pneu donne le centre de la roue
        if (front && x > 0 && m.material.name === WHEEL_PARTS[0]) for (let j = 0; j < 3; j++) box.expandByPoint(v.fromBufferAttribute(at, index[i + j]));
      }
      for (const side of [-1, 1]) {
        const geometry = new THREE.BufferGeometry();
        for (const [name, attribute] of Object.entries(m.geometry.attributes)) geometry.setAttribute(name, attribute);
        geometry.setIndex(new THREE.BufferAttribute(new index.constructor(split[side]), 1));
        frontWheels.push({ geometry, material: m.material, side });
      }
      m.geometry.setIndex(new THREE.BufferAttribute(new index.constructor(keep), 1));
    }
    if (!box.isEmpty()) box.getCenter(wheelAt);
  }
  const steerPivots = [];
  // pose les deux roues avant dans un groupe (la voiture, ou son reflet au sol), chacune sur son pivot
  const mountFrontWheels = (parent, renderOrder = 0) => {
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(wheelAt.x * side, wheelAt.y, wheelAt.z);
      for (const w of frontWheels) {
        if (w.side !== side) continue;
        const mesh = new THREE.Mesh(w.geometry, w.material);
        mesh.position.copy(pivot.position).negate();
        mesh.renderOrder = renderOrder; mesh.frustumCulled = false; // la sphère englobante est celle des quatre roues
        pivot.add(mesh);
      }
      parent.add(pivot); steerPivots.push(pivot);
    }
  };
  mountFrontWheels(car);
  const span = axisMax - axisMin;
  U.uSoft.value = span * 0.008; U.uBand.value = span * 0.012;
  U.uEdge.value = axisMax + span;
  G.uRear.value = axisMax;
  // covering partiel : repères du toit, des rétroviseurs et de l'antenne sur ce modèle (voir uTop, uTopZ, uTopF)
  const TOP = { roof: 1.08, front: -1.03, rear: 1.63, side: 0.76, mirror: 0.83, mirrorFront: -0.76, mirrorRear: -0.44, mirrorLean: [0.89, 0.8, 0.995], fin: [0.08, 1.2, 0.9, 1.16] };
  U.uTop.value.set(axisMin - span, TOP.roof, TOP.side, TOP.mirror);
  U.uTopZ.value.set(TOP.front, TOP.rear, TOP.mirrorFront, TOP.mirrorRear);
  U.uTopF.value.set(...TOP.fin); U.uTopM.value.set(...TOP.mirrorLean);

  // Ombre douce sous la voiture
  const shadowTex = (() => {
    // dégradé rond étiré par le plan : il s'éteint avant les bords, sans contour visible
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d"); const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    grd.addColorStop(0, "rgba(0,0,0,0.75)"); grd.addColorStop(0.45, "rgba(0,0,0,0.5)"); grd.addColorStop(0.8, "rgba(0,0,0,0.12)"); grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(c);
  })();
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry((bb.max.x - bb.min.x) * 1.7, span * 1.3),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, toneMapped: false }),
  );
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.002; shadow.renderOrder = 0;
  car.add(shadow);

  const turntable = new THREE.Group();
  turntable.add(car);
  turntable.rotation.y = -0.35;
  scene.add(turntable);

  bakeContactShadow(renderer, scene, car, bb, [floor, shadow]);

  // ---------- Phares et feux : éteints, ils ne s'allument que pour la finale ----------
  // Le modèle a ses optiques en pièces séparées : feux de jour, lentilles et réflecteurs des phares, feux arrière.
  const part = (name) => meshes.find((m) => m.material?.name === name);
  // centre de la moitié droite d'une pièce (les deux côtés ne font qu'une pièce dans le modèle)
  const sideCentre = (mesh, fallback) => {
    if (!mesh) return fallback;
    const a = mesh.geometry.attributes.position, c = new THREE.Vector3();
    let n = 0;
    for (let i = 0; i < a.count; i++) if (a.getX(i) > 0) { c.x += a.getX(i); c.y += a.getY(i); c.z += a.getZ(i); n++; }
    return n ? c.divideScalar(n) : fallback;
  };
  const lampAt = sideCentre(part("sw222_headlight"), new THREE.Vector3(0.58, 0.62, -1.94));
  const tailAt = sideCentre(part("sw222_taillight"), new THREE.Vector3(0.55, 0.75, 2.0));
  const L = {
    drl: part("sw222_runninglight")?.material, lens: part("sw222_headlight")?.material, bowl: part("sw222_amg_texture12")?.material,
    rear: part("sw222_vehiclelights")?.material, rearBar: part("sw222_taillight")?.material, rearGlass: part("glass.004")?.material,
  };
  const lampOff = { lens: L.lens?.opacity ?? 1, rear: L.rear?.emissiveIntensity ?? 1, rearGlass: L.rearGlass?.opacity ?? 1 };
  // halo autour de chaque optique : un disque de lumière qui regarde toujours la caméra
  const glowTex = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d"); const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, "rgba(255,255,255,1)"); grd.addColorStop(0.1, "rgba(255,255,255,0.6)"); grd.addColorStop(0.35, "rgba(255,255,255,0.13)"); grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const glow = (at, forward, color) => [1, -1].map((side) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 }));
    sp.position.set(at.x * side, at.y, at.z + forward); sp.renderOrder = 6; sp.visible = false;
    car.add(sp);
    return sp;
  });
  const frontGlow = glow(lampAt, -0.1, 0xdfeaff), frontStreak = glow(lampAt, -0.1, 0xcfe0ff), rearGlow = glow(tailAt, 0.12, 0xff1a12);
  // faisceau des phares sur le sol, devant la voiture : deux nappes qui s'élargissent et s'estompent
  const beam = (() => {
    const W = 5, D = 7, c = document.createElement("canvas"); c.width = 128; c.height = 256;
    const g = c.getContext("2d"), img = g.createImageData(c.width, c.height);
    for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) {
      const x = (i / (c.width - 1) - 0.5) * W, d = (1 - j / (c.height - 1)) * D; // d : distance devant le pare-chocs
      const spread = 0.3 + 0.24 * d;
      let v = 0;
      for (const side of [1, -1]) v += Math.exp(-Math.pow((x - lampAt.x * side) / spread, 2)) / Math.pow(spread / 0.3, 0.55);
      v *= smooth(clamp01(d / 0.5)) * Math.exp(-d / 2.8) * (1 - smooth(clamp01((d - 4.5) / 2.5)));
      const o = (j * c.width + i) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = 255; img.data[o + 3] = Math.min(255, v * 255);
    }
    g.putImageData(img, 0, 0);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2).translate(0, 0.004, axisMin - D / 2),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: 0xdbe6ff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 }),
    );
    m.visible = false;
    car.add(m);
    return m;
  })();
  // drl : feux de jour, beam : phares, tail : feux arrière (0 éteint, 1 allumé), flash : l'éclat de l'allumage
  const lamps = { drl: 0, beam: 0, tail: 0, flash: 0, lit: false };
  const toCamera = new THREE.Vector3();
  function aimLamps() {
    const { drl, beam: b, tail, flash } = lamps;
    const lit = drl > 0 || b > 0 || tail > 0;
    if (!lit && !lamps.lit) return;
    lamps.lit = lit;
    L.drl?.emissive.setRGB(0.8, 0.92, 1).multiplyScalar(drl * 3);
    L.bowl?.emissive.setRGB(1, 0.97, 0.9).multiplyScalar(b * 1.1);
    if (L.lens) { L.lens.emissive.setRGB(1, 1, 1).multiplyScalar(b * 5); L.lens.opacity = lerp(lampOff.lens, 0.95, b); }
    if (L.rear) L.rear.emissiveIntensity = lampOff.rear * (1 + 2.5 * tail);
    L.rearBar?.emissive.setRGB(1, 0.04, 0.03).multiplyScalar(tail * 1.6);
    if (L.rearGlass) { L.rearGlass.emissive.setRGB(0.5, 0, 0).multiplyScalar(tail); L.rearGlass.opacity = lerp(lampOff.rearGlass, 0.6, tail); }
    // les halos ne se voient que du côté que l'optique regarde ; de près, ils se font plus discrets
    const r = turntable.rotation.y;
    toCamera.set(camera.position.x, 0, camera.position.z).normalize();
    const facing = -Math.sin(r) * toCamera.x - Math.cos(r) * toCamera.z; // 1 : l'avant de la voiture regarde la caméra
    const front = b * smooth(clamp01((facing + 0.1) / 0.5)), back = tail * smooth(clamp01((-facing + 0.1) / 0.5));
    const near = 1 - 0.5 * look.f;
    for (const sp of frontGlow) { sp.visible = front > 0.003; sp.material.opacity = Math.min(1, front * (0.8 + flash)); sp.scale.setScalar((0.85 + 0.7 * flash) * near); }
    for (const sp of frontStreak) { sp.visible = front > 0.003; sp.material.opacity = front * 0.55; sp.scale.set((2.6 + 1.4 * flash) * (1 - 0.85 * look.f), 0.09 * near, 1); }
    for (const sp of rearGlow) { sp.visible = back > 0.003; sp.material.opacity = back * 0.5; sp.scale.setScalar(0.6); }
    beam.visible = b > 0.003; beam.material.opacity = b * 0.6;
  }

  // Film de protection : des gravillons arrivent de la route, touchent la face avant et rebondissent.
  // Les points d'impact sont cherchés sur la carrosserie peinte, en visant depuis l'avant de la voiture.
  const stones = (() => {
    scene.updateMatrixWorld(true);
    const painted = meshes.filter((m) => m.material === body);
    const ray = new THREE.Raycaster();
    // on vise toute la face avant ; ne comptent que les tirs qui touchent de la peinture (ni calandre, ni phares)
    const found = [];
    for (let i = -5; i <= 5; i++) for (let j = 0; j <= 5; j++) {
      const x = i * 0.15, y = 0.3 + j * 0.11;
      // une arrivée un peu montante, un peu de travers : jamais deux fois la même
      const dir = new THREE.Vector3(Math.sin(x * 37 + y * 11) * 0.08 - x * 0.06, 0.1 + Math.abs(Math.sin(x * 13 - y * 29)) * 0.1, 1).normalize();
      const from = new THREE.Vector3(x, y, axisMin - 0.4).addScaledVector(dir, -1);
      ray.set(car.localToWorld(from.clone()), dir.clone().transformDirection(car.matrixWorld));
      const hit = ray.intersectObjects(painted, false)[0];
      if (!hit) continue;
      const at = car.worldToLocal(hit.point.clone());
      if (at.z > axisMin + span * 0.3) continue; // passé à travers la calandre : trop loin derrière
      const normal = hit.face.normal.clone();
      if (normal.dot(dir) > 0) normal.negate();
      const out = dir.clone().reflect(normal); out.y = Math.abs(out.y) + 0.25; out.normalize();
      found.push({ at, dir, out });
    }
    // on garde les impacts les plus écartés les uns des autres, en alternant d'un côté à l'autre de la voiture
    const list = [];
    while (list.length < STONES && found.length) {
      let best = 0, score = -Infinity;
      found.forEach((f, i) => {
        const gap = list.length ? Math.min(...list.map((s) => s.at.distanceTo(f.at))) : -Math.abs(f.at.x + 0.5);
        if (gap > score) { score = gap; best = i; }
      });
      const [s] = found.splice(best, 1);
      s.start = (list.length / STONES) * 0.6 + (list.length % 2) * 0.035;
      list.push(s);
    }
    const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.34, 0.33, 0.31) }), list.length || 1);
    mesh.frustumCulled = false; mesh.visible = false;
    car.add(mesh);
    return { list, mesh };
  })();
  const stoneAt = new THREE.Object3D(), stoneAxis = new THREE.Vector3(0, 0, 1), stoneWay = new THREE.Vector3();
  // g : avancement de la pluie de gravillons, de 0 à 1. Chaque gravillon vole, touche, rebondit en retombant.
  function throwStones(g) {
    const on = g > 0 && g < 1;
    stones.mesh.visible = on;
    stones.list.forEach((s, i) => {
      const fly = (g - s.start) / 0.13, bounce = (g - s.start - 0.13) / 0.27;
      U.uHit.value[i].set(s.at.x, s.at.y, s.at.z, on && bounce > 0 && bounce < 1 ? bounce : -1);
      let size = 0, stretch = 1;
      if (on && fly > 0 && fly <= 1) {
        stoneAt.position.copy(s.at).addScaledVector(s.dir, -(1 - fly) * 2.4);
        stoneWay.copy(s.dir); size = 0.015; stretch = 3.2;
      } else if (on && bounce > 0 && bounce < 1) {
        stoneAt.position.copy(s.at).addScaledVector(s.out, bounce * 0.85);
        stoneAt.position.y -= bounce * bounce * 0.75;
        stoneWay.copy(s.out).multiplyScalar(0.85); stoneWay.y -= bounce * 1.5; stoneWay.normalize();
        size = 0.015 * (1 - bounce * bounce); stretch = 2.2;
      }
      stoneAt.quaternion.setFromUnitVectors(stoneAxis, stoneWay);
      stoneAt.scale.set(size, size, size * stretch);
      stoneAt.updateMatrix();
      stones.mesh.setMatrixAt(i, stoneAt.matrix);
    });
    stones.mesh.instanceMatrix.needsUpdate = true;
  }

  // Reflet sur le sol du studio : la voiture est dessinée une seconde fois, retournée sous le sol, puis
  // un voile posé au sol l'estompe. Le reflet est net au pied de la voiture et s'efface en s'éloignant,
  // comme sur un sol brillant. Grand écran seulement : sur téléphone le texte passe devant, et ça coûte.
  const reflection = new THREE.Group();
  for (const m of meshes) {
    if (m.material.transparent || m.material.transmission > 0) continue;
    const copy = new THREE.Mesh(m.geometry, m.material);
    copy.renderOrder = -3;
    reflection.add(copy);
  }
  mountFrontWheels(reflection, -3);
  reflection.scale.y = -1;
  const veil = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 18).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: { uHalf: { value: new THREE.Vector2(bb.max.x * 0.9, span * 0.48) } },
      vertexShader: "varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      // ce qui est déjà dessiné (le reflet, rien d'autre) est multiplié par la force du reflet à cet endroit du sol
      fragmentShader: "varying vec2 vAt; uniform vec2 uHalf; void main() { float k = 1.0 - smoothstep(0.0, 2.2, length(max(abs(vAt) - uHalf, 0.0))); gl_FragColor = vec4(0.0, 0.0, 0.0, 0.26 * k * k); }",
      blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.SrcAlphaFactor,
      depthTest: false, depthWrite: false,
    }),
  );
  veil.renderOrder = -2;
  turntable.add(reflection, veil);

  // Un échantillon de points de la carrosserie, pour vérifier que la voiture tient dans la partie libre de l'écran
  // (plus juste que les coins de sa boîte englobante, qui la grossissent dès qu'on la voit de biais)
  const hull = [];
  const total = meshes.reduce((n, m) => n + m.geometry.attributes.position.count, 0);
  const every = Math.max(1, Math.floor(total / 2500));
  for (const m of meshes) {
    const a = m.geometry.attributes.position;
    for (let i = 0; i < a.count; i += every) hull.push(new THREE.Vector3(a.getX(i), a.getY(i), a.getZ(i)));
  }

  // ---------- Pose de la teinte (haut de page) ----------
  let current = { color: "anthracite", finish: "mat" }, sweep = null;
  const settle = () => {
    U.uFromColor.value.copy(U.uToColor.value); U.uFrom.value.copy(U.uTo.value); U.uFromFx.value.copy(U.uToFx.value);
    U.uEdge.value = axisMax + span; U.uGlow.value = 0; U.uPattern.value = 0; sweep = null;
  };
  function setLook({ color = current.color, finish = current.finish } = {}, { instant = false } = {}) {
    if (!FINISHES[finish] || !COLORS.includes(color)) return;
    if (color === current.color && finish === current.finish) return;
    current = { color, finish };
    // pendant le parcours, c'est la teinte de départ qui change
    if (tour) { tourStates(); wake(); return; }
    if (sweep) settle();
    U.uToColor.value = colorOf(color); U.uTo.value = paramsOf(finish); U.uToFx.value = fxOf(finish);
    if (instant || reducedMotion) { settle(); wake(); return; }
    // tant que le bord n'est pas passé, l'ancienne teinte reste visible derrière
    U.uEdge.value = axisMin - span * 0.05;
    U.uGlowColor.value.setRGB(0.85, 0.9, 1.0); U.uBand.value = span * 0.012;
    sweep = { t0: performance.now(), dur: 1700 };
    wake();
  }

  // ---------- Covering partiel : le toit et les rétroviseurs en noir brillant ----------
  // Le film noir se pose de l'avant vers l'arrière, et se retire dans l'autre sens.
  let top = false, topK = 0;
  function setTop(on) { top = !!on; wake(); }

  // ---------- Parcours des prestations, piloté par le défilement ----------
  // p va de 0 (haut de page) à 5 (fin de la finale). Chaque étape occupe une unité :
  // la caméra rejoint sa pose sur la première moitié, l'effet se joue sur la suite.
  // Après les quatre prestations, la finale : la caméra vient sur un phare, il s'allume, puis elle recule sur
  // la voiture entière, feux allumés, pendant que les anneaux du studio s'éteignent.
  let pTarget = 0, p = 0, tour = null;
  // f : part du gros plan sur le phare (0 : cadrage habituel, 1 : caméra en closeCam, qui vise closeTarget)
  const look = { dist: 1, y: 0, ty: 0.45, pan: 0, rot: -0.35, zoom: 1, f: 0 };
  const closeCam = new THREE.Vector3(), closeTarget = new THREE.Vector3();
  let closeDist = 1.7; // recul de la caméra devant le phare, réglé selon l'écran dans resize()
  // O : la voiture telle qu'elle arrive à l'atelier ; A : la teinte choisie en haut de page ; F : la même sous le film de protection
  const O = { color: new THREE.Color(), params: new THREE.Vector4(), fx: new THREE.Vector4() };
  const A = { color: new THREE.Color(), params: new THREE.Vector4(), fx: new THREE.Vector4() };
  const F = { color: new THREE.Color(), params: new THREE.Vector4(), fx: new THREE.Vector4() };
  const D = { color: new THREE.Color(), params: new THREE.Vector4(), fx: new THREE.Vector4() }; // la même, sous un voile terne
  const paint = (from, to, e, glow, glowColor, band) => {
    U.uFromColor.value.copy(from.color); U.uFrom.value.copy(from.params);
    U.uToColor.value.copy(to.color); U.uTo.value.copy(to.params);
    U.uFromFx.value.copy(from.fx); U.uToFx.value.copy(to.fx);
    U.uEdge.value = axisMin - span * 0.05 + span * 1.1 * e;
    U.uGlow.value = e > 0 && e < 1 ? Math.sin(Math.PI * e) * glow : 0;
    U.uGlowColor.value.setRGB(...glowColor); U.uBand.value = span * band; U.uPattern.value = 0;
  };
  const setState = (s, color, finish) => { s.color.copy(colorOf(color)); s.params.copy(paramsOf(finish)); s.fx.copy(fxOf(finish)); };
  function tourStates() {
    // la voiture arrive dans sa peinture d'origine, un anthracite brillant (la poussière de l'étape esthétique s'y voit,
    // ce qui n'est pas le cas sur un blanc, que l'éclairage du studio sature), et le covering pose la teinte choisie
    // en haut de page. Si c'est justement une teinte sombre qui a été choisie, elle part d'un blanc : il faut que ça se voie.
    setState(A, current.color, current.finish);
    setState(O, current.color === "anthracite" || current.color === "noir" ? "blanc" : "anthracite", "brillant");
    // film de protection : même teinte, même finition. Plus elle est vernie, plus le vernis gagne en profondeur
    // et en netteté ; un mat reste mat.
    const gloss = A.params.z;
    F.color.copy(A.color); F.fx.copy(A.fx);
    F.params.set(A.params.x * (1 - 0.55 * gloss), A.params.y, A.params.z, lerp(A.params.w, 0.01, gloss));
  }
  function enterTour() {
    if (sweep) settle();
    dragging = false; velocity = 0;
    tourStates();
    tour = { rot: wrapAngle(turntable.rotation.y) };
  }
  function leaveTour() {
    tour = null;
    U.uFromColor.value.copy(A.color); U.uToColor.value.copy(A.color);
    U.uFrom.value.copy(A.params); U.uTo.value.copy(A.params);
    U.uFromFx.value.copy(A.fx); U.uToFx.value.copy(A.fx);
    U.uEdge.value = axisMax + span; U.uGlow.value = 0;
    G.uTint.value = 0; envTour = 0; exposureBoost = 0; ringLevel.fill(1); studioDim = 0;
    look.f = 0; lamps.drl = lamps.beam = lamps.tail = lamps.flash = 0;
    topTour = 1; steer = 0;
    throwStones(0);
    idleSince = performance.now();
  }
  let envTour = 0, exposureBoost = 0;
  // braquage des roues avant, de 0 (droites) à 1 : à la toute fin, elles se tournent pour montrer leurs jantes
  const STEER = 0.45;
  let steer = 0, steerNow = 0;
  let topTour = 1; // covering partiel pendant le parcours : part du toit noir encore posée (il s'en va avec le film essayé)
  const ringLevel = RINGS.map(() => 1); // allumage de chaque anneau (ils s'éteignent pendant la finale)
  let studioDim = 0; // pénombre du studio : 0 plein éclairage, 1 la voiture n'est presque plus éclairée que par ses feux
  function applyTour(q) {
    const k = Math.min(STEPS, Math.max(1, Math.ceil(q)));
    const t = clamp01(q - (k - 1));
    // finale : a l'approche du phare (pendant que le texte monte), b le recul (pendant qu'il est ancré)
    const a = k === STEPS ? easeInOut(clamp01(t / 0.36)) : 0, b = k === STEPS ? easeInOut(clamp01((t - 0.56) / 0.4)) : 0;
    // caméra : de la pose précédente à celle de la prestation
    const m = k === STEPS ? a : easeInOut(clamp01(t / 0.5));
    const from = k === 1 ? { dist: 1, y: base.y, ty: fits[0].ty, pan: 0, rot: tour.rot } : POSES[k - 1];
    const to = POSES[k];
    look.dist = lerp(from.dist, to.dist, m);
    look.y = lerp(from.y, to.y, m);
    look.ty = lerp(from.ty, to.ty, m);
    look.pan = lerp(fits[k - 1].pan, fits[k].pan, m);
    look.rot = from.rot + wrapAngle(to.rot - from.rot) * m;
    look.zoom = lerp(fits[k - 1].zoom, fits[k].zoom, m);
    // effet de la prestation
    const e = smooth(clamp01((t - 0.3) / 0.55));
    ringLevel.fill(1); studioDim = 0; look.f = 0;
    lamps.drl = lamps.beam = lamps.tail = lamps.flash = 0;
    topTour = 0; steer = 0; // la visite se fait sans covering partiel
    // esthétique : lustrage de la peinture d'origine, de l'arrière vers l'avant
    const lustre = k === 1 ? smooth(clamp01((t - 0.5) / 0.4)) : 0;
    if (k === 1) {
      // la voiture arrive à l'atelier : le film essayé en haut de page se retire par où il était venu et laisse voir
      // la peinture d'origine, ternie sous un voile de poussière ; puis un trait de lumière la lustre. Le retrait
      // attend un peu : sur téléphone, on fait défiler le haut de page pour atteindre les finitions.
      const off = smooth(clamp01((t - 0.2) / 0.2));
      D.color.copy(O.color); D.params.copy(O.params); D.fx.copy(O.fx); D.fx.w = 1.4;
      if (off < 1) paint(D, A, 1 - off, 0.5, [1, 1, 1], 0.012); else paint(O, D, 1 - lustre, 0.9, [1, 0.92, 0.8], 0.006);
      topTour = 1 - off;
    }
    else if (k === 2) {
      // covering : la teinte choisie en haut de page se pose pour de bon
      paint(O, A, e, 1.5, [0.85, 0.9, 1.0], 0.012);
    }
    else if (k === 3) {
      // film de protection : le film se pose, puis les gravillons viennent s'y casser les dents
      paint(A, F, smooth(clamp01((t - 0.22) / 0.4)), 0.55, [0.6, 0.8, 1.0], 0.02); U.uPattern.value = 1;
    }
    else if (k === 4) paint(F, F, 1, 0, [1, 1, 1], 0.012);
    else if (k === STEPS) {
      paint(F, F, 1, 0, [1, 1, 1], 0.012);
      // gros plan : la caméra se pose devant le phare le plus proche d'elle, le studio s'assombrit
      look.rot += wrapAngle(to.fitRot - to.rot) * b; // au recul, la voiture finit de se tourner, de trois quarts
      look.f = a * (1 - b);
      const c = Math.cos(look.rot), sn = Math.sin(look.rot), lx = lampAt.x * 0.82, lz = lampAt.z;
      closeTarget.set(lx * c + lz * sn, lampAt.y + 0.02, -lx * sn + lz * c);
      closeCam.set(closeTarget.x + base.dir.x * closeDist, lampAt.y + 0.13 * closeDist, closeTarget.z + base.dir.y * closeDist);
      studioDim = a;
      // allumage : les feux de jour hésitent puis tiennent, les phares suivent avec un éclat, les feux arrière aussi
      const x = clamp01((t - 0.37) / 0.07);
      lamps.drl = x <= 0 ? 0 : x < 0.15 ? 0.8 : x < 0.35 ? 0.1 : x < 0.5 ? 0.9 : x < 0.62 ? 0.4 : 0.7 + 0.3 * x;
      lamps.beam = lamps.tail = smooth(clamp01((t - 0.455) / 0.05));
      lamps.flash = Math.exp(-Math.pow((t - 0.485) / 0.022, 2));
      // recul : les anneaux s'éteignent l'un après l'autre
      ringLevel.forEach((_, i) => { ringLevel[i] = 1 - smooth(clamp01((b - 0.06 - i * 0.13) / 0.16)); });
      // et pour finir, les roues avant se braquent
      steer = smooth(clamp01((t - 0.78) / 0.18));
    }
    throwStones(k === 3 ? clamp01((t - 0.58) / 0.42) : 0);
    G.uTint.value = k < 4 ? 0 : k === 4 ? e : 1;
    // esthétique : les lumières du studio font un tour complet pendant le lustrage ; à la finale, elles repartent
    envTour = k === 1 ? lustre * Math.PI * 2 : k === 5 ? Math.PI * 1.7 * e : 0;
    // finale : l'allumage des phares éblouit un instant
    exposureBoost = k === 1 ? Math.sin(Math.PI * lustre) * 0.2 : k === 5 ? lamps.flash * 0.18 : 0;
  }
  function scrub(value) {
    pTarget = Math.min(STEPS, Math.max(0, value));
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
  const base = { d: 11.12, y: 1.95, dir: CAMERA_DIR };
  // Zone libre de l'écran (hors menu, texte et rail), en tangentes d'angle depuis l'axe de la caméra
  const safe = { l: -1, r: 1, t: 1, b: -1 };
  // Pour chaque cadrage (0 = haut de page, puis une prestation chacun) : le recul et le décalage latéral
  // qui gardent la voiture entière dans la zone libre. Recalculés à chaque changement de taille.
  // En haut de page s'y ajoute ty, la hauteur visée : la voiture descend dans l'image pour passer sous le titre.
  const fits = POSES.map(() => ({ zoom: 1, pan: 0, ty: 0.45 }));
  // Le titre du haut de page déborde à droite de la colonne de texte : à sa gauche (r), rien ne doit
  // monter plus haut que son pied (b). Mêmes unités que la zone libre.
  let title = null;
  const textNodes = (el) => { const out = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); while (w.nextNode()) out.push(w.currentNode); return out; };
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    wide = w >= 960;
    reflection.visible = veil.visible = wide;
    // grand écran : le texte occupe la gauche (au moins 540 px pour la colonne des prestations, 500 px pour
    // celle du haut de page), la voiture est centrée dans ce qui reste à droite. Sur un écran moyen, elle
    // n'est donc plus serrée contre le texte.
    const left = Math.max(w * 0.42, 540), leftHero = Math.max(w * 0.42, 500);
    const shift = wide ? leftHero - w * 0.03 : 0;
    // téléphone : la voiture dans la moitié haute, le texte défile en dessous (voir styles.css)
    const lift = wide ? 0 : h * 0.42;
    const fullW = w + shift, fullH = h + lift;
    camera.aspect = fullW / fullH;
    camera.fov = wide ? 28 : 34;
    camera.setViewOffset(fullW, fullH, 0, lift, w, h);
    camera.updateProjectionMatrix();
    // écran étroit : plus il est haut et fin, plus la caméra recule pour que la voiture tienne en largeur
    base.d = wide ? 11.12 : 9.9 * (1 + (1 - Math.min(w / h, 1)) * 1.05);
    base.y = wide ? 1.95 : 2.1;
    if (!tour) look.y = base.y;

    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tanH = tanV * camera.aspect;
    // gros plan de la finale : assez près pour que le phare remplisse l'image, assez loin pour qu'un écran
    // étroit montre encore un bon mètre de face avant
    closeDist = Math.min(4.5, Math.max(1.7, (1.15 * fullH) / (2 * tanV * w)));
    const tx = (x) => ((x - fullW / 2) / (fullW / 2)) * tanH;
    const ty = (y) => ((fullH / 2 - (y + lift)) / (fullH / 2)) * tanV;
    if (wide) { safe.l = tx(left); safe.r = tx(w * 0.97); safe.t = ty(96); safe.b = ty(h - 84); }
    else { safe.l = tx(w * 0.03); safe.r = tx(w * 0.97); safe.t = ty(76); safe.b = ty(h * 0.44); }
    // Titre du haut de page, mesuré sur son texte (ses lignes occupent toute la colonne) et replacé
    // là où il se trouve quand la page est tout en haut
    title = null;
    if (wide && avoid) {
      const stage = host.getBoundingClientRect(), top = host.parentElement.getBoundingClientRect().top;
      const range = document.createRange();
      let right = -Infinity;
      for (const node of textNodes(avoid)) { range.selectNodeContents(node); for (const b of range.getClientRects()) right = Math.max(right, b.right); }
      const edge = right - stage.left + 28;
      if (edge > leftHero) title = { r: tx(edge), b: ty(avoid.getBoundingClientRect().bottom - top + 10) };
    }
    // haut de page : la voiture tourne, le recul doit convenir sous tous les angles
    // (sans décalage : la voiture tourne autour de son centre)
    // Sur téléphone, on tolère que le nez et l'arrière dépassent un peu au moment où elle passe de profil :
    // sinon elle paraîtrait toute petite de trois quarts.
    const hero = fits[0];
    hero.zoom = 1; hero.pan = 0; hero.ty = 0.45;
    const { l, r } = safe;
    if (wide) safe.l = tx(leftHero); else { safe.l = tx(-w * 0.12); safe.r = tx(w * 1.12); }
    for (let pass = 0; pass < 16; pass++) {
      let over = 0, into = -Infinity;
      for (let i = 0; i < 24; i++) {
        const e = extent(base.d * hero.zoom, base.y, hero.ty, 0, (i / 24) * Math.PI * 2);
        over = Math.max(over, overflow(e)); into = Math.max(into, e.o);
      }
      if (over > 1.002) hero.zoom *= 1 + (over - 1) * 1.05; // elle déborde : la caméra recule
      else if (into > 0) hero.ty += into * base.d * hero.zoom * 1.08; // elle monte sous le titre : la caméra vise plus haut, la voiture descend
      else break;
    }
    safe.l = l; safe.r = r;
    // anneaux lumineux : le haut du grand anneau vient se ranger juste sous le menu, quel que soit l'écran
    // (sans jamais descendre sur la voiture)
    {
      const d = base.d * hero.zoom, top = Math.atan(safe.t) - Math.atan((base.y - hero.ty) / d) - 0.007, g = RINGS[0];
      const wanted = base.y + (d + g.back + g.r * Math.cos(g.tilt)) * Math.tan(top);
      ringGroup.position.y = Math.min(0.8, Math.max(-0.45, wanted - (g.y + g.r * Math.sin(g.tilt))));
    }
    // carbone : des mèches fines, d'environ WEAVE_PX pixels en haut de page, donc plus serrées sur un écran
    // plus fin ; jamais plus de 220 par mètre (4,5 mm), la taille d'un vrai tissage vu de près
    U.uWeave.value = Math.min(220, Math.max(40, (fullH * renderer.getPixelRatio()) / (2 * base.d * hero.zoom * tanV * WEAVE_PX)));
    // prestations : la voiture est recentrée dans la zone libre, puis reculée si elle déborde encore
    for (let k = 1; k < POSES.length; k++) { const s = POSES[k]; Object.assign(fits[k], fit(s.dist, s.y, s.ty, s.fitRot ?? s.rot, true)); }
    wake();
  }

  // Étendue de la voiture à l'écran pour un cadrage donné, en tangentes d'angle depuis l'axe de la caméra
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), v = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const ext = { l: 0, r: 0, t: 0, b: 0, o: 0 }; // o : de combien la voiture monte sous le titre du haut de page
  function extent(d, y, ty, pan, rot) {
    const px = base.dir.y * pan, pz = -base.dir.x * pan;
    const cx = base.dir.x * d + px, cz = base.dir.y * d + pz;
    fwd.set(px - cx, ty - y, pz - cz).normalize();
    right.crossVectors(fwd, UP).normalize();
    up.crossVectors(right, fwd);
    const c = Math.cos(rot), s = Math.sin(rot);
    ext.l = ext.b = Infinity; ext.r = ext.t = ext.o = -Infinity;
    for (const p of hull) {
      v.set(p.x * c + p.z * s - cx, p.y - y, -p.x * s + p.z * c - cz);
      const z = v.dot(fwd), x = v.dot(right) / z, yy = v.dot(up) / z;
      ext.l = Math.min(ext.l, x); ext.r = Math.max(ext.r, x); ext.b = Math.min(ext.b, yy); ext.t = Math.max(ext.t, yy);
      if (title && x < title.r) ext.o = Math.max(ext.o, yy - title.b);
    }
    return ext;
  }
  // Débordement de la zone libre : 1 = la voiture touche le bord
  const overflow = (e) => Math.max(e.r / safe.r, e.l / safe.l, e.t / safe.t, e.b / safe.b);
  function fit(dist, y, ty, rot, center) {
    const d0 = base.d * dist;
    let d = d0, pan = 0;
    for (let i = 0; i < 12; i++) {
      // décaler la caméra vers la droite fait glisser la voiture vers la gauche de l'image
      if (center) { const e = extent(d, y, ty, pan, rot); pan += ((e.l + e.r) / 2 - (safe.l + safe.r) / 2) * d; }
      const o = overflow(extent(d, y, ty, pan, rot));
      if (o <= 1.002) { if (!center || i > 2) break; } else d *= 1 + (o - 1) * 1.05;
    }
    return { zoom: d / d0, pan };
  }
  new ResizeObserver(resize).observe(host);
  document.fonts?.ready.then(resize); // la largeur du titre change quand sa police arrive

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
      if (topK === 1) U.uTop.value.x = axisMin - span * 0.05 + span * 1.1 * topTour;
    } else {
      if (tour) { leaveTour(); U.uTop.value.x = axisMin - span * 0.05 + span * 1.1 * easeInOut(topK); }
      look.dist = 1; look.y = base.y; look.ty = fits[0].ty; look.pan = 0; look.zoom = fits[0].zoom;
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

    if (steerNow !== steer) { steerNow = steer; for (const pivot of steerPivots) pivot.rotation.y = STEER * steer; }

    if (topK !== (top ? 1 : 0)) {
      topK = reducedMotion ? (top ? 1 : 0) : clamp01(topK + (top ? dt : -dt) / 1.2);
      U.uTop.value.x = axisMin - span * 0.05 + span * 1.1 * easeInOut(topK);
      moving = true;
    }

    // allumage du studio au chargement : la lumière monte, la caméra s'approche
    let dolly = 0;
    if (intro) {
      const t = clamp01((now - intro) / 2400), k = easeOut(t);
      scene.environmentIntensity = k; floorMat.opacity = k;
      // les anneaux s'allument l'un après l'autre, avec l'hésitation d'un tube qui démarre
      rings.forEach((_, i) => {
        const x = clamp01((now - intro - 500 - i * 280) / 520);
        lightRing(i, x <= 0 ? 0 : x < 0.14 ? 0.7 : x < 0.3 ? 0.1 : x < 0.44 ? 0.85 : x < 0.56 ? 0.35 : 0.6 + 0.4 * x);
      });
      dolly = (1 - k) * 0.22;
      if (t < 1) moving = true; else intro = null;
    } else {
      rings.forEach((_, i) => lightRing(i, ringLevel[i]));
      scene.environmentIntensity = 1 - 0.45 * studioDim; floorMat.opacity = 1 - 0.5 * studioDim;
    }

    if (Math.abs(pointerTarget - pointer) > 0.001) { pointer += (pointerTarget - pointer) * (1 - Math.exp(-dt * 3)); moving = true; }
    scene.environmentRotation.y = pointer * 0.45 + envTour;
    renderer.toneMappingExposure = 1.05 + exposureBoost;

    const d = base.d * look.dist * look.zoom * (1 + dolly);
    // décalage latéral : caméra et point visé glissent ensemble vers la droite de l'image
    const px = base.dir.y * look.pan, pz = -base.dir.x * look.pan;
    camera.position.set(base.dir.x * d + px, look.y, base.dir.y * d + pz);
    target.set(px, look.ty, pz);
    if (look.f > 0) { camera.position.lerp(closeCam, look.f); target.lerp(closeTarget, look.f); }
    camera.lookAt(target);
    aimRings();
    aimLamps();

    renderer.render(scene, camera);
    if (moving && visible && !document.hidden) requestAnimationFrame(frame); else running = false;
  }

  resize();
  if (!reducedMotion) intro = performance.now();
  running = true; last = performance.now(); frame(last);
  onReady?.();
  return { setLook, setTop, scrub, get current() { return current; }, get inTour() { return !!tour; } };
}
