// Riding together when things go wrong: dropped connections, apps switched, riders arriving late to a
// group run, broadcasts lost, and devices whose clocks disagree.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Crew, groupStart, HEAL_MS, QUIET_MS, AWAY_KEEP, CLOCK_TRUST } from '../src/crew.js';
import { SupabaseTransport } from '../src/net/transport.js';

// in-memory rooms with presence + broadcast + addressed messages; transports can be told to drop or go down
function hub() {
  const rooms = new Map(), all = [];
  const emit = (room) => { const r = rooms.get(room); if (r) for (const t of r) t.peerFns.forEach((f) => f([...r].filter((o) => o !== t && !o.listening).map((o) => o.me))); };
  const mk = () => {
    const t = { fns: [], peerFns: [], statusFns: [], sent: [], drop: false,
      async join(room, me, o = {}) { this.room = room; this.me = me; this.listening = !!o.listen; if (!rooms.has(room)) rooms.set(room, new Set()); rooms.get(room).add(this); emit(room); },
      listen(on) { this.listening = on; emit(this.room); },
      send(m) { this.sent.push(m); if (this.drop) return; for (const o of rooms.get(this.room) || []) if (o !== this && (!m.to || m.to === o.me.id)) o.fns.forEach((f) => f({ ...m, from: this.me.id }, this.me.id)); },
      update(me) { this.me = me; emit(this.room); },
      onMessage(f) { this.fns.push(f); }, onPeers(f) { this.peerFns.push(f); }, onStatus(f) { this.statusFns.push(f); },
      status(s) { this.statusFns.forEach((f) => f(s)); },
      leave() { const r = rooms.get(this.room); if (r) { r.delete(this); emit(this.room); } this.left = true; } };
    all.push(t); return t;
  };
  return { mk, all };
}
const me = (id, name) => ({ id, name });
const W = 50.1, L = -122.9;

test('group start time: a good clock is used as is; a wrong clock falls back to the countdown', () => {
  const now = 1e12;
  assert.equal(groupStart({ at: now + 15300, in: 15000 }, now), now + 15300, 'clocks 0.3 s apart: exact wall-clock start');
  // caller's clock 90 s fast: the old code threw the call away (more than 60 s ahead)
  assert.equal(groupStart({ at: now + 105000, in: 15000 }, now), now + 15000);
  // caller's clock 5 s slow: the old code would have dropped the gate 5 s early here
  assert.equal(groupStart({ at: now + 10000, in: 15000 }, now), now + 15000);
  assert.equal(groupStart({ at: now + 15000 + CLOCK_TRUST, in: 15000 }, now), now + 15000 + CLOCK_TRUST, 'edge of trust');
  // older clients send only at
  assert.equal(groupStart({ at: now + 15000 }, now), now + 15000);
  assert.equal(groupStart({ at: now + 61000 }, now), null);
  // stale or bogus
  assert.equal(groupStart({ at: now - 30000, in: -30000 }, now), null);
  assert.equal(groupStart({ in: 'soon' }, now), null);
  assert.equal(groupStart({}, now), null);
});

test('late to a group run: the caller fills you in, with the countdown still right', async () => {
  const h = hub(); let now = 1e12;
  const o = { now: () => now, later: () => {} };
  const a = new Crew(h.mk, me('a', 'Alpha'), o), b = new Crew(h.mk, me('b', 'Bravo'), o);
  await a.place(W, L); await b.place(W, L);
  const g = a.callGroup('mtb:a-line', 'A-Line');
  b.group.joined = true;
  now += 6000;
  const c = new Crew(h.mk, me('c', 'Charlie'), o);
  await c.place(W, L);                                   // arrives 6 s into the 15 s countdown
  assert.ok(c.group, 'c hears about the run');
  assert.equal(c.group.key, 'mtb:a-line'); assert.equal(c.group.by, 'Alpha');
  assert.equal(c.group.at, g.at, 'same gate time');
  // b's repeat of the call (b didn't call it) never happens, and the caller's repeat didn't reset b
  assert.equal(b.group.joined, true);
  assert.equal(h.all.filter((t) => t.me.id === 'b').flatMap((t) => t.sent).filter((m) => m.type === 'group').length, 0);
  // after the run: a and b finish; a rider arriving later still gets both times
  c.group.joined = true;
  now = g.at + 60000;
  a.finish('mtb:a-line', 61.5); b.finish('mtb:a-line', 64.2);
  const d = new Crew(h.mk, me('d', 'Delta'), o);
  now += 1000; await d.place(W, L);
  assert.equal(d.group, null, 'the gate dropped over 20 s ago: no call to join');
  // but the standings reach c even if c missed the broadcast (said again for d is addressed to d only)
  assert.deepEqual(c.standings().map((r) => r.name), ['Alpha', 'Bravo']);
});

