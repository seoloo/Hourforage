-- Abilities and body weight (docs/GAME_DESIGN.md "능력치", "몸무게").
--
-- Five abilities - 지력 int, 무력 str, 통솔 lead, 정치 pol, 매력 cha - each with its
-- own level: 100 points make a level and the gauge starts over at 0. Points come
-- only from what the server already knows, once per settled game day
-- (settle_due_days -> settle_abilities), from 2026-12-20 on. An ability that
-- gains nothing for more than ability_decay_after_days days loses ability_decay
-- points a day; the gauge stops at 0 and a level is never lost.
-- Small bonuses by level (capped at ability_bonus_level_cap levels):
--   int: +1% of the day's XP / level, str: +2% boss damage / level, lead: +5 max HP / level.
-- Weight is typed into the app once a day; with the height it gives the BMI,
-- which pays 매력 while normal or moving towards normal (7-day averages).

alter table public.profiles
  add column abilities_from date,
  add column height_cm numeric(4, 1) check (height_cm between 100 and 250);
update public.profiles set abilities_from = date '2026-12-20';

alter table public.stat_events drop constraint stat_events_reason_check;
alter table public.stat_events add constraint stat_events_reason_check check (reason in (
  'day_success', 'day_fail', 'distraction_in_session', 'distraction_before_quota',
  'signal_lost', 'agent_missing', 'death', 'boss_defeated', 'correction', 'reset',
  'distraction_in_detox', 'agent_missing_detox', 'reading', 'delivery_open', 'delivery_free_day',
  'ability_bonus'));

-- Same as 20261220200000 plus the ability numbers.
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
    'partial_xp_percent', 50,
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
  ) || jsonb_build_object(  -- one call takes at most 100 arguments
    'steps_per_minute', 100,
    'max_step_report', 150000,
    'run_meters_per_minute', 100,
    'max_run_report_meters', 300000,
    'delivery_open_damage', 30,
    'delivery_free_day_xp', 20
  ) || jsonb_build_object(
    'ability_points_per_level', 100,
    'ability_int_per_hour', 5,
    'ability_boss_defeated', 10,
    'ability_steps_goal', 10,
    'ability_run_per_km', 2,
    'ability_day_success_lead', 5,
    'ability_clean_session', 2,
    'ability_clean_session_min_minutes', 25,
    'ability_clean_session_cap', 5,
    'ability_streak_week', 10,
    'ability_pol_each', 5,
    'ability_perfect_day', 15,
    'ability_weight_logged', 3,
    'ability_bmi', 5,
    'ability_decay', 5,
    'ability_decay_after_days', 3,
    'ability_bonus_level_cap', 10,
    'ability_int_xp_percent_per_level', 1,
    'ability_str_boss_percent_per_level', 2,
    'ability_lead_hp_per_level', 5,
    'bmi_normal_min', 18.5,
    'bmi_normal_max', 23
  )
$$;

create table public.abilities (
  user_id  uuid not null references public.profiles (id) on delete cascade,
  stat     text not null check (stat in ('int', 'str', 'lead', 'pol', 'cha')),
  level    int not null default 0 check (level >= 0),
  progress int not null default 0 check (progress between 0 and 99),
  primary key (user_id, stat)
);
alter table public.abilities enable row level security;
create policy "read own abilities" on public.abilities for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.abilities from anon;
revoke insert, update, delete, truncate on public.abilities from authenticated;
grant select on public.abilities to authenticated;

-- Every change of points, by day and source (append-only; also the 30-day trend).
create table public.ability_points (
  user_id   uuid not null references public.profiles (id) on delete cascade,
  local_day date not null,
  stat      text not null check (stat in ('int', 'str', 'lead', 'pol', 'cha')),
  source    text not null check (char_length(source) <= 40),
  points    int not null,
  primary key (user_id, local_day, stat, source)
);
alter table public.ability_points enable row level security;
create policy "read own ability points" on public.ability_points for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.ability_points from anon;
revoke insert, update, delete, truncate on public.ability_points from authenticated;
grant select on public.ability_points to authenticated;

