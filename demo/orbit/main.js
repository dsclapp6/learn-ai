import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/* ---------------------------------------------------------------- setup */
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
const Q = small
  ? { galaxy: 30000, orbit: 3600, stars: 1600, warp: 260, burst: 1400, rays: 600, dpr: 1.5 }
  : { galaxy: 85000, orbit: 9000, stars: 4500, warp: 560, burst: 3000, rays: 1400, dpr: 2 };

const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const PR = Math.min(devicePixelRatio, Q.dpr);
renderer.setPixelRatio(PR);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.setClearColor(0x060508, 1);

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 4000);
scene.add(camera);

const key = new THREE.DirectionalLight(0xfff1e0, 1.9);
key.position.set(4, 6, 5);
scene.add(key);
const rim = new THREE.DirectionalLight(0x9fb4ff, 1.1);
rim.position.set(-5, 2, -4);
scene.add(rim);

const COL = {
  gold: new THREE.Color('#ffd7a0'),
  amber: new THREE.Color('#d08a4a'),
  ember: new THREE.Color('#6e2a14'),
  white: new THREE.Color('#fff6ea'),
  ice: new THREE.Color('#a8bcff'),
};
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * v); };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const expoOut = t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const backOut = t => { t = clamp(t, 0, 1) - 1; return t * t * (2.5 * t + 1.5) + 1; };
const damp = (a, b, l, dt) => a + (b - a) * (1 - Math.exp(-l * dt));

const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
const SOFT_DOT = `float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); a *= a * a; if (a < 0.004) discard;`;

function points(attrs, material, count) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  for (const [name, arr, size] of attrs) g.setAttribute(name, new THREE.BufferAttribute(arr, size));
  const p = new THREE.Points(g, material);
  p.frustumCulled = false;
  return p;
}

/* -------------------------------------------------------------- galaxy */
const galaxyMat = new THREE.ShaderMaterial({
  ...additive,
  uniforms: { uTime: { value: 0 }, uSize: { value: small ? 1.1 : 1.15 }, uPR: { value: PR }, uBright: { value: 1 }, uWave: { value: 0 }, uHeat: { value: 0 } },
  vertexShader: /* glsl */`
    attribute vec4 aP; attribute vec3 aColor;
    uniform float uTime, uSize, uPR, uWave;
    varying vec3 vC; varying float vA;
    void main(){
      float r = aP.x;
      float a = aP.y + uTime * 1.1 / (2.0 + r * 0.3);
      vec3 p = vec3(cos(a) * r, aP.z, sin(a) * r);
      float w = sin(r * 0.42 - uTime * 5.5);
      p.y += w * exp(-r * 0.025) * uWave * 1.6;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = clamp(uSize * (0.35 + aP.w) * uPR * (220.0 / -mv.z), 1.0 * uPR, 13.0 * uPR);
      vA = smoothstep(4.0, 18.0, -mv.z) * (0.62 + 0.38 * sin(uTime * (0.8 + aP.w * 3.0) + aP.w * 50.0));
      vA *= 1.0 + max(w, 0.0) * uWave * 1.8;
      vC = aColor;
    }`,
  fragmentShader: /* glsl */`
    uniform float uBright, uHeat; varying vec3 vC; varying float vA;
    void main(){
      ${SOFT_DOT}
      vec3 c = mix(vC, vec3(1.0, 0.7, 0.4) * (vC.r + vC.g + vC.b) * 0.6, uHeat * 0.7);
      gl_FragColor = vec4(c * a * vA * uBright * (1.0 + uHeat), 1.0);
    }`,
});
const galaxy = (() => {
  const n = Q.galaxy, aP = new Float32Array(n * 4), aC = new Float32Array(n * 3), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    let r, th, y;
    if (i < n * 0.12) {
      r = 10 + Math.pow(Math.random(), 1.6) * 10;
      th = Math.random() * 6.2832;
      y = gauss() * 1.3;
      c.copy(COL.gold).lerp(COL.white, Math.random() * 0.5).multiplyScalar(0.5);
    } else {
      r = 11 + Math.pow(Math.random(), 1.25) * 85;
      th = (i % 4) / 4 * 6.2832 + r * 0.068 + Math.pow(Math.random(), 3) * (Math.random() < 0.5 ? -1 : 1) * 0.75;
      r = Math.abs(r + gauss() * (0.5 + r * 0.03));
      y = gauss() * (0.4 + 2.4 * Math.exp(-r / 25));
      const t = clamp((r - 11) / 85, 0, 1);
      if (t < 0.4) c.copy(COL.gold).lerp(COL.amber, t / 0.4); else c.copy(COL.amber).lerp(COL.ember, (t - 0.4) / 0.6);
      const q = Math.random();
      if (q < 0.05) c.copy(COL.white); else if (q < 0.075) c.copy(COL.ice);
      c.multiplyScalar(0.45 + Math.random() * 0.55);
    }
    aP.set([r, th, y, Math.random()], i * 4);
    aC.set([c.r, c.g, c.b], i * 3);
  }
  return points([['aP', aP, 4], ['aColor', aC, 3]], galaxyMat, n);
})();
galaxy.rotation.z = 0.06;
scene.add(galaxy);

