-- Accounts checks (after the shim, the migrations and leaderboards_check.sql).
insert into auth.users values ('00000000-0000-0000-0000-00000000aaaa'), ('00000000-0000-0000-0000-00000000bbbb');
set role anon;
select 'anon device time', rank from dirtline_submit('00000000-0000-0000-0000-0000000000d9', '501_-1230', 'mtb:flow', 'Flow', 'devrider', 80, 1200, '');
do $$ begin perform * from dirtline_profiles; raise exception 'anon read profiles'; exception when insufficient_privilege then raise notice 'anon blocked from profiles: ok'; end $$;
reset role;
set role authenticated;
select set_config('request.uid', '00000000-0000-0000-0000-00000000aaaa', false);
insert into dirtline_profiles (user_id, rider, progress) values ('00000000-0000-0000-0000-00000000aaaa', 'RiderA', '{"stats":{"runs":3}}');
update dirtline_profiles set progress = '{"stats":{"runs":4}}' where user_id = auth.uid();
select 'own row', rider, progress->'stats'->>'runs' from dirtline_profiles;
do $$ begin insert into dirtline_profiles (user_id, rider) values ('00000000-0000-0000-0000-00000000bbbb', 'Sneaky'); raise exception 'wrote another user'; exception when insufficient_privilege then raise notice 'other user insert blocked: ok'; end $$;
select 'claimed', dirtline_claim_device('00000000-0000-0000-0000-0000000000d9');
select 'claimed again', dirtline_claim_device('00000000-0000-0000-0000-0000000000d9');
select set_config('request.uid', '00000000-0000-0000-0000-00000000bbbb', false);
select 'user b sees', count(*) from dirtline_profiles;
reset role;
select 'times now', rider_id, signed_in, secs from dirtline_times where route = 'mtb:flow';
