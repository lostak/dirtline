# Dirtline online

Dirtline's own free Supabase project `ybraimhrfirdwvvqgnan` (us-west-1, org "Lostak Game Lab"), separate from Kickline's, same patterns.
The database password is kept off GitHub, on the desktop only. Free projects pause after a week with no traffic.

- `migrations/` is applied with `supabase db push` from the linked desktop clone.
- `tests/` runs on a plain Postgres: `00_local_auth_shim.sql`, then the migrations, then `leaderboards_check.sql`.
- Times of riders without an account are kept under their browser's own key (`src/online.js` `timesKey`). `migrations/0004_move_times.sql`
  lets browsers from before that bring theirs over; until it is pushed they go on as they did. Checked by `tests/move_times_check.sql`.
- The browser only has the public anon key (`src/online.js`). There are no table policies: reads and writes go
  through the `dirtline_*` functions, which check every time submitted.

## Accounts (Google sign-in)

- `migrations/0002_accounts.sql`: `dirtline_profiles` (one row per signed-in rider: name, gear, progress JSON;
  row-level security so riders read and write only their own) and `dirtline_claim_device`, which moves a browser's
  anonymous leaderboard times onto the account (faster time wins on a clash). Checked by `tests/accounts_check.sql`.
- The game shows "Continue with Google" on its own once the Google provider is on (it reads `/auth/v1/settings`).
- To switch on: push 0002, set Auth site URL `https://lostak.github.io/dirtline/` and redirect allow list
  `https://lostak.github.io/dirtline/**`, and enable the Google provider with the shared "Lostak Games" OAuth client
  (redirect URI `https://ybraimhrfirdwvvqgnan.supabase.co/auth/v1/callback`).
