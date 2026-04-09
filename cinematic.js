import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger.js';

gsap.registerPlugin(ScrollTrigger);



// ── Renderer ──────────────────────────────────────────────────────────────────
const canvas = document.getElementById('cinematic-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.7;
renderer.setClearColor(0x000000);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x000000, 0.0);
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.01, 200);

// ── Temple keyframes ──────────────────────────────────────────────────────────
const TEMPLE_KF = [
  { t: 0.00, pos: [ 0,  0.15,  3.6], look: [ 0,  0.05,  2.5] },
  { t: 0.20, pos: [ 0,  0.10,  3.0], look: [ 0,  0.00,  1.8] },
  { t: 0.40, pos: [ 0,  0.05,  2.4], look: [ 0, -0.05,  1.0] },
  { t: 0.60, pos: [ 0,  0.02,  1.8], look: [ 0, -0.08,  0.2] },
  { t: 1.00, pos: [ 0, -0.05,  1.2], look: [ 0, -0.10, -0.5] },
];

const HERO_POS  = new THREE.Vector3(0, 1.2, 2.2);
const HERO_LOOK = new THREE.Vector3(0, 1.2, 0);

// ── Lights ────────────────────────────────────────────────────────────────────
const sun = new THREE.DirectionalLight(0xfff3d4, 3.5);
sun.position.set(3, 8, 10); scene.add(sun);

const sky = new THREE.HemisphereLight(0xc8d8ff, 0x8B7355, 0.9);
scene.add(sky);

const interiorFill = new THREE.PointLight(0xB8860B, 0.0, 25);
interiorFill.position.set(0, 0.3, 0); scene.add(interiorFill);

const deepLight = new THREE.PointLight(0x4a3000, 0.0, 30);
deepLight.position.set(0, 0.5, -4); scene.add(deepLight);

const graceSpot = new THREE.SpotLight(0xfff8e7, 0.0, 20, Math.PI * 0.18, 0.35, 1.5);
graceSpot.position.set(0, 8, 2);
graceSpot.target.position.set(0, 0, 0);
graceSpot.castShadow = true;
graceSpot.shadow.mapSize.width  = 512;
graceSpot.shadow.mapSize.height = 512;
graceSpot.shadow.camera.near = 0.5;
graceSpot.shadow.camera.far  = 25;
scene.add(graceSpot); scene.add(graceSpot.target);

const graceRim  = new THREE.DirectionalLight(0xc9a84c, 0.0);
graceRim.position.set(-3, 2, -5); scene.add(graceRim);

const graceFill = new THREE.DirectionalLight(0x7fa8d4, 0.0);
graceFill.position.set(4, 1, 3); scene.add(graceFill);

const torchLight = new THREE.PointLight(0xfff5e0, 0.0, 5.0, 2.0);
scene.add(torchLight);

const darkAmbient = new THREE.AmbientLight(0xffffff, 0.0);
scene.add(darkAmbient);

const torchRaycaster = new THREE.Raycaster();
const torchPlane     = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1.2);
const torchHit       = new THREE.Vector3();
const mouseVec       = new THREE.Vector2();

const cursorTarget = { x: 0, y: 0 };
const cursorSmooth = { x: 0, y: 0 };

window.addEventListener('mousemove', (e) => {
  cursorTarget.x =  (e.clientX / window.innerWidth)  * 2 - 1;
  cursorTarget.y = -(e.clientY / window.innerHeight) * 2 + 1;
});
window.addEventListener('touchmove', (e) => {
  const t = e.touches[0];
  cursorTarget.x =  (t.clientX / window.innerWidth)  * 2 - 1;
  cursorTarget.y = -(t.clientY / window.innerHeight) * 2 + 1;
}, { passive: true });

// ── DOM ───────────────────────────────────────────────────────────────────────
const blackOverlay = document.getElementById('black-overlay');
const portfolioEl  = document.getElementById('portfolio');
const loaderEl     = document.getElementById('loader');
const loaderFillEl = document.getElementById('loader-fill');
const loaderText   = document.getElementById('loader-text');
const gracesTitle  = document.getElementById('graces-title');

