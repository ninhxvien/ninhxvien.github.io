// The water surface: one flat mesh for all water of the stage. Depth, foam and colour bands all
// come from the shore map, so waves follow every bend of the bank.

import * as THREE from 'three';
import { ORDER, WATER_Y } from '../config.js';
import { SHADE, SHADOW_FRAGMENT, SHADOW_VERTEX, surfaceMaterial } from '../shade.js';
import { rgb } from './bake.js';
import { GROUND_LIGHT } from './ground.js';
import { SHORE_ZERO } from './maps.js';
import { overlaps } from './rects.js';

const vertex = /* glsl */`
  ${SHADOW_VERTEX}
  varying vec3 vWorld;
  void main() {
    vec4 world = vec4(position, 1.0);
    vWorld = position;
    projectShadow(world, vec3(0.0, 1.0, 0.0));
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;

const fragment = /* glsl */`
  ${SHADOW_FRAGMENT}
  ${SHADE}
  ${GROUND_LIGHT}
  uniform sampler2D uShore;
  uniform vec4 uShoreMap;
  uniform vec3 uWater[4]; // shallow, middle, deep, foam
  uniform vec3 uFlow;     // drift per second (x, z), choppiness
  uniform float uWaterline;
  varying vec3 vWorld;

  void main() {
    vec2 p = vWorld.xz;
    float t = uTime;
    vec4 slow = texture2D(uNoise, p / 430.0 + uFlow.xy * t * 0.016);
    vec4 quick = texture2D(uNoise, p.yx / 236.0 - uFlow.yx * t * 0.026 + slow.rg * 0.10);
    float swell = slow.r * 0.55 + quick.r * 0.45;
    float shore = texture2D(uShore, (p - uShoreMap.xy) * uShoreMap.zw).r * 255.0 - ${SHORE_ZERO.toFixed(1)} - uWaterline;

    // Flat bands with a wavy border read as depth from far above.
    float depth = shore + (swell - 0.5) * 62.0;
    vec3 col = mix(uWater[0], uWater[1], smoothstep(20.0, 25.0, depth));
    col = mix(col, uWater[2], smoothstep(66.0, 74.0, depth));
    col *= 0.90 + 0.24 * swell;

    // Net of light: borders of two drifting cell patterns.
    float net = smoothstep(0.13, 0.02, quick.a) + 0.7 * smoothstep(0.10, 0.02, texture2D(uNoise, p / 171.0 + quick.rg * 0.12 + uFlow.xy * t * 0.020).a);
    col += (uWater[0] * 0.55 + 0.05) * net * (0.20 + 0.50 * smoothstep(70.0, 10.0, shore)) * smoothstep(0.36, 0.60, slow.r);

    // Foam: a ragged line at the bank, a second one that keeps rolling in.
    float rag = (quick.b - 0.5) * 9.0 + (slow.g - 0.5) * 5.0;
    float pulse = sin(t * 0.9 + p.x * 0.006 + p.y * 0.004);
    float foam = smoothstep(2.0, -1.0, shore - 5.0 - 2.5 * pulse + rag);
    float roll = fract(t * 0.11 + slow.r * 0.8);
    float wave = 40.0 * (1.0 - roll);
    foam = max(foam, smoothstep(2.6, 1.0, abs(shore - wave + rag * 0.8)) * smoothstep(0.0, 0.25, roll) * smoothstep(0.47, 0.54, quick.r + 0.10 * roll));
    col = mix(col, uWater[3], foam * 0.88);

    vec3 n = normalize(vec3((quick.r - 0.5) * uFlow.z, 1.0, (slow.g - 0.5) * uFlow.z));
    float shadow = sunShadow();
    vec3 lit = col * groundLight(vWorld, vec3(0.0, 1.0, 0.0), shadow);
    // Sun glints: rare, small and short, so they never look like shots.
    float glint = smoothstep(0.80, 0.86, quick.g * 0.55 + slow.b * 0.55) * smoothstep(12.0, 30.0, shore);
    lit += uSunColor * glint * shadow * 0.34;
    vec3 v = normalize(cameraPosition - vWorld);
    lit += skyMirror(reflect(-v, n)) * 0.05;
    gl_FragColor = vec4(lit, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export class Water {
  constructor(group, layout, plan, shore) {
    this.rects = layout.wet;
    const pos = [];
    const index = [];
    for (const r of this.rects) {
      const v = pos.length / 3;
      pos.push(r.x0, WATER_Y, r.z1, r.x1, WATER_Y, r.z1, r.x1, WATER_Y, r.z0, r.x0, WATER_Y, r.z0);
      index.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    const { shallow, middle, deep, foam, flow = [1, 0.4], chop = 0.5 } = plan.water;
    this.mesh = new THREE.Mesh(g, surfaceMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: {
        uShore: { value: shore.texture }, uShoreMap: { value: shore.map },
        uWater: { value: [shallow, middle, deep, foam].map(c => new THREE.Vector3(...rgb(c))) },
        uFlow: { value: new THREE.Vector3(flow[0], flow[1], chop) },
        uWaterline: { value: plan.shore.waterline },
      },
    }));
    this.mesh.name = 'water';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = ORDER.GROUND + 1; // after the banks that hide most of its edge
    group.add(this.mesh);
  }

  cull(view) {
    let seen = false;
    for (let i = 0; i < this.rects.length; i++) seen ||= overlaps(this.rects[i], view, 30);
    this.mesh.visible = seen;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
