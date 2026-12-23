// The desk: voices -> buses -> ducking -> volumes -> limiter -> speaker.
//
//   gun, world, far, loops -> rest (ducked) -+
//   blast ----------------------------------+-> sfx ---+
//   slap (short outdoor echo) --------------+          |
//   ui ------------------------------------------------+-> master -> limiter -> soft clip
//   music (ducked) ------------------------------------+

const VOICES = 28;       // one-shots and loops together
const SPARE = 5;         // slots that are only fading out
const THRESHOLD = -5;    // limiter, dB
const RATIO = 14;
const LIFT = 1.5;        // dB after the limiter, uses the room it leaves

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Straight up to 0.72, then bends; it can never pass 0.97, whatever comes in.
function softClip() {
  const n = 2049;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a < 0.72 ? a : 0.72 + 0.25 * Math.tanh((a - 0.72) / 0.25);
    curve[i] = Math.sign(x) * y;
  }
  return curve;
}

export class Mixer {
  constructor(ctx) {
    this.ctx = ctx;
    const gain = (value, ...to) => {
      const g = ctx.createGain();
      g.gain.value = value;
      for (const node of to) g.connect(node);
      return g;
    };
    const filter = (type, hz, to) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = hz;
      f.Q.value = 0.5;
      f.connect(to);
      return f;
    };

    const clip = ctx.createWaveShaper();
    clip.curve = softClip();
    clip.connect(ctx.destination);
    // the node adds make-up gain of its own (0.6 of the reduction at 0 dB): take it out again, but for LIFT
    this.post = gain(10 ** ((0.6 * THRESHOLD * (1 - 1 / RATIO) + LIFT) / 20), clip);
    const limiter = this.limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = THRESHOLD;
    limiter.knee.value = 0;
    limiter.ratio.value = RATIO;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.14;
    limiter.connect(this.post);

    this.master = gain(1, limiter);
    this.sfx = gain(1, this.master);
    this.ui = gain(1, this.master);
    this.musicVolume = gain(1, this.master);
    this.music = gain(1, this.musicVolume);
    this.rest = gain(1, this.sfx);

    // two late, dull answers from left and right
    const left = this.pan(-0.7, this.sfx);
    const right = this.pan(0.7, this.sfx);
    const dull = filter('lowpass', 1900, this.delay(0.093, left));
    const second = this.delay(0.157, right);
    dull.connect(second);
    const again = gain(0.28);
    second.connect(again);
    again.connect(dull);
    const slap = filter('highpass', 170, dull);
    const send = level => gain(level, slap);

    this.buses = {
      gun: gain(1, this.rest, send(0.16)),
      world: gain(1, this.rest),
      far: filter('lowpass', 2400, gain(1, this.rest, send(0.3))),
      blast: gain(1, this.sfx, send(0.2)),
      ui: this.ui,
    };

