// The 3D garage behind the menus: the player's vehicle on a turntable in a workshop at dusk. It
// borrows the game's materials and renderer, so its light and clock are swapped in only while it
// draws and handed back afterwards.

import * as THREE from 'three';
import { shared } from '../../shade.js';
import { Parts } from '../../units/parts.js';
import { piecesOf } from '../../units/rigs.js';
import { RING_X, VEHICLE } from '../../units/specs.js';
import { reducedMotion } from '../dom.js';
import { buildRoom, LAMPS, STAND, TABLE } from './room.js';
import { Air } from './sparks.js';

const TAN_X = 0.15; // half the horizontal view angle; narrow, like the game's own lens
const START_YAW = 0.95; // nose towards the viewer and to the right
const TURN = 0.22; // idle turntable speed, radians per second
const THUMB = { w: 144, h: 108 };

/** What the camera looks at for each part of the garage: a point, and how much around it must fit. */
const FOCUS = {
  title: { at: [0, 21, 0], pitch: 12, width: 82, height: 66 },
  vehicle: { at: [0, 20, 0], pitch: 17, width: 84, height: 60 },
  mainGun: { at: [0, 30, 0], pitch: 24, width: 68, height: 46 },
  heavyWeapon: { at: [STAND.x, STAND.y, STAND.z], pitch: 20, width: 58, height: 34 },
  rack: { at: [0, 26, 0], pitch: 24, width: 84, height: 60 }, // the launcher that was just bolted on
};
const GROWTH = 0.045; // every hull level needs this much more room in the picture
const DROP = 46; // height a new part falls from
const LOOK_AT_RACK = 2.2; // seconds
/** The upgrade bars and the pieces they stand for. */
const PIECE = { vehicle: 'hull', mainGun: 'gun', heavyWeapon: 'rack' };

/** Models that show a heavy weapon lying on its stand: name, then [forward, up, side]. */
const ROCKETS = {
  he_rocket: { model: 'shot.rocket', scale: 1.5, at: [[0, 0, 0]] },
  swarm_missile: { model: 'shot.swarm', scale: 1.45, at: [[2, 0, -5], [2, 0, 5], [-1, 6.5, 0]] },
  napalm_mortar: { model: 'shot.napalm', scale: 1.65, at: [[0, 0, 0]] },
  pierce_torpedo: { model: 'shot.torpedo', scale: 1.3, at: [[0, 0, 0]] },
};

const LAMP = new THREE.Vector3(1, 0.84, 0.62);
const WARM = new THREE.Vector3(1, 0.66, 0.34);
const EVENING = new THREE.Vector3(1, 0.42, 0.16);
const NEUTRAL = new THREE.Vector3(0.78, 0.88, 1);
const FILL_AT = [0, 46, 40]; // neutral fill in front, so steel stays steel; a warm flash when something lands

/** The workshop's values for the uniforms every material shares. */
class WorkshopLight {
  constructor() {
    const count = shared.uPoolPos.value.length;
    const light = (hex, power) => new THREE.Color(hex).multiplyScalar(power);
    this.values = {
      uTime: 0,
      uInkWidth: 0.5,
      uSunDir: new THREE.Vector3(-0.42, 0.95, 0.62).normalize(), // a big lamp above and behind the viewer
      uSunColor: light(0xfff1dc, 1.0),
      uSky: light(0xbccbec, 0.42),
      uBounce: light(0xa08468, 0.28),
      uPoolPos: Array.from({ length: count }, () => new THREE.Vector4(0, -1e4, 0, 1)),
      uPoolCol: Array.from({ length: count }, () => new THREE.Vector3()),
    };
    this.set(0, LAMPS[0], 190, LAMP, 0.75);
    this.set(1, LAMPS[1], 190, LAMP, 0.75);
    this.set(2, [20, 62, -140], 200, EVENING, 2.4);
  }

  set(i, [x, y, z], radius, color, power) {
    this.values.uPoolPos[i].set(x, y, z, 1 / (radius * radius));
    this.values.uPoolCol[i].copy(color).multiplyScalar(power);
  }

  /** Trades values with the game. Call once before drawing and once after. */
  swap() {
    const { values } = this;
    for (const key in values) {
      const other = shared[key].value;
      shared[key].value = values[key];
      values[key] = other;
    }
  }
}

