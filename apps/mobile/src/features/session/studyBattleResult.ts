import type { BossStatus, GoalProgress, TodayStatus } from '@rpg/api';

export const FIRST_CHECKPOINT_PERCENT = 25;

export interface StudyBattleResult {
  creditedSeconds: number;
  goal: GoalProgress | null;
  goalTitle: string | null;
  day: { remainingMinutes: number; goalCount: number } | null;
  raid: {
    status: BossStatus['status'];
    /** null for an open boss (no exam date) */
    daysLeft: number | null;
    percent: number;
    remainingMinutes: number;
    checkpointRemaining: number;
    checkpointCrossed: boolean;
  } | null;
  progressUnavailable: boolean;
}

export function checkpointRemaining(boss: BossStatus): number {
  const thresholdMinutes = Math.ceil((boss.totalMinutes * FIRST_CHECKPOINT_PERCENT) / 100);
  return Math.max(0, thresholdMinutes - boss.damageMinutes);
}

function checkpointKey(sessionId: string, boss: BossStatus): string {
  return `${sessionId}:${boss.goalId}:${boss.startedOn}:${boss.totalMinutes}:${boss.deadline}`;
}

/** Record a baseline only if the server still showed the first checkpoint ahead. */
export function pendingRaidCheckpoint(sessionId: string, boss: BossStatus | undefined): string | null {
  return boss?.status === 'active' && checkpointRemaining(boss) > 0 ? checkpointKey(sessionId, boss) : null;
}

export function studyBattleResult(
  session: { id: string; goalId: string; creditedSeconds: number },
  today: TodayStatus | null,
  bosses: BossStatus[] | null,
  pendingCheckpoint: string | null,
  goalTitle: string | null,
): StudyBattleResult {
  const goal = today?.goals.find((entry) => entry.goalId === session.goalId) ?? null;
  const boss = bosses?.find((entry) => entry.goalId === session.goalId);
  const toCheckpoint = boss ? checkpointRemaining(boss) : 0;

  return {
    creditedSeconds: session.creditedSeconds,
    goal,
    goalTitle: goal?.title ?? boss?.title ?? goalTitle,
    day: today ? { remainingMinutes: today.remainingMinutes, goalCount: today.goals.length } : null,
    raid: boss ? {
      status: boss.status,
      daysLeft: boss.daysLeft,
      percent: Math.min(100, Math.floor((boss.damageMinutes * 100) / boss.totalMinutes)),
      remainingMinutes: Math.max(0, boss.totalMinutes - boss.damageMinutes),
      checkpointRemaining: toCheckpoint,
      checkpointCrossed: boss.status !== 'fled' && toCheckpoint === 0 &&
        pendingCheckpoint === checkpointKey(session.id, boss),
    } : null,
    progressUnavailable: today === null || bosses === null,
  };
}
