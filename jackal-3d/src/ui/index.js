// The interface: which screen is up, keys inside screens, sounds of buttons. Each screen is one
// small module in screens/ that builds its HTML and says what to do with time and keys.

import { clickWithAnyFinger, h, play } from './dom.js';
import { Hangar } from './hangar/index.js';
import { Hud } from './hud/index.js';
import { draftScreen } from './screens/draft.js';
import { garageScreen } from './screens/garage.js';
import { loadingScreen } from './screens/loading.js';
import { lostScreen } from './screens/lost.js';
import { mapScreen } from './screens/map.js';
import { pauseScreen } from './screens/pause.js';
import { resultScreen } from './screens/result.js';
import { reviveScreen } from './screens/revive.js';
import { settingsScreen } from './screens/settings.js';
import { StatsPanel } from './stats.js';
import { titleScreen } from './screens/title.js';

const SCREENS = {
  title: titleScreen, map: mapScreen, garage: garageScreen, settings: settingsScreen, loading: loadingScreen,
  pause: pauseScreen, draft: draftScreen, revive: reviveScreen, result: resultScreen, lost: lostScreen,
};
const OVER_GAME = new Set(['pause', 'draft']); // the HUD stays readable behind these
const ARROWS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
const LOGICAL_WIDTH = 540; // the sim's screen width, which the stick is measured in

export class Ui {
  constructor(root, options) {
    this.root = root;
    this.on = options;
    this.save = options.save;
    this.audio = options.audio;
    this.logo = document.getElementById('logo'); // drawn in index.html, so it is there from the first frame
    this.hangar = new Hangar(options.renderer);
    this.hud = new Hud({ save: this.save, sound: name => this.sound(name) });
    this.layer = h('div', { id: 'screen' });
    this.veil = h('div', { id: 'veil' });
    root.append(this.hud.node, this.layer, this.veil, h('div', { id: 'turn' }, h('i'), 'Turn your phone upright to play'));
    this.name = null;
    this.screen = null;
    this.listen();
  }

  // ---------- screens ----------

  show(name, data = {}) {
    this.close();
    this.name = name;
    this.data = data;
    const screen = SCREENS[name](this, data);
    this.screen = screen;
    screen.node.classList.add('screen', `screen-${name}`);
    this.layer.replaceChildren(screen.node);
    this.hud.show(OVER_GAME.has(name), true);
    this.fit();
    if (this.root.classList.contains('keys')) this.focusFirst();
  }

  /** Opens a screen that returns to the current one: settings from the title or from the pause menu. */
  open(name, data) {
    const from = { name: this.name, data: this.data };
    this.sound('ui.open');
    this.show(name, data);
    this.from = from;
  }

  hide() {
    this.close();
    this.layer.replaceChildren();
    this.hud.show(true, false);
  }

  close() {
    this.screen?.leave?.();
    this.hangar.held = false; // the finger may still be on a turntable that is about to go
    this.screen = null;
    this.name = null;
    this.from = null;
  }

  /** Escape, the phone's back key, or a back button. */
  back() {
    const { from } = this;
    if (from) {
      this.sound('ui.back');
      this.show(from.name, from.data);
    } else {
      this.screen?.back?.();
    }
  }

  resize(width, height) {
    this.root.style.setProperty('--s', `${width / LOGICAL_WIDTH}px`);
    this.hangar.resize(width, height);
    this.hud.resize(width, height);
    this.fit();
  }

  /** Screens with a window onto the garage tell it which part of the glass is free. */
  fit() {
    const pad = this.screen?.pad;
    if (pad) this.hangar.frameIn(pad.getBoundingClientRect(), this.root.getBoundingClientRect());
  }

  frame(dt) {
    this.screen?.frame?.(dt);
    if (this.veil && (this.hangar.drawn > 2 || !this.hangar.on)) this.liftVeil();
  }

  /** Hides the first frames, while the graphics card is still compiling. */
  liftVeil() {
    const { veil } = this;
    this.veil = null;
    const fade = play(veil, [{ opacity: 1 }, { opacity: 0 }], 420, { easing: 'ease-out' });
    if (fade) fade.onfinish = () => veil.remove();
    else veil.remove();
  }

