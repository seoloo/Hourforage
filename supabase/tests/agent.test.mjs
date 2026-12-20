import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MIG, setup, newUser, asUser, check, done } from './harness.mjs';

const FIX = join(MIG, '20261130120000_agent_presence_fix.sql');
// digital_detox redefines run_maintenance on top of the fix, so it is left out too,
// with the migrations that build on it (agent_session_binding needs its detox table,
// reading_mode redefines record_activity with it, youtube_ban redefines get_blocking_state with it).
const db = await setup({
  skip: ['agent_presence_fix', 'digital_detox', 'round_distraction_minutes', 'refund_detox_minimized_window', 'agent_session_binding', 'reading_mode',
         'youtube_ban_after_failed_day', 'delivery_quit', 'abilities_and_weight'],
});

const hp = async (u) => (await db.query('select hp from public.character_state where user_id = $1', [u])).rows[0].hp;
const ev = async (u, r) =>
  (await db.query('select count(*)::int n, coalesce(sum(hp_delta),0)::int s from public.stat_events where user_id = $1 and reason = $2', [u, r])).rows[0];

async function userWithGoal(id) {
  await newUser(db, id);
  const g = (await asUser(db, id, `insert into public.goals (title) values ('리눅스') returning id`)).rows[0].id;
  const phone = (await db.query(`insert into public.devices (user_id, platform, name) values ($1, 'web', 'phone') returning id`, [id])).rows[0].id;
  return { g, phone };
}
async function pc(u, lastSeen, offline = false) {
  await db.query(
    `insert into public.devices (user_id, platform, name, created_at, last_seen_at, went_offline_at)
     values ($1, 'windows', 'pc', now() - interval '2 days', ${lastSeen}, ${offline ? 'now()' : 'null'})`,
    [u],
  );
}
async function session(u, g, dev) {
  await db.query(
    `insert into public.study_sessions (user_id, goal_id, device_id, started_at, last_heartbeat_at)
     values ($1, $2, $3, now() - interval '10 minutes', now())`,
    [u, g, dev],
  );
}

// --- old rule: phone session, two PCs that were off since yesterday -> -40
const A = 'aaaaaaaa-0000-0000-0000-000000000001';
{
  const { g, phone } = await userWithGoal(A);
  await pc(A, `now() - interval '14 hours'`);
  await pc(A, `now() - interval '15 hours'`);
  await session(A, g, phone);
  await db.query('select app_private.run_maintenance()');
  check('old rule charged -40', (await hp(A)) === 60, await hp(A));
}

// --- apply the fix: refund
await db.exec(readFileSync(FIX, 'utf8'));
check('refund restores HP to 100', (await hp(A)) === 100, await hp(A));
const corr = await ev(A, 'correction');
check('one correction event of +40', corr.n === 1 && corr.s === 40, corr);
await db.query('select app_private.run_maintenance()');
check('no new penalty for PCs that were off', (await hp(A)) === 100, await hp(A));

// --- new rule: two PCs alive at session start, both vanished -> one -20
const B = 'bbbbbbbb-0000-0000-0000-000000000002';
{
  const { g, phone } = await userWithGoal(B);
  await pc(B, `now() - interval '7 minutes'`);
  await pc(B, `now() - interval '6 minutes'`);
  await session(B, g, phone);
  await db.query('select app_private.run_maintenance()');
  await db.query('select app_private.run_maintenance()');
  const e = await ev(B, 'agent_missing');
  check('agent killed mid-session: charged once (-20)', e.n === 1 && e.s === -20 && (await hp(B)) === 80, e);
}

// --- new rule: PC alive and still pinging -> nothing; graceful shutdown -> nothing
const C = 'cccccccc-0000-0000-0000-000000000003';
{
  const { g, phone } = await userWithGoal(C);
  await pc(C, `now() - interval '30 seconds'`);
  await pc(C, `now() - interval '7 minutes'`, true);
  await session(C, g, phone);
  await db.query('select app_private.run_maintenance()');
  check('alive or gracefully shut down: no penalty', (await hp(C)) === 100, await hp(C));
}

// --- refund keeps a deserved penalty: re-run the refund block logic on B is not
//     possible (one-time), so check B was untouched by the migration-time refund.
check('correction only for A', (await ev(B, 'correction')).n === 0 && (await ev(C, 'correction')).n === 0);
done();
