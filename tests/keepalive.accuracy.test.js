// scripts/keepalive.mjs: the twice-daily read that stops Dirtline's free Supabase project pausing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { projectOf, pingRequest, keepAlive } from '../scripts/keepalive.mjs';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../src/online.js';

test("it finds the game's own project and anon key, and asks the public board function for one row", () => {
  assert.deepEqual(projectOf(), { url: SUPABASE_URL, key: SUPABASE_ANON_KEY });
  const role = JSON.parse(Buffer.from(SUPABASE_ANON_KEY.split('.')[1], 'base64url').toString()).role;
  assert.equal(role, 'anon', 'the anon key, never the service key');
  const r = pingRequest();
  assert.equal(r.url, `${SUPABASE_URL}/rest/v1/rpc/dirtline_board`);
  assert.equal(r.init.method, 'POST');
  assert.equal(r.init.headers.apikey, SUPABASE_ANON_KEY);
  assert.equal(r.init.headers.Authorization, `Bearer ${SUPABASE_ANON_KEY}`);
  assert.deepEqual(JSON.parse(r.init.body), { p_place: 'keepalive', p_route: 'keepalive', p_limit: 1 });
  // the same call the game makes for a board (so the function and its argument names exist)
  const game = readFileSync(new URL('../src/online.js', import.meta.url), 'utf8');
  assert.match(game, /rpc\('dirtline_board', \{ p_place: place, p_route: route\.slice\(0, 120\), p_limit: limit \}\)/);
  assert.equal(pingRequest({ url: 'https://x.supabase.co/', key: 'k' }).url, 'https://x.supabase.co/rest/v1/rpc/dirtline_board');
  assert.equal(pingRequest({ url: '', key: '' }), null);
});

test('awake on a JSON answer; retries, then fails loudly when the project does not answer', async () => {
  const calls = [];
  const ok = await keepAlive({ fetch: async (u, o) => { calls.push([u, o.headers.apikey]); return { ok: true, status: 200, text: async () => '[]' }; }, wait: 0, log() {} });
  assert.deepEqual(ok, { ok: true, status: 200, tries: 1 });
  assert.equal(calls.length, 1);
  let n = 0;
  const flaky = await keepAlive({ fetch: async () => { n++; if (n < 3) throw new Error('ECONNRESET'); return { ok: true, status: 200, text: async () => '[{"rider":"x"}]' }; }, wait: 0, log() {} });
  assert.equal(flaky.ok, true); assert.equal(flaky.tries, 3);
  const paused = await keepAlive({ fetch: async () => ({ ok: false, status: 540, text: async () => 'Project paused' }), wait: 0, log() {} });
  assert.equal(paused.ok, false); assert.match(paused.error, /540 Project paused/);
  const odd = await keepAlive({ fetch: async () => ({ ok: true, status: 200, text: async () => '<html>' }), wait: 0, tries: 1, log() {} });
  assert.equal(odd.ok, false, "a 200 that isn't rows (a captive page, a proxy) doesn't count");
});

test('the workflow runs it twice a day, well inside the 7-day pause window, from just the files it needs', () => {
  const y = readFileSync(new URL('../.github/workflows/keepalive.yml', import.meta.url), 'utf8');
  const cron = /cron: '(\d+) ([\d,]+) \* \* \*'/.exec(y);
  assert.ok(cron, 'a daily schedule'); assert.equal(cron[2].split(',').length, 2, 'twice a day');
  assert.match(y, /workflow_dispatch/);
  assert.match(y, /node scripts\/keepalive\.mjs/);
  for (const f of ['scripts/keepalive.mjs', 'src/online.js']) assert.ok(y.includes(f), `checks out ${f}`);
});
