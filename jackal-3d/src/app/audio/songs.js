// The score. Original music in D minor: one theme (up the triad in 3+3+6, falling back by step) that the menu
// sings slowly, the stage marches to, and the bosses twist. Written as text:
//   melody   'D4:3 F4:3 A4:6'   note:length in sixteenths, '-' is a rest, '|' only marks bars
//   drums    '9..3'             one character per sixteenth, 1..9 = how hard
//   layer    0 always, 1 and 2 come in with the intensity (stage) or with the second phase (boss)

const CHORDS = {
  Dm: ['D3', 'F3', 'A3'], Bb: ['D3', 'F3', 'Bb3'], C: ['E3', 'G3', 'C4'], Gm: ['D3', 'G3', 'Bb3'], A: ['C#3', 'E3', 'A3'],
  F: ['C3', 'F3', 'A3'], Eb: ['Eb3', 'G3', 'Bb3'], Ab: ['Eb3', 'Ab3', 'C4'], Fm: ['C3', 'F3', 'Ab3'], D: ['D3', 'F#3', 'A3'], G: ['D3', 'G3', 'B3'],
};
const ROOTS = { Dm: 'D2', Bb: 'Bb1', C: 'C2', Gm: 'G1', A: 'A1', F: 'F2', Eb: 'Eb2', Ab: 'Ab1', Fm: 'F2', D: 'D2', G: 'G1' };
const STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function midi(name) {
  const [, letter, sign, octave] = name.match(/^([A-G])([#b]?)(-?\d)$/);
  return 12 * (Number(octave) + 1) + STEPS[letter] + (sign === '#' ? 1 : sign === 'b' ? -1 : 0);
}

const STAGE = {
  bpm: 132,
  chords: 'Dm Dm Bb C Dm Dm Gm A F C Gm Dm Bb C Dm A',
  tracks: [
    { kind: 'bass', inst: 'bass', layer: 0, vol: 0.56, line: ['0 . 0 0 12 . 0 . 0 . 0 0 7 . 12 .', '0 . 0 0 12 . 7 . 0 . 0 0 12 . 7 0'] },
    { kind: 'pad', inst: 'strings', layer: 0, vol: 0.3, pan: -0.25 },
    { kind: 'drum', inst: 'kick', layer: 0, vol: 0.85, line: ['9.....5.9.......', '9.....5.9..5....'] },
    { kind: 'drum', inst: 'snare', layer: 0, vol: 0.5, pan: 0.12, line: ['3.225.223.225.22', '3.225.223.225.22', '3.225.223.225.22', '3.225.2234456678'] },
    { kind: 'drum', inst: 'hat', layer: 0, vol: 0.7, pan: 0.3, line: ['5.3.6.3.5.3.6.3.'] },
    // the horn hums the second half of the theme while things are calm
    { kind: 'melody', inst: 'horn', layer: 0, vol: 0.55, pan: 0.2, bar: 8, line: 'F4:6 E4:2 C4:6 A3:2 | G3:3 C4:3 E4:8 D4:2 | D4:6 C4:2 Bb3:4 G3:4 | A3:12 -:4' },
    { kind: 'drum', inst: 'snare', layer: 1, vol: 0.95, pan: 0.05, line: ['....9..3....9.33', '....9..3....9.33', '....9..3....9.33', '....9..39.669799'] },
    { kind: 'drum', inst: 'kick', layer: 1, vol: 0.7, line: ['......7...7.....', '..6...7...7.....'] },
    { kind: 'stab', inst: 'brass', layer: 1, vol: 0.36, pan: -0.2, line: ['x..x..x.........', '................', 'x..x..x.........', '........x..x..x.'], len: 2 },
    { kind: 'melody', inst: 'tom', layer: 1, vol: 0.75, pan: -0.1, bar: 3, line:
      '-:8 A3:1 A3:1 F3:2 F3:1 D3:1 D3:2 | -:48 | -:8 A3:2 F3:1 F3:1 D3:2 A2:2 | -:48 |'
      + '-:8 A3:1 A3:1 F3:2 D3:1 D3:1 A2:2 | -:48 | -:4 A3:1 A3:1 A3:2 F3:1 F3:1 F3:2 D3:1 D3:1 A2:2' },
    { kind: 'drum', inst: 'crash', layer: 1, vol: 0.75, pan: 0.35, line: ['8...............', ...Array(7).fill('')] },
    { kind: 'melody', inst: 'lead', layer: 2, vol: 0.82, line:
      'D4:3 F4:3 A4:6 G4:2 F4:2 | E4:3 F4:1 D4:8 -:4 | D4:3 F4:3 Bb4:6 A4:2 G4:2 | A4:3 G4:1 E4:8 C4:4 |'
      + 'D4:3 F4:3 A4:6 C5:4 | D5:6 C5:2 A4:6 -:2 | Bb4:3 A4:3 G4:6 F4:2 G4:2 | A4:8 C#5:4 E5:4 |'
      + 'F5:6 E5:2 C5:6 A4:2 | G4:3 C5:3 E5:8 D5:2 | D5:6 C5:2 Bb4:4 G4:4 | A4:12 -:4 |'
      + 'Bb4:3 C5:3 D5:6 F5:4 | E5:3 D5:3 C5:6 G4:4 | A4:3 D5:3 E5:4 F5:6 | E5:8 C#5:8' },
    { kind: 'arp', inst: 'pluck', layer: 2, vol: 0.42, pan: 0.35, up: 12, line: ['012.210.012.210.', '012.210.21012012'] },
    { kind: 'drum', inst: 'hat', layer: 2, vol: 0.7, pan: 0.3, line: ['.5.5.5.5.5.5.5.5'] },
  ],
};

const BOSS = {
  bpm: 152,
  chords: 'Dm Dm Eb Dm Bb Ab Gm A Dm Dm Fm Fm Eb Eb A A',
  tracks: [
    { kind: 'bass', inst: 'bass', layer: 0, vol: 0.62, line: ['0 0 . 0 0 1 . 0 0 . 0 0 6 . 5 .', '0 0 . 0 0 1 . 0 12 . 0 0 7 . 6 5'] },
    { kind: 'drum', inst: 'kick', layer: 0, vol: 0.95, line: ['9..6..9...9..6..', '9..6..9...9.6.6.'] },
    { kind: 'drum', inst: 'snare', layer: 0, vol: 0.85, pan: 0.05, line: ['....9..2....9..3', '....9..2....9..3', '....9..2....9..3', '....9..29.779999'] },
    { kind: 'drum', inst: 'hat', layer: 0, vol: 0.65, pan: 0.3, line: ['6353635363536353'] },
    { kind: 'drum', inst: 'crash', layer: 0, vol: 0.8, pan: 0.35, line: ['9...............', ...Array(7).fill('')] },
    { kind: 'melody', inst: 'timpani', layer: 0, vol: 0.6, line:
      'D2:6 D2:2 D2:8 | -:16 | Eb2:6 Eb2:2 Eb2:8 | -:8 A2:4 A2:4 | -:32 | G2:16 | A2:4 A2:4 A2:2 A2:2 A2:2 A2:2 |'
      + 'D2:8 D2:8 | -:16 | F2:8 F2:8 | -:16 | Eb2:8 Eb2:8 | -:16 | A2:8 A2:8 | A2:4 A2:4 A2:2 A2:2 A2:2 A2:2' },
    { kind: 'stab', inst: 'brass', layer: 0, vol: 0.42, pan: -0.25, line: ['..x...x...x.....', '..x...x.....x.x.'], len: 1 },
    { kind: 'pad', inst: 'strings', layer: 0, vol: 0.24, pan: 0.25 },
    { kind: 'melody', inst: 'lead', layer: 0, vol: 0.85, line:
      'D4:4 Eb4:2 D4:2 Ab4:6 G4:2 | F4:2 Eb4:2 D4:8 -:4 | Eb4:4 G4:4 Bb4:6 A4:2 | A4:2 G4:2 F4:4 D4:6 -:2 |'
      + 'D5:4 C5:2 Bb4:2 F4:8 | C5:4 Bb4:2 Ab4:2 Eb4:8 | G4:2 A4:2 Bb4:4 D5:4 C5:2 Bb4:2 | A4:4 C#5:4 E5:4 G5:4 |'
      + 'D5:2 -:2 D5:2 -:2 C#5:4 D5:4 | F5:4 E5:2 D5:2 A4:8 | F5:2 -:2 F5:2 -:2 E5:4 F5:4 | Ab5:4 G5:2 F5:2 C5:8 |'
      + 'Eb5:4 D5:2 Eb5:2 G5:8 | Bb4:4 C5:2 D5:2 Eb5:8 | E5:3 C#5:3 A4:6 G4:4 | A4:2 C#5:2 E5:2 G5:2 A5:8' },
    // second phase: growling low brass, anvils, a racing arpeggio, both feet on the kick
    { kind: 'melody', inst: 'growl', layer: 2, vol: 0.5, line: 'D2:14 -:2 | -:16 | Eb2:14 -:2 | -:8 D2:8 | Bb1:14 -:2 | Ab1:14 -:2 | G1:14 -:2 | A1:16' },
    { kind: 'drum', inst: 'anvil', layer: 2, vol: 0.6, pan: -0.35, line: ['....7.......8...', '....7.....5.8.5.'] },
    { kind: 'arp', inst: 'pluck', layer: 2, vol: 0.36, pan: 0.4, up: 12, line: ['0120120120120121'] },
    { kind: 'drum', inst: 'kick', layer: 2, vol: 0.55, line: ['.77..7.77.7..77.'] },
    { kind: 'melody', inst: 'tom', layer: 2, vol: 0.7, pan: -0.15, bar: 3, line:
      '-:8 A3:1 A3:1 F3:1 F3:1 D3:1 D3:1 A2:2 | -:48 | -:4 A3:2 A3:1 A3:1 F3:2 F3:1 F3:1 D3:2 A2:2 | -:48 |'
      + '-:8 A3:1 A3:1 F3:1 F3:1 D3:1 D3:1 A2:2 | -:48 | -:4 A3:2 A3:1 A3:1 F3:2 F3:1 F3:1 D3:2 A2:2' },
  ],
};

const MENU = {
  bpm: 88,
  chords: 'F C Dm Bb F C Bb C Dm Bb F C Gm Bb C C',
  tracks: [
    { kind: 'pad', inst: 'strings', layer: 0, vol: 0.27, pan: -0.15 },
    { kind: 'bass', inst: 'bass', layer: 0, vol: 0.42, line: ['0 . . . . . 0 . 7 . . . . . . .', '0 . . . . . 0 . 7 . . . 5 . . .'], len: 5 },
    { kind: 'arp', inst: 'pluck', layer: 0, vol: 0.55, pan: 0.35, up: 12, line: ['0.1.2.1.0.1.2.1.', '0.1.2.1.2.1.0.1.'] },
    { kind: 'drum', inst: 'snare', layer: 0, vol: 0.38, pan: 0.1, line: ['5..33.3.5..3323.', '5..33.3.5..3323.', '5..33.3.5..3323.', '5..33.3.33445566'] },
    { kind: 'drum', inst: 'kick', layer: 0, vol: 0.36, line: ['8.......5.......'] },
    { kind: 'melody', inst: 'timpani', layer: 0, vol: 0.5, line: 'F2:16 | -:48 | F2:16 | -:32 | C2:2 C2:2 C2:4 C2:8 | D2:16 | -:80 | C2:8 C2:8 | C2:4 C2:4 C2:2 C2:2 C2:2 C2:2' },
    { kind: 'melody', inst: 'horn', layer: 0, vol: 0.8, line:
      'F4:6 A4:2 C5:8 | E5:4 D5:2 C5:2 G4:8 | A4:6 D5:2 F5:6 E5:2 | D5:12 -:4 |'
      + 'C5:6 A4:2 F4:8 | G4:6 A4:2 E4:8 | D4:4 F4:4 Bb4:6 A4:2 | G4:12 -:4 |'
      + 'A4:3 D5:3 E5:2 F5:8 | F5:4 E5:2 D5:2 Bb4:8 | A4:6 C5:2 F5:8 | E5:4 D5:4 C5:8 |'
      + 'Bb4:4 D5:4 G5:6 F5:2 | F5:4 D5:4 Bb4:8 | C5:6 D5:2 E5:8 | G4:4 C5:4 E5:4 -:4' },
  ],
};

const VICTORY = {
  bpm: 126, once: true,
  chords: 'D G D',
  tracks: [
    { kind: 'drum', inst: 'snare', layer: 0, vol: 0.7, pan: 0.1, line: ['4567........9.99', '9...9.9.9.999999', '9'] },
    { kind: 'drum', inst: 'crash', layer: 0, vol: 0.55, pan: 0.3, line: ['....9...........', '', '9'] },
    { kind: 'melody', inst: 'timpani', layer: 0, vol: 0.8, line: '-:4 D2:8 A1:2 A1:2 | G1:8 A1:4 A1:2 A1:2 | D2:16' },
    { kind: 'melody', inst: 'lead', layer: 0, vol: 0.62, line: '-:2 A4:1 A4:1 D5:6 A4:2 D5:2 F#5:2 | G5:5 F#5:1 G5:2 A5:4 E5:4 | F#5:18' },
    { kind: 'melody', inst: 'lead', layer: 0, vol: 0.42, pan: -0.3, line: '-:4 F#4:6 F#4:2 A4:2 D5:2 | D5:5 D5:1 D5:2 C#5:4 C#5:4 | D5:18' },
    { kind: 'melody', inst: 'brass', layer: 0, vol: 0.5, pan: 0.3, line: '-:4 D4:6 D4:2 F#4:2 A4:2 | B4:8 A4:8 | A4:18' },
    { kind: 'pad', inst: 'strings', layer: 0, vol: 0.5, from: 2 },
  ],
};

const DEFEAT = {
  bpm: 72, once: true,
  chords: 'Dm Gm Dm',
  tracks: [
    { kind: 'melody', inst: 'timpani', layer: 0, vol: 0.7, line: 'D2:12 D2:4 | G1:16 | D2:8 D2:8' },
    { kind: 'drum', inst: 'snare', layer: 0, vol: 0.26, line: ['6..333..6..33456', '6..333..6.......', ''] },
    { kind: 'melody', inst: 'horn', layer: 0, vol: 0.72, line: 'A4:6 G4:2 F4:4 E4:4 | D4:6 C4:2 Bb3:4 C4:4 | D4:18' },
    { kind: 'pad', inst: 'strings', layer: 0, vol: 0.55 },
  ],
};

// Turns the text into a list of notes for every sixteenth: { inst, note (midi, 0 = drum), vol, len (steps), track }
function compile(song) {
  const chords = song.chords.split(' ');
  const steps = Array.from({ length: chords.length * 16 }, () => []);
  const put = (at, track, inst, note, vol, len) => {
    if (at < steps.length) steps[at].push({ track, inst, note, vol, len });
  };
  song.tracks.forEach((t, track) => {
    if (t.kind === 'melody') {
      let at = (t.bar ?? 0) * 16;
      for (const word of t.line.split(/[\s|]+/).filter(Boolean)) {
        const [name, len] = word.split(':');
        if (name !== '-') put(at, track, t.inst, midi(name), 1, Number(len));
        at += Number(len);
      }
      return;
    }
    chords.forEach((chord, bar) => {
      const notes = CHORDS[chord].map(midi);
      const start = bar * 16;
      if (t.kind === 'pad') {
        if (bar >= (t.from ?? 0)) for (const n of notes) put(start, track, t.inst, n + 12, 1, 16);
        return;
      }
      const line = t.line[bar % t.line.length];
      const cells = t.kind === 'bass' ? line.split(' ') : [...line];
      cells.forEach((c, i) => {
        if (c === '.' || c === '') return;
        if (t.kind === 'drum') put(start + i, track, t.inst, 0, (Number(c) / 9) ** 1.4, 0);
        else if (t.kind === 'bass') put(start + i, track, t.inst, midi(ROOTS[chord]) + Number(c), i % 4 ? 0.82 : 1, t.len ?? 1.6);
        else if (t.kind === 'arp') put(start + i, track, t.inst, notes[Number(c)] + t.up, i % 4 ? 0.75 : 1, 2);
        else for (const n of notes) put(start + i, track, t.inst, n + 12, 1, t.len);
      });
    });
  });
  const inst = [...new Set(song.tracks.map(t => t.inst))];
  return { bpm: song.bpm, once: !!song.once, tracks: song.tracks, steps, inst };
}

const compiled = new Map();
const SCORE = { menu: MENU, stage: STAGE, boss: BOSS, victory: VICTORY, defeat: DEFEAT };

export function song(name) {
  if (!compiled.has(name)) compiled.set(name, compile(SCORE[name]));
  return compiled.get(name);
}
