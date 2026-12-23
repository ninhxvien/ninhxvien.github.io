// Every sound effect of the game, painted layer by layer. `yield` = the loader may take a break here.
//
//   db    loudness relative to one vulcan shot (measured at load, so a recipe can change freely)
//   sec   longest length (dead tail is cut)      hz   sample rate, 24000 unless the sound needs air
//   n     different takes                        bus  gun | blast | world | ui
//   max   voices at once                         gap  seconds before it may start again
//   pri   0 decoration .. 4 must be heard        jit  random detune per play

const DORIAN = { d5: 587.3, f5: 698.5, g5: 784, a5: 880, c6: 1046.5, d6: 1174.7, f6: 1396.9, a6: 1760, d7: 2349.3 };

function* blast(t, size) {
  // size 0 small .. 3 boss: everything gets lower, longer and slower
  const at = (a, b) => a + ((b - a) * size) / 3;
  const j = t.rnd(0.9, 1.12);
  t.noise({ type: 'hp', f: at(2600, 1500), amp: at(0.9, 0.7), attack: 0.0002, decay: at(0.004, 0.009) });
  t.noise({ type: 'bp', f: at(2100, 900) * j, to: at(500, 220), sweep: at(0.03, 0.09), q: 0.6, amp: at(1.1, 0.95), decay: at(0.035, 0.09) });
  yield;
  t.noise({ f: at(1900, 760) * j, to: at(260, 85), sweep: at(0.06, 0.24), amp: at(1.0, 1.35), attack: 0.002, decay: at(0.1, 0.46) });
  yield;
  t.tone({ f: at(150, 96) * j, to: at(50, 29), sweep: at(0.05, 0.2), amp: at(1.0, 1.7), attack: 0.002, decay: at(0.12, 0.6) });
  yield;
  // second punch: the fuel going up just after the shell
  const late = at(0.035, 0.11) * j;
  t.noise({ at: late, f: at(1300, 600), to: at(240, 90), sweep: at(0.05, 0.2), amp: at(0.5, 0.95), attack: 0.004, decay: at(0.07, 0.3) });
  t.tone({ at: late, f: at(120, 80), to: at(45, 27), sweep: at(0.05, 0.16), amp: at(0.5, 1.0), decay: at(0.09, 0.4) });
  t.drive(at(1.9, 2.6));
  yield;
  t.noise({ at: 0.03, f: at(520, 210), to: at(180, 70), sweep: at(0.2, 0.8), amp: at(0.2, 0.42), attack: at(0.03, 0.12), decay: at(0.16, 0.75) });
  yield;
  const count = Math.round(at(7, 34));
  for (let part = 0; part < 2; part++) {
    t.grains({ at: at(0.09, 0.2), span: at(0.45, 1.9), count: count >> 1, lo: at(900, 350), hi: at(4200, 2600), amp: at(0.16, 0.2), decay: [0.004, at(0.014, 0.03)] });
    yield;
  }
  t.echo([[at(0.11, 0.19) * j, 0.22], [at(0.23, 0.37) * j, 0.13]]);
}

// Bone dry snap on top of a finished body: a wide band burst, its click, and a tick that small speakers can play.
function crack(t, hz, amp, decay) {
  t.noise({ type: 'bp', f: hz, to: hz * 0.45, sweep: decay * 1.4, q: 0.6, amp, attack: 0.0003, decay });
  t.noise({ type: 'hp', f: hz * 1.4, amp: amp * 0.8, attack: 0.0001, decay: 0.0016 });
  t.tone({ f: 1100, to: 330, sweep: 0.003, amp: amp * 0.8, attack: 0.0003, decay: 0.005 });
  t.drive(0.8); // no single lucky sample may stick out
}

function* bells(t, notes, { gap = 0.07, decay = 0.16, bright = 1, wave = 'sine', amp = 0.6 } = {}) {
  for (let i = 0; i < notes.length; i++) {
    const at = i * gap;
    t.tone({ at, f: notes[i], amp, attack: 0.002, decay, wave });
    t.tone({ at, f: notes[i] * 2.005, amp: 0.3 * bright * amp, attack: 0.001, decay: decay * 0.6 });
    t.tone({ at, f: notes[i] * 5.4, amp: 0.14 * bright * amp, attack: 0.0005, decay: 0.012 });
    yield;
  }
}

function* clank(t, at, pitch, amp, long = 1) {
  t.ring({ at, pitch, amp, partials: [[412, 0.5, 0.09 * long], [893, 0.6, 0.07 * long], [1377, 0.5, 0.05 * long], [2310, 0.34, 0.03 * long], [3170, 0.2, 0.02 * long]] });
  t.noise({ at, type: 'bp', f: 1800 * pitch, q: 0.8, amp: amp * 0.8, attack: 0.0002, decay: 0.008 });
  t.tone({ at, f: 190 * pitch, to: 80 * pitch, sweep: 0.02, amp: amp * 0.9, decay: 0.04 });
  yield;
}

