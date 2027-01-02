// account.js: Google sign-in and the progress sync between devices, run against a recorded fake Supabase client
// and the real Progress class (memory store). Pins what is pulled, merged, trusted and pushed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { googleEnabled, Account } from '../src/account.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY, timesKey } from '../src/online.js';
import { Progress } from '../src/progress.js';
import { fakeSupabase } from './fakesupa.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

test('googleEnabled: true only when the project settings say Google is on', async () => {
  const seen = [];
  const f = (body, status = 200) => async (url, opts) => { seen.push([url, opts.headers.apikey]); return new Response(JSON.stringify(body), { status }); };
  assert.equal(await googleEnabled(f({ external: { google: true, github: false } })), true);
  assert.deepEqual(seen[0], [`${SUPABASE_URL}/auth/v1/settings`, SUPABASE_ANON_KEY]);
  assert.equal(await googleEnabled(f({ external: { google: false } })), false);
  assert.equal(await googleEnabled(f({})), false);
  assert.equal(await googleEnabled(f({ external: { google: true } }, 500)), false);
  assert.equal(await googleEnabled(async () => { throw new Error('offline'); }), false);
});

function setup({ remote = null, upsertError = null } = {}) {
  const progress = new Progress(mem());
  const settings = { rider: 'LoamyFox42', frame: 'orange', jersey: 'blue', helmet: 'white', rims: 'black' };
  const calls = { saveSettings: 0, onChange: 0, award: [], synced: 0 };
  const h = { progress, settings, saveSettings: () => calls.saveSettings++, onChange: () => calls.onChange++, award: (g) => calls.award.push(g), onSynced: () => calls.synced++ };
  const a = new Account(h);
  a.client = fakeSupabase((table, chain) => {
    if (table === 'rpc:dirtline_claim_device') return { data: null, error: null };
    if (chain[0][0] === 'select') return { data: remote, error: null };
    return { data: null, error: upsertError };
  });
  a.user = { id: 'user-1', user_metadata: {} };
  return { a, h, progress, settings, calls };
}
const upserts = (a) => a.client.log.filter((e) => e.chain && e.chain[0][0] === 'upsert').map((e) => e.chain[0][1]);

test('Account.sync: signed out does nothing', async () => {
  const { a } = setup();
  a.user = null;
  assert.deepEqual(await a.sync(true), []);
  assert.equal(a.client.log.length, 0);
});

test('Account.sync(pull): merges the account copy, trusts only valid names and gear you now own, pushes the result', async () => {
  const remote = {
    rider: 'Remote Rider',
    gear: { you: '2z3', bike: 'dh', frame: 'mint', jersey: 'no-such-jersey', helmet: 'gold' },
    progress: { stats: { runs: 3, dist: 25000 }, trails: ['t1', 't2'], places: ['p1'], medals: { t1: 3 }, unlocked: {} },
  };
  const { a, progress, settings, calls } = setup({ remote });
  progress.trails.add('t0');
  const got = await a.sync(true);
  // pull: one select on the user's row
  assert.deepEqual(a.client.log[0], { table: 'dirtline_profiles', chain: [['select', 'rider, gear, progress'], ['eq', 'user_id', 'user-1'], ['maybeSingle']] });
  // merge: union of trails, max of stats, medals; new unlocks returned
  assert.deepEqual([...progress.trails].sort(), ['t0', 't1', 't2']);
  assert.equal(progress.stats.runs, 3);
  assert.equal(progress.medals.t1, 3);
  assert.ok(got.some((x) => x.id === 'runs1'), `unlocks from the merge: ${got.map((x) => x.id || x.level)}`);
  // settings: valid name taken; the mint frame (unlocked by runs1 in this very merge) applied; unknown jersey ignored
  assert.equal(settings.rider, 'Remote Rider');
  assert.equal(settings.frame, 'mint');
  assert.equal(settings.jersey, 'blue');
  assert.equal(progress.has('helmet', 'gold'), false);
  assert.equal(settings.helmet, 'white', 'locked gear from the account is not equipped');
  assert.equal(calls.saveSettings, 1);
  assert.ok(progress.updated > 0, 'saved locally (forced)');
  // push: the merged copy with the current settings
  const [row] = upserts(a);
  assert.equal(row.user_id, 'user-1');
  assert.equal(row.rider, 'Remote Rider');
  assert.deepEqual(row.gear, { frame: 'mint', jersey: 'blue', helmet: 'white', rims: 'black', you: '203000', bike: 'dh' }); assert.equal(settings.bike, 'dh', 'the bike you ride comes along'); assert.equal(settings.you, '203000', 'who is under the helmet comes along, cleaned');
  assert.deepEqual(row.progress, progress.toJSON());
  assert.match(row.updated_at, /^\d{4}-\d\d-\d\dT/);
  assert.ok(a.lastSync > 0);
});

