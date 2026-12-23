// Frame statistics, adaptive resolution, and the report a phone can send back to this machine.

const STEPS = [1, 1.25, 1.5, 1.75, 2];
const MAX_PIXELS = 2.6e6;

export class Perf {
  constructor(renderer, { adaptive, fixedScale, touch }) {
    this.renderer = renderer;
    this.adaptive = adaptive && !fixedScale;
    const dpr = Math.max(1, globalThis.devicePixelRatio || 1);
    this.limit = fixedScale || Math.min(2, dpr);
    this.ceiling = this.limit;
    this.ceilingUntil = 0;
    this.failed = 0;
    this.bad = 0;
    this.settled = performance.now() + 3000;
    this.scale = Math.min(this.ceiling, touch && !fixedScale ? 1.5 : 2);
    this.good = 0;
    this.frames = [];
    this.window = [];
    this.js = 0;
    this.log = [];
    this.changes = [];
    this.onFloor = null; // called when it is still slow at the lowest resolution
    this.started = performance.now();
    this.shown = { fps: 0, p95: 0, worst: 0, js: 0, calls: 0, triangles: 0 };
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
    this.apply();
  }

  apply() {
    const cap = Math.sqrt(MAX_PIXELS / Math.max(1, this.width * this.height));
    this.effective = Math.min(this.scale, cap);
    this.renderer.setPixelRatio(this.effective);
    this.renderer.setSize(this.width, this.height, false);
  }

  setScale(next, why) {
    this.changes.push({ t: Math.round((performance.now() - this.started) / 1000), from: this.scale, to: next, why });
    this.scale = next;
    this.apply();
  }

  /** Call once per presented frame. Returns true when the numbers on screen should refresh. */
  frame(ms, jsMs) {
    if (ms > 250) return false; // tab was hidden
    this.window.push(ms);
    this.js += jsMs;
    const total = this.window.reduce((a, b) => a + b, 0);
    if (total < 1000) return false;
    const n = this.window.length;
    const sorted = [...this.window].sort((a, b) => a - b);
    const { calls, triangles } = this.renderer.info.render;
    this.shown = {
      fps: Math.round((n / total) * 1000),
      p95: +sorted[Math.min(n - 1, Math.floor(n * 0.95))].toFixed(1),
      worst: +sorted[n - 1].toFixed(1),
      js: +(this.js / n).toFixed(2),
      calls,
      triangles,
      scale: +this.effective.toFixed(2),
    };
    this.log.push(this.shown);
    if (this.log.length > 600) this.log.shift();
    this.window = [];
    this.js = 0;
    if (this.adaptive) this.adapt(sorted);
    return true;
  }

  /**
   * One step down after two bad seconds in a row, one step up after three good ones. A level that
   * failed twice stays off limits for a minute. A steady 30 or 40 Hz is a frame cap, not a slow GPU.
   */
  adapt(frames) {
    const now = performance.now();
    if (now < this.settled) return;
    const n = frames.length;
    const median = frames[n >> 1];
    const slow = frames.filter(ms => ms > 22).length / n;
    const capped = (Math.abs(median - 33.3) < 1 || Math.abs(median - 25) < 1) && frames[Math.floor(n * 0.95)] < median * 1.15;
    if (slow >= 0.25 && !capped) {
      this.good = 0;
      if (++this.bad < 2) return;
      this.bad = 0;
      const lower = STEPS.filter(s => s < this.scale - 0.01).at(-1);
      if (!lower) {
        this.onFloor?.(); // fewer pixels no longer help, so draw fewer things
        return;
      }
      if (this.failed === this.scale) {
        this.ceiling = lower;
        this.ceilingUntil = now + 60000;
      }
      this.failed = this.scale;
      this.setScale(lower, `median ${median.toFixed(1)} ms`);
      this.settle(1500);
    } else {
      this.bad = 0;
      if (now > this.ceilingUntil) this.ceiling = this.limit;
      if (slow > 0.05 || ++this.good < 3) return;
      this.good = 0;
      const higher = STEPS.find(s => s > this.scale + 0.01 && s <= this.ceiling + 0.01);
      if (higher) this.setScale(higher, 'time to spare');
    }
  }

  /** Ignore the next frames: loading, coming back from another tab, opening a dialog. */
  settle(ms = 3000) {
    this.settled = performance.now() + ms;
    this.window = [];
    this.js = 0;
    this.good = this.bad = 0;
  }

  report(extra) {
    const gl = this.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const mean = key => +(this.log.reduce((a, s) => a + s[key], 0) / Math.max(1, this.log.length)).toFixed(2);
    return {
      seconds: this.log.length,
      gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      userAgent: navigator.userAgent,
      screen: [screen.width, screen.height, devicePixelRatio],
      canvas: [this.renderer.domElement.width, this.renderer.domElement.height],
      mean: { fps: mean('fps'), p95: mean('p95'), js: mean('js'), calls: mean('calls'), triangles: mean('triangles') },
      lowestFps: Math.min(...this.log.map(s => s.fps)),
      worstFrame: Math.max(...this.log.map(s => s.worst)),
      scaleChanges: this.changes,
      ...extra,
      perSecond: this.log,
    };
  }
}
