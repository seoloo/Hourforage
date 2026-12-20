-- Quitting food delivery (docs/GAME_DESIGN.md "배달 끊기").
--
-- The player starts it once (applies today; there is no way back). From then on:
--  * every report that a delivery app or site was opened costs delivery_open_damage HP,
--    in or out of a study session (an iOS Shortcut reports the app opening and sends
--    the player back to the home screen; the PC agent recognises the sites);
--  * the PC blocks the delivery sites all day (get_blocking_state.banned_keys);
--  * each settled game day without an opening pays delivery_free_day_xp XP, and the
--    app shows how many days in a row that is.
-- The server only learns that the app was OPENED, not that food was ordered.

alter table public.profiles add column delivery_quit_from date;

alter table public.stat_events drop constraint stat_events_reason_check;
alter table public.stat_events add constraint stat_events_reason_check check (reason in (
  'day_success', 'day_fail', 'distraction_in_session', 'distraction_before_quota',
  'signal_lost', 'agent_missing', 'death', 'boss_defeated', 'correction', 'reset',
  'distraction_in_detox', 'agent_missing_detox', 'reading', 'delivery_open', 'delivery_free_day'));

insert into public.default_app_rules (app_key, category) values
  ('ios:baemin', 'distraction'), ('ios:coupangeats', 'distraction'), ('ios:yogiyo', 'distraction'),
  ('web:baemin', 'distraction'), ('web:coupangeats', 'distraction'), ('web:yogiyo', 'distraction')
on conflict (app_key) do nothing;

-- Same as 20261220150000 plus the delivery numbers.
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
  )
$$;

create function app_private.delivery_keys() returns text[]
language sql immutable set search_path = '' as $$
  select array['ios:baemin', 'ios:coupangeats', 'ios:yogiyo',
               'web:baemin', 'web:coupangeats', 'web:yogiyo']::text[]
$$;
revoke all on function app_private.delivery_keys() from public, anon, authenticated;

create function app_private.delivery_quit_on(p_user uuid, p_day date) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select p.delivery_quit_from <= p_day from public.profiles p where p.id = p_user), false)
$$;
revoke all on function app_private.delivery_quit_on(uuid, date) from public, anon, authenticated;

-- The last game day a delivery app was opened, or null.
create function app_private.last_delivery_day(p_user uuid) returns date
language sql stable set search_path = '' as $$
  select max(app_private.local_day(p_user, e.started_at)) from public.activity_events e
   where e.user_id = p_user and e.app_key = any (app_private.delivery_keys())
     and e.hp_charged > 0
$$;
revoke all on function app_private.last_delivery_day(uuid) from public, anon, authenticated;

