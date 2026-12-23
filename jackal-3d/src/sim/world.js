// Pure headless Jackal World orchestrator (60Hz fixed step, zero browser dependencies)

import { BULLET_CAP, HEAVY_WEAPONS, MAIN_GUNS, PLAYER_BASE, stageTuning, SUPPORT, VIEW_H, VIEW_W } from './data.js';
import { stepBeams, stepBullets, stepFires, stepReticles } from './bullets.js';
import { partnerLost, spawnBoss } from './bosses.js';
import { MAX_DRONES, draftCards } from './cards.js';
import { coinWorth, damagePlayer, explode, healPlayer, markDead, stepNova } from './damage.js';
import { stepDirector } from './director.js';
import { spawnAmbusher } from './elites.js';
import { ENCOUNTERS, promote } from './encounters.js';
import { makeEnemy, stepEnemies } from './enemies.js';
import { STAGES } from './levels.js';
import { createPlayer, equipLoadout, stepPlayer } from './player.js';
import { clamp, createRng, dist, hyp } from './rng.js';
import { placeSecrets, stepSecrets } from './secrets.js';

export { stageReward } from './data.js';

const NEAR_R = 780; // everything that can touch the jeep, its shots or the screen
const MAX_FIRES = 24;

export class World {
  /** opts: stageIndex, seed, loadout, hard, support, firstClear, god, noRevivePrompt */
  constructor(opts = {}) {
    this.stageIndex = clamp(opts.stageIndex ?? 0, 0, STAGES.length - 1);
    this.seed = opts.seed ?? 1;
    this.god = !!opts.god;
    this.hard = !!opts.hard;
    this.firstClear = !!opts.firstClear;
    this.noRevivePrompt = !!opts.noRevivePrompt;
    this.rng = createRng(this.seed);
    this.stage = STAGES[this.stageIndex];
    this.tune = stageTuning(this.stageIndex, this.hard);
    this.width = this.stage.width || VIEW_W;
    this.height = this.stage.height;
    this.nextId = 1;
    this.frame = 0;
    this.time = 0;
    this.state = 'play'; // 'play' | 'draft' | 'revive' | 'clear' | 'over'
    this.bossActive = false;
    this.bossDefeated = false;
    this.clearTimer = 0;
    this.events = [];

    this.walls = this.stage.walls.map(w => ({ ...w }));
    this.gates = this.stage.gates.map(g => ({ ...g, open: false, openAnim: 0 }));
    this.helipads = this.stage.helipads.map(h => ({ ...h }));
    this.skillBeacons = this.stage.skillBeacons.map(b => ({ ...b, used: false }));
    this.roadArrows = (this.stage.roadArrows || []).map(a => ({ ...a }));
    this.traps = (this.stage.traps || []).map(makeTrap);

    this.player = createPlayer(this.stage.spawn, opts.loadout || {});
    // Extra armour after losing this stage; hard mode is for those who do not want help.
    this.support = this.hard ? 0 : clamp(opts.support ?? 0, 0, SUPPORT.length - 1);
    this.player.dmgTakenMult *= SUPPORT[this.support];
    this.camX = clamp(this.player.x - VIEW_W * 0.5, 0, Math.max(0, this.width - VIEW_W));
    this.camY = clamp(this.player.y - VIEW_H * 0.65, 0, Math.max(0, this.height - VIEW_H));
    this.camLookY = 0;

    this.enemies = []; // never spliced or reordered: the view uses the index
    this.near = []; // living enemies around the jeep, rebuilt every frame
    this.missiles = []; // enemy missiles that can be shot down, rebuilt every frame
    this.enemyBulletCount = 0;
    this.bulletCap = BULLET_CAP;
    this.fireGate = 0; // frames until the next enemy attack may start
    this.blastDepth = 0;
    this.turns = 0;
    this.pack = []; // living hunter drones
    this.packA = 0;
    this.diveGate = 0;
    this.campT = 0; // frames the jeep has stayed around campX, campY
    this.campX = this.player.x;
    this.campY = this.player.y;
    this.nadeFrame = 0;
    this.met = new Set();
    this.plan = ENCOUNTERS[this.stageIndex];
    this.ambushes = this.plan.ambush.map(a => ({ ...a, sent: 0, wait: 0 }));
    this.siege = null; // the surprise attack going on, see director.js
    this.siegeNo = 0;
    this.siegeWait = this.plan.siege.first;
    this.plane = null;
    this._populate();
    this.secrets = placeSecrets(this);

    this.prisoners = [];
    this.bullets = [];
    this.reticles = [];
    this.beams = [];
    this.fires = []; // burning ground: the player's, or a boss's when hostile
    this.webs = [];
    this.pickups = [];
    this.airstrikes = [];
    this.draftChoices = [];
    this.objectives = this._objectives();

    const pad = this.helipads[0];
    this.helicopter = {
      x: pad ? pad.x : 270,
      y: pad ? pad.y - 160 : 800,
      padId: pad ? pad.id : null,
      padX: pad ? pad.x : 270,
      padY: pad ? pad.y : 800,
      state: 'idle', // 'idle' | 'approaching' | 'landed' | 'departing'
      alt: 1, // 1 = high sky, 0 = landed on pad
      rotorAngle: 0,
      unloadTimer: 0,
      stayTimer: 0,
      dustTimer: 0,
    };
  }