const starsMat = new THREE.ShaderMaterial({
  ...additive,
  uniforms: { uTime: { value: 0 }, uPR: { value: PR } },
  vertexShader: /* glsl */`
    attribute float aR; uniform float uTime, uPR; varying float vA; varying vec3 vC;
    void main(){
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = (1.0 + aR * aR * 3.0) * uPR;
      vA = (0.3 + 0.7 * aR) * (0.6 + 0.4 * sin(uTime * (0.5 + aR * 2.0) + aR * 90.0));
      vC = mix(vec3(0.75, 0.82, 1.0), vec3(1.0, 0.88, 0.75), fract(aR * 7.0));
    }`,
  fragmentShader: /* glsl */`varying float vA; varying vec3 vC; void main(){ ${SOFT_DOT} gl_FragColor = vec4(vC * a * vA, 1.0); }`,
});
const stars = (() => {
  const n = Q.stars, g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), r = new Float32Array(n), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) { v.randomDirection().multiplyScalar(600 + Math.random() * 900); pos.set([v.x, v.y, v.z], i * 3); r[i] = Math.random(); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aR', new THREE.BufferAttribute(r, 1));
  const p = new THREE.Points(g, starsMat); p.frustumCulled = false; return p;
})();
scene.add(stars);

/* ------------------------------------------------------------- product */
const rig = new THREE.Group();
scene.add(rig);
const product = new THREE.Group();
rig.add(product);

const TAU = Math.PI * 2, HALF = Math.PI / 2;
const ACCENT = new THREE.Color(0xd08a4a);
const WARM = new THREE.Color(0xffb46b);
const FINISHES = [
  { body: 0x2b2b2d, rough: 0.5, glow: '#e0954f' },
  { body: 0xddd5c8, rough: 0.65, glow: '#fff1dc' },
  { body: 0xb8643a, rough: 0.55, glow: '#ff7a3a' },
];

// fine grain so the body reads as soft-touch, not plastic
const grain = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'), img = x.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) { const v = 120 + Math.random() * 30; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(8, 4);
  return t;
})();
const bodyMat = new THREE.MeshPhysicalMaterial({ color: FINISHES[0].body, roughness: 0.5, metalness: 0, bumpMap: grain, bumpScale: 0.6, clearcoat: 0.3, clearcoatRoughness: 0.45 });
const linerMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9, side: THREE.BackSide });
const metalMat = new THREE.MeshStandardMaterial({ color: 0xc9c1b4, roughness: 0.28, metalness: 1 });
const darkMat = new THREE.MeshStandardMaterial({ color: 0x161617, roughness: 0.75, metalness: 0.2 });
const holeMat = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1 });
const rubberMat = new THREE.MeshStandardMaterial({ color: 0x101011, roughness: 0.95 });
const coneMat = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.85, side: THREE.DoubleSide });
const pcbMat = new THREE.MeshStandardMaterial({ color: 0x14201a, roughness: 0.5, metalness: 0.3 });
const cellMat = new THREE.MeshStandardMaterial({ color: 0x8a4a24, roughness: 0.35, metalness: 0.4 });
const goldMat = new THREE.MeshStandardMaterial({ color: 0xc9a259, roughness: 0.3, metalness: 1 });
const ledMat = new THREE.MeshStandardMaterial({ color: 0x2a1a0e, emissive: WARM, emissiveIntensity: 2.2 });
const diffMat = new THREE.MeshStandardMaterial({ color: 0x2a2018, emissive: WARM, emissiveIntensity: 0.6, roughness: 0.4, side: THREE.DoubleSide });
const coilMat = new THREE.MeshStandardMaterial({ color: 0x2a2018, emissive: ACCENT, emissiveIntensity: 1.2, roughness: 0.4 });

