-- Each browser keeps its leaderboard times under a key of its own (src/online.js timesKey). Browsers that rode before there was one
-- bring their times over with this, once. Where both hold a time on the same trail, the faster one stays. Accounts' times are never
-- touched. Everything older copies of the game call is as it was. Safe to run twice.
create or replace function public.dirtline_move_times(p_from uuid, p_to uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  moved integer := 0;
  d record;
begin
  if p_from is null or p_to is null or p_from = p_to then return 0; end if;
  if exists (select 1 from dirtline_times where rider_id = p_to and signed_in) then return 0; end if;
  for d in select * from dirtline_times where rider_id = p_from and not signed_in for update loop
    if exists (select 1 from dirtline_times t where t.rider_id = p_to and t.place = d.place and t.route = d.route) then
      update dirtline_times t set secs = d.secs, ghost = d.ghost, len = d.len, created_at = d.created_at
        where t.rider_id = p_to and t.place = d.place and t.route = d.route and t.secs > d.secs;
      delete from dirtline_times where id = d.id;
    else
      update dirtline_times set rider_id = p_to where id = d.id;
    end if;
    moved := moved + 1;
  end loop;
  return moved;
end $$;
revoke all on function public.dirtline_move_times(uuid, uuid) from public;
grant execute on function public.dirtline_move_times(uuid, uuid) to anon, authenticated;
