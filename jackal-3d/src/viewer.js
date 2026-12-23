// Model sheet: shows models from models/*.glb with the game's own shader, sun, shadow and camera.
//
//   viewer.html?m=tank.body,tank.turret:a=0.5        parts drawn together (a = extra heading)
//   viewer.html?m=rifle:stride=1&sheet=run           per-part options: x y z a scale stride phase
//                                                    recoil flash spin steer char open tilt roll
//   viewer.html?rig=jeep:vulcan:5:4:3                 a vehicle with its gun and hull, gun and launcher levels;
//                                                    several, split by ";", stand side by side with sheet=line
//   sheet = model (default) | run (walk cycle) | line (every named part side by side)
//
// tools/capture.mjs --page viewer.html --query "m=tank.body,tank.turret" --size 1600x900 --out a.jpg

import * as THREE from 'three';
import { CAMERA, OPTIONS, SUN } from './config.js';
import { FAMILIES, loadLibrary, model } from './library.js';
import { Batch, createLitMaterial, createOutlineMaterial } from './materials.js';
import { noiseTexture } from './noise.js';
import { RING_X, VEHICLE } from './units/specs.js';
import { rigOf } from './units/rigs.js';
import { LightPool, setUpRenderer, SHADE, SHADOW_FRAGMENT, SHADOW_VERTEX, shared, surfaceMaterial } from './shade.js';

const query = new URLSearchParams(location.search);
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
setUpRenderer(renderer);
renderer.autoClear = false;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(20, 1, 200, 9000);
const sun = new THREE.DirectionalLight(0xffffff, 1);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.8;
sun.position.set(...SUN).normalize().multiplyScalar(900);
Object.assign(sun.shadow.camera, { left: -230, right: 230, top: 230, bottom: -230, near: 100, far: 1700 });
scene.add(sun, sun.target);
shared.uNoise.value = noiseTexture();
const lights = new LightPool();