export class Hangar {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.night = new THREE.Color(0x080b10);
    this.plate = new THREE.Color(0x33424d);
    this.camera = new THREE.PerspectiveCamera(30, 0.5, 60, 1800);
    this.booth = new THREE.PerspectiveCamera(16, THUMB.w / THUMB.h, 60, 1800);
    this.light = new WorkshopLight();
    this.air = null;
    this.clock = 0;
    this.drawn = 0;
    this.on = true;
    this.aspect = 0.5;
    this.pad = { y: 0.5, w: 1, h: 0.5, ratio: 2 }; // free part of the screen, as shares of it; ratio = its height / width
    this.view = { x: 0, y: 19, z: 0, pitch: 12, across: 130, cy: 0.5 };
    this.goal = { ...this.view };
    this.focus = 'title';
    this.item = { vehicle: 'jeep', mainGun: 'vulcan', heavyWeapon: 'he_rocket', hullLv: 1, gunLv: 1, heavyLv: 1 };
    this.pieces = null; // the models the item is made of
    this.fitting = { slot: '', level: 0, y: 0, v: 0 }; // the new part on its way down
    this.peek = 0; // seconds the camera still looks at the rack instead of the rocket
    this.yaw = START_YAW;
    this.turn = 0; // extra speed from the player's finger
    this.held = false;
    this.lift = 0; // height of the vehicle above the table while it drops in
    this.fall = 0;
    this.kick = 0;
    this.shots = 0;
    this.shotIn = 0;
    this.spin = 0;
    this.flash = 0;
    this.hullPose = { tilt: 0, steer: -0.32 };
    this.gunPose = { recoil: 0, spin: 0, open: 0 };
    this.thumbs = new Map();
    this.newest = new Map(); // the latest picture of every item
    this.queue = [];
  }

  /** Built on first use, so a page that jumps straight into a stage never pays for it. */
  build() {
    const { group, turntable } = buildRoom(this.scene);
    this.room = group;
    this.turntable = turntable;
    this.parts = new Parts(this.scene);
    this.air = new Air(group);
    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.sun.castShadow = this.renderer.shadowMap.enabled;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.6;
    Object.assign(this.sun.shadow.camera, { left: -115, right: 115, top: 115, bottom: -115, near: 100, far: 900 });
    this.sun.position.copy(this.light.values.uSunDir).multiplyScalar(450);
    this.scene.add(this.sun, this.sun.target);
    this.scene.background = this.night;
  }

  // ---------- what is on show ----------

  /** focus: 'title' | 'vehicle' | 'mainGun' | 'heavyWeapon'; item: a loadout, levels included. */
  show(focus, item) {
    this.on = true;
    if (item) {
      Object.assign(this.item, item);
      this.pieces = null;
    }
    if (focus !== this.focus) {
      this.focus = focus;
      this.peek = 0;
    }
    this.aim();
  }

  /** Nothing of the garage can be seen: stop drawing it. */
  hide() {
    this.on = false;
    this.shots = this.lift = this.fall = this.kick = this.flash = this.fitting.y = this.peek = 0;
  }

  resize(width, height) {
    this.aspect = width / height;
    this.aim();
  }

  /** The free rectangle the subject should fill, in pixels of the frame. */
  frameIn(rect, frame) {
    this.pad = {
      y: (rect.top - frame.top + rect.height / 2) / frame.height,
      w: rect.width / frame.width, h: rect.height / frame.height, ratio: frame.height / frame.width,
    };
    this.aim();
  }

  aim() {
    const f = FOCUS[this.peek > 0 ? 'rack' : this.focus];
    const room = f === FOCUS.heavyWeapon || f === FOCUS.mainGun ? 1 : 1 + GROWTH * (this.item.hullLv - 1);
    const { pad, goal } = this;
    [goal.x, goal.y, goal.z] = f.at;
    goal.pitch = f.pitch;
    goal.cy = pad.y;
    goal.across = Math.min(330, Math.max(f.width * room / Math.max(0.1, pad.w), f.height * room / Math.max(0.05, pad.h * pad.ratio)));
    if (!this.drawn) Object.assign(this.view, goal);
  }

  /** The player's finger: dx in shares of the screen width. */
  drag(dx, dt) {
    this.yaw += dx * 5;
    this.turn = this.turn * 0.6 + ((dx * 5) / Math.max(0.008, dt)) * 0.4;
  }

  /** Something was bought or put on: it lands, flashes and throws sparks. */
  celebrate(slot, big) {
    this.flash = big ? 1 : 0.55;
    if (slot === 'vehicle' && !reducedMotion()) {
      this.lift = big ? 54 : 22;
      this.fall = 0;
      return;
    }
    const at = slot === 'heavyWeapon' ? [STAND.x, STAND.y + 6, STAND.z] : [0, TABLE.y + 30, 0];
    this.air?.burst(...at, this.clock);
    if (slot === 'mainGun') this.testFire(big ? 5 : 3);
  }

  /** An upgrade was bought: its part drops onto the vehicle and is bolted on with a clang. */
  fit(slot, level) {
    this.flash = Math.max(this.flash, 0.4);
    this.peek = slot === 'heavyWeapon' ? LOOK_AT_RACK : 0;
    this.aim();
    if (reducedMotion()) {
      this.celebrate(slot, false);
      return;
    }
    Object.assign(this.fitting, { slot, level, y: DROP, v: 0 });
  }

  landed() {
    const { slot } = this.fitting;
    const ring = VEHICLE[this.item.vehicle]?.ring ?? 19;
    this.air.burst(0, TABLE.y + (slot === 'vehicle' ? 16 : ring + 4), 0, this.clock);
    this.flash = 1;
    this.fall = 38; // the springs answer
    this.lift = 0.01;
    this.onLand?.();
    if (slot === 'mainGun') this.testFire(4);
  }

  testFire(shots) {
    this.shots = shots;
    this.shotIn = 0;
  }

  // ---------- small pictures for the shop cards ----------

  /** A canvas with a rendered picture of the item as this loadout has upgraded it. It fills in within the next few frames. */
  thumb(slot, id, loadout) {
    const place = `${slot}/${id}`;
    const look = slot === 'vehicle' ? loadout.hullLv : slot === 'mainGun' ? `${loadout.gunLv}/${loadout.vehicle}` : '';
    const key = `${place}/${look}`;
    let canvas = this.thumbs.get(key);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.width = THUMB.w;
      canvas.height = THUMB.h;
      const old = this.newest.get(place);
      if (old) canvas.getContext('2d').drawImage(old, 0, 0); // until the new picture is taken
      this.thumbs.set(key, canvas);
      this.queue.push({ slot, item: { ...loadout, [slot]: id }, canvas });
    }
    this.newest.set(place, canvas);
    return canvas;
  }

  /** Draws one item into a corner of the screen and copies it before anybody can see it. */
  photograph({ slot, item, canvas }) {
    const { renderer, parts, booth } = this;
    const source = renderer.domElement;
    const pr = renderer.getPixelRatio();
    if (source.width < THUMB.w || source.height < THUMB.h) return;
    parts.begin();
    const span = this.pose(slot, item);
    parts.end();
    const d = span / 2 / (Math.tan((booth.fov * Math.PI) / 360) * booth.aspect);
    const pitch = 0.5;
    const y = slot === 'vehicle' ? 13 : 3;
    booth.position.set(0, y + Math.sin(pitch) * d, Math.cos(pitch) * d);
    booth.lookAt(0, y, 0);
    this.room.visible = false;
    this.scene.background = this.plate;
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, THUMB.w / pr, THUMB.h / pr);
    renderer.setViewport(0, 0, THUMB.w / pr, THUMB.h / pr);
    renderer.render(this.scene, booth);
    canvas.getContext('2d').drawImage(source, 0, source.height - THUMB.h, THUMB.w, THUMB.h, 0, 0, THUMB.w, THUMB.h);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, source.width / pr, source.height / pr);
    this.room.visible = true;
    this.scene.background = this.night;
  }

  /** Puts one item at the origin; returns how many units across the picture should show. */
  pose(slot, item) {
    const { parts } = this;
    if (slot === 'heavyWeapon') {
      this.layRockets(item.heavyWeapon, 0, 2, 0, 0.5);
      return 46;
    }
    const hull = slot === 'vehicle';
    for (const p of piecesOf(item)) {
      if (p.slot !== PIECE[slot]) continue;
      if (hull) parts.get(p.name, true).add(0, 0, 0, 0.7);
      else parts.get(p.name, true).add(-6, -3, -4, 0.55);
    }
    return hull ? 92 * (1 + GROWTH * (item.hullLv - 1)) : 54 + 2 * (item.gunLv - 1);
  }

  layRockets(id, x, y, z, angle) {
    const spec = ROCKETS[id] ?? ROCKETS.he_rocket;
    const batch = this.parts.get(spec.model);
    const c = Math.cos(angle) * spec.scale;
    const s = Math.sin(angle) * spec.scale;
    for (const [forward, up, side] of spec.at) {
      batch.add(x + forward * c - side * s, y + up * spec.scale, z + forward * s + side * c, angle, { scale: spec.scale });
    }
  }

  // ---------- every frame ----------

  move(dt) {
    this.clock += dt;
    const { view, goal } = this;
    const k = this.drawn ? 1 - Math.exp(-dt * 7) : 1;
    for (const key in goal) view[key] += (goal[key] - view[key]) * k;

    if (!this.held) {
      this.turn += ((reducedMotion() ? 0 : TURN) - this.turn) * Math.min(1, dt * 2.2);
      this.yaw += this.turn * dt;
    }
    if (this.lift > 0 || this.fall !== 0) {
      this.fall -= 420 * dt;
      this.lift += this.fall * dt;
      if (this.lift <= 0) {
        if (this.fall < -40) {
          this.air.burst(0, TABLE.y + 3, 0, this.clock);
          this.flash = Math.max(this.flash, 0.8);
          this.onLand?.();
        }
        this.lift = 0;
        this.fall = this.fall < -60 ? -this.fall * 0.26 : 0;
      }
    }
    const { fitting } = this;
    if (fitting.y > 0) {
      fitting.v += 620 * dt;
      fitting.y -= fitting.v * dt;
      if (fitting.y <= 0) {
        fitting.y = 0;
        this.landed();
      }
    }
    if (this.peek > 0 && (this.peek -= dt) <= 0) this.aim();
    if (this.shots > 0 && (this.shotIn -= dt) <= 0) {
      this.shots--;
      this.shotIn = this.item.mainGun === 'cannon' ? 0.36 : 0.13;
      this.kick = 1;
      this.onShot?.(this.item.mainGun);
    }
    this.kick = Math.max(0, this.kick - dt * 7);
    this.spin += dt * (this.shots > 0 ? 26 : 0.6);
    this.flash = Math.max(0, this.flash - dt * 1.7);
    this.air.frame(this.clock);
  }

  place() {
    const { parts, item, yaw } = this;
    const spec = VEHICLE[item.vehicle] ?? VEHICLE.jeep;
    const y = TABLE.y + this.lift;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const breathe = Math.sin(this.clock * 1.6) * 0.004;
    this.turntable.begin();
    this.turntable.add(0, 0, 0, yaw);
    this.turntable.end();
    parts.begin();
    this.pieces ??= piecesOf(item);
    const aim = yaw + Math.sin(this.clock * 0.5) * 0.22;
    const gx = RING_X * c;
    const gz = RING_X * s;
    const gun = this.gunPose;
    gun.recoil = this.kick;
    gun.spin = this.spin;
    gun.open = item.mainGun === 'plasma' ? 0.55 + 0.45 * Math.sin(this.clock * 3) : 0;
    const { fitting, hullPose } = this;
    hullPose.tilt = breathe;
    for (const p of this.pieces) {
      const high = y + p.y + (fitting.y > 0 && p.level === fitting.level && p.slot === PIECE[fitting.slot] ? fitting.y : 0);
      if (p.slot === 'gun') parts.get(p.name, true).add(gx, high + spec.ring, gz, aim, gun);
      else parts.get(p.name, true).add(0, high, 0, yaw, hullPose);
    }
    if (spec.gunner) parts.get('gunner').add(gx, y + spec.ring, gz, aim, { recoil: this.kick * 0.5 });
    const orbit = this.clock * 0.6;
    parts.get('drone.gun').add(Math.cos(orbit) * 50, 58 + Math.sin(this.clock * 2) * 2.5, Math.sin(orbit) * 40 - 10, orbit + 1.8, { tilt: -0.08, roll: 0.1 });
    const lone = this.focus === 'heavyWeapon' ? yaw - START_YAW : 0;
    this.layRockets(item.heavyWeapon, STAND.x, STAND.y, STAND.z, 2.75 + lone);
    parts.end();
  }

  shoot() {
    const { camera, view, light } = this;
    const distance = view.across / 2 / TAN_X;
    const p = (view.pitch * Math.PI) / 180;
    camera.fov = (2 * Math.atan(TAN_X / this.aspect) * 180) / Math.PI;
    camera.aspect = this.aspect;
    camera.position.set(view.x, view.y + Math.sin(p) * distance, view.z + Math.cos(p) * distance);
    camera.lookAt(view.x, view.y, view.z);
    camera.setViewOffset(1, 1, 0, 0.5 - view.cy, 1, 1); // slides the picture without bending it
    const { values } = light;
    values.uInkWidth = view.across / 300;
    values.uTime = this.clock;
    light.set(3, FILL_AT, 190, this.flash > 0.02 ? WARM : NEUTRAL, this.flash > 0.02 ? this.flash * 4.5 : 0.3);
    this.air.uPixels.value = this.renderer.domElement.width / 2 / TAN_X;
  }

  draw(dt) {
    if (!this.on) return;
    if (!this.room) this.build();
    this.move(dt);
    this.shoot();
    this.light.swap();
    if (this.queue.length && this.drawn > 1) this.photograph(this.queue.shift());
    this.place();
    this.renderer.render(this.scene, this.camera);
    this.light.swap();
    this.drawn++;
  }
}
