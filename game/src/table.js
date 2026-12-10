// Mahogany Royale — Grand Hall Pinball: table features and scoring rules.
//
// One file, one job: the state of everything on the table that pays — the
// jewel bumpers, the brass bumpers, the Grand Wheel, the star lanes, the
// rollover lanes, the gilt targets, the slingshots and the ramps — plus the
// order system, and what each hit is worth. Physics reports a touch; this
// file decides whether it pays, how much, and what lights up next.

import {
  RANGER_BUMPERS,
  BRASS_BUMPERS,
  MECHA,
  SPINNER,
  SPINNER2,
  STAR_LANES,
  GILT_LANES,
  ROYAL_BANK,
  LANES,
  GRUNT_TARGETS,
  SIDE_TARGETS,
  SLINGS,
  MECHA_RAMP,
  RANGER_RAMP,
  SCORES,
  MODES,
  ORDERS,
  ORDER_SECONDS,
  MECHA_MARKS,
  GRAND_ROYALE_ORDERS,
  GRAND_ROYALE_SECONDS,
  MULTIPLIER_MAX,
  COMBO_WINDOW,
  MULTIBALL_SECONDS,
} from './config.js';
import { collideCircle, collideSegment, closestOnSegment } from './physics.js';

// ------------------------------------------------------------------ state

// Fresh feature state: nothing lit, nothing down, no jackpot armed.
export function makeFeatures() {
  const features = {
    bumpers: RANGER_BUMPERS.map((b) => ({ ...b, lit: false, flash: 0 })),
    // Brass bumpers: no letter, pure points, their own flash.
    brass: BRASS_BUMPERS.map((b) => ({ ...b, flash: 0 })),
    // The six letters of ROYALE. The first five come from the bumpers;
    // the last lights only on a grand jackpot. All six is ROYALE COMPLETE.
    letters: [false, false, false, false, false, false],
    morphPaid: false, // ROYALE MODE paid for this round of letters
    starLanes: STAR_LANES.map((r) => ({ ...r, lit: false, flash: 0 })),
    // Gilt lanes: four rings spelling G-I-L-T across the mid-table.
    giltLanes: GILT_LANES.map((r) => ({ ...r, lit: false, flash: 0 })),
    // The Royal Bank: three drop targets in a row, mid-table.
    royalBank: ROYAL_BANK.map((t) => ({ ...t, down: false, flash: 0, riseIn: 0 })),
    giltCompletions: 0, // how many times the gilt lanes have banked
    royalBankCompletions: 0, // how many times the royal bank has paid
    lanes: LANES.map((r) => ({ ...r, lit: false, flash: 0 })),
    targets: GRUNT_TARGETS.map((t) => ({ ...t, down: false, flash: 0 })),
    sideTargets: SIDE_TARGETS.map((t) => ({ ...t, down: false, flash: 0, riseIn: 0 })),
    slings: SLINGS.map((s) => ({ ...s, flash: 0 })),
    mecha: { ...MECHA, flash: 0 },
    mechaRings: 0, // core lamps charged, 0..3; the third fires the MEGA BURST
    spinner: { ...SPINNER, flash: 0, cooldown: 0, angle: 0 },
    spinner2: { ...SPINNER2, flash: 0, cooldown: 0, angle: 0 },
    mechaRampFlash: 0,
    rangerRampFlash: 0,
    rangerRides: 0,
    starCompletions: 0, // how many times the star lanes have banked
    gruntCompletions: 0, // how many times the grunts have been cleared
    kickbackArmed: false, // the next drain is forgiven once, by the kicker
    jackpotArmed: false,
    jackpotUntil: 0, // multiball window end, in game seconds
    combo: 0,
    comboTimer: 0,
    multiplier: 1,
    modes: {
      ramp: { progress: 0, done: false },
      mecha: { progress: 0, done: false },
      grunt: { progress: 0, done: false },
      star: { progress: 0, done: false },
    },
    order: {
      index: 0,
      progress: 0,
      timeLeft: ORDER_SECONDS,
      completed: 0,
      marks: 0,
      baseline: null,
    },
    megaModeDone: false, // the 8-mark MEGA MODE paid once a game
    royaleUntil: 0, // GRAND ROYALE window end, in game seconds
    royaleDone: false, // the 12-order GRAND ROYALE paid once a game
    galaUntil: 0, // GALA HOUR window end, in game seconds
    galaNextAt: 0, // next GALA HOUR start, in game seconds
    // Hit counts, for the play-test driver, the HUD and the orders.
    counts: {
      bumper: 0,
      brass: 0,
      sling: 0,
      lane: 0,
      sideTarget: 0,
      target: 0,
      ramp: 0,
      rangerRamp: 0,
      mecha: 0,
      spinner: 0,
      gilt: 0,
      royalBank: 0,
      jackpot: 0,
      multiball: 0,
    },
  };
  features.order.baseline = snapshotCounts(features);
  return features;
}

