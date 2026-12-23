// Lighting shared by every surface: sun with shadow map, sky and sand bounce, drifting cloud
// shadows, a fixed pool of moving lights (explosions, muzzle flashes, fires) and a painted sky
// that metal reflects. One home, so ground, units, smoke and water always agree.

import * as THREE from 'three';
import { LIGHT, OPTIONS, SUN } from './config.js';

// Highlights roll off late and keep their hue; deep shadows get a hint of cool instead of black.
// Replaces three's empty custom curve, so it has to run before any material compiles.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `vec3 CustomToneMapping( vec3 color ) {
    color *= toneMappingExposure;
    float l = dot(color, vec3(0.2126, 0.7152, 0.0722));
    color = max(vec3(0.0), mix(vec3(l), color, 0.98));
    color *= mix(vec3(1.0, 0.98, 1.03), vec3(1.0), smoothstep(0.02, 0.45, l));
    float p = max(color.r, max(color.g, color.b));
    if (p > 0.7) {
      float n = 0.7 + 0.3 * (1.0 - exp(-(p - 0.7) / 0.3));
      color *= n / p;
      color = mix(color, vec3(n), 1.0 - 1.0 / (0.25 * (p - n) + 1.0));
    }
    return color;
  }`);

export const POOL = OPTIONS.touch ? 4 : 8;

const color = hex => new THREE.Color(hex);

export const shared = {
  uTime: { value: 0 },
  uNoise: { value: null },
  uSunDir: { value: new THREE.Vector3(...SUN).normalize() },
  uSunColor: { value: color(LIGHT.sun).multiplyScalar(LIGHT.sunPower) },
  uSky: { value: color(LIGHT.sky).multiplyScalar(LIGHT.skyPower) },
  uBounce: { value: color(LIGHT.bounce).multiplyScalar(LIGHT.bouncePower) },
  uInkWidth: { value: 1.35 }, // outline width in world units, set from the zoom so it stays about 1.5 px
  uPoolPos: { value: Array.from({ length: POOL }, () => new THREE.Vector4(0, -1e4, 0, 1)) }, // xyz, 1 / radius^2
  uPoolCol: { value: Array.from({ length: POOL }, () => new THREE.Vector3()) },
};

/** Each stage has its own hour of the day. Colours are hex, powers as in config LIGHT. */
export function setLight({ sun = LIGHT.sun, sunPower = LIGHT.sunPower, sky = LIGHT.sky, skyPower = LIGHT.skyPower, bounce = LIGHT.bounce, bouncePower = LIGHT.bouncePower } = {}) {
  shared.uSunColor.value.set(sun).multiplyScalar(sunPower);
  shared.uSky.value.set(sky).multiplyScalar(skyPower);
  shared.uBounce.value.set(bounce).multiplyScalar(bouncePower);
}

/** Renderer settings that every page of the game shares. */
export function setUpRenderer(renderer) {
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = OPTIONS.shadows;
  renderer.shadowMap.type = THREE.BasicShadowMap; // filtered in SHADOW_FRAGMENT
  renderer.info.autoReset = false; // so the shadow pass is counted too
}

/** Usable in both shader stages. */
export const SHADE = /* glsl */`
  uniform float uTime;
  uniform sampler2D uNoise;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSky;
  uniform vec3 uBounce;
  uniform vec4 uPoolPos[${POOL}];
  uniform vec3 uPoolCol[${POOL}];

  /** Moving lights at p for a surface facing n. */
  vec3 poolLight(vec3 p, vec3 n) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < ${POOL}; i++) {
      vec3 d = uPoolPos[i].xyz - p;
      float q = dot(d, d);
      float fall = max(0.0, 1.0 - q * uPoolPos[i].w);
      sum += uPoolCol[i] * fall * fall * (0.3 + 0.7 * max(0.0, dot(n, d) * inversesqrt(q + 1.0)));
    }
    return sum;
  }

  float cloudShade(vec2 xz) {
    float c = texture2D(uNoise, xz / 2600.0 + vec2(uTime * 0.006, uTime * 0.004)).r;
    return 1.0 - 0.12 * smoothstep(0.50, 0.70, c);
  }

  vec3 ambient(vec3 n) {
    return mix(uBounce, uSky, n.y * 0.5 + 0.5);
  }

  /** What polished metal sees: dark sand, a hot horizon, blue above, a few cloud streaks. */
  vec3 skyMirror(vec3 r) {
    vec3 c = mix(vec3(0.20, 0.12, 0.06), vec3(1.15, 0.92, 0.62), smoothstep(-0.30, 0.10, r.y));
    c = mix(c, vec3(0.50, 0.70, 0.95), smoothstep(0.10, 0.45, r.y));
    c = mix(c, vec3(0.13, 0.26, 0.52), smoothstep(0.45, 0.95, r.y));
    return c;
  }
