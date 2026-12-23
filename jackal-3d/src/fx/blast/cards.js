// Flat shapes: `Cards` face the camera (flashes, streaks, stars, flames, rays, arcs), `GroundCards`
// lie on the ground (shock rings, light pools, ripples). Hard edges everywhere except GLOW.

import * as THREE from 'three';
import { OPTIONS, ORDER } from '../../config.js';
import { shared } from '../../shade.js';
import { FIRE_RAMP, FLIGHT, instanced, Layer, NONE, PREMULTIPLIED, put } from './layer.js';

export const CARD = { FLASH: 0, STAR: 1, STREAK: 2, FLAME: 3, MUZZLE: 4, RAY: 5, GLOW: 6, PLUS: 7, CHEVRON: 8, SHARD: 9, ARC: 10 };
export const GROUND = { RING: 0, GLOW: 1, RIPPLE: 2, SOLID_RING: 3 };

const cardVertex = /* glsl */`
  attribute vec4 aA; // place, birth
  attribute vec4 aB; // velocity (ARC: vector to its other end), life
  attribute vec4 aC; // size from, to, shape, seed
  attribute vec4 aD; // colour, additive share
  attribute vec4 aE; // edge colour, gravity
  uniform float uTime;
  varying vec2 vQ;
  varying float vU;
  varying float vAge;
  varying float vLeft;
  varying float vSeed;
  varying float vRatio;
  flat varying int vType;
  varying vec3 vColor;
  varying vec3 vEdge;
  varying float vAdd;
  ${FLIGHT}
  void main() {
    float age = uTime - aA.w;
    float u = age / aB.w;
    if (u < 0.0 || u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    int type = int(aC.z + 0.5);
    vQ = position.xy;
    vU = u;
    vAge = age;
    vLeft = aB.w - age;
    vSeed = aC.w;
    vRatio = aC.x / max(1.0, aC.y);
    vType = type;
    vColor = aD.rgb;
    vEdge = aE.rgb;
    vAdd = aD.a;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 eye = cross(right, up);
    float grow = 1.0 - (1.0 - u) * (1.0 - u);
    float grav = aE.a;
    float lift = 26.0; // towards the camera, so the ground and the thing it comes out of do not cut it
    vec3 w;
    if (type == 2 || type == 5 || type == 9) { // along the flight: x = length, y = width
      float drag = type == 2 ? 3.0 : 0.0;
      vec3 p = type == 5 ? aA.xyz : flight(aA.xyz, aB.xyz, drag, grav, age);
      vec3 vel = aB.xyz * exp(-drag * age) - vec3(0.0, grav * age, 0.0);
      vec3 dir = normalize(vel + vec3(1e-4));
      vec3 side = normalize(cross(dir, eye));
      float len = aC.x * (type == 5 ? 0.6 + 0.4 * grow : 1.0 - 0.8 * u);
      w = p + dir * (position.x + (type == 5 ? 1.0 : 0.0)) * len * 0.5 + side * position.y * aC.y * 0.5;
      w.y = max(w.y, 0.5);
    } else if (type == 4) { // muzzle: x starts at the barrel tip
      vec3 dir = normalize(aB.xyz);
      vec3 side = normalize(cross(dir, eye));
      w = aA.xyz + dir * (position.x * 0.5 + 0.44) * aC.x * (0.85 + 0.3 * u) + side * position.y * aC.y * 0.5;
      lift = 12.0;
    } else if (type == 3) { // flame: stands on its foot
      vec3 p = flight(aA.xyz, aB.xyz, 0.0, grav, age);
      w = p + right * position.x * aC.x * 0.5 + up * (position.y * 0.5 + 0.45) * aC.y;
    } else if (type == 10) { // arc of lightning from the place to place + velocity
      vec3 dir = normalize(aB.xyz + vec3(1e-4));
      vec3 side = normalize(cross(dir, eye));
      w = aA.xyz + aB.xyz * (position.x * 0.5 + 0.5) + side * position.y * aC.x * 0.5;
      vRatio = length(aB.xyz) / max(1.0, aC.x);
    } else {
      vec3 p = flight(aA.xyz, aB.xyz, 1.5, grav, age);
      float size = mix(aC.x, aC.y, grow);
      float a = type == 7 || type == 8 ? 0.0 : floor(vSeed * 8.0) * 0.785;
      vec2 r = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy;
      w = p + (right * r.x + up * r.y) * size * 0.5;
      lift = max(26.0, size * 0.6);
    }
    vec4 mv = viewMatrix * vec4(w, 1.0);
    mv.z += lift;
    gl_Position = projectionMatrix * mv;
  }`;

