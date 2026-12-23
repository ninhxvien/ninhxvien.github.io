// The workshop itself: walls with an open door to the evening, lamps, tools, the turntable. All of
// it is a handful of merged meshes; nothing here moves.

import * as THREE from 'three';
import { Kit } from '../../kit.js';
import { hasModel, model } from '../../library.js';
import { Batch } from '../../materials.js';
import { SHADE, SHADOW_FRAGMENT, SHADOW_VERTEX, surfaceMaterial } from '../../shade.js';
import { unitMaterials } from '../../units/parts.js';

export const DOOR = { half: 66, top: 112, z: -190 };
export const STAND = { x: 41, y: 15, z: 47 }; // where the rocket lies
export const TABLE = { radius: 46, y: 4 };
export const LAMPS = [[-44, 108, -46], [44, 108, -46]];

const STEEL = 0x44545f;
const STEEL_DARK = 0x27323a;
const BRASS = 0xb8863a;
const CRIMSON = 0xa5262e;
const HAZARD = 0xe0a02c;
const BLACK = 0x1b1c1f;
const WOOD = 0x8a5f38;

// ---------- walls ----------

/** Corrugated sheet: ribs of a slightly different depth, cut in height so lamp light can fall off along it. */
function sheet(kit, x0, x1, y0, y1, z, side = 0) {
  const cuts = Math.max(1, Math.round((y1 - y0) / 42));
  const h = (y1 - y0) / cuts;
  for (let x = x0, i = 0; x < x1 - 1; x += 9, i++) {
    for (let j = 0; j < cuts; j++) {
      const depth = i % 2 ? 5 : 2;
      const at = side ? { x: side * z, z: x + 4.5, ry: -side * Math.PI / 2 } : { x: x + 4.5, z };
      kit.at({ ...at, y: y0 + j * h }, k => k.box(9, h, depth, i % 2 ? STEEL : STEEL_DARK, { grad: j ? 0.05 : 0.5, gloss: 0.18, metal: 0.3 }));
    }
  }
}

function star(kit, r, color, options) {
  const point = i => {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const q = i % 2 ? r * 0.42 : r;
    return [Math.cos(a) * q, Math.sin(a) * q, 0];
  };
  const list = [];
  for (let i = 0; i < 10; i++) list.push([[0, 0, 0], point(i), point(i + 1)]);
  kit.faces(list, color, { center: [0, 0, -4], ...options });
}

function walls() {
  const kit = new Kit();
  const { half, top, z } = DOOR;
  sheet(kit, -228, -half - 6, 0, 270, z);
  sheet(kit, half + 6, 228, 0, 270, z);
  sheet(kit, -half - 6, half + 6, top + 10, 270, z);
  sheet(kit, z, 160, 0, 230, 190, -1);
  sheet(kit, z, 160, 0, 230, 190, 1);
  // Rolled-up shutter and the striped door frame
  for (let i = 0; i < 4; i++) kit.box(half * 2, 5, 6 - i, i % 2 ? 0x5a6a74 : 0x6d7f8a, { y: top - 8 + i * 5.2, z: z + 4, gloss: 0.4, metal: 0.5 });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) kit.box(8, top / 9, 9, i % 2 ? BLACK : HAZARD, { x: s * (half + 3), y: (i * top) / 9, z: z + 5, grad: 0.1 });
  }
  kit.box(half * 2 + 22, 11, 11, STEEL_DARK, { y: top + 9, z: z + 5, gloss: 0.3, metal: 0.4 });
  // Roof trusses
  for (const tz of [-150, -60]) {
    kit.box(400, 5, 5, STEEL_DARK, { y: 152, z: tz });
    kit.box(400, 5, 5, STEEL_DARK, { y: 178, z: tz });
    for (let x = -190; x < 190; x += 26) kit.at({ x: x + 13, y: 152, z: tz, rz: (x / 26) % 2 ? 0.8 : -0.8 }, k => k.box(3, 34, 3, STEEL_DARK));
  }
  // Squadron flags on both sides of the door
  for (const s of [-1, 1]) {
    kit.box(38, 3, 3, BRASS, { x: s * 100, y: 142, z: z + 9, gloss: 0.6, metal: 0.8 });
    kit.box(33, 62, 1.5, CRIMSON, { x: s * 100, y: 80, z: z + 9, grad: 0.25 });
    kit.at({ x: s * 100, y: 113, z: z + 10.4 }, k => star(k, 11, HAZARD));
  }
  for (const [x, y, lz] of LAMPS) {
    kit.box(1.2, 60, 1.2, BLACK, { x, y: y + 11, z: lz });
    kit.tube(15, 4, 9, 16, CRIMSON, { x, y, z: lz, gloss: 0.5, metal: 0.2, grad: 0 });
    kit.tube(4, 3, 4, 10, BRASS, { x, y: y + 9, z: lz, gloss: 0.6, metal: 0.8 });
    kit.tube(13, 13.5, 1.6, 16, 0xffe2a8, { x, y: y - 1.6, z: lz, glow: 1.6, grad: 0, cap0: true });
  }
  return kit.build();
}

