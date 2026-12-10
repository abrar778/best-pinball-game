// Mahogany Royale — Midnight Gala: the game itself. The grand hall
// pinball table, now with the GALA HOUR — every 45 seconds the hall
// lights up for 15 seconds of double points.
//
// One file, one job: the state machine, the loop, the scoring and the
// plunger. It wires the physics, the table features, the sound and the
// 3D renderer together and nothing else — a ball drains here, a jackpot
// pays here, an order completes here, a new game starts here.

import {
  TABLE_W,
  TABLE_H,
  WALLS,
  PLUNGER_SPOT,
  PLUNGE_MIN,
  PLUNGE_MAX,
  BALLS_PER_GAME,
  BUY_BALL_COST,
  BUY_BALL_MAX,
  EXTRA_BALL_MAX,
  TIME_RUSH_SECONDS,
  BALL_SAVE_SECONDS,
  MULTIBALL_SECONDS,
  ORDERS,
  ORDER_SECONDS,
  GALA_FIRST_SECONDS,
  GALA_INTERVAL_SECONDS,
  GALA_DURATION_SECONDS,
} from './config.js';
import { MODES, canBuyBall, drainOutcome, nextTimeLeft, skillShot } from './modes.js';
import {
  makeBall,
  makeFlipper,
  swingFlipper,
  stepPhysics,
  collideBalls,
  LEFT_FLIPPER,
  RIGHT_FLIPPER,
} from './physics.js';
import { makeFeatures, featureHits, tickFeatures, modesDone } from './table.js';
import { makeAudio } from './audio.js';
import { makeInput } from './input.js';
import { createRenderer } from './render.js';
import { loadBoard, qualifies, addEntry } from './leaderboard.js';

// A tiny seeded random, so the screenshot shots are the same every run.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HIGH_SCORE_KEY = 'mahoganyRoyaleHighScore';

function loadHighScore() {
  try {
    return Number(localStorage.getItem(HIGH_SCORE_KEY)) || 0;
  } catch (e) {
    return 0;
  }
}

function saveHighScore(value) {
  try {
    localStorage.setItem(HIGH_SCORE_KEY, String(value));
  } catch (e) {
    // Private mode or a host that forbids storage: the game plays on.
  }
}

// ------------------------------------------------------------------ the game

