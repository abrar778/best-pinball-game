// Mahogany Royale — Midnight Gala: 3D rendering with Three.js (vendored).
//
// One file, one job: everything the player sees, in real 3D. The table is
// a tilted playfield in perspective — a long mahogany hall table under
// brass rails, five brass-royal bumpers, a great brass Grand Wheel at the
// middle, two brass ramps arcing over the table and a brass-rimmed cellar
// drain — lit by a warm key light with real shadows, with a glowing gold
// trail on the ball. The palette is one warm family throughout —
// mahogany, brass, gold, amber, honey — so the table reads premium in a
// still, never a rainbow. The physics stays 2D (the same table
// coordinates the physics uses); this file only maps those numbers onto
// the 3D scene and paints the DOM score panels beside it.
//
// Three.js r128 is vendored at game/vendor/three.min.js and loaded by a
// plain script tag in index.html, so `window.THREE` is ready before this
// module runs. No network, no other libraries.

import { TABLE_W, TABLE_H, WALLS, MECHA_RAMP, RANGER_RAMP, MECHA, SPINNER, SPINNER2, RANGER_BUMPERS, BRASS_BUMPERS, STAR_LANES, GILT_LANES, ROYAL_BANK, LANES, GRUNT_TARGETS, SIDE_TARGETS, ORDERS, FLIPPER_RADIUS, BALLS_PER_GAME, BUY_BALL_COST, BUY_BALL_MAX, COMBO_WINDOW, GRAND_ROYALE_SECONDS } from './config.js';
import { flipperSegment } from './physics.js';
import { boardRowsHtml } from './leaderboard.js';
import { formatTime } from './modes.js';

const THREE = window.THREE;

// Table coordinates (x 0..560, y 0..700, gravity pulls +y) become world
// coordinates on the playfield plane: x across, y into the distance.
const WX = (x) => x - TABLE_W / 2;
const WZ = (y) => y - TABLE_H / 2;

