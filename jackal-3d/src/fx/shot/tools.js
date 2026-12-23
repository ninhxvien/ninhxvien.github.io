// Small maths and the colours that every shot, hit and warning shares.

import { rgb } from '../engine.js';

export const TAU = Math.PI * 2;
export const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const ease = t => 1 - (1 - t) * (1 - t);

/** Player fire is brass, white and cyan; red belongs to what can hurt the player. */
export const INK = {
  cream: rgb(0xfffcea), hot: rgb(0xffe87a), amber: rgb(0xffb834), orange: rgb(0xfa7c1e), ember: rgb(0xe24618), maroon: rgb(0x8a121c),
  brass: rgb(0xffc64a), gold: rgb(0xffcf4a), goldDark: rgb(0x7a4a12),
  cyan: rgb(0x70f0ff), cyanDeep: rgb(0x229ed6), ice: rgb(0xe9fdff),
  red: rgb(0xe22822), redHot: rgb(0xff5a44), pink: rgb(0xff8070),
  green: rgb(0x6fdc4b), greenDark: rgb(0x2f7d2a), mint: rgb(0xeaffd8),
  paper: rgb(0xfff1b8), dark: rgb(0x171118), white: rgb(0xffffff),
  steel: rgb(0x5f7180), stone: rgb(0xa9aaa0), wood: rgb(0x8a5a32), casing: rgb(0xe0a93b), copper: rgb(0xc9803a),
  volt: rgb(0xc79bff), voltDeep: rgb(0x6a35c8), web: rgb(0xe8ecf2),
};

/** Colours for the light pool: linear, not display. */
export const LIT = {
  powder: [1, 0.62, 0.26], fire: [1, 0.36, 0.06], plasma: [0.16, 0.87, 1], alarm: [1, 0.09, 0.05], volt: [0.52, 0.3, 1],
};

/** From angle a to angle b the short way round. */
export const turnTo = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