// ── Helpers ───────────────────────────────────────────────────────────────────
function lerpV3(a, b, t) {
  return [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t];
}
function smootherstep(t) { return t*t*t*(t*(t*6-15)+10); }
function smoothstep(t)   { return t*t*(3-2*t); }
function clamp01(v)      { return Math.max(0, Math.min(1, v)); }

function interpKF(kf, p) {
  const cp = Math.min(p, kf[kf.length-1].t);
  let i = 0;
  while (i < kf.length-2 && kf[i+1].t <= cp) i++;
  const a = kf[i], b = kf[i+1];
  const span = b.t - a.t;
  const local = span === 0 ? 0 : smootherstep((cp - a.t) / span);
  return { pos: lerpV3(a.pos, b.pos, local), look: lerpV3(a.look, b.look, local) };
}

// ── State ─────────────────────────────────────────────────────────────────────
let p1 = 0, p2 = 0;
let activeScene = 1;
let templeModel = null, gracesModel = null;
let gracesRevealProgress = 0;
let lastFogDensity = -1;

// ── Scene 1: Temple ───────────────────────────────────────────────────────────
function updateTemple(p) {
  const state = interpKF(TEMPLE_KF, p);
  camera.position.set(...state.pos);
  camera.lookAt(new THREE.Vector3(...state.look));

  const dark = smootherstep(clamp01((p - 0.60) / 0.28));
  blackOverlay.style.opacity = dark;

  const newDensity = dark * 0.30;
  if (Math.abs(newDensity - lastFogDensity) > 0.001) {
    scene.fog.density = newDensity;
    lastFogDensity = newDensity;
  }

  sun.intensity = 3.5 * (1 - dark * 0.97);
  sky.intensity = 0.9 * (1 - dark * 0.90);

  const glow = smoothstep(clamp01((p - 0.30) / 0.35));
  interiorFill.intensity = glow * 1.8;
  deepLight.intensity    = glow * 0.6;

  graceSpot.intensity   = 0;
  graceRim.intensity    = 0;
  graceFill.intensity   = 0;
  torchLight.intensity  = 0;
  darkAmbient.intensity = 0;
}

// ── Scene 2: Three Graces ─────────────────────────────────────────────────────
function updateGraces(p) {
  sun.intensity = 0; sky.intensity = 0;
  interiorFill.intensity = 0; deepLight.intensity = 0;
  scene.fog.density = 0; lastFogDensity = 0;

  camera.position.copy(HERO_POS);
  camera.lookAt(HERO_LOOK);

  const reveal = smootherstep(clamp01(p / 0.05));
  gracesRevealProgress = reveal;

  blackOverlay.style.opacity = 1 - reveal;

  graceSpot.intensity = 0;
  graceRim.intensity  = 0;
  graceFill.intensity = 0;

  darkAmbient.intensity = reveal * 0.04;
  torchLight.intensity  = reveal * 12.0;

  if (gracesModel) gracesModel.visible = p > 0.01;

  if (gracesTitle) {
    const titleIn  = smoothstep(clamp01((p - 0.35) / 0.20));
    const titleOut = smoothstep(clamp01((p - 0.72) / 0.18));
    gracesTitle.style.opacity = Math.max(0, titleIn - titleOut);
  }
}

// ── Portfolio ─────────────────────────────────────────────────────────────────
let portfolioRevealed = false;
function revealPortfolio() {
  if (portfolioRevealed) return;
  portfolioRevealed = true;
  portfolioEl.style.display = 'block';
  gsap.fromTo(portfolioEl, { opacity: 0 }, { opacity: 1, duration: 1.5, ease: 'power2.out' });
}
function hidePortfolio() {
  portfolioRevealed = false;
  gsap.to(portfolioEl, { opacity: 0, duration: 0.5, onComplete: () => { portfolioEl.style.display = 'none'; } });
}

// ── Scene swap ────────────────────────────────────────────────────────────────
function activateTemple() {
  activeScene = 1;
  if (templeModel) templeModel.visible = true;
  if (gracesModel) gracesModel.visible = false;
  if (gracesTitle) gracesTitle.style.opacity = 0;
}
function activateGraces() {
  activeScene = 2;
  if (templeModel) templeModel.visible = false;
  blackOverlay.style.opacity = 1;
}