const cardFragment = /* glsl */`
  uniform sampler2D uNoise;
  varying vec2 vQ;
  varying float vU;
  varying float vAge;
  varying float vLeft;
  varying float vSeed;
  varying float vRatio;
  flat varying int vType;
  varying vec3 vColor;
  varying vec3 vEdge;
  varying float vAdd;
  const vec3 CORE = vec3(1.0, 0.988, 0.918);
  ${FIRE_RAMP}
  void main() {
    float r = length(vQ);
    vec3 col = vColor;
    float a = 0.0;
    if (vType == 0) { // flash: a scalloped disc
      float e = 0.90 + 0.08 * sin(atan(vQ.y, vQ.x) * 7.0 + vSeed * 40.0) - r;
      a = step(0.0, e);
      col = mix(vEdge, vColor, step(0.15, e));
    } else if (vType == 1) { // four-point star
      vec2 q = abs(vQ);
      float star = max(1.0 - q.x - q.y * 5.0, 1.0 - q.y - q.x * 5.0);
      star = max(star, 0.62 - (q.x + q.y) * 1.25);
      float e = star - vU * 0.35;
      a = step(0.0, e);
      col = mix(vEdge, vColor, step(0.13, e));
      col = mix(col, CORE, step(0.32, e));
    } else if (vType == 2) { // streak, hot at the head
      float body = (1.0 - abs(vQ.y)) * smoothstep(-1.0, 0.5, vQ.x) * smoothstep(1.0, 0.8, vQ.x);
      a = smoothstep(0.08, 0.3, body);
      col = mix(vEdge, vColor, smoothstep(0.2, 0.5, body));
      col = mix(col, CORE, smoothstep(0.55, 0.8, body) * (1.0 - vU));
    } else if (vType == 3) { // tongue of flame; lives as long as it is told to and dies down in 0.4 to 1.5 s
      vec2 q = vec2(vQ.x, vQ.y * 0.5 + 0.5);
      float n = texture2D(uNoise, vec2(q.x * 0.20 + vSeed * 3.0, q.y * 0.26 - vAge * 0.95 + vSeed)).b;
      float fine = texture2D(uNoise, vec2(q.x * 0.5 - vSeed, q.y * 0.5 - vAge * 1.6)).r;
      float life = vAge + vLeft;
      float strength = smoothstep(0.0, min(0.12, life * 0.2), vAge) * smoothstep(0.0, min(1.5, life * 0.45), vLeft);
      float sway = (fine - 0.5) * 0.5 * q.y;
      float width = q.y < 0.24 ? 0.94 * sqrt(max(0.001, 1.0 - pow(1.0 - q.y / 0.24, 2.0))) : mix(0.94, 0.08, (q.y - 0.24) / 0.76); // a drop: round foot, long tip
      float edge = (1.0 - abs(q.x + sway) / max(0.05, width)) * 0.78 + (n - 0.5) * 0.9 - q.y * 0.42 + 0.14;
      edge -= (1.0 - strength) * (0.35 + q.y * 0.8);
      if (edge < 0.06) discard;
      col = fireRamp(edge * 1.15 + 0.08);
      a = 1.0;
    } else if (vType == 4) { // muzzle: lance and two vents swept back
      vec2 q = vec2(vQ.x * 0.5 + 0.5, vQ.y);
      float wob = 0.82 + 0.36 * fract(vSeed * 5.0 + floor(q.x * 5.0) * 0.37);
      float lance = 1.0 - abs(q.y) / (0.52 * wob * (1.0 - q.x) * smoothstep(-0.06, 0.2, q.x) + 0.015);
      float vent = 1.0 - (abs(q.x - 0.26 + abs(q.y) * 0.22) * 7.0 + 0.22) - abs(q.y) * 0.55;
      float e = max(lance, vent) - vU * 0.4;
      if (e < 0.03) discard;
      col = mix(vEdge, vColor, step(0.16, e));
      col = mix(col, CORE, step(0.42, e));
      a = 1.0;
    } else if (vType == 5) { // ray of a blast
      float w = (1.0 - (vQ.x * 0.5 + 0.5)) * 0.95 + 0.05;
      a = step(abs(vQ.y), w * (1.0 - vU * 0.5));
      col = mix(vColor, vEdge, step(0.1, vQ.x));
    } else if (vType == 6) { // soft glow
      a = pow(max(0.0, 1.0 - r), 2.0) * (1.0 - vU);
    } else if (vType == 7) { // plus sign
      vec2 q = abs(vQ);
      float inside = min(max(q.x - 0.28, q.y - 0.86), max(q.y - 0.28, q.x - 0.86));
      a = step(inside, 0.0) * step(vU, 0.85);
      col = mix(vEdge, vColor, step(inside, -0.12));
    } else if (vType == 8) { // chevron pointing up
      float d = abs(vQ.y - 0.35 + abs(vQ.x) * 0.8);
      a = step(d, 0.26) * step(abs(vQ.x), 0.85) * (1.0 - vU);
      col = mix(vEdge, vColor, step(d, 0.14));
    } else if (vType == 9) { // shard of glass
      float e = 1.0 - abs(vQ.x) - abs(vQ.y);
      a = step(0.0, e) * (1.0 - vU * vU);
      col = mix(vEdge, vColor, step(0.25, e));
    } else { // arc: a jagged line pinned at both ends
      float x = (vQ.x * 0.5 + 0.5) * vRatio * 2.2;
      float cell = floor(x);
      float k = mix(fract(sin(cell * 12.9 + vSeed * 78.0) * 437.0), fract(sin((cell + 1.0) * 12.9 + vSeed * 78.0) * 437.0), x - cell) - 0.5;
      float d = abs(vQ.y - k * 1.3 * (1.0 - vQ.x * vQ.x));
      a = step(d, 0.30 * (1.0 - vU * 0.6));
      col = mix(vEdge, vColor, step(d, 0.20));
      col = mix(col, vec3(1.0), step(d, 0.10));
    }
    gl_FragColor = vec4(col * a, a * (1.0 - vAdd));
  }`;

