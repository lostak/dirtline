// Riding together when things go wrong: dropped connections, apps switched, riders arriving late to a
// group run, broadcasts lost, and devices whose clocks disagree.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Crew, groupStart, layFor, Interp, HEAL_MS, QUIET_MS, AWAY_KEEP, CLOCK_TRUST, GHOST_MAX, cleanGhost } from '../src/crew.js';
import { packGhost, unpackGhost } from '../src/online.js';
import { makeFrame } from '../src/geo.js';
import { ghostAt } from '../src/runs.js';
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
  // read 3 s after it came (the phone was loading): how long it lay about is known from the caller's positions, so the gate still drops for both at once
  const I = new Interp(); assert.equal(I.ahead, null); [120, 60, 900, 75, 2300].forEach((lag, i) => I.push({ t: 1000 + i * 200, lat: 50, lon: -122, y: 0, yaw: 0 }, 1000 + i * 200 + 5000 + lag)); assert.equal(I.ahead, 5060, 'the quickest trip');
  const p = { interp: I }; assert.equal(layFor({ c: 2000 }, p, 2000 + 5060 + 3000), 3000); assert.equal(layFor({}, p, 9000), 0, 'an older game says nothing of it'); assert.equal(layFor({ c: 2000 }, null, 9000), 0); assert.equal(layFor({ c: 2000 }, p, 2000 + 5060 + 40000), 0, 'nonsense'); assert.equal(layFor({ c: 2000 }, p, 7000), 0);
  assert.equal(groupStart({ at: now + 12000, in: 15000 }, now, 3000), now + 12000); assert.equal(groupStart({ at: now + 12000 - 90000, in: 15000 }, now, 3000), now + 12000, 'and with a clock that is wrong');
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

// ---------- racing a crew mate's line after a group run ----------
// Alpha's run, recorded every 0.1 s in Alpha's frame: a line heading south-east at 9 m/s, 60 s
function lineIn(frame, lat, lon) {
  const o = frame.toLocal(lat, lon), g = [];
  for (let i = 0; i <= 600; i++) { const t = i * 0.1; g.push(o.x + t * 6, 100 - t * 2, o.z + t * 6.7, -2.4); }
  return g;
}
test("a crew mate's finished line arrives with their time, in your own map's place", async () => {
  const h = hub(); let now = 1e12;
  const o = { now: () => now, later: () => {} };
  const a = new Crew(h.mk, { ...me('a', 'Alpha'), frame: 'teal', jersey: 'red', helmet: 'black', rims: 'gold', bike: 'trail', you: '204115' }, o), b = new Crew(h.mk, me('b', 'Bravo'), o);
  await a.place(W, L); await b.place(W, L);
  a.callGroup('mtb:a-line', 'A-Line'); b.group.joined = true; now += 70000;
  // the two riders' maps are centred 400 m apart (another pin, another link): the line must land on the same ground
  const fa = makeFrame(50.1, -122.9), fb = makeFrame(50.1036, -122.9042);
  const start = { lat: 50.0991, lon: -122.8977 }, line = lineIn(fa, start.lat, start.lon);
  a.finish('mtb:a-line', 60, packGhost(fa, line));
  const row = b.standings()[0];
  assert.equal(row.name, 'Alpha'); assert.equal(row.time, 60);
  assert.ok(row.ghost, 'the line came with the time');
  assert.deepEqual(b.group.results.get('a').look, { frame: 'teal', jersey: 'red', helmet: 'black', rims: 'gold', bike: 'trail', you: '204115' }, 'and how its rider looks');
  const g = unpackGhost(fb, row.ghost);
  for (const t of [0, 13.3, 30, 59.8]) {
    const p = ghostAt(g, t, 0.2), x = line[Math.round(t * 10) * 4], z = line[Math.round(t * 10) * 4 + 2];
    const geoA = fa.toGeo(x, z), want = fb.toLocal(geoA.lat, geoA.lon);
    assert.ok(Math.hypot(p.x - want.x, p.z - want.z) < 0.5, `t=${t}: ${Math.hypot(p.x - want.x, p.z - want.z).toFixed(2)} m off`);
    assert.ok(Math.abs(p.y - (100 - t * 2)) < 0.3, `height at t=${t}`);
  }
  // heading rebuilt from the line itself: south-east-ish (atan2(-dx, -dz) with dx, dz > 0)
  assert.ok(Math.abs(ghostAt(g, 30, 0.2).yaw - Math.atan2(-6, -6.7)) < 0.05);
  // a 60 s run costs ~2.4 kB once; well within one broadcast
  assert.ok(row.ghost.length < 4000, `${row.ghost.length} chars`);
});

