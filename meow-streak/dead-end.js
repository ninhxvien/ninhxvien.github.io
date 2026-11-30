import {isWin, legalMoves, move} from './rules.js';

/**
 * Port of Unity SortColorPuzzle.Core.DeadEndCheck (owner 2026-11-27).
 * Tells a board that can still be played (e.g., two ropes trading a cat forever)
 * from one that can still be won.
 *
 * Returns true ONLY when every board reachable by legal moves has been visited
 * within `budget` states and none of them is won. Running out of budget returns
 * false so a live board is never falsely declared dead.
 */
export const DEFAULT_DEAD_END_BUDGET = 300;

export function deadEndKey(state) {
  let out = '';
  for (let i = 0; i < state.cols.length; i++) {
    const lock = state.locks[i] || {};
    const lockKind = lock.condition === 'collect_type' ? 2 : lock.condition === 'collect_count' ? 1 : 0;
    const tunnel = state.tunnels?.[i];
    out += state.jars[i]
      + (state.frozen_pots?.[i] ? 'f' : '/')
      + (state.gone[i] ? 'x' : state.caps[i])
      + '/' + lockKind + '/' + (lock.count || 0) + '/' + (lock.typeId ?? -1);
    if (tunnel) out += 'B' + tunnel.length;
    out += ':' + state.cols[i].join(',') + '|';
  }
  out += state.cups.join(',');
  return out;
}

function cloneState(s) {
  return {
    ...s,
    cols: s.cols.map(c => c.slice()),
    jars: s.jars.slice(),
    caps: s.caps.slice(),
    gone: s.gone.slice(),
    cups: s.cups.slice(),
    born: s.born ? s.born.slice() : undefined,
    locks: s.locks.map(l => l ? {...l} : {}),
    frozen_pots: s.frozen_pots ? s.frozen_pots.slice() : undefined,
    tunnels: s.tunnels ? s.tunnels.map(t => t ? t.slice() : null) : undefined,
    reveal_memory: s.reveal_memory ? {...s.reveal_memory} : undefined,
  };
}

export function isDeadEnd(state, level, budget = DEFAULT_DEAD_END_BUDGET) {
  if (isWin(state, level)) return false;
  const seen = new Set([deadEndKey(state)]);
  const queue = [cloneState(state)];
  let head = 0;
  while (head < queue.length) {
    const current = queue[head++];
    for (const m of legalMoves(current)) {
      const next = cloneState(current);
      if (!move(next, level, m.src, m.j, m.dst)) continue;
      if (isWin(next, level)) return false;
      const key = deadEndKey(next);
      if (seen.has(key)) continue;
      seen.add(key);
      if (seen.size > budget) return false;
      queue.push(next);
    }
  }
  return true;
}
