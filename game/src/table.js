// Nebula Rush — Cosmic Pinball: table features and scoring rules.
//
// One file, one job: the state of everything on the table that pays — the
// bumpers, the rollover lanes, the drop targets, the slingshots and the
// ramp — and what each hit is worth. Physics reports a touch; this file
// decides whether it pays, how much, and what lights up next.

import {
  BUMPERS,
  CORE,
  SPINNER,
  ROLLOVERS,
  AST_LANES,
  TARGETS,
  SLINGS,
  RAMP,
  COMET_RAMP,
  SCORES,
  MODES,
  MULTIPLIER_MAX,
  COMBO_WINDOW,
  MULTIBALL_SECONDS,
} from './config.js';
import { collideCircle, collideSegment, closestOnSegment } from './physics.js';

// ------------------------------------------------------------------ state

// Fresh feature state: nothing lit, nothing down, no jackpot armed.
export function makeFeatures() {
  return {
    bumpers: BUMPERS.map((b) => ({ ...b, flash: 0 })),
    rollovers: ROLLOVERS.map((r) => ({ ...r, lit: false, flash: 0 })),
    astLanes: AST_LANES.map((r) => ({ ...r, lit: false, flash: 0 })),
    targets: TARGETS.map((t) => ({ ...t, down: false, flash: 0 })),
    slings: SLINGS.map((s) => ({ ...s, flash: 0 })),
    core: { ...CORE, flash: 0 },
    coreRings: 0, // orbit rings lit, 0..3; the third fires the supernova
    spinner: { ...SPINNER, flash: 0, cooldown: 0, angle: 0 },
    rampFlash: 0,
    cometFlash: 0,
    cometRides: 0,
    solCompletions: 0, // how many times S-O-L has banked
    astLit: 0, // how many of A-S-T are lit right now
    kickbackArmed: false, // the next drain is forgiven once, by the kicker
    jackpotArmed: false,
    jackpotUntil: 0, // multiball window end, in game seconds
    combo: 0,
    comboTimer: 0,
    multiplier: 1,
    goldLit: 0, // how many of S-O-L are lit right now
    modes: {
      comet: { progress: 0, done: false },
      core: { progress: 0, done: false },
      ast: { progress: 0, done: false },
      solar: { progress: 0, done: false },
    },
    // Hit counts, for the play-test driver and the HUD.
    counts: { bumper: 0, sling: 0, lane: 0, target: 0, ramp: 0, core: 0, spinner: 0, comet: 0, ast: 0 },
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

// A lit ramp mouth or bumper fades on its own; call once a frame.
export function tickFeatures(features, dt, now) {
  for (const b of features.bumpers) b.flash = Math.max(0, b.flash - dt * 3);
  for (const r of features.rollovers) r.flash = Math.max(0, r.flash - dt * 3);
  for (const r of features.astLanes) r.flash = Math.max(0, r.flash - dt * 3);
  for (const t of features.targets) t.flash = Math.max(0, t.flash - dt * 3);
  for (const s of features.slings) s.flash = Math.max(0, s.flash - dt * 3);
  features.core.flash = Math.max(0, features.core.flash - dt * 3);
  features.spinner.flash = Math.max(0, features.spinner.flash - dt * 3);
  features.spinner.cooldown = Math.max(0, features.spinner.cooldown - dt);
  features.rampFlash = Math.max(0, features.rampFlash - dt * 2);
  features.cometFlash = Math.max(0, features.cometFlash - dt * 2);
  if (features.comboTimer > 0) {
    features.comboTimer -= dt;
    if (features.comboTimer <= 0) {
      features.combo = 0;
      features.multiplier = 1;
    }
  }
}

// ------------------------------------------------------------------ hits

// One ball against every feature. Returns the list of events this frame:
// { type, points, x, y } — the game adds the points, plays the sound and
// shows the floating text. `now` is game time in seconds.
export function featureHits(ball, features, now) {
  const events = [];
  const mult = features.jackpotUntil > now ? 2 : 1; // jackpot window doubles bumpers

  for (const bumper of features.bumpers) {
    if (collideCircle(ball, bumper, 520)) {
      bumper.flash = 1;
      registerHit(features, now);
      features.counts.bumper += 1;
      events.push({ type: 'bumper', points: SCORES.bumper * features.multiplier * mult, x: bumper.x, y: bumper.y });
    }
  }

  // The Nebula Core: a planet-sized bumper at the middle of the table.
  // Each hit lights one orbit ring; the third ring fires the SUPERNOVA,
  // arms the kickback and completes the NEBULA CORE mode.
  const core = features.core;
  if (collideCircle(ball, core, 420)) {
    core.flash = 1;
    registerHit(features, now);
    features.counts.core += 1;
    events.push({ type: 'core', points: SCORES.core * features.multiplier, x: core.x, y: core.y });
    features.coreRings += 1;
    advanceMode(features, events, 'core', core.x, core.y - 40);
    if (features.coreRings >= 3) {
      features.coreRings = 0;
      features.kickbackArmed = true;
      events.push({ type: 'supernova', points: SCORES.supernova * features.multiplier, x: core.x, y: core.y });
    }
  }

  // The spinner: the ball passes straight through it, spinning the bar
  // and scoring. A short cooldown stops one slow pass paying twice.
  const spinner = features.spinner;
  if (spinner.cooldown <= 0) {
    const dSpin = Math.hypot(ball.x - spinner.x, ball.y - spinner.y);
    if (dSpin < spinner.r + ball.radius) {
      spinner.flash = 1;
      spinner.cooldown = SPINNER.cooldown;
      spinner.angle += Math.PI;
      registerHit(features, now);
      features.counts.spinner += 1;
      events.push({ type: 'spinner', points: SCORES.spinner * features.multiplier, x: spinner.x, y: spinner.y });
    }
  }

  for (const lane of features.rollovers) {
    if (!lane.lit) {
      const d = Math.hypot(ball.x - lane.x, ball.y - lane.y);
      if (d < lane.r + 11) {
        lane.lit = true;
        lane.flash = 1;
        features.goldLit += 1;
        registerHit(features, now);
        features.counts.lane += 1;
        events.push({ type: 'rollover', points: SCORES.rollover * features.multiplier, x: lane.x, y: lane.y });
        if (features.goldLit >= features.rollovers.length) {
          // S-O-L complete: bank the SOLAR bonus, raise the multiplier,
          // and switch the lanes off for the next round.
          features.goldLit = 0;
          features.solCompletions += 1;
          for (const other of features.rollovers) other.lit = false;
          events.push({ type: 'gold', points: SCORES.goldBonus, x: 280, y: 120 });
          advanceMode(features, events, 'solar', 280, 120);
        }
      }
    }
  }

  // The asteroid lanes: same game as S-O-L, lower down the table. Light
  // A-S-T for the ASTEROID bonus and the ASTEROID RUN mode.
  for (const lane of features.astLanes) {
    if (!lane.lit) {
      const d = Math.hypot(ball.x - lane.x, ball.y - lane.y);
      if (d < lane.r + 11) {
        lane.lit = true;
        lane.flash = 1;
        features.astLit += 1;
        registerHit(features, now);
        features.counts.ast += 1;
        if (!features.modes.ast.done) features.modes.ast.progress = features.astLit;
        events.push({ type: 'rollover', points: SCORES.rollover * features.multiplier, x: lane.x, y: lane.y });
        if (features.astLit >= features.astLanes.length) {
          features.astLit = 0;
          for (const other of features.astLanes) other.lit = false;
          events.push({ type: 'asteroid', points: SCORES.asteroidBonus, x: 280, y: 500 });
          const ev = completeMode(features, 'ast', 280, 500);
          if (ev) events.push(ev);
        }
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
        // I-O-N all down: the nova is armed. The wormhole pays it out.
        features.jackpotArmed = true;
        events.push({ type: 'armed', points: 0, x: 280, y: 330 });
        // The targets pop back up after a beat, ready for the next arm.
        features.targets.forEach((t) => {
          t.down = false;
        });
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
  // over the top. The wormhole pays the nova jackpot when it is armed and
  // opens the multiball window; the comet loop pays 500 a ride and counts
  // toward COMET CHASE.
  for (const ramp of [
    { def: RAMP, kind: 'wormhole', flashKey: 'rampFlash', countKey: 'ramp' },
    { def: COMET_RAMP, kind: 'comet', flashKey: 'cometFlash', countKey: 'comet' },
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
      if (ramp.kind === 'wormhole' && features.jackpotArmed) {
        features.jackpotArmed = false;
        features.jackpotUntil = now + MULTIBALL_SECONDS;
        events.push({ type: 'jackpot', points: SCORES.jackpot * features.multiplier, x: 280, y: 260 });
      } else if (ramp.kind === 'comet') {
        features.cometRides += 1;
        events.push({ type: 'comet', points: ramp.def.score * features.multiplier, x: mouth.x, y: mouth.y });
        advanceMode(features, events, 'comet', mouth.x, mouth.y);
      } else {
        events.push({ type: 'ramp', points: ramp.def.score * features.multiplier, x: mouth.x, y: mouth.y });
      }
    }
  }

  return events;
}
