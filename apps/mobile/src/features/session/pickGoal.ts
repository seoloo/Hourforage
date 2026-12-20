import { isRunGoal, isStepGoal, type Goal, type GoalProgress } from '@rpg/api';

/**
 * The goal to fight: the player's pick while it is still open, else the first
 * goal still short of today's quota, else the first goal. Running goals and
 * step goals without a home-workout alternative take no session.
 */
export function pickGoal(
  goals: Goal[],
  progress: GoalProgress[] | undefined,
  picked: string | null,
): string | null {
  const fightable = goals.filter((g) => canStudy(g, progress));
  if (picked && fightable.some((g) => g.id === picked)) return picked;
  const behind = fightable.find((g) => (progress?.find((p) => p.goalId === g.id)?.remainingMinutes ?? 1) > 0);
  return (behind ?? fightable[0])?.id ?? null;
}

/** Whether a session can start on the goal today (the server checks the same). */
export function canStudy(goal: Goal, progress: GoalProgress[] | undefined): boolean {
  if (isRunGoal(goal)) return false;
  if (!isStepGoal(goal)) return true;
  return (progress?.find((p) => p.goalId === goal.id)?.altMinutes ?? null) !== null;
}
