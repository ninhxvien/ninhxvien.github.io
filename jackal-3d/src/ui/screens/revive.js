// The jeep is down and one repair is left. The clock runs in real seconds; at zero the run is over.

import { bossName } from '../catalog.js';
import { h, pop, setText } from '../dom.js';
import { icon } from '../icons.js';

const SECONDS = 9;
const RING = 2 * Math.PI * 44;

/** How close it was: the reason to go on. */
function almost(world) {
  const { player: p, boss, stage } = world;
  if (world.bossActive && boss) return `${bossName(world.stageIndex)}: ${Math.max(1, Math.round(world.bossLife * 100))}% health left`;
  const way = (stage.spawn.y - p.y) / (stage.spawn.y - stage.bossTriggerY);
  return `${Math.round(Math.max(0, Math.min(0.99, way)) * 100)}% of the way to the boss`;
}

export function reviveScreen(ui, { world }) {
  let left = SECONDS;
  let over = false;
  const count = h('b');
  const dial = h('div.dial');
  dial.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44"/><circle class="run" cx="50" cy="50" r="44" stroke-dasharray="${RING}"/></svg>`;
  dial.append(count);
  const run = dial.querySelector('.run');
  const end = action => {
    if (over) return;
    over = true;
    action();
  };
  return {
    node: h('div.dim',
      h('section.box.plate.down',
        h('h2', 'Jeep down!'),
        dial,
        h('p.sub', almost(world)),
        ui.button('brass.big', [icon('wrench'), 'Repair and fight on'], () => end(ui.on.onRevive), { 'data-first': true, sound: null }),
        h('p.small', 'Only one repair per run'),
        ui.button('steel.wide', 'Give up', () => end(ui.on.onGiveUp)))),
    frame(dt) {
      if (over) return;
      left -= dt;
      const shown = Math.max(0, Math.ceil(left));
      if (count.shownText !== String(shown)) {
        setText(count, String(shown));
        run.setAttribute('stroke-dashoffset', RING * (1 - Math.max(0, shown - 1) / (SECONDS - 1)));
        pop(count, 1.35);
        ui.sound('ui.count');
      }
      if (left <= 0) end(ui.on.onGiveUp);
    },
  };
}
