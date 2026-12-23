// Everything painted flat on the ground. `Marks` stay for a while: tyre and track prints, craters,
// soot, and the dark patch under every unit; one draw call, three separate ranges so tracks never push
// out craters. `live` are signs rebuilt each frame (weapon range, target, artillery, beacons).

import * as THREE from 'three';
import { ORDER } from '../../config.js';
import { LiveQuads } from '../../quads.js';
import { shared } from '../../shade.js';
import { PREMULTIPLIED, put, rgb } from './layer.js';

const TRACKS = 640;
const CRATERS = 128;
const BLOBS = 112;
const TRACK_LIFE = 12; // seconds
const CRATER_LIFE = 30;

/** Kinds of mark. CRATER is dug into loose ground, BURN lies flat on roads and grass. */
const MARK = { TRACK: 0, SKID: 1, CRATER: 2, BURN: 3, SOOT: 4, BLOB: 5 };

const markVertex = /* glsl */`
  attribute vec4 aA; // x, z, heading, birth
  attribute vec4 aB; // half length, half width, kind, seed (tracks: turn of the axle at the tail end)
  attribute vec4 aC; // life, alpha, share of the half width where a track runs, ember 0..1 (tracks: turn of the axle at the front end)
  uniform float uTime;
  uniform vec3 uSunDir;
  varying vec2 vQ;
  varying float vAge;
  varying float vSeed;
  varying float vAlpha;
  varying float vGauge;
  varying float vEmber;
  flat varying vec2 vSun;
  flat varying int vKind;
  void main() {
    float age = uTime - aA.w;
    if (age < 0.0 || age >= aC.x) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vKind = int(aB.z + 0.5);
    vQ = position.xy;
    vAge = age;
    vSeed = aB.w;
    vGauge = aC.z;
    vEmber = aC.w * max(0.0, 1.0 - age / 1.5);
    vAlpha = aC.y * smoothstep(0.0, min(1.5, aC.x * 0.25), aC.x - age);
    float c = cos(aA.z);
    float s = sin(aA.z);
    vec2 sun = normalize(uSunDir.xz);
    vSun = vec2(sun.x * c + sun.y * s, -sun.x * s + sun.y * c); // towards the sun, in the mark's own axes
    float grow = vKind == 2 || vKind == 3 ? 0.55 + 0.45 * smoothstep(0.0, 0.10, age) : 1.0;
    vec2 l = position.xy * aB.xy * grow;
    if (vKind < 2) { // both ends lie along the axle as it stood there, so the pieces join into one ribbon
      float turn = position.x < 0.0 ? aB.w : aC.w;
      l = vec2(l.x - sin(turn) * l.y, cos(turn) * l.y);
    }
    float y = vKind < 2 ? 0.7 : vKind == 5 ? 1.0 : 0.85;
    gl_Position = projectionMatrix * viewMatrix * vec4(aA.x + l.x * c - l.y * s, y, aA.y + l.x * s + l.y * c, 1.0);
  }`;

