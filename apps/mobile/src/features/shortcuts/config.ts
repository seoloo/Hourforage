/** Values the user types into an iOS Shortcuts automation. */
export const TOKEN_HEADER = 'x-device-token';

export const INGEST_URL = `${process.env.EXPO_PUBLIC_SUPABASE_URL ?? ''}/functions/v1/ingest-event`;

/** Apps the server already classifies as distraction by default (default_app_rules). */
export const SHORTCUT_APPS = [
  { label: 'YouTube', appKey: 'ios:youtube' },
  { label: 'Instagram', appKey: 'ios:instagram' },
  { label: 'TikTok', appKey: 'ios:tiktok' },
] as const;

export const bodyFor = (appKey: string): string => JSON.stringify({ app_key: appKey });

/** Exercise goals: first ask where to read Health from, then send what was read since then. */
export const EXERCISE_WINDOW_BODY = JSON.stringify({ window: true });
export const EXERCISE_REPORT_BODY_HINT = '{"steps": [걸음 합계], "from": [from], "run_km": [달리기 합계], "week_from": [week_from]}';