// One warm family for every accent on the table — muted garnet, amber,
// gold, copper, bronze. No blue, pink or green anywhere: the bumpers,
// wheel, ramps, slings and drain all speak the same brass language.
const RANGER_RED = 0x8e3b2a;
const RANGER_BLUE = 0xb07f24;
const RANGER_YELLOW = 0xd4a017;
const RANGER_PINK = 0x9c6b30;
const RANGER_BLACK = 0x7d6a35;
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
// Drawn at 2x and scaled back down, so the letters stay sharp on
// high-DPI screens (HD: the sprite's world size never changes, only
// the pixels behind it).
function makeLabel(text, { size = 44, color = '#ffffff', glow = null, font = 'bold' } = {}) {
  const SS = 2; // label supersample
  const pad = 14;
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = `${font} ${size * SS}px 'Trebuchet MS', Verdana, sans-serif`;
  const w = Math.ceil(measure.measureText(text).width) + pad * 2 * SS;
  const h = (size + pad * 2) * SS;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.font = `${font} ${size * SS}px 'Trebuchet MS', Verdana, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = size * SS * 0.4;
  }
  ctx.fillStyle = color;
  ctx.fillText(text, w / 2, h / 2 + SS);
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  sprite.scale.set((w / SS) * 0.32, (h / SS) * 0.32, 1);
  return sprite;
}

// The playfield art: deep dark mahogany, drawn once on a canvas and used
// as the table's top texture. Original art, generated at run time, no
// image files. Long planks run down the table with grain and knots — a
// dark old-mahogany stain, so the wood reads rich and deep, never pale —
// brass inlay strips edge the playfield, a marquetry band of brass
// diamonds runs down both margins and across the gilt row, and small lit
// gold inserts stud the bare planks, so the mid-table is never empty
// wood. Gold rings mark the Grand Wheel's home and the star lanes, so
// the table reads as a luxurious wood hall.
function makePlayfieldTexture() {
  // HD: drawn at 1024x1920 (2x the old 512x960) so the grain, knots
  // and inlay stay crisp under the camera's close framing. Absolute
  // sizes scale by S; positions tied to w/h scale on their own.
  const S = 2;
  const w = 512 * S;
  const h = 960 * S;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, '#3a1c09');
  base.addColorStop(0.25, '#41200c');
  base.addColorStop(0.5, '#47230e');
  base.addColorStop(0.75, '#3a1c09');
  base.addColorStop(1, '#2a1305');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  // Planks: vertical boards with a darker seam and a lighter centre.
  let seed = 2468135;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const plankW = 64 * S;
  for (let px = 0; px < w; px += plankW) {
    const tone = 0.85 + rand() * 0.3;
    ctx.fillStyle = `rgba(${Math.floor(72 * tone)}, ${Math.floor(40 * tone)}, ${Math.floor(17 * tone)}, 0.55)`;
    ctx.fillRect(px + 2 * S, 0, plankW - 4 * S, h);
    ctx.fillStyle = 'rgba(12, 5, 2, 0.9)';
    ctx.fillRect(px, 0, 2 * S, h);
    // Grain: wavy dark lines down each plank, strong enough to read on
    // the dark stain.
    ctx.strokeStyle = 'rgba(20, 9, 3, 0.5)';
    ctx.lineWidth = 1.2 * S;
    for (let g = 0; g < 5; g++) {
      const gx = px + 8 * S + rand() * (plankW - 16 * S);
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      for (let gy = 0; gy <= h; gy += 60 * S) {
        ctx.lineTo(gx + Math.sin(gy * 0.01 + g) * 4 * S, gy);
      }
      ctx.stroke();
    }
    // A knot or two per plank: concentric dark rings.
    for (let k = 0; k < 2; k++) {
      const kx = px + 12 * S + rand() * (plankW - 24 * S);
      const ky = rand() * h;
      for (let r = 9 * S; r > 0; r -= 3 * S) {
        ctx.beginPath();
        ctx.ellipse(kx, ky, r * 0.8, r * 1.4, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(16, 7, 2, ${0.3 + (9 * S - r) * 0.05})`;
        ctx.stroke();
      }
    }
  }
  // Warm sheen: a soft radial glow down the middle, like hall light —
  // present enough to lift the wood, never washed out.
  const sheen = ctx.createRadialGradient(w / 2, h * 0.42, 40 * S, w / 2, h * 0.42, 480 * S);
  sheen.addColorStop(0, 'rgba(255, 214, 130, 0.1)');
  sheen.addColorStop(1, 'rgba(255, 214, 130, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);
  // Brass inlay border around the playfield.
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.75)';
  ctx.lineWidth = 5 * S;
  ctx.strokeRect(10 * S, 10 * S, w - 20 * S, h - 20 * S);
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.3)';
  ctx.lineWidth = 2 * S;
  ctx.strokeRect(20 * S, 20 * S, w - 40 * S, h - 40 * S);
  // Marquetry: a chain of small brass diamonds down both margins, and a
  // brass stringer band across the gilt row, so the long planks are
  // broken up by inlay even where no feature stands.
  const diamond = (cx, cy, r, alpha) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r, cy);
    ctx.closePath();
    ctx.fillStyle = `rgba(212, 175, 55, ${alpha})`;
    ctx.fill();
  };
  for (let cy = 60 * S; cy < h - 30 * S; cy += 52 * S) {
    diamond(32 * S, cy, 6 * S, 0.55);
    diamond(w - 32 * S, cy, 6 * S, 0.55);
  }
  // Stringer band across the gilt row (table y 700 -> canvas y ~634).
  const giltY = (700 * h) / 1060;
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.45)';
  ctx.lineWidth = 2 * S;
  ctx.beginPath();
  ctx.moveTo(28 * S, giltY - 14 * S);
  ctx.lineTo(w - 28 * S, giltY - 14 * S);
  ctx.moveTo(28 * S, giltY + 14 * S);
  ctx.lineTo(w - 28 * S, giltY + 14 * S);
  ctx.stroke();
  for (let cx = 60 * S; cx < w - 40 * S; cx += 56 * S) diamond(cx, giltY, 5 * S, 0.5);
  // Lit inserts: small gold diamonds with a soft glow, studding the bare
  // planks of the mid-lower table — they read as lamps set into the wood.
  const insert = (tx, ty) => {
    const ix = (tx * w) / 560;
    const iy = (ty * h) / 1060;
    const glow = ctx.createRadialGradient(ix, iy, 0, ix, iy, 16 * S);
    glow.addColorStop(0, 'rgba(255, 213, 79, 0.35)');
    glow.addColorStop(1, 'rgba(255, 213, 79, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(ix - 16 * S, iy - 16 * S, 32 * S, 32 * S);
    diamond(ix, iy, 6 * S, 0.85);
  };
  insert(90, 760);
  insert(470, 760);
  insert(90, 860);
  insert(470, 860);
  insert(150, 900);
  insert(410, 900);
  insert(70, 960);
  insert(490, 960);
  // Gold rings painted around the Grand Wheel's home, so the centerpiece
  // reads as a grand dais even before the wheel lights up.
  ctx.beginPath();
  ctx.strokeStyle = 'rgba(255, 176, 32, 0.35)';
  ctx.lineWidth = 2 * S;
  ctx.ellipse((280 * w) / 560, (640 * h) / 1060, 62 * S, 62 * S, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.strokeStyle = 'rgba(255, 213, 79, 0.25)';
  ctx.ellipse((280 * w) / 560, (640 * h) / 1060, 82 * S, 82 * S, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Ornate gold corner flourishes at the top arch.
  ctx.strokeStyle = 'rgba(255, 213, 79, 0.5)';
  ctx.lineWidth = 3 * S;
  for (const [cx, flip] of [[70 * S, 1], [w - 70 * S, -1]]) {
    ctx.beginPath();
    ctx.arc(cx, 60 * S, 26 * S, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + flip * 30 * S, 100 * S, 14 * S, 0, Math.PI * 2);
    ctx.stroke();
  }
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
  g.addColorStop(0, 'rgba(255, 176, 32, 0.45)');
  g.addColorStop(0.45, 'rgba(255, 176, 32, 0.16)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(canvas);
}

// The hall behind the table: a warm wood-panelled hall at dusk, drawn
// once on a canvas. Deep burgundy and amber gradient, soft lamplight
// clouds, faint gold dust and a row of dark wood columns along the
// bottom, so the corners around the table are never empty dark.
function makeSkyTexture() {
  const w = 1024;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, '#0c0502');
  base.addColorStop(0.45, '#1a0e05');
  base.addColorStop(0.72, '#190d04');
  base.addColorStop(0.88, '#221105');
  base.addColorStop(1, '#2c1508');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  // Lamplight clouds: soft radial blobs, low alpha, warm golds.
  const clouds = [
    [180, 200, 260, 'rgba(255, 176, 32, 0.11)'],
    [760, 150, 300, 'rgba(255, 213, 79, 0.10)'],
    [520, 420, 320, 'rgba(176, 58, 46, 0.10)'],
    [140, 560, 240, 'rgba(255, 176, 32, 0.07)'],
    [880, 620, 260, 'rgba(212, 160, 23, 0.08)'],
    [420, 760, 280, 'rgba(255, 213, 79, 0.05)'],
  ];
  for (const [cx, cy, r, color] of clouds) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  // Faint gold dust, so the hall is never empty even before the 3D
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
    ctx.fillStyle = `rgba(255, 213, 130, ${0.25 + rand() * 0.5})`;
    ctx.fill();
  }
  // Dark wood columns along the bottom edge, with a brass cap each.
  let tx = 0;
  while (tx < w) {
    const tw = 40 + rand() * 60;
    const th = 40 + rand() * 90;
    ctx.fillStyle = '#120a03';
    ctx.fillRect(tx, h - th, tw, th);
    ctx.fillStyle = '#d4af37';
    ctx.fillRect(tx, h - th, tw, 5);
    tx += tw + 6;
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

// A brass medallion for the upper-left hall: concentric gold rings on a
// warm glow, like a chandelier rose. Painted once, used as a sprite.
function makePlanetTexture() {
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d');
  const cx = s / 2;
  const cy = s / 2;
  const halo = ctx.createRadialGradient(cx, cy, 40, cx, cy, 120);
  halo.addColorStop(0, 'rgba(255, 200, 90, 0.4)');
  halo.addColorStop(1, 'rgba(255, 200, 90, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, s, s);
  // Concentric brass rings.
  for (const [r, wdt, color] of [
    [62, 10, 'rgba(212, 175, 55, 0.9)'],
    [48, 4, 'rgba(255, 213, 79, 0.8)'],
    [34, 6, 'rgba(176, 138, 30, 0.9)'],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = wdt;
    ctx.stroke();
  }
  // Warm centre disc with a jewel dot.
  const disc = ctx.createRadialGradient(cx - 8, cy - 8, 2, cx, cy, 30);
  disc.addColorStop(0, '#ffe9a8');
  disc.addColorStop(1, '#b8860b');
  ctx.beginPath();
  ctx.arc(cx, cy, 28, 0, Math.PI * 2);
  ctx.fillStyle = disc;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, 8, 0, Math.PI * 2);
  ctx.fillStyle = '#b03a2e';
  ctx.fill();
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
  if (!THREE) throw new Error('Mahogany Royale: THREE failed to load from vendor/three.min.js');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(800, 1048, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x120801);

  const camera = new THREE.PerspectiveCamera(46, 800 / 1048, 1, 6000);
  camera.position.set(0, 640, 860);
  camera.lookAt(0, 0, 120);

  // ---------------------------------------------------------- lights
  // Warm and soft: the hall is a dark luxurious room, so the key light
  // stays modest and the brass and gold do the glowing. The ball is
  // bright chrome-gold with its own emissive, so it still reads clearly
  // against the dark wood.
  scene.add(new THREE.AmbientLight(0x8a6d3f, 0.42));
  const key = new THREE.DirectionalLight(0xfff2d8, 0.75);
  key.position.set(300, 900, 700);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); // HD shadows: crisp edges under the close camera
  key.shadow.camera.left = -420;
  key.shadow.camera.right = 420;
  key.shadow.camera.top = 640;
  key.shadow.camera.bottom = -640;
  key.shadow.camera.far = 2600;
  key.shadow.bias = -0.0006;
  scene.add(key);
  const redLight = new THREE.PointLight(0xffb020, 0.4, 1100);
  redLight.position.set(-220, 200, -260);
  scene.add(redLight);
  const goldLight = new THREE.PointLight(GOLD, 0.4, 1100);
  goldLight.position.set(220, 200, 280);
  scene.add(goldLight);
  // A soft fill light from the camera's side: with no environment map a
  // bare metal ball would reflect only darkness, so this keeps the chrome
  // ball bright from the player's viewpoint.
  const fillLight = new THREE.PointLight(0xffffff, 0.35, 2600);
  fillLight.position.set(0, 480, 760);
  scene.add(fillLight);

  // ---------------------------------------------------------- backdrop
  // A living warm hall behind the table — gradient hall plane with
  // lamplight clouds, a brass medallion in the upper left, three
  // twinkling gold-dust layers, a row of distant columns, two sweeping
  // hall light beams and an occasional ember. The grand hall the table
  // stands in, so the frame around the table is never empty dark.
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(5200, 3400),
    new THREE.MeshBasicMaterial({ map: makeSkyTexture(), depthWrite: false }),
  );
  sky.position.set(0, 700, -1750);
  scene.add(sky);

  const planet = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: makePlanetTexture(), transparent: true, opacity: 0.95, depthWrite: false }),
  );
  planet.scale.set(380, 380, 1);
  // Low in the upper-left hall, inside the camera's visible band: the
  // camera looks down steeply, so a high medallion would sit above the
  // frame and never be seen.
  planet.position.set(-680, -100, -1600);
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
    [1, 0.85, 0.6],
    [1, 1, 1],
    [1, 0.75, 0.5],
    [0.9, 0.8, 0.6],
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
    new THREE.SpriteMaterial({ map: makeGlowTexture(), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  dusk.scale.set(1900, 1200, 1);
  dusk.position.set(0, 260, -1400);
  scene.add(dusk);

  // Distant columns: dark wood slabs with warm windows and a brass cap.
  // Windows use the seeded RNG, so the hall is the same every run.
  function distantTower(x, y, z, wdt, hgt, dep) {
    const group = new THREE.Group();
    const tower = new THREE.Mesh(
      new THREE.BoxGeometry(wdt, hgt, dep),
      new THREE.MeshStandardMaterial({ color: 0x1a0f06, roughness: 0.9, metalness: 0.1, emissive: 0x1a0f06, emissiveIntensity: 0.3 }),
    );
    group.add(tower);
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(6, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffb020 }),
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

  // Hall light beams: two warm searchlights sweeping the hall from
  // below, gold and burgundy. Pivot at the base so they sweep.
  const beamTex = makeBeamTexture();
  function signalBeam(color, x, z, phase, baseRot) {
    const geo = new THREE.PlaneGeometry(90, 1200);
    geo.translate(0, 600, 0);
    const mat = new THREE.MeshBasicMaterial({ map: beamTex, color, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    // Base below the table's far edge, so the beam rises out of the
    // hall behind the table and into the visible band.
    mesh.position.set(x, -500, z);
    scene.add(mesh);
    return { mesh, phase, base: baseRot };
  }
  const beams = [
    signalBeam(0xffb020, -520, -1200, 0, -0.25),
    signalBeam(0xff9a3d, 540, -1250, 2.4, 0.25),
  ];

  // One ember at a time: a streak crossing the hall every ~13 s, its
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
    new THREE.MeshStandardMaterial({ color: 0x1a0d03, metalness: 0.35, roughness: 0.5 }),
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
    color: 0x241505,
    roughness: 0.4,
    metalness: 0.5,
    emissive: 0x4a2f08,
    emissiveIntensity: 0.3,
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
  addWall(8, 140, 8, 940, 3, 7, railTopMat).position.y = 19.5;
  addWall(552, 140, 552, 1028, 3, 7, railTopMat).position.y = 19.5;

  // The drain is the cellar: a dark walnut grate with a brass rim, a
  // thin inner brass ring and three orbiting gold sparks — a designed
  // cellar mouth under the flippers, never a black void.
  const pitGroup = new THREE.Group();
  pitGroup.position.set(WX(280), 1.5, WZ(1052));
  const pitDisc = new THREE.Mesh(
    new THREE.CircleGeometry(36, 40),
    new THREE.MeshBasicMaterial({ color: 0x140a04 }),
  );
  pitDisc.rotation.x = -Math.PI / 2;
  pitGroup.add(pitDisc);
  const pitRing = new THREE.Mesh(
    new THREE.TorusGeometry(36, 3.5, 8, 48),
    new THREE.MeshStandardMaterial({ color: 0x8a6d1f, emissive: GOLD, emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.6 }),
  );
  pitRing.rotation.x = -Math.PI / 2;
  pitRing.position.y = 1;
  pitGroup.add(pitRing);
  const pitInner = new THREE.Mesh(
    new THREE.TorusGeometry(24, 1.5, 8, 40),
    new THREE.MeshStandardMaterial({ color: 0xd4af37, emissive: GOLD, emissiveIntensity: 0.5, roughness: 0.3, metalness: 0.7 }),
  );
  pitInner.rotation.x = -Math.PI / 2;
  pitInner.position.y = 1;
  pitGroup.add(pitInner);
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd54f });
  const sparks = [];
  for (let i = 0; i < 3; i++) {
    const spark = new THREE.Mesh(new THREE.SphereGeometry(3.2, 8, 8), sparkMat);
    const a = (i / 3) * Math.PI * 2;
    spark.position.set(Math.cos(a) * 36, 2, Math.sin(a) * 36);
    pitGroup.add(spark);
    sparks.push(spark);
  }
  table.add(pitGroup);

  // ---------------------------------------------------------- features
  const featureGroup = new THREE.Group();
  table.add(featureGroup);

  // Jewel bumpers: shaded spheres with a flat ring and a brass band, one
  // per royal in the config — five now, filling the upper flanks. The
  // letter above each reads its place in R-O-Y-A-L.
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
      new THREE.MeshStandardMaterial({ color: 0x241505, emissive: bumperColor, emissiveIntensity: 0.5, roughness: 0.5 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 4;
    group.add(ring);
    // The band: a brass strap across the sphere's face, so it reads as a
    // jewel set in brass, not a ball.
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(def.r * 1.15, 7, 10),
      new THREE.MeshStandardMaterial({ color: 0x8a6d1f, roughness: 0.25, metalness: 0.7, emissive: 0x6b4a12, emissiveIntensity: 0.4 }),
    );
    visor.position.set(0, def.r * 0.62, def.r * 0.5);
    visor.rotation.x = -0.5;
    group.add(visor);
    const label = makeLabel(def.letter, { size: 44, color: '#ffd54f', glow: '#ffb020' });
    label.position.set(0, 18, 0);
    group.add(label);
    featureGroup.add(group);
    bumperMeshes.push({ group, mat, ringMat: ring.material });
  }

  // The Grand Wheel: a great brass disc at the middle of the table, the
  // hall's centerpiece. A thick brass wheel with spokes, a burgundy hub
  // and a gold rim, turning slowly. Each hit lights one of its three
  // core lamps; all three lit is the MEGA BURST.
  const mechaGroup = new THREE.Group();
  mechaGroup.position.set(WX(MECHA.x), 0, WZ(MECHA.y));
  const mechaBody = new THREE.Group();
  mechaGroup.add(mechaBody);
  const mechaGoldMat = new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    roughness: 0.3,
    metalness: 0.7,
    emissive: 0xffb020,
    emissiveIntensity: 0.55,
  });
  const mechaRedMat = new THREE.MeshStandardMaterial({
    color: 0x4a2f08,
    roughness: 0.35,
    metalness: 0.5,
    emissive: 0xffb020,
    emissiveIntensity: 0.35,
  });
  const mechaBlueMat = new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    roughness: 0.3,
    metalness: 0.7,
    emissive: 0xffb020,
    emissiveIntensity: 0.55,
  });
  // The wheel itself: a flat brass disc lying on the playfield.
  const wheelDisc = new THREE.Mesh(new THREE.CylinderGeometry(MECHA.r, MECHA.r, 10, 40), mechaGoldMat);
  wheelDisc.position.y = 5;
  wheelDisc.castShadow = true;
  mechaBody.add(wheelDisc);
  // Spokes: six brass bars across the disc face.
  for (let i = 0; i < 6; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(MECHA.r * 1.7, 3, 7), mechaRedMat);
    spoke.position.y = 11;
    spoke.rotation.y = (i / 6) * Math.PI;
    mechaBody.add(spoke);
  }
  // Burgundy hub and a gold axle cap.
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 16, 20), mechaRedMat);
  wheelHub.position.y = 8;
  wheelHub.castShadow = true;
  mechaBody.add(wheelHub);
  const wheelCap = new THREE.Mesh(new THREE.SphereGeometry(6, 12, 10), mechaBlueMat);
  wheelCap.position.y = 18;
  mechaBody.add(wheelCap);
  // Gold rim ring around the wheel.
  const wheelRim = new THREE.Mesh(
    new THREE.TorusGeometry(MECHA.r + 3, 3, 8, 48),
    new THREE.MeshStandardMaterial({ color: 0x8a6d1f, emissive: GOLD, emissiveIntensity: 0.7, roughness: 0.3, metalness: 0.6 }),
  );
  wheelRim.rotation.x = -Math.PI / 2;
  wheelRim.position.y = 6;
  mechaBody.add(wheelRim);
  const mechaHalo = new THREE.Mesh(
    new THREE.SphereGeometry(MECHA.r * 1.35, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.12, depthWrite: false }),
  );
  mechaHalo.position.y = MECHA.r;
  mechaGroup.add(mechaHalo);
  // Three core lamps: each wheel hit lights one; all three lit is the
  // MEGA BURST. They sit on the dais so the progress reads at a look.
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x241a10, emissive: 0xffb020, emissiveIntensity: 0.12, roughness: 0.4 });
  const mechaLamps = [];
  for (let i = 0; i < 3; i++) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(5, 10, 8), lampMat.clone());
    const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
    lamp.position.set(Math.cos(a) * 56, MECHA.r, Math.sin(a) * 56);
    mechaGroup.add(lamp);
    mechaLamps.push(lamp);
  }
  // Two brass orbs circle the wheel — visual only, the wheel is the bumper.
  const droneMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.3, metalness: 0.7, emissive: 0xffb020, emissiveIntensity: 0.5 });
  const drones = [];
  for (let i = 0; i < 2; i++) {
    const drone = new THREE.Mesh(new THREE.SphereGeometry(7, 12, 10), droneMat);
    drone.castShadow = true;
    mechaGroup.add(drone);
    drones.push({ mesh: drone, radius: 78, speed: 0.9 - i * 0.3, phase: i * Math.PI, tilt: -0.4 });
  }
  const mechaLabel = makeLabel('GRAND WHEEL 150', { size: 30, color: '#ffe9a8', glow: '#ffb020' });
  // Above the wheel, not below it: the gilt lane row runs below the wheel
  // now, and a label there would sit on top of the G-I-L-T rings.
  mechaLabel.position.set(0, 8, -66);
  mechaGroup.add(mechaLabel);
  featureGroup.add(mechaGroup);

  // Star lanes: glowing gold rings on the table that light up when hit.
  const laneMeshes = [];
  for (let i = 0; i < STAR_LANES.length; i++) {
    const def = STAR_LANES[i];
    const group = new THREE.Group();
    group.position.set(WX(def.x), 0, WZ(def.y));
    const mat = new THREE.MeshStandardMaterial({
      color: 0x241505,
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

  // Gilt lanes: four gold rings across the mid-table spelling G-I-L-T.
  // They light up one by one; all four lit is the GILT BONUS.
  const giltLaneMeshes = [];
  for (let i = 0; i < GILT_LANES.length; i++) {
    const def = GILT_LANES[i];
    const group = new THREE.Group();
    group.position.set(WX(def.x), 0, WZ(def.y));
    const mat = new THREE.MeshStandardMaterial({
      color: 0x241505,
      emissive: GOLD,
      emissiveIntensity: 0.15,
      roughness: 0.5,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(13, 3, 8, 32), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 3;
    group.add(ring);
    const label = makeLabel(def.letter, { size: 40, color: '#ffffff', glow: '#ffb020' });
    label.position.y = 15;
    group.add(label);
    featureGroup.add(group);
    giltLaneMeshes.push({ group, mat, label });
  }

  // The spinner: a bar on a post the ball spins through on its way down
  // the middle. It turns freely and never blocks the ball.
  const spinnerGroup = new THREE.Group();
  spinnerGroup.position.set(WX(SPINNER.x), 0, WZ(SPINNER.y));
  const spinnerPost = new THREE.Mesh(
    new THREE.CylinderGeometry(5, 7, 20, 10),
    new THREE.MeshStandardMaterial({ color: 0x241505, roughness: 0.4, metalness: 0.5, emissive: GOLD, emissiveIntensity: 0.4 }),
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

  // The lower spinner: a second brass bar between the slings, same rules.
  const spinner2Group = new THREE.Group();
  spinner2Group.position.set(WX(SPINNER2.x), 0, WZ(SPINNER2.y));
  const spinner2Post = new THREE.Mesh(
    new THREE.CylinderGeometry(5, 7, 20, 10),
    new THREE.MeshStandardMaterial({ color: 0x241a10, roughness: 0.4, metalness: 0.5, emissive: GOLD, emissiveIntensity: 0.4 }),
  );
  spinner2Post.position.y = 10;
  spinner2Group.add(spinner2Post);
  const spinner2Mat = new THREE.MeshStandardMaterial({
    color: 0xffe9a8,
    roughness: 0.25,
    metalness: 0.6,
    emissive: GOLD,
    emissiveIntensity: 0.7,
  });
  const spinner2Bar = new THREE.Mesh(new THREE.BoxGeometry(56, 7, 10), spinner2Mat);
  spinner2Bar.position.y = 22;
  spinner2Bar.castShadow = true;
  spinner2Group.add(spinner2Bar);
  featureGroup.add(spinner2Group);

  // Gilt targets: brass slabs with a burgundy eye. They fall flat when
  // hit, then rise again to arm the next jackpot.
  const targetMeshes = [];
  for (let i = 0; i < GRUNT_TARGETS.length; i++) {
    const def = GRUNT_TARGETS[i];
    const group = new THREE.Group();
    group.position.set(WX(def.x), 0, WZ(def.y));
    const mat = new THREE.MeshStandardMaterial({
      color: 0x6b4a12,
      roughness: 0.3,
      metalness: 0.6,
      emissive: GOLD,
      emissiveIntensity: 0.45,
    });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(26, 34, 8), mat);
    slab.position.y = 17;
    slab.castShadow = true;
    group.add(slab);
    const eye = new THREE.Mesh(
      new THREE.BoxGeometry(16, 4, 2),
      new THREE.MeshBasicMaterial({ color: 0xffb020 }),
    );
    eye.position.set(0, 22, 5);
    group.add(eye);
    const label = makeLabel('G', { size: 40, color: '#ffe9a8', glow: '#ffb020' });
    label.position.y = 44;
    group.add(label);
    featureGroup.add(group);
    targetMeshes.push({ group, mat, label, angle: 0 });
  }

  // Gilt targets on the right wall: standalone, worth 250 each. They
  // fall flat when hit and rise again after a beat.
  const sideTargetMeshes = [];
  for (let i = 0; i < SIDE_TARGETS.length; i++) {
    const def = SIDE_TARGETS[i];
    const group = new THREE.Group();
    group.position.set(WX(def.x), 0, WZ(def.y));
    const mat = new THREE.MeshStandardMaterial({
      color: 0x6b4a12,
      roughness: 0.3,
      metalness: 0.6,
      emissive: GOLD,
      emissiveIntensity: 0.45,
    });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(24, 32, 8), mat);
    slab.position.y = 16;
    slab.castShadow = true;
    group.add(slab);
    const eye = new THREE.Mesh(
      new THREE.BoxGeometry(14, 4, 2),
      new THREE.MeshBasicMaterial({ color: 0xffb020 }),
    );
    eye.position.set(0, 21, 5);
    group.add(eye);
    const label = makeLabel('G', { size: 36, color: '#ffebee', glow: '#ffb020' });
    label.position.y = 42;
    group.add(label);
    featureGroup.add(group);
    sideTargetMeshes.push({ group, mat, label, angle: 0 });
  }

  // The Royal Bank: three gilt drop targets in a row across the
  // mid-table, between the low brass bumpers. They fall flat when hit
  // and rise again; all three down is the ROYAL BANK bonus.
  const royalBankMeshes = [];
  for (let i = 0; i < ROYAL_BANK.length; i++) {
    const def = ROYAL_BANK[i];
    const group = new THREE.Group();
    group.position.set(WX(def.x), 0, WZ(def.y));
    const mat = new THREE.MeshStandardMaterial({
      color: 0x6b4a12,
      roughness: 0.3,
      metalness: 0.6,
      emissive: GOLD,
      emissiveIntensity: 0.45,
    });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(24, 32, 8), mat);
    slab.position.y = 16;
    slab.castShadow = true;
    group.add(slab);
    const eye = new THREE.Mesh(
      new THREE.BoxGeometry(14, 4, 2),
      new THREE.MeshBasicMaterial({ color: 0xffb020 }),
    );
    eye.position.set(0, 21, 5);
    group.add(eye);
    // No letter label: the bank sits between the gilt row and the
    // spinner, and a label there would collide with both in the still.
    // The brass slab and red eye read as a target on their own.
    featureGroup.add(group);
    royalBankMeshes.push({ group, mat, angle: 0 });
  }

  // Slingshots: wood plates with brass edges, built from the same
  // segments the physics bounces off. Both gold, one language.
  const slingMeshes = [];
  const slingDefs = [
    [
      [96, 880],
      [168, 906],
      [96, 946],
    ],
    [
      [464, 880],
      [392, 906],
      [464, 946],
    ],
  ];
  const slingColors = [GOLD, GOLD];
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
      color: 0x4a2a12,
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

  // The Grand Ramp: two glowing rails arcing up from the mouth over the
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
    color: 0x6b4a12,
    roughness: 0.3,
    metalness: 0.5,
    emissive: GOLD,
    emissiveIntensity: 0.6,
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
    color: 0x2a1c05,
    roughness: 0.3,
    metalness: 0.3,
    emissive: GOLD,
    emissiveIntensity: 1.0,
  });
  const portal = new THREE.Mesh(new THREE.TorusGeometry(MECHA_RAMP.mouth.r, 3.5, 8, 40), portalMat);
  portal.rotation.x = -Math.PI / 2;
  portal.position.set(WX(MECHA_RAMP.mouth.x), 4, WZ(MECHA_RAMP.mouth.y));
  rampGroup.add(portal);
  const rampLabel = makeLabel('GRAND RAMP', { size: 30, color: '#ffe9a8', glow: '#ffb020' });
  rampLabel.position.set(WX(440), 95, WZ(320));
  rampGroup.add(rampLabel);

  // The Royal Ramp: a second ramp on the upper left, a mirror of the
  // grand ramp in gold, with its own pulsing portal.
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
  const rangerLabel = makeLabel('ROYAL RAMP', { size: 30, color: '#ffe9a8', glow: '#ffb020' });
  rangerLabel.position.set(WX(80), 95, WZ(260));
  rampGroup.add(rangerLabel);

  // Brass bumpers: a second, lower pair — polished brass domes with no
  // letter, pure points. They flash gold when hit.
  const brassMeshes = [];
  for (let i = 0; i < BRASS_BUMPERS.length; i++) {
    const def = BRASS_BUMPERS[i];
    const group = new THREE.Group();
    group.position.set(WX(def.x), 0, WZ(def.y));
    const mat = new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      roughness: 0.25,
      metalness: 0.7,
      emissive: GOLD,
      emissiveIntensity: 0.25,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(def.r, 24, 18), mat);
    dome.position.y = def.r;
    dome.castShadow = true;
    group.add(dome);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(def.r + 4, 2.5, 8, 40),
      new THREE.MeshStandardMaterial({ color: 0x241a10, emissive: GOLD, emissiveIntensity: 0.5, roughness: 0.5 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 4;
    group.add(ring);
    featureGroup.add(group);
    brassMeshes.push({ group, mat });
  }

  // Rollover lanes: gold rings low on the table that light up when hit.
  const rollLaneMeshes = [];
  for (let i = 0; i < LANES.length; i++) {
    const def = LANES[i];
    const group = new THREE.Group();
    group.position.set(WX(def.x), 0, WZ(def.y));
    const mat = new THREE.MeshStandardMaterial({
      color: 0x241a10,
      emissive: GOLD,
      emissiveIntensity: 0.15,
      roughness: 0.5,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(15, 3.5, 8, 32), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 3;
    group.add(ring);
    const label = makeLabel('◆', { size: 40, color: '#ffffff', glow: '#ffb020' });
    label.position.y = 16;
    group.add(label);
    featureGroup.add(group);
    rollLaneMeshes.push({ group, mat, label });
  }

  // Floating debris beside the table: dark walnut lumps drifting in the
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
      new THREE.MeshStandardMaterial({ color: 0x4a2f16, roughness: 0.95, metalness: 0.3, flatShading: true }),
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
  plungerGroup.position.set(WX(532), 0, WZ(1005));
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
  const ballGeo = new THREE.SphereGeometry(14, 24, 18);
  // Chrome, but not a mirror: a near-mirror ball with no environment map
  // would reflect only the dark room and read as a black marble.
  const ballMat = new THREE.MeshStandardMaterial({ color: 0xfff6c8, metalness: 0.65, roughness: 0.18, emissive: 0x9a7b00, emissiveIntensity: 1.0 });
  const trailMat = new THREE.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0.3, depthWrite: false });
  // A soft gold halo around the ball, so it never hides in the wood:
  // one radial-gradient sprite, additive, riding on the ball mesh.
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 64;
  glowCanvas.height = 64;
  const glowCtx = glowCanvas.getContext('2d');
  const glowGrad = glowCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glowGrad.addColorStop(0, 'rgba(255, 213, 79, 0.55)');
  glowGrad.addColorStop(0.5, 'rgba(255, 176, 32, 0.18)');
  glowGrad.addColorStop(1, 'rgba(255, 176, 32, 0)');
  glowCtx.fillStyle = glowGrad;
  glowCtx.fillRect(0, 0, 64, 64);
  const glowTex = new THREE.CanvasTexture(glowCanvas);
  const ballMeshes = new Map(); // ball object -> { mesh, trail: [meshes], hist: [] }

  function getBallVisual(ball) {
    let visual = ballMeshes.get(ball);
    if (!visual) {
      const mesh = new THREE.Mesh(ballGeo, ballMat);
      mesh.castShadow = true;
      // A dark seam dot on the ball's face: the ball's spin is only
      // visible because something on it turns.
      const seam = new THREE.Mesh(
        new THREE.SphereGeometry(4, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0x4a2a12 }),
      );
      seam.position.set(0, 0, 10.5);
      mesh.add(seam);
      // The halo rides the ball: a soft gold glow that keeps it readable
      // against the dark wood from any distance.
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false }));
      halo.scale.set(64, 64, 1);
      mesh.add(halo);
      table.add(mesh);
      const trail = [];
      for (let i = 0; i < 5; i++) {
        const ghost = new THREE.Mesh(new THREE.SphereGeometry(8 - i, 10, 8), trailMat.clone());
        ghost.material.opacity = 0.3 - i * 0.05;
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

  // ---------------------------------------------------------- hit sparks
  // Gold spark bursts on every hard hit, and one light that jumps to
  // the latest hit and fades: the table answers every touch with light,
  // not just a number. One THREE.Points pool, 240 sparks, additive
  // blending so a dead spark (black) is invisible. Frozen under
  // reduced motion — the flashes below still play.
  const SPARK_MAX = 240;
  const sparkPos = new Float32Array(SPARK_MAX * 3);
  const sparkCol = new Float32Array(SPARK_MAX * 3);
  const sparkBase = new Float32Array(SPARK_MAX * 3);
  const sparkVel = new Float32Array(SPARK_MAX * 3);
  const sparkLife = new Float32Array(SPARK_MAX);
  let sparkCursor = 0;
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkCol, 3));
  const sparkPointsMat = new THREE.PointsMaterial({
    size: 7,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparkPoints = new THREE.Points(sparkGeo, sparkPointsMat);
  sparkPoints.frustumCulled = false;
  table.add(sparkPoints);
  // The hit light: a warm point light that jumps to the newest hit and
  // decays over half a second, so the wood around a bumper flashes.
  const hitLight = new THREE.PointLight(0xffb020, 0, 700);
  hitLight.position.set(0, 160, 0);
  scene.add(hitLight);
  let hitGlow = 0;
  function spawnSparks(x, y, count, hex) {
    if (REDUCED) return;
    const r = ((hex >> 16) & 255) / 255;
    const g = ((hex >> 8) & 255) / 255;
    const b = (hex & 255) / 255;
    const wx = WX(x);
    const wz = WZ(y);
    for (let i = 0; i < count; i++) {
      const n = sparkCursor;
      sparkCursor = (sparkCursor + 1) % SPARK_MAX;
      sparkPos[n * 3] = wx;
      sparkPos[n * 3 + 1] = 30;
      sparkPos[n * 3 + 2] = wz;
      const a = Math.random() * Math.PI * 2;
      const sp = 120 + Math.random() * 260;
      sparkVel[n * 3] = Math.cos(a) * sp;
      sparkVel[n * 3 + 1] = 80 + Math.random() * 240;
      sparkVel[n * 3 + 2] = Math.sin(a) * sp;
      sparkLife[n] = 0.45 + Math.random() * 0.35;
      sparkBase[n * 3] = r;
      sparkBase[n * 3 + 1] = g;
      sparkBase[n * 3 + 2] = b;
      sparkCol[n * 3] = r;
      sparkCol[n * 3 + 1] = g;
      sparkCol[n * 3 + 2] = b;
    }
    hitLight.position.set(wx, 160, wz);
    hitGlow = 1;
  }
  function stepSparks(dt) {
    let any = false;
    for (let n = 0; n < SPARK_MAX; n++) {
      if (sparkLife[n] <= 0) continue;
      any = true;
      sparkLife[n] -= dt;
      sparkVel[n * 3 + 1] -= 420 * dt;
      sparkPos[n * 3] += sparkVel[n * 3] * dt;
      sparkPos[n * 3 + 1] = Math.max(4, sparkPos[n * 3 + 1] + sparkVel[n * 3 + 1] * dt);
      sparkPos[n * 3 + 2] += sparkVel[n * 3 + 2] * dt;
      const f = Math.max(0, Math.min(1, sparkLife[n] / 0.8));
      sparkCol[n * 3] = sparkBase[n * 3] * f;
      sparkCol[n * 3 + 1] = sparkBase[n * 3 + 1] * f;
      sparkCol[n * 3 + 2] = sparkBase[n * 3 + 2] * f;
    }
    if (any) {
      sparkGeo.attributes.position.needsUpdate = true;
      sparkGeo.attributes.color.needsUpdate = true;
    }
    hitGlow = Math.max(0, hitGlow - dt * 2.2);
    hitLight.intensity = REDUCED ? 0 : hitGlow * 2.4;
  }
  // Rising edges: a flash that just popped to 1 is a fresh hit. Kept
  // per feature so one hit bursts once, however many frames it spans.
  const prevFlash = {};
  function burstOnEdge(key, flash, x, y, count, hex) {
    const was = prevFlash[key] || 0;
    prevFlash[key] = flash;
    if (flash > 0.9 && was <= 0.9) spawnSparks(x, y, count, hex);
  }

  // ---------------------------------------------------------- DOM panels
  const $ = (id) => document.getElementById(id);
  const hud = {
    score: $('hud-score'),
    high: $('hud-high'),
    tobeatWrap: $('hud-tobeat'),
    timeWrap: $('hud-time-wrap'),
    time: $('hud-time'),
    mult: $('hud-mult'),
    combo: $('hud-combo'),
    comboFill: $('hud-combo-fill'),
    skillMeter: $('skill-meter'),
    skillFill: $('skill-fill'),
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
    statusRoyale: $('hud-status-royale'),
    statusGala: $('hud-status-gala'),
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
    modeCurrent: $('mode-current'),
    modeBtn: $('mode-toggle'),
    modeDesc: $('mode-desc'),
    titleBoardRows: $('title-board-rows'),
    overlayGameOver: $('overlay-gameover'),
    goBig: $('go-big'),
    goScore: $('go-score'),
    goNote: $('go-note'),
    goMode: $('go-mode'),
    goBoardRows: $('go-board-rows'),
    goForm: $('go-form'),
    goInitials: $('go-initials'),
    buyBtn: $('buy-ball'),
    buyNote: $('buy-ball-note'),
    overlayPaused: $('overlay-paused'),
    pausedScore: $('paused-score'),
    pausedMode: $('paused-mode'),
  };
  const lastHud = {};
  let lastBoardVersion = -1;
  let formWasVisible = false;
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
    // While a big banner is up it owns the middle of the table: score
    // popups rising through the same band would collide with its text
    // (the old MEGA BURST garble), so they wait the banner out.
    if (G.banner && G.bannerUntil > G.now) {
      for (const [, div] of floatDivs) {
        div.remove();
        floatPool.push(div);
      }
      floatDivs.clear();
      return;
    }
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
      const sx = (projV.x * 0.5 + 0.5) * 800;
      const sy = (-projV.y * 0.5 + 0.5) * 1048;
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

    // The cellar's sparks orbit, the portals breathe (frozen under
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

    // Jewel bumpers flash and swell when hit: the glow eases out, the
    // swell is a spring so the hit pops and settles with a slight
    // overshoot. A lit royal burns brighter than an unlit one. On the
    // title screen the royals chase around the cluster in turn — the
    // attract lights, so the title is alive before a ball is served.
    for (let i = 0; i < RANGER_BUMPERS.length; i++) {
      const b = G.features.bumpers[i];
      const visual = bumperMeshes[i];
      if (G.state === 'title' && !REDUCED) {
        const chase = Math.max(0, Math.sin(G.now * 2.4 - i * 1.15));
        visual.mat.emissiveIntensity = 0.25 + chase * 1.8;
        const s = 1 + chase * 0.05;
        visual.group.scale.set(s, s, s);
      } else {
        visual.mat.emissiveIntensity = (b.lit ? 0.9 : 0.25) + easeOutQuad(b.flash) * 2.2;
        const s = 1 + springStep(bumperSprings[i], b.flash * 0.12, dt);
        visual.group.scale.set(s, s, s);
      }
    }
    // The Grand Wheel: the wheel turns slowly, the brass orbs circle, and
    // each hit lights one core lamp until the MEGA BURST.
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
      if (G.state === 'title' && !REDUCED) {
        // Title attract: the wheel lamps chase with the bumpers.
        const chase = Math.max(0, Math.sin(G.now * 2.4 - i * 2.1));
        lamp.material.emissiveIntensity = 0.12 + chase * 2;
        lamp.material.color.set(chase > 0.5 ? 0xffb020 : 0x241a3d);
      } else {
        lamp.material.emissiveIntensity = lit ? 2.2 : 0.12;
        lamp.material.color.set(lit ? 0xffb020 : 0x241a3d);
      }
    });
    // The ranger portal breathes with its own flash.
    const rangerPulse = 1 + (REDUCED ? 0 : Math.sin(G.now * 3 + 1.5) * 0.04) + G.features.rangerRampFlash * 0.16;
    rangerPortal.scale.set(rangerPulse, rangerPulse, 1);
    rangerPortalMat.emissiveIntensity = 0.8 + G.features.rangerRampFlash * 2;
    rangerMat.emissiveIntensity = 0.7 + G.features.rangerRampFlash * 1.6;
    // The spinner bars spin to their angles, easing toward them.
    spinnerBar.rotation.y += (G.features.spinner.angle - spinnerBar.rotation.y) * Math.min(1, dt * 10);
    spinnerMat.emissiveIntensity = 0.7 + G.features.spinner.flash * 2;
    spinner2Bar.rotation.y += (G.features.spinner2.angle - spinner2Bar.rotation.y) * Math.min(1, dt * 10);
    spinner2Mat.emissiveIntensity = 0.7 + G.features.spinner2.flash * 2;
    // The wheel itself turns, slowly, always.
    if (!REDUCED) mechaBody.rotation.y += dt * 0.25;
    // Brass bumpers flash gold when hit.
    for (let i = 0; i < BRASS_BUMPERS.length; i++) {
      const b = G.features.brass[i];
      const visual = brassMeshes[i];
      visual.mat.emissiveIntensity = 0.25 + easeOutQuad(b.flash) * 2.2;
      visual.group.scale.set(1 + b.flash * 0.08, 1 + b.flash * 0.08, 1 + b.flash * 0.08);
    }
    // Rollover lanes light up.
    for (let i = 0; i < LANES.length; i++) {
      const lane = G.features.lanes[i];
      const visual = rollLaneMeshes[i];
      visual.mat.emissiveIntensity = lane.lit ? 1.8 : lane.flash > 0 ? 1.2 : 0.15;
      visual.label.material.color.set(lane.lit ? 0xffffff : 0xb8a8c8);
    }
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
    // Gilt lanes light up.
    for (let i = 0; i < GILT_LANES.length; i++) {
      const lane = G.features.giltLanes[i];
      const visual = giltLaneMeshes[i];
      visual.mat.emissiveIntensity = lane.lit ? 1.8 : lane.flash > 0 ? 1.2 : 0.15;
      visual.label.material.color.set(lane.lit ? 0xffffff : 0xb8a8c8);
    }
    // Royal bank targets fall flat when hit, then rise again.
    for (let i = 0; i < ROYAL_BANK.length; i++) {
      const t = G.features.royalBank[i];
      const visual = royalBankMeshes[i];
      const targetAngle = t.down ? -1.35 : 0;
      visual.angle += (targetAngle - visual.angle) * Math.min(1, dt * 14);
      visual.group.rotation.x = visual.angle;
      visual.mat.emissiveIntensity = 0.45 + t.flash * 1.8;
    }
    // Gilt targets fall flat when hit, then rise again.
    for (let i = 0; i < 3; i++) {
      const t = G.features.targets[i];
      const visual = targetMeshes[i];
      const targetAngle = t.down ? -1.35 : 0;
      visual.angle += (targetAngle - visual.angle) * Math.min(1, dt * 14);
      visual.group.rotation.x = visual.angle;
      visual.label.visible = !t.down;
      visual.mat.emissiveIntensity = 0.45 + t.flash * 1.8;
    }
    for (let i = 0; i < SIDE_TARGETS.length; i++) {
      const t = G.features.sideTargets[i];
      const visual = sideTargetMeshes[i];
      const targetAngle = t.down ? -1.35 : 0;
      visual.angle += (targetAngle - visual.angle) * Math.min(1, dt * 14);
      visual.group.rotation.x = visual.angle;
      visual.label.visible = !t.down;
      visual.mat.emissiveIntensity = 0.45 + t.flash * 1.8;
    }

    // Hit sparks: every fresh flash bursts once, at the feature that
    // flashed, in its own colour. The rising-edge table keeps one hit
    // from bursting on every frame it spans.
    for (let i = 0; i < RANGER_BUMPERS.length; i++) {
      const b = G.features.bumpers[i];
      burstOnEdge(`b${i}`, b.flash, RANGER_BUMPERS[i].x, RANGER_BUMPERS[i].y, 10, RANGER_BUMPERS[i].color);
    }
    for (let i = 0; i < BRASS_BUMPERS.length; i++) {
      const b = G.features.brass[i];
      burstOnEdge(`br${i}`, b.flash, BRASS_BUMPERS[i].x, BRASS_BUMPERS[i].y, 8, 0xd4af37);
    }
    burstOnEdge('mecha', G.features.mecha.flash, MECHA.x, MECHA.y, 14, 0xffb020);
    burstOnEdge('sp1', G.features.spinner.flash, SPINNER.x, SPINNER.y, 6, 0xffd54f);
    burstOnEdge('sp2', G.features.spinner2.flash, SPINNER2.x, SPINNER2.y, 6, 0xffd54f);
    for (let i = 0; i < 3; i++) {
      burstOnEdge(`t${i}`, G.features.targets[i].flash, GRUNT_TARGETS[i].x, GRUNT_TARGETS[i].y, 8, 0xffb020);
      burstOnEdge(`st${i}`, G.features.sideTargets[i].flash, SIDE_TARGETS[i].x, SIDE_TARGETS[i].y, 8, 0xffb020);
      burstOnEdge(`rb${i}`, G.features.royalBank[i].flash, ROYAL_BANK[i].x, ROYAL_BANK[i].y, 8, 0xffb020);
      burstOnEdge(`star${i}`, G.features.starLanes[i].flash, STAR_LANES[i].x, STAR_LANES[i].y, 6, 0xffd54f);
    }
    for (let i = 0; i < GILT_LANES.length; i++) {
      burstOnEdge(`gilt${i}`, G.features.giltLanes[i].flash, GILT_LANES[i].x, GILT_LANES[i].y, 6, 0xffd54f);
    }
    for (let i = 0; i < LANES.length; i++) {
      burstOnEdge(`lane${i}`, G.features.lanes[i].flash, LANES[i].x, LANES[i].y, 6, 0xffd54f);
    }
    burstOnEdge('sl0', G.features.slings[0].flash, 132, 893, 8, 0xffb020);
    burstOnEdge('sl1', G.features.slings[1].flash, 428, 893, 8, 0xffb020);
    burstOnEdge('ramp', G.features.mechaRampFlash, MECHA_RAMP.mouth.x, MECHA_RAMP.mouth.y, 12, 0xffb020);
    burstOnEdge('rangerRamp', G.features.rangerRampFlash, RANGER_RAMP.mouth.x, RANGER_RAMP.mouth.y, 12, 0xffb020);

    // Flippers follow the physics segment exactly.
    for (let i = 0; i < 2; i++) {
      const seg = flipperSegment(G.flippers[i]);
      const mesh = flipperMeshes[i];
      mesh.position.set(WX(G.flippers[i].px), 0, WZ(G.flippers[i].py));
      mesh.rotation.y = Math.atan2(-(WZ(seg.y2) - WZ(seg.y1)), WX(seg.x2) - WX(seg.x1));
    }

    // Balls: position, ramp hop, trail, cellar drain.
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
      // The ball rolls: its seam turns with the velocity, so a curving
      // ball reads as spinning, not sliding.
      visual.mesh.rotation.x -= (ball.vy * dt) / 12;
      visual.mesh.rotation.z += (ball.vx * dt) / 12;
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
    // Skill meter: live only while the ball waits in the lane — the
    // fill climbs with the charge, and the gold band is the zone.
    if (hud.skillMeter) {
      const showSkill = G.state === 'ready';
      hud.skillMeter.style.display = showSkill ? 'block' : 'none';
      if (showSkill && hud.skillFill) {
        hud.skillFill.style.height = `${(charge * 100).toFixed(1)}%`;
      }
    }

    // ---------------------------------------------------------- DOM HUD
    setText(hud.score, 'score', String(G.score).padStart(7, '0'));
    // TO BEAT never shows an unreachable number: the display caps at
    // 999,999, and a real high score is the board's top entry.
    setText(hud.high, 'high', String(Math.min(Math.max(G.score, G.highScore), 999999)).padStart(7, '0'));
    // TIME RUSH: the top bar swaps TO BEAT for the clock — big and gold,
    // turning burgundy in the last ten seconds. NORMAL keeps TO BEAT.
    const isTime = G.mode === 'time';
    if (hud.timeWrap) hud.timeWrap.style.display = isTime ? 'block' : 'none';
    if (hud.tobeatWrap) hud.tobeatWrap.style.display = isTime ? 'none' : 'block';
    setText(hud.time, 'time', formatTime(G.timeLeft));
    if (hud.time) hud.time.classList.toggle('urgent', isTime && G.timeLeft <= 10);
    setText(hud.mult, 'mult', `MULTIPLIER  ×${G.features.multiplier}`);
    const multColor = G.features.multiplier >= 3 ? '#b03a2e' : '#ffb020';
    if (hud.mult && lastHud.multColor !== multColor) {
      lastHud.multColor = multColor;
      hud.mult.style.color = multColor;
    }
    setText(hud.combo, 'combo', G.features.combo > 1 ? `COMBO  ${G.features.combo} HITS` : 'COMBO  —');
    // Combo timer: the bar drains with the window, so the player sees
    // the combo dying before it does.
    if (hud.comboFill) {
      const frac = G.features.combo > 0 ? Math.max(0, G.features.comboTimer / COMBO_WINDOW) : 0;
      hud.comboFill.style.width = `${(frac * 100).toFixed(1)}%`;
    }
    // Multiplier step-up: one quick scale pulse on the number, transform
    // only, so the step reads without moving anything else.
    if (hud.mult && lastHud.multVal !== undefined && G.features.multiplier > lastHud.multVal && !REDUCED) {
      hud.mult.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.28)' }, { transform: 'scale(1)' }],
        { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
      );
    }
    lastHud.multVal = G.features.multiplier;
    // Balls: the count runs to the bought total (3 + bought, at most 6),
    // and the dots light for balls still to serve, up to the three shown.
    const ballsInGame = BALLS_PER_GAME + (G.boughtBalls || 0);
    const ballNum = Math.max(1, Math.min(ballsInGame, ballsInGame - G.ballsLeft));
    setText(hud.ballNum, 'ballNum', `BALL  ${ballNum}  /  ${ballsInGame}`);
    hud.dots.forEach((dot, i) => dot.classList.toggle('on', i < G.ballsLeft));
    // BUY BALL button: live while a game is on, affordable, and under
    // the three-bought cap — otherwise it sits disabled, saying why.
    // In TIME RUSH it never lives: balls are free while the clock runs.
    if (hud.buyBtn) {
      const canBuy =
        !isTime &&
        (G.state === 'playing' || G.state === 'ready') &&
        !G.paused &&
        (G.boughtBalls || 0) < BUY_BALL_MAX &&
        G.score >= BUY_BALL_COST;
      if (hud.buyBtn.disabled !== !canBuy) hud.buyBtn.disabled = !canBuy;
      const buyNote = isTime
        ? 'OFF IN TIME RUSH — balls are free'
        : (G.boughtBalls || 0) >= BUY_BALL_MAX
          ? '3/3 bought — no more this game'
          : G.score < BUY_BALL_COST
            ? `${G.boughtBalls || 0}/3 bought — need ${BUY_BALL_COST.toLocaleString()} pts`
            : `${G.boughtBalls || 0}/3 bought this game`;
      setText(hud.buyNote, 'buyNote', buyNote);
    }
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
    // ROYALE letters: each chip takes its jewel's colour when lit.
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
    // Royal Mark ladder: one rung per completed order, eight to MEGA MODE.
    hud.marks.forEach((rung, i) => rung.classList.toggle('on', i < order.marks));
    setText(hud.marksText, 'marksText', order.marks >= 8 ? '8/8 — MEGA MODE!' : `${order.marks}/8 — finish orders to climb`);
    // Table status, right panel.
    const multiLeft = Math.max(0, G.features.jackpotUntil - G.now);
    const royaleLeft = Math.max(0, G.features.royaleUntil - G.now);
    const galaLeft = Math.max(0, G.features.galaUntil - G.now);
    const galaNext = Math.max(0, Math.ceil(G.features.galaNextAt - G.now));
    setText(hud.statusSave, 'statusSave', G.ballSaveUntil > G.now && G.state === 'playing' ? 'BALL SAVE — ON' : 'BALL SAVE —');
    setText(hud.statusKick, 'statusKick', G.features.kickbackArmed ? 'KICKBACK — ARMED' : 'KICKBACK —');
    setText(hud.statusMulti, 'statusMulti', multiLeft > 0 ? `MULTIBALL — ${Math.ceil(multiLeft)}s` : 'MULTIBALL —');
    setText(hud.statusRoyale, 'statusRoyale', royaleLeft > 0 ? `GRAND ROYALE — ${Math.ceil(royaleLeft)}s` : 'GRAND ROYALE —');
    setText(
      hud.statusGala,
      'statusGala',
      galaLeft > 0
        ? `GALA HOUR — ${Math.ceil(galaLeft)}s · 2×`
        : G.state === 'playing'
          ? `GALA HOUR — ${galaNext}s`
          : 'GALA HOUR —',
    );
    setText(hud.statusOrders, 'statusOrders', `ORDERS — ${order.completed}/12`);
    // Bottom bar: the live line under the table.
    const ballsTotal = G.balls.length + G.ballsLeft;
    const multiOn = G.features.jackpotUntil > G.now;
    const royaleOn = G.features.royaleUntil > G.now;
    const galaOn = galaLeft > 0;
    setText(
      hud.bottom,
      'bottom',
      royaleOn
        ? `★ GRAND ROYALE ★ · 2× POINTS · ${ballsTotal} BALLS · ORDER ${order.index + 1}/12`
        : galaOn
          ? `★ GALA HOUR ★ · 2× POINTS · ${ballsTotal} BALLS · ORDER ${order.index + 1}/12`
          : multiOn
            ? `★ GRAND MULTIBALL ★ · ${ballsTotal} BALLS · JACKPOT +5,000 · ORDER ${order.index + 1}/12`
            : `MAHOGANY ROYALE · ${ballsTotal} BALLS · JACKPOT +5,000 · ORDER ${order.index + 1}/12`,
    );
    // Multiball badge: support to the banner's lead — fades in 80ms after
    // the fanfare starts, fade only, no movement.
    if (hud.multiball) {
      hud.multiball.style.display = multiOn ? 'block' : 'none';
      if (multiOn && !lastHud.multiOn) {
        lastHud.multiOn = true;
        spawnSparks(280, 260, 24, 0xffb020);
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

    // The hall leaderboard: repainted only when the board changes
    // (first frame, and after an entry is saved), on both overlays.
    if (G.boardVersion !== lastBoardVersion) {
      lastBoardVersion = G.boardVersion;
      const rows = boardRowsHtml(G.board, G.lastEntry ? G.lastEntry.id : null);
      if (hud.titleBoardRows) hud.titleBoardRows.innerHTML = rows;
      if (hud.goBoardRows) hud.goBoardRows.innerHTML = rows;
    }
    // The mode picker on the title screen: the active mode reads big,
    // the button says what T would switch to, the line under it says
    // the rules. Repainted every frame through the text cache.
    setText(hud.modeCurrent, 'modeCurrent', isTime ? '★ TIME RUSH ★' : '★ NORMAL ★');
    if (hud.modeCurrent) hud.modeCurrent.classList.toggle('time', isTime);
    setText(hud.modeBtn, 'modeBtn', isTime ? 'SWITCH TO NORMAL · T' : 'SWITCH TO TIME RUSH · T');
    setText(
      hud.modeDesc,
      'modeDesc',
      isTime
        ? '90 seconds — balls are free, the clock ends the game'
        : '3 balls — classic game, buy extra balls with points',
    );
    // The initials form: only while a fresh score is waiting for its
    // name on the game-over screen. It takes focus once, when it
    // appears, so the player can type initials straight away.
    const formVisible = G.state === 'gameover' && !!G.pendingEntry;
    if (hud.goForm) {
      hud.goForm.style.display = formVisible ? 'flex' : 'none';
      if (formVisible && !formWasVisible && hud.goInitials) hud.goInitials.focus();
    }
    formWasVisible = formVisible;

    // Overlays.
    if (G.state !== lastState) {
      if (hud.overlayTitle) hud.overlayTitle.style.display = G.state === 'title' ? 'flex' : 'none';
      if (hud.overlayGameOver) hud.overlayGameOver.style.display = G.state === 'gameover' ? 'flex' : 'none';
      if (G.state === 'gameover') {
        setText(hud.goScore, 'goScore', `FINAL SCORE  ${G.score}`);
      }
      if (G.state === 'title') setText(hud.titleHigh, 'titleHigh', G.highScore > 0 ? `High score: ${G.highScore}` : '');
      lastState = G.state;
    }
    // The game-over note: a fresh hall leader gets its rank, otherwise
    // the high-score line. It repaints when an entry is saved, so the
    // rank shows the moment the initials land. The big text reads TIME
    // UP when the clock ended the game, GAME OVER when the balls did;
    // the mode line follows the picker, even if it is switched here.
    if (G.state === 'gameover') {
      setText(hud.goBig, 'goBig', G.endReason === 'time' ? 'TIME UP' : 'GAME OVER');
      setText(hud.goMode, 'goMode', G.mode === 'time' ? 'MODE: TIME RUSH · 90 SECONDS' : 'MODE: NORMAL · 3 BALLS');
      const note = G.lastEntry
        ? `★ NEW HALL LEADER — #${G.lastEntry.rank + 1} ★`
        : G.score >= G.highScore && G.score > 0
          ? '★ NEW HIGH SCORE ★'
          : `High score: ${G.highScore}`;
      setText(hud.goNote, 'goNote', note);
    }
    if (hud.overlayPaused) hud.overlayPaused.style.display = G.paused && (G.state === 'playing' || G.state === 'ready') ? 'flex' : 'none';
    // Paused shows where the game stands, so resuming is a choice:
    // the score, the mode, and the ball in play.
    if (G.paused && (G.state === 'playing' || G.state === 'ready')) {
      setText(hud.pausedScore, 'pausedScore', `SCORE  ${G.score.toLocaleString()}`);
      setText(hud.pausedMode, 'pausedMode', isTime ? 'TIME RUSH · 90 SECONDS' : `NORMAL · BALL ${ballNum} / ${ballsInGame}`);
    }

    stepSparks(dt);
    renderer.render(scene, camera);
  }

  function resize() {
    const w = canvas.clientWidth || 800;
    const h = canvas.clientHeight || 1048;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  return { draw, resize };
}