const markFragment = /* glsl */`
  uniform sampler2D uNoise;
  uniform vec3 uGround[4]; // rim in the light, rim in the shade, bowl, deepest
  varying vec2 vQ;
  varying float vAge;
  varying float vSeed;
  varying float vAlpha;
  varying float vGauge;
  varying float vEmber;
  flat varying vec2 vSun;
  flat varying int vKind;
  const float SHARDS = 15.0;
  const float REACH = 1.7; // the quad is this much larger than the crater, for the streaks of ash

  /** Coals in the cracks, cooling down. */
  vec3 ember(float crack, float cloud) {
    float hot = vEmber * vEmber * smoothstep(0.085, 0.0, crack) * step(0.52, cloud);
    return hot > 0.45 ? vec3(1.0, 0.72, 0.20) : hot > 0.22 ? vec3(0.886, 0.275, 0.094) : hot > 0.06 ? vec3(0.384, 0.078, 0.102) : vec3(0.0);
  }

  void main() {
    vec3 col;
    float a;
    if (vKind < 2) { // two prints side by side with a lit and a shaded edge
      float across = abs(vQ.y);
      float half_ = vKind == 0 ? 0.20 : 0.24;
      float d = (across - vGauge) / half_;
      if (abs(d) > 1.0) discard;
      float bars = step(0.38, fract(vQ.x * 1.5 + 0.5 + (vKind == 0 ? abs(d) * 0.22 : 0.0))); // three to a piece
      float away = d * sign(vQ.y) * vSun.y; // which wall of the rut faces the sun
      float wall = step(0.62, abs(d));
      col = mix(uGround[2], away < 0.0 ? uGround[0] : uGround[3], wall);
      a = vAlpha * (wall > 0.5 ? 0.55 : 0.45 + 0.55 * bars);
    } else if (vKind == 5) { // contact shadow
      a = vAlpha * smoothstep(1.0, 0.35, length(vQ));
      if (a <= 0.004) discard;
      col = vec3(0.09, 0.05, 0.03);
    } else {
      vec2 q = vQ * REACH;
      float r = length(q);
      vec4 n = texture2D(uNoise, q * 0.16 + vSeed * 7.0);
      vec4 fine = texture2D(uNoise, q * 0.42 + vSeed * 5.0);
      float wobble = 1.0 + (n.r - 0.5) * 0.62;
      float d = r / wobble;
      vec2 dir = q / max(r, 0.001);
      // Ash thrown outwards in pointed shards, every one of another length and width.
      float turn = (atan(dir.y, dir.x) / 6.28319 + 0.5) * SHARDS;
      vec2 dice = fract(sin((floor(turn) + 1.0 + vSeed * 61.0) * vec2(12.9898, 78.233)) * 437.58);
      float tip = 1.06 + 0.6 * dice.x * dice.x;
      float thin = 1.0 - (r - 0.8) / (tip - 0.8);
      float aside = abs(fract(turn) - 0.5 + (dice.y - 0.5) * 0.4) + (fine.r - 0.5) * 0.10;
      float streak = step(aside, 0.30 * thin * (0.5 + dice.y)) * step(0.8, d);
      col = uGround[3];
      a = streak * 0.26 * vAlpha;
      if (vKind == 2) {
        float toSun = dot(dir, vSun);
        float bowl = length(q - vSun * 0.10) / wobble; // looking at the sunny wall: the pit sits off centre
        if (d < 1.0) {
          a = vAlpha;
          col = toSun < -0.05 + (n.g - 0.5) * 0.5 ? uGround[0] : uGround[1];
          if (d > 0.92) a *= 0.6;
        }
        if (bowl < 0.78) { col = uGround[2]; a = vAlpha; }
        if (bowl < 0.46 + (n.b - 0.5) * 0.12) { col = uGround[3]; a = vAlpha; }
        if (d < 0.8) col += ember(fine.a, n.r) * vAlpha;
      } else {
        // BURN and SOOT: no pit, a dark stain in two steps; roads also crack
        if (d < 1.0) { a = vAlpha * 0.45; col = uGround[2] * 0.8; }
        if (d < 0.66 + (n.b - 0.5) * 0.3) { a = vAlpha * 0.8; col = uGround[3]; }
        if (vKind == 3) {
          if (d < 1.05 && fine.a < 0.07) { a = vAlpha; col = uGround[3] * 0.6; }
          if (d < 0.7) col += ember(fine.a, n.r);
        }
      }
      if (a <= 0.004) discard;
    }
    gl_FragColor = vec4(col * a, a);
  }`;

