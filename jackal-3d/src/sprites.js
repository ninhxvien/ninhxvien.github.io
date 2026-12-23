// Bright flat shapes in the air that are rebuilt every frame: rounds in flight, exhaust, muzzle
// flashes, beams, life bars. Drawn on top of everything, because a round the player cannot see is a
// round the player cannot dodge. The layers of ground markers (`marks`, `alerts`) live here too, so
// one begin() and one end() per frame serve every live shape.

import * as THREE from 'three';
import { LiveLayer } from './fx/shot/layer.js';
import { Marks } from './fx/shot/marks.js';
import { ORDER } from './config.js';
import { shared } from './shade.js';

/** Shapes. The first ten lie along a direction in space, the others face the camera. */
export const S = {
  TRACER: 0, BOLT: 1, FLAME: 2, JET: 3, MUZZLE: 4, TRAIL: 5, BEAM: 6, LINE: 7, SHELL: 8, ROUND: 9, BAR: 10, GLOW: 11, DOME: 12, SPARKLE: 13,
};
/** Which goes on top: what the player fires, then what is fired at the player, then life bars. */
export const OVER = { MINE: 0, HOSTILE: 1, BARS: 2 };
/** Colour ramps of FLAME, MUZZLE and BEAM. */
export const HEAT = { FIRE: 0, PLASMA: 1, HOSTILE: 2 };

const vertex = /* glsl */`
  uniform float uTime;
  varying vec2 vP;            // units from the centre
  flat varying vec2 vHalf;    // half length, half width
  flat varying int vKind;
  flat varying vec4 vColor;
  flat varying vec4 vMore;    // param, age 0..1, seed, spare
  void main() {
    vKind = int(aB.z + 0.5);
    vHalf = aB.xy * 0.5;
    vColor = aC;
    vMore = vec4(aB.w, aD.y, aD.z, aD.w);
    float pad = vKind == 10 ? 0.0 : vKind == 0 || vKind == 8 || vKind == 9 || vKind == 1 ? 5.0 : 1.0;
    vP = position.xy * (vHalf + pad);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 at;
    if (vKind < 10) {
      float level = cos(aD.x);
      vec3 dir = vec3(cos(aA.w) * level, sin(aD.x), sin(aA.w) * level);
      vec3 side = normalize(cross(dir, cross(right, up)) + vec3(1e-5));
      at = aA.xyz + dir * vP.x + side * vP.y;
    } else {
      at = aA.xyz + right * vP.x + up * vP.y;
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  }`;

