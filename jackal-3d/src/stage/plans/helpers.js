// Small tools for writing plans: many models in a row, and both sides of a symmetrical map.

/** Models along a line from [x0, z0] to [x1, z1], one every `step`; names are used in turn. */
export function line(names, [x0, z0], [x1, z1], step, angle = 0, options = {}) {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / step));
  const list = [].concat(names);
  return Array.from({ length: n }, (_, i) => {
    const t = (i + 0.5) / n;
    return [list[i % list.length], x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, angle, options];
  });
}

/** The same props on the other side of the map as well. */
export const mirrored = (props, width = 1920) => [...props, ...props.map(([name, x, z, angle = 0, ...rest]) => [name, width - x, z, 180 - angle, ...rest])];