const groundVertex = /* glsl */`
  attribute vec4 aA; // place, birth
  attribute vec4 aB; // radius from, to, shape, life
  attribute vec4 aC; // colour, alpha
  attribute vec4 aD; // edge colour, seed
  uniform float uTime;
  varying vec2 vQ;
  varying float vU;
  varying float vSeed;
  varying float vRadius;
  varying float vWidth;
  flat varying int vType;
  varying vec4 vColor;
  varying vec3 vEdge;
  void main() {
    float u = (uTime - aA.w) / aB.w;
    if (u < 0.0 || u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vType = int(aB.z + 0.5);
    vU = u;
    vSeed = aD.w;
    vRadius = mix(aB.x, aB.y, 1.0 - (1.0 - u) * (1.0 - u) * (1.0 - u));
    vWidth = vType == 2 ? 2.0 + vRadius * 0.03 : max(vType == 3 ? 5.0 : 2.0, mix(min(13.0, aB.y * 0.12), 2.0, u));
    // The mesh is a thin band; only a pool of light fills the middle.
    float inner = vType == 1 ? 0.0 : max(0.0, 1.0 - 3.0 * vWidth / vRadius);
    vec2 q = position.xy * (position.z > 0.5 ? inner : 1.01);
    vQ = q;
    vColor = aC;
    vEdge = aD.rgb;
    gl_Position = projectionMatrix * viewMatrix * vec4(aA.x + q.x * vRadius, aA.y, aA.z + q.y * vRadius, 1.0);
  }`;

