// Webhook for devices that cannot hold a user session, e.g. an iOS Shortcuts
// automation "When YouTube is opened -> Get contents of URL".
//
//   POST /functions/v1/ingest-event
//   headers: x-device-token: <token from issue_ingest_token>
//   body:    { "app_key": "ios:youtube" }
//
// Step goals (Shortcuts reads the iPhone's own step count from Health):
//   body: { "step_window": true }            -> { "from": "<start of today's game day>" }
//   body: { "steps": 8043, "from": "<from>" } -> { "steps": <highest count today> }
//
// The token is hashed here and matched against devices.ingest_token_hash.
// The service-role key exists only in this function's environment.
import { createClient } from 'npm:@supabase/supabase-js@2';

const APP_KEY_PATTERN = /^(ios|android|win|web|mac):[a-z0-9._\- ]{1,100}$/;

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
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

  if (body.step_window === true) {
    const { data, error } = await admin.rpc('ingest_step_window', { p_token_hash: tokenHash });
    if (error) return json(401, { error: 'rejected' });
    return json(200, { from: data });
  }

  if ('steps' in body) {
    // Shortcuts may send the sum as text, with separators or decimals ("8,043.0")
    const raw = Number(String(body.steps).replace(/[,\s]/g, ''));
    const steps = Math.floor(raw);
    const from = typeof body.from === 'string' ? body.from : '';
    if (!Number.isFinite(raw) || steps < 0 || Number.isNaN(Date.parse(from))) {
      return json(400, { error: 'invalid steps' });
    }
    const { data, error } = await admin.rpc('ingest_steps', {
      p_token_hash: tokenHash,
      p_steps: steps,
      p_from: from,
    });
    if (error) return json(409, { error: 'rejected' });
    return json(200, { steps: data });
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
