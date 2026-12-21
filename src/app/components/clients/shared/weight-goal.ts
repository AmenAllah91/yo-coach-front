/**
 * A client's way to the goal weight, for a loss as well as a gain (2026-12-09: a gain showed « 0 % », « Encore 0 kg »
 * and a green arrow down). All weights in kg; null when not known.
 */
export interface WeightGoalProgress {
  /** Current minus start: below 0 the client lost weight, above 0 gained. */
  change: number | null;
  /** Still to lose or gain to reach the goal (0 once reached or passed). */
  remaining: number | null;
  /** Share of the way from the start to the goal already done, 0 to 100. */
  percent: number;
  /** The change goes toward the goal (true, green) or away from it (false); null: no goal or no change. */
  towardGoal: boolean | null;
}

const known = (value: number | null | undefined): value is number => value !== null && value !== undefined && Number.isFinite(value);

export function weightGoalProgress(start: number | null | undefined, current: number | null | undefined,
                                   target: number | null | undefined): WeightGoalProgress {
  const change = known(start) && known(current) ? round(current - start) : null;
  // +1: the goal is above the start (gain), -1: below (loss), 0: no start or same weight.
  const direction = known(start) && known(target) ? Math.sign(round(target - start)) : 0;
  let remaining: number | null = null;
  if (known(current) && known(target)) {
    remaining = direction === 0 ? Math.abs(round(target - current)) : Math.max(0, round((target - current) * direction));
  }
  let percent = 0;
  if (known(start) && known(current) && known(target)) {
    if (direction === 0) percent = remaining === 0 ? 100 : 0;
    else percent = Math.min(100, Math.max(0, Math.round(((current - start) * direction) / Math.abs(target - start) * 100)));
  }
  const towardGoal = change === null || change === 0 || direction === 0 ? null : Math.sign(change) === direction;
  return { change, remaining, percent, towardGoal };
}

/** To the gram: 80.1 - 80 is 0.1, not 0.09999999999999432. */
function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