// ── ScrollTriggers ────────────────────────────────────────────────────────────
ScrollTrigger.create({
  trigger: '#cinematic-section-1',
  start: 'top top', end: 'bottom bottom', scrub: 1.8,
  onEnter:     () => { activateTemple(); hidePortfolio(); },
  onEnterBack: () => { activateTemple(); hidePortfolio(); },
  onUpdate:    (self) => { p1 = self.progress; if (activeScene === 1) updateTemple(p1); },
  onLeave:     () => { blackOverlay.style.opacity = 1; },
});

ScrollTrigger.create({
  trigger: '#cinematic-section-2',
  start: 'top top', end: 'bottom bottom', scrub: 1.8,
  onEnter:     () => { activateGraces(); },
  onEnterBack: () => { activateGraces(); hidePortfolio(); },
  onUpdate:    (self) => { p2 = self.progress; if (activeScene === 2) updateGraces(p2); },
  onLeave:     () => revealPortfolio(),
});

// ── Load ──────────────────────────────────────────────────────────────────────
const gltfLoader = new GLTFLoader();
let loaded = 0;

function allLoaded() {
  const state = interpKF(TEMPLE_KF, 0);
  camera.position.set(...state.pos);
  camera.lookAt(new THREE.Vector3(...state.look));
  gsap.to(loaderEl, { opacity: 0, duration: 1, delay: 0.2, onComplete: () => { loaderEl.style.display = 'none'; } });

  renderer.render(scene, camera);
  requestAnimationFrame(() => {
    gsap.to(loaderEl, { opacity: 0, duration: 1, delay: 0.2, onComplete: () => { loaderEl.style.display = 'none'; } });
  });
}

gltfLoader.load('/greek_temple_scan.glb', (gltf) => {
  templeModel = gltf.scene;
  const box1 = new THREE.Box3().setFromObject(templeModel);
  const sz = new THREE.Vector3(); box1.getSize(sz);
  templeModel.scale.setScalar(6.0 / Math.max(sz.x, sz.y, sz.z));
  templeModel.rotation.y = -Math.PI / 2;
  const box2 = new THREE.Box3().setFromObject(templeModel);
  const c = new THREE.Vector3(); box2.getCenter(c);
  templeModel.position.x = -c.x + 0.45;
  templeModel.position.y = -box2.min.y - 0.37;
  templeModel.position.z = -c.z + 2.3;
  templeModel.visible = true;
  scene.add(templeModel);
  if (++loaded === 4) allLoaded();
}, (xhr) => {
  if (xhr.lengthComputable) { loaderFillEl.style.width = (xhr.loaded/xhr.total*50).toFixed(0)+'%'; loaderText.textContent = 'Loading Temple…'; }
}, (err) => { console.error(err); if (++loaded === 2) allLoaded(); });

gltfLoader.load('/three_graces.glb', (gltf) => {
  gracesModel = gltf.scene;
  const box1 = new THREE.Box3().setFromObject(gracesModel);
  const sz = new THREE.Vector3(); box1.getSize(sz);
  gracesModel.scale.setScalar(3.0 / Math.max(sz.x, sz.y, sz.z));
  const box2 = new THREE.Box3().setFromObject(gracesModel);
  const c = new THREE.Vector3(); box2.getCenter(c);
  const offset = { x: 0.21, y: -1.3, z: 1.3 };
  gracesModel.position.x = -c.x + offset.x;
  gracesModel.position.y = -box2.min.y + offset.y;
  gracesModel.position.z = -c.z + offset.z;
  gracesModel.traverse((child) => {
    if (!child.isMesh) return;
    const old = child.material;
    if (!old) return;
    const mats = Array.isArray(old) ? old : [old];
    const converted = mats.map((m) => {
      if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) return m;
      const std = new THREE.MeshStandardMaterial({
        map: m.map ?? null, normalMap: m.normalMap ?? null,
        roughnessMap: m.roughnessMap ?? null, metalnessMap: m.metalnessMap ?? null,
        aoMap: m.aoMap ?? null, color: m.color ?? new THREE.Color(1, 1, 1),
        roughness: 0.65, metalness: 0.05, envMapIntensity: 0.4,
      });
      std.name = m.name;
      return std;
    });
    child.material = Array.isArray(old) ? converted : converted[0];
    child.castShadow    = true;
    child.receiveShadow = true;
  });
  gracesModel.visible = false;
  scene.add(gracesModel);
  if (++loaded === 4) allLoaded();
}, (xhr) => {
  if (xhr.lengthComputable) { loaderFillEl.style.width = (50+xhr.loaded/xhr.total*50).toFixed(0)+'%'; loaderText.textContent = 'Loading Graces…'; }
}, (err) => { console.error(err); if (++loaded === 2) allLoaded(); });

