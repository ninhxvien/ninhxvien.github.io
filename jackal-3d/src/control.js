// The shared input manager with screen mapping replaced: the 3D canvas has no fixed 540x960
// layout, and mouse aim has to go through the camera.

import { InputManager } from './app/input.js';
import { VIEW_H, VIEW_W } from './sim/data.js';

export class Control extends InputManager {
  constructor(canvas, rig, onUnlock) {
    super(canvas, onUnlock);
    this.rig = rig;
  }

  /** Logical units: 540 across, measured up from the bottom edge so the stick dock stays put. */
  _toLogical(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const s = VIEW_W / rect.width;
    this.ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
    return { x: (clientX - rect.left) * s, y: VIEW_H - (rect.bottom - clientY) * s };
  }

  sample() {
    const input = super.sample();
    if (this.manualAim) {
      const at = this.rig.aim(this.ndcX ?? 0, this.ndcY ?? 0);
      input.aimX = at.x;
      input.aimY = at.z;
    }
    return input;
  }
}
