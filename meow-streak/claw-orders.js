/**
 * Port of Unity SortColorPuzzle.Core.ClawOrderCabinet & SortColorPuzzleClawOrders.
 * Daily cabinet with progressive orders (Tutorial 1/4/5/10, Standard 2/3/4/5/6,
 * Refill 3/5/6/7/9), 20 -> 30 toy refill on clear, and guaranteed 3rd-attempt hold.
 */
export const COLOR_COUNT = 10;
export const CABINET_SIZE = 20;
export const REFILL_SIZE = 30;
export const HOLD_CHANCE = (3 - Math.sqrt(4 / 0.65 - 3)) * 0.5;

const INTRO_KINDS = [
  4, 0, 0, 3, 3, 4, 4, 8, 8, 5,
  1, 1, 2, 2, 5, 6, 6, 7, 9, 9,
];
const INTRO_ENDS = [1, 5, 10, CABINET_SIZE];
const STANDARD_ENDS = [2, 5, 9, 14, CABINET_SIZE];
const REFILL_ENDS = [3, 8, 14, 21, REFILL_SIZE];

// Deterministic integer RNG matching System.Random(seed) enough for stable daily cabinets.
function seededRng(seed) {
  const ring = Array(56).fill(0), limit = 2147483647;
  let last = 161803398 - Math.abs(seed | 0), next = 1;
  ring[55] = last;
  for (let i = 1; i < 55; i++) {
    const slot = (21 * i) % 55;
    ring[slot] = next;
    next = last - next;
    if (next < 0) next += limit;
    last = ring[slot];
  }
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 1; i <= 55; i++) {
      ring[i] -= ring[1 + ((i + 30) % 55)];
      if (ring[i] < 0) ring[i] += limit;
    }
  }
  let a = 0, b = 21;
  return () => {
    a = (a % 55) + 1;
    b = (b % 55) + 1;
    let n = ring[a] - ring[b];
    if (n < 0) n += limit;
    ring[a] = n;
    return n / limit;
  };
}

export function dayNumber(now = new Date()) {
  const utc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor(utc / 86400000);
}

export function msUntilMidnight(now = new Date()) {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return Math.max(0, tomorrow.getTime() - now.getTime());
}