// ---------- things standing around ----------

function crate(kit, x, y, z, s, ry, color = WOOD) {
  kit.at({ x, y, z, ry }, k => {
    k.box(s, s, s, color, { gloss: 0.08 });
    for (const e of [-1, 1]) {
      k.box(s * 1.05, s * 0.16, s * 1.05, 0x5b3c22, { y: e < 0 ? 0 : s * 0.85, tx: 1, tz: 1 });
      k.box(s * 0.15, s, s * 1.05, 0x5b3c22, { x: e * s * 0.45 });
    }
  });
}

function barrel(kit, x, z, color) {
  kit.tube(8, 8, 22, 14, color, { x, z, gloss: 0.35, metal: 0.3 });
  for (const y of [6, 14.5]) kit.tube(8.6, 8.6, 1.6, 14, color, { x, y, z, gloss: 0.4, metal: 0.3 });
  kit.tube(7, 7, 0.6, 14, STEEL_DARK, { x, y: 21.8, z });
}

function toolChest(kit, x, z, ry) {
  kit.at({ x, z, ry }, k => {
    k.box(34, 36, 17, CRIMSON, { y: 4, gloss: 0.5, metal: 0.15 });
    for (let i = 0; i < 4; i++) {
      k.box(30, 6.6, 1.4, 0xc43a40, { y: 7 + i * 8.2, z: 9, gloss: 0.5 });
      k.box(12, 1.2, 1.6, 0xc9ccc6, { y: 10.5 + i * 8.2, z: 10, gloss: 0.7, metal: 0.9 });
    }
    k.box(36, 2, 19, BLACK, { y: 40 });
    k.box(9, 5, 6, HAZARD, { x: -9, y: 42, z: 1 });
    k.tube(2.4, 2.4, 9, 8, 0x5f7f3a, { x: 8, y: 42, z: 2 });
    for (const w of [-13, 13]) k.tube(2.6, 2.6, 4, 8, BLACK, { x: w, y: 2, z: 5, axis: 'z' });
  });
}

function tyres(kit, x, z) {
  for (let i = 0; i < 3; i++) {
    kit.tube(10.5, 10.5, 6.4, 16, 0x26272a, { x: x + (i % 2), y: i * 6.8, z, gloss: 0.12 });
    kit.tube(5.4, 5.4, 6.7, 12, 0x85784f, { x: x + (i % 2), y: i * 6.8, z, gloss: 0.4, metal: 0.5 });
  }
}

/** Trestle for the rocket that is on show. */
function stand(kit) {
  const { x, y, z } = STAND;
  kit.box(34, 2.4, 15, STEEL_DARK, { x, y: 1.5, z, gloss: 0.3, metal: 0.4 });
  for (const s of [-1, 1]) {
    kit.box(3, y - 9, 11, BRASS, { x: x + s * 9, y: 3, z, tz: 0.6, gloss: 0.5, metal: 0.7 });
    for (const w of [-1, 1]) kit.tube(2.6, 2.6, 3, 10, BLACK, { x: x + s * 13, y: 2.6, z: z + w * 7 - 1.5, axis: 'z' });
  }
}

function props() {
  const kit = new Kit();
  crate(kit, -70, 0, -96, 27, 0.2);
  crate(kit, -96, 0, -84, 24, -0.3, 0x6f7a45);
  crate(kit, -76, 28.5, -94, 20, 0.5, 0x6f7a45);
  barrel(kit, -58, -66, 0x3f6d8a);
  barrel(kit, -77, -58, CRIMSON);
  toolChest(kit, 84, -98, -0.35);
  tyres(kit, 62, -70);
  stand(kit);
  return kit.build();
}

