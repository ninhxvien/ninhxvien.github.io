// The run stands still: how the mission is going, and the ways on or out.

import { SKILL_CARDS } from '../../sim/data.js';
import { CAMPAIGN } from '../catalog.js';
import { clock, h } from '../dom.js';
import { icon } from '../icons.js';
import { askTwice } from '../parts.js';

const PROGRESS = {
  pow: o => `${o.have}/${o.need}`,
  time: o => `${clock(o.have)} / ${clock(o.need)}`,
};

/** The three mission stars with live progress; also used by the result screen. */
export function missionList(objectives, over = false) {
  return h('ul.missions', objectives.map(o => {
    const state = o.done ? 'done' : o.failed || over ? 'failed' : '';
    return h(`li${state ? `.${state}` : ''}`, icon(o.done ? 'star' : state ? 'cross' : 'star'), h('span', o.label), PROGRESS[o.id] ? h('b', PROGRESS[o.id](o)) : null);
  }));
}

/** Cards picked in this run; the same card twice shows a count. */
function pickedCards(list) {
  const count = new Map();
  for (const s of list) count.set(s.id, { card: s, n: (count.get(s.id)?.n ?? 0) + 1 });
  return h('div.picked', [...count.values()].map(({ card, n }) =>
    h('span', { title: card.title, style: { '--tone': card.color } }, icon(SKILL_CARDS.find(c => c.id === card.id)?.icon ?? 'star'), n > 1 ? h('b', `×${n}`) : null)));
}

export function pauseScreen(ui, { world }) {
  const p = world.player;
  const quit = askTwice(ui, 'steel.wide', [icon('home'), 'Back to base'], 'Lose the coins of this run?', () => ui.on.onQuit());
  const again = askTwice(ui, 'steel.wide', [icon('retry'), 'Restart'], 'Give up this run?', () => ui.on.onRetry());
  const node = h('div.dim',
    h('section.box.plate',
      h('h2', 'Paused'),
      h('p.sub', `Stage ${world.stageIndex + 1} · ${CAMPAIGN[world.stageIndex].name}${world.hard ? ' · Hard' : ''}`),
      missionList(world.objectives),
      p.skillsPicked.length ? pickedCards(p.skillsPicked) : null,
      ui.button('brass.big', [icon('play'), 'Resume'], () => ui.on.onResume(), { 'data-first': true }),
      ui.button('steel.wide', [icon('gear'), 'Settings'], () => ui.open('settings'), { sound: null }),
      h('div.row', again.node, quit.node)));
  return {
    node,
    back: () => ui.on.onResume(),
    leave: () => {
      quit.leave();
      again.leave();
    },
  };
}
