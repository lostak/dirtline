# Leaderboard database

Dirtline's online trail leaderboards are meant to live in the same free Supabase project as Kickline
(`whgqvirfdxwnpljnfqnk`). `leaderboards.sql` is the migration to add there (as Kickline's
`supabase/migrations/0002_dirtline.sql`), and `leaderboards_check.sql` runs against a plain Postgres
with Kickline's `supabase/tests/00_local_auth_shim.sql` (plus `create role anon nologin;`).

Until it's applied, `LEADERBOARDS_LIVE` in `src/online.js` stays `false` and the game hides all leaderboard UI.
