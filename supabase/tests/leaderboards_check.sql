-- Dirtline leaderboard checks against a plain Postgres (run after 00_local_auth_shim.sql and the migrations).
set role anon;
select 'first run', * from dirtline_submit('00000000-0000-0000-0000-0000000000d1', '50.101,-122.956', 'mtb:a-line', 'A-Line', 'dusty', 120.5, 1800, 'abc');
select 'other rider', * from dirtline_submit('00000000-0000-0000-0000-0000000000d2', '50.101,-122.956', 'mtb:a-line', 'A-Line', 'loamy', 110, 1800, 'def');
select 'board', rider, secs from dirtline_board('50.101,-122.956', 'mtb:a-line');
select 'ghost', dirtline_ghost((select id from dirtline_board('50.101,-122.956', 'mtb:a-line') limit 1));
-- anon can't read the table directly (device ids stay private)
select 'direct read rows', count(*) from dirtline_times;
