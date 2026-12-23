// Axis-aligned rectangles on the ground: { x0, z0, x1, z1 }. The sim's walls are all of this kind.

export const rect = (x, z, w, h) => ({ x0: x, z0: z, x1: x + w, z1: z + h });
export const inside = (r, x, z, pad = 0) => x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad;
export const overlaps = (a, b, pad = 0) => a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.z0 < b.z1 + pad && a.z1 > b.z0 - pad;

/** Distance to the edge, negative inside. */
export function distance(r, x, z) {
  const dx = Math.max(r.x0 - x, x - r.x1);
  const dz = Math.max(r.z0 - z, z - r.z1);
  return dx > 0 && dz > 0 ? Math.sqrt(dx * dx + dz * dz) : Math.max(dx, dz);
}

export function anyInside(rects, x, z, pad = 0) {
  for (let i = 0; i < rects.length; i++) if (inside(rects[i], x, z, pad)) return true;
  return false;
}

const sorted = values => [...new Set(values)].sort((a, b) => a - b);

/**
 * Outline of a union of rectangles minus `cut`, as straight edges in walking order.
 * Returns loops: [{ x0, z0, x1, z1, nx, nz }], (nx, nz) pointing out of the union.
 */
export function outline(rects, cut = []) {
  const all = [...rects, ...cut];
  const xs = sorted(all.flatMap(r => [r.x0, r.x1]));
  const zs = sorted(all.flatMap(r => [r.z0, r.z1]));
  const cols = xs.length - 1;
  const rows = zs.length - 1;
  const solid = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = (xs[i] + xs[i + 1]) / 2;
      const z = (zs[j] + zs[j + 1]) / 2;
      solid.push(anyInside(rects, x, z) && !anyInside(cut, x, z));
    }
  }
  const at = (i, j) => i >= 0 && j >= 0 && i < cols && j < rows && solid[j * cols + i];
  // One directed edge per open side, solid on the left-hand side of the walk.
  const from = new Map();
  const key = (i, j) => j * (cols + 1) + i;
  const add = (i0, j0, i1, j1, nx, nz) => {
    const k = key(i0, j0);
    if (!from.has(k)) from.set(k, []);
    from.get(k).push({ i0, j0, i1, j1, nx, nz });
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      if (!at(i, j)) continue;
      if (!at(i, j - 1)) add(i, j, i + 1, j, 0, -1);
      if (!at(i + 1, j)) add(i + 1, j, i + 1, j + 1, 1, 0);
      if (!at(i, j + 1)) add(i + 1, j + 1, i, j + 1, 0, 1);
      if (!at(i - 1, j)) add(i, j + 1, i, j, -1, 0);
    }
  }
  const loops = [];
  for (const list of from.values()) {
    while (list.length) {
      const loop = [];
      let e = list.pop();
      while (e) {
        const last = loop.at(-1);
        if (last && last.nx === e.nx && last.nz === e.nz) {
          last.x1 = xs[e.i1];
          last.z1 = zs[e.j1];
        } else {
          loop.push({ x0: xs[e.i0], z0: zs[e.j0], x1: xs[e.i1], z1: zs[e.j1], nx: e.nx, nz: e.nz });
        }
        e = from.get(key(e.i1, e.j1))?.pop();
      }
      const [first, last] = [loop[0], loop.at(-1)];
      if (loop.length > 1 && first.nx === last.nx && first.nz === last.nz) {
        first.x0 = last.x0;
        first.z0 = last.z0;
        loop.pop();
      }
      loops.push(loop);
    }
  }
  return loops;
}