// ── Resize ────────────────────────────────────────────────────────────────────
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  ScrollTrigger.refresh();
});

// ── Main render loop ──────────────────────────────────────────────────────────
const clock = new THREE.Clock();
const SMOOTHING = 0.055;

(function tick() {
  if (document.hidden) return;
  requestAnimationFrame(tick);
  const t = clock.getElapsedTime();

  cursorSmooth.x += (cursorTarget.x - cursorSmooth.x) * SMOOTHING;
  cursorSmooth.y += (cursorTarget.y - cursorSmooth.y) * SMOOTHING;

  if (activeScene === 1) {
    const base = interpKF(TEMPLE_KF, p1);
    camera.position.x = base.pos[0] + Math.sin(t * 0.38) * 0.0015;
    camera.position.y = base.pos[1] + Math.cos(t * 0.26) * 0.0008;
  } else if (activeScene === 2) {
    if (gracesModel) gracesModel.rotation.y = 1.5;
    mouseVec.set(cursorSmooth.x, cursorSmooth.y);
    torchRaycaster.setFromCamera(mouseVec, camera);
    torchRaycaster.ray.intersectPlane(torchPlane, torchHit);
    torchLight.position.set(torchHit.x, torchHit.y, torchHit.z + 0.6);
    torchLight.intensity = 1.0 + Math.sin(t * 5.0) * 0.4;
  }

  renderer.render(scene, camera);
})();





