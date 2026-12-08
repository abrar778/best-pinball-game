// Ranger Rush — Mecha Ranger Pinball: table geometry and tuning.
//
// One file, one job: every number that shapes the table lives here, so the
// physics, the table features and the renderer all read the same table.
// Coordinates are table-local: x runs 0..TABLE_W left to right, y runs
// 0..TABLE_H top to bottom, gravity pulls +y. The renderer maps table space
// onto the 3D scene; the physics never sees a pixel of screen space.
//
// The model is Lantern Harbour's: a tall vertical table with a mission
// card, a current order with a timer, a TO BEAT score chase and a
// progression ladder — rethemed as an original five-ranger squad and its
// combining mecha robot. No names, characters or art are borrowed from any
// commercial ranger show: the squad, the robot and the villains here are
// our own.

export const TABLE_W = 560;
export const TABLE_H = 700;

export const BALL_RADIUS = 11;
export const GRAVITY = 1500; // px per second squared
export const MAX_BALL_SPEED = 1600; // the launch is the fastest the ball goes
export const WALL_BOUNCE = 0.35; // wall restitution
export const AIR_DRAG = 0.12; // per second, keeps long flights honest

export const BALLS_PER_GAME = 3;
// Launch speeds. The ball banks off the arch chord at the top of the lane
// (y ~95) and must arrive there moving: at 1,440 it arrives near -550
// px/s and banks left over the divider into the bumpers; any slower and
// it stalls on the chord and falls back into the lane, any faster and it
// rockets across the top into the left wall.
export const PLUNGE_MIN = 1440; // launch speed, weakest charge
export const PLUNGE_MAX = 1520; // launch speed, full charge
export const BALL_SAVE_SECONDS = 6; // drains inside this window are forgiven

// ------------------------------------------------------------------ walls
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
  { x1: 8, y1: 140, x2: 8, y2: 600 },
  { x1: 552, y1: 140, x2: 552, y2: 688 },
  // Plunger lane divider: the lane is the strip between x=512 and x=552.
  // It runs all the way to the lane floor so a resting ball cannot slip
  // out from under it into the playfield.
  { x1: 512, y1: 140, x2: 512, y2: 688 },
  // The lane floor the served ball rests on before a launch.
  { x1: 512, y1: 688, x2: 552, y2: 688 },
  // Slanted bottom guides that feed balls onto the flippers. The right
  // guide starts at the divider, never at the right wall: a guide from
  // the wall would cross the plunger lane and block every launch.
  { x1: 8, y1: 600, x2: 160, y2: 672 },
  { x1: 512, y1: 600, x2: 400, y2: 672 },
  ...archSegments(),
];

// ------------------------------------------------------------------ flippers

export const FLIPPER_LENGTH = 85;
export const FLIPPER_RADIUS = 11; // thickness of the flipper capsule
export const FLIPPER_SWING = (50 * Math.PI) / 180; // rest -> up, in radians
export const FLIPPER_SPEED = 32; // radians per second while swinging
export const FLIPPER_REST_DIP = (25 * Math.PI) / 180; // rest tip hangs below horizontal

export const LEFT_FLIPPER = { px: 235, py: 650, side: -1 };
export const RIGHT_FLIPPER = { px: 325, py: 650, side: 1 };

// The ball rests here in the plunger lane before a launch.
export const PLUNGER_SPOT = { x: 532, y: 665 };

// ------------------------------------------------------------------ features

// Ranger bumpers: five heroes, one per colour, spelling R-A-N-G-E. Hit
// one to light its ranger; light all five and the squad morphs — MORPH
// MODE pays 2,500 and the letters reset for the next round. The sixth
// letter, the final R of RANGER, lights only when the mecha jackpot fires.
export const RANGER_BUMPERS = [
  { x: 170, y: 195, r: 26, score: 100, letter: 'R', color: 0xe53935 },
  { x: 280, y: 155, r: 26, score: 100, letter: 'A', color: 0x1e88e5 },
  { x: 390, y: 195, r: 26, score: 100, letter: 'N', color: 0xfdd835 },
  { x: 105, y: 250, r: 26, score: 100, letter: 'G', color: 0xec407a },
  { x: 455, y: 330, r: 26, score: 100, letter: 'E', color: 0x37474f },
];

// The letters of RANGER, in panel order. The first five come from the
// bumpers above; the last one lights on a mecha jackpot.
export const RANGER_LETTERS = ['R', 'A', 'N', 'G', 'E', 'R'];

// The Mecha: a combining robot at the middle of the table. Each hit
// charges one of its three core lamps; the third fires the MEGA BURST
// (+2,500) and arms the kickback.
export const MECHA = { x: 280, y: 330, r: 30, score: 150, megaScore: 2500 };

