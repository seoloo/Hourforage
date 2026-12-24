import { setup, newUser, asUser, check, done } from './harness.mjs';

const db = await setup();
const U = 'ffffffff-0000-0000-0000-00000000e501';
await newUser(db, U);
const H = 'a'.repeat(64);
await db.query(`insert into public.devices (user_id, platform, name, ingest_token_hash) values ($1, 'web', 'shortcut', $2)`, [U, H]);
const one = async (sql, params) => (await db.query(sql, params)).rows[0];
const today = (await one('select app_private.local_day($1, now())::text d', [U])).d;
const fails = async (fn) => { try { await fn(); return false; } catch { return true; } };
const studied = async (g, day = today) =>
  (await one('select app_private.studied_minutes_for($1, $2, $3::date) m', [U, g, day])).m;
const target = async (g, day) => (await one('select app_private.target_minutes_for($1, $2::date) t', [g, day])).t;

// ---- daily: steps or home workout ----------------------------------------
const walk = (await asUser(db, U, `insert into public.goals (title, kind) values ('걷기·홈트', 'steps') returning id`)).rows[0].id;
check('second open step goal refused',
  await fails(() => asUser(db, U, `insert into public.goals (title, kind) values ('걷기2', 'steps')`)));
check('step goal cannot take an exam date',
  await fails(() => asUser(db, U, `update public.goals set target_date = current_date + 30 where id = $1`, [walk])));
check('plain commitment refused on a step goal',
  await fails(() => asUser(db, U, 'select public.set_daily_commitment($1, 80)', [walk])));
// 8,000 steps or home workout 30 minutes
const from1 = (await asUser(db, U, 'select public.set_step_commitment($1, 80, 30)::text d', [walk])).rows[0].d;
check('first step promise counts today', from1 === today, from1);

const win = (await one('select public.ingest_exercise_window($1) w', [H])).w;
const start = (await one('select app_private.day_ends_at($1, $2::date - 1) s', [U, today])).s;
check('window: day start', Date.parse(win.from) === start.getTime(), { win, start });
check('unknown token refused', await fails(() => db.query('select public.ingest_exercise_window($1)', ['b'.repeat(64)])));

const report = (steps, f = win.from, run = null, wf = win.week_from) =>
  one('select public.ingest_exercise($1, $2, $3, $4, $5) r', [H, steps, f, run, wf]);
check('steps kept', (await report(4000)).r.steps === 4000);
check('lower count keeps the highest', (await report(3000)).r.steps === 4000);
check('stale day window refused', await fails(() => report(9000, new Date(Date.parse(win.from) - 86400000).toISOString())));
check('absurd steps refused', await fails(() => report(150001)));
check('nothing to report refused', await fails(() => report(null)));
check('4,000 steps = 40 of 80', (await studied(walk)) === 40);

// home workout session on the step goal: 15 of 30 minutes fills the other half
const pwa = (await asUser(db, U, `select public.register_device('web', 'pwa') id`)).rows[0].id;
const sid = (await asUser(db, U, 'select public.start_session($1, $2) id', [walk, pwa])).rows[0].id;
await db.query(`update public.study_sessions set status = 'completed', ended_at = now(), credited_seconds = 900 where id = $1`, [sid]);
check('4,000 steps + 15 min workout = 80 of 80', (await studied(walk)) === 80, await studied(walk));
const st0 = (await asUser(db, U, 'select public.get_today_status() s')).rows[0].s;
const w = st0.goals.find((g) => g.goal_id === walk);
check('today status: step goal with kind and alternative', w?.kind === 'steps' && w?.alt_minutes === 30, st0.goals);
check('quota closed', (await one('select app_private.quota_open($1, $2::date) q', [U, today])).q === false);

// a step goal without the alternative takes no session
await asUser(db, U, 'select public.set_step_commitment($1, 80, null)', [walk]); // from tomorrow
check('alternative still on today', (await one('select app_private.alt_minutes_for($1, $2::date) a', [walk, today])).a === 30);

check('client cannot write reports',
  await fails(() => asUser(db, U, `insert into public.step_reports (user_id, local_day, steps) values ($1, current_date, 99999)`, [U])));
check('client cannot call ingest_exercise', await fails(() => asUser(db, U, 'select public.ingest_exercise($1, 1, now(), null, null)', [H])));
check('no boss on a step goal', await fails(() => asUser(db, U, 'select public.set_boss_plan($1, null, 20)', [walk])));

