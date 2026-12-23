// The conductor: places notes on the audio clock a little ahead, changes songs on a bar line, and mixes layers in and out.
import { INSTRUMENTS, zoneName } from './instruments.js';
import { song } from './songs.js';

const AHEAD = 0.32;  // seconds of notes always on the clock; covers a long hitch while loading
const LEVEL = 0.6;   // the whole band against the effects
const TRIM = { menu: 1.5, stage: 1, boss: 1, victory: 1.35, defeat: 1.3 };

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

class Deck {
  constructor(ctx, bank, name, out, at) {
    this.ctx = ctx;
    this.bank = bank;
    this.name = name;
    this.song = song(name);
    this.step = 60 / this.song.bpm / 4;
    this.pos = 0;            // next sixteenth
    this.next = at;          // and its time
    this.stopAt = Infinity;
    this.gone = Infinity;    // when the nodes may be thrown away
    this.takes = 0;
    this.out = ctx.createGain();
    this.out.gain.value = LEVEL * TRIM[name];
    this.out.connect(out);
    this.layers = [0, 1, 2].map(i => {
      const g = ctx.createGain();
      g.gain.value = i ? 0 : 1;
      g.connect(this.out);
      return g;
    });
    this.mix = [1, 0, 0];
    this.tracks = this.song.tracks.map(t => {
      const g = ctx.createGain();
      g.gain.value = t.vol;
      const p = ctx.createStereoPanner();
      p.pan.value = t.pan ?? 0;
      g.connect(p);
      p.connect(this.layers[t.layer]);
      return g;
    });
  }

  setLayers(one, two, now, quick) {
    [1, one, two].forEach((v, i) => {
      if (Math.abs(v - this.mix[i]) < 0.02 && !(v === 0 && this.mix[i])) return;
      this.mix[i] = v;
      const p = this.layers[i].gain;
      p.cancelScheduledValues(now);
      if (quick) p.setValueAtTime(v, now);
      else p.setTargetAtTime(v, now, 0.5);
    });
  }

  // First bar line (or beat) that is not on the clock yet.
  line(size) {
    return this.next + ((size - (this.pos % size)) % size) * this.step;
  }

  stop(at, fade) {
    this.stopAt = at;
    this.gone = at + fade * 5 + 0.1;
    this.out.gain.cancelScheduledValues(at);
    this.out.gain.setTargetAtTime(0, at, fade);
  }

  pump(now) {
    if (this.next < now - 0.02) { // the page slept: skip what was missed, stay on the beat
      const missed = Math.ceil((now - this.next) / this.step);
      this.pos += missed;
      this.next += missed * this.step;
    }
    const { steps, once } = this.song;
    while (this.next < now + AHEAD && this.next < this.stopAt - 0.001) {
      if (once && this.pos >= steps.length) {
        if (this.gone === Infinity) this.gone = this.next + 2.5;
        break;
      }
      for (const n of steps[this.pos % steps.length]) this.note(n, this.next);
      this.pos++;
      this.next += this.step;
    }
  }

  note({ track, inst, note, vol, len }, at) {
    if (this.mix[this.song.tracks[track].layer] < 0.02) return; // nobody would hear it
    let zone = null;
    for (const z of INSTRUMENTS[inst]) if (!zone || Math.abs(z.note - note) < Math.abs(zone.note - note)) zone = z;
    const takes = this.bank.takes.get(zoneName(inst, zone.note));
    if (!takes?.length) return;
    const { ctx } = this;
    const buffer = takes[this.takes++ % takes.length];
    const src = ctx.createBufferSource();
    const amp = ctx.createGain();
    src.buffer = buffer;
    amp.gain.value = vol;
    src.connect(amp);
    amp.connect(this.tracks[track]);
    if (note) {
      src.playbackRate.value = 2 ** ((note - zone.note) / 12);
      const { loopStart } = this.bank.info.get(buffer);
      const end = at + len * this.step - 0.015;
      const release = loopStart ? 0.06 : 0.035;
      if (loopStart) {
        src.loop = true;
        src.loopStart = loopStart;
        src.loopEnd = buffer.duration;
      }
      amp.gain.setValueAtTime(vol, end);
      amp.gain.setTargetAtTime(0, end, release);
      src.start(at);
      src.stop(end + release * 6);
    } else src.start(at);
    src.onended = () => amp.disconnect();
  }

  dispose() {
    this.out.disconnect();
  }
}

export class Music {
  constructor(bank) {
    this.bank = bank;
    this.wanted = null;
    this.decks = [];
    this.current = null;
    this.phase2 = false;
  }

  attach(ctx, out) {
    this.ctx = ctx;
    this.out = out;
    this.decks = [];
    this.current = null;
  }

  // boss and boss2 are one song: the second only opens another layer
  set(state) {
    this.wanted = state === 'boss2' ? 'boss' : state;
    this.phase2 = state === 'boss2';
  }

  ready(name) {
    return song(name).inst.every(i => INSTRUMENTS[i].every(z => this.bank.has(zoneName(i, z.note))));
  }

  pump(intensity) {
    const now = this.ctx.currentTime;
    const { wanted, current } = this;
    if (wanted !== (current?.name ?? null)) this.change(wanted, now);
    this.decks = this.decks.filter(d => {
      if (now < d.gone) return true;
      d.dispose();
      return false;
    });
    for (const d of this.decks) {
      const [one, two] = d.name === 'stage' ? [smooth(0.12, 0.42, intensity), smooth(0.45, 0.8, intensity)]
        : d.name === 'boss' ? [1, this.phase2 ? 1 : 0] : [1, 1];
      d.setLayers(one, two, now, d.pos === 0);
      d.pump(now);
    }
  }

  change(name, now) {
    const { current } = this;
    if (name === null) {
      for (const d of this.decks) if (d.stopAt > now) d.stop(now, 0.35);
      this.current = null;
      return;
    }
    if (!this.ready(name)) return; // keeps the old song until the new one can be played
    const next = song(name);
    // into or out of a sting on the next beat; between songs on the bar line
    let at = now + 0.06;
    if (current && current.gone > at) {
      if (current.next < at) current.pump(now);
      at = Math.min(current.line(next.once || current.song.once ? 4 : 16), current.stopAt);
      current.stop(at, next.once ? 0.05 : 0.16);
    }
    this.current = new Deck(this.ctx, this.bank, name, this.out, at);
    this.decks.push(this.current);
  }
}
