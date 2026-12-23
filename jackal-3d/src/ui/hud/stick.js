// Picture of the floating joystick; the touch handling itself is in app/input.js.

import { OPTIONS } from '../../config.js';
import { VIEW_H, VIEW_W } from '../../sim/data.js';
import { h } from '../dom.js';

export class Stick {
  constructor() {
    this.knob = h('i');
    this.node = h('div.stick', this.knob);
    this.scale = 1;
    this.state = '';
  }

  resize(width) {
    this.scale = width / VIEW_W;
    this.x = NaN;
  }

  update({ joy, dock }) {
    const state = joy.active ? 'held' : OPTIONS.touch ? 'idle' : '';
    if (state !== this.state) this.node.dataset.state = this.state = state;
    if (!state) return;
    const x = joy.active ? joy.ox : dock.x; // a dialog may have cut the drag short
    const y = joy.active ? joy.oy : dock.y;
    if (x !== this.x || y !== this.y) {
      this.x = x;
      this.y = y;
      this.node.style.transform = `translate3d(${(x * this.scale).toFixed(1)}px,${((y - VIEW_H) * this.scale).toFixed(1)}px,0)`;
    }
    const kx = joy.active ? joy.kx - x : 0;
    const ky = joy.active ? joy.ky - y : 0;
    if (kx !== this.kx || ky !== this.ky) {
      this.kx = kx;
      this.ky = ky;
      this.knob.style.transform = `translate3d(${(kx * this.scale).toFixed(1)}px,${(ky * this.scale).toFixed(1)}px,0)`;
    }
  }
}
