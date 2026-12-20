import { setup, newUser, asUser, check, done } from './harness.mjs';

const db = await setup();
const U = 'ffffffff-0000-0000-0000-000000000d01';
await newUser(db, U);
const one = async (sql, args = []) => (await db.query(sql, args)).rows[0];
const today = (await one('select app_private.local_day($1, now())::text d', [U])).d;
const dev = (await one(
  `insert into public.devices (user_id, platform, name, ingest_token_hash) values ($1, 'web', 'phone', 'h-d01') returning id`, [U])).id;
const open = (key) => one('select public.ingest_device_event($1, $2) n', ['h-d01', key]);
const hp = async () => (await one('select hp from public.character_state where user_id = $1', [U])).hp;
const status = async () => (await asUser(db, U, 'select public.get_delivery_status() s')).rows[0].s;
const banned = async () => (await asUser(db, U, 'select public.get_blocking_state() s')).rows[0].s.banned_keys;

check('not quitting: no status', (await status()) === null);
check('not quitting: opening costs nothing', (await open('ios:baemin')).n === 0);
check('not quitting: sites not banned', !(await banned()).includes('web:baemin'));

const from = (await asUser(db, U, 'select public.start_delivery_quit()::text d')).rows[0].d;
check('quit starts today', from === today, from);
check('start again keeps the date', (await asUser(db, U, 'select public.start_delivery_quit()::text d')).rows[0].d === today);
check('quitting: delivery sites banned on PC', (await banned()).includes('web:coupangeats'));
let s = await status();
check('status: 0 clean days, no opening', s.clean_days === 0 && s.open_count === 0 && s.last_open === null, s);

const before = await hp();
check('opening costs 30 HP', (await open('ios:coupangeats')).n === 30);
check('HP went down by 30', (await hp()) === before - 30);
check('reopening within 30s is not charged twice', (await open('ios:coupangeats')).n === 0);
check('stat event recorded',
  (await one(`select count(*)::int n from public.stat_events where user_id = $1 and reason = 'delivery_open'`, [U])).n === 1);
s = await status();
check('status counts the opening', s.open_count === 1 && s.last_open === today, s);

// settlement: no XP for a day with an opening, XP for a clean day
await db.query(`update public.profiles set delivery_quit_from = $2::date - 3 where id = $1`, [U, today]);
const settle = (d) => db.query('select app_private.settle_delivery_day($1, $2::date)', [U, d]);
await settle(today);
check('day with an opening pays nothing',
  (await one(`select count(*)::int n from public.stat_events where user_id = $1 and reason = 'delivery_free_day'`, [U])).n === 0);
const y = (await one('select ($1::date - 1)::text d', [today])).d;
await settle(y);
await settle(y);
const r = await one(`select count(*)::int n, sum(xp_delta)::int xp from public.stat_events where user_id = $1 and reason = 'delivery_free_day'`, [U]);
check('clean day pays 20 XP once', r.n === 1 && r.xp === 20, r);
await settle((await one('select ($1::date - 5)::text d', [today])).d);
check('day before quitting pays nothing',
  (await one(`select count(*)::int n from public.stat_events where user_id = $1 and reason = 'delivery_free_day'`, [U])).n === 1);

// clean streak counts from the day after the last opening
await db.query(`update public.activity_events set started_at = started_at - interval '2 days', ended_at = ended_at - interval '2 days'
                 where user_id = $1 and app_key = 'ios:coupangeats'`, [U]);
s = await status();
check('clean days = 1 after an opening two days ago', s.clean_days === 1, s);

let denied = false;
try { await asUser(db, U, `select app_private.settle_delivery_day($1, current_date)`, [U]); } catch { denied = true; }
check('internal function not callable by client', denied);
done();
