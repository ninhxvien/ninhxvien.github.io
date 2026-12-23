// Instanced quad layer: one draw call, any number of vec4 instance attributes.

import * as THREE from 'three';
import { uploadPrefix } from './materials.js';

export class Quads {
  constructor(scene, { cap, attrs, vertex, fragment, uniforms, depthTest = true, order = 0 }) {
    this.cap = cap;
    this.count = 0;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.attrs = attrs.map(name => {
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, attr);
      return attr;
    });
    g.instanceCount = 0;
    this.geometry = g;
    this.material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: attrs.map(a => `attribute vec4 ${a};`).join('\n') + vertex,
      fragmentShader: fragment,
      transparent: true,
      depthTest,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending, // premultiplied: alpha 0 adds light, alpha 1 covers
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = order;
    scene.add(this.mesh);
  }

  write(i, values) {
    for (let a = 0; a < this.attrs.length; a++) {
      const array = this.attrs[a].array;
      for (let c = 0; c < 4; c++) array[i * 4 + c] = values[a * 4 + c];
    }
  }
}

/** Rebuilt every frame: begin(), push(...), end(). */
export class LiveQuads extends Quads {
  begin() {
    this.count = 0;
  }

  push(...values) {
    if (this.count < this.cap) this.write(this.count++, values);
  }

  end() {
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count) for (const attr of this.attrs) uploadPrefix(attr, this.count);
  }
}

/** Written once per item, oldest overwritten first; only new items are uploaded. */
export class RingQuads extends Quads {
  constructor(scene, options) {
    super(scene, options);
    this.head = 0;
    this.pending = 0;
  }

  push(...values) {
    this.write(this.head, values);
    this.head = (this.head + 1) % this.cap;
    this.pending = Math.min(this.cap, this.pending + 1);
    this.count = Math.min(this.cap, this.count + 1);
  }

  flush() {
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.pending) return;
    const start = this.head - this.pending;
    for (const attr of this.attrs) {
      attr.clearUpdateRanges();
      if (start >= 0) {
        attr.addUpdateRange(start * 4, this.pending * 4);
      } else {
        attr.addUpdateRange((start + this.cap) * 4, -start * 4);
        if (this.head) attr.addUpdateRange(0, this.head * 4);
      }
      attr.needsUpdate = true;
    }
    this.pending = 0;
  }

  clear() {
    this.head = 0;
    this.pending = 0;
    this.count = 0;
    this.geometry.instanceCount = 0;
  }
}
