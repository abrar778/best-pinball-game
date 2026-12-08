// Nebula Rush — Cosmic Pinball: 3D rendering with Three.js (vendored).
//
// One file, one job: everything the player sees, in real 3D. The table is
// a tilted playfield in perspective — a starfield playfield under neon
// rails, planet bumpers, satellite slings, a wormhole ramp arcing over the
// table and a black hole for the drain — lit by a key light with real
// shadows, with a comet trail on the ball. The physics stays 2D (the same
// table coordinates the physics uses); this file only maps those numbers
// onto the 3D scene and paints the DOM score panels beside it.
//
// Three.js r128 is vendored at game/vendor/three.min.js and loaded by a
// plain script tag in index.html, so `window.THREE` is ready before this
// module runs. No network, no other libraries.

import { TABLE_W, TABLE_H, WALLS, RAMP, FLIPPER_RADIUS } from './config.js';
import { flipperSegment } from './physics.js';

const THREE = window.THREE;

// Table coordinates (x 0..560, y 0..700, gravity pulls +y) become world
// coordinates on the playfield plane: x across, y into the distance.
const WX = (x) => x - TABLE_W / 2;
const WZ = (y) => y - TABLE_H / 2;

const NEON_CYAN = 0x22d3ee;
const NEON_PINK = 0xff2e88;
const NEON_VIOLET = 0x8b5cf6;
const STAR_WHITE = 0xf2f0ff;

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

