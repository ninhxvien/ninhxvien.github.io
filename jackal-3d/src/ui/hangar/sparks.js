// Dust hanging in the lamp light, and the burst of sparks when something new is bolted on. The
// motion is a formula in the shader, so neither costs the CPU anything.

import * as THREE from 'three';
import { shared } from '../../shade.js';

function points(count, fill, material) {
  const g = new THREE.BufferGeometry();
  const data = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) data.set(fill(), i * 4);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(data, 4));
  const mesh = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...material }));
  mesh.frustumCulled = false;
  return mesh;
}

const DOT = `varying vec3 vTone;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(vTone * smoothstep(1.0, 0.2, d), 1.0);
  }`;

const between = (a, b) => a + Math.random() * (b - a);

export class Air {
  constructor(scene) {
    this.uPixels = { value: 1000 }; // pixels per world unit at distance 1
    this.uBorn = { value: -10 };
    this.uFrom = { value: new THREE.Vector3() };
    const uniforms = { uTime: shared.uTime, uPixels: this.uPixels };
    this.motes = points(44, () => [between(-90, 90), between(8, 120), between(-120, 60), Math.random()], {
      uniforms,
      vertexShader: `uniform float uTime; uniform float uPixels; attribute vec4 aSeed; varying vec3 vTone;
        void main() {
          float t = uTime * 0.12 + aSeed.w * 40.0;
          vec3 p = aSeed.xyz + vec3(sin(t * 1.3), sin(t * 0.9 + aSeed.w * 9.0), cos(t)) * 9.0;
          vec4 view = viewMatrix * vec4(p, 1.0);
          vTone = vec3(1.0, 0.72, 0.42) * (0.18 + 0.30 * max(0.0, sin(t * 4.0)));
          gl_PointSize = uPixels / -view.z * (0.7 + aSeed.w * 0.7);
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: DOT,
    });
    this.sparks = points(90, () => {
      const a = between(0, Math.PI * 2);
      return [Math.cos(a), between(0.5, 2.2), Math.sin(a), Math.random()];
    }, {
      uniforms: { ...uniforms, uBorn: this.uBorn, uFrom: this.uFrom },
      vertexShader: `uniform float uTime; uniform float uPixels; uniform float uBorn; uniform vec3 uFrom; attribute vec4 aSeed; varying vec3 vTone;
        void main() {
          float t = uTime - uBorn;
          float life = 0.45 + aSeed.w * 0.55;
          float left = max(0.0, 1.0 - t / life);
          vec3 p = uFrom + aSeed.xyz * (40.0 + 55.0 * fract(aSeed.w * 7.0)) * t * (1.0 - 0.35 * t) - vec3(0.0, 120.0, 0.0) * t * t;
          vec4 view = viewMatrix * vec4(p, 1.0);
          vTone = mix(vec3(1.0, 0.30, 0.05), vec3(1.0, 0.92, 0.65), left) * step(0.001, left);
          gl_PointSize = left > 0.0 ? uPixels / -view.z * (1.0 + 2.0 * left) : 0.0;
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: DOT,
    });
    this.sparks.visible = false;
    scene.add(this.motes, this.sparks);
  }

  burst(x, y, z, now) {
    this.uFrom.value.set(x, y, z);
    this.uBorn.value = now;
    this.sparks.visible = true;
  }

  frame(now) {
    if (this.sparks.visible && now - this.uBorn.value > 1.2) this.sparks.visible = false;
  }
}