class Marks {
  constructor(scene) {
    this.ground = [0xe8c48a, 0x9a6f3c, 0x6b4a26, 0x3a2718].map(h => new THREE.Vector3(...rgb(h)));
    this.data = new Float32Array((TRACKS + CRATERS + BLOBS) * 12);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, 12).setUsage(THREE.DynamicDrawUsage);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    ['aA', 'aB', 'aC'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    this.geometry = g;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      ...PREMULTIPLIED, uniforms: { ...shared, uGround: { value: this.ground } }, vertexShader: markVertex, fragmentShader: markFragment,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = ORDER.DECALS;
    scene.add(this.mesh);
    this.clear();
  }

  clear() {
    this.now = 0;
    this.data.fill(0); // life 0 = nothing to see
    this.track = 0;
    this.crater = 0;
    this.blobs = 0;
    this.all = true; // upload everything once
    this.fresh = 0;
  }

  write(i, x, z, angle, born, long, wide, kind, life, alpha, gauge, ember, seed = Math.random()) {
    const o = i * 12;
    put(this.data, o, x, z, angle, born);
    put(this.data, o + 4, long, wide, kind, seed);
    put(this.data, o + 8, life, alpha, gauge, ember);
  }

  addTrack(...values) {
    this.write(this.track, ...values);
    this.touch(this.track);
    this.track = (this.track + 1) % TRACKS;
  }

  addCrater(...values) {
    this.write(TRACKS + this.crater, ...values);
    this.touch(TRACKS + this.crater);
    this.crater = (this.crater + 1) % CRATERS;
  }

  /** Remembers what to upload; many changes in one picture upload it all. */
  touch(i) {
    if (this.fresh++ >= 8) this.all = true;
    else this.buffer.addUpdateRange(i * 12, 12);
  }

  blob(x, z, angle, long, wide, alpha) {
    if (this.blobs === BLOBS) return;
    this.write(TRACKS + CRATERS + this.blobs++, x, z, angle, this.now - 1, long, wide, MARK.BLOB, 1e6, alpha, 0, 0);
  }

  flush() {
    const kept = TRACKS + CRATERS;
    if (this.all) {
      this.buffer.clearUpdateRanges();
      this.buffer.addUpdateRange(0, kept * 12);
    }
    if (this.blobs) this.buffer.addUpdateRange(kept * 12, this.blobs * 12);
    this.buffer.needsUpdate = true;
    this.geometry.instanceCount = kept + this.blobs;
    this.all = false;
    this.fresh = 0;
  }
}

const SIGN = { RANGE: 2, RETICLE: 3, LOCK: 4, BEACON: 5, PAD: 6 };

const signVertex = /* glsl */`
  varying vec2 vQ;
  varying float vKind;
  varying float vParam;
  varying vec4 vColor;
  void main() {
    vQ = position.xy;
    vKind = aB.y;
    vParam = aB.z;
    vColor = aC;
    float c = cos(aA.w);
    float s = sin(aA.w);
    vec2 l = position.xy * vec2(aB.x, aB.w) * 0.5;
    gl_Position = projectionMatrix * viewMatrix * vec4(aA.x + l.x * c - l.y * s, aA.y, aA.z + l.x * s + l.y * c, 1.0);
  }`;

const signFragment = /* glsl */`
  uniform float uTime;
  varying vec2 vQ;
  varying float vKind;
  varying float vParam;
  varying vec4 vColor;
  float ring(float r, float at, float w) { return smoothstep(w, w * 0.45, abs(r - at)); }
  void main() {
    float r = length(vQ);
    float ang = atan(vQ.y, vQ.x);
    float a = 0.0;
    if (vKind < 2.5) {
      a = ring(r, 0.985, 0.012) * (0.45 + 0.55 * step(0.45, fract(ang * 7.64 + uTime * 0.12)));
      a += smoothstep(0.8, 1.0, r) * step(r, 0.985) * 0.12;
    } else if (vKind < 3.5) {
      a = ring(r, 0.93, 0.06) + step(r, 0.9 * vParam) * 0.42 + step(r, 0.9) * 0.14;
      a += step(min(abs(vQ.x), abs(vQ.y)), 0.035) * step(r, 0.99) * 0.7;
    } else if (vKind < 4.5) {
      float d = max(abs(vQ.x), abs(vQ.y));
      a = step(0.8, d) * step(d, 0.96) * step(0.5, min(abs(vQ.x), abs(vQ.y)));
    } else if (vKind < 5.5) {
      float wave = fract(uTime * 0.6);
      a = ring(r, 0.93, 0.06) + ring(r, wave * 0.9, 0.05) * (1.0 - wave) + (1.0 - r) * 0.3;
    } else {
      a = ring(r, 0.9, 0.07) * (0.4 + 0.6 * step(0.5, fract(ang * 1.91 - uTime * 0.7)));
    }
    a = clamp(a, 0.0, 1.0) * vColor.a * step(r, 1.42);
    gl_FragColor = vec4(vColor.rgb * a, a);
  }`;

