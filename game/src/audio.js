// Mahogany Royale — Grand Hall Pinball: synthesized sound.
//
// One file, one job: every sound the game makes, built from oscillators
// and noise at run time. No audio files, no network — the whole heroic
// soundtrack is a few dozen lines of WebAudio: ranger chirps, mecha
// clanks, ramp sweeps and a jackpot fanfare.

export function makeAudio() {
  let ctx = null;
  let muted = false;

  function ensure() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  // One short tone: an oscillator that slides from `from` to `to` Hz over
  // `dur` seconds, fading out so it never clicks.
  function tone({ type = 'sine', from = 440, to = null, dur = 0.12, vol = 0.25, when = 0 }) {
    if (muted) return;
    const ac = ensure();
    if (!ac) return;
    const t0 = ac.currentTime + when;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t0);
    if (to !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  // A burst of filtered noise: the launch rumble and the pit's sigh.
  function noise({ dur = 0.15, vol = 0.2, freq = 1200, when = 0 }) {
    if (muted) return;
    const ac = ensure();
    if (!ac) return;
    const t0 = ac.currentTime + when;
    const len = Math.max(1, Math.floor(ac.sampleRate * dur));
    const buffer = ac.createBuffer(1, len, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);
    src.start(t0);
  }

  return {
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
    flipper() {
      // A mecha snap: a short square blip, high to low.
      tone({ type: 'square', from: 320, to: 130, dur: 0.05, vol: 0.15 });
    },
    bumper() {
      // A ranger chirp: a fast falling sawtooth over a ping.
      tone({ type: 'sawtooth', from: 1400, to: 300, dur: 0.12, vol: 0.2 });
      tone({ type: 'sine', from: 900, to: 200, dur: 0.14, vol: 0.22 });
    },
    sling() {
      // A servo zap.
      tone({ type: 'square', from: 520, to: 180, dur: 0.06, vol: 0.13 });
    },
    target() {
      // A grunt clank: two bright triangle pings.
      tone({ type: 'triangle', from: 1560, to: 1560, dur: 0.09, vol: 0.2 });
      tone({ type: 'triangle', from: 2100, to: 2100, dur: 0.11, vol: 0.12, when: 0.04 });
    },
    rollover() {
      // A soft telemetry blip, rising.
      tone({ type: 'sine', from: 880, to: 1320, dur: 0.12, vol: 0.18 });
    },
    starBonus() {
      // The star bonus chime: a bright major arpeggio.
      [659, 880, 1174].forEach((f, i) => tone({ type: 'triangle', from: f, dur: 0.16, vol: 0.2, when: i * 0.07 }));
    },
    ramp() {
      // The mecha ramp: a rising sweep with a high shimmer on top.
      tone({ type: 'sawtooth', from: 240, to: 1600, dur: 0.3, vol: 0.12 });
      tone({ type: 'sine', from: 1800, to: 2600, dur: 0.28, vol: 0.1, when: 0.05 });
    },
    rangerRamp() {
      // The ranger ramp: a quick whoosh up the rail, tail first.
      tone({ type: 'sawtooth', from: 900, to: 2400, dur: 0.22, vol: 0.13 });
      noise({ dur: 0.18, vol: 0.08, freq: 3200, when: 0.02 });
    },
    mecha() {
      // The Mecha answers: a deep resonant clank that rises a step.
      tone({ type: 'sine', from: 180, to: 360, dur: 0.22, vol: 0.22 });
      tone({ type: 'triangle', from: 720, to: 1080, dur: 0.18, vol: 0.12, when: 0.05 });
    },
    mega() {
      // The mega burst: a bright blast, low boom under a rising choir.
      noise({ dur: 0.6, vol: 0.16, freq: 900 });
      [392, 523, 659, 784, 1047].forEach((f, i) => tone({ type: 'triangle', from: f, dur: 0.3, vol: 0.18, when: 0.1 + i * 0.06 }));
      tone({ type: 'sine', from: 120, to: 40, dur: 0.55, vol: 0.2 });
    },
    morph() {
      // MORPH MODE: five rising notes, one per ranger.
      [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ type: 'triangle', from: f, dur: 0.18, vol: 0.2, when: i * 0.07 }));
    },
    spinner() {
      // The spinner whirs: a fast rising sweep, short and light.
      tone({ type: 'sine', from: 1200, to: 2400, dur: 0.12, vol: 0.14 });
      tone({ type: 'triangle', from: 1800, to: 3000, dur: 0.1, vol: 0.1, when: 0.03 });
    },
    order() {
      // An order completes: a four-note heroic chime.
      [784, 988, 1175, 1568].forEach((f, i) => tone({ type: 'triangle', from: f, dur: 0.2, vol: 0.2, when: i * 0.08 }));
    },
    mode() {
      // A mode completes: a four-note heroic chime, lower voicing.
      [659, 784, 988, 1319].forEach((f, i) => tone({ type: 'triangle', from: f, dur: 0.2, vol: 0.2, when: i * 0.08 }));
    },
    jackpot() {
      // The mecha jackpot fanfare: a rising heroic arpeggio and a shower.
      [523, 659, 784, 1047, 1319, 1568].forEach((f, i) =>
        tone({ type: 'triangle', from: f, dur: 0.24, vol: 0.22, when: i * 0.08 }),
      );
      noise({ dur: 0.5, vol: 0.1, freq: 6000, when: 0.2 });
      tone({ type: 'sine', from: 2093, to: 3136, dur: 0.4, vol: 0.14, when: 0.48 });
    },
    skillShot() {
      // A perfect launch: two bright pings, high and higher, with a
      // gold shimmer behind them.
      tone({ type: 'triangle', from: 1568, dur: 0.14, vol: 0.2 });
      tone({ type: 'triangle', from: 2093, dur: 0.2, vol: 0.2, when: 0.07 });
      noise({ dur: 0.25, vol: 0.06, freq: 7000, when: 0.05 });
    },
    extraBall() {
      // An extra ball earned: a warm coin arpeggio, low to high.
      [784, 988, 1175, 1568].forEach((f, i) => tone({ type: 'triangle', from: f, dur: 0.16, vol: 0.2, when: i * 0.06 }));
    },
    grandRoyale() {
      // GRAND ROYALE: the longest fanfare in the hall — a full rising
      // run, a shower, and a low boom underneath.
      [392, 523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, i) =>
        tone({ type: 'triangle', from: f, dur: 0.26, vol: 0.22, when: i * 0.09 }),
      );
      noise({ dur: 0.7, vol: 0.12, freq: 6000, when: 0.25 });
      tone({ type: 'sine', from: 140, to: 40, dur: 0.8, vol: 0.22 });
      tone({ type: 'sine', from: 2093, to: 3136, dur: 0.5, vol: 0.14, when: 0.72 });
    },
    mechaArmed() {
      // A two-tone alert: the mecha jackpot is armed.
      tone({ type: 'square', from: 660, to: 660, dur: 0.09, vol: 0.16 });
      tone({ type: 'square', from: 990, to: 990, dur: 0.09, vol: 0.16, when: 0.09 });
    },
    launch() {
      // A rocket launch: low rumble swelling into a rising tone.
      noise({ dur: 0.3, vol: 0.2, freq: 500 });
      tone({ type: 'sine', from: 90, to: 420, dur: 0.28, vol: 0.14 });
    },
    buy() {
      // A bought ball: a bright coin arpeggio, gold on top.
      [1319, 1568, 2093].forEach((f, i) => tone({ type: 'triangle', from: f, dur: 0.14, vol: 0.2, when: i * 0.06 }));
    },
    denied() {
      // A refused buy: one low buzz, flat and short.
      tone({ type: 'square', from: 160, to: 110, dur: 0.16, vol: 0.14 });
    },
    modeSwitch() {
      // Switching NORMAL / TIME RUSH: two soft chimes, up or down.
      tone({ type: 'triangle', from: 880, dur: 0.1, vol: 0.16 });
      tone({ type: 'triangle', from: 1175, dur: 0.12, vol: 0.16, when: 0.07 });
    },
    drain() {
      // Falling into the villain pit: a long tone sliding down to nothing.
      tone({ type: 'sine', from: 500, to: 50, dur: 0.5, vol: 0.2 });
      noise({ dur: 0.4, vol: 0.08, freq: 300, when: 0.05 });
    },
    gameOver() {
      [392, 330, 262, 196].forEach((f, i) => tone({ type: 'triangle', from: f, dur: 0.28, vol: 0.16, when: i * 0.16 }));
    },
    start() {
      [330, 415, 494, 659].forEach((f, i) => tone({ type: 'triangle', from: f, dur: 0.14, vol: 0.18, when: i * 0.07 }));
    },
  };
}