function part(name, assembledY, explodedY, radius) {
  const g = new THREE.Group();
  g.userData = { name, a: assembledY, b: explodedY, r: radius, mats: [] };
  product.add(g);
  return g;
}
function track(g, mat, share) {
  const m = share ? mat : mat.clone();
  m.transparent = true;
  if (!g.userData.mats.includes(m)) g.userData.mats.push(m);
  return m;
}
function add(g, geo, mat, share) {
  const mesh = new THREE.Mesh(geo, track(g, mat, share));
  g.add(mesh);
  return mesh;
}
function addMany(g, geo, mat, matrices) {
  const im = new THREE.InstancedMesh(geo, track(g, mat), matrices.length);
  matrices.forEach((m, i) => im.setMatrixAt(i, m));
  g.add(im);
  return im;
}
const UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1);
// a matrix that puts an object at p with its +Y axis along dir
const placed = (p, dir, s = ONE) => new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize()), s);
// perforations on a sphere between two polar angles (degrees from the top)
function holes(r, from, to, rows, gap) {
  const out = [];
  for (let i = 0; i < rows; i++) {
    const th = THREE.MathUtils.degToRad(from + (to - from) * (i / Math.max(1, rows - 1)));
    const n = Math.floor(TAU * Math.sin(th) * r / gap);
    for (let k = 0; k < n; k++) {
      const ph = (k + (i % 2) * 0.5) / n * TAU;
      const dir = new THREE.Vector3(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
      out.push(placed(dir.clone().multiplyScalar(r), dir));
    }
  }
  return out;
}
const holeGeo = new THREE.CylinderGeometry(0.017, 0.017, 0.012, 10);
const around = (n, f) => Array.from({ length: n }, (_, k) => f(k / n * TAU, k));

/* shell: soft-touch dome, metal lip, top control with a status light and a ring of vents */
const shell = part('shell', 0, 2.05, 0.9);
add(shell, new THREE.SphereGeometry(1, 96, 48, 0, TAU, 0, HALF), bodyMat);
add(shell, new THREE.SphereGeometry(0.975, 64, 32, 0, TAU, 0, HALF), linerMat);
add(shell, new THREE.TorusGeometry(0.992, 0.014, 10, 180), metalMat).rotation.x = HALF;
add(shell, new THREE.CylinderGeometry(0.2, 0.21, 0.036, 64), metalMat).position.y = 0.985;
const capGroove = add(shell, new THREE.TorusGeometry(0.135, 0.005, 8, 72), darkMat);
capGroove.rotation.x = HALF; capGroove.position.y = 1.004;
add(shell, new THREE.SphereGeometry(0.016, 16, 8), ledMat, true).position.set(0, 1.004, 0.168);
addMany(shell, holeGeo, holeMat, holes(1.0, 15, 24, 3, 0.05));

/* light ring: brushed torus, glowing diffuser on its inner face, knurled grip, one marker */
const ring = part('ring', 0, 0.95, 1.12);
add(ring, new THREE.TorusGeometry(1.08, 0.05, 24, 180), metalMat).rotation.x = HALF;
add(ring, new THREE.CylinderGeometry(1.035, 1.035, 0.05, 180, 1, true), diffMat, true);
addMany(ring, new THREE.BoxGeometry(0.01, 0.07, 0.022), darkMat,
  around(120, a => new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(a) * 1.126, 0, Math.sin(a) * 1.126), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a, 0)), ONE)));
add(ring, new THREE.SphereGeometry(0.018, 12, 8), ledMat, true).position.set(0, 0.052, 1.08);

/* driver: magnet on top, glowing voice coil, paper cone firing down, rubber surround, basket spokes */
const core = part('core', 0, 0, 0.55);
add(core, new THREE.CylinderGeometry(0.24, 0.24, 0.025, 48), metalMat).position.y = 0.09;
add(core, new THREE.CylinderGeometry(0.22, 0.22, 0.15, 48), darkMat).position.y = 0.005;
const coil = add(core, new THREE.TorusGeometry(0.165, 0.02, 12, 64), coilMat, true);
coil.rotation.x = HALF; coil.position.y = -0.08;
const cone = add(core, new THREE.CylinderGeometry(0.16, 0.5, 0.27, 72, 1, true), coneMat);
cone.position.y = -0.22;
add(core, new THREE.SphereGeometry(0.16, 32, 12, 0, TAU, HALF, HALF), coneMat).position.y = -0.09;
add(core, new THREE.TorusGeometry(0.5, 0.03, 12, 120), rubberMat).rotation.x = HALF;
core.children[core.children.length - 1].position.y = -0.355;
add(core, new THREE.TorusGeometry(0.545, 0.012, 8, 120), metalMat).rotation.x = HALF;
core.children[core.children.length - 1].position.y = -0.36;
addMany(core, new THREE.BoxGeometry(0.03, 1, 0.012), metalMat, around(6, a => {
  const p0 = new THREE.Vector3(Math.cos(a) * 0.22, -0.02, Math.sin(a) * 0.22), p1 = new THREE.Vector3(Math.cos(a) * 0.545, -0.36, Math.sin(a) * 0.545);
  const d = p1.clone().sub(p0);
  return placed(p0.clone().add(p1).multiplyScalar(0.5), d, new THREE.Vector3(1, d.length(), 1));
}));

/* battery: six cells on a board, a charge controller, twelve charge lights, gold contacts */
const battery = part('battery', -0.55, -1.15, 0.55);
add(battery, new THREE.CylinderGeometry(0.5, 0.5, 0.025, 72), pcbMat).position.y = -0.12;
addMany(battery, new THREE.CylinderGeometry(0.085, 0.085, 0.2, 32), cellMat, around(6, a => new THREE.Matrix4().makeTranslation(Math.cos(a) * 0.3, -0.005, Math.sin(a) * 0.3)));
addMany(battery, new THREE.CylinderGeometry(0.05, 0.05, 0.012, 24), metalMat, around(6, a => new THREE.Matrix4().makeTranslation(Math.cos(a) * 0.3, 0.1, Math.sin(a) * 0.3)));
add(battery, new THREE.BoxGeometry(0.16, 0.03, 0.16), darkMat).position.y = -0.093;
addMany(battery, new THREE.BoxGeometry(0.05, 0.016, 0.03), darkMat, around(6, a => new THREE.Matrix4().compose(
  new THREE.Vector3(Math.cos(a + 0.52) * 0.42, -0.1, Math.sin(a + 0.52) * 0.42), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a, 0)), ONE)));