// ── Portfolio Background Model ────────────────────────────────────────────────
(function initPortfolioScene() {
  const container = document.getElementById('portfolio-canvas-container');
  if (!container) return;

  const pc = document.createElement('canvas');
  pc.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
  container.appendChild(pc);

  const pr = new THREE.WebGLRenderer({ canvas: pc, antialias: false, alpha: true });
  pr.setPixelRatio(1); // locked — this is a full-screen background, 1x is fine
  pr.setSize(window.innerWidth, window.innerHeight);
  pr.outputColorSpace = THREE.SRGBColorSpace;
  pr.toneMapping = THREE.ACESFilmicToneMapping;
  pr.toneMappingExposure = 1.2;
  pr.setClearColor(0x000000, 0);
  pr.shadowMap.enabled = false;

  const ps   = new THREE.Scene();
  const pcam = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);

  ps.add(new THREE.AmbientLight(0xffffff, 0.15));
  const keyL = new THREE.DirectionalLight(0xf5d485, 3.0);
  keyL.position.set(4, 5, 5); ps.add(keyL);
  const fillL = new THREE.DirectionalLight(0x7fa8d4, 0.6);
  fillL.position.set(-4, 2, 3); ps.add(fillL);
  const rimL = new THREE.DirectionalLight(0xc9a84c, 2.5);
  rimL.position.set(0, 2, -6); ps.add(rimL);

  let valk = null;
  let cachedMats = []; // ← cached material refs, no traversal per frame
  const opacityState = { val: 0 };

  const ORBIT = [
    { t: 0.00, angle: Math.PI * 1.1,  r: 2.2, y: 1.0  },
    { t: 0.20, angle: Math.PI * 0.5,  r: 3.6, y: 0.5  },
    { t: 0.50, angle: Math.PI * -0.25,r: 3.5, y: 0.22 },
    { t: 0.90, angle: Math.PI * 0.1,  r: 1.6, y: 5.00 },
  ];

  function ss(t) { return t*t*t*(t*(t*6-15)+10); }
  function getOrbit(p) {
    let i = 0;
    while (i < ORBIT.length - 2 && ORBIT[i+1].t <= p) i++;
    const a = ORBIT[i], b = ORBIT[i+1];
    const span = b.t - a.t;
    const local = span === 0 ? 0 : ss((p - a.t) / span);
    return {
      angle: a.angle + (b.angle - a.angle) * local,
      r:     a.r     + (b.r     - a.r)     * local,
      y:     a.y     + (b.y     - a.y)     * local,
    };
  }

  let orbitProgress = 0;

  // Use cached refs — no traverse per frame
  function setOpacity(val) {
    cachedMats.forEach(m => m.opacity = val);
  }

  function fadeIn()  { gsap.killTweensOf(opacityState); gsap.to(opacityState, { val: 1, duration: 1.4, ease: 'power3.out' }); }
  function fadeOut() { gsap.killTweensOf(opacityState); gsap.to(opacityState, { val: 0, duration: 0.7, ease: 'power2.in'  }); }

  new GLTFLoader().load('/valkyrie_sculpture.glb', (gltf) => {
    valk = gltf.scene;
    const b1 = new THREE.Box3().setFromObject(valk);
    const sz = new THREE.Vector3(); b1.getSize(sz);
    valk.scale.setScalar(2.8 / Math.max(sz.x, sz.y, sz.z));
    const b2 = new THREE.Box3().setFromObject(valk);
    const cn = new THREE.Vector3(); b2.getCenter(cn);
    valk.position.sub(cn);
    valk.position.y -= 0.5;

    // Cache all materials once at load time
    valk.traverse(child => {
      if (!child.isMesh) return;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach(m => { m.transparent = true; cachedMats.push(m); });
    });
    setOpacity(0);
    ps.add(valk);
    if (++loaded === 4) allLoaded();
    const wait = setInterval(() => {
      if (!portfolioRevealed) return;
      clearInterval(wait);

      ScrollTrigger.create({
        trigger: '#s-hero',
        start: 'top 85%',
        onEnter:     () => fadeIn(),
        onLeaveBack: () => fadeOut(),
      });
      ScrollTrigger.create({
        trigger: '#s-hero',
        endTrigger: '#s-fountain',
        start: 'top center',
        end: 'bottom center',
        scrub: 2.5,
        onUpdate: (self) => { orbitProgress = self.progress; },
      });
      ScrollTrigger.create({
        trigger: '#s-works',
        start: 'top 70%',
        onEnter:     () => fadeOut(),
        onLeaveBack: () => fadeIn(),
      });
      ScrollTrigger.refresh();
    }, 300);
  });

  let mouseY = 0;
  window.addEventListener('mousemove', (e) => {
    mouseY = (e.clientY / window.innerHeight - 0.5) * 2;
  });

  new ResizeObserver(() => {
    pr.setSize(window.innerWidth, window.innerHeight);
    pcam.aspect = window.innerWidth / window.innerHeight;
    pcam.updateProjectionMatrix();
  }).observe(document.body);

  const modelCenter = new THREE.Vector3(0.7, 0, 0);
  const pClock = new THREE.Clock();

  (function ptick() {
    if (document.hidden) return;
    requestAnimationFrame(ptick);
    if (!portfolioRevealed || !valk) return; // pause when portfolio not shown
    const t = pClock.getElapsedTime();
    const orb = getOrbit(orbitProgress);
    const cx = orb.r * Math.sin(orb.angle) + 1.4;
    const cz = orb.r * Math.cos(orb.angle);
    pcam.position.set(cx, orb.y + Math.sin(t * 0.4) * 0.015 + mouseY * 0.03, cz);
    pcam.lookAt(modelCenter);
    setOpacity(opacityState.val);
    pr.render(ps, pcam);
  })();
})();


