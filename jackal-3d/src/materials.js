// The material every unit and prop shares, its ink outline, and the instanced draw that feeds both.
//
// Vertex data (see kit.js and art/forge.py, which both write it):
//   position  normal
//   aColor    linear rgb + ambient occlusion
//   aMat      part id, gloss, metal, glow
//   aSmooth   outline direction + outline width factor
//   aPivot    pivot of the vertex's moving part (1/64 unit) + rate (1/256)

import * as THREE from 'three';
import { INK } from './config.js';
import { SHADE, SHADOW_FRAGMENT, SHADOW_VERTEX, shared, surfaceMaterial } from './shade.js';

export { shared };

/** What a vertex belongs to. `rate` is stored per vertex and means what the comment says. */
export const PART = {
  BODY: 0,
  LEG_L: 1, // swings about the pivot with the walk phase; rate scales the swing
  LEG_R: 2,
  ARM_L: 3, // swings against the legs
  ARM_R: 4,
  RECOIL: 5, // slides back when the unit fires; rate = distance in units. Negative rate: only for recoil < 0, so barrels can alternate
  SWAY: 6, // plants, flags: bends with height above the pivot; rate scales it
  WHEEL: 7, // rolls about the pivot; rate = 1 / radius
  TREAD: 8, // pivot.x = distance along the belt; links scroll with the phase
  SPIN_Y: 9, // rotor, radar: rate = radians per second, plus iMore.spin
  SPIN_X: 10, // barrel cluster: turns by iMore.spin * rate
  BLINK: 11, // lamp: rate = flashes per second
  STEER: 12, // front wheel: turned by iMore.steer, then rolls like WHEEL
  HINGE: 13, // lid, blade, door: turns about the pivot's z axis by iMore.open * rate
  CHARGE: 14, // does not move: its glow follows iMore.open. Rate 1 swells smoothly; rate 0..0.95 switches on at that value (a row of cells filling up)
};

export const TREAD_PITCH = 6.5;

export const PARTS = /* glsl */`
  attribute vec4 aMat;
  attribute vec4 aPivot;
  #ifdef USE_INSTANCING
    attribute vec4 iAnim; // phase, stride 0..1, recoil -1..1, flash 0..1 (heat of the cracks when char > 0)
    attribute vec4 iMore; // spin, steer, char 0..1, open 0..1
    #define PLACE m[3].xz
  #else
    #define PLACE position.xz
    const vec4 iAnim = vec4(0.0);
    const vec4 iMore = vec4(0.0);
  #endif

  vec2 turn(vec2 v, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec2(v.x * c - v.y * s, v.x * s + v.y * c);
  }

  void animatePart(inout vec3 p, inout vec3 n, float time, vec2 place) {
    if (iMore.z > 0.0) { // plates buckled by the blast, differently for every wreck
      vec3 w = sin(p.yzx * vec3(0.27, 0.19, 0.23) + place.xyx * 0.37) + 0.5 * sin(p.zxy * vec3(0.51, 0.63, 0.47) + place.yxy * 0.21);
      p += w * 1.5 * iMore.z * smoothstep(1.0, 9.0, p.y);
      n = normalize(n + w.zxy * 0.28 * iMore.z);
    }
    float part = floor(aMat.x * 255.0 + 0.5);
    vec3 o = aPivot.xyz / 64.0;
    float rate = aPivot.w / 256.0;
    vec3 q = p - o;
    float stride = iAnim.y;
    if (part < 0.5) {
      // torso: see below
    } else if (part < 4.5) {
      float side = part == 1.0 || part == 4.0 ? 0.0 : 3.14159;
      float a = sin(iAnim.x + side) * 0.9 * stride * rate;
      q.xy = turn(q.xy, a);
      n.xy = turn(n.xy, a);
      p = o + q;
      if (part < 2.5) {
        p.y += max(0.0, cos(iAnim.x + side)) * 3.2 * stride;
        return;
      }
    } else if (part < 5.5) {
      p.x -= max(0.0, iAnim.z * sign(rate)) * abs(rate);
    } else if (part < 6.5) {
      float w = max(0.0, q.y) * 0.05 * rate;
      p.x += sin(time * 1.7 + place.y * 0.021 + place.x * 0.013 + q.y * 0.03) * w;
      p.z += cos(time * 1.3 + place.x * 0.017) * w * 0.6;
      return;
    } else if (part < 7.5 || part == 12.0) {
      float a = -iAnim.x * rate;
      q.xy = turn(q.xy, a);
      n.xy = turn(n.xy, a);
      if (part == 12.0) {
        q.xz = turn(q.xz, iMore.y);
        n.xz = turn(n.xz, iMore.y);
      }
      p = o + q;
    } else if (part == 9.0) {
      float a = time * rate + iMore.x;
      q.xz = turn(q.xz, a);
      n.xz = turn(n.xz, a);
      p = o + q;
    } else if (part == 10.0) {
      float a = iMore.x * rate;
      q.yz = turn(q.yz, a);
      n.yz = turn(n.yz, a);
      p = o + q;
      p.x -= abs(iAnim.z) * 3.0;
    } else if (part == 13.0) {
      float a = iMore.w * rate;
      q.xy = turn(q.xy, a);
      n.xy = turn(n.xy, a);
      p = o + q;
    }
    if (stride > 0.0) { // running: bob, lean into it, twist the shoulders
      float twist = sin(iAnim.x) * 0.13 * stride;
      p.xz = turn(p.xz, twist);
      n.xz = turn(n.xz, twist);
      p.x += (p.y - 12.0) * 0.12 * stride;
      p.y += abs(cos(iAnim.x)) * 1.7 * stride;
    }
  }
`;

