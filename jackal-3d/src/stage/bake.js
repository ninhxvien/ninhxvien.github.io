// Collects everything on a stage that never moves (walls, cliffs, wrecks, tents, pebbles) into the
// strips of rows.js. One compact vertex format, 20 bytes: position in 1/24 unit from the strip's
// origin + sway, normal, colour + ambient occlusion, part / gloss / metal / glow.

import * as THREE from 'three';
import { model } from '../library.js';
import { PART } from '../materials.js';
import { facesAwayFromSun, facesCamera } from './facing.js';
import { columnOf, COLUMNS, Rows, rowOf, rowStart } from './rows.js';

const STEP = 1 / 24;
const SWAY_STEP = 1 / 32;
const CENTER = 960;
const SEEN = 1;
const CASTS = 2;

const cache = new Map();
/** Hex colour to linear [r, g, b]. */
export function rgb(hex) {
  let c = cache.get(hex);
  if (!c) {
    const { r, g, b } = new THREE.Color(hex);
    cache.set(hex, c = [r, g, b]);
  }
  return c;
}
export const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
export const blend = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const byte = v => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

export class Baker {
  constructor() {
    this.size = 1 << 16;
    this.place = new Int16Array(this.size * 4);
    this.normal = new Int8Array(this.size * 4);
    this.color = new Uint8Array(this.size * 4);
    this.mat = new Uint8Array(this.size * 4);
    this.index = new Uint32Array(this.size * 3);
    this.role = new Uint8Array(this.size); // per triangle: SEEN, CASTS
    this.vertices = 0;
    this.indices = 0;
    this.pieces = [];
    this.piece = null;
    this.setFinish();
  }

  grow() {
    this.size *= 2;
    for (const [name, Type, n] of [['place', Int16Array, 4], ['normal', Int8Array, 4], ['color', Uint8Array, 4], ['mat', Uint8Array, 4], ['index', Uint32Array, 3], ['role', Uint8Array, 1]]) {
      const bigger = new Type(this.size * n);
      bigger.set(this[name]);
      this[name] = bigger;
    }
  }

  /** Everything added until the next begin() lives in the cell around (x, z) and is culled with it. */
  begin(x, z, cast = true) {
    const row = rowOf(z);
    this.piece = { row, column: columnOf(x), cast, i0: this.indices, i1: 0 };
    this.originZ = rowStart(row);
    this.pieces.push(this.piece);
    return this;
  }

  /** Surface of the hand-made geometry that follows. */
  setFinish({ gloss = 0.1, metal = 0, glow = 0, part = PART.BODY } = {}) {
    this.finish = [part, byte(gloss), byte(metal), byte(glow)];
    return this;
  }

  vertex(x, y, z, nx, ny, nz, c, ao, sway = 0) {
    if (this.vertices >= this.size) this.grow();
    const i = this.vertices * 4;
    const p = this.place;
    p[i] = Math.round((x - CENTER) / STEP);
    p[i + 1] = Math.round(y / STEP);
    p[i + 2] = Math.round((z - this.originZ) / STEP);
    p[i + 3] = Math.min(32767, Math.round(sway / SWAY_STEP));
    const n = this.normal;
    n[i] = Math.round(nx * 127);
    n[i + 1] = Math.round(ny * 127);
    n[i + 2] = Math.round(nz * 127);
    const k = this.color;
    k[i] = byte(Math.sqrt(c[0]));
    k[i + 1] = byte(Math.sqrt(c[1]));
    k[i + 2] = byte(Math.sqrt(c[2]));
    k[i + 3] = byte(ao);
    const [part, gloss, metal, glow] = this.finish;
    const m = this.mat;
    m[i] = part;
    m[i + 1] = gloss;
    m[i + 2] = metal;
    m[i + 3] = glow;
    return this.vertices++;
  }

  corner(a, b, c) {
    if (this.indices + 3 > this.size * 3) this.grow();
    this.role[this.indices / 3] = SEEN | CASTS;
    this.index[this.indices++] = a;
    this.index[this.indices++] = b;
    this.index[this.indices++] = c;
  }

