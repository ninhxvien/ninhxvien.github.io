// Everything painted on the ground for the player to read: rings, danger discs, lanes, shadows of
// falling things, light under a shot. One strip of geometry bends into a ring or stays a lane, so
// a thin ring only shades the pixels of its line.

import * as THREE from 'three';
import { ORDER } from '../../config.js';
import { shared } from '../../shade.js';
import { LiveLayer } from './layer.js';

const SEGMENTS = 40;
const M = { RING: 0, DISC: 1, GLOW: 2, SHADOW: 3, WEB: 4, LANE: 10, BURN: 11 };

const vertex = /* glsl */`
  varying vec2 vS;     // ring: radius, angle; lane: distance along, across
  varying vec2 vWorld;
  varying vec4 vColor;
  flat varying vec4 vShape; // outer/length, inner/width, kind, param
  flat varying vec4 vMore;
  void main() {
    vShape = aB;
    vColor = aC;
    vMore = aD;
    vec2 l;
    if (aB.z < 9.5) {
      float th = (position.x * 2.0 - 1.0) * aD.w;
      float r = mix(aB.y, aB.x, position.y);
      vS = vec2(r, th);
      l = vec2(cos(th + aA.w), sin(th + aA.w)) * r;
    } else {
      vS = vec2(position.x * aB.x, (position.y - 0.5) * aB.y);
      l = vec2(vS.x * cos(aA.w) - vS.y * sin(aA.w), vS.x * sin(aA.w) + vS.y * cos(aA.w));
    }
    vWorld = aA.xz + l;
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld.x, aA.y, vWorld.y, 1.0);
  }`;

const fragment = /* glsl */`
  uniform float uTime;
  uniform sampler2D uNoise;
  varying vec2 vS;
  varying vec2 vWorld;
  varying vec4 vColor;
  flat varying vec4 vShape;
  flat varying vec4 vMore;
  const vec3 INK = vec3(0.09, 0.067, 0.094);
  void main() {
    float px = length(vec2(dFdx(vS.x), dFdy(vS.x))) + 1e-4;
    vec3 c = vColor.rgb;
    float a = 0.0;
    float cover = 1.0;
    float kind = vShape.z;
    if (kind < 0.5) { // ring, solid or in dashes, with a dark edge
      float mid = (vShape.x + vShape.y) * 0.5;
      float half_ = (vShape.x - vShape.y) * 0.5 - px * 0.5;
      float d = abs(vS.x - mid) - half_;
      if (vMore.x > 0.5) {
        float seg = 6.28319 / vMore.x;
        float at = abs(mod(vS.y + vMore.z, seg) - seg * 0.5);
        d = max(d, (at - seg * 0.5 * vMore.y) * mid);
      }
      float edge = min(1.5, half_ * 0.5);
      a = clamp(0.5 - d / px, 0.0, 1.0);
      c = mix(INK, mix(c, vec3(1.0, 0.99, 0.93), vShape.w * step(d, -half_ * 0.55)), clamp(0.5 - (d + edge) / px, 0.0, 1.0));
    } else if (kind < 1.5) { // danger disc: strongest at the rim, slanted hatching that crawls
      float k = vS.x / vShape.x;
      float hatch = step(0.5, fract((vWorld.x + vWorld.y) / 15.0 + uTime * 0.9));
      a = (0.45 + 0.30 * step(0.55, k) + 0.25 * step(0.8, k)) * (0.72 + 0.28 * hatch) * step(k, 1.0);
      a *= mix(1.0, 1.75, step(k, vShape.w)); // the part that has filled up
    } else if (kind < 2.5) { // light
      float k = max(0.0, 1.0 - vS.x / vShape.x);
      a = k * k;
      cover = 0.0;
    } else if (kind < 3.5) { // shadow of something in the air
      a = smoothstep(1.0, 0.72, vS.x / vShape.x);
    } else if (kind < 4.5) { // spider web: nine spokes, threads that sag between them
      float seg = 6.28319 / 9.0;
      float u = abs(fract((vS.y + vMore.z) / seg) * 2.0 - 1.0); // 1 on a spoke, 0 between two
      float sag = 1.0 - 0.2 * (1.0 - u * u);
      float ringAt = vS.x / (vShape.x * sag) * 4.0;
      float thread = abs(fract(ringAt + 0.5) - 0.5) / 4.0 * vShape.x * sag;
      float d = min(thread, (1.0 - u) * 0.5 * seg * vS.x);
      float inside = step(ringAt, 4.0 + 2.0 / vShape.x);
      float line = clamp((1.7 - d) / px + 0.5, 0.0, 1.0);
      float edge = clamp((3.0 - d) / px + 0.5, 0.0, 1.0);
      a = inside * max(0.26, edge * 0.8 + line * 0.2);
      c = mix(mix(c, INK, edge * 0.55), c, line);
    } else if (kind < 10.5) { // lane: border, moving chevrons, filled part
      float across = abs(vS.y);
      float side = vShape.y * 0.5 - across;
      float ends = min(vS.x, vShape.x - vS.x);
      float inside = min(side, ends);
      float arrow = step(0.62, fract((vS.x + across * 0.7) / 44.0 - uTime * vMore.y));
      float fill = step(vS.x, vShape.x * vShape.w);
      a = 0.16 + 0.12 * fill + 0.20 * arrow * step(across, vShape.y * 0.36) + 0.12 * step(side, 12.0);
      a = mix(a, 0.95, step(inside, 3.6));
      c = mix(c, INK, step(inside, 1.3) * 0.85);
    } else { // ground heated by a beam
      float n = texture2D(uNoise, vWorld / 70.0 + uTime * 0.3).r;
      float k = 1.0 - abs(vS.y) / (vShape.y * 0.5);
      k *= smoothstep(0.0, 30.0, vS.x) * smoothstep(0.0, 30.0, vShape.x - vS.x);
      a = smoothstep(0.1, 0.9, k * (0.65 + 0.7 * n));
      cover = 0.25;
    }
    a *= vColor.a;
    if (a < 0.004) discard;
    gl_FragColor = vec4(c * a, a * cover);
  }`;

