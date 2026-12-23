// The landscape of one stage: ground, water, cliffs, walls, plants, landmarks. Built once from the
// sim's colliders (layout.js) and the stage's plan (plans/), then only culled and animated.

import { SECRETS } from '../sim/secrets.js';
import * as THREE from 'three';
import { MESA_Y, WATER_Y } from '../config.js';
import { hasModel } from '../library.js';
import { setLight } from '../shade.js';
import { createRng } from '../sim/rng.js';
import { Baker, rgb } from './bake.js';
import { buildBridge } from './bridges.js';
import { buildCliffs } from './cliffs.js';
import { Flora } from './flora.js';
import { buildGround, createGroundMaterial } from './ground.js';
import { kerbs } from './groundworks.js';
import { createLayout } from './layout.js';
import { paintControl, paintShore } from './maps.js';
import { buildLowWall, buildQuay, buildRampart } from './masonry.js';
import { Paint } from './paint.js';
import { PLANS } from './plans/index.js';
import { createScatter } from './scatter.js';
import { createSceneryMaterial } from './scenery.js';
import { Water } from './water.js';

const RAD = Math.PI / 180;

export function buildStage(scene, stage, stageIndex) {
  const plan = PLANS[stageIndex];
  const rng = createRng(stage.id * 7919);
  const layout = createLayout(stage, plan);
  const control = paintControl(layout, plan.ground);
  const shore = layout.wet.length ? paintShore(layout, plan.shore.wobble ?? 0) : null;

  setLight(plan.light);
  const before = scene.background;
  scene.background = new THREE.Color(plan.backdrop); // also fills hairline gaps between ground patches
  const group = new THREE.Group();
  scene.add(group);

  const groundMaterial = createGroundMaterial(plan, control, shore);
  // One each: a material shared by plain and instanced meshes is resolved anew twice per frame.
  const solidMaterial = createSceneryMaterial();
  const plantMaterial = createSceneryMaterial();
  const ground = buildGround(group, layout, plan, shore, groundMaterial);
  const water = shore && new Water(group, layout, plan, shore);
  const bake = new Baker();
  const flora = new Flora(group, plantMaterial);
  const paint = new Paint();
  const scatter = createScatter({ stage, secrets: SECRETS[stageIndex], plan, layout, control, shore, bake, flora, paint, rng });
  furnish({ stage, plan, layout, control, shore, bake, flora, paint, scatter, rng });
  const solids = bake.build(group, solidMaterial);
  flora.build();
  paint.build(group, plan.sign);

  const layers = [ground, solids, flora, paint];
  if (water) layers.push(water);
  const paved = plan.ground.kinds?.paving ?? 'road';
  const base = plan.ground.kinds?.base ?? 'sand';
  return {
    group,
    triangles: ground.triangles + solids.triangles,
    update(view) {
      for (let i = 0; i < layers.length; i++) layers[i].cull(view);
    },
    /** What the ground is made of, for dust, splashes, tracks and craters. */
    groundAt(x, z) {
      if (layout.onBridge(x, z)) return 'bridge';
      if (layout.onWater(x, z)) return 'water';
      const at = control.at(x, z);
      if (at.paving > 0.5) return paved;
      if (at.grass > 0.5) return 'grass';
      return at.earth > 0.6 ? 'earth' : base;
    },
    heightAt: layout.heightAt,
    dispose() {
      scene.remove(group);
      scene.background = before;
      for (const l of layers) l.dispose();
      groundMaterial.dispose();
      solidMaterial.dispose();
      plantMaterial.dispose();
      control.texture.dispose();
      shore?.texture.dispose();
    },
  };
}

/** Puts everything that stands on the ground into the baker, the flora and the paint. */
function furnish(ctx) {
  const { plan, layout, shore, bake, paint, scatter, rng } = ctx;
  if (plan.cliffs) buildCliffs(bake, layout, plan.cliffs, rng);
  if (plan.rampart) buildRampart(bake, layout, plan.rampart, rng);
  if (plan.quay) buildQuay(bake, layout, plan.quay, rng);
  for (const r of layout.low) {
    const special = plan.fill?.(r); // the plan's own idea of what stands in this collider
    if (special) special(bake, r, rng);
    else buildLowWall(bake, r, plan.walls, rng);
  }
  for (const b of layout.planks) buildBridge(bake, b, plan.bridge, rng);
  if (plan.kerbs) kerbs(bake, layout, plan.ground.roads, plan.kerbs, rng);
  plan.build?.(ctx);
  for (const [name, x, z, angle = 0, options = {}] of plan.props) {
    if (!hasModel(name)) continue;
    const y = options.y ?? (layout.onMesa(x, z) ? MESA_Y : layout.onWater(x, z) ? WATER_Y : 0);
    const tint = options.tint ? rgb(options.tint) : null;
    bake.begin(x, z, options.cast ?? true).model(name, x, y, z, { ...options, tint, angle: angle * RAD });
  }
  for (const [name, x, z, size, options = {}] of plan.marks) paint.add(name, x, z, size, { ...options, angle: (options.angle ?? 0) * RAD });
  for (const [name, points, width, step, options] of plan.trails ?? []) paint.trail(name, points, width, step, options);
  if (plan.craters) scatter.craters(plan.craters);
  if (plan.forest) scatter.forest(plan.forest);
  if (plan.brink) scatter.brink(plan.brink);
  if (plan.talus) scatter.talus(plan.talus);
  if (plan.banks && shore) scatter.banks(plan.banks);
  scatter.ground(plan.small);
}
