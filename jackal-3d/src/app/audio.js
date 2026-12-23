// The sound of the game: everything is synthesised at load, there are no sound files.
//
//   audio.unlock()                        from every touch, click and key
//   audio.play('boom.big', { x, y, gain, rate, delay })
//   audio.loop('engine', true, { gain, rate, x })   every frame; rate 0.7 idle .. 1.6 flat out
//   audio.music('stage'); audio.intensity = 0.7; audio.duck(0.6, 0.5); audio.frame(dt)
//
// Extras: audio.ready (promise), audio.progress (0..1), audio.stopLoops(), audio.stats.
// recipes.js = the effects, songs.js = the score, bank.js = rendering in slices, mixer.js = voices and limiter.
import { Bank } from './audio/bank.js';
import { INSTRUMENTS, zoneName } from './audio/instruments.js';
import { Mixer } from './audio/mixer.js';
import { Music } from './audio/music.js';
import { ALIASES, LOOPS, SOUNDS } from './audio/recipes.js';
import { song } from './audio/songs.js';

const COIN_STEPS = [0, 3, 5, 7, 10, 12, 10, 12]; // D minor pentatonic, like the music; the last two take turns
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const loadOrder = name => (/^(ui\.|gun\.|boom\.(small|medium)|hit\.|kill|crit|enemy\.rifle)/.test(name) ? 1 : 3);

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.intensity = 0.5;
    this.volume = { master: 1, sfx: 1, music: 1 };
    this.dropped = 0;
    this._on = true;
    this._loops = new Map();
    this._last = new Map();   // name -> { at, take } of the last play
    this._coin = { at: -9, step: 0 };
    this._stuck = { time: -1, wait: 0, retry: 0 };
    this._rebuilt = 0;
    this.bank = new Bank();
    this.score = new Music(this.bank);
    // false in Node and where there is no Web Audio: every method is then a quiet no-op
    this.live = typeof window !== 'undefined' && !!(window.AudioContext ?? window.webkitAudioContext) && typeof AudioBuffer === 'function';
    if (!this.live) return;

    const menu = new Set(song('menu').inst);
    for (const [inst, zones] of Object.entries(INSTRUMENTS)) {
      for (const z of zones) this.bank.add(zoneName(inst, z.note), z.spec, menu.has(inst) ? 0 : 2);
    }
    for (const [name, spec] of Object.entries(SOUNDS)) this.bank.add(name, spec, loadOrder(name));
    for (const [name, spec] of Object.entries(LOOPS)) this.bank.add(name, spec, 1.5);
    this.bank.start();
    document.addEventListener('visibilitychange', () => this._wake());
    window.addEventListener('pageshow', () => this._wake());
  }

  get ready() { return this.bank.done; }
  get progress() { return this.bank.progress; }
  get enabled() { return this._on; }
  get stats() {
    const m = this.mixer;
    return { bytes: this.bank.bytes, ...this.bank.stats, voices: m?.active ?? 0, stolen: m?.stolen ?? 0, dropped: this.dropped };
  }

  set enabled(on) {
    this._on = !!on;
    this._applyVolume();
    if (this._on) this.unlock();
    else if (this.ctx) setTimeout(() => this._wake(), 120); // let it fade, then rest the audio thread
  }

  setVolume(v) {
    Object.assign(this.volume, v);
    this._applyVolume();
  }

  // Must run inside a user gesture the first time; later calls bring the sound back after a phone call and the like.
  unlock() {
    if (!this.live || !this._on) return;
    if (this.ctx && (this.ctx.state === 'closed' || (this._stuck.dead && this._rebuilt++ < 4))) this._drop();
    if (!this.ctx) {
      try {
        if (navigator.audioSession) navigator.audioSession.type = 'playback'; // iOS: heard with the ring switch off
      } catch { /* not allowed here */ }
      this.attach(new (window.AudioContext ?? window.webkitAudioContext)({ latencyHint: 'interactive' }));
    }
    if (this.ctx.state === 'running') return;
    this._resume();
  }

  // Builds the desk on a context; the checks pass an OfflineAudioContext here.
  attach(ctx, offline = false) {
    this.ctx = ctx;
    this.offline = offline;
    this.mixer = new Mixer(ctx);
    this.score.attach(ctx, this.mixer.music);
    this._last.clear();
    this._applyVolume(true);
  }

  play(name, { x = 0, y = 0, gain = 1, rate = 1, delay = 0 } = {}) {
    if (!this._on || !this.ctx) return false;
    if (!this._running()) {
      // the tap that starts the audio is heard a moment later; everything else is dropped, never queued
      if (this._waking && performance.now() - this._waking < 300) this._first = [name, { x, y, gain, rate, delay }, performance.now()];
      return false;
    }
    const id = ALIASES[name] ?? name;
    const spec = SOUNDS[id];
    if (!spec) return LOOPS[id] ? this._piece(id, { x, y, gain, rate, delay }) : false;
    const takes = this.bank.takes.get(id);
    if (!takes.length) {
      this.bank.want(id);
      return false;
    }
    const now = this.ctx.currentTime;
    let last = this._last.get(id);
    if (!last) this._last.set(id, (last = { at: -9, take: -1 }));
    if (now + delay - last.at < spec.gap && now + delay >= last.at) {
      this.dropped++;
      return false;
    }
    let take = 0;
    if (takes.length > 1) { // any take but the last one
      take = (Math.random() * (takes.length - (last.take < 0 ? 0 : 1))) | 0;
      if (last.take >= 0 && take >= last.take) take++;
    }
    if (id === 'coin') rate *= this._coinRate(now + delay);
    const jit = spec.jit ?? 0.03;
    const opts = { x, y, gain: gain * (jit ? 1 - 0.12 * Math.random() : 1), rate: clamp(rate * (1 + jit * (Math.random() * 2 - 1)), 0.25, 4), delay };
    const ok = this.mixer.play(takes[take], id, { bus: spec.bus ?? 'world', max: spec.max, pri: spec.pri }, opts);
    if (ok) {
      last.at = now + delay;
      last.take = take;
    } else this.dropped++;
    return ok;
  }

  // Coins picked up in one sweep climb the scale.
  _coinRate(at) {
    const c = this._coin;
    c.step = at - c.at < 0.55 ? (c.step + 1 < COIN_STEPS.length ? c.step + 1 : COIN_STEPS.length - 2) : 0;
    c.at = at;
    return 2 ** (COIN_STEPS[c.step] / 12);
  }

  // play() on the name of a loop: about a second of it, faded out.
  _piece(id, opts) {
    const buffer = this.bank.takes.get(id)[0];
    if (!buffer) return false;
    return this.mixer.play(buffer, id, { bus: LOOPS[id].bus, max: 1, pri: 2 }, opts, 0, Math.min(1.8, buffer.duration));
  }

  loop(name, on, { gain = 1, rate = 1, x = 0 } = {}) {
    const id = ALIASES[name] ?? name;
    if (!LOOPS[id] || !this.live) return;
    let l = this._loops.get(id);
    if (!l) {
      if (!on) return;
      this._loops.set(id, (l = { id, spec: LOOPS[id], src: null, next: 0, gain: -1, rate: -1, x: 9 }));
    }
    l.on = !!on;
    l.want = on ? gain : 0;
    l.wantRate = clamp(rate, 0.25, 4);
    l.wantX = clamp(x, -1, 1) * 0.75;
    if (this._on && this.ctx && this._running()) this._drive(l);
  }

  stopLoops() {
    for (const l of this._loops.values()) l.on = false;
  }

  // Brings one loop to what was asked for; values glide and are written at most every 40 ms.
  _drive(l) {
    const { ctx, mixer } = this;
    const now = ctx.currentTime;
    if (l.on && !l.src) {
      const buffer = this.bank.takes.get(l.id)[0];
      if (!buffer) return this.bank.want(l.id);
      if (!l.amp || l.desk !== mixer) {
        l.desk = mixer;
        l.pan = mixer.pan(0, mixer.buses[l.spec.bus]);
        l.amp = ctx.createGain();
        l.amp.gain.value = 0;
        l.cut = ctx.createBiquadFilter();
        l.cut.type = 'lowpass';
        l.cut.Q.value = 0.4;
        l.cut.connect(l.amp);
        l.amp.connect(l.pan);
      }
      l.src = ctx.createBufferSource();
      l.src.buffer = buffer;
      l.src.loop = true;
      l.src.playbackRate.value = l.wantRate;
      l.src.connect(l.cut);
      l.src.start(now, l.id === 'lowhp' ? 0 : Math.random() * buffer.duration);
      l.gain = l.rate = -1;
      l.x = 9;
      l.next = 0;
      mixer.held++;
    }
    if (!l.src) return;
    if (!l.on) {
      l.amp.gain.cancelScheduledValues(now);
      l.amp.gain.setTargetAtTime(0, now, l.spec.ease);
      l.src.stop(now + l.spec.ease * 6);
      l.src = null;
      mixer.held--;
      return;
    }
    if (now < l.next) return;
    const { ease } = l.spec;
    if (Math.abs(l.want - l.gain) > 0.008) this._glide(l.amp.gain, (l.gain = l.want), now, ease);
    if (Math.abs(l.wantRate - l.rate) > 0.004) {
      l.rate = l.wantRate;
      this._glide(l.src.playbackRate, l.rate, now, 0.07);
      this._glide(l.cut.frequency, clamp(l.spec.cut(l.rate), 120, 9000), now, 0.07);
    }
    if (Math.abs(l.wantX - l.x) > 0.02) this._glide(l.pan.pan, (l.x = l.wantX), now, 0.06);
    l.next = now + 0.04;
  }

  _glide(param, value, now, ease) {
    param.cancelScheduledValues(now);
    param.setTargetAtTime(value, now, ease);
  }

  // 'menu' | 'stage' | 'boss' | 'boss2' | 'victory' | 'defeat' | null; may be called every frame
  music(state) {
    this.score.set(state ?? null);
  }

  /** duck(0) ends every duck at once. */
  duck(amount, seconds = 0.3) {
    if (!this.mixer) return;
    if (amount <= 0) this.mixer.unduck();
    else if (this._on && this._running()) this.mixer.duck(amount, seconds);
  }

  frame(dt = 0.016) {
    if (!this.ctx || !this._on) return;
    if (!this.offline) this._watch(dt);
    if (!this._running()) return;
    this.score.pump(clamp(this.intensity, 0, 1));
    for (const l of this._loops.values()) this._drive(l);
  }

  // ---- context care ----
  _running() {
    return this.offline || this.ctx.state === 'running';
  }

  _applyVolume(now) {
    if (!this.mixer) return;
    const { master, sfx, music } = this.volume;
    const set = (g, v) => {
      g.gain.cancelScheduledValues(0);
      if (now) g.gain.value = v;
      else g.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
    };
    const curve = v => clamp(v, 0, 1) ** 1.6; // half way on the slider = half as loud
    set(this.mixer.master, this._on ? curve(master) : 0);
    set(this.mixer.sfx, curve(sfx));
    set(this.mixer.ui, curve(sfx));
    set(this.mixer.musicVolume, curve(music));
  }

  _resume() {
    const { ctx } = this;
    this._waking = performance.now();
    ctx.resume().then(() => {
      this._waking = 0;
      const first = this._first;
      this._first = null;
      if (first && performance.now() - first[2] < 250) this.play(first[0], first[1]);
    }).catch(() => {});
  }

  // Sleeps with the page or the mute button, wakes with them.
  _wake() {
    const { ctx } = this;
    if (!ctx || this.offline) return;
    if (document.hidden || !this._on) {
      if (ctx.state === 'running') ctx.suspend().catch(() => {});
    } else if (ctx.state !== 'running') this._resume();
  }

  // iOS can leave the context interrupted, or 'running' with a clock that stands still.
  _watch(dt) {
    const { ctx, _stuck: s } = this;
    if (document.hidden) return;
    s.retry += dt;
    if (ctx.state !== 'running') {
      if (s.retry > 1) {
        s.retry = 0;
        this._resume();
      }
      return;
    }
    if (ctx.currentTime !== s.time) {
      s.time = ctx.currentTime;
      s.wait = 0;
      s.dead = false;
    } else if ((s.wait += dt) > 1.5) {
      s.wait = 0;
      s.dead = true; // the next touch builds a new context
      ctx.suspend().then(() => ctx.resume()).catch(() => {});
    }
  }

  _drop() {
    this.ctx.close?.().catch(() => {});
    this.ctx = null;
    this.mixer = null;
    this._stuck = { time: -1, wait: 0, retry: 0 };
    for (const l of this._loops.values()) l.src = l.amp = null;
  }
}
