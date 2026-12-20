import { createClient } from '@supabase/supabase-js';
import { createAuthRepository } from './repositories/auth';
import { createCharacterRepository } from './repositories/character';
import { createDeviceRepository } from './repositories/devices';
import { createGoalRepository } from './repositories/goals';
import { createSessionRepository } from './repositories/sessions';
import { createAbilityRepository } from './repositories/abilities';
import { createActivityRepository } from './repositories/activity';
import { createCollectionRepository } from './repositories/collection';
import { createReportRepository } from './repositories/reports';
import { createBossRepository } from './repositories/bosses';
import { createPushRepository } from './repositories/push';
import { createDetoxRepository } from './repositories/detox';
import { createHeroRepository } from './repositories/heroes';
import { createReadingRepository } from './repositories/reading';
import { createRecordRepository } from './repositories/records';
import { createChunkedStorage, type SecureStorage } from './storage';

export interface ApiConfig {
  url: string;
  /** Publishable / anon key only. Never the service_role key. */
  publishableKey: string;
  storage: SecureStorage;
}

/**
 * Builds the app-facing API. The Supabase client stays private to this
 * package; apps only see the repositories below.
 */
export function createApi(config: ApiConfig) {
  if (!config.url || !config.publishableKey) {
    throw new Error('Supabase URL and publishable key are required');
  }
  if (config.publishableKey.startsWith('sb_secret_')) {
    throw new Error('Refusing to start with a secret key in a client app');
  }

  const sb = createClient(config.url, config.publishableKey, {
    auth: {
      storage: createChunkedStorage(config.storage),
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });

  return {
    auth: createAuthRepository(sb),
    character: createCharacterRepository(sb),
    devices: createDeviceRepository(sb),
    goals: createGoalRepository(sb),
    sessions: createSessionRepository(sb),
    activity: createActivityRepository(sb),
    collection: createCollectionRepository(sb),
    reports: createReportRepository(sb),
    bosses: createBossRepository(sb),
    push: createPushRepository(sb),
    detox: createDetoxRepository(sb),
    heroes: createHeroRepository(sb),
    reading: createReadingRepository(sb),
    records: createRecordRepository(sb),
    abilities: createAbilityRepository(sb),
  };
}

export type Api = ReturnType<typeof createApi>;
