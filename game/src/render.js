// Ranger Rush — Mecha Ranger Pinball: 3D rendering with Three.js (vendored).
//
// One file, one job: everything the player sees, in real 3D. The table is
// a tilted playfield in perspective — a city at dusk under neon rails, five
// ranger bumpers, a combining mecha robot at the middle, two ramps arcing
// over the table and a villain pit for the drain — lit by a key light with
// real shadows, with a trail on the ball. The physics stays 2D (the same
// table coordinates the physics uses); this file only maps those numbers
// onto the 3D scene and paints the DOM score panels beside it.
//
// Three.js r128 is vendored at game/vendor/three.min.js and loaded by a
// plain script tag in index.html, so `window.THREE` is ready before this
// module runs. No network, no other libraries.

import { TABLE_W, TABLE_H, WALLS, MECHA_RAMP, RANGER_RAMP, MECHA, SPINNER, RANGER_BUMPERS, STAR_LANES, ORDERS, FLIPPER_RADIUS } from './config.js';
import { flipperSegment } from './physics.js';

const THREE = window.THREE;

// Table coordinates (x 0..560, y 0..700, gravity pulls +y) become world
// coordinates on the playfield plane: x across, y into the distance.
const WX = (x) => x - TABLE_W / 2;
const WZ = (y) => y - TABLE_H / 2;

const RANGER_RED = 0xe53935;
const RANGER_BLUE = 0x1e88e5;
const RANGER_YELLOW = 0xfdd835;
const RANGER_PINK = 0xec407a;
const RANGER_BLACK = 0x37474f;
const GOLD = 0xffb020;

// Reduced motion: ambient 3D motion (orbiting drones, drifting debris,
// breathing portals) freezes; hit feedback and gameplay keep moving.
const REDUCED =
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Springy hit swell (Emil: bounce 0.1-0.3, playful feedback only).
// Semi-implicit Euler, stiffness 220, damping ~0.54 -> one small overshoot
// then settle. Each bumper and the mecha own one spring.
function springStep(s, target, dt) {
  s.v += (target - s.x) * 220 * dt;
  s.v *= Math.exp(-16 * dt);
  s.x += s.v * dt;
  return s.x;
}
const bumperSprings = RANGER_BUMPERS.map(() => ({ x: 0, v: 0 }));
const mechaSpring = { x: 0, v: 0 };

// Ease-out for flash-driven glow: fast pop, slow settle.
const easeOutQuad = (t) => 1 - (1 - t) * (1 - t);

// ------------------------------------------------------------------ helpers

// A floating text sprite: the text is drawn once on a small canvas and
// used as the sprite's texture, so it stays crisp from any angle.
function makeLabel(text, { size = 44, color = '#ffffff', glow = null, font = 'bold' } = {}) {
  const pad = 14;
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = `${font} ${size}px 'Trebuchet MS', Verdana, sans-serif`;
  const w = Math.ceil(measure.measureText(text).width) + pad * 2;
  const h = size + pad * 2;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.font = `${font} ${size}px 'Trebuchet MS', Verdana, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = size * 0.4;
  }
  ctx.fillStyle = color;
  ctx.fillText(text, w / 2, h / 2 + 1);
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  sprite.scale.set(w * 0.32, h * 0.32, 1);
  return sprite;
}

// The playfield art: a city at dusk, drawn once on a canvas and used as
// the table's top texture. Original art, generated at run time, no image
// files. The sky holds stars and a big moon; the bottom is a skyline of
// dark towers with lit windows, so the table reads as the rangers' city.
function makePlayfieldTexture() {
  const w = 512;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, '#0b0b26');
  base.addColorStop(0.45, '#160b33');
  base.addColorStop(1, '#0a0618');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  // Stars in the upper sky.
  let seed = 2468135;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 260; i++) {
    const x = rand() * w;
    const y = rand() * h * 0.5;
    const r = rand() * 1.5 + 0.4;
    const a = 0.3 + rand() * 0.65;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,255,255,${a})`;
    ctx.fill();
  }
  // The moon: a pale disc with a soft halo, upper right.
  const moonX = 400;
  const moonY = 84;
  const moonGlow = ctx.createRadialGradient(moonX, moonY, 4, moonX, moonY, 60);
  moonGlow.addColorStop(0, 'rgba(255, 244, 214, 0.85)');
  moonGlow.addColorStop(0.35, 'rgba(255, 244, 214, 0.25)');
  moonGlow.addColorStop(1, 'rgba(255, 244, 214, 0)');
  ctx.fillStyle = moonGlow;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(moonX, moonY, 26, 0, Math.PI * 2);
  ctx.fillStyle = '#fff4d6';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(moonX - 8, moonY - 5, 5, 0, Math.PI * 2);
  ctx.arc(moonX + 9, moonY + 7, 4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(210, 190, 150, 0.7)';
  ctx.fill();
  // Dusk clouds: soft radial blobs in red, gold and violet.
  const clouds = [
    [120, 180, 170, 'rgba(229, 57, 53, 0.14)'],
    [380, 260, 150, 'rgba(255, 176, 32, 0.10)'],
    [240, 380, 190, 'rgba(139, 92, 246, 0.13)'],
    [90, 480, 140, 'rgba(229, 57, 53, 0.10)'],
  ];
  for (const [cx, cy, r, color] of clouds) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  // The skyline along the bottom: dark towers with lit windows.
  let tx = 0;
  while (tx < w) {
    const tw = 34 + rand() * 46;
    const th = 60 + rand() * 110;
    const top = h - th;
    ctx.fillStyle = '#05030f';
    ctx.fillRect(tx, top, tw, th);
    ctx.fillStyle = 'rgba(255, 213, 79, 0.85)';
    for (let wy = top + 10; wy < h - 8; wy += 16) {
      for (let wx = tx + 6; wx < tx + tw - 8; wx += 14) {
        if (rand() < 0.42) ctx.fillRect(wx, wy, 5, 7);
      }
    }
    // A red beacon on the taller towers.
    if (th > 130) {
      ctx.fillStyle = '#ff5252';
      ctx.fillRect(tx + tw / 2 - 2, top - 6, 4, 6);
    }
    tx += tw + 4;
  }
  // A faint street grid in the middle, so the playfield never reads as
  // empty dark: thin gold lines the ball rolls over.
  ctx.strokeStyle = 'rgba(255, 176, 32, 0.10)';
  ctx.lineWidth = 1.5;
  for (let gy = 300; gy < 560; gy += 52) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }
  // A faint gold ring painted around the Mecha's home, so the centerpiece
  // reads as a launch pad even before the robot lights up.
  ctx.beginPath();
  ctx.strokeStyle = 'rgba(255, 176, 32, 0.22)';
  ctx.lineWidth = 2;
  ctx.ellipse((280 * w) / 560, (330 * h) / 700, 58, 58, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.strokeStyle = 'rgba(229, 57, 53, 0.16)';
  ctx.ellipse((280 * w) / 560, (330 * h) / 700, 76, 76, 0, 0, Math.PI * 2);
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}

