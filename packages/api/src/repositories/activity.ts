import type { SupabaseClient } from '@supabase/supabase-js';
import type { ActivityCategory, ActivitySegment } from '@rpg/core';
import { normalizeStudyKeyword, studyKeywordProblem } from '@rpg/core';
import { unwrap } from '../errors';

const MAX_BATCH = 200;

/** When the desktop blocker should act, decided by the server (session, detox, or open quota in hard mode). */
export interface BlockingState {
  block: boolean;
  /** App keys classified as distraction today, e.g. `web:youtube`, `win:steam.exe`. */
  distractionKeys: string[];
  /** Study keywords in force right now; empty once today's study-video cap is used up or during a detox. */
  studyKeywords: string[];
  /** End of the running digital detox (ISO time), null when none runs. */
  detoxEndsAt: string | null;
  /** Keys blocked all game day whatever `block` says (YouTube after a failed day). */
  bannedKeys: string[];
}

/** The player's study keywords (YouTube titles that count as study on the PC). */
export interface StudyKeywords {
  keywords: { keyword: string; addedOn: string; active: boolean }[];
  usedMinutes: number;
  capMinutes: number;
  max: number;
}

/** Hard mode: distractions also cost HP and are blocked outside a session until today's quota is done. */
/** Quitting food delivery: null until started. */
export interface DeliveryStatus {
  since: string;
  /** game days in a row, up to today, without opening a delivery app */
  cleanDays: number;
  lastOpen: string | null;
  openCount: number;
}

export interface HardMode {
  /** In force for the current game day. */
  today: boolean;
  /** The latest choice. */
  chosen: boolean;
  /** Game day the latest choice applies from (ISO date), null if never changed. */
  appliesFrom: string | null;
}

export function createActivityRepository(sb: SupabaseClient) {
  return {
    /**
     * Sends foreground segments. Only normalized app keys and timestamps are
     * sent (no titles, no URLs). The server classifies and charges HP.
     * Returns total HP charged.
     */
    async report(deviceId: string, segments: ActivitySegment[]): Promise<number> {
      let charged = 0;
      for (let i = 0; i < segments.length; i += MAX_BATCH) {
        const events = segments.slice(i, i + MAX_BATCH).map((s) => ({
          app_key: s.appKey,
          started_at: s.startedAt,
          ended_at: s.endedAt,
        }));
        charged += unwrap<number>(await sb.rpc('report_activity', { p_device: deviceId, p_events: events }));
      }
      return charged;
    },

    /** Tightening applies today, loosening from tomorrow. Returns the effective day. */
    async setRule(appKey: string, category: ActivityCategory): Promise<string> {
      return unwrap<string>(await sb.rpc('set_app_rule', { p_app_key: appKey, p_category: category }));
    },

    async hardMode(): Promise<HardMode> {
      const r = unwrap<{ hard_mode_today: boolean; hard_mode: boolean; applies_from: string | null }>(
        await sb.rpc('get_hard_mode'),
      );
      return { today: r.hard_mode_today, chosen: r.hard_mode, appliesFrom: r.applies_from };
    },

    /** On applies today, off from the next game day. Returns the effective day. */
    async setHardMode(on: boolean): Promise<string> {
      return unwrap<string>(await sb.rpc('set_hard_mode', { p_on: on }));
    },

    async deliveryStatus(): Promise<DeliveryStatus | null> {
      const r = unwrap<{ since: string; clean_days: number; last_open: string | null; open_count: number } | null>(
        await sb.rpc('get_delivery_status'),
      );
      return r ? { since: r.since, cleanDays: r.clean_days, lastOpen: r.last_open, openCount: r.open_count } : null;
    },

    /** Starts today; there is no way back. Returns the start day. */
    async startDeliveryQuit(): Promise<string> {
      return unwrap<string>(await sb.rpc('start_delivery_quit'));
    },

    async blockingState(): Promise<BlockingState> {
      const r = unwrap<{
        block: boolean;
        distraction_keys: string[];
        study_keywords?: string[];
        detox_ends_at?: string | null;
        banned_keys?: string[];
      }>(await sb.rpc('get_blocking_state'));
      return {
        block: r.block,
        distractionKeys: r.distraction_keys,
        studyKeywords: r.study_keywords ?? [],
        detoxEndsAt: r.detox_ends_at ?? null,
        bannedKeys: r.banned_keys ?? [],
      };
    },

    async studyKeywords(): Promise<StudyKeywords> {
      const r = unwrap<{
        keywords: { keyword: string; added_on: string; active: boolean }[];
        used_minutes: number;
        cap_minutes: number;
        max: number;
      }>(await sb.rpc('get_study_keywords'));
      return {
        keywords: r.keywords.map((k) => ({ keyword: k.keyword, addedOn: k.added_on, active: k.active })),
        usedMinutes: r.used_minutes,
        capMinutes: r.cap_minutes,
        max: r.max,
      };
    },

    /** Applies from the next game day. Returns that day. */
    async addStudyKeyword(keyword: string): Promise<string> {
      const k = normalizeStudyKeyword(keyword);
      if (studyKeywordProblem(k)) throw new RangeError('invalid study keyword');
      return unwrap<string>(await sb.rpc('add_study_keyword', { p_keyword: k }));
    },

    /** Applies at once. */
    async removeStudyKeyword(keyword: string): Promise<void> {
      unwrap(await sb.rpc('remove_study_keyword', { p_keyword: keyword }));
    },
  };
}
