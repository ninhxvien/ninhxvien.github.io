// One draw call of instanced shapes that is rebuilt every frame. Sixteen floats per instance in one
// interleaved buffer, so a frame costs one upload, and nothing is allocated while it fills.

import * as THREE from 'three';

export const STRIDE = 16;

export class LiveLayer {
  /** Instances of bucket 0 are drawn first, the last bucket ends up on top. */
  constructor(scene, { cap, geometry, vertex, fragment, uniforms, order, depthTest = true, buckets = 1 }) {
    this.cap = cap;
    this.buckets = Array.from({ length: buckets }, () => ({ data: new Float32Array(cap * STRIDE), count: 0 }));
    this.buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * STRIDE), STRIDE).setUsage(THREE.DynamicDrawUsage);
    ['aA', 'aB', 'aC', 'aD'].forEach((name, i) => geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    geometry.instanceCount = 0;
    this.geometry = geometry;
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `attribute vec4 aA; attribute vec4 aB; attribute vec4 aC; attribute vec4 aD;\n${vertex}`,
      fragmentShader: fragment,
      transparent: true,
      depthTest,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending, // premultiplied: alpha 0 adds light, alpha 1 covers
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = order;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  begin() {
    for (const b of this.buckets) b.count = 0;
  }

  /** Sixteen numbers; what they mean is up to the layer's shader. */
  put(bucket, a0, a1, a2, a3, b0, b1, b2, b3, c0, c1, c2, c3, d0, d1, d2, d3) {
    const b = this.buckets[bucket];
    if (b.count >= this.cap) return;
    const d = b.data;
    const o = b.count++ * STRIDE;
    d[o] = a0; d[o + 1] = a1; d[o + 2] = a2; d[o + 3] = a3;
    d[o + 4] = b0; d[o + 5] = b1; d[o + 6] = b2; d[o + 7] = b3;
    d[o + 8] = c0; d[o + 9] = c1; d[o + 10] = c2; d[o + 11] = c3;
    d[o + 12] = d0; d[o + 13] = d1; d[o + 14] = d2; d[o + 15] = d3;
  }

  end() {
    const all = this.buffer.array;
    let n = 0;
    for (const b of this.buckets) {
      const take = Math.min(b.count, this.cap - n);
      if (take > 0) all.set(take === this.cap ? b.data : b.data.subarray(0, take * STRIDE), n * STRIDE);
      n += Math.max(0, take);
    }
    this.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (!n) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, n * STRIDE);
    this.buffer.needsUpdate = true;
  }
}
