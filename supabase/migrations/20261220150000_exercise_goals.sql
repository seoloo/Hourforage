-- Exercise goals (docs/GAME_DESIGN.md "운동 목표", 2026-12-20).
--
-- Two new goal kinds, both measured by the iPhone and reported by an iOS
-- Shortcuts automation through the ingest-event Edge Function:
--
-- * 'steps': a DAILY goal "N steps, or home workout M minutes". Progress is the
--   sum of both shares: steps / steps_per_minute, plus session minutes scaled so
--   that M minutes fill the whole target (4,000 of 8,000 steps + 15 of 30 minutes
--   = done). The home-workout alternative is optional (alt_session_minutes).
-- * 'run': a WEEKLY goal "N km a week" (Monday .. Sunday game days), read from
--   the running distance a running app (Nike Run Club) writes to Health. It is
--   settled only in Sunday's settlement, as one more goal of that day: short of
--   the weekly distance, Sunday fails. Changes apply from the next Monday; no
--   pause; closing takes effect on the next Monday.
--
-- Both promises are stored like any other in daily_commitments.target_minutes,
-- as minute-equivalents: 100 steps = 1 minute, 100 m = 1 minute (1 km = 10 min).
-- Settlement, failure damage, partial XP and hard mode need no change: only
-- target_minutes_for and studied_minutes_for learn the new kinds.
-- No boss and no exam date on either; one open goal of each kind at a time.
-- Mirrors packages/core BALANCE.stepsPerMinute / runMetersPerMinute.

-- Same as 20261216130000 plus the exercise numbers.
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
    'max_run_report_meters', 300000
  )
$$;

-- goals ----------------------------------------------------------------------

alter table public.goals drop constraint goals_kind_check;
alter table public.goals add constraint goals_kind_check
  check (kind in ('certification', 'skill', 'custom', 'steps', 'run'));
alter table public.goals add constraint goals_exercise_no_exam_check
  check (kind not in ('steps', 'run') or target_date is null);
create unique index goals_one_open_exercise_goal on public.goals (user_id, kind)
  where kind in ('steps', 'run') and closed_from is null;

-- the home-workout alternative of a step goal, in minutes
alter table public.daily_commitments add column alt_session_minutes int
  check (alt_session_minutes between 10 and 720 and alt_session_minutes % 10 = 0);

create function app_private.week_start(p_day date) returns date
language sql immutable set search_path = '' as $$
  select p_day - (extract(isodow from p_day)::int - 1)
$$;

-- a running goal closes on a Monday, so the week it is in is still settled
create function app_private.run_goal_closes_on_monday() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.kind = 'run' and new.closed_from is not null
     and new.closed_from is distinct from old.closed_from then
    new.closed_from := app_private.week_start(new.closed_from + 6);
  end if;
  return new;
end $$;
create trigger goals_run_closes_on_monday before update on public.goals
  for each row execute function app_private.run_goal_closes_on_monday();

-- a weekly goal cannot rest: pausing the last days would dodge Sunday
create function app_private.reject_run_goal_pause() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.goals g where g.id = new.goal_id and g.kind = 'run') then
    raise exception 'run goal' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger goal_pauses_no_run_goal before insert on public.goal_pauses
  for each row execute function app_private.reject_run_goal_pause();

-- reports --------------------------------------------------------------------

-- the game day's highest step count reported by the player's phone
create table public.step_reports (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  local_day   date not null,
  steps       int not null check (steps >= 0),
  device_id   uuid references public.devices (id) on delete set null,
  reported_at timestamptz not null default now(),
  primary key (user_id, local_day)
);
alter table public.step_reports enable row level security;
create policy "read own step reports" on public.step_reports for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.step_reports from anon;
revoke insert, update, delete, truncate on public.step_reports from authenticated;
grant select on public.step_reports to authenticated;

-- the week's highest running distance so far (week_start = its Monday)
create table public.run_reports (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  week_start  date not null check (extract(isodow from week_start) = 1),
  meters      int not null check (meters >= 0),
  device_id   uuid references public.devices (id) on delete set null,
  reported_at timestamptz not null default now(),
  primary key (user_id, week_start)
);
alter table public.run_reports enable row level security;
create policy "read own run reports" on public.run_reports for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.run_reports from anon;
revoke insert, update, delete, truncate on public.run_reports from authenticated;
grant select on public.run_reports to authenticated;

