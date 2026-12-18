/* BUSI 371 — home intro (three.js).
   Dots swirl in 3D, gather into RICE, twist through a vortex into an owl, then fly onto the real
   #title and hand over to it.
   Contract with index.html: runs only while <html> has .intro; see the inline script there. */

const root = document.documentElement;

/* Shapes, in order: the big word, the owl the vortex twists into, then always the real heading.
   To use a Rice logo instead of the word, swap the first entry for an image, e.g.
     { image: '/assets/rice-logo.svg' }
   Images are sampled by alpha, so any SVG/PNG with a transparent background works.
   `box` returns the [width, height] the shape is fitted into, in CSS px. */
const SHAPES = [
  { text: 'RICE', weight: 800, depth: 110 },
  { image: '/assets/owl.svg', depth: 6, even: true, dotScale: 1.2, box: (W, H) => [W * (W < 700 ? 0.84 : 0.6), Math.min(H * 0.56, 460)] },
  { title: '#title' },
];

/* Timeline, in seconds. */
const T = {
  fadeIn: 0.3,      // dots fade up
  gather: [0.1, 1.5],   // swirl -> RICE (per-dot stagger inside this window)
  vortex: [2.1, 3.5],   // RICE -> owl, twisting round the centre of the screen
  morph: [4.3, 5.5],    // owl -> title, sweeping left to right
  skip: 0.35,       // morph length after a click/key/scroll/touch
  fadeOut: 0.55,    // dots fade while the heading fades in
};

const FOV = 35, DIST = 10;   // camera; world units per CSS px follow from these and the viewport height

const ease = {
  inOutCubic: 'float inOutCubic(float t){ return t < .5 ? 4.*t*t*t : 1. - pow(-2.*t + 2., 3.) / 2.; }',
  outExpo: 'float outExpo(float t){ return t >= 1. ? 1. : 1. - pow(2., -10. * t); }',
};
const outExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const inOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (t) => Math.min(1, Math.max(0, t));

if (root.classList.contains('intro')) run().catch(fail);

let cleanupFn = null;
function fail(err) {
  if (err) console.warn('[intro]', err);
  try { cleanupFn && cleanupFn(); } catch (e) {}
  root.classList.remove('intro', 'title-in');
}