/** Turntable: steel drum, brass rim, hazard ring. Turns with the vehicle. */
function table() {
  const kit = new Kit();
  const { radius: r, y } = TABLE;
  kit.tube(r + 2, r + 2, y - 1.4, 48, BLACK, { gloss: 0.2 });
  kit.tube(r + 1, r, 1.4, 48, 0x55636d, { y: y - 1.4, gloss: 0.45, metal: 0.6, grad: 0 });
  const n = 36;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    kit.at({ x: Math.cos(a) * (r - 4.4), z: Math.sin(a) * (r - 4.4), y, ry: -a - Math.PI / 2 }, k => k.box((Math.PI * 2 * (r - 4.4)) / n + 0.3, 0.35, 5.4, i % 2 ? HAZARD : BLACK, { grad: 0, gloss: 0.2 }));
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    kit.tube(1.5, 1.2, 0.9, 6, BRASS, { x: Math.cos(a) * (r - 10), y, z: Math.sin(a) * (r - 10), gloss: 0.7, metal: 0.9 });
  }
  return kit.build();
}

// ---------- floor and evening sky ----------

const DUSK = /* glsl */`
  /** The evening outside, on a wall far behind the door. p is a world position on it. */
  vec3 dusk(vec2 p) {
    float h = p.y / 250.0;
    vec3 c = mix(vec3(1.55, 0.66, 0.20), vec3(0.95, 0.30, 0.20), smoothstep(0.02, 0.34, h));
    c = mix(c, vec3(0.30, 0.17, 0.32), smoothstep(0.24, 0.66, h));
    c = mix(c, vec3(0.06, 0.09, 0.19), smoothstep(0.55, 1.15, h));
    float cloud = texture2D(uNoise, vec2(p.x / 900.0 + uTime * 0.0012, p.y / 210.0)).r;
    c += vec3(0.80, 0.30, 0.10) * smoothstep(0.52, 0.72, cloud) * smoothstep(0.05, 0.25, h) * smoothstep(0.85, 0.35, h);
    float d = length(p - vec2(-34.0, 46.0));
    c += vec3(1.8, 1.05, 0.40) * smoothstep(24.0, 22.5, d) + vec3(0.85, 0.36, 0.08) * exp(-d / 48.0);
    float far = 22.0 + 34.0 * texture2D(uNoise, vec2(p.x / 700.0, 0.31)).r;
    float near = 2.0 + 30.0 * texture2D(uNoise, vec2(p.x / 380.0 + 0.4, 0.77)).g;
    c = mix(vec3(0.52, 0.17, 0.12), c, smoothstep(far - 0.6, far + 0.6, p.y));
    return mix(vec3(0.13, 0.055, 0.055), c, smoothstep(near - 0.5, near + 0.5, p.y));
  }
`;
const SKY_Z = -520;

