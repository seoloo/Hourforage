// Hero roster: own level/XP/HP per hero, switches from the next game day (20261207200000_hero_roster.sql).
import { setup, newUser, asUser, check, done } from './harness.mjs';

const db = await setup();
const U = '7e7e7e7e-0000-0000-0000-000000000001';
const O = '7e7e7e7e-0000-0000-0000-000000000002';
await newUser(db, U, { createdDaysAgo: 1 });
await newUser(db, O);
const q1 = async (sql, p = []) => Object.values((await db.query(sql, p)).rows[0])[0];
const call = async (u, sql, p = []) => Object.values((await asUser(db, u, sql, p)).rows[0])[0];
const tryCall = (u, sql, p = []) => asUser(db, u, sql, p).then(() => null, (e) => e.code);
const live = async () =>
  (await db.query('select hero_id, level, xp_total::int xp, hp, max_hp, next_hero_id from public.character_state where user_id = $1', [U])).rows[0];
const row = async (hero) =>
  (await db.query('select level, xp_total::int xp, hp, max_hp from public.heroes where user_id = $1 and hero_id = $2', [U, hero])).rows[0];

const today = await q1('select app_private.local_day($1, now())::text', [U]);
const tomorrow = await q1('select ($1::date + 1)::text', [today]);

// the player already has some progress: Lv.6, hurt
const xp6 = await q1('select sum(floor(100 * power(l, 1.5)))::int from generate_series(1, 5) l');
await db.query('update public.character_state set level = 6, xp_total = $2, max_hp = 125, hp = 90 where user_id = $1', [U, xp6 + 40]);

// --- before the first pick
check('nothing to unlock before the first pick', (await tryCall(U, `select public.unlock_hero('cat_thief')`)) === '55000');
check('unknown hero refused', (await tryCall(U, `select public.choose_hero('dragon')`)) === '22023');

// --- first pick names the current progress, at once
const first = await call(U, `select public.choose_hero('ink_mage')::text`);
let c = await live();
check('first pick applies today', first === today, first);
check('first pick keeps level, XP and HP', c.hero_id === 'ink_mage' && c.level === 6 && c.hp === 90 && c.xp === xp6 + 40, c);

// --- unlocking: total level 6 opens a second hero (at 5), not a third (at 10)
check('a locked hero cannot be picked', (await tryCall(U, `select public.choose_hero('cat_thief')`)) === '42501');
await call(U, `select public.unlock_hero('cat_thief')`);
const cat = await row('cat_thief');
check('unlocked hero starts at Lv.1, full HP', cat.level === 1 && cat.xp === 0 && cat.hp === 100 && cat.max_hp === 100, cat);
check('no third hero at total level 7', (await tryCall(U, `select public.unlock_hero('book_knight')`)) === '55000');
check('no unlocking twice', (await tryCall(U, `select public.unlock_hero('cat_thief')`)) === '55000');

// --- switching waits for the next game day; picking the current hero cancels it
check('switch applies tomorrow', (await call(U, `select public.choose_hero('cat_thief')::text`)) === tomorrow);
c = await live();
check('today is still the first hero', c.hero_id === 'ink_mage' && c.level === 6 && c.next_hero_id === 'cat_thief', c);
check('picking the current hero cancels', (await call(U, `select public.choose_hero('ink_mage')::text`)) === today && (await live()).next_hero_id === null);
await call(U, `select public.choose_hero('cat_thief')`);

// --- yesterday failed: the settlement hits the old hero, then the swap happens
const g = (await asUser(db, U, `insert into public.goals (title) values ('정처기') returning id`)).rows[0].id;
await db.query(`insert into public.daily_commitments (user_id, goal_id, effective_from, target_minutes)
  values ($1, $2, $3::date - 1, 60)`, [U, g, today]);
await db.query('update public.character_state set next_hero_from = $2::date where user_id = $1', [U, today]);
await db.query('select app_private.settle_due_days()');
const mage = await row('ink_mage');
c = await live();
check("yesterday's fail landed on the old hero", mage.level === 6 && mage.hp === 90 - 38, mage); // -40, capped at 30% of 125
check('the new hero plays now, untouched', c.hero_id === 'cat_thief' && c.level === 1 && c.hp === 100 && c.next_hero_id === null, c);

// --- penalties now hit the new hero only
await db.query(`select app_private.apply_stat_event($1, 0, -15, 'signal_lost')`, [U]);
check('damage hits the current hero', (await live()).hp === 85 && (await row('ink_mage')).hp === 52);

// --- switching back restores the saved numbers and saves the other's
await call(U, `select public.choose_hero('ink_mage')`);
await db.query('update public.character_state set next_hero_from = $2::date where user_id = $1', [U, today]);
await db.query('select app_private.settle_due_days()');
c = await live();
check('back to the first hero as it was', c.hero_id === 'ink_mage' && c.level === 6 && c.hp === 52, c);
check('the other hero kept its HP', (await row('cat_thief')).hp === 85);

// --- streak stays with the account
check('streak is shared, reset by the fail', (await q1('select streak from public.character_state where user_id = $1', [U])) === 0);

// --- privacy
const seen = (await asUser(db, O, 'select count(*)::int n from public.heroes')).rows[0].n;
check("others' heroes are invisible", seen === 0, seen);
check('clients cannot write heroes', (await tryCall(U, `update public.heroes set level = 99`)) === '42501');
done();
