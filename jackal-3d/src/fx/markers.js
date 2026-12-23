// Signs the player steers by: weapon range, the locked target, dash and invulnerability under the
// jeep, where shells and bombs will land, landing pads, supply points, drops worth picking up.
// Red is danger and nothing else; gold, green and cyan are good.

import { OVER, S } from '../sprites.js';
import { Anchor } from './shot/anchor.js';
import { clamp, ease, INK, mix } from './shot/tools.js';

const LOCK_TIME = 0.13;
const LOST_TIME = 0.12;
const CLOSE = 10; // the last steps before a shell lands: everything blinks
const BLINK = 12; // per second
const UP = Math.PI / 2;
const DROP_COLOR = { gun: INK.gold, heavy: INK.orange, drone: INK.cyan };

export class Markers {
  constructor(fx) {
    this.fx = fx;
    this.jeep = new Anchor(fx.units);
    this.target = new Anchor(fx.units);
    this.beam = { alpha: 1, over: OVER.MINE };
  }

  reset(world) {
    this.jeep.ride(world.player, 0, 0, 0, 0);
    this.jeep.step(world);
    this.lock = null;
    this.lockAt = this.lostAt = -9;
    this.readyAt = -9;
    this.dashWas = 0;
    this.rangeNow = world.player.range;
  }

  after(world) {
    const p = world.player;
    this.jeep.step(world);
    this.rangeNow += (p.range - this.rangeNow) * 0.12;
    if (this.dashWas > 0 && p.dashCd <= 0) this.readyAt = this.fx.now;
    this.dashWas = p.dashCd;
    this.follow(world);
  }

  /** Finds the thing the gun is locked on; it may be a unit or a missile. */
  follow(world) {
    const id = world.player.dead ? null : world.player.targetId;
    if (!this.lock || this.lock.id !== id || this.lock.dead || this.lock.gone) {
      const was = this.lock;
      this.lock = id === null ? null : world.near.find(e => e.id === id && !e.dead) ?? world.missiles.find(m => m.id === id && !m.gone) ?? null;
      if (this.lock) {
        this.lockAt = this.fx.now;
        this.lockR = (this.lock.r ?? 8) * (this.lock.isBoss ? 1.25 : 1) + 11;
        this.target.ride(this.lock, 0, 0, 0, 0);
      } else if (was) {
        this.lostAt = this.fx.now;
      }
    }
    if (this.lock) this.target.step(world);
  }

  draw(world, rig, alpha, time) {
    const at = this.jeep.at(alpha);
    if (!world.player.dead) this.drawJeep(world.player, at, time);
    this.drawLock(alpha, time);
    this.drawPads(world, time);
    this.drawDrops(world, time);
    for (const r of world.reticles) this.drawReticle(r, r.timer + 1 - alpha, at, time);
    for (let i = 0; i < world.airstrikes.length; i++) this.drawStrike(world.airstrikes[i], world.airstrikes[i].timer + 1 - alpha, i, time);
    this.drawMines(world, alpha, time);
  }

  // ---------- the jeep ----------

  drawJeep(p, at, time) {
    const { marks } = this.fx.sprites;
    marks.dashes(at.x, at.z, this.rangeNow, 2.6, INK.cream, this.lock ? 0.26 : 0.4, 36, 0.5, -time * 0.05);

    // The ring under the wheels fills up while the dash recharges and pops when it is ready.
    const charge = p.dashCdMax ? 1 - clamp(p.dashCd / p.dashCdMax, 0, 1) : 1;
    const ready = (time - this.readyAt) / 0.3;
    const safe = p.inv > 0 || p.dashInv > 0;
    const pulse = safe ? 0.675 + 0.325 * Math.cos(time * 25) : charge < 1 ? 0.75 : 0.42;
    const r = 34;
    if (charge < 1) {
      marks.ring(at.x, at.z, r, 3.4, INK.cyanDeep, 0.3);
      marks.arc(at.x, at.z, r, 3.4, INK.cyan, pulse, -UP, Math.PI * charge);
    } else {
      marks.ring(at.x, at.z, r, safe ? 5 : 3, INK.cyan, pulse, safe ? 0.8 : 0);
    }
    if (ready >= 0 && ready < 1) marks.ring(at.x, at.z, mix(r, 54, ease(ready)), 5 * (1 - ready) + 1, INK.cyan, 1 - ready, 1);
  }

  // ---------- the target ----------

  drawLock(alpha, time) {
    const { alerts, marks } = this.fx.sprites;
    const caught = clamp((time - this.lockAt) / LOCK_TIME, 0, 1);
    const lost = clamp((time - this.lostAt) / LOST_TIME, 0, 1);
    if (!this.lock && lost >= 1) return;
    const t = this.target.at(alpha);
    const r = this.lockR * (this.lock ? mix(1.5, 1, ease(caught)) : 1 + 0.35 * lost) + Math.sin(time * 9) * 0.8;
    const a = this.lock ? 0.35 + 0.65 * caught : 1 - lost;
    marks.ring(t.x, t.z, r - 3, 1.6, INK.paper, 0.3 * a);
    alerts.dashes(t.x, t.z, r + 2, 5, INK.paper, a, 4, 0.36, Math.PI / 4 + (1 - caught) * 0.8, 0.5);
  }

  // ---------- falling shells and bombs ----------

