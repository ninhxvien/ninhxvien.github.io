// Everything over the fight. It listens to the same events as the effects and reads the world once
// per frame; each piece writes to the page only when its own value changed.

import { CAMPAIGN } from '../catalog.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { Actions } from './actions.js';
import { Arrows } from './arrows.js';
import { Banner } from './banner.js';
import { BossBar } from './boss.js';
import { Combo } from './combo.js';
import { Tally, Vitals } from './gauges.js';
import { Mission } from './mission.js';
import { Stick } from './stick.js';
import { Tips } from './tips.js';

const LOW_HP = 0.28;
/** What to know about an enemy, the first time it shows up in a stage. */
const NEWCOMER = {
  officer: 'Officer: stop him mid-shout',
  engineer: 'Engineer: repairs and builds guns',
  raider: 'Raider: drops mines behind it',
  hunter: 'Hunter drone: dodge the red line',
  crawler: 'Mine crawler: shoot from afar',
  elite: 'Elite: tougher, double score',
};
const AMBUSH = { raider: 'raiders', hunter: 'hunter drones', crawler: 'mine crawlers' };
const SIEGE = { troops: 'Paratroopers!', armor: 'Tank drop!', barrage: 'Artillery!' };
const DONE = { clear: 'Boss defeated', pow: 'Prisoners saved: +1 star', time: 'In time: +1 star', nodeath: 'Never went down: +1 star' };

export class Hud {
  constructor({ save, sound }) {
    this.save = save;
    this.sound = sound;
    this.input = null;
    this.world = null;
    this.vitals = new Vitals();
    this.tally = new Tally();
    this.mission = new Mission();
    this.boss = new BossBar();
    this.combo = new Combo();
    this.arrows = new Arrows(this.mission, this.combo);
    this.stick = new Stick();
    this.actions = new Actions(this);
    this.banner = new Banner();
    this.tips = new Tips(this);
    this.flash = h('div.flash');
    this.pulse = h('div.pulse');
    this.pauseButton = h('button.square.pause', { type: 'button', tabindex: -1, 'aria-label': 'Pause' }, icon('pause'));
    // Not on click: browsers send none while another finger holds the stick
    this.pauseButton.addEventListener('pointerdown', e => {
      e.preventDefault();
      this.askPause();
    });
    this.node = h('div', { id: 'hud', hidden: true },
      this.flash, this.pulse, this.stick.node, this.arrows.node,
      this.top = h('div.top', h('div.top-row', this.vitals.node, h('span.gap'), this.tally.node, this.pauseButton), this.mission.node, this.boss.node),
      this.combo.node, this.banner.node, this.tips.node, this.actions.node);
    this.level = 0;
    this.tone = null;
    this.watchTurning();
  }

  bind(input) {
    this.input = input;
  }

  askPause() {
    this.sound('ui.open');
    if (this.input) this.input.pausePressed = true;
  }

  /** A phone laid on its side cannot be played: stop the fight. The same query shows #turn in style.css. */
  watchTurning() {
    this.flat = globalThis.matchMedia?.('(orientation: landscape) and (max-height: 480px) and (pointer: coarse)');
    this.flat?.addEventListener?.('change', () => this.stopIfFlat());
  }

  stopIfFlat() {
    if (this.flat?.matches && !this.node.hidden && this.mode === 'play') this.input.pausePressed = true;
  }

  buzz(ms) {
    if (this.save.options.vibrate) navigator.vibrate?.(ms);
  }

  /** behind = a dialog is open in front of it. */
  show(on, behind) {
    this.node.hidden = !on;
    this.node.classList.toggle('behind', !!behind);
    if (behind) this.actions.reset();
  }

  resize(width, height) {
    this.stick.resize(width);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const inset = (node, side, own) => Math.max(0, parseFloat(getComputedStyle(node)[side]) - own * rem) || 0;
    this.arrows.resize(width, height, inset(this.top, 'top', 0.8), inset(this.actions.node, 'bottom', 1.8));
  }

  start(world) {
    this.world = world;
    this.mode = '';
    this.vitals.reset();
    this.mission.start(world);
    this.boss.reset();
    this.combo.reset();
    this.arrows.start(world);
    this.actions.start();
    this.banner.reset();
    this.tips.start(world);
    const { name } = CAMPAIGN[world.stageIndex];
    this.banner.title(`Stage ${world.stageIndex + 1}${world.hard ? ' · Hard' : ''}`, name, 2);
  }