    this.voices = [];
    for (let i = 0; i < VOICES + SPARE; i++) {
      const amp = ctx.createGain();
      const pan = ctx.createStereoPanner();
      amp.connect(pan);
      this.voices.push({ amp, pan, bus: null, src: null, name: '', start: 0, end: 0, free: 0, level: 0, pri: 0, fading: false });
    }
    this.held = 0;     // loops that are sounding, they count as voices
    this.stolen = 0;
    this.duckEnd = 0;
    this.duckDepth = 1;
  }

  pan(value, to) {
    const p = this.ctx.createStereoPanner();
    p.pan.value = value;
    p.connect(to);
    return p;
  }

  delay(seconds, to) {
    const d = this.ctx.createDelay(0.5);
    d.delayTime.value = seconds;
    d.connect(to);
    return d;
  }

  // Finds a silent slot; when the desk is full the least audible voice makes room.
  slot(now, name, max, pri, level) {
    let free = null;
    let busy = 0;
    let same = 0;
    let oldest = null;
    let weakest = null;
    let weakestScore = Infinity;
    for (const v of this.voices) {
      if (v.src && v.free <= now) this.release(v);
      if (!v.src) {
        free ??= v;
        continue;
      }
      if (v.fading) continue;
      busy++;
      if (v.name === name) {
        same++;
        if (!oldest || v.start < oldest.start) oldest = v;
      }
      const age = clamp((now - v.start) / (v.end - v.start), 0, 1);
      const score = (v.pri + 1) * (0.15 + v.level * Math.exp(-4 * age)); // how much it still matters
      if (score < weakestScore) {
        weakestScore = score;
        weakest = v;
      }
    }
    if (!free) return null;
    if (same >= max) this.fade(oldest, now);
    else if (busy + this.held >= VOICES) {
      if (!weakest || weakestScore > (pri + 1) * (0.15 + level)) return null;
      this.fade(weakest, now);
    }
    return free;
  }

  fade(v, now) {
    v.fading = true;
    v.amp.gain.cancelScheduledValues(now);
    v.amp.gain.setTargetAtTime(0, now, 0.004);
    v.src.stop(now + 0.028);
    v.free = now + 0.035;
    this.stolen++;
  }

  release(v) {
    v.src.disconnect();
    v.src = null;
    v.fading = false;
  }

  play(buffer, name, { bus, max, pri }, { x, y, gain, rate, delay }, offset = 0, length = Infinity) {
    const now = this.ctx.currentTime;
    const far = clamp(y, 0, 1);
    const level = gain * (1 - 0.4 * far);
    const v = this.slot(now, name, max, pri, Math.min(1, level));
    if (!v) return false;
    const { ctx } = this;
    const at = now + delay;
    const out = this.buses[bus === 'world' && far > 0.6 ? 'far' : bus];
    if (v.bus !== out) {
      if (v.bus) v.pan.disconnect();
      v.pan.connect(out);
      v.bus = out;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    src.connect(v.amp);
    v.amp.gain.cancelScheduledValues(0);
    v.amp.gain.setValueAtTime(level, now);
    v.pan.pan.value = clamp(x, -1, 1) * 0.75;
    const seconds = Math.min(length, buffer.duration - offset) / rate;
    src.start(at, offset);
    if (length < Infinity) { // a piece of a loop played once
      v.amp.gain.setTargetAtTime(0, at + seconds * 0.55, seconds * 0.07);
      src.stop(at + seconds);
    }
    v.src = src;
    v.name = name;
    v.start = at;
    v.end = at + seconds;
    v.free = v.end + 0.03;
    v.level = Math.min(1, level);
    v.pri = pri;
    v.fading = false;
    return true;
  }

  get active() {
    const now = this.ctx.currentTime;
    let n = this.held;
    for (const v of this.voices) if (v.src && !v.fading && v.free > now) n++;
    return n;
  }

  // Everything but the blasts steps back; the first 60 ms stay whole so that the cause itself is heard.
  duck(amount, seconds) {
    const t = this.ctx.currentTime;
    let depth = 1 - 0.85 * clamp(amount, 0, 1);
    let lead = 0.06;
    let end = t + lead + Math.max(0.05, seconds) * 0.5;
    if (t < this.duckEnd) { // overlapping ducks: the deeper and the longer win
      lead = 0;
      depth = Math.min(depth, this.duckDepth);
      end = Math.max(end, this.duckEnd);
    }
    this.duckDepth = depth;
    this.duckEnd = end;
    const back = Math.max(0.05, seconds * 0.25);
    for (const [param, low] of [[this.music.gain, depth], [this.rest.gain, 1 - (1 - depth) * 0.55]]) {
      param.cancelScheduledValues(t);
      param.setTargetAtTime(low, t + lead, 0.02);
      param.setTargetAtTime(1, end, back);
    }
  }

  unduck() {
    const t = this.ctx.currentTime;
    this.duckEnd = 0;
    this.duckDepth = 1;
    for (const { gain } of [this.music, this.rest]) {
      gain.cancelScheduledValues(t);
      gain.setTargetAtTime(1, t, 0.05);
    }
  }
}
