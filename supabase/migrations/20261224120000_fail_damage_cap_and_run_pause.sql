-- Two changes asked for on 2026-12-24 (docs/GAME_DESIGN.md).
--
-- 1. A failed day costs at most fail_damage_cap_percent of max HP. The old
--    damage could kill from nearly full HP for one missed day. It applies from
--    the game day of 2026-12-25: a rule never changes for the day already running.
-- 2. A running goal can rest, in whole weeks only: from next Monday up to a
--    Sunday, and back on a Monday. The week already running is still settled.

-- Same as 20261220220000 plus the cap.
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
    'fail_damage_cap_percent', 30,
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

create function app_private.fail_damage_cap_from() returns date
language sql immutable set search_path = '' as $$
  select date '2026-12-25'
$$;
revoke all on function app_private.fail_damage_cap_from() from public, anon, authenticated;

-- Same as 20261220200000, with the capped failure damage.
create or replace function app_private.settle_user_day(p_user uuid, p_day date) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  g          record;
  v_streak   int;
  v_max_hp   int;
  v_target   int;
  v_studied  int;
  v_combo    int;
  v_n        int := 0;
  v_sum      int := 0;
  v_missing  int := 0;
  v_failed   int := 0;  -- summed targets of the goals that missed theirs
  v_over     int := 0;
  v_combo_d  int := 0;
  v_success  boolean := true;
  v_blocks   numeric;
  v_overtime int;
  v_xp       int := 0;
  v_full     int;
  v_hp       int := 0;
  bm         int := app_private.b('study_block_minutes')::int;
begin
  -- one settlement per user at a time; the streak is read under the same lock
  select c.streak, c.max_hp into v_streak, v_max_hp from public.character_state c where c.user_id = p_user for update;
  if exists (select 1 from public.day_settlements s where s.user_id = p_user and s.local_day = p_day) then
    return null;
  end if;

  for g in
    select id from public.goals
     where user_id = p_user and (closed_from is null or p_day < closed_from)
     order by created_at, id
  loop
    v_target := app_private.target_minutes_for(g.id, p_day);
    continue when v_target is null;
    v_studied := app_private.studied_minutes_for(p_user, g.id, p_day);
    v_combo   := app_private.combo_bonus_xp(p_user, g.id, p_day);

    v_n       := v_n + 1;
    v_sum     := v_sum + v_target;
    v_missing := v_missing + greatest(v_target - v_studied, 0);
    v_over    := v_over + greatest(v_studied - v_target, 0);
    v_combo_d := v_combo_d + v_combo;
    v_success := v_success and v_studied >= v_target;
    if v_studied < v_target then
      v_failed := v_failed + v_target;
    end if;

    insert into public.day_settlements
      (goal_id, local_day, user_id, target_minutes, studied_minutes, success, xp_delta, hp_delta, combo_xp)
    values (g.id, p_day, p_user, v_target, v_studied, v_studied >= v_target, 0, 0, v_combo);
  end loop;

  if v_n = 0 then
    return null; -- no commitment that day: nothing to settle
  end if;

  -- the commitment XP of the summed targets: all of it on success, a share on failure
  v_blocks := least(v_sum, app_private.b('max_target_minutes')::int)::numeric / bm;
  v_full := round(
              app_private.b('base_xp_per_block') * v_blocks
              * (1 + app_private.b('tier_bonus_per_extra_block') * (v_blocks - 1))
              * (1 + least(coalesce(v_streak, 0) * app_private.b('streak_bonus_per_day'),
                           app_private.b('streak_bonus_cap')))
            )::int;

  if v_success then
    v_overtime := least(v_over / bm, app_private.b('overtime_block_cap')::int);
    v_xp := v_full
            + v_overtime * app_private.b('overtime_xp_per_block')::int
            + v_combo_d;
    v_hp := ceil(v_max_hp * app_private.b('success_hp_regen_percent') / 100)::int;
  else
    -- the combo is paid only on a successful day: none recorded on a failed one
    update public.day_settlements set combo_xp = 0 where user_id = p_user and local_day = p_day;
    -- partial XP for the goals kept: their share of the promise, at partial_xp_percent
    v_xp := round(v_full::numeric * (v_sum - v_failed) * app_private.b('partial_xp_percent')
                  / (v_sum * 100))::int;
    -- scaled by the share of today's promise that was missed: goals kept count for something
    v_hp := -ceil(
              (app_private.b('fail_base_damage')::int
               + app_private.b('fail_damage_per_missed_block')::int * ceil(v_missing::numeric / bm)::int)::numeric
              * v_failed / v_sum)::int;
    -- one day never costs more than a share of max HP
    if p_day >= app_private.fail_damage_cap_from() then
      v_hp := greatest(v_hp, -ceil(v_max_hp * app_private.b('fail_damage_cap_percent') / 100)::int);
    end if;
  end if;

  perform app_private.apply_stat_event(
    p_user, v_xp, v_hp, case when v_success then 'day_success' else 'day_fail' end, null, p_day);

  if v_success then
    perform app_private.roll_collectible(p_user);
  end if;
  perform app_private.settle_delivery_day(p_user, p_day);
  return v_success;
end $$;

drop trigger goal_pauses_no_run_goal on public.goal_pauses;
drop function app_private.reject_run_goal_pause();

