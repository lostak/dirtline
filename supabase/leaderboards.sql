-- Dirtline (lostak.github.io/dirtline), the mountain bike sibling of Kickline, shares this free project.
-- Trail leaderboards: one personal best per rider per trail, with the run's ghost so others can race it.
-- Riders don't need an account: a random device id stands in (a Kickline sign-in on the same site is used
-- when there is one). Everything goes in through dirtline_submit, which checks the time is plausible.

create table public.dirtline_times (
  id bigint generated always as identity primary key,
  rider_id uuid not null,                       -- auth.uid() when signed in, else the device id
  signed_in boolean not null default false,
  place text not null check (length(place) between 3 and 40),          -- "50.101,-122.956"
  route text not null check (length(route) between 1 and 120),         -- "mtb:a-line"
  route_name text not null check (length(route_name) between 1 and 80),
  rider text not null check (rider ~ '^[A-Za-z0-9_ -]{3,16}$'),
  secs real not null check (secs > 0),
  len real not null check (len > 0),
  ghost text check (ghost is null or length(ghost) <= 16000),
  created_at timestamptz not null default now(),
  unique (rider_id, place, route)
);
create index dirtline_times_board on public.dirtline_times (place, route, secs);
create index dirtline_times_recent on public.dirtline_times (created_at desc);
alter table public.dirtline_times enable row level security;
-- no policies at all: device ids stay private, reads and writes go through the functions below

create or replace function public.dirtline_submit(p_device uuid, p_place text, p_route text, p_route_name text, p_rider text, p_time real, p_len real, p_ghost text)
returns table (rank bigint, best real, improved boolean)
language plpgsql security definer set search_path = public as $$
declare
  rid uuid := coalesce(auth.uid(), p_device);
  prev real;
begin
  if rid is null then raise exception 'no rider id'; end if;
  -- a bike averaging over 30 m/s (108 km/h) down a whole trail isn't real
  if p_time is null or p_len is null or p_time < 5 or p_time > 3600 or p_len < 50 or p_len > 40000 or p_time < p_len / 30 then raise exception 'implausible time'; end if;
  if exists (select 1 from dirtline_times where rider_id = rid and created_at > now() - interval '10 seconds') then raise exception 'slow down'; end if;
  if (select count(*) from dirtline_times where created_at > now() - interval '1 minute') > 120 then raise exception 'busy, try again in a minute'; end if;
  select t.secs into prev from dirtline_times t where t.rider_id = rid and t.place = p_place and t.route = p_route;
  if prev is null then
    insert into dirtline_times (rider_id, signed_in, place, route, route_name, rider, secs, len, ghost)
    values (rid, auth.uid() is not null, p_place, p_route, p_route_name, trim(p_rider), p_time, p_len, p_ghost);
  elsif p_time < prev then
    update dirtline_times set secs = p_time, len = p_len, ghost = p_ghost, rider = trim(p_rider), route_name = p_route_name, created_at = now()
    where rider_id = rid and place = p_place and route = p_route;
  else
    -- not a personal best: keep the row, but follow a rename
    update dirtline_times set rider = trim(p_rider) where rider_id = rid and place = p_place and route = p_route and rider <> trim(p_rider);
  end if;
  return query
    select (select count(*) + 1 from dirtline_times o where o.place = p_place and o.route = p_route and o.secs < least(p_time, coalesce(prev, p_time))),
           least(p_time, coalesce(prev, p_time)), prev is null or p_time < prev;
end $$;

-- Top times on a trail (no ghosts: fetch one with dirtline_ghost).
create or replace function public.dirtline_board(p_place text, p_route text, p_limit int default 10)
returns table (id bigint, rider text, secs real, created_at timestamptz, signed_in boolean)
language sql stable security definer set search_path = public as $$
  select t.id, t.rider, t.secs, t.created_at, t.signed_in from dirtline_times t where t.place = p_place and t.route = p_route order by t.secs, t.created_at limit least(greatest(p_limit, 1), 50);
$$;

create or replace function public.dirtline_ghost(p_id bigint) returns text
language sql stable security definer set search_path = public as $$
  select ghost from dirtline_times where id = p_id;
$$;

grant execute on function public.dirtline_submit(uuid, text, text, text, text, real, real, text) to anon, authenticated;
grant execute on function public.dirtline_board(text, text, int) to anon, authenticated;
grant execute on function public.dirtline_ghost(bigint) to anon, authenticated;
