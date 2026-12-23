// Turns recipes into AudioBuffers in small slices while the game loads. A sound can be played as soon as its
// first take is done; the other takes follow later.
import { Take, hash } from './dsp.js';

const REFERENCE = -19.5;  // dB: loudest 100 ms of one vulcan shot; every other sound is set relative to it
const SLICE_MS = 3;      // work per slice; one layer may run over by its own length
const REST_MS = 4;       // left to the rest of the loader between two slices

export class Bank {
  constructor() {
    this.takes = new Map();  // name -> AudioBuffer[]
    this.info = new Map();   // buffer -> { loopStart, peak }
    this.jobs = [];
    this.bytes = 0;
    this.total = 0;
    this.stats = { ms: 0, longest: 0, longestIn: '', longestSlice: 0, slices: 0 };
    this.done = new Promise(ok => (this._ok = ok));
  }

  // order: smaller comes first. Take 0 of everything is made before any second take.
  add(name, spec, order = 1) {
    this.takes.set(name, []);
    for (let v = 0; v < (spec.n ?? 1); v++) this.jobs.push({ name, spec, v, order: order + v * 10, work: null });
    this.total += spec.n ?? 1;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.jobs.sort((a, b) => a.order - b.order);
    const turn = () => {
      this.slice(SLICE_MS);
      if (this.jobs.length) setTimeout(turn, REST_MS);
      else this._ok();
    };
    setTimeout(turn, 0);
  }

  // Someone needs this sound now: make it next.
  want(name) {
    const i = this.jobs.findIndex(j => j.name === name && j.v === 0);
    if (i > 0) this.jobs.unshift(...this.jobs.splice(i, 1));
  }

  has(name) {
    return (this.takes.get(name)?.length ?? 0) > 0;
  }

  get progress() {
    return this.total ? 1 - this.jobs.length / this.total : 0;
  }

  slice(ms) {
    const from = performance.now();
    let now = from;
    while (this.jobs.length && now - from < ms) {
      const job = this.jobs[0];
      job.work ??= this.render(job);
      if (job.work.next().done) this.jobs.splice(this.jobs.indexOf(job), 1);
      const then = performance.now();
      if (then - now > this.stats.longest) {
        this.stats.longest = then - now;
        this.stats.longestIn = job.name;
      }
      now = then;
    }
    this.stats.ms += now - from;
    this.stats.longestSlice = Math.max(this.stats.longestSlice, now - from);
    this.stats.slices++;
  }

  *render({ name, spec, v }) {
    const looped = !!spec.ease;
    const take = new Take(spec.hz ?? 24000, spec.sec, hash(name) + v * 7919, looped);
    yield* spec.make(take, v);
    yield;
    if (!looped && !take.loopStart) take.finish();
    yield;
    take.gain(REFERENCE + spec.db - take.loudness(looped || !!spec.steady));
    yield;
    const { d, rate } = take;
    let peak = 0;
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]);
      if (a > peak) peak = a;
      else if (a !== a) d[i] = 0; // a broken sample must never reach the speaker
    }
    const buffer = new AudioBuffer({ length: d.length, numberOfChannels: 1, sampleRate: rate });
    buffer.copyToChannel(d, 0);
    this.info.set(buffer, { loopStart: take.loopStart ?? 0, peak });
    this.takes.get(name).push(buffer);
    this.bytes += d.length * 4;
  }
}
