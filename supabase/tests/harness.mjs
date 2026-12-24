// Applies the repo's migrations to an in-memory PGlite with Supabase stubs.
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Migrations live next to this folder: supabase/migrations. */
export const MIG = fileURLToPath(new URL('../migrations/', import.meta.url));

const STUBS = `
create role anon; create role authenticated; create role service_role;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as
  $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
`;

/** Need pg_cron / pg_net / Vault, which PGlite does not have. */
const ALWAYS_SKIP = ['maintenance_cron', 'push_reminder_cron'];

/** `skip`: extra migration name fragments to leave out (a test may apply them itself). */
export async function setup({ skip = [] } = {}) {
  const db = new PGlite();
  await db.exec(STUBS);
  for (const f of readdirSync(MIG).sort()) {
    if ([...ALWAYS_SKIP, ...skip].some((s) => f.includes(s))) continue;
    try {
      await db.exec(readFileSync(join(MIG, f), 'utf8'));
    } catch (e) {
      throw new Error(`migration ${f} failed: ${e.message}`);
    }
  }
  // The damage cap starts on a fixed date; tests settle days relative to now, so it is always on here.
  const cap = await db.query(`select to_regprocedure('app_private.fail_damage_cap_from()') is not null as has`);
  if (cap.rows[0].has) await setCapFrom(db, '2000-01-01');
  return db;
}

/** Moves the first game day the failed-day damage cap applies to. */
export async function setCapFrom(db, day) {
  await db.exec(`create or replace function app_private.fail_damage_cap_from() returns date
    language sql immutable set search_path = '' as $f$ select date '${day}' $f$`);
}

/**
 * `realResetHour`: keep the default day-end hour. Otherwise the user's day ends
 * 12 hours away from now, so data like "50 minutes ago" lands on today whatever
 * time the tests run (right after the real day end it would be yesterday).
 */
export async function newUser(db, id, { createdDaysAgo = 30, realResetHour = false } = {}) {
  await db.query('insert into auth.users (id) values ($1)', [id]);
  await db.query(`update public.profiles set created_at = now() - make_interval(days => $2) where id = $1`, [
    id,
    createdDaysAgo,
  ]);
  if (!realResetHour) {
    await db.query(
      `update public.profiles
          set day_reset_hour = (extract(hour from now() at time zone timezone)::int + 12) % 24
        where id = $1`,
      [id],
    );
  }
}

/** Runs fn as an authenticated client (role + JWT sub). */
export async function asUser(db, id, sql, params = []) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${id}', false);`);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

/** Like asUser, with the JWT's auth session (claim session_id): one per signed-in app. */
export async function asSession(db, id, sessionId, sql, params = []) {
  const claims = JSON.stringify({ sub: id, session_id: sessionId });
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${id}', false);
                 select set_config('request.jwt.claims', '${claims}', false);`);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);
                   select set_config('request.jwt.claims', '', false);`);
  }
}

let failures = 0;
export function check(name, cond, detail) {
  if (cond) console.log(`  ok   ${name}`);
  else {
    failures += 1;
    console.log(`  FAIL ${name}`, detail ?? '');
  }
}
export function done() {
  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
}