test('Account.sync: a bad account name is ignored; a bad local name is pushed as null', async () => {
  const s1 = setup({ remote: { rider: '<script>', gear: {}, progress: {} } });
  await s1.a.sync(true);
  assert.equal(s1.settings.rider, 'LoamyFox42');
  const s2 = setup();
  s2.settings.rider = 'x';                                  // too short for NAME_RE
  s2.a.read = 'user-1';                                     // (the account's copy was read before)
  await s2.a.sync(false);
  assert.equal(s2.a.client.log.length, 1, 'push only: no pull');
  assert.equal(upserts(s2.a)[0].rider, null);
});

test('Account.sync: nothing is pushed until the account copy has been read', async () => {
  const s = setup(), account = { rider: 'Bradley', gear: {}, progress: { stats: { runs: 240 }, trails: ['t1', 't2', 't3'] } };
  let up = false; const awards = s.calls.award;
  s.a.client = fakeSupabase((table, chain) => (chain[0] && chain[0][0] === 'select' ? (up ? { data: account, error: null } : { data: null, error: { message: 'fetch failed' } }) : { data: null, error: null }));
  assert.deepEqual(await s.a.sync(true), []);                // signing in on a weak connection
  s.a.tick(1e15); await s.a.syncing;                         // and what follows by itself
  await s.a.sync(false);
  assert.equal(upserts(s.a).length, 0, 'the copy in the account is left alone');
  assert.equal(s.a.lastSync, 0); assert.equal(s.settings.rider, 'LoamyFox42');
  up = true; await s.a.sync(false);                          // the connection is back: read, merged, pushed
  assert.equal(upserts(s.a).length, 1); const [row] = upserts(s.a);
  assert.equal(row.rider, 'Bradley'); assert.equal(row.progress.stats.runs, 240); assert.deepEqual(row.progress.trails, ['t1', 't2', 't3']);
  assert.ok(awards.length === 1 && awards[0].some((x) => x.id === 'runs1'), 'and what came with it is told'); assert.equal(s.calls.synced, 1);
  const n = s.a.client.log.length; await s.a.sync(false); assert.equal(s.a.client.log.length, n + 1, 'from then on a push is just a push');
  s.a.user = { id: 'user-2' }; up = false; await s.a.sync(false); assert.equal(upserts(s.a).length, 2, 'another account is read first too');
});

test('Account.sync: signing out or changing account while the copy is on its way writes nothing', async () => {
  for (const next of [null, { id: 'user-2' }]) {
    const s = setup(); s.a.client = fakeSupabase((table, chain) => { if (chain[0][0] === 'select') s.a.user = next; return { data: { rider: 'Remote Rider', gear: {}, progress: { stats: { runs: 9 } } }, error: null }; });
    await s.a.sync(true); assert.equal(upserts(s.a).length, 0); assert.equal(s.progress.stats.runs, 0); assert.equal(s.settings.rider, 'LoamyFox42');
  }
});

test('Account.sync: no account row yet -> just pushes; a failed push leaves lastSync alone', async () => {
  const s1 = setup({ remote: null });
  assert.deepEqual(await s1.a.sync(true), []);
  assert.equal(s1.calls.saveSettings, 0);
  assert.equal(upserts(s1.a).length, 1);
  const s2 = setup({ upsertError: { message: 'RLS' } });
  await s2.a.sync(false);
  assert.equal(s2.a.lastSync, 0);
});

