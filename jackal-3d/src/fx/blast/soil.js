// Every stage is made of another earth. From its one ground colour come the colours of dust, thrown
// soil and craters, so a blast on the red rock of stage 5 does not throw yellow sand.

import { rgb } from './layer.js';

// The open ground of each plan in src/stage/plans (middle of `base`; the paving for the two paved stages).
const GROUND = [0xc49e69, 0x9a905d, 0x99988a, 0x6e5a3a, 0x7c5044, 0x7d8478]; // stages 1 to 6

const shade = (c, k, warm = 0) => [Math.min(1, c[0] * k + warm), Math.min(1, c[1] * k + warm * 0.75), Math.min(1, c[2] * k + warm * 0.45)];

export function soilOf(stageIndex) {
  const c = rgb(GROUND[stageIndex] ?? GROUND[0]);
  return {
    dust: [shade(c, 1.08, 0.12), shade(c, 1.0, 0.03), shade(c, 0.83)],
    earth: [shade(c, 0.72), shade(c, 0.53), shade(c, 0.35)],
    hole: [shade(c, 1.12, 0.05), shade(c, 0.76), shade(c, 0.53), shade(c, 0.28, 0.01)],
  };
}
