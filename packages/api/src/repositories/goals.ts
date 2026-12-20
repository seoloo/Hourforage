import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, isValidTargetMinutes, stepsToMinutes } from '@rpg/core';
import { unwrap } from '../errors';

/** `steps`: walking and running, counted by the phone's step count instead of study sessions. */
export type GoalKind = 'certification' | 'skill' | 'custom' | 'steps';

/** A step goal has no sessions and no boss; its promise is stored as steps / 100 minutes. */
export function isStepGoal(goal: Pick<Goal, 'kind'>): boolean {
  return goal.kind === 'steps';
}

export interface Goal {
  id: string;
  title: string;
  kind: GoalKind;
  targetDate: string | null;
  status: 'active' | 'achieved' | 'archived';
  /** Game day from which a closed goal no longer counts; null while open. */
  closedFrom: string | null;
  /** The goal's latest pause, or null if it was never paused. */
  pause: GoalPause | null;
}

/** Paused game days: from `from` up to (not including) `until`; `until` null while still paused. */
export interface GoalPause {
  from: string;
  until: string | null;
}

/** One daily-time promise; the latest one with effectiveFrom <= day applies that day. */
export interface Commitment {
  goalId: string;
  effectiveFrom: string;
  targetMinutes: number;
}

/**
 * Whether the goal still counts on that game day (ISO date). A goal closed today
 * is still owed and can still be studied until the day ends.
 */
export function goalOpenOn(goal: Goal, day: string): boolean {
  return goal.closedFrom === null || day < goal.closedFrom;
}

/** Whether the goal rests on that game day (no promise, not in today's list, not settled). */
export function goalPausedOn(goal: Goal, day: string): boolean {
  const p = goal.pause;
  return p !== null && p.from <= day && (p.until === null || day < p.until);
}

/**
 * A pause still resting after tomorrow (running or scheduled, with or without a
 * last day): what the goal screen offers to undo. One ending tomorrow is already resumed.
 */
export function goalPauseOpen(goal: Goal, today: string): boolean {
  const p = goal.pause;
  return p !== null && (p.until === null || p.until > addDays(today, 1));
}

interface GoalRow {
  id: string;
  title: string;
  kind: GoalKind;
  target_date: string | null;
  status: Goal['status'];
  closed_from: string | null;
}

interface PauseRow {
  goal_id: string;
  from_day: string;
  until_day: string | null;
}

interface CommitmentRow {
  goal_id: string;
  effective_from: string;
  target_minutes: number;
}

const GOAL_COLUMNS = 'id, title, kind, target_date, status, closed_from';
/** Same bounds as the goals.title check constraint. */
const GOAL_TITLE_MIN = 1;
const GOAL_TITLE_MAX = 80;

const toGoal = (r: GoalRow, pause: GoalPause | null = null): Goal => ({
  id: r.id,
  title: r.title,
  kind: r.kind,
  targetDate: r.target_date,
  status: r.status,
  closedFrom: r.closed_from,
  pause,
});

/** Latest pause per goal (by start day). */
function latestPauses(rows: PauseRow[]): Map<string, GoalPause> {
  const out = new Map<string, GoalPause>();
  for (const r of rows) {
    const prev = out.get(r.goal_id);
    if (!prev || r.from_day >= prev.from) out.set(r.goal_id, { from: r.from_day, until: r.until_day });
  }
  return out;
}

export function createGoalRepository(sb: SupabaseClient) {
  return {
    async list(): Promise<Goal[]> {
      const [rows, pauses] = await Promise.all([
        sb.from('goals').select(GOAL_COLUMNS).order('created_at').then(unwrap<GoalRow[]>),
        sb.from('goal_pauses').select('goal_id, from_day, until_day').then(unwrap<PauseRow[]>),
      ]);
      const latest = latestPauses(pauses);
      return rows.map((r) => toGoal(r, latest.get(r.id) ?? null));
    },

    /** user_id is filled in by the database from the JWT. */
    async create(input: { title: string; kind: GoalKind; targetDate?: string }): Promise<Goal> {
      const row = unwrap<GoalRow>(
        await sb
          .from('goals')
          .insert({ title: input.title, kind: input.kind, target_date: input.targetDate ?? null })
          .select(GOAL_COLUMNS)
          .single(),
      );
      return toGoal(row);
    },

    /** Returns the game day from which the new target applies (never today, except the first time). */
    async setDailyTarget(goalId: string, targetMinutes: number): Promise<string> {
      if (!isValidTargetMinutes(targetMinutes)) {
        throw new RangeError('target must be 10-minute steps between 10 and 720');
      }
      return unwrap<string>(
        await sb.rpc('set_daily_commitment', { p_goal: goalId, p_target_minutes: targetMinutes }),
      );
    },

    /** A step goal's daily promise in steps (1,000-step stages). Same rules as setDailyTarget. */
    async setDailySteps(goalId: string, steps: number): Promise<string> {
      const minutes = stepsToMinutes(steps);
      if (!isValidTargetMinutes(minutes)) throw new RangeError('steps must be 1,000-step stages up to 72,000');
      return unwrap<string>(await sb.rpc('set_daily_commitment', { p_goal: goalId, p_target_minutes: minutes }));
    },

    /** Every daily-time promise of the user's goals, oldest first. */
    async commitments(): Promise<Commitment[]> {
      const rows = unwrap<CommitmentRow[]>(
        await sb
          .from('daily_commitments')
          .select('goal_id, effective_from, target_minutes')
          .order('effective_from'),
      );
      return rows.map((r) => ({ goalId: r.goal_id, effectiveFrom: r.effective_from, targetMinutes: r.target_minutes }));
    },

    /**
     * Renames a goal. Only the name changes: commitments, sessions and the boss
     * stay as they are. RLS limits it to the user's own goals.
     */
    async rename(goalId: string, title: string): Promise<Goal> {
      const name = title.trim();
      if (name.length < GOAL_TITLE_MIN || name.length > GOAL_TITLE_MAX) {
        throw new RangeError(`title must be ${GOAL_TITLE_MIN}-${GOAL_TITLE_MAX} characters`);
      }
      const row = unwrap<GoalRow>(
        await sb.from('goals').update({ title: name }).eq('id', goalId).select(GOAL_COLUMNS).single(),
      );
      return toGoal(row);
    },

    /**
     * Rests the goal from tomorrow (today's promise stays), up to `lastDay` if
     * given; on a resting goal it moves the pause's end. Returns the first paused day.
     */
    async pause(goalId: string, lastDay?: string): Promise<string> {
      return unwrap<string>(
        await sb.rpc('pause_goal', lastDay ? { p_goal: goalId, p_last_day: lastDay } : { p_goal: goalId }),
      );
    },

    /**
     * Counts the goal again from tomorrow, or cancels a pause that has not
     * started yet (then returns today). Returns the first day it counts again.
     */
    async resume(goalId: string): Promise<string> {
      return unwrap<string>(await sb.rpc('resume_goal', { p_goal: goalId }));
    },

    /** Passed or given up: still settled today, gone from tomorrow. Returns that day. */
    async close(goalId: string, status: 'achieved' | 'archived'): Promise<string> {
      return unwrap<string>(await sb.rpc('close_goal', { p_goal: goalId, p_status: status }));
    },
  };
}
