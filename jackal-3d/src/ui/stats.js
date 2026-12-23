// Frame statistics for test phones (?stats=1), with a button that sends the report to the server.

import { h, setText } from './dom.js';

export class StatsPanel {
  constructor(root) {
    this.text = h('pre');
    this.send = h('button', { type: 'button', onclick: () => this.post() }, 'Send report');
    root.append(h('div', { id: 'stats' }, this.text, this.send));
  }

  update(perf) {
    this.perf = perf;
    const { fps, p95, worst, js, calls, triangles, scale } = perf.shown;
    setText(this.text, `${fps} FPS  p95 ${p95}  max ${worst}\njs ${js} ms  x${scale}\n${calls} calls  ${(triangles / 1000).toFixed(0)}k tris`);
  }

  async post() {
    setText(this.send, 'Sending…');
    try {
      const res = await fetch('/report', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(this.perf.report({ page: location.search })),
      });
      setText(this.send, res.ok ? 'Sent' : `Error ${res.status}`);
    } catch {
      setText(this.send, 'Could not send');
    }
  }
}
