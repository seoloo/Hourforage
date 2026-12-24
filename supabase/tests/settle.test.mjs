// One settlement a day, however many goals (20261207150000_one_settlement_per_day.sql).
import { setCapFrom, setup, newUser, asUser, check, done } from './harness.mjs';

const db = await setup();

/** User with three 60-minute goals since the day before yesterday, and yesterday's minutes per goal. */
async function setupUser(id, minutes) {
  // fixed local clock times (noon), so keep the real day-end hour
  await newUser(db, id, { createdDaysAgo: 3, realResetHour: true });
  const dev = (await db.query(`insert into public.devices (user_id, platform, name) values ($1, 'web', 'p') returning id`, [id])).rows[0].id;
  const noon = (await db.query(`select ((app_private.local_day($1, now()) - 1)::timestamp + interval '12 hours') at time zone 'Asia/Seoul' as t`, [id])).rows[0].t;
  for (const [i, m] of minutes.entries()) {
    const g = (await asUser(db, id, `insert into public.goals (title) values ($1) returning id`, [`목표${i + 1}`])).rows[0].id;
    await db.query(`insert into public.daily_commitments (user_id, goal_id, effective_from, target_minutes)
      values ($1, $2, app_private.local_day($1, now()) - 1, 60)`, [id, g]);
    if (m > 0) {
      // sessions three hours apart, no distractions
      await db.query(`insert into public.study_sessions (user_id, goal_id, device_id, started_at, last_heartbeat_at, ended_at, credited_seconds, status)
        values ($1, $2, $3, $4::timestamptz + make_interval(hours => $5 * 3), $4::timestamptz + make_interval(hours => $5 * 3, mins => $6),
                $4::timestamptz + make_interval(hours => $5 * 3, mins => $6), $6 * 60, 'completed')`, [id, g, dev, noon, i, m]);
    }
  }
}
const events = async (u) =>
  (await db.query(`select reason, xp_delta, hp_delta, ref_id from public.stat_events where user_id = $1 and reason like 'day_%'`, [u])).rows;
const dayDetail = async (u) =>
  (await asUser(db, u, 'select public.get_stat_history(50) h')).rows[0].h.find((e) => e.reason.startsWith('day_'))?.detail;

// --- all three goals met: one reward on the 3-hour total
const W = '51515151-0000-0000-0000-000000000001';
await setupUser(W, [60, 95, 70]);
await db.query('select app_private.settle_due_days()');
const w = await events(W);
// 3h commitment 900, overtime 45 min = 1 block 50, combo 10 + 30 + 10
check('one day_success event for three goals', w.length === 1 && w[0].reason === 'day_success' && w[0].ref_id === null, w);
check('XP on the summed target: 900 + 50 + 50', w[0]?.xp_delta === 1000, w[0]);
check('HP regen once', w[0]?.hp_delta === 10, w[0]);
const rolls = (await db.query('select coalesce(sum(count), 0)::int n from public.user_collectibles where user_id = $1', [W])).rows[0].n;
check('one collectible roll', rolls === 1, rolls);
const rows = (await db.query('select success, xp_delta, hp_delta from public.day_settlements where user_id = $1', [W])).rows;
check('per-goal rows kept, no XP/HP of their own', rows.length === 3 && rows.every((r) => r.success && r.xp_delta === 0 && r.hp_delta === 0), rows);
const streak = (await db.query('select streak from public.character_state where user_id = $1', [W])).rows[0].streak;
check('streak +1 once', streak === 1, streak);
const wd = await dayDetail(W);
check('history shows the whole day', wd?.goal_count === 3 && wd.target_minutes === 180 && wd.studied_minutes === 225 && wd.failed_goals === 0, wd);

await db.query('select app_private.settle_due_days()');
check('settled only once', (await events(W)).length === 1);

// --- success heals 10% of max HP, rounded up (20261207210000_hp_regen_by_max_hp.sql)
const H = '51515151-0000-0000-0000-000000000009';
await setupUser(H, [60]);
await db.query('update public.character_state set level = 20, xp_total = 67128, max_hp = 195, hp = 100 where user_id = $1', [H]);
await db.query('select app_private.settle_due_days()');
const h = await events(H);
check('Lv.20 (195 HP) heals 20', h[0]?.reason === 'day_success' && h[0].hp_delta === 20, h);

// --- one goal over, the others short: a failure, charged once
const L = '51515151-0000-0000-0000-000000000002';
await setupUser(L, [180, 0, 45]);
await db.query('select app_private.settle_due_days()');
const l = await events(L);
// missing 0 + 60 + 15 = 75 minutes: 3 blocks; two of three 60-minute goals short
check('one day_fail event', l.length === 1 && l[0].reason === 'day_fail', l);
// partial XP: 3 hours = 6 blocks, 600 * 1.5 = 900 XP, one goal of three kept: 900 * 1/3 * 50% = 150
check('-(10 + 15 * 3) * 120/180 = -37, capped at 30% of max HP: -30, +150 XP partial', l[0]?.hp_delta === -30 && l[0].xp_delta === 150, l[0]);
check('no collectible on failure', (await db.query('select count(*)::int n from public.user_collectibles where user_id = $1', [L])).rows[0].n === 0);
const ld = await dayDetail(L);
check('history: two goals short, 75 minutes missing', ld?.failed_goals === 2 && ld.missing_minutes === 75, ld);
const lc = (await db.query('select combo_xp from public.day_settlements where user_id = $1', [L])).rows;
check('no combo stored on a failed day, not even for the goal that was met', lc.length === 3 && lc.every((r) => r.combo_xp === 0), lc);
// --- scaled failure damage (20261216120000): only the missed goals' share
const M = '51515151-0000-0000-0000-000000000003';
await setupUser(M, [60, 60, 0]);
const A = '51515151-0000-0000-0000-000000000004';
await setupUser(A, [0, 0, 0]);
await db.query('select app_private.settle_due_days()');
const m = await events(M);
check('one of three goals empty: -(10 + 15 * 2) * 60 / 180 = -13.3 -> -14', m[0]?.reason === 'day_fail' && m[0].hp_delta === -14, m);
check('two of three kept: 900 * 2/3 * 50% = +300 XP', m[0]?.xp_delta === 300, m);
const a = await events(A);
check('every goal empty: -(10 + 15 * 6) = -100 capped at 30, no XP', a[0]?.hp_delta === -30 && a[0].xp_delta === 0, a);
// --- days before the start date are charged in full
await setCapFrom(db, '2999-01-01');
const B = '51515151-0000-0000-0000-000000000005';
await setupUser(B, [0, 0, 0]);
await db.query('select app_private.settle_due_days()');
const b = await events(B);
// level 1 has 100 HP: the full -100 kills
check('before the cap starts: full damage', b[0]?.hp_delta === -100, b);
done();