// How many modes are finished right now.
export function modesDone(features) {
  return Object.values(features.modes).filter((m) => m.done).length;
}

// How many of the five ranger letters are lit.
export function rangersLit(features) {
  return features.letters.slice(0, 5).filter(Boolean).length;
}

// The counters an order measures against, frozen when the order starts.
function snapshotCounts(features) {
  return {
    mecha: features.counts.mecha,
    target: features.counts.target,
    ramp: features.counts.ramp,
    rangerRamp: features.counts.rangerRamp,
    spinner: features.counts.spinner,
    bumper: features.counts.bumper,
    jackpot: features.counts.jackpot,
    multiball: features.counts.multiball,
    modesDone: modesDone(features),
  };
}

// The multiplier follows the combo: every 5 hits inside the window adds
// one step, up to 5x. A quiet spell drops the combo back to zero.
export function comboMultiplier(features) {
  return Math.min(MULTIPLIER_MAX, 1 + Math.floor(features.combo / 5));
}

function registerHit(features, now) {
  features.combo += 1;
  features.comboTimer = COMBO_WINDOW;
  features.multiplier = comboMultiplier(features);
}

// A mode completes once a game: bank the mode bonus and announce it.
// Returns an event, or null when the mode is already done.
function completeMode(features, key, x, y) {
  const mode = features.modes[key];
  if (mode.done) return null;
  mode.done = true;
  mode.progress = MODES[key].total;
  return { type: 'mode', mode: MODES[key].name, points: SCORES.modeBonus * features.multiplier, x, y };
}

// Advance a mode's progress; completes it the moment it fills up.
function advanceMode(features, events, key, x, y) {
  const mode = features.modes[key];
  if (mode.done) return;
  mode.progress = Math.min(MODES[key].total, mode.progress + 1);
  if (mode.progress >= MODES[key].total) {
    const ev = completeMode(features, key, x, y);
    if (ev) events.push(ev);
  }
}

// ------------------------------------------------------------------ orders

// Move to the next order in the list, cycling back to the first after
// the twelfth, and freeze fresh baselines for it.
function advanceOrder(features) {
  features.order.index = (features.order.index + 1) % ORDERS.length;
  features.order.progress = 0;
  features.order.timeLeft = ORDER_SECONDS;
  features.order.baseline = snapshotCounts(features);
}

// How far the live order has come, from the counters frozen at its start
// (or from the live state, for kinds that read a state, not a count).
function orderProgress(features, def) {
  const b = features.order.baseline;
  const c = features.counts;
  switch (def.kind) {
    case 'rangers':
      return rangersLit(features);
    case 'mecha':
      return c.mecha - b.mecha;
    case 'grunts':
      return c.target - b.target;
    case 'ramps':
      return c.ramp + c.rangerRamp - (b.ramp + b.rangerRamp);
    case 'stars':
      return features.starLanes.filter((l) => l.lit).length;
    case 'spinner':
      return c.spinner - b.spinner;
    case 'combo':
      return features.combo;
    case 'bumpers':
      return c.bumper - b.bumper;
    case 'armed':
      return features.jackpotArmed || c.jackpot - b.jackpot > 0 ? 1 : 0;
    case 'multiball':
      return c.multiball - b.multiball;
    case 'modes':
      return modesDone(features) - b.modesDone;
    default:
      return 0;
  }
}

// After every hit, see whether the live order is finished. A finished
// order pays, fills one mark of the ladder, and the next order starts;
// the eighth mark fires the MEGA MODE once a game — and the twelfth
// completed order, after MEGA MODE, fires GRAND ROYALE once a game.
function updateOrder(features, events, now) {
  const order = features.order;
  const def = ORDERS[order.index];
  order.progress = Math.min(def.target, orderProgress(features, def));
  if (order.progress < def.target) return;
  order.completed += 1;
  order.marks = Math.min(MECHA_MARKS, order.completed);
  events.push({ type: 'order', mode: def.name, points: SCORES.orderBonus * features.multiplier, x: 280, y: 200 });
  if (order.marks >= MECHA_MARKS && !features.megaModeDone) {
    features.megaModeDone = true;
    events.push({ type: 'megaMode', points: SCORES.megaMode * features.multiplier, x: 280, y: 330 });
  }
  if (features.megaModeDone && order.completed >= GRAND_ROYALE_ORDERS && !features.royaleDone) {
    features.royaleDone = true;
    features.royaleUntil = now + GRAND_ROYALE_SECONDS;
    events.push({ type: 'grandRoyale', points: SCORES.grandRoyale * features.multiplier, x: 280, y: 330 });
  }
  advanceOrder(features);
}