test('Account.sync: overlapping calls share one round trip; a throwing client resolves to []', async () => {
  const { a } = setup({ remote: { rider: 'Remote Rider', gear: {}, progress: {} } });
  const [x, y] = await Promise.all([a.sync(true), a.sync(true)]);
  assert.deepEqual(x, y);
  assert.equal(upserts(a).length, 1);
  assert.equal(a.syncing, null);
  a.client = { from() { throw new Error('socket closed'); } };
  assert.deepEqual(await a.sync(true), []);
  assert.equal(a.syncing, null, 'ready for the next try');
});

test('Account.tick: pushes at most once a minute, and only when progress changed since the last push', async () => {
  const { a, progress } = setup();
  let n = 0; a.sync = () => { n++; };
  a.lastSync = 1_000_000;
  progress.updated = 1_000_500;
  a.tick(1_000_000 + 60000);   // exactly a minute: not yet
  assert.equal(n, 0);
  a.tick(1_000_000 + 60001);
  assert.equal(n, 1);
  progress.updated = 900_000;  // nothing new
  a.tick(1_000_000 + 120000);
  assert.equal(n, 1);
  a.user = null; progress.updated = 2_000_000;
  a.tick(5_000_000);
  assert.equal(n, 1, 'signed out');
});

test('Account.signedIn: claims this device\'s leaderboard times, pulls, awards unlocks, then reports synced', async () => {
  const store = mem();
  globalThis.localStorage = store;
  try {
    const { a, calls } = setup({ remote: { rider: null, gear: {}, progress: { stats: { runs: 1 } } } });
    await a.signedIn();
    assert.deepEqual(a.client.log[0], { rpc: 'dirtline_claim_device', args: { p_device: timesKey(store) } });
    assert.equal(calls.award.length, 1);
    assert.ok(calls.award[0].some((x) => x.id === 'runs1'));
    assert.equal(calls.synced, 1);
    // a failing claim does not stop the sync
    const b = setup({ remote: null });
    b.a.client.rpc = async () => { throw new Error('rpc down'); };
    await b.a.signedIn();
    assert.equal(b.calls.synced, 1);
    assert.equal(upserts(b.a).length, 1);
  } finally { delete globalThis.localStorage; }
});

test('Account: display name and sign-out', async () => {
  const { a, calls } = setup();
  assert.equal(a.name, 'your Google account');
  a.user.user_metadata = { name: 'Short' };
  assert.equal(a.name, 'Short');
  a.user.user_metadata = { name: 'Short', full_name: 'Full Name' };
  assert.equal(a.name, 'Full Name');
  let out = 0;
  a.client.auth = { signOut: async () => { out++; } };
  await a.signOut();
  assert.equal(out, 1);
  assert.equal(a.user, null);
  assert.equal(calls.onChange, 1);
  assert.equal(a.name, 'your Google account');
});

test('Account.init offline: Google off and no saved session -> signed out, UI told once, no client loaded', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('{}', { status: 503 });
  globalThis.localStorage = {};
  globalThis.location = { href: 'https://dirtline.test/' };
  try {
    const { a, calls } = setup();
    a.client = undefined; a.user = null;
    assert.equal(await a.init(), a);
    assert.equal(a.google, false);
    assert.equal(a.user, null);
    assert.equal(a.client, undefined);
    assert.equal(calls.onChange, 1);
  } finally { globalThis.fetch = realFetch; delete globalThis.localStorage; delete globalThis.location; }
});

test('the books beside the progress go along, and what comes back is handed to them', async () => {
  const got = [], book = { out: () => ({ t: ['x'] }), take: (o) => got.push(o) }, db = { row: { progress: { drawn: { t: ['theirs'] } } } };
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: db.row }), upsert: async (r) => { db.row = r; return {}; } }, p = { updated: 1, merge: () => [], has: () => false, save() {}, toJSON: () => ({ stats: { a: 1 } }) };
  const a = new Account({ progress: p, settings: { rider: 'Ana' }, saveSettings() {}, onChange() {}, more: { drawn: book } }); a.user = { id: 'u' }; a.client = { from: () => q }; await a.sync(true);
  assert.deepEqual(got, [{ t: ['theirs'] }]); assert.deepEqual(db.row.progress, { stats: { a: 1 }, drawn: { t: ['x'] } });
});
