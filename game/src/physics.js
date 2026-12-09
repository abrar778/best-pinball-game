// Mahogany Royale — Grand Hall Pinball: physics.
//
// One file, one job: the ball, the walls, the flippers and every collision
// between them. Nothing here draws or scores; it only moves circles and
// segments and reports what they touched, so the table rules can react.

import {
  BALL_RADIUS,
  GRAVITY,
  MAX_BALL_SPEED,
  WALL_BOUNCE,
  AIR_DRAG,
  FLIPPER_LENGTH,
  FLIPPER_RADIUS,
  FLIPPER_SWING,
  FLIPPER_SPEED,
  FLIPPER_REST_DIP,
  LEFT_FLIPPER,
  RIGHT_FLIPPER,
} from './config.js';

// ------------------------------------------------------------------ the ball

export function makeBall(x, y, vx = 0, vy = 0) {
  return { x, y, vx, vy, radius: BALL_RADIUS, resting: false, spin: 0 };
}

export function ballSpeed(ball) {
  return Math.hypot(ball.vx, ball.vy);
}

function clampSpeed(ball) {
  const speed = ballSpeed(ball);
  if (speed > MAX_BALL_SPEED) {
    ball.vx = (ball.vx / speed) * MAX_BALL_SPEED;
    ball.vy = (ball.vy / speed) * MAX_BALL_SPEED;
  }
}

function stepBall(ball, dt) {
  ball.vy += GRAVITY * dt;
  // Spin curves the ball in flight (Magnus, in miniature): a spinning
  // ball drifts sideways to its motion, a little at a time — enough to
  // feel on a long flight, never enough to steer it. Spin bleeds off
  // as the ball rolls through the air.
  const spin = ball.spin || 0;
  if (spin !== 0) {
    ball.vx += spin * -ball.vy * 0.02 * dt;
    ball.vy += spin * ball.vx * 0.02 * dt;
    ball.spin = spin * Math.max(0, 1 - 0.55 * dt);
  }
  const drag = Math.max(0, 1 - AIR_DRAG * dt);
  ball.vx *= drag;
  ball.vy *= drag;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  clampSpeed(ball);
}

// Spin on a bounce: the ball's stored spin shoves it sideways along the
// surface and spends itself, the slide scrubs a little off and spins the
// ball up the other way. Rolling friction, in miniature — a dead
// straight bounce and a curving one now feel different.
function bounceSpin(ball, nx, ny) {
  const tx = -ny;
  const ty = nx;
  const spin = ball.spin || 0;
  if (spin !== 0) {
    const push = Math.max(-6, Math.min(6, spin)) * 14;
    ball.vx += tx * push;
    ball.vy += ty * push;
    ball.spin = spin * 0.55;
  }
  const vt = ball.vx * tx + ball.vy * ty;
  ball.vx -= 0.06 * vt * tx;
  ball.vy -= 0.06 * vt * ty;
  ball.spin = Math.max(-6, Math.min(6, (ball.spin || 0) * 0.9 + vt * 0.0012));
}

// ------------------------------------------------------------------ segments

// The closest point on segment (x1,y1)-(x2,y2) to point (px,py), and how
// far that point is. Every wall, sling and flipper is a segment, so every
// collision starts here.
export function closestOnSegment(px, py, seg) {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - seg.x1) * dx + (py - seg.y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = seg.x1 + t * dx;
  const cy = seg.y1 + t * dy;
  return { x: cx, y: cy, dist: Math.hypot(px - cx, py - cy), t };
}

// Push the ball out of a segment and bounce it. Returns true on a hit.
// `radius` is the segment's own thickness (0 for a wall line); `kick` is an
// extra shove along the bounce normal, used by the slingshots.
export function collideSegment(ball, seg, radius, kick = 0) {
  const hit = closestOnSegment(ball.x, ball.y, seg);
  const minDist = ball.radius + radius;
  if (hit.dist >= minDist || hit.dist === 0) return false;
  const nx = (ball.x - hit.x) / hit.dist;
  const ny = (ball.y - hit.y) / hit.dist;
  ball.x = hit.x + nx * minDist;
  ball.y = hit.y + ny * minDist;
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    ball.vx -= (1 + WALL_BOUNCE) * vn * nx;
    ball.vy -= (1 + WALL_BOUNCE) * vn * ny;
  }
  bounceSpin(ball, nx, ny);
  if (kick > 0) {
    ball.vx += nx * kick;
    ball.vy += ny * kick;
  }
  clampSpeed(ball);
  return true;
}

// ------------------------------------------------------------------ circles

// A static circle (bumper, drop target): the ball bounces off it. Returns
// true on a hit. `power` adds an outward shove, which is how bumpers kick.
export function collideCircle(ball, circle, power = 0) {
  const dx = ball.x - circle.x;
  const dy = ball.y - circle.y;
  const dist = Math.hypot(dx, dy);
  const minDist = ball.radius + circle.r;
  if (dist >= minDist || dist === 0) return false;
  const nx = dx / dist;
  const ny = dy / dist;
  ball.x = circle.x + nx * minDist;
  ball.y = circle.y + ny * minDist;
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    ball.vx -= (1 + WALL_BOUNCE) * vn * nx;
    ball.vy -= (1 + WALL_BOUNCE) * vn * ny;
  }
  bounceSpin(ball, nx, ny);
  if (power > 0) {
    ball.vx += nx * power;
    ball.vy += ny * power;
  }
  clampSpeed(ball);
  return true;
}

