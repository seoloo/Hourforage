import { planRewardXp, type BossPlan } from '@rpg/core';

/** 시험의 군주 for an exam boss, 시간의 군주 for an open one (total hours only). */
export function bossName(deadline: string | null): string {
  return deadline === null ? '시간의 군주' : '시험의 군주';
}

/** "D-3" / "D-Day" / "D+2", or null for an open boss (no exam). */
export function dDayText(daysLeft: number | null): string | null {
  if (daysLeft === null) return null;
  if (daysLeft > 0) return `D-${daysLeft}`;
  return daysLeft === 0 ? 'D-Day' : `D+${-daysLeft}`;
}

/** What the guaranteed collectible of a boss can be. */
export function rewardItemText(deadline: string | null): string {
  return deadline === null ? '레어 이상 수집품' : '에픽 이상 수집품';
}

/** "XP +650 · 레어 이상 수집품 1개" for a plan. */
export function rewardText(plan: BossPlan): string {
  return `XP +${planRewardXp(plan).toLocaleString('ko-KR')} · ${rewardItemText(plan.deadline)} 1개`;
}
