// Webhook for devices that cannot hold a user session, e.g. an iOS Shortcuts
// automation "When YouTube is opened -> Get contents of URL".
//
//   POST /functions/v1/ingest-event
//   headers: x-device-token: <token from issue_ingest_token>
//   body:    { "app_key": "ios:youtube" }
//
// Exercise goals (Shortcuts reads Health: the iPhone's step count, the running
// distance Nike Run Club writes):
//   body: { "window": true }
//     -> { "from": "<start of today's game day>", "week_from": "<start of this week's Monday>" }
//   body: { "steps": 8043, "from": "<from>", "run_km": 4.2, "week_from": "<week_from>" }
//     -> { "steps": <highest today>, "run_meters": <highest this week> }   (either pair may be left out)
// "from" / "week_from" are optional: a simple Shortcut reads "today" / "this week"
// from Health and sends only the numbers; the current game day / week is used then.
//
// The token is hashed here and matched against devices.ingest_token_hash.
// The service-role key exists only in this function's environment.
import { createClient } from 'npm:@supabase/supabase-js@2';

const APP_KEY_PATTERN = /^(ios|android|win|web|mac):[a-z0-9._\- ]{1,100}$/;

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Shortcuts may send a number as text, with separators or a unit ("8,043", "4.2 km"),
 * and an empty sum (no samples yet) as nothing: that is 0. NaN if not a number.
 */
function toNumber(value: unknown): number {
  if (value === null || value === undefined) return 0;
  const text = String(value).replace(/[,\s]/g, '').replace(/(km|보|steps?)$/i, '');
  return text === '' ? 0 : Number(text);
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method not allowed' });

  const token = req.headers.get('x-device-token') ?? '';
  if (!/^[a-f0-9]{64}$/.test(token)) return json(401, { error: 'unauthorized' });

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (typeof parsed !== 'object' || parsed === null) return json(400, { error: 'invalid json' });
    body = parsed as Record<string, unknown>;
  } catch {
    return json(400, { error: 'invalid json' });
  }

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const tokenHash = await sha256Hex(token);

  if (body.window === true) {
    const { data, error } = await admin.rpc('ingest_exercise_window', { p_token_hash: tokenHash });
    if (error) return json(401, { error: 'rejected' });
    return json(200, data);
  }

  if ('steps' in body || 'run_km' in body) {
    const steps = 'steps' in body ? toNumber(body.steps) : null;
    const km = 'run_km' in body ? toNumber(body.run_km) : null;
    let from = typeof body.from === 'string' ? body.from : null;
    let weekFrom = typeof body.week_from === 'string' ? body.week_from : null;
    if ((steps !== null && from === null) || (km !== null && weekFrom === null)) {
      const { data, error } = await admin.rpc('ingest_exercise_window', { p_token_hash: tokenHash });
      if (error) return json(401, { error: 'rejected' });
      const w = data as { from?: string; week_from?: string } | null;
      from ??= w?.from ?? null;
      weekFrom ??= w?.week_from ?? null;
    }
    if (
      (steps !== null && (Number.isNaN(steps) || steps < 0 || from === null || Number.isNaN(Date.parse(from)))) ||
      (km !== null && (Number.isNaN(km) || km < 0 || weekFrom === null || Number.isNaN(Date.parse(weekFrom))))
    ) {
      return json(400, { error: 'invalid report' });
    }
    const { data, error } = await admin.rpc('ingest_exercise', {
      p_token_hash: tokenHash,
      p_steps: steps === null ? null : Math.floor(steps),
      p_from: steps === null ? null : from,
      p_run_meters: km === null ? null : Math.floor(km * 1000),
      p_week_from: km === null ? null : weekFrom,
    });
    if (error) return json(409, { error: 'rejected' });
    return json(200, data);
  }

  const appKey = body.app_key;
  if (typeof appKey !== 'string' || !APP_KEY_PATTERN.test(appKey.toLowerCase())) {
    return json(400, { error: 'invalid app_key' });
  }

  const { data, error } = await admin.rpc('ingest_device_event', {
    p_token_hash: tokenHash,
    p_app_key: appKey.toLowerCase(),
  });

  // Never echo database errors back to the caller.
  if (error) return json(401, { error: 'rejected' });
  return json(200, { hp_charged: data });
});