  drawReticle(r, left, jeep, time) {
    if (!this.fx.sees(r.x, r.y, r.r * 2)) return;
    const { marks, alerts } = this.fx.sprites;
    const k = clamp(1 - left / r.maxTimer, 0, 1);
    const white = left < CLOSE && (time * BLINK) % 1 < 0.5;
    if (r.web) { // it only holds the jeep: pale, no red
      marks.disc(r.x, r.y, r.r - 2, INK.web, mix(0.2, 0.4, k), k);
      marks.dashes(r.x, r.y, r.r, 5, white ? INK.white : INK.web, 0.95, 9, 0.6, time * 1.5, 0.4);
      return;
    }
    const color = white ? INK.white : INK.red;
    marks.disc(r.x, r.y, r.r - 2, INK.red, mix(0.34, 0.62, k), k);
    marks.ring(r.x, r.y, r.r, 5.6, color, 1, 0.35);
    marks.ring(r.x, r.y, r.r * (2 - k), 4, color, 0.55 + 0.45 * k);
    // Again on top of smoke and vehicles, stronger when the jeep stands in it.
    const inside = Math.hypot(jeep.x - r.x, jeep.z - r.y) < r.r + 8;
    alerts.ring(r.x, r.y, r.r, inside ? 5.6 : 3.4, color, inside ? 0.75 : 0.42, 0.35);
    if (inside) alerts.disc(r.x, r.y, r.r - 2, INK.red, 0.2, k);
  }

  /** The captain's bombs: gold, no fill, lit up one after the other in the order they fall. */
  drawStrike(s, left, i, time) {
    if (!this.fx.sees(s.x, s.y, s.r)) return;
    const { marks, alerts } = this.fx.sprites;
    const age = s.maxTimer - left;
    const come = clamp((age - i * 2.4) / 7, 0, 1);
    if (come <= 0) return;
    const r = mix(s.r * 1.5, s.r * 0.72, ease(come));
    marks.dashes(s.x, s.y, r, 6, INK.gold, come, 8, 0.62, time * 2.4 * (i % 2 ? 1 : -1), 0.4);
    alerts.dashes(s.x, s.y, r * 0.5, 5, INK.gold, come * 0.9, 4, 0.3, time * -3, 0.4);
    if (left < 12) marks.disc(s.x, s.y, r, INK.gold, 0.32 * (1 - left / 12), 0);
  }

  drawMines(world, alpha, time) {
    const { marks, alerts } = this.fx.sprites;
    for (const e of world.near) {
      if (e.type !== 'landmine' || !(e.fuse > 0) || e.dead) continue;
      const k = 1 - (e.fuse + 1 - alpha) / 30;
      const color = (time * (6 + 10 * k)) % 1 < 0.5 ? INK.white : INK.red;
      marks.disc(e.x, e.y, 50, INK.red, mix(0.3, 0.6, k), k);
      marks.ring(e.x, e.y, 52, 5, color, 1, 0.35);
      alerts.ring(e.x, e.y, 52, 3.4, color, 0.5, 0.35);
    }
  }

  // ---------- places to go, things to take ----------

  pillar(x, z, color, high, wide, alpha) {
    this.fx.sprites.along(OVER.MINE, S.TRAIL, x, high * 0.5 + 4, z, 0, -UP, high, wide, color, alpha, 0.4);
  }

  drawPads(world, time) {
    const { marks } = this.fx.sprites;
    const { cargo } = world.player;
    const heli = world.helicopter;
    for (const pad of world.helipads) {
      if (!this.fx.sees(pad.x, pad.y, pad.r + 60)) continue;
      const busy = heli.padId === pad.id && heli.state !== 'idle';
      if (!cargo.length && !busy) {
        marks.dashes(pad.x, pad.y, pad.r + 6, 3, INK.green, 0.35, 16, 0.5, time * 0.2);
        continue;
      }
      const wave = (time * 0.9) % 1;
      marks.dashes(pad.x, pad.y, pad.r + 8, 6, INK.green, 0.95, 12, 0.6, time * 0.8, 0.5);
      marks.ring(pad.x, pad.y, mix(pad.r + 46, pad.r + 10, wave), 4, INK.green, wave * 0.8);
      if (!busy) this.pillar(pad.x, pad.y, INK.green, 92, 54, 0.3 + 0.1 * Math.sin(time * 5));
    }
    for (const b of world.skillBeacons) {
      if (b.used || !this.fx.sees(b.x, b.y, 90)) continue;
      const wave = (time * 0.7) % 1;
      const color = b.secret ? INK.gold : INK.cyan;
      marks.dashes(b.x, b.y, 40, 5, color, 0.95, 6, 0.66, -time * 1.4, 0.6);
      marks.ring(b.x, b.y, mix(40, 72, ease(wave)), 4 * (1 - wave) + 0.8, color, 0.8 * (1 - wave));
      this.pillar(b.x, b.y, color, 110, 40, 0.36 + 0.1 * Math.sin(time * 4));
    }
  }

  drawDrops(world, time) {
    const { marks } = this.fx.sprites;
    for (const pk of world.pickups) {
      if (pk.kind === 'coin' || !this.fx.sees(pk.x, pk.y)) continue;
      const heal = pk.kind === 'heal';
      const color = heal ? INK.green : DROP_COLOR[pk.slot] ?? INK.gold;
      const fading = pk.life < 120 && pk.life % 12 < 5 ? 0.25 : 1;
      marks.glow(pk.x, pk.y, 44, color, 0.5 * fading);
      marks.dashes(pk.x, pk.y, 25 + Math.sin(time * 5 + pk.id) * 1.6, 4, color, 0.95 * fading, 4, 0.62, time * 1.8, 0.5);
      if (!heal && !pk.pulled) this.pillar(pk.x, pk.y, color, 84, 26, 0.42 * fading);
    }
  }
}

