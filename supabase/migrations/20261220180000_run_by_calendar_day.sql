-- Running distance by calendar day (docs/GAME_DESIGN.md "운동 목표").
--
-- A Shortcut cannot read Health "since this week's Monday" in every locale, so
-- it now sends the distance run TODAY (Health's "today" = the calendar day on
-- the phone). The server keeps the day's highest value per calendar date in the
-- player's time zone, and a running week is the sum of its Monday .. Sunday
-- calendar dates. Keyed by calendar date, a run before the game-day reset is
-- never counted twice. Sunday's settlement runs after the Monday reset, when
-- Sunday's calendar day is over.
-- run_reports (weekly highest) had no rows and is replaced.

drop table public.run_reports;

create table public.run_day_reports (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  on_date     date not null,
  meters      int not null check (meters >= 0),
  device_id   uuid references public.devices (id) on delete set null,
  reported_at timestamptz not null default now(),
  primary key (user_id, on_date)
);
alter table public.run_day_reports enable row level security;
create policy "read own run reports" on public.run_day_reports for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.run_day_reports from anon;
revoke insert, update, delete, truncate on public.run_day_reports from authenticated;
grant select on public.run_day_reports to authenticated;

-- Same as 20261220150000; a running goal sums its week's calendar days.
create or replace function app_private.studied_minutes_for(p_user uuid, p_goal uuid, p_day date) returns int
language plpgsql stable set search_path = '' as $$
declare
  v_kind   text;
  v_target int;
  v_alt    int;
  v_out    int;
  v_week   date;
begin
  select g.kind into v_kind from public.goals g where g.id = p_goal;
  if v_kind = 'run' then
    v_week := app_private.week_start(p_day);
    return coalesce((select sum(r.meters) from public.run_day_reports r
                      where r.user_id = p_user and r.on_date between v_week and v_week + 6), 0)::int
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

-- Same as 20261220150000; p_run_meters is today's calendar-day distance and
-- p_week_from is no longer needed (ignored).
create or replace function public.ingest_exercise(
  p_token_hash text, p_steps int, p_from timestamptz, p_run_meters int, p_week_from timestamptz
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d       public.devices;
  v_day   date;
  v_date  date;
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
  v_day := app_private.local_day(d.user_id, now());

  if p_steps is not null then
    if p_steps < 0 or p_steps > app_private.b('max_step_report')::int then
      raise exception 'invalid steps' using errcode = '22023';
    end if;
    if p_from is null
       or abs(extract(epoch from (p_from - app_private.day_ends_at(d.user_id, v_day - 1)))) > 60 then
      raise exception 'stale window' using errcode = '22023';
    end if;
  end if;
  if p_run_meters is not null and (p_run_meters < 0 or p_run_meters > app_private.b('max_run_report_meters')::int) then
    raise exception 'invalid distance' using errcode = '22023';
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
    select (now() at time zone p.timezone)::date into v_date from public.profiles p where p.id = d.user_id;
    insert into public.run_day_reports (user_id, on_date, meters, device_id)
    values (d.user_id, v_date, p_run_meters, d.id)
    on conflict (user_id, on_date) do update
      set meters = greatest(public.run_day_reports.meters, excluded.meters),
          device_id = case when excluded.meters > public.run_day_reports.meters
                           then excluded.device_id else public.run_day_reports.device_id end,
          reported_at = now();
    select coalesce(sum(r.meters), 0)::int into v_run from public.run_day_reports r
     where r.user_id = d.user_id
       and r.on_date between app_private.week_start(v_day) and app_private.week_start(v_day) + 6;
  end if;
  return jsonb_build_object('steps', v_steps, 'run_meters_week', v_run);
end $$;
