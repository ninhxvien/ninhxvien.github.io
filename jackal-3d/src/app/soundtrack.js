// Turns sim events into calls on the sound engine: which sound, how loud, from which side.

import { angleDiff } from '../sim/rng.js';
import { radar, RADAR_REACH } from '../sim/secrets.js';

const LOOPS = ['gun.flamer', 'engine', 'chopper', 'lowhp', 'boss.engine', 'beam', 'burning'];
const BOOM = { barrel: 'big', airstrike: 'big', death: 'medium', shell: 'small', rocket: 'medium', swarm: 'small', napalm: 'fire', torpedo: 'medium', mine: 'medium', grenade: 'small', missile: 'small', artillery: 'medium', boss: 'big' };
const ENEMY_GUN = {
  soldier: 'enemy.rifle', tunnel_soldier: 'enemy.shotgun', sniper: 'sniper.fire', tank: 'enemy.cannon', rocket_tank: 'enemy.missile',
  officer: 'enemy.rifle', engineer: 'enemy.rifle', raider: 'enemy.shotgun', hunter: 'enemy.rifle',
  wall_cannon: 'enemy.cannon', turret: 'enemy.cannon', hidden_turret: 'enemy.rocket', circle_tower: 'enemy.cannon',
};

// The sim also sends old 'sfx' names next to its typed events. Only these say something new.
const PLAIN = {
  sniperLock: 'sniper.lock', powerDown: 'power.down', help: 'help', die: 'die',
  zap: 'zap', bossFlame: 'flame.burst', webSpit: 'web.spit', spiderJump: 'spider.jump', gunrun: 'boss.gun', bossBeam: 'rail.fire',
};
/** A boss attack: when it starts to load, and when it lets go. null = something else already makes the sound. */
const LOADS = {
  charge: 'boss.charge', rail: 'rail.charge', cross: 'rail.charge', missiles: 'silo', drop: 'jet', carpet: 'jet',
  strafe: 'boss.charge', sweep: 'rail.charge', salvo: 'silo', drones: 'silo', gunrun: null,
  needles: 'spider.hiss', leap: 'spider.hiss', web: 'spider.hiss', stomp: 'boss.charge', brood: 'silo', pounce: null,
  flame: 'boss.charge', firebombs: 'silo', bolts: 'rail.charge', link: 'rail.charge', linked: null,
  stun: null, enter: null, phase: null, ram: null,
};
const LETS_GO = {
  ram: 'boss.ram', charge: 'boss.ram', rail: 'rail.fire', cross: 'rail.fire', strafe: 'sniper.lock', leap: 'sniper.lock', drones: 'enemy.missile', brood: 'hatch', stomp: null,
};
const SILENT = new Set(['beam', 'web', 'flame']); // muzzle kinds whose sound comes as an 'sfx' event

export class Soundtrack {
  constructor(audio) {
    this.audio = audio;
    this.heat = 0;
    this.fire = 0;
    this.beep = 0;
    this.skid = 0;
    this.sweep = 0;
    this.heading = 0;
  }

  /** 'menu' | 'stage' | 'victory' | 'defeat' */
  scene(name) {
    for (const l of LOOPS) this.audio.loop?.(l, false);
    this.audio.music?.(name);
    this.audio.duck?.(0);
    this.heat = 0;
    this.silent = false;
  }

  pause(on) {
    this.silent = on;
    if (on) for (const l of LOOPS) this.audio.loop?.(l, false);
    this.audio.duck?.(on ? 0.7 : 0, 1e5); // until the stage goes on
  }

  at(game, x, z) {
    if (x === undefined) return { x: 0, y: 0 };
    const s = game.rig.project(x, 10, z);
    return { x: Math.max(-1, Math.min(1, s.x)), y: Math.max(0, Math.min(1, Math.hypot(s.x, s.y) - 0.7)) };
  }