// The playfield art: a deep-space nebula with stars, drawn once on a
// canvas and used as the table's top texture. Original art, generated at
// run time, no image files.
function makePlayfieldTexture() {
  const w = 512;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, '#0a0620');
  base.addColorStop(0.5, '#120a33');
  base.addColorStop(1, '#0a0620');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  // Nebula clouds: soft radial blobs in violet, pink and cyan.
  const clouds = [
    [140, 130, 190, 'rgba(139, 92, 246, 0.20)'],
    [380, 220, 160, 'rgba(255, 46, 136, 0.13)'],
    [250, 420, 210, 'rgba(34, 211, 238, 0.12)'],
    [90, 520, 150, 'rgba(139, 92, 246, 0.16)'],
    [420, 540, 140, 'rgba(255, 46, 136, 0.10)'],
  ];
  for (const [cx, cy, r, color] of clouds) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  // Stars: hundreds of dots, a few bright ones with a cross flare.
  let seed = 1234567;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 420; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = rand() * 1.6 + 0.4;
    const a = 0.35 + rand() * 0.65;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,255,255,${a})`;
    ctx.fill();
  }
  for (let i = 0; i < 14; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 2 + rand() * 1.6;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.3, 'rgba(180,220,255,0.5)');
    g.addColorStop(1, 'rgba(180,220,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * 4, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}

// A soft round glow, used for the nebula backdrop behind the table.
function makeGlowTexture() {
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(139, 92, 246, 0.55)');
  g.addColorStop(0.45, 'rgba(255, 46, 136, 0.18)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(canvas);
}

// ------------------------------------------------------------------ renderer

export function createRenderer(canvas) {
  if (!THREE) throw new Error('Nebula Rush: THREE failed to load from vendor/three.min.js');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(680, 720, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04010d);

  const camera = new THREE.PerspectiveCamera(40, 680 / 720, 1, 6000);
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
  const cyanLight = new THREE.PointLight(NEON_CYAN, 0.7, 1100);
  cyanLight.position.set(-220, 200, -260);
  scene.add(cyanLight);
  const pinkLight = new THREE.PointLight(NEON_PINK, 0.55, 1100);
  pinkLight.position.set(220, 200, 280);
  scene.add(pinkLight);
  // A soft fill light from the camera's side: with no environment map a
  // bare metal ball would reflect only darkness, so this keeps the chrome
  // ball bright from the player's viewpoint.
  const fillLight = new THREE.PointLight(0xffffff, 0.5, 2600);
  fillLight.position.set(0, 480, 760);
  scene.add(fillLight);

  // ---------------------------------------------------------- backdrop
  // A starfield of points, two distant planets and a nebula glow behind
  // the table: the room the machine floats in.
  const starCount = 900;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  let starSeed = 987654321;
  const srand = () => {
    starSeed = (starSeed * 1664525 + 1013904223) >>> 0;
    return starSeed / 4294967296;
  };
  const starTint = [
    [1, 1, 1],
    [0.65, 0.85, 1],
    [1, 0.75, 0.85],
    [0.8, 0.7, 1],
  ];
  for (let i = 0; i < starCount; i++) {
    starPos[i * 3] = (srand() - 0.5) * 3200;
    starPos[i * 3 + 1] = -200 + srand() * 1500;
    starPos[i * 3 + 2] = -1600 + srand() * 1900;
    const tint = starTint[Math.floor(srand() * starTint.length)];
    const bright = 0.5 + srand() * 0.5;
    starCol[i * 3] = tint[0] * bright;
    starCol[i * 3 + 1] = tint[1] * bright;
    starCol[i * 3 + 2] = tint[2] * bright;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  scene.add(
    new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ size: 2.4, vertexColors: true, sizeAttenuation: true, transparent: true, opacity: 0.95, depthWrite: false }),
    ),
  );

  const nebula = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: makeGlowTexture(), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  nebula.scale.set(1900, 1200, 1);
  nebula.position.set(0, 260, -1400);
  scene.add(nebula);

  function distantPlanet(x, y, z, r, color, ringed) {
    const group = new THREE.Group();
    const planet = new THREE.Mesh(
      new THREE.SphereGeometry(r, 28, 20),
      new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, emissive: color, emissiveIntensity: 0.12 }),
    );
    group.add(planet);
    if (ringed) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(r * 1.7, r * 0.07, 8, 48),
        new THREE.MeshStandardMaterial({ color: 0xd8c9a0, roughness: 0.7, metalness: 0.2, emissive: 0x8a7a4a, emissiveIntensity: 0.25 }),
      );
      ring.rotation.x = Math.PI / 2.4;
      group.add(ring);
    }
    group.position.set(x, y, z);
    scene.add(group);
    return group;
  }
  distantPlanet(-760, 420, -1100, 95, 0xd97b2e, true);
  distantPlanet(720, 560, -1300, 70, 0x3e8f8f, false);

  // ---------------------------------------------------------- the table
  const table = new THREE.Group();
  scene.add(table);

  // The cabinet: a dark slab under the playfield.
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(TABLE_W + 16, 26, TABLE_H + 16),
    new THREE.MeshStandardMaterial({ color: 0x0d0a24, metalness: 0.4, roughness: 0.55 }),
  );
  base.position.y = -13;
  base.receiveShadow = true;
  table.add(base);

  // The playfield itself, with the generated nebula art.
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
    color: 0x160b33,
    roughness: 0.4,
    metalness: 0.5,
    emissive: 0x7c3aed,
    emissiveIntensity: 0.4,
  });
  const railTopMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    roughness: 0.3,
    metalness: 0.2,
    emissive: NEON_CYAN,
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
  // A bright cyan strip along the top of the side rails.
  addWall(8, 140, 8, 600, 3, 7, railTopMat).position.y = 19.5;
  addWall(552, 140, 552, 688, 3, 7, railTopMat).position.y = 19.5;

  // The drain is a black hole: a dark disc with a glowing purple ring
  // and three orbiting sparks, waiting under the flippers.
  const holeGroup = new THREE.Group();
  holeGroup.position.set(WX(280), 1.5, WZ(692));
  const holeDisc = new THREE.Mesh(
    new THREE.CircleGeometry(46, 40),
    new THREE.MeshBasicMaterial({ color: 0x000000 }),
  );
  holeDisc.rotation.x = -Math.PI / 2;
  holeGroup.add(holeDisc);
  const holeRing = new THREE.Mesh(
    new THREE.TorusGeometry(46, 3.5, 8, 48),
    new THREE.MeshStandardMaterial({ color: 0x2a0a4a, emissive: 0xa855f7, emissiveIntensity: 1.1, roughness: 0.4 }),
  );
  holeRing.rotation.x = -Math.PI / 2;
  holeRing.position.y = 1;
  holeGroup.add(holeRing);
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xe9d5ff });
  const sparks = [];
  for (let i = 0; i < 3; i++) {
    const spark = new THREE.Mesh(new THREE.SphereGeometry(3.2, 8, 8), sparkMat);
    const a = (i / 3) * Math.PI * 2;
    spark.position.set(Math.cos(a) * 46, 2, Math.sin(a) * 46);
    holeGroup.add(spark);
    sparks.push(spark);
  }
  table.add(holeGroup);

  // ---------------------------------------------------------- features
  const featureGroup = new THREE.Group();
  table.add(featureGroup);

  // Planet bumpers: shaded spheres with a flat ring, in three worlds.
  const bumperColors = [0x22d3ee, 0xff2e88, 0xffb020];
  const bumperMeshes = [];
  for (let i = 0; i < 3; i++) {
    const def = { x: [170, 280, 390][i], y: [195, 155, 195][i], r: 26 };
    const group = new THREE.Group();
    group.position.set(WX(def.x), 0, WZ(def.y));
    const mat = new THREE.MeshStandardMaterial({
      color: bumperColors[i],
      roughness: 0.3,
      metalness: 0.1,
      emissive: bumperColors[i],
      emissiveIntensity: 0.45,
    });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(def.r, 26, 20), mat);
    sphere.position.y = def.r;
    sphere.castShadow = true;
    group.add(sphere);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(def.r + 5, 2.5, 8, 40),
      new THREE.MeshStandardMaterial({ color: 0x1a1030, emissive: bumperColors[i], emissiveIntensity: 0.5, roughness: 0.5 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 4;
    group.add(ring);
    // A small crater cap on top, so it reads as a planet, not a ball.
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(def.r * 0.42, 14, 10),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.3, emissive: 0xffffff, emissiveIntensity: 0.35 }),
    );
    cap.position.y = def.r + def.r * 0.55;
    cap.scale.y = 0.5;
    group.add(cap);
    const label = makeLabel('100', { size: 34, color: '#c9f6ff', glow: '#22d3ee' });
    label.position.set(0, 8, 44);
    group.add(label);
    featureGroup.add(group);
    bumperMeshes.push({ group, mat, ringMat: ring.material });
  }

  // Rollover lanes: glowing rings on the table that light up when hit.
  const laneMeshes = [];
  for (let i = 0; i < 3; i++) {
    const def = [
      { x: 140, y: 96, letter: 'S' },
      { x: 280, y: 88, letter: 'O' },
      { x: 420, y: 96, letter: 'L' },
    ][i];
    const group = new THREE.Group();
    group.position.set(WX(def.x), 0, WZ(def.y));
    const mat = new THREE.MeshStandardMaterial({
      color: 0x1a1030,
      emissive: NEON_CYAN,
      emissiveIntensity: 0.15,
      roughness: 0.5,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(17, 3.5, 8, 32), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 3;
    group.add(ring);
    const label = makeLabel(def.letter, { size: 44, color: '#ffffff', glow: '#22d3ee' });
    label.position.y = 16;
    group.add(label);
    featureGroup.add(group);
    laneMeshes.push({ group, mat, label });
  }

  // Drop targets: standing crystal slabs on the left wall. When hit they
  // fall flat; a beat later the table pops them back up.
  const targetMeshes = [];
  for (let i = 0; i < 3; i++) {
    const def = [
      { x: 46, y: 300, letter: 'I' },
      { x: 46, y: 350, letter: 'O' },
      { x: 46, y: 400, letter: 'N' },
    ][i];
    const group = new THREE.Group();
    group.position.set(WX(def.x), 0, WZ(def.y));
    const mat = new THREE.MeshStandardMaterial({
      color: 0xc22b4a,
      roughness: 0.3,
      metalness: 0.2,
      emissive: NEON_PINK,
      emissiveIntensity: 0.45,
    });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(26, 34, 8), mat);
    slab.position.y = 17;
    slab.castShadow = true;
    group.add(slab);
    const label = makeLabel(def.letter, { size: 40, color: '#ffe9ec', glow: '#ff2e88' });
    label.position.y = 44;
    group.add(label);
    featureGroup.add(group);
    targetMeshes.push({ group, mat, label, angle: 0 });
  }

  // Slingshots: flat violet plates with neon edges, built from the same
  // segments the physics bounces off.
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
  for (const tri of slingDefs) {
    const group = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(WX(tri[0][0]), -WZ(tri[0][1]));
    shape.lineTo(WX(tri[1][0]), -WZ(tri[1][1]));
    shape.lineTo(WX(tri[2][0]), -WZ(tri[2][1]));
    shape.closePath();
    const plateGeo = new THREE.ShapeGeometry(shape);
    plateGeo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x4c1d95,
      roughness: 0.45,
      metalness: 0.3,
      emissive: NEON_VIOLET,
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

  // The wormhole ramp: two glowing rails arcing up from the mouth over
  // the table, and a pulsing portal ring where the ball enters.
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
    color: 0x0e7490,
    roughness: 0.3,
    metalness: 0.4,
    emissive: NEON_CYAN,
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
    color: 0x083344,
    roughness: 0.3,
    metalness: 0.3,
    emissive: NEON_CYAN,
    emissiveIntensity: 1.0,
  });
  const portal = new THREE.Mesh(new THREE.TorusGeometry(RAMP.mouth.r, 3.5, 8, 40), portalMat);
  portal.rotation.x = -Math.PI / 2;
  portal.position.set(WX(RAMP.mouth.x), 4, WZ(RAMP.mouth.y));
  rampGroup.add(portal);
  const rampLabel = makeLabel('WORMHOLE', { size: 30, color: '#a5f3fc', glow: '#22d3ee' });
  rampLabel.position.set(WX(486), 26, WZ(306));
  rampGroup.add(rampLabel);

  // ---------------------------------------------------------- flippers
  const flipperMat = new THREE.MeshStandardMaterial({
    color: 0x0e7490,
    roughness: 0.25,
    metalness: 0.55,
    emissive: NEON_CYAN,
    emissiveIntensity: 0.55,
  });
  const flipperCoreMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.2,
    metalness: 0.2,
    emissive: 0xffffff,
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
    color: NEON_CYAN,
    roughness: 0.3,
    metalness: 0.2,
    emissive: NEON_CYAN,
    emissiveIntensity: 1.2,
  });
  const chargeBar = new THREE.Mesh(new THREE.BoxGeometry(12, 1, 12), chargeMat);
  chargeBar.position.set(0, 2, 26);
  plungerGroup.add(chargeBar);
  const holdLabel = makeLabel('HOLD SPACE', { size: 28, color: '#c9f6ff', glow: '#22d3ee' });
  holdLabel.position.set(0, 46, -58);
  plungerGroup.add(holdLabel);
  table.add(plungerGroup);

  // ---------------------------------------------------------- balls
  const ballGeo = new THREE.SphereGeometry(11, 24, 18);
  // Chrome, but not a mirror: a near-mirror ball with no environment map
  // would reflect only the dark room and read as a black marble.
  const ballMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.55, roughness: 0.22, emissive: 0x2a3440, emissiveIntensity: 0.5 });
  const trailMat = new THREE.MeshBasicMaterial({ color: 0x9be8ff, transparent: true, opacity: 0.3, depthWrite: false });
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
    ballNum: $('hud-ballnum'),
    dots: [...document.querySelectorAll('#hud-dots .dot')],
    lanes: [...document.querySelectorAll('#hud-lanes .lane')],
    nova: $('hud-nova'),
    novaText: $('hud-nova-text'),
    multiball: $('hud-multiball'),
    ballSave: $('hud-ballsave'),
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
      const sy = (-projV.y * 0.5 + 0.5) * 720;
      div.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
      div.style.opacity = Math.max(0, f.life / f.maxLife).toFixed(2);
      div.style.color = f.color || '#f5c542';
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

  function draw(G) {
    const nowMs = performance.now();
    const dt = Math.min(0.05, Math.max(0, (nowMs - lastNow) / 1000));
    lastNow = nowMs;

    // The black hole's sparks orbit, the portal breathes.
    holeGroup.rotation.y += dt * 0.6;
    const pulse = 1 + Math.sin(G.now * 3) * 0.04 + G.features.rampFlash * 0.16;
    portal.scale.set(pulse, pulse, 1);
    portalMat.emissiveIntensity = 0.8 + G.features.rampFlash * 2;
    rampMat.emissiveIntensity = 0.7 + G.features.rampFlash * 1.6;

    // Bumpers flash and swell when hit.
    for (let i = 0; i < 3; i++) {
      const b = G.features.bumpers[i];
      const visual = bumperMeshes[i];
      visual.mat.emissiveIntensity = 0.45 + b.flash * 2.2;
      const s = 1 + b.flash * 0.12;
      visual.group.scale.set(s, s, s);
    }
    // Slings flash violet-pink.
    for (let i = 0; i < 2; i++) {
      const s = G.features.slings[i];
      slingMeshes[i].mat.emissiveIntensity = 0.4 + s.flash * 2;
    }
    // Lanes light up.
    for (let i = 0; i < 3; i++) {
      const lane = G.features.rollovers[i];
      const visual = laneMeshes[i];
      visual.mat.emissiveIntensity = lane.lit ? 1.8 : lane.flash > 0 ? 1.2 : 0.15;
      visual.label.material.color.set(lane.lit ? 0xffffff : 0x8a7fd0);
    }
    // Targets fall flat when hit, then rise again.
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

    // Balls: position, wormhole hop, comet trail, black-hole drain.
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
      chargeMat.color.setHSL(0.52 - charge * 0.5, 0.95, 0.6);
      chargeMat.emissive.setHSL(0.52 - charge * 0.5, 0.95, 0.55);
      holdLabel.visible = G.state === 'ready';
    }

    // ---------------------------------------------------------- DOM HUD
    setText(hud.score, 'score', String(G.score).padStart(7, '0'));
    setText(hud.high, 'high', String(Math.max(G.score, G.highScore)).padStart(7, '0'));
    setText(hud.mult, 'mult', `MULTIPLIER  ×${G.features.multiplier}`);
    if (hud.mult) hud.mult.style.color = G.features.multiplier >= 3 ? '#ff2e88' : '#22d3ee';
    const ballNum = Math.max(1, Math.min(3, 3 - G.ballsLeft));
    setText(hud.ballNum, 'ballNum', `BALL  ${ballNum}  /  3`);
    hud.dots.forEach((dot, i) => dot.classList.toggle('on', i < G.ballsLeft));
    hud.lanes.forEach((lane, i) => {
      lane.classList.toggle('lit', !!(G.features.rollovers[i] && G.features.rollovers[i].lit));
    });
    const armed = G.features.jackpotArmed;
    if (hud.nova) hud.nova.classList.toggle('armed', armed);
    setText(hud.novaText, 'novaText', armed ? 'ARMED' : '5,000');
    if (hud.multiball) hud.multiball.style.display = G.features.jackpotUntil > G.now ? 'block' : 'none';
    if (hud.ballSave) hud.ballSave.style.display = G.ballSaveUntil > G.now && G.state === 'playing' ? 'block' : 'none';

    // Banner.
    if (hud.banner) {
      const show = !!G.banner && G.bannerUntil > G.now;
      hud.banner.style.display = show ? 'block' : 'none';
      if (show) {
        setText(hud.bannerTitle, 'bannerTitle', G.banner.text);
        setText(hud.bannerSub, 'bannerSub', G.banner.sub || '');
        if (lastHud.bannerColor !== G.banner.color) {
          lastHud.bannerColor = G.banner.color;
          hud.bannerTitle.style.color = G.banner.color || '#22d3ee';
        }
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
    const h = canvas.clientHeight || 720;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  return { draw, resize };
}
