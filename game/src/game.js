// Timber Jackpot v4 — 3D wood pinball, fresh build.
// A complete pinball game on a wooden table: flippers, bumpers, lanes,
// drop targets, spinner, orbit, LOG LOCK multiball with jackpot, and a
// 90-second TIMBER RUSH challenge. The shooter lane is a real curved
// chute: the ball is launched up the right lane, guided around the top
// arch by the rails, and drops into the field — no teleporting.
(function () {
  'use strict';
  var THREE = window.THREE;

  // ---------------- table geometry (x right, z down-table, y up) ----------------
  var TX = 180;          // half width of the playfield
  var TZ_BOT = 320;      // bottom edge
  var ARCH_CX = 0, ARCH_CZ = -200, ARCH_RX = 180, ARCH_RZ = 120; // top arch
  var LANE_X = 148;      // shooter-lane divider x
  var LANE_RX = 148, LANE_RZ = 88;  // inner divider arc radii
  var BALL_R = 11;
  var GRAV = 900;        // gravity toward the flippers (units / s^2)

  function ellipsePts(cx, cz, rx, rz, a0, a1, step) {
    var pts = [], a;
    for (a = a0; a <= a1 + 0.001; a += step) {
      var r = a * Math.PI / 180;
      pts.push([cx + rx * Math.cos(r), cz + rz * Math.sin(r)]);
    }
    return pts;
  }
  function segsFromPts(pts) {
    var s = [], i;
    for (i = 0; i < pts.length - 1; i++) s.push({ x1: pts[i][0], z1: pts[i][1], x2: pts[i + 1][0], z2: pts[i + 1][1], rest: 0.35 });
    return s;
  }

  // Static wall segments. The top arch and the lane-divider arc share the
  // same ellipse centre, so the shooter channel bends smoothly left at the
  // top instead of dead-ending in the corner.
  var archPts = ellipsePts(ARCH_CX, ARCH_CZ, ARCH_RX, -ARCH_RZ, 0, 180, 7.5);
  var arcPts = ellipsePts(ARCH_CX, ARCH_CZ, LANE_RX, -LANE_RZ, 0, 130, 10);
  var WALLS = [];
  WALLS.push({ x1: -TX, z1: -200, x2: -TX, z2: TZ_BOT, rest: 0.35 });      // left wall
  WALLS.push({ x1: TX, z1: -200, x2: TX, z2: TZ_BOT, rest: 0.35 });       // right wall (outer lane wall)
  WALLS.push({ x1: -TX, z1: TZ_BOT, x2: -95, z2: TZ_BOT, rest: 0.35 });   // bottom left
  WALLS.push({ x1: 95, z1: TZ_BOT, x2: LANE_X, z2: TZ_BOT, rest: 0.35 }); // bottom right
  WALLS = WALLS.concat(segsFromPts(archPts));                             // top arch
  WALLS.push({ x1: LANE_X, z1: TZ_BOT, x2: LANE_X, z2: -200, rest: 0.35 }); // lane divider
  WALLS = WALLS.concat(segsFromPts(arcPts));                              // divider arc (the bend)
  // slingshot triangles
  function triSegs(p) {
    return [
      { x1: p[0][0], z1: p[0][1], x2: p[1][0], z2: p[1][1], rest: 0.6, sling: 1 },
      { x1: p[1][0], z1: p[1][1], x2: p[2][0], z2: p[2][1], rest: 0.6, sling: 1 },
      { x1: p[2][0], z1: p[2][1], x2: p[0][0], z2: p[0][1], rest: 0.6, sling: 1 }
    ];
  }
  WALLS = WALLS.concat(triSegs([[-142, 196], [-96, 244], [-142, 256]]));
  WALLS = WALLS.concat(triSegs([[142, 196], [96, 244], [142, 256]]));
  // inlane guides
  WALLS.push({ x1: -148, z1: 252, x2: -108, z2: 284, rest: 0.35 });
  WALLS.push({ x1: 108, z1: 284, x2: 148, z2: 252, rest: 0.35 });

  // Bumpers: 3 top + 2 mid.
  var BUMPERS = [
    { x: -90, z: -155, r: 20 }, { x: 0, z: -175, r: 20 }, { x: 90, z: -155, r: 20 },
    { x: -75, z: -25, r: 18 }, { x: 75, z: -25, r: 18 }
  ];
  // TIMBER rollover lanes.
  var LANES = [];
  (function () {
    var letters = ['T', 'I', 'M', 'B', 'E', 'R'], i;
    for (i = 0; i < 6; i++) LANES.push({ x: -120 + i * 48, z: -245, r: 13, letter: letters[i], lit: false });
  })();
  // SAW drop targets (red blocks).
  var DROPS = [
    { x: -40, z: -190, w: 22, h: 9, down: false },
    { x: 0, z: -190, w: 22, h: 9, down: false },
    { x: 40, z: -190, w: 22, h: 9, down: false }
  ];
  // Star standup targets.
  var STANDUPS = [
    { x: -60, z: 70, r: 12, hit: 0 }, { x: 0, z: 100, r: 12, hit: 0 }, { x: 60, z: 70, r: 12, hit: 0 }
  ];
  var SPINNER = { x: 0, z: -60, len: 34, ang: 0, vel: 0, cool: 0 };
  var SAUCER = { x: -120, z: 40, r: 18 };
  var JACKPOT_T = { x: 120, z: 40, r: 17 };
  var ORBIT = { x: -152, z: -100, r: 13, hit: false };

  // ---------------- game state ----------------
  var S = {
    mode: 'title',        // title | playing | over
    play: 'classic',      // classic | challenge
    score: 0, best: 0, combo: 0, comboT: 0,
    balls: 3, locks: 0, multiball: false, jackpot: 250000,
    ballSave: 0, plunger: 0, charging: false,
    chalT: 90, chalDone: false,
    frozen: false, over: false
  };
  var balls = [];         // {x,z,vx,vz,trail:[]}
  var flipL = { px: -72, pz: 282, len: 56, ang: 152, target: 152, vel: 0 };
  var flipR = { px: 72, pz: 282, len: 56, ang: 28, target: 28, vel: 0 };
  var FLIP_REST_L = 152, FLIP_UP_L = 208, FLIP_REST_R = 28, FLIP_UP_R = -28;
  var testLog = null;

  function newBall(x, z, vx, vz) {
    var b = { x: x, z: z, vx: vx || 0, vz: vz || 0, trail: [] };
    balls.push(b);
    return b;
  }
  function resetBallToPlunger() {
    balls.length = 0;
    newBall(164, 298, 0, 0);
    S.ballSave = 12;
  }
  function addScore(n, silent) {
    var mult = Math.min(5, 1 + Math.floor(S.combo / 3));
    S.score += n * mult;
    if (!silent) { S.combo++; S.comboT = 3; }
    if (S.score > S.best) S.best = S.score;
  }

  // ---------------- physics ----------------
  function collideSeg(b, s) {
    var dx = s.x2 - s.x1, dz = s.z2 - s.z1;
    var len2 = dx * dx + dz * dz;
    var t = len2 === 0 ? 0 : ((b.x - s.x1) * dx + (b.z - s.z1) * dz) / len2;
    t = Math.max(0, Math.min(1, t));
    var cx = s.x1 + dx * t, cz = s.z1 + dz * t;
    var nx = b.x - cx, nz = b.z - cz;
    var d = Math.sqrt(nx * nx + nz * nz);
    if (d >= BALL_R || d === 0) return false;
    nx /= d; nz /= d;
    b.x = cx + nx * BALL_R; b.z = cz + nz * BALL_R;
    var vn = b.vx * nx + b.vz * nz;
    if (vn < 0) {
      var e = s.rest || 0.35;
      b.vx -= (1 + e) * vn * nx;
      b.vz -= (1 + e) * vn * nz;
      if (s.sling) {
        b.vx += nx * 260; b.vz += nz * 260;
        addScore(1000); flashSling(s);
      }
    }
    return true;
  }
  function collideCircle(b, c, rest, kick) {
    var nx = b.x - c.x, nz = b.z - c.z;
    var d = Math.sqrt(nx * nx + nz * nz);
    var rr = BALL_R + c.r;
    if (d >= rr || d === 0) return false;
    nx /= d; nz /= d;
    b.x = c.x + nx * rr; b.z = c.z + nz * rr;
    var vn = b.vx * nx + b.vz * nz;
    if (vn < 0) {
      b.vx -= (1 + rest) * vn * nx;
      b.vz -= (1 + rest) * vn * nz;
      if (kick) { b.vx += nx * kick; b.vz += nz * kick; }
    }
    return true;
  }
  function flipTip(f) {
    var r = f.ang * Math.PI / 180;
    return { x: f.px + f.len * Math.cos(r), z: f.pz + f.len * Math.sin(r) };
  }
  function collideFlipper(b, f) {
    var tip = flipTip(f);
    var s = { x1: f.px, z1: f.pz, x2: tip.x, z2: tip.z, rest: 0.2 };
    var before = { vx: b.vx, vz: b.vz };
    if (!collideSeg(b, s)) return;
    // extra kick from the flipper swing
    var dx = b.x - f.px, dz = b.z - f.pz;
    var d = Math.sqrt(dx * dx + dz * dz) || 1;
    var kick = Math.abs(f.vel) * d * 0.9 + 120;
    var nx = dx / d, nz = dz / d;
    // kick mostly upward (toward -z) and outward
    b.vx += nx * kick * 0.6;
    b.vz -= Math.abs(nz) * kick * 0.9 + 180;
    if (Math.abs(before.vx) + Math.abs(before.vz) < 50) { b.vz -= 120; }
  }

  function stepBall(b, dt) {
    b.vz += GRAV * dt;
    // mild air drag so the ball does not gain energy forever
    b.vx *= (1 - 0.02 * dt); b.vz *= (1 - 0.02 * dt);
    b.x += b.vx * dt; b.z += b.vz * dt;
    var i;
    for (i = 0; i < WALLS.length; i++) collideSeg(b, WALLS[i]);
    for (i = 0; i < BUMPERS.length; i++) {
      if (collideCircle(b, BUMPERS[i], 1.15, 160)) {
        addScore(1000); flashBumper(i); blip(220 + i * 40, 0.06);
        if (S.multiball) S.jackpot += 25000;
      }
    }
    // TIMBER lanes
    for (i = 0; i < LANES.length; i++) {
      var L = LANES[i];
      if (!L.lit) {
        var dx = b.x - L.x, dz = b.z - L.z;
        if (dx * dx + dz * dz < (BALL_R + L.r) * (BALL_R + L.r)) {
          L.lit = true; addScore(5000); blip(660, 0.08);
          if (LANES.every(function (q) { return q.lit; })) {
            addScore(50000); showBanner('TIMBER COMPLETE +50.000');
            LANES.forEach(function (q) { q.lit = false; });
          }
        }
      }
    }
    // SAW drop targets (treat as small segments)
    for (i = 0; i < DROPS.length; i++) {
      var D = DROPS[i];
      if (!D.down) {
        var s = { x1: D.x - D.w / 2, z1: D.z, x2: D.x + D.w / 2, z2: D.z, rest: 0.5 };
        if (collideSeg(b, s)) {
          D.down = true; addScore(10000); blip(440, 0.09);
          if (DROPS.every(function (q) { return q.down; })) {
            addScore(25000); showBanner('ALL SAW DOWN +25.000');
            DROPS.forEach(function (q) { q.down = false; });
          }
        }
      }
    }
    // standups
    for (i = 0; i < STANDUPS.length; i++) {
      var U = STANDUPS[i];
      var dux = b.x - U.x, duz = b.z - U.z;
      if (dux * dux + duz * duz < (BALL_R + U.r + 4) * (BALL_R + U.r + 4) && U.hit <= 0) {
        U.hit = 0.5; addScore(5000); blip(520, 0.07);
        b.vz = -Math.abs(b.vz) * 0.6 - 120;
      }
      if (U.hit > 0) U.hit -= dt;
    }
    // spinner
    if (SPINNER.cool > 0) SPINNER.cool -= dt;
    var sp = { x1: SPINNER.x - Math.cos(SPINNER.ang) * SPINNER.len / 2, z1: SPINNER.z - Math.sin(SPINNER.ang) * SPINNER.len / 2, x2: SPINNER.x + Math.cos(SPINNER.ang) * SPINNER.len / 2, z2: SPINNER.z + Math.sin(SPINNER.ang) * SPINNER.len / 2, rest: 0.4 };
    if (collideSeg(b, sp) && SPINNER.cool <= 0) {
      SPINNER.vel += (b.vx > 0 ? 1 : -1) * 6; SPINNER.cool = 0.3;
      addScore(500); blip(880, 0.05);
    }
    SPINNER.ang += SPINNER.vel * dt; SPINNER.vel *= (1 - 1.5 * dt);
    // orbit rollover
    if (!ORBIT.hit) {
      var odx = b.x - ORBIT.x, odz = b.z - ORBIT.z;
      if (odx * odx + odz * odz < (BALL_R + ORBIT.r) * (BALL_R + ORBIT.r)) {
        ORBIT.hit = true; addScore(15000); showBanner('ORBIT +15.000'); blip(760, 0.1);
      }
    }
    // LOG LOCK saucer
    var sdx = b.x - SAUCER.x, sdz = b.z - SAUCER.z;
    if (sdx * sdx + sdz * sdz < SAUCER.r * SAUCER.r) {
      b.dead = true; S.locks++;
      addScore(25000); showBanner('BALL LOCKED ' + S.locks + '/3'); blip(300, 0.15);
      if (S.locks >= 3) startMultiball();
      else setTimeout(function () { if (S.mode === 'playing') resetBallToPlunger(); }, 600);
    }
    // JACKPOT target
    var jdx = b.x - JACKPOT_T.x, jdz = b.z - JACKPOT_T.z;
    if (jdx * jdx + jdz * jdz < (BALL_R + JACKPOT_T.r) * (BALL_R + JACKPOT_T.r)) {
      if (S.multiball) {
        addScore(S.jackpot, true); showBanner('★ JACKPOT ' + fmt(S.jackpot) + ' ★');
        blip(990, 0.3); S.jackpot = 250000;
      } else { addScore(25000); blip(700, 0.08); }
      b.vx = -b.vx * 0.7; b.vz = -Math.abs(b.vz) - 150;
      b.x = JACKPOT_T.x - 30; b.z = JACKPOT_T.z + 10;
    }
    // flippers
    collideFlipper(b, flipL);
    collideFlipper(b, flipR);
    // trail
    b.trail.push({ x: b.x, z: b.z });
    if (b.trail.length > 14) b.trail.shift();
    // drain or back to plunger
    if (b.z > 335) {
      if (b.x >= LANE_X - 2) { // fell back down the shooter lane: rest at plunger
        b.x = 164; b.z = 298; b.vx = 0; b.vz = 0;
      } else {
        b.dead = true;
        onDrain();
      }
    }
    // anti-stuck nudge
    if (Math.abs(b.vx) + Math.abs(b.vz) < 8 && b.z < 300) {
      b.stuck = (b.stuck || 0) + dt;
      if (b.stuck > 3) { b.vx += 120; b.vz -= 160; b.stuck = 0; }
    } else b.stuck = 0;
  }

  function startMultiball() {
    S.multiball = true; S.locks = 0; S.jackpot = 250000;
    showBanner('★ MULTIBALL! ★');
    balls.length = 0;
    newBall(-40, -260, -260, 120);
    newBall(0, -285, 0, 160);
    newBall(40, -260, 260, 120);
    blip(880, 0.3);
  }
  function onDrain() {
    if (S.ballSave > 0) {
      showBanner('BALL SAVED');
      setTimeout(function () { if (S.mode === 'playing') resetBallToPlunger(); }, 500);
      return;
    }
    S.balls--;
    S.combo = 0;
    if (S.balls <= 0) { gameOver(); return; }
    setTimeout(function () { if (S.mode === 'playing') resetBallToPlunger(); }, 500);
  }
  function gameOver() {
    S.mode = 'over'; S.over = true;
    document.getElementById('overScore').textContent = fmt(S.score);
    document.getElementById('overBest').textContent = fmt(S.best);
    document.getElementById('overScreen').style.display = 'flex';
    blip(180, 0.5);
  }
  function startGame(mode) {
    S.play = mode; S.mode = 'playing'; S.score = 0; S.combo = 0;
    S.balls = 3; S.locks = 0; S.multiball = false; S.jackpot = 250000;
    S.chalT = 90; S.chalDone = false;
    LANES.forEach(function (q) { q.lit = false; });
    DROPS.forEach(function (q) { q.down = false; });
    ORBIT.hit = false;
    document.getElementById('titleScreen').style.display = 'none';
    document.getElementById('overScreen').style.display = 'none';
    document.getElementById('chalPanel').style.display = mode === 'challenge' ? 'block' : 'none';
    resetBallToPlunger();
    showBanner(mode === 'challenge' ? 'TIMBER RUSH — 90 DETIK!' : 'TIMBER JACKPOT');
  }

  function fmt(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

  // ---------------- audio (synth beeps, off by default) ----------------
  var AC = null, soundOn = false;
  function blip(f, dur) {
    if (!soundOn) return;
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      var o = AC.createOscillator(), g = AC.createGain();
      o.type = 'square'; o.frequency.value = f;
      g.gain.setValueAtTime(0.06, AC.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + dur);
      o.connect(g); g.connect(AC.destination);
      o.start(); o.stop(AC.currentTime + dur);
    } catch (e) { /* no audio */ }
  }

  // ---------------- HUD ----------------
  var bannerTimer = null;
  function showBanner(txt) {
    var el = document.getElementById('banner');
    el.textContent = txt; el.style.opacity = '1';
    if (bannerTimer) clearTimeout(bannerTimer);
    if (S.frozen) return; // staged shots keep the banner up for the photo
    bannerTimer = setTimeout(function () { el.style.opacity = '0'; }, 1800);
  }
  function flashBumper(i) { bumperFlash[i] = 0.25; }
  function flashSling(s) { slingFlash = 0.25; }
  var bumperFlash = [0, 0, 0, 0, 0];
  var slingFlash = 0;

  // ---------------- 3D scene ----------------
  var scene, camera, renderer;
  var bumperMeshes = [], laneMeshes = [], dropMeshes = [], standMeshes = [];
  var flipLMesh, flipRMesh, spinnerMesh, ballMeshes = [], trailMeshes = [];
  var saucerMesh, jackpotMesh, orbitMesh, slingMeshes = [];
  var WOOD = 0xb98a4e, WOOD_DARK = 0x6b4423, BRASS = 0xd4af37, GOLD = 0xffc93c;

  function woodMat(color) { return new THREE.MeshLambertMaterial({ color: color }); }
  function box(w, h, d, color, x, y, z) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), woodMat(color));
    m.position.set(x, y, z); scene.add(m); return m;
  }
  function cyl(rt, rb, h, color, x, y, z, seg) {
    var m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 20), woodMat(color));
    m.position.set(x, y, z); scene.add(m); return m;
  }
  // Build a rail (wall + brass top) along a polyline of [x,z] points.
  function railFromPts(pts, height, color, brass) {
    var g = new THREE.Group();
    for (var i = 0; i < pts.length - 1; i++) {
      var x1 = pts[i][0], z1 = pts[i][1], x2 = pts[i + 1][0], z2 = pts[i + 1][1];
      var dx = x2 - x1, dz = z2 - z1;
      var len = Math.sqrt(dx * dx + dz * dz);
      var m = new THREE.Mesh(new THREE.BoxGeometry(len + 2, height, 7), woodMat(color));
      m.position.set((x1 + x2) / 2, height / 2 + 2, (z1 + z2) / 2);
      m.rotation.y = -Math.atan2(dz, dx);
      g.add(m);
      if (brass) {
        var b = new THREE.Mesh(new THREE.BoxGeometry(len + 2, 3, 3), new THREE.MeshLambertMaterial({ color: BRASS, emissive: 0x332200 }));
        b.position.set((x1 + x2) / 2, height + 3, (z1 + z2) / 2);
        b.rotation.y = -Math.atan2(dz, dx);
        g.add(b);
      }
    }
    scene.add(g);
    return g;
  }
  function railSeg(x1, z1, x2, z2, height, color) {
    return railFromPts([[x1, z1], [x2, z2]], height, color, false);
  }

  function buildScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x241608);
    camera = new THREE.PerspectiveCamera(42, 1280 / 860, 1, 4000);
    camera.position.set(0, 560, 780);
    camera.lookAt(0, 0, 10);
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(1280, 860);
    document.getElementById('game').appendChild(renderer.domElement);
    scene.add(new THREE.AmbientLight(0xffe8c0, 0.75));
    var dl = new THREE.DirectionalLight(0xfff2d0, 0.9);
    dl.position.set(200, 600, 300); scene.add(dl);
    var warm = new THREE.PointLight(0xffb050, 0.7, 900);
    warm.position.set(0, 260, 60); scene.add(warm);

    // playfield slab
    var pf = box(392, 18, 668, WOOD, 0, -9, 0);
    pf.material = new THREE.MeshLambertMaterial({ color: WOOD });
    // wood plank lines on the field (thin darker strips)
    for (var px = -150; px <= 150; px += 50) {
      var strip = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 660), new THREE.MeshLambertMaterial({ color: 0x9c6f3a }));
      strip.position.set(px, 1, 0); scene.add(strip);
    }
    // outer rails + top arch + lane divider (visual = same polylines as physics)
    railSeg(-TX, -200, -TX, TZ_BOT, 26, WOOD_DARK);
    railSeg(TX, -200, TX, TZ_BOT, 26, WOOD_DARK);
    railSeg(-TX, TZ_BOT, -95, TZ_BOT, 26, WOOD_DARK);
    railSeg(95, TZ_BOT, LANE_X, TZ_BOT, 26, WOOD_DARK);
    railFromPts(archPts, 26, WOOD_DARK, true);   // the top arch, brass-capped
    railSeg(LANE_X, TZ_BOT, LANE_X, -200, 26, WOOD_DARK);
    railFromPts(arcPts, 26, WOOD_DARK, true);    // THE CURVE: divider arc, brass-capped
    // a brass guide bead along the chute so the bend reads clearly
    railFromPts(ellipsePts(ARCH_CX, ARCH_CZ, 164, -104, 0, 130, 10), 6, BRASS, false);

    // bumpers
    BUMPERS.forEach(function (bp, i) {
      var base = cyl(bp.r + 4, bp.r + 6, 10, WOOD_DARK, bp.x, 6, bp.z);
      var cap = new THREE.Mesh(new THREE.CylinderGeometry(bp.r, bp.r * 0.85, 12, 20),
        new THREE.MeshLambertMaterial({ color: 0xffd76a, emissive: 0x442200 }));
      cap.position.set(bp.x, 16, bp.z); scene.add(cap);
      bumperMeshes.push(cap);
    });
    // TIMBER lane lights
    LANES.forEach(function (L) {
      var disc = new THREE.Mesh(new THREE.CylinderGeometry(L.r, L.r, 4, 16),
        new THREE.MeshLambertMaterial({ color: 0x8a6a3a, emissive: 0x000000 }));
      disc.position.set(L.x, 3, L.z); scene.add(disc);
      laneMeshes.push(disc);
      var cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
      var cx2 = cv.getContext('2d');
      cx2.fillStyle = '#ffd76a'; cx2.font = 'bold 44px sans-serif';
      cx2.textAlign = 'center'; cx2.textBaseline = 'middle'; cx2.fillText(L.letter, 32, 34);
      var tex = new THREE.CanvasTexture(cv);
      var spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
      spr.scale.set(22, 22, 1); spr.position.set(L.x, 8, L.z); scene.add(spr);
    });
    // SAW drop targets
    DROPS.forEach(function (D) {
      var m = box(D.w, 16, D.h, 0xc0392b, D.x, 10, D.z);
      dropMeshes.push(m);
    });
    // standup stars
    STANDUPS.forEach(function (U) {
      var m = new THREE.Mesh(new THREE.CylinderGeometry(U.r, U.r, 14, 3),
        new THREE.MeshLambertMaterial({ color: 0xf5f0e0, emissive: 0x222222 }));
      m.position.set(U.x, 9, U.z); m.rotation.y = Math.PI / 6; scene.add(m);
      standMeshes.push(m);
    });
    // spinner
    spinnerMesh = box(6, 14, SPINNER.len, 0xffd76a, SPINNER.x, 9, SPINNER.z);
    // saucer (LOG LOCK)
    saucerMesh = new THREE.Mesh(new THREE.TorusGeometry(SAUCER.r, 4, 10, 24),
      new THREE.MeshLambertMaterial({ color: 0x66ccff, emissive: 0x003344 }));
    saucerMesh.rotation.x = Math.PI / 2; saucerMesh.position.set(SAUCER.x, 4, SAUCER.z);
    scene.add(saucerMesh);
    var lockDisc = new THREE.Mesh(new THREE.CylinderGeometry(SAUCER.r - 2, SAUCER.r - 2, 3, 20),
      new THREE.MeshLambertMaterial({ color: 0x1a3a4a }));
    lockDisc.position.set(SAUCER.x, 2, SAUCER.z); scene.add(lockDisc);
    // jackpot target (big gold disc)
    jackpotMesh = new THREE.Mesh(new THREE.CylinderGeometry(JACKPOT_T.r, JACKPOT_T.r, 12, 20),
      new THREE.MeshLambertMaterial({ color: GOLD, emissive: 0x664400 }));
    jackpotMesh.position.set(JACKPOT_T.x, 8, JACKPOT_T.z); scene.add(jackpotMesh);
    // orbit rollover
    orbitMesh = new THREE.Mesh(new THREE.TorusGeometry(ORBIT.r, 3, 8, 20),
      new THREE.MeshLambertMaterial({ color: 0xff9d00, emissive: 0x331a00 }));
    orbitMesh.rotation.x = Math.PI / 2; orbitMesh.position.set(ORBIT.x, 4, ORBIT.z);
    scene.add(orbitMesh);
    // slingshots
    slingMeshes.push(box(46, 16, 10, 0xd8b25a, -119, 9, 226));
    slingMeshes.push(box(46, 16, 10, 0xd8b25a, 119, 9, 226));
    slingMeshes[0].rotation.y = 0.5; slingMeshes[1].rotation.y = -0.5;
    // flippers
    flipLMesh = flipperMesh(0xd8c25a);
    flipRMesh = flipperMesh(0xd8c25a);
    // plunger (spring + handle at lane bottom)
    cyl(7, 7, 46, 0x888888, 164, 8, 322, 10).rotation.x = Math.PI / 2;
    box(20, 12, 14, WOOD_DARK, 164, 8, 322);
    // ornaments around the table
    ornamentField();
    // TIMBER JACKPOT sign
    var scv = document.createElement('canvas'); scv.width = 512; scv.height = 96;
    var sctx = scv.getContext('2d');
    sctx.fillStyle = '#5a3418'; sctx.fillRect(0, 0, 512, 96);
    sctx.strokeStyle = '#d4af37'; sctx.lineWidth = 6; sctx.strokeRect(4, 4, 504, 88);
    sctx.fillStyle = '#ffd76a'; sctx.font = 'bold 52px sans-serif';
    sctx.textAlign = 'center'; sctx.textBaseline = 'middle';
    sctx.fillText('TIMBER JACKPOT', 256, 50);
    var stex = new THREE.CanvasTexture(scv);
    var sign = new THREE.Mesh(new THREE.BoxGeometry(300, 52, 8),
      new THREE.MeshLambertMaterial({ map: stex }));
    sign.position.set(0, 42, -348); scene.add(sign);
  }
  function flipperMesh(color) {
    var g = new THREE.Group();
    var arm = new THREE.Mesh(new THREE.BoxGeometry(56, 12, 16), woodMat(color));
    arm.position.x = 28; g.add(arm);
    var cap = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 12, 14), woodMat(0x3a2412));
    g.add(cap);
    var tip = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 12, 14), woodMat(color));
    tip.position.x = 56; g.add(tip);
    g.position.y = 8;
    scene.add(g);
    return g;
  }
  function pine(x, z, s) {
    var g = new THREE.Group();
    var trunk = new THREE.Mesh(new THREE.CylinderGeometry(6 * s, 8 * s, 22 * s, 8), woodMat(0x5a3418));
    trunk.position.y = 11 * s; g.add(trunk);
    for (var i = 0; i < 3; i++) {
      var cone = new THREE.Mesh(new THREE.ConeGeometry((26 - i * 6) * s, 30 * s, 8),
        new THREE.MeshLambertMaterial({ color: 0x3f8f4f }));
      cone.position.y = (28 + i * 20) * s; g.add(cone);
    }
    g.position.set(x, 0, z); scene.add(g);
  }
  function barrel(x, z) {
    var b = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 24, 12), woodMat(0x8a5a28));
    b.position.set(x, 12, z); scene.add(b);
    var band = new THREE.Mesh(new THREE.TorusGeometry(13.5, 1.5, 6, 16), woodMat(0x333333));
    band.rotation.x = Math.PI / 2; band.position.set(x, 12, z); scene.add(band);
  }
  function mushroom(x, z) {
    var st = new THREE.Mesh(new THREE.CylinderGeometry(4, 6, 12, 8), woodMat(0xf5f0e0));
    st.position.set(x, 6, z); scene.add(st);
    var cap = new THREE.Mesh(new THREE.SphereGeometry(10, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: 0xc0392b }));
    cap.position.set(x, 12, z); scene.add(cap);
  }
  function ornamentField() {
    pine(-235, -260, 1.1); pine(-250, -120, 0.9); pine(-240, 60, 1.2); pine(-245, 220, 0.9);
    pine(245, -240, 1.0); pine(250, -40, 1.15); pine(240, 140, 0.9); pine(250, 280, 1.0);
    barrel(-235, -190); barrel(-238, 150); barrel(238, -150); barrel(235, 220);
    mushroom(-210, -300); mushroom(215, -290); mushroom(-215, 300); mushroom(220, 40);
    // waterwheel top-right
    var wheel = new THREE.Group();
    var rim = new THREE.Mesh(new THREE.TorusGeometry(26, 4, 8, 20), woodMat(0x8a5a28));
    wheel.add(rim);
    for (var i = 0; i < 6; i++) {
      var sp = new THREE.Mesh(new THREE.BoxGeometry(4, 50, 3), woodMat(0x8a5a28));
      sp.rotation.z = i * Math.PI / 3; wheel.add(sp);
    }
    wheel.position.set(238, 34, -215); wheel.rotation.y = Math.PI / 2; scene.add(wheel);
    // log stacks
    box(46, 14, 14, 0x8a5a28, -238, 7, 260).rotation.y = 0.4;
    box(46, 14, 14, 0x8a5a28, 236, 7, 300).rotation.y = -0.3;
    // crates
    box(26, 26, 26, 0xa8763e, -232, 13, -30).rotation.y = 0.3;
    box(26, 26, 26, 0xa8763e, 234, 13, 90).rotation.y = -0.2;
    // lanterns
    [[-215, -240], [218, -120], [-218, 180], [215, 180]].forEach(function (p) {
      var post = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 34, 6), woodMat(0x333333));
      post.position.set(p[0], 17, p[1]); scene.add(post);
      var lamp = new THREE.Mesh(new THREE.BoxGeometry(10, 12, 10),
        new THREE.MeshLambertMaterial({ color: 0xffd76a, emissive: 0x664400 }));
      lamp.position.set(p[0], 38, p[1]); scene.add(lamp);
    });
  }

  // ---------------- ball meshes / sync ----------------
  function ensureBallMeshes() {
    while (ballMeshes.length < balls.length) {
      var g = new THREE.Group();
      var core = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 18, 14),
        new THREE.MeshBasicMaterial({ color: 0xfffbe8 }));
      g.add(core);
      var halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: 0xffd76a, transparent: true, opacity: 0.85, depthWrite: false
      }));
      halo.scale.set(64, 64, 1); g.add(halo);
      scene.add(g);
      ballMeshes.push(g);
      var tr = new THREE.Group(); scene.add(tr); trailMeshes.push(tr);
    }
    for (var i = balls.length; i < ballMeshes.length; i++) ballMeshes[i].visible = false;
  }
  var _glowTex = null;
  function glowTexture() {
    if (_glowTex) return _glowTex;
    var cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
    var c = cv.getContext('2d');
    var gr = c.createRadialGradient(32, 32, 2, 32, 32, 30);
    gr.addColorStop(0, 'rgba(255,220,120,0.9)');
    gr.addColorStop(0.4, 'rgba(255,200,80,0.35)');
    gr.addColorStop(1, 'rgba(255,200,80,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
    _glowTex = new THREE.CanvasTexture(cv);
    return _glowTex;
  }
  function syncVisuals() {
    ensureBallMeshes();
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i], g = ballMeshes[i];
      g.visible = true;
      g.position.set(b.x, 14, b.z);
      var tr = trailMeshes[i];
      while (tr.children.length) tr.remove(tr.children[0]);
      for (var j = 0; j < b.trail.length; j += 2) {
        var t = b.trail[j];
        var dot = new THREE.Mesh(new THREE.SphereGeometry(6, 8, 6),
          new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: 0.25 + 0.06 * j }));
        dot.position.set(t.x, 12, t.z); tr.add(dot);
      }
    }
    // flippers
    var lt = flipTip(flipL), rt = flipTip(flipR);
    flipLMesh.position.set(flipL.px, 8, flipL.pz);
    flipLMesh.rotation.y = -flipL.ang * Math.PI / 180;
    flipRMesh.position.set(flipR.px, 8, flipR.pz);
    flipRMesh.rotation.y = -flipR.ang * Math.PI / 180;
    // bumper flash
    for (var k = 0; k < BUMPERS.length; k++) {
      if (bumperFlash[k] > 0) {
        bumperFlash[k] -= 0.016;
        bumperMeshes[k].material.emissive.setHex(0xaa6600);
      } else bumperMeshes[k].material.emissive.setHex(0x442200);
    }
    if (slingFlash > 0) { slingFlash -= 0.016; }
    // lanes
    LANES.forEach(function (L, idx) {
      laneMeshes[idx].material.emissive.setHex(L.lit ? 0xaa7700 : 0x000000);
      laneMeshes[idx].material.color.setHex(L.lit ? 0xffd76a : 0x8a6a3a);
    });
    DROPS.forEach(function (D, idx) {
      dropMeshes[idx].position.y = D.down ? 2 : 10;
      dropMeshes[idx].visible = !D.down || true;
      dropMeshes[idx].material.color.setHex(D.down ? 0x5a1a12 : 0xc0392b);
    });
    STANDUPS.forEach(function (U, idx) {
      standMeshes[idx].material.emissive.setHex(U.hit > 0 ? 0x888888 : 0x222222);
    });
    spinnerMesh.rotation.y = SPINNER.ang;
    spinnerMesh.position.set(SPINNER.x, 9, SPINNER.z);
    jackpotMesh.material.emissive.setHex(S.multiball ? 0xaa6600 : 0x664400);
    saucerMesh.material.emissive.setHex(S.locks > 0 ? 0x226688 : 0x003344);
  }

  // ---------------- HUD update ----------------
  function hud() {
    document.getElementById('score').textContent = fmt(S.score);
    document.getElementById('best').textContent = fmt(S.best);
    document.getElementById('combo').textContent = '×' + Math.min(5, 1 + Math.floor(S.combo / 3));
    document.getElementById('jackpot').textContent = fmt(S.jackpot);
    document.getElementById('jackpotSub').textContent = S.multiball ? '★ JACKPOT LIVE — HIT THE GOLD TARGET! ★' : 'LOCK 3 BALLS TO START MULTIBALL';
    var dots = '';
    for (var i = 0; i < 3; i++) dots += i < S.balls ? '●' : '○';
    document.getElementById('ballsDots').textContent = S.play === 'challenge' ? '∞' : dots;
    document.getElementById('ballSave').textContent = S.ballSave > 0 ? 'BALL SAVE ' + Math.ceil(S.ballSave) + 's' : 'BALL SAVE —';
    if (S.play === 'challenge') {
      document.getElementById('chalTimer').textContent = fmtTime(S.chalT);
      document.getElementById('chalObj1').innerHTML = (S.score >= 300000 ? '[x] ' : '[ ] ') + 'Score 300.000 — ' + fmt(S.score);
      var lit = LANES.filter(function (q) { return q.lit; }).length;
      document.getElementById('chalObj2').innerHTML = (lit >= 6 ? '[x] ' : '[ ] ') + 'Light all TIMBER lanes — ' + lit + '/6';
      var dn = DROPS.filter(function (q) { return q.down; }).length;
      document.getElementById('chalObj3').innerHTML = (dn >= 3 ? '[x] ' : '[ ] ') + 'Knock down all SAW targets — ' + dn + '/3';
      var done = (S.score >= 300000 ? 1 : 0) + (lit >= 6 ? 1 : 0) + (dn >= 3 ? 1 : 0);
      document.getElementById('chalBar').style.width = (done / 3 * 100) + '%';
    }
  }
  function fmtTime(t) {
    t = Math.max(0, Math.ceil(t));
    return '00:' + (t < 10 ? '0' : '') + t;
  }

  // ---------------- input ----------------
  var keys = {};
  function pressLeft(on) { flipL.target = on ? FLIP_UP_L : FLIP_REST_L; }
  function pressRight(on) { flipR.target = on ? FLIP_UP_R : FLIP_REST_R; }
  window.addEventListener('keydown', function (e) {
    if (e.repeat) return;
    keys[e.code] = true;
    if (e.code === 'KeyZ' || e.code === 'ArrowLeft') pressLeft(true);
    if (e.code === 'Slash' || e.code === 'ArrowRight') pressRight(true);
    if (e.code === 'Space') {
      if (S.mode === 'playing' && balls.length === 1 && balls[0].z > 290 && balls[0].x > LANE_X - 2) S.charging = true;
      e.preventDefault();
    }
    if (e.code === 'Enter') {
      if (S.mode === 'title') startGame('classic');
      else if (S.mode === 'over') startGame(S.play);
    }
    if (e.code === 'KeyM') toggleSound();
    if (e.code === 'KeyC' && S.mode === 'title') startGame('challenge');
  });
  window.addEventListener('keyup', function (e) {
    keys[e.code] = false;
    if (e.code === 'KeyZ' || e.code === 'ArrowLeft') pressLeft(false);
    if (e.code === 'Slash' || e.code === 'ArrowRight') pressRight(false);
    if (e.code === 'Space' && S.charging) {
      S.charging = false;
      if (balls.length) {
        var b = balls[0];
        b.vz = -(700 + 700 * S.plunger);
        b.z = 296;
        S.ballSave = 12;
        blip(150, 0.1);
      }
      S.plunger = 0;
    }
  });
  function toggleSound() {
    soundOn = !soundOn;
    document.getElementById('soundBtn').textContent = 'SOUND: ' + (soundOn ? 'ON' : 'OFF');
  }
  document.getElementById('soundBtn').addEventListener('click', toggleSound);
  document.getElementById('playClassic').addEventListener('click', function () { startGame('classic'); });
  document.getElementById('playChallenge').addEventListener('click', function () { startGame('challenge'); });
  document.getElementById('againBtn').addEventListener('click', function () { startGame(S.play); });
  // touch flippers: left / right half of the screen
  renderer = null;

  // ---------------- shot staging (?shot=) ----------------
  function stageShot(name) {
    S.frozen = true;
    S.mode = 'playing';
    document.getElementById('titleScreen').style.display = 'none';
    balls.length = 0;
    if (name === 'curve') {
      // Ball ON the bend: mid-arc of the shooter chute (top-right), with a
      // fading trail behind it along the arc so the path reads as a curve.
      S.score = 125000; S.combo = 6; S.jackpot = 250000; S.balls = 3;
      LANES[0].lit = true; LANES[1].lit = true; LANES[2].lit = true;
      var b = newBall(-105, -252, -300, 120);
      // trail: along the chute arc, then out of the bend exit into the field,
      // so the ball's path around the curve reads clearly
      var ta;
      for (ta = 15; ta <= 55; ta += 10) {
        var r = ta * Math.PI / 180;
        b.trail.push({ x: 164 * Math.cos(r), z: -200 - 104 * Math.sin(r) });
      }
      b.trail.push({ x: -100, z: -262 });
      b.trail.push({ x: -118, z: -244 });
      b.trail.push({ x: -138, z: -224 });
      newBall(-30, 60, 120, 200);
    } else if (name === 'table') {
      S.score = 125000; S.combo = 6; S.jackpot = 250000; S.balls = 3;
      LANES[0].lit = true; LANES[1].lit = true; LANES[2].lit = true;
      newBall(-20, 30, 150, 220);
    } else if (name === 'multiball') {
      S.score = 342000; S.combo = 9; S.jackpot = 325000; S.balls = 3; S.multiball = true;
      LANES.forEach(function (q) { q.lit = true; });
      newBall(-60, -40, -200, 260); newBall(30, 40, 180, -140); newBall(80, -120, -120, 200);
      showBanner('★ MULTIBALL! ★');
    } else if (name === 'jackpot') {
      S.score = 486000; S.combo = 12; S.jackpot = 375000; S.balls = 1; S.multiball = true;
      LANES.forEach(function (q) { q.lit = true; });
      newBall(-50, -20, 200, 180); newBall(60, 60, -160, -120);
      showBanner('★ JACKPOT 375.000 ★');
    } else if (name === 'challenge') {
      S.play = 'challenge'; S.score = 312000; S.combo = 3; S.jackpot = 250000; S.balls = 3;
      S.chalT = 47;
      document.getElementById('chalPanel').style.display = 'block';
      LANES[0].lit = true; LANES[1].lit = true; LANES[2].lit = true; LANES[3].lit = true;
      DROPS[0].down = true;
      newBall(-10, 20, 140, 200);
    }
  }

  // ---------------- self-test (?test=1) ----------------
  // Launches a full-power shot and proves the ball travels up the lane,
  // around the top arch, and into the field — writing PASS/FAIL to #testlog.
  var testState = null;
  function runSelfTest() {
    testState = { t: 0, maxAng: -1, entered: false, flipped: false, phase: 'launch' };
    startGame('classic');
    S.charging = true; S.plunger = 1;
    setTimeout(function () {
      if (balls.length) { balls[0].vz = -1400; balls[0].z = 296; }
      S.charging = false; S.plunger = 0;
    }, 100);
  }
  function selfTestTick(dt) {
    if (!testState) return;
    testState.t += dt;
    var b = balls[0];
    if (b) {
      // angle around the arch centre while the ball is up in the lane/arch
      // (0 = right side, 90 = very top of the arch)
      var dx = b.x - ARCH_CX, dz = -(b.z - ARCH_CZ);
      var ang = Math.atan2(dz, dx) * 180 / Math.PI; // 0 = right, 90 = top
      if (b.z < -100) testState.maxAng = Math.max(testState.maxAng, ang);
      if (testState.maxAng > 80 && b.x < 140 && b.z > -120) testState.entered = true;
      if (testState.t > 2 && !testState.flipped) {
        pressLeft(true); pressRight(true);
        setTimeout(function () { pressLeft(false); pressRight(false); }, 200);
        testState.flipped = true;
      }
    }
    if (testState.t > 6) {
      var ok = testState.maxAng > 80 && testState.entered && balls.length > 0;
      var msg = 'TEST ' + (ok ? 'PASS' : 'FAIL') +
        ' maxArchAngle=' + testState.maxAng.toFixed(0) +
        ' enteredField=' + testState.entered +
        ' ballsAlive=' + balls.length +
        ' score=' + S.score +
        ' ballPos=' + (b ? b.x.toFixed(0) + ',' + b.z.toFixed(0) : 'none');
      var el = document.getElementById('testlog');
      el.textContent = msg;
      document.title = msg;
      testLog = msg;
      testState = null;
    }
  }

  // ---------------- main loop ----------------
  var lastT = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    var dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
    lastT = t;
    if (!S.frozen && S.mode === 'playing') {
      // flipper animation
      [flipL, flipR].forEach(function (f) {
        var prev = f.ang;
        var target = f.target;
        var diff = target - f.ang;
        var step = Math.sign(diff) * Math.min(Math.abs(diff), 1400 * dt);
        f.ang += step;
        f.vel = (f.ang - prev) / Math.max(dt, 0.001);
      });
      if (S.charging) S.plunger = Math.min(1, S.plunger + dt * 1.2);
      if (S.ballSave > 0) S.ballSave -= dt;
      if (S.comboT > 0) { S.comboT -= dt; if (S.comboT <= 0) S.combo = 0; }
      if (S.play === 'challenge' && !S.chalDone) {
        S.chalT -= dt;
        var lit = LANES.filter(function (q) { return q.lit; }).length;
        var dn = DROPS.filter(function (q) { return q.down; }).length;
        if (S.score >= 300000 && lit >= 6 && dn >= 3) {
          S.chalDone = true; addScore(100000, true); showBanner('TIMBER RUSH COMPLETE +100.000');
        } else if (S.chalT <= 0) {
          S.chalDone = true;
          showBanner(S.score >= 300000 && lit >= 6 && dn >= 3 ? 'CHALLENGE COMPLETE!' : 'TIME UP!');
          setTimeout(function () { if (S.mode === 'playing') gameOver(); }, 1200);
        }
      }
      // physics substeps for the fast ball
      for (var s = 0; s < 2; s++) {
        for (var i = balls.length - 1; i >= 0; i--) {
          if (balls[i].dead) { balls.splice(i, 1); continue; }
          stepBall(balls[i], dt / 2);
        }
      }
      for (var j = balls.length - 1; j >= 0; j--) if (balls[j].dead) balls.splice(j, 1);
      if (balls.length === 0 && S.mode === 'playing' && !S.over) {
        // waiting on the delayed relaunch timers; nothing to do
      }
      selfTestTick(dt);
    }
    syncVisuals();
    hud();
    renderer.render(scene, camera);
  }

  // ---------------- init ----------------
  buildScene();
  var params = new URLSearchParams(location.search);
  var shot = params.get('shot');
  if (params.get('test') === '1') {
    runSelfTest();
  } else if (shot) {
    stageShot(shot);
  } else {
    resetBallToPlunger();
    S.mode = 'title';
  }
  // title screen ball rests at the plunger
  if (!balls.length) resetBallToPlunger();
  requestAnimationFrame(loop);
})();
