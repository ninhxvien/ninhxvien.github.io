/**
 * Plush V1 / Meow Streak combo praise tracker (parity with Unity ComboTracker.cs / ComboConfig.cs).
 * Connects consecutive completed baskets across moves when:
 *   stepDelta <= capacity + 5 + numericDifficulty  OR  timeDeltaMs <= 15000
 * On Level 1 (praiseFromFirstGroup = true), every collected basket praises from count 2 upward
 * (Nice! -> Great! -> Excellent!).
 */
export const COMBO_LABELS = Object.freeze([
  'Nice!',
  'Great!',
  'Excellent!',
  'Amazing!',
  'Incredible!',
  'Unstoppable!',
  'Legendary!',
]);

export function comboLabelFor(count, maxTier = 8) {
  if (!Number.isFinite(count) || count < 2) return null;
  const clamped = Math.min(Math.max(2, maxTier), Math.floor(count));
  return COMBO_LABELS[Math.min(clamped - 2, COMBO_LABELS.length - 1)];
}

export function numericDifficultyFor(difficulty) {
  const key = String(difficulty || 'Normal').toLowerCase().replace(/\s+/g, '');
  if (key === 'superhard') return 3;
  if (key === 'hard') return 2;
  return 1;
}

export function createComboTracker({timeWindowMs = 15000, maxTier = 8} = {}) {
  let runId = '';
  let capacity = 3;
  let difficulty = 1;
  let stepWindow = 9;
  let count = 0;
  let step = 0;
  let lastHarvestStep = 0;
  let lastHarvestTimeMs = 0;
  let lastCommittedMoveId = -1;
  let praiseFromFirstGroup = false;

  function reset({id = '', cap = 3, diff = 1, praiseFirst = false} = {}) {
    runId = String(id);
    capacity = Math.max(1, Math.floor(cap) || 3);
    difficulty = typeof diff === 'number' ? Math.max(1, Math.floor(diff)) : numericDifficultyFor(diff);
    stepWindow = capacity + 5 + difficulty;
    count = 0;
    step = 0;
    lastHarvestStep = 0;
    lastHarvestTimeMs = 0;
    lastCommittedMoveId = -1;
    praiseFromFirstGroup = !!praiseFirst;
  }

  function onPlayerMoveCommitted({id = runId, moveId, harvestedGroups = 0, playTimeMs = 0}) {
    if (String(id) !== runId || moveId === lastCommittedMoveId) {
      return {count, highestCount: 0, label: null, duplicateIgnored: true, resetOccurred: false};
    }
    lastCommittedMoveId = moveId;
    step++;
    if (harvestedGroups <= 0) {
      return {count, highestCount: 0, label: null, duplicateIgnored: false, resetOccurred: false};
    }
    const nowMs = Math.max(0, Number(playTimeMs) || 0);
    let highestCount = 0;
    let resetOccurred = false;
    for (let i = 0; i < harvestedGroups; i++) {
      if (count === 0) {
        count = praiseFromFirstGroup ? 2 : 1;
      } else {
        const stepDelta = step - lastHarvestStep;
        const timeDeltaMs = Math.max(0, nowMs - lastHarvestTimeMs);
        if (stepDelta <= stepWindow || timeDeltaMs <= timeWindowMs) {
          count++;
        } else {
          count = praiseFromFirstGroup ? 2 : 1;
          resetOccurred = true;
        }
      }
      lastHarvestStep = step;
      lastHarvestTimeMs = nowMs;
      if (count >= 2 && count > highestCount) highestCount = count;
    }
    return {
      count,
      highestCount,
      label: comboLabelFor(highestCount, maxTier),
      duplicateIgnored: false,
      resetOccurred,
    };
  }

  function onInvalidDrop() {
    // V1 rule: invalid drops do not increment step or break the chain.
  }

  function onUndo() {
    count = 0;
  }

  function onBoosterUsed() {
    count = 0;
  }

  return {
    reset,
    onPlayerMoveCommitted,
    onInvalidDrop,
    onUndo,
    onBoosterUsed,
    get state() { return {count, step, stepWindow, praiseFromFirstGroup}; },
  };
}