const litVertex = /* glsl */`
  ${SHADOW_VERTEX}
  ${SHADE}
  ${PARTS}
  attribute vec4 aColor;
  varying vec3 vNormalW;
  varying vec3 vWorld;
  varying vec3 vObj;
  varying vec3 vColor;
  varying vec4 vMat;  // ao, gloss, metal, glow
  varying vec4 vFx;   // flash, char, tread coordinate, cloud shade
  varying vec3 vPool;
  void main() {
    mat4 m = modelMatrix;
    #ifdef USE_INSTANCING
      m = m * instanceMatrix;
    #endif
    vec3 p = position;
    vec3 n = normal;
    animatePart(p, n, uTime, PLACE);
    vec4 world = m * vec4(p, 1.0);
    vWorld = world.xyz;
    vNormalW = mat3(m) * n / length(m[0].xyz);
    vObj = position;
    vColor = aColor.rgb;
    #ifdef USE_INSTANCING_COLOR
      vColor *= instanceColor;
    #endif
    float part = floor(aMat.x * 255.0 + 0.5);
    float glow = aMat.w;
    if (part == 11.0) glow *= step(0.45, fract(uTime * aPivot.w / 256.0 + m[3].x * 0.013));
    if (part == 14.0) {
      float at = aPivot.w / 256.0;
      glow *= 1.6 * (at < 0.97 ? smoothstep(at, at + 0.05, iMore.w) : iMore.w * iMore.w);
    }
    vMat = vec4(aColor.a, aMat.y, aMat.z, glow);
    vFx = vec4(iAnim.w, iMore.z, part == 8.0 ? (aPivot.x / 64.0 - iAnim.x) / ${TREAD_PITCH.toFixed(2)} : -9999.0, cloudShade(world.xz));
    vPool = poolLight(world.xyz, normalize(vNormalW));
    projectShadow(world, normalize(vNormalW));
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;

const litFragment = /* glsl */`
  ${SHADOW_FRAGMENT}
  ${SHADE}
  varying vec3 vNormalW;
  varying vec3 vWorld;
  varying vec3 vObj;
  varying vec3 vColor;
  varying vec4 vMat;
  varying vec4 vFx;
  varying vec3 vPool;
  void main() {
    // Bevel corners carry the normals of the flat faces they join, so the interpolated normal is
    // shorter than 1 exactly on rounded edges. That is where paint wears off.
    float len2 = dot(vNormalW, vNormalW);
    vec3 n = vNormalW * inversesqrt(len2);
    float edge = smoothstep(0.08, 0.40, 1.0 - len2);
    vec3 v = normalize(cameraPosition - vWorld);
    float gloss = vMat.y;
    float metal = vMat.z;

    vec4 noise = texture2D(uNoise, vObj.xz * 0.017 + vObj.y * vec2(0.011, 0.007));
    vec3 albedo = vColor * (0.80 + 0.40 * noise.r) * (0.92 + 0.16 * noise.g);
    albedo = mix(albedo, albedo * 1.7 + 0.035, edge * (0.35 + 0.65 * noise.g) * (0.35 + gloss));

    if (vFx.z > -9000.0) { // track links
      float t = fract(vFx.z);
      float w = fwidth(vFx.z) * 0.8 + 0.06;
      float link = smoothstep(0.0, w, t) * smoothstep(0.72, 0.72 - w, t);
      albedo *= mix(0.28, 1.0, link) * (1.0 + 0.9 * smoothstep(0.3 + w, 0.02, t) * link);
      gloss *= link;
    }

    // Burnt things use the flash channel as heat: glowing cracks that cool down.
    float burnt = vFx.y;
    float hot = 0.0;
    if (burnt > 0.0) {
      vec4 fine = texture2D(uNoise, vObj.xz * 0.031 + vObj.y * vec2(0.023, 0.041));
      float soot = smoothstep(0.0, 0.35, burnt * 1.5 - noise.b * 0.6);
      albedo = mix(albedo, vec3(0.030, 0.024, 0.021) * (0.5 + fine.g), soot * 0.92);
      gloss *= 1.0 - soot * 0.8;
      metal *= 1.0 - soot;
      hot = smoothstep(0.11, 0.0, fine.a) * smoothstep(0.66, 0.92, noise.b * 0.6 + noise.r * 0.5 + vFx.x * 0.12) * vFx.x;
    }

    float ndl = dot(n, uSunDir);
    float sun = clamp(ndl * 1.06 + 0.04, 0.0, 1.0) * vFx.w;
    if (sun > 0.0) sun *= sunShadow();
    float ao = vMat.x * mix(0.62, 1.0, smoothstep(0.0, 16.0, vWorld.y));
    vec3 fill = ambient(n) * ao + vPool * (0.4 + 0.6 * ao);
    vec3 lit = albedo * (1.0 - metal * 0.55) * (uSunColor * sun + fill);

    vec3 h = normalize(uSunDir + v);
    float power = mix(10.0, 110.0, gloss * gloss);
    float spec = pow(max(dot(n, h), 0.0), power) * (0.25 + gloss * gloss * 3.2) * sun * gloss;
    float fresnel = pow(1.0 - max(dot(n, v), 0.0), 4.0);
    vec3 tint = mix(vec3(0.05), albedo * 1.5 + 0.02, metal);
    vec3 mirror = skyMirror(reflect(-v, n)) * (tint + fresnel * 0.35 * gloss) * gloss * (0.35 + 0.65 * ao);
    lit += mirror * (0.45 + 0.55 * sun) * 0.72 + uSunColor * spec * mix(vec3(0.55), tint * 1.4 + 0.12, metal);
    lit += albedo * fresnel * uSky * 0.7 * ao;

    lit += vColor * vMat.w * 1.9 * (1.0 - burnt);
    lit += vec3(1.7, 0.36, 0.03) * hot;
    if (burnt == 0.0) lit += (lit * 0.9 + vec3(0.34, 0.30, 0.22)) * vFx.x; // struck: brighter, but the shapes stay readable
    gl_FragColor = vec4(lit, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function createLitMaterial(options = {}) {
  return surfaceMaterial({ vertexShader: litVertex, fragmentShader: litFragment, ...options });
}

/** Add to a material so smoke and fire (stencilFunc NotEqual 1) never hide what it draws. */
export const STAMP = {
  stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
};
/** Add to smoke and fire materials. */
export const BEHIND_HERO = {
  stencilWrite: true, stencilWriteMask: 0, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc,
};

/** Inverted hull that shares the instance buffers of the mesh it outlines. */
export function createOutlineMaterial({ color = INK, width = 1, ...options } = {}) {
  return new THREE.ShaderMaterial({
    ...options,
    side: THREE.BackSide,
    shadowSide: THREE.BackSide,
    uniforms: { ...shared, uInk: { value: new THREE.Color(color) }, uWidth: { value: width } },
    vertexShader: /* glsl */`
      uniform float uTime;
      uniform float uWidth;
      uniform float uInkWidth;
      attribute vec4 aSmooth;
      attribute vec4 aColor;
      varying vec3 vTone;
      ${PARTS}
      void main() {
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = m * instanceMatrix;
        #endif
        vec3 p = position;
        vec3 n = aSmooth.xyz;
        animatePart(p, n, uTime, PLACE);
        vTone = aColor.rgb;
        vec4 world = m * vec4(p, 1.0);
        vec3 push = normalize(mat3(m) * n) * uWidth * uInkWidth * aSmooth.w;
        push.y = max(push.y, -0.4 * max(0.0, world.y)); // never below the ground, where it would flicker
        world.xyz += push;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uInk;
      varying vec3 vTone;
      void main() {
        gl_FragColor = vec4(uInk + vTone * 0.05, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Depth pass with the same moving parts, so shadows run, recoil and open with their owners. */
let shadowMaterial = null;
function castsMoving() {
  shadowMaterial ??= new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { uTime: shared.uTime },
    vertexShader: /* glsl */`
      uniform float uTime;
      ${PARTS}
      void main() {
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = m * instanceMatrix;
        #endif
        vec3 p = position;
        vec3 n = vec3(0.0, 1.0, 0.0);
        animatePart(p, n, uTime, PLACE);
        gl_Position = projectionMatrix * viewMatrix * m * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      #include <packing>
      void main() {
        gl_FragColor = packDepthToRGBA(gl_FragCoord.z);
      }`,
  });
  return shadowMaterial;
}

/** Own instance data on shared vertex buffers, so one model can feed several batches and scenes. */
function shellOf(geometry, start = 0, count = Infinity) {
  const g = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(geometry.attributes)) g.setAttribute(name, attr);
  g.setIndex(geometry.index);
  g.boundingSphere = geometry.boundingSphere;
  g.userData = geometry.userData;
  g.setDrawRange(start, count);
  return g;
}

// Index order (art/forge.py): triangles only the outline needs, triangles both need, the rest.
const colorGeometry = g => shellOf(g, g.userData.skip ?? 0);
const inkGeometry = g => shellOf(g, 0, g.userData.inkCount ?? Infinity);

const DEFAULTS = Object.freeze({});

/** Instanced draw of one model. Only the live prefix is uploaded each frame. */
export class Batch {
  constructor(scene, source, material, { cap = 48, outline = null, shadow = true, order = 0 } = {}) {
    const geometry = colorGeometry(source);
    this.cap = cap;
    this.count = 0;
    const attribute = size => new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size).setUsage(THREE.DynamicDrawUsage);
    this.anim = attribute(4);
    this.more = attribute(4);
    geometry.setAttribute('iAnim', this.anim);
    geometry.setAttribute('iMore', this.more);
    this.mesh = new THREE.InstancedMesh(geometry, material, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = attribute(3);
    this.mesh.receiveShadow = true;
    this.meshes = [this.mesh];
    let caster = this.mesh;
    if (outline) {
      caster = new THREE.InstancedMesh(inkGeometry(geometry), outline, cap);
      caster.instanceMatrix = this.mesh.instanceMatrix;
      this.meshes.push(caster);
    }
    caster.customDepthMaterial = castsMoving();
    caster.castShadow = shadow; // the outline mesh has fewer triangles, so it also draws the shadow
    for (const m of this.meshes) {
      m.frustumCulled = false;
      m.visible = false;
      m.matrixAutoUpdate = false;
      m.renderOrder = order;
      scene.add(m);
    }
  }

  begin() {
    this.count = 0;
  }

  /** angle is a sim heading; tilt lifts the nose (positive falls backwards), roll leans to the right. */
  add(x, y, z, angle, opt = DEFAULTS) {
    if (this.count >= this.cap) return;
    const { tilt = 0, roll = 0 } = opt;
    const scale = opt.scale ?? 1;
    const sx = opt.sx ?? scale;
    const sy = opt.sy ?? scale;
    const e = this.mesh.instanceMatrix.array;
    const o = this.count * 16;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    // Columns of heading * tilt * roll: forward, up, right.
    const ux = -ca * st;
    const uz = -sa * st;
    e[o] = ca * ct * sx; e[o + 1] = st * sx; e[o + 2] = sa * ct * sx; e[o + 3] = 0;
    e[o + 4] = (ux * cr - sa * sr) * sy; e[o + 5] = ct * cr * sy; e[o + 6] = (uz * cr + ca * sr) * sy; e[o + 7] = 0;
    e[o + 8] = (-sa * cr - ux * sr) * scale; e[o + 9] = -ct * sr * scale; e[o + 10] = (ca * cr - uz * sr) * scale; e[o + 11] = 0;
    e[o + 12] = x; e[o + 13] = y; e[o + 14] = z; e[o + 15] = 1;
    this.fill(opt);
  }

  /** Any orientation: q is a unit quaternion {x, y, z, w}. For wreckage in flight. */
  addTurned(x, y, z, q, opt = DEFAULTS) {
    if (this.count >= this.cap) return;
    const { scale = 1 } = opt;
    const e = this.mesh.instanceMatrix.array;
    const o = this.count * 16;
    const { x: a, y: b, z: c, w } = q;
    e[o] = (1 - 2 * (b * b + c * c)) * scale; e[o + 1] = 2 * (a * b + c * w) * scale; e[o + 2] = 2 * (a * c - b * w) * scale; e[o + 3] = 0;
    e[o + 4] = 2 * (a * b - c * w) * scale; e[o + 5] = (1 - 2 * (a * a + c * c)) * scale; e[o + 6] = 2 * (b * c + a * w) * scale; e[o + 7] = 0;
    e[o + 8] = 2 * (a * c + b * w) * scale; e[o + 9] = 2 * (b * c - a * w) * scale; e[o + 10] = (1 - 2 * (a * a + b * b)) * scale; e[o + 11] = 0;
    e[o + 12] = x; e[o + 13] = y; e[o + 14] = z; e[o + 15] = 1;
    this.fill(opt);
  }

  fill({ phase = 0, stride = 0, recoil = 0, flash = 0, spin = 0, steer = 0, char = 0, open = 0, tint = null }) {
    const i = this.count++;
    const a = this.anim.array;
    a[i * 4] = phase; a[i * 4 + 1] = stride; a[i * 4 + 2] = recoil; a[i * 4 + 3] = flash;
    const m = this.more.array;
    m[i * 4] = spin; m[i * 4 + 1] = steer; m[i * 4 + 2] = char; m[i * 4 + 3] = open;
    const c = this.mesh.instanceColor.array;
    c[i * 3] = tint ? tint[0] : 1; c[i * 3 + 1] = tint ? tint[1] : 1; c[i * 3 + 2] = tint ? tint[2] : 1;
  }

  end() {
    const n = this.count;
    for (const m of this.meshes) {
      m.count = n;
      m.visible = n > 0;
    }
    if (!n) return;
    uploadPrefix(this.mesh.instanceMatrix, n);
    uploadPrefix(this.mesh.instanceColor, n);
    uploadPrefix(this.anim, n);
    uploadPrefix(this.more, n);
  }
}

/** Sends only the first n items. The range object is kept, since this runs for every batch in every frame. */
export function uploadPrefix(attr, n) {
  const range = (attr.live ??= { start: 0, count: 0 });
  range.count = n * attr.itemSize;
  attr.clearUpdateRanges();
  attr.updateRanges.push(range);
  attr.needsUpdate = true;
}