  _populate() {
    for (const def of promote(this.stage.enemies, this.plan)) this.enemies.push(makeEnemy(this, def));
    this.totalPrisoners = 0;
    for (const bk of this.stage.bunkers) {
      this.totalPrisoners += bk.count;
      const e = makeEnemy(this, { id: bk.id, type: 'prison_bunker', x: bk.x, y: bk.y, visual: bk.visual });
      e.prisonCount = bk.count;
      e.prisonGold = !!bk.gold;
      this.enemies.push(e);
    }
    for (const cr of this.stage.crates) this.enemies.push(makeEnemy(this, { ...cr, type: 'crate' }));
    this.boss = spawnBoss(this, { ...this.stage.boss, type: this.plan.boss ?? this.stage.boss.type });
    this.enemies.push(this.boss);
    if (this.plan.partner) this.enemies.push(spawnBoss(this, { ...this.stage.boss, type: this.plan.partner }, this.boss));
  }

  // ---------- mission stars ----------

  _objectives() {
    const list = [
      { id: 'clear', label: 'Defeat the boss', need: 1, have: 0, done: false, failed: false },
      { id: 'pow', label: `Rescue ${this.tune.powNeed} prisoners`, need: Math.min(this.tune.powNeed, this.totalPrisoners), have: 0, done: false, failed: false },
    ];
    list.push(this.tune.third === 'time'
      ? { id: 'time', label: `Finish within ${Math.floor(this.tune.timeSec / 60)}:${String(this.tune.timeSec % 60).padStart(2, '0')}`, need: this.tune.timeSec, have: 0, done: false, failed: false }
      : { id: 'nodeath', label: 'Never go down', need: 0, have: 0, done: false, failed: false });
    return list;
  }

  /** Live progress; 'time' and 'nodeath' are only won together with the boss. */
  _stepObjectives() {
    const p = this.player;
    for (const o of this.objectives) {
      if (o.done || o.failed) continue;
      let done = false;
      let failed = false;
      if (o.id === 'clear') {
        o.have = this.bossDefeated ? 1 : 0;
        done = this.bossDefeated;
      } else if (o.id === 'pow') {
        o.have = Math.min(o.need, p.extractedCount);
        done = p.extractedCount >= o.need;
      } else if (o.id === 'time') {
        o.have = Math.floor(this.frame / 60);
        failed = o.have > o.need;
        done = this.bossDefeated && !failed;
      } else {
        o.have = p.deaths;
        failed = p.deaths > 0;
        done = this.bossDefeated && !failed;
      }
      if (!done && !failed) continue;
      o.done = done;
      o.failed = failed;
      this.events.push({ type: 'objective', id: o.id, done });
    }
  }

  get missionStars() {
    return this.bossDefeated ? this.objectives.filter(o => o.done).length : 0;
  }

  // ---------- draft, revive, give up ----------

  revive() {
    const p = this.player;
    if (this.state !== 'revive' || p.revivesLeft <= 0) return false;
    p.revivesLeft--;
    p.dead = false;
    p.hp = p.maxHp;
    p.shield = p.maxShield;
    p.shieldRegenDelay = 0;
    p.inv = 150;
    p.dashTimer = 0;
    p.dashInv = 0;
    p.dashCd = 0;
    p.vx = p.vy = p.knockX = p.knockY = 0;
    p.lowHpArmed = true;
    this.clearDanger();
    this.state = 'play';
    this.events.push({ type: 'revive' });
    this.events.push({ type: 'sfx', name: 'upgrade' });
    return true;
  }

