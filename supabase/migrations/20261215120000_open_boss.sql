-- Open boss "시간의 군주" (docs/GAME_DESIGN.md 7장): a goal without an exam date
-- can summon a boss too. Its plan has only total hours (boss_plans.deadline is
-- null). Study on the goal since the summon is its damage, as for the exam boss.
--   - It falls in the settlement of the day its hours are filled: there is no
--     exam to wait for. No deadline, so it never flees and never rages.
--   - Reward: half of the exam boss's XP formula + one rare-or-better collectible
--     (no deadline makes it the easier boss).
--   - After it falls, a new boss can be summoned on the same goal. The beaten
--     one moves to boss_victories so its record and reward stay.
--   - An exam date can be added to an open boss (harder, applies today) but an
--     exam boss's date can never be removed (that would dodge fleeing).

-- Same as 20261211180000 plus the open boss reward.
create or replace function app_private.balance() returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'study_block_minutes', 30,
    'max_target_minutes', 720,
    'base_xp_per_block', 100,
    'tier_bonus_per_extra_block', 0.1,
    'streak_bonus_per_day', 0.02,
    'streak_bonus_cap', 0.3,
    'overtime_xp_per_block', 50,
    'overtime_block_cap', 48,
    'success_hp_regen_percent', 10,
    'fail_base_damage', 10,
    'fail_damage_per_missed_block', 15,
    'distraction_damage_per_minute_in_session', 2,
    'distraction_damage_per_minute_before_quota', 1,
    'distraction_damage_cap_per_event', 60,
    'detox_step_minutes', 30,
    'detox_max_minutes', 1440,
    'detox_damage_per_minute', 2,
    'study_video_daily_cap_minutes', 120,
    'study_keyword_max', 30,
    'heartbeat_max_gap_seconds', 180,
    'signal_lost_damage_per_minute', 0,
    'signal_lost_damage_cap', 30,
    'agent_missing_after_seconds', 300,
    'agent_missing_damage', 20,
    'stale_session_after_seconds', 600,
    'max_session_seconds', 43200,
    'base_max_hp', 100,
    'max_hp_per_level', 5,
    'level_curve_base', 100,
    'level_curve_exponent', 1.5,
    'max_level', 999,
    'death_xp_loss_ratio', 0.2,
    'revive_hp_ratio', 0.5,
    'combo_xp_per_step', 10,
    'combo_step_cap', 5,
    'boss_min_hours', 10,
    'boss_max_hours', 2000,
    'boss_min_days', 7,
    'boss_reward_base_xp', 300,
    'boss_reward_xp_per_hour', 10,
    'boss_reward_xp_cap', 3000,
    'open_boss_reward_base_xp', 150,
    'open_boss_reward_xp_per_hour', 5,
    'open_boss_reward_xp_cap', 1500,
    'boss_rage_days', 7,
    'reading_block_minutes', 10,
    'reading_xp_per_block', 15,
    'reading_daily_block_cap', 18
  )
$$;

alter table public.boss_plans alter column deadline drop not null;

-- Bosses already beaten on a goal before a new one was summoned there.
create table public.boss_victories (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.profiles (id) on delete cascade,
  goal_id             uuid not null references public.goals (id) on delete cascade,
  started_on          date not null,
  defeated_on         date not null,
  total_minutes       int not null check (total_minutes > 0),
  reward_xp           int not null default 0,
  reward_collectible  text references public.collectible_defs (id),
  created_at          timestamptz not null default now()
);
create index boss_victories_goal_idx on public.boss_victories (goal_id);
create index boss_victories_user_idx on public.boss_victories (user_id);

alter table public.boss_victories enable row level security;
revoke all on public.boss_victories from anon;
revoke insert, update, delete, truncate on public.boss_victories from authenticated;
create policy "read own boss victories" on public.boss_victories
  for select to authenticated using (user_id = (select auth.uid()));
grant select on public.boss_victories to authenticated;

-- Mirrors packages/core openBossRewardXp.
create function app_private.open_boss_reward_xp(p_total_minutes int) returns int
language sql immutable set search_path = '' as $$
  select least(
    app_private.b('open_boss_reward_base_xp') + app_private.b('open_boss_reward_xp_per_hour') * (p_total_minutes / 60),
    app_private.b('open_boss_reward_xp_cap'))::int
$$;