-- rules ----------------------------------------------------------------------

-- Same as 20261207180000; a running goal owes something only on Sunday.
create or replace function app_private.target_minutes_for(p_goal uuid, p_day date) returns int
language sql stable set search_path = '' as $$
  select c.target_minutes
    from public.daily_commitments c
   where c.goal_id = p_goal and c.effective_from <= p_day
     and not app_private.goal_paused_on(p_goal, p_day)
     and (extract(isodow from p_day) = 7
          or not exists (select 1 from public.goals g where g.id = p_goal and g.kind = 'run'))
   order by c.effective_from desc
   limit 1
$$;

create function app_private.alt_minutes_for(p_goal uuid, p_day date) returns int
language sql stable set search_path = '' as $$
  select c.alt_session_minutes
    from public.daily_commitments c
   where c.goal_id = p_goal and c.effective_from <= p_day
   order by c.effective_from desc
   limit 1
$$;

create function app_private.session_minutes_for(p_user uuid, p_goal uuid, p_day date) returns int
language sql stable set search_path = '' as $$
  select coalesce(sum(s.credited_seconds), 0)::int / 60
    from public.study_sessions s
   where s.user_id = p_user
     and s.goal_id = p_goal
     and app_private.local_day(p_user, s.started_at) = p_day
$$;

-- Same as 20261129000002 (study minutes), plus the exercise goals in minute-equivalents.
create or replace function app_private.studied_minutes_for(p_user uuid, p_goal uuid, p_day date) returns int
language plpgsql stable set search_path = '' as $$
declare
  v_kind   text;
  v_target int;
  v_alt    int;
  v_out    int;
begin
  select g.kind into v_kind from public.goals g where g.id = p_goal;
  if v_kind = 'run' then
    return coalesce((select r.meters from public.run_reports r
                      where r.user_id = p_user and r.week_start = app_private.week_start(p_day)), 0)
           / app_private.b('run_meters_per_minute')::int;
  end if;
  if v_kind is distinct from 'steps' then
    return app_private.session_minutes_for(p_user, p_goal, p_day);
  end if;

  v_out := coalesce((select r.steps from public.step_reports r
                      where r.user_id = p_user and r.local_day = p_day), 0)
           / app_private.b('steps_per_minute')::int;
  v_target := app_private.target_minutes_for(p_goal, p_day);
  v_alt := app_private.alt_minutes_for(p_goal, p_day);
  if v_target is not null and v_alt is not null then
    -- the home workout fills the target in v_alt minutes
    v_out := v_out + floor(app_private.session_minutes_for(p_user, p_goal, p_day)::numeric * v_target / v_alt)::int;
  end if;
  return v_out;
end $$;

-- Sessions: a step goal only with its home-workout alternative, a running goal never.
-- Bosses: on neither.
create function app_private.check_exercise_session() returns trigger
language plpgsql set search_path = '' as $$
declare v_kind text;
begin
  select g.kind into v_kind from public.goals g where g.id = new.goal_id;
  if v_kind = 'run'
     or (v_kind = 'steps'
         and app_private.alt_minutes_for(new.goal_id, app_private.local_day(new.user_id, now())) is null) then
    raise exception 'no session on this goal' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger study_sessions_exercise_goal before insert on public.study_sessions
  for each row execute function app_private.check_exercise_session();

create function app_private.reject_exercise_boss() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.goals g where g.id = new.goal_id and g.kind in ('steps', 'run')) then
    raise exception 'no boss on this goal' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger goal_bosses_no_exercise_goal before insert on public.goal_bosses
  for each row execute function app_private.reject_exercise_boss();

