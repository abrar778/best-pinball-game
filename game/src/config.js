// Mahogany Royale — Grand Hall Pinball: table geometry and tuning.
//
// One file, one job: every number that shapes the table lives here, so the
// physics, the table features and the renderer all read the same table.
// Coordinates are table-local: x runs 0..TABLE_W left to right, y runs
// 0..TABLE_H top to bottom, gravity pulls +y. The renderer maps table space
// onto the 3D scene; the physics never sees a pixel of screen space.
//
// The model is a tall vertical table, built long like the great hall
// tables: a bumper cluster at the top, a brass Grand Wheel at the middle,
// ramps and loops down both flanks, gilt target banks on both walls, two
// spinners, rollover lanes and slings above the flippers. The theme is an
// original luxurious wood hall — mahogany, brass and gold, no borrowed
// names, characters or art. The five jewel bumpers spell R-O-Y-A-L; the
// final E of ROYALE lights only when the grand jackpot fires.

export const TABLE_W = 560;
export const TABLE_H = 1060;

export const BALL_RADIUS = 13;
export const GRAVITY = 1500; // px per second squared
export const MAX_BALL_SPEED = 2000; // the launch is the fastest the ball goes
export const WALL_BOUNCE = 0.35; // wall restitution
export const AIR_DRAG = 0.12; // per second, keeps long flights honest

export const BALLS_PER_GAME = 3;

// TIME RUSH: beat the clock instead of the ball count. Ninety seconds
// on the clock; balls are free while it runs, and the game ends only
// when the time runs out.
export const TIME_RUSH_SECONDS = 90;

// BUY BALL: spend points for one more ball, mid-game. It costs 5,000
// points a ball, at most 3 bought a game — so a game tops out at 6
// balls. The hall sells balls, not wins: buying never pays for itself
// unless the player scores with the ball.
export const BUY_BALL_COST = 5000;
export const BUY_BALL_MAX = 3;
// Launch speeds. The ball climbs ~940px from the plunger to the arch
// chord at the top (y ~95) and must arrive there moving: at 1,760 it
// arrives near -550 px/s and banks left over the divider into the
// bumpers; any slower and it stalls on the chord and falls back into the
// lane, any faster and it rockets across the top into the left wall.
export const PLUNGE_MIN = 1760; // launch speed, weakest charge
export const PLUNGE_MAX = 1860; // launch speed, full charge
export const BALL_SAVE_SECONDS = 6; // drains inside this window are forgiven

// GALA HOUR: the Midnight Gala strikes on a timer — the first gala
// 45 seconds into a game, then every 60 seconds, 15 seconds of double
// points on everything. It is the night playing along with the player.
export const GALA_FIRST_SECONDS = 45;
export const GALA_INTERVAL_SECONDS = 60;
export const GALA_DURATION_SECONDS = 15;
//
// The table is a list of wall segments. The top is a half-ellipse arch, the
// sides are straight, the bottom is two slanted guides that feed the
// flippers, and a divider on the right makes the plunger lane.

export function archSegments() {
  const cx = TABLE_W / 2;
  const cy = 140;
  const rx = TABLE_W / 2 - 8;
  const ry = 140;
  const points = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI + (Math.PI * i) / steps; // 180deg .. 360deg
    points.push({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) });
  }
  const walls = [];
  for (let i = 0; i + 1 < points.length; i++) {
    walls.push({ x1: points[i].x, y1: points[i].y, x2: points[i + 1].x, y2: points[i + 1].y });
  }
  return walls;
}

export const WALLS = [
  // Left and right side walls, from the arch down to the guides.
  { x1: 8, y1: 140, x2: 8, y2: 940 },
  { x1: 552, y1: 140, x2: 552, y2: 1028 },
  // Plunger lane divider: the lane is the strip between x=512 and x=552.
  // It runs all the way to the lane floor so a resting ball cannot slip
  // out from under it into the playfield.
  { x1: 512, y1: 140, x2: 512, y2: 1028 },
  // The lane floor the served ball rests on before a launch.
  { x1: 512, y1: 1028, x2: 552, y2: 1028 },
  // Slanted bottom guides that feed balls onto the flippers. The right
  // guide starts at the divider, never at the right wall: a guide from
  // the wall would cross the plunger lane and block every launch.
  { x1: 8, y1: 940, x2: 160, y2: 1012 },
  { x1: 512, y1: 940, x2: 400, y2: 1012 },
  ...archSegments(),
];

// ------------------------------------------------------------------ flippers

export const FLIPPER_LENGTH = 85;
export const FLIPPER_RADIUS = 11; // thickness of the flipper capsule
export const FLIPPER_SWING = (50 * Math.PI) / 180; // rest -> up, in radians
export const FLIPPER_SPEED = 32; // radians per second while swinging
export const FLIPPER_REST_DIP = (25 * Math.PI) / 180; // rest tip hangs below horizontal

export const LEFT_FLIPPER = { px: 235, py: 990, side: -1 };
export const RIGHT_FLIPPER = { px: 325, py: 990, side: 1 };

// The ball rests here in the plunger lane before a launch.
export const PLUNGER_SPOT = { x: 532, y: 1005 };

