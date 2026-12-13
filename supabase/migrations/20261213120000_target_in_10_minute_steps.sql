-- Daily targets in 10-minute steps (docs/GAME_DESIGN.md "하루 약속과 보상").
--
-- Targets were whole 30-minute blocks (30 .. 720). Now any multiple of 10 from
-- 10 to 720 minutes. The success XP counts the target in fractional blocks
-- (40 minutes = 4/3 blocks) in the same formula, so a 30-minute multiple pays
-- exactly what it did. Overtime and missed time still count whole 30-minute
-- blocks. Existing rows are all multiples of 30 and stay valid.
-- Mirrors packages/core isValidTargetMinutes and commitmentXp.

alter table public.daily_commitments drop constraint daily_commitments_target_minutes_check;
alter table public.daily_commitments add constraint daily_commitments_target_minutes_check
  check (target_minutes between 10 and 720 and target_minutes % 10 = 0);

-- Same as 20261207210000, with v_blocks counted in fractional blocks.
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
  v_over     int := 0;
  v_combo_d  int := 0;
  v_success  boolean := true;
  v_blocks   numeric;
  v_overtime int;
  v_xp       int := 0;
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

    insert into public.day_settlements
      (goal_id, local_day, user_id, target_minutes, studied_minutes, success, xp_delta, hp_delta, combo_xp)
    values (g.id, p_day, p_user, v_target, v_studied, v_studied >= v_target, 0, 0, v_combo);
  end loop;

  if v_n = 0 then
    return null; -- no commitment that day: nothing to settle
  end if;

  if v_success then
    v_blocks   := least(v_sum, app_private.b('max_target_minutes')::int)::numeric / bm;
    v_overtime := least(v_over / bm, app_private.b('overtime_block_cap')::int);
    v_xp := round(
              app_private.b('base_xp_per_block') * v_blocks
              * (1 + app_private.b('tier_bonus_per_extra_block') * (v_blocks - 1))
              * (1 + least(coalesce(v_streak, 0) * app_private.b('streak_bonus_per_day'),
                           app_private.b('streak_bonus_cap')))
            )::int
            + v_overtime * app_private.b('overtime_xp_per_block')::int
            + v_combo_d;
    v_hp := ceil(v_max_hp * app_private.b('success_hp_regen_percent') / 100)::int;
  else
    -- the combo is paid only on a successful day: none recorded on a failed one
    update public.day_settlements set combo_xp = 0 where user_id = p_user and local_day = p_day;
    v_hp := -(app_private.b('fail_base_damage')::int
              + app_private.b('fail_damage_per_missed_block')::int * ceil(v_missing::numeric / bm)::int);
  end if;

  perform app_private.apply_stat_event(
    p_user, v_xp, v_hp, case when v_success then 'day_success' else 'day_fail' end, null, p_day);

  if v_success then
    perform app_private.roll_collectible(p_user);
  end if;
  return v_success;
end $$;
revoke all on function app_private.settle_user_day(uuid, date) from public, anon, authenticated;
