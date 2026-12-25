// net/transport.js: what carries crew riding between players. LocalTransport runs for real over Node's
// BroadcastChannel (two "tabs" in one process), also under a real Crew; SupabaseTransport runs against a fake
// Realtime channel so its presence/broadcast handling is pinned without a network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LocalTransport, SupabaseTransport, TRACK_CHECK_MS, GONE_MS } from '../src/net/transport.js';
import { Crew } from '../src/crew.js';

const tick = (ms) => new Promise((r) => setTimeout(r, ms));
// BroadcastChannel delivery is asynchronous: wait (up to 2 s) for a condition instead of a fixed sleep
async function until(fn) { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > 2000) return false; await tick(5); } return true; }
const room = () => 'test-' + Math.random().toString(36).slice(2);

function rig(n, r = room()) {
  const ts = Array.from({ length: n }, () => new LocalTransport());
  const got = ts.map(() => []), peers = ts.map(() => []);
  ts.forEach((t, i) => { t.onMessage((m, from) => got[i].push([m.type, from, m.v])); t.onPeers((l) => { peers[i] = l.map((p) => `${p.id}:${p.name}`).sort(); }); });
  return {
    ts, got, peers,
    async join() { for (let i = 0; i < n; i++) await ts[i].join(r, { id: 'p' + i, name: 'P' + i }); await until(() => peers.every((l) => l.length === n - 1)); },
    leave() { for (const t of ts) if (t.ch) t.leave(); },
  };
}

test('LocalTransport: two tabs find each other and exchange messages', async () => {
  const x = rig(2);
  try {
    await x.join();
    assert.deepEqual(x.peers, [['p1:P1'], ['p0:P0']]);
    x.ts[0].send({ type: 's', v: 7 });
    x.ts[1].send({ type: 'react', v: '🔥' });
    await until(() => x.got[0].length && x.got[1].length);
    assert.deepEqual(x.got, [[['react', 'p1', '🔥']], [['s', 'p0', 7]]]);
  } finally { x.leave(); }
});

test('LocalTransport: update() renames you for everyone without a reply storm', async () => {
  const x = rig(2);
  try {
    await x.join();
    x.ts[0].update({ id: 'p0', name: 'Renamed' });
    await until(() => x.peers[1][0] === 'p0:Renamed');
    assert.deepEqual(x.peers[1], ['p0:Renamed']);
    assert.equal(x.ts[0].me.name, 'Renamed');
  } finally { x.leave(); }
});

test('LocalTransport: addressed messages reach only their rider; own echoes are dropped', async () => {
  const x = rig(3);
  try {
    await x.join();
    x.ts[0].send({ type: 'dm', v: 1, to: 'p2' });
    x.ts[0].send({ type: 'all', v: 2 });            // sent after the dm: once p1 has it, p1 would have had the dm
    await until(() => x.got[1].length && x.got[2].length === 2);
    assert.deepEqual(x.got[2], [['dm', 'p0', 1], ['all', 'p0', 2]]);
    assert.deepEqual(x.got[1], [['all', 'p0', 2]]);
    x.ts[0].receive({ type: 's', from: 'p0', v: 9 });
    assert.deepEqual(x.got[0], []);
  } finally { x.leave(); }
});

test('LocalTransport: a tab that stalled itself drops nobody until it has read what was waiting', async () => {
  const x = rig(2);
  try {
    await x.join(); const t = x.ts[0], now = performance.now(); clearInterval(t.beat);
    for (const p of t.peers.values()) p.seen = now - GONE_MS - 1000;      // too long without a word, while this tab stood still
    t.pulseAt = now - GONE_MS - 1000; t.pulse(now); assert.deepEqual(x.peers[0], ['p1:P1'], 'kept: the silence was ours');
    t.pulse(now + 1500); assert.deepEqual(x.peers[0], [], 'still not a word a beat later: gone');
  } finally { x.leave(); }
});
test('LocalTransport: bye removes a rider; a long silence reaps one, a tab still loading is kept', async () => {
  // seen is on the monotonic clock (performance.now), so a wall-clock change or a frozen Date can't reap or keep riders
  const x = rig(3);
  try {
    await x.join();
    x.ts[2].leave();
    await until(() => x.peers[0].length === 1 && x.peers[1].length === 1);
    assert.deepEqual(x.peers, [['p1:P1'], ['p0:P0'], ['p0:P0', 'p1:P1']], 'the leaver\'s own list is not re-emitted');
    assert.equal(x.ts[2].peers.size, 0);
    x.ts[0].peers.get('p1').seen = performance.now() - 8000;   // one frame of a tab that is loading on a slow machine took 5.9 s
    x.ts[0].reap();
    assert.deepEqual(x.peers[0], ['p1:P1']);
    x.ts[0].peers.get('p1').seen = performance.now() - GONE_MS - 1;
    x.ts[0].reap();
    assert.deepEqual(x.peers[0], []);
  } finally { x.leave(); }
});

