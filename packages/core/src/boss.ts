import { BALANCE as B } from './balance';

export interface BossPlan {
  /** ISO game day of the exam / deadline; null for an open boss (hours only) */
  deadline: string | null;
  totalMinutes: number;
}

/** One-time XP for defeating a boss. Mirrors app_private.boss_reward_xp. */
export function bossRewardXp(totalMinutes: number): number {
  return Math.min(
    B.bossRewardBaseXp + B.bossRewardXpPerHour * Math.floor(totalMinutes / 60),
    B.bossRewardXpCap,
  );
}

/** One-time XP for defeating an open boss (no exam date). Mirrors app_private.open_boss_reward_xp. */
export function openBossRewardXp(totalMinutes: number): number {
  return Math.min(
    B.openBossRewardBaseXp + B.openBossRewardXpPerHour * Math.floor(totalMinutes / 60),
    B.openBossRewardXpCap,
  );
}

/** The reward for a plan: exam bosses pay bossRewardXp, open bosses openBossRewardXp. */
export function planRewardXp(plan: BossPlan): number {
  return plan.deadline === null ? openBossRewardXp(plan.totalMinutes) : bossRewardXp(plan.totalMinutes);
}

/**
 * A new plan applies today only if it is at least as hard as the current one
 * (no fewer hours AND no later deadline; adding an exam date to an open boss is
 * harder). Anything easier waits for tomorrow, so a boss can never be made
 * easier to dodge today's situation. Removing an exam date is not allowed at all
 * (see canChangeBossPlan). Mirrors public.set_boss_plan.
 */
export function bossPlanAppliesToday(current: BossPlan | null, next: BossPlan): boolean {
  if (!current) return true;
  if (next.totalMinutes < current.totalMinutes) return false;
  if (current.deadline === null) return true;
  return next.deadline !== null && next.deadline <= current.deadline;
}

/** An exam boss keeps its exam date; an open boss may gain one. Mirrors public.set_boss_plan. */
export function canChangeBossPlan(current: BossPlan, next: BossPlan): boolean {
  return current.deadline === null || next.deadline !== null;
}

/** ISO date difference in days (b - a), calendar based. */
function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/**
 * Enraged = within bossRageDays of the deadline and behind a straight-line pace
 * from the start day to the deadline. Display only. Mirrors get_boss_status.
 */
export function isBossEnraged(input: {
  startedOn: string;
  today: string;
  plan: BossPlan;
  damageMinutes: number;
}): boolean {
  const { startedOn, today, plan, damageMinutes } = input;
  if (plan.deadline === null) return false;
  if (daysBetween(today, plan.deadline) > B.bossRageDays) return false;
  const elapsed = daysBetween(startedOn, today) + 1;
  const span = Math.max(1, daysBetween(startedOn, plan.deadline) + 1);
  return damageMinutes < (plan.totalMinutes * elapsed) / span;
}
