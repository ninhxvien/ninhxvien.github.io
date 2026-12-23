// End of a run: stars slam in, coins add up line by line, then one clear next step.
// A touch anywhere brings the end of the show forward.

import { secretsFound } from '../../sim/secrets.js';
import { CAMPAIGN, canAfford } from '../catalog.js';
import { h, number, play, pop, setText, Timeline } from '../dom.js';
import { icon } from '../icons.js';
import { coin } from '../parts.js';
import { missionList } from './pause.js';

export function resultScreen(ui, data) {
  const { won, stars, coins, breakdown, first, record, score, armour, world, stageIndex, hard } = data;
  ui.hangar.hide();
  const show = new Timeline();
  const place = CAMPAIGN[stageIndex];
  const last = stageIndex === CAMPAIGN.length - 1;

  const slots = [0, 1, 2].map(i => h(`span.slot${i === 1 ? '.mid' : ''}`, icon('star')));
  const missions = missionList(world.objectives, true);
  const rows = breakdown.map(b => h('li.waiting', h('span', b.label), h('b', `+${number(b.coins)}`)));
  const total = h('b', '0');
  const kick = h('div.burst');

  let paid = 0;
  let shown = 0;
  const slam = i => {
    const big = icon('star', 'gold');
    slots[i].append(big);
    ui.sound(`ui.star${i + 1}`);
    play(big, [{ transform: 'scale(3.4) rotate(-50deg)', opacity: 0 }, { transform: 'scale(.86)', opacity: 1, offset: 0.6 }, { transform: 'scale(1)', opacity: 1 }], 300, { easing: 'ease-in' });
    play(kick, [{ opacity: 0 }, { opacity: 0.14, offset: 0.55 }, { opacity: 0 }], 420);
  };
  // All of them are in place from the start, only unseen: nothing below may move under a thumb
  const found = secretsFound(world);
  const hidden = world.secrets.length;
  const news = [
    found > 0 && ['chest', found === hidden ? 'All secrets found!' : `Secrets found: ${found}/${hidden}`],
    record && score > 0 && ['coins', `New record: ${number(score)} points`],
    first && !hard && !last && ['gate', `Stage ${stageIndex + 2} and Hard mode unlocked`],
    first && last && ['citadel', hard ? 'Island freed on Hard!' : 'Island freed! Hard mode unlocked'],
  ].filter(Boolean).map(([symbol, text]) => h('span.waiting', icon(symbol), text));

  let t = 0.45;
  for (let i = 0; i < stars; i++, t += 0.42) show.at(t, () => slam(i));
  if (won) t += 0.1;
  rows.forEach((row, i) => {
    show.at(t, () => {
      row.classList.remove('waiting');
      play(row, [{ transform: 'translateX(-14px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 160);
      paid += breakdown[i].coins;
      ui.sound('ui.count');
    });
    t += 0.2;
  });
  news.forEach((note, i) => show.at(t + 0.1 + i * 0.16, () => {
    note.classList.remove('waiting');
    pop(note, 1.4, 240);
  }));

  const garage = ui.button('steel.wide', [icon('wrench'), 'Garage'], () => {
    ui.on.onQuit();
    ui.show('garage');
  });
  if (canAfford(ui.save)) garage.append(h('i.badge', { 'aria-label': 'Upgrade available' }, icon('up')));
  const home = ui.button('square', icon('home'), () => ui.on.onQuit(), { 'aria-label': 'Back to base' });
  const again = (kind, extra) => ui.button(kind, [icon('retry'), 'Play again'], () => ui.on.onRetry(), extra);
  const main = { 'data-first': true, sound: 'ui.open' };
  // Hard goes on only where the next stage has been won before; otherwise its win would unlock nothing.
  const goOn = () => ui.on.onStart(stageIndex + 1, { hard: hard && ui.save.data.stars[stageIndex + 1] > 0 });
  const buttons = won && !last
    ? [ui.button('brass.big', ['Next stage', icon('next')], goOn, main), h('div.row', home, garage, again('steel.wide'))]
    : [again('brass.big', main), h('div.row', home, garage)];

  const node = h(`div.dim${won ? '.won' : '.lost'}`,
    h('header', h('h1', won ? 'Victory' : 'Defeat'), h('p', `Stage ${stageIndex + 1} · ${place.name}`, hard ? h('span.tag', { style: { '--tone': '#ff6a55' } }, 'Hard') : null)),
    won ? h('div.slots', slots) : h('p.sub', armour ? `Reinforcements: next time on this stage the jeep takes ${Math.round(armour * 100)}% less damage.` : 'You keep the coins. Upgrade the jeep and come back for revenge!'),
    h('section.plate.ledger', missions, h('ul.pay', rows), h('div.total', h('span', 'Earned'), h('span.price', coin(), total))),
    news.length ? h('div.notes', news) : null,
    h('footer', buttons),
    kick);
  node.addEventListener('pointerdown', () => show.finish());

  return {
    node,
    frame(dt) {
      show.frame(dt);
      if (shown === paid) return;
      shown = Math.abs(paid - shown) < 2 ? paid : shown + (paid - shown) * Math.min(1, dt * 10);
      setText(total, number(shown));
      if (shown === coins) pop(total, 1.2);
    },
    back: () => (show.done ? ui.on.onQuit() : show.finish()),
  };
}
