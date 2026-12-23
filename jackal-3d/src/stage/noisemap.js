// CPU access to the noise texture the shaders use, so maps can be painted with it at load time.

export const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Returns (u, v) => 0..1, bilinear and wrapping like the GPU. One tile per unit of u and v. */
export function sampler(texture, channel) {
  const { data, width: n } = texture.image;
  const mask = n - 1; // the noise texture is a power of two
  return (u, v) => {
    const x = u * n - 0.5;
    const y = v * n - 0.5;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const r0 = (y0 & mask) * n;
    const r1 = ((y0 + 1) & mask) * n;
    const c0 = x0 & mask;
    const c1 = (x0 + 1) & mask;
    const a = data[(r0 + c0) * 4 + channel];
    const b = data[(r0 + c1) * 4 + channel];
    const c = data[(r1 + c0) * 4 + channel];
    const d = data[(r1 + c1) * 4 + channel];
    return (a + (b - a) * fx + (c + (d - c) * fx - a - (b - a) * fx) * fy) / 255;
  };
}