  hear(e, world, game) {
    const { audio } = this;
    const play = (name, options) => audio.play(name, { ...this.at(game, e.x, e.y), ...options });
    const p = world.player;
    switch (e.type) {
      case 'sfx':
        if (PLAIN[e.name]) play(PLAIN[e.name]);
        if (e.name === 'help') play('door.open');
        break;
      case 'hatch': play('hatch'); break;
      case 'muzzle':
        if (e.gun === 'flamer') this.fire = 0.2;
        else play(`gun.${e.gun}`, { rate: 1 + (p.stars - 1) * 0.02 });
        break;
      case 'heavyFire': play(`heavy.${e.weapon}`); break;
      case 'droneFire': play(`drone.${e.kind}`, { gain: 0.5 }); break;
      case 'enemyMuzzle': {
        const { type, visual, isBoss } = e.enemy ?? {};
        if (SILENT.has(e.kind)) break;
        if (e.kind === 'shell') play(visual === 'bomb' ? 'enemy.grenade' : 'enemy.mortar');
        else if (isBoss) play(e.kind === 'missile' ? 'enemy.missile' : e.big ? 'enemy.cannon' : 'enemy.shotgun');
        else if (type === 'bazooka_soldier') play({ shotgun: 'enemy.shotgun', shield: 'enemy.rifle', bomb: 'enemy.grenade' }[visual] ?? 'enemy.rocket');
        else play(ENEMY_GUN[type] ?? 'enemy.rifle');
        break;
      }
      case 'hitSpark':
        play(`hit.${e.surface ?? 'metal'}`, { gain: 0.7 });
        if (e.crit) play('crit', { gain: 0.6 });
        break;
      case 'explosion': {
        if (e.cause === 'bolt') {
          play('zap');
          break;
        }
        const kind = BOOM[e.cause] ?? (e.big ? 'medium' : 'small');
        const size = kind === 'medium' && e.size > 110 ? 'big' : kind;
        play(`boom.${size}`);
        if (size === 'big') audio.duck?.(0.45, 0.4);
        this.heat += 0.06;
        break;
      }
      case 'kill':
        this.heat += e.enemy.r > 17 ? 0.1 : 0.035;
        play('kill', { gain: 0.5, rate: Math.min(1.6, 1 + (p.combo ?? 0) * 0.02) });
        break;
      case 'crush': play('crush'); break;
      case 'dash':
        play('dash');
        play('skid', { gain: 0.5, delay: 0.08 });
        break;
      case 'secondWind': play('shield.up'); break;
      case 'skillDraft': play('capsule'); break;
      case 'skillChosen': play('weapon.up'); break;
      case 'equipChanged': play('capsule', { gain: 0.8 }); break;
      case 'playerHit': play('hurt'); break;
      case 'shieldBreak': play('shield.break'); break;
      case 'shieldBlock': play('hit.shield'); break;
      case 'pickup': play({ coin: 'coin', heal: 'heal' }[e.kind] ?? 'capsule'); break;
      case 'weaponUp': play('weapon.up'); break;
      case 'rescue': play('rescue'); break;
      case 'extract': play('thanks'); break;
      case 'gateOpen': play('gate.open'); break;
      case 'airstrike':
        play('airstrike.call');
        audio.play('jet', { delay: 0.5 });
        audio.play('bomb.fall', { delay: 0.75, gain: 0.8 });
        break;
      case 'revive': play('revive'); break;
      case 'stun': play('boss.stun'); break;
      case 'bossStart':
        audio.play('warning');
        audio.duck?.(0.5, 1.2);
        audio.music?.('boss');
        break;
      case 'bossPhase':
        play('boss.phase');
        audio.duck?.(0.6, 0.9);
        audio.music?.('boss2');
        break;
      case 'bossDie':
        play('boss.die');
        audio.duck?.(0.8, 1.4);
        audio.music?.(null);
        break;
      case 'bossAttack':
        if (e.phase === 'start') {
          const name = LOADS[e.kind] === undefined ? 'boss.charge' : LOADS[e.kind];
          if (name) play(name, { gain: 0.8, ...this.at(game, e.boss.x, e.boss.y) });
        } else if (e.phase === 'fire') {
          const name = LETS_GO[e.kind] === undefined ? 'enemy.cannon' : LETS_GO[e.kind];
          if (name) play(name, this.at(game, e.boss.x, e.boss.y));
        }
        break;
      case 'slam':
        play('boss.ram');
        audio.duck?.(0.4, 0.3);
        break;
      case 'twinDown':
        play('boss.phase');
        audio.duck?.(0.6, 0.9);
        break;
      case 'order':
        if (e.phase === 'call') play('order.call');
        break;
      case 'mend': play('weld', { gain: 0.7 }); break;
      case 'building': play('door.open', { gain: 0.8 }); break;
      case 'gunBuilt': play('gun.built'); break;
      case 'mineDropped': play('hatch', { gain: 0.6 }); break;
      case 'ambush': audio.play('sniper.lock', { gain: 0.9 }); break;
      case 'siege':
        if (e.phase === 'warn') {
          audio.play('siren');
          audio.duck?.(0.35, 1.2);
          this.heat += 0.4;
        } else if (e.phase === 'won') play('weapon.up');
        break;
      case 'plane': audio.play('plane'); break;
      case 'jump': play('chute', { delay: 0.25 }); break;
      case 'touchdown':
        if (e.heavy) {
          play('boss.ram', { gain: 0.8 });
          audio.duck?.(0.3, 0.25);
        } else play('dig', { gain: 0.9 });
        break;
      case 'dig': play('dig'); break;
      case 'secret':
        play('secret');
        if (e.kind === 'vault') play('gate.open', { gain: 0.8 });
        break;
      case 'secretLoot': play('chest'); break;
      case 'vault':
        if (e.phase === 'alarm') play('alarm');
        else if (e.phase === 'wave') play('hatch');
        break;
      case 'nova': play('nova'); break;
      case 'batter':
        play('boss.ram', { gain: 0.7, rate: 1.25 });
        play('crush');
        break;
      case 'scrap': play('heal', { gain: 0.35, rate: 1.2 }); break;
      case 'diveWarn': play('dive.lock'); break;
      case 'dive': play('dive'); break;
      default:
    }
  }

