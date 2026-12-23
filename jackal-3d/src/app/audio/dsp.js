// Sound painting in plain maths: a Take is one mono buffer that layers are added to.
// Every layer method is one short pass, so a recipe can pause (yield) between any two of them.

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;

export function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function random(seed) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296;
}

// One period of each wave, phase in radians. 'reed' and 'buzz' are bent sines: rich but nearly free of aliasing.
const WAVES = {
  sine: Math.sin,
  tri: p => (Math.asin(Math.sin(p)) * 2) / Math.PI,
  reed: p => Math.sin(p + 0.9 * Math.sin(p)),
  buzz: p => Math.tanh(2.6 * Math.sin(p + 0.7 * Math.sin(p))),
};

// Band limited saw step correction (polyBLEP); t = phase 0..1, dt = phase step.
function saw(t, dt) {
  let y = 2 * t - 1;
  if (t < dt) {
    const u = t / dt;
    y -= u + u - u * u - 1;
  } else if (t > 1 - dt) {
    const u = (t - 1) / dt;
    y -= u * u + u + u + 1;
  }
  return y;
}

export class Take {
  constructor(rate, seconds, seed, wrap = false) {
    this.rate = rate;
    this.d = new Float32Array(Math.round(rate * seconds));
    this.rand = random(seed);
    this.wrap = wrap; // loops: a layer that runs past the end continues at the start
  }

  rnd(lo, hi) {
    return lo + (hi - lo) * this.rand();
  }

  // Number of samples a layer may write from sample `from`.
  room(from, seconds) {
    const n = Math.ceil(seconds * this.rate);
    return this.wrap ? Math.min(n, this.d.length) : Math.max(0, Math.min(n, this.d.length - from));
  }

  // Oscillator falling (or rising) from f to `to`; fm bends it with a second sine for bells and zaps.
  tone({ at = 0, f, to = f, sweep = 0.03, amp = 1, attack = 0.001, hold = 0, decay = 0.1, wave = 'sine',
    fm = 0, ratio = 1.41, fmDecay = decay, vib = 0, vibRate = 5.5 }) {
    const { d, rate } = this;
    const len = d.length;
    const osc = WAVES[wave];
    const from = Math.round(at * rate);
    const n = this.room(from, attack + hold + decay * 7);
    const rise = Math.max(1, attack * rate);
    const top = rise + hold * rate;
    const fall = Math.exp(-1 / (decay * rate));
    const slide = Math.exp(-1 / (sweep * rate));
    const fmFall = Math.exp(-1 / (fmDecay * rate));
    const step = TAU / rate;
    let gap = f - to;
    let phase = 0;
    let mod = 0;
    let index = fm;
    let level = amp;
    for (let i = 0; i < n; i++) {
      let hz = to + gap;
      gap *= slide;
      if (vib) hz *= 1 + vib * Math.sin(i * step * vibRate);
      phase += hz * step;
      let p = phase;
      if (fm) {
        mod += hz * ratio * step;
        p += index * Math.sin(mod);
        index *= fmFall;
      }
      if (i > top) level *= fall;
      const e = i < rise ? (level * i) / rise : level;
      let j = from + i;
      if (j >= len) j -= len;
      d[j] += e * osc(p);
    }
    return this;
  }

  // White noise through a state variable filter whose cutoff glides from f to `to`.
  // The level is corrected for the bandwidth: `amp` is about as loud at 200 Hz as at 5 kHz.
  noise({ at = 0, type = 'lp', f, to = f, sweep = 0.03, q = 0.7, amp = 1, attack = 0.0005, hold = 0, decay = 0.1 }) {
    const { d, rate, rand } = this;
    const len = d.length;
    const from = Math.round(at * rate);
    const n = this.room(from, attack + hold + decay * 7);
    const rise = Math.max(1, attack * rate);
    const top = rise + hold * rate;
    const fall = Math.exp(-1 / (decay * rate));
    const slide = Math.exp(-16 / (sweep * rate));
    const k = 1 / q;
    const nyquist = rate / 2;
    let gap = f - to;
    let level = amp;
    let s1 = 0;
    let s2 = 0;
    let a1 = 0;
    let a2 = 0;
    let a3 = 0;
    let norm = 1;
    for (let i = 0; i < n; i++) {
      if ((i & 15) === 0) {
        const hz = Math.min(nyquist * 0.9, Math.max(20, to + gap));
        gap *= slide;
        const g = Math.tan((Math.PI * hz) / rate);
        a1 = 1 / (1 + g * (g + k));
        a2 = g * a1;
        a3 = g * a2;
        const band = type === 'lp' ? hz * 1.57 : type === 'bp' ? (hz * 1.57) / q : nyquist - hz;
        norm = Math.min(9, Math.sqrt(nyquist / Math.max(60, band)));
      }
      const x = rand() * 2 - 1;
      const v3 = x - s2;
      const v1 = a1 * s1 + a2 * v3;
      const v2 = s2 + a2 * s1 + a3 * v3;
      s1 = 2 * v1 - s1;
      s2 = 2 * v2 - s2;
      const y = type === 'lp' ? v2 : type === 'bp' ? k * v1 : x - k * v1 - v2;
      if (i > top) level *= fall;
      const e = i < rise ? (level * i) / rise : level;
      let j = from + i;
      if (j >= len) j -= len;
      d[j] += e * norm * y;
    }
    return this;
  }