  giveUp() {
    if (this.state !== 'revive') return false;
    this.state = 'over';
    return true;
  }

  chooseSkill(idx) {
    if (this.state !== 'draft' || !this.draftChoices.length) return false;
    const card = this.draftChoices[clamp(Math.floor(Number(idx)) || 0, 0, this.draftChoices.length - 1)];
    card.apply(this.player);
    this.player.skillsPicked.push({ id: card.id, title: card.title, badge: card.badge, color: card.color, rarity: card.rarity });
    this.draftChoices = [];
    this.state = 'play';
    this.events.push({ type: 'skillChosen', card });
    this.events.push({ type: 'sfx', name: 'upgrade' });
    return true;
  }

  /** Never while dead, dying or already won: revive and clear must not be overtaken. */
  _openSkillDraft(secret = 0) {
    if (this.state !== 'play' || this.player.dead || this.bossDefeated) return false;
    this.draftChoices = draftCards(this.rng, this.player, 3, secret);
    this.state = 'draft';
    this.events.push({ type: 'skillDraft', choices: this.draftChoices, secret });
    this.events.push({ type: 'sfx', name: 'powerUp' });
    return true;
  }

  // ---------- shared helpers ----------

  onScreen(x, y, pad = 0) {
    return x > this.camX - pad && x < this.camX + VIEW_W + pad && y > this.camY - pad && y < this.camY + VIEW_H + pad;
  }

  /** Removes everything in flight that could hurt the jeep. Only call between the steps of a frame. */
  clearDanger() {
    for (const b of this.bullets) if (!b.fromPlayer) b.gone = true;
    this.bullets = this.bullets.filter(b => b.fromPlayer);
    this.missiles.length = 0;
    this.reticles = [];
    this.webs = [];
    this.fires = this.fires.filter(f => !f.hostile);
    this.enemyBulletCount = 0;
  }

  addFire(x, y, r, life, dps) {
    if (this.fires.length >= MAX_FIRES) this.fires.shift();
    this.fires.push({ id: ++this.nextId, x, y, r, life, maxLife: life, dps });
  }

  /** Burning ground that hurts the jeep. */
  addEmber(x, y, r, life, damage) {
    if (this.fires.length >= MAX_FIRES) this.fires.shift();
    this.fires.push({ id: ++this.nextId, x, y, r, life, maxLife: life, dps: 0, hostile: true, damage });
  }

  /** Sticky ground: slows the jeep down, a dash tears it free. */
  addWeb(x, y, r) {
    if (this.webs.length >= 8) this.webs.shift();
    this.webs.push({ id: ++this.nextId, x, y, r, life: 420, maxLife: 420 });
    this.events.push({ type: 'webLand', x, y, r });
  }

  /** Life left of the whole boss fight, 0-1: the bar shows this. */
  get bossLife() {
    const b = this.boss;
    const mate = b.partner;
    if (!mate) return b.dead ? 0 : b.hp / b.maxHp;
    return (Math.max(0, b.hp) + Math.max(0, mate.hp)) / (b.maxHp + mate.maxHp);
  }

  _explodeAoE(x, y, radius, damage, fromPlayer = true, cause = 'rocket') {
    explode(this, x, y, radius, damage, fromPlayer, cause);
  }

  _onBossDead(boss) {
    if (boss.partner && !boss.partner.dead) {
      partnerLost(this, boss);
      return;
    }
    this.bossDefeated = true;
    this.clearEnemyBulletsPending = true; // the bullet list is being stepped right now
    this.beams = [];
    this.clearTimer = 50;
    if (boss.attack) {
      this.events.push({ type: 'bossAttack', boss, kind: boss.attack.kind, phase: 'end' });
      boss.attack = null;
    }
    boss.aimProgress = 0;
    for (const e of this.enemies) {
      if (e.minion && !e.dead) markDead(this, e, Math.atan2(e.y - boss.y, e.x - boss.x), 'blast');
    }
    this.events.push({ type: 'bossDie', x: boss.x, y: boss.y, title: boss.title, boss });
    this.events.push({ type: 'sfx', name: 'bossDie' });
  }