const WATERY = new Set(['water', 'bridge']);

export class Decals {
  constructor(scene) {
    this.marks = new Marks(scene);
    this.live = new LiveQuads(scene, { cap: 64, attrs: ['aA', 'aB', 'aC'], vertex: signVertex, fragment: signFragment, uniforms: shared, order: ORDER.MARKERS });
  }

  /** Colours of a hole in this stage's ground: rim lit, rim shaded, bowl, deepest; [r, g, b] each. */
  setSoil(colors) {
    colors.forEach((c, i) => this.marks.ground[i].set(...c));
  }

  /**
   * One piece of a vehicle's trail, centred on x, z. gauge = distance of a print from the centre line,
   * width = of one print, tail and front = how far the axle was turned away from the way driven at each end.
   */
  track(x, z, angle, { length, gauge, width, alpha, skid, tail, front }) {
    const half = gauge + width;
    this.marks.addTrack(x, z, angle, this.marks.now, length * 0.5, half, skid ? MARK.SKID : MARK.TRACK, TRACK_LIFE, alpha, gauge / half, front, tail);
  }

  /** The hole a blast leaves. `over` = what the ground is there (stage.groundAt). size = diameter. */
  crater(x, z, size, over = 'sand', { alpha = 0.95, ember = 1, delay = 0 } = {}) {
    if (WATERY.has(over)) return;
    const loose = over === 'sand' || over === 'earth';
    const half = size * 0.5 * 1.7;
    this.marks.addCrater(x, z, Math.random() * 6.28, this.marks.now + delay, half, half, loose ? MARK.CRATER : MARK.BURN, CRATER_LIFE, loose ? alpha : alpha * 0.75, 0, ember);
  }

  /** A stain without a hole: small fires, splinters of a crate, hits that only burn. */
  scorch(x, z, size, alpha = 0.5, life = CRATER_LIFE) {
    const half = size * 0.5 * 1.7;
    this.marks.addCrater(x, z, Math.random() * 6.28, this.marks.now, half, half, MARK.SOOT, life, alpha, 0, 0);
  }

  /** Dark patch that ties a unit to the ground; call every frame. */
  contact(x, z, angle, long, wide, alpha = 0.55) {
    this.marks.blob(x + 2, z + 3, angle, long, wide, alpha);
  }

  /** A sign for this frame only. kind: RANGE RETICLE LOCK BEACON PAD. */
  marker(kind, x, z, size, color, { param = 0, angle = 0, y = 3 } = {}) {
    this.live.push(x, y, z, angle, size, SIGN[kind], param, size, color[0], color[1], color[2], color[3] ?? 1);
  }

  reset() {
    this.marks.clear();
  }

  warmUp(x, z) {
    this.crater(x, z, 40);
    this.contact(x, z, 0, 20, 20);
    this.marks.flush();
  }

  tick(now) {
    this.marks.now = now;
  }

  begin() {
    this.live.begin();
    this.marks.blobs = 0;
  }

  end() {
    this.live.end();
    this.marks.flush();
  }
}