export function makeGame(canvas) {
  const audio = makeAudio();
  const renderer = createRenderer(canvas);
  const G = {
    state: 'title', // title | ready | playing | gameover
    paused: false,
    mode: MODES.NORMAL, // normal | time — NORMAL: three balls; TIME RUSH: 90 seconds, free balls
    timeLeft: TIME_RUSH_SECONDS, // the TIME RUSH clock, seconds; counts down only while playing
    endReason: null, // 'time' when the clock ended the game, 'balls' when the balls ran out
    now: 0,
    score: 0,
    highScore: loadHighScore(),
    ballsLeft: BALLS_PER_GAME, // balls still to serve, not counting live ones
    balls: [],
    boughtBalls: 0, // balls bought mid-game, at most BUY_BALL_MAX
    extraBalls: 0, // balls earned by completing R-O-Y-A-L-E, at most EXTRA_BALL_MAX
    skillShots: 0, // perfect plunger launches this game
    board: loadBoard(), // the hall leaderboard, top 8, local only
    boardVersion: 0, // bumps when the board changes, so the HUD repaints it
    pendingEntry: null, // a score that made the board but has no initials yet
    lastEntry: null, // the saved entry, with its rank, for the highlight
    flippers: [makeFlipper(LEFT_FLIPPER), makeFlipper(RIGHT_FLIPPER)],
    features: makeFeatures(),
    floats: [],
    banner: null,
    bannerUntil: 0,
    ballSaveUntil: 0,
    plungerCharge: 0,
    audio,
    stuck: new Map(),
  };

  function showBanner(text, sub, color, seconds = 2.2) {
    G.banner = { text, sub: sub || '', color: color || '#f5c542' };
    G.bannerUntil = G.now + seconds;
  }

  function addFloat(x, y, text, color) {
    G.floats.push({ x, y, text, color: color || '#f5c542', life: 1.1, maxLife: 1.1 });
  }

  function serveBall() {
    G.ballsLeft -= 1;
    const ball = makeBall(PLUNGER_SPOT.x, PLUNGER_SPOT.y);
    G.balls.push(ball);
    G.state = 'ready';
    G.plungerCharge = 0;
  }

  function startGame() {
    G.score = 0;
    G.features = makeFeatures();
    G.floats = [];
    G.banner = null;
    G.balls = [];
    G.ballsLeft = BALLS_PER_GAME;
    G.boughtBalls = 0;
    G.extraBalls = 0;
    G.skillShots = 0;
    G.timeLeft = TIME_RUSH_SECONDS;
    G.endReason = null;
    G.pendingEntry = null;
    G.lastEntry = null;
    G.ballSaveUntil = 0;
    G.paused = false;
    // GALA HOUR: the first gala strikes 45 seconds into the game.
    G.features.galaUntil = 0;
    G.features.galaNextAt = G.now + GALA_FIRST_SECONDS;
    serveBall();
    audio.start();
  }

  // TIME RUSH / NORMAL: the mode is picked on the title screen (or the
  // game-over screen) with T or the mode button, and the game restarts
  // in whichever mode is selected. Never mid-game — the clock and the
  // balls are the game's whole shape, and they do not change halfway.
  function toggleMode() {
    if (G.state !== 'title' && G.state !== 'gameover') return false;
    G.mode = G.mode === MODES.TIME ? MODES.NORMAL : MODES.TIME;
    audio.modeSwitch();
    return true;
  }

  // BUY BALL: spend 5,000 points for one more ball, mid-game. The hall
  // sells balls, not wins — the ball still has to be earned with. It
  // only works while a game is live, only while the player can pay, and
  // only three times a game, so a game tops out at six balls. It never
  // works in TIME RUSH: balls are already free while the clock runs.
  function buyBall() {
    const check = canBuyBall(G.mode, G.state, G.paused, G.score, G.boughtBalls);
    if (!check.ok) {
      if (check.why === 'time') {
        audio.denied();
        showBanner('BUY BALL OFF IN TIME RUSH', 'Balls are free while the clock runs', '#9fb8c8', 1.8);
      } else if (check.why === 'cap') {
        audio.denied();
        showBanner('NO MORE BOUGHT BALLS', 'Three bought balls a game, at most', '#9fb8c8', 1.8);
      } else if (check.why === 'broke') {
        audio.denied();
        showBanner('NOT ENOUGH POINTS', `BUY BALL costs ${BUY_BALL_COST.toLocaleString()} — keep scoring`, '#9fb8c8', 1.8);
      }
      return false;
    }
    G.score -= BUY_BALL_COST;
    G.boughtBalls += 1;
    G.ballsLeft += 1;
    audio.buy();
    showBanner('★ EXTRA BALL BOUGHT ★', `+1 ball — ${BUY_BALL_COST.toLocaleString()} points`, '#ffb020', 2.2);
    return true;
  }

  // A score that made the top eight earns its initials: the game-over
  // screen asks for them, and this saves the entry on the board.
  function saveLeaderboardEntry(name) {
    if (!G.pendingEntry) return null;
    const result = addEntry(G.board, name, G.pendingEntry.score, G.mode);
    G.board = result.board;
    G.lastEntry = { ...result.entry, rank: result.rank };
    G.pendingEntry = null;
    G.boardVersion += 1;
    return result;
  }

  function launchBall(charge, skilled) {
    if (G.state !== 'ready' || G.balls.length === 0) return;
    const ball = G.balls[0];
    const power = PLUNGE_MIN + charge * (PLUNGE_MAX - PLUNGE_MIN);
    ball.vy = -power;
    ball.vx = 0;
    G.state = 'playing';
    G.ballSaveUntil = G.now + BALL_SAVE_SECONDS;
    G.plungerCharge = 0;
    audio.launch();
    // SKILL SHOT: only a held plunger launch can earn it — a click or
    // ENTER launches at a fixed 0.75 and never pays, or every ball
    // would win it for free.
    if (skilled) {
      const shot = skillShot(charge);
      if (shot.ok) {
        G.score += shot.points;
        G.skillShots += 1;
        audio.skillShot();
        showBanner('★ SKILL SHOT ★', `Perfect launch — +${shot.points.toLocaleString()}`, '#ffb020', 2.5);
        return;
      }
    }
    showBanner('BALL SAVE', 'Drain in the first seconds and it comes back', '#b03a2e', 2.5);
  }

  function openMultiball() {
    // The grand jackpot pays out as two extra balls over the top of the table.
    const rand = Math.random;
    for (let i = 0; i < 2; i++) {
      const ball = makeBall(280 + (i - 0.5) * 90, 120, (rand() - 0.5) * 360, 120 + rand() * 120);
      G.balls.push(ball);
    }
    showBanner('★ GRAND JACKPOT ★', 'Multiball — bumpers pay double for 20 seconds', '#b03a2e', 3);
  }

  function handleEvents(events) {
    // GALA HOUR doubles everything that lands while it is on — the one
    // choke point every point passes through, so bonuses double too.
    const galaOn = G.features.galaUntil > G.now;
    for (const ev of events) {
      const pts = galaOn ? ev.points * 2 : ev.points;
      G.score += pts;
      if (pts > 0) addFloat(ev.x, ev.y - 18, `+${pts.toLocaleString()}`, galaOn ? '#ffd54f' : '#f5c542');
      switch (ev.type) {
        case 'bumper':
          audio.bumper();
          break;
        case 'sling':
          audio.sling();
          break;
        case 'rollover':
          audio.rollover();
          break;
        case 'target':
          audio.target();
          break;
        case 'star':
          audio.starBonus();
          showBanner('STAR BONUS', '+1,000 — all three stars lit', '#ffb020', 2);
          break;
        case 'gilt':
          audio.starBonus();
          showBanner('GILT BONUS', '+1,000 — G-I-L-T all lit', '#ffb020', 2);
          break;
        case 'royalBank':
          audio.starBonus();
          showBanner('ROYAL BANK', '+1,500 — all three royal targets down', '#ffb020', 2.5);
          break;
        case 'laneBonus':
          audio.starBonus();
          showBanner('LANE BONUS', 'Both lanes lit — +750', '#ffb020', 2);
          break;
        case 'brass':
          audio.bumper();
          break;
        case 'ramp':
          audio.ramp();
          break;
        case 'rangerRamp':
          audio.rangerRamp();
          break;
        case 'mecha':
          audio.mecha();
          break;
        case 'mega':
          audio.mega();
          showBanner('★ MEGA BURST ★', '+2,500 — kickback armed', '#ffb020', 3);
          break;
        case 'morph':
          audio.morph();
          showBanner('★ ROYALE MODE ★', 'All five royals lit — +2,500', '#b03a2e', 2.5);
          break;
        case 'spinner':
          audio.spinner();
          break;
        case 'mode':
          audio.mode();
          showBanner('MODE COMPLETE', `${ev.mode} — +2,000`, '#ffe9a8', 2.5);
          break;
        case 'order':
          audio.order();
          showBanner('ORDER COMPLETE', `${ev.mode} — +2,000`, '#ffb020', 2.5);
          break;
        case 'megaMode':
          audio.jackpot();
          showBanner('★ MEGA MODE ★', '8 marks — the hall is yours! +10,000', '#ffb020', 3.5);
          break;
        case 'grandRoyale':
          audio.grandRoyale();
          showBanner('★ GRAND ROYALE ★', '12 orders — everything pays double for 30 seconds!', '#ffb020', 4);
          break;
        case 'rangerComplete': {
          audio.jackpot();
          // ROYALE COMPLETE earns a ball as well as the 5,000 — at most
          // two extra balls a game, so the hall never hands out endless
          // balls to one hot streak.
          let sub = 'R-O-Y-A-L-E — +5,000';
          if (G.extraBalls < EXTRA_BALL_MAX) {
            G.extraBalls += 1;
            G.ballsLeft += 1;
            audio.extraBall();
            sub = `R-O-Y-A-L-E — +5,000 · EXTRA BALL ${G.extraBalls}/${EXTRA_BALL_MAX}`;
          }
          showBanner('★ ROYALE COMPLETE ★', sub, '#b03a2e', 3);
          break;
        }
        case 'orderExpired':
          showBanner('ORDER EXPIRED', 'The next order is up', '#9fb8c8', 1.5);
          break;
        case 'armed':
          audio.mechaArmed();
          showBanner('JACKPOT ARMED', 'Hit the Grand Ramp to cash 5,000', '#b03a2e', 2.5);
          break;
        case 'jackpot':
          audio.jackpot();
          openMultiball();
          break;
        default:
          break;
      }
    }
  }

  function drainBall(ball) {
    const idx = G.balls.indexOf(ball);
    if (idx >= 0) G.balls.splice(idx, 1);
    G.stuck.delete(ball);
    audio.drain();
    if (G.balls.length > 0) return; // multiball: the game goes on
    if (drainOutcome(G.mode, G.timeLeft) === 'reserve') {
      // TIME RUSH: the clock ends the game, not the balls — the hall
      // serves a fresh ball and play goes on while time remains.
      showBanner('BALL BACK', 'The clock runs on — a fresh ball is served', '#ffb020', 2);
      G.ballsLeft += 1;
      serveBall();
      return;
    }
    if (G.ballSaveUntil > G.now) {
      // The ball save forgives this drain: a fresh ball, no ball lost.
      showBanner('BALL SAVED', 'The hall gives it back', '#b03a2e', 2);
      G.ballsLeft += 1;
      serveBall();
      return;
    }
    if (G.features.kickbackArmed) {
      // The kickback fires once: the kicker throws a fresh ball back in.
      G.features.kickbackArmed = false;
      showBanner('KICKBACK!', 'The brass kicker throws the ball back', '#ffb020', 2);
      G.ballsLeft += 1;
      serveBall();
      return;
    }
    if (G.ballsLeft > 0) {
      serveBall();
    } else {
      endGame();
    }
  }

  function endGame(reason) {
    G.state = 'gameover';
    G.endReason = reason === 'time' ? 'time' : 'balls';
    if (G.score > G.highScore) {
      G.highScore = G.score;
      saveHighScore(G.highScore);
    }
    if (qualifies(G.board, G.score)) {
      G.pendingEntry = { score: G.score };
    }
    audio.gameOver();
  }

  // A ball that sits still for too long anywhere but on a flipper is stuck
  // on a ledge the table did not mean to have: nudge it back into play.
  function unstickBalls(dt) {
    for (const ball of G.balls) {
      const speed = Math.hypot(ball.vx, ball.vy);
      const waited = (G.stuck.get(ball) || 0) + (speed < 12 ? dt : -10);
      G.stuck.set(ball, Math.max(0, waited));
      if (waited > 2.5) {
        ball.vx += (Math.random() - 0.5) * 320;
        ball.vy -= 160;
        G.stuck.set(ball, 0);
      }
    }
  }

  function step(dt) {
    if (G.paused) return;
    G.now += dt;
    const tickEvents = tickFeatures(G.features, dt, G.now, G.state === 'playing');
    handleEvents(tickEvents);
    // GALA HOUR: on a timer while a game is live — 15 seconds of double
    // points, then the next gala is scheduled an interval later.
    if (G.state === 'playing') {
      const f = G.features;
      if (f.galaUntil > 0 && G.now >= f.galaUntil) {
        f.galaUntil = 0;
        f.galaNextAt = G.now + GALA_INTERVAL_SECONDS;
      } else if (f.galaUntil === 0 && G.now >= f.galaNextAt) {
        f.galaUntil = G.now + GALA_DURATION_SECONDS;
        showBanner('★ GALA HOUR ★', 'The hall is lit — everything pays double for 15 seconds', '#ffd54f', 3);
        audio.mega();
      }
    }
    for (const f of G.floats) f.life -= dt;
    G.floats = G.floats.filter((f) => f.life > 0);

    // The flippers swing first; their motion is what throws the ball.
    for (const flipper of G.flippers) swingFlipper(flipper, dt);
    if (G.state === 'ready') {
      // The ball rests in the plunger lane: no physics, no drain, no
      // unstick nudge — it waits for the launch, exactly where it is.
      G.plungerCharge = input.plungerCharge();
      return;
    }
    if (G.state !== 'playing') return;

    // TIME RUSH: the clock runs only while the ball is live — never in
    // the plunger lane, never while paused (step returns early there).
    // When it hits zero the game is over, whatever the balls say.
    if (G.mode === MODES.TIME) {
      G.timeLeft = nextTimeLeft(G.timeLeft, dt);
      if (G.timeLeft <= 0) {
        G.timeLeft = 0;
        endGame('time');
        return;
      }
    }

    const substeps = 3;
    const sdt = dt / substeps;
    for (let s = 0; s < substeps; s++) {
      for (const ball of [...G.balls]) {
        stepPhysics(ball, sdt, WALLS, G.flippers);
        const events = featureHits(ball, G.features, G.now);
        handleEvents(events);
      }
      for (let i = 0; i < G.balls.length; i++) {
        for (let j = i + 1; j < G.balls.length; j++) {
          collideBalls(G.balls[i], G.balls[j]);
        }
      }
    }
    unstickBalls(dt);

    // The drain is the gap under the flippers: past it, the ball is gone.
    for (const ball of [...G.balls]) {
      if (ball.y > TABLE_H + 30) drainBall(ball);
    }

    // A ball that falls back into the plunger lane and comes to rest there
    // is a ball to launch again, not a ball lost: re-serve it. Only when
    // it is the sole live ball, so a multiball never freezes mid-flight.
    if (G.state === 'playing' && G.balls.length === 1) {
      const only = G.balls[0];
      const speed = Math.hypot(only.vx, only.vy);
      if (only.x > 512 && only.y > 640 && speed < 30) {
        only.x = PLUNGER_SPOT.x;
        only.y = PLUNGER_SPOT.y;
        only.vx = 0;
        only.vy = 0;
        G.state = 'ready';
        G.plungerCharge = 0;
        G.ballSaveUntil = 0;
        showBanner('BACK IN THE LANE', 'Launch it again', '#b03a2e', 1.5);
      }
    }
  }

  // The stage is a fixed 900x1280 portrait; scale it to fit the window so
  // the frame is identical at every size, including the 900x1280 screenshots.
  function resize() {
    const stage = document.getElementById('stage');
    if (!stage) return;
    const s = Math.min(window.innerWidth / 900, window.innerHeight / 1280);
    stage.style.transform = `translate(-50%, -50%) scale(${s})`;
    renderer.resize();
  }

  window.addEventListener('resize', resize);
  resize();

  const input = makeInput(canvas, {
    onFlipperTap() {
      audio.unlock();
      audio.flipper();
    },
    onPlungerDown() {
      audio.unlock();
    },
    onPlungerUp(charge) {
      launchBall(charge, true);
    },
    onStart() {
      audio.unlock();
      if (G.state === 'title' || G.state === 'gameover') startGame();
      else if (G.state === 'ready') launchBall(0.75);
    },
    onPause() {
      if (G.state === 'playing' || G.state === 'ready') G.paused = !G.paused;
    },
    onMute() {
      const muted = audio.toggleMute();
      showBanner(muted ? 'SOUND OFF' : 'SOUND ON', '', '#e8e4d8', 1.2);
      const muteBtn = document.getElementById('mute-btn');
      if (muteBtn) muteBtn.textContent = muted ? 'SOUND: OFF · M' : 'SOUND: ON · M';
    },
    onBuyBall() {
      buyBall();
    },
    onToggleMode() {
      toggleMode();
    },
    onNudge() {
      for (const ball of G.balls) {
        ball.vx += (Math.random() - 0.5) * 140;
        ball.vy -= 70;
      }
    },
    onPointerDown(pos) {
      audio.unlock();
      if (G.state === 'title' || G.state === 'gameover') {
        startGame();
        return;
      }
      if (G.state === 'ready') {
        // A click anywhere launches at three-quarter power.
        launchBall(0.75);
      } else if (G.state === 'playing') {
        // A click on a table half is a flipper tap, with the snap.
        audio.flipper();
      }
    },
  });

  // The BUY BALL button in the bottom bar and the initials form on the
  // game-over screen: plain DOM, wired once, acting through the same
  // functions the keyboard reaches.
  const buyBtn = document.getElementById('buy-ball');
  if (buyBtn) {
    buyBtn.addEventListener('click', () => {
      audio.unlock();
      buyBall();
    });
  }
  // The sound switch in the bottom bar: M or a click, same result, and
  // the button always says which state the hall is in.
  const muteBtn = document.getElementById('mute-btn');
  if (muteBtn) {
    muteBtn.addEventListener('click', () => {
      audio.unlock();
      const muted = audio.toggleMute();
      showBanner(muted ? 'SOUND OFF' : 'SOUND ON', '', '#e8e4d8', 1.2);
      muteBtn.textContent = muted ? 'SOUND: OFF · M' : 'SOUND: ON · M';
    });
  }
  // The mode switch on the title screen: T or a click, same result.
  const modeBtn = document.getElementById('mode-toggle');
  if (modeBtn) {
    modeBtn.addEventListener('click', () => {
      audio.unlock();
      toggleMode();
    });
  }
  const goForm = document.getElementById('go-form');
  if (goForm) {
    goForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('go-initials');
      saveLeaderboardEntry(input ? input.value : 'YOU');
      if (input) input.blur();
    });
    const skip = document.getElementById('go-skip');
    if (skip) {
      skip.addEventListener('click', () => {
        G.pendingEntry = null;
      });
    }
  }

  let last = performance.now();
  function frame(nowMs) {
    const dt = Math.min(1 / 30, Math.max(0, (nowMs - last) / 1000));
    last = nowMs;
    G.flippers[0].active = input.leftHeld();
    G.flippers[1].active = input.rightHeld();
    step(dt);
    renderer.draw(G);
    requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------------ shots
  //
  // ?shot=title|play|jackpot|gameover&seed=N stages the game for a
  // screenshot: every shot is a real render of the game's own code, with
  // the state set up through the same functions a player would reach.

  function applyShot() {
    const params = new URLSearchParams(window.location.search);
    const shot = params.get('shot') || 'title';
    const seed = Number(params.get('seed') || 1);
    const rand = mulberry32(seed);
    if (shot === 'title') return;
    startGame();
    if (shot === 'play') {
      // The action shot plays TIME RUSH, so the HUD clock is on show:
      // 73 seconds left reads 01:13, big in the top bar. The ball sits
      // mid-table, bright against the wood, on its way up to the bumpers.
      G.mode = MODES.TIME;
      G.timeLeft = 73;
      G.score = 12450;
      G.highScore = 25000;
      G.features.combo = 10;
      G.features.multiplier = 3;
      G.features.bumpers[0].lit = true;
      G.features.bumpers[0].flash = 1;
      G.features.bumpers[3].flash = 1;
      G.features.letters[0] = true;
      G.features.starLanes[0].lit = true;
      G.features.giltLanes[0].lit = true;
      G.features.giltLanes[1].lit = true;
      G.features.royalBank[0].down = true;
      G.features.royalBank[0].flash = 1;
      G.features.mechaRings = 1;
      G.features.modes.ramp.progress = 1;
      G.features.order.index = 2;
      G.features.order.progress = 1;
      G.features.order.timeLeft = 32;
      G.features.mecha.flash = 1;
      G.features.spinner.flash = 1;
      const ball = G.balls[0];
      ball.x = 300;
      ball.y = 620;
      ball.vx = 200 + rand() * 60;
      ball.vy = -220;
      G.state = 'playing';
      G.ballSaveUntil = 0;
    } else if (shot === 'jackpot') {
      // The jackpot shot is the MEGA BURST moment: the big banner up,
      // three balls live in multiball, every royal lit, combo 24 at ×5.
      G.score = 132400;
      G.highScore = 25000;
      G.features.combo = 24;
      G.features.multiplier = 5;
      G.features.jackpotUntil = G.now + MULTIBALL_SECONDS;
      G.features.bumpers.forEach((b) => {
        b.lit = true;
        b.flash = 1;
      });
      G.features.letters = [true, true, true, true, true, true];
      G.features.starLanes.forEach((r) => {
        r.lit = true;
      });
      G.features.giltLanes.forEach((r) => {
        r.lit = true;
      });
      G.features.royalBank[0].down = true;
      G.features.royalBank[1].down = true;
      G.features.royalBank[1].flash = 1;
      G.features.mechaRings = 3;
      G.features.kickbackArmed = true;
      G.features.modes.ramp.progress = 3;
      G.features.modes.mecha.progress = 3;
      G.features.modes.grunt.progress = 2;
      G.features.modes.star.progress = 2;
      G.features.order.index = 5;
      G.features.order.completed = 4;
      G.features.order.marks = 4;
      G.features.order.progress = 1;
      G.features.order.timeLeft = 21;
      const ball = G.balls[0];
      ball.x = 300;
      ball.y = 600;
      ball.vx = 200;
      ball.vy = -260;
      G.balls.push(makeBall(210, 430, -160, 140));
      G.balls.push(makeBall(370, 470, 180, 100));
      G.state = 'playing';
      G.ballSaveUntil = 0;
      showBanner('★ MEGA BURST ★', '+2,500 · Kickback armed', '#ffb020', 30);
    } else if (shot === 'gameover') {
      // The game-over shot is a TIME RUSH ending: the clock ran out,
      // the big text reads TIME UP, and the saved entry wears its T.
      G.mode = MODES.TIME;
      G.endReason = 'time';
      G.score = 78400;
      G.highScore = 78400;
      G.balls = [];
      G.ballsLeft = 0;
      G.state = 'gameover';
      // The shot shows the board the way a player sees it: the final
      // score made the top eight, so it is saved as YOU and highlighted.
      if (qualifies(G.board, G.score)) {
        const result = addEntry(G.board, 'YOU', G.score, 'time');
        G.board = result.board;
        G.lastEntry = { ...result.entry, rank: result.rank };
        G.boardVersion += 1;
      }
    }
  }

  applyShot();
  requestAnimationFrame(frame);

  // A handle for play-testing: the test driver starts games, launches
  // balls and reads the score through this, never by touching internals.
  window.__mahoganyRoyale = {
    game: G,
    start: startGame,
    launch(charge = 0.9) {
      launchBall(charge);
    },
    setScore(n) {
      G.score = n;
    },
    buyBall,
    toggleMode,
    setTimeLeft(n) {
      G.timeLeft = n;
    },
    saveEntry(name) {
      return saveLeaderboardEntry(name);
    },
    board() {
      return G.board.map((e) => ({ ...e }));
    },
    state() {
      const order = G.features.order;
      return {
        state: G.state,
        mode: G.mode,
        timeLeft: G.timeLeft,
        endReason: G.endReason,
        score: G.score,
        balls: G.balls.length,
        ballsLeft: G.ballsLeft,
        boughtBalls: G.boughtBalls,
        ballsTotal: BALLS_PER_GAME + G.boughtBalls + G.extraBalls,
        extraBalls: G.extraBalls,
        skillShots: G.skillShots,
        royaleLeft: Math.max(0, G.features.royaleUntil - G.now),
        royaleDone: G.features.royaleDone,
        megaModeDone: G.features.megaModeDone,
        pendingEntry: G.pendingEntry ? { ...G.pendingEntry } : null,
        boardVersion: G.boardVersion,
        multiplier: G.features.multiplier,
        galaActive: G.features.galaUntil > G.now,
        galaNextIn: Math.max(0, Math.ceil(G.features.galaNextAt - G.now)),
        jackpotArmed: G.features.jackpotArmed,
        kickbackArmed: G.features.kickbackArmed,
        letters: [...G.features.letters],
        order: {
          name: ORDERS[order.index].name,
          index: order.index,
          progress: order.progress,
          target: ORDERS[order.index].target,
          timeLeft: order.timeLeft,
          completed: order.completed,
          marks: order.marks,
        },
        counts: { ...G.features.counts },
        modes: {
          ramp: { ...G.features.modes.ramp },
          mecha: { ...G.features.modes.mecha },
          grunt: { ...G.features.modes.grunt },
          star: { ...G.features.modes.star },
        },
      };
    },
  };

  return G;
}

const canvas = document.getElementById('game');
makeGame(canvas);