  // Struck metal, glass, wood: decaying partials [Hz, amp, decay s].
  ring({ at = 0, amp = 1, pitch = 1, partials }) {
    const { d, rate } = this;
    const len = d.length;
    const from = Math.round(at * rate);
    for (const [hz, a, decay] of partials) {
      const w = (TAU * hz * pitch) / rate;
      if (w > 2.8) continue;
      const r = Math.exp(-1 / (decay * rate));
      const c = 2 * r * Math.cos(w);
      const rr = r * r;
      const n = this.room(from, decay * 7);
      let y1 = 0;
      let y2 = -amp * a * Math.sin(w);
      for (let i = 0; i < n; i++) {
        const y = c * y1 - rr * y2;
        y2 = y1;
        y1 = y;
        let j = from + i;
        if (j >= len) j -= len;
        d[j] += y;
      }
    }
    return this;
  }

  // Scatter of short noise grains: debris, crackle, gravel.
  grains({ at = 0, span, count, lo, hi, amp = 0.3, decay = [0.004, 0.02], q = 1.6, thin = 1.6, type = 'bp' }) {
    for (let i = 0; i < count; i++) {
      const u = this.rand() ** thin; // more of them early
      this.noise({
        at: at + u * span, type, f: this.rnd(lo, hi), q, decay: this.rnd(decay[0], decay[1]),
        amp: amp * this.rnd(0.35, 1) * (1 - 0.7 * u),
      });
    }
    return this;
  }

  // Detuned saws through a closing (or opening) low-pass: brass, strings, bass, sirens, motors.
  saws({ at = 0, f, to = f, sweep = 0.05, voices = 3, detune = 0.006, amp = 1, attack = 0.01, hold = 0.2, decay = 0.1,
    cut = 2000, cutTo = cut, cutSweep = 0.1, q = 0.7, vib = 0, vibRate = 5.3, vibIn = 0.25 }) {
    const { d, rate } = this;
    const len = d.length;
    const from = Math.round(at * rate);
    const n = this.room(from, attack + hold + decay * 6);
    const rise = Math.max(1, attack * rate);
    const top = rise + hold * rate;
    const fall = Math.exp(-1 / (decay * rate));
    const slide = Math.exp(-1 / (sweep * rate));
    const cutSlide = Math.exp(-16 / (cutSweep * rate));
    const k = 1 / q;
    const phases = [];
    const tunes = [];
    for (let v = 0; v < voices; v++) {
      phases.push(this.rand());
      tunes.push(1 + detune * (voices > 1 ? (2 * v) / (voices - 1) - 1 : 0));
    }
    const mix = amp / Math.sqrt(voices);
    let gap = f - to;
    let cutGap = cut - cutTo;
    let level = 1;
    let s1 = 0;
    let s2 = 0;
    let a1 = 0;
    let a2 = 0;
    let a3 = 0;
    let bend = 1;
    for (let i = 0; i < n; i++) {
      if ((i & 15) === 0) {
        const g = Math.tan((Math.PI * Math.min(rate * 0.42, Math.max(40, cutTo + cutGap))) / rate);
        cutGap *= cutSlide;
        a1 = 1 / (1 + g * (g + k));
        a2 = g * a1;
        a3 = g * a2;
        if (vib) {
          const t = i / rate;
          bend = 1 + vib * Math.min(1, Math.max(0, (t - vibIn) * 3)) * Math.sin(TAU * vibRate * t);
        }
      }
      const base = ((to + gap) * bend) / rate;
      gap *= slide;
      let x = 0;
      for (let v = 0; v < voices; v++) {
        const dt = base * tunes[v];
        let p = phases[v] + dt;
        if (p >= 1) p -= 1;
        phases[v] = p;
        x += saw(p, dt);
      }
      const v3 = x - s2;
      const v1 = a1 * s1 + a2 * v3;
      const v2 = s2 + a2 * s1 + a3 * v3;
      s1 = 2 * v1 - s1;
      s2 = 2 * v2 - s2;
      if (i > top) level *= fall;
      const e = i < rise ? (level * i) / rise : level;
      let j = from + i;
      if (j >= len) j -= len;
      d[j] += e * mix * v2;
    }
    return this;
  }