const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), surfaceMaterial({
  vertexShader: `${SHADOW_VERTEX}${SHADE}
    varying vec3 vWorld;
    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      vWorld = world.xyz;
      projectShadow(world, vec3(0.0, 1.0, 0.0));
      gl_Position = projectionMatrix * viewMatrix * world;
    }`,
  fragmentShader: `${SHADOW_FRAGMENT}${SHADE}
    varying vec3 vWorld;
    void main() {
      vec4 n = texture2D(uNoise, vWorld.xz / 260.0);
      vec4 g = texture2D(uNoise, vWorld.zx / 61.0);
      vec3 sand = mix(vec3(0.43, 0.267, 0.106), vec3(0.64, 0.424, 0.185), n.r) * (0.84 + 0.32 * g.g);
      vec3 lit = sand * (uSunColor * uSunDir.y * sunShadow() + ambient(vec3(0.0, 1.0, 0.0)) + poolLight(vWorld, vec3(0.0, 1.0, 0.0)));
      gl_FragColor = vec4(lit, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}));
ground.receiveShadow = true;
scene.add(ground);

await loadLibrary(query.has('family') ? query.get('family').split(',') : FAMILIES);
const lit = createLitMaterial();
const ink = OPTIONS.outline ? createOutlineMaterial() : null;

let parts = [];
function show(spec) {
  for (const p of parts) for (const m of p.batch.meshes) scene.remove(m);
  parts = spec.split(',').filter(Boolean).map(text => {
    const [name, ...rest] = text.split(':');
    const opt = Object.fromEntries(rest.map(r => {
      const [k, v] = r.split('=');
      return [k, Number(v)];
    }));
    return { name, opt, batch: new Batch(scene, model(name), lit, { cap: 16, outline: ink }) };
  });
  const span = Math.max(...parts.map(p => p.batch.mesh.geometry.boundingSphere.radius + p.batch.mesh.geometry.boundingSphere.center.length()));
  parts.span = span;
  document.getElementById('label').textContent = parts.map(p => {
    const g = p.batch.mesh.geometry;
    return `${p.name}  ${(g.index.count / 3).toLocaleString()} tris, outline ${((g.userData.inkCount ?? 0) / 3).toLocaleString()}`;
  }).join('\n');
}

let clock = 0;
function place(heading, extra = {}) {
  parts.forEach((p, i) => {
    const { x = 0, y = 0, z = 0, dz = 0, a = 0, g, ...opt } = { ...p.opt, ...(typeof extra === 'function' ? extra(p, i) : extra) };
    const c = Math.cos(heading);
    const s = Math.sin(heading);
    p.batch.begin();
    p.batch.add(x * c - (z + dz) * s, y, x * s + (z + dz) * c, heading + a, { spin: clock * 3, phase: clock * 40, ...opt });
    p.batch.end();
  });
}

/** A part that stands off its rig's centre, after the rig turned on the spot by a. */
function turned(p, a) {
  const { x = 0 } = p.opt;
  return { x: x * Math.cos(a), dz: x * Math.sin(a) };
}

function look(pitch, yaw, width, target) {
  const t = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
  const d = width / 2 / t;
  const p = pitch * Math.PI / 180;
  const w = yaw * Math.PI / 180;
  camera.position.set(target[0] + Math.sin(w) * Math.cos(p) * d, target[1] + Math.sin(p) * d, target[2] + Math.cos(w) * Math.cos(p) * d);
  camera.lookAt(...target);
}

function cell(x, y, w, h, heading, pitch, yaw, width, extra) {
  place(heading, extra);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  look(pitch, yaw, width, [0, Math.min(14, parts.span * 0.2), 0]);
  camera.updateMatrixWorld();
  renderer.setViewport(x, innerHeight - y - h, w, h);
  renderer.setScissor(x, innerHeight - y - h, w, h);
  renderer.render(scene, camera);
}

const N = -Math.PI / 2;
function draw() {
  shared.uTime.value = clock;
  lights.frame(clock, { x: 0, z: 0 });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.setScissorTest(false);
  renderer.clear();
  renderer.setScissorTest(true);
  renderer.info.reset();
  const W = innerWidth;
  const H = innerHeight;
  const sheet = query.get('sheet') ?? 'model';
  const wide = parts.span * 2.5;
  if (sheet === 'run') {
    const n = 6;
    for (let i = 0; i < n; i++) {
      cell((W / n) * i, 0, W / n, H / 2, Math.PI / 2, CAMERA.pitch, 0, wide, { stride: 1, phase: (i / n) * Math.PI * 2 });
      cell((W / n) * i, H / 2, W / n, H / 2, 0, 18, 0, wide, { stride: 1, phase: (i / n) * Math.PI * 2 });
    }
    return;
  }
  if (sheet === 'line') {
    const gap = Number(query.get('gap')) || parts.span * 2.1;
    const group = (p, i) => p.opt.g ?? i;
    const count = group(parts.at(-1), parts.length - 1) + 1;
    const row = (p, i) => ({ z: (group(p, i) - (count - 1) / 2) * gap });
    const lean = Number(query.get('lean')) || 0.6;
    cell(0, 0, W, H / 2, Math.PI / 2, CAMERA.pitch, 0, gap * count * 1.04, row);
    cell(0, H / 2, W, H / 2, Math.PI / 2, 30, 0, gap * count * 1.04, (p, i) => ({ ...row(p, i), a: -lean, ...turned(p, -lean) }));
    return;
  }
  // Left to right: game camera facing up / right / down the screen, then two free close-ups.
  // The strip on the far left is the true size on a 540 px wide screen.
  const s = 150;
  const cw = (W - s) / 3;
  const ch = H / 2;
  [N, 0, Math.PI / 2, 2.4].forEach((a, i) => cell(0, (H / 4) * i, s, H / 4, a, CAMERA.pitch, 0, s * (CAMERA.viewWidth / 540)));
  cell(s, 0, cw, ch, N, CAMERA.pitch, 0, wide);
  cell(s + cw, 0, cw, ch, 0.35, CAMERA.pitch, 0, wide);
  cell(s + cw * 2, 0, cw, ch, Math.PI / 2 + 0.3, CAMERA.pitch, 0, wide);
  cell(s, ch, cw, ch, 0.9, 26, 0, wide * 0.86);
  cell(s + cw, ch, cw, ch, 0, 12, 0, wide * 0.86);
  cell(s + cw * 2, ch, cw, ch, -2.3, 34, 0, wide * 0.86);
}

/** "jeep:vulcan:5:4:3" as a list of parts; g = its place in the line. */
function rigSpec(text, g) {
  const [vehicle, mainGun, hullLv, gunLv, heavyLv] = text.split(':');
  const rig = rigOf({ vehicle, mainGun, hullLv: +hullLv, gunLv: +gunLv, heavyLv: +heavyLv });
  return `${rig.hull}:g=${g},${rig.gun}:x=${RING_X}:y=${VEHICLE[vehicle].ring}:g=${g}`;
}

show(query.has('rig') ? query.get('rig').split(';').map(rigSpec).join(',') : query.get('m') ?? 'tank.body,tank.turret');
let held = false;
function tick() {
  requestAnimationFrame(tick);
  if (held) return;
  clock += 1 / 60;
  draw();
}
requestAnimationFrame(tick);

globalThis.jackal3d = {
  renderer, scene, sun, shared, lights, show, world: { frame: 0 },
  hold() { held = true; },
  advance(n = 1) {
    clock += n / 60;
    this.world.frame += n;
    draw();
  },
};
