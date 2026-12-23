// Pieces that several screens share.

import { h, number, play, pop, setText } from './dom.js';
import { icon } from './icons.js';

export const coin = () => h('i.coin');

/** Coin counter in the corner. set(value) rolls to the new value. */
export function wallet(ui) {
  const text = h('b');
  const node = h('div.wallet', { 'aria-label': 'Coins' }, coin(), text);
  let shown = ui.save.data.coins;
  let goal = shown;
  setText(text, number(shown));
  return {
    node,
    set(value) {
      if (value > goal) pop(node, 1.12);
      goal = value;
    },
    frame(dt) {
      if (shown === goal) return;
      const step = (goal - shown) * Math.min(1, dt * 9);
      shown = Math.abs(goal - shown) < 1.5 ? goal : shown + step;
      setText(text, number(shown));
    },
  };
}

export function topBar(ui, title, purse) {
  return h('header.bar-top',
    ui.button('square', icon('back'), () => ui.back(), { sound: null, 'aria-label': 'Back' }),
    title ? h('h1', title) : h('span.gap'),
    purse?.node);
}

export const stars = (count, of = 3) => h('span.stars', { 'aria-label': `${count} of ${of} stars` },
  Array.from({ length: of }, (_, i) => icon('star', i < count ? 'on' : '')));

/** Two presses for something that cannot be undone: the first one only asks. */
export function askTwice(ui, kind, content, question, run) {
  let armed = false;
  let timer = 0;
  const label = h('span', content);
  const node = ui.button(kind, label, () => {
    if (armed) {
      run();
      return;
    }
    armed = true;
    node.classList.add('armed');
    label.replaceChildren(question);
    timer = setTimeout(() => {
      armed = false;
      node.classList.remove('armed');
      label.replaceChildren(...[].concat(content));
    }, 3000);
  });
  return { node, leave: () => clearTimeout(timer) };
}

/** Sideways drag on a transparent window turns the vehicle behind it. */
export function turnPad(ui) {
  const node = h('div.turn-pad');
  const { hangar } = ui;
  let at = 0;
  let time = 0;
  const release = () => { hangar.held = false; };
  node.addEventListener('pointerdown', e => {
    node.setPointerCapture(e.pointerId);
    hangar.held = true;
    hangar.turn = 0;
    at = e.clientX;
    time = e.timeStamp;
  });
  node.addEventListener('pointermove', e => {
    if (!hangar.held) return;
    hangar.drag((at - e.clientX) / node.clientWidth, (e.timeStamp - time) / 1000);
    at = e.clientX;
    time = e.timeStamp;
  });
  node.addEventListener('pointerup', release);
  node.addEventListener('pointercancel', release);
  node.addEventListener('lostpointercapture', release);
  return node;
}

/** Short message that floats up over the lower part of a screen. */
export function toast(parent, text, kind = '') {
  parent.querySelector('.toast')?.remove();
  const node = h(`div.toast${kind ? `.${kind}` : ''}`, { role: 'status' }, text);
  parent.append(node);
  play(node, [{ transform: 'translateY(14px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 180);
  setTimeout(() => node.remove(), 1900);
}