-- Game days already settled for abilities.
create table public.ability_days (
  user_id   uuid not null references public.profiles (id) on delete cascade,
  local_day date not null,
  primary key (user_id, local_day)
);
alter table public.ability_days enable row level security;
create policy "read own ability days" on public.ability_days for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.ability_days from anon;
revoke insert, update, delete, truncate on public.ability_days from authenticated;
grant select on public.ability_days to authenticated;

create table public.body_weights (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  local_day  date not null,
  kg         numeric(5, 1) not null check (kg between 20 and 300),
  updated_at timestamptz not null default now(),
  primary key (user_id, local_day)
);
alter table public.body_weights enable row level security;
create policy "read own weights" on public.body_weights for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.body_weights from anon;
revoke insert, update, delete, truncate on public.body_weights from authenticated;
grant select on public.body_weights to authenticated;

-- the level that counts for bonuses (capped)
create function app_private.ability_bonus_level(p_user uuid, p_stat text) returns int
language sql stable set search_path = '' as $$
  select least(coalesce((select a.level from public.abilities a where a.user_id = p_user and a.stat = p_stat), 0),
               app_private.b('ability_bonus_level_cap')::int)
$$;
revoke all on function app_private.ability_bonus_level(uuid, text) from public, anon, authenticated;

create function app_private.ability_hp_bonus(p_user uuid) returns int
language sql stable set search_path = '' as $$
  select app_private.ability_bonus_level(p_user, 'lead') * app_private.b('ability_lead_hp_per_level')::int
$$;
revoke all on function app_private.ability_hp_bonus(uuid) from public, anon, authenticated;

-- BMI distance from the normal range (0 inside it), null without a height
create function app_private.bmi_off(p_user uuid, p_kg numeric) returns numeric
language sql stable set search_path = '' as $$
  select case when p.height_cm is null or p_kg is null then null
              else greatest(app_private.b('bmi_normal_min') - p_kg / (p.height_cm / 100) ^ 2,
                            p_kg / (p.height_cm / 100) ^ 2 - app_private.b('bmi_normal_max'), 0) end
    from public.profiles p where p.id = p_user
$$;
revoke all on function app_private.bmi_off(uuid, numeric) from public, anon, authenticated;

create function app_private.add_ability_points(p_user uuid, p_day date, p_stat text, p_source text, p_points int)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  a     public.abilities;
  per   int := app_private.b('ability_points_per_level')::int;
  total int;
  v_lvl int;
  v_pr  int;
begin
  if p_points = 0 then
    return;
  end if;
  insert into public.ability_points (user_id, local_day, stat, source, points)
  values (p_user, p_day, p_stat, p_source, p_points)
  on conflict do nothing;
  if not found then
    return;
  end if;
  insert into public.abilities (user_id, stat) values (p_user, p_stat) on conflict do nothing;
  select * into a from public.abilities where user_id = p_user and stat = p_stat for update;
  total := a.progress + p_points;
  if total >= 0 then
    v_lvl := a.level + total / per;
    v_pr  := total % per;
  else
    v_lvl := a.level;  -- a level is never lost
    v_pr  := 0;
  end if;
  update public.abilities set level = v_lvl, progress = v_pr where user_id = p_user and stat = p_stat;
  if p_stat = 'lead' and v_lvl <> a.level then
    update public.character_state c
       set max_hp = app_private.max_hp(c.level) + app_private.ability_hp_bonus(p_user)
     where c.user_id = p_user;
  end if;
end $$;
revoke all on function app_private.add_ability_points(uuid, date, text, text, int) from public, anon, authenticated;