  // Endless noise for loops: the tail is folded over the start, `sway` is a random slow swell that also closes.
  bed({ type = 'lp', f, q = 0.7, amp = 1, sway = 0, waves = 6 }) {
    const { d, rate, rand } = this;
    const len = d.length;
    const lap = Math.min(len >> 2, Math.round(rate * 0.25));
    const g = Math.tan((Math.PI * f) / rate);
    const k = 1 / q;
    const a1 = 1 / (1 + g * (g + k));
    const a2 = g * a1;
    const a3 = g * a2;
    const nyquist = rate / 2;
    const band = type === 'lp' ? f * 1.57 : type === 'bp' ? (f * 1.57) / q : nyquist - f;
    const norm = amp * Math.min(9, Math.sqrt(nyquist / Math.max(60, band)));
    const swell = [];
    for (let w = 1; sway && w <= waves; w++) swell.push([TAU * w * 2 / len, rand() * TAU]);
    let s1 = 0;
    let s2 = 0;
    let slow = 1;
    for (let i = -400; i < len + lap; i++) { // starts early so the filter has settled
      const x = rand() * 2 - 1;
      const v3 = x - s2;
      const v1 = a1 * s1 + a2 * v3;
      const v2 = s2 + a2 * s1 + a3 * v3;
      s1 = 2 * v1 - s1;
      s2 = 2 * v2 - s2;
      if (i < 0) continue;
      if (sway && (i & 31) === 0) {
        let m = 0;
        for (const [w, p] of swell) m += Math.sin(w * i + p);
        slow = Math.max(0.05, 1 + (sway * m) / Math.sqrt(swell.length));
      }
      const y = (type === 'lp' ? v2 : type === 'bp' ? k * v1 : x - k * v1 - v2) * norm * slow;
      if (i < lap) d[i] += y * Math.sin((HALF_PI * i) / lap);
      else if (i < len) d[i] += y;
      else d[i - len] += y * Math.cos((HALF_PI * (i - len)) / lap);
    }
    return this;
  }

  // Multiplies the take by gain(t); evaluated every 32 samples and joined with straight lines.
  shape(gain) {
    const { d, rate } = this;
    let a = gain(0);
    for (let i = 0; i < d.length; i += 32) {
      const b = gain((i + 32) / rate);
      const end = Math.min(d.length, i + 32);
      for (let j = i; j < end; j++) d[j] *= a + ((b - a) * (j - i)) / 32;
      a = b;
    }
    return this;
  }

  // Tape style saturation: denser body, and overtones that small speakers can play.
  drive(k) {
    const { d } = this;
    const out = 1 / Math.tanh(k);
    for (let i = 0; i < d.length; i++) d[i] = out * Math.tanh(k * d[i]);
    return this;
  }

  filter(type, f, q = 0.7) {
    const { d, rate } = this;
    const g = Math.tan((Math.PI * Math.min(f, rate * 0.45)) / rate);
    const k = 1 / q;
    const a1 = 1 / (1 + g * (g + k));
    const a2 = g * a1;
    const a3 = g * a2;
    let s1 = 0;
    let s2 = 0;
    // a loop runs twice so that the filter enters the first sample as it left the last one
    for (let pass = this.wrap ? 0 : 1; pass < 2; pass++) {
      for (let i = 0; i < d.length; i++) {
        const x = d[i];
        const v3 = x - s2;
        const v1 = a1 * s1 + a2 * v3;
        const v2 = s2 + a2 * s1 + a3 * v3;
        s1 = 2 * v1 - s1;
        s2 = 2 * v2 - s2;
        if (pass) d[i] = type === 'lp' ? v2 : type === 'bp' ? k * v1 : x - k * v1 - v2;
      }
    }
    return this;
  }

