// What the garage has bolted onto the player's vehicle, seen on the vehicle. Every upgrade level adds
// a visible part (art/models/kits.py). In a fight the hull with its kits and rocket racks is one mesh
// and the gun with its kits another, so a full war machine takes as many draw calls as a bare jeep.
// The garage draws the pieces one by one, because there each new part drops in from above.

import * as THREE from 'three';
import { addModel, model } from '../library.js';

export const TOP_LEVEL = 5;

/** Where the rocket racks stand: forward, side, height; `plated` = height once the level 3 armour is on. */
const RACKS = {
  jeep: { x: -26.5, z: 16.5, y: 17.4, plated: 19.2 },
  humvee: { x: -17, z: 21.5, y: 20.4, plated: 21.6 },
  striker: { x: 1.5, z: 19.5, y: 7, plated: 7 },
  protector: { x: -10, z: 21, y: 17, plated: 18.4 },
  thor: { x: 0, z: 21, y: 17, plated: 17 },
};
const RACK_SCALE = 0.85;
const RACK_MOUTH = 10; // from the foot of a rack to the ends of its tubes
const rackOf = vehicle => RACKS[vehicle] ?? RACKS.jeep;
const rackHeight = (vehicle, hullLv) => (hullLv >= 3 ? rackOf(vehicle).plated : rackOf(vehicle).y);

/** Colour of the racks and gun shields, so the add-ons belong to the vehicle. */
const PAINT = { jeep: 0x8aa24e, humvee: 0xefe2ba, striker: 0xfbf5e6, protector: 0x5a8c61, thor: 0x455882 };
const PAINTED = 2 * 256; // the pivot rate art/models/kits.py gives to parts that take it

/** Tips of the two autocannons that come with gun level 4, measured from the gun ring like parts.tip(). */
export const SIDE_GUNS = { x: 29.6, y: 3.6, z: [11.2, -11.2] };

/**
 * Mouths of the exhausts that come with hull level 4: place on the hull and the way the flame leaves.
 * jet = they burn all the time while driving; cold = blue plasma.
 */
const both = list => list.flatMap(([x, y, z, vx, vy, vz]) => [[x, y, z, vx, vy, vz], [x, y, -z, vx, vy, -vz]]);
const EXHAUSTS = {
  jeep: { mouths: both([[4.4, 17.6, 25.2, -0.5, 0.76, 0.42], [-0.4, 17.6, 25.2, -0.5, 0.76, 0.42], [-5.2, 17.6, 25.2, -0.5, 0.76, 0.42], [-10, 17.6, 25.2, -0.5, 0.76, 0.42]]), size: 0.8 },
  humvee: { mouths: both([[-37, 38, 23, -0.25, 0.95, 0.15]]), size: 1.25 },
  striker: { mouths: both([[-41, 13.4, 6.6, -1, 0, 0]]), size: 1.15, jet: true },
  protector: { mouths: both([[-38.4, 41, 23.6, -0.2, 0.96, 0.12], [-39.4, 35, 15.4, -0.25, 0.95, 0.06]]), size: 1.1 },
  thor: { mouths: both([[-37.4, 9.4, 11.6, -1, 0, 0]]), size: 1, jet: true, cold: true },
};
export const EXHAUST_LEVEL = 4;
export const exhaustOf = vehicle => EXHAUSTS[vehicle] ?? EXHAUSTS.jeep;

/**
 * Every model the loadout is made of: { name, slot: 'hull' | 'rack' | 'gun', level, y }.
 * Hull pieces and racks stand at the vehicle's origin (racks y higher), gun pieces at the gun ring.
 */
export function piecesOf({ vehicle, mainGun, hullLv = 1, gunLv = 1, heavyLv = 1 }) {
  const list = [{ name: `${vehicle}.body`, slot: 'hull', level: 1, y: 0 }];
  for (let l = 2; l <= hullLv; l++) list.push({ name: `${vehicle}.kit${l}`, slot: 'hull', level: l, y: 0 });
  if (heavyLv > 1) list.push({ name: racks(vehicle, heavyLv), slot: 'rack', level: heavyLv, y: rackHeight(vehicle, hullLv) });
  list.push({ name: `gun.${mainGun}`, slot: 'gun', level: 1, y: 0 });
  for (let l = 2; l <= gunLv; l++) list.push({ name: gunKit(vehicle, l), slot: 'gun', level: l, y: 0 });
  return list;
}

/** Left and right rack in the vehicle's colour, one model. */
function racks(vehicle, level) {
  const name = `rack.${level}/${vehicle}`;
  const { x, z } = rackOf(vehicle);
  addModel(name, () => join([1, -1].map(side => ({ geometry: model(`rack.${level}`), paint: PAINT[vehicle], at: [x, 0, z * side], scale: RACK_SCALE, mirror: side < 0 }))));
  return name;
}

