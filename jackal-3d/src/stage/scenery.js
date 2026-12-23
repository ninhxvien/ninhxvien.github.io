// Material of the landscape's solid things. It follows the units' material (same sun, bounce,
// noise and gloss) but costs less: no mirror, no damage, no moving parts except the wind.

import { PARTS } from '../materials.js';
import { SHADE, SHADOW_FRAGMENT, SHADOW_VERTEX, surfaceMaterial } from '../shade.js';

const vertex = /* glsl */`
  ${SHADOW_VERTEX}
  ${SHADE}
  attribute vec4 aColor;
  #ifdef USE_INSTANCING
    ${PARTS}
  #else
    attribute vec4 aMat;
    attribute float aSway;
  #endif
  varying vec3 vNormalW;
  varying vec3 vWorld;
  varying vec4 vColor; // rgb, cloud shade
  varying vec4 vMat;   // ao, gloss, metal, glow
  varying vec4 vPool;  // moving light, plant
  void main() {
    vec3 p = position;
    vec3 n = normal;
    float part = floor(aMat.x * 255.0 + 0.5);
    #ifdef USE_INSTANCING
      mat4 m = modelMatrix * instanceMatrix;
      animatePart(p, n, uTime, m[3].xz);
      vec4 world = m * vec4(p, 1.0);
      vNormalW = normalize(mat3(m) * n) * length(n);
      vColor.rgb = aColor.rgb * instanceColor;
    #else
      vec4 world = modelMatrix * vec4(p, 1.0);
      float bend = aSway / 32.0;
      world.x += sin(uTime * 2.6 + world.z * 0.05 + world.x * 0.07) * bend;
      world.z += cos(uTime * 2.1 + world.x * 0.06) * bend * 0.6;
      vNormalW = n;
      vColor.rgb = aColor.rgb * aColor.rgb;
    #endif
    vWorld = world.xyz;
    vColor.a = cloudShade(world.xz);
    float glow = aMat.w;
    if (part == 11.0) glow *= step(0.45, fract(uTime * 0.9 + world.x * 0.013));
    vMat = vec4(aColor.a, aMat.y, aMat.z, glow);
    vec3 facing = normalize(vNormalW);
    vPool = vec4(poolLight(world.xyz, facing), part == 6.0 ? 1.0 : 0.0);
    projectShadow(world, facing);
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;

const fragment = /* glsl */`
  ${SHADOW_FRAGMENT}
  ${SHADE}
  varying vec3 vNormalW;
  varying vec3 vWorld;
  varying vec4 vColor;
  varying vec4 vMat;
  varying vec4 vPool;
  void main() {
    float len2 = dot(vNormalW, vNormalW);
    vec3 n = vNormalW * inversesqrt(len2);
    float worn = smoothstep(0.08, 0.40, 1.0 - len2); // rounded edges, see materials.js
    float gloss = vMat.y;
    float metal = vMat.z;
    vec4 noise = texture2D(uNoise, vWorld.xz * 0.013 + vWorld.y * vec2(0.021, 0.017));
    vec3 albedo = vColor.rgb * (0.74 + 0.52 * noise.r) * (0.90 + 0.20 * noise.g);
    albedo = mix(albedo, albedo * 1.6 + 0.03, worn * (0.3 + 0.7 * noise.g) * (0.45 + gloss));

    // Leaves let light through, so their dark side is softer.
    float facing = dot(n, uSunDir);
    float sun = clamp(mix(facing * 1.06 + 0.04, facing * 0.6 + 0.4, vPool.w), 0.0, 1.0) * vColor.a;
    if (sun > 0.0) sun *= sunShadow();
    float ao = vMat.x;
    vec3 lit = albedo * (1.0 - metal * 0.4) * (uSunColor * sun + ambient(n) * ao + vPool.rgb * (0.4 + 0.6 * ao));

    if (gloss > 0.2) {
      vec3 v = normalize(cameraPosition - vWorld);
      vec3 h = normalize(uSunDir + v);
      float spec = pow(max(dot(n, h), 0.0), mix(10.0, 90.0, gloss * gloss)) * gloss * (0.25 + gloss * 1.6);
      vec3 tint = mix(vec3(0.05), albedo * 1.5 + 0.02, metal);
      lit += (uSunColor * spec * sun * 0.6 + skyMirror(reflect(-v, n)) * 0.45 * gloss * ao) * tint * 1.6;
    }
    lit += vColor.rgb * vMat.w * 1.9;
    gl_FragColor = vec4(lit, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export const createSceneryMaterial = () => surfaceMaterial({ vertexShader: vertex, fragmentShader: fragment });
