# Dirtline online

Dirtline's own free Supabase project `ybraimhrfirdwvvqgnan` (us-west-1, org "Lostak Game Lab"), separate from Kickline's, same patterns.
The database password is kept off GitHub, on the desktop only. Free projects pause after a week with no traffic.

- `migrations/` is applied with `supabase db push` from the linked desktop clone.
- `tests/` runs on a plain Postgres: `00_local_auth_shim.sql`, then the migrations, then `leaderboards_check.sql`.
- The browser only has the public anon key (`src/online.js`). There are no table policies: reads and writes go
  through the `dirtline_*` functions, which check every time submitted.
