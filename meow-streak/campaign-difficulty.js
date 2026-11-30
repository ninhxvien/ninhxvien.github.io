export function campaignDifficulty(level) {
  if (level >= 30 && level % 15 === 0) return 'SuperHard';
  return level >= 5 && level % 5 === 0 ? 'Hard' : 'Normal';
}
