// Open boss (시간의 군주): a boss with total hours and no exam date.
import { setup, newUser, asUser, check, done } from './harness.mjs';

const db = await setup();
const U = '55555555-5555-5555-5555-555555555555';
await newUser(db, U, { createdDaysAgo: 30 });
const g = (await asUser(db, U, `insert into public.goals (title) values ('영어') returning id`)).rows[0].id;
const dev = (await db.query(`insert into public.devices (user_id, platform, name) values ($1, 'web', 'p') returning id`, [U])).rows[0].id;
const today = (await db.query(`select app_private.local_day($1, now()) as d`, [U])).rows[0].d;
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const plus = (n) => iso(new Date(today.getTime() + n * 86400000));
const status = async () => (await asUser(db, U, 'select public.get_boss_status() as s')).rows[0].s.find((b) => b.goal_id === g);
const setPlan = async (deadline, hours) =>
  iso((await asUser(db, U, 'select public.set_boss_plan($1, $2::date, $3) as f', [g, deadline, hours])).rows[0].f);

async function expectError(name, deadline, hours, code) {
  try {
    await setPlan(deadline, hours);
    check(name, false, 'no error');
  } catch (e) {
    check(name, e.code === code, e.code + ' ' + e.message);
  }
}

// Study `minutes` on the goal, `daysAgo` game days back.
async function study(daysAgo, minutes) {
  await db.query(`insert into public.study_sessions (user_id, goal_id, device_id, started_at, last_heartbeat_at, ended_at, credited_seconds, status)
    values ($1, $2, $3, now() - make_interval(days => $4), now() - make_interval(days => $4), now() - make_interval(days => $4), $5, 'completed')`,
    [U, g, dev, daysAgo, minutes * 60]);
}
// Move the boss and its plans `n` days into the past (a plan still waiting is dropped).
async function backdate(n) {
  await db.query(`delete from public.boss_plans where goal_id = $1 and effective_from > $2::date`, [g, iso(today)]);
  await db.query(`update public.goal_bosses set started_on = started_on - $2::int where goal_id = $1`, [g, n]);
  await db.query(`update public.boss_plans set effective_from = effective_from - $2::int where goal_id = $1`, [g, n]);
}

// Summon without an exam date: applies today, no D-day, never enraged.
check('open boss summoned today', (await setPlan(null, 20)) === iso(today));
let b = await status();
check('no deadline, no days left', b.deadline === null && b.days_left === null, b);
check('open boss never enraged', b.enraged === false, b);
check('first boss of the goal is round 1', b.round === 1, b);

// Fewer hours -> tomorrow; more hours -> today.
check('fewer hours applies tomorrow', (await setPlan(null, 10)) === plus(1));
check('more hours applies today', (await setPlan(null, 25)) === iso(today));
b = await status();
check('pending open plan', b.total_minutes === 1500 && b.pending?.total_minutes === 600 && b.pending.deadline === null, b);

// Not filled: nothing happens, no fleeing however long it stands.
await backdate(40);
await study(3, 600);
await db.query('select app_private.settle_due_days()');
b = await status();
check('not filled: still standing, never flees', b.status === 'active', b);

// Adding an exam date is harder: applies today, and drops the waiting open plan.
await expectError('exam date added must be 7+ days out', plus(3), 25, '22023');
check('adding an exam date applies today', (await setPlan(plus(30), 25)) === iso(today));
b = await status();
check('now an exam boss with no open plan waiting', b.deadline === plus(30) && b.pending === null, b);
await expectError('exam date cannot be removed', null, 25, '22023');
const cleared = (await db.query('select app_private.exam_cleared($1, $2, $3::date) as c', [U, g, iso(today)])).rows[0].c;
check('exam boss before its date is not cleared', cleared === false);

// Back to an open plan for the rest (test setup only).
await db.query(`update public.boss_plans set deadline = null where goal_id = $1`, [g]);
check('open boss is never exam-cleared',
  (await db.query('select app_private.exam_cleared($1, $2, $3::date) as c', [U, g, iso(today)])).rows[0].c === false);

// Filled: falls in that day's settlement while the goal stays open.
await study(2, 1000); // 600 + 1000 = 1600 >= 1500
await db.query('select app_private.settle_due_days()');
b = await status();
check('filled: defeated in settlement', b.status === 'defeated', b);
check('open reward 150 + 5*25h = 275', b.reward_xp === 275, b.reward_xp);
const item = (await db.query(`select rarity from public.collectible_defs where id = $1`, [b.reward_collectible])).rows[0];
check('open reward collectible is rare+', item && ['rare', 'epic', 'legendary'].includes(item.rarity), item);
const goal = (await db.query(`select status from public.goals where id = $1`, [g])).rows[0];
check('goal stays active', goal.status === 'active', goal);
await db.query('select app_private.settle_due_days()');
let paid = (await db.query(`select coalesce(sum(xp_delta), 0)::int as xp from public.stat_events where user_id = $1 and reason = 'boss_defeated'`, [U])).rows[0].xp;
check('paid once', paid === 275, paid);

// The next boss on the same goal: the beaten one moves to the records.
check('next boss summoned today', (await setPlan(null, 40)) === iso(today));
b = await status();
check('next boss is round 2, fresh', b.round === 2 && b.status === 'active' && b.reward_xp === 0 && b.started_on === iso(today) && b.total_minutes === 2400, b);
check('old study does not hit the new boss', b.damage_minutes === 0, b);
const vic = (await db.query(`select total_minutes, reward_xp from public.boss_victories where goal_id = $1`, [g])).rows;
check('victory kept', vic.length === 1 && vic[0].total_minutes === 1500 && vic[0].reward_xp === 275, vic);
const m = (await db.query(`select app_private.achievement_metrics($1) as m`, [U])).rows[0].m;
check('earlier victories count for badges', m.bosses_defeated === 1, m);

// Client cannot write the records.
let threw = false;
try { await asUser(db, U, `delete from public.boss_victories`); } catch { threw = true; }
const left = (await db.query(`select count(*)::int as n from public.boss_victories`)).rows[0].n;
check('client cannot delete victories', threw || left === 1, left);

// A fled exam boss stays finished: no new boss on it.
const g2 = (await asUser(db, U, `insert into public.goals (title) values ('정처기') returning id`)).rows[0].id;
await asUser(db, U, 'select public.set_boss_plan($1, $2::date, 10)', [g2, plus(10)]);
await db.query(`update public.goal_bosses set fled_on = $2::date where goal_id = $1`, [g2, iso(today)]);
threw = false;
try { await asUser(db, U, 'select public.set_boss_plan($1, null, 10)', [g2]); } catch (e) { threw = e.code === '55000'; }
check('fled exam boss cannot be re-summoned', threw);

done();