export function formatCountdown(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function buildCabinet(day, tutorial, round = 0) {
  const refill = !tutorial && round > 0;
  const ends = tutorial ? INTRO_ENDS : refill ? REFILL_ENDS : STANDARD_ENDS;
  let kinds;
  let standardFirstPrize = {undo: 1};

  if (tutorial) {
    kinds = [...INTRO_KINDS];
  } else {
    const species = Array.from({length: COLOR_COUNT}, (_, i) => i);
    const rng = seededRng(day * 31 + round * 17);
    const pickCount = refill ? 6 : 5;
    for (let i = 0; i < pickCount; i++) {
      const j = i + Math.floor(rng() * (species.length - i));
      [species[i], species[j]] = [species[j], species[i]];
    }
    kinds = refill
      ? [
          species[0], species[0], species[0],
          species[1], species[1], species[1], species[0], species[0],
          species[2], species[2], species[2], species[1], species[1], species[0],
          species[3], species[3], species[3], species[2], species[2], species[1], species[1],
          species[0], species[2], species[3], species[4], species[4], species[4], species[5], species[5], species[5],
        ]
      : [
          species[0], species[0],
          species[1], species[1], species[0],
          species[2], species[2], species[1], species[1],
          species[2], species[2], species[0], species[0], species[3],
          species[1], species[2], species[3], species[3], species[4], species[4],
        ];
    const weekday = ((day + 4) % 7 + 7) % 7; // 0=Sun, 2=Tue
    if (weekday === 0 || weekday === 2) standardFirstPrize = {'add-rope': 1};
    else standardFirstPrize = rng() < 0.7 ? {undo: 1} : {hint: 1};
  }

  return {
    day,
    tutorial: !!tutorial,
    round,
    ends,
    kinds,
    count: kinds.length,
    orderCount: ends.length,
    standardFirstPrize,
  };
}

export function orderStart(cabinet, order) {
  return order <= 0 ? 0 : cabinet.ends[order - 1];
}

export function orderSize(cabinet, order) {
  return cabinet.ends[order] - orderStart(cabinet, order);
}

export function isFinalMission(cabinet, order) {
  return order === cabinet.orderCount - 1;
}

export function requiredByKind(cabinet, order) {
  const req = new Map();
  if (isFinalMission(cabinet, order)) return req;
  for (let i = orderStart(cabinet, order); i < cabinet.ends[order]; i++) {
    const kind = cabinet.kinds[i];
    req.set(kind, (req.get(kind) || 0) + 1);
  }
  return req;
}

export function availableForKind(cabinet, order, takenSet, kind) {
  let count = 0;
  const delivered = orderStart(cabinet, order);
  for (let i = 0; i < cabinet.count; i++) {
    if (cabinet.kinds[i] !== kind) continue;
    if (takenSet.has(i)) count++;
    if (i < delivered) count--;
  }
  return Math.max(0, count);
}

export function canDeliverOrder(cabinet, order, taken) {
  if (order < 0 || order >= cabinet.orderCount) return false;
  const takenSet = taken instanceof Set ? taken : new Set(taken);
  if (isFinalMission(cabinet, order)) return takenSet.size >= cabinet.count;
  for (const [kind, needed] of requiredByKind(cabinet, order)) {
    if (availableForKind(cabinet, order, takenSet, kind) < needed) return false;
  }
  return true;
}

export function orderProgress(cabinet, order, taken) {
  if (order >= cabinet.orderCount) return 1;
  const takenSet = taken instanceof Set ? taken : new Set(taken);
  if (isFinalMission(cabinet, order)) return takenSet.size / cabinet.count;
  let caught = 0;
  for (const [kind, needed] of requiredByKind(cabinet, order)) {
    caught += Math.min(availableForKind(cabinet, order, takenSet, kind), needed);
  }
  return caught / Math.max(1, orderSize(cabinet, order));
}

export function orderReward(cabinet, order) {
  if (isFinalMission(cabinet, order)) return {coins: 300, hint: 1, undo: 1};
  if (!cabinet.tutorial) {
    if (order === 0) return {...cabinet.standardFirstPrize};
    if (order === 1) return {unlimited: 15 * 60};
    if (order === 2) return {coins: 100};
    if (order === 3) return {coins: 250};
    return {};
  }
  if (order === 0) return {hint: 1};
  if (order === 1) return {unlimited: 15 * 60};
  if (order === 2) return {coins: 100, undo: 1};
  return {};
}

export function ensureClawState(account, today = dayNumber()) {
  let st = account.clawOrders;
  if (!st || typeof st !== 'object') {
    st = {day: today, cabinetDay: today, tutorial: account.clawRound === 0, round: 0, order: 0, taken: [], misses: 0};
    account.clawOrders = st;
  }
  if (today > st.day) {
    st.day = today;
    st.cabinetDay = today;
    st.round = 0;
    st.order = 0;
    st.taken = [];
    st.misses = 0;
  }
  const cabinet = buildCabinet(st.cabinetDay, st.tutorial, st.round);
  // Migrate cleared cabinet immediately instead of trapping players until midnight (FAILURES.md 2026-11-27).
  if (st.order >= cabinet.orderCount) {
    st.tutorial = false;
    st.round = (st.round || 0) + 1;
    st.order = 0;
    st.taken = [];
    st.misses = 0;
    return {state: st, cabinet: buildCabinet(st.cabinetDay, st.tutorial, st.round)};
  }
  return {state: st, cabinet};
}

export function clawCatchRoll(misses, random = Math.random) {
  if (misses >= 2) return true;
  return random() < HOLD_CHANCE;
}

export function recordClawGrab(account, toyId, today = dayNumber()) {
  const {state, cabinet} = ensureClawState(account, today);
  if (account.tokens < 1 || state.taken.length >= cabinet.count) return null;
  account.tokens--;
  if (toyId >= 0 && toyId < cabinet.count && !state.taken.includes(toyId)) {
    state.taken.push(toyId);
    state.misses = 0;
    const kind = cabinet.kinds[toyId];
    return {caught: true, toyId, kind, state, cabinet};
  }
  state.misses = Math.min(2, (state.misses || 0) + 1);
  return {caught: false, toyId: -1, kind: -1, state, cabinet};
}

export function deliverCurrentOrder(account, today = dayNumber(), now = Date.now()) {
  const {state, cabinet} = ensureClawState(account, today);
  if (!canDeliverOrder(cabinet, state.order, state.taken)) return null;
  const deliveredOrder = state.order;
  const finalMission = isFinalMission(cabinet, deliveredOrder);
  const reward = orderReward(cabinet, deliveredOrder);
  for (const [id, amount] of Object.entries(reward)) {
    if (id === 'coins') account.coins += amount;
    else if (id === 'unlimited') account.unlimitedUntil = Math.max(now, account.unlimitedUntil || 0) + amount * 1000;
    else if (id in account.stock) account.stock[id] += amount;
  }
  state.order++;
  let clearedCabinet = false;
  if (finalMission) {
    clearedCabinet = true;
    account.clawRound = (account.clawRound || 0) + 1;
    state.tutorial = false;
    state.round = (state.round || 0) + 1;
    state.order = 0;
    state.taken = [];
    state.misses = 0;
  }
  return {order: deliveredOrder, finalMission, clearedCabinet, reward, state};
}