// Two live balls bounce off each other, equal mass, keeping momentum.
export function collideBalls(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const minDist = a.radius + b.radius;
  if (dist >= minDist || dist === 0) return;
  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = (minDist - dist) / 2;
  a.x -= nx * overlap;
  a.y -= ny * overlap;
  b.x += nx * overlap;
  b.y += ny * overlap;
  const p = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (p > 0) {
    a.vx -= p * nx;
    a.vy -= p * ny;
    b.vx += p * nx;
    b.vy += p * ny;
  }
}

// ------------------------------------------------------------------ flippers

// A flipper is a capsule pivoting at (px, py). `angle` is its current
// swing, 0 at rest and FLIPPER_SWING at full up. `side` is -1 for the left
// flipper (its tip hangs to the left) and +1 for the right one.
export function makeFlipper(def) {
  return { px: def.px, py: def.py, side: def.side, angle: 0, angularVel: 0, active: false };
}

// The tip of the flipper at its current angle. At rest the tip hangs
// BELOW the pivot (a shallow valley, so a ball rolls onto the flipper,
// not off it into the drain); the swing lifts it up and inward.
export function flipperTip(flipper) {
  const base = flipper.side === -1 ? Math.PI - FLIPPER_REST_DIP : FLIPPER_REST_DIP;
  const a = base - flipper.side * flipper.angle;
  return {
    x: flipper.px + FLIPPER_LENGTH * Math.cos(a),
    y: flipper.py + FLIPPER_LENGTH * Math.sin(a),
  };
}

// The flipper as a segment, for collision and for drawing.
export function flipperSegment(flipper) {
  const tip = flipperTip(flipper);
  return { x1: flipper.px, y1: flipper.py, x2: tip.x, y2: tip.y };
}

// Swing the flipper toward its target angle. Returns its angular velocity
// in radians per second, which the collision uses to throw the ball.
export function swingFlipper(flipper, dt) {
  const target = flipper.active ? FLIPPER_SWING : 0;
  const before = flipper.angle;
  if (flipper.angle < target) {
    flipper.angle = Math.min(target, flipper.angle + FLIPPER_SPEED * dt);
  } else if (flipper.angle > target) {
    flipper.angle = Math.max(target, flipper.angle - FLIPPER_SPEED * dt);
  }
  flipper.angularVel = (flipper.angle - before) / Math.max(dt, 1e-6);
  return flipper.angularVel;
}

// The ball against a moving flipper: a normal capsule bounce, plus the
// flipper's own rotation thrown into the ball at the contact point. That
// throw is what makes a flipper snap instead of just blocking.
export function collideFlipper(ball, flipper) {
  const seg = flipperSegment(flipper);
  const hit = closestOnSegment(ball.x, ball.y, seg);
  const minDist = ball.radius + FLIPPER_RADIUS;
  if (hit.dist >= minDist || hit.dist === 0) return false;
  const nx = (ball.x - hit.x) / hit.dist;
  const ny = (ball.y - hit.y) / hit.dist;
  ball.x = hit.x + nx * minDist;
  ball.y = hit.y + ny * minDist;
  // Velocity of the flipper's surface at the contact point: the swing is a
  // rotation about the pivot, so the surface moves perpendicular to the arm.
  const rx = hit.x - flipper.px;
  const ry = hit.y - flipper.py;
  const omega = -flipper.side * flipper.angularVel;
  const svx = -omega * ry;
  const svy = omega * rx;
  const rvx = ball.vx - svx;
  const rvy = ball.vy - svy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    ball.vx -= (1 + 0.45) * vn * nx;
    ball.vy -= (1 + 0.45) * vn * ny;
  }
  // A swinging flipper spins the ball up: the snap leaves the ball
  // curving, so a hard flip and a soft one now fly differently.
  ball.spin = Math.max(-6, Math.min(6, (ball.spin || 0) + flipper.angularVel * 0.12));
  bounceSpin(ball, nx, ny);
  // A rising flipper also lends the ball a little of its own upward speed,
  // so a well-timed flip sends the ball up the table instead of sideways.
  if (flipper.angularVel > 0.5) {
    ball.vy -= flipper.angularVel * 30;
  }
  clampSpeed(ball);
  return true;
}

// ------------------------------------------------------------------ one step

// Advance one ball one physics step and report what it touched. The caller
// (the table) owns the walls and features; this only moves and bounces.
export function stepPhysics(ball, dt, walls, flippers) {
  stepBall(ball, dt);
  for (const wall of walls) collideSegment(ball, wall, 0);
  for (const flipper of flippers) collideFlipper(ball, flipper);
}

export { LEFT_FLIPPER, RIGHT_FLIPPER };