  hear(e, world) {
    if (world !== this.world) return;
    this.tips.hear(e);
    const { banner } = this;
    switch (e.type) {
      case 'bossStart':
        banner.warn(e.title);
        this.boss.start(e.boss);
        break;
      case 'bossPhase': this.boss.rage(); break;
      case 'twinDown': banner.say('One down! The other is enraged', 'skull', 'gold'); break;
      case 'spotted': if (NEWCOMER[e.kind]) banner.say(NEWCOMER[e.kind], 'skull'); break;
      case 'ambush': banner.say(`Ambush: ${AMBUSH[e.of] ?? 'enemies'}!`, 'skull'); break;
      case 'siege':
        if (e.phase === 'warn') banner.warn(SIEGE[e.kind]);
        else if (e.phase === 'won') banner.say('Attack beaten back!', 'chute', 'gold');
        break;
      case 'vault':
        if (e.phase === 'alarm') banner.say('Vault alarm: beat the guards!', 'skull');
        else if (e.phase === 'off') banner.say('Too far: drive back to the vault', 'chest');
        break;
      case 'secret':
        this.mission.radar.found(e);
        banner.say(e.found === e.total ? 'All secrets found!' : `Secret ${e.found}/${e.total}`, 'chest', 'gold');
        break;
      case 'gateOpen': banner.say('The gate is open, go!', 'gate', 'good'); break;
      case 'objective':
        if (e.done && e.id !== 'clear') banner.say(DONE[e.id], 'star', 'gold');
        else if (!e.done && e.id === 'time') banner.say('Out of time: star missed', 'clock');
        break;
      case 'glorify': this.combo.cheer(e.text); break;
      case 'equipChanged': banner.say(e.label.replace(/^(GUN|HEAVY): /, ''), 'gun', 'gold'); break;
      case 'weaponUp': banner.say(`Gun up: ${e.stars} stars`, 'star', 'gold'); break;
      case 'skillChosen': banner.say(e.card.title, e.card.icon, 'gold'); break;
      case 'shieldBreak':
        this.vitals.shieldBroke();
        break;
      case 'secondWind': banner.say('Second wind: back in action!', 'skill_second_wind', 'good'); break;
      case 'revive': banner.say('Jeep repaired!', 'wrench', 'good'); break;
      case 'stageClear': banner.victory(CAMPAIGN[world.stageIndex].name); break;
      default:
    }
  }

  update(world, { dt, feel, input, rig, mode }) {
    if (world !== this.world) this.start(world);
    this.input ??= input;
    if (mode !== this.mode) this.enter(mode);
    this.flashes(feel, world.player);
    if (mode === 'result' || mode === 'revive') return;
    const p = world.player;
    this.vitals.update(p);
    this.tally.update(p);
    this.mission.update(world, dt);
    this.boss.update(world, dt);
    if (world.bossActive !== this.duel) this.node.classList.toggle('duel', this.duel = world.bossActive);
    this.combo.update(p, dt);
    this.arrows.update(world, rig.view, dt);
    this.stick.update(input);
    if (mode === 'play') {
      this.actions.update(p);
      this.tips.update(p, dt);
    }
    if (mode !== 'pause' && mode !== 'draft') this.banner.update(dt);
  }

  enter(mode) {
    this.mode = mode;
    const idle = mode !== 'play' && mode !== 'pause' && mode !== 'draft';
    this.node.classList.toggle('idle', idle);
    if (idle) {
      this.actions.reset();
      this.tips.close();
    }
    this.stopIfFlat();
  }

  /** Coloured edge of the screen: struck, shield gone, boss burst. Calm in the middle. */
  flashes({ flash }, p) {
    const level = flash.level < 0.01 ? 0 : Math.round(Math.min(1, flash.level) * 50) / 50;
    if (level !== this.level) {
      this.level = level;
      if (level && flash.color !== this.tone) {
        this.tone = flash.color;
        const rgb = flash.color.map(c => Math.round(Math.min(1, c) * 255)).join(' ');
        const middle = flash.color[1] < 0.3 ? 0 : 0.2;
        this.flash.style.background = `radial-gradient(ellipse 75% 65% at 50% 50%, rgb(${rgb} / ${middle}) 45%, rgb(${rgb} / ${Math.max(middle, 0.85)}) 125%)`;
      }
      this.flash.style.opacity = level;
    }
    const low = !p.dead && p.hp / p.maxHp < LOW_HP;
    if (low !== this.low) {
      this.low = low;
      this.pulse.classList.toggle('on', low);
    }
  }
}

