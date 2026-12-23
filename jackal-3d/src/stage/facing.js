// Which triangles of the landscape are worth drawing. The camera moves but never turns, so close to
// half of every rock and wall always looks away from it. The shadow pass draws back faces, so it
// only needs what looks away from the sun.

import { CAMERA, SUN } from '../config.js';

const PITCH = (CAMERA.pitch * Math.PI) / 180;
const HALF = [0.15, 0.31]; // tangents of the widest half field of view: a 9:21 phone and some camera shake

/** Directions to the camera from the four corners of the picture. */
const CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => {
  const up = sy * HALF[1];
  return [sx * HALF[0], Math.sin(PITCH) - up * Math.cos(PITCH), Math.cos(PITCH) + up * Math.sin(PITCH)];
});
const NEARLY = 0.03; // sine of the angle that rounding and wind may add

/** (nx, ny, nz) = normal of any length, len = that length. */
export function facesCamera(nx, ny, nz, len) {
  const edge = -NEARLY * len;
  for (let i = 0; i < 4; i++) {
    const c = CORNERS[i];
    if (nx * c[0] + ny * c[1] + nz * c[2] > edge) return true;
  }
  return false;
}
export const facesAwayFromSun = (nx, ny, nz, len) => nx * SUN[0] + ny * SUN[1] + nz * SUN[2] < NEARLY * len;

/**
 * Cheaper copy of a plant, made from the model itself: draws it from eight headings into a small
 * depth buffer, counts the pixels every triangle wins, and keeps the ones that matter. Returns
 * { index, seen, dark }: triangles for the picture, then those for the shadow, and both lengths.
 */
export function thinOut(geometry, mostSeen, mostDark) {
  const p = geometry.getAttribute('position');
  const { skip = 0, inkCount = 0 } = geometry.userData; // the part before `skip` belongs to the ink outline
  const corner = k => geometry.index.getX(k);
  const count = geometry.index.count / 3;
  const seen = strongest(p, corner, skip / 3, count, [0, Math.sin(PITCH), Math.cos(PITCH)], 1, mostSeen);
  const dark = strongest(p, corner, 0, (inkCount || geometry.index.count) / 3, SUN, -1, mostDark);
  const index = new Uint16Array((seen.length + dark.length) * 3);
  [...seen, ...dark].forEach((t, i) => index.set([corner(t * 3), corner(t * 3 + 1), corner(t * 3 + 2)], i * 3));
  return { index, seen: seen.length * 3, dark: dark.length * 3 };
}

const PIXELS = 96;
const HEADINGS = 8;

/** Triangles `from`..`to` that show most from the direction `towards`; side -1 looks at back faces, like the shadow pass. */
function strongest(p, corner, from, to, towards, side, most) {
  let size = 0;
  for (let i = 0; i < p.count; i++) size = Math.max(size, Math.hypot(p.getX(i), p.getY(i), p.getZ(i)));
  const unit = PIXELS / 2 / size;
  const area = new Float32Array(to);
  const depth = new Float32Array(PIXELS * PIXELS);
  const owner = new Int16Array(PIXELS * PIXELS);
  const flat = Math.hypot(towards[0], towards[2]);
  const len = Math.hypot(flat, towards[1]);
  const [cy, sy] = [flat / len, towards[1] / len];
  const px = new Float32Array(p.count);
  const py = new Float32Array(p.count);
  const pz = new Float32Array(p.count);
  for (let h = 0; h < HEADINGS; h++) {
    const c = Math.cos((h * Math.PI * 2) / HEADINGS);
    const s = Math.sin((h * Math.PI * 2) / HEADINGS);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) * c - p.getZ(i) * s;
      const z = p.getX(i) * s + p.getZ(i) * c;
      px[i] = PIXELS / 2 + x * unit;
      py[i] = PIXELS / 2 + (z * sy - p.getY(i) * cy) * unit;
      pz[i] = z * cy + p.getY(i) * sy;
    }
    depth.fill(-1e9);
    owner.fill(-1);
    for (let t = from; t < to; t++) {
      const [a, b, d] = [corner(t * 3), corner(t * 3 + 1), corner(t * 3 + 2)];
      const double = (px[b] - px[a]) * (py[d] - py[a]) - (px[d] - px[a]) * (py[b] - py[a]);
      if (double * side > -0.01) continue; // turned away
      const x1 = Math.min(PIXELS - 1, Math.floor(Math.max(px[a], px[b], px[d])));
      const y1 = Math.min(PIXELS - 1, Math.floor(Math.max(py[a], py[b], py[d])));
      for (let y = Math.max(0, Math.ceil(Math.min(py[a], py[b], py[d]))); y <= y1; y++) {
        for (let x = Math.max(0, Math.ceil(Math.min(px[a], px[b], px[d]))); x <= x1; x++) {
          const u = ((x - px[a]) * (py[d] - py[a]) - (px[d] - px[a]) * (y - py[a])) / double;
          const v = ((px[b] - px[a]) * (y - py[a]) - (x - px[a]) * (py[b] - py[a])) / double;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const z = pz[a] + (pz[b] - pz[a]) * u + (pz[d] - pz[a]) * v;
          const k = y * PIXELS + x;
          if (z <= depth[k]) continue;
          depth[k] = z;
          owner[k] = t;
        }
      }
    }
    for (let k = 0; k < owner.length; k++) if (owner[k] >= 0) area[owner[k]]++;
  }
  return Array.from({ length: to }, (_, t) => t).filter(t => area[t] > 0).sort((a, b) => area[b] - area[a]).slice(0, most).sort((a, b) => a - b);
}
