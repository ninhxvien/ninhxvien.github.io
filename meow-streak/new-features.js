/**
 * Port of Unity SortColorPuzzle.Core.NewFeatureProgress.
 * Computes the win card's obstacle teaser progress bar: how far the player is
 * from the next upcoming mechanic, spanning from the previous milestone (or 1)
 * to the level just before the new obstacle arrives.
 */
export function nextFeatureProgress(features, completedLevel) {
  if (!Array.isArray(features) || !features.length) return null;
  let start = 1;
  for (let index = 0; index < features.length; index++) {
    const feature = features[index];
    if (feature.level <= completedLevel) {
      start = feature.level;
      continue;
    }
    const span = Math.max(1, feature.level - start);
    const clamp01 = v => Math.max(0, Math.min(1, v));
    return {
      feature,
      index,
      before: clamp01((completedLevel - start) / span),
      after: clamp01((completedLevel - start + 1) / span),
    };
  }
  return null;
}