  // A few dull repeats of what is already there: walls and hills answering. taps: [seconds, gain]
  echo(taps) {
    const { d, rate } = this;
    for (const [seconds, gain] of taps) {
      const gap = Math.round(seconds * rate);
      const g = gain / 5;
      for (let i = d.length - 1; i >= gap + 4; i--) { // backwards: only reads samples not yet changed
        const j = i - gap;
        d[i] += g * (d[j] + d[j - 1] + d[j - 2] + d[j - 3] + d[j - 4]);
      }
    }
    return this;
  }

  // Small room: four combs in parallel, printed into the sample so that playing it costs nothing extra.
  space(mix, decay = 0.5) {
    const { d, rate } = this;
    const dry = d.slice();
    for (const ms of [29.7, 37.1, 41.1, 43.7]) {
      const n = Math.round((ms * rate) / 1000);
      const line = new Float32Array(n);
      const back = Math.pow(0.001, ms / 1000 / decay);
      let dull = 0;
      let p = 0;
      for (let i = 0; i < d.length; i++) {
        const y = line[p];
        dull += (y - dull) * 0.45;
        line[p] = dry[i] + dull * back;
        p = p + 1 === n ? 0 : p + 1;
        d[i] += y * mix * 0.5;
      }
    }
    return this;
  }

  // Prepares a sustained sample: blends the end of the loop into what came before its start.
  sustain(start, lap = 0.12) {
    const { d, rate } = this;
    const s = Math.round(start * rate);
    const n = Math.min(s, Math.round(lap * rate));
    const e = d.length;
    for (let i = 0; i < n; i++) {
      const w = (HALF_PI * i) / n;
      d[e - n + i] = d[e - n + i] * Math.cos(w) + d[s - n + i] * Math.sin(w);
    }
    this.loopStart = s / rate;
    return this;
  }

  // One-shots: no DC, no dead tail (memory), no click at the end.
  finish() {
    const { rate } = this;
    let { d } = this;
    const r = 1 - (TAU * 18) / rate;
    let x1 = 0;
    let y1 = 0;
    let peak = 0;
    for (let i = 0; i < d.length; i++) {
      const y = d[i] - x1 + r * y1;
      x1 = d[i];
      y1 = y;
      d[i] = y;
      const a = y < 0 ? -y : y;
      if (a > peak) peak = a;
    }
    let end = d.length;
    const floor = peak * 0.0018; // -55 dB
    while (end > 64 && Math.abs(d[end - 1]) < floor) end--;
    end = Math.min(d.length, end + Math.round(rate * 0.004));
    if (end < d.length) d = this.d = d.slice(0, end);
    const fade = Math.min(end >> 2, Math.round(rate * 0.03));
    for (let i = 0; i < fade; i++) d[end - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fade);
    return this;
  }

  // Loudest tenth of a second (or the whole of a loop) after K-weighting, in dB.
  loudness(whole = false) {
    const { d, rate } = this;
    const n = d.length;
    const win = whole ? n : Math.min(n, Math.round(rate * 0.1));
    const hop = Math.max(1, Math.round(rate * 0.02));
    // high-pass 38 Hz and a +4 dB shelf above 1.7 kHz, first order is close enough for levels
    const hp = Math.exp((-TAU * 38) / rate);
    const lp = 1 - Math.exp((-TAU * 1700) / rate);
    const bins = new Float64Array(Math.ceil(n / hop));
    let x1 = 0;
    let h = 0;
    let low = 0;
    for (let i = 0; i < n; i++) {
      h = hp * (h + d[i] - x1);
      x1 = d[i];
      low += (h - low) * lp;
      const y = low + (h - low) * 1.585;
      bins[(i / hop) | 0] += y * y;
    }
    const wide = Math.max(1, Math.round(win / hop));
    let sum = 0;
    let best = 0;
    for (let i = 0; i < bins.length; i++) {
      sum += bins[i];
      if (i >= wide) sum -= bins[i - wide];
      if (sum > best) best = sum;
    }
    return 10 * Math.log10(best / (whole ? n : Math.round(rate * 0.1)) + 1e-12);
  }

  gain(db) {
    const { d } = this;
    const g = Math.pow(10, db / 20);
    for (let i = 0; i < d.length; i++) d[i] *= g;
    return this;
  }
}