export const SOUNDS = {
  // ---- the player's guns ----
  'gun.vulcan': {
    db: 0, sec: 0.26, hz: 32000, n: 5, bus: 'gun', max: 3, gap: 0.045, pri: 3, jit: 0.03,
    *make(t) {
      const j = t.rnd(0.94, 1.07);
      t.noise({ f: 2300 * j, to: 420, sweep: 0.026, amp: 1, decay: 0.026 });
      t.tone({ f: 250 * j, to: 74, sweep: 0.015, amp: 1.05, attack: 0.0008, decay: 0.031 });
      t.drive(2.2);
      crack(t, 2300 * j, 1.5, 0.011);
      yield;
      // bolt slamming home, then the valley answering
      t.ring({ at: 0.05 * j, amp: 0.075, pitch: j, partials: [[1870, 1, 0.012], [2790, 0.7, 0.01], [4130, 0.5, 0.007]] });
      t.noise({ at: 0.049 * j, type: 'bp', f: 3000, q: 1.2, amp: 0.1, decay: 0.005 });
      t.noise({ at: 0.012, f: 820, to: 380, sweep: 0.08, amp: 0.13, attack: 0.01, decay: 0.05 });
    },
  },
  'gun.gatling': {
    db: -3, sec: 0.16, hz: 32000, n: 5, bus: 'gun', max: 3, gap: 0.03, pri: 3, jit: 0.035,
    *make(t) {
      const j = t.rnd(0.93, 1.08);
      t.noise({ f: 2900 * j, to: 620, sweep: 0.016, amp: 0.9, decay: 0.016 });
      t.tone({ f: 310 * j, to: 108, sweep: 0.011, amp: 0.95, attack: 0.0006, decay: 0.02 });
      t.drive(2);
      crack(t, 2900 * j, 1.25, 0.0075);
      yield;
      t.ring({ at: 0.03 * j, amp: 0.07, pitch: j, partials: [[2480, 1, 0.007], [3620, 0.7, 0.005]] });
      t.noise({ at: 0.01, f: 1000, amp: 0.08, attack: 0.006, decay: 0.028 });
    },
  },
  'gun.cannon': {
    db: 4.5, sec: 1, hz: 32000, n: 3, bus: 'gun', max: 2, gap: 0.08, pri: 3, jit: 0.025,
    *make(t) {
      const j = t.rnd(0.94, 1.06);
      t.noise({ f: 1700 * j, to: 230, sweep: 0.045, amp: 1.2, decay: 0.045 });
      t.tone({ f: 190 * j, to: 52, sweep: 0.032, amp: 1.4, attack: 0.001, decay: 0.055 });
      t.drive(2.8);
      crack(t, 1500 * j, 1.7, 0.022);
      yield;
      // the boom rolls away underneath
      t.tone({ at: 0.03, f: 62, to: 44, sweep: 0.1, amp: 0.34, attack: 0.03, decay: 0.11 });
      t.noise({ at: 0.02, f: 620, to: 170, sweep: 0.14, amp: 0.24, attack: 0.02, decay: 0.13 });
      yield;
      // the empty case hits the bed of the jeep
      t.ring({ at: 0.27 * j, amp: 0.075, pitch: j, partials: [[930, 0.8, 0.05], [1490, 1, 0.045], [2260, 0.6, 0.03], [3340, 0.35, 0.02]] });
      t.ring({ at: 0.36 * j, amp: 0.035, pitch: j * 1.03, partials: [[930, 0.8, 0.04], [1490, 1, 0.03], [2260, 0.6, 0.02]] });
      yield;
      t.echo([[0.13, 0.16], [0.24, 0.09]]);
    },
  },
  'gun.plasma': {
    db: 0.5, sec: 0.36, hz: 32000, n: 4, bus: 'gun', max: 3, gap: 0.05, pri: 3, jit: 0.025,
    *make(t) {
      const j = t.rnd(0.96, 1.05);
      t.noise({ type: 'bp', f: 3600, to: 1500, sweep: 0.02, q: 0.9, amp: 0.6, attack: 0.0004, decay: 0.012 });
      t.tone({ f: 1500 * j, to: 205, sweep: 0.026, wave: 'buzz', amp: 0.6, attack: 0.0008, decay: 0.042 });
      t.tone({ f: 2260 * j, to: 310, sweep: 0.024, wave: 'reed', amp: 0.42, attack: 0.0008, decay: 0.034, fm: 1.6, ratio: 0.503, fmDecay: 0.04 });
      yield;
      t.tone({ f: 210, to: 62, sweep: 0.02, amp: 1.1, decay: 0.045 });
      t.drive(1.9);
      t.filter('lp', 6500);
      crack(t, 3000, 0.9, 0.007);
      yield;
      // ionised air singing after the bolt
      t.tone({ at: 0.03, f: 640 * j, to: 420, sweep: 0.1, amp: 0.1, attack: 0.02, decay: 0.06, fm: 2.2, ratio: 2.76, fmDecay: 0.08 });
      t.noise({ at: 0.02, type: 'bp', f: 2300, to: 1200, sweep: 0.08, q: 2, amp: 0.09, attack: 0.01, decay: 0.05 });
    },
  },

  // ---- heavy weapons and drones ----
  'heavy.he_rocket': {
    db: 2.5, sec: 0.95, n: 2, bus: 'gun', max: 3, gap: 0.06, pri: 3,
    *make(t) {
      t.noise({ type: 'hp', f: 1800, amp: 0.6, attack: 0.0003, decay: 0.005 });
      t.tone({ f: 160, to: 52, sweep: 0.035, amp: 1.2, decay: 0.08 });
      t.noise({ f: 1500, to: 420, sweep: 0.05, amp: 0.9, decay: 0.06 });
      t.drive(2.2);
      yield;
      t.noise({ at: 0.015, type: 'bp', f: 620, to: 2100, sweep: 0.14, q: 0.9, amp: 0.62, attack: 0.03, hold: 0.06, decay: 0.16 });
      yield;
      t.noise({ at: 0.03, f: 420, to: 240, sweep: 0.2, amp: 0.4, attack: 0.03, decay: 0.18 });
      t.grains({ at: 0.05, span: 0.4, count: 9, lo: 1800, hi: 5200, amp: 0.13, decay: [0.003, 0.008] });
    },
  },
  'heavy.swarm_missile': {
    db: 0, sec: 0.55, n: 3, bus: 'gun', max: 4, gap: 0.035, pri: 3, jit: 0.05,
    *make(t) {
      const j = t.rnd(0.9, 1.12);
      t.noise({ type: 'bp', f: 1700, to: 600, sweep: 0.012, amp: 0.8, attack: 0.0004, decay: 0.012 });
      t.tone({ f: 260 * j, to: 95, sweep: 0.02, amp: 0.9, decay: 0.03 });
      t.noise({ at: 0.008, type: 'bp', f: 900 * j, to: 3300 * j, sweep: 0.09, q: 1.2, amp: 0.7, attack: 0.012, decay: 0.085 });
      yield;
      t.tone({ at: 0.01, f: 420 * j, to: 980 * j, sweep: 0.12, wave: 'reed', amp: 0.12, attack: 0.015, decay: 0.07 });
      t.noise({ at: 0.02, f: 500, amp: 0.25, attack: 0.02, decay: 0.08 });
    },
  },
  'heavy.napalm_mortar': {
    db: 1.5, sec: 0.6, n: 2, bus: 'gun', max: 3, gap: 0.06, pri: 3,
    *make(t) {
      // thoonk: a cork leaving a long steel tube
      t.noise({ type: 'bp', f: 900, to: 300, sweep: 0.015, amp: 0.8, attack: 0.0006, decay: 0.016 });
      t.tone({ f: 330, to: 128, sweep: 0.028, amp: 1.2, attack: 0.001, decay: 0.07 });
      t.ring({ amp: 0.8, partials: [[196, 0.7, 0.06], [392, 0.5, 0.045], [587, 0.32, 0.03], [905, 0.2, 0.02]] });
      t.drive(1.8);
      yield;
      t.noise({ at: 0.03, type: 'bp', f: 480, to: 1100, sweep: 0.12, q: 1.4, amp: 0.2, attack: 0.03, decay: 0.09 });
      t.ring({ at: 0.012, amp: 0.05, partials: [[1810, 1, 0.03], [2640, 0.6, 0.02]] });
    },
  },
  'heavy.pierce_torpedo': {
    db: 3, sec: 0.95, hz: 32000, n: 2, bus: 'gun', max: 2, gap: 0.08, pri: 3,
    *make(t) {
      t.noise({ type: 'hp', f: 2400, amp: 0.6, attack: 0.0002, decay: 0.004 });
      t.tone({ f: 1900, to: 130, sweep: 0.05, wave: 'buzz', amp: 0.55, decay: 0.09 });
      t.tone({ f: 150, to: 44, sweep: 0.045, amp: 1.4, decay: 0.12 });
      t.drive(2.2);
      yield;
      t.noise({ type: 'bp', f: 4200, to: 520, sweep: 0.12, q: 1.6, amp: 0.7, attack: 0.004, decay: 0.15 });
      yield;
      t.tone({ at: 0.02, f: 900, to: 300, sweep: 0.2, amp: 0.13, attack: 0.02, decay: 0.16, fm: 3, ratio: 1.503, fmDecay: 0.2 });
      t.echo([[0.12, 0.2], [0.21, 0.12]]);
    },
  },
  'drone.gun': {
    db: -9, sec: 0.12, hz: 32000, n: 3, bus: 'gun', max: 2, gap: 0.05, pri: 1, jit: 0.05,
    *make(t) {
      const j = t.rnd(0.94, 1.07);
      t.noise({ type: 'bp', f: 3000 * j, to: 1500, sweep: 0.01, amp: 0.8, attack: 0.0003, decay: 0.009 });
      t.tone({ f: 420 * j, to: 170, sweep: 0.012, amp: 0.9, decay: 0.018 });
      t.drive(1.7);
    },
  },
  'drone.laser': {
    db: -8, sec: 0.2, hz: 32000, n: 2, bus: 'gun', max: 2, gap: 0.05, pri: 1, jit: 0.04,
    *make(t) {
      t.tone({ f: 1950, to: 720, sweep: 0.03, wave: 'reed', amp: 0.7, attack: 0.001, decay: 0.035 });
      t.tone({ f: 975, to: 360, sweep: 0.03, amp: 0.5, attack: 0.001, decay: 0.04 });
      t.noise({ type: 'bp', f: 2600, q: 1.2, amp: 0.25, decay: 0.006 });
    },
  },

  // ---- hits ----
  'hit.flesh': {
    db: -7.5, sec: 0.14, n: 4, max: 3, gap: 0.035, pri: 1, jit: 0.06,
    *make(t) {
      t.noise({ type: 'bp', f: t.rnd(1500, 2200), to: 900, sweep: 0.012, amp: 0.95, attack: 0.0006, decay: 0.009 });
      t.noise({ f: 900, to: 280, sweep: 0.015, amp: 0.9, decay: 0.02 });
      t.tone({ f: 200, to: 82, sweep: 0.015, amp: 0.9, decay: 0.026 });
      t.drive(1.7);
    },
  },
  'hit.metal': {
    db: -7.5, sec: 0.24, hz: 32000, n: 5, max: 3, gap: 0.035, pri: 1, jit: 0.05,
    *make(t) {
      const p = t.rnd(0.86, 1.2);
      t.noise({ type: 'bp', f: 2600, q: 0.8, amp: 0.7, attack: 0.0002, decay: 0.004 });
      t.ring({ pitch: p, amp: 0.5, partials: [[1180, 0.8, 0.03], [1905, 1, 0.026], [2870, 0.6, 0.018], [4210, 0.3, 0.01]] });
      t.tone({ f: 340, to: 140, sweep: 0.012, amp: 0.8, decay: 0.018 });
      t.drive(1.5);
    },
  },
  'hit.wood': {
    db: -7, sec: 0.18, n: 3, max: 2, gap: 0.04, pri: 1, jit: 0.06,
    *make(t) {
      const p = t.rnd(0.88, 1.15);
      t.noise({ type: 'bp', f: 1700, q: 0.8, amp: 0.7, attack: 0.0003, decay: 0.006 });
      t.ring({ pitch: p, amp: 0.9, partials: [[330, 1, 0.022], [610, 0.8, 0.018], [1040, 0.5, 0.011]] });
      t.grains({ at: 0.012, span: 0.07, count: 4, lo: 1100, hi: 3000, amp: 0.3, decay: [0.002, 0.006] });
      t.drive(1.4);
    },
  },
  'hit.stone': {
    db: -7.5, sec: 0.22, n: 3, max: 2, gap: 0.04, pri: 1, jit: 0.06,
    *make(t) {
      t.noise({ type: 'bp', f: t.rnd(1900, 2600), to: 1300, q: 0.8, amp: 0.8, attack: 0.0003, decay: 0.009 });
      t.noise({ f: 700, to: 300, sweep: 0.02, amp: 0.7, decay: 0.022 });
      t.grains({ at: 0.02, span: 0.13, count: 6, lo: 1300, hi: 3600, amp: 0.3, decay: [0.002, 0.007], q: 3 });
    },
  },
  'hit.shield': {
    db: -5, sec: 0.34, n: 3, max: 2, gap: 0.06, pri: 2, jit: 0.04,
    *make(t) {
      const p = t.rnd(0.95, 1.06);
      t.noise({ type: 'bp', f: 2100, q: 0.9, amp: 0.4, attack: 0.0004, decay: 0.006 });
      t.tone({ f: 520 * p, to: 440 * p, sweep: 0.05, amp: 0.7, attack: 0.001, decay: 0.06, fm: 2.4, ratio: 1.41, fmDecay: 0.03 });
      t.tone({ f: 210 * p, to: 130, sweep: 0.03, amp: 0.6, decay: 0.05 });
      t.drive(1.4);
    },
  },
  crit: {
    db: -6, sec: 0.2, hz: 32000, n: 2, bus: 'ui', max: 2, gap: 0.05, pri: 2, jit: 0.02,
    *make(t) {
      t.noise({ type: 'bp', f: 4200, q: 1.5, amp: 0.4, attack: 0.0002, decay: 0.003 });
      t.tone({ f: DORIAN.a6, amp: 0.6, attack: 0.0006, decay: 0.026 });
      t.tone({ at: 0.018, f: DORIAN.d7, amp: 0.5, attack: 0.0006, decay: 0.032 });
    },
  },
  kill: {
    db: -2, sec: 0.26, n: 3, bus: 'ui', max: 2, gap: 0.05, pri: 2, jit: 0.05,
    *make(t) {
      t.noise({ f: 1300, to: 320, sweep: 0.018, amp: 0.8, attack: 0.0008, decay: 0.022 });
      t.tone({ f: 420, to: 72, sweep: 0.022, amp: 1.3, attack: 0.001, decay: 0.045 });
      t.drive(2.6);
    },
  },
  crush: {
    db: -2, sec: 0.32, n: 4, max: 2, gap: 0.05, pri: 2, jit: 0.06,
    *make(t) {
      t.tone({ f: 170, to: 60, sweep: 0.03, amp: 1.2, decay: 0.045 });
      t.noise({ f: 1200, to: 320, sweep: 0.03, amp: 0.8, decay: 0.03 });
      t.grains({ span: 0.12, count: 11, lo: 700, hi: 2800, amp: 1.2, decay: [0.003, 0.011], q: 1.2 });
      t.drive(2);
    },
  },

  // ---- blasts ----
  'boom.small': { db: 6, sec: 0.9, n: 4, bus: 'blast', max: 4, gap: 0.035, pri: 3, jit: 0.06, make: t => blast(t, 0) },
  'boom.medium': { db: 7.5, sec: 1.5, n: 4, bus: 'blast', max: 3, gap: 0.05, pri: 3, jit: 0.05, make: t => blast(t, 1) },
  'boom.big': { db: 9, sec: 2.4, n: 3, bus: 'blast', max: 3, gap: 0.08, pri: 4, jit: 0.04, make: t => blast(t, 2) },
  'boom.boss': { db: 10, sec: 3.1, n: 2, bus: 'blast', max: 2, gap: 0.12, pri: 4, jit: 0.03, make: t => blast(t, 3) },
  'boom.fire': {
    db: 6.5, sec: 1.5, n: 2, bus: 'blast', max: 2, gap: 0.09, pri: 3, jit: 0.05,
    *make(t) {
      t.noise({ f: 260, to: 1300, sweep: 0.05, amp: 1.1, attack: 0.018, hold: 0.03, decay: 0.12 });
      t.tone({ f: 105, to: 44, sweep: 0.1, amp: 1.4, attack: 0.012, decay: 0.16 });
      t.drive(2.2);
      yield;
      t.noise({ at: 0.08, f: 900, to: 260, sweep: 0.3, amp: 0.55, attack: 0.06, decay: 0.24 });
      const a = t.rnd(0, 6);
      t.shape(s => 1 + 0.28 * Math.sin(s * 88 + a) * Math.min(1, s * 6) + 0.18 * Math.sin(s * 143));
      yield;
      t.grains({ at: 0.12, span: 0.9, count: 18, lo: 1100, hi: 4200, amp: 0.24, decay: [0.002, 0.009], thin: 1.2 });
    },
  },

  // ---- the enemy: duller and thinner than the player's own guns ----
  'enemy.rifle': {
    db: -6.5, sec: 0.2, n: 4, max: 3, gap: 0.05, pri: 1, jit: 0.07,
    *make(t) {
      const j = t.rnd(0.92, 1.1);
      t.noise({ type: 'bp', f: 1500 * j, to: 800, sweep: 0.015, q: 0.9, amp: 0.9, attack: 0.0004, decay: 0.012 });
      t.tone({ f: 330 * j, to: 130, sweep: 0.012, amp: 0.6, decay: 0.018 });
      t.drive(1.5);
      t.noise({ at: 0.015, f: 700, amp: 0.12, attack: 0.01, decay: 0.035 });
    },
  },
  'enemy.shotgun': {
    db: -4, sec: 0.36, n: 3, max: 2, gap: 0.06, pri: 1, jit: 0.05,
    *make(t) {
      t.noise({ type: 'bp', f: 1300, to: 450, sweep: 0.03, q: 0.6, amp: 1.1, attack: 0.0004, decay: 0.032 });
      t.tone({ f: 200, to: 70, sweep: 0.02, amp: 1, decay: 0.04 });
      t.drive(2);
      yield;
      t.ring({ at: 0.17, amp: 0.07, partials: [[1250, 1, 0.012], [2150, 0.7, 0.009]] });
      t.ring({ at: 0.235, amp: 0.09, partials: [[1020, 1, 0.012], [1900, 0.7, 0.009]] });
    },
  },
  'enemy.cannon': {
    db: 1, sec: 0.7, n: 3, max: 2, gap: 0.07, pri: 2, jit: 0.05,
    *make(t) {
      const j = t.rnd(0.93, 1.07);
      t.noise({ type: 'bp', f: 1100 * j, to: 350, sweep: 0.03, q: 0.6, amp: 0.9, attack: 0.0005, decay: 0.03 });
      t.noise({ f: 800, to: 170, sweep: 0.05, amp: 1, decay: 0.06 });
      t.tone({ f: 150 * j, to: 50, sweep: 0.035, amp: 1.3, decay: 0.085 });
      t.drive(2.2);
      yield;
      t.echo([[0.12, 0.2], [0.22, 0.12]]);
    },
  },
  'enemy.rocket': {
    db: -2, sec: 0.75, n: 2, max: 2, gap: 0.07, pri: 2, jit: 0.05,
    *make(t) {
      t.tone({ f: 200, to: 75, sweep: 0.03, amp: 0.9, decay: 0.05 });
      t.noise({ type: 'bp', f: 1900, to: 700, sweep: 0.12, q: 1, amp: 0.8, attack: 0.008, decay: 0.13 });
      yield;
      t.noise({ f: 480, amp: 0.4, attack: 0.02, decay: 0.12 });
      t.grains({ at: 0.04, span: 0.3, count: 6, lo: 1500, hi: 3800, amp: 0.15 });
    },
  },
  'enemy.missile': {
    db: -2.5, sec: 0.85, n: 2, max: 2, gap: 0.08, pri: 2, jit: 0.04,
    *make(t) {
      // a homing missile whines, so that it is not mistaken for a rocket
      t.noise({ type: 'bp', f: 1000, to: 2400, sweep: 0.12, q: 1.4, amp: 0.6, attack: 0.015, decay: 0.15 });
      t.tone({ f: 380, to: 760, sweep: 0.2, wave: 'reed', amp: 0.4, attack: 0.03, hold: 0.06, decay: 0.13, vib: 0.03, vibRate: 17 });
      yield;
      t.tone({ f: 180, to: 80, sweep: 0.03, amp: 0.8, decay: 0.045 });
      t.noise({ f: 420, amp: 0.3, attack: 0.02, decay: 0.12 });
    },
  },
  'enemy.grenade': {
    db: -8, sec: 0.34, n: 2, max: 2, gap: 0.08, pri: 1, jit: 0.05,
    *make(t) {
      t.ring({ amp: 0.5, partials: [[2140, 1, 0.03], [3260, 0.6, 0.02]] });
      t.noise({ at: 0.03, type: 'bp', f: 500, to: 1300, sweep: 0.06, q: 1.3, amp: 0.7, attack: 0.04, decay: 0.045 });
    },
  },
  'enemy.mortar': {
    db: -0.5, sec: 0.55, n: 2, max: 2, gap: 0.08, pri: 2, jit: 0.05,
    *make(t) {
      t.tone({ f: 250, to: 92, sweep: 0.03, amp: 1.2, attack: 0.0015, decay: 0.07 });
      t.ring({ amp: 0.6, partials: [[147, 0.8, 0.07], [294, 0.5, 0.05], [452, 0.3, 0.035]] });
      t.noise({ type: 'bp', f: 1100, to: 420, sweep: 0.02, amp: 0.8, decay: 0.022 });
      t.drive(1.8);
      yield;
      t.echo([[0.15, 0.18]]);
    },
  },
  'sniper.lock': {
    db: -4, sec: 0.42, max: 2, gap: 0.1, pri: 4, jit: 0,
    *make(t) {
      for (const [at, f] of [[0, 988], [0.09, 988], [0.18, 1319]]) {
        t.tone({ at, f, wave: 'buzz', amp: 0.4, attack: 0.003, hold: at ? 0.045 : 0.035, decay: 0.012 + at * 0.2 });
        t.tone({ at, f: f * 2, amp: 0.15, attack: 0.003, hold: 0.04, decay: 0.012 });
      }
      yield;
      t.filter('lp', 4200);
    },
  },
  'sniper.fire': {
    db: 3, sec: 1.1, hz: 32000, n: 2, max: 2, gap: 0.08, pri: 3, jit: 0.03,
    *make(t) {
      t.noise({ type: 'hp', f: 2800, amp: 1.1, attack: 0.0002, decay: 0.006 });
      t.noise({ type: 'bp', f: 3000, to: 700, sweep: 0.025, q: 0.6, amp: 1, decay: 0.026 });
      t.tone({ f: 260, to: 64, sweep: 0.022, amp: 1.2, decay: 0.055 });
      t.drive(2.4);
      yield;
      t.noise({ at: 0.03, f: 1300, to: 340, sweep: 0.2, amp: 0.13, attack: 0.02, decay: 0.16 });
      t.echo([[0.17, 0.3], [0.31, 0.2], [0.44, 0.12]]);
    },
  },
  'mine.beep': {
    db: -5, sec: 0.12, max: 3, gap: 0.05, pri: 3, jit: 0,
    *make(t) {
      t.tone({ f: 1568, wave: 'reed', amp: 0.6, attack: 0.002, hold: 0.045, decay: 0.01 });
    },
  },
  hatch: {
    db: -4, sec: 0.7, n: 2, max: 2, gap: 0.1, pri: 2, jit: 0.05,
    *make(t) {
      yield* clank(t, 0, 0.8, 0.8);
      t.noise({ at: 0.05, type: 'bp', f: 2300, to: 1500, sweep: 0.2, q: 0.9, amp: 0.3, attack: 0.03, hold: 0.12, decay: 0.05 });
      t.saws({ at: 0.05, f: 70, to: 115, sweep: 0.2, voices: 2, amp: 0.3, attack: 0.03, hold: 0.22, decay: 0.03, cut: 800 });
      yield;
      yield* clank(t, 0.34, 0.62, 1, 1.3);
    },
  },

  // ---- the jeep ----
  hurt: {
    db: 3.5, sec: 0.42, n: 3, bus: 'blast', max: 2, gap: 0.09, pri: 4, jit: 0.04,
    *make(t) {
      const p = t.rnd(0.92, 1.08);
      t.noise({ type: 'bp', f: 1500, to: 500, sweep: 0.03, amp: 1, attack: 0.0004, decay: 0.028 });
      t.tone({ f: 230 * p, to: 62, sweep: 0.03, amp: 1.5, decay: 0.07 });
      t.ring({ pitch: p, amp: 0.55, partials: [[310, 1, 0.06], [540, 0.8, 0.05], [870, 0.6, 0.035], [1420, 0.4, 0.02]] });
      t.drive(2.6);
      yield;
      t.grains({ at: 0.04, span: 0.2, count: 6, lo: 1400, hi: 3600, amp: 0.2 });
    },
  },
  'shield.break': {
    db: 4, sec: 0.9, hz: 32000, bus: 'blast', max: 1, gap: 0.2, pri: 4,
    *make(t) {
      t.noise({ type: 'hp', f: 2000, amp: 0.8, attack: 0.0003, decay: 0.02 });
      t.tone({ f: 900, to: 110, sweep: 0.09, wave: 'reed', amp: 0.8, decay: 0.14, fm: 2, ratio: 1.41 });
      t.tone({ f: 180, to: 55, sweep: 0.04, amp: 1, decay: 0.09 });
      t.drive(1.8);
      yield;
      for (let i = 0; i < 14; i++) {
        t.ring({ at: 0.01 + t.rand() ** 1.7 * 0.42, amp: t.rnd(0.06, 0.2), pitch: t.rnd(0.8, 1.7), partials: [[1720, 1, 0.045], [2590, 0.7, 0.03], [3710, 0.4, 0.018]] });
        if (i % 5 === 4) yield;
      }
    },
  },
  'shield.up': {
    db: -2, sec: 0.8, bus: 'ui', max: 1, gap: 0.2, pri: 3, jit: 0,
    *make(t) {
      t.tone({ f: 220, to: 660, sweep: 0.1, wave: 'reed', amp: 0.4, attack: 0.03, hold: 0.12, decay: 0.09, fm: 1.4, ratio: 2.01, fmDecay: 0.2 });
      yield;
      t.noise({ type: 'bp', f: 700, to: 3000, sweep: 0.12, q: 1.6, amp: 0.25, attack: 0.08, decay: 0.09 });
      t.tone({ at: 0.18, f: DORIAN.a5, amp: 0.4, attack: 0.004, decay: 0.12 });
      t.tone({ at: 0.18, f: DORIAN.d6, amp: 0.35, attack: 0.004, decay: 0.14 });
    },
  },
  dash: {
    db: 0.5, sec: 0.55, n: 2, max: 1, gap: 0.12, pri: 3, jit: 0.04,
    *make(t) {
      t.noise({ type: 'bp', f: 480, to: 2300, sweep: 0.07, q: 1, amp: 0.9, attack: 0.012, hold: 0.05, decay: 0.08 });
      t.tone({ f: 140, to: 58, sweep: 0.05, amp: 1, decay: 0.06 });
      yield;
      t.saws({ f: 75, to: 190, sweep: 0.1, voices: 2, detune: 0.012, amp: 0.7, attack: 0.012, hold: 0.14, decay: 0.05, cut: 500, cutTo: 1700, cutSweep: 0.1 });
      t.drive(1.8);
    },
  },
  die: {
    db: 8, sec: 2.3, bus: 'blast', max: 1, gap: 0.5, pri: 4, jit: 0,
    *make(t) {
      yield* blast(t, 1.7);
      t.saws({ at: 0.12, f: 260, to: 42, sweep: 0.42, voices: 2, detune: 0.01, amp: 0.55, attack: 0.05, hold: 0.55, decay: 0.2, cut: 1500, cutTo: 300, cutSweep: 0.5 });
      yield;
      yield* clank(t, 0.55, 0.75, 0.4, 1.4);
      yield* clank(t, 0.83, 0.95, 0.28, 1.2);
      yield* clank(t, 1.02, 0.85, 0.18, 1.2);
    },
  },
  revive: {
    db: 2, sec: 1.5, bus: 'ui', max: 1, gap: 0.5, pri: 4, jit: 0,
    *make(t) {
      t.noise({ type: 'bp', f: 300, to: 2600, sweep: 0.25, q: 1, amp: 0.4, attack: 0.32, decay: 0.08 });
      yield;
      for (const [i, f] of [146.8, 220, 293.7, 440].entries()) {
        t.saws({ at: 0.1 + i * 0.1, f, voices: 3, detune: 0.005, amp: 0.34, attack: 0.02, hold: 0.72 - i * 0.1, decay: 0.12, cut: 500, cutTo: 2400, cutSweep: 0.15 });
        yield;
      }
      t.tone({ at: 0.4, f: DORIAN.d6, amp: 0.25, attack: 0.004, decay: 0.2 });
      t.tone({ at: 0.4, f: 110, to: 55, sweep: 0.05, amp: 0.8, decay: 0.12 });
      t.drive(1.4);
    },
  },
  skid: {
    db: -8, sec: 0.55, n: 2, max: 1, gap: 0.25, pri: 1, jit: 0.08,
    *make(t) {
      t.noise({ type: 'bp', f: 980, to: 760, sweep: 0.2, q: 5, amp: 0.55, attack: 0.03, hold: 0.12, decay: 0.07 });
      t.noise({ type: 'bp', f: 1500, to: 1200, sweep: 0.2, q: 3, amp: 0.25, attack: 0.03, hold: 0.1, decay: 0.06 });
      yield;
      t.noise({ f: 600, amp: 0.55, attack: 0.02, hold: 0.12, decay: 0.08 });
      t.grains({ at: 0.03, span: 0.35, count: 10, lo: 900, hi: 2600, amp: 0.25 });
    },
  },

  // ---- the world ----
  'gate.open': {
    db: 3, sec: 1.8, max: 1, gap: 0.4, pri: 3, jit: 0,
    *make(t) {
      yield* clank(t, 0, 0.6, 1, 1.6);
      t.saws({ at: 0.1, f: 48, to: 62, sweep: 0.6, voices: 3, detune: 0.02, amp: 0.6, attack: 0.08, hold: 0.75, decay: 0.08, cut: 700 });
      t.noise({ at: 0.1, f: 420, amp: 0.55, attack: 0.08, hold: 0.75, decay: 0.08 });
      yield;
      for (let i = 0; i < 9; i++) { // chain over the wheel
        t.ring({ at: 0.14 + i * 0.09, pitch: t.rnd(0.9, 1.1), amp: 0.13, partials: [[760, 1, 0.018], [1290, 0.7, 0.012], [2050, 0.4, 0.008]] });
      }
      yield;
      yield* clank(t, 1.02, 0.45, 1.3, 2);
      t.tone({ at: 1.02, f: 110, to: 42, sweep: 0.05, amp: 1.1, decay: 0.12 });
      t.drive(1.5);
    },
  },
  'power.down': {
    db: 1, sec: 1.4, max: 1, gap: 0.3, pri: 3, jit: 0,
    *make(t) {
      t.noise({ type: 'bp', f: 2600, q: 0.7, amp: 0.7, attack: 0.0004, decay: 0.012 });
      t.saws({ f: 440, to: 38, sweep: 0.3, voices: 3, detune: 0.008, amp: 0.8, attack: 0.004, hold: 0.55, decay: 0.12, cut: 2600, cutTo: 260, cutSweep: 0.32 });
      yield;
      t.tone({ f: 900, to: 70, sweep: 0.28, amp: 0.3, attack: 0.004, hold: 0.5, decay: 0.1 });
      t.tone({ f: 120, to: 45, sweep: 0.05, amp: 1, decay: 0.1 });
      yield;
      t.grains({ span: 0.6, count: 10, lo: 2000, hi: 5000, amp: 0.3, decay: [0.002, 0.006] });
      yield* clank(t, 0.86, 0.5, 0.5);
    },
  },
  'door.open': {
    db: -4, sec: 0.5, max: 2, gap: 0.12, pri: 2, jit: 0.05,
    *make(t) {
      t.noise({ type: 'bp', f: 900, q: 0.8, amp: 0.9, attack: 0.0005, decay: 0.014 });
      t.ring({ amp: 0.9, partials: [[185, 1, 0.045], [330, 0.7, 0.03], [610, 0.4, 0.02]] });
      yield;
      t.tone({ at: 0.06, f: 300, to: 470, sweep: 0.08, wave: 'buzz', amp: 0.11, attack: 0.02, hold: 0.09, decay: 0.03, vib: 0.05, vibRate: 31 });
      t.noise({ at: 0.24, f: 700, to: 250, sweep: 0.02, amp: 0.7, decay: 0.028 });
      t.tone({ at: 0.24, f: 150, to: 75, sweep: 0.02, amp: 0.7, decay: 0.035 });
    },
  },
  help: {
    db: -4, sec: 0.65, n: 2, max: 2, gap: 0.3, pri: 2, jit: 0.02,
    *make(t, v) {
      // a two-finger whistle: "over here!"
      const k = v ? 1.122 : 1;
      t.tone({ f: 1150 * k, to: 1780 * k, sweep: 0.05, amp: 0.6, attack: 0.02, hold: 0.09, decay: 0.022, vib: 0.006, vibRate: 24 });
      t.tone({ at: 0.23, f: 2050 * k, to: 1320 * k, sweep: 0.07, amp: 0.6, attack: 0.016, hold: 0.12, decay: 0.035, vib: 0.006, vibRate: 24 });
      yield;
      t.noise({ type: 'bp', f: 1700 * k, q: 4, amp: 0.05, attack: 0.02, hold: 0.36, decay: 0.03 });
      t.space(0.25, 0.4);
    },
  },
  rescue: {
    db: -1.5, sec: 0.95, bus: 'ui', max: 2, gap: 0.12, pri: 3, jit: 0,
    *make(t) {
      yield* bells(t, [DORIAN.d5, DORIAN.a5, DORIAN.d6], { gap: 0.075, decay: 0.15 });
      for (const [i, f] of [293.7, 440].entries()) {
        t.saws({ at: 0.02 + i * 0.075, f, voices: 2, amp: 0.3, attack: 0.012, hold: 0.24 - i * 0.05, decay: 0.09, cut: 700, cutTo: 2300, cutSweep: 0.06 });
      }
      yield;
      t.space(0.2, 0.4);
    },
  },
  thanks: {
    db: -2.5, sec: 0.75, n: 2, bus: 'ui', max: 2, gap: 0.09, pri: 2, jit: 0,
    *make(t, v) {
      yield* bells(t, v ? [DORIAN.a5, DORIAN.d6, DORIAN.f6] : [DORIAN.g5, DORIAN.c6, DORIAN.d6], { gap: 0.06, decay: 0.1, bright: 0.8 });
      t.space(0.18, 0.35);
    },
  },
  coin: {
    db: -5.5, sec: 0.36, hz: 32000, bus: 'ui', max: 3, gap: 0.045, pri: 1, jit: 0,
    *make(t) {
      t.tone({ f: DORIAN.d6, amp: 0.5, attack: 0.001, decay: 0.018 });
      t.tone({ at: 0.032, f: DORIAN.a6, amp: 0.6, attack: 0.001, decay: 0.075 });
      t.tone({ at: 0.032, f: DORIAN.a6 * 2.76, amp: 0.12, attack: 0.0005, decay: 0.022 });
      t.tone({ f: DORIAN.d6 * 2.76, amp: 0.14, attack: 0.0005, decay: 0.012 });
    },
  },
  heal: {
    db: -3, sec: 1, bus: 'ui', max: 1, gap: 0.15, pri: 3, jit: 0,
    *make(t) {
      yield* bells(t, [DORIAN.f5, DORIAN.a5, DORIAN.c6, DORIAN.f6], { gap: 0.065, decay: 0.17, bright: 0.5 });
      t.noise({ type: 'bp', f: 900, to: 2600, sweep: 0.15, q: 1.5, amp: 0.08, attack: 0.1, decay: 0.12 });
      t.space(0.25, 0.5);
    },
  },
  capsule: {
    db: -1, sec: 0.75, bus: 'ui', max: 1, gap: 0.15, pri: 3, jit: 0,
    *make(t) {
      t.noise({ type: 'bp', f: 500, to: 2600, sweep: 0.08, q: 1.2, amp: 0.4, attack: 0.06, decay: 0.05 });
      t.ring({ at: 0.1, amp: 0.3, partials: [[1240, 1, 0.02], [2080, 0.6, 0.015]] });
      t.tone({ at: 0.1, f: 180, to: 85, sweep: 0.02, amp: 0.9, decay: 0.045 });
      yield;
      for (const f of [293.7, 440, 587.3]) t.saws({ at: 0.11, f, voices: 2, amp: 0.3, attack: 0.006, hold: 0.13, decay: 0.09, cut: 3000, cutTo: 900, cutSweep: 0.12 });
      yield;
      t.drive(1.3);
    },
  },
  'weapon.up': {
    db: 2.5, sec: 1.5, bus: 'ui', max: 1, gap: 0.3, pri: 4, jit: 0,
    *make(t) {
      t.noise({ type: 'bp', f: 300, to: 2400, sweep: 0.12, q: 1.2, amp: 0.4, attack: 0.18, decay: 0.03 });
      yield* clank(t, 0.05, 1.25, 0.4, 0.6);
      yield* clank(t, 0.13, 1.4, 0.45, 0.6);
      yield* clank(t, 0.23, 0.7, 1, 1.3);
      t.tone({ at: 0.23, f: 120, to: 50, sweep: 0.05, amp: 1.2, decay: 0.12 });
      for (const f of [146.8, 220, 293.7, 440, 587.3]) {
        t.saws({ at: 0.235, f, voices: 3, detune: 0.005, amp: 0.36, attack: 0.008, hold: 0.36, decay: 0.16, cut: 3400, cutTo: 1100, cutSweep: 0.25 });
        yield;
      }
      t.drive(1.6);
    },
  },
  jet: {
    db: 5, sec: 1.9, max: 2, gap: 0.3, pri: 3, jit: 0.03,
    *make(t) {
      const near = 0.85; // it is overhead here; the pitch falls as it passes
      t.noise({ type: 'bp', f: 1500, to: 1500, q: 0.6, amp: 0.8, attack: 0.05, hold: 1.8 });
      yield;
      t.shape(s => 1 / (1 + ((s - near) / 0.16) ** 2) ** 0.75);
      t.noise({ at: near - 0.05, f: 700, to: 130, sweep: 0.4, amp: 0.9, attack: 0.09, decay: 0.26 });
      yield;
      let phase = 0;
      const { d, rate } = t;
      for (let i = 0; i < d.length; i++) { // turbine whine with a real doppler curve
        const s = i / rate - near;
        const hz = 860 - 300 * (s / Math.sqrt(s * s + 0.03));
        phase += (hz * Math.PI * 2) / rate;
        d[i] += (0.2 * (Math.sin(phase) + 0.5 * Math.sin(phase * 1.507))) / (1 + (s / 0.2) ** 2);
      }
      yield;
      t.drive(1.8);
      t.shape(s => Math.min(1, s * 12) * Math.min(1, (1.9 - s) * 5));
    },
  },
  'bomb.fall': {
    db: -3, sec: 1.05, max: 2, gap: 0.12, pri: 2, jit: 0.04,
    *make(t) {
      t.tone({ f: 1650, to: 420, sweep: 0.65, amp: 0.5, attack: 0.12, hold: 0.62, decay: 0.05, vib: 0.008, vibRate: 9 });
      t.noise({ type: 'bp', f: 1700, to: 600, sweep: 0.6, q: 5, amp: 0.22, attack: 0.15, hold: 0.6, decay: 0.05 });
      yield;
      t.shape(s => 0.4 + 0.75 * s);
    },
  },
  'airstrike.call': {
    db: -1, sec: 1.05, bus: 'ui', max: 1, gap: 0.4, pri: 3, jit: 0,
    *make(t) {
      t.noise({ type: 'bp', f: 1700, q: 0.8, amp: 0.4, attack: 0.001, hold: 0.05, decay: 0.012 });
      t.noise({ at: 0.06, type: 'bp', f: 1500, q: 0.9, amp: 0.05, attack: 0.01, hold: 0.74, decay: 0.01 });
      yield;
      for (const [at, f, hold] of [[0.12, 784, 0.07], [0.25, 784, 0.07], [0.38, 1174.7, 0.24]]) {
        t.tone({ at, f, wave: 'buzz', amp: 0.45, attack: 0.004, hold, decay: 0.012 });
        t.tone({ at, f: f * 1.5, amp: 0.14, attack: 0.004, hold, decay: 0.012 });
      }
      yield;
      t.noise({ at: 0.8, type: 'bp', f: 1900, q: 0.8, amp: 0.45, attack: 0.001, hold: 0.04, decay: 0.03 });
      t.filter('hp', 380);
      t.filter('lp', 3300);
    },
  },

  // ---- bosses ----
  warning: {
    db: 1.5, sec: 1.4, max: 1, gap: 0.5, pri: 4, jit: 0,
    *make(t) {
      for (const at of [0, 0.6]) {
        t.saws({ at, f: 311, to: 466, sweep: 0.12, voices: 3, detune: 0.007, amp: 0.8, attack: 0.02, hold: 0.36, decay: 0.05, cut: 1700, q: 1.2 });
        t.saws({ at, f: 155.5, to: 233, sweep: 0.12, voices: 2, detune: 0.007, amp: 0.6, attack: 0.02, hold: 0.36, decay: 0.05, cut: 1100 });
        yield;
      }
      t.drive(1.8);
      t.space(0.3, 0.6);
    },
  },
  'boss.charge': {
    db: 2, sec: 1.05, max: 1, gap: 0.3, pri: 4, jit: 0,
    *make(t) {
      // a huge engine revving against its brakes
      t.saws({ f: 38, to: 128, sweep: 0.4, voices: 3, detune: 0.02, amp: 0.9, attack: 0.06, hold: 0.68, decay: 0.06, cut: 300, cutTo: 2100, cutSweep: 0.5, q: 1 });
      t.noise({ type: 'bp', f: 260, to: 1500, sweep: 0.5, q: 1, amp: 0.45, attack: 0.3, hold: 0.42, decay: 0.05 });
      yield;
      t.shape(s => (0.72 + 0.28 * Math.sin(s * (90 + 130 * s))) * (0.45 + 0.7 * s));
      t.drive(2.4);
    },
  },
  'boss.ram': {
    db: 7.5, sec: 1.5, bus: 'blast', max: 1, gap: 0.2, pri: 4,
    *make(t) {
      t.noise({ type: 'bp', f: 1300, to: 300, sweep: 0.05, q: 0.6, amp: 1.2, attack: 0.0004, decay: 0.06 });
      t.tone({ f: 130, to: 34, sweep: 0.08, amp: 1.7, decay: 0.24 });
      t.drive(2.4);
      yield;
      t.ring({ amp: 0.42, partials: [[131, 1, 0.3], [217, 0.9, 0.24], [349, 0.7, 0.2], [563, 0.6, 0.14], [912, 0.4, 0.09], [1481, 0.3, 0.05]] });
      t.noise({ at: 0.04, f: 380, to: 130, sweep: 0.3, amp: 0.5, attack: 0.02, decay: 0.2 });
      yield;
      t.grains({ at: 0.08, span: 0.7, count: 16, lo: 500, hi: 3200, amp: 0.3, decay: [0.005, 0.02] });
      t.echo([[0.17, 0.2]]);
    },
  },
  'boss.stun': {
    db: 1, sec: 1.4, max: 1, gap: 0.4, pri: 3, jit: 0,
    *make(t) {
      t.saws({ f: 210, to: 52, sweep: 0.4, voices: 2, detune: 0.01, amp: 0.7, attack: 0.005, hold: 0.7, decay: 0.12, cut: 1500, cutTo: 500, cutSweep: 0.5, vib: 0.11, vibRate: 7, vibIn: 0 });
      yield;
      for (const at of [0.02, 0.19, 0.31, 0.55, 0.74]) { // sparks
        t.noise({ at, type: 'bp', f: t.rnd(2400, 3800), q: 0.9, amp: 0.45, attack: 0.0004, hold: 0.012, decay: 0.016 });
      }
      t.noise({ at: 0.1, type: 'bp', f: 2600, q: 0.7, amp: 0.12, attack: 0.1, hold: 0.5, decay: 0.12 }); // steam
      t.drive(1.6);
    },
  },
  'rail.charge': {
    db: 0.5, sec: 0.98, max: 3, gap: 0.12, pri: 4, jit: 0,
    *make(t) {
      // the pitch climbs in a straight line of octaves, then it stops dead: that silence is the shot
      const { d, rate } = t;
      let p = 0;
      let q = 0;
      for (let i = 0; i < d.length; i++) {
        const s = Math.min(1, i / (0.95 * rate));
        const hz = 130 * 2 ** (3.1 * s);
        p += (hz * Math.PI * 2) / rate;
        q += ((9 + 34 * s) * Math.PI * 2) / rate;
        const swell = (0.25 + 0.75 * s * s) * (0.7 + 0.3 * Math.sin(q));
        d[i] = swell * (0.55 * Math.sin(p + 0.9 * Math.sin(p)) + 0.35 * Math.sin(p * 1.5) + 0.25 * Math.sin(p * 0.5));
      }
      yield;
      t.noise({ type: 'bp', f: 700, to: 4200, sweep: 0.5, q: 2, amp: 0.2, attack: 0.8, hold: 0.12, decay: 0.01 });
      t.shape(s => Math.min(1, s * 25) * Math.min(1, Math.max(0, (0.965 - s) * 60)));
    },
  },
  'rail.fire': {
    db: 8, sec: 1.8, hz: 32000, bus: 'blast', max: 2, gap: 0.1, pri: 4,
    *make(t) {
      t.noise({ type: 'hp', f: 2200, amp: 1, attack: 0.0002, decay: 0.012 });
      t.tone({ f: 2600, to: 90, sweep: 0.07, wave: 'buzz', amp: 0.9, decay: 0.13 });
      t.tone({ f: 140, to: 36, sweep: 0.08, amp: 1.7, decay: 0.26 });
      yield;
      t.noise({ f: 2400, to: 180, sweep: 0.1, amp: 1, decay: 0.16 });
      t.drive(2.6);
      yield;
      t.tone({ at: 0.05, f: 620, to: 190, sweep: 0.4, amp: 0.2, attack: 0.02, decay: 0.24, fm: 4, ratio: 1.503, fmDecay: 0.4 });
      yield;
      t.grains({ at: 0.1, span: 0.8, count: 14, lo: 2000, hi: 5200, amp: 0.16, decay: [0.002, 0.01] });
      t.echo([[0.15, 0.24], [0.29, 0.15]]);
    },
  },
  'boss.phase': {
    db: 8.5, sec: 2.4, bus: 'blast', max: 1, gap: 0.5, pri: 4, jit: 0,
    *make(t) {
      yield* blast(t, 2.2);
      for (let i = 0; i < 6; i++) yield* clank(t, 0.12 + t.rand() * 0.6, t.rnd(0.5, 1.1), 0.3, 1.5);
      // the wounded machine roars
      t.saws({ at: 0.35, f: 62, to: 98, sweep: 0.35, voices: 4, detune: 0.03, amp: 0.7, attack: 0.18, hold: 0.7, decay: 0.2, cut: 400, cutTo: 1500, cutSweep: 0.4, q: 1.4 });
      yield;
    },
  },
  'boss.die': {
    db: 10, sec: 3.6, bus: 'blast', max: 1, gap: 1, pri: 4, jit: 0,
    *make(t) {
      // a chain of blasts that hurries towards the last one
      for (const [at, a] of [[0, 0.75], [0.42, 0.55], [0.74, 0.65], [1.0, 0.7], [1.2, 0.75], [1.36, 0.8]]) {
        const j = t.rnd(0.85, 1.15);
        t.noise({ at, f: 1500 * j, to: 210, sweep: 0.08, amp: a, attack: 0.001, decay: 0.1 });
        t.tone({ at, f: 135 * j, to: 42, sweep: 0.06, amp: a * 1.2, decay: 0.12 });
        yield;
      }
      const end = 1.62;
      t.noise({ at: end, type: 'hp', f: 1500, amp: 0.8, attack: 0.0003, decay: 0.01 });
      t.noise({ at: end, f: 1300, to: 90, sweep: 0.24, amp: 1.5, attack: 0.002, decay: 0.42 });
      yield;
      t.tone({ at: end, f: 98, to: 28, sweep: 0.2, amp: 1.9, attack: 0.002, decay: 0.55 });
      yield;
      t.saws({ at: 0.1, f: 190, to: 40, sweep: 0.8, voices: 3, detune: 0.02, amp: 0.4, attack: 0.1, hold: 1.3, decay: 0.2, cut: 1300, cutTo: 260, cutSweep: 0.9 });
      yield;
      t.drive(2.2);
      yield;
      t.grains({ at: end + 0.2, span: 1.5, count: 22, lo: 350, hi: 2600, amp: 0.24, decay: [0.005, 0.028] });
      yield;
      t.grains({ at: 0.1, span: 1.5, count: 16, lo: 900, hi: 4000, amp: 0.2, thin: 1 });
      yield;
      t.echo([[0.21, 0.2], [0.39, 0.12]]);
    },
  },
  // ---- the clever enemies and the new bosses ----
  'order.call': { // an officer's whistle: pea whistle, two blasts
    db: -1, sec: 0.8, max: 1, gap: 0.4, pri: 3, jit: 0.03,
    *make(t) {
      for (const [at, hold] of [[0, 0.09], [0.2, 0.3]]) {
        t.tone({ at, f: 2350, to: 2480, sweep: 0.05, amp: 0.6, attack: 0.008, hold, decay: 0.05, vib: 0.05, vibRate: 34 });
        t.noise({ at, type: 'bp', f: 2500, q: 3, amp: 0.4, attack: 0.008, hold, decay: 0.05 });
        yield;
      }
      t.echo([[0.13, 0.16]]);
    },
  },
  weld: {
    db: -9, sec: 0.3, n: 3, max: 2, gap: 0.09, pri: 0, jit: 0.1,
    *make(t) {
      t.grains({ span: 0.2, count: 14, lo: 1800, hi: 5600, amp: 0.5, decay: [0.002, 0.012] });
      t.noise({ type: 'bp', f: 3400, q: 0.8, amp: 0.35, attack: 0.004, hold: 0.08, decay: 0.06 });
      yield;
    },
  },
  // ---- attacks from the sky, secrets ----
  siren: {
    db: 1, sec: 2.2, max: 1, gap: 2, pri: 4, jit: 0,
    *make(t) {
      for (let i = 0; i < 2; i++) {
        t.saws({ at: i * 0.95, f: 290, to: 620, sweep: 0.5, voices: 3, detune: 0.012, amp: 0.6, attack: 0.08, hold: 0.6, decay: 0.16, cut: 1900 });
        yield;
        t.saws({ at: i * 0.95, f: 435, to: 930, sweep: 0.5, voices: 2, detune: 0.01, amp: 0.3, attack: 0.08, hold: 0.6, decay: 0.16, cut: 2400 });
        yield;
      }
      t.space(0.3, 0.5);
    },
  },
  plane: {
    db: 0, sec: 3, max: 1, gap: 2, pri: 3, jit: 0.02,
    *make(t) {
      // four big propellers come, pass and go
      for (const f of [74, 77.5, 111, 149]) {
        t.saws({ f: f * 1.12, to: f * 0.88, sweep: 2.4, voices: 2, detune: 0.008, amp: 0.42, attack: 0.9, hold: 0.7, decay: 0.55, cut: 900 });
        yield;
      }
      t.noise({ type: 'bp', f: 700, to: 320, sweep: 2, q: 0.6, amp: 0.4, attack: 1, hold: 0.5, decay: 0.5 });
      yield;
      t.drive(1.3);
    },
  },
  chute: {
    db: -3, sec: 0.6, n: 3, max: 3, gap: 0.06, pri: 2, jit: 0.08,
    *make(t) {
      t.noise({ type: 'bp', f: 900, to: 2300, sweep: 0.12, q: 0.8, amp: 0.45, attack: 0.1, decay: 0.03 });
      t.noise({ at: 0.13, f: 1300, to: 240, sweep: 0.08, amp: 1, attack: 0.002, decay: 0.07 });
      yield;
      t.tone({ at: 0.13, f: 170, to: 70, sweep: 0.05, amp: 0.8, decay: 0.07 });
      t.grains({ at: 0.18, span: 0.3, count: 9, lo: 700, hi: 1900, amp: 0.14, decay: [0.006, 0.016] });
      yield;
    },
  },
  radar: {
    db: -9, sec: 0.3, max: 1, gap: 0.12, pri: 1, jit: 0,
    *make(t) {
      t.tone({ f: 1396.9, amp: 0.6, attack: 0.002, hold: 0.02, decay: 0.05 });
      t.tone({ f: 2793.8, amp: 0.16, attack: 0.001, decay: 0.03 });
      t.echo([[0.09, 0.25]]);
      yield;
    },
  },
  dig: {
    db: -5, sec: 0.3, n: 4, max: 2, gap: 0.05, pri: 1, jit: 0.1,
    *make(t) {
      t.noise({ f: 1500, to: 420, sweep: 0.06, amp: 0.9, attack: 0.004, decay: 0.05 });
      t.grains({ at: 0.02, span: 0.16, count: 10, lo: 900, hi: 3200, amp: 0.22, decay: [0.003, 0.01] });
      yield;
    },
  },
  secret: {
    db: 1, sec: 1.3, max: 1, gap: 0.3, pri: 4, jit: 0,
    *make(t) {
      yield* bells(t, [DORIAN.d5, DORIAN.a5, DORIAN.d6, DORIAN.f6, DORIAN.a6], { gap: 0.075, decay: 0.24, bright: 1.1 });
      t.space(0.3, 0.6);
    },
  },
  chest: {
    db: 2, sec: 1.4, max: 1, gap: 0.3, pri: 4, jit: 0,
    *make(t) {
      yield* clank(t, 0, 0.7, 0.8, 1.4);
      t.saws({ at: 0.02, f: 150, to: 260, sweep: 0.16, voices: 2, amp: 0.2, attack: 0.03, hold: 0.1, decay: 0.05, cut: 1000 });
      yield;
      for (const [i, f] of [DORIAN.d5, DORIAN.g5 * 1.122, DORIAN.d6, DORIAN.f6 * 1.059].entries()) {
        t.tone({ at: 0.1 + i * 0.012, f, amp: 0.42, attack: 0.004, hold: 0.12, decay: 0.3, wave: 'reed' });
        yield;
      }
      yield* bells(t, [DORIAN.d7, DORIAN.a6, DORIAN.d7], { gap: 0.09, decay: 0.14, amp: 0.22 });
      t.space(0.3, 0.6);
    },
  },
  alarm: {
    db: 2, sec: 1.5, max: 1, gap: 1, pri: 4, jit: 0,
    *make(t) {
      for (let i = 0; i < 4; i++) {
        t.saws({ at: i * 0.32, f: i % 2 ? 622 : 784, voices: 2, detune: 0.01, amp: 0.7, attack: 0.006, hold: 0.24, decay: 0.03, cut: 2600 });
        yield;
      }
    },
  },
  nova: {
    db: 3, sec: 0.9, n: 2, bus: 'blast', max: 2, gap: 0.1, pri: 3, jit: 0.05,
    *make(t) {
      t.tone({ f: 240, to: 48, sweep: 0.16, amp: 1.2, attack: 0.002, decay: 0.2 });
      t.saws({ f: 1500, to: 180, sweep: 0.2, voices: 3, detune: 0.03, amp: 0.5, attack: 0.002, hold: 0.06, decay: 0.12, cut: 5200, cutTo: 600, cutSweep: 0.25 });
      yield;
      t.grains({ at: 0.03, span: 0.4, count: 26, lo: 1800, hi: 6000, amp: 0.24, decay: [0.002, 0.008] });
      yield;
    },
  },
  'gun.built': {
    db: 0, sec: 0.9, max: 1, gap: 0.2, pri: 3, jit: 0,
    *make(t) {
      yield* clank(t, 0, 0.8, 0.7, 1.4);
      yield* clank(t, 0.14, 1.15, 0.8, 1.4);
      t.saws({ at: 0.24, f: 90, to: 150, sweep: 0.2, voices: 2, detune: 0.01, amp: 0.5, attack: 0.02, hold: 0.2, decay: 0.06, cut: 900 });
    },
  },
  'dive.lock': {
    db: -3, sec: 0.42, max: 2, gap: 0.12, pri: 3, jit: 0,
    *make(t) {
      for (let i = 0; i < 3; i++) t.tone({ at: i * 0.1, f: 1300 + i * 260, amp: 0.6, attack: 0.002, hold: 0.03, decay: 0.03, wave: 'reed' });
      yield;
    },
  },
  dive: {
    db: 0, sec: 0.8, n: 2, max: 2, gap: 0.08, pri: 3, jit: 0.06,
    *make(t) {
      t.saws({ f: 960, to: 300, sweep: 0.45, voices: 3, detune: 0.02, amp: 0.6, attack: 0.02, hold: 0.36, decay: 0.16, cut: 3000, cutTo: 900, cutSweep: 0.5 });
      t.noise({ type: 'bp', f: 2600, to: 700, sweep: 0.4, q: 1, amp: 0.5, attack: 0.03, hold: 0.25, decay: 0.16 });
      yield;
    },
  },
  zap: {
    db: 4, sec: 0.8, n: 3, hz: 32000, bus: 'blast', max: 3, gap: 0.05, pri: 3, jit: 0.08,
    *make(t) {
      t.noise({ type: 'hp', f: 2600, amp: 1, attack: 0.0002, decay: 0.01 });
      t.tone({ f: 1900 * t.rnd(0.9, 1.1), to: 120, sweep: 0.05, wave: 'buzz', amp: 0.8, decay: 0.1 });
      yield;
      t.noise({ f: 1500, to: 150, sweep: 0.1, amp: 0.9, attack: 0.002, decay: 0.15 });
      t.grains({ at: 0.03, span: 0.4, count: 16, lo: 2200, hi: 6500, amp: 0.4, decay: [0.001, 0.008], thin: 1 });
      t.drive(2.2);
      yield;
      t.echo([[0.12, 0.2]]);
    },
  },
  'flame.burst': {
    db: 3, sec: 1.1, max: 2, gap: 0.2, pri: 3, jit: 0.04,
    *make(t) {
      t.noise({ f: 300, to: 1700, sweep: 0.14, amp: 1.1, attack: 0.05, hold: 0.1, decay: 0.32 });
      t.noise({ type: 'bp', f: 700, to: 2300, sweep: 0.2, q: 0.8, amp: 0.6, attack: 0.03, hold: 0.12, decay: 0.26 });
      yield;
      t.tone({ f: 80, to: 46, sweep: 0.2, amp: 1.1, attack: 0.02, decay: 0.3 });
      t.drive(1.9);
    },
  },
  'boss.gun': { // the gunship's cannon, one short burst of a long run
    db: 3, sec: 0.42, n: 3, max: 3, gap: 0.07, pri: 3, jit: 0.04,
    *make(t) {
      for (let i = 0; i < 3; i++) {
        const at = i * 0.034;
        t.noise({ at, type: 'bp', f: 1300 * t.rnd(0.9, 1.1), to: 420, sweep: 0.02, q: 0.6, amp: 1, attack: 0.0004, decay: 0.024 });
        t.tone({ at, f: 170, to: 58, sweep: 0.025, amp: 1.2, decay: 0.045 });
      }
      yield;
      t.drive(2.4);
      t.echo([[0.09, 0.2], [0.17, 0.12]]);
    },
  },
  'spider.hiss': {
    db: 1, sec: 0.9, n: 2, max: 1, gap: 0.3, pri: 3, jit: 0.04,
    *make(t) {
      t.noise({ type: 'bp', f: 1500, to: 3600, sweep: 0.4, q: 1.2, amp: 0.7, attack: 0.05, hold: 0.24, decay: 0.2 });
      t.saws({ f: 58, to: 92, sweep: 0.3, voices: 3, detune: 0.03, amp: 0.7, attack: 0.04, hold: 0.3, decay: 0.16, cut: 700, cutTo: 1700, cutSweep: 0.3, q: 1.6 });
      yield;
      t.grains({ span: 0.5, count: 18, lo: 1400, hi: 4400, amp: 0.3, decay: [0.002, 0.008] }); // chittering
      t.drive(1.8);
    },
  },
  'spider.jump': {
    db: 4, sec: 0.9, max: 1, gap: 0.3, pri: 4, jit: 0,
    *make(t) {
      t.noise({ type: 'bp', f: 2600, to: 500, sweep: 0.2, q: 0.7, amp: 1, attack: 0.002, decay: 0.2 }); // valves
      t.tone({ f: 70, to: 210, sweep: 0.16, amp: 1.2, attack: 0.004, decay: 0.2 });
      yield;
      yield* clank(t, 0.01, 0.55, 0.8, 1.2);
      t.drive(1.9);
    },
  },
  'web.spit': {
    db: -2, sec: 0.36, n: 2, max: 2, gap: 0.06, pri: 2, jit: 0.08,
    *make(t) {
      t.noise({ type: 'bp', f: 700, to: 2000, sweep: 0.05, q: 1.6, amp: 1, attack: 0.004, decay: 0.05 });
      t.tone({ f: 420, to: 130, sweep: 0.06, amp: 0.8, attack: 0.002, decay: 0.07, wave: 'reed' });
      yield;
    },
  },
  silo: {
    db: 1, sec: 1.4, max: 2, gap: 0.3, pri: 3,
    *make(t) {
      yield* clank(t, 0, 0.55, 0.9, 1.5);
      t.saws({ at: 0.06, f: 44, to: 74, sweep: 0.4, voices: 3, detune: 0.018, amp: 0.7, attack: 0.05, hold: 0.55, decay: 0.05, cut: 800 });
      t.noise({ at: 0.06, type: 'bp', f: 1900, to: 1200, sweep: 0.3, q: 0.8, amp: 0.22, attack: 0.06, hold: 0.5, decay: 0.1 });
      yield;
      yield* clank(t, 0.72, 0.42, 1.2, 1.8);
      t.drive(1.4);
    },
  },

  // ---- interface: short, soft, in the key of the music ----
  'ui.tap': {
    db: -4.5, sec: 0.1, hz: 32000, n: 2, bus: 'ui', max: 2, gap: 0.03, pri: 4, jit: 0.02,
    *make(t) {
      t.noise({ type: 'bp', f: 2300, q: 1.2, amp: 0.35, attack: 0.0004, decay: 0.004 });
      t.tone({ f: 760, to: 520, sweep: 0.012, amp: 0.7, attack: 0.0008, decay: 0.016 });
    },
  },
  'ui.back': {
    db: -5, sec: 0.18, bus: 'ui', max: 1, gap: 0.05, pri: 4, jit: 0,
    *make(t) {
      t.tone({ f: 620, to: 330, sweep: 0.035, amp: 0.7, attack: 0.001, decay: 0.03 });
      t.noise({ type: 'bp', f: 1300, q: 1.2, amp: 0.25, attack: 0.0005, decay: 0.006 });
    },
  },
  'ui.open': {
    db: -4, sec: 0.34, bus: 'ui', max: 1, gap: 0.05, pri: 4, jit: 0,
    *make(t) {
      t.noise({ type: 'bp', f: 600, to: 2300, sweep: 0.06, q: 1.3, amp: 0.35, attack: 0.03, decay: 0.035 });
      t.tone({ at: 0.035, f: DORIAN.d5, amp: 0.4, attack: 0.002, decay: 0.05 });
      t.tone({ at: 0.08, f: DORIAN.a5, amp: 0.4, attack: 0.002, decay: 0.06 });
    },
  },
  'ui.buy': {
    db: 0, sec: 0.85, hz: 32000, bus: 'ui', max: 1, gap: 0.1, pri: 4, jit: 0,
    *make(t) {
      t.ring({ amp: 0.35, partials: [[1560, 1, 0.02], [2480, 0.7, 0.016], [3900, 0.4, 0.01]] });
      t.tone({ f: 170, to: 80, sweep: 0.02, amp: 0.7, decay: 0.04 });
      yield;
      t.tone({ at: 0.08, f: DORIAN.d6, amp: 0.4, attack: 0.001, decay: 0.09 });
      t.tone({ at: 0.14, f: 1480, amp: 0.4, attack: 0.001, decay: 0.12 });
      t.tone({ at: 0.2, f: DORIAN.a6, amp: 0.42, attack: 0.001, decay: 0.16 });
      yield;
      for (const f of [293.7, 370, 440]) t.saws({ at: 0.08, f, voices: 2, amp: 0.16, attack: 0.01, hold: 0.22, decay: 0.12, cut: 1800, cutTo: 900 });
    },
  },
  'ui.deny': {
    db: -2, sec: 0.32, bus: 'ui', max: 1, gap: 0.1, pri: 4, jit: 0,
    *make(t) {
      t.saws({ f: 175, to: 165, voices: 2, amp: 0.7, attack: 0.004, hold: 0.06, decay: 0.015, cut: 2400 });
      t.saws({ at: 0.115, f: 139, to: 131, voices: 2, amp: 0.7, attack: 0.004, hold: 0.09, decay: 0.025, cut: 2100 });
    },
  },
  'ui.card': {
    db: -3, sec: 0.4, hz: 32000, n: 2, bus: 'ui', max: 3, gap: 0.05, pri: 4, jit: 0.03,
    *make(t) {
      t.noise({ type: 'bp', f: 900, to: 3000, sweep: 0.03, q: 1, amp: 0.55, attack: 0.022, decay: 0.022 });
      t.noise({ at: 0.06, type: 'bp', f: 1500, q: 1, amp: 0.5, attack: 0.0004, decay: 0.006 });
      t.tone({ at: 0.06, f: DORIAN.a5, amp: 0.35, attack: 0.001, decay: 0.06 });
    },
  },
  'ui.star1': { db: 0, sec: 0.8, hz: 32000, bus: 'ui', max: 1, gap: 0.05, pri: 4, jit: 0, make: t => star(t, [DORIAN.d6], 0) },
  'ui.star2': { db: 1, sec: 0.85, hz: 32000, bus: 'ui', max: 1, gap: 0.05, pri: 4, jit: 0, make: t => star(t, [DORIAN.d6, 1480], 1) },
  'ui.star3': { db: 3, sec: 1.4, hz: 32000, bus: 'ui', max: 1, gap: 0.05, pri: 4, jit: 0, make: t => star(t, [DORIAN.d6, 1480, DORIAN.a6], 2) },
  'ui.count': {
    db: -7, sec: 0.06, hz: 32000, bus: 'ui', max: 2, gap: 0.03, pri: 3, jit: 0,
    *make(t) {
      t.tone({ f: 1320, to: 1180, sweep: 0.01, amp: 0.6, attack: 0.0006, decay: 0.009 });
      t.noise({ type: 'bp', f: 3000, q: 1.5, amp: 0.2, attack: 0.0003, decay: 0.002 });
    },
  },
};