// ------------------------------------------------------------------ features

// Brass-royal bumpers: five royals in one warm family — muted garnet,
// amber, gold, copper and bronze — so the table reads as one elegant
// mahogany-and-brass hall, never a rainbow. Hit one to light its royal;
// light all five and the hall goes ROYALE MODE — +2,500 and the letters
// reset for the next round. The sixth letter, the final E of ROYALE,
// lights only when the grand jackpot fires.
export const RANGER_BUMPERS = [
  { x: 280, y: 168, r: 26, score: 100, letter: 'R', color: 0x8e3b2a },
  { x: 150, y: 220, r: 26, score: 100, letter: 'O', color: 0xb07f24 },
  { x: 410, y: 220, r: 26, score: 100, letter: 'Y', color: 0xd4a017 },
  { x: 95, y: 310, r: 26, score: 100, letter: 'A', color: 0x9c6b30 },
  { x: 455, y: 335, r: 26, score: 100, letter: 'L', color: 0x7d6a35 },
];

// The letters of ROYALE, in panel order. The first five come from the
// bumpers above; the last one lights on a grand jackpot.
export const RANGER_LETTERS = ['R', 'O', 'Y', 'A', 'L', 'E'];

// Brass bumpers: a second, lower pair with no letter — pure points, 150 a
// hit, so the middle of the table never goes quiet — plus a third pair
// low on the table, flanking the spinner, so the mid-lower table stays
// alive too.
export const BRASS_BUMPERS = [
  { x: 150, y: 430, r: 22, score: 150 },
  { x: 410, y: 430, r: 22, score: 150 },
  { x: 120, y: 745, r: 20, score: 150 },
  { x: 440, y: 745, r: 20, score: 150 },
];

// The Grand Wheel: a great brass disc at the middle of the table, the
// hall's centerpiece. Each hit charges one of its three lamps; the third
// fires the MEGA BURST (+2,500) and arms the kickback.
export const MECHA = { x: 280, y: 640, r: 34, score: 150, megaScore: 2500 };

// The spinners: brass bars the ball spins through on the way down — one
// high in the middle, one low between the slings. A pass scores; each
// spins freely, so neither ever blocks the ball.
export const SPINNER = { x: 280, y: 790, r: 14, score: 100, cooldown: 0.4 };
export const SPINNER2 = { x: 280, y: 885, r: 14, score: 100, cooldown: 0.4 };

// Gilt lanes: four glowing rings across the mid-table, spelling G-I-L-T.
// Light all four for the GILT BONUS. They sit between the wheel and the
// spinner, so the long bare stretch of planks has a row of lights to aim at.
export const GILT_LANES = [
  { x: 160, y: 700, r: 13, letter: 'G' },
  { x: 240, y: 700, r: 13, letter: 'I' },
  { x: 320, y: 700, r: 13, letter: 'L' },
  { x: 400, y: 700, r: 13, letter: 'T' },
];

// The Royal Bank: three gilt drop targets in a row across the mid-table,
// between the low brass bumpers. Knock all three down for the ROYAL BANK
// bonus; they pop back up, ready for the next round.
export const ROYAL_BANK = [
  { x: 200, y: 745, r: 13 },
  { x: 280, y: 745, r: 13 },
  { x: 360, y: 745, r: 13 },
];

// Star lanes: three glowing rings across the top. Light all three for
// the STAR BONUS.
export const STAR_LANES = [
  { x: 120, y: 92, r: 17 },
  { x: 280, y: 84, r: 17 },
  { x: 440, y: 92, r: 17 },
];

// Rollover lanes: a pair of gold rings low on the table, above the
// slings. Light both for the LANE BONUS.
export const LANES = [
  { x: 120, y: 830, r: 15 },
  { x: 440, y: 830, r: 15 },
];

// Gilt targets on the left wall: knock all three down to arm the grand
// jackpot, then ride the Grand Ramp to cash it.
export const GRUNT_TARGETS = [
  { x: 46, y: 520, r: 15 },
  { x: 46, y: 570, r: 15 },
  { x: 46, y: 620, r: 15 },
];

// Gilt targets on the right wall, inside the playfield: standalone
// targets worth 250 each. They fall flat when hit and rise again after a
// beat, ready for the next shot.
export const SIDE_TARGETS = [
  { x: 478, y: 520, r: 14 },
  { x: 478, y: 570, r: 14 },
  { x: 478, y: 620, r: 14 },
];

// Slingshot faces: two segments each, they kick the ball and pay 50.
export const SLINGS = [
  {
    segments: [
      { x1: 96, y1: 880, x2: 168, y2: 906 },
      { x1: 168, y1: 906, x2: 96, y2: 946 },
    ],
    kick: 420,
    score: 50,
  },
  {
    segments: [
      { x1: 464, y1: 880, x2: 392, y2: 906 },
      { x1: 392, y1: 906, x2: 464, y2: 946 },
    ],
    kick: 420,
    score: 50,
  },
];