function gunKit(vehicle, level) {
  const name = `gunkit.${level}/${vehicle}`;
  addModel(name, () => join([{ geometry: model(`gunkit.${level}`), paint: PAINT[vehicle], at: [0, 0, 0] }]));
  return name;
}

/** Names of the two meshes a fight draws for this loadout: { hull, gun }; built the first time. */
export function rigOf(loadout) {
  const { vehicle, mainGun, hullLv = 1, gunLv = 1, heavyLv = 1 } = loadout;
  const pieces = piecesOf(loadout);
  const as = (name, list) => {
    if (list.length === 1) return list[0].name;
    addModel(name, () => join(list.map(p => ({ geometry: model(p.name), at: p.y ? [0, p.y, 0] : null }))));
    return name;
  };
  return {
    hull: as(`${vehicle}.body/${hullLv}/${heavyLv}`, pieces.filter(p => p.slot !== 'gun')),
    gun: as(`gun.${mainGun}/${gunLv}/${vehicle}`, pieces.filter(p => p.slot === 'gun')),
  };
}

/** The mouth of a rack on the hull: [forward, up, right]. index even = right side. */
export function rackMouth({ vehicle, hullLv }, index) {
  const { x, z } = rackOf(vehicle);
  return [x + RACK_MOUTH, rackHeight(vehicle, hullLv) + 5, index % 2 ? -z : z];
}

const NAMES = ['position', 'normal', 'aColor', 'aMat', 'aSmooth', 'aPivot'];

/** Several models as one. The index keeps the order the batches rely on: outline only, both, colour only. */
export function join(pieces) {
  const total = pieces.reduce((n, p) => n + p.geometry.getAttribute('position').count, 0);
  const out = new THREE.BufferGeometry();
  for (const name of NAMES) {
    const first = pieces[0].geometry.getAttribute(name);
    const array = new first.array.constructor(total * first.itemSize);
    let at = 0;
    for (const p of pieces) {
      const from = p.geometry.getAttribute(name);
      array.set(from.array, at);
      if (p.at) place(array, at, from.array.length, first.itemSize, name, p);
      if (p.paint && name === 'aColor') colour(array, at, first.itemSize, p);
      at += from.array.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(array, first.itemSize, first.normalized));
  }
  const count = pieces.reduce((n, p) => n + p.geometry.index.count, 0);
  const index = new (total > 65535 ? Uint32Array : Uint16Array)(count);
  const ink = p => Math.min(p.geometry.userData.inkCount ?? p.geometry.index.count, p.geometry.index.count);
  const skip = p => p.geometry.userData.skip ?? 0;
  let at = 0;
  for (const [from, to] of [[() => 0, skip], [skip, ink], [ink, p => p.geometry.index.count]]) {
    let base = 0;
    for (const p of pieces) {
      const src = p.geometry.index.array;
      for (let i = from(p); i < to(p); i += 3) {
        index[at++] = base + src[i];
        index[at++] = base + src[p.mirror ? i + 2 : i + 1]; // a mirrored triangle faces the other way round
        index[at++] = base + src[p.mirror ? i + 1 : i + 2];
      }
      base += p.geometry.getAttribute('position').count;
    }
  }
  out.setIndex(new THREE.BufferAttribute(index, 1));
  out.userData = { skip: pieces.reduce((n, p) => n + skip(p), 0), inkCount: pieces.reduce((n, p) => n + ink(p), 0) };
  out.computeBoundingSphere();
  return out;
}

/** Moves the copied vertices. Only for models without moving parts: their pivots stay as they are. */
function place(array, start, length, size, name, { at: [x, y, z], scale = 1, mirror = false }) {
  const flip = mirror ? -1 : 1;
  if (name === 'position') {
    for (let i = start; i < start + length; i += size) {
      array[i] = array[i] * scale + x;
      array[i + 1] = array[i + 1] * scale + y;
      array[i + 2] = array[i + 2] * scale * flip + z;
    }
  } else if (mirror && (name === 'normal' || name === 'aSmooth')) {
    for (let i = start; i < start + length; i += size) array[i + 2] = -array[i + 2];
  }
}

/** Colours the white parts that wait for the vehicle's paint. */
function colour(array, start, size, { geometry, paint }) {
  const tone = new THREE.Color(paint); // linear, like the vertex colours
  const pivot = geometry.getAttribute('aPivot');
  const part = geometry.getAttribute('aMat');
  for (let i = 0; i < pivot.count; i++) {
    if (pivot.array[i * pivot.itemSize + 3] !== PAINTED || part.array[i * part.itemSize] !== 0) continue;
    const o = start + i * size;
    array[o] *= tone.r;
    array[o + 1] *= tone.g;
    array[o + 2] *= tone.b;
  }
}
