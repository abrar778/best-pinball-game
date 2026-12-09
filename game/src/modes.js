// Mahogany Royale — Grand Hall Pinball: the mode rules.
//
// One file, one job: the pure decisions behind the two modes — NORMAL
// (three balls, buy more with points) and TIME RUSH (ninety seconds,
// balls are free, the clock ends the game). Pure functions only, no DOM
// and no game state: the game calls them, and the Node tests prove them.

import { BUY_BALL_COST, BUY_BALL_MAX, TIME_RUSH_SECONDS, SKILL_ZONE_MIN, SKILL_ZONE_MAX, SKILL_SHOT_SCORE } from './config.js';

export const MODES = {
  NORMAL: 'normal',
  TIME: 'time',
};

export const TIME_RUSH_LABEL = 'TIME RUSH';

// mm:ss for the HUD clock: 90 -> "01:30", 5 -> "00:05".
export function formatTime(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// One tick of the clock: the time left after `dt` seconds of play.
export function nextTimeLeft(timeLeft, dt) {
  return Math.max(0, timeLeft - dt);
}

// May the player buy a ball? Only in NORMAL mode, only while playing,
// only three bought a game, only with 5,000 points in hand.
export function canBuyBall(mode, state, paused, score, boughtBalls) {
  if (mode === MODES.TIME) return { ok: false, why: 'time' };
  if (state !== 'playing' && state !== 'ready') return { ok: false, why: 'state' };
  if (paused) return { ok: false, why: 'paused' };
  if (boughtBalls >= BUY_BALL_MAX) return { ok: false, why: 'cap' };
  if (score < BUY_BALL_COST) return { ok: false, why: 'broke' };
  return { ok: true, why: null };
}

// What a drain means: in TIME RUSH with time left, the hall serves a
// fresh ball and the game goes on; otherwise the ball is spent.
export function drainOutcome(mode, timeLeft) {
  if (mode === MODES.TIME && timeLeft > 0) return 'reserve';
  return 'spent';
}

// SKILL SHOT: a plunger launch held in the gold zone (0.60..0.80
// charge) pays 2,500. A weak launch or a wild full-power launch pays
// nothing — only a measured launch earns it. Pure, so the Node tests
// prove the zone's edges.
export function skillShot(charge) {
  if (typeof charge !== 'number' || !Number.isFinite(charge)) return { ok: false, points: 0 };
  if (charge >= SKILL_ZONE_MIN && charge <= SKILL_ZONE_MAX) {
    return { ok: true, points: SKILL_SHOT_SCORE };
  }
  return { ok: false, points: 0 };
}

export { TIME_RUSH_SECONDS };