const fragment = /* glsl */`
  uniform float uTime;
  uniform sampler2D uNoise;
  varying vec2 vP;
  flat varying vec2 vHalf;
  flat varying int vKind;
  flat varying vec4 vColor;
  flat varying vec4 vMore;
  const vec3 INK = vec3(0.09, 0.067, 0.094);
  const vec3 CREAM = vec3(1.0, 0.988, 0.918);
  const vec3 RED = vec3(0.886, 0.157, 0.133);
  const vec3 BLOOD = vec3(0.541, 0.071, 0.110);

  float px;
  /** 1 inside a shape (d < 0), with one pixel of smoothing. */
  float cut(float d) { return clamp(0.5 - d / px, 0.0, 1.0); }
  float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }

  /** Hard colour steps from the heart of a flame (1) to its rim (0). */
  vec3 heat(float h, float family) {
    if (family < 0.5) return h > 0.74 ? CREAM : h > 0.54 ? vec3(1.0, 0.91, 0.478) : h > 0.36 ? vec3(1.0, 0.722, 0.204) : h > 0.18 ? vec3(0.98, 0.486, 0.118) : vec3(0.82, 0.22, 0.09);
    if (family < 1.5) return h > 0.66 ? vec3(0.95, 1.0, 1.0) : h > 0.42 ? vec3(0.66, 0.97, 1.0) : h > 0.2 ? vec3(0.27, 0.86, 1.0) : vec3(0.09, 0.45, 0.72);
    return h > 0.62 ? vec3(1.0, 0.97, 0.92) : h > 0.42 ? vec3(1.0, 0.52, 0.44) : h > 0.16 ? RED : BLOOD;
  }

  /** Sideways offset of a lightning bolt at s units along it; jumps to a new shape 30 times a second. */
  float zigzag(float s, float step_, float seed) {
    float k = floor(uTime * 30.0) * 3.7 + seed * 91.0;
    float i = floor(s / step_);
    return mix(hash(i + k), hash(i + 1.0 + k), s / step_ - i) - 0.5;
  }

  /** Tapered spike from the origin along dir: 1 on its axis, 0 at its rim. */
  float spike(vec2 q, vec2 dir, float len, float wide) {
    float along = dot(q, dir) / len;
    if (along < -0.05 || along > 1.0) return 0.0;
    float across = abs(q.x * dir.y - q.y * dir.x);
    return 1.0 - across / (wide * (1.0 - along) * smoothstep(-0.05, 0.22, along) + 0.01);
  }

  void main() {
    px = length(vec2(dFdx(vP.y), dFdy(vP.y))) + 1e-4;
    vec2 H = vHalf;
    vec3 c = vColor.rgb;
    float along = vP.x / (2.0 * H.x) + 0.5; // 0 at the back, 1 at the front
    float param = vMore.x;
    float age = vMore.y;
    float seed = vMore.z;
    vec3 col = c;
    float a = 0.0;
    vec3 light = vec3(0.0); // added on top of what is behind

    if (vKind == 0) { // tracer of the player: blunt hot head, long tapering tail
      float R = H.y;
      float d = length(vec2(max(vP.x - H.x + R, 0.0), vP.y)) - R * mix(0.12, 1.0, smoothstep(-0.05, 0.72, along));
      d = max(d, -H.x - vP.x);
      a = cut(d);
      vec3 tail = c * vec3(0.98, 0.56, 0.30);
      col = mix(tail, c, step(0.40, along));
      float heart = length(vec2(max(vP.x - H.x + R * 1.25, 0.0) - max(H.x * 0.10 - vP.x, 0.0) * 0.45, vP.y)) - R * 0.41;
      col = mix(col, CREAM, cut(heart));
      col = mix(c * vec3(0.50, 0.21, 0.13), col, cut(d + 1.0)); // edge in a dark shade of its own colour
      float halo = max(0.0, 1.0 - max(d, 0.0) / 5.0);
      light = c * halo * halo * 0.42 * smoothstep(0.1, 0.7, along);
    } else if (vKind == 1) { // plasma bolt
      float body = smoothstep(0.0, 0.60, along) * sqrt(smoothstep(1.0, 0.72, along));
      float y = abs(vP.y - zigzag(vP.x, 8.0, seed) * H.y * 1.25 * smoothstep(1.0, 0.55, along));
      float d = y - H.y * body;
      a = cut(d);
      col = mix(vec3(0.05, 0.22, 0.42), c * vec3(0.32, 0.68, 0.86), cut(d + 1.0));
      col = mix(col, c, cut(y - H.y * 0.62 * body));
      col = mix(col, vec3(0.97, 1.0, 1.0), cut(y - H.y * 0.30 * body));
      float halo = max(0.0, 1.0 - max(d, 0.0) / 5.0);
      light = c * halo * halo * 0.5 * body;
    } else if (vKind == 2 || vKind == 3) { // exhaust flame; the long jet of the flame gun
      if (along > 1.0) discard;
      float jet = float(vKind - 2);
      float speed = mix(3.2, 4.6, jet);
      vec2 at = vec2(along * mix(0.30, 0.55, jet) - uTime * speed, vP.y / H.y * 0.16 + seed);
      float n = texture2D(uNoise, at).r - 0.5;
      float n2 = texture2D(uNoise, at * vec2(2.3, 1.9) + 0.37).b - 0.5;
      float wide = jet > 0.5 ? mix(0.34, 0.92, along) : (0.55 + 0.9 * along) * (1.0 - along) * 1.35;
      float e = 1.0 - abs(vP.y / H.y + n * 0.9 * along) / wide;
      e += (n * 0.7 + n2 * 0.6) * (0.25 + along) - (jet > 0.5 ? smoothstep(0.45, 1.0, along) * 1.25 : along * 0.25);
      e *= smoothstep(-0.01, 0.03, along);
      if (e < 0.04) discard;
      a = 1.0;
      col = heat(e * mix(0.75, 0.6, jet) + (1.0 - along) * mix(0.42, 0.5, jet), param);
    } else if (vKind == 4) { // muzzle flash: a lance and two vents swept back, three cuts of it
      vec2 q = vec2(vP.x + H.x * 0.70, vP.y);
      float cutOf = floor(seed * 3.0);
      float grow = 1.0 - 0.35 * age;
      float len = H.x * 1.66 * grow;
      float e = spike(q, vec2(1.0, 0.0), len, H.y * 0.62);
      float lean = 1.02 + 0.22 * cutOf;
      float far = H.y * (1.02 - 0.12 * cutOf) * grow;
      e = max(e, spike(q, vec2(cos(lean), sin(lean)), far, H.y * 0.30));
      e = max(e, spike(q, vec2(cos(lean), -sin(lean)), far, H.y * 0.30));
      e = max(e, spike(q, vec2(cos(0.42 + 0.1 * cutOf), sin(0.42 + 0.1 * cutOf)), len * 0.62, H.y * 0.26));
      e = max(e, spike(q, vec2(cos(0.50 - 0.1 * cutOf), -sin(0.50 - 0.1 * cutOf)), len * (0.45 + 0.12 * cutOf), H.y * 0.26));
      e = max(e, 1.0 - length(q - vec2(H.y * 0.18, 0.0)) / (H.y * 0.46 * grow));
      e -= age * 0.22;
      if (e < 0.02) discard;
      a = 1.0;
      col = heat(e * 1.5 + 0.12, param);
    } else if (vKind == 5) { // trail of light: along runs from its end to the thing that leaves it
      float d = abs(vP.y) - H.y * (0.15 + 0.85 * along);
      a = cut(d) * smoothstep(0.0, 0.55, along) * vColor.a;
      col = mix(c, CREAM, cut(d + H.y * 0.62) * param);
      gl_FragColor = vec4(col * a, a * 0.7);
      return;
    } else if (vKind == 6) { // beam: age = how much of its width is left
      float n = texture2D(uNoise, vec2(vP.x * 0.006 - uTime * 5.0, seed + vP.y * 0.004)).r;
      float ends = smoothstep(-H.x, -H.x + H.y * 1.6, vP.x);
      float R = H.y * age * (0.80 + 0.34 * n) * mix(0.45, 1.0, ends);
      float d = length(vec2(max(vP.x - H.x + R, 0.0), vP.y)) - R; // round where it strikes
      if (d > px) discard;
      a = cut(d);
      col = mix(INK, BLOOD, cut(d + 1.2));
      col = mix(col, RED, cut(d + R * 0.20));
      col = mix(col, vec3(1.0, 0.54, 0.36), cut(d + R * 0.42));
      col = mix(col, CREAM, cut(d + R * (0.56 + 0.10 * sin(vP.x * 0.12 - uTime * 60.0))));
    } else if (vKind == 7) { // aim line; param 0..1 = how close the shot is
      float dash = mix(step(0.42, fract(vP.x / 13.0 - uTime * 3.0)), 1.0, step(0.78, param));
      float d = abs(vP.y) - H.y * mix(0.45, 1.0, param);
      float blink = param < 0.78 ? 1.0 : 0.45 + 0.55 * step(0.5, fract(uTime * 14.0));
      a = cut(d) * dash * blink * vColor.a;
      col = mix(c, CREAM, cut(d + H.y * 0.7) * step(0.78, param));
    } else if (vKind == 8) { // heavy hostile shell: long capsule; param 1 = a ball of web in its own colour
      vec3 skin = param > 0.5 ? vColor.rgb : RED;
      vec3 shade = param > 0.5 ? vColor.rgb * 0.62 : BLOOD;
      float R = H.y;
      float d = length(vec2(max(abs(vP.x) - H.x + R, 0.0), vP.y)) - R;
      a = cut(d);
      col = mix(skin, shade, step(0.25, vP.y / R) * step(d, -1.0));
      if (param < 0.5) col = mix(col, vec3(1.0, 0.55, 0.45), cut(d + R * 0.42));
      col = mix(col, vec3(1.0, 0.985, 0.94), cut(d + R * 0.54));
      col = mix(INK, col, cut(d + 1.3));
      float halo = max(0.0, 1.0 - max(d, 0.0) / 5.0);
      light = skin * halo * halo * (param > 0.5 ? 0.25 : 0.6);
    } else if (vKind == 9) { // hostile round: white heart, red ball, ink edge, short tail
      float R = H.y;
      vec2 q = vec2(vP.x - H.x + R, vP.y);
      float r = length(q);
      float back = q.x < 0.0 ? abs(q.y) - R * 0.78 * (1.0 + q.x / (2.0 * H.x - R)) : 1e3;
      float d = min(r - R, back);
      float beat = sin(uTime * 22.0 + seed * 40.0) * R * 0.05;
      a = cut(d);
      col = mix(RED, BLOOD, clamp(step(R * 0.42, dot(q, vec2(-0.5, 0.86))) + step(q.x, -R * 0.86), 0.0, 1.0));
      col = mix(col, vec3(1.0, 0.55, 0.45), cut(r - R * 0.60 - beat));
      col = mix(col, vec3(1.0, 0.985, 0.94), cut(r - R * 0.48 - beat));
      col = mix(INK, col, cut(d + 1.2));
      float halo = max(0.0, 1.0 - max(d, 0.0) / 5.0);
      light = RED * halo * halo * 0.6;
    } else if (vKind == 10) { // life bar
      vec2 e = H - abs(vP);
      float filled = step(along, param);
      col = mix(vec3(0.24, 0.10, 0.11), c * (1.0 + 0.25 * step(0.0, vP.y)), filled);
      col = mix(vec3(0.07, 0.06, 0.07), col, step(1.2, min(e.x, e.y)));
      a = 1.0;
    } else if (vKind == 11) { // round glow
      float k = max(0.0, 1.0 - length(vP) / H.y);
      light = c * k * k * vColor.a;
    } else if (vKind == 12) { // shield: a shell of hexagons on the side that was hit; param = screen angle
      float r = length(vP) / H.y;
      vec2 dir = vec2(cos(param), sin(param));
      float side = dot(vP / max(length(vP), 0.01), dir);
      float reach = smoothstep(0.05, 0.75, side) * step(r, 1.0);
      vec2 h = vP / 9.0;
      vec2 s = vec2(1.0, 1.732);
      vec2 g1 = mod(h, s) - s * 0.5;
      vec2 g2 = mod(h - s * 0.5, s) - s * 0.5;
      vec2 g = dot(g1, g1) < dot(g2, g2) ? g1 : g2;
      float cell = max(abs(g.x), dot(abs(g), vec2(0.5, 0.866)));
      float rim = step(0.90, r);
      float web = step(0.40, cell) * smoothstep(0.35, 0.95, r);
      a = reach * (1.0 - age) * max(rim, max(web * 0.85, smoothstep(0.45, 1.0, r) * 0.35));
      col = mix(vec3(0.13, 0.62, 0.84), c, max(rim, web));
      col = mix(col, vec3(1.0), rim * step(age, 0.4));
    } else { // four-pointed glint
      vec2 q = abs(vP) / H.y;
      float e = max(1.0 - q.x - q.y * 6.0, 1.0 - q.y - q.x * 6.0);
      a = step(0.0, e);
      col = mix(c, CREAM, step(0.25, e));
    }
    a *= vColor.a;
    gl_FragColor = vec4(col * a + light * (1.0 - a), a);
  }`;