create function app_private.settle_delivery_day(p_user uuid, p_day date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.delivery_quit_on(p_user, p_day) then
    return;
  end if;
  if exists (select 1 from public.activity_events e
              where e.user_id = p_user and e.app_key = any (app_private.delivery_keys())
                and e.hp_charged > 0
                and app_private.local_day(p_user, e.started_at) = p_day) then
    return;
  end if;
  if exists (select 1 from public.stat_events s
              where s.user_id = p_user and s.reason = 'delivery_free_day' and s.local_day = p_day) then
    return;
  end if;
  perform app_private.apply_stat_event(
    p_user, app_private.b('delivery_free_day_xp')::int, 0, 'delivery_free_day', null, p_day);
end $$;
revoke all on function app_private.settle_delivery_day(uuid, date) from public, anon, authenticated;

-- Same as 20261207230000 plus the delivery block.
create or replace function app_private.record_activity(
  p_user uuid, p_device uuid, p_app_key text, p_started timestamptz, p_ended timestamptz
) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_day      date;
  v_category text;
  v_key      text;
  v_app      text;
  v_minutes  int;
  v_context  text;
  v_ref      uuid;
  v_damage   int := 0;
  v_id       bigint;
  v_detox    public.detox_sessions;
  v_quit     date;
begin
  -- sanity bounds: nothing from the future, nothing older than 24h, max 12h long
  if p_app_key is null or char_length(p_app_key) > 120
     or p_ended <= p_started
     or p_ended > now() + interval '1 minute'
     or p_started < now() - interval '24 hours'
     or p_ended - p_started > interval '12 hours' then
    return 0;
  end if;

  v_day      := app_private.local_day(p_user, p_started);

  -- Reset sites (PC only): the character starts over. No user rule applies.
  if p_app_key = 'web:reset' then
    if not exists (select 1 from public.devices d
                    where d.id = p_device and d.user_id = p_user and d.platform = 'windows') then
      return 0;
    end if;
    insert into public.activity_events (user_id, device_id, app_key, category, started_at, ended_at)
    values (p_user, p_device, p_app_key, 'neutral', p_started, p_ended)
    on conflict (device_id, app_key, started_at) do nothing
    returning id into v_id;
    if v_id is not null then
      perform app_private.reset_character(p_user);
    end if;
    return 0;
  end if;

  -- Delivery apps (docs/GAME_DESIGN.md "배달 끊기"): once the player quits
  -- delivery, every open costs a flat amount, wherever and whenever it happens.
  if p_app_key = any (app_private.delivery_keys()) then
    select p.delivery_quit_from into v_quit from public.profiles p where p.id = p_user;
    if v_quit is not null and v_day >= v_quit then
      insert into public.activity_events (user_id, device_id, app_key, category, started_at, ended_at)
      values (p_user, p_device, p_app_key, 'distraction', p_started, p_ended)
      on conflict (device_id, app_key, started_at) do nothing
      returning id into v_id;
      if v_id is null then
        return 0;
      end if;
      v_damage := app_private.b('delivery_open_damage')::int;
      update public.activity_events set hp_charged = v_damage where id = v_id;
      perform app_private.apply_stat_event(p_user, 0, -v_damage, 'delivery_open', null, v_day);
      return v_damage;
    end if;
  end if;

  v_detox := app_private.detox_overlapping(p_user, p_started, p_ended);

  -- A study video only counts as one while the player has keywords in force,
  -- today's cap is not used up and no detox runs; otherwise it is plain YouTube.
  v_app := p_app_key;
  if v_app = 'web:youtube-study'
     and (v_detox.id is not null
          or cardinality(app_private.study_keywords_on(p_user, v_day)) = 0
          or app_private.study_video_seconds(p_user, v_day)
             >= app_private.b('study_video_daily_cap_minutes')::int * 60) then
    v_app := 'web:youtube';
  end if;

  v_category := app_private.classify(p_user, v_app, v_day);
  -- The study-video key names no site or title, and the cap counts it: kept as is.
  v_key      := case when v_category = 'distraction' or v_app = 'web:youtube-study' then v_app
                     else split_part(v_app, ':', 1) || ':other' end;

  insert into public.activity_events (user_id, device_id, app_key, category, started_at, ended_at)
  values (p_user, p_device, v_key, v_category, p_started, p_ended)
  on conflict (device_id, app_key, started_at) do nothing
  returning id into v_id;

  if v_id is null or v_category <> 'distraction' then
    return 0; -- duplicate retry, or not a distraction
  end if;

  v_minutes := app_private.charged_minutes(p_ended - p_started);

  if exists (
    select 1 from public.study_sessions s
     where s.user_id = p_user
       and s.started_at < p_ended
       and coalesce(s.ended_at, now()) > p_started
  ) or exists (
    select 1 from public.reading_sessions r
     where r.user_id = p_user
       and r.started_at < p_ended
       and coalesce(r.ended_at, now()) > p_started
  ) then
    v_context := 'distraction_in_session';
    v_damage  := v_minutes * app_private.b('distraction_damage_per_minute_in_session')::int;
  elsif v_detox.id is not null then
    -- only the minutes inside the detox
    v_context := 'distraction_in_detox';
    v_ref     := v_detox.id;
    v_damage  := app_private.charged_minutes(least(p_ended, v_detox.ends_at)
                                             - greatest(p_started, v_detox.started_at))
                 * app_private.b('detox_damage_per_minute')::int;
  elsif app_private.hard_mode_on(p_user, v_day) and app_private.quota_open(p_user, v_day) then
    v_context := 'distraction_before_quota';
    v_damage  := v_minutes * app_private.b('distraction_damage_per_minute_before_quota')::int;
  end if;

  v_damage := least(v_damage, app_private.b('distraction_damage_cap_per_event')::int);

  if v_damage > 0 then
    update public.activity_events set hp_charged = v_damage where id = v_id;
    perform app_private.apply_stat_event(p_user, 0, -v_damage, v_context, v_ref, v_day);
  end if;
  return v_damage;
end $$;

-- Same as 20261216130000 plus settle_delivery_day.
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
  end if;

  perform app_private.apply_stat_event(
    p_user, v_xp, v_hp, case when v_success then 'day_success' else 'day_fail' end, null, p_day);

  if v_success then
    perform app_private.roll_collectible(p_user);
  end if;
  perform app_private.settle_delivery_day(p_user, p_day);
  return v_success;
end $$;

-- Same as 20261220120000 plus the delivery sites while quitting.
create or replace function app_private.banned_keys_on(p_user uuid, p_day date) returns text[]
language sql stable security definer set search_path = '' as $$
  select (case when exists (select 1 from public.day_settlements s
                             where s.user_id = p_user and s.local_day = p_day - 1 and not s.success)
               then array['web:youtube']::text[] else '{}'::text[] end)
         || (case when app_private.delivery_quit_on(p_user, p_day)
                  then array['web:baemin', 'web:coupangeats', 'web:yogiyo']::text[] else '{}'::text[] end)
$$;

-- Starts quitting today. Idempotent; there is no way back.
create function public.start_delivery_quit() returns date
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := app_private.require_user();
  v_from date;
begin
  update public.profiles
     set delivery_quit_from = coalesce(delivery_quit_from, app_private.local_day(v_user, now()))
   where id = v_user
  returning delivery_quit_from into v_from;
  return v_from;
end $$;
revoke all on function public.start_delivery_quit() from public, anon;
grant execute on function public.start_delivery_quit() to authenticated;

-- { since, clean_days, last_open, open_count } or null when not quitting.
-- clean_days: game days in a row, up to today, without an opening.
create function public.get_delivery_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user  uuid := app_private.require_user();
  v_today date := app_private.local_day(v_user, now());
  v_from  date;
  v_last  date;
begin
  select p.delivery_quit_from into v_from from public.profiles p where p.id = v_user;
  if v_from is null then
    return null;
  end if;
  v_last := app_private.last_delivery_day(v_user);
  return jsonb_build_object(
    'since', v_from,
    'clean_days', greatest(v_today - greatest(v_from, coalesce(v_last + 1, v_from)), 0),
    'last_open', v_last,
    'open_count', (select count(*) from public.activity_events e
                    where e.user_id = v_user and e.app_key = any (app_private.delivery_keys())
                      and e.hp_charged > 0));
end $$;
revoke all on function public.get_delivery_status() from public, anon;
grant execute on function public.get_delivery_status() to authenticated;
