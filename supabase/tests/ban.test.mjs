import { setup, newUser, asUser, check, done } from './harness.mjs';

const db = await setup();
const U = 'ffffffff-0000-0000-0000-000000000b01';
await newUser(db, U);
const state = async () => (await asUser(db, U, 'select public.get_blocking_state() s')).rows[0].s;
const today = (await db.query('select app_private.local_day($1, now()) d', [U])).rows[0].d;

let s = await state();
check('no settlement: nothing banned', JSON.stringify(s.banned_keys) === '[]', s);

const g = (await asUser(db, U, `insert into public.goals (title) values ('리눅스') returning id`)).rows[0].id;
const g2 = (await asUser(db, U, `insert into public.goals (title) values ('영어') returning id`)).rows[0].id;
const settle = (goal, day, ok) => db.query(
  `insert into public.day_settlements (goal_id, local_day, user_id, target_minutes, studied_minutes, success, xp_delta, hp_delta)
   values ($1, $2::date, $3, 60, $4, $5, 0, 0)`, [goal, day, U, ok ? 60 : 10, ok]);

await settle(g, new Date(today.getTime() - 86400000), true);
s = await state();
check('yesterday kept: nothing banned', JSON.stringify(s.banned_keys) === '[]', s);

await settle(g2, new Date(today.getTime() - 86400000), false);
s = await state();
check('one goal missed yesterday: youtube banned', JSON.stringify(s.banned_keys) === '["web:youtube"]', s);
check('study videos not banned', !s.banned_keys.includes('web:youtube-study'), s);
check('ban does not turn on block', s.block === false, s);

await settle(g, new Date(today.getTime() - 2 * 86400000), false);
await db.query('delete from public.day_settlements where user_id = $1 and local_day = $2::date', [U, new Date(today.getTime() - 86400000)]);
s = await state();
check('only yesterday counts', JSON.stringify(s.banned_keys) === '[]', s);

let denied = false;
try {
  await asUser(db, U, `select app_private.banned_keys_on($1, current_date)`, [U]);
} catch {
  denied = true;
}
check('internal function not callable by client', denied);
done();
