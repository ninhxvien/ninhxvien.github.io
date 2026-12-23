// Where a point bolted to a tilted, rolled body ends up. Same rotation order as Batch.add() in materials.js.

const at = { x: 0, y: 0, z: 0 };

/** (lx, ly, lz) = forward, up, right in the body's own space. The result is reused by the next call. */
export function attach(x, y, z, a, tilt, roll, lx, ly, lz) {
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const ux = -ca * st;
  const uz = -sa * st;
  at.x = x + ca * ct * lx + (ux * cr - sa * sr) * ly - (sa * cr + ux * sr) * lz;
  at.y = y + st * lx + ct * cr * ly - ct * sr * lz;
  at.z = z + sa * ct * lx + (uz * cr + ca * sr) * ly + (ca * cr - uz * sr) * lz;
  return at;
}