revoke all on function app_private.week_start(date)                  from public, anon, authenticated;
revoke all on function app_private.run_goal_closes_on_monday()       from public, anon, authenticated;
revoke all on function app_private.reject_run_goal_pause()           from public, anon, authenticated;
revoke all on function app_private.alt_minutes_for(uuid, date)       from public, anon, authenticated;
revoke all on function app_private.session_minutes_for(uuid, uuid, date) from public, anon, authenticated;
revoke all on function app_private.check_exercise_session()          from public, anon, authenticated;
revoke all on function app_private.reject_exercise_boss()            from public, anon, authenticated;

-- promises -------------------------------------------------------------------

-- Same as 20261129000002, for study goals only.
create or replace function public.set_daily_commitment(p_goal uuid, p_target_minutes int) returns date
language plpgsql security definer set search_path = '' as $$
declare
  v_user  uuid := app_private.require_user();
  v_today date;
  v_from  date;
begin
  if not exists (select 1 from public.goals where id = p_goal and user_id = v_user and status = 'active'
                                            and kind not in ('steps', 'run')) then
    raise exception 'unknown goal' using errcode = '42501';
  end if;
  v_today := app_private.local_day(v_user, now());
  v_from := case
    when exists (select 1 from public.daily_commitments where goal_id = p_goal) then v_today + 1
    else v_today
  end;
  insert into public.daily_commitments (user_id, goal_id, effective_from, target_minutes)
  values (v_user, p_goal, v_from, p_target_minutes)
  on conflict (goal_id, effective_from) do update set target_minutes = excluded.target_minutes;
  return v_from;
end $$;

-- A step goal's promise (steps / 100 as minutes) and its optional home-workout
-- alternative. Same timing as set_daily_commitment: today the first time, else tomorrow.
create function public.set_step_commitment(p_goal uuid, p_target_minutes int, p_alt_minutes int) returns date
language plpgsql security definer set search_path = '' as $$
declare
  v_user  uuid := app_private.require_user();
  v_today date;
  v_from  date;
begin
  if not exists (select 1 from public.goals where id = p_goal and user_id = v_user and status = 'active'
                                            and kind = 'steps') then
    raise exception 'unknown goal' using errcode = '42501';
  end if;
  v_today := app_private.local_day(v_user, now());
  v_from := case
    when exists (select 1 from public.daily_commitments where goal_id = p_goal) then v_today + 1
    else v_today
  end;
  insert into public.daily_commitments (user_id, goal_id, effective_from, target_minutes, alt_session_minutes)
  values (v_user, p_goal, v_from, p_target_minutes, p_alt_minutes)
  on conflict (goal_id, effective_from) do update
    set target_minutes = excluded.target_minutes, alt_session_minutes = excluded.alt_session_minutes;
  return v_from;
end $$;

-- A running goal's weekly distance (meters / 100 as minutes). Always from the
-- next Monday, so the running week keeps the distance it started with.
create function public.set_run_commitment(p_goal uuid, p_target_minutes int) returns date
language plpgsql security definer set search_path = '' as $$
declare
  v_user  uuid := app_private.require_user();
  v_from  date;
begin
  if not exists (select 1 from public.goals where id = p_goal and user_id = v_user and status = 'active'
                                            and kind = 'run') then
    raise exception 'unknown goal' using errcode = '42501';
  end if;
  v_from := app_private.week_start(app_private.local_day(v_user, now()) + 7);
  insert into public.daily_commitments (user_id, goal_id, effective_from, target_minutes)
  values (v_user, p_goal, v_from, p_target_minutes)
  on conflict (goal_id, effective_from) do update set target_minutes = excluded.target_minutes;
  return v_from;
end $$;

revoke all on function public.set_step_commitment(uuid, int, int) from public, anon;
revoke all on function public.set_run_commitment(uuid, int)       from public, anon;
grant execute on function public.set_step_commitment(uuid, int, int) to authenticated;
grant execute on function public.set_run_commitment(uuid, int)       to authenticated;

-- ingest ---------------------------------------------------------------------

