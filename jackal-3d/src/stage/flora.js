// Plants and other small things that repeat hundreds of times: one instanced mesh per model. The
// instances near the view are copied together again only when the view enters new cells.

import * as THREE from 'three';
import { hasModel, model } from '../library.js';
import { thinOut } from './facing.js';

const CELL = 100;
const SHADOW = [0.5, 0.42]; // how far a shadow reaches east and south per unit of height, see config SUN
const LEAN = 0.45; // how far a unit of height reaches up the screen, at the lower edge
/** Most triangles of a plant in the picture and in the shadow pass; forests are drawn by the hundred. */
const DETAIL = { jungletree: [165, 60], palm: [140, 60], deadtree: [110, 60], cactus: [90, 50], bush: [44, 0] };
const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const spot = new THREE.Vector3();
const size = new THREE.Vector3();

const cellOf = v => Math.floor((v + 1000) / CELL);

export class Flora {
  constructor(group, material) {
    this.group = group;
    this.material = material;
    this.waiting = new Map(); // model name -> placements
    this.sets = [];
  }

  /** cast = its shadow lands where the player can see it. */
  add(name, x, y, z, { angle = 0, scale = 1, tall = 1, tint = 1, cast = false } = {}) {
    if (!hasModel(name)) return;
    if (!this.waiting.has(name)) this.waiting.set(name, []);
    this.waiting.get(name).push({ x, y, z, angle, scale, tall, tint, cast });
  }

  build() {
    for (const [name, list] of this.waiting) {
      // Shadow throwers first in every cell list, so the shadow pass can draw a shorter count.
      const cells = new Map();
      for (const p of list) {
        const key = cellOf(p.z) * 64 + cellOf(p.x);
        if (!cells.has(key)) cells.set(key, { cast: [], plain: [] });
        const cell = cells.get(key);
        (p.cast ? cell.cast : cell.plain).push(p);
      }
      const matrices = new Float32Array(list.length * 16);
      const tints = new Float32Array(list.length * 3);
      const ranges = new Map(); // key -> [castStart, castEnd, plainStart, plainEnd]
      let n = 0;
      const write = p => {
        q.setFromEuler(euler.set(0, -p.angle, 0));
        m.compose(spot.set(p.x, p.y, p.z), q, size.set(p.scale, p.scale * p.tall, p.scale));
        m.toArray(matrices, n * 16);
        const warm = 1 + (p.tint - 1) * 0.4;
        tints.set([p.tint * warm, p.tint, p.tint / warm], n * 3);
        n++;
      };
      for (const [key, cell] of cells) {
        const range = [n, 0, 0, 0];
        cell.cast.forEach(write);
        range[1] = range[2] = n;
        cell.plain.forEach(write);
        range[3] = n;
        ranges.set(key, range);
      }
      const geometry = new THREE.BufferGeometry();
      for (const [key, attribute] of Object.entries(model(name).attributes)) geometry.setAttribute(key, attribute);
      const { index, seen, dark } = thinOut(model(name), ...(DETAIL[name.split('.')[0]] ?? [120, 60]));
      geometry.setIndex(new THREE.BufferAttribute(index, 1));
      geometry.setDrawRange(0, seen);
      const mesh = new THREE.InstancedMesh(geometry, this.material, list.length);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.name = name;
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      const set = { mesh, matrices, tints, ranges, reach: this.reach(name, list), window: [0, -1, 0, -1], all: 0, casting: 0 };
      mesh.castShadow = list.some(p => p.cast);
      mesh.onBeforeShadow = () => {
        mesh.count = set.casting;
        geometry.setDrawRange(seen, dark);
      };
      mesh.onAfterShadow = () => {
        mesh.count = set.all;
        geometry.setDrawRange(0, seen);
      };
      this.group.add(mesh);
      this.sets.push(set);
    }
    this.waiting.clear();
  }

  /** How far outside the view a plant of this kind can stand and still show, itself or its shadow. */
  reach(name, list) {
    const g = model(name);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    const scale = list.reduce((n, p) => Math.max(n, p.scale), 0);
    const wide = Math.max(-min.x, -min.z, max.x, max.z) * scale + 4;
    const top = list.reduce((n, p) => Math.max(n, p.y + max.y * p.scale * p.tall), 0);
    const thrown = list.some(p => p.cast) ? top : 0;
    return { west: wide + thrown * SHADOW[0], east: wide, north: wide + thrown * SHADOW[1], south: wide + top * LEAN };
  }

  cull(view) {
    for (const set of this.sets) {
      const { reach, window: w } = set;
      const x0 = cellOf(view.x0 - reach.west);
      const x1 = cellOf(view.x1 + reach.east);
      const z0 = cellOf(view.z0 - reach.north);
      const z1 = cellOf(view.z1 + reach.south);
      if (w[0] === x0 && w[1] === x1 && w[2] === z0 && w[3] === z1) continue;
      w[0] = x0;
      w[1] = x1;
      w[2] = z0;
      w[3] = z1;
      set.all = 0;
      this.copy(set, 0);
      set.casting = set.all;
      this.copy(set, 2);
      const { mesh } = set;
      mesh.count = set.all;
      mesh.visible = set.all > 0;
      if (!set.all) continue;
      for (const attr of [mesh.instanceMatrix, mesh.instanceColor]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, set.all * attr.itemSize);
        attr.needsUpdate = true;
      }
    }
  }

  /** Appends the instances of all cells in the window; part 0 = shadow throwers, 2 = the rest. */
  copy(set, part) {
    const [x0, x1, z0, z1] = set.window;
    for (let j = z0; j <= z1; j++) {
      for (let i = x0; i <= x1; i++) {
        const range = set.ranges.get(j * 64 + i);
        if (!range) continue;
        const from = range[part];
        const to = range[part + 1];
        if (from === to) continue;
        set.mesh.instanceMatrix.array.set(set.matrices.subarray(from * 16, to * 16), set.all * 16);
        set.mesh.instanceColor.array.set(set.tints.subarray(from * 3, to * 3), set.all * 3);
        set.all += to - from;
      }
    }
  }

  dispose() {
    for (const { mesh } of this.sets) {
      mesh.dispose();
      mesh.geometry.dispose();
    }
  }
}
