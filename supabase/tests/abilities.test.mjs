import { setup, newUser, asUser, check, done } from './harness.mjs';

const db = await setup();
const U = 'ffffffff-0000-0000-0000-000000000a01';
await newUser(db, U);
const one = async (sql, args = []) => (await db.query(sql, args)).rows[0];
const today = (await one('select app_private.local_day($1, now())::text d', [U])).d;
const day = async (n) => (await one('select ($1::date + $2::int)::text d', [today, n])).d;
const ab = async (stat) => one('select level, progress from public.abilities where user_id = $1 and stat = $2', [U, stat]);
const pts = async (d, stat, source) =>
  (await one('select points from public.ability_points where user_id = $1 and local_day = $2::date and stat = $3 and source = $4',
    [U, d, stat, source]))?.points ?? null;
const settle = (d) => db.query('select app_private.settle_abilities($1, $2::date)', [U, d]);

const dev = (await one(`insert into public.devices (user_id, platform, name) values ($1, 'windows', 'pc') returning id`, [U])).id;
const goal = (await asUser(db, U, `insert into public.goals (title) values ('리눅스') returning id`)).rows[0].id;

// 지력: 2 hours of study on D-10
const d10 = await day(-10);
await db.query(
  `insert into public.study_sessions (user_id, goal_id, device_id, started_at, ended_at, credited_seconds, status)
   values ($1, $2, $3, app_private.day_ends_at($1, $4::date - 1) + interval '1 hour',
           app_private.day_ends_at($1, $4::date - 1) + interval '3 hours', 7200, 'completed')`, [U, goal, dev, d10]);
await settle(d10);
check('2 hours of study = 10 지력', (await pts(d10, 'int', 'study')) === 10);
check('clean 2h session = 2 통솔', (await pts(d10, 'lead', 'clean_sessions')) === 2);
await settle(d10);
check('a day is settled once', (await ab('int')).progress === 10, await ab('int'));

// level up and never lose a level
await db.query(`select app_private.add_ability_points($1, $2::date, 'int', 'test_a', 245)`, [U, d10]);
let a = await ab('int');
check('255 points = Lv 2 and 55/100', a.level === 2 && a.progress === 55, a);
await db.query(`select app_private.add_ability_points($1, $2::date, 'int', 'test_b', -80)`, [U, d10]);
a = await ab('int');
check('losing points stops at 0, level kept', a.level === 2 && a.progress === 0, a);

// a successful day: 통솔 +5, 매력 +15, 7-day streak +10
const d9 = await day(-9);
await db.query(
  `insert into public.day_settlements (goal_id, local_day, user_id, target_minutes, studied_minutes, success, xp_delta, hp_delta)
   values ($1, $2::date, $3, 60, 60, true, 0, 0)`, [goal, d9, U]);
await db.query(`update public.character_state set streak = 7 where user_id = $1`, [U]);
await db.query(`insert into public.stat_events (user_id, xp_delta, hp_delta, reason, local_day) values ($1, 400, 0, 'day_success', $2::date)`, [U, d9]);
await settle(d9);
check('day kept: 통솔 +5', (await pts(d9, 'lead', 'day')) === 5);
check('7 days in a row: 통솔 +10', (await pts(d9, 'lead', 'streak_week')) === 10);
check('every goal kept: 매력 +15', (await pts(d9, 'cha', 'perfect_day')) === 15);
const bonus = await one(`select xp_delta from public.stat_events where user_id = $1 and reason = 'ability_bonus' and local_day = $2::date`, [U, d9]);
check('지력 Lv 2: +2% of the day XP', bonus?.xp_delta === 8, bonus);

// decay: nothing gained for more than 3 days
for (const n of [-8, -7, -6, -5]) await settle(await day(n));
check('no decay within 3 days of a gain', (await pts(await day(-7), 'int', 'decay')) === null);
check('decay after 3 days without gain', (await pts(await day(-6), 'int', 'decay')) === -5);

// 통솔 max HP bonus
const hp0 = (await one('select max_hp from public.character_state where user_id = $1', [U])).max_hp;
await db.query(`select app_private.add_ability_points($1, $2::date, 'lead', 'test_c', 200)`, [U, d10]);
const hp1 = (await one('select max_hp from public.character_state where user_id = $1', [U])).max_hp;
check('통솔 +2 levels = max HP +10', hp1 === hp0 + 10, { hp0, hp1 });

// 무력 boss damage bonus
await db.query(`select app_private.add_ability_points($1, $2::date, 'str', 'test_d', 500)`, [U, d10]);
const dmg = (await one('select app_private.boss_damage_minutes($1, $2, $3::date, $3::date) m', [U, goal, d10])).m;
check('무력 Lv 5: boss damage +10%', dmg === 132, dmg);

// weight and BMI (174 cm)
await db.query(`update public.profiles set height_cm = 174 where id = $1`, [U]);
check('weight logged', (await asUser(db, U, 'select public.log_weight(80.04)::text d')).rows[0].d === today);
let bad = false;
try { await asUser(db, U, 'select public.log_weight(5)'); } catch { bad = true; }
check('absurd weight refused', bad);
const body = (await asUser(db, U, 'select public.get_body(30) b')).rows[0].b;
check('get_body returns height and weights', Number(body.height_cm) === 174 && body.weights.length === 1 && Number(body.weights[0].kg) === 80, body);

const d4 = await day(-4);
await db.query(`insert into public.body_weights (user_id, local_day, kg) values ($1, $2::date, 65)`, [U, d4]);
await settle(d4);
check('weight logged: 매력 +3', (await pts(d4, 'cha', 'weight')) === 3);
check('normal BMI: 매력 +5', (await pts(d4, 'cha', 'bmi')) === 5);

const d3 = await day(-3);
await db.query(`delete from public.body_weights where user_id = $1`, [U]);
await db.query(`insert into public.body_weights (user_id, local_day, kg)
                select $1, $2::date - g, case when g >= 7 then 82 else 80 end from generate_series(0, 13) g`, [U, d3]);
await settle(d3);
check('over the range but getting lighter: 매력 +5', (await pts(d3, 'cha', 'bmi')) === 5);
const d2 = await day(-2);
await db.query(`update public.body_weights set kg = 84 where user_id = $1 and local_day > $2::date - 7`, [U, d2]);
await db.query(`insert into public.body_weights (user_id, local_day, kg) values ($1, $2::date, 84)`, [U, d2]);
await settle(d2);
check('over the range and getting heavier: 매력 -5', (await pts(d2, 'cha', 'bmi')) === -5);

const list = (await asUser(db, U, 'select public.get_abilities() a')).rows[0].a;
check('five abilities in order', list.map((x) => x.stat).join() === 'int,str,lead,pol,cha', list);

let denied = false;
try { await asUser(db, U, `select app_private.settle_abilities($1, current_date)`, [U]); } catch { denied = true; }
check('internal function not callable by client', denied);
denied = false;
try { await asUser(db, U, `insert into public.body_weights (user_id, local_day, kg) values ($1, current_date, 70)`, [U]); } catch { denied = true; }
check('client cannot write weights directly', denied);
done();