test('a finish time is said twice (broadcasts can drop) and counted once', async () => {
  const h = hub(); let now = 1e12; const later = [];
  const o = { now: () => now, later: (fn) => later.push(fn) };
  const a = new Crew(h.mk, me('a', 'Alpha'), o), b = new Crew(h.mk, me('b', 'Bravo'), o);
  await a.place(W, L); await b.place(W, L);
  a.callGroup('k', 'Trail'); b.group.joined = true; now += 70000;
  const ta = a.t; ta.drop = true;                        // the first one is lost
  a.finish('k', 58.25);
  assert.equal(b.standings().length, 0);
  ta.drop = false; later.forEach((f) => f());           // 2 s later: said again
  assert.deepEqual(b.standings().map((r) => [r.name, r.time]), [['Alpha', 58.25]]);
  a.send({ type: 'fin', key: 'k', time: 58.25 });       // a third copy changes nothing
  assert.equal(b.feed.filter((f) => f.kind === 'fin').length, 1);
});

test('a repeat of the call never wipes a run you joined or its results', async () => {
  const h = hub(); let now = 1e12;
  const o = { now: () => now, later: () => {} };
  const a = new Crew(h.mk, me('a', 'Alpha'), o), b = new Crew(h.mk, me('b', 'Bravo'), o);
  await a.place(W, L); await b.place(W, L);
  const g = a.callGroup('k', 'Trail');
  b.group.joined = true; b.group.results.set('x', { name: 'X', time: 50 });
  b.receive({ type: 'group', key: 'k', name: 'Trail', at: g.at, in: g.at - now }, 'a');
  assert.equal(b.group.joined, true); assert.equal(b.group.results.size, 1);
  // someone else's different run while this one is on: ignored
  b.receive({ type: 'group', key: 'other', name: 'Other', at: now + 10000, in: 10000 }, 'a');
  assert.equal(b.group.key, 'k');
});

test('switching apps: you stay parked for the others, marked away, then pick up where you left off', async () => {
  const h = hub(); let clock = 0;
  const a = new Crew(h.mk, me('a', 'Alpha'), { clock: () => clock }), b = new Crew(h.mk, me('b', 'Bravo'), { clock: () => clock });
  await a.place(W, L); await b.place(W, L);
  for (let i = 0; i < 10; i++) { clock += 170; a.tick({ lat: W + i * 1e-5, lon: L, y: 1000, yaw: 0, speed: 6 }); }
  clock += 50; a.setAway(true);                          // phone: switched to messages
  const parked = b.riders(clock + 1000)[0];
  assert.equal(parked.s.away, true);
  // nothing more comes from a (frames stop while hidden); long past the 12 s quiet limit, a is still there
  const later = b.riders(clock + QUIET_MS + 60000)[0];
  assert.ok(later, 'still drawn a minute later');
  assert.ok(Math.abs(later.s.lat - (W + 9e-5)) < 1e-7, 'parked exactly where they stopped, not coasting on');
  assert.equal(b.riders(clock + AWAY_KEEP + 1000).length, 0, 'but not forever');
  // back in the game: the next frame tells everyone
  clock += 5000; a.tick({ lat: W + 9e-5, lon: L, y: 1000, yaw: 0, speed: 0 });
  assert.equal(a.away, false);
  assert.equal(b.riders(clock + 1000)[0].s.away, false);
  // a rider who simply goes quiet (no away) is still dropped after 12 s
  const c = new Crew(h.mk, me('c', 'Charlie'), { clock: () => clock });
  await c.place(W, L); clock += 10; c.tick({ lat: W, lon: L, y: 1000, yaw: 0, speed: 5 });
  assert.ok(b.riders(clock + 100).some((r) => r.id === 'c'));
  assert.ok(!b.riders(clock + QUIET_MS + 100).some((r) => r.id === 'c'));
});

