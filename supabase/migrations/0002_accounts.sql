-- Dirtline accounts: Google sign-in (Supabase Auth) keeps a rider's progress, gear and name on every device.
-- A signed-in rider reads and writes only their own row. Leaderboard times set before signing in
-- (keyed by the browser's device id) move to the account with dirtline_claim_device.

create table if not exists dirtline_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  rider text check (rider is null or rider ~ '^[A-Za-z0-9_ -]{3,16}$'),
  gear jsonb not null default '{}'::jsonb check (pg_column_size(gear) < 2000),
  progress jsonb not null default '{}'::jsonb check (pg_column_size(progress) < 250000),
  updated_at timestamptz not null default now()
);
alter table dirtline_profiles enable row level security;

drop policy if exists "read own profile" on dirtline_profiles;
create policy "read own profile" on dirtline_profiles for select to authenticated using (user_id = auth.uid());
drop policy if exists "create own profile" on dirtline_profiles;
create policy "create own profile" on dirtline_profiles for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "update own profile" on dirtline_profiles;
create policy "update own profile" on dirtline_profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on dirtline_profiles to authenticated;
revoke all on dirtline_profiles from anon;

-- Move this browser's anonymous leaderboard times onto the signed-in account. Where both have a time
-- on the same trail, the faster one stays.
create or replace function dirtline_claim_device(p_device uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  moved integer := 0;
  d record;
begin
  if uid is null then raise exception 'sign in first'; end if;
  if p_device is null or p_device = uid then return 0; end if;
  for d in select * from dirtline_times where rider_id = p_device loop
    if exists (select 1 from dirtline_times t where t.rider_id = uid and t.place = d.place and t.route = d.route) then
      update dirtline_times t set secs = d.secs, ghost = d.ghost, len = d.len, created_at = d.created_at
        where t.rider_id = uid and t.place = d.place and t.route = d.route and t.secs > d.secs;
      delete from dirtline_times where id = d.id;
    else
      update dirtline_times set rider_id = uid, signed_in = true where id = d.id;
    end if;
    moved := moved + 1;
  end loop;
  return moved;
end $$;
revoke all on function dirtline_claim_device(uuid) from public;
grant execute on function dirtline_claim_device(uuid) to authenticated;
