// Low-poly geometry builder for scenery that is generated from stage data. Plain coloured
// primitives merged into one buffer, with a bottom-to-top gradient standing in for ambient
// occlusion. Units and props with a fixed shape are built in Blender instead (art/).

import * as THREE from 'three';
import { PART } from './materials.js';

const tmpColor = new THREE.Color();

export class Kit {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.smooth = [];
    this.col = [];
    this.mat = [];
    this.pivot = [];
    this.stack = [new THREE.Matrix4()];
    this.normalStack = [new THREE.Matrix3()];
  }

  get triangles() {
    return this.pos.length / 9;
  }

  /** Runs fn with everything it adds moved, turned (radians) and scaled. */
  at({ x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1, sx = s, sy = s, sz = s }, fn) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
      new THREE.Vector3(sx, sy, sz),
    );
    m.premultiply(this.stack.at(-1));
    this.stack.push(m);
    this.normalStack.push(new THREE.Matrix3().getNormalMatrix(m));
    fn(this);
    this.stack.pop();
    this.normalStack.pop();
    return this;
  }

  /** Adds convex faces (arrays of [x,y,z], counter-clockwise from outside). */
  faces(list, color, { part = PART.BODY, pivot = null, rate = 1, gloss = 0.12, metal = 0, glow = 0, ink = 1, grad = 0.3, center = null } = {}) {
    tmpColor.set(color);
    const m = this.stack.at(-1);
    const nm = this.normalStack.at(-1);
    let lo = Infinity;
    let hi = -Infinity;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    let n = 0;
    for (const f of list) {
      for (const p of f) {
        lo = Math.min(lo, p[1]);
        hi = Math.max(hi, p[1]);
        cx += p[0];
        cy += p[1];
        cz += p[2];
        n++;
      }
    }
    const mid = center ?? [cx / n, cy / n, cz / n];
    const v = new THREE.Vector3();
    v.set(...(pivot ?? [0, 0, 0])).applyMatrix4(m);
    const hinge = [v.x * 64, v.y * 64, v.z * 64, rate * 256];
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const normal = new THREE.Vector3();
    for (const f of list) {
      a.set(f[1][0] - f[0][0], f[1][1] - f[0][1], f[1][2] - f[0][2]);
      b.set(f[2][0] - f[0][0], f[2][1] - f[0][1], f[2][2] - f[0][2]);
      normal.crossVectors(a, b).applyMatrix3(nm).normalize();
      for (let i = 1; i < f.length - 1; i++) {
        for (const p of [f[0], f[i], f[i + 1]]) {
          v.set(p[0], p[1], p[2]).applyMatrix4(m);
          this.pos.push(v.x, v.y, v.z);
          this.nor.push(normal.x, normal.y, normal.z);
          v.set(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]).applyMatrix3(nm).normalize();
          this.smooth.push(v.x, v.y, v.z, ink);
          const open = 1 - grad * (1 - (hi > lo ? (p[1] - lo) / (hi - lo) : 1));
          this.col.push(tmpColor.r, tmpColor.g, tmpColor.b, open);
          this.mat.push(part / 255, gloss, metal, glow);
          this.pivot.push(...hinge);
        }
      }
    }
    return this;
  }

  /** Box standing on y, w along x, h up, d along z. tx/tz taper the top, shift leans it. */
  box(w, h, d, color, { x = 0, y = 0, z = 0, tx = 1, tz = 1, shift = 0, bottom = false, ...opt } = {}) {
    const X = w / 2;
    const Z = d / 2;
    const y1 = y + h;
    const p = (sx, sy, sz) => [
      x + sx * X * (sy ? tx : 1) + (sy ? shift : 0),
      sy ? y1 : y,
      z + sz * Z * (sy ? tz : 1),
    ];
    const list = [
      [p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1)],
      [p(-1, 0, 1), p(1, 0, 1), p(1, 1, 1), p(-1, 1, 1)],
      [p(1, 0, -1), p(-1, 0, -1), p(-1, 1, -1), p(1, 1, -1)],
      [p(1, 0, 1), p(1, 0, -1), p(1, 1, -1), p(1, 1, 1)],
      [p(-1, 0, -1), p(-1, 0, 1), p(-1, 1, 1), p(-1, 1, -1)],
    ];
    if (bottom) list.push([p(-1, 0, -1), p(1, 0, -1), p(1, 0, 1), p(-1, 0, 1)]);
    return this.faces(list, color, opt);
  }

  /** Cylinder or cone along axis 'x' | 'y' | 'z', starting at (x,y,z). */
  tube(r0, r1, len, sides, color, { x = 0, y = 0, z = 0, axis = 'y', cap0 = false, cap1 = true, turn = 0, ...opt } = {}) {
    const ring = (r, t) => Array.from({ length: sides }, (_, i) => {
      const a = turn + (i / sides) * Math.PI * 2;
      const c = Math.cos(a) * r;
      const s = Math.sin(a) * r;
      if (axis === 'x') return [x + t, y + c, z + s];
      if (axis === 'z') return [x - s, y + c, z + t];
      return [x + s, y + t, z + c];
    });
    const a = ring(r0, 0);
    const b = ring(Math.max(r1, 1e-3), len);
    const list = [];
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      list.push([a[i], a[j], b[j], b[i]]);
    }
    if (cap1) list.push(b);
    if (cap0) list.push([...a].reverse());
    return this.faces(list, color, opt);
  }

  /** Upper part of a sphere standing on y. rings=2 is enough at this size on screen. */
  dome(r, h, sides, rings, color, { x = 0, y = 0, z = 0, turn = 0, ...opt } = {}) {
    const list = [];
    const at = (i, j) => {
      const u = turn + (i / sides) * Math.PI * 2;
      const v = (j / rings) * Math.PI * 0.5;
      return [x + Math.sin(u) * Math.cos(v) * r, y + Math.sin(v) * h, z + Math.cos(u) * Math.cos(v) * r];
    };
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < sides; i++) {
        list.push(j === rings - 1
          ? [at(i, j), at(i + 1, j), at(i, rings)]
          : [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]);
      }
    }
    return this.faces(list, color, { center: [x, y, z], ...opt });
  }

  /** Same vertex layout as the Blender models, see materials.js. */
  build() {
    const g = new THREE.BufferGeometry();
    const pack = (src, scale, Type) => Type.from(src, v => Math.round(Math.max(-1, Math.min(1, v)) * scale));
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(pack(this.nor, 32767, Int16Array), 3, true));
    g.setAttribute('aSmooth', new THREE.BufferAttribute(pack(this.smooth, 127, Int8Array), 4, true));
    g.setAttribute('aColor', new THREE.BufferAttribute(pack(this.col, 65535, Uint16Array), 4, true));
    g.setAttribute('aMat', new THREE.BufferAttribute(pack(this.mat, 255, Uint8Array), 4, true));
    g.setAttribute('aPivot', new THREE.BufferAttribute(Int16Array.from(this.pivot, Math.round), 4, false));
    g.computeBoundingSphere();
    return g;
  }
}
