// The three fire buttons and the gun switch. A press just before a weapon is ready is kept and
// fires the moment it is.

import { MAIN_GUN_ORDER } from '../../sim/data.js';
import { h, play, pop, setText, shiver } from '../dom.js';
import { icon } from '../icons.js';

const BUFFER = 12; // frames a press may come early
const STEPS = 60; // the cooldown sweep moves in this many steps

class Action {
  constructor(hud, { name, symbol, label, key, hold = false, digits = false }) {
    Object.assign(this, { hud, name, hold, digits });
    this.face = h('span.face', icon(symbol));
    this.symbol = symbol;
    this.right = h('i');
    this.left = h('i');
    this.count = h('b');
    this.halo = h('i.halo');
    this.node = h(`button.act.${name}`, { type: 'button', tabindex: -1, 'aria-label': label },
      this.halo, this.face, h('span.sweep.r', this.right), h('span.sweep.l', this.left), digits ? this.count : null, h('kbd', key));
    this.node.addEventListener('pointerdown', e => {
      e.preventDefault(); // keeps the focus on the game
      this.node.setPointerCapture(e.pointerId);
      this.press();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) this.node.addEventListener(type, () => this.lift());
    this.reset();
  }

  reset() {
    this.down = false;
    this.early = false;
    this.cd = 0;
    this.step = -1;
    this.node.classList.remove('down', 'ready');
  }

  setSymbol(symbol) {
    if (symbol === this.symbol) return;
    this.symbol = symbol;
    this.face.replaceChildren(icon(symbol));
    pop(this.face, 1.5, 240);
  }

  press() {
    this.down = true;
    this.node.classList.add('down');
    this.hud.buzz(12);
    if (this.hold) {
      this.hud.input.press(this.name, true);
    } else if (this.cd <= 0) {
      this.hud.input.press(this.name);
    } else if (this.cd <= BUFFER) {
      this.early = true;
    } else {
      shiver(this.face);
    }
  }

  lift() {
    if (!this.down) return;
    this.down = false;
    this.node.classList.remove('down');
    if (!this.hold) return;
    if (this.cd > 0 && this.cd <= BUFFER) this.early = true; // let go a moment too soon: still fires
    else this.hud.input.press(this.name, false);
  }

  /** cd counts down to 0 = ready. */
  update(cd, max) {
    if (this.early && (cd <= 0 || cd > this.cd)) {
      if (!this.hold) {
        this.early = false;
        this.hud.input.press(this.name);
      } else if (cd > this.cd) { // it went off
        this.early = false;
        if (!this.down) this.hud.input.press(this.name, false);
      }
    }
    const ready = cd <= 0;
    if (ready && this.cd > 0) this.announce();
    if (ready !== this.node.classList.contains('ready')) this.node.classList.toggle('ready', ready);
    this.cd = cd;
    const step = Math.ceil((cd / max) * STEPS);
    if (step !== this.step) {
      this.step = step;
      const open = (1 - step / STEPS) * 360; // uncovered part, clockwise from the top
      this.right.style.transform = `rotate(${Math.min(180, open)}deg)`;
      this.left.style.transform = `rotate(${Math.max(0, open - 180)}deg)`;
    }
    if (this.digits) setText(this.count, ready ? '' : String(Math.ceil(cd / 60)));
  }

  announce() {
    if (!this.down) play(this.face, [{ transform: 'scale(1)' }, { transform: 'scale(1.14)' }, { transform: 'scale(1)' }], 200);
    play(this.halo, [{ transform: 'scale(1)', opacity: 0.9 }, { transform: 'scale(1.35)', opacity: 0 }], 300);
    if (this.digits) this.hud.sound('ui.open');
  }
}

export class Actions {
  constructor(hud) {
    this.hud = hud;
    this.heavy = new Action(hud, { name: 'heavy', symbol: 'he_rocket', label: 'Rocket', key: 'Space', hold: true });
    this.dash = new Action(hud, { name: 'dash', symbol: 'dash', label: 'Dash', key: 'Shift' });
    this.skill = new Action(hud, { name: 'skill', symbol: 'airstrike', label: 'Airstrike', key: 'E', digits: true });
    this.swapIcon = h('span');
    this.swap = h('button.swap', { type: 'button', tabindex: -1, 'aria-label': 'Swap gun' }, this.swapIcon, icon('retry', 'turn'), h('kbd', 'Q'));
    this.swap.addEventListener('pointerdown', e => {
      e.preventDefault();
      this.hud.buzz(12);
      this.switchGun();
    });
    this.node = h('div.actions', this.heavy.node, this.dash.node, this.skill.node, this.swap);
  }

  start() {
    this.owned = MAIN_GUN_ORDER.filter(id => this.hud.save.owns('mainGun', id));
    this.swap.hidden = this.owned.length < 2;
    this.hud.node.classList.toggle('two-guns', !this.swap.hidden);
    this.offer = null;
    this.reset();
  }

  reset() {
    for (const a of [this.heavy, this.dash, this.skill]) a.reset();
  }

  /** The next gun the player has bought; a gun found in a capsule leads back to the first. */
  following(gun) {
    return this.owned[(this.owned.indexOf(gun) + 1) % this.owned.length];
  }

  switchGun() {
    if (this.offer) this.hud.input.selectGunQueued = this.offer;
  }

  /** Weapon keys. The sim would hand out any weapon, so only bought guns get through; missiles are chosen in the garage. */
  key(code) {
    if (code === 'KeyQ') {
      this.switchGun();
    } else if (/^Digit[1-9]$/.test(code)) {
      const id = MAIN_GUN_ORDER[code.at(-1) - 1];
      if (this.owned.includes(id)) this.hud.input.selectGunQueued = id;
      else if (id) this.hud.sound('ui.deny');
    } else {
      return code === 'KeyR' || code === 'Tab';
    }
    return true;
  }

  update(p) {
    this.heavy.setSymbol(p.heavyWeapon);
    this.heavy.update(p.heavyCd, p.heavyCdMax || 1);
    this.dash.update(p.dashCd, p.dashCdMax || 1);
    this.skill.update(p.captainCd, p.captainCdMax || 1);
    if (this.swap.hidden) return;
    const offer = this.following(p.mainGun);
    if (offer !== this.offer) {
      this.offer = offer;
      this.swapIcon.replaceChildren(icon(offer));
    }
  }
}
