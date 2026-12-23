// The garage: three shelves (vehicle, gun, missiles), the chosen item on the turntable, its stats,
// and one button that says what pressing it does.

import { MAX_LEVEL, partOf, priceOf, SLOTS, statsOf, upgradeCost } from '../catalog.js';
import { h, number, play, pop, shiver } from '../dom.js';
import { icon } from '../icons.js';
import { coin, toast, topBar, turnPad, wallet } from '../parts.js';

const DOUBLE_TAP = 320; // ms; the second half of a double tap must not buy the next level too

export function garageScreen(ui, data) {
  const { save, hangar } = ui;
  const purse = wallet(ui);
  const pad = turnPad(ui);
  let slot = data.slot ?? 'vehicle';
  let id = save.loadout[slot];
  let raised = -Infinity; // when the last upgrade was bought
  let dream = false; // showing the vehicle with every part on

  const tabs = h('div.tabs', { role: 'tablist' });
  const shelf = h('div.shelf');
  const name = h('h2');
  const badge = h('span.tag');
  const about = h('p');
  const stats = h('div.stats');
  const upgrade = h('div.upgrade');
  const action = h('div.action');
  const sheet = h('section.sheet.plate', tabs, shelf, h('div.brief-head', name, badge), about, stats, upgrade, action);
  // The turntable under it takes every finger for itself, so the press must not reach it
  const look = h('button.peek', {
    type: 'button', 'aria-pressed': 'false',
    onpointerdown: e => e.stopPropagation(),
    onclick: () => {
      dream = !dream;
      ui.sound('ui.tap');
      hangar.flash = 0.5;
      display();
    },
  }, icon('star'), 'Max build');
  pad.append(look);
  const node = h('div', topBar(ui, 'Garage', purse), pad, sheet);

  for (const [key, s] of Object.entries(SLOTS)) {
    tabs.append(h('button', {
      type: 'button', role: 'tab', 'data-slot': key,
      onclick: () => {
        if (slot === key) return;
        ui.sound('ui.tap');
        slot = key;
        id = save.loadout[key];
        fill();
      },
    }, icon(s.icon), s.tab));
  }

  /** The item in the window: the chosen one, everything else as equipped. */
  function display() {
    const { loadout } = save;
    const done = Object.values(SLOTS).every(s => loadout[s.level] >= MAX_LEVEL);
    look.hidden = done;
    look.classList.toggle('on', dream);
    look.setAttribute('aria-pressed', String(dream));
    const levels = dream ? { hullLv: MAX_LEVEL, gunLv: MAX_LEVEL, heavyLv: MAX_LEVEL } : {};
    hangar.show(dream && slot === 'heavyWeapon' ? 'rack' : slot, { ...loadout, ...levels, [slot]: id });
  }

  function select(next) {
    if (next === id) return;
    id = next;
    ui.sound('ui.tap');
    if (slot === 'mainGun') hangar.testFire(3);
    fill();
  }

  /** What an item costs, as a short note on its card. */
  function note(key) {
    if (save.loadout[slot] === key) return h('span.note.on', icon('check'));
    if (save.owns(slot, key)) return h('span.note', 'Owned');
    const price = priceOf(slot, key);
    return h(`span.note${price <= save.data.coins ? '.can' : ''}`, coin(), number(price));
  }

  function fill() {
    const s = SLOTS[slot];
    const item = s.items[id];
    for (const t of tabs.children) {
      const on = t.dataset.slot === slot;
      t.classList.toggle('on', on);
      t.setAttribute('aria-selected', String(on));
    }
    shelf.style.setProperty('--n', s.order.length);
    shelf.replaceChildren(...s.order.map(key => h(`button.card${key === id ? '.on' : ''}${save.owns(slot, key) ? '' : '.shut'}`, {
      type: 'button', 'aria-label': s.items[key].name, 'aria-pressed': String(key === id), onclick: () => select(key),
    }, hangar.thumb(slot, key, save.loadout), note(key))));
    name.textContent = item.name;
    badge.textContent = item.badge ?? item.short;
    badge.style.setProperty('--tone', item.color ?? '#e0a93b');
    about.textContent = item.desc;
    fillStats(s);
    fillUpgrade(s);
    fillAction(s, item);
    display();
    // The pressed control was just rebuilt; keyboard players go on from the chosen card
    if (ui.root.classList.contains('keys') && document.activeElement === document.body) shelf.querySelector('.card.on')?.focus();
  }

  function fillStats(s) {
    const now = statsOf(slot, id, save.loadout);
    const worn = statsOf(slot, save.loadout[slot], save.loadout);
    if (stats.children.length !== now.length) stats.replaceChildren(...now.map(() => h('div.stat', h('span'), h('b'), h('div.meter', h('i.worn'), h('i.fill')))));
    now.forEach((st, i) => {
      const [label, value, meter] = stats.children[i].children;
      label.textContent = st.label;
      value.textContent = st.text;
      value.className = st.share > worn[i].share + 0.005 ? 'more' : st.share < worn[i].share - 0.005 ? 'less' : '';
      meter.children[1].style.transform = `scaleX(${st.share})`;
      meter.children[0].style.transform = `translateX(${worn[i].share * 100}%)`;
    });
    stats.classList.toggle('compare', id !== save.loadout[slot]);
  }

  function fillUpgrade(s) {
    const level = save.loadout[s.level];
    const cost = upgradeCost(level);
    const pips = h('span.pips', { 'aria-label': `Level ${level} of ${MAX_LEVEL}` }, Array.from({ length: MAX_LEVEL }, (_, i) => h(`i${i < level ? '.on' : ''}`)));
    const car = slot === 'vehicle' ? id : save.loadout.vehicle;
    const next = partOf(slot, car, level + 1);
    const label = h('div.upgrade-name', h('b', `${s.part} level ${level}`), pips, h('small', next ? 'Next: ' : 'Fitted: ', h('em', next ?? partOf(slot, car, level))));
    if (cost === null) {
      upgrade.replaceChildren(label, h('span.full', icon('star'), 'Max'));
      return;
    }
    const able = cost <= save.data.coins;
    upgrade.replaceChildren(label, ui.button(`${able ? 'green' : 'off'}.small`, ['Upgrade ', h('span.price', coin(), number(cost))], e => {
      if (e.timeStamp - raised < DOUBLE_TAP) return;
      raised = e.timeStamp;
      if (!save.upgrade(slot)) {
        refuse(e.currentTarget, cost);
        return;
      }
      ui.sound('weapon.up');
      purse.set(save.data.coins);
      dream = false;
      fill();
      hangar.fit(slot, level + 1);
      toast(pad, `${next} fitted!`);
      pop(upgrade.querySelector(`.pips i:nth-child(${level + 1})`), 2.4, 320);
      if (ui.root.classList.contains('keys')) upgrade.querySelector('button')?.focus();
    }, { sound: null }));
  }

  function fillAction(s, item) {
    const price = item.price ?? 0;
    let button;
    if (save.loadout[slot] === id) {
      button = h('div.btn.worn', icon('check'), 'In use');
    } else if (save.owns(slot, id)) {
      button = ui.button('brass.big', s.use, () => {
        save.equip(slot, id);
        ui.sound('ui.buy', { gain: 0.6 });
        hangar.celebrate(slot, false);
        fill();
      }, { sound: null, 'data-first': true });
    } else {
      const able = price <= save.data.coins;
      button = ui.button(`${able ? 'green' : 'off'}.big`, [able ? 'Buy ' : 'Needs ', h('span.price', coin(), number(price))], e => {
        if (!save.buy(slot, id)) {
          refuse(e.currentTarget, price);
          return;
        }
        ui.sound('ui.buy');
        purse.set(save.data.coins);
        fill();
        hangar.celebrate(slot, true);
        stamp();
      }, { sound: null, 'data-first': true });
    }
    action.replaceChildren(button);
  }

  function refuse(button, price) {
    ui.sound('ui.deny');
    shiver(button);
    shiver(purse.node);
    toast(pad, `${number(price - save.data.coins)} coins short. One more run!`, 'warn');
  }

  function stamp() {
    const mark = h('div.stamp', 'Yours!');
    pad.append(mark);
    const show = play(mark, [
      { transform: 'rotate(-9deg) scale(2.6)', opacity: 0 },
      { transform: 'rotate(-9deg) scale(.94)', opacity: 1, offset: 0.16 },
      { transform: 'rotate(-9deg) scale(1)', opacity: 1, offset: 0.26 },
      { transform: 'rotate(-9deg) scale(1)', opacity: 1, offset: 0.8 },
      { transform: 'rotate(-9deg) translateY(-20px)', opacity: 0 },
    ], 1700, { easing: 'linear' });
    if (show) show.onfinish = () => mark.remove();
    else setTimeout(() => mark.remove(), 1500);
  }

  hangar.onLand = () => ui.sound('crush');
  hangar.onShot = gun => ui.sound(gun === 'flamer' ? 'flamer' : `gun.${gun}`, { gain: 0.5 });
  fill();
  return {
    node,
    pad,
    frame: purse.frame,
    back: () => {
      ui.sound('ui.back');
      ui.show('title');
    },
  };
}
