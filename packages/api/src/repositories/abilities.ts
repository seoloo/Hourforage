import type { SupabaseClient } from '@supabase/supabase-js';
import { unwrap } from '../errors';

/** 지력 int, 무력 str, 통솔 lead, 정치 pol, 매력 cha */
export type AbilityStat = 'int' | 'str' | 'lead' | 'pol' | 'cha';

export interface Ability {
  stat: AbilityStat;
  level: number;
  /** 0..99 towards the next level */
  progress: number;
  /** points of the last 30 settled days and of the 30 before */
  recent: number;
  previous: number;
}

export interface BodyRecord {
  heightCm: number | null;
  today: string;
  weights: { day: string; kg: number }[];
}

export function createAbilityRepository(sb: SupabaseClient) {
  return {
    async list(): Promise<Ability[]> {
      return unwrap<Ability[]>(await sb.rpc('get_abilities'));
    },

    async body(days: number): Promise<BodyRecord> {
      const r = unwrap<{ height_cm: number | string | null; today: string; weights: { day: string; kg: number | string }[] }>(
        await sb.rpc('get_body', { p_days: days }),
      );
      return {
        heightCm: r.height_cm === null ? null : Number(r.height_cm),
        today: r.today,
        weights: r.weights.map((w) => ({ day: w.day, kg: Number(w.kg) })),
      };
    },

    /** Today's weight; typing again the same day replaces it. Returns the day. */
    async logWeight(kg: number): Promise<string> {
      return unwrap<string>(await sb.rpc('log_weight', { p_kg: kg }));
    },
  };
}