create function app_private.settle_abilities(p_user uuid, p_day date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_from    date;
  v_start   timestamptz := app_private.day_ends_at(p_user, p_day - 1);
  v_end     timestamptz := app_private.day_ends_at(p_user, p_day);
  v_secs    bigint;
  v_n       int;
  v_success boolean;
  v_xp      int;
  v_kg      numeric;
  v_now7    numeric;
  v_prev7   numeric;
  v_off     numeric;
  v_poff    numeric;
  st        text;
  pe        int := app_private.b('ability_pol_each')::int;
begin
  select coalesce(p.abilities_from, app_private.local_day(p.id, p.created_at)) into v_from
    from public.profiles p where p.id = p_user;
  if v_from is null or p_day < v_from then
    return;
  end if;
  insert into public.ability_days (user_id, local_day) values (p_user, p_day) on conflict do nothing;
  if not found then
    return;
  end if;

  -- 지력: study (not home workout) and reading time; defeated bosses
  select coalesce(sum(s.credited_seconds), 0) into v_secs
    from public.study_sessions s join public.goals g on g.id = s.goal_id
   where s.user_id = p_user and g.kind not in ('steps', 'run')
     and app_private.local_day(p_user, s.started_at) = p_day;
  v_secs := v_secs + coalesce((select sum(r.credited_seconds) from public.reading_sessions r
                                where r.user_id = p_user and app_private.local_day(p_user, r.started_at) = p_day), 0);
  perform app_private.add_ability_points(p_user, p_day, 'int', 'study',
            (v_secs * app_private.b('ability_int_per_hour')::int / 3600)::int);
  select count(*) into v_n from public.stat_events e
   where e.user_id = p_user and e.reason = 'boss_defeated' and e.local_day = p_day;
  perform app_private.add_ability_points(p_user, p_day, 'int', 'boss', v_n * app_private.b('ability_boss_defeated')::int);

  -- 무력: the walking / home workout goal kept; kilometres run that calendar day
  if exists (select 1 from public.day_settlements ds join public.goals g on g.id = ds.goal_id
              where ds.user_id = p_user and ds.local_day = p_day and g.kind = 'steps' and ds.success) then
    perform app_private.add_ability_points(p_user, p_day, 'str', 'steps', app_private.b('ability_steps_goal')::int);
  end if;
  perform app_private.add_ability_points(p_user, p_day, 'str', 'run',
            coalesce((select r.meters from public.run_day_reports r where r.user_id = p_user and r.on_date = p_day), 0)
            / 1000 * app_private.b('ability_run_per_km')::int);

  -- the whole day kept (every goal)?
  select count(*) > 0 and bool_and(ds.success) into v_success
    from public.day_settlements ds where ds.user_id = p_user and ds.local_day = p_day;

  -- 통솔: day kept, clean study sessions, every 7 days in a row
  if v_success then
    perform app_private.add_ability_points(p_user, p_day, 'lead', 'day', app_private.b('ability_day_success_lead')::int);
    if (select c.streak from public.character_state c where c.user_id = p_user) % 7 = 0 then
      perform app_private.add_ability_points(p_user, p_day, 'lead', 'streak_week', app_private.b('ability_streak_week')::int);
    end if;
  end if;
  select count(*) into v_n from public.study_sessions s
   where s.user_id = p_user and s.status = 'completed'
     and app_private.local_day(p_user, s.started_at) = p_day
     and s.credited_seconds >= app_private.b('ability_clean_session_min_minutes')::int * 60
     and not exists (select 1 from public.activity_events e
                      where e.user_id = p_user and e.category = 'distraction'
                        and e.started_at < coalesce(s.ended_at, v_end) and e.ended_at > s.started_at);
  perform app_private.add_ability_points(p_user, p_day, 'lead', 'clean_sessions',
            least(v_n, app_private.b('ability_clean_session_cap')::int) * app_private.b('ability_clean_session')::int);

  -- 정치: no delivery, a detox kept, a YouTube ban kept, no distraction at all
  if exists (select 1 from public.stat_events e
              where e.user_id = p_user and e.reason = 'delivery_free_day' and e.local_day = p_day) then
    perform app_private.add_ability_points(p_user, p_day, 'pol', 'delivery', pe);
  end if;
  if exists (select 1 from public.detox_sessions x
              where x.user_id = p_user and x.ends_at > v_start and x.ends_at <= v_end
                and x.agent_missing_at is null
                and not exists (select 1 from public.stat_events e
                                 where e.user_id = p_user and e.reason = 'distraction_in_detox' and e.ref_id = x.id)) then
    perform app_private.add_ability_points(p_user, p_day, 'pol', 'detox', pe);
  end if;
  if 'web:youtube' = any (app_private.banned_keys_on(p_user, p_day))
     and not exists (select 1 from public.activity_events e
                      where e.user_id = p_user and e.app_key = 'web:youtube'
                        and e.started_at >= v_start and e.started_at < v_end) then
    perform app_private.add_ability_points(p_user, p_day, 'pol', 'ban_kept', pe);
  end if;
  if exists (select 1 from public.activity_events e
              where e.user_id = p_user and e.started_at >= v_start and e.started_at < v_end)
     and not exists (select 1 from public.activity_events e
                      where e.user_id = p_user and e.category = 'distraction'
                        and e.started_at >= v_start and e.started_at < v_end) then
    perform app_private.add_ability_points(p_user, p_day, 'pol', 'no_distraction', pe);
  end if;

  -- 매력: every goal kept; weight logged; BMI normal or moving towards normal
  if v_success then
    perform app_private.add_ability_points(p_user, p_day, 'cha', 'perfect_day', app_private.b('ability_perfect_day')::int);
  end if;
  select w.kg into v_kg from public.body_weights w where w.user_id = p_user and w.local_day = p_day;
  if v_kg is not null then
    perform app_private.add_ability_points(p_user, p_day, 'cha', 'weight', app_private.b('ability_weight_logged')::int);
    v_off := app_private.bmi_off(p_user, v_kg);
    if v_off = 0 then
      perform app_private.add_ability_points(p_user, p_day, 'cha', 'bmi', app_private.b('ability_bmi')::int);
    elsif v_off is not null then
      select avg(w.kg) into v_now7 from public.body_weights w
       where w.user_id = p_user and w.local_day between p_day - 6 and p_day;
      select avg(w.kg) into v_prev7 from public.body_weights w
       where w.user_id = p_user and w.local_day between p_day - 13 and p_day - 7;
      if v_prev7 is not null then
        v_off  := app_private.bmi_off(p_user, v_now7);
        v_poff := app_private.bmi_off(p_user, v_prev7);
        perform app_private.add_ability_points(p_user, p_day, 'cha', 'bmi',
                  case when v_off < v_poff then app_private.b('ability_bmi')::int
                       when v_off > v_poff then -app_private.b('ability_bmi')::int else 0 end);
      end if;
    end if;
  elsif p_day - app_private.b('ability_decay_after_days')::int >= v_from
        and not exists (select 1 from public.body_weights w
                         where w.user_id = p_user
                           and w.local_day between p_day - app_private.b('ability_decay_after_days')::int and p_day) then
    perform app_private.add_ability_points(p_user, p_day, 'cha', 'no_weight', -app_private.b('ability_decay')::int);
  end if;

  -- decay: nothing gained for more than ability_decay_after_days days
  if p_day - app_private.b('ability_decay_after_days')::int >= v_from then
    foreach st in array array['int', 'str', 'lead', 'pol', 'cha'] loop
      if not exists (select 1 from public.ability_points ap
                      where ap.user_id = p_user and ap.stat = st and ap.points > 0
                        and ap.local_day between p_day - app_private.b('ability_decay_after_days')::int and p_day) then
        perform app_private.add_ability_points(p_user, p_day, st, 'decay', -app_private.b('ability_decay')::int);
      end if;
    end loop;
  end if;

  -- 지력 bonus: a share of the day's settlement XP
  select coalesce(sum(e.xp_delta), 0) into v_xp from public.stat_events e
   where e.user_id = p_user and e.local_day = p_day and e.reason in ('day_success', 'day_fail');
  v_xp := floor(v_xp * app_private.ability_bonus_level(p_user, 'int')
                * app_private.b('ability_int_xp_percent_per_level') / 100)::int;
  if v_xp > 0 then
    perform app_private.apply_stat_event(p_user, v_xp, 0, 'ability_bonus', null, p_day);
  end if;
end $$;
revoke all on function app_private.settle_abilities(uuid, date) from public, anon, authenticated;

-- Same as 20261129000002 plus the 통솔 (lead) max HP bonus.
create or replace function app_private.apply_stat_event(
  p_user   uuid,
  p_xp     int,
  p_hp     int,
  p_reason text,
  p_ref    uuid default null,
  p_day    date default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s         public.character_state;
  new_xp    bigint;
  new_level int;
  new_max   int;
  new_hp    int;
  lost      bigint;
begin
  if p_xp = 0 and p_hp = 0 then
    return;
  end if;

  select * into s from public.character_state where user_id = p_user for update;
  if not found then
    raise exception 'character missing for %', p_user;
  end if;

  insert into public.stat_events (user_id, xp_delta, hp_delta, reason, ref_id, local_day)
  values (p_user, p_xp, p_hp, p_reason, p_ref, p_day);

  new_xp    := greatest(0, s.xp_total + p_xp);
  new_level := app_private.level_for_xp(new_xp);
  new_max   := app_private.max_hp(new_level) + app_private.ability_hp_bonus(p_user);
  new_hp    := least(new_max, s.hp + p_hp);

  if new_hp <= 0 then
    -- Death: lose part of ALL accumulated XP (can drop levels), lose the streak,
    -- revive at half HP. Collection is kept.
    lost      := floor(new_xp * app_private.b('death_xp_loss_ratio'))::bigint;
    new_xp    := new_xp - lost;
    new_level := app_private.level_for_xp(new_xp);
    new_max   := app_private.max_hp(new_level) + app_private.ability_hp_bonus(p_user);
    new_hp    := ceil(new_max * app_private.b('revive_hp_ratio'))::int;

    insert into public.stat_events (user_id, xp_delta, hp_delta, reason, ref_id, local_day)
    values (p_user, -lost::int, 0, 'death', p_ref, p_day);

    update public.character_state
       set xp_total = new_xp, level = new_level, max_hp = new_max, hp = new_hp,
           streak = 0, deaths = deaths + 1, updated_at = now()
     where user_id = p_user;
  else
    update public.character_state
       set xp_total = new_xp, level = new_level, max_hp = new_max, hp = new_hp, updated_at = now()
     where user_id = p_user;
  end if;
end $$;

-- Same as 20261129235000 plus the 무력 (str) bonus.
create or replace function app_private.boss_damage_minutes(p_user uuid, p_goal uuid, p_from date, p_through date) returns int
language sql stable set search_path = '' as $$
  -- the study minutes, raised by the 무력 (str) bonus
  select floor((coalesce(sum(s.credited_seconds), 0)::int / 60)
               * (1 + app_private.ability_bonus_level(p_user, 'str')
                      * app_private.b('ability_str_boss_percent_per_level') / 100))::int
    from public.study_sessions s
   where s.user_id = p_user and s.goal_id = p_goal
     and app_private.local_day(p_user, s.started_at) between p_from and p_through
$$;

-- Same as 20261207200000 plus settle_abilities after each settled day.
create or replace function app_private.settle_due_days() returns void
language plpgsql security definer set search_path = '' as $$
declare
  u       record;
  d       date;
  v_today date;
  v_res   boolean;
begin
  -- split sessions running across a day end first, so the finished day has all its time
  perform app_private.rollover_sessions();

  for u in select p.id, p.created_at from public.profiles p loop
    v_today := app_private.local_day(u.id, now());

    for d in
      select gs::date
        from generate_series(
               greatest(v_today - 7, app_private.local_day(u.id, u.created_at))::timestamp,
               (v_today - 1)::timestamp,
               interval '1 day') gs
    loop
      -- after the rollover above this only happens if day_ends_at is still ahead
      -- for that session (cannot for a past day); kept as a safety net
      continue when exists (
        select 1 from public.study_sessions s
         where s.user_id = u.id and s.status = 'active'
           and app_private.local_day(u.id, s.started_at) = d);

      v_res := app_private.settle_user_day(u.id, d);
      if v_res is not null then
        update public.character_state
           set streak = case when v_res then streak + 1 else 0 end
         where user_id = u.id;
      end if;

      perform app_private.check_bosses(u.id, d);
      perform app_private.settle_abilities(u.id, d);
    end loop;

    if not exists (
      select 1 from public.study_sessions s
       where s.user_id = u.id and s.status = 'active'
         and app_private.local_day(u.id, s.started_at) < v_today) then
      perform app_private.apply_hero_switch(u.id, v_today);
    end if;
  end loop;
end $$;

-- Today's weight (kg, one decimal); typing again the same day replaces it.
create function public.log_weight(p_kg numeric) returns date
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := app_private.require_user();
  v_day  date := app_private.local_day(v_user, now());
begin
  if p_kg is null or p_kg < 20 or p_kg > 300 then
    raise exception 'invalid weight' using errcode = '22023';
  end if;
  insert into public.body_weights (user_id, local_day, kg) values (v_user, v_day, round(p_kg, 1))
  on conflict (user_id, local_day) do update set kg = excluded.kg, updated_at = now();
  return v_day;
end $$;
revoke all on function public.log_weight(numeric) from public, anon;
grant execute on function public.log_weight(numeric) to authenticated;

-- { height_cm, today, weights: [{ day, kg }] } for the last p_days days (max 365)
create function public.get_body(p_days int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user  uuid := app_private.require_user();
  v_today date := app_private.local_day(v_user, now());
  v_days  int := least(greatest(coalesce(p_days, 30), 1), 365);
begin
  return jsonb_build_object(
    'height_cm', (select p.height_cm from public.profiles p where p.id = v_user),
    'today', v_today,
    'weights', coalesce((select jsonb_agg(jsonb_build_object('day', w.local_day, 'kg', w.kg) order by w.local_day)
                           from public.body_weights w
                          where w.user_id = v_user and w.local_day > v_today - v_days), '[]'::jsonb));
end $$;
revoke all on function public.get_body(int) from public, anon;
grant execute on function public.get_body(int) to authenticated;

-- [{ stat, level, progress, recent, previous }]: recent / previous = points of the last
-- 30 settled days and of the 30 before (the trend arrow).
create function public.get_abilities() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user  uuid := app_private.require_user();
  v_today date := app_private.local_day(v_user, now());
begin
  return (select jsonb_agg(jsonb_build_object(
            'stat', s.stat,
            'level', coalesce(a.level, 0),
            'progress', coalesce(a.progress, 0),
            'recent', coalesce((select sum(ap.points) from public.ability_points ap
                                 where ap.user_id = v_user and ap.stat = s.stat
                                   and ap.local_day between v_today - 30 and v_today - 1), 0),
            'previous', coalesce((select sum(ap.points) from public.ability_points ap
                                   where ap.user_id = v_user and ap.stat = s.stat
                                     and ap.local_day between v_today - 60 and v_today - 31), 0)) order by s.ord)
            from (values ('int', 1), ('str', 2), ('lead', 3), ('pol', 4), ('cha', 5)) s(stat, ord)
            left join public.abilities a on a.user_id = v_user and a.stat = s.stat);
end $$;
revoke all on function public.get_abilities() from public, anon;
grant execute on function public.get_abilities() to authenticated;