test('connection drops: status shows it; when it comes back everyone is caught up; stuck rooms are rebuilt quietly', async () => {
  const h = hub(); let clock = 0, now = 1e12;
  const o = { clock: () => clock, now: () => now, later: () => {} };
  const a = new Crew(h.mk, me('a', 'Alpha'), o), b = new Crew(h.mk, me('b', 'Bravo'), o);
  const statuses = []; a.onChange = (k, d) => { if (k === 'status') statuses.push(d); };
  await a.place(W, L); await b.place(W, L);
  assert.equal(a.status, 'live');
  const room = a.room;
  a.callGroup('k', 'Trail');
  const t1 = a.t;
  t1.status('reconnecting');
  assert.equal(a.status, 'reconnecting');
  // the library rejoins by itself: back to live, and the group call goes out again
  const sentBefore = t1.sent.length;
  t1.status('live');
  assert.equal(a.status, 'live');
  assert.ok(t1.sent.slice(sentBefore).some((m) => m.type === 'group' && !m.to), 're-announced to the room');
  assert.deepEqual(statuses, ['joining', 'live', 'reconnecting', 'live']);
  // this time it stays down: heal() waits HEAL_MS, then rebuilds the room on a fresh connection
  t1.status('reconnecting');
  const joins = () => a.feed.filter((f) => f.kind === 'join' && f.name === 'Bravo').length, j0 = joins();
  clock += HEAL_MS - 1; assert.equal(a.heal(), null);
  clock += 2; await a.heal();
  assert.notEqual(a.t, t1); assert.ok(t1.left);
  assert.equal(a.status, 'live'); assert.equal(a.room, room);
  assert.equal(a.peers.size, 1, 'b is back');
  assert.equal(joins(), j0, 'no "Bravo joined" for a rider who never left');
  // a genuinely new rider after that does get announced
  clock += 20000;
  const c = new Crew(h.mk, me('c', 'Charlie'), o); await c.place(W, L);
  assert.ok(a.feed.some((f) => f.kind === 'join' && f.name === 'Charlie'));
});

test('SupabaseTransport reports drops and rejoins, re-tracking presence each time', async () => {
  let cb = null;
  const ch = { tracked: [], on() { return ch; }, subscribe(f) { cb = f; return ch; }, track(m) { ch.tracked.push(m); return Promise.reject(new Error('socket closed')); },
    untrack() { return Promise.resolve(); }, presenceState() { return {}; }, send() {} };
  const client = { channel: () => ch, removeChannel: () => Promise.resolve() };
  const t = new SupabaseTransport(client), seen = [];
  t.onStatus((s) => seen.push(s));
  const unhandled = []; const onU = (e) => unhandled.push(e); process.on('unhandledRejection', onU);
  try {
    const j = t.join('r', { id: 'me' });
    cb('SUBSCRIBED'); await j;
    cb('CHANNEL_ERROR'); cb('CLOSED'); cb('SUBSCRIBED');
    assert.deepEqual(seen, ['live', 'reconnecting', 'live']);
    assert.equal(ch.tracked.length, 2, 'presence tracked again after the rejoin');
    t.leave(); cb('CHANNEL_ERROR');
    assert.deepEqual(seen, ['live', 'reconnecting', 'live'], 'nothing after leaving');
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(unhandled, [], 'a failed track never throws');
  } finally { process.off('unhandledRejection', onU); }
});

test('quick chat: only the fixed phrases, by number, one every 1.5 s', async () => {
  const h = hub(); let clock = 0;
  const a = new Crew(h.mk, me('a', 'Alpha'), { clock: () => clock }), b = new Crew(h.mk, me('b', 'Bravo'), { clock: () => clock });
  await a.place(W, L); await b.place(W, L);
  const heard = []; b.onChange = (k, d) => { if (k === 'say') heard.push([d.name, d.text]); };
  assert.equal(a.say(0), 'Follow me');
  assert.equal(a.say(1), null, 'too soon');
  clock += 1600; assert.equal(a.say(3), 'Nice line!');
  assert.equal(a.say(9), null); assert.equal(a.say('1'), null);
  b.receive({ type: 'say', i: 42 }, 'a'); b.receive({ type: 'say', i: '<b>' }, 'a'); b.receive({ type: 'say', i: 1.5 }, 'a');
  assert.deepEqual(heard, [['Alpha', 'Follow me'], ['Alpha', 'Nice line!']]);
  assert.deepEqual(h.all.find((t) => t.me.id === 'a' && !t.listening).sent.filter((m) => m.type === 'say'), [{ type: 'say', i: 0 }, { type: 'say', i: 3 }], 'only the number goes over the wire');
  assert.equal(b.feed[0].text, '“Nice line!”');
});
