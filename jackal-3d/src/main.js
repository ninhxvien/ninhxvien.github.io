// Boot, the frame loop, and which screen is up. Everything inside a stage is game.js, everything
// made of HTML is ui/, sounds are app/soundtrack.js.

import * as THREE from 'three';
import { SoundEngine } from './app/audio.js';
import { Pace } from './app/pace.js';
import { Soundtrack } from './app/soundtrack.js';
import { OPTIONS } from './config.js';
import { Control } from './control.js';
import { Feel } from './feel.js';
import { Game } from './game.js';
import { loadLibrary } from './library.js';
import { noiseTexture } from './noise.js';
import { Perf } from './perf.js';
import { Save } from './save.js';
import { setUpRenderer, shared } from './shade.js';
import { STAGES } from './sim/levels.js';
import { Ui } from './ui/index.js';

const root = document.getElementById('frame');
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: OPTIONS.antialias, alpha: false, stencil: true, powerPreference: 'high-performance' });
setUpRenderer(renderer);
shared.uNoise.value = noiseTexture();

const save = new Save();
const audio = new SoundEngine();
const feel = new Feel();
const pace = new Pace();
const perf = new Perf(renderer, OPTIONS);

let mode = 'boot'; // menu | play | pause | draft | dying | revive | ending | result | hold
let left = 0; // seconds until the dialog after a death or a victory
let run = null; // { stageIndex, hard }

await loadLibrary();

const sounds = new Soundtrack(audio);
const ui = new Ui(root, {
  save, audio, renderer,
  onStart: (stageIndex, options) => begin(stageIndex, options),
  onResume: resume,
  onQuit: toMenu,
  onRetry: () => begin(run.stageIndex, run),
  onRevive() {
    game.world.revive();
    resume();
  },
  onGiveUp() {
    game.world.giveUp();
    finish();
  },
  onChoose(i) {
    game.world.chooseSkill(i);
    resume();
  },
  onOptions: applyOptions,
});
const game = new Game({ renderer, feel, listeners: [sounds, ui.hud] });
perf.onFloor = () => { game.lean = true; };
const input = new Control(canvas, game.rig, () => audio.unlock());
ui.hud.bind(input);

function applyOptions() {
  const o = save.options;
  audio.setVolume?.({ sfx: o.sfx, music: o.music });
  feel.shakeScale = o.shake ? 1 : 0;
  feel.vibrate = o.vibrate;
  input.manualAim = !OPTIONS.touch && o.mouseAim;
}

function resize() {
  const { width, height } = root.getBoundingClientRect();
  if (!width || !height) return;
  game.rig.resize(width / height);
  shared.uInkWidth.value = Math.max(1.2, Math.min(2.2, (1.5 * 560) / width));
  perf.resize(Math.round(width), Math.round(height));
  ui.resize(width, height);
}

// ---------- screens ----------

function toMenu() {
  mode = 'menu';
  sounds.scene('menu');
  ui.show('title');
}

async function begin(stageIndex, { hard = false } = {}) {
  mode = 'boot';
  run = { stageIndex, hard };
  ui.show('loading', { stage: STAGES[stageIndex] });
  await nextFrame();
  await nextFrame();
  const fresh = stageIndex !== game.stageIndex;
  const options = { ...run, support: save.data.losses[stageIndex], loadout: { ...save.loadout, ...OPTIONS.loadout }, god: OPTIONS.god || OPTIONS.auto, auto: OPTIONS.auto };
  if (OPTIONS.auto) options.seed = OPTIONS.seed;
  game.start(options);
  if (fresh) game.warmUp();
  if (!OPTIONS.auto) game.rig.sweepIn();
  input.clear();
  sounds.scene('stage', game);
  ui.hide();
  ui.hud.start(game.world, STAGES[stageIndex]);
  resume();
}

function resume() {
  mode = 'play';
  ui.hide();
  input.clear();
  pace.clear();
  perf.settle(1000);
  sounds.pause(false);
  canvas.focus({ preventScroll: true });
}

function pause() {
  if (mode !== 'play') return;
  mode = 'pause';
  sounds.pause(true);
  ui.show('pause', { world: game.world });
}

/** The sim stopped: a card to pick, the jeep is down, or the stage is over. */
function onState() {
  const { world } = game;
  // The sim can offer a card and lose the jeep in the same step; the death comes first.
  if (world.state === 'play' && world.player.dead) world.state = world.player.revivesLeft > 0 ? 'revive' : 'over';
  if (world.state === 'draft') {
    if (game.pilot) {
      world.chooseSkill(game.pilot.draft() % world.draftChoices.length);
      return;
    }
    mode = 'draft';
    ui.show('draft', { choices: world.draftChoices, world });
  } else if (world.state === 'revive') {
    if (game.pilot) {
      world.revive();
      return;
    }
    mode = 'dying';
    left = 1.1;
    feel.slowMotion(0.35, 0.5);
  } else if (world.state === 'over') {
    mode = 'ending';
    left = 1.6;
    feel.slowMotion(0.35, 0.5);
  } else if (world.state === 'clear') {
    mode = 'ending';
    left = 3.4;
  }
}