// A lit ramp mouth or bumper fades on its own; call once a frame. While
// the game is playing the live order's timer runs down, and an expired
// order gives way to the next one with no pay. Returns any events.
export function tickFeatures(features, dt, now, playing) {
  for (const b of features.bumpers) b.flash = Math.max(0, b.flash - dt * 3);
  for (const b of features.brass) b.flash = Math.max(0, b.flash - dt * 3);
  for (const r of features.starLanes) r.flash = Math.max(0, r.flash - dt * 3);
  for (const r of features.giltLanes) r.flash = Math.max(0, r.flash - dt * 3);
  // Royal bank targets rise again a beat after they fall.
  for (const t of features.royalBank) {
    t.flash = Math.max(0, t.flash - dt * 3);
    if (t.down) {
      t.riseIn -= dt;
      if (t.riseIn <= 0) t.down = false;
    }
  }
  for (const r of features.lanes) r.flash = Math.max(0, r.flash - dt * 3);
  for (const t of features.targets) t.flash = Math.max(0, t.flash - dt * 3);
  // Side targets rise again a beat after they fall.
  for (const t of features.sideTargets) {
    t.flash = Math.max(0, t.flash - dt * 3);
    if (t.down) {
      t.riseIn -= dt;
      if (t.riseIn <= 0) t.down = false;
    }
  }
  for (const s of features.slings) s.flash = Math.max(0, s.flash - dt * 3);
  features.mecha.flash = Math.max(0, features.mecha.flash - dt * 3);
  features.spinner.flash = Math.max(0, features.spinner.flash - dt * 3);
  features.spinner.cooldown = Math.max(0, features.spinner.cooldown - dt);
  features.spinner2.flash = Math.max(0, features.spinner2.flash - dt * 3);
  features.spinner2.cooldown = Math.max(0, features.spinner2.cooldown - dt);
  features.mechaRampFlash = Math.max(0, features.mechaRampFlash - dt * 2);
  features.rangerRampFlash = Math.max(0, features.rangerRampFlash - dt * 2);
  if (features.comboTimer > 0) {
    features.comboTimer -= dt;
    if (features.comboTimer <= 0) {
      features.combo = 0;
      features.multiplier = 1;
    }
  }
  const events = [];
  if (playing) {
    features.order.timeLeft -= dt;
    if (features.order.timeLeft <= 0) {
      advanceOrder(features);
      events.push({ type: 'orderExpired', points: 0, x: 280, y: 200 });
    }
  }
  return events;
}

// ------------------------------------------------------------------ hits

