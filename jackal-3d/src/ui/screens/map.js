// Stage select: six places along a road through the island, details of the chosen one below.

import { bossName, CAMPAIGN, missionsOf } from '../catalog.js';
import { h, number, play } from '../dom.js';
import { icon } from '../icons.js';
import { stars, topBar, wallet } from '../parts.js';
import { HARD_TUNING } from '../../sim/data.js';
import { nextStage } from './title.js';

/** Smooth road through the places, in the map's own 100 x 100 space. */
function road(list) {
  let d = `M${list[0].at}`;
  for (let i = 1; i < list.length; i++) {
    const [x0, y0] = list[i - 1].at;
    const [x1, y1] = list[i].at;
    const bend = i % 2 ? 7 : -7;
    d += `Q${(x0 + x1) / 2} ${(y0 + y1) / 2 + bend} ${x1} ${y1}`;
  }
  return d;
}

const rings = (x, y, r, n, color) => Array.from({ length: n }, (_, i) =>
  `<ellipse cx="${x}" cy="${y}" rx="${r * (1 - i / n)}" ry="${r * 0.55 * (1 - i / n)}" fill="none" stroke="${color}" stroke-width="1" opacity=".5" vector-effect="non-scaling-stroke"/>`).join('');

const LAND = 'M0 0H100V37C93 41 97 48 91 51 86 54 93 61 87 67 78 73 84 82 74 87 63 91 60 98 46 95 35 92 31 99 22 95 12 93 9 85 0 83Z';