function finish() {
  mode = 'result';
  const { world } = game;
  const won = world.state === 'clear';
  const result = save.finish(run.stageIndex, world, run);
  sounds.scene(won ? 'victory' : 'defeat');
  ui.show('result', { won, world, ...run, ...result });
}

// ---------- the loop ----------

const nextFrame = () => new Promise(r => requestAnimationFrame(r));

/** Sim steps for this frame; returns false once the screen changed. */
function advance(steps) {
  for (let i = 0; i < steps; i++) {
    const before = game.world.state;
    const state = game.step(mode === 'play' ? input.sample(0, 0) : null);
    if (mode === 'play' && (state !== 'play' || before !== state)) {
      onState();
      if (mode !== 'play') return;
    }
  }
}

const RUNNING = new Set(['play', 'dying', 'ending', 'revive', 'result']);
let last = 0;
function tick(ts) {
  requestAnimationFrame(tick);
  const ms = last ? ts - last : 16.667;
  last = ts;
  const t0 = performance.now();
  if (input.consumePause()) {
    if (mode === 'play') pause();
    else ui.back();
  }
  const dt = Math.min(ms, 100) / 1000;
  audio.frame?.(dt);
  if (mode === 'boot' || mode === 'hold') return;
  renderer.info.reset();
  if (mode === 'menu') {
    ui.frame(dt);
    ui.hangar.draw(dt);
  } else {
    if (RUNNING.has(mode)) {
      advance(pace.frame(ms, feel.frame(dt)));
      if ((mode === 'dying' || mode === 'ending') && (left -= dt) <= 0) {
        if (mode === 'ending') {
          finish();
        } else {
          mode = 'revive';
          ui.show('revive', { world: game.world });
        }
      }
    }
    sounds.frame(game, mode, dt);
    ui.frame(dt);
    ui.hud.update(game.world, { dt, feel, input, rig: game.rig, mode });
    game.draw(pace.alpha);
  }
  if (perf.frame(ms, performance.now() - t0) && OPTIONS.stats) ui.stats(perf);
}

canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault();
  mode = 'hold';
  ui.show('lost');
});
canvas.addEventListener('webglcontextrestored', () => location.reload());
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !game.pilot) pause();
  perf.settle();
  last = 0;
});
addEventListener('resize', resize);

resize();
applyOptions();
if (OPTIONS.stage || OPTIONS.auto) await begin(Math.max(0, Math.min(STAGES.length, OPTIONS.stage || 1) - 1), { hard: OPTIONS.hard });
else toMenu();
document.getElementById('boot')?.remove();
requestAnimationFrame(tick);

// Hook for captures and measurements (tools/capture.mjs). The game itself never reads it.
globalThis.jackal3d = {
  THREE, game, ui, perf, renderer, feel, save, audio, input, shared,
  get world() { return game.world; },
  get mode() { return mode; },
  begin, finish,
  /** Stops the loop; advance() still works, so a capture always shows the same frame. */
  hold() { mode = 'hold'; },
  release: resume,
  /** Empty arena; code runs with { fx, units, world, x, z, jackal3d } to stage one effect. */
  lab(code) {
    mode = 'hold';
    const world = game.start({ seed: 1, god: true, loadout: { ...save.loadout, ...OPTIONS.loadout } });
    world.enemies.length = 0;
    world.skillBeacons.length = 0;
    world.traps.length = 0;
    world.player.x = 960;
    world.player.y = 6420;
    game.units.reset(world);
    game.rig.snap(world);
    this.advance(1);
    new Function('fx', 'units', 'world', 'x', 'z', 'jackal3d', code)(game.fx, game.units, world, 960, 6250, this);
    return world.frame;
  },
  /** Runs n sim steps and draws once, without waiting for animation frames. */
  advance(n = 1) {
    renderer.info.reset();
    if (!game.world) { // the title and the garage
      ui.frame(n / 60);
      ui.hangar.draw(n / 60);
      return game.ticks;
    }
    for (let i = 0; i < n; i++) {
      game.step(null);
      if (game.world.state !== 'play' && game.pilot) onState();
      feel.frame(1 / 60);
    }
    ui.hud.update(game.world, { dt: n / 60, feel, input, rig: game.rig, mode: 'play' });
    game.draw(1);
    return game.ticks;
  },
};