const groundFragment = /* glsl */`
  uniform sampler2D uNoise;
  varying vec2 vQ;
  varying float vU;
  varying float vSeed;
  varying float vRadius;
  varying float vWidth;
  flat varying int vType;
  varying vec4 vColor;
  varying vec3 vEdge;
  void main() {
    float r = length(vQ);
    float a = 0.0;
    float cover = 1.0;
    vec3 col = vColor.rgb;
    if (vType == 0 || vType == 3) { // shock ring: white core, colour, dark edge
      float w = vWidth / vRadius;
      float n = texture2D(uNoise, vQ * 0.4 + vSeed).r - 0.5;
      float d = abs(r - 1.0 + w + n * w * 0.9) / w;
      a = step(d, 1.0) * vColor.a * (vType == 3 ? smoothstep(1.0, 0.8, vU) : 1.0 - vU * vU);
      col = mix(vec3(1.0, 0.99, 0.94), vColor.rgb, step(0.3, d));
      col = mix(col, vEdge, step(0.75, d));
    } else if (vType == 1) { // light on the ground
      a = pow(max(0.0, 1.0 - r), 2.0) * (1.0 - vU) * vColor.a;
      cover = 0.0;
    } else { // ripple on water, broken into arcs
      float n = texture2D(uNoise, vQ * 0.35 + vSeed).r;
      float d = abs(r - 0.93) * vRadius;
      a = step(d, mix(3.0, 1.0, vU)) * step(0.36 + vU * 0.25, n) * vColor.a * (1.0 - vU * 0.6);
    }
    gl_FragColor = vec4(col * a, a * cover);
  }`;

function quad() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

/** Unit circle as a band: z = 1 marks the inner vertices, which the shader pulls in as far as needed. */
function band(sides = 32) {
  const points = [];
  const index = [];
  for (let i = 0; i <= sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    points.push(Math.cos(a), Math.sin(a), 0, Math.cos(a), Math.sin(a), 1);
    if (i < sides) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setIndex(index);
  return g;
}

export class Cards extends Layer {
  constructor(scene) {
    super(scene, instanced(quad()), new THREE.ShaderMaterial({ ...PREMULTIPLIED, uniforms: shared, vertexShader: cardVertex, fragmentShader: cardFragment }), {
      cap: OPTIONS.touch ? 640 : 1024, attrs: ['aA', 'aB', 'aC', 'aD', 'aE'], order: ORDER.GLOW,
    });
  }

  /**
   * from/to: size at birth and death. STREAK, RAY, MUZZLE: length and width. FLAME: width and height, and it
   * burns for its whole life. ARC: velocity is the vector to its other end, from = width.
   * color inside, edge outside. add 1 = only adds light.
   */
  add(type, x, y, z, vx, vy, vz, from, to, life, color, edge = color, { delay = 0, grav = 0, add = 0 } = NONE) {
    const born = this.now + delay;
    const o = this.slot(born + life);
    const a = this.data;
    put(a, o, x, y, z, born);
    put(a, o + 4, vx, vy, vz, life);
    put(a, o + 8, from, to, type, Math.random());
    put(a, o + 12, color[0], color[1], color[2], add);
    put(a, o + 16, edge[0], edge[1], edge[2], grav);
  }
}

export class GroundCards extends Layer {
  constructor(scene) {
    super(scene, instanced(band()), new THREE.ShaderMaterial({ ...PREMULTIPLIED, uniforms: shared, vertexShader: groundVertex, fragmentShader: groundFragment }), {
      cap: 96, attrs: ['aA', 'aB', 'aC', 'aD'], order: ORDER.MARKERS,
    });
  }

  /** from/to are radii. RING thins out, SOLID_RING stays 5 units wide, GLOW only adds light. */
  add(type, x, y, z, from, to, life, color, edge = color, alpha = 1, delay = 0) {
    const born = this.now + delay;
    const o = this.slot(born + life);
    const a = this.data;
    put(a, o, x, y, z, born);
    put(a, o + 4, from, to, type, life);
    put(a, o + 8, color[0], color[1], color[2], alpha);
    put(a, o + 12, edge[0], edge[1], edge[2], Math.random());
  }
}