function quad() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

const WHITE = [1, 1, 1];
const NONE = Object.freeze({});

export class Sprites {
  constructor(scene) {
    this.marks = new Marks(scene); // on the ground, behind units
    this.alerts = new Marks(scene, { onTop: true, cap: 64 }); // warnings, above smoke and vehicles
    this.layer = new LiveLayer(scene, {
      cap: 320, geometry: quad(), vertex, fragment, uniforms: shared, depthTest: false, order: ORDER.SHOTS, buckets: 3,
    });
  }

  begin() {
    this.marks.begin();
    this.alerts.begin();
    this.layer.begin();
  }

  end() {
    this.marks.end();
    this.alerts.end();
    this.layer.end();
  }

  /** Life bars and other shapes that face the camera. */
  add(kind, x, y, z, w, h, color, { param = 0, alpha = 1, age = 0, over = OVER.BARS } = NONE) {
    this.layer.put(over, x, y, z, 0, w, h, kind, param, color[0], color[1], color[2], alpha, 0, age, 0, 0);
  }

  /** Shape centred on a point and lying along a heading (slope lifts its nose). */
  along(over, kind, x, y, z, angle, slope, length, width, color = WHITE, alpha = 1, param = 0, age = 0, seed = 0) {
    this.layer.put(over, x, y, z, angle, length, width, kind, param, color[0], color[1], color[2], alpha, slope, age, seed, 0);
  }

  /** Muzzle flash with its root at the barrel tip. age 0..1 shrinks it, seed picks its cut. */
  flash(over, x, y, z, angle, slope, length, width, family, age, seed) {
    const out = length * 0.35;
    const level = Math.cos(slope) * out;
    this.along(over, S.MUZZLE, x + Math.cos(angle) * level, y + Math.sin(slope) * out, z + Math.sin(angle) * level, angle, slope, length, width, WHITE, 1, family, age, seed);
  }

  /** The same, but the point is where the shape starts. */
  from(over, kind, x, y, z, angle, slope, length, width, color = WHITE, alpha = 1, param = 0, age = 0, seed = 0) {
    const level = Math.cos(slope) * length * 0.5;
    this.along(over, kind, x + Math.cos(angle) * level, y + Math.sin(slope) * length * 0.5, z + Math.sin(angle) * level, angle, slope, length, width, color, alpha, param, age, seed);
  }
}
