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

/** Step goal: first ask for the game day's start, then send the count read from Health since then. */
export const STEP_WINDOW_BODY = JSON.stringify({ step_window: true });
export const STEP_REPORT_BODY_HINT = '{"steps": [통계], "from": [사전 값]}';
