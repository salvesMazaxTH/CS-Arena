// Checkpoints award a star only to the sole points leader. From turn 14 onward, every turn is a checkpoint.
export const STAR_CHECKPOINT_TURNS = [4, 8, 12];
export const STAR_CHECKPOINT_EVERY_TURN_START = 14;
export const STARS_TO_WIN = 3;
// The first team to reach this score earns one extra star, once per match
// (both teams when they reach it in the same turn); reaching it first also
// breaks a tie on stars.
export const STAR_SCORE_THRESHOLD = 45;
// Scaled from 53 at the previous 60-point milestone (53 * 45 / 60 = 39.75).
export const GENERIC_SCORE_HALVING_THRESHOLD = 40;
// The arena draws each team as rows of this many combat slots; adjacency never crosses a row.
export const ARENA_ROW_SIZE = 4;

// everyTurn is the edit-mode switch that makes every turn a checkpoint.
export function isStarCheckpointTurn(turn, { everyTurn = false } = {}) {
  return everyTurn || STAR_CHECKPOINT_TURNS.includes(turn) || (Number.isInteger(turn) && turn >= STAR_CHECKPOINT_EVERY_TURN_START);
}

/** The first checkpoint turn at or after `turn`, or null once none is left. */
export function nextStarCheckpointTurn(turn, { everyTurn = false } = {}) {
  if (everyTurn) return turn;
  return STAR_CHECKPOINT_TURNS.find((checkpoint) => checkpoint >= turn) ?? Math.max(STAR_CHECKPOINT_EVERY_TURN_START, turn);
}

// Generic/global scoring (such as CLAIM) is halved, rounded up, but only for
// the slice of the award that lands at or past the halving threshold — the
// slice that would have landed below it is untouched. Champion-kit scoring
// (registerScore) is untouched by this rule entirely.
export function applyGenericScoreHalving(currentScore, amount) {
  const current = Number(currentScore) || 0;
  const awarded = Number(amount) || 0;

  const untaxed = Math.max(0, Math.min(awarded, GENERIC_SCORE_HALVING_THRESHOLD - current));
  const taxed = awarded - untaxed;

  return untaxed + Math.ceil(taxed / 2);
}
