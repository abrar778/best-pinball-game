// Nebula Rush — Cosmic Pinball: table features and scoring rules.
//
// One file, one job: the state of everything on the table that pays — the
// bumpers, the rollover lanes, the drop targets, the slingshots and the
// ramp — and what each hit is worth. Physics reports a touch; this file
// decides whether it pays, how much, and what lights up next.

import {
  BUMPERS,
  ROLLOVERS,
  TARGETS,
  SLINGS,
  RAMP,
  SCORES,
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
    targets: TARGETS.map((t) => ({ ...t, down: false, flash: 0 })),
    slings: SLINGS.map((s) => ({ ...s, flash: 0 })),
    rampFlash: 0,
    jackpotArmed: false,
    jackpotUntil: 0, // multiball window end, in game seconds
    combo: 0,
    comboTimer: 0,
    multiplier: 1,
    goldLit: 0, // how many of G-O-L are lit right now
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

// A lit ramp mouth or bumper fades on its own; call once a frame.
export function tickFeatures(features, dt, now) {
  for (const b of features.bumpers) b.flash = Math.max(0, b.flash - dt * 3);
  for (const r of features.rollovers) r.flash = Math.max(0, r.flash - dt * 3);
  for (const t of features.targets) t.flash = Math.max(0, t.flash - dt * 3);
  for (const s of features.slings) s.flash = Math.max(0, s.flash - dt * 3);
  features.rampFlash = Math.max(0, features.rampFlash - dt * 2);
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
      events.push({ type: 'bumper', points: SCORES.bumper * features.multiplier * mult, x: bumper.x, y: bumper.y });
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
        events.push({ type: 'rollover', points: SCORES.rollover * features.multiplier, x: lane.x, y: lane.y });
        if (features.goldLit >= features.rollovers.length) {
          // S-O-L complete: bank the SOLAR bonus, raise the multiplier,
          // and switch the lanes off for the next round.
          features.goldLit = 0;
          for (const other of features.rollovers) other.lit = false;
          events.push({ type: 'gold', points: SCORES.goldBonus, x: 280, y: 120 });
        }
      }
    }
  }

  for (const target of features.targets) {
    if (!target.down && collideCircle(ball, target, 60)) {
      target.down = true;
      target.flash = 1;
      registerHit(features, now);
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
          events.push({ type: 'sling', points: SCORES.sling * features.multiplier, x: hit.x, y: hit.y });
        }
        break;
      }
    }
  }

  // The ramp: a fast ball through its mouth rides the wormhole and comes
  // back over the top. If the nova is armed, the wormhole pays it out and
  // opens the multiball window.
  const mouth = RAMP.mouth;
  const dRamp = Math.hypot(ball.x - mouth.x, ball.y - mouth.y);
  if (dRamp < mouth.r && ball.vy < -120 && Math.hypot(ball.vx, ball.vy) > RAMP.minSpeed) {
    features.rampFlash = 1;
    registerHit(features, now);
    // The renderer lifts the ball while it rides the wormhole.
    ball.hop = 1;
    ball.x = RAMP.reentry.x;
    ball.y = RAMP.reentry.y;
    ball.vx = RAMP.reentry.vx;
    ball.vy = RAMP.reentry.vy;
    if (features.jackpotArmed) {
      features.jackpotArmed = false;
      features.jackpotUntil = now + MULTIBALL_SECONDS;
      events.push({ type: 'jackpot', points: SCORES.jackpot * features.multiplier, x: 280, y: 260 });
    } else {
      events.push({ type: 'ramp', points: SCORES.ramp * features.multiplier, x: mouth.x, y: mouth.y });
    }
  }

  return events;
}
