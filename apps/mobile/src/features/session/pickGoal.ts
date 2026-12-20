import { isStepGoal, type Goal, type GoalProgress } from '@rpg/api';

/**
 * The goal to fight: the player's pick while it is still open, else the first
 * goal still short of today's quota, else the first goal. Step goals are never
 * fought: they have no sessions.
 */
export function pickGoal(
  goals: Goal[],
  progress: GoalProgress[] | undefined,
  picked: string | null,
): string | null {
  const fightable = goals.filter((g) => !isStepGoal(g));
  if (picked && fightable.some((g) => g.id === picked)) return picked;
  const behind = fightable.find((g) => (progress?.find((p) => p.goalId === g.id)?.remainingMinutes ?? 1) > 0);
  return (behind ?? fightable[0])?.id ?? null;
}
