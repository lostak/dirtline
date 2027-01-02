-- Moving a browser's times to its key, against a plain Postgres (run from the repo root on an empty database:
-- psql -v ON_ERROR_STOP=1 -f supabase/tests/move_times_check.sql). Stops at the first thing that is not as it should be.
\i supabase/tests/00_local_auth_shim.sql
\i supabase/migrations/0001_leaderboards.sql
\i supabase/migrations/0002_accounts.sql
\i supabase/migrations/0003_rider_card.sql
\i supabase/migrations/0004_move_times.sql
\i supabase/migrations/0004_move_times.sql
-- d1: the browser's old id, e1: its key; aa: an account
insert into dirtline_times (rider_id, signed_in, place, route, route_name, rider, secs, len, ghost, created_at) values
  ('00000000-0000-0000-0000-0000000000d1', false, '50.1,-122.9', 'mtb:a', 'A', 'dusty', 120, 1800, 'ga', '2026-12-20'),
  ('00000000-0000-0000-0000-0000000000d1', false, '50.1,-122.9', 'mtb:b', 'B', 'dusty', 90, 1200, 'gb', '2026-12-21'),
  ('00000000-0000-0000-0000-0000000000d1', false, '50.1,-122.9', 'mtb:c', 'C', 'dusty', 70, 1000, 'gc', '2026-12-22'),
  ('00000000-0000-0000-0000-0000000000e1', false, '50.1,-122.9', 'mtb:b', 'B', 'dusty', 95, 1200, 'slower', '2026-12-23'),
  ('00000000-0000-0000-0000-0000000000e1', false, '50.1,-122.9', 'mtb:c', 'C', 'dusty', 65, 1000, 'faster', '2026-12-24'),
  ('00000000-0000-0000-0000-0000000000d2', false, '50.1,-122.9', 'mtb:a', 'A', 'loamy', 110, 1800, 'other', '2026-12-20'),
  ('00000000-0000-0000-0000-0000000000aa', true, '50.1,-122.9', 'mtb:a', 'A', 'acct', 100, 1800, 'mine', '2026-12-20');
set role anon;
do $$ declare got text; begin
  if dirtline_move_times('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e1') <> 3 then raise exception 'not all three were moved'; end if;
  if dirtline_move_times('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e1') <> 0 then raise exception 'moved twice'; end if;
  if dirtline_move_times('00000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-0000000000e1') <> 0 then raise exception 'took an account''s times'; end if;
  if dirtline_move_times('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000aa') <> 0 then raise exception 'gave an account times'; end if;
  if dirtline_move_times(null, '00000000-0000-0000-0000-0000000000e1') <> 0 then raise exception 'moved from nobody'; end if;
end $$;
reset role;
do $$ declare got text; begin
  select string_agg(right(rider_id::text, 2) || ' ' || route || ' ' || secs || ' ' || ghost || ' ' || created_at::date, ', ' order by rider_id, route) into got from dirtline_times;
  if got <> 'aa mtb:a 100 mine 2026-12-20, d2 mtb:a 110 other 2026-12-20, e1 mtb:a 120 ga 2026-12-20, e1 mtb:b 90 gb 2026-12-21, e1 mtb:c 65 faster 2026-12-24' then raise exception 'times now: %', got; end if;
end $$;
-- the key is what a submit goes by from then on, and it moves to an account like an id did
set role anon;
do $$ begin if (select best from dirtline_submit('00000000-0000-0000-0000-0000000000e1', '50.1,-122.9', 'mtb:a', 'A', 'dusty', 130, 1800, '')) <> 120 then raise exception 'the best was lost'; end if; end $$;
reset role;
insert into auth.users values ('00000000-0000-0000-0000-0000000000bb');
set role authenticated; set request.uid = '00000000-0000-0000-0000-0000000000bb';
do $$ begin if dirtline_claim_device('00000000-0000-0000-0000-0000000000e1') <> 3 then raise exception 'the account did not get them'; end if; end $$;
reset role;
select 'moving times: ok';
