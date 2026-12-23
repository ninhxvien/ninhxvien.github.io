// One instanced batch per model, made on first use, plus where each model's muzzles are.

import * as THREE from 'three';
import { OPTIONS, ORDER } from '../config.js';
import { Kit } from '../kit.js';
import { hasModel, model } from '../library.js';
import { Batch, createLitMaterial, createOutlineMaterial, STAMP } from '../materials.js';

const CAPS = {
  rifle: 40, shotgun: 32, bomb: 32, shieldman: 32, bazooka: 32, prisoner: 40, coin: 96, gem: 32, crate: 40, fence: 32, barrel: 32,
  casing: 96, 'debris.plate': 40, 'debris.wheel': 24,
};

/** Lie flat or spin in the air: their shadow is not worth drawing them once more. */
const NO_SHADOW = new Set(['hatch', 'coin', 'gem', 'casing']);

const shared = { lit: null, ink: null, hero: null, heroInk: null };

/** Every batch in the game shares these materials, so they compile once. */
export function unitMaterials() {
  if (!shared.lit) {
    shared.lit = createLitMaterial();
    shared.hero = createLitMaterial(STAMP);
    if (OPTIONS.outline) {
      shared.ink = createOutlineMaterial();
      shared.heroInk = createOutlineMaterial({ width: 1.25, ...STAMP });
    }
  }
  return shared;
}

function placeholder(name) {
  console.info(`no model "${name}" yet`);
  return new Kit().box(20, 16, 14, 0xff00ff).build();
}

/** Barrel tips, read from the geometry: the vertices that reach furthest forward. */
function findTips(geometry) {
  const p = geometry.getAttribute('position');
  let far = -Infinity;
  for (let i = 0; i < p.count; i++) far = Math.max(far, p.getX(i));
  let y = 0;
  let n = 0;
  let left = Infinity;
  let right = -Infinity;
  for (let i = 0; i < p.count; i++) {
    if (p.getX(i) < far - 1.5) continue;
    y += p.getY(i);
    left = Math.min(left, p.getZ(i));
    right = Math.max(right, p.getZ(i));
    n++;
  }
  const mid = (left + right) / 2;
  const half = (right - left) / 2;
  const spread = half > 3.4 ? half * 0.72 : 0;
  return { x: far, y: y / n, z: spread ? [mid - spread, mid + spread] : [mid] };
}

export class Parts {
  constructor(scene) {
    this.scene = scene;
    this.list = [];
    this.map = new Map();
    this.tips = new Map();
  }

  /** isHero = part of the player's vehicle: smoke never covers it. */
  get(name, isHero = false) {
    const key = isHero ? `${name}*` : name;
    let b = this.map.get(key);
    if (!b) {
      const { lit, ink, hero, heroInk } = unitMaterials();
      const geometry = hasModel(name) ? model(name) : placeholder(name);
      b = new Batch(this.scene, geometry, isHero ? hero : lit, {
        cap: isHero ? 8 : CAPS[name] ?? 20, outline: isHero ? heroInk : ink, order: isHero ? ORDER.HERO : ORDER.UNITS, shadow: !NO_SHADOW.has(name),
      });
      this.map.set(key, b);
      this.list.push(b);
    }
    return b;
  }

  tip(name) {
    if (!this.tips.has(name)) this.tips.set(name, hasModel(name) ? findTips(model(name)) : { x: 24, y: 18, z: [0] });
    return this.tips.get(name);
  }

  begin() {
    for (const b of this.list) b.begin();
  }

  end() {
    for (const b of this.list) b.end();
  }
}

export const UP = new THREE.Vector3(0, 1, 0);
