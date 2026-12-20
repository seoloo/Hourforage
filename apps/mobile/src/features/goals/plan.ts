import type { Commitment } from '@rpg/api';

export interface GoalPlan {
  /** Minutes promised for the given day, null if none applies yet. */
  todayMinutes: number | null;
  /** A step goal's home-workout alternative that day, null if none. */
  todayAlt: number | null;
  /** A change waiting to apply after the given day. */
  next: { from: string; minutes: number; alt: number | null } | null;
}

/** Today's promise and the next scheduled one for a goal. Days are ISO dates. */
export function goalPlan(commitments: readonly Commitment[], goalId: string, day: string): GoalPlan {
  let todayMinutes: number | null = null;
  let todayAlt: number | null = null;
  let next: GoalPlan['next'] = null;
  for (const c of commitments) {
    if (c.goalId !== goalId) continue;
    if (c.effectiveFrom <= day) {
      todayMinutes = c.targetMinutes;
      todayAlt = c.altMinutes;
    } else if (!next || c.effectiveFrom > next.from) {
      next = { from: c.effectiveFrom, minutes: c.targetMinutes, alt: c.altMinutes };
    }
  }
  return { todayMinutes, todayAlt, next };
}