  /** Flat face through 3 or 4 points [x, y, z], counter-clockwise from outside. ao per point, or one for all. */
  face(points, color, ao = 1, flip = false) {
    const [a, b, c] = points;
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const k = (flip ? -1 : 1) / (Math.hypot(nx, ny, nz) || 1);
    nx *= k;
    ny *= k;
    nz *= k;
    const first = this.vertices;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      this.vertex(p[0], p[1], p[2], nx, ny, nz, color, ao.length ? ao[i] : ao);
    }
    for (let i = 2; i < points.length; i++) {
      if (flip) this.corner(first, first + i, first + i - 1);
      else this.corner(first, first + i - 1, first + i);
    }
    return this;
  }

  /**
   * Box standing on y, turned by `angle` (radians, x towards z), top scaled by taper. Its base is
   * darker than its top. The face that looks north is left out: the camera never sees it.
   */
  box(x, y, z, w, h, d, color, { angle = 0, taper = 1, tilt = 0, base = 0.6, top = color, north = false } = {}) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const at = (sx, up, sz) => {
      const k = up ? taper : 1;
      const lx = sx * w * 0.5 * k;
      const lz = sz * d * 0.5 * k;
      return [x + lx * c - lz * s, y + (up ? h : 0) + lx * tilt, z + lx * s + lz * c];
    };
    const t = [at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), at(-1, 1, -1)];
    const b = [at(-1, 0, 1), at(1, 0, 1), at(1, 0, -1), at(-1, 0, -1)];
    const ao = [base, base, 1, 1];
    this.face(t, top);
    const side = (i, j, ox, oz) => {
      if (north || ox * s + oz * c > -0.5) this.face([b[i], b[j], t[j], t[i]], color, ao);
    };
    side(0, 1, 0, 1);
    side(1, 2, 1, 0);
    side(2, 3, 0, -1);
    side(3, 0, -1, 0);
    return this;
  }

  /** Loose stone: a lopsided lump of five sides. For the hundreds that are too small to deserve a model. */
  stone(x, z, size, color, rng) {
    const turn = rng.next() * 7;
    const ring = (k, y, wide) => Array.from({ length: 5 }, (_, i) => {
      const a = turn + (i + 0.25 * Math.sin(turn * 9 + i * 5)) * 1.2566;
      const r = size * wide * (0.82 + 0.3 * Math.sin(turn * 5 + i * 2.4));
      return [x + Math.cos(a) * r + k, y, z + Math.sin(a) * r * 0.85];
    });
    const lean = size * rng.range(-0.18, 0.18);
    const foot = ring(0, 0, 1);
    const top = ring(lean, size * rng.range(0.5, 0.8), 0.62);
    for (let i = 0; i < 5; i++) {
      const j = (i + 1) % 5;
      this.face([foot[j], foot[i], top[i], top[j]], shade(color, 0.86), [0.5, 0.5, 1, 1]);
    }
    return this.face([top[4], top[3], top[2], top[1], top[0]], shade(color, 1.1));
  }

  /** Copies a model. angle is a heading like the units' (x towards z). size stretches [x, y, z]. */
  model(name, x, y, z, { angle = 0, scale = 1, size = null, tint = null, sink = 0, tilt = 0 } = {}) {
    const g = typeof name === 'string' ? model(name) : name;
    const pos = g.getAttribute('position').array;
    const count = g.getAttribute('position').count;
    const nor = g.getAttribute('normal');
    const col = g.getAttribute('aColor');
    const mat = g.getAttribute('aMat');
    const pivot = g.getAttribute('aPivot');
    const ns = nor.itemSize;
    const nk = nor.array instanceof Int8Array ? 1 / 127 : 1 / 32767;
    const [sx, sy, sz] = size ?? [scale, scale, scale];
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const [r, gr, b] = tint ?? [1, 1, 1];
    const first = this.vertices;
    while (first + count > this.size || this.indices + g.index.count > this.size * 3) this.grow();
    const { place, normal, color, mat: finish } = this;
    for (let i = 0; i < count; i++) {
      const o = (first + i) * 4;
      const px = pos[i * 3] * sx;
      const py = pos[i * 3 + 1] * sy;
      const pz = pos[i * 3 + 2] * sz;
      place[o] = Math.round((x + px * c - pz * s - CENTER) / STEP);
      place[o + 1] = Math.round((y - sink + py + px * tilt) / STEP);
      place[o + 2] = Math.round((z + px * s + pz * c - this.originZ) / STEP);
      const part = Math.round(mat.array[i * 4]);
      const sway = part === PART.SWAY ? Math.max(0, pos[i * 3 + 1] - pivot.array[i * 4 + 1] / 64) * 0.05 * (pivot.array[i * 4 + 3] / 256) * scale : 0;
      place[o + 3] = Math.min(32767, Math.round(sway / SWAY_STEP));
      // Stretching a model bends its normals the other way.
      let nx = (nor.array[i * ns] * nk) / sx;
      const ny0 = (nor.array[i * ns + 1] * nk) / sy;
      let nz = (nor.array[i * ns + 2] * nk) / sz;
      const len = Math.sqrt(nx * nx + ny0 * ny0 + nz * nz) || 1;
      nx /= len;
      nz /= len;
      normal[o] = Math.round((nx * c - nz * s) * 127);
      normal[o + 1] = Math.round((ny0 / len) * 127);
      normal[o + 2] = Math.round((nx * s + nz * c) * 127);
      color[o] = byte(Math.sqrt((col.array[i * 4] / 65535) * r));
      color[o + 1] = byte(Math.sqrt((col.array[i * 4 + 1] / 65535) * gr));
      color[o + 2] = byte(Math.sqrt((col.array[i * 4 + 2] / 65535) * b));
      color[o + 3] = col.array[i * 4 + 3] >> 8;
      finish[o] = part;
      finish[o + 1] = mat.array[i * 4 + 1];
      finish[o + 2] = mat.array[i * 4 + 2];
      finish[o + 3] = mat.array[i * 4 + 3];
    }
    this.vertices += count;
    // A forged model starts with a few triangles only its ink outline needs; that simpler hull is
    // what throws the shadow (see Batch in materials.js).
    const src = g.index.array;
    const { skip = 0, inkCount = 0 } = g.userData;
    for (let i = 0; i < src.length; i++) this.index[this.indices + i] = first + src[i];
    for (let i = 0; i < src.length; i += 3) {
      this.role[(this.indices + i) / 3] = (i >= skip ? SEEN : 0) | ((inkCount ? i < inkCount : true) ? CASTS : 0);
    }
    this.indices += src.length;
    return this;
  }

  /** Sorts the pieces into strips and keeps only what the camera or the shadow can show. The baker is empty afterwards. */
  build(group, material) {
    for (let i = 0; i < this.pieces.length; i++) this.pieces[i].i1 = this.pieces[i + 1]?.i0 ?? this.indices;
    const strips = new Map();
    for (const p of this.pieces) {
      if (p.i1 === p.i0) continue;
      if (!strips.has(p.row)) strips.set(p.row, []);
      strips.get(p.row).push(p);
    }
    const rows = new Rows(group, 'solids');
    const { place, index } = this;
    const words = [this.normal, this.color, this.mat].map(a => new Uint32Array(a.buffer));
    const renamed = new Int32Array(this.vertices).fill(-1); // vertex here -> vertex in its strip
    const source = new Uint32Array(this.vertices); // the other way round
    const seen = new Uint32Array(this.indices);
    const dark = new Uint32Array(this.indices);
    for (const [row, list] of [...strips].sort((a, b) => a[0] - b[0])) {
      list.sort((a, b) => a.column - b.column);
      const offsets = new Array(COLUMNS + 1).fill(0);
      const castOffsets = new Array(COLUMNS + 1).fill(0);
      let vertices = 0;
      let nSeen = 0;
      let nDark = 0;
      let column = 0;
      const take = old => {
        if (renamed[old] < 0) {
          renamed[old] = vertices;
          source[vertices++] = old;
        }
        return renamed[old];
      };
      for (const p of list) {
        while (column < p.column) {
          offsets[++column] = nSeen;
          castOffsets[column] = nDark;
        }
        for (let k = p.i0; k < p.i1; k += 3) {
          const a = index[k] * 4;
          const b = index[k + 1] * 4;
          const c = index[k + 2] * 4;
          const ux = place[b] - place[a];
          const uy = place[b + 1] - place[a + 1];
          const uz = place[b + 2] - place[a + 2];
          const vx = place[c] - place[a];
          const vy = place[c + 1] - place[a + 1];
          const vz = place[c + 2] - place[a + 2];
          const nx = uy * vz - uz * vy;
          const ny = uz * vx - ux * vz;
          const nz = ux * vy - uy * vx;
          const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
          if (!len) continue;
          const role = this.role[k / 3];
          if (role & SEEN && facesCamera(nx, ny, nz, len)) for (let i = 0; i < 3; i++) seen[nSeen++] = take(index[k + i]);
          if (p.cast && role & CASTS && facesAwayFromSun(nx, ny, nz, len)) for (let i = 0; i < 3; i++) dark[nDark++] = take(index[k + i]);
        }
      }
      while (column < COLUMNS) {
        offsets[++column] = nSeen;
        castOffsets[column] = nDark;
      }
      const at = new Int16Array(vertices * 4);
      const [normal, color, mat] = words.map(from => {
        const to = new Uint32Array(vertices);
        for (let i = 0; i < vertices; i++) to[i] = from[source[i]];
        return to.buffer;
      });
      for (let i = 0; i < vertices; i++) for (let k = 0; k < 4; k++) at[i * 4 + k] = place[source[i] * 4 + k];
      const order = new (vertices > 65535 ? Uint32Array : Uint16Array)(nSeen + nDark);
      order.set(seen.subarray(0, nSeen));
      order.set(dark.subarray(0, nDark), nSeen);

      const g = new THREE.BufferGeometry();
      const placed = new THREE.InterleavedBuffer(at, 4);
      g.setAttribute('position', new THREE.InterleavedBufferAttribute(placed, 3, 0));
      g.setAttribute('aSway', new THREE.InterleavedBufferAttribute(placed, 1, 3));
      g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int8Array(normal), 4), 3, 0, true));
      g.setAttribute('aColor', new THREE.BufferAttribute(new Uint8Array(color), 4, true));
      g.setAttribute('aMat', new THREE.BufferAttribute(new Uint8Array(mat), 4, true));
      g.setIndex(new THREE.BufferAttribute(order, 1));
      const mesh = rows.add(g, material, row, offsets, nDark ? castOffsets.map(n => n + nSeen) : null);
      mesh.position.set(CENTER, 0, rowStart(row));
      mesh.scale.setScalar(STEP);
    }
    this.pieces = [];
    this.vertices = this.indices = 0;
    return rows;
  }
}
