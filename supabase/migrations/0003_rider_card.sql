-- Public rider profiles (?rider=NAME): one read-only function hands out a signed-in rider's public card.
-- dirtline_profiles stays own-row only; this returns the rider name, the kit, career counters, trophies,
-- medal counts and COUNTS of trails, places and daily days (never the lists: they say where someone
-- rides), plus their 8 most recent trail personal bests from the leaderboards.
create or replace function public.dirtline_rider_card(p_rider text) returns jsonb
language sql stable security definer set search_path = public as $$
  with pr as (
    select * from dirtline_profiles
    where rider = p_rider and p_rider ~ '^[A-Za-z0-9_ -]{3,16}$'
    order by updated_at desc limit 1
  ), med as (
    select coalesce(sum((v::text = '3')::int), 0) as gold, coalesce(sum((v::text = '2')::int), 0) as silver, coalesce(sum((v::text = '1')::int), 0) as bronze
    from pr, jsonb_each(case when jsonb_typeof(pr.progress->'medals') = 'object' then pr.progress->'medals' else '{}'::jsonb end) as e(k, v)
  )
  select jsonb_build_object(
    'rider', pr.rider,
    'since', (select min(t.created_at) from dirtline_times t where t.rider_id = pr.user_id),
    'gear', pr.gear,
    'progress', jsonb_build_object(
      'stats', coalesce(pr.progress->'stats', '{}'::jsonb),
      'unlocked', coalesce((select jsonb_agg(k) from jsonb_object_keys(case when jsonb_typeof(pr.progress->'unlocked') = 'object' then pr.progress->'unlocked' else '{}'::jsonb end) as k), '[]'::jsonb),
      'trails', case when jsonb_typeof(pr.progress->'trails') = 'array' then jsonb_array_length(pr.progress->'trails') else 0 end,
      'places', case when jsonb_typeof(pr.progress->'places') = 'array' then jsonb_array_length(pr.progress->'places') else 0 end,
      'daily', case when jsonb_typeof(pr.progress->'dailyDays') = 'array' then jsonb_array_length(pr.progress->'dailyDays') else 0 end,
      'medals', (select jsonb_build_object('gold', gold, 'silver', silver, 'bronze', bronze) from med)
    ),
    'pbs', coalesce((select jsonb_agg(jsonb_build_object('name', x.route_name, 'secs', x.secs, 'at', (extract(epoch from x.created_at) * 1000)::bigint)) from (
      select route_name, secs, created_at from dirtline_times t where t.rider_id = pr.user_id and t.signed_in order by created_at desc limit 8) x), '[]'::jsonb)
  )
  from pr;
$$;
revoke all on function public.dirtline_rider_card(text) from public;
grant execute on function public.dirtline_rider_card(text) to anon, authenticated;