`;

export const SHADOW_VERTEX = /* glsl */`
  #include <common>
  #include <shadowmap_pars_vertex>
  void projectShadow(vec4 worldPosition, vec3 worldNormal) {
    vec3 transformedNormal = (viewMatrix * vec4(worldNormal, 0.0)).xyz;
    #include <shadowmap_vertex>
  }
`;

export const SHADOW_FRAGMENT = /* glsl */`
  #include <common>
  #include <packing>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  /** 1 in the sun, 0 in shadow. Bilinear 2x2 compare, 4 reads; desktop adds a second ring. */
  float sunShadow() {
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      vec3 c = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w;
      if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
      c.z += directionalLightShadows[0].shadowBias;
      vec2 size = directionalLightShadows[0].shadowMapSize;
      vec2 t = c.xy * size - 0.5;
      vec2 f = fract(t);
      vec2 o = (floor(t) + 0.5) / size;
      vec2 e = 1.0 / size;
      #define S(x, y) step(c.z, unpackRGBAToDepth(texture2D(directionalShadowMap[0], o + e * vec2(x, y))))
      ${OPTIONS.touch ? `
      return mix(mix(S(0.0, 0.0), S(1.0, 0.0), f.x), mix(S(0.0, 1.0), S(1.0, 1.0), f.x), f.y);` : `
      vec4 wx = vec4(1.0 - f.x, 1.0, 1.0, f.x);
      vec4 wy = vec4(1.0 - f.y, 1.0, 1.0, f.y);
      float sum = 0.0;
      sum += wy.x * dot(wx, vec4(S(-1.0, -1.0), S(0.0, -1.0), S(1.0, -1.0), S(2.0, -1.0)));
      sum += wy.y * dot(wx, vec4(S(-1.0, 0.0), S(0.0, 0.0), S(1.0, 0.0), S(2.0, 0.0)));
      sum += wy.z * dot(wx, vec4(S(-1.0, 1.0), S(0.0, 1.0), S(1.0, 1.0), S(2.0, 1.0)));
      sum += wy.w * dot(wx, vec4(S(-1.0, 2.0), S(0.0, 2.0), S(1.0, 2.0), S(2.0, 2.0)));
      return sum / 9.0;`}
      #undef S
    #else
      return 1.0;
    #endif
  }
`;

/** ShaderMaterial wired to the shared light rig. */
export function surfaceMaterial({ uniforms = {}, ...options }) {
  return new THREE.ShaderMaterial({
    lights: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...shared, ...uniforms },
    ...options,
  });
}

/**
 * Fixed set of moving lights. flash() is fire-and-forget, hold() must be called every frame the
 * source is alive. When more lights ask than there are slots, the ones that matter most win.
 */
export class LightPool {
  constructor() {
    this.flashes = [];
    this.held = [];
    this.now = 0;
  }

  /** color is linear-ish [r,g,b]; power about 1 (muzzle) to 6 (boss blast); radius in sim units. */
  flash(x, y, z, color, { power = 2, radius = 140, life = 0.25, delay = 0, rise = 0.02, flicker = 0 } = {}) {
    this.flashes.push({ x, y, z, color, power, radius, life, born: this.now + delay, rise, flicker });
    if (this.flashes.length > 64) this.flashes.shift();
  }

  hold(x, y, z, color, power, radius) {
    this.held.push({ x, y, z, color, level: power, radius });
  }

  frame(now, center) {
    this.now = now;
    this.flashes = this.flashes.filter(f => now - f.born < f.life);
    const active = this.held;
    for (const f of this.flashes) {
      const age = now - f.born;
      if (age < 0) continue;
      const u = age / f.life;
      const wave = f.flicker ? 1 - f.flicker * (0.5 + 0.5 * Math.sin(age * 71 + f.x)) : 1;
      active.push({ x: f.x, y: f.y, z: f.z, color: f.color, radius: f.radius, level: f.power * Math.min(1, age / f.rise + 0.35) * (1 - u) * (1 - u) * wave });
    }
    const near = l => l.level * l.radius / (260 + Math.hypot(l.x - center.x, l.z - center.z));
    if (active.length > POOL) active.sort((a, b) => near(b) - near(a));
    for (let i = 0; i < POOL; i++) {
      const l = active[i];
      const pos = shared.uPoolPos.value[i];
      const col = shared.uPoolCol.value[i];
      if (l) {
        pos.set(l.x, l.y, l.z, 1 / (l.radius * l.radius));
        col.set(l.color[0] * l.level, l.color[1] * l.level, l.color[2] * l.level);
      } else {
        col.set(0, 0, 0);
      }
    }
    this.held = [];
  }

  clear() {
    this.flashes = [];
    this.held = [];
  }
}
