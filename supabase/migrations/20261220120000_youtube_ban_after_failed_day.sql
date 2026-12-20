-- YouTube ban after a failed day.
--
-- When yesterday's settlement failed (any goal missed its target), the whole
-- next game day bans plain YouTube on the PC: the agent minimizes it even in
-- free time. Study videos (web:youtube-study) stay allowed. The iPhone keeps
-- its usual rules (Shortcuts cannot block an app).
--
-- get_blocking_state gains `banned_keys`: keys the PC blocks all day, whatever
-- `block` says. Same as 20261206120000 otherwise.

create or replace function app_private.banned_keys_on(p_user uuid, p_day date) returns text[]
language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.day_settlements s
                            where s.user_id = p_user and s.local_day = p_day - 1 and not s.success)
              then array['web:youtube']::text[] else '{}'::text[] end
$$;

revoke all on function app_private.banned_keys_on(uuid, date) from public, anon, authenticated;

create or replace function public.get_blocking_state() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user  uuid := app_private.require_user();
  v_today date := app_private.local_day(v_user, now());
  v_detox public.detox_sessions := app_private.detox_overlapping(v_user, now(), now() + interval '1 microsecond');
  v_block boolean;
  v_keys  text[];
  v_words text[];
  v_left  int;
begin
  v_block := exists (select 1 from public.study_sessions s
                      where s.user_id = v_user and s.status = 'active')
             or v_detox.id is not null
             or (app_private.hard_mode_on(v_user, v_today) and app_private.quota_open(v_user, v_today));

  select coalesce(array_agg(k.app_key order by k.app_key), '{}') into v_keys
    from (select d.app_key from public.default_app_rules d
          union
          select r.app_key from public.app_rules r where r.user_id = v_user) k
   where app_private.classify(v_user, k.app_key, v_today) = 'distraction';

  v_left := greatest(0, app_private.b('study_video_daily_cap_minutes')::int * 60
                        - app_private.study_video_seconds(v_user, v_today));
  v_words := case when v_left > 0 and v_detox.id is null
                  then app_private.study_keywords_on(v_user, v_today) else '{}' end;

  return jsonb_build_object('block', v_block, 'distraction_keys', to_jsonb(v_keys),
                            'study_keywords', to_jsonb(v_words), 'study_video_left_minutes', v_left / 60,
                            'detox_ends_at', v_detox.ends_at,
                            'banned_keys', to_jsonb(app_private.banned_keys_on(v_user, v_today)));
end $$;

revoke all on function public.get_blocking_state() from public, anon;
grant execute on function public.get_blocking_state() to authenticated;