  stats(perf) {
    this.panel ??= new StatsPanel(this.root);
    this.panel.update(perf);
  }

  // ---------- sound and touch ----------

  sound(name, options) {
    this.audio.play(name, options);
  }

  /** Standard button: a press with a click sound. */
  button(kind, content, press, { sound = 'ui.tap', ...attributes } = {}) {
    return h(`button.btn.${kind}`, {
      type: 'button',
      ...attributes,
      onclick: e => {
        if (sound) this.sound(sound);
        press(e);
      },
    }, content);
  }

  listen() {
    const wake = () => {
      this.audio.unlock?.();
      this.guardBack();
    };
    for (const type of ['pointerup', 'click', 'touchend']) this.root.addEventListener(type, wake, true);
    this.root.addEventListener('touchstart', () => {}, { passive: true }); // Safari shows :active only with one of these
    clickWithAnyFinger(this.layer);
    window.addEventListener('popstate', () => this.browserBack());
    // Seen before the game's own key handler, so nothing typed in a dialog fires when it closes.
    window.addEventListener('keydown', e => this.key(e), true);
    window.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') this.root.classList.remove('keys');
    }, true);
  }

  /** One extra history entry, so the phone's back gesture does not throw a running fight away. */
  guardBack() {
    if (this.guarded) return;
    this.guarded = true;
    history.pushState({ game: true }, '');
  }

  browserBack() {
    this.guarded = false;
    if (this.name === 'title') history.back(); // nothing to go back to in the game: really leave
    else if (this.hud.input) this.hud.input.pausePressed = true; // the main loop pauses or closes the screen
  }

  key(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    this.audio.unlock?.();
    if (!this.root.classList.contains('keys')) {
      this.root.classList.add('keys');
      if (this.screen && e.code !== 'Escape') this.focusFirst();
    }
    if (!this.screen && !this.hud.node.hidden && this.hud.actions.key(e.code)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (!this.screen || e.code === 'Escape' || e.code === 'KeyP') return;
    e.stopImmediatePropagation();
    if (e.repeat && (e.code === 'Space' || e.code === 'Enter')) {
      e.preventDefault(); // still held from the fight: must not press the button that just appeared
    } else if (this.screen.key?.(e)) {
      e.preventDefault();
    } else if (e.code === 'Tab') {
      e.preventDefault();
      this.step(e.shiftKey ? -1 : 1);
    } else if (ARROWS[e.code] && !(e.target.type === 'range' && ARROWS[e.code][0])) {
      e.preventDefault();
      this.walk(...ARROWS[e.code]);
    }
  }

  stops() {
    return [...this.layer.querySelectorAll('button, input, a[href]')].filter(b => !b.disabled && b.offsetParent);
  }

  focusFirst() {
    (this.layer.querySelector('[data-first]') ?? this.stops()[0])?.focus({ preventScroll: true });
  }

  step(by) {
    const list = this.stops();
    const at = list.indexOf(document.activeElement);
    list[(at + by + list.length) % list.length]?.focus();
  }

  /** Arrow keys go to the nearest control in that direction. */
  walk(dx, dy) {
    const here = document.activeElement;
    const list = this.stops();
    if (!list.includes(here)) {
      this.focusFirst();
      return;
    }
    const a = here.getBoundingClientRect();
    let best = null;
    let least = Infinity;
    for (const node of list) {
      if (node === here) continue;
      const b = node.getBoundingClientRect();
      const x = b.left + b.width / 2 - a.left - a.width / 2;
      const y = b.top + b.height / 2 - a.top - a.height / 2;
      const along = x * dx + y * dy;
      if (along < 4) continue;
      const cost = along + 2.5 * Math.abs(x * dy + y * dx);
      if (cost < least) {
        least = cost;
        best = node;
      }
    }
    if (!best) return;
    this.sound('ui.tap', { gain: 0.4 });
    best.focus();
  }
}
