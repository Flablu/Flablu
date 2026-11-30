/* =========================================================
   Flablu — We Here, For You All
   UI interactions + Three.js liquid-glass object
   ========================================================= */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
let scrollP = 0;          // progres scroll (0 = atas, 1 = satu layar ke bawah)
let render3D = null;      // diisi setelah scene 3D siap

/* ---------- Tahun footer ---------- */
$$('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });

/* ---------- Jam & tanggal (kanan atas) ---------- */
const dateEl = $('#clock-date');
const timeEl = $('#clock-time');
function tick() {
  if (!dateEl || !timeEl) return;
  const now = new Date();
  dateEl.textContent = now.toLocaleDateString('en-US');
  timeEl.textContent = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}
tick();
setInterval(tick, 1000);

/* ---------- Refraksi liquid (Chromium saja) ---------- */
try {
  if (window.chrome && CSS.supports('backdrop-filter', 'url(#liquid)')) root.classList.add('refract');
} catch { /* abaikan */ }

/* ---------- Reveal saat scroll ---------- */
const reveals = $$('.reveal');
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
  reveals.forEach((el) => io.observe(el));
} else {
  reveals.forEach((el) => el.classList.add('in'));
}

/* ---------- Cahaya kursor + tilt pada kaca ---------- */
if (finePointer && !reduceMotion) {
  $$('.glass').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--lx', `${e.clientX - r.left}px`);
      el.style.setProperty('--ly', `${e.clientY - r.top}px`);
      el.style.setProperty('--lo', 1);
      if (el.classList.contains('tilt')) {
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        el.style.setProperty('--ry', `${(px * 9).toFixed(2)}deg`);
        el.style.setProperty('--rx', `${(-py * 9).toFixed(2)}deg`);
      }
    });
    el.addEventListener('pointerleave', () => {
      el.style.setProperty('--lo', 0);
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
    });
  });
}

/* ---------- Salin email ---------- */
const copyBtn = $('#copy-email');
if (copyBtn) {
  copyBtn.addEventListener('click', async () => {
    const text = copyBtn.dataset.email || '';
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch { /* abaikan */ }
      ta.remove();
    }
    const old = copyBtn.textContent;
    copyBtn.textContent = 'Copied!';
    setTimeout(() => { copyBtn.textContent = old; }, 1800);
  });
}

/* ---------- Scroll: veil, dock, progres 3D ---------- */
const dock = $('#dock');
function onScroll() {
  const h = window.innerHeight || 1;
  scrollP = Math.max(0, Math.min(window.scrollY / h, 1.5));
  root.style.setProperty('--veil', (Math.min(scrollP, 1) * 0.62).toFixed(3));
  if (dock) dock.classList.toggle('show', window.scrollY > h * 0.6);
}
window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', onScroll);
onScroll();

