import type { SupabaseClient } from '@supabase/supabase-js';
import { BALANCE } from '@rpg/core';
import { unwrap } from '../errors';

export type BossStatusKind = 'active' | 'defeated' | 'fled';

export interface BossStatus {
  goalId: string;
  title: string;
  status: BossStatusKind;
  startedOn: string;
  /** Exam day; null for an open boss (시간의 군주: total hours only). */
  deadline: string | null;
  totalMinutes: number;
  damageMinutes: number;
  /** Days to the exam; null for an open boss. */
  daysLeft: number | null;
  enraged: boolean;
  rewardXp: number;
  rewardCollectible: string | null;
  /** How many bosses this goal has had, this one included (open bosses can be summoned again). */
  round: number;
  /** An easier plan waiting to apply from a later game day. */
  pending: { effectiveFrom: string; deadline: string | null; totalMinutes: number } | null;
}

interface BossRow {
  goal_id: string;
  title: string;
  status: BossStatusKind;
  started_on: string;
  deadline: string | null;
  total_minutes: number;
  damage_minutes: number;
  days_left: number | null;
  enraged: boolean;
  reward_xp: number;
  reward_collectible: string | null;
  round: number;
  pending: { effective_from: string; deadline: string | null; total_minutes: number } | null;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Boss progress is computed by the server; the client can only propose a plan. */
export function createBossRepository(sb: SupabaseClient) {
  return {
    async list(): Promise<BossStatus[]> {
      const rows = unwrap<BossRow[]>(await sb.rpc('get_boss_status'));
      return rows.map((r) => ({
        goalId: r.goal_id,
        title: r.title,
        status: r.status,
        startedOn: r.started_on,
        deadline: r.deadline,
        totalMinutes: r.total_minutes,
        damageMinutes: r.damage_minutes,
        daysLeft: r.days_left,
        enraged: r.enraged,
        rewardXp: r.reward_xp,
        rewardCollectible: r.reward_collectible,
        round: r.round,
        pending: r.pending
          ? {
              effectiveFrom: r.pending.effective_from,
              deadline: r.pending.deadline,
              totalMinutes: r.pending.total_minutes,
            }
          : null,
      }));
    },

    /**
     * Summons or re-plans the goal's boss; deadline null = open boss (no exam).
     * Returns the game day the plan applies from (today if harder, else tomorrow).
     */
    async setPlan(goalId: string, deadline: string | null, totalHours: number): Promise<string> {
      if (deadline !== null && !ISO_DAY.test(deadline)) throw new RangeError('deadline must be YYYY-MM-DD');
      if (
        !Number.isInteger(totalHours) ||
        totalHours < BALANCE.bossMinHours ||
        totalHours > BALANCE.bossMaxHours
      ) {
        throw new RangeError(`hours must be ${BALANCE.bossMinHours}-${BALANCE.bossMaxHours}`);
      }
      return unwrap<string>(
        await sb.rpc('set_boss_plan', { p_goal: goalId, p_deadline: deadline, p_total_hours: totalHours }),
      );
    },
  };
}
