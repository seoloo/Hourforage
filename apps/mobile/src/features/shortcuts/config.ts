/** Values the user types into an iOS Shortcuts automation. */
export const TOKEN_HEADER = 'x-device-token';

export const INGEST_URL = `${process.env.EXPO_PUBLIC_SUPABASE_URL ?? ''}/functions/v1/ingest-event`;

/** Apps the server already classifies as distraction by default (default_app_rules). */
export const SHORTCUT_APPS = [
  { label: 'YouTube', appKey: 'ios:youtube' },
  { label: 'Instagram', appKey: 'ios:instagram' },
  { label: 'TikTok', appKey: 'ios:tiktok' },
  { label: '배달의민족', appKey: 'ios:baemin' },
  { label: '쿠팡이츠', appKey: 'ios:coupangeats' },
  { label: '요기요', appKey: 'ios:yogiyo' },
] as const;

export const bodyFor = (appKey: string): string => JSON.stringify({ app_key: appKey });