function floorMaterial() {
  return surfaceMaterial({
    vertexShader: `${SHADOW_VERTEX}${SHADE}
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        projectShadow(world, vec3(0.0, 1.0, 0.0));
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `${SHADOW_FRAGMENT}${SHADE}${DUSK}
      varying vec3 vWorld;
      void main() {
        vec3 up = vec3(0.0, 1.0, 0.0);
        vec2 p = vWorld.xz;
        vec4 n = texture2D(uNoise, p / 310.0);
        vec4 g = texture2D(uNoise, p.yx / 83.0);
        vec3 slab = vec3(0.15, 0.14, 0.13) * (0.70 + 0.55 * n.r) * (0.84 + 0.32 * g.g);
        vec2 s = abs(fract(p / 72.0 + 0.5) - 0.5) * 72.0;
        slab *= 1.0 - 0.6 * smoothstep(1.1, 0.4, min(s.x, s.y));
        float oil = smoothstep(0.80, 0.90, n.b);
        slab *= 1.0 - 0.3 * oil;

        // Worn paint: a ring round the turntable and a lane to the door
        float r = length(p);
        float worn = smoothstep(0.22, 0.5, g.r + 0.25 * n.g);
        float ring = smoothstep(1.0, 0.0, abs(r - ${(TABLE.radius + 10).toFixed(1)}) - 2.4);
        float lane = smoothstep(1.0, 0.0, abs(abs(p.x) - 50.0) - 1.6) * step(p.y, -58.0) * step(0.35, fract(p.y / 26.0));
        slab = mix(slab, vec3(0.62, 0.40, 0.09), max(ring, lane) * worn * 0.85);

        float outside = smoothstep(${DOOR.z.toFixed(1)}, ${(DOOR.z - 4).toFixed(1)}, p.y);
        slab = mix(slab, vec3(0.34, 0.16, 0.08) * (0.7 + 0.6 * g.r), outside);

        float contact = mix(0.42, 1.0, smoothstep(${(TABLE.radius + 1).toFixed(1)}, ${(TABLE.radius + 15).toFixed(1)}, r));
        vec3 light = uSunColor * uSunDir.y * sunShadow() + ambient(up) + poolLight(vWorld, up);
        // Low sun through the door lies on the floor as one long warm patch
        float beam = smoothstep(${(DOOR.half + 14).toFixed(1)}, ${(DOOR.half - 12).toFixed(1)}, abs(p.x - (p.y - ${DOOR.z.toFixed(1)}) * 0.10)) * smoothstep(40.0, ${DOOR.z.toFixed(1)}, p.y);
        light += vec3(1.35, 0.55, 0.20) * beam * (1.0 - outside) + vec3(1.1, 0.5, 0.25) * outside;
        vec3 lit = slab * light * contact;

        // Polished concrete mirrors the bright door
        vec3 v = normalize(vWorld - cameraPosition);
        vec3 m = vec3(v.x, -v.y, v.z);
        float t = (${DOOR.z.toFixed(1)} - vWorld.z) / m.z;
        vec2 at = vWorld.xy + m.xy * t;
        float inDoor = smoothstep(${(DOOR.half + 9).toFixed(1)}, ${(DOOR.half - 5).toFixed(1)}, abs(at.x)) * smoothstep(${(DOOR.top + 8).toFixed(1)}, ${(DOOR.top - 14).toFixed(1)}, at.y);
        float far = (${SKY_Z.toFixed(1)} - vWorld.z) / m.z;
        float shine = (0.09 + 0.55 * pow(1.0 - m.y, 5.0)) * (0.55 + 0.75 * n.g) * (1.0 + 0.7 * oil) * step(0.0, t);
        lit += dusk(vWorld.xy + m.xy * far) * inDoor * shine * contact * (1.0 - outside);

        gl_FragColor = vec4(lit * smoothstep(420.0, 90.0, p.y), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function skyMaterial() {
  return surfaceMaterial({
    vertexShader: `varying vec2 vPlace;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vPlace = world.xy;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `${SHADE}${DUSK}
      varying vec2 vPlace;
      void main() {
        gl_FragColor = vec4(dusk(vPlace), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// ---------- air: lamp light and dust ----------

function lampCones() {
  const parts = LAMPS.map(([x, y, z]) => new THREE.CylinderGeometry(12, 52, y + 6, 28, 1, true).translate(x, (y + 6) / 2 - 6, z));
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const size = name === 'uv' ? 2 : 3;
    g.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap(p => [...p.attributes[name].array]), size));
  }
  g.setIndex(parts.flatMap((p, i) => [...p.index.array].map(v => v + i * parts[0].attributes.position.count)));
  return new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    vertexShader: `varying float vFade; varying vec3 vN; varying vec3 vV;
      void main() {
        vFade = uv.y;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vN = normalMatrix * normal;
        vV = -view.xyz;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `varying float vFade; varying vec3 vN; varying vec3 vV;
      void main() {
        float edge = abs(dot(normalize(vN), normalize(vV)));
        gl_FragColor = vec4(vec3(1.0, 0.78, 0.45) * edge * edge * pow(vFade, 1.6) * 0.22, 1.0);
      }`,
  }));
}

/** Builds the workshop. Returns the group to show or hide, and the turntable batch. */
export function buildRoom(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const { lit, ink } = unitMaterials();
  const still = (geometry, options) => {
    const batch = new Batch(group, geometry, lit, { cap: 1, ...options });
    batch.add(0, 0, 0, 0);
    batch.end();
    return batch;
  };
  still(walls(), { shadow: false });
  still(props(), { outline: ink });
  const turntable = new Batch(group, table(), lit, { cap: 1 });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(900, 1300).rotateX(-Math.PI / 2).translate(0, 0, -100), floorMaterial());
  floor.receiveShadow = true;
  floor.renderOrder = -1;
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(1100, 700).translate(0, 250, SKY_Z), skyMaterial());
  group.add(floor, sky, lampCones());

  if (hasModel('heli.body')) { // waiting outside
    for (const name of ['heli.body', 'heli.rotor']) {
      if (!hasModel(name)) continue;
      const batch = new Batch(group, model(name), lit, { cap: 1, shadow: false });
      batch.add(52, 0, -420, 2.2, { scale: 0.8 });
      batch.end();
    }
  }
  return { group, turntable };
}