function chart(reached) {
  const lines = Array.from({ length: 5 }, (_, i) => `M${(i + 1) * 17} 0V100M0 ${(i + 1) * 17}H100`).join('');
  const box = h('div.chart');
  box.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <defs>${CAMPAIGN.map((c, i) => `<radialGradient id="zone${i}"><stop offset="0" stop-color="${c.color}" stop-opacity=".62"/><stop offset=".55" stop-color="${c.color}" stop-opacity=".26"/><stop offset="1" stop-color="${c.color}" stop-opacity="0"/></radialGradient>`).join('')}</defs>
    <path d="M0 0H100V100H0Z" fill="#17384a"/>
    ${[9, 6, 3].map((w, i) => `<path d="${LAND}" fill="none" stroke="#2f6a83" stroke-width="${w * 2}" opacity="${0.16 + i * 0.1}" vector-effect="non-scaling-stroke"/>`).join('')}
    <path d="${LAND}" fill="#4a4a35" stroke="#0a0f14" stroke-width="2.5" vector-effect="non-scaling-stroke"/>
    <g>${CAMPAIGN.map(({ at: [x, y] }, i) => `<ellipse cx="${x}" cy="${y}" rx="31" ry="15" fill="url(#zone${i})"/>`).join('')}</g>
    <path d="M29 38C36 58 26 64 38 70S42 84 52 95M38 70C52 66 66 70 88 63" fill="none" stroke="#0d2a38" stroke-width="7" vector-effect="non-scaling-stroke"/>
    <path d="M29 38C36 58 26 64 38 70S42 84 52 95M38 70C52 66 66 70 88 63" fill="none" stroke="#2b6b86" stroke-width="4" vector-effect="non-scaling-stroke"/>
    ${rings(20, 27, 17, 5, '#1c0f0a')}${rings(88, 22, 13, 4, '#15191c')}${rings(66, 40, 12, 4, '#15191c')}${rings(10, 62, 11, 3, '#15191c')}
    <path d="${lines}" stroke="#e8dcb4" stroke-width="1" opacity=".09" vector-effect="non-scaling-stroke"/>
    <path d="${road(CAMPAIGN)}" fill="none" stroke="#0a0f14" stroke-width="9" stroke-linecap="round" vector-effect="non-scaling-stroke" opacity=".7"/>
    <path d="${road(CAMPAIGN)}" fill="none" stroke="#d9cda3" stroke-width="3.5" stroke-dasharray="2 9" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    ${reached > 0 ? `<path d="${road(CAMPAIGN.slice(0, reached + 1))}" fill="none" stroke="#ffc23c" stroke-width="5" stroke-linecap="round" vector-effect="non-scaling-stroke"/>` : ''}
  </svg>`;
  return box;
}

export function mapScreen(ui, data) {
  const { save } = ui;
  const purse = wallet(ui);
  let chosen = data.stage ?? nextStage(save);
  let hard = false;
  const reached = CAMPAIGN.reduce((n, _, i) => (save.unlocked(i) ? i : n), 0);
  ui.hangar.hide();

  const places = CAMPAIGN.map((c, i) => {
    const open = save.unlocked(i);
    const best = save.data.stars[i];
    return h(`button.place${open ? '' : '.locked'}`, {
      type: 'button',
      style: { left: `${c.at[0]}%`, top: `${c.at[1]}%`, '--tone': c.color },
      'aria-label': `Stage ${i + 1}, ${c.name}${open ? '' : ', locked'}`,
      onclick: () => {
        ui.sound(open ? 'ui.tap' : 'ui.deny');
        choose(i);
      },
    }, h('span.disc', icon(open ? c.icon : 'lock')), h('span.no', i + 1), open ? stars(best) : null);
  });
  const chartBox = chart(reached);
  chartBox.append(...places);
  const card = h('section.brief.plate');

  function choose(i) {
    if (i !== chosen) hard = false;
    chosen = i;
    places.forEach((p, k) => p.classList.toggle('chosen', k === i));
    card.replaceChildren(...describe(i));
    play(card.firstChild, [{ transform: 'translateX(12px)', opacity: 0.3 }, { transform: 'none', opacity: 1 }], 160);
  }

  function describe(i) {
    const c = CAMPAIGN[i];
    const open = save.unlocked(i);
    const won = save.data.stars[i] > 0;
    const best = save.data.bestScore[i];
    const title = h('div.brief-head', h('span.tag', { style: { '--tone': c.color } }, `Stage ${i + 1}`), h('h2', c.name), hard ? stars(save.data.hardStars[i]) : won ? stars(save.data.stars[i]) : null);
    if (!open) {
      return [title, h('p', c.brief), h('div.locked-line', icon('lock'), `Clear stage ${i} to unlock`),
        ui.button('off.go', 'Locked', () => play(card, [0, -5, 5, -3, 0].map(x => ({ transform: `translateX(${x}px)` })), 220), { sound: 'ui.deny' })];
    }
    const pick = (on, label) => h(`button${hard === on ? '.on' : ''}`, {
      type: 'button',
      'aria-pressed': String(hard === on),
      onclick: () => {
        if (on && !won) {
          ui.sound('ui.deny');
          return;
        }
        ui.sound('ui.tap');
        hard = on;
        card.replaceChildren(...describe(i));
        if (ui.root.classList.contains('keys')) card.querySelector('.switch .on').focus();
      },
    }, label);
    return [
      title,
      h('p', c.brief),
      h('ul.missions', missionsOf(i).map(m => h('li', icon('star'), m))),
      h('div.facts', h('span', icon('skull'), bossName(i)), h('span.hoard', icon('chest'), 'Secrets ', h('b', `${save.secretsOf(i)}/4`)), best ? h('span', 'Best ', h('b', number(best))) : null),
      h('div.go-row',
        h('div.switch', { role: 'group', 'aria-label': 'Difficulty' }, pick(false, 'Normal'), pick(true, won ? ['Hard ', h('small', `coins ×${HARD_TUNING.coins}`)] : [icon('lock'), 'Hard'])),
        ui.button(`${hard ? 'red' : 'brass'}.go`, 'Fight', () => ui.on.onStart(i, { hard }), { 'data-first': true, sound: 'ui.open' })),
    ];
  }

  choose(chosen);
  return {
    node: h('div', topBar(ui, 'Campaign', purse), chartBox, card),
    back: () => {
      ui.sound('ui.back');
      ui.show('title');
    },
    frame: purse.frame,
  };
}
