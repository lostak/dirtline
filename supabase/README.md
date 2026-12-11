# Dirtline online

Dirtline's own free Supabase project (separate from Kickline's, same patterns).

- `migrations/` is applied with `supabase db push` from the linked desktop clone.
- `tests/` runs on a plain Postgres: `00_local_auth_shim.sql`, then the migrations, then `leaderboards_check.sql`.
- The browser only has the public anon key (`src/online.js`). There are no table policies: reads and writes go
  through the `dirtline_*` functions, which check every time submitted.
