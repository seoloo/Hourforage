import type { SupabaseClient } from '@supabase/supabase-js';
import { unwrap } from '../errors';

export interface GoalProgress {
  goalId: string;
  title: string;
  /** goals.kind; exercise goals count in minute-equivalents (100 steps, 100 m = 1 minute) */
  kind: string;
  /** a step goal's home-workout alternative in minutes, null if none */
  altMinutes: number | null;
  targetMinutes: number;
  studiedMinutes: number;
  remainingMinutes: number;
}

export interface TodayStatus {
  localDay: string;
  dayEndsAt: string;
  minutesLeftInDay: number;
  remainingMinutes: number;
  /** minutesLeftInDay - remainingMinutes. Below 0 the day can no longer be won. */
  slackMinutes: number;
  goals: GoalProgress[];
  /** open weekly running goals: this week's distance and progress, owed on Sunday */
  runs: RunProgress[];
}

export interface RunProgress {
  goalId: string;
  title: string;
  /** minute-equivalents (1 km = 10), null before the first week starts */
  weekTargetMinutes: number | null;
  doneMinutes: number;
  /** the week's Sunday (ISO day), when it is settled */
  weekEnd: string;
}

export interface ReportDay {
  day: string;
  targetMinutes: number;
  studiedMinutes: number;
  /** null while the day is not settled yet (today, or no commitment). */
  success: boolean | null;
  xpDelta: number;
  hpDelta: number;
}

export interface DistractionTotal {
  appKey: string;
  minutes: number;
  hpCharged: number;
}

export interface WeeklyReport {
  weekStart: string;
  weekEnd: string;
  totalStudiedMinutes: number;
  successDays: number;
  failDays: number;
  xpGained: number;
  hpGained: number;
  hpLost: number;
  deaths: number;
  days: ReportDay[];
  topDistractions: DistractionTotal[];
}

interface TodayRow {
  local_day: string;
  day_ends_at: string;
  minutes_left_in_day: number;
  remaining_minutes: number;
  slack_minutes: number;
  goals: Array<{
    goal_id: string;
    title: string;
    kind?: string;
    alt_minutes?: number | null;
    target_minutes: number;
    studied_minutes: number;
    remaining_minutes: number;
  }>;
  runs?: Array<{
    goal_id: string;
    title: string;
    week_target_minutes: number | null;
    done_minutes: number;
    week_end: string;
  }>;
}

interface WeeklyRow {
  week_start: string;
  week_end: string;
  total_studied_minutes: number;
  success_days: number;
  fail_days: number;
  xp_gained: number;
  hp_gained: number;
  hp_lost: number;
  deaths: number;
  days: Array<{
    day: string;
    target_minutes: number;
    studied_minutes: number;
    success: boolean | null;
    xp_delta: number;
    hp_delta: number;
  }>;
  top_distractions: Array<{ app_key: string; minutes: number; hp_charged: number }>;
}

/** Read-only summaries computed by the server with the server clock. */
export function createReportRepository(sb: SupabaseClient) {
  return {
    async today(): Promise<TodayStatus> {
      const r = unwrap<TodayRow>(await sb.rpc('get_today_status'));
      return {
        localDay: r.local_day,
        dayEndsAt: r.day_ends_at,
        minutesLeftInDay: r.minutes_left_in_day,
        remainingMinutes: r.remaining_minutes,
        slackMinutes: r.slack_minutes,
        goals: r.goals.map((g) => ({
          goalId: g.goal_id,
          title: g.title,
          kind: g.kind ?? 'certification',
          altMinutes: g.alt_minutes ?? null,
          targetMinutes: g.target_minutes,
          studiedMinutes: g.studied_minutes,
          remainingMinutes: g.remaining_minutes,
        })),
        runs: (r.runs ?? []).map((x) => ({
          goalId: x.goal_id,
          title: x.title,
          weekTargetMinutes: x.week_target_minutes,
          doneMinutes: x.done_minutes,
          weekEnd: x.week_end,
        })),
      };
    },

    /** weeksAgo: 0 = this week (Mon-Sun game days), up to 12. */
    async weekly(weeksAgo = 0): Promise<WeeklyReport> {
      if (!Number.isInteger(weeksAgo) || weeksAgo < 0 || weeksAgo > 12) {
        throw new RangeError('weeksAgo must be 0-12');
      }
      const r = unwrap<WeeklyRow>(await sb.rpc('get_weekly_report', { p_weeks_ago: weeksAgo }));
      return {
        weekStart: r.week_start,
        weekEnd: r.week_end,
        totalStudiedMinutes: r.total_studied_minutes,
        successDays: r.success_days,
        failDays: r.fail_days,
        xpGained: r.xp_gained,
        hpGained: r.hp_gained,
        hpLost: r.hp_lost,
        deaths: r.deaths,
        days: r.days.map((d) => ({
          day: d.day,
          targetMinutes: d.target_minutes,
          studiedMinutes: d.studied_minutes,
          success: d.success,
          xpDelta: d.xp_delta,
          hpDelta: d.hp_delta,
        })),
        topDistractions: r.top_distractions.map((t) => ({
          appKey: t.app_key,
          minutes: t.minutes,
          hpCharged: t.hp_charged,
        })),
      };
    },
  };
}