// ---- weekly running --------------------------------------------------------
const run = (await asUser(db, U, `insert into public.goals (title, kind) values ('러닝', 'run') returning id`)).rows[0].id;
check('no session on a running goal', await fails(() => asUser(db, U, 'select public.start_session($1, $2)', [run, pwa])));
const runFrom = (await asUser(db, U, 'select public.set_run_commitment($1, 100)::text d', [run])).rows[0].d; // 10 km
const monday = (await one('select app_private.week_start($1::date)::text d', [today])).d;
const nextMonday = (await one(`select (app_private.week_start($1::date) + 7)::text d`, [today])).d;
check('weekly distance starts next Monday', runFrom === nextMonday, { runFrom, nextMonday });

// a running goal rests whole weeks only, from next Monday
const sunday = (n) => one(`select (app_private.week_start($1::date) + $2::int * 7 + 6)::text d`, [today, n]).then((r) => r.d);
const pauseRun = (last) => asUser(db, U, 'select public.pause_goal($1, $2)::text d', [run, last]);
check('a last day inside a week is refused', await fails(async () => pauseRun((await one(`select ($1::date + 8)::text d`, [monday])).d)));
check('this week cannot be rested', await fails(async () => pauseRun(await sunday(0))));
check('a pause starts next Monday', (await pauseRun(await sunday(1))).rows[0].d === nextMonday);
check('next Sunday rests', (await one('select app_private.target_minutes_for($1, $2::date) t', [run, await sunday(1)])).t === null);
await asUser(db, U, 'select public.resume_goal($1)', [run]);
check('a pause not started is cancelled', (await one('select count(*)::int n from public.goal_pauses where goal_id = $1', [run])).n === 0);

// running reports: today's calendar-day distance, highest kept, summed over the week
const cal = (await one(`select (now() at time zone 'Asia/Seoul')::date::text d`)).d;
check('run day kept', (await report(null, null, 4200, null)).r.run_meters_week === 4200);
check('lower run report keeps the highest', (await report(null, null, 1000, null)).r.run_meters_week === 4200);
check('absurd distance refused', await fails(() => report(null, null, 300001, null)));
check('stored by calendar date',
  (await one('select on_date::text d from public.run_day_reports where user_id = $1', [U])).d === cal);
await db.query(`delete from public.run_day_reports where user_id = $1`, [U]);
const wk = (await one('select app_private.week_start($1::date)::text d', [today])).d;
await db.query(`insert into public.run_day_reports (user_id, on_date, meters) values ($1, $2::date, 3000), ($1, $2::date + 2, 1200), ($1, $2::date - 1, 9000)`, [U, wk]);
check('3 + 1.2 km this week = 42 minutes (last week not counted)', (await studied(run)) === 42, await studied(run));

// settled on Sunday only (a past week with its own promise)
const pastMon = (await one(`select (app_private.week_start($1::date) - 14)::text d`, [today])).d;
const pastSat = (await one(`select ($1::date + 5)::text d`, [pastMon])).d;
const pastSun = (await one(`select ($1::date + 6)::text d`, [pastMon])).d;
await db.query(`insert into public.daily_commitments (user_id, goal_id, effective_from, target_minutes) values ($1, $2, $3, 100)`, [U, run, pastMon]);
check('nothing owed on Saturday', (await target(run, pastSat)) === null);
check('weekly distance owed on Sunday', (await target(run, pastSun)) === 100);
await db.query(`insert into public.run_day_reports (user_id, on_date, meters) values ($1, $2::date, 5000), ($1, $2::date + 6, 2500)`, [U, pastMon]);
await db.query(`delete from public.daily_commitments where goal_id = $1 and effective_from > $2::date`, [walk, pastSun]);
await db.query(`update public.daily_commitments set effective_from = $2::date where goal_id = $1`, [walk, pastMon]);
const ok = (await one('select app_private.settle_user_day($1, $2::date) ok', [U, pastSun])).ok;
const row = await one('select target_minutes, studied_minutes, success from public.day_settlements where goal_id = $1', [run]);
check('7.5 of 10 km: Sunday fails', ok === false && row.success === false && row.studied_minutes === 75, { ok, row });
check('Saturday did not settle the run',
  (await one('select app_private.settle_user_day($1, $2::date) ok', [U, pastSat])) &&
  !(await db.query('select 1 from public.day_settlements where goal_id = $1 and local_day = $2', [run, pastSat])).rows.length);

// closing a running goal takes effect on the next Monday
const closedFrom = (await asUser(db, U, `select public.close_goal($1, 'archived')::text d`, [run])).rows[0].d;
const stored = (await one('select closed_from::text d, extract(isodow from closed_from)::int w from public.goals where id = $1', [run]));
check('running goal closes on a Monday', stored.w === 1 && stored.d > today && stored.d <= nextMonday, { closedFrom, stored, monday });
const st = (await asUser(db, U, 'select public.get_today_status() s')).rows[0].s;
check('today status: this week\'s run', st.runs.length === 1 && st.runs[0].done_minutes === 42 && st.runs[0].week_target_minutes === 100, st.runs);
done();
