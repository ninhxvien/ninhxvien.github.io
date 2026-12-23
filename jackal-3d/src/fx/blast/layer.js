// The base of every particle layer: instance data written once at birth into one interleaved buffer.
// A new particle takes the first free slot, so the draw is only as long as what is alive.

import * as THREE from 'three';

export const rgb = hex => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
export const rand = (lo, hi) => lo + (hi - lo) * Math.random();
export const NONE = Object.freeze({});

/** Where a thrown thing is after `age` seconds, worked out exactly. */
export const FLIGHT = /* glsl */`
  vec3 flight(vec3 p, vec3 v, float drag, float grav, float age) {
    float t = drag > 0.01 ? (1.0 - exp(-drag * age)) / drag : age;
    return p + v * t - vec3(0.0, 0.5 * grav * age * age, 0.0);
  }`;

/** Heat 1..0 to eight flat colours, cream to near black. Display colours. */
export const FIRE_RAMP = /* glsl */`
  vec3 fireRamp(float h) {
    if (h > 0.86) return vec3(1.0, 0.988, 0.918);
    if (h > 0.72) return vec3(1.0, 0.910, 0.478);
    if (h > 0.58) return vec3(1.0, 0.722, 0.204);
    if (h > 0.44) return vec3(0.980, 0.486, 0.118);
    if (h > 0.31) return vec3(0.886, 0.275, 0.094);
    if (h > 0.20) return vec3(0.659, 0.125, 0.094);
    if (h > 0.10) return vec3(0.384, 0.078, 0.102);
    return vec3(0.173, 0.055, 0.086);
  }`;

/** The same steps for plasma: white, cyan, deep blue. */
export const PLASMA_RAMP = /* glsl */`
  vec3 plasmaRamp(float h) {
    if (h > 0.86) return vec3(1.0, 1.0, 0.96);
    if (h > 0.72) return vec3(0.84, 0.985, 1.0);
    if (h > 0.58) return vec3(0.62, 0.957, 1.0);
    if (h > 0.44) return vec3(0.44, 0.941, 1.0);
    if (h > 0.31) return vec3(0.22, 0.773, 0.922);
    if (h > 0.20) return vec3(0.133, 0.62, 0.84);
    if (h > 0.10) return vec3(0.09, 0.41, 0.61);
    return vec3(0.075, 0.22, 0.36);
  }`;

export class Layer {
  constructor(scene, geometry, material, { cap, attrs, order }) {
    this.cap = cap;
    this.stride = attrs.length * 4;
    this.data = new Float32Array(cap * this.stride);
    this.ends = new Float32Array(cap); // when each slot becomes free again
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, this.stride).setUsage(THREE.DynamicDrawUsage);
    attrs.forEach((name, i) => geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    this.geometry = geometry;
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = order;
    scene.add(this.mesh);
    this.clear();
  }

  clear() {
    this.now = 0;
    this.next = 0;
    this.count = 0;
    this.ends.fill(0);
    this.dirtyFrom = this.cap;
    this.dirtyTo = 0;
    this.geometry.instanceCount = 0;
    this.mesh.visible = false;
  }

  /** Once per game step. */
  tick(now) {
    this.now = now;
    this.next = 0;
    while (this.count > 0 && this.ends[this.count - 1] <= now) this.count--;
  }

  /** Offset into `data` for a particle that lives until `end`; the caller fills all of it. */
  slot(end) {
    const { ends, cap, now } = this;
    let i = this.next;
    while (i < cap && ends[i] > now) i++;
    if (i === cap) i = this.firstToDie();
    this.next = i + 1;
    ends[i] = end;
    if (i >= this.count) this.count = i + 1;
    if (i < this.dirtyFrom) this.dirtyFrom = i;
    if (i >= this.dirtyTo) this.dirtyTo = i + 1;
    return i * this.stride;
  }

  /** Everything is in use: the particle closest to its end makes room. */
  firstToDie() {
    let best = 0;
    for (let i = 1; i < this.cap; i++) if (this.ends[i] < this.ends[best]) best = i;
    return best;
  }

  alive() {
    let n = 0;
    for (let i = 0; i < this.count; i++) if (this.ends[i] > this.now) n++;
    return n;
  }

  /** Once per picture: uploads what was born since the last one. */
  flush() {
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.count || this.dirtyTo <= this.dirtyFrom) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(this.dirtyFrom * this.stride, (this.dirtyTo - this.dirtyFrom) * this.stride);
    this.buffer.needsUpdate = true;
    this.dirtyFrom = this.cap;
    this.dirtyTo = 0;
  }
}

export function put(a, o, x, y, z, w) {
  a[o] = x;
  a[o + 1] = y;
  a[o + 2] = z;
  a[o + 3] = w;
}

/** Fresh instanced geometry on the vertices of another one. */
export function instanced(source) {
  const g = new THREE.InstancedBufferGeometry();
  for (const name of ['position', 'normal']) if (source.attributes[name]) g.setAttribute(name, source.attributes[name]);
  if (source.index) g.setIndex(source.index);
  g.instanceCount = 0;
  return g;
}

/** Colours are premultiplied: alpha 0 adds light, alpha 1 covers. */
export const PREMULTIPLIED = {
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
};