  /** Short lists for this frame, so shots and collisions do not scan 270 enemies each. */
  _buildNear() {
    const p = this.player;
    this.near.length = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.dead && Math.abs(e.x - p.x) < NEAR_R && Math.abs(e.y - p.y) < NEAR_R) this.near.push(e);
    }
    this.missiles.length = 0;
    this.enemyBulletCount = 0;
    for (let i = 0; i < this.bullets.length; i++) {
      const b = this.bullets[i];
      if (b.fromPlayer) continue;
      if (b.homing) this.missiles.push(b);
      if (this.onScreen(b.x, b.y, 30)) this.enemyBulletCount++;
    }
  }

  // ---------- rescue ----------

  _stepPrisoners() {
    const p = this.player;
    for (let i = this.prisoners.length - 1; i >= 0; i--) {
      const pr = this.prisoners[i];
      if (pr.extracted) continue;
      pr.wavePhase += 0.14;
      if (pr.bubbleTimer > 0) pr.bubbleTimer--;
      if (pr.rescued) continue;

      // Drift slightly right after bunker break, then run eagerly toward player Jeep
      if (Math.abs(pr.vx) > 0.05 || Math.abs(pr.vy) > 0.05) {
        pr.x = clamp(pr.x + pr.vx, 36, this.width - 36);
        pr.y = clamp(pr.y + pr.vy, 44, this.height - 44);
        pr.vx *= 0.85;
        pr.vy *= 0.85;
      }

      const d = dist(pr.x, pr.y, p.x, p.y);
      if (p.cargo.length >= p.maxCargo) continue;
      if (d <= p.r + 16) {
        this._boardPrisoner(pr);
      } else if (d < 175) {
        const a = Math.atan2(p.y - pr.y, p.x - pr.x);
        pr.x += Math.cos(a) * 1.9;
        pr.y += Math.sin(a) * 1.9;
      }
    }
  }

  _boardPrisoner(pr) {
    const p = this.player;
    pr.rescued = true;
    pr.bubble = null;
    p.cargo.push(pr);
    p.rescuedCount++;
    p.score += 100;
    if (pr.gold && p.stars < 4) this._addStar();
    else this.events.push({ type: 'sfx', name: 'rescue' });
    this.events.push({ type: 'rescue', prisoner: pr, cargoCount: p.cargo.length });
  }

  _addStar() {
    const p = this.player;
    p.stars++;
    this.events.push({ type: 'weaponUp', stars: p.stars, x: p.x, y: p.y });
    this.events.push({ type: 'sfx', name: 'powerUp' });
  }

  _stepHelicopter() {
    const h = this.helicopter;
    const p = this.player;
    h.rotorAngle += h.state === 'idle' ? 0.1 : 0.42;
    if (!this.helipads.length) return;

    if (h.state === 'idle') {
      const pad = p.cargo.length > 0 ? this.helipads.find(pd => dist(p.x, p.y, pd.x, pd.y) <= pd.r + 14) : null;
      if (!pad) return;
      h.state = 'approaching';
      h.padId = pad.id;
      h.padX = pad.x;
      h.padY = pad.y;
      h.x = pad.x;
      h.y = pad.y - 180;
      h.alt = 1;
      this.events.push({ type: 'sfx', name: 'chopper' });
    } else if (h.state === 'approaching') {
      h.y += (h.padY - h.y) * 0.09;
      h.alt = clamp((h.padY - h.y) / 180, 0, 1);
      this._chopperDust(6);
      if (Math.abs(h.y - h.padY) < 4) {
        h.y = h.padY;
        h.alt = 0;
        h.state = 'landed';
        h.unloadTimer = 10;
        h.stayTimer = 24;
      }
    } else if (h.state === 'landed') {
      this._chopperDust(7);
      // Only a jeep that is still at the pad can unload
      if (p.cargo.length > 0 && dist(p.x, p.y, h.padX, h.padY) <= 120) {
        if (--h.unloadTimer <= 0) this._extractOne();
      } else if (--h.stayTimer <= 0) {
        h.state = 'departing';
        this.events.push({ type: 'sfx', name: 'chopper' });
      }
    } else {
      h.y -= 3.2;
      h.alt = clamp((h.padY - h.y) / 210, 0, 1);
      if (h.y <= h.padY - 210) h.state = 'idle';
    }
  }

  _chopperDust(every) {
    const h = this.helicopter;
    if (++h.dustTimer % every === 0) this.events.push({ type: 'chopperDust', x: h.padX, y: h.padY, theme: this.stage.theme });
  }

  _extractOne() {
    const h = this.helicopter;
    const p = this.player;
    const pr = p.cargo.shift();
    pr.extracted = true;
    pr.x = h.padX;
    pr.y = h.padY;
    pr.bubble = 'Thanks!';
    pr.bubbleTimer = 54;
    p.extractedCount++;
    p.score += 220;
    healPlayer(p, 16);
    h.unloadTimer = 15;
    h.stayTimer = 28;
    this.events.push({ type: 'extract', x: h.padX, y: h.padY, total: p.extractedCount });
    this.events.push({ type: 'sfx', name: 'extract' });
  }

  // ---------- pickups and beacons ----------

  _stepPickups() {
    const p = this.player;
    const list = this.pickups;
    let keep = 0;
    for (let i = 0; i < list.length; i++) {
      const pk = list[i];
      if (--pk.life <= 0) continue;
      const d = dist(pk.x, pk.y, p.x, p.y);
      if (d <= p.r + 14) {
        this._collect(pk);
        continue;
      }
      list[keep++] = pk;
      this._movePickup(pk, d);
    }
    list.length = keep;
  }

  /** Pops out of the wreck, then flies to the jeep faster and faster once it is in reach. */
  _movePickup(pk, d) {
    const p = this.player;
    const reach = (pk.kind === 'weapon_drop' ? 105 : PLAYER_BASE.coinRange) * (pk.kind === 'weapon_drop' ? 1 : p.magnetMult);
    if (pk.pulled || d < reach) {
      pk.pulled = (pk.pulled || 0) + 1;
      const speed = Math.min(12, 3 + pk.pulled * 0.35);
      const a = Math.atan2(p.y - pk.y, p.x - pk.x);
      const step = Math.min(speed, d);
      pk.x += Math.cos(a) * step;
      pk.y += Math.sin(a) * step;
    } else if (pk.vx || pk.vy) {
      pk.x = clamp(pk.x + pk.vx, 48, this.width - 48);
      pk.y = clamp(pk.y + pk.vy, 56, this.height - 56);
      pk.vx = Math.abs(pk.vx) < 0.1 ? 0 : pk.vx * 0.88;
      pk.vy = Math.abs(pk.vy) < 0.1 ? 0 : pk.vy * 0.88;
    }
  }

  _collect(pk) {
    const p = this.player;
    let value = pk.value || 0;
    if (pk.kind === 'coin') {
      value = coinWorth(this, value);
      p.coins += value;
      p.score += value;
      this.events.push({ type: 'sfx', name: 'coin' });
      this.events.push({ type: 'damageText', x: p.x, y: p.y - 24, value: `+${value}`, kind: 'coin' });
    } else if (pk.kind === 'heal') {
      value = value || 38;
      healPlayer(p, value);
      this.events.push({ type: 'sfx', name: 'rescue' });
      this.events.push({ type: 'damageText', x: p.x, y: p.y - 24, value: `+${value} HP`, kind: 'heal' });
    } else if (pk.kind === 'weapon_drop') {
      this._collectCapsule(pk);
    }
    this.events.push({ type: 'pickup', kind: pk.kind, slot: pk.slot ?? null, itemId: pk.itemId ?? null, value, x: pk.x, y: pk.y });
  }

  /** Same gun again = one more star; another gun or launcher = swap; every capsule gives 6s of overdrive. */
  _collectCapsule(pk) {
    const p = this.player;
    const slotKey = pk.slot === 'gun' ? 'mainGun' : 'heavyWeapon';
    const item = pk.slot === 'gun' ? MAIN_GUNS[pk.itemId] : pk.slot === 'heavy' ? HEAVY_WEAPONS[pk.itemId] : null;
    let label = '';
    let tag = 'POWER UP';
    if (item) {
      tag = item.tag;
      label = item.name.toUpperCase();
      if (p[slotKey] === pk.itemId) {
        if (p.stars < 4) this._addStar();
        label += ` ${p.stars}★`;
      } else {
        equipLoadout(p, { [slotKey]: pk.itemId });
        if (pk.slot === 'gun' && p.stars < 2) this._addStar();
      }
    } else if (pk.slot === 'drone') {
      tag = 'DRONE';
      if (p.drones.length < MAX_DRONES) {
        const kind = pk.itemId === 'laser' ? 'laser' : 'gun';
        p.drones.push({ kind, phase: p.drones.length * 2.1, fireCd: 8 });
        label = kind === 'laser' ? 'LASER DRONE ADDED' : 'GUN DRONE ADDED';
      } else {
        if (p.stars < 4) this._addStar();
        healPlayer(p, 45);
        label = 'DRONES FULL: +45 HP';
      }
    }
    p.overdriveTimer = Math.max(p.overdriveTimer, 360);
    p.score += 180;
    this.events.push({ type: 'equipChanged', label });
    this.events.push({ type: 'damageText', x: p.x, y: p.y - 28, value: tag, kind: 'heal' });
    this.events.push({ type: 'sfx', name: 'powerUp' });
  }

  _stepBeacons() {
    const p = this.player;
    for (let i = 0; i < this.skillBeacons.length; i++) {
      const sb = this.skillBeacons[i];
      if (sb.used || dist(sb.x, sb.y, p.x, p.y) > p.r + 22) continue;
      if (this._openSkillDraft(sb.secret)) sb.used = true;
      return;
    }
  }

  // ---------- traps, camera, end of stage ----------

  _stepTraps() {
    const p = this.player;
    for (let i = 0; i < this.traps.length; i++) {
      const tr = this.traps[i];
      if (tr.kind === 'saw') {
        const span = Math.max(1, hyp(tr.x2 - tr.x1, tr.y2 - tr.y1));
        const freq = (tr.speed || 1.8) / span;
        const t = 0.5 + 0.5 * Math.sin(this.frame * freq * 2 + (tr.phase || 0));
        tr.x = tr.x1 + (tr.x2 - tr.x1) * t;
        tr.y = tr.y1 + (tr.y2 - tr.y1) * t;
        tr.active = true;
        if (dist(p.x, p.y, tr.x, tr.y) <= p.r + (tr.r || 16)) damagePlayer(this, tr.dmg || 18, 'trap');
      } else if (tr.kind === 'spike') {
        const period = tr.period || 150;
        const k = ((this.frame + (tr.phase || 0)) % period) / period;
        const rise = 1 - (tr.activeRatio || 0.42);
        tr.active = k >= rise;
        tr.warning = !tr.active && k >= rise - 0.2;
        tr.ext = clamp(tr.ext + (tr.active ? 0.18 : -0.15), 0, 1);
        if (tr.active && Math.abs(p.x - tr.x) <= (tr.w || 36) * 0.5 + p.r * 0.6 && Math.abs(p.y - tr.y) <= (tr.h || 36) * 0.5 + p.r * 0.6) {
          damagePlayer(this, tr.dmg || 16, 'trap');
        }
      }
    }
  }

  /** Smooth 2D camera with steady reverse lookahead (no rubber-band snap-back on key release!) */
  _stepCamera() {
    const p = this.player;
    const wantLookY = p.vy > 1.1 ? 95 : p.vy < -1.1 ? -18 : this.camLookY;
    this.camLookY += (wantLookY - this.camLookY) * 0.055;

    const arena = this.bossActive && this.stage.bossArena ? this.stage.bossArena : null;
    const minCamX = arena ? arena.x : 0;
    const maxCamX = arena ? Math.max(arena.x, arena.x + arena.w - VIEW_W) : Math.max(0, this.width - VIEW_W);
    const targetCamX = clamp(p.x - VIEW_W * 0.5, minCamX, maxCamX);
    const targetCamY = arena
      ? clamp(p.y + this.camLookY - VIEW_H * 0.62, arena.y, Math.max(arena.y, arena.y + arena.h - VIEW_H))
      : clamp(p.y + this.camLookY - VIEW_H * 0.64, 0, Math.max(0, this.height - VIEW_H));
    this.camX += (targetCamX - this.camX) * 0.12;
    this.camY += (targetCamY - this.camY) * 0.12;
  }

  _stepClear() {
    if (!this.bossDefeated) return;
    if (this.clearTimer > 0) {
      if (--this.clearTimer % 10 === 0) {
        this.events.push({
          type: 'explosion',
          cause: 'boss',
          enemy: this.boss,
          x: this.boss.x + this.rng.range(-48, 48),
          y: this.boss.y + this.rng.range(-40, 40),
          r: 0,
          size: 64,
          big: false,
        });
      }
      return;
    }
    // Coins still on the ground are not lost
    for (const pk of this.pickups) if (pk.kind === 'coin') this._collect(pk);
    this.pickups = this.pickups.filter(pk => pk.kind !== 'coin');
    this.state = 'clear';
    this.events.push({ type: 'stageClear', stars: this.missionStars, score: this.player.score });
    this.events.push({ type: 'sfx', name: 'victory' });
  }

  _animate() {
    for (let i = 0; i < this.gates.length; i++) {
      const g = this.gates[i];
      if (g.open && g.openAnim < 1) g.openAnim = Math.min(1, g.openAnim + 0.04);
    }
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.type === 'prison_bunker' && e.dead && e.openAnim < 1) e.openAnim = Math.min(1, e.openAnim + 0.05);
    }
  }

  /** Notices a jeep that stays in one place. */
  _stepCamping() {
    const p = this.player;
    if (dist(p.x, p.y, this.campX, this.campY) > 75) {
      this.campX = p.x;
      this.campY = p.y;
      this.campT = 0;
    } else this.campT++;
  }

  /** Sends the units of an ambush one by one once the jeep is past its line; one without a free place tries again. */
  _stepAmbushes() {
    if (this.bossActive || this.siege) return; // one surprise at a time; it comes when the other is over
    for (const a of this.ambushes) {
      if (a.sent >= a.n || this.player.y > a.y || a.wait-- > 0) continue;
      if (a.sent === 0 && a.tries === undefined) {
        a.tries = 0;
        this.events.push({ type: 'ambush', of: a.of, n: a.n });
      }
      a.wait = 14;
      if (spawnAmbusher(this, a.of, a.sent)) a.sent++;
      else if (++a.tries > 40) a.n = a.sent; // nowhere to come from
    }
  }

  /** Trigger Boss Arena lock once player crosses bossTriggerY */
  _stepBossGate() {
    if (this.bossActive || this.bossDefeated || this.player.y > this.stage.bossTriggerY) return;
    this.bossActive = true;
    this.events.push({ type: 'bossStart', title: this.boss.title, boss: this.boss });
    this.events.push({ type: 'sfx', name: 'warning' });
  }

  /**
   * One frame. The moment the jeep dies the rest of the frame is skipped: nothing may heal it, hand it a skill
   * card or finish the boss behind the revive prompt.
   */
  step(input = {}) {
    if (this.state !== 'play') return;
    const p = this.player;
    this.frame++;
    this.time = this.frame / 60;
    this._animate();
    this._buildNear();

    stepPlayer(this, input);
    if (p.dead) return;
    this._stepCamping();
    this._stepAmbushes();
    this._stepBossGate();
    stepDirector(this);
    stepEnemies(this);
    if (p.dead) return;
    this._stepTraps();
    if (p.dead) return;
    this._stepPrisoners();
    this._stepHelicopter();
    stepBullets(this);
    if (p.dead) return;
    stepReticles(this);
    if (p.dead) return;
    stepBeams(this);
    if (p.dead) return;
    stepFires(this);
    if (p.dead) return;
    stepNova(this);
    for (const w of this.webs) w.life--;
    if (this.webs.length && this.webs[0].life <= 0) this.webs.shift();
    if (this.clearEnemyBulletsPending) {
      this.clearEnemyBulletsPending = false;
      this.clearDanger();
    }
    this._stepPickups();
    this._stepObjectives();
    stepSecrets(this);
    this._stepBeacons();
    this._stepCamera();
    this._stepClear();
  }
}

function makeTrap(t, idx) {
  const saw = t.kind === 'saw';
  return {
    id: t.id || `trap_${idx}`,
    ...t,
    x: saw ? (t.x1 + t.x2) * 0.5 : t.x,
    y: saw ? (t.y1 + t.y2) * 0.5 : t.y,
    active: saw,
    warning: false,
    ext: saw ? 1 : 0,
  };
}
