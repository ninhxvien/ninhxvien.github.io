// The view camera. It follows the jeep itself (the sim's own camera window is ignored): a critically
// damped spring with look-ahead, a wider frame for boss fights, plus shake, kick and zoom from Feel.

import * as THREE from 'three';
import { CAMERA, COMBAT_Y } from './config.js';

const RAD = Math.PI / 180;
const DT = 1 / 60;

/** Critically damped spring step: reaches the goal without overshoot, whatever the start speed. */
function spring(s, goal, omega) {
  const d = s.x - goal;
  const e = Math.exp(-omega * DT);
  const t = (s.v + omega * d) * DT;
  s.v = (s.v - omega * t) * e;
  s.x = goal + (d + t) * e;
}

export class CameraRig {
  constructor() {
    this.camera = new THREE.PerspectiveCamera(24, 9 / 16, 700, 4600);
    this.camera.rotation.set(-CAMERA.pitch * RAD, 0, 0);
    this.halfX = Math.tan(CAMERA.halfFovX * RAD);
    this.aspect = 9 / 16;
    this.x = { x: 0, v: 0 };
    this.z = { x: 0, v: 0 };
    this.width = { x: CAMERA.viewWidth, v: 0 };
    this.lead = { x: 0, v: 0 };
    this.leadZ = { x: 0, v: 0 };
    this.was = [0, 0, CAMERA.viewWidth];
    this.look = { x: 0, z: 0, pull: 0, zoom: 0, left: 0 }; // a glance at something important
    this.sweep = 0; // seconds left of the opening move
    this.target = new THREE.Vector3();
    this.view = { x0: 0, x1: 0, z0: 0, z1: 0 }; // ground rectangle on screen
    this.ray = new THREE.Vector3();
  }

  resize(aspect) {
    this.aspect = aspect;
    this.camera.aspect = aspect;
    this.camera.fov = (2 * Math.atan(this.halfX / aspect)) / RAD;
    this.camera.updateProjectionMatrix();
  }

  /** The stage's big moments get a look: the opened gate, the boss driving in, its last seconds. */
  hear(e, world) {
    if (e.type === 'gateOpen' && e.gate) this.glance(e.gate.x + e.gate.w / 2, e.gate.y, 0.4, 0, 1.1);
    else if (e.type === 'bossDie') this.glance(e.x, e.y, 0.62, 0.1, 2.8);
    else if (e.type === 'bossStart' && world.boss) this.glance(null, null, 0.6, 0.06, 1.5);
  }

  /** pull: share of the way from the jeep to the point (null follows the boss); zoom: how much closer. */
  glance(x, z, pull, zoom, seconds) {
    Object.assign(this.look, { x, z, pull, zoom, left: seconds });
  }

  /** Where the camera wants to look, and how wide. */
  goal(world) {
    const p = world.player;
    const b = world.boss;
    const deep = CAMERA.viewWidth / this.aspect; // rough ground depth on screen
    let x = p.x + this.lead.x;
    let z = p.y - deep * CAMERA.ahead + this.leadZ.x;
    let width = CAMERA.viewWidth;
    if (world.bossActive && b && !world.bossDefeated) {
      width = CAMERA.bossWidth;
      x = p.x + (b.x - p.x) * 0.32;
      z = Math.min(z, p.y - deep * 0.10 + (b.y - p.y) * 0.34);
      z = Math.max(z, p.y - deep * 0.42);
    }
    const { look } = this;
    if (look.left > 0) {
      const tx = look.x ?? b?.x ?? p.x;
      const tz = look.z ?? b?.y ?? p.y;
      x = p.x + (tx - p.x) * look.pull;
      // Never so far that the jeep leaves the lower edge.
      z = Math.max(Math.min(z, p.y + (tz - p.y) * look.pull), p.y - deep * 0.42);
      width *= 1 - look.zoom;
    }
    const half = width / 2 - CAMERA.margin;
    x = Math.max(half, Math.min(world.width - half, x));
    return { x, z: Math.max(CAMERA.north, z), width };
  }

  /** Call once per sim step. */
  step(world) {
    const p = world.player;
    this.was = [this.x.x, this.z.x, this.width.x];
    if (this.look.left > 0) this.look.left -= DT;
    spring(this.lead, p.vx * 13, 3.2);
    spring(this.leadZ, p.vy > 0 ? p.vy * 22 : p.vy * 9, 2.6);
    const g = this.goal(world);
    if (this.sweep > 0) this.sweep -= DT;
    const quick = this.sweep > 0 ? 3.4 : this.look.left > 0 ? 4.2 : 7.5;
    spring(this.x, g.x, quick);
    spring(this.z, g.z, quick);
    spring(this.width, g.width, 2.2);
  }

  /** At the start of a stage: from high up the road down to the jeep. Call after snap(). */
  sweepIn() {
    this.z.x = Math.max(CAMERA.north, this.z.x - 420);
    this.width.x *= 1.3;
    this.sweep = 1.5;
    this.was = [this.x.x, this.z.x, this.width.x];
  }

  snap(world) {
    this.look.left = 0;
    this.sweep = 0;
    this.lead = { x: 0, v: 0 };
    this.leadZ = { x: 0, v: 0 };
    const g = this.goal(world);
    this.x = { x: g.x, v: 0 };
    this.z = { x: g.z, v: 0 };
    this.width = { x: g.width, v: 0 };
    this.was = [g.x, g.z, g.width];
  }

  /** shake: { x, y, roll, zoom } from Feel. */
  update(alpha, shake) {
    const mix = (a, b) => a + (b - a) * alpha;
    const width = mix(this.was[2], this.width.x) * (1 - shake.zoom);
    this.place(mix(this.was[0], this.x.x) + shake.x, mix(this.was[1], this.z.x) + shake.y, width, shake.roll);
  }

  place(x, z, width = CAMERA.viewWidth, roll = 0) {
    const p = CAMERA.pitch * RAD;
    const distance = width / 2 / this.halfX;
    this.target.set(x, 0, z);
    this.camera.position.set(x, Math.sin(p) * distance, z + Math.cos(p) * distance);
    this.camera.rotation.z = roll;
    this.camera.updateMatrixWorld();
    const top = this.hit(-1, 1, 0);
    this.view.x0 = top.x;
    this.view.z0 = top.z;
    this.view.x1 = this.hit(1, 1, 0).x;
    this.view.z1 = this.hit(0, -1, 0).z;
  }

  /** Point where the ray through a screen position (-1..1) meets the plane y = height. */
  hit(nx, ny, height) {
    const o = this.camera.position;
    this.ray.set(nx, ny, 0.5).unproject(this.camera).sub(o);
    const t = (height - o.y) / this.ray.y;
    return { x: o.x + this.ray.x * t, z: o.z + this.ray.z * t };
  }

  aim(nx, ny) {
    return this.hit(nx, ny, COMBAT_Y);
  }

  /** Screen position (-1..1) of a world point; used for stereo sound and off-screen arrows. */
  project(x, y, z) {
    this.ray.set(x, y, z).project(this.camera);
    return { x: this.ray.x, y: this.ray.y };
  }
}