// One ball against every feature. Returns the list of events this frame:
// { type, points, x, y } — the game adds the points, plays the sound and
// shows the floating text. `now` is game time in seconds.
export function featureHits(ball, features, now) {
  const events = [];
  // Scoring windows stack: the jackpot window doubles bumpers, and a
  // GRAND ROYALE window doubles everything on top of it.
  const royale = features.royaleUntil > now;
  const mult = (features.jackpotUntil > now ? 2 : 1) * (royale ? 2 : 1);

  for (let i = 0; i < features.bumpers.length; i++) {
    const bumper = features.bumpers[i];
    if (collideCircle(ball, bumper, 520)) {
      bumper.flash = 1;
      registerHit(features, now);
      features.counts.bumper += 1;
      events.push({ type: 'bumper', points: SCORES.bumper * features.multiplier * mult, x: bumper.x, y: bumper.y });
      // Light this royal's letter. All five lit is ROYALE MODE; the
      // letters stay lit until ROYALE COMPLETE clears the whole word.
      if (!bumper.lit) {
        bumper.lit = true;
        features.letters[i] = true;
        if (rangersLit(features) >= 5 && !features.morphPaid) {
          features.morphPaid = true;
          events.push({ type: 'morph', points: SCORES.morph * features.multiplier, x: 280, y: 180 });
        }
      }
    }
  }

  // Brass bumpers: no letter, pure points — a hard kick and 150.
  for (const bumper of features.brass) {
    if (collideCircle(ball, bumper, 520)) {
      bumper.flash = 1;
      registerHit(features, now);
      features.counts.brass += 1;
      events.push({ type: 'brass', points: SCORES.brass * features.multiplier * mult, x: bumper.x, y: bumper.y });
    }
  }

  // The Grand Wheel: a brass disc at the middle of the table. Each hit
  // charges one core lamp; the third fires the MEGA BURST, arms the
  // kickback and completes the GRAND WHEEL mode.
  const mecha = features.mecha;
  if (collideCircle(ball, mecha, 420)) {
    mecha.flash = 1;
    registerHit(features, now);
    features.counts.mecha += 1;
    events.push({ type: 'mecha', points: SCORES.mecha * features.multiplier, x: mecha.x, y: mecha.y });
    features.mechaRings += 1;
    advanceMode(features, events, 'mecha', mecha.x, mecha.y - 40);
    if (features.mechaRings >= 3) {
      features.mechaRings = 0;
      features.kickbackArmed = true;
      events.push({ type: 'mega', points: SCORES.mega * features.multiplier, x: mecha.x, y: mecha.y });
    }
  }

  // The spinners: the ball passes straight through each, spinning the
  // bar and scoring. A short cooldown stops one slow pass paying twice.
  for (const spinner of [features.spinner, features.spinner2]) {
    const def = spinner === features.spinner ? SPINNER : SPINNER2;
    if (spinner.cooldown <= 0) {
      const dSpin = Math.hypot(ball.x - spinner.x, ball.y - spinner.y);
      if (dSpin < spinner.r + ball.radius) {
        spinner.flash = 1;
        spinner.cooldown = def.cooldown;
        spinner.angle += Math.PI;
        registerHit(features, now);
        features.counts.spinner += 1;
        events.push({ type: 'spinner', points: SCORES.spinner * features.multiplier, x: spinner.x, y: spinner.y });
      }
    }
  }

  for (const lane of features.starLanes) {
    if (!lane.lit) {
      const d = Math.hypot(ball.x - lane.x, ball.y - lane.y);
      if (d < lane.r + 11) {
        lane.lit = true;
        lane.flash = 1;
        registerHit(features, now);
        features.counts.lane += 1;
        events.push({ type: 'rollover', points: SCORES.rollover * features.multiplier, x: lane.x, y: lane.y });
        if (features.starLanes.every((l) => l.lit)) {
          // All three stars: bank the STAR BONUS and switch the lanes
          // off for the next round.
          features.starCompletions += 1;
          for (const other of features.starLanes) other.lit = false;
          events.push({ type: 'star', points: SCORES.starBonus, x: 280, y: 120 });
          advanceMode(features, events, 'star', 280, 120);
        }
      }
    }
  }

  // Gilt lanes: light all four for the GILT BONUS, then they switch
  // off for the next round.
  for (const lane of features.giltLanes) {
    if (!lane.lit) {
      const d = Math.hypot(ball.x - lane.x, ball.y - lane.y);
      if (d < lane.r + 11) {
        lane.lit = true;
        lane.flash = 1;
        registerHit(features, now);
        features.counts.gilt += 1;
        events.push({ type: 'rollover', points: SCORES.rollover * features.multiplier, x: lane.x, y: lane.y });
        if (features.giltLanes.every((l) => l.lit)) {
          features.giltCompletions += 1;
          for (const other of features.giltLanes) other.lit = false;
          events.push({ type: 'gilt', points: SCORES.giltBonus, x: 280, y: 700 });
        }
      }
    }
  }

  // Rollover lanes: light both for the LANE BONUS, then they switch off.
  for (const lane of features.lanes) {
    if (!lane.lit) {
      const d = Math.hypot(ball.x - lane.x, ball.y - lane.y);
      if (d < lane.r + 11) {
        lane.lit = true;
        lane.flash = 1;
        registerHit(features, now);
        features.counts.lane += 1;
        events.push({ type: 'rollover', points: SCORES.rollover * features.multiplier, x: lane.x, y: lane.y });
        if (features.lanes.every((l) => l.lit)) {
          for (const other of features.lanes) other.lit = false;
          events.push({ type: 'laneBonus', points: SCORES.laneBonus, x: 280, y: 830 });
        }
      }
    }
  }

  for (const target of features.sideTargets) {
    if (!target.down && collideCircle(ball, target, 60)) {
      target.down = true;
      target.flash = 1;
      target.riseIn = 2.5;
      registerHit(features, now);
      features.counts.sideTarget += 1;
      events.push({ type: 'target', points: SCORES.target * features.multiplier, x: target.x, y: target.y });
    }
  }

  // The Royal Bank: three drop targets in a row, mid-table. Knock all
  // three down for the ROYAL BANK bonus; they pop back up, ready for
  // the next round.
  for (const target of features.royalBank) {
    if (!target.down && collideCircle(ball, target, 60)) {
      target.down = true;
      target.flash = 1;
      target.riseIn = 2.5;
      registerHit(features, now);
      features.counts.royalBank += 1;
      events.push({ type: 'target', points: SCORES.target * features.multiplier, x: target.x, y: target.y });
      if (features.royalBank.every((t) => t.down)) {
        features.royalBankCompletions += 1;
        events.push({ type: 'royalBank', points: SCORES.royalBank, x: 280, y: 745 });
        features.royalBank.forEach((t) => {
          t.down = false;
        });
      }
    }
  }

  for (const target of features.targets) {
    if (!target.down && collideCircle(ball, target, 60)) {
      target.down = true;
      target.flash = 1;
      registerHit(features, now);
      features.counts.target += 1;
      events.push({ type: 'target', points: SCORES.target * features.multiplier, x: target.x, y: target.y });
      if (features.targets.every((t) => t.down)) {
        // All gilt targets down: the grand jackpot is armed. The Grand Ramp
        // pays it out. The targets pop back up after a beat, ready for
        // the next arm.
        features.jackpotArmed = true;
        features.gruntCompletions += 1;
        events.push({ type: 'armed', points: 0, x: 280, y: 330 });
        features.targets.forEach((t) => {
          t.down = false;
        });
        advanceMode(features, events, 'grunt', 280, 350);
      }
    }
  }

  for (const sling of features.slings) {
    for (const seg of sling.segments) {
      const hit = closestOnSegment(ball.x, ball.y, seg);
      if (hit.dist < ball.radius + 6) {
        if (collideSegment(ball, seg, 6, sling.kick)) {
          sling.flash = 1;
          registerHit(features, now);
          features.counts.sling += 1;
          events.push({ type: 'sling', points: SCORES.sling * features.multiplier, x: hit.x, y: hit.y });
        }
        break;
      }
    }
  }

  // The ramps: a fast ball through a mouth rides the ramp and comes back
  // over the top. The Grand Ramp pays the jackpot when it is armed and
  // opens the multiball window; the Royal Ramp pays 500 a ride and
  // counts toward RAMP RUN.
  for (const ramp of [
    { def: MECHA_RAMP, kind: 'mecha', flashKey: 'mechaRampFlash', countKey: 'ramp' },
    { def: RANGER_RAMP, kind: 'ranger', flashKey: 'rangerRampFlash', countKey: 'rangerRamp' },
  ]) {
    const mouth = ramp.def.mouth;
    const dRamp = Math.hypot(ball.x - mouth.x, ball.y - mouth.y);
    if (dRamp < mouth.r && ball.vy < -120 && Math.hypot(ball.vx, ball.vy) > ramp.def.minSpeed) {
      features[ramp.flashKey] = 1;
      registerHit(features, now);
      features.counts[ramp.countKey] += 1;
      // The renderer lifts the ball while it rides the ramp.
      ball.hop = 1;
      ball.x = ramp.def.reentry.x;
      ball.y = ramp.def.reentry.y;
      ball.vx = ramp.def.reentry.vx;
      ball.vy = ramp.def.reentry.vy;
      if (ramp.kind === 'mecha' && features.jackpotArmed) {
        features.jackpotArmed = false;
        features.jackpotUntil = now + MULTIBALL_SECONDS;
        features.counts.jackpot += 1;
        features.counts.multiball += 1;
        events.push({ type: 'jackpot', points: SCORES.jackpot * features.multiplier, x: 280, y: 260 });
        // The jackpot lights the final E of ROYALE. All six lit is
        // ROYALE COMPLETE, and the word clears for the next round.
        features.letters[5] = true;
        if (features.letters.every(Boolean)) {
          features.letters = [false, false, false, false, false, false];
          features.morphPaid = false;
          for (const b of features.bumpers) b.lit = false;
          events.push({ type: 'rangerComplete', points: SCORES.rangerComplete * features.multiplier, x: 280, y: 160 });
        }
      } else if (ramp.kind === 'ranger') {
        features.rangerRides += 1;
        events.push({ type: 'rangerRamp', points: ramp.def.score * features.multiplier, x: mouth.x, y: mouth.y });
        advanceMode(features, events, 'ramp', mouth.x, mouth.y);
      } else {
        events.push({ type: 'ramp', points: ramp.def.score * features.multiplier, x: mouth.x, y: mouth.y });
      }
    }
  }

  updateOrder(features, events, now);
  return events;
}
