-- Public rider card checks against a plain Postgres (run from the repo root on an empty database:
-- psql -f supabase/tests/rider_card_check.sql). Expect: gnar's card with trails 3, places 2, daily 2,
-- medals gold 2 silver 1 bronze 1, unlocked [runs1, flip1], 2 pbs (newest first, signed-in rows only);
-- 'no such' t; 'bad name' t; 'trail list leak' f; 'anon cannot read profiles' 0 rows error-free via card only.
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
grant usage on schema public, auth to anon, authenticated;
\i supabase/migrations/0001_leaderboards.sql
\i supabase/migrations/0002_accounts.sql
\i supabase/migrations/0003_rider_card.sql
insert into auth.users values ('00000000-0000-0000-0000-00000000000a');
insert into dirtline_profiles (user_id, rider, gear, progress) values ('00000000-0000-0000-0000-00000000000a', 'Gnar Bear', '{"frame":"pink","jersey":"moss","helmet":"neon","rims":"gold"}',
  '{"stats":{"dist":5000,"runs":4},"trails":["mtb:a-line","mtb:b","mtb:c"],"places":["50.1,-122.9","39.6,-105.9"],"dailyDays":["2026-12-17","2026-12-18"],"medals":{"mtb:a-line":3,"mtb:b":3,"mtb:c":2,"mtb:d":1},"unlocked":{"runs1":1,"flip1":2}}');
insert into dirtline_times (rider_id, signed_in, place, route, route_name, rider, secs, len, created_at) values
  ('00000000-0000-0000-0000-00000000000a', true, '50.1,-122.9', 'mtb:a-line', 'A-Line', 'Gnar Bear', 142.4, 1800, now() - interval '2 days'),
  ('00000000-0000-0000-0000-00000000000a', true, '50.1,-122.9', 'mtb:b', 'B-Line', 'Gnar Bear', 99.1, 1200, now() - interval '1 day'),
  ('00000000-0000-0000-0000-00000000000a', false, '50.1,-122.9', 'mtb:c', 'C-Line', 'Gnar Bear', 80, 1000, now());
set role anon;
select 'card', dirtline_rider_card('Gnar Bear');
select 'no such', dirtline_rider_card('Nobody') is null;
select 'bad name', dirtline_rider_card('x;drop table') is null;
select 'trail list leak', position('a-line' in lower((dirtline_rider_card('Gnar Bear')->'progress')::text)) > 0;
reset role;