-- Same as 20261207220000, plus whole weeks for a running goal.
create or replace function public.pause_goal(p_goal uuid, p_last_day date default null) returns date
language plpgsql security definer set search_path = '' as $$
declare
  v_user  uuid := app_private.require_user();
  v_today date := app_private.local_day(v_user, now());
  v_from  date := v_today + 1;
  v_until date := p_last_day + 1;
  v_kind  text;
  v_pause public.goal_pauses;
begin
  select kind into v_kind from public.goals
   where id = p_goal and user_id = v_user and status = 'active' and closed_from is null
     for update;
  if not found then
    raise exception 'unknown goal' using errcode = '42501';
  end if;
  if p_last_day is not null and (p_last_day < v_today or p_last_day > v_today + 366) then
    raise exception 'last day out of range' using errcode = '22023';
  end if;
  -- a weekly goal rests whole weeks only: from next Monday, up to a Sunday
  if v_kind = 'run' then
    v_from := app_private.week_start(v_today + 7);
    if p_last_day is not null and extract(isodow from p_last_day) <> 7 then
      raise exception 'last day must be a Sunday' using errcode = '22023';
    end if;
  end if;

  -- a pause still resting tomorrow, or one ending tomorrow (resumed today)
  select * into v_pause from public.goal_pauses
   where goal_id = p_goal and (until_day is null or until_day >= v_from)
   order by from_day desc
   limit 1
     for update;

  if found then
    if p_last_day is null and v_pause.until_day is null then
      raise exception 'already paused' using errcode = '55000';
    end if;
    if v_until is not null and v_until <= v_pause.from_day then
      raise exception 'last day before the pause' using errcode = '22023';
    end if;
    update public.goal_pauses set until_day = v_until where id = v_pause.id;
    return v_pause.from_day;
  end if;

  if v_until is not null and v_until <= v_from then
    raise exception 'last day before the pause' using errcode = '22023';
  end if;
  insert into public.goal_pauses (user_id, goal_id, from_day, until_day) values (v_user, p_goal, v_from, v_until);
  return v_from;
end $$;

create or replace function public.resume_goal(p_goal uuid) returns date
language plpgsql security definer set search_path = '' as $$
declare
  v_user  uuid := app_private.require_user();
  v_today date := app_private.local_day(v_user, now());
  v_back  date := v_today + 1;
  v_pause public.goal_pauses;
begin
  -- a weekly goal comes back on a Monday, so a resting week stays resting
  if exists (select 1 from public.goals where id = p_goal and kind = 'run') then
    v_back := app_private.week_start(v_today + 7);
  end if;
  -- still resting after tomorrow (a pause ending tomorrow is already resumed)
  select * into v_pause from public.goal_pauses
   where goal_id = p_goal and user_id = v_user and (until_day is null or until_day > v_back)
   order by from_day desc
   limit 1
     for update;
  if not found then
    raise exception 'not paused' using errcode = '55000';
  end if;
  if v_pause.from_day > v_today then
    delete from public.goal_pauses where id = v_pause.id;
    return v_today;
  end if;
  update public.goal_pauses set until_day = v_back where id = v_pause.id;
  return v_back;
end $$;

-- Same as 20261220150000, without a running goal that rests this week.
create or replace function public.get_today_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user      uuid := app_private.require_user();
  v_day       date := app_private.local_day(v_user, now());
  v_ends      timestamptz := app_private.day_ends_at(v_user, v_day);
  v_left      int := greatest(0, floor(extract(epoch from (v_ends - now())) / 60))::int;
  v_goals     jsonb;
  v_runs      jsonb;
  v_remaining int;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
           'goal_id', gp.goal_id,
           'title', gp.title,
           'kind', g.kind,
           'alt_minutes', app_private.alt_minutes_for(gp.goal_id, v_day),
           'target_minutes', gp.target_minutes,
           'studied_minutes', gp.studied_minutes,
           'remaining_minutes', greatest(0, gp.target_minutes - gp.studied_minutes))), '[]'::jsonb),
         coalesce(sum(greatest(0, gp.target_minutes - gp.studied_minutes)), 0)::int
    into v_goals, v_remaining
    from app_private.goal_progress(v_user, v_day) gp
    join public.goals g on g.id = gp.goal_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'goal_id', g.id,
           'title', g.title,
           'week_target_minutes', (select c.target_minutes from public.daily_commitments c
                                    where c.goal_id = g.id and c.effective_from <= v_day
                                    order by c.effective_from desc limit 1),
           'done_minutes', app_private.studied_minutes_for(v_user, g.id, v_day),
           'week_end', app_private.week_start(v_day) + 6) order by g.created_at), '[]'::jsonb)
    into v_runs
    from public.goals g
   where g.user_id = v_user and g.kind = 'run'
     and (g.closed_from is null or v_day < g.closed_from)
     and not app_private.goal_paused_on(g.id, app_private.week_start(v_day) + 6);

  return jsonb_build_object(
    'local_day', v_day,
    'day_ends_at', v_ends,
    'minutes_left_in_day', v_left,
    'remaining_minutes', v_remaining,
    'slack_minutes', v_left - v_remaining,
    'goals', v_goals,
    'runs', v_runs);
end $$;