  frame(game, mode, dt) {
    const { audio } = this;
    if (this.silent || !audio.loop) return;
    const { world } = game;
    const p = world.player;
    const live = mode === 'play' && !p.dead;
    const speed = Math.hypot(p.vx, p.vy);
    this.fire = Math.max(0, this.fire - dt);
    audio.loop('engine', live, { gain: 0.35 + Math.min(1, speed / 4) * 0.4, rate: 0.7 + Math.min(1.4, speed / 4) * 0.7 });
    audio.loop('gun.flamer', live && this.fire > 0, {});
    audio.loop('lowhp', live && p.hp / p.maxHp < 0.28, {});
    const heli = world.helicopter;
    const b = world.boss;
    const gunship = live && world.bossActive && b.fly && !b.dead;
    if (gunship) audio.loop('chopper', true, { gain: 0.9, rate: 0.82, x: this.at(game, b.x, b.y).x });
    else audio.loop('chopper', heli.state !== 'idle', { gain: 1 - 0.6 * Math.min(1, heli.alt ?? 0), rate: 1, x: this.at(game, heli.x, heli.y).x });
    audio.loop('burning', live && world.bossActive && [b, b.partner].some(q => q?.attack?.kind === 'flame' && q.attack.t >= q.attack.warn), { gain: 1.6 });
    audio.loop('boss.engine', live && world.bossActive && !b.dead, { rate: b.phase === 2 ? 1.25 : 1, x: world.bossActive ? this.at(game, b.x, b.y).x : 0 });
    audio.loop('beam', live && !!world.beams?.some(q => q.t >= q.warn), {});
    // Music follows how much is going on around the jeep.
    let near = 0;
    let armed = false;
    for (const e of world.enemies) {
      if (e.dead || Math.abs(e.x - p.x) > 340 || Math.abs(e.y - p.y) > 480) continue;
      if (e.type === 'landmine') armed ||= e.fuse > 0;
      else if (e.type === 'crawler') {
        armed ||= e.fuse > 0;
        near++;
      }
      else if (e.tier !== 0) near++;
    }
    this.beep -= dt;
    if (armed && live && this.beep <= 0) {
      audio.play('mine.beep');
      this.beep = 0.12;
    }
    // The detector: faster and higher, the closer the jeep is to something hidden.
    this.sweep -= dt;
    if (live && this.sweep <= 0 && !world.bossActive) {
      const near = radar(world);
      const k = near && near.secret.state !== 'alarm' ? 1 - near.d / RADAR_REACH : 0;
      if (k > 0.25) audio.play('radar', { gain: 0.35 + 0.5 * k, rate: 0.85 + 0.45 * k });
      this.sweep = k > 0.25 ? 1.7 - 1.4 * k : 0.3;
    }
    // Tyres squeal when the hull swings round at speed.
    const swing = Math.abs(angleDiff(this.heading, p.bodyAngle));
    this.heading = p.bodyAngle;
    this.skid -= dt;
    if (live && speed > 3 && swing / Math.max(dt, 0.004) > 8 && this.skid <= 0) {
      audio.play('skid', { gain: 0.4 });
      this.skid = 1.6;
    }
    this.heat = Math.max(0, Math.min(1.2, this.heat - dt * 0.12));
    const goal = Math.min(1, near * 0.07 + this.heat * 0.7);
    audio.intensity = (audio.intensity ?? 0) + (goal - (audio.intensity ?? 0)) * Math.min(1, dt * 1.5);
  }
}
