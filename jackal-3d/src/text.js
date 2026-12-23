// Floating combat text: damage numbers, rewards, short calls. One glyph atlas, one draw call.
// Capital letters only; each glyph keeps its own width, so words are set evenly.

import * as THREE from 'three';
import { ORDER } from './config.js';
import { RingQuads } from './quads.js';

const ASCII = Array.from({ length: 64 }, (_, i) => String.fromCharCode(32 + i)).join('');
const CHARS = `${ASCII}★×`;
const COLS = 16;
const ROWS = Math.ceil(CHARS.length / COLS);
const CELL_W = 48;
const CELL_H = 68;
const FONT = 36; // px in the atlas; a text of size s is drawn s units high per CELL_H * EM pixels
const EM = FONT / CELL_H;
const SPACE = 0.34; // em

const slots = new Map([...CHARS].map((ch, i) => [ch, i]));
const widths = new Float32Array(CHARS.length); // advance in em

function atlas() {
  const canvas = document.createElement('canvas');
  canvas.width = COLS * CELL_W;
  canvas.height = ROWS * CELL_H;
  const g = canvas.getContext('2d');
  g.font = `900 ${FONT}px "Arial Black", "Helvetica Neue", Roboto, Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  g.lineWidth = 8;
  [...CHARS].forEach((ch, i) => {
    const x = ((i % COLS) + 0.5) * CELL_W;
    const y = (Math.floor(i / COLS) + 0.75) * CELL_H;
    const wide = g.measureText(ch).width;
    const squeeze = Math.min(1, (CELL_W - 9) / Math.max(1, wide));
    widths[i] = ch === ' ' ? SPACE : (wide * squeeze) / FONT + 0.035;
    g.setTransform(squeeze, 0, 0, 1, x, y);
    g.strokeStyle = '#ff0000'; // red marks the outline, white the fill
    g.strokeText(ch, 0, 0);
    g.fillStyle = '#ffffff';
    g.fillText(ch, 0, 0);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.flipY = false;
  return tex;
}

const vertex = /* glsl */`
  uniform float uNow;
  varying vec2 vUv2;
  varying vec3 vColor;
  varying float vFade;
  varying float vHigh;
  void main() {
    float age = uNow - aA.w;
    float u = age / aB.w;
    if (u < 0.0 || u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float punch = floor(aB.x / 256.0) / 16.0; // how far the text overshoots when it lands
    float glyph = mod(aB.x, 256.0);
    float pop = 1.0 + punch * exp(-age * 22.0) - 0.18 * punch * exp(-pow((age - 0.13) * 18.0, 2.0));
    vec2 cell = vec2(mod(glyph, ${COLS}.0), floor(glyph / ${COLS}.0));
    vUv2 = (cell + vec2(position.x * 0.5 + 0.5, 0.5 - position.y * 0.5)) / vec2(${COLS}.0, ${ROWS}.0);
    vColor = aC.rgb;
    vHigh = position.y;
    vFade = smoothstep(1.0, 0.72, u);
    vec4 mv = viewMatrix * vec4(aA.xyz, 1.0);
    vec2 box = vec2(${(CELL_W / CELL_H).toFixed(4)}, 1.0) * aB.z * ${(0.5 / EM).toFixed(4)};
    mv.xy += (vec2(aB.y, 0.0) + position.xy * box) * pop;
    mv.y += aC.w * (1.0 - (1.0 - u) * (1.0 - u));
    gl_Position = projectionMatrix * mv;
  }`;

const fragment = /* glsl */`
  uniform sampler2D uAtlas;
  varying vec2 vUv2;
  varying vec3 vColor;
  varying float vFade;
  varying float vHigh;
  void main() {
    vec4 t = texture2D(uAtlas, vUv2);
    float a = t.a * vFade;
    if (a < 0.01) discard;
    vec3 face = mix(vColor * vec3(0.93, 0.80, 0.70), min(vec3(1.0), vColor * 1.06 + 0.05), smoothstep(-0.35, 0.10, vHigh)); // lit from above
    gl_FragColor = vec4(mix(vec3(0.09, 0.05, 0.05), face, t.g) * a, a);
  }`;

const NONE = Object.freeze({});
const WHITE = [1, 1, 1];

export class FloatingText {
  constructor(scene) {
    this.quads = new RingQuads(scene, {
      cap: 384, attrs: ['aA', 'aB', 'aC'], vertex, fragment, depthTest: false, order: ORDER.TEXT,
      uniforms: { uNow: { value: 0 }, uAtlas: { value: atlas() } },
    });
  }

  /** size = height of the letters in units; punch = overshoot at birth; dx shifts the text sideways on screen. */
  say(text, x, y, z, now, { size = 17, color = WHITE, life = 0.7, rise = 26, punch = 0.55, dx = 0 } = NONE) {
    const s = String(text).normalize().toUpperCase();
    let wide = 0;
    for (const ch of s) wide += (widths[slots.get(ch)] ?? SPACE) * size;
    let at = dx - wide / 2;
    const kick = Math.round(Math.min(3.9, punch) * 16) * 256;
    for (const ch of s) {
      const slot = slots.get(ch);
      const w = (widths[slot] ?? SPACE) * size;
      if (slot > 0) this.quads.push(x, y, z, now, slot + kick, at + w / 2, size, life, color[0], color[1], color[2], rise);
      at += w;
    }
  }

  frame(now) {
    this.quads.material.uniforms.uNow.value = now;
    this.quads.flush();
  }

  clear() {
    this.quads.clear();
  }
}
