// Keeps Dirtline's free Supabase project awake. Free projects pause after 7 days with too little
// database activity (supabase.com/docs/guides/platform/free-project-pausing); a paused project means no
// leaderboards, sign-in or riding together until someone restores it by hand. Run twice a day by
// .github/workflows/keepalive.yml (public repo: Actions minutes are free). One small read through the
// public leaderboard function: it touches the database and costs nothing. The project URL and anon key
// are read from src/online.js as text (the anon key is public by design), so the workflow needs only
// these two files. Exit code 1 (the run shows red) if the project doesn't answer, so a pause is noticed.
import { readFileSync } from 'node:fs';

export function projectOf(src = readFileSync(new URL('../src/online.js', import.meta.url), 'utf8')) {
  const url = (/SUPABASE_URL\s*=\s*'([^']+)'/.exec(src) || [])[1] || '';
  const key = (/SUPABASE_ANON_KEY\s*=\s*'([^']+)'/.exec(src) || [])[1] || '';
  return { url, key };
}

export function pingRequest({ url, key } = projectOf()) {
  if (!url || !key) return null;
  return {
    url: `${url.replace(/\/$/, '')}/rest/v1/rpc/dirtline_board`,
    init: { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ p_place: 'keepalive', p_route: 'keepalive', p_limit: 1 }) },
  };
}

export async function keepAlive({ fetch = globalThis.fetch, project, tries = 3, wait = 20000, log = console.log } = {}) {
  const req = pingRequest(project);
  if (!req) { log('online play not configured: nothing to keep awake'); return { ok: true, skipped: true }; }
  let last = '';
  for (let i = 1; i <= tries; i++) {
    try {
      const r = await fetch(req.url, req.init);
      const body = await r.text();
      if (r.ok && body.trim().startsWith('[')) { log(`awake: HTTP ${r.status} on try ${i}`); return { ok: true, status: r.status, tries: i }; }
      last = `HTTP ${r.status} ${body.slice(0, 200)}`;
    } catch (e) { last = String((e && e.message) || e); }
    log(`try ${i} failed: ${last}`);
    if (i < tries) await new Promise((res) => setTimeout(res, wait));
  }
  return { ok: false, error: last };
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, '/').replace(/^([A-Za-z]:)/, '/$1')}`).href) {
  const r = await keepAlive();
  if (!r.ok) {
    const ref = (projectOf().url.match(/https:\/\/([a-z0-9]+)\./) || [])[1];
    console.error(`Supabase did not answer (${r.error}). If it says paused, restore it at https://supabase.com/dashboard/project/${ref}`);
    process.exit(1);
  }
}