// The ramps: a sensor at each mouth. A fast ball through the mouth scores
// and rides the (drawn) ramp back to the top of the table.
export const MECHA_RAMP = {
  mouth: { x: 468, y: 262, r: 30 },
  minSpeed: 480,
  score: 500,
  jackpotScore: 5000,
  // Where the ball re-enters after riding the ramp, and how fast.
  reentry: { x: 300, y: 64, vx: 170, vy: 260 },
};

// The Royal Ramp: a second ramp on the upper left, a mirror of the
// grand ramp. It pays 500 a ride and counts toward the RAMP RUN mode;
// only the grand ramp pays the jackpot.
export const RANGER_RAMP = {
  mouth: { x: 92, y: 180, r: 30 },
  minSpeed: 480,
  score: 500,
  reentry: { x: 260, y: 64, vx: -170, vy: 260 },
};

// ------------------------------------------------------------------ scoring

export const SCORES = {
  bumper: 100,
  brass: 150,
  sling: 50,
  rollover: 150,
  laneBonus: 750,
  target: 250,
  giltBonus: 1000,
  royalBank: 1500,
  ramp: 500,
  jackpot: 5000,
  grandRoyale: 25000,
  skillShot: 2500,
  extraBall: 0, // the extra ball is the prize, not points
  starBonus: 1000,
  mecha: 150,
  mega: 2500,
  morph: 2500,
  spinner: 100,
  modeBonus: 2000,
  orderBonus: 2000,
  rangerComplete: 5000,
  megaMode: 10000,
};

// Four modes, each completed once a game for the mode bonus: RAMP RUN
// (3 royal-ramp rides), GRAND WHEEL (3 wheel charges), GILT PATROL
// (gilt targets cleared twice) and STAR BURST (star lanes completed twice).
export const MODES = {
  ramp: { name: 'RAMP RUN', total: 3 },
  mecha: { name: 'GRAND WHEEL', total: 3 },
  grunt: { name: 'GILT PATROL', total: 2 },
  star: { name: 'STAR BURST', total: 2 },
};

// Twelve orders, the mission system: one order is live at a time, with a
// timer. Finish it in time for the order bonus; let the timer run out and
// the next order takes its place. `kind` names what the order counts and
// `target` how many; progress is measured from the counters at the
// moment the order starts, except for state kinds (royals, stars,
// combo, armed, modes) which read the live state.
export const ORDER_SECONDS = 45; // seconds to finish a live order
export const MECHA_MARKS = 8; // completed orders fill the ladder; 8 is MEGA MODE
export const ORDERS = [
  { name: 'ROYALE UP', objective: 'Light 2 royals', kind: 'rangers', target: 2 },
  { name: 'WHEEL CALL', objective: 'Hit the wheel 2×', kind: 'mecha', target: 2 },
  { name: 'GILT PATROL', objective: 'Drop 2 gilt targets', kind: 'grunts', target: 2 },
  { name: 'RAMP RUN', objective: 'Ride any ramp', kind: 'ramps', target: 1 },
  { name: 'STAR LANES', objective: 'Light 2 star lanes', kind: 'stars', target: 2 },
  { name: 'SPIN CYCLE', objective: '5 spinner passes', kind: 'spinner', target: 5 },
  { name: 'COMBO ×3', objective: 'Reach a 3-hit combo', kind: 'combo', target: 3 },
  { name: 'BUMPER RALLY', objective: '8 bumper hits', kind: 'bumpers', target: 8 },
  { name: 'ROYALE RALLY', objective: 'Light 4 royals', kind: 'rangers', target: 4 },
  { name: 'JACKPOT HUNT', objective: 'Arm the grand jackpot', kind: 'armed', target: 1 },
  { name: 'MULTIBALL', objective: 'Trigger multiball', kind: 'multiball', target: 1 },
  { name: 'MEGA MODE', objective: 'Complete any 2 modes', kind: 'modes', target: 2 },
];

export const MULTIPLIER_MAX = 5; // combo raises the multiplier, at most 5x
export const COMBO_WINDOW = 3.5; // seconds a combo stays alive without a hit
export const MULTIBALL_SECONDS = 20; // jackpot window: bumpers pay double

// SKILL SHOT: launch with the plunger held in the gold zone — a
// 0.60..0.80 charge — and the hall pays 2,500 for a perfect launch.
// Under the zone the ball is weak, over it the launch is wild, and
// neither pays: only a held, measured launch earns the shot.
export const SKILL_ZONE_MIN = 0.6;
export const SKILL_ZONE_MAX = 0.8;
export const SKILL_SHOT_SCORE = 2500;

// EXTRA BALL: completing R-O-Y-A-L-E earns a fresh ball as well as the
// 5,000 — at most two extra balls a game, so a game tops out at eight
// balls with the three bought ones.
export const EXTRA_BALL_MAX = 2;

// GRAND ROYALE: the mode past MEGA MODE. After the 8-mark MEGA MODE,
// every further completed order keeps counting; the twelfth completed
// order fires GRAND ROYALE — +25,000 and thirty seconds where every
// point on the table pays double.
export const GRAND_ROYALE_ORDERS = 12;
export const GRAND_ROYALE_SECONDS = 30;
export const GRAND_ROYALE_SCORE = 25000;