addMany(battery, new THREE.BoxGeometry(0.035, 0.012, 0.016), ledMat, around(12, a => new THREE.Matrix4().compose(
  new THREE.Vector3(Math.cos(a) * 0.485, -0.105, Math.sin(a) * 0.485), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a + HALF, 0)), ONE)));
addMany(battery, new THREE.CylinderGeometry(0.035, 0.035, 0.01, 20), goldMat, [-1, 1].map(s => new THREE.Matrix4().makeTranslation(s * 0.1, -0.137, 0)));

/* base: soft-touch bowl with the speaker grille, metal lip, rubber foot with charging contacts */
const base = part('base', 0, -2.05, 0.9);
add(base, new THREE.SphereGeometry(1, 96, 48, 0, TAU, HALF, HALF), bodyMat);
add(base, new THREE.SphereGeometry(0.975, 64, 32, 0, TAU, HALF, HALF), linerMat);
add(base, new THREE.TorusGeometry(0.992, 0.014, 10, 180), metalMat).rotation.x = HALF;
addMany(base, holeGeo, holeMat, holes(1.0, 104, 146, 11, 0.05));
add(base, new THREE.CylinderGeometry(0.5, 0.56, 0.08, 72), rubberMat).position.y = -0.99;
const footLip = add(base, new THREE.TorusGeometry(0.505, 0.01, 8, 96), metalMat);
footLip.rotation.x = HALF; footLip.position.y = -0.95;
addMany(base, new THREE.CylinderGeometry(0.04, 0.04, 0.01, 24), goldMat, [-1, 1].map(s => new THREE.Matrix4().makeTranslation(s * 0.12, -1.034, 0)));

const parts = [shell, ring, core, battery, base];
const bodyMats = [shell.userData.mats[0], base.userData.mats[0]];
const coreLight = new THREE.PointLight(0xffa860, 0, 9, 2);
core.add(coreLight);

/* the orbit: a particle ring that circles the product */
const orbitMat = new THREE.ShaderMaterial({
  ...additive,
  uniforms: { uTime: { value: 0 }, uPR: { value: PR }, uBright: { value: 1 }, uColor: { value: new THREE.Color(FINISHES[0].glow) } },
  vertexShader: /* glsl */`
    attribute vec4 aP; uniform float uTime, uPR; varying float vR; varying float vA;
    void main(){
      float a = aP.y + uTime * 2.4 / aP.x;
      vec3 p = vec3(cos(a) * aP.x, aP.z, sin(a) * aP.x);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = clamp((0.5 + aP.w * 1.2) * uPR * (24.0 / -mv.z), 0.8 * uPR, 7.0 * uPR);
      vR = aP.w;
      vA = 0.55 + 0.45 * sin(uTime * 3.0 + aP.w * 40.0);
    }`,
  fragmentShader: /* glsl */`
    uniform float uBright; uniform vec3 uColor; varying float vR; varying float vA;
    void main(){ ${SOFT_DOT} gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.96, 0.9), vR * 0.55) * a * vA * uBright * 1.6, 1.0); }`,
});
const orbit = (() => {
  const n = Q.orbit, aP = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const band = Math.random() < 0.65 ? 1.75 + gauss() * 0.06 : 1.55 + Math.random() * 0.95;
    aP.set([band, Math.random() * 6.2832, gauss() * 0.025, Math.random()], i * 4);
  }
  return points([['aP', aP, 4]], orbitMat, n);
})();
const halo = new THREE.Group();
halo.add(orbit);
rig.add(halo);

