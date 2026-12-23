// Deterministic Mulberry32 PRNG and pure 2D top-down geometry helpers (Node + Browser safe)

export function createRng(seed = 1) {
  let state = (seed >>> 0) || 1;
  return {
    next() {
      state = (state + 0x6D2B79F5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range(min, max) {
      return min + (max - min) * this.next();
    },
    int(min, maxInclusive) {
      return Math.floor(this.range(min, maxInclusive + 1));
    },
    pick(list) {
      return list[Math.floor(this.next() * list.length)];
    },
  };
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
// Not Math.hypot: it is several times slower, makes garbage, and its last digits differ between browsers
export const hyp = (x, y) => Math.sqrt(x * x + y * y);
export const dist = (x1, y1, x2, y2) => Math.sqrt((x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1));

export function angleDiff(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function moveAngleTowards(current, target, maxStep) {
  const d = angleDiff(current, target);
  if (Math.abs(d) <= maxStep) return target;
  return current + Math.sign(d) * maxStep;
}

export function pointInRect(px, py, rx, ry, rw, rh) {
  return px >= rx && px <= rx + rw && py >= ry && py <= ry + rh;
}

/** Resolve circle (x,y,r) overlapping an AABB rect, returning adjusted {x, y, hit}. */
export function resolveCircleRect(cx, cy, r, rx, ry, rw, rh) {
  const nx = clamp(cx, rx, rx + rw);
  const ny = clamp(cy, ry, ry + rh);
  const dx = cx - nx;
  const dy = cy - ny;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return { x: cx, y: cy, hit: false };

  if (d2 > 1e-6) {
    const d = Math.sqrt(d2);
    const push = r - d;
    return { x: cx + (dx / d) * push, y: cy + (dy / d) * push, hit: true };
  }
  // Center is inside rect: push out along nearest edge
  const left = cx - rx;
  const right = rx + rw - cx;
  const top = cy - ry;
  const bot = ry + rh - cy;
  const m = Math.min(left, right, top, bot);
  if (m === left) return { x: rx - r, y: cy, hit: true };
  if (m === right) return { x: rx + rw + r, y: cy, hit: true };
  if (m === top) return { x: cx, y: ry - r, hit: true };
  return { x: cx, y: ry + rh + r, hit: true };
}

/** Liang-Barsky segment-AABB intersection check (used for BLOCK_VISION line of sight). */
export function segIntersectsRect(x1, y1, x2, y2, rx, ry, rw, rh) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  for (let i = 0; i < 4; i++) {
    const p = i === 0 ? -dx : i === 1 ? dx : i === 2 ? -dy : dy;
    const q = i === 0 ? x1 - rx : i === 1 ? rx + rw - x1 : i === 2 ? y1 - ry : ry + rh - y1;
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

export function circleHitsRect(cx, cy, r, rx, ry, rw, rh) {
  const dx = cx - clamp(cx, rx, rx + rw);
  const dy = cy - clamp(cy, ry, ry + rh);
  return dx * dx + dy * dy < r * r;
}

/** Pushes c = {x, y} (a circle of radius r) out of a rect in place; true when it was touching. */
export function pushOutOfRect(c, r, rx, ry, rw, rh) {
  const x = c.x;
  const y = c.y;
  if (x <= rx - r || x >= rx + rw + r || y <= ry - r || y >= ry + rh + r) return false;
  if (!circleHitsRect(x, y, r, rx, ry, rw, rh)) return false;
  const out = resolveCircleRect(c.x, c.y, r, rx, ry, rw, rh);
  c.x = out.x;
  c.y = out.y;
  return true;
}

/** Distance from a point to a segment. */
export function segDist(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? clamp(((px - x0) * dx + (py - y0) * dy) / len2, 0, 1) : 0;
  return hyp(px - x0 - dx * t, py - y0 - dy * t);
}

/** Point where a ray from inside a box {x0, y0, x1, y1} leaves it. */
export function rayToBox(x, y, angle, box) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const tx = c > 1e-6 ? (box.x1 - x) / c : c < -1e-6 ? (box.x0 - x) / c : Infinity;
  const ty = s > 1e-6 ? (box.y1 - y) / s : s < -1e-6 ? (box.y0 - y) / s : Infinity;
  const t = Math.max(0, Math.min(tx, ty));
  return { x: x + c * t, y: y + s * t, len: t };
}