test('LocalTransport: first hello gets one direct answer, heartbeats and repeats get none', () => {
  const t = new LocalTransport(), sent = [];
  t.me = { id: 'me' };
  t.ch = { postMessage: (m) => sent.push(m), close() {} };
  t.receive({ type: 'hello', from: 'z', me: { id: 'z' }, quiet: true });
  t.receive({ type: 'hello', from: 'y', me: { id: 'y' } });
  t.receive({ type: 'hello', from: 'y', me: { id: 'y' } });
  t.receive({ type: 'hello', from: 'w', me: { id: 'w' }, to: 'someone-else' });
  assert.deepEqual([...t.peers.keys()], ['z', 'y']);
  assert.deepEqual(sent, [{ type: 'hello', me: { id: 'me' }, to: 'y', from: 'me' }]);
  t.leave();
  assert.deepEqual(sent.at(-1), { type: 'bye', from: 'me' });
  assert.equal(t.ch, null);
  t.send({ type: 's' });                                  // after leaving: nothing, no throw
  assert.equal(sent.length, 2);
});

test('Crew over a real LocalTransport: two riders in one map cell see each other, then a crew splits them off', async () => {
  let clock = 0;
  const a = new Crew(() => new LocalTransport(), { id: 'a-' + room(), name: 'LoamyFox42', frame: 'orange' }, { clock: () => clock });
  const b = new Crew(() => new LocalTransport(), { id: 'b-' + room(), name: 'DustyElk11', frame: 'blue' }, { clock: () => clock });
  try {
    await a.place(46.0201, 7.7491);
    await b.place(46.0209, 7.7480);
    assert.equal(a.room, b.room);
    assert.ok(await until(() => a.peers.size === 1 && b.peers.size === 1), 'both see one other rider');
    assert.equal(b.peers.get(a.me.id).name, 'LoamyFox42');
    // a private crew moves a to another room: b no longer sees a
    await a.setCrew('ABC234', 46.0201, 7.7491);
    assert.equal(a.room, 'crew-ABC234');
    assert.ok(await until(() => b.peers.size === 0), 'b dropped a after the switch');
  } finally { a.leave(); b.leave(); }
});

// ---------- SupabaseTransport ----------

function fakeRealtime(status = 'SUBSCRIBED') {
  const handlers = {};
  const ch = { sent: [], tracked: [], untracked: 0, state: {}, name: null, opts: null,
    on(kind, filter, fn) { handlers[kind + ':' + filter.event] = fn; return ch; },
    subscribe(cb) { if (status) setTimeout(() => cb(status), 0); return ch; },
    track(me) { ch.tracked.push(me); }, untrack() { ch.untracked++; return Promise.reject(new Error('socket closed')); },
    presenceState() { return ch.state; }, send(m) { ch.sent.push(m); } };
  const client = { removed: [], channel(name, opts) { ch.name = name; ch.opts = opts; return ch; }, removeChannel(c) { client.removed.push(c); return Promise.reject(new Error('gone')); } };
  return { client, ch, handlers };
}

test('SupabaseTransport: joins dirtline:<room> with presence keyed by rider, tracks once subscribed, update re-tracks', async () => {
  const { client, ch } = fakeRealtime();
  const t = new SupabaseTransport(client);
  await t.join('pub-460_77', { id: 'me', name: 'Me' });
  assert.equal(ch.name, 'dirtline:pub-460_77');
  assert.deepEqual(ch.opts, { config: { presence: { key: 'me' }, broadcast: { self: false } } });
  assert.deepEqual(ch.tracked, [{ id: 'me', name: 'Me' }]);
  t.update({ id: 'me', name: 'New' });
  assert.deepEqual(ch.tracked.at(-1), { id: 'me', name: 'New' });
  assert.equal(t.me.name, 'New');
});