/* sound: shockwave shells from the driver */
const shells = [];
for (let i = 0; i < 4; i++) {
  const m = new THREE.ShaderMaterial({
    ...additive,
    uniforms: { uA: { value: 0 }, uC: { value: WARM.clone() } },
    vertexShader: /* glsl */`varying vec3 vN; varying vec3 vV;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`uniform float uA; uniform vec3 uC; varying vec3 vN; varying vec3 vV;
      void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 5.0); gl_FragColor = vec4(uC * f * uA, 1.0); }`,
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), m);
  s.visible = false;
  core.add(s);
  shells.push(s);
}

/* light: sparks that stream off the ring */
const raysMat = new THREE.ShaderMaterial({
  ...additive,
  uniforms: { uTime: { value: 0 }, uPR: { value: PR }, uAmt: { value: 0 } },
  vertexShader: /* glsl */`
    attribute vec4 aP; uniform float uTime, uPR, uAmt; varying float vA;
    void main(){
      float f = fract(uTime * aP.z + aP.w);
      float r = 1.12 + f * f * 7.5;
      vec3 p = vec3(cos(aP.x) * r, aP.y * f * 2.5, sin(aP.x) * r);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = clamp((1.0 + aP.w * 1.5) * uPR * (22.0 / -mv.z), 0.8 * uPR, 6.0 * uPR);
      vA = pow(1.0 - f, 1.4) * uAmt;
    }`,
  fragmentShader: /* glsl */`varying float vA; void main(){ ${SOFT_DOT} gl_FragColor = vec4(vec3(1.0, 0.72, 0.42) * a * vA * 2.2, 1.0); }`,
});
const rays = (() => {
  const n = Q.rays, aP = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) aP.set([Math.random() * 6.2832, gauss() * 0.12, 0.25 + Math.random() * 0.4, Math.random()], i * 4);
  return points([['aP', aP, 4]], raysMat, n);
})();
ring.add(rays);

/* bursts: one-shot particle explosions */
const burstMat = new THREE.ShaderMaterial({
  ...additive,
  uniforms: { uT: { value: 9 }, uPR: { value: PR }, uFlat: { value: 0 }, uC: { value: WARM.clone() } },
  vertexShader: /* glsl */`
    attribute vec4 aD; uniform float uT, uPR, uFlat; varying float vA;
    void main(){
      vec3 d = aD.xyz; d.y *= mix(1.0, 0.06, uFlat);
      vec3 p = d * (1.0 - exp(-uT * 2.8)) * 8.0;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = clamp((0.8 + aD.w * 2.0) * uPR * (30.0 / -mv.z), 0.8 * uPR, 9.0 * uPR);
      vA = exp(-uT * 1.5);
    }`,
  fragmentShader: /* glsl */`uniform vec3 uC; varying float vA; void main(){ ${SOFT_DOT} gl_FragColor = vec4(mix(uC, vec3(1.0), 0.35) * a * vA * 2.0, 1.0); }`,
});
const burst = (() => {
  const n = Q.burst, aD = new Float32Array(n * 4), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) { v.randomDirection().multiplyScalar(0.25 + Math.pow(Math.random(), 0.6) * 0.85); aD.set([v.x, v.y, v.z, Math.random()], i * 4); }
  return points([['aD', aD, 4]], burstMat, n);
})();
burst.visible = false;
rig.add(burst);
function fireBurst(color, flat) {
  if (reduce) return;
  burstMat.uniforms.uT.value = 0;
  burstMat.uniforms.uFlat.value = flat ? 1 : 0;
  burstMat.uniforms.uC.value.set(color);
  burst.visible = true;
}

/* a glow so the product still reads as a star when the camera is far out */
const glow = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,236,210,1)'); g.addColorStop(0.18, 'rgba(255,190,120,.55)'); g.addColorStop(1, 'rgba(255,150,80,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), ...additive, opacity: 0 }));
  rig.add(s);
  return s;
})();

/* the galaxy's own core, seen once the product has travelled out */
const coreGlow = new THREE.Sprite(glow.material.clone());
coreGlow.scale.setScalar(34);
scene.add(coreGlow);

/* warp streaks: live in camera space and only show while the camera flies */
const warpMat = new THREE.ShaderMaterial({
  ...additive,
  uniforms: { uTime: { value: 0 }, uWarp: { value: 0 }, uDir: { value: 1 } },
  vertexShader: /* glsl */`
    attribute vec4 aS; uniform float uTime, uWarp, uDir; varying float vA;
    void main(){
      float z = -4.0 - fract(aS.z + uTime * 0.7 * uDir) * 110.0;
      z += aS.w * uWarp * 26.0;
      vec3 p = vec3(aS.xy, z);
      gl_Position = projectionMatrix * vec4(p, 1.0);
      vA = uWarp * mix(0.0, 1.0, aS.w) * smoothstep(-114.0, -70.0, z);
    }`,
  fragmentShader: /* glsl */`varying float vA; void main(){ gl_FragColor = vec4(vec3(1.0, 0.86, 0.68) * vA * 0.9, 1.0); }`,
});
const warp = (() => {
  const n = Q.warp, aS = new Float32Array(n * 8);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.2832, r = 3 + Math.pow(Math.random(), 0.7) * 26, z = Math.random();
    aS.set([Math.cos(a) * r, Math.sin(a) * r, z, 0, Math.cos(a) * r, Math.sin(a) * r, z, 1], i * 8);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
  g.setAttribute('aS', new THREE.BufferAttribute(aS, 4));
  const l = new THREE.LineSegments(g, warpMat);
  l.frustumCulled = false;
  camera.add(l);
  return l;
})();

/* ----------------------------------------------------------- post */
const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: small ? 0 : 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.9, 0.55, 0.6);
composer.addPass(bloom);
composer.addPass(new OutputPass());

/* -------------------------------------------------------------- poses */
// az/el in degrees, d distance; ty look-at lift; pos where the product is; e explode; f focus part (-1 all)
// ring: [scale, brightness, tilt]; snd sound shells; lit light ring blaze; gb galaxy brightness
const POSES = [
  { az: 20, el: 10, d: 8.6, ty: 0, pos: [0, 0, 0], e: 0, f: -1, ring: [1, 1, 0.42], snd: 0, lit: 0 },
  { az: 105, el: 12, d: 13.5, ty: 0, pos: [0, 0, 0], e: 1, f: -1, ring: [2.4, 0.1, 0], snd: 0, lit: 0 },
  { az: 190, el: -30, d: 6.2, ty: -0.2, pos: [0, 0, 0], e: 1, f: 2, ring: [1.3, 0, 0], snd: 1, lit: 0 },
  { az: 250, el: 40, d: 6.6, ty: 0.95, pos: [0, 0, 0], e: 1, f: 1, ring: [1.2, 1.2, 0], snd: 0, lit: 1 },
  { az: 338, el: 13, d: 9.5, ty: 0, pos: [-35, 8, 60], e: 0, f: -1, ring: [1.15, 1.1, 0.75], snd: 0, lit: 0 },
  { az: 380, el: 12, d: 8.4, ty: 0, pos: [0, 0, 0], e: 0, f: -1, ring: [1, 1, 0.42], snd: 0, lit: 0 },
  { az: 410, el: 58, d: 165, ty: 0, pos: [0, 0, 0], e: 0, f: -1, ring: [1, 1.4, 0], snd: 0, lit: 0, gb: 2.6 },
];
let phone = false, W = 0, H = 0;
const lerp = (a, b, t) => a + (b - a) * t;
const smoother = t => t * t * t * (t * (t * 6 - 15) + 10);
const zoomOf = i => (phone ? (i === 1 ? 1.7 : i < 6 ? 1.5 : 1.15) : 1);
const KEYS = ['az', 'el', 'ty', 'px', 'py', 'pz', 'rs', 'rb', 'rt', 'snd', 'lit', 'gb'];
const flat = i => {
  const p = POSES[i];
  return { az: p.az, el: p.el, d: p.d * zoomOf(i), ty: p.ty, px: p.pos[0], py: p.pos[1], pz: p.pos[2],
    rs: p.ring[0], rb: p.ring[1], rt: p.ring[2], snd: p.snd, lit: p.lit, gb: p.gb ?? 1,
    e: parts.map(() => p.e), dim: parts.map((_, k) => (p.f < 0 || p.f === k ? 1 : 0)) };
};
// blend two poses; parts get their own staggered, overshooting curve; distance blends on a log scale
function mix(A, B, k, f = k) {
  const o = { d: Math.exp(lerp(Math.log(A.d), Math.log(B.d), k)) };
  for (const key of KEYS) o[key] = lerp(A[key], B[key], k);
  o.dim = A.dim.map((x, j) => lerp(x, B.dim[j], k));
  o.e = A.e.map((x, j) => lerp(x, B.e[j], reduce ? k : backOut((f - 0.06 - j * 0.04) / 0.6)));
  return o;
}
// the pose for a scroll position p (0 = first section, 6 = last), with how far into a move it is
function poseAt(p) {
  const i = Math.min(Math.floor(p), POSES.length - 2), f = clamp(p - i, 0, 1);
  const A = flat(i), B = flat(i + 1), k = reduce ? f : smoother(f);
  return Object.assign(mix(A, B, k, f), { kick: Math.sin(Math.PI * k), dir: B.az >= A.az ? 1 : -1 });
}

/* numbers count up when their section comes in */
function countUp(el) {
  if (!el) return;
  el.dataset.text ??= el.textContent;
  const m = el.dataset.text.match(/^(\D*)(\d+)(.*)$/);
  if (!m || reduce) { el.textContent = el.dataset.text; return; }
  const n = +m[2], start = performance.now(), id = (el._id = (el._id || 0) + 1);
  const tick = now => {
    if (el._id !== id) return;
    const k = expoOut(clamp((now - start - 150) / 1100, 0, 1));
    el.textContent = m[1] + Math.round(n * k) + m[3];
    if (k < 1) requestAnimationFrame(tick);
  };
  el.textContent = m[1] + 0 + m[3];
  requestAnimationFrame(tick);
}

/* -------------------------------------------------------------- layout */
function resize() {
  // size from the canvas itself (100lvh), so a phone's address bar showing or hiding changes nothing
  const cw = renderer.domElement.clientWidth, ch = renderer.domElement.clientHeight;
  if (cw === W && ch === H) return;
  W = cw; H = ch;
  phone = W <= 760;
  renderer.setSize(W, H, false);
  composer.setPixelRatio(PR);
  composer.setSize(W, H);
  camera.aspect = W / H;
  // product zone: right 60% on desktop, top half on phone
  const cx = phone ? 0.5 : 0.66, cy = phone ? 0.32 : 0.5;
  camera.setViewOffset(W, H, (0.5 - cx) * W, (0.5 - cy) * H, W, H);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

/* ------------------------------------------------------------------ UI */
const ticks = [...document.querySelectorAll('.ticks button')];
const sections = [...document.querySelectorAll('.track section')];
const articles = [...document.querySelectorAll('.copy article')];
const LAST = sections.length - 1;

// scroll drives the animation directly; once scrolling stops, it settles on a section
let target = 0, prog = 0, settled = 0, snapTimer = 0, touching = false;
function readScroll() {
  const step = sections[1].offsetTop - sections[0].offsetTop || innerHeight;
  const max = document.documentElement.scrollHeight - innerHeight;
  target = scrollY >= max - 2 ? LAST : clamp(scrollY / step, 0, LAST);
}
function snap() {
  readScroll();
  const d = target - settled;
  // a nudge of a fifth of a section is enough to carry on to the next one
  const i = Math.abs(d) < 1 ? (d > 0.2 ? settled + 1 : d < -0.2 ? settled - 1 : settled) : Math.round(target);
  settled = clamp(i, 0, LAST);
  const y = Math.min(sections[settled].offsetTop, document.documentElement.scrollHeight - innerHeight);
  if (Math.abs(scrollY - y) > 2) scrollTo({ top: y, behavior: reduce ? 'auto' : 'smooth' });
}
const later = () => { clearTimeout(snapTimer); if (!touching) snapTimer = setTimeout(snap, 240); };
addEventListener('scroll', () => { readScroll(); later(); }, { passive: true });
addEventListener('touchstart', () => { touching = true; clearTimeout(snapTimer); }, { passive: true });
addEventListener('touchend', () => { touching = false; later(); }, { passive: true });
addEventListener('touchcancel', () => { touching = false; later(); }, { passive: true });
ticks.forEach((t, k) => t.addEventListener('click', () => { settled = k; sections[k].scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }); }));

let finish = 0, finFrom = new THREE.Color(FINISHES[0].body), finT = 1;
const glowFrom = new THREE.Color(), glowTo = new THREE.Color(FINISHES[0].glow);
document.querySelectorAll('.swatches button').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.swatches button').forEach(x => x.setAttribute('aria-checked', x === b));
  finFrom = bodyMats[0].color.clone();
  glowFrom.copy(orbitMat.uniforms.uColor.value);
  finish = +b.dataset.f;
  glowTo.set(FINISHES[finish].glow);
  finT = reduce ? 1 : 0;
  fireBurst(FINISHES[finish].glow, true);
}));

// copy, ticks and one-off effects follow whichever section the animation is closest to
let cur = -1;
function onSection(i) {
  if (i === cur) return;
  const prev = cur;
  cur = i;
  articles.forEach(a => a.classList.toggle('on', +a.dataset.i === i));
  ticks.forEach((t, k) => t.classList.toggle('on', k === i));
  countUp(document.querySelector(`.copy article[data-i="${i}"] .num`));
  if (prev < 0) return;
  if (POSES[i].e > POSES[prev].e) fireBurst('#ffc98a', false);
  else if (POSES[i].e < POSES[prev].e) fireBurst(FINISHES[finish].glow, true);
}

const ptr = { x: 0, y: 0, sx: 0, sy: 0 };
if (!small) addEventListener('pointermove', e => { ptr.x = e.clientX / innerWidth * 2 - 1; ptr.y = e.clientY / innerHeight * 2 - 1; });

const h1 = document.querySelector('.hero-copy h1');
h1.setAttribute('aria-label', h1.textContent);
h1.innerHTML = [...h1.textContent].map((ch, i) => `<span style="--i:${i}" aria-hidden="true">${ch}</span>`).join('');

const svg = document.querySelector('.leaders');
const labelEls = Object.fromEntries([...document.querySelectorAll('.labels span')].map(s => [s.dataset.part, s]));
svg.innerHTML = parts.map(() => '<line/><circle r="2.5"/>').join('');
const lines = [...svg.querySelectorAll('line')], dots = [...svg.querySelectorAll('circle')];
const v = new THREE.Vector3(), right = new THREE.Vector3();
function updateLabels() {
  right.setFromMatrixColumn(camera.matrixWorld, 0);
  const pts = parts.map(p => {
    p.getWorldPosition(v).addScaledVector(right, p.userData.r).project(camera);
    return [(v.x * 0.5 + 0.5) * W, (-v.y * 0.5 + 0.5) * H];
  });
  const colX = Math.min(Math.max(...pts.map(p => p[0])) + (phone ? 24 : 70), W - (phone ? 92 : 150));
  parts.forEach((p, k) => {
    const [x, y] = pts[k];
    lines[k].setAttribute('x1', x); lines[k].setAttribute('y1', y);
    lines[k].setAttribute('x2', colX - 10); lines[k].setAttribute('y2', y);
    dots[k].setAttribute('cx', x); dots[k].setAttribute('cy', y);
    labelEls[p.userData.name].style.transform = `translate(${colX}px, ${y}px) translateY(-50%)`;
  });
}

/* ---------------------------------------------------------------- loop */
const clock = new THREE.Clock();
const prevCam = new THREE.Vector3(), vel = new THREE.Vector3(), fwd = new THREE.Vector3();
let time = 0, warpAmt = 0, first = true, introAt = 0, FAR = null;
const D2R = Math.PI / 180;
let st = null;

function frame(now) {
  const dt = Math.min(clock.getDelta(), 0.1);
  time += dt * (reduce ? 0.3 : 1);

  prog = reduce ? target : damp(prog, target, 6, dt);
  if (Math.abs(prog - target) < 1e-4) prog = target;
  st = poseAt(prog);
  if (introAt) {
    // fly in from the edge of the galaxy
    const t = clamp((now - introAt) / 3400, 0, 1);
    const k = 1 - Math.pow(1 - t, 4);
    st = Object.assign(mix(FAR, st, k), { kick: Math.max(st.kick, Math.sin(Math.PI * k) * 0.5), dir: 1 });
    if (t >= 1) { introAt = 0; document.body.classList.remove('intro'); }
  }
  onSection(Math.round(prog));
  document.body.classList.toggle('labels-on', Math.abs(prog - 1) < 0.04);
  const kick = st.kick;

  // camera
  ptr.sx = damp(ptr.sx, ptr.x, 3, dt); ptr.sy = damp(ptr.sy, ptr.y, 3, dt);
  const az = (st.az + ptr.sx * 7) * D2R, el = (st.el + ptr.sy * 4) * D2R;
  const ty = st.py + st.ty;
  camera.position.set(st.px + Math.sin(az) * Math.cos(el) * st.d, ty + Math.sin(el) * st.d, st.pz + Math.cos(az) * Math.cos(el) * st.d);
  camera.lookAt(st.px, ty, st.pz);
  if (!reduce) {
    camera.rotateZ(0.22 * kick * st.dir);
    camera.fov = 30 + 16 * kick;
    camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld();

  // warp streaks from how fast the camera is flying forward or back
  if (first) { prevCam.copy(camera.position); first = false; }
  vel.subVectors(camera.position, prevCam).divideScalar(Math.max(dt, 1e-3));
  prevCam.copy(camera.position);
  camera.getWorldDirection(fwd);
  const fs = vel.dot(fwd);
  if (Math.abs(fs) > 2) warpMat.uniforms.uDir.value = Math.sign(fs);
  warpAmt = damp(warpAmt, reduce ? 0 : clamp((Math.abs(fs) - 5) / 45, 0, 1), 10, dt);
  warpMat.uniforms.uWarp.value = warpAmt;
  warp.visible = warpAmt > 0.01;

  // product
  rig.position.set(st.px, st.py, st.pz);
  product.rotation.y += dt * (reduce ? 0.08 : 0.4);
  product.position.y = Math.sin(time * 1.1) * 0.05;
  parts.forEach((p, k) => {
    const u = p.userData;
    p.position.y = u.a + (u.b - u.a) * st.e[k];
    u.mats.forEach(m => { m.opacity = st.dim[k]; m.depthWrite = st.dim[k] > 0.5; });
    p.visible = st.dim[k] > 0.01;
  });

  // sound: the cone thumps, the coil flares and shockwaves roll out through the galaxy
  const beat = Math.pow(0.5 + 0.5 * Math.sin(time * 6.2), 10);
  coilMat.emissiveIntensity = 1.2 + st.snd * (0.2 + beat * 1.6);
  cone.scale.y = 1 + st.snd * beat * 0.35;
  core.scale.setScalar(1 + st.snd * beat * 0.04);
  coreLight.intensity = st.snd * (1.2 + beat * 5);
  shells.forEach((s, i) => {
    const ph = (time * 0.5 + i / shells.length) % 1;
    s.scale.setScalar(0.45 + ph * 4.4);
    s.material.uniforms.uA.value = st.snd * Math.pow(1 - ph, 1.5) * 0.6;
    s.visible = st.snd > 0.01;
  });
  galaxyMat.uniforms.uWave.value = st.snd;

  // light: the diffuser blazes and the galaxy warms up
  diffMat.emissiveIntensity = 0.6 + st.lit * 3;
  raysMat.uniforms.uAmt.value = st.lit;
  rays.visible = st.lit > 0.01;
  galaxyMat.uniforms.uHeat.value = st.lit;

  // orbit ring
  halo.scale.setScalar(st.rs);
  halo.rotation.set(st.rt, 0, st.rt * 0.35);
  orbitMat.uniforms.uBright.value = st.rb;
  halo.visible = st.rb > 0.01;

  if (finT < 1) {
    finT = Math.min(1, finT + dt / 0.6);
    const k = expoOut(finT);
    const c = finFrom.clone().lerp(new THREE.Color(FINISHES[finish].body), k);
    bodyMats.forEach(m => { m.color.copy(c); m.roughness = FINISHES[finish].rough; });
    orbitMat.uniforms.uColor.value.copy(glowFrom).lerp(glowTo, k);
  }

  if (burst.visible) {
    burstMat.uniforms.uT.value += dt;
    if (burstMat.uniforms.uT.value > 3) burst.visible = false;
  }

  const far = clamp((st.d - 25) / 90, 0, 1);
  glow.material.opacity = far;
  glow.scale.setScalar(2 + st.d * 0.09);
  glow.visible = far > 0.01;
  const away = clamp((Math.hypot(st.px, st.py, st.pz) - 10) / 40, 0, 1);
  coreGlow.material.opacity = away * 0.75;
  coreGlow.visible = away > 0.01;

  galaxyMat.uniforms.uBright.value = st.gb;
  galaxyMat.uniforms.uSize.value = (small ? 1.1 : 1.15) * (1 + far * 0.7);
  galaxyMat.uniforms.uTime.value = time;
  starsMat.uniforms.uTime.value = time;
  orbitMat.uniforms.uTime.value = time;
  raysMat.uniforms.uTime.value = time;
  warpMat.uniforms.uTime.value = time;

  if (document.body.classList.contains('labels-on')) updateLabels();
  composer.render();
  requestAnimationFrame(frame);
}

/* -------------------------------------------------------------- start */
resize();
readScroll();
prog = target;
settled = Math.round(target);
if (Math.round(target) === 0 && !reduce) {
  FAR = Object.assign(flat(0), { az: -80, el: 62, d: 240 });
  introAt = performance.now();
  document.body.classList.add('intro');
}
requestAnimationFrame(frame);
