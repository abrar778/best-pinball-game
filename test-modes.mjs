// Node tests for the Mahogany Royale mode rules and the leaderboard's
// TIME RUSH mark. Pure modules only — no DOM, no game — run with:
//   node test-modes.mjs
import { formatTime, nextTimeLeft, canBuyBall, drainOutcome, TIME_RUSH_SECONDS, skillShot } from './game/src/modes.js';
import { loadBoard, saveBoard, qualifies, addEntry, boardRowsHtml } from './game/src/leaderboard.js';
import { makeFeatures, featureHits } from './game/src/table.js';
import { makeBall, collideCircle } from './game/src/physics.js';
import { RANGER_BUMPERS, GALA_FIRST_SECONDS, GALA_INTERVAL_SECONDS, GALA_DURATION_SECONDS } from './game/src/config.js';

let failures = 0;
function check(name, cond, got) {
  if (cond) {
    console.log(`ok   ${name}`);
  } else {
    failures += 1;
    console.log(`FAIL ${name} — got: ${JSON.stringify(got)}`);
  }
}

// A fake localStorage: a plain object behind getItem/setItem.
function fakeStorage() {
  const store = {};
  return {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => {
      store[k] = String(v);
    },
  };
}

// --- the clock -------------------------------------------------------
check('TIME_RUSH_SECONDS is 90', TIME_RUSH_SECONDS === 90, TIME_RUSH_SECONDS);
check('formatTime(90) is 01:30', formatTime(90) === '01:30', formatTime(90));
check('formatTime(61) is 01:01', formatTime(61) === '01:01', formatTime(61));
check('formatTime(5) is 00:05', formatTime(5) === '00:05', formatTime(5));
check('formatTime(0) is 00:00', formatTime(0) === '00:00', formatTime(0));
check('formatTime(0.5) is 00:01 (ceil)', formatTime(0.5) === '00:01', formatTime(0.5));
check('formatTime(-3) clamps to 00:00', formatTime(-3) === '00:00', formatTime(-3));
check('nextTimeLeft(90, 1) is 89', nextTimeLeft(90, 1) === 89, nextTimeLeft(90, 1));
check('nextTimeLeft(0.5, 1) clamps to 0', nextTimeLeft(0.5, 1) === 0, nextTimeLeft(0.5, 1));

// --- BUY BALL --------------------------------------------------------
const ok = canBuyBall('normal', 'playing', false, 6000, 0);
check('buy allowed: normal, playing, 6000 pts, 0 bought', ok.ok === true, ok);
const timeRefused = canBuyBall('time', 'playing', false, 20000, 0);
check('buy refused in TIME RUSH', timeRefused.ok === false && timeRefused.why === 'time', timeRefused);
const cap = canBuyBall('normal', 'playing', false, 20000, 3);
check('buy refused at the 3-bought cap', cap.ok === false && cap.why === 'cap', cap);
const broke = canBuyBall('normal', 'playing', false, 1000, 0);
check('buy refused when broke', broke.ok === false && broke.why === 'broke', broke);
const title = canBuyBall('normal', 'title', false, 6000, 0);
check('buy refused on the title screen', title.ok === false && title.why === 'state', title);
const paused = canBuyBall('normal', 'playing', true, 6000, 0);
check('buy refused while paused', paused.ok === false && paused.why === 'paused', paused);

// --- the drain -------------------------------------------------------
check('drain in TIME RUSH with time left re-serves', drainOutcome('time', 5) === 'reserve', drainOutcome('time', 5));
check('drain in TIME RUSH at 0 is spent', drainOutcome('time', 0) === 'spent', drainOutcome('time', 0));
check('drain in NORMAL is spent', drainOutcome('normal', 5) === 'spent', drainOutcome('normal', 5));

// --- SKILL SHOT ------------------------------------------------------
check('skill shot pays at 0.60 (zone floor)', skillShot(0.6).ok === true && skillShot(0.6).points === 2500, skillShot(0.6));
check('skill shot pays at 0.70 (mid-zone)', skillShot(0.7).ok === true && skillShot(0.7).points === 2500, skillShot(0.7));
check('skill shot pays at 0.80 (zone ceiling)', skillShot(0.8).ok === true && skillShot(0.8).points === 2500, skillShot(0.8));
check('skill shot refuses 0.59 (weak launch)', skillShot(0.59).ok === false, skillShot(0.59));
check('skill shot refuses 0.81 (wild launch)', skillShot(0.81).ok === false, skillShot(0.81));
check('skill shot refuses 0 (no charge)', skillShot(0).ok === false, skillShot(0));
check('skill shot refuses 1.0 (full power)', skillShot(1.0).ok === false, skillShot(1.0));
check('skill shot refuses NaN', skillShot(NaN).ok === false, skillShot(NaN));

// --- ball spin -------------------------------------------------------
// A fresh ball carries no spin.
check('fresh ball has spin 0', makeBall(0, 0).spin === 0, makeBall(0, 0));
// A ball sliding sideways across a bumper picks up spin from the slide
// and scrubs a little speed: vx 300 -> 282, spin -0.36.
const spinBall = makeBall(100, 130, 300, 0);
const spinHit = collideCircle(spinBall, { x: 100, y: 100, r: 26 }, 0);
check('sideways bumper hit spins the ball up', spinHit && Math.abs(spinBall.spin - -0.36) < 0.01, spinBall.spin);
check('sideways bumper hit scrubs slide speed', spinHit && Math.abs(spinBall.vx - 282) < 0.01, spinBall.vx);

