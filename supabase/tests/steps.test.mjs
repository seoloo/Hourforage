import { setup, newUser, asUser, check, done } from './harness.mjs';

const db = await setup();
const U = 'ffffffff-0000-0000-0000-00000000a501';
await newUser(db, U);
const H = 'a'.repeat(64);
const dev = (await db.query(
  `insert into public.devices (user_id, platform, name, ingest_token_hash) values ($1, 'web', 'shortcut', $2) returning id`,
  [U, H])).rows[0].id;
const one = async (sql, params) => (await db.query(sql, params)).rows[0];
const today = (await one('select app_private.local_day($1, now()) d', [U])).d;
const fails = async (fn) => { try { await fn(); return false; } catch { return true; } };

// a step goal: no exam date, one open at a time
const g = (await asUser(db, U, `insert into public.goals (title, kind) values ('걷기', 'steps') returning id`)).rows[0].id;
check('second open step goal refused',
  await fails(() => asUser(db, U, `insert into public.goals (title, kind) values ('러닝', 'steps')`)));
check('step goal cannot take an exam date',
  await fails(() => asUser(db, U, `update public.goals set target_date = current_date + 30 where id = $1`, [g])));
// 8,000 steps = 80 minute-equivalents
await asUser(db, U, 'select public.set_daily_commitment($1, 80)', [g]);

// window = start of the game day
const from = (await one('select public.ingest_step_window($1) w', [H])).w;
const start = (await one('select app_private.day_ends_at($1, $2::date - 1) s', [U, today])).s;
check('window is the game day start', from.getTime() === start.getTime(), { from, start });
check('unknown token refused', await fails(() => db.query('select public.ingest_step_window($1)', ['b'.repeat(64)])));

const report = (n, f = from) => one('select public.ingest_steps($1, $2, $3) s', [H, n, f]);
check('first report kept', (await report(5000)).s === 5000);
check('lower count keeps the highest', (await report(4000)).s === 5000);
check('stale window refused', await fails(() => report(9000, new Date(from.getTime() - 86400000))));
check('negative refused', await fails(() => report(-1)));
check('absurd count refused', await fails(() => report(150001)));
check('5,000 steps = 50 minutes',
  (await one('select app_private.studied_minutes_for($1, $2, $3::date) m', [U, g, today])).m === 50);

// a client cannot write reports or call the ingest functions
check('client cannot insert reports',
  await fails(() => asUser(db, U, `insert into public.step_reports (user_id, local_day, steps) values ($1, current_date, 99999)`, [U])));
check('client cannot call ingest_steps', await fails(() => asUser(db, U, 'select public.ingest_steps($1, 1, now())', [H])));
check('own reports readable',
  (await asUser(db, U, 'select steps from public.step_reports')).rows[0]?.steps === 5000);

// no session and no boss on a step goal
const web = (await asUser(db, U, `select public.register_device('web', 'pwa') id`)).rows[0].id;
check('no session on a step goal', await fails(() => asUser(db, U, 'select public.start_session($1, $2)', [g, web])));
check('no boss on a step goal',
  await fails(() => asUser(db, U, 'select public.set_boss_plan($1, null, 20)', [g])));

// settlement: short of 8,000 fails, reaching it succeeds
check('quota open while short',
  (await one('select app_private.quota_open($1, $2::date) q', [U, today])).q === true);
await report(8043);
check('quota closed at 8,043 steps',
  (await one('select app_private.quota_open($1, $2::date) q', [U, today])).q === false);
const ok = (await one('select app_private.settle_user_day($1, $2::date) ok', [U, today])).ok;
const row = await one('select target_minutes, studied_minutes, success from public.day_settlements where goal_id = $1', [g]);
check('settled as success', ok === true && row.success && row.target_minutes === 80 && row.studied_minutes === 80, row);
done();