test('crew ghosts: repeats fill in a missing line, and odd or huge lines are refused', async () => {
  const h = hub(); let now = 1e12; const later = [];
  const o = { now: () => now, later: (fn) => later.push(fn) };
  const a = new Crew(h.mk, me('a', 'Alpha'), o), b = new Crew(h.mk, me('b', 'Bravo'), o);
  const c = new Crew(h.mk, me('c', 'Charlie'), o);
  await a.place(W, L); await b.place(W, L); await c.place(W, L);
  a.callGroup('k', 'Trail'); b.group.joined = true; c.group.joined = true; now += 70000;
  const fa = makeFrame(W, L), packed = packGhost(fa, lineIn(fa, W, L));
  // an older client's finish (no line) arrives first, then the repeat with the line
  a.send({ type: 'fin', key: 'k', time: 58.25 });
  assert.equal(b.standings()[0].ghost, undefined);
  a.send({ type: 'fin', key: 'k', time: 58.25, g: packed });
  assert.equal(b.standings()[0].ghost, packed, 'the repeat filled the line in');
  assert.equal(b.feed.filter((f) => f.kind === 'fin').length, 1, 'still one finish in the feed');
  a.send({ type: 'fin', key: 'k', time: 58.25 });   // a later copy without it never clears it
  assert.equal(b.standings()[0].ghost, packed);
  // refused: not a packed line, script, or too big
  assert.equal(cleanGhost('<img onerror=x>'), null);
  assert.equal(cleanGhost('50.1,-122.9|abc def'), null);
  assert.equal(cleanGhost(`50.1,-122.9|${'A'.repeat(GHOST_MAX)}`), null);
  assert.equal(cleanGhost(42), null);
  assert.equal(cleanGhost(packed), packed);
  // your own finish carries your line to everyone, both times it is said
  c.finish('k', 61, packed);
  later.forEach((f) => f());
  const sent = h.all.filter((t) => t.me.id === 'c').flatMap((t) => t.sent).filter((m) => m.type === 'fin');
  assert.equal(sent.length, 2); assert.ok(sent.every((m) => m.g === packed));
  assert.equal(b.standings().find((r) => r.name === 'Charlie').ghost, packed);
});

test('the group result is your first finish: a second lap (racing a ghost) changes nothing', async () => {
  const h = hub(); let now = 1e12;
  const o = { now: () => now, later: () => {} };
  const a = new Crew(h.mk, me('a', 'Alpha'), o), b = new Crew(h.mk, me('b', 'Bravo'), o);
  await a.place(W, L); await b.place(W, L);
  a.callGroup('k', 'Trail'); b.group.joined = true; now += 70000;
  assert.ok(a.finish('k', 60));
  const before = h.all.filter((t) => t.me.id === 'a').flatMap((t) => t.sent).filter((m) => m.type === 'fin').length;
  assert.equal(a.finish('k', 52), null, 'not a group finish (no second group reward either)');
  assert.equal(b.standings()[0].time, 60);
  assert.equal(h.all.filter((t) => t.me.id === 'a').flatMap((t) => t.sent).filter((m) => m.type === 'fin').length, before, 'nothing re-sent');
});

// Seen live (3 riders on Supabase): a rider whose presence never reached one of the others showed there as
// "Rider". Their states arrive, so we ask them who they are, and keep them while they keep sending.
test("a rider heard but not listed is asked who they are, kept while sending, and dropped when quiet", async () => {
  const h = hub(); let clock = 0;
  const o = { now: () => 1e12 + clock, clock: () => clock, later: () => {} };
  const a = new Crew(h.mk, me('a', 'Alpha'), o), b = new Crew(h.mk, me('b', 'Bravo'), o);
  const c = new Crew(h.mk, { id: 'c', name: 'Charlie', jersey: 'red', frame: 'green' }, o);
  await a.place(W, L); await b.place(W, L); await c.place(W, L);
  a.callGroup('k', 'Trail');
  c.t.listen(true);                                   // c's presence is lost: a and b drop c from the list
  assert.equal(a.peers.has('c'), false);
  clock += 200; c.lastSend = -Infinity; c.tick({ lat: W, lon: L, y: 1000, yaw: 0, speed: 5 });
  const pc = a.peers.get('c');
  assert.ok(pc, 'c is drawn from their states');
  assert.equal(pc.name, 'Charlie', 'named by their answer, not "Rider"');
  assert.equal(pc.jersey, 'red'); assert.equal(pc.frame, 'green');
  const asks = () => h.all.filter((t) => t.me.id === 'a').flatMap((t) => t.sent).filter((m) => m.type === 'who').length;
  assert.equal(asks(), 1, 'asked once');
  // answered: later states don't ask again
  for (let i = 0; i < 5; i++) { clock += 200; c.lastSend = -Infinity; c.tick({ lat: W + i * 1e-5, lon: L, y: 1000, yaw: 0, speed: 5 }); }
  assert.equal(asks(), 1);
  // another rider joining (a presence change) must not wipe c while c keeps sending (that would restart c's smoothing)
  const d = new Crew(h.mk, me('d', 'Delta'), o); await d.place(W, L);
  assert.equal(a.peers.get('c'), pc, 'same entry, smoothing kept');
  // c goes quiet: no longer drawn, and gone from the list
  clock += 13000;
  assert.deepEqual(a.riders().map((r) => r.id), []);
  assert.equal(a.peers.has('c'), false);
  // if the answer is lost, ask again (not every state: at most every 4 s)
  const e = new Crew(h.mk, me('e', 'Echo'), o); await e.place(W, L);
  e.t.listen(true); e.t.drop = false;
  const ce = h.all.find((t) => t.me.id === 'e' && t === e.t);
  const realSend = ce.send.bind(ce); ce.send = (m) => { if (m.type !== 'me') realSend(m); };
  for (let i = 0; i < 30; i++) { clock += 200; e.lastSend = -Infinity; e.tick({ lat: W, lon: L, y: 1000, yaw: 0, speed: 5 }); }
  assert.equal(a.peers.get('e').name, 'Rider');
  const askedE = h.all.filter((t) => t.me.id === 'a').flatMap((t) => t.sent).filter((m) => m.type === 'who' && m.to === 'e').length;
  assert.ok(askedE >= 2 && askedE <= 3, `asked ${askedE} times in 6 s`);
  ce.send = realSend; clock += 4000; e.lastSend = -Infinity; e.tick({ lat: W, lon: L, y: 1000, yaw: 0, speed: 5 });
  assert.equal(a.peers.get('e').name, 'Echo');
  // junk in an answer is ignored
  a.receive({ type: 'me', me: { name: 42 } }, 'e'); assert.equal(a.peers.get('e').name, 'Echo');
});
