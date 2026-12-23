// Static geometry of a whole stage, cut into strips across the map. A strip is one mesh whose
// index buffer is sorted by column, so the visible columns are one range: three strips and a range
// each instead of a dozen chunk meshes. What throws a shadow is listed a second time after the
// rest, and the shadow pass draws only that part.

import * as THREE from 'three';
import { NORTH, SIDE } from './layout.js';

const ROW = 860; // tall enough that a phone never sees more than four strips
const COLUMN = 160;
export const COLUMNS = Math.ceil((1920 + SIDE * 2) / COLUMN);

export const rowOf = z => Math.max(0, Math.floor((z + NORTH) / ROW));
export const columnOf = x => Math.max(0, Math.min(COLUMNS - 1, Math.floor((x + SIDE) / COLUMN)));
export const rowStart = row => row * ROW - NORTH;

/** How far geometry may reach out of its own cell, in world units. */
const REACH = { west: 90, east: 50, north: 70, south: 120 };

export class Rows {
  constructor(group, name) {
    this.group = group;
    this.name = name;
    this.list = [];
  }

  /** offsets = index start per column (COLUMNS + 1 values), castOffsets the same for the shadow copy. */
  add(geometry, material, row, offsets, castOffsets = null, renderOrder = 0) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = this.name;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.castShadow = !!castOffsets;
    mesh.renderOrder = renderOrder;
    const strip = { mesh, offsets, castOffsets, z0: rowStart(row), z1: rowStart(row + 1), start: 0, count: 0, castStart: 0, castCount: 0 };
    if (castOffsets) {
      mesh.onBeforeShadow = () => geometry.setDrawRange(strip.castStart, strip.castCount);
      mesh.onAfterShadow = () => geometry.setDrawRange(strip.start, strip.count);
    }
    this.list.push(strip);
    this.group.add(mesh);
    return mesh;
  }

  cull(view) {
    const c0 = columnOf(view.x0 - REACH.west);
    const c1 = columnOf(view.x1 + REACH.east) + 1;
    for (let i = 0; i < this.list.length; i++) {
      const s = this.list[i];
      const near = s.z1 > view.z0 - REACH.north && s.z0 < view.z1 + REACH.south;
      s.start = s.offsets[c0];
      s.count = near ? s.offsets[c1] - s.start : 0;
      if (s.castOffsets) {
        s.castStart = s.castOffsets[c0];
        s.castCount = s.castOffsets[c1] - s.castStart;
      }
      s.mesh.visible = s.count > 0;
      s.mesh.geometry.setDrawRange(s.start, s.count);
    }
  }

  get triangles() {
    return this.list.reduce((n, s) => n + s.offsets[COLUMNS] / 3, 0);
  }

  dispose() {
    for (const s of this.list) s.mesh.geometry.dispose();
  }
}