function* star(t, notes, size) {
  t.tone({ f: 200, to: 75, sweep: 0.03, amp: 0.8 + 0.2 * size, decay: 0.06 });
  t.noise({ type: 'bp', f: 2500, q: 0.8, amp: 0.4, attack: 0.0004, decay: 0.008 });
  yield* bells(t, notes, { gap: 0.045, decay: 0.16 + 0.06 * size });
  for (const f of notes) t.saws({ f: f / 4, voices: 2, amp: 0.22, attack: 0.008, hold: 0.12 + 0.12 * size, decay: 0.12, cut: 2600, cutTo: 900 });
  yield;
  if (size === 2) t.grains({ at: 0.12, span: 0.7, count: 12, lo: 3200, hi: 7000, amp: 0.2, decay: [0.006, 0.02], q: 14, thin: 1 });
  t.space(0.22, 0.5);
}

// ---- sounds that keep going. `cut(rate, gain)` = low-pass that follows the load; ease = seconds to fade ----
export const LOOPS = {
  engine: { // rate 0.7 idle .. 1.6 flat out
    db: -13, sec: 1, bus: 'world', ease: 0.09, cut: r => 620 + 1100 * Math.max(0, r - 0.6),
    *make(t) {
      const beats = 32; // whole cycles, so that the loop closes by itself
      for (let i = 0; i < beats; i++) {
        const at = (i + t.rnd(-0.02, 0.02) + 0.05) / beats;
        const a = [1, 0.8, 0.93, 0.74][i % 4] * t.rnd(0.92, 1.05);
        t.tone({ at, f: 130, to: 84, sweep: 0.008, amp: 0.6 * a, attack: 0.002, decay: 0.012 });
        t.tone({ at, f: 330, to: 235, sweep: 0.006, amp: 0.42 * a, attack: 0.0015, decay: 0.0085 });
        t.noise({ at, type: 'bp', f: 560, q: 0.8, amp: 0.32 * a, attack: 0.0015, decay: 0.007 });
        t.noise({ at: at + 0.006, type: 'bp', f: 1500, q: 1.5, amp: 0.07, attack: 0.0004, decay: 0.002 });
        if (i % 8 === 7) yield;
      }
      t.bed({ f: 260, amp: 0.16 });
      t.drive(1.5);
    },
  },
  flamer: {
    db: -5, sec: 2.7, bus: 'gun', ease: 0.05, cut: r => 3800 * r,
    *make(t) {
      t.bed({ f: 340, amp: 0.9, sway: 0.25, waves: 14 });
      yield;
      t.bed({ type: 'bp', f: 900, q: 0.6, amp: 0.55, sway: 0.4, waves: 22 });
      yield;
      t.bed({ type: 'bp', f: 2100, q: 0.8, amp: 0.16, sway: 0.4, waves: 30 });
      yield;
      t.grains({ span: 2.6, count: 26, lo: 700, hi: 2400, amp: 0.4, decay: [0.004, 0.02], thin: 1 });
      t.drive(1.4);
    },
  },
  burning: {
    db: -11, sec: 2.9, bus: 'world', ease: 0.2, cut: () => 5000,
    *make(t) {
      t.bed({ f: 420, amp: 0.6, sway: 0.35, waves: 9 });
      yield;
      t.bed({ type: 'bp', f: 1100, q: 0.7, amp: 0.14, sway: 0.4, waves: 17 });
      yield;
      for (let i = 0; i < 3; i++) {
        t.grains({ span: 2.85, count: 14, lo: 1200, hi: 4600, amp: 0.6, decay: [0.001, 0.005], thin: 1 });
        yield;
      }
    },
  },
  chopper: {
    db: -5, sec: 2, bus: 'world', ease: 0.25, cut: () => 4200,
    *make(t) {
      const blades = 23;
      for (let i = 0; i < blades; i++) {
        const at = i / blades * 2;
        const a = i % 2 ? 0.86 : 1;
        t.noise({ at, f: 420, to: 130, sweep: 0.025, amp: 0.95 * a, attack: 0.006, decay: 0.026 });
        t.noise({ at: at + 0.004, type: 'bp', f: 1150, q: 0.8, amp: 0.4 * a, attack: 0.003, decay: 0.011 });
        t.tone({ at, f: 96, to: 62, sweep: 0.02, amp: 0.9 * a, attack: 0.005, decay: 0.03 });
        if (i % 6 === 5) yield;
      }
      t.bed({ f: 700, amp: 0.13, sway: 0.2 });
      yield;
      t.tone({ f: 640, amp: 0.025, attack: 0.0001, hold: 3 }); // 1280 whole cycles in the loop
      t.drive(1.7);
    },
  },
  lowhp: {
    db: -6, sec: 1.05, bus: 'ui', ease: 0.12, cut: () => 2400,
    *make(t) {
      for (const [at, a] of [[0, 1], [0.24, 0.72]]) {
        t.tone({ at, f: 150, to: 64, sweep: 0.03, amp: 0.9 * a, attack: 0.006, decay: 0.055 });
        t.tone({ at, f: 430, to: 250, sweep: 0.02, amp: 0.55 * a, attack: 0.005, decay: 0.03 });
        t.noise({ at, type: 'bp', f: 480, q: 0.8, amp: 0.4 * a, attack: 0.004, decay: 0.022 });
      }
      t.drive(2.4);
    },
  },
  beam: {
    db: -3, sec: 2, bus: 'world', ease: 0.05, cut: r => 3600 * r,
    *make(t) {
      // every frequency fits the two seconds exactly
      const { d, rate } = t;
      const parts = [[110, 1.1, 0.5], [110.5, 1.1, 0.4], [221, 0.8, 0.25], [331.5, 0.6, 0.16], [883, 0.7, 0.06]];
      for (const [hz, bend, a] of parts) {
        const w = (hz * Math.PI * 2) / rate;
        for (let i = 0; i < d.length; i++) d[i] += a * Math.sin(w * i + bend * Math.sin(w * i));
        yield;
      }
      const w = (26 * Math.PI * 2) / rate;
      for (let i = 0; i < d.length; i++) d[i] *= 0.78 + 0.22 * Math.sin(w * i);
      yield;
      t.bed({ type: 'bp', f: 2300, q: 0.9, amp: 0.14, sway: 0.4, waves: 20 });
      t.drive(1.7);
    },
  },
  'boss.engine': {
    db: -7, sec: 2, bus: 'world', ease: 0.15, cut: r => 900 + 900 * Math.max(0, r - 0.6),
    *make(t) {
      const beats = 38;
      for (let i = 0; i < beats; i++) {
        const at = ((i + t.rnd(-0.03, 0.03) + 0.05) / beats) * 2;
        const a = [1, 0.7, 0.9][i % 3] * t.rnd(0.9, 1.06);
        t.tone({ at, f: 92, to: 44, sweep: 0.014, amp: a, attack: 0.003, decay: 0.024 });
        t.tone({ at, f: 270, to: 170, sweep: 0.01, amp: 0.5 * a, attack: 0.002, decay: 0.016 });
        t.noise({ at, type: 'bp', f: 520, q: 0.7, amp: 0.4 * a, attack: 0.002, decay: 0.014 });
        if (i % 8 === 7) yield;
      }
      for (let i = 0; i < 12; i++) t.ring({ at: i / 6, pitch: t.rnd(0.92, 1.08), amp: 0.085, partials: [[610, 1, 0.014], [1130, 0.6, 0.009]] }); // tracks
      t.bed({ f: 200, amp: 0.25 });
      t.drive(2.1);
    },
  },
};

// Names of the 2D game that the rules still send.
export const ALIASES = {
  mgShot: 'gun.vulcan', plasmaShot: 'gun.plasma', rocket: 'heavy.he_rocket', explosion: 'boom.medium', hit: 'hit.metal',
  enemyShot: 'enemy.rifle', sniperLock: 'sniper.lock', sniperFire: 'sniper.fire', doorOpen: 'door.open', extract: 'thanks',
  powerDown: 'power.down', gateOpen: 'gate.open', airstrike: 'airstrike.call', powerUp: 'capsule', upgrade: 'weapon.up',
  bossDie: 'boss.die', victory: 'ui.star3', 'gun.flamer': 'flamer',
};
