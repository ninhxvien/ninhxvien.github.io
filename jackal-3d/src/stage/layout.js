// Reads the sim's colliders once and sorts them into what the picture is made of: tall blocks
// (mesas), low walls, water and bridges. Everything the stage draws asks this for "what is here".

import { DRIVE_OVER_Y, LOW_WALL_Y, MESA_Y, WATER_Y } from '../config.js';
import { anyInside, distance, rect } from './rects.js';

/** How far the drawn ground goes past the playable map. In boss fights a 9:22 phone sees 936 past the top. */
export const SIDE = 160;
export const NORTH = 960;
export const SOUTH = 656;
export const BORDER = 48; // colliders that touch this frame belong to the map edge
const THIN = 90; // narrower blockers must stay under the shots that fly over them

/** Joins rectangles that share a full side, so distances inside them ignore the seam. */
function join(rects) {
  const list = rects.map(r => ({ ...r }));
  for (let i = 0; i < list.length; i++) {
    for (let j = 0; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (i === j || a.z0 !== b.z0 || a.z1 !== b.z1 || a.x1 < b.x0 || b.x1 < a.x0) continue;
      list[i] = { x0: Math.min(a.x0, b.x0), z0: a.z0, x1: Math.max(a.x1, b.x1), z1: a.z1 };
      list.splice(j, 1);
      i = -1;
      break;
    }
  }
  return list;
}

export function createLayout(stage, plan) {
  const W = stage.width;
  const H = stage.height;
  const open = r => rect(
    r.x <= BORDER ? -SIDE : r.x,
    r.y <= BORDER ? -NORTH : r.y,
    (r.x + r.w >= W - BORDER ? W + SIDE : r.x + r.w) - (r.x <= BORDER ? -SIDE : r.x),
    (r.y + r.h >= H - BORDER ? H + SOUTH : r.y + r.h) - (r.y <= BORDER ? -NORTH : r.y),
  );
  const mesas = [];
  const blocks = []; // tall colliders the plan fills with its own objects (containers)
  const low = [];
  const water = stage.walls.filter(w => w.kind === 'water').map(open);
  const bridges = (plan.bridges ?? []).map(b => ({ ...rect(...b.at), kind: b.kind }));
  for (const w of stage.walls) {
    if (w.kind === 'water') continue;
    const south = w.y + w.h >= H && w.w >= W;
    if (south) {
      if (plan.south === 'water') water.push(rect(-SIDE, w.y + 10, W + SIDE * 2, H + SOUTH - w.y - 10));
      else low.push(rect(-SIDE, w.y + 4, W + SIDE * 2, w.h - 4));
    } else if (Math.min(w.w, w.h) < THIN && w.w < W && w.h < H) {
      low.push(rect(w.x, w.y, w.w, w.h));
    } else if (plan.blocks?.(w)) {
      blocks.push(rect(w.x, w.y, w.w, w.h));
    } else {
      mesas.push(open(w));
    }
  }
  // Natural water runs on under its plank bridges; masonry bridges are simply ground.
  const planks = bridges.filter(b => b.kind === 'planks');
  const wet = join([...water, ...planks]);
  const solids = [...mesas, ...blocks, ...low];
  return {
    W, H, mesas, blocks, low, water, bridges, planks, wet, solids,
    onWater: (x, z, pad = 0) => anyInside(wet, x, z, pad),
    onBridge: (x, z) => anyInside(bridges, x, z),
    onMesa: (x, z, pad = 0) => anyInside(mesas, x, z, pad) && !anyInside(water, x, z),
    /** Free ground the jeep can use, with `pad` units to the next collider. */
    isOpen: (x, z, pad = 0) => x > 36 && x < W - 36 && z > BORDER && z < H - BORDER && !anyInside(wet, x, z, pad) && !anyInside(solids, x, z, pad),
    toWater: (x, z) => wet.reduce((d, r) => Math.min(d, distance(r, x, z)), 1e4),
    toSolid: (x, z) => solids.reduce((d, r) => Math.min(d, distance(r, x, z)), 1e4),
    /** Tallest thing that may stand here without lying to the player. */
    ceiling: (x, z) => (x < 0 || x > W || z > H + 8 || anyInside(mesas, x, z) || anyInside(blocks, x, z) || anyInside(water, x, z) ? Infinity
      : anyInside(low, x, z) ? LOW_WALL_Y : DRIVE_OVER_Y),
    heightAt(x, z) {
      if (anyInside(bridges, x, z)) return 0;
      if (anyInside(water, x, z)) return WATER_Y;
      if (anyInside(mesas, x, z) || anyInside(blocks, x, z)) return MESA_Y;
      return anyInside(low, x, z) ? LOW_WALL_Y : 0;
    },
  };
}