test('SupabaseTransport: a refused channel rejects the join', async () => {
  for (const s of ['CHANNEL_ERROR', 'TIMED_OUT']) {
    const { client } = fakeRealtime(s);
    await assert.rejects(new SupabaseTransport(client).join('r', { id: 'me' }), new RegExp(s));
  }
});

test('SupabaseTransport: broadcasts carry "from"; addressed and empty payloads are filtered; presence uses each rider\'s latest entry', async () => {
  const { client, ch, handlers } = fakeRealtime();
  const t = new SupabaseTransport(client);
  const got = [], lists = [];
  t.onMessage((m, from) => got.push([m.type, from]));
  t.onPeers((l) => lists.push(l.map((p) => `${p.id}:${p.name}`)));
  await t.join('r', { id: 'me' });
  t.send({ type: 's', v: 1 });
  assert.deepEqual(ch.sent, [{ type: 'broadcast', event: 'm', payload: { type: 's', v: 1, from: 'me' } }]);
  handlers['broadcast:m']({ payload: { type: 's', from: 'a' } });
  handlers['broadcast:m']({ payload: { type: 'dm', from: 'a', to: 'me' } });
  handlers['broadcast:m']({ payload: { type: 'dm', from: 'a', to: 'other' } });
  handlers['broadcast:m']({ payload: null });
  assert.deepEqual(got, [['s', 'a'], ['dm', 'a']]);
  // two tabs of rider b: the newest presence entry (renamed) wins
  ch.state = { me: [{ id: 'me' }], a: [{ id: 'a', name: 'A' }], b: [{ id: 'b', name: 'Old' }, { id: 'b', name: 'New' }], ghost: [] };
  handlers['presence:sync']();
  assert.deepEqual(lists, [['a:A', 'b:New']]);
});

test('SupabaseTransport: leaving never throws, even when the socket is already gone', async () => {
  const { client, ch } = fakeRealtime();
  const t = new SupabaseTransport(client);
  await t.join('r', { id: 'me' });
  const unhandled = [];
  const onUnhandled = (e) => unhandled.push(e);
  process.on('unhandledRejection', onUnhandled);
  try {
    t.leave();
    await tick(20);
    assert.equal(t.ch, null);
    assert.equal(ch.untracked, 1);
    assert.deepEqual(client.removed, [ch]);
    assert.deepEqual(unhandled, [], 'untrack/removeChannel failures are swallowed');
    t.leave();
    t.send({ type: 's' });
    assert.equal(ch.sent.length, 0);
  } finally { process.off('unhandledRejection', onUnhandled); }
});

// Seen live: one rider's presence never reached the others (their states did). The transport now checks
// that its own entry is in the room's presence list after tracking, and tracks again if not.
test('SupabaseTransport: a track that did not take is retried, backing off, and stops once listed', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { client, ch } = fakeRealtime(null);
  let subscribed; ch.subscribe = (cb) => { subscribed = cb; return ch; };
  ch.track = (me) => { ch.tracked.push(me); return Promise.resolve('ok'); };
  const tr = new SupabaseTransport(client);
  const p = tr.join('r', { id: 'me', name: 'Me' });
  subscribed('SUBSCRIBED'); await p;
  assert.equal(ch.tracked.length, 1);
  t.mock.timers.tick(TRACK_CHECK_MS);              // not in the list: track again
  assert.equal(ch.tracked.length, 2);
  t.mock.timers.tick(TRACK_CHECK_MS);              // backing off: next check is 2x later
  assert.equal(ch.tracked.length, 2);
  t.mock.timers.tick(TRACK_CHECK_MS);
  assert.equal(ch.tracked.length, 3);
  ch.state = { me: [{ id: 'me', name: 'Me' }] };    // the server has us now
  t.mock.timers.tick(60000);
  assert.equal(ch.tracked.length, 3, 'listed: no more tracks');
  assert.equal(tr.listed(), true);
  // a listening (ear) channel never tracks or checks
  ch.state = {}; tr.listen(true); t.mock.timers.tick(120000);
  assert.equal(ch.tracked.length, 3);
  // back to our own room: tracked at once, and checked again
  tr.listen(false); assert.equal(ch.tracked.length, 4);
  t.mock.timers.tick(TRACK_CHECK_MS); assert.equal(ch.tracked.length, 5);
  tr.leave(); t.mock.timers.tick(120000);
  assert.equal(ch.tracked.length, 5, 'nothing after leaving');
});