// --- GRAND ROYALE ----------------------------------------------------
// Drive one bumper hit with the 12th order about to complete: order 0
// (ROYALE UP, light 2 royals) with one royal already lit, 11 orders
// done, MEGA MODE already paid.
function royaleSetup(completed, megaDone) {
  const f = makeFeatures();
  f.order.index = 0;
  f.order.completed = completed;
  f.megaModeDone = megaDone;
  f.letters = [true, false, false, false, false, false];
  f.bumpers[0].lit = true;
  return f;
}
const g1 = royaleSetup(11, true);
const ball1 = makeBall(RANGER_BUMPERS[1].x + 5, RANGER_BUMPERS[1].y + 5, 0, 0);
const ev1 = featureHits(ball1, g1, 100);
check('12th order fires GRAND ROYALE', ev1.some((e) => e.type === 'grandRoyale'), ev1.map((e) => e.type));
check('GRAND ROYALE pays 25,000', ev1.find((e) => e.type === 'grandRoyale')?.points === 25000, ev1.find((e) => e.type === 'grandRoyale'));
check('GRAND ROYALE opens a 30s window', g1.royaleUntil === 130, g1.royaleUntil);
check('GRAND ROYALE fires once (royaleDone set)', g1.royaleDone === true, g1.royaleDone);
// The 8th order still fires MEGA MODE, not GRAND ROYALE.
const g2 = royaleSetup(7, false);
const ball2 = makeBall(RANGER_BUMPERS[1].x + 5, RANGER_BUMPERS[1].y + 5, 0, 0);
const ev2 = featureHits(ball2, g2, 100);
check('8th order fires MEGA MODE', ev2.some((e) => e.type === 'megaMode'), ev2.map((e) => e.type));
check('8th order does not fire GRAND ROYALE', !ev2.some((e) => e.type === 'grandRoyale'), ev2.map((e) => e.type));
// During the GRAND ROYALE window a bumper pays double (100 -> 200).
const g3 = makeFeatures();
g3.order.index = 1; // WHEEL CALL: a bumper hit cannot complete it
g3.royaleUntil = 110;
const ball3 = makeBall(RANGER_BUMPERS[0].x + 5, RANGER_BUMPERS[0].y + 5, 0, 0);
const ev3 = featureHits(ball3, g3, 100);
const bumperEv = ev3.find((e) => e.type === 'bumper');
check('bumper pays double in GRAND ROYALE', bumperEv && bumperEv.points === 200, bumperEv);

// --- GALA HOUR -----------------------------------------------------
// The gala strikes 45s into a game, then every 60s, for 15s of double
// points. The timer lives on the feature state the game owns.
check('GALA_FIRST_SECONDS is 45', GALA_FIRST_SECONDS === 45, GALA_FIRST_SECONDS);
check('GALA_INTERVAL_SECONDS is 60', GALA_INTERVAL_SECONDS === 60, GALA_INTERVAL_SECONDS);
check('GALA_DURATION_SECONDS is 15', GALA_DURATION_SECONDS === 15, GALA_DURATION_SECONDS);
const galaFeatures = makeFeatures();
check('features start with no gala window', galaFeatures.galaUntil === 0 && galaFeatures.galaNextAt === 0, galaFeatures.galaUntil);

// --- the leaderboard -------------------------------------------------
const storage = fakeStorage();
const seed = loadBoard(storage);
check('seed board has 5 legends, all normal', seed.length === 5 && seed.every((e) => e.mode === 'normal'), seed);

const timed = addEntry(seed, 'TIM', 40000, 'time', storage);
check('TIME RUSH entry stores mode time', timed.entry.mode === 'time', timed.entry);
check('TIME RUSH entry ranks #1', timed.rank === 0, timed.rank);
const timedHtml = boardRowsHtml(timed.board, timed.entry.id);
check('TIME RUSH row wears the T badge', timedHtml.includes('<span class="board-mode" title="TIME RUSH">T</span>'), timedHtml);

const normal = addEntry(seed, 'MUS', 30000, 'normal', storage);
check('NORMAL entry stores mode normal', normal.entry.mode === 'normal', normal.entry);
const normalHtml = boardRowsHtml(normal.board, normal.entry.id);
check('NORMAL row has no T badge', !normalHtml.includes('board-mode'), normalHtml);

// Round-trip: the T mark survives a save and a reload.
saveBoard(timed.board, storage);
const reloaded = loadBoard(storage);
check('reloaded board keeps the T mode', reloaded[0].mode === 'time' && reloaded[0].name === 'TIM', reloaded[0]);
check('a half-full board still accepts a low score', qualifies(reloaded, 100) === true, qualifies(reloaded, 100));
const full = [...Array(8)].map((_, i) => ({ name: `P${i}`, score: 1000 + i, mode: 'normal', id: `f${i}` }));
check('full board refuses 100', qualifies(full, 100) === false, qualifies(full, 100));
check('full board accepts 9999', qualifies(full, 9999) === true, qualifies(full, 9999));

if (failures > 0) {
  console.log(`\n${failures} FAILURES`);
  process.exit(1);
}
console.log('\nALL MODE TESTS PASS');
