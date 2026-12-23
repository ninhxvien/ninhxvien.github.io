// First screen: the player's own vehicle in the garage, the name of the game, one big button.

import { CAMPAIGN, canAfford } from '../catalog.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { turnPad, wallet } from '../parts.js';

/** The stage the big button starts: the first one not yet won, then the first with a star missing. */
export function nextStage(save) {
  const { stars } = save.data;
  const open = stars.findIndex((s, i) => s === 0 && save.unlocked(i));
  if (open >= 0) return open;
  const short = stars.findIndex(s => s < 3);
  return short >= 0 ? short : stars.length - 1;
}

export function titleScreen(ui) {
  const { save } = ui;
  const purse = wallet(ui);
  const stage = nextStage(save);
  const pad = turnPad(ui);
  const garage = ui.button('steel.wide', [icon('wrench'), 'Garage'], () => ui.show('garage'));
  if (canAfford(save)) garage.append(h('i.badge', { 'aria-label': 'Upgrade available' }, icon('up')));
  ui.hangar.show('title', save.loadout);

  const node = h('div',
    h('header.bar-top', purse.node, h('span.gap'), ui.button('square', icon('gear'), () => ui.open('settings'), { sound: null, 'aria-label': 'Settings' })),
    h('div.logo-box', ui.logo),
    pad,
    save.write() ? null : h('p.notice', 'Your browser blocks saving: progress is lost when you close the page.'),
    ui.button('brass.play', [h('b', 'Play'), h('small', `Stage ${stage + 1} · ${CAMPAIGN[stage].name}`)], () => ui.on.onStart(stage, { hard: false }), { 'data-first': true, sound: 'ui.open' }),
    h('div.row', garage, ui.button('steel.wide', [icon('map'), 'Campaign'], () => ui.show('map'))));
  return { node, pad, frame: purse.frame };
}
