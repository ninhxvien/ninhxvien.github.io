// Reads the models written by art/forge.py: a plain GLB whose meshes carry the extra vertex data
// described in materials.js. Only what that exporter writes is supported.

import * as THREE from 'three';

const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const NAMES = { NORMAL: 'normal', COLOR_0: 'aColor', _MAT: 'aMat', _SMOOTH: 'aSmooth', _PIVOT: 'aPivot' };

/** Returns { meshName: BufferGeometry }. geometry.userData holds the mesh's extras. */
export function parseGlb(buffer) {
  const head = new DataView(buffer);
  if (head.getUint32(0, true) !== 0x46546c67) throw new Error('not a GLB file');
  const jsonLength = head.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)));
  const base = 20 + jsonLength + 8;
  const read = index => {
    const a = json.accessors[index];
    const view = json.bufferViews[a.bufferView];
    const Type = TYPES[a.componentType];
    const size = view.byteStride ? view.byteStride / Type.BYTES_PER_ELEMENT : SIZES[a.type]; // padding counts as a component
    const array = new Type(buffer, base + (view.byteOffset ?? 0) + (a.byteOffset ?? 0), a.count * size);
    return { array, size, normalized: !!a.normalized };
  };
  const out = {};
  for (const node of json.nodes) {
    const mesh = json.meshes[node.mesh];
    const { attributes, indices } = mesh.primitives[0];
    const g = new THREE.BufferGeometry();
    const p = read(attributes.POSITION);
    const scale = node.scale?.[0] ?? 1;
    const position = new Float32Array((p.array.length / p.size) * 3);
    for (let i = 0, j = 0; i < p.array.length; i += p.size, j += 3) {
      position[j] = p.array[i] * scale;
      position[j + 1] = p.array[i + 1] * scale;
      position[j + 2] = p.array[i + 2] * scale;
    }
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    for (const [key, name] of Object.entries(NAMES)) {
      const a = read(attributes[key]);
      g.setAttribute(name, new THREE.BufferAttribute(a.array, a.size, a.normalized));
    }
    g.setIndex(new THREE.BufferAttribute(read(indices).array, 1));
    g.userData = mesh.extras ?? {};
    g.computeBoundingSphere();
    out[mesh.name] = g;
  }
  return out;
}
