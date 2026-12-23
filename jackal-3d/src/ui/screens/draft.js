// Pick one of three skill cards. The cards are dealt, the picked one jumps out, the others drop.

import { CARD_RARITY } from '../../sim/data.js';
import { h, play } from '../dom.js';
import { icon } from '../icons.js';

const ARM = 0.35; // seconds before a card may be picked, so a thumb still on the glass picks nothing
const TAKE = 0.42; // seconds the picked card celebrates

export function draftScreen(ui, { choices }) {
  let age = 0;
  let taken = -1;
  const cards = choices.map((c, i) => {
    const rarity = CARD_RARITY[c.rarity] ?? CARD_RARITY.common;
    return h(`button.skill.${c.rarity ?? 'common'}`, {
      type: 'button',
      style: { '--tone': c.color, '--rare': rarity.color, '--i': i },
      ...(i === 0 ? { 'data-first': true } : {}),
      onclick: () => take(i),
    },
    h('span.medal', icon(c.icon ?? 'star')),
    h('span.words', h('span.rarity', rarity.label), h('b', c.title), h('span.gain', c.badge), h('span.desc', c.desc)),
    h('kbd', i + 1));
  });
  const flash = h('div.burst');

  function take(i) {
    if (taken >= 0 || age < ARM || !cards[i]) return;
    taken = i;
    age = 0;
    ui.sound('ui.card');
    cards.forEach((card, k) => {
      card.disabled = k !== i;
      if (k === i) {
        card.classList.add('taken');
        play(card, [{ transform: 'scale(1)' }, { transform: 'scale(1.09)', offset: 0.3 }, { transform: 'scale(1.04)' }], 260, { fill: 'forwards' });
      } else {
        play(card, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(46px) rotate(2deg)', opacity: 0 }], 240, { fill: 'forwards', easing: 'ease-in' });
      }
    });
    play(flash, [{ opacity: 0.22 }, { opacity: 0 }], 260);
  }

  return {
    node: h('div.dim', h('div.draft', h('h2', choices.some(c => c.rarity === 'secret') ? 'Secret upgrade' : 'Choose an upgrade'), cards), flash),
    frame(dt) {
      age += dt;
      if (taken >= 0 && age >= TAKE) {
        const i = taken;
        taken = -1;
        age = -1e9; // whatever happens next, this draft is over
        ui.on.onChoose(i);
      }
    },
    key(e) {
      const i = ['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3'].indexOf(e.code);
      if (i < 0) return false;
      take(i % 3);
      return true;
    },
  };
}
