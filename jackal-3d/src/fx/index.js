// All effects behind one door. Every module below owns one subject and has any of these methods:
//   reset(world)                       a run starts (also called behind the loading screen)
//   before(world) after(world)         around each 60 Hz sim step
//   hear(event, world)                 every sim event, before the unit layer hears it
//   begin(time) draw(world, rig, alpha, time)   once per picture
//   landed(flyer, speed)               a wreck piece or a body hit the ground
//   warmUp(point)                      show one of everything once, so nothing compiles in a fight
// They reach each other's tools through the Fx they are given: engine, decals, sprites, text, lights,
// units, feel, ground (the stage: groundAt(x, z)), now (game seconds) and view (visible ground).

import { shared } from '../shade.js';
import { Sprites } from '../sprites.js';
import { FloatingText } from '../text.js';
import { BossFx } from './blast/boss.js';
import { Contacts } from './blast/contacts.js';
import { Decals } from './blast/decals.js';
import { Exhaust } from './exhaust.js';
import { Fires } from './blast/fires.js';
import { soilOf } from './blast/soil.js';
import { Blasts } from './blasts.js';
import { Deaths } from './deaths.js';
import { Dust } from './dust.js';
import { Engine } from './engine.js';
import { Hits } from './hits.js';
import { Hoards } from './hoards.js';
import { Markers } from './markers.js';
import { Muzzle } from './muzzle.js';
import { Raids } from './raids.js';
import { Shots } from './shots.js';
import { Signals } from './signals.js';
import { Tells } from './tells.js';
import { Wits } from './wits.js';
import { Wrecks } from './wrecks.js';

const STEP = 1 / 60;
/** In this order: deaths first take the blasts that belong to them, blasts.js draws the rest. */
const MODULES = {
  dust: Dust, exhaust: Exhaust, deaths: Deaths, blasts: Blasts, wrecks: Wrecks, fires: Fires, boss: BossFx, contacts: Contacts,
  shots: Shots, muzzle: Muzzle, hits: Hits, markers: Markers, tells: Tells, wits: Wits, signals: Signals, raids: Raids, hoards: Hoards,
};
const METHODS = ['reset', 'before', 'hear', 'after', 'begin', 'draw', 'landed', 'warmUp'];

export class Fx {
  constructor(scene, { lights, units, feel }) {
    Object.assign(this, { scene, lights, units, feel });
    this.now = 0;
    this.view = { x0: 0, x1: 0, z0: 0, z1: 0 };
    this.ground = null;
    this.jeep = { x: 0, z: 0 };
    this.engine = new Engine(scene);
    this.decals = new Decals(scene);
    this.sprites = new Sprites(scene, shared.uTime);
    this.text = new FloatingText(scene);
    const modules = Object.entries(MODULES).map(([name, Module]) => (this[name] = new Module(this)));
    /** Per method, the modules that have it. */
    this.on = Object.fromEntries(METHODS.map(m => [m, modules.filter(x => x[m])]));
  }

  setGround(stage) {
    this.ground = stage;
  }

  /** 'sand' | 'road' | 'grass' | 'earth' | 'concrete' | 'water' | 'bridge' */
  groundAt(x, z) {
    return this.ground?.groundAt?.(x, z) ?? 'sand';
  }

  /** Is this place on screen, give or take `pad`? */
  sees(x, z, pad = 60) {
    const v = this.view;
    return x > v.x0 - pad && x < v.x1 + pad && z > v.z0 - pad && z < v.z1 + pad;
  }

  reset(world) {
    this.now = 0;
    this.engine.reset();
    this.decals.reset();
    this.text.clear();
    const soil = soilOf(world.stageIndex);
    this.engine.puffs.setSoil(soil.dust, soil.earth);
    this.decals.setSoil(soil.hole);
    this.follow(world.player);
    for (const m of this.on.reset) m.reset(world);
  }

  follow({ x, y }) {
    this.jeep.x = x;
    this.jeep.z = y;
  }

  before(world) {
    this.follow(world.player);
    for (const m of this.on.before) m.before(world);
  }

  hear(event, world) {
    for (const m of this.on.hear) m.hear(event, world);
  }

  /** The clock moves last: whatever a step throws is born at the time that step started. */
  after(world) {
    for (const m of this.on.after) m.after(world);
    this.now += STEP;
    this.engine.tick(this.now);
    this.decals.tick(this.now);
  }

  landed(flyer, speed) {
    for (const m of this.on.landed) m.landed(flyer, speed);
  }

  begin(time) {
    this.sprites.begin();
    this.decals.begin();
    for (const m of this.on.begin) m.begin(time);
  }

  draw(world, rig, alpha, time) {
    Object.assign(this.view, rig.view);
    for (const m of this.on.draw) m.draw(world, rig, alpha, time);
    this.sprites.end();
    this.decals.end();
    this.text.frame(time);
    this.engine.frame();
  }

  warmUp(point) {
    this.engine.warmUp(point.x, point.z);
    this.decals.warmUp(point.x, point.z);
    for (const m of this.on.warmUp) m.warmUp(point);
    this.engine.frame();
  }
}