/* ---------- Pointer & parallax ---------- */
if (finePointer && !reduceMotion) {
  window.addEventListener('pointermove', (e) => {
    mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.ty = (e.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true });
}
const parallaxEls = $$('[data-depth]').map((el) => ({ el, depth: parseFloat(el.dataset.depth) || 0 }));

/* ---------- Loop animasi bersama ---------- */
let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  const k = Math.min(1, dt * 4);
  mouse.x += (mouse.tx - mouse.x) * k;
  mouse.y += (mouse.ty - mouse.y) * k;

  if (!reduceMotion && finePointer) {
    for (const p of parallaxEls) {
      p.el.style.translate = `${(mouse.x * p.depth).toFixed(2)}px ${(mouse.y * p.depth).toFixed(2)}px`;
    }
  }
  if (render3D) render3D(now / 1000, dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* =========================================================
   3D — kubus kaca cair (Three.js)
   ========================================================= */
function fallback() {
  root.classList.remove('gl-ready');
  root.classList.add('no-webgl');
}

function makeBackdropTexture(THREE) {
  // Latar gradasi yang akan "dibiaskan" oleh kaca
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#07080b';
  g.fillRect(0, 0, 512, 512);

  let r = g.createRadialGradient(370, 340, 0, 370, 340, 300);
  r.addColorStop(0, 'rgba(60,135,255,.85)');
  r.addColorStop(0.45, 'rgba(60,130,255,.28)');
  r.addColorStop(1, 'rgba(60,130,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 512, 512);

  r = g.createRadialGradient(150, 170, 0, 150, 170, 290);
  r.addColorStop(0, 'rgba(130,120,230,.6)');
  r.addColorStop(0.5, 'rgba(110,100,210,.2)');
  r.addColorStop(1, 'rgba(110,100,210,0)');
  g.fillStyle = r; g.fillRect(0, 0, 512, 512);

  // Garis cahaya diagonal (lens streak)
  g.save();
  g.translate(256, 270);
  g.rotate(-0.5);
  const l = g.createLinearGradient(0, -30, 0, 30);
  l.addColorStop(0, 'rgba(255,255,255,0)');
  l.addColorStop(0.5, 'rgba(232,242,255,.62)');
  l.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = l;
  g.fillRect(-420, -30, 840, 60);
  g.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

async function init3D() {
  const canvas = $('#gl');
  if (!canvas) return;

  let THREE, RoundedBoxGeometry, RoomEnvironment;
  try {
    THREE = await import('three');
    ({ RoundedBoxGeometry } = await import('three/addons/geometries/RoundedBoxGeometry.js'));
    ({ RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js'));
  } catch (err) {
    console.warn('3D modules failed to load:', err);
    return fallback();
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (err) {
    console.warn('WebGL unavailable:', err);
    return fallback();
  }

  const coarse = matchMedia('(pointer: coarse)').matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 60);
  camera.position.set(0, 0, 7);

  // Refleksi lingkungan (softbox) untuk kilau kaca
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  // Bidang latar (opaque) supaya ikut terbias oleh kaca
  const bgPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: makeBackdropTexture(THREE), toneMapped: false })
  );
  bgPlane.position.z = -6;
  scene.add(bgPlane);

  // Lampu berwarna
  const warm = new THREE.PointLight(0x3d7bff, 46, 14);
  warm.position.set(2.6, -1.6, 2.6);
  const cool = new THREE.PointLight(0x7fd6ff, 34, 14);
  cool.position.set(-3, 2.6, 3);
  const key = new THREE.DirectionalLight(0xffffff, 1.1);
  key.position.set(2, 3, 4);
  scene.add(warm, cool, key);

  // Objek: blok kaca tebal + cairan amber di dalamnya
  const rig = new THREE.Group();
  const glass = new THREE.Mesh(
    new RoundedBoxGeometry(2.2, 2.2, 2.2, 10, 0.55),
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0,
      roughness: 0.04,
      transmission: 1,
      thickness: 1.5,
      ior: 1.5,
      attenuationColor: new THREE.Color(0xb8d4ff),
      attenuationDistance: 3.5,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.6,
      specularIntensity: 1
    })
  );
  const liquid = new THREE.Mesh(
    new RoundedBoxGeometry(1.45, 1.05, 1.45, 8, 0.34),
    new THREE.MeshStandardMaterial({
      color: 0x2f7bff,
      emissive: 0x0a52ff,
      emissiveIntensity: 1.15,
      roughness: 0.35
    })
  );
  liquid.position.y = -0.45;
  rig.add(glass, liquid);
  scene.add(rig);

  // Gelembung
  const N = 70;
  const bubbles = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 16, 16),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.08, metalness: 0.1, envMapIntensity: 2.2, transparent: true, opacity: 0.75 }),
    N
  );
  const bData = Array.from({ length: N }, () => ({
    x: (Math.random() - 0.5) * 5,
    y: (Math.random() - 0.5) * 4.6,
    z: -1.2 + Math.random() * 3.2,
    s: 0.02 + Math.random() * 0.06,
    v: 0.12 + Math.random() * 0.35,
    ph: Math.random() * Math.PI * 2
  }));
  const bubbleGroup = new THREE.Group();
  bubbleGroup.add(bubbles);
  scene.add(bubbleGroup);
  const dummy = new THREE.Object3D();

  // Tata letak responsif
  const layout = { x: 0, y: 0, scale: 1, shift: 0 };
  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    const fov = THREE.MathUtils.degToRad(camera.fov);
    const visH = 2 * Math.tan(fov / 2) * camera.position.z;
    const visW = visH * camera.aspect;
    const desktop = camera.aspect > 1.15;
    layout.x = desktop ? -visW * 0.22 : 0;
    layout.y = desktop ? 0 : visH * 0.16;
    layout.scale = desktop ? 1.12 : 0.8;
    layout.shift = desktop ? visW * 0.4 : 0;

    const dist = camera.position.z - bgPlane.position.z;
    const planeH = 2 * Math.tan(fov / 2) * dist;
    bgPlane.scale.set(planeH * camera.aspect * 1.02, planeH * 1.02, 1);
  }
  window.addEventListener('resize', resize);
  resize();

  rig.position.set(layout.x, layout.y, 0);
  rig.scale.setScalar(layout.scale);

  const motion = reduceMotion ? 0 : 1;
  let curX = layout.x, curY = layout.y, curS = layout.scale;

  render3D = (t, dt) => {
    const p = Math.min(scrollP, 1);
    const k = Math.min(1, dt * 3);
    curX += (layout.x + layout.shift * p - curX) * k;
    curY += (layout.y + p * 0.4 - curY) * k;
    curS += (layout.scale * (1 - 0.28 * p) - curS) * k;

    rig.position.set(curX, curY + Math.sin(t * 0.9) * 0.08 * motion, 0);
    rig.scale.setScalar(curS);
    rig.rotation.set(
      0.35 + mouse.y * 0.25 * motion + p * 0.6,
      t * 0.22 * motion + mouse.x * 0.45 * motion + p * 1.2,
      0.55
    );

    warm.position.set(Math.cos(t * 0.5 * motion) * 3, -1.6 + Math.sin(t * 0.4 * motion), 2.6);

    bubbleGroup.position.set(curX, curY, 0);
    for (let i = 0; i < N; i++) {
      const b = bData[i];
      b.y += b.v * dt * motion;
      if (b.y > 2.4) b.y = -2.4;
      dummy.position.set(b.x + Math.sin(t * 0.8 + b.ph) * 0.08 * motion, b.y, b.z);
      dummy.scale.setScalar(b.s * curS);
      dummy.updateMatrix();
      bubbles.setMatrixAt(i, dummy.matrix);
    }
    bubbles.instanceMatrix.needsUpdate = true;

    renderer.render(scene, camera);
  };

  root.classList.add('gl-ready');
}

if ($('#gl')) {
  init3D().catch((err) => {
    console.warn('3D init failed:', err);
    fallback();
  });
}
