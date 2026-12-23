// Small tumbling solids: torn plates, splinters, stones, casings. They bounce twice and sink away.

import * as THREE from 'three';
import { OPTIONS, ORDER } from '../config.js';
import { shared } from '../shade.js';
import { instanced, Layer, put } from './blast/layer.js';

const vertexShader = /* glsl */`
  attribute vec4 aA; // place, birth
  attribute vec4 aB; // velocity, life
  attribute vec4 aC; // size x, y, z, seed
  attribute vec4 aD; // colour, heat
  uniform float uTime;
  uniform vec3 uSunDir;
  varying vec3 vColor;
  const float GRAV = 620.0;
  void main() {
    float age = uTime - aA.w;
    float u = age / aB.w;
    if (u < 0.0 || u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float seed = aC.w;
    float rest = max(1.0, aC.y * 0.6);
    // Up to three hops, each worked out exactly, then it lies still and sinks away.
    float t = age;
    float vy = aB.y;
    float y0 = max(aA.y, rest);
    float hop = (vy + sqrt(vy * vy + 2.0 * GRAV * (y0 - rest))) / GRAV;
    float slide = min(age, hop);
    float y = y0 + vy * t - 0.5 * GRAV * t * t;
    float turned = min(age, hop);
    for (int i = 0; i < 2; i++) {
      if (t <= hop) break;
      t -= hop;
      vy = 0.35 * abs(vy - GRAV * hop);
      hop = 2.0 * vy / GRAV;
      y = rest + vy * t - 0.5 * GRAV * t * t;
      slide += min(t, hop) * 0.45;
      turned += min(t, hop) * 0.5;
    }
    bool lying = t > hop;
    if (lying) y = rest;
    vec3 center = aA.xyz + vec3(aB.x, 0.0, aB.z) * slide;
    center.y = y - (lying ? smoothstep(aB.w - 0.35, aB.w, age) * (aC.y + 2.0) : 0.0);
    vec3 axis = lying ? vec3(0.0, 1.0, 0.0) : normalize(vec3(sin(seed * 60.0), 0.35, cos(seed * 60.0)));
    float spin = lying ? seed * 6.283 : (8.0 + 14.0 * fract(seed * 13.0)) * turned + seed * 6.0;
    float c = cos(spin);
    float s = sin(spin);
    // Every piece is torn differently.
    vec3 q = position;
    q.x += q.z * (fract(seed * 31.0) - 0.5) * 0.9;
    q.z *= 1.0 - (q.x + 0.5) * 0.7 * fract(seed * 17.0);
    q *= aC.xyz;
    vec3 n = normal;
    q = q * c + cross(axis, q) * s + axis * dot(axis, q) * (1.0 - c);
    n = n * c + cross(axis, n) * s + axis * dot(axis, n) * (1.0 - c);
    float lit = max(0.0, dot(n, uSunDir));
    vec3 col = aD.rgb * (0.42 + 0.80 * lit) + 0.14 * step(0.86, lit);
    float hot = aD.w * max(0.0, 1.0 - age * 2.0);
    vColor = mix(col, mix(vec3(0.89, 0.27, 0.09), vec3(1.0, 0.80, 0.35), hot), min(1.0, hot * 1.6));
    gl_Position = projectionMatrix * viewMatrix * vec4(center + q, 1.0);
  }`;

const fragmentShader = /* glsl */`
  varying vec3 vColor;
  void main() { gl_FragColor = vec4(vColor, 1.0); }`;

export class Chips extends Layer {
  constructor(scene) {
    super(scene, instanced(new THREE.BoxGeometry(1, 1, 1)), new THREE.ShaderMaterial({ uniforms: shared, vertexShader, fragmentShader }), {
      cap: OPTIONS.touch ? 160 : 260, attrs: ['aA', 'aB', 'aC', 'aD'], order: ORDER.PUFFS - 1,
    });
  }

  /** sx, sy, sz: edge lengths. heat 1 = glowing hot for the first half second. */
  add(x, y, z, vx, vy, vz, sx, sy, sz, color, life = 1.4, heat = 0, delay = 0) {
    const born = this.now + delay;
    const o = this.slot(born + life);
    const a = this.data;
    put(a, o, x, y, z, born);
    put(a, o + 4, vx, vy, vz, life);
    put(a, o + 8, sx, sy, sz, Math.random());
    put(a, o + 12, color[0], color[1], color[2], heat);
  }
}
