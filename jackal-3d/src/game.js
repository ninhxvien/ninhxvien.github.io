// One stage being played: owns the 3D scene and keeps sim, models, effects, ground and camera in
// step. main.js decides which screen is up and how fast time runs.

import * as THREE from 'three';
import { Autopilot } from './app/autopilot.js';
import { CameraRig } from './camera.js';
import { OPTIONS } from './config.js';
import { Fx } from './fx/index.js';
import { LightPool, shared } from './shade.js';
import { STAGES } from './sim/levels.js';
import { World } from './sim/world.js';
import { buildStage } from './stage/index.js';
import { Units } from './units/index.js';

const SMALL = 36; // sim units: soldiers, crates and bushes are below it, vehicles and trees above
const NO_INPUT = Object.freeze({ moveX: 0, moveY: 0 });

export class Game {
  constructor({ renderer, feel, listeners = [] }) {
    this.renderer = renderer;
    this.feel = feel;
    this.listeners = listeners; // each gets hear(event, world, game)
    this.scene = new THREE.Scene();
    this.rig = new CameraRig();
    this.lights = new LightPool();
    this.sun = new THREE.DirectionalLight(0xffffff, 1); // only carries the shadow map, see shade.js
    this.sun.shadow.camera.up.set(0, 0, -1);
    this.sun.castShadow = OPTIONS.shadows;
    this.sun.shadow.mapSize.set(...(OPTIONS.touch ? [768, 1536] : [1280, 2560]));
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.8;
    this.scene.add(this.sun, this.sun.target);
    this.units = new Units(this.scene, { lights: this.lights });
    this.fx = new Fx(this.scene, { lights: this.lights, units: this.units, feel });
    this.units.fx = this.fx;
    this.units.sprites = this.fx.sprites;
    this.stage = null;
    this.stageIndex = -1;
    this.world = null;
    this.ticks = 0;
    this.lean = OPTIONS.lean;
    this.leaned = 0; // how many objects the scene had when shadows were last thinned out
  }

  /**
   * For phones that stay slow at the lowest resolution: small things stop casting shadows (they keep
   * the dark patch under them). Batches are made on first use, so it runs again when the scene grows.
   */
  thinShadows() {
    if (this.leaned === this.scene.children.length) return;
    this.leaned = this.scene.children.length;
    this.scene.traverse(o => {
      if (!o.isInstancedMesh || !o.castShadow) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      if (o.geometry.boundingSphere.radius < SMALL) o.castShadow = false;
    });
  }

  /** Builds the ground of a stage. Slow (a few hundred ms), so call it behind a loading screen. */
  load(stageIndex) {
    if (stageIndex === this.stageIndex) return;
    this.stage?.dispose();
    this.stage = buildStage(this.scene, STAGES[stageIndex], stageIndex);
    this.stageIndex = stageIndex;
    this.fx.setGround(this.stage);
    this.leaned = 0;
  }

  start({ stageIndex = this.stageIndex, loadout, hard = false, support = 0, seed = (Math.random() * 65536) | 0, god = false, auto = false } = {}) {
    this.load(stageIndex);
    this.world = new World({ stageIndex, seed, god, loadout, hard, support });
    this.pilot = auto ? new Autopilot(this.world) : null;
    this.ticks = 0;
    this.lights.clear();
    this.feel.reset();
    this.units.reset(this.world);
    this.fx.reset(this.world);
    this.rig.snap(this.world);
    return this.world;
  }

  /** One 60 Hz step. While the sim waits for a choice, only the view goes on (smoke, wrecks). */
  step(input) {
    const { world, units, fx, feel } = this;
    this.ticks++;
    units.before(world);
    fx.before(world);
    if (world.state === 'play') world.step(this.pilot ? this.pilot.sample() : input ?? NO_INPUT);
    for (const e of world.events) {
      fx.hear(e, world); // before units, so a muzzle flash uses the barrel that is about to kick
      units.hear(e, world);
      feel.hear(e, world);
      this.rig.hear(e, world);
      for (const l of this.listeners) l.hear(e, world, this);
    }
    world.events.length = 0;
    units.after(world);
    fx.after(world);
    this.rig.step(world);
    return world.state;
  }

  get time() {
    return this.ticks / 60;
  }

  draw(alpha) {
    const { world, rig } = this;
    const time = (this.ticks - 1 + alpha) / 60;
    shared.uTime.value = time;
    rig.update(alpha, this.feel.out);
    this.fx.begin(time);
    this.units.draw(world, rig.view, alpha, time);
    this.fx.draw(world, rig, alpha, time);
    this.stage.update(rig.view, time, world);
    this.lights.frame(time, rig.target);
    if (this.lean) this.thinShadows();
    this.fitShadow();
    this.renderer.render(this.scene, rig.camera);
  }

  /** Shadow box around the visible ground, moved in whole texels so edges do not crawl. */
  fitShadow() {
    const { sun } = this;
    if (!sun.castShadow) return;
    const d = shared.uSunDir.value;
    const X = axisX.set(d.y, -d.x, 0).normalize();
    const Y = axisY.crossVectors(d, X);
    const v = this.rig.view;
    let a0 = Infinity;
    let a1 = -Infinity;
    let b0 = Infinity;
    let b1 = -Infinity;
    for (const x of [v.x0 - 60, v.x1 + 40]) {
      for (const z of [v.z0 - 60, v.z1 + 60]) {
        const a = x * X.x + z * X.z;
        const b = x * Y.x + z * Y.z;
        a0 = Math.min(a0, a);
        a1 = Math.max(a1, a);
        b0 = Math.min(b0, b);
        b1 = Math.max(b1, b);
      }
    }
    const w = Math.ceil((a1 - a0) / 32) * 32;
    const h = Math.ceil((b1 - b0) / 32) * 32;
    const c = sun.shadow.camera;
    if (c.right !== w / 2 || c.top !== h / 2) {
      Object.assign(c, { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2, near: 300, far: 1700 });
      c.updateProjectionMatrix();
    }
    const { x: mw, y: mh } = sun.shadow.mapSize;
    const cx = (v.x0 + v.x1) / 2;
    const cz = (v.z0 + v.z1) / 2;
    const a = cx * X.x + cz * X.z;
    const b = cx * Y.x + cz * Y.z;
    const da = Math.round(a / (w / mw)) * (w / mw) - a;
    const db = Math.round(b / (h / mh)) * (h / mh) - b;
    sun.target.position.set(cx, 0, cz).addScaledVector(X, da).addScaledVector(Y, db);
    sun.position.copy(sun.target.position).addScaledVector(d, 1000);
  }

  /** Draws every material once, so nothing compiles or uploads in the middle of a fight. */
  warmUp() {
    const hidden = [];
    this.scene.traverse(o => {
      if (o.isMesh && !o.visible) hidden.push(o);
    });
    this.units.warmUp(this.world);
    this.fx.warmUp(this.rig.target);
    for (const o of hidden) o.visible = true;
    this.lights.frame(0, this.rig.target);
    this.rig.update(1, this.feel.out);
    this.fitShadow();
    this.renderer.render(this.scene, this.rig.camera);
    for (const o of hidden) o.visible = false;
    this.fx.reset(this.world);
    this.units.reset(this.world);
  }
}

const axisX = new THREE.Vector3();
const axisY = new THREE.Vector3();