// The spinner: a bar the ball spins through on the way down the middle.
// A pass scores; it spins freely, so it never blocks the ball.
export const SPINNER = { x: 280, y: 470, r: 14, score: 100, cooldown: 0.4 };

// Star lanes: three glowing rings across the top. Light all three for
// the STAR BONUS.
export const STAR_LANES = [
  { x: 140, y: 96, r: 17 },
  { x: 280, y: 88, r: 17 },
  { x: 420, y: 96, r: 17 },
];

// Grunt targets on the left wall: knock all three down to arm the mecha
// jackpot, then ride the Mecha Ramp to cash it.
export const GRUNT_TARGETS = [
  { x: 46, y: 300, r: 15 },
  { x: 46, y: 350, r: 15 },
  { x: 46, y: 400, r: 15 },
];

// Slingshot faces: two segments each, they kick the ball and pay 50.
export const SLINGS = [
  {
    segments: [
      { x1: 96, y1: 540, x2: 168, y2: 566 },
      { x1: 168, y1: 566, x2: 96, y2: 606 },
    ],
    kick: 420,
    score: 50,
  },
  {
    segments: [
      { x1: 464, y1: 540, x2: 392, y2: 566 },
      { x1: 392, y1: 566, x2: 464, y2: 606 },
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

// The Ranger Ramp: a second ramp on the upper left, a mirror of the
// mecha ramp. It pays 500 a ride and counts toward the RAMP RUN mode;
// only the mecha ramp pays the jackpot.
export const RANGER_RAMP = {
  mouth: { x: 92, y: 180, r: 30 },
  minSpeed: 480,
  score: 500,
  reentry: { x: 260, y: 64, vx: -170, vy: 260 },
};

// ------------------------------------------------------------------ scoring

export const SCORES = {
  bumper: 100,
  sling: 50,
  rollover: 150,
  target: 250,
  ramp: 500,
  jackpot: 5000,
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
// (3 ranger-ramp rides), MECHA CORE (3 robot charges), GRUNT PATROL
// (grunts cleared twice) and STAR BURST (star lanes completed twice).
export const MODES = {
  ramp: { name: 'RAMP RUN', total: 3 },
  mecha: { name: 'MECHA CORE', total: 3 },
  grunt: { name: 'GRUNT PATROL', total: 2 },
  star: { name: 'STAR BURST', total: 2 },
};

// Twelve orders, the mission system: one order is live at a time, with a
// timer. Finish it in time for the order bonus; let the timer run out and
// the next order takes its place. `kind` names what the order counts and
// `target` how many; progress is measured from the counters at the
// moment the order starts, except for state kinds (rangers, stars,
// combo, armed, modes) which read the live state.
export const ORDER_SECONDS = 45; // seconds to finish a live order
export const MECHA_MARKS = 8; // completed orders fill the ladder; 8 is MEGA MODE
export const ORDERS = [
  { name: 'MORPH UP', objective: 'Light 2 rangers', kind: 'rangers', target: 2 },
  { name: 'MECHA CALL', objective: 'Hit the robot 2×', kind: 'mecha', target: 2 },
  { name: 'GRUNT PATROL', objective: 'Drop 2 grunts', kind: 'grunts', target: 2 },
  { name: 'RAMP RUN', objective: 'Ride any ramp', kind: 'ramps', target: 1 },
  { name: 'STAR LANES', objective: 'Light 2 star lanes', kind: 'stars', target: 2 },
  { name: 'SPIN CYCLE', objective: '5 spinner passes', kind: 'spinner', target: 5 },
  { name: 'COMBO ×3', objective: 'Reach a 3-hit combo', kind: 'combo', target: 3 },
  { name: 'BUMPER RALLY', objective: '8 bumper hits', kind: 'bumpers', target: 8 },
  { name: 'RANGER RALLY', objective: 'Light 4 rangers', kind: 'rangers', target: 4 },
  { name: 'JACKPOT HUNT', objective: 'Arm the mecha jackpot', kind: 'armed', target: 1 },
  { name: 'MULTIBALL', objective: 'Trigger multiball', kind: 'multiball', target: 1 },
  { name: 'MEGA MODE', objective: 'Complete any 2 modes', kind: 'modes', target: 2 },
];

export const MULTIPLIER_MAX = 5; // combo raises the multiplier, at most 5x
export const COMBO_WINDOW = 3.5; // seconds a combo stays alive without a hit
export const MULTIBALL_SECONDS = 20; // jackpot window: bumpers pay double