async function run() {
  const THREE = await import('/vendor/three/three.module.min.js');
  const title = document.getElementById('title');
  if (!title) throw new Error('no #title');

  const N = innerWidth < 700 ? 2500 : 5000;
  const css = getComputedStyle(root);
  const ink = cssColor(css.getPropertyValue('--ink').trim() || '#111');
  const accent = cssColor(css.getPropertyValue('--accent').trim() || '#3c6e42');
  const hiVar = css.getPropertyValue('--hi').trim();   // Houston Blue on the Rice palette; optional
  const hi = hiVar ? cssColor(hiVar) : accent;
  const fontFamily = css.getPropertyValue('--font').trim() || 'sans-serif';

  /* ---------- renderer, camera, canvas ---------- */
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', zIndex: 50, pointerEvents: 'none' });
  canvas.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.set(0, 0, DIST);
  let W = 0, H = 0, upp = 1;   // upp = world units per CSS pixel on the z=0 plane

  /* ---------- per-dot attributes (all positions in CSS px, origin at viewport centre, y up) ---------- */
  const start = new Float32Array(N * 3);   // galaxy, in its own plane
  const shapeA = new Float32Array(N * 3);  // RICE
  const shapeO = new Float32Array(N * 3);  // the owl
  const shapeB = new Float32Array(N * 3);  // the title
  const rnd = new Float32Array(N * 4);     // size, colour (0 ink, 1 accent, 2 hi), gather delay, morph delay
  const vrt = new Float32Array(N * 2);     // vortex delay, per-dot depth of the dip
  const geometry = new THREE.BufferGeometry();

  function buildGalaxy() {
    const R = Math.max(innerWidth, innerHeight) * 0.36;
    for (let i = 0; i < N; i++) {
      const r = R * (0.08 + Math.pow(Math.random(), 0.7));
      const arm = (i % 3) * (Math.PI * 2 / 3);
      const a = arm + (r / R) * 3.2 + gauss() * 0.28;
      start[i * 3] = Math.cos(a) * r + gauss() * R * 0.03;
      start[i * 3 + 1] = gauss() * R * 0.05 * (1.2 - r / R);
      start[i * 3 + 2] = Math.sin(a) * r + gauss() * R * 0.03;
      const rn = r / R;
      rnd[i * 4] = 0.55 + Math.pow(Math.random(), 2) * 1.1;                    // size factor
      const c = Math.random();
      rnd[i * 4 + 1] = c < 0.12 ? 1 : c < (hiVar ? 0.18 : 0.12) ? 2 : 0;       // accent / hi dots
      vrt[i * 2 + 1] = Math.random();
      rnd[i * 4 + 2] = clamp01(0.55 * rn + 0.45 * Math.random());              // gather stagger: inner arms first
    }
  }

  // Fill shapeA (RICE), shapeO (owl) and shapeB (title), and the staggers, for the current viewport.
  let titleDot = 2, shapeDot = 3, owlDot = 2;
  async function buildTargets() {
    W = innerWidth; H = innerHeight;
    const [a, o] = await Promise.all([sampleShape(SHAPES[0]), sampleShape(SHAPES[1]), fontsReady()]);
    shapeA.set(a.pos); shapeDot = a.dot;
    shapeO.set(o.pos); owlDot = o.dot;
    // vortex: the outside of the word is drawn in first, like water into a drain
    let rMax = 1;
    for (let i = 0; i < N; i++) rMax = Math.max(rMax, Math.hypot(shapeA[i * 3], shapeA[i * 3 + 1]));
    for (let i = 0; i < N; i++) vrt[i * 2] = clamp01(0.75 * (1 - Math.hypot(shapeA[i * 3], shapeA[i * 3 + 1]) / rMax) + 0.25 * Math.random());
    const b = sampleTitle();
    shapeB.set(b.pos); titleDot = b.dot;
    // morph sweeps left to right across the title, with a little noise
    const half = Math.max(1, b.halfWidth);
    for (let i = 0; i < N; i++) rnd[i * 4 + 3] = clamp01(0.65 * (shapeB[i * 3] - b.cx + half) / (2 * half) + 0.35 * Math.random());
  }

  function sampleShape(s) {
    // fit the shape into a centred box
    const [bw, bh] = s.box ? s.box(W, H) : [Math.min(W * (W < 700 ? 0.84 : 0.68), 960), Math.min(H * 0.36, 360)];
    const depth = (s.depth ?? 70) * Math.min(1, W / 1000);
    if (s.image) return loadImage(s.image).then((img) => {
      const k = Math.min(bw / img.width, bh / img.height);
      const w = Math.round(img.width * k), h = Math.round(img.height * k);
      const c = makeCanvas(w, h);
      c.ctx.drawImage(img, 0, 0, w, h);
      return fromCanvas(c, w / 2, h / 2, depth, s);
    });
    const font = (px) => `${s.weight || 800} ${px}px ${fontFamily}`;
    const m = makeCanvas(1, 1).ctx;
    m.font = font(200);
    const k = Math.min(bw / m.measureText(s.text).width, bh / 150);   // ~150px cap height at 200px
    const px = Math.floor(200 * k);
    m.font = font(px);
    const mt = m.measureText(s.text);
    const w = Math.ceil(mt.width) + 8, asc = Math.ceil(mt.actualBoundingBoxAscent), desc = Math.ceil(mt.actualBoundingBoxDescent);
    const c = makeCanvas(w, asc + desc + 8);
    c.ctx.font = font(px);
    c.ctx.fillText(s.text, 4, asc + 4);
    return Promise.resolve(fromCanvas(c, w / 2, (asc + desc + 8) / 2, depth));
  }

  // Draw "BUSI 371" exactly as the h1 renders it, and map it onto the h1's box.
  function sampleTitle() {
    const cs = getComputedStyle(title);
    const rect = title.getBoundingClientRect();
    const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const pad = 6;
    const c = makeCanvas(Math.ceil(rect.width) + pad * 2, Math.ceil(rect.height) + pad * 2);
    const ctx = c.ctx;
    ctx.font = font;
    if ('letterSpacing' in ctx && cs.letterSpacing !== 'normal') ctx.letterSpacing = cs.letterSpacing;
    ctx.textBaseline = 'alphabetic';
    // CSS centres the font's content area (ascent+descent) inside each line box
    const mt = ctx.measureText(title.textContent);
    const asc = mt.fontBoundingBoxAscent, desc = mt.fontBoundingBoxDescent;
    const lh = cs.lineHeight === 'normal' ? asc + desc : parseFloat(cs.lineHeight);
    const baseline = (lh - (asc + desc)) / 2 + asc;
    ctx.textAlign = cs.textAlign === 'center' ? 'center' : 'left';
    const x = ctx.textAlign === 'center' ? pad + rect.width / 2 : pad;
    ctx.fillText(title.textContent, x, pad + baseline);
    // canvas px -> viewport px (centre origin, y up)
    const ox = rect.left - pad, oy = rect.top - pad;
    const out = fromCanvas(c, W / 2 - ox, H / 2 - oy, 0);
    out.cx = rect.left + rect.width / 2 - W / 2;
    out.halfWidth = rect.width / 2;
    return out;
  }

  // Pick N filled pixels (alpha > 50%), repeating if needed. Returns px positions around (cx, cy) and a dot size.
  // opts.even spreads the picks evenly (one per grid cell), which keeps thin line art crisp.
  function fromCanvas(c, cx, cy, depth, opts = {}) {
    const { data, width, height } = c.ctx.getImageData(0, 0, c.w, c.h);
    let hits = [];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3] > 128) hits.push(x, y);
    const filled = hits.length / 2;
    if (!filled) throw new Error('empty shape');
    if (opts.even && filled > N) hits = evenPick(hits, N);
    const count = hits.length / 2;
    // partial Fisher–Yates: a random subset without repeats; if N > count, the shuffled set repeats
    const idx = new Uint32Array(count);
    for (let i = 0; i < count; i++) idx[i] = i;
    for (let j = 0; j < Math.min(N, count); j++) {
      const r = j + Math.floor(Math.random() * (count - j));
      const t = idx[j]; idx[j] = idx[r]; idx[r] = t;
    }
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const p = idx[i % count];
      pos[i * 3] = hits[p * 2] + Math.random() - cx;
      pos[i * 3 + 1] = cy - (hits[p * 2 + 1] + Math.random());
      pos[i * 3 + 2] = depth ? gauss() * depth * 0.5 : 0;
    }
    // dot size that covers the glyphs at this density
    const dot = Math.min(3, Math.max(1.5, 0.7 * Math.sqrt(filled / N) + 0.9)) * (opts.dotScale || 1);
    return { pos, dot };
  }

  // One random pixel from each cell of the coarsest grid that still has at least n occupied cells.
  function evenPick(hits, n) {
    const cells = (size) => {
      const m = new Map();
      for (let i = 0; i < hits.length; i += 2) {
        const key = Math.floor(hits[i] / size) * 65536 + Math.floor(hits[i + 1] / size);
        const list = m.get(key);
        if (list) list.push(i); else m.set(key, [i]);
      }
      return m;
    };
    let lo = 1, hi = 32;
    for (let k = 0; k < 18; k++) { const mid = (lo + hi) / 2; if (cells(mid).size >= n) lo = mid; else hi = mid; }
    const out = [];
    for (const list of cells(lo).values()) {
      const i = list[Math.floor(Math.random() * list.length)];
      out.push(hits[i], hits[i + 1]);
    }
    return out;
  }

  buildGalaxy();
  await buildTargets();

  geometry.setAttribute('position', new THREE.BufferAttribute(start, 3));   // used as the galaxy position
  geometry.setAttribute('aA', new THREE.BufferAttribute(shapeA, 3));
  geometry.setAttribute('aO', new THREE.BufferAttribute(shapeO, 3));
  geometry.setAttribute('aV', new THREE.BufferAttribute(vrt, 2));
  geometry.setAttribute('aB', new THREE.BufferAttribute(shapeB, 3));
  geometry.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 4));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);    // never cull

  /* ---------- material: round, soft dots; all motion runs in the vertex shader ---------- */
  const uniforms = {
    uTime: { value: 0 },
    uUpp: { value: 1 },
    uPR: { value: renderer.getPixelRatio() },
    uDist: { value: DIST },
    uGather: { value: new THREE.Vector2(T.gather[0], T.gather[1]) },
    uVortex: { value: new THREE.Vector3(T.vortex[0], T.vortex[1] - T.vortex[0], 0.3) }, // start, total, stagger share
    uMorph: { value: new THREE.Vector3(T.morph[0], T.morph[1] - T.morph[0], 0.3) }, // start, total, stagger share
    uVR: { value: 400 },   // radius (px) inside which the vortex turns faster
    uSizeA: { value: shapeDot },
    uSizeO: { value: owlDot },
    uSizeB: { value: titleDot },
    uAlpha: { value: 0 },
    uInk: { value: new THREE.Color().setRGB(...ink) },
    uAccent: { value: new THREE.Color().setRGB(...accent) },
    uHi: { value: new THREE.Color().setRGB(...hi) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, depthTest: false,
    vertexShader: /* glsl */`
      uniform float uTime, uUpp, uPR, uDist, uSizeA, uSizeO, uSizeB, uVR;
      uniform vec2 uGather;
      uniform vec3 uVortex, uMorph;
      uniform vec3 uInk, uAccent, uHi;
      attribute vec3 aA, aO, aB;
      attribute vec4 aRnd;
      attribute vec2 aV;
      varying vec3 vColor;
      ${ease.inOutCubic}
      ${ease.outExpo}
      void main() {
        // 1. galaxy: spins in its own plane (inner dots faster), plane tilted toward the viewer
        float r = length(position.xz);
        float spin = uTime * (0.25 + 60. / (r + 120.));
        float c = cos(spin), s = sin(spin);
        vec3 g = vec3(c * position.x - s * position.z, position.y, s * position.x + c * position.z);
        float tx = 1.05; // tilt
        g = vec3(g.x, g.y * cos(tx) - g.z * sin(tx), g.y * sin(tx) + g.z * cos(tx));

        // 2. gather into the first shape, staggered per dot
        float span = uGather.y - uGather.x, dur = span * 0.6;
        float k1 = inOutCubic(clamp((uTime - uGather.x - aRnd.z * (span - dur)) / dur, 0., 1.));
        float ph = aRnd.x * 37.0 + aRnd.z * 61.0;
        vec3 breathe = vec3(sin(uTime * 1.7 + ph), cos(uTime * 1.3 + ph * 1.3), sin(uTime * 0.9 + ph * 0.7) * 4.) * 1.6;
        vec3 p = mix(g, aA + breathe * k1, k1);

        // 3. vortex into the owl: one clockwise turn round the screen centre, plus a twist that
        //    winds up and unwinds (inner dots turn further), the radius drawn in halfway, z dipping away
        float vdur = uVortex.y * (1. - uVortex.z);
        float k3 = clamp((uTime - uVortex.x - aV.x * uVortex.y * uVortex.z) / vdur, 0., 1.);
        float e3 = inOutCubic(k3);
        vec3 to = aO + breathe * 0.5;   // calmer breathing keeps the fine lines crisp
        float r0 = length(p.xy), r1 = length(to.xy);
        float a0 = atan(p.y, p.x), a1 = atan(to.y, to.x);
        float da = a1 - a0;
        da -= 6.2831853 * floor((da + 3.1415927) / 6.2831853);   // shortest way round
        float bump = sin(3.1415927 * e3);
        float rad = mix(r0, r1, e3);
        float inner = 1. - clamp(rad / uVR, 0., 1.);
        float ang = a0 + da * e3 - 6.2831853 * e3 - bump * (0.35 + 1.25 * inner * inner);
        rad *= 1. - 0.42 * bump;
        if (k3 > 0.) p = vec3(cos(ang) * rad, sin(ang) * rad, mix(p.z, to.z, e3) - bump * (120. + 160. * aV.y));

        // 4. morph onto the title, sweeping left to right; z flattens as they land
        float mdur = uMorph.y * (1. - uMorph.z);
        float k2 = clamp((uTime - uMorph.x - aRnd.w * uMorph.y * uMorph.z) / mdur, 0., 1.);
        float e2 = inOutCubic(k2);
        p = mix(p, aB, e2);
        p.z *= 1. - outExpo(k2);
        // a soft arc in z on the way, so the flight reads as 3D
        p.z += sin(k2 * 3.14159) * 60. * (aRnd.x - 0.9);

        vec4 mv = modelViewMatrix * vec4(p * uUpp, 1.);
        gl_Position = projectionMatrix * mv;
        float size = mix(mix(2.2, uSizeA, k1) * aRnd.x, uSizeO * mix(aRnd.x, 1., 0.45), e3);
        size = mix(size, uSizeB * mix(aRnd.x, 1., 0.6), e2);
        gl_PointSize = size * uPR * (uDist / -mv.z);
        vColor = aRnd.y > 1.5 ? uHi : aRnd.y > 0.5 ? uAccent : uInk;
      }`,
    fragmentShader: /* glsl */`
      uniform float uAlpha;
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - .5);
        float a = smoothstep(.5, .32, d) * uAlpha;
        if (a < .01) discard;
        gl_FragColor = vec4(vColor, a);
      }`,
  });
  const points = new THREE.Points(geometry, material);
  scene.add(points);

  /* ---------- sizing ---------- */
  function layout() {
    W = innerWidth; H = innerHeight;
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    renderer.setSize(W, H, false);
    upp = (2 * DIST * Math.tan((FOV * Math.PI) / 360)) / H;
    uniforms.uUpp.value = upp;
    uniforms.uVR.value = Math.min(W, H) * 0.45;
  }
  layout();
  let resizing = 0;
  const onResize = () => {
    layout();
    // re-measure the heading (its size follows vw) and refit the first shape
    const id = ++resizing;
    buildTargets().then(() => {
      if (id !== resizing || !geometry.attributes.aA) return;
      const at = geometry.attributes;
      at.aA.needsUpdate = at.aO.needsUpdate = at.aB.needsUpdate = at.aRnd.needsUpdate = at.aV.needsUpdate = true;
      uniforms.uSizeA.value = shapeDot; uniforms.uSizeO.value = owlDot; uniforms.uSizeB.value = titleDot;
    }).catch(fail);
  };
  addEventListener('resize', onResize);

  /* ---------- pointer parallax ---------- */
  const ptr = { x: 0, y: 0, sx: 0, sy: 0 };
  const onMove = (e) => { ptr.x = (e.clientX / W) * 2 - 1; ptr.y = (e.clientY / H) * 2 - 1; };
  addEventListener('pointermove', onMove, { passive: true });

  /* ---------- skip: any click, key, scroll or touch ---------- */
  let morphEnd = T.morph[1];
  const skipEvents = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
  const skip = () => {
    const now = clock();
    if (now >= uniforms.uMorph.value.x) return;   // already on the way
    uniforms.uMorph.value.set(now, T.skip, 0.25);
    morphEnd = now + T.skip;
  };
  skipEvents.forEach((ev) => addEventListener(ev, skip, { passive: true }));

  /* ---------- teardown ---------- */
  let raf = 0, done = false;
  cleanupFn = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    removeEventListener('resize', onResize);
    removeEventListener('pointermove', onMove);
    skipEvents.forEach((ev) => removeEventListener(ev, skip));
    geometry.dispose();
    material.dispose();
    renderer.dispose();
    renderer.forceContextLoss?.();
    canvas.remove();
  };

  /* ---------- loop ---------- */
  // the page gave up waiting (slow network): don't start over a page that is already showing
  if (!root.classList.contains('intro')) { cleanupFn(); return; }
  document.body.appendChild(canvas);
  const t0 = performance.now();
  const clock = () => (performance.now() - t0) / 1000;
  let handoffAt = 0, started = false;

  const frame = () => {
    if (done) return;
    const t = clock();
    uniforms.uTime.value = t;

    // group: turns from 35° to face you while gathering, then tilts with the pointer; level for the title
    const gather = outExpo(clamp01((t - T.gather[0]) / (T.gather[1] - T.gather[0])));
    const morph = inOutCubic(clamp01((t - uniforms.uMorph.value.x) / uniforms.uMorph.value.y));
    ptr.sx += (ptr.x - ptr.sx) * 0.06;
    ptr.sy += (ptr.y - ptr.sy) * 0.06;
    const free = gather * (1 - morph);
    points.rotation.y = ((35 * Math.PI) / 180) * (1 - gather) * (1 - morph) + ptr.sx * 0.22 * free;
    points.rotation.x = ptr.sy * 0.14 * free;

    // opacity: fade in, then out at the handoff
    let alpha = clamp01(t / T.fadeIn);
    if (!handoffAt && t >= morphEnd + 0.02) {
      handoffAt = t;
      root.classList.add('title-in');          // the real h1 fades in underneath
    }
    if (handoffAt) alpha *= 1 - clamp01((t - handoffAt) / T.fadeOut);
    uniforms.uAlpha.value = alpha;

    renderer.render(scene, camera);
    if (!started) {
      started = true;
      window.__introStarted = true;
      try { sessionStorage.setItem('intro', '1'); } catch (e) {}
    }
    if (handoffAt && t - handoffAt >= T.fadeOut + 0.05) return finish();
    raf = requestAnimationFrame(frame);
  };

  function finish() {
    cleanupFn();
    root.classList.remove('intro', 'title-in');
    root.classList.add('intro-done');
  }

  raf = requestAnimationFrame(frame);
}

/* ---------- helpers ---------- */
function makeCanvas(w, h) {
  const el = document.createElement('canvas');
  el.width = Math.max(1, w); el.height = Math.max(1, h);
  return { el, w: el.width, h: el.height, ctx: el.getContext('2d', { willReadFrequently: true }) };
}

function loadImage(src) {
  return new Promise((ok, no) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => no(new Error('image failed: ' + src));
    img.src = src;
  });
}

// Any CSS colour -> [r, g, b] in 0..1 (sRGB, as the page shows it)
function cssColor(str) {
  const { ctx } = makeCanvas(1, 1);
  ctx.fillStyle = '#000';
  ctx.fillStyle = str;
  ctx.fillRect(0, 0, 1, 1);
  const d = ctx.getImageData(0, 0, 1, 1).data;
  return [d[0] / 255, d[1] / 255, d[2] / 255];
}

// Wait for webfonts (so the dots land on the real glyphs), but never hold the intro up for long.
function fontsReady() {
  if (!document.fonts || !document.fonts.ready) return Promise.resolve();
  return Promise.race([document.fonts.ready, new Promise((ok) => setTimeout(ok, 1500))]);
}

function gauss() {
  return (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
}