// A soft round glow, used for the dusk backdrop behind the table.
function makeGlowTexture() {
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(229, 57, 53, 0.45)');
  g.addColorStop(0.45, 'rgba(255, 176, 32, 0.16)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(canvas);
}

// The sky behind the table: a dusk gradient with nebula clouds in
// ranger colours and a faint distant skyline along the bottom, drawn
// once on a canvas. It replaces the flat background colour, so the
// corners around the table are never empty dark.
function makeSkyTexture() {
  const w = 1024;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, '#070313');
  base.addColorStop(0.45, '#150b31');
  base.addColorStop(0.72, '#2a1247');
  base.addColorStop(0.88, '#57204a');
  base.addColorStop(1, '#7a2f3c');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  // Nebula clouds: soft radial blobs, low alpha, ranger colours.
  const clouds = [
    [180, 200, 260, 'rgba(229, 57, 53, 0.16)'],
    [760, 150, 300, 'rgba(30, 136, 229, 0.15)'],
    [520, 420, 320, 'rgba(139, 92, 246, 0.16)'],
    [140, 560, 240, 'rgba(255, 176, 32, 0.10)'],
    [880, 620, 260, 'rgba(236, 64, 122, 0.12)'],
    [420, 760, 280, 'rgba(253, 216, 53, 0.07)'],
  ];
  for (const [cx, cy, r, color] of clouds) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  // Faint baked stars, so the sky is never empty even before the 3D
  // starfield draws.
  let seed = 13579;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 220; i++) {
    const x = rand() * w;
    const y = rand() * h * 0.75;
    const r = rand() * 1.4 + 0.4;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,255,255,${0.25 + rand() * 0.5})`;
    ctx.fill();
  }
  // A faint distant skyline along the bottom edge: the city far below.
  let tx = 0;
  while (tx < w) {
    const tw = 40 + rand() * 60;
    const th = 40 + rand() * 90;
    ctx.fillStyle = '#06030f';
    ctx.fillRect(tx, h - th, tw, th);
    if (th > 90) {
      ctx.fillStyle = '#ff5252';
      ctx.fillRect(tx + tw / 2 - 2, h - th - 5, 4, 5);
    }
    tx += tw + 6;
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

// A ringed planet for the upper-left sky: banded violet disc, gold ring,
// soft halo. Painted once, used as a sprite.
function makePlanetTexture() {
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d');
  const cx = s / 2;
  const cy = s / 2;
  const halo = ctx.createRadialGradient(cx, cy, 40, cx, cy, 120);
  halo.addColorStop(0, 'rgba(167, 139, 250, 0.35)');
  halo.addColorStop(1, 'rgba(167, 139, 250, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, s, s);
  // Ring, back half first (behind the disc).
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.42);
  ctx.strokeStyle = 'rgba(255, 213, 79, 0.55)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.ellipse(0, 0, 104, 26, 0, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  // Banded disc, clipped to a circle.
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 62, 0, Math.PI * 2);
  ctx.clip();
  const disc = ctx.createLinearGradient(0, cy - 62, 0, cy + 62);
  disc.addColorStop(0, '#a594e0');
  disc.addColorStop(0.35, '#6d5fb8');
  disc.addColorStop(0.6, '#c9b8f0');
  disc.addColorStop(0.8, '#5d4f9e');
  disc.addColorStop(1, '#4a3d85');
  ctx.fillStyle = disc;
  ctx.fillRect(cx - 62, cy - 62, 124, 124);
  ctx.fillStyle = 'rgba(40, 28, 80, 0.35)';
  ctx.fillRect(cx - 62, cy - 18, 124, 7);
  ctx.fillRect(cx - 62, cy + 12, 124, 5);
  ctx.restore();
  // Ring, front half (over the disc).
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.42);
  ctx.strokeStyle = 'rgba(255, 213, 79, 0.7)';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.ellipse(0, 0, 104, 26, 0, 0, Math.PI);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 213, 79, 0.3)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 112, 30, 0, 0, Math.PI);
  ctx.stroke();
  ctx.restore();
  return new THREE.CanvasTexture(canvas);
}

// A meteor streak: bright head fading to a transparent tail, soft edges.
function makeStreakTexture() {
  const w = 128;
  const h = 16;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.75, 'rgba(255, 244, 214, 0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0.95)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const v = ctx.createLinearGradient(0, 0, 0, h);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(0.5, 'rgba(0,0,0,1)');
  v.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
  return new THREE.CanvasTexture(canvas);
}

// A signal beam: bright at the base, fading to nothing at the top,
// soft on the sides.
function makeBeamTexture() {
  const w = 64;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, h, 0, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.28)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const v = ctx.createLinearGradient(0, 0, w, 0);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(0.5, 'rgba(0,0,0,1)');
  v.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
  return new THREE.CanvasTexture(canvas);
}

// ------------------------------------------------------------------ renderer

export function createRenderer(canvas) {
  if (!THREE) throw new Error('Ranger Rush: THREE failed to load from vendor/three.min.js');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(680, 684, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0620);

  const camera = new THREE.PerspectiveCamera(40, 680 / 684, 1, 6000);
  camera.position.set(0, 520, 700);
  camera.lookAt(0, 0, 20);

  // ---------------------------------------------------------- lights
  scene.add(new THREE.AmbientLight(0x4455aa, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 0.95);
  key.position.set(300, 900, 700);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -420;
  key.shadow.camera.right = 420;
  key.shadow.camera.top = 460;
  key.shadow.camera.bottom = -460;
  key.shadow.camera.far = 2600;
  key.shadow.bias = -0.0006;
  scene.add(key);
  const redLight = new THREE.PointLight(RANGER_RED, 0.7, 1100);
  redLight.position.set(-220, 200, -260);
  scene.add(redLight);
  const goldLight = new THREE.PointLight(GOLD, 0.55, 1100);
  goldLight.position.set(220, 200, 280);
  scene.add(goldLight);
  // A soft fill light from the camera's side: with no environment map a
  // bare metal ball would reflect only darkness, so this keeps the chrome
  // ball bright from the player's viewpoint.
  const fillLight = new THREE.PointLight(0xffffff, 0.5, 2600);
  fillLight.position.set(0, 480, 760);
  scene.add(fillLight);

  // ---------------------------------------------------------- backdrop
  // A living dusk sky behind the table — gradient sky plane with nebula
  // clouds, a ringed planet in the upper left, three twinkling star
  // layers, a row of distant towers, two sweeping ranger signal beams
  // and an occasional meteor. The city the machine defends, so the
  // frame around the table is never empty dark.
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(4600, 2400),
    new THREE.MeshBasicMaterial({ map: makeSkyTexture(), depthWrite: false }),
  );
  sky.position.set(0, 550, -1750);
  scene.add(sky);

  const planet = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: makePlanetTexture(), transparent: true, opacity: 0.95, depthWrite: false }),
  );
  planet.scale.set(420, 420, 1);
  // Low in the upper-left sky, inside the camera's visible band: the
  // camera looks down steeply, so a high planet would sit above the
  // frame and never be seen.
  planet.position.set(-700, -350, -1600);
  scene.add(planet);

  // Three star layers (far/mid/near): denser than the old single field,
  // each twinkling at its own rate; the near layer drifts almost
  // imperceptibly for parallax.
  const starCount = 900;
  let starSeed = 987654321;
  const srand = () => {
    starSeed = (starSeed * 1664525 + 1013904223) >>> 0;
    return starSeed / 4294967296;
  };
  const starTint = [
    [1, 1, 1],
    [0.65, 0.85, 1],
    [1, 0.75, 0.85],
    [1, 0.85, 0.6],
  ];
  function starLayer(count, size, baseOpacity) {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (srand() - 0.5) * 3200;
      pos[i * 3 + 1] = -200 + srand() * 1500;
      pos[i * 3 + 2] = -1600 + srand() * 1900;
      const tint = starTint[Math.floor(srand() * starTint.length)];
      const bright = 0.5 + srand() * 0.5;
      col[i * 3] = tint[0] * bright;
      col[i * 3 + 1] = tint[1] * bright;
      col[i * 3 + 2] = tint[2] * bright;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({ size, vertexColors: true, sizeAttenuation: true, transparent: true, opacity: baseOpacity, depthWrite: false });
    const points = new THREE.Points(geo, mat);
    scene.add(points);
    return { points, mat, base: baseOpacity };
  }
  const starLayers = [
    { ...starLayer(800, 1.8, 0.7), speed: 0.7, phase: 0 },
    { ...starLayer(500, 2.6, 0.9), speed: 1.1, phase: 2.1 },
    { ...starLayer(220, 3.8, 1.0), speed: 1.6, phase: 4.2 },
  ];

  const dusk = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: makeGlowTexture(), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  dusk.scale.set(1900, 1200, 1);
  dusk.position.set(0, 260, -1400);
  scene.add(dusk);

  // Distant towers: dark slabs with lit windows and a red beacon.
  // Windows use the seeded RNG, so the skyline is the same every run.
  function distantTower(x, y, z, wdt, hgt, dep) {
    const group = new THREE.Group();
    const tower = new THREE.Mesh(
      new THREE.BoxGeometry(wdt, hgt, dep),
      new THREE.MeshStandardMaterial({ color: 0x0a0618, roughness: 0.9, metalness: 0.1, emissive: 0x0a0618, emissiveIntensity: 0.3 }),
    );
    group.add(tower);
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(6, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xff5252 }),
    );
    beacon.position.y = hgt / 2 + 8;
    group.add(beacon);
    for (let i = 0; i < 14; i++) {
      const win = new THREE.Mesh(
        new THREE.PlaneGeometry(10, 12),
        new THREE.MeshBasicMaterial({ color: 0xffd54f }),
      );
      win.position.set((srand() - 0.5) * (wdt - 20), (srand() - 0.5) * (hgt - 40), dep / 2 + 1);
      group.add(win);
    }
    group.position.set(x, y, z);
    scene.add(group);
    return group;
  }
  distantTower(-1150, 260, -1250, 150, 520, 140);
  distantTower(-780, 300, -1100, 130, 620, 130);
  distantTower(-420, 240, -1400, 110, 480, 120);
  distantTower(430, 260, -1350, 120, 540, 120);
  distantTower(760, 340, -1300, 110, 700, 110);
  distantTower(1120, 280, -1200, 140, 580, 130);

  // Ranger signal beams: two searchlights sweeping the sky from the
  // city below, gold and red. Pivot at the base so they sweep.
  const beamTex = makeBeamTexture();
  function signalBeam(color, x, z, phase, baseRot) {
    const geo = new THREE.PlaneGeometry(90, 1200);
    geo.translate(0, 600, 0);
    const mat = new THREE.MeshBasicMaterial({ map: beamTex, color, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    // Base below the table's far edge, so the beam rises out of the
    // city behind the table and into the visible sky band.
    mesh.position.set(x, -500, z);
    scene.add(mesh);
    return { mesh, phase, base: baseRot };
  }
  const beams = [
    signalBeam(0xffb020, -520, -1200, 0, -0.25),
    signalBeam(0xe53935, 540, -1250, 2.4, 0.25),
  ];

  // One meteor at a time: a streak crossing the sky every ~13 s, its
  // start and direction picked from a seeded list by cycle.
  const meteorMat = new THREE.MeshBasicMaterial({ map: makeStreakTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const meteor = new THREE.Mesh(new THREE.PlaneGeometry(150, 5), meteorMat);
  meteor.position.set(0, 1200, -1400);
  scene.add(meteor);
  const meteorStarts = [];
  for (let i = 0; i < 6; i++) {
    const mag = 0.35 + srand() * 0.35;
    meteorStarts.push({
      x: -900 + srand() * 1800,
      y: 900 + srand() * 500,
      angle: srand() < 0.5 ? -mag : Math.PI + mag,
      speed: 1100 + srand() * 500,
    });
  }

  // ---------------------------------------------------------- the table
  const table = new THREE.Group();
  scene.add(table);

  // The cabinet: a dark slab under the playfield.
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(TABLE_W + 16, 26, TABLE_H + 16),
    new THREE.MeshStandardMaterial({ color: 0x120a1e, metalness: 0.4, roughness: 0.55 }),
  );
  base.position.y = -13;
  base.receiveShadow = true;
  table.add(base);

  // The playfield itself, with the generated city art.
  const field = new THREE.Mesh(
    new THREE.PlaneGeometry(TABLE_W, TABLE_H),
    new THREE.MeshStandardMaterial({ map: makePlayfieldTexture(), roughness: 0.55, metalness: 0.15 }),
  );
  field.rotation.x = -Math.PI / 2;
  field.position.y = 0.6;
  field.receiveShadow = true;
  table.add(field);

  // Neon rails: one box per physics wall segment, so what you see is
  // exactly what the ball bounces off.
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x1a0b12,
    roughness: 0.4,
    metalness: 0.5,
    emissive: 0x7f1d1d,
    emissiveIntensity: 0.4,
  });
  const railTopMat = new THREE.MeshStandardMaterial({
    color: 0xffb020,
    roughness: 0.3,
    metalness: 0.2,
    emissive: GOLD,
    emissiveIntensity: 0.7,
  });
  function addWall(x1, y1, x2, y2, h = 18, w = 6, mat = railMat) {
    const wx1 = WX(x1);
    const wz1 = WZ(y1);
    const wx2 = WX(x2);
    const wz2 = WZ(y2);
    const len = Math.hypot(wx2 - wx1, wz2 - wz1);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, h, w), mat);
    mesh.position.set((wx1 + wx2) / 2, h / 2, (wz1 + wz2) / 2);
    mesh.rotation.y = -Math.atan2(wz2 - wz1, wx2 - wx1);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    table.add(mesh);
    return mesh;
  }
  for (const wall of WALLS) addWall(wall.x1, wall.y1, wall.x2, wall.y2);
  // A bright gold strip along the top of the side rails.
  addWall(8, 140, 8, 600, 3, 7, railTopMat).position.y = 19.5;
  addWall(552, 140, 552, 688, 3, 7, railTopMat).position.y = 19.5;

  // The drain is the villain pit: a dark disc with a glowing red ring
  // and three orbiting sparks, waiting under the flippers.
  const pitGroup = new THREE.Group();
  pitGroup.position.set(WX(280), 1.5, WZ(692));
  const pitDisc = new THREE.Mesh(
    new THREE.CircleGeometry(46, 40),
    new THREE.MeshBasicMaterial({ color: 0x000000 }),
  );
  pitDisc.rotation.x = -Math.PI / 2;
  pitGroup.add(pitDisc);
  const pitRing = new THREE.Mesh(
    new THREE.TorusGeometry(46, 3.5, 8, 48),
    new THREE.MeshStandardMaterial({ color: 0x2a0a0a, emissive: RANGER_RED, emissiveIntensity: 1.1, roughness: 0.4 }),
  );
  pitRing.rotation.x = -Math.PI / 2;
  pitRing.position.y = 1;
  pitGroup.add(pitRing);
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xff8a80 });
  const sparks = [];
  for (let i = 0; i < 3; i++) {
    const spark = new THREE.Mesh(new THREE.SphereGeometry(3.2, 8, 8), sparkMat);
    const a = (i / 3) * Math.PI * 2;
    spark.position.set(Math.cos(a) * 46, 2, Math.sin(a) * 46);
    pitGroup.add(spark);
    sparks.push(spark);
  }
  table.add(pitGroup);

  // ---------------------------------------------------------- features
  const featureGroup = new THREE.Group();
  table.add(featureGroup);

  // Ranger bumpers: shaded spheres with a flat ring and a dark visor, one
  // per hero in the config — five now, filling the upper flanks. The
  // letter above each reads its place in R-A-N-G-E.
  const bumperMeshes = [];
  for (let i = 0; i < RANGER_BUMPERS.length; i++) {
    const def = RANGER_BUMPERS[i];
    const bumperColor = def.color;
    const group = new THREE.Group();
    group.position.set(WX(def.x), 0, WZ(def.y));
    const mat = new THREE.MeshStandardMaterial({
      color: bumperColor,
      roughness: 0.3,
      metalness: 0.1,
      emissive: bumperColor,
      emissiveIntensity: 0.25,
    });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(def.r, 26, 20), mat);
    sphere.position.y = def.r;
    sphere.castShadow = true;
    group.add(sphere);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(def.r + 5, 2.5, 8, 40),
      new THREE.MeshStandardMaterial({ color: 0x1a1030, emissive: bumperColor, emissiveIntensity: 0.5, roughness: 0.5 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 4;
    group.add(ring);
    // The visor: a dark band across the sphere's face, so it reads as a
    // helmet, not a ball.
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(def.r * 1.15, 7, 10),
      new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.2, metalness: 0.6, emissive: 0x111111, emissiveIntensity: 0.4 }),
    );
    visor.position.set(0, def.r * 0.62, def.r * 0.5);
    visor.rotation.x = -0.5;
    group.add(visor);
    const label = makeLabel(def.letter, { size: 44, color: '#ffffff', glow: '#ffffff' });
    label.position.set(0, 18, 0);
    group.add(label);
    featureGroup.add(group);
    bumperMeshes.push({ group, mat, ringMat: ring.material });
  }

  // The Mecha: a combining robot at the middle of the table, built from
  // boxes — legs, gold torso, red crest, mismatched shoulders, arms. The
  // torso flashes and swells on a hit; two drones circle it.
  const mechaGroup = new THREE.Group();
  mechaGroup.position.set(WX(MECHA.x), 0, WZ(MECHA.y));
  const mechaBody = new THREE.Group();
  mechaGroup.add(mechaBody);
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xd8d8e8, roughness: 0.35, metalness: 0.6 });
  const mechaGoldMat = new THREE.MeshStandardMaterial({
    color: 0xffb020,
    roughness: 0.35,
    metalness: 0.3,
    emissive: 0xffb020,
    emissiveIntensity: 0.55,
  });
  const mechaRedMat = new THREE.MeshStandardMaterial({
    color: 0xe53935,
    roughness: 0.35,
    metalness: 0.3,
    emissive: 0xe53935,
    emissiveIntensity: 0.55,
  });
  const mechaBlueMat = new THREE.MeshStandardMaterial({
    color: 0x1e88e5,
    roughness: 0.35,
    metalness: 0.3,
    emissive: 0x1e88e5,
    emissiveIntensity: 0.55,
  });
  function mechaBox(wdt, hgt, dep, mat, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(wdt, hgt, dep), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mechaBody.add(mesh);
    return mesh;
  }
  mechaBox(10, 18, 10, steelMat, -9, 9, 0); // legs
  mechaBox(10, 18, 10, steelMat, 9, 9, 0);
  mechaBox(34, 30, 16, mechaGoldMat, 0, 33, 0); // torso
  mechaBox(10, 8, 2, mechaRedMat, 0, 36, 9); // chest light
  mechaBox(18, 14, 14, steelMat, 0, 56, 0); // head
  mechaBox(4, 8, 18, mechaRedMat, 0, 66, 0); // crest
  mechaBox(14, 10, 14, mechaRedMat, -24, 46, 0); // shoulders
  mechaBox(14, 10, 14, mechaBlueMat, 24, 46, 0);
  mechaBox(8, 22, 8, steelMat, -26, 30, 0); // arms
  mechaBox(8, 22, 8, steelMat, 26, 30, 0);
  const mechaHalo = new THREE.Mesh(
    new THREE.SphereGeometry(MECHA.r * 1.35, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.12, depthWrite: false }),
  );
  mechaHalo.position.y = MECHA.r;
  mechaGroup.add(mechaHalo);
  // Three core lamps: each mecha hit lights one; all three lit is the
  // MEGA BURST. They sit on the launch pad so the progress reads at a look.
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x241a3d, emissive: 0xffb020, emissiveIntensity: 0.12, roughness: 0.4 });
  const mechaLamps = [];
  for (let i = 0; i < 3; i++) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(5, 10, 8), lampMat.clone());
    const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
    lamp.position.set(Math.cos(a) * 52, MECHA.r, Math.sin(a) * 52);
    mechaGroup.add(lamp);
    mechaLamps.push(lamp);
  }
  // Two drones circle the robot — visual only, the robot is the bumper.
  const droneMat = new THREE.MeshStandardMaterial({ color: 0x9aa0b0, roughness: 0.4, metalness: 0.6, emissive: 0xe53935, emissiveIntensity: 0.5 });
  const drones = [];
  for (let i = 0; i < 2; i++) {
    const drone = new THREE.Mesh(new THREE.SphereGeometry(7, 12, 10), droneMat);
    drone.castShadow = true;
    mechaGroup.add(drone);
    drones.push({ mesh: drone, radius: 74, speed: 0.9 - i * 0.3, phase: i * Math.PI, tilt: -0.4 });
  }
  const mechaLabel = makeLabel('MECHA 150', { size: 30, color: '#ffe9a8', glow: '#ffb020' });
  mechaLabel.position.set(0, 8, 62);
  mechaGroup.add(mechaLabel);
  featureGroup.add(mechaGroup);

  // Star lanes: glowing gold rings on the table that light up when hit.
  const laneMeshes = [];
  for (let i = 0; i < STAR_LANES.length; i++) {
    const def = STAR_LANES[i];
    const group = new THREE.Group();
    group.position.set(WX(def.x), 0, WZ(def.y));
    const mat = new THREE.MeshStandardMaterial({
      color: 0x1a1030,
      emissive: GOLD,
      emissiveIntensity: 0.15,
      roughness: 0.5,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(17, 3.5, 8, 32), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 3;
    group.add(ring);
    const label = makeLabel('★', { size: 44, color: '#ffffff', glow: '#ffb020' });
    label.position.y = 16;
    group.add(label);
    featureGroup.add(group);
    laneMeshes.push({ group, mat, label });
  }

  // The spinner: a bar on a post the ball spins through on its way down
  // the middle. It turns freely and never blocks the ball.
  const spinnerGroup = new THREE.Group();
  spinnerGroup.position.set(WX(SPINNER.x), 0, WZ(SPINNER.y));
  const spinnerPost = new THREE.Mesh(
    new THREE.CylinderGeometry(5, 7, 20, 10),
    new THREE.MeshStandardMaterial({ color: 0x1a1030, roughness: 0.4, metalness: 0.5, emissive: GOLD, emissiveIntensity: 0.4 }),
  );
  spinnerPost.position.y = 10;
  spinnerGroup.add(spinnerPost);
  const spinnerMat = new THREE.MeshStandardMaterial({
    color: 0xffe9a8,
    roughness: 0.25,
    metalness: 0.6,
    emissive: GOLD,
    emissiveIntensity: 0.7,
  });
  const spinnerBar = new THREE.Mesh(new THREE.BoxGeometry(56, 7, 10), spinnerMat);
  spinnerBar.position.y = 22;
  spinnerBar.castShadow = true;
  spinnerGroup.add(spinnerBar);
  const spinnerLabel = makeLabel('SPINNER', { size: 28, color: '#ffe9a8', glow: '#ffb020' });
  spinnerLabel.position.set(0, 6, 44);
  spinnerGroup.add(spinnerLabel);
  featureGroup.add(spinnerGroup);

  // Grunt targets: dark steel slabs with a red eye. They fall flat when
  // hit, then rise again to arm the next jackpot.
  const targetMeshes = [];
  for (let i = 0; i < 3; i++) {
    const def = [
      { x: 46, y: 300 },
      { x: 46, y: 350 },
      { x: 46, y: 400 },
    ][i];
    const group = new THREE.Group();
    group.position.set(WX(def.x), 0, WZ(def.y));
    const mat = new THREE.MeshStandardMaterial({
      color: 0x37474f,
      roughness: 0.3,
      metalness: 0.5,
      emissive: RANGER_RED,
      emissiveIntensity: 0.45,
    });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(26, 34, 8), mat);
    slab.position.y = 17;
    slab.castShadow = true;
    group.add(slab);
    const eye = new THREE.Mesh(
      new THREE.BoxGeometry(16, 4, 2),
      new THREE.MeshBasicMaterial({ color: 0xff5252 }),
    );
    eye.position.set(0, 22, 5);
    group.add(eye);
    const label = makeLabel('G', { size: 40, color: '#ffebee', glow: '#e53935' });
    label.position.y = 44;
    group.add(label);
    featureGroup.add(group);
    targetMeshes.push({ group, mat, label, angle: 0 });
  }

  // Slingshots: flat plates with neon edges, built from the same
  // segments the physics bounces off. Left red, right gold.
  const slingMeshes = [];
  const slingDefs = [
    [
      [96, 540],
      [168, 566],
      [96, 606],
    ],
    [
      [464, 540],
      [392, 566],
      [464, 606],
    ],
  ];
  const slingColors = [RANGER_RED, GOLD];
  for (let s = 0; s < slingDefs.length; s++) {
    const tri = slingDefs[s];
    const group = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(WX(tri[0][0]), -WZ(tri[0][1]));
    shape.lineTo(WX(tri[1][0]), -WZ(tri[1][1]));
    shape.lineTo(WX(tri[2][0]), -WZ(tri[2][1]));
    shape.closePath();
    const plateGeo = new THREE.ShapeGeometry(shape);
    plateGeo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x2a0a0a,
      roughness: 0.45,
      metalness: 0.3,
      emissive: slingColors[s],
      emissiveIntensity: 0.4,
    });
    const plate = new THREE.Mesh(plateGeo, mat);
    plate.position.y = 2;
    plate.receiveShadow = true;
    group.add(plate);
    for (let i = 0; i < 3; i++) {
      const a = tri[i];
      const b = tri[(i + 1) % 3];
      addWall(a[0], a[1], b[0], b[1], 14, 5, mat);
    }
    featureGroup.add(group);
    slingMeshes.push({ mat });
  }

  // The Mecha Ramp: two glowing rails arcing up from the mouth over the
  // table, and a pulsing portal ring where the ball enters.
  const rampGroup = new THREE.Group();
  table.add(rampGroup);
  const rampCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(WX(468), 6, WZ(262)),
    new THREE.Vector3(WX(430), 55, WZ(190)),
    new THREE.Vector3(WX(360), 88, WZ(120)),
    new THREE.Vector3(WX(300), 72, WZ(70)),
    new THREE.Vector3(WX(260), 30, WZ(58)),
  ]);
  const rampMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    roughness: 0.3,
    metalness: 0.4,
    emissive: RANGER_RED,
    emissiveIntensity: 0.8,
  });
  const rampTube = new THREE.Mesh(new THREE.TubeGeometry(rampCurve, 32, 8, 10), rampMat);
  rampTube.castShadow = true;
  rampGroup.add(rampTube);
  const rampCurve2 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(WX(486), 6, WZ(272)),
    new THREE.Vector3(WX(448), 55, WZ(200)),
    new THREE.Vector3(WX(378), 88, WZ(130)),
    new THREE.Vector3(WX(318), 72, WZ(80)),
    new THREE.Vector3(WX(278), 30, WZ(68)),
  ]);
  const rampTube2 = new THREE.Mesh(new THREE.TubeGeometry(rampCurve2, 32, 6, 10), rampMat);
  rampTube2.castShadow = true;
  rampGroup.add(rampTube2);
  const portalMat = new THREE.MeshStandardMaterial({
    color: 0x330000,
    roughness: 0.3,
    metalness: 0.3,
    emissive: RANGER_RED,
    emissiveIntensity: 1.0,
  });
  const portal = new THREE.Mesh(new THREE.TorusGeometry(MECHA_RAMP.mouth.r, 3.5, 8, 40), portalMat);
  portal.rotation.x = -Math.PI / 2;
  portal.position.set(WX(MECHA_RAMP.mouth.x), 4, WZ(MECHA_RAMP.mouth.y));
  rampGroup.add(portal);
  const rampLabel = makeLabel('MECHA RAMP', { size: 30, color: '#ffcdd2', glow: '#e53935' });
  rampLabel.position.set(WX(486), 26, WZ(306));
  rampGroup.add(rampLabel);

  // The Ranger Ramp: a second ramp on the upper left, a mirror of the
  // mecha ramp in gold, with its own pulsing portal.
  const rangerCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(WX(92), 6, WZ(180)),
    new THREE.Vector3(WX(130), 55, WZ(120)),
    new THREE.Vector3(WX(190), 88, WZ(70)),
    new THREE.Vector3(WX(240), 72, WZ(58)),
    new THREE.Vector3(WX(270), 30, WZ(56)),
  ]);
  const rangerMat = new THREE.MeshStandardMaterial({
    color: 0x7a5c00,
    roughness: 0.3,
    metalness: 0.4,
    emissive: GOLD,
    emissiveIntensity: 0.8,
  });
  const rangerTube = new THREE.Mesh(new THREE.TubeGeometry(rangerCurve, 32, 8, 10), rangerMat);
  rangerTube.castShadow = true;
  rampGroup.add(rangerTube);
  const rangerPortalMat = new THREE.MeshStandardMaterial({
    color: 0x332700,
    roughness: 0.3,
    metalness: 0.3,
    emissive: GOLD,
    emissiveIntensity: 1.0,
  });
  const rangerPortal = new THREE.Mesh(new THREE.TorusGeometry(RANGER_RAMP.mouth.r, 3.5, 8, 40), rangerPortalMat);
  rangerPortal.rotation.x = -Math.PI / 2;
  rangerPortal.position.set(WX(RANGER_RAMP.mouth.x), 4, WZ(RANGER_RAMP.mouth.y));
  rampGroup.add(rangerPortal);
  const rangerLabel = makeLabel('RANGER RAMP', { size: 30, color: '#ffe9a8', glow: '#ffb020' });
  rangerLabel.position.set(WX(96), 26, WZ(224));
  rampGroup.add(rangerLabel);

  // Floating debris beside the table: dark steel lumps drifting in the
  // room the machine stands in, clearly outside the playfield.
  const floatDebris = [];
  for (const [rx, ry, rz, rr] of [
    [-430, 130, -260, 34],
    [440, 90, -180, 26],
    [-400, 60, 320, 22],
    [410, 170, 300, 30],
  ]) {
    const debris = new THREE.Mesh(
      new THREE.IcosahedronGeometry(rr, 0),
      new THREE.MeshStandardMaterial({ color: 0x37474f, roughness: 0.95, metalness: 0.3, flatShading: true }),
    );
    debris.position.set(rx, ry, rz);
    debris.rotation.set(rx * 0.01, ry * 0.01, 0);
    debris.castShadow = true;
    scene.add(debris);
    floatDebris.push({ mesh: debris, speed: 0.12 + rr * 0.002, phase: rx * 0.01 });
  }

  // ---------------------------------------------------------- flippers
  const flipperMat = new THREE.MeshStandardMaterial({
    color: 0x7a5c00,
    roughness: 0.25,
    metalness: 0.55,
    emissive: GOLD,
    emissiveIntensity: 0.55,
  });
  const flipperCoreMat = new THREE.MeshStandardMaterial({
    color: 0xe53935,
    roughness: 0.2,
    metalness: 0.2,
    emissive: RANGER_RED,
    emissiveIntensity: 0.5,
  });
  function makeFlipperMesh() {
    const group = new THREE.Group();
    const pivot = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 18, 16), flipperMat);
    pivot.position.y = 9;
    pivot.castShadow = true;
    group.add(pivot);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(FLIPPER_RADIUS, FLIPPER_RADIUS, 63, 14), flipperMat);
    arm.rotation.z = Math.PI / 2;
    arm.position.set(31.5, 11, 0);
    arm.castShadow = true;
    group.add(arm);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 64, 10), flipperCoreMat);
    core.rotation.z = Math.PI / 2;
    core.position.set(31.5, 16, 0);
    group.add(core);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(FLIPPER_RADIUS, 14, 12), flipperMat);
    tip.position.set(63, 11, 0);
    tip.castShadow = true;
    group.add(tip);
    table.add(group);
    return group;
  }
  const flipperMeshes = [makeFlipperMesh(), makeFlipperMesh()];

  // ---------------------------------------------------------- plunger
  const plungerGroup = new THREE.Group();
  plungerGroup.position.set(WX(532), 0, WZ(665));
  const plungerHead = new THREE.Mesh(
    new THREE.CylinderGeometry(9, 9, 26, 14),
    new THREE.MeshStandardMaterial({ color: 0xd8d8e8, roughness: 0.25, metalness: 0.8, emissive: 0x334455, emissiveIntensity: 0.4 }),
  );
  plungerHead.position.y = 26;
  plungerHead.castShadow = true;
  plungerGroup.add(plungerHead);
  const chargeMat = new THREE.MeshStandardMaterial({
    color: GOLD,
    roughness: 0.3,
    metalness: 0.2,
    emissive: GOLD,
    emissiveIntensity: 1.2,
  });
  const chargeBar = new THREE.Mesh(new THREE.BoxGeometry(12, 1, 12), chargeMat);
  chargeBar.position.set(0, 2, 26);
  plungerGroup.add(chargeBar);
  const holdLabel = makeLabel('HOLD SPACE', { size: 28, color: '#ffe9a8', glow: '#ffb020' });
  holdLabel.position.set(0, 46, -58);
  plungerGroup.add(holdLabel);
  table.add(plungerGroup);

  // ---------------------------------------------------------- balls
  const ballGeo = new THREE.SphereGeometry(11, 24, 18);
  // Chrome, but not a mirror: a near-mirror ball with no environment map
  // would reflect only the dark room and read as a black marble.
  const ballMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.55, roughness: 0.22, emissive: 0x2a3440, emissiveIntensity: 0.5 });
  const trailMat = new THREE.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0.3, depthWrite: false });
  const ballMeshes = new Map(); // ball object -> { mesh, trail: [meshes], hist: [] }

  function getBallVisual(ball) {
    let visual = ballMeshes.get(ball);
    if (!visual) {
      const mesh = new THREE.Mesh(ballGeo, ballMat);
      mesh.castShadow = true;
      table.add(mesh);
      const trail = [];
      for (let i = 0; i < 5; i++) {
        const ghost = new THREE.Mesh(new THREE.SphereGeometry(7 - i, 10, 8), trailMat.clone());
        ghost.material.opacity = 0.26 - i * 0.045;
        table.add(ghost);
        trail.push(ghost);
      }
      visual = { mesh, trail, hist: [] };
      ballMeshes.set(ball, visual);
    }
    return visual;
  }

  function removeBallVisual(ball) {
    const visual = ballMeshes.get(ball);
    if (!visual) return;
    table.remove(visual.mesh);
    for (const ghost of visual.trail) table.remove(ghost);
    ballMeshes.delete(ball);
  }

  // ---------------------------------------------------------- DOM panels
  const $ = (id) => document.getElementById(id);
  const hud = {
    score: $('hud-score'),
    high: $('hud-high'),
    mult: $('hud-mult'),
    combo: $('hud-combo'),
    ballNum: $('hud-ballnum'),
    dots: [...document.querySelectorAll('#hud-dots .dot')],
    jackpot: $('hud-jackpot'),
    kickback: $('hud-kickback'),
    orderName: $('hud-order-name'),
    orderObjective: $('hud-order-objective'),
    orderProgress: $('hud-order-progress'),
    letters: [...document.querySelectorAll('#hud-letters .letter')],
    marks: [...document.querySelectorAll('#hud-marks .mark')],
    marksText: $('hud-marks-text'),
    statusSave: $('hud-status-save'),
    statusKick: $('hud-status-kick'),
    statusMulti: $('hud-status-multi'),
    statusOrders: $('hud-status-orders'),
    multiball: $('hud-multiball'),
    ballSave: $('hud-ballsave'),
    bottom: $('hud-bottom'),
    banner: $('banner'),
    bannerTitle: $('banner-title'),
    bannerSub: $('banner-sub'),
    floats: $('floats'),
    overlayTitle: $('overlay-title'),
    titleHigh: $('title-high'),
    overlayGameOver: $('overlay-gameover'),
    goScore: $('go-score'),
    goNote: $('go-note'),
    overlayPaused: $('overlay-paused'),
  };
  const lastHud = {};
  // Floats come and go, so a plain Map (not a WeakMap) tracks their divs;
  // entries are deleted the moment a float expires.
  const floatDivs = new Map();
  const floatPool = [];
  const projV = new THREE.Vector3();

  function setText(el, key, value) {
    if (!el || lastHud[key] === value) return;
    lastHud[key] = value;
    el.textContent = value;
  }

  function drawFloats(G) {
    if (!hud.floats) return;
    const seen = new Set();
    for (const f of G.floats) {
      seen.add(f);
      let div = floatDivs.get(f);
      if (!div) {
        div = floatPool.pop() || document.createElement('div');
        div.className = 'float';
        hud.floats.appendChild(div);
        floatDivs.set(f, div);
      }
      projV.set(WX(f.x), 30, WZ(f.y)).project(camera);
      const sx = (projV.x * 0.5 + 0.5) * 680;
      const sy = (-projV.y * 0.5 + 0.5) * 684;
      // Score popups enter from scale(0.95) + fade, never from nothing,
      // then rise linearly and fade out. Transform/opacity only, so the
      // per-frame update stays on the compositor.
      const age = f.maxLife - f.life;
      const enter = Math.min(1, age / 0.18);
      const ease = 1 - (1 - enter) * (1 - enter) * (1 - enter);
      const scale = REDUCED ? 1 : 0.95 + 0.05 * ease;
      const rise = REDUCED ? 0 : -24 * (1 - f.life / f.maxLife);
      div.style.transform = `translate(${sx.toFixed(1)}px, ${(sy + rise).toFixed(1)}px) scale(${scale.toFixed(3)})`;
      div.style.opacity = Math.max(0, f.life / f.maxLife).toFixed(2);
      if (div._c !== f.color) {
        div._c = f.color || '#f5c542';
        div.style.color = div._c;
      }
      if (div.textContent !== f.text) div.textContent = f.text;
    }
    for (const [f, div] of floatDivs) {
      if (!seen.has(f)) {
        div.remove();
        floatPool.push(div);
        floatDivs.delete(f);
      }
    }
  }

  // ---------------------------------------------------------- frame
  let lastNow = performance.now();
  let lastState = null;
  const letterClasses = ['lit-r', 'lit-a', 'lit-n', 'lit-g', 'lit-e', 'lit-r2'];

  function draw(G) {
    const nowMs = performance.now();
    const dt = Math.min(0.05, Math.max(0, (nowMs - lastNow) / 1000));
    lastNow = nowMs;

    // The villain pit's sparks orbit, the portals breathe (frozen under
    // reduced motion — the flash feedback below still plays).
    if (!REDUCED) pitGroup.rotation.y += dt * 0.6;
    // The sky lives: star layers twinkle, the near stars drift almost
    // imperceptibly, signal beams sweep, and a meteor crosses every
    // ~13 s. Transform/opacity only; frozen under reduced motion.
    for (const layer of starLayers) {
      layer.mat.opacity = REDUCED ? layer.base : layer.base + 0.12 * Math.sin(G.now * layer.speed + layer.phase);
    }
    if (!REDUCED) starLayers[2].points.rotation.y += dt * 0.002;
    for (const beam of beams) {
      beam.mesh.rotation.z = beam.base + (REDUCED ? 0 : 0.18 * Math.sin(G.now * 0.12 + beam.phase));
    }
    if (REDUCED) {
      meteorMat.opacity = 0;
    } else {
      const period = 13;
      const tInCycle = (G.now + 7) % period;
      if (tInCycle < 1.4) {
        const cycle = Math.floor((G.now + 7) / period);
        const m = meteorStarts[cycle % meteorStarts.length];
        const p = tInCycle / 1.4;
        const dist = m.speed * tInCycle;
        meteor.position.set(m.x + Math.cos(m.angle) * dist, m.y + Math.sin(m.angle) * dist, -1400);
        meteor.rotation.z = m.angle;
        meteorMat.opacity = 0.9 * Math.sin(p * Math.PI);
      } else {
        meteorMat.opacity = 0;
      }
    }
    const pulse = 1 + (REDUCED ? 0 : Math.sin(G.now * 3) * 0.04) + G.features.mechaRampFlash * 0.16;
    portal.scale.set(pulse, pulse, 1);
    portalMat.emissiveIntensity = 0.8 + G.features.mechaRampFlash * 2;
    rampMat.emissiveIntensity = 0.7 + G.features.mechaRampFlash * 1.6;

    // Ranger bumpers flash and swell when hit: the glow eases out, the
    // swell is a spring so the hit pops and settles with a slight
    // overshoot. A lit ranger burns brighter than an unlit one.
    for (let i = 0; i < RANGER_BUMPERS.length; i++) {
      const b = G.features.bumpers[i];
      const visual = bumperMeshes[i];
      visual.mat.emissiveIntensity = (b.lit ? 0.9 : 0.25) + easeOutQuad(b.flash) * 2.2;
      const s = 1 + springStep(bumperSprings[i], b.flash * 0.12, dt);
      visual.group.scale.set(s, s, s);
    }
    // The Mecha: the torso breathes, the drones circle, and each hit
    // lights one core lamp until the MEGA BURST.
    mechaGoldMat.emissiveIntensity = 0.55 + easeOutQuad(G.features.mecha.flash) * 2.4;
    const mechaScale = 1 + springStep(mechaSpring, G.features.mecha.flash * 0.08, dt);
    mechaBody.scale.set(mechaScale, mechaScale, mechaScale);
    mechaHalo.material.opacity = 0.1 + G.features.mecha.flash * 0.25;
    for (const drone of drones) {
      const a = REDUCED ? drone.phase : G.now * drone.speed + drone.phase;
      const x = Math.cos(a) * drone.radius;
      const z = Math.sin(a) * drone.radius * Math.cos(drone.tilt);
      const y = MECHA.r - Math.sin(a) * drone.radius * Math.sin(drone.tilt);
      drone.mesh.position.set(x, y, z);
    }
    mechaLamps.forEach((lamp, i) => {
      const lit = i < G.features.mechaRings;
      lamp.material.emissiveIntensity = lit ? 2.2 : 0.12;
      lamp.material.color.set(lit ? 0xffb020 : 0x241a3d);
    });
    // The ranger portal breathes with its own flash.
    const rangerPulse = 1 + (REDUCED ? 0 : Math.sin(G.now * 3 + 1.5) * 0.04) + G.features.rangerRampFlash * 0.16;
    rangerPortal.scale.set(rangerPulse, rangerPulse, 1);
    rangerPortalMat.emissiveIntensity = 0.8 + G.features.rangerRampFlash * 2;
    rangerMat.emissiveIntensity = 0.7 + G.features.rangerRampFlash * 1.6;
    // The spinner bar spins to its angle, easing toward it.
    spinnerBar.rotation.y += (G.features.spinner.angle - spinnerBar.rotation.y) * Math.min(1, dt * 10);
    spinnerMat.emissiveIntensity = 0.7 + G.features.spinner.flash * 2;
    // The floating debris drifts and tumbles slowly.
    if (!REDUCED) {
      for (const rock of floatDebris) {
        rock.mesh.rotation.y += dt * rock.speed;
        rock.mesh.position.y += Math.sin(G.now * 0.3 + rock.phase) * dt * 4;
      }
    }
    // Slings flash red and gold.
    for (let i = 0; i < 2; i++) {
      const s = G.features.slings[i];
      slingMeshes[i].mat.emissiveIntensity = 0.4 + s.flash * 2;
    }
    // Star lanes light up.
    for (let i = 0; i < 3; i++) {
      const lane = G.features.starLanes[i];
      const visual = laneMeshes[i];
      visual.mat.emissiveIntensity = lane.lit ? 1.8 : lane.flash > 0 ? 1.2 : 0.15;
      visual.label.material.color.set(lane.lit ? 0xffffff : 0xb8a8c8);
    }
    // Grunts fall flat when hit, then rise again.
    for (let i = 0; i < 3; i++) {
      const t = G.features.targets[i];
      const visual = targetMeshes[i];
      const targetAngle = t.down ? -1.35 : 0;
      visual.angle += (targetAngle - visual.angle) * Math.min(1, dt * 14);
      visual.group.rotation.x = visual.angle;
      visual.label.visible = !t.down;
      visual.mat.emissiveIntensity = 0.45 + t.flash * 1.8;
    }

    // Flippers follow the physics segment exactly.
    for (let i = 0; i < 2; i++) {
      const seg = flipperSegment(G.flippers[i]);
      const mesh = flipperMeshes[i];
      mesh.position.set(WX(G.flippers[i].px), 0, WZ(G.flippers[i].py));
      mesh.rotation.y = Math.atan2(-(WZ(seg.y2) - WZ(seg.y1)), WX(seg.x2) - WX(seg.x1));
    }

    // Balls: position, ramp hop, trail, villain-pit drain.
    const alive = new Set(G.balls);
    for (const [ball] of ballMeshes) {
      if (!alive.has(ball)) removeBallVisual(ball);
    }
    for (const ball of G.balls) {
      const visual = getBallVisual(ball);
      ball.hop = Math.max(0, (ball.hop || 0) - dt * 1.3);
      let y = 11 + ball.hop * 80;
      let scale = 1;
      if (ball.y > 690) {
        y = 11 - (ball.y - 690) * 0.35;
        scale = Math.max(0.25, 1 - (ball.y - 690) / 90);
      }
      visual.mesh.position.set(WX(ball.x), y, WZ(ball.y));
      visual.mesh.scale.set(scale, scale, scale);
      visual.hist.unshift({ x: ball.x, y: ball.y });
      if (visual.hist.length > 10) visual.hist.pop();
      for (let i = 0; i < visual.trail.length; i++) {
        const h = visual.hist[Math.min(visual.hist.length - 1, i * 2 + 1)];
        const ghost = visual.trail[i];
        if (h) {
          ghost.visible = true;
          ghost.position.set(WX(h.x), 11 + ball.hop * 80 * (1 - i * 0.15), WZ(h.y));
        } else {
          ghost.visible = false;
        }
      }
    }

    // Plunger: the head sinks as the charge grows, the meter rises.
    const charge = G.plungerCharge || 0;
    const showPlunger = G.state === 'ready' || G.state === 'playing';
    plungerGroup.visible = showPlunger;
    if (showPlunger) {
      plungerHead.position.y = 26 - charge * 14;
      const barH = 4 + charge * 40;
      chargeBar.scale.y = barH;
      chargeBar.position.y = barH / 2;
      chargeMat.color.setHSL(0.12 - charge * 0.12, 0.95, 0.6);
      chargeMat.emissive.setHSL(0.12 - charge * 0.12, 0.95, 0.55);
      holdLabel.visible = G.state === 'ready';
    }

    // ---------------------------------------------------------- DOM HUD
    setText(hud.score, 'score', String(G.score).padStart(7, '0'));
    setText(hud.high, 'high', String(Math.max(G.score, G.highScore)).padStart(7, '0'));
    setText(hud.mult, 'mult', `MULTIPLIER  ×${G.features.multiplier}`);
    const multColor = G.features.multiplier >= 3 ? '#ff5252' : '#ffb020';
    if (hud.mult && lastHud.multColor !== multColor) {
      lastHud.multColor = multColor;
      hud.mult.style.color = multColor;
    }
    setText(hud.combo, 'combo', G.features.combo > 1 ? `COMBO  ${G.features.combo} HITS` : 'COMBO  —');
    const ballNum = Math.max(1, Math.min(3, 3 - G.ballsLeft));
    setText(hud.ballNum, 'ballNum', `BALL  ${ballNum}  /  3`);
    hud.dots.forEach((dot, i) => dot.classList.toggle('on', i < G.ballsLeft));
    const armed = G.features.jackpotArmed;
    setText(hud.jackpot, 'jackpot', armed ? 'ARMED' : '+5,000');
    if (hud.kickback) hud.kickback.classList.toggle('armed', G.features.kickbackArmed);
    setText(hud.kickback && hud.kickback.querySelector('span'), 'kickText', G.features.kickbackArmed ? 'KICKBACK ARMED' : 'KICKBACK —');
    // The live order: name, objective, progress and the ticking timer.
    const order = G.features.order;
    const orderDef = ORDERS[order.index];
    const orderName = orderDef.name;
    const orderObjective = orderDef.objective;
    const orderTarget = orderDef.target;
    setText(hud.orderName, 'orderName', orderName);
    setText(hud.orderObjective, 'orderObjective', orderObjective);
    setText(hud.orderProgress, 'orderProgress', `${order.progress}/${orderTarget} · ${Math.max(0, Math.ceil(order.timeLeft))}s`);
    // RANGER letters: each chip takes its ranger's colour when lit.
    hud.letters.forEach((chip, i) => {
      const lit = !!G.features.letters[i];
      const cls = letterClasses[i];
      if (lit && !chip.classList.contains(cls)) {
        chip.classList.remove(...letterClasses);
        chip.classList.add(cls);
      } else if (!lit && chip.classList.contains(cls)) {
        chip.classList.remove(cls);
      }
    });
    // Mecha Mark ladder: one rung per completed order, eight to MEGA MODE.
    hud.marks.forEach((rung, i) => rung.classList.toggle('on', i < order.marks));
    setText(hud.marksText, 'marksText', order.marks >= 8 ? '8/8 — MEGA MODE!' : `${order.marks}/8 — finish orders to climb`);
    // Table status, right panel.
    const multiLeft = Math.max(0, G.features.jackpotUntil - G.now);
    setText(hud.statusSave, 'statusSave', G.ballSaveUntil > G.now && G.state === 'playing' ? 'BALL SAVE — ON' : 'BALL SAVE —');
    setText(hud.statusKick, 'statusKick', G.features.kickbackArmed ? 'KICKBACK — ARMED' : 'KICKBACK —');
    setText(hud.statusMulti, 'statusMulti', multiLeft > 0 ? `MULTIBALL — ${Math.ceil(multiLeft)}s` : 'MULTIBALL —');
    setText(hud.statusOrders, 'statusOrders', `ORDERS — ${order.completed}/12`);
    // Bottom bar: the live line under the table.
    const ballsTotal = G.balls.length + G.ballsLeft;
    const multiOn = G.features.jackpotUntil > G.now;
    setText(
      hud.bottom,
      'bottom',
      multiOn
        ? `★ MECHA MULTIBALL ★ · ${ballsTotal} BALLS · JACKPOT +5,000 · ORDER ${order.index + 1}/12`
        : `RANGER RUSH · ${ballsTotal} BALLS · JACKPOT +5,000 · ORDER ${order.index + 1}/12`,
    );
    // Multiball badge: support to the banner's lead — fades in 80ms after
    // the fanfare starts, fade only, no movement.
    if (hud.multiball) {
      hud.multiball.style.display = multiOn ? 'block' : 'none';
      if (multiOn && !lastHud.multiOn) {
        lastHud.multiOn = true;
        if (!REDUCED) {
          hud.multiball.animate(
            [{ opacity: 0 }, { opacity: 1 }],
            { duration: 200, delay: 80, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
          );
        }
      } else if (!multiOn) {
        lastHud.multiOn = false;
      }
    }
    if (hud.ballSave) hud.ballSave.style.display = G.ballSaveUntil > G.now && G.state === 'playing' ? 'block' : 'none';

    // Banner (fanfare lead): enters from scale(0.95) + fade, 250ms
    // ease-out, transform-origin center — it is a centered overlay, not
    // a trigger-anchored popover. WAAPI replaces any in-flight entrance
    // on re-trigger, so rapid jackpots never stack animations.
    if (hud.banner) {
      const show = !!G.banner && G.bannerUntil > G.now;
      hud.banner.style.display = show ? 'block' : 'none';
      if (show) {
        const key = `${G.banner.text}|${G.bannerUntil}`;
        if (lastHud.bannerKey !== key) {
          lastHud.bannerKey = key;
          if (!REDUCED) {
            hud.banner.animate(
              [
                { transform: 'translate(-50%, -50%) scale(0.95)', opacity: 0 },
                { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
              ],
              { duration: 250, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
            );
          }
        }
        setText(hud.bannerTitle, 'bannerTitle', G.banner.text);
        setText(hud.bannerSub, 'bannerSub', G.banner.sub || '');
        if (lastHud.bannerColor !== G.banner.color) {
          lastHud.bannerColor = G.banner.color;
          hud.bannerTitle.style.color = G.banner.color || '#ffb020';
        }
      } else {
        lastHud.bannerKey = null;
      }
    }
    drawFloats(G);

    // Overlays.
    if (G.state !== lastState) {
      if (hud.overlayTitle) hud.overlayTitle.style.display = G.state === 'title' ? 'flex' : 'none';
      if (hud.overlayGameOver) hud.overlayGameOver.style.display = G.state === 'gameover' ? 'flex' : 'none';
      if (G.state === 'gameover') {
        setText(hud.goScore, 'goScore', `FINAL SCORE  ${G.score}`);
        setText(
          hud.goNote,
          'goNote',
          G.score >= G.highScore && G.score > 0 ? '★ NEW HIGH SCORE ★' : `High score: ${G.highScore}`,
        );
      }
      if (G.state === 'title') setText(hud.titleHigh, 'titleHigh', G.highScore > 0 ? `High score: ${G.highScore}` : '');
      lastState = G.state;
    }
    if (hud.overlayPaused) hud.overlayPaused.style.display = G.paused && (G.state === 'playing' || G.state === 'ready') ? 'flex' : 'none';

    renderer.render(scene, camera);
  }

  function resize() {
    const w = canvas.clientWidth || 680;
    const h = canvas.clientHeight || 684;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  return { draw, resize };
}
