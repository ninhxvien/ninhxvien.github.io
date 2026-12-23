// The band. Same recipe format as recipes.js; pitched instruments are painted at a few notes and stretched
// between them. steady = level over the whole sample, sustain() = the end of the sample loops while a note is held.

const HZ = m => 440 * 2 ** ((m - 69) / 12);

function brass(note, { bright = 1, attack = 0.028, vib = 0.004, voices = 4, detune = 0.0042 }) {
  return function* (t) {
    const f = HZ(note);
    const top = Math.min(6800, (900 + f * 3.4) * bright);
    for (const [n, wide] of [[voices >> 1, detune], [(voices + 1) >> 1, detune * 0.45]]) { // two short passes instead of a long one
      t.saws({ f: f * 0.985, to: f, sweep: 0.02, voices: n, detune: wide, amp: 0.5, attack, hold: 9, cut: 420 * bright, cutTo: top, cutSweep: 0.045, q: 0.8, vib });
      yield;
    }
    t.noise({ type: 'bp', f: Math.min(5000, f * 3), q: 1, amp: 0.1, attack: 0.004, decay: 0.03 }); // lips and air
    t.drive(1.5);
    yield;
    t.space(0.2, 0.7);
    yield;
    t.sustain(0.55, 0.2);
  };
}

function strings(note) {
  return function* (t) {
    const f = HZ(note);
    for (const [voices, detune, vibRate] of [[2, 0.0085, 5.1], [2, 0.0048, 4.6], [1, 0, 5.4]]) {
      t.saws({ f: f * (voices === 1 ? 1.0012 : 1), voices, detune, amp: 0.4, attack: 0.16, hold: 9, cut: 700, cutTo: 1100 + f * 2.2, cutSweep: 0.25, vib: 0.003, vibRate });
      yield;
    }
    t.filter('hp', 150);
    yield;
    t.space(0.25, 0.9);
    yield;
    t.sustain(0.7, 0.35);
  };
}

function bass(note) {
  return function* (t) {
    const f = HZ(note);
    t.saws({ f, voices: 2, detune: 0.004, amp: 0.8, attack: 0.003, hold: 0.12, decay: 0.14, cut: 2400, cutTo: 420, cutSweep: 0.07, q: 1.3 });
    t.tone({ f, amp: 0.7, attack: 0.003, hold: 0.12, decay: 0.14 });
    yield;
    t.noise({ type: 'bp', f: 1900, q: 1, amp: 0.16, attack: 0.0005, decay: 0.006 });
    t.drive(2.2);
  };
}

function pluck(note) {
  return function* (t) {
    const f = HZ(note);
    t.saws({ f, voices: 2, detune: 0.005, amp: 0.7, attack: 0.002, hold: 0.012, decay: 0.09, cut: 4200, cutTo: 700, cutSweep: 0.045, q: 1.4 });
    yield;
    t.space(0.25, 0.4);
  };
}

const D2 = 38;
const zones = (make, notes, spec) => notes.map(note => ({ note, spec: { db: 0, ...spec, make: make(note) } }));
const drum = spec => [{ note: 0, spec: { db: 0, ...spec } }];