// ── Contact / Orrery Model ────────────────────────────────────────────────────
(function initContactModel() {
  const contactCanvas = document.getElementById('contact-3d');
  if (!contactCanvas) return;

  const cr = new THREE.WebGLRenderer({ canvas: contactCanvas, antialias: true, alpha: true });
  cr.setPixelRatio(1); // locked — full-section background
  cr.setSize(window.innerWidth, window.innerHeight);
  cr.outputColorSpace = THREE.SRGBColorSpace;
  cr.toneMapping = THREE.ACESFilmicToneMapping;
  cr.toneMappingExposure = 1.0;
  cr.shadowMap.enabled = false;

  const cs     = new THREE.Scene();
  const cc     = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
  cc.position.set(0, 1.5, 4);
  cc.lookAt(0, 0, 0);

  cs.add(new THREE.AmbientLight(0xffffff, 0.7));
  const light = new THREE.DirectionalLight(0xffffff, 2);
  light.position.set(3, 5, 5);
  cs.add(light);

  let mixer = null;
  let orreryModel = null;
  let isHovered = false;
  let mouseNX = 0, mouseNY = 0;
  let currentTimeScale = 1.0;
  let currentRotY = 0, currentRotX = -0.3;

  // Pause when section not visible
  let contactVisible = false;
  new IntersectionObserver(([entry]) => { contactVisible = entry.isIntersecting; }, { threshold: 0.01 })
    .observe(contactCanvas);

  const section = document.getElementById('s-contact');
  if (section) {
    section.addEventListener('mouseenter', () => { isHovered = true; });
    section.addEventListener('mouseleave', () => { isHovered = false; });
    section.addEventListener('mousemove', (e) => {
      const r = section.getBoundingClientRect();
      mouseNX =  (e.clientX - r.left)  / r.width  * 2 - 1;
      mouseNY = -((e.clientY - r.top) / r.height) * 2 + 1;
    });
  }

  new GLTFLoader().load('/the_orrery.glb', (gltf) => {
    orreryModel = gltf.scene;
    const box = new THREE.Box3().setFromObject(orreryModel);
    const size = new THREE.Vector3();
    box.getSize(size);
    orreryModel.scale.setScalar(2.5 / Math.max(size.x, size.y, size.z));
    const center = new THREE.Vector3();
    box.getCenter(center);
    orreryModel.position.sub(center);
    orreryModel.position.set(0.8, 0.3, 2.8);
    orreryModel.rotation.x = -0.3;
    cs.add(orreryModel);
    if (++loaded === 5) allLoaded();  

    if (gltf.animations?.length > 0) {
      mixer = new THREE.AnimationMixer(orreryModel);
      gltf.animations.forEach((clip) => {
        const startTime = clip.tracks[0]?.times?.[0] ?? 0;
        clip.tracks.forEach(track => {
          track.times = track.times.map(t => t - startTime);
        });
        clip.duration -= startTime;
        const action = mixer.clipAction(clip);
        action.setLoop(THREE.LoopRepeat);
        action.clampWhenFinished = false;
        action.play();
      });
    }
  });

  window.addEventListener('resize', () => {
    cr.setSize(window.innerWidth, window.innerHeight);
    cc.aspect = window.innerWidth / window.innerHeight;
    cc.updateProjectionMatrix();
  });

  const ck = new THREE.Clock();
  (function animate() {
    if (document.hidden) return;
    requestAnimationFrame(animate);
    if (!contactVisible) return; // ← pause when section off-screen

    const delta = ck.getDelta();

    // Smooth speed ramp on hover — change 2.0 to taste
    const targetTimeScale = isHovered ? 2.0 : 1.0;
    currentTimeScale += (targetTimeScale - currentTimeScale) * 0.04;
    if (mixer) {
      mixer.timeScale = currentTimeScale;
      mixer.update(delta);
    }

    if (orreryModel) {
      const targetRotY = isHovered ? mouseNX * 0.35 : 0;
      const targetRotX = isHovered ? -0.3 + mouseNY * 0.12 : -0.3;
      currentRotY += (targetRotY - currentRotY) * 0.06;
      currentRotX += (targetRotX - currentRotX) * 0.06;
      orreryModel.rotation.y = currentRotY;
      orreryModel.rotation.x = currentRotX;
    }

    cr.render(cs, cc);
  })();
})();



export {};