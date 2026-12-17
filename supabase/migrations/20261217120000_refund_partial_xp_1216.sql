-- One-time correction: the partial XP rule (20261216130000) was meant to apply to
-- the 2026-12-16 settlement, but the migration reached the cloud only after that
-- day had been settled. Every 2026-12-16 day_fail that paid no XP gets what the
-- rule pays now, as a 'correction' event, once.
--   XP = commitment XP of the summed targets at that day's streak
--        x (summed targets of the goals kept / all targets) x partial_xp_percent
-- The streak of that day is rebuilt from the run of day_success events right
-- before it (the settlement read it before updating).
do $$
declare
  r        record;
  v_streak int;
  v_blocks numeric;
  v_full   int;
  v_xp     int;
  bm       int := app_private.b('study_block_minutes')::int;
begin
  for r in
    select e.user_id,
           sum(s.target_minutes)::int as total,
           coalesce(sum(s.target_minutes) filter (where s.success), 0)::int as kept
      from public.stat_events e
      join public.day_settlements s on s.user_id = e.user_id and s.local_day = e.local_day
     where e.reason = 'day_fail' and e.local_day = date '2026-12-16' and e.xp_delta = 0
       and not exists (select 1 from public.stat_events c
                        where c.user_id = e.user_id and c.reason = 'correction'
                          and c.local_day = date '2026-12-16' and c.xp_delta > 0)
     group by e.user_id
  loop
    continue when r.kept = 0 or r.total = 0;

    -- consecutive successful days ending 2026-12-15
    select count(*) into v_streak
      from (
        select local_day, reason,
               max(local_day) filter (where reason <> 'day_success') over () as last_break
          from public.stat_events
         where user_id = r.user_id and local_day < date '2026-12-16'
           and reason in ('day_success', 'day_fail', 'death', 'reset')
      ) x
     where x.reason = 'day_success' and (x.last_break is null or x.local_day > x.last_break);

    v_blocks := least(r.total, app_private.b('max_target_minutes')::int)::numeric / bm;
    v_full := round(
                app_private.b('base_xp_per_block') * v_blocks
                * (1 + app_private.b('tier_bonus_per_extra_block') * (v_blocks - 1))
                * (1 + least(v_streak * app_private.b('streak_bonus_per_day'),
                             app_private.b('streak_bonus_cap')))
              )::int;
    v_xp := round(v_full::numeric * r.kept * app_private.b('partial_xp_percent') / (r.total * 100))::int;

    if v_xp > 0 then
      perform app_private.apply_stat_event(r.user_id, v_xp, 0, 'correction', null, date '2026-12-16');
    end if;
  end loop;
end $$;
