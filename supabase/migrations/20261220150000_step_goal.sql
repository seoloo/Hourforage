-- Step goals: walking and running counted by the iPhone's own step count
-- (docs/GAME_DESIGN.md "걸음 수 목표", 2026-12-20).
--
-- * goals.kind 'steps': a goal whose progress is the day's step count, reported
--   by an iOS Shortcuts automation through the ingest-event Edge Function.
-- * The promise is stored like any other in daily_commitments.target_minutes, as
--   minute-equivalents: steps_per_minute (100) steps = 1 minute. So 8,000 steps =
--   80 minutes, in 1,000-step stages (the 10-minute stages), 1,000 .. 72,000 steps.
--   Settlement, failure damage, partial XP, hard mode and today's status need no
--   change: studied_minutes_for returns floor(steps / 100) for such a goal.
-- * No sessions, no boss and no exam date on a step goal. One open step goal at a time.
-- * Reports keep the highest count of the game day; only today's day is accepted.
-- Mirrors packages/core BALANCE.stepsPerMinute / maxStepReport.

-- Same as 20261216130000 plus steps_per_minute and max_step_report.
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
    'max_step_report', 150000
  )
$$;

alter table public.goals drop constraint goals_kind_check;
alter table public.goals add constraint goals_kind_check
  check (kind in ('certification', 'skill', 'custom', 'steps'));
alter table public.goals add constraint goals_steps_no_exam_check
  check (kind <> 'steps' or target_date is null);
create unique index goals_one_open_step_goal on public.goals (user_id)
  where kind = 'steps' and closed_from is null;

-- the day's highest step count reported by the player's phone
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

-- Same as 20261129000002, plus step goals (steps / steps_per_minute).
create or replace function app_private.studied_minutes_for(p_user uuid, p_goal uuid, p_day date) returns int
language sql stable set search_path = '' as $$
  select case
    when exists (select 1 from public.goals g where g.id = p_goal and g.kind = 'steps') then
      coalesce((select r.steps from public.step_reports r
                 where r.user_id = p_user and r.local_day = p_day), 0)
      / app_private.b('steps_per_minute')::int
    else
      (select coalesce(sum(s.credited_seconds), 0)::int / 60
         from public.study_sessions s
        where s.user_id = p_user
          and s.goal_id = p_goal
          and app_private.local_day(p_user, s.started_at) = p_day)
  end
$$;

-- No study session and no boss on a step goal.
create function app_private.reject_step_goal() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.goals g where g.id = new.goal_id and g.kind = 'steps') then
    raise exception 'step goal' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function app_private.reject_step_goal() from public, anon, authenticated;

create trigger study_sessions_no_step_goal before insert on public.study_sessions
  for each row execute function app_private.reject_step_goal();
create trigger goal_bosses_no_step_goal before insert on public.goal_bosses
  for each row execute function app_private.reject_step_goal();

-- Start of the current game day for the token's owner, for the Shortcut to
-- read the Health step count from.
create function public.ingest_step_window(p_token_hash text) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare d public.devices;
begin
  select * into d from public.devices
   where ingest_token_hash = p_token_hash and revoked_at is null;
  if not found then
    raise exception 'invalid token' using errcode = '28000';
  end if;
  return app_private.day_ends_at(d.user_id, app_private.local_day(d.user_id, now()) - 1);
end $$;

-- Today's step count so far. p_from is the window start the Shortcut read from:
-- a count read before the day reset is refused rather than given to the new day.
-- Keeps the highest count of the day.
create function public.ingest_steps(p_token_hash text, p_steps int, p_from timestamptz) returns int
language plpgsql security definer set search_path = '' as $$
declare
  d     public.devices;
  v_day date;
  v_out int;
begin
  select * into d from public.devices
   where ingest_token_hash = p_token_hash and revoked_at is null;
  if not found then
    raise exception 'invalid token' using errcode = '28000';
  end if;
  if p_steps is null or p_steps < 0 or p_steps > app_private.b('max_step_report')::int then
    raise exception 'invalid steps' using errcode = '22023';
  end if;
  v_day := app_private.local_day(d.user_id, now());
  if p_from is null
     or abs(extract(epoch from (p_from - app_private.day_ends_at(d.user_id, v_day - 1)))) > 60 then
    raise exception 'stale window' using errcode = '22023';
  end if;

  update public.devices set last_seen_at = now() where id = d.id;
  insert into public.step_reports (user_id, local_day, steps, device_id)
  values (d.user_id, v_day, p_steps, d.id)
  on conflict (user_id, local_day) do update
    set steps = greatest(public.step_reports.steps, excluded.steps),
        device_id = case when excluded.steps > public.step_reports.steps
                         then excluded.device_id else public.step_reports.device_id end,
        reported_at = now()
  returning steps into v_out;
  return v_out;
end $$;

-- called only by the ingest-event Edge Function (service role)
revoke all on function public.ingest_step_window(text)         from public, anon, authenticated;
revoke all on function public.ingest_steps(text, int, timestamptz) from public, anon, authenticated;
grant execute on function public.ingest_step_window(text)         to service_role;
grant execute on function public.ingest_steps(text, int, timestamptz) to service_role;