-- Same as 20261212100000, but an open boss (no exam date) pays the open reward.
create or replace function app_private.defeat_boss(p_user uuid, p_goal uuid, p_day date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_paid int;
  v_plan public.boss_plans;
  v_xp   int;
  v_item text;
begin
  select gb.reward_xp into v_paid
    from public.goal_bosses gb
   where gb.goal_id = p_goal and gb.user_id = p_user
     and gb.defeated_on is null and gb.fled_on is null
     for update;
  if not found then
    return;
  end if;
  if v_paid > 0 then
    update public.goal_bosses set defeated_on = p_day where goal_id = p_goal;
    return;
  end if;
  v_plan := app_private.boss_plan_for(p_goal, p_day);
  if v_plan.deadline is null then
    v_xp   := app_private.open_boss_reward_xp(v_plan.total_minutes);
    v_item := app_private.roll_collectible_from(p_user, array['rare', 'epic', 'legendary']);
  else
    v_xp   := app_private.boss_reward_xp(v_plan.total_minutes);
    v_item := app_private.roll_collectible_from(p_user, array['epic', 'legendary']);
  end if;
  update public.goal_bosses
     set defeated_on = p_day, reward_xp = v_xp, reward_collectible = v_item
   where goal_id = p_goal;
  perform app_private.apply_stat_event(p_user, v_xp, 0, 'boss_defeated', p_goal, p_day);
end $$;

-- Same as 20261212100000, plus: an open boss falls the day its hours are filled.
create or replace function app_private.check_bosses(p_user uuid, p_day date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b      record;
  v_plan public.boss_plans;
  v_dmg  int;
begin
  for b in
    select gb.goal_id, gb.started_on,
           (g.status = 'achieved' and g.closed_from = p_day + 1) is true as finishing
      from public.goal_bosses gb
      join public.goals g on g.id = gb.goal_id
     where gb.user_id = p_user
       and gb.defeated_on is null and gb.fled_on is null
       and gb.started_on <= p_day
       and (g.closed_from is null or p_day < g.closed_from)
  loop
    v_plan := app_private.boss_plan_for(b.goal_id, p_day);
    continue when v_plan.id is null;
    v_dmg := app_private.boss_damage_minutes(p_user, b.goal_id, b.started_on, p_day);

    if v_dmg < v_plan.total_minutes then
      if v_plan.deadline is not null and p_day >= v_plan.deadline then
        update public.goal_bosses set fled_on = p_day where goal_id = b.goal_id;
      end if;
    elsif v_plan.deadline is null or b.finishing then
      perform app_private.defeat_boss(p_user, b.goal_id, p_day);
    end if;
  end loop;
end $$;

-- Same as 20261212100000, but an open boss has no exam to clear.
create or replace function app_private.exam_cleared(p_user uuid, p_goal uuid, p_day date) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_started date;
  v_plan    public.boss_plans;
begin
  select gb.started_on into v_started
    from public.goal_bosses gb
   where gb.goal_id = p_goal and gb.user_id = p_user
     and gb.defeated_on is null and gb.fled_on is null;
  if not found then
    return false;
  end if;
  v_plan := app_private.boss_plan_for(p_goal, p_day);
  if v_plan.id is null or v_plan.deadline is null or p_day < v_plan.deadline then
    return false;
  end if;
  return app_private.boss_damage_minutes(p_user, p_goal, v_started, p_day) >= v_plan.total_minutes;
end $$;

-- Creates the boss, changes its plan, or summons the next one after an open
-- boss fell. p_deadline null = open boss. Returns the game day the plan applies from.
-- Harder (more hours AND not a later deadline, or an exam date added) -> today;
-- anything easier -> tomorrow. An exam boss's date can't be removed.
create or replace function public.set_boss_plan(p_goal uuid, p_deadline date, p_total_hours int) returns date
language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := app_private.require_user();
  v_today   date := app_private.local_day(v_user, now());
  v_boss    public.goal_bosses;
  v_current public.boss_plans;
  v_from    date;
  v_minutes int;
  v_exists  boolean;
begin
  if not exists (select 1 from public.goals where id = p_goal and user_id = v_user and status = 'active') then
    raise exception 'unknown goal' using errcode = '42501';
  end if;
  if p_total_hours is null
     or p_total_hours < app_private.b('boss_min_hours')
     or p_total_hours > app_private.b('boss_max_hours')
     or p_deadline <= v_today then
    raise exception 'invalid boss plan' using errcode = '22023';
  end if;
  v_minutes := p_total_hours * 60;

  select * into v_boss from public.goal_bosses where goal_id = p_goal for update;
  v_exists := found;

  -- the next boss after an open boss fell: the beaten one goes to the records
  if v_exists and v_boss.defeated_on is not null
     and (app_private.boss_plan_for(p_goal, v_boss.defeated_on)).deadline is null then
    insert into public.boss_victories
      (user_id, goal_id, started_on, defeated_on, total_minutes, reward_xp, reward_collectible)
    values (v_user, p_goal, v_boss.started_on, v_boss.defeated_on,
            (app_private.boss_plan_for(p_goal, v_boss.defeated_on)).total_minutes,
            v_boss.reward_xp, v_boss.reward_collectible);
    delete from public.goal_bosses where goal_id = p_goal;  -- its plans go with it
    v_exists := false;
  end if;

  if not v_exists then
    if p_deadline < v_today + app_private.b('boss_min_days')::int then
      raise exception 'deadline too close' using errcode = '22023';
    end if;
    insert into public.goal_bosses (goal_id, user_id, started_on) values (p_goal, v_user, v_today);
    v_from := v_today;
  else
    if v_boss.defeated_on is not null or v_boss.fled_on is not null then
      raise exception 'boss already finished' using errcode = '55000';
    end if;
    v_current := app_private.boss_plan_for(p_goal, v_today);
    if v_current.deadline is not null and p_deadline is null then
      raise exception 'exam date stays' using errcode = '22023';
    end if;
    if v_current.deadline is null and p_deadline < v_today + app_private.b('boss_min_days')::int then
      raise exception 'deadline too close' using errcode = '22023';
    end if;
    v_from := case
      when v_minutes >= v_current.total_minutes
           and (v_current.deadline is null or p_deadline <= v_current.deadline) then v_today
      else v_today + 1
    end;
    -- an exam date, once set, is never dropped by an open plan still waiting
    if p_deadline is not null then
      delete from public.boss_plans
       where goal_id = p_goal and effective_from > v_from and deadline is null;
    end if;
  end if;

  insert into public.boss_plans (user_id, goal_id, effective_from, deadline, total_minutes)
  values (v_user, p_goal, v_from, p_deadline, v_minutes)
  on conflict (goal_id, effective_from)
    do update set deadline = excluded.deadline, total_minutes = excluded.total_minutes;
  return v_from;
end $$;

-- Same as 20261211170000, plus: deadline / days_left null for an open boss
-- (never enraged) and round = how many bosses this goal has had, this one included.
create or replace function public.get_boss_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user  uuid := app_private.require_user();
  v_today date := app_private.local_day(v_user, now());
  v_out   jsonb;
begin
  select coalesce(jsonb_agg(x order by x.started_on), '[]'::jsonb) into v_out
  from (
    select gb.goal_id, g.title, gb.started_on,
           case when gb.defeated_on is not null then 'defeated'
                when gb.fled_on is not null then 'fled'
                else 'active' end as status,
           p.deadline, p.total_minutes,
           app_private.boss_damage_minutes(
             v_user, gb.goal_id, gb.started_on, coalesce(gb.defeated_on, gb.fled_on, v_today)) as damage_minutes,
           p.deadline - v_today as days_left,
           coalesce(
             gb.defeated_on is null and gb.fled_on is null
             and p.deadline - v_today <= app_private.b('boss_rage_days')
             and app_private.boss_damage_minutes(v_user, gb.goal_id, gb.started_on, v_today) < p.total_minutes
             and app_private.boss_damage_minutes(v_user, gb.goal_id, gb.started_on, v_today)::numeric
                 < p.total_minutes::numeric * (v_today - gb.started_on + 1) / greatest(1, p.deadline - gb.started_on + 1),
             false) as enraged,
           gb.reward_xp, gb.reward_collectible,
           1 + (select count(*) from public.boss_victories v where v.goal_id = gb.goal_id)::int as round,
           (select jsonb_build_object('effective_from', n.effective_from, 'deadline', n.deadline,
                                      'total_minutes', n.total_minutes)
              from public.boss_plans n
             where n.goal_id = gb.goal_id and n.effective_from > v_today
               and gb.defeated_on is null and gb.fled_on is null
             order by n.effective_from desc limit 1) as pending
      from public.goal_bosses gb
      join public.goals g on g.id = gb.goal_id
      cross join lateral app_private.boss_plan_for(gb.goal_id, coalesce(gb.defeated_on, gb.fled_on, v_today)) p
     where gb.user_id = v_user
  ) x;
  return v_out;
end $$;

-- Same as 20261212130000, but earlier bosses of a goal count as well.
create or replace function app_private.achievement_metrics(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_out jsonb;
begin
  with days as (
    select d.local_day,
           bool_and(d.success) as kept,
           sum(d.studied_minutes)::int as studied,
           sum(d.target_minutes)::int as target
      from public.day_settlements d
     where d.user_id = p_user
     group by d.local_day
  ),
  runs as (
    select count(*) as n
      from (
        select kept,
               row_number() over (order by local_day)
               - row_number() over (partition by kept order by local_day) as grp
          from days
      ) r
     where kept
     group by grp
  )
  select jsonb_build_object(
    'study_minutes',    coalesce((select sum(s.credited_seconds) from public.study_sessions s
                                   where s.user_id = p_user), 0)::int / 60,
    'kept_days',        (select count(*) from days where kept)::int,
    'best_streak',      coalesce((select max(n) from runs), 0)::int,
    'best_day_minutes', coalesce((select max(studied) from days), 0),
    'best_day_percent', coalesce((select max(studied * 100 / target) from days where target > 0), 0),
    'bosses_defeated',  ((select count(*) from public.goal_bosses b
                           where b.user_id = p_user and b.defeated_on is not null)
                         + (select count(*) from public.boss_victories v
                             where v.user_id = p_user))::int,
    'goals_achieved',   (select count(*) from public.goals g
                          where g.user_id = p_user and g.status = 'achieved')::int,
    'level',            coalesce((select c.level from public.character_state c where c.user_id = p_user), 1)
  ) into v_out;
  return v_out;
end $$;

update public.achievement_defs set description = '군주(시험·시간)를 처음으로 처치하기' where id = 'boss_1';
update public.achievement_defs set description = '군주(시험·시간)를 3번 처치하기'      where id = 'boss_3';

revoke all on function app_private.open_boss_reward_xp(int) from public, anon, authenticated;
