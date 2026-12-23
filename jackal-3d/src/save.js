// Progress and settings, kept in this browser. Its own key, so the 2D game's save is never touched.

import { HEAVY_WEAPONS, MAIN_GUNS, stageReward, SUPPORT, UPGRADE_COSTS, VEHICLES } from './sim/data.js';

const KEY = 'jackal_3d_save_v1';
const STAGE_COUNT = 6;
const MAX_LEVEL = 5;
const MAX_COINS = 9999999;

const ITEMS = { vehicle: VEHICLES, mainGun: MAIN_GUNS, heavyWeapon: HEAVY_WEAPONS };
const LEVELS = { vehicle: 'hullLv', mainGun: 'gunLv', heavyWeapon: 'heavyLv' };

const fresh = () => ({
  coins: 0,
  stars: Array(STAGE_COUNT).fill(0), // best stars, 0 = never cleared
  hardStars: Array(STAGE_COUNT).fill(0),
  bestScore: Array(STAGE_COUNT).fill(0),
  secrets: Array(STAGE_COUNT).fill(0), // hiding places found so far, one bit each
  losses: Array(STAGE_COUNT).fill(0), // in a row; each brings more armour for the next try, see SUPPORT
  owned: { vehicle: ['jeep'], mainGun: ['vulcan'], heavyWeapon: ['he_rocket'] },
  loadout: { vehicle: 'jeep', mainGun: 'vulcan', heavyWeapon: 'he_rocket', hullLv: 1, gunLv: 1, heavyLv: 1 },
  options: { sfx: 0.9, music: 0.6, shake: true, vibrate: true, mouseAim: false },
  seen: {}, // tips already shown
});

const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const whole = (v, lo, hi, fallback) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.floor(v))) : fallback);

/** Copies only what makes sense from a stored save; everything else keeps its fresh value. */
function repair(old) {
  const data = fresh();
  if (!isObject(old)) return data;
  data.coins = whole(old.coins, 0, MAX_COINS, 0);
  for (const [key, most] of [['stars', 3], ['hardStars', 3], ['bestScore', Number.MAX_SAFE_INTEGER], ['losses', SUPPORT.length - 1], ['secrets', 15]]) {
    if (Array.isArray(old[key])) data[key] = data[key].map((v, i) => whole(old[key][i], 0, most, v));
  }
  for (const [slot, items] of Object.entries(ITEMS)) {
    const list = isObject(old.owned) && Array.isArray(old.owned[slot]) ? old.owned[slot] : [];
    data.owned[slot] = [...new Set([...data.owned[slot], ...list.filter(id => Object.hasOwn(items, id))])];
    const id = isObject(old.loadout) ? old.loadout[slot] : null;
    if (data.owned[slot].includes(id)) data.loadout[slot] = id;
    data.loadout[LEVELS[slot]] = whole(old.loadout?.[LEVELS[slot]], 1, MAX_LEVEL, 1);
  }
  if (isObject(old.options)) {
    for (const [key, value] of Object.entries(data.options)) {
      const saved = old.options[key];
      if (typeof saved !== typeof value) continue;
      if (typeof value === 'boolean') data.options[key] = saved;
      else if (Number.isFinite(saved)) data.options[key] = Math.max(0, Math.min(1, saved));
    }
  }
  if (isObject(old.seen)) for (const key of Object.keys(old.seen)) if (old.seen[key] === true) data.seen[key] = true;
  return data;
}

export class Save {
  constructor() {
    let old = null;
    try {
      old = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    } catch { /* private mode or a broken save: start fresh */ }
    this.data = repair(old);
  }

  /** False when the browser does not let the game store anything. */
  write() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
      this.stored = true;
    } catch {
      this.stored = false; // the game still works, it just forgets
    }
    return this.stored;
  }

  get loadout() {
    return this.data.loadout;
  }

  get options() {
    return this.data.options;
  }

  /** How many hiding places of a stage were ever found. */
  secretsOf(stageIndex) {
    return [1, 2, 4, 8].filter(bit => this.data.secrets[stageIndex] & bit).length;
  }

  unlocked(stageIndex) {
    return stageIndex === 0 || this.data.stars[stageIndex - 1] > 0;
  }

  // ---------- garage ----------

  owns(slot, id) {
    return !!this.data.owned[slot]?.includes(id);
  }

  /** Pays for an item and puts it on. */
  buy(slot, id) {
    const item = Object.hasOwn(ITEMS[slot] ?? {}, id) ? ITEMS[slot][id] : null;
    if (!item || this.owns(slot, id) || !this.pay(item.price ?? 0)) return false;
    this.data.owned[slot].push(id);
    this.data.loadout[slot] = id;
    this.write();
    return true;
  }

  equip(slot, id) {
    if (!this.owns(slot, id)) return false;
    this.data.loadout[slot] = id;
    this.write();
    return true;
  }

  /** One level more for the hull, the gun or the missiles; the level counts for every item of the slot. */
  upgrade(slot) {
    const key = LEVELS[slot];
    const level = this.data.loadout[key];
    if (!key || level >= MAX_LEVEL || !this.pay(UPGRADE_COSTS[level])) return false;
    this.data.loadout[key] = level + 1;
    this.write();
    return true;
  }

  pay(price) {
    if (!Number.isFinite(price) || price > this.data.coins) return false;
    this.data.coins -= price;
    return true;
  }

  // ---------- after a run ----------

  /** Banks a finished run. Returns what the result screen shows. */
  finish(stageIndex, world, { hard = false } = {}) {
    const won = world.state === 'clear';
    const { score } = world.player;
    const best = hard ? this.data.hardStars : this.data.stars;
    const first = won && best[stageIndex] === 0;
    const record = score > this.data.bestScore[stageIndex];
    const { coins, breakdown } = stageReward(world, { firstClear: first });
    const stars = won ? world.missionStars : 0;
    best[stageIndex] = Math.max(best[stageIndex], stars);
    if (!hard) this.data.losses[stageIndex] = won ? 0 : Math.min(SUPPORT.length - 1, this.data.losses[stageIndex] + 1);
    const armour = won || hard ? 0 : 1 - SUPPORT[this.data.losses[stageIndex]]; // less damage on the next try
    for (const q of world.secrets ?? []) if (q.found) this.data.secrets[stageIndex] |= 1 << q.index;
    this.data.bestScore[stageIndex] = Math.max(this.data.bestScore[stageIndex], score);
    this.data.coins = Math.min(MAX_COINS, this.data.coins + coins);
    this.write();
    return { stars, coins, breakdown, first, record, score, armour };
  }
}
