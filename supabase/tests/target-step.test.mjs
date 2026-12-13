// Daily targets in 10-minute steps; success XP counts fractional 30-minute blocks.
import { setup, newUser, asUser, check, done } from './harness.mjs';

const db = await setup();
const U = '10101010-1010-1010-1010-101010101010';
await newUser(db, U, { createdDaysAgo: 3, realResetHour: true });
const goal = async (title) => (await asUser(db, U, `insert into public.goals (title) values ($1) returning id`, [title])).rows[0].id;
const rejects = async (sql, params) => {
  try {
    await asUser(db, U, sql, params);
    return false;
  } catch {
    return true;
  }
};

// the promise itself: any 10-minute step from 10 to 720
const a = await goal('A');
check('20 minutes accepted', !(await rejects('select public.set_daily_commitment($1, 20)', [a])));
check('25 minutes rejected', await rejects('select public.set_daily_commitment($1, 25)', [a]));
check('0 minutes rejected', await rejects('select public.set_daily_commitment($1, 0)', [a]));
check('730 minutes rejected', await rejects('select public.set_daily_commitment($1, 730)', [a]));
check('720 minutes accepted', !(await rejects('select public.set_daily_commitment($1, 720)', [a])));

// settle yesterday: a 40-minute promise kept pays 4/3 blocks = round(100 * 4/3 * (1 + 0.1/3)) = 138
const b = await goal('B');
const dev = (await db.query(`insert into public.devices (user_id, platform, name) values ($1, 'web', 'p') returning id`, [U])).rows[0].id;
const yesterday = async (minutes, g) => {
  await db.query(`insert into public.daily_commitments (user_id, goal_id, effective_from, target_minutes)
    values ($1, $2, app_private.local_day($1, now()) - 1, $3)`, [U, g, minutes]);
};
await db.query('delete from public.daily_commitments where goal_id = $1', [a]);
await yesterday(40, b);
const start = (await db.query(`select ((app_private.local_day($1, now()) - 1)::timestamp + interval '10 hours') at time zone 'Asia/Seoul' as t`, [U])).rows[0].t;
await db.query(`insert into public.study_sessions (user_id, goal_id, device_id, started_at, last_heartbeat_at, ended_at, credited_seconds, status)
  values ($1, $2, $3, $4, $4::timestamptz + interval '40 minutes', $4::timestamptz + interval '40 minutes', 2400, 'completed')`, [U, b, dev, start]);
await db.query('select app_private.settle_due_days()');
const ev = (await db.query(`select reason, xp_delta, hp_delta from public.stat_events where user_id = $1 and reason like 'day_%'`, [U])).rows;
const combo = (await db.query(`select coalesce(sum(combo_xp), 0)::int as c from public.day_settlements where user_id = $1`, [U])).rows[0].c;
check('40-minute promise kept: 138 XP', ev.length === 1 && ev[0].reason === 'day_success' && ev[0].xp_delta === 138 + combo, { ev, combo });

// a missed 20-minute promise costs the base damage plus one missed block: -25
const V = '20202020-2020-2020-2020-202020202020';
await newUser(db, V, { createdDaysAgo: 3, realResetHour: true });
const c = (await asUser(db, V, `insert into public.goals (title) values ('C') returning id`)).rows[0].id;
await db.query(`insert into public.daily_commitments (user_id, goal_id, effective_from, target_minutes)
  values ($1, $2, app_private.local_day($1, now()) - 1, 20)`, [V, c]);
await db.query('select app_private.settle_due_days()');
const fail = (await db.query(`select reason, hp_delta from public.stat_events where user_id = $1 and reason like 'day_%'`, [V])).rows;
check('20-minute promise missed: -25 HP', fail.length === 1 && fail[0].reason === 'day_fail' && fail[0].hp_delta === -25, fail);
done();