-- Where the Shortcut reads Health from: the start of today's game day (steps)
-- and of this week's Monday game day (running).
create function public.ingest_exercise_window(p_token_hash text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d     public.devices;
  v_day date;
begin
  select * into d from public.devices where ingest_token_hash = p_token_hash and revoked_at is null;
  if not found then
    raise exception 'invalid token' using errcode = '28000';
  end if;
  v_day := app_private.local_day(d.user_id, now());
  return jsonb_build_object(
    'from', app_private.day_ends_at(d.user_id, v_day - 1),
    'week_from', app_private.day_ends_at(d.user_id, app_private.week_start(v_day) - 1));
end $$;

-- Today's steps and this week's running meters so far; either may be null.
-- p_from / p_week_from are the window starts the Shortcut read from: a count read
-- before a day (or week) reset is refused rather than given to the new one.
-- Each keeps its highest value.
create function public.ingest_exercise(
  p_token_hash text, p_steps int, p_from timestamptz, p_run_meters int, p_week_from timestamptz
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d       public.devices;
  v_day   date;
  v_week  date;
  v_steps int;
  v_run   int;
begin
  select * into d from public.devices where ingest_token_hash = p_token_hash and revoked_at is null;
  if not found then
    raise exception 'invalid token' using errcode = '28000';
  end if;
  if p_steps is null and p_run_meters is null then
    raise exception 'nothing to report' using errcode = '22023';
  end if;
  v_day  := app_private.local_day(d.user_id, now());
  v_week := app_private.week_start(v_day);

  if p_steps is not null then
    if p_steps < 0 or p_steps > app_private.b('max_step_report')::int then
      raise exception 'invalid steps' using errcode = '22023';
    end if;
    if p_from is null
       or abs(extract(epoch from (p_from - app_private.day_ends_at(d.user_id, v_day - 1)))) > 60 then
      raise exception 'stale window' using errcode = '22023';
    end if;
  end if;
  if p_run_meters is not null then
    if p_run_meters < 0 or p_run_meters > app_private.b('max_run_report_meters')::int then
      raise exception 'invalid distance' using errcode = '22023';
    end if;
    if p_week_from is null
       or abs(extract(epoch from (p_week_from - app_private.day_ends_at(d.user_id, v_week - 1)))) > 60 then
      raise exception 'stale window' using errcode = '22023';
    end if;
  end if;

  update public.devices set last_seen_at = now() where id = d.id;

  if p_steps is not null then
    insert into public.step_reports (user_id, local_day, steps, device_id)
    values (d.user_id, v_day, p_steps, d.id)
    on conflict (user_id, local_day) do update
      set steps = greatest(public.step_reports.steps, excluded.steps),
          device_id = case when excluded.steps > public.step_reports.steps
                           then excluded.device_id else public.step_reports.device_id end,
          reported_at = now()
    returning steps into v_steps;
  end if;
  if p_run_meters is not null then
    insert into public.run_reports (user_id, week_start, meters, device_id)
    values (d.user_id, v_week, p_run_meters, d.id)
    on conflict (user_id, week_start) do update
      set meters = greatest(public.run_reports.meters, excluded.meters),
          device_id = case when excluded.meters > public.run_reports.meters
                           then excluded.device_id else public.run_reports.device_id end,
          reported_at = now()
    returning meters into v_run;
  end if;
  return jsonb_build_object('steps', v_steps, 'run_meters', v_run);
end $$;

-- called only by the ingest-event Edge Function (service role)
revoke all on function public.ingest_exercise_window(text) from public, anon, authenticated;
revoke all on function public.ingest_exercise(text, int, timestamptz, int, timestamptz) from public, anon, authenticated;
grant execute on function public.ingest_exercise_window(text) to service_role;
grant execute on function public.ingest_exercise(text, int, timestamptz, int, timestamptz) to service_role;

-- today ----------------------------------------------------------------------

-- Same as 20261129233000, plus each goal's kind and home-workout alternative,
-- and `runs`: every open running goal with this week's distance and progress
-- (minute-equivalents), owed only on Sunday.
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
     and (g.closed_from is null or v_day < g.closed_from);

  return jsonb_build_object(
    'local_day', v_day,
    'day_ends_at', v_ends,
    'minutes_left_in_day', v_left,
    'remaining_minutes', v_remaining,
    'slack_minutes', v_left - v_remaining,
    'goals', v_goals,
    'runs', v_runs);
end $$;