export const INSTRUMENTS = {
  lead: zones(n => brass(n, {}), [62, 69, 76], { sec: 1.35, steady: true, db: -1 }),
  brass: zones(n => brass(n, { bright: 1.15, attack: 0.012, vib: 0, voices: 3 }), [62, 69], { sec: 0.95, steady: true, db: -1 }),
  horn: zones(n => brass(n, { bright: 0.5, attack: 0.07, vib: 0.003, voices: 3, detune: 0.003 }), [57, 65, 73], { sec: 1.35, steady: true, db: -1 }),
  strings: zones(strings, [62, 69], { sec: 1.9, steady: true, db: -2 }),
  bass: zones(bass, [33, 43], { sec: 0.55 }),
  pluck: zones(pluck, [62, 72], { sec: 0.45, db: -1 }),
  growl: zones(note => function* (t) {
    const f = HZ(note);
    t.saws({ f, voices: 4, detune: 0.011, amp: 0.8, attack: 0.05, hold: 0.85, decay: 0.16, cut: 160, cutTo: 1500, cutSweep: 0.22, q: 1.6 });
    yield;
    t.tone({ f, amp: 0.6, attack: 0.03, hold: 0.85, decay: 0.16, wave: 'reed' });
    t.drive(2.4);
    yield;
    t.space(0.18, 0.7);
  }, [D2 - 2], { sec: 1.75, steady: true, db: 1 }),

  kick: drum({ sec: 0.32, *make(t) {
    t.noise({ type: 'bp', f: 2600, q: 0.7, amp: 0.4, attack: 0.0003, decay: 0.004 });
    t.tone({ f: 210, to: 52, sweep: 0.022, amp: 1.3, attack: 0.001, decay: 0.075 });
    t.drive(2);
  } }),
  snare: drum({ sec: 0.34, n: 2, *make(t) { // a marching drum: tight head, long rattle
    t.noise({ type: 'hp', f: 1500, amp: 0.55, attack: 0.0003, decay: 0.045 });
    t.noise({ type: 'bp', f: 2300, q: 0.8, amp: 0.6, attack: 0.0003, decay: 0.03 });
    t.tone({ f: 310, to: 205, sweep: 0.012, amp: 0.75, decay: 0.035 });
    t.drive(1.7);
    yield;
    t.space(0.16, 0.5);
  } }),
  hat: drum({ sec: 0.07, hz: 32000, db: -4, *make(t) {
    t.noise({ type: 'hp', f: 7500, amp: 0.5, attack: 0.0004, decay: 0.012 });
    t.noise({ type: 'bp', f: 5200, q: 2, amp: 0.15, attack: 0.0004, decay: 0.008 });
  } }),
  crash: drum({ sec: 1.5, hz: 32000, *make(t) {
    t.noise({ type: 'hp', f: 4200, amp: 0.6, attack: 0.001, decay: 0.3 });
    yield;
    t.noise({ type: 'bp', f: 3000, q: 0.8, amp: 0.4, attack: 0.001, decay: 0.16 });
    yield;
    t.ring({ amp: 0.05, partials: [[1890, 1, 0.3], [2670, 0.9, 0.26], [3410, 0.8, 0.22], [4770, 0.7, 0.18]] });
  } }),
  tom: zones(note => function* (t) {
    const f = HZ(note);
    t.tone({ f: f * 1.7, to: f, sweep: 0.03, amp: 1.2, attack: 0.001, decay: 0.12 });
    t.noise({ type: 'bp', f: 1200, q: 0.7, amp: 0.4, attack: 0.0004, decay: 0.012 });
    t.drive(1.8);
    yield;
    t.space(0.14, 0.5);
  }, [50], { sec: 0.6 }),
  timpani: zones(note => function* (t) {
    const f = HZ(note);
    t.ring({ amp: 0.8, partials: [[f, 1, 0.34], [f * 1.5, 0.6, 0.22], [f * 1.98, 0.35, 0.15], [f * 2.44, 0.2, 0.1]] });
    t.tone({ f: f * 1.3, to: f, sweep: 0.03, amp: 0.6, attack: 0.002, decay: 0.14 });
    t.noise({ f: 700, amp: 0.4, attack: 0.001, decay: 0.018 });
    yield;
    t.drive(1.7);
    t.space(0.2, 0.8);
  }, [38], { sec: 1.2 }),
  anvil: drum({ sec: 0.55, *make(t) {
    t.noise({ type: 'bp', f: 3000, q: 0.8, amp: 0.4, attack: 0.0003, decay: 0.006 });
    t.ring({ amp: 0.4, partials: [[587, 0.5, 0.08], [1108, 0.8, 0.1], [1661, 0.8, 0.08], [2637, 0.6, 0.06], [4186, 0.3, 0.04]] });
    yield;
    t.space(0.18, 0.6);
  } }),
};

export const zoneName = (inst, note) => `${inst}/${note}`;