function strip() {
  const g = new THREE.InstancedBufferGeometry();
  const at = [];
  const index = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    at.push(i / SEGMENTS, 0, 0, i / SEGMENTS, 1, 0);
    if (i < SEGMENTS) index.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  return g;
}

export class Marks {
  /** onTop: seen through smoke and vehicles, for warnings that must never be hidden. */
  constructor(scene, { onTop = false, cap = 160 } = {}) {
    this.y = onTop ? 4 : 2.6;
    this.layer = new LiveLayer(scene, {
      cap, geometry: strip(), vertex, fragment, uniforms: shared, depthTest: !onTop, order: onTop ? ORDER.GLOW + 1 : ORDER.MARKERS,
    });
  }

  begin() {
    this.layer.begin();
  }

  end() {
    this.layer.end();
  }

  /** Ring of `width` whose outer edge is at `radius`. dashes 0 = closed; shine 0..1 = white middle. */
  ring(x, z, radius, width, color, alpha = 1, shine = 0) {
    this.layer.put(0, x, this.y, z, 0, radius, Math.max(0, radius - width), M.RING, shine, color[0], color[1], color[2], alpha, 0, 1, 0, Math.PI);
  }

  dashes(x, z, radius, width, color, alpha, count, duty, turn = 0, shine = 0) {
    this.layer.put(0, x, this.y, z, 0, radius, Math.max(0, radius - width), M.RING, shine, color[0], color[1], color[2], alpha, count, duty, turn, Math.PI);
  }

  /** Part of a ring around `angle`, `span` radians to each side. */
  arc(x, z, radius, width, color, alpha, angle, span, shine = 0) {
    this.layer.put(0, x, this.y, z, angle, radius, Math.max(0, radius - width), M.RING, shine, color[0], color[1], color[2], alpha, 0, 1, 0, span);
  }

  /** Danger area; filled 0..1 grows a stronger inner disc. span < PI makes it a slice around angle. */
  disc(x, z, radius, color, alpha, filled = 0, angle = 0, span = Math.PI) {
    this.layer.put(0, x, this.y - 0.4, z, angle, radius, 0, M.DISC, filled, color[0], color[1], color[2], alpha, 0, 0, 0, span);
  }

  /** A spider web of this radius, turned by `turn`. */
  web(x, z, radius, color, alpha, turn = 0) {
    this.layer.put(0, x, this.y - 0.8, z, 0, radius, 0, M.WEB, 0, color[0], color[1], color[2], alpha, 0, 0, turn, Math.PI);
  }

  glow(x, z, radius, color, alpha) {
    this.layer.put(0, x, this.y - 1.2, z, 0, radius, 0, M.GLOW, 0, color[0], color[1], color[2], alpha, 0, 0, 0, Math.PI);
  }

  /** From (x, z) along angle. filled 0..1 runs forward; speed = chevrons per second. */
  lane(x, z, angle, length, width, color, alpha, filled = 0, speed = 1.6) {
    this.layer.put(0, x, this.y - 0.2, z, angle, length, width, M.LANE, filled, color[0], color[1], color[2], alpha, 0, speed, 0, 0);
  }

  burn(x, z, angle, length, width, color, alpha) {
    this.layer.put(0, x, this.y - 0.6, z, angle, length, width, M.BURN, 0, color[0], color[1], color[2], alpha, 0, 0, 0, 0);
  }
}
