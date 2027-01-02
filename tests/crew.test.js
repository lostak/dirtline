import test from 'node:test';
import assert from 'node:assert/strict';
import { Crew, encodeState, decodeState, cellOf, cellFor, roomFor, makeInvite, validInvite, cleanInvite, Interp, DELAY, EXTRAP, ROLL, REACTIONS, cleanStart } from '../src/crew.js';
import { routeOf } from '../src/runs.js';
import { makeFrame } from '../src/geo.js';

// In-memory hub standing in for Supabase Realtime: rooms with presence and broadcast.
function hub() {
  const rooms = new Map();
  // listen-only members (neighbouring-cell ears) hear everything but aren't in the presence list
  const emit = (room) => { const r = rooms.get(room); if (r) for (const t of r) t.peerFns.forEach((f) => f([...r].filter((o) => o !== t && !o.listening).map((o) => o.me))); };
  return () => {
    const t = { fns: [], peerFns: [], sent: 0,
      async join(room, me, o = {}) { this.room = room; this.me = me; this.listening = !!o.listen; if (!rooms.has(room)) rooms.set(room, new Set()); rooms.get(room).add(this); emit(room); },
      listen(on) { this.listening = on; emit(this.room); },
      send(m) { this.sent++; for (const o of rooms.get(this.room) || []) if (o !== this) o.fns.forEach((f) => f({ ...m, from: this.me.id }, this.me.id)); },
      update(me) { this.me = me; emit(this.room); },
      onMessage(f) { this.fns.push(f); }, onPeers(f) { this.peerFns.push(f); },
      leave() { const r = rooms.get(this.room); if (r) { r.delete(this); emit(this.room); } } };
    return t;
  };
}
const me = (id, name) => ({ id, name, frame: 'orange', jersey: 'blue' });

test('state survives the wire, garbage does not', () => {
  const s = { lat: 50.1005123, lon: -122.9555456, y: 1234.567, yaw: 1.2345, speed: 12.34, pitch: 0.1, lean: -0.2, crashed: false, air: true, crouch: 0.3 };
  const d = decodeState(JSON.parse(JSON.stringify(encodeState(s, 1234.5))));
  assert.ok(Math.abs(d.lat - s.lat) < 1e-6 && Math.abs(d.lon - s.lon) < 1e-6);
  assert.equal(d.air, true); assert.equal(d.crashed, false); assert.equal(d.t, 1235);
  assert.ok(JSON.stringify(encodeState(s, 1)).length < 100);
  assert.equal(decodeState([1, 2]), null);
  assert.equal(decodeState([1, 95, 0, 0, 0, 0, 0, 0, 0]), null);
  assert.equal(decodeState('x'), null);
});

test('public rooms are map cells with hysteresis; crews are invite codes', () => {
  assert.equal(cellOf(50.1005, -122.9555), '501_-1230');
  const c = cellOf(50.1005, -122.9555);
  // just over the edge: stays; well over: switches
  assert.equal(cellFor(c, 50.105, -122.9555), c);
  assert.equal(cellFor(c, 50.25, -122.9555), '502_-1230');
  assert.equal(roomFor({ cell: c }), 'pub-501_-1230');
  assert.equal(roomFor({ cell: c, crew: 'ABC234' }), 'crew-ABC234');
  const code = makeInvite(); assert.ok(validInvite(code), code);
  assert.equal(validInvite('ABCDE1'), false);   // 1 is not in the alphabet (looks like I)
  assert.equal(cleanInvite(' abc-234 '), 'ABC234');
});

test('interpolation blends between snapshots, coasts briefly, then holds the last pose', () => {
  const it = new Interp();
  const at = (t, dLat) => ({ t, lat: 50 + dLat, lon: -122, y: 1000, yaw: 0, pitch: 0, lean: 0 });
  it.push(at(0, 0), 0); it.push(at(100, 1e-5), 100);
  const m = it.raw(50);
  assert.ok(Math.abs(m.z - 0.5566) < 0.001, `halfway is 0.56 m north, got ${m.z}`);
  // past the newest snapshot it carries on at the last velocity (1.11 m per 100 ms)...
  assert.ok(Math.abs(it.raw(200).z - 2.2264) < 0.001);
  // ...but only for EXTRAP ms, then it comes to rest, and holds
  assert.equal(it.raw(100 + EXTRAP + ROLL).z, it.raw(100 + EXTRAP + 5000).z); assert.ok(it.raw(100 + EXTRAP + 50).z > it.raw(100 + EXTRAP).z);
  assert.equal(it.push(at(50, 9), 160), false, 'late packet ignored');
  assert.equal(it.buf.length, 2);
});

test('two riders see each other, and only send when someone is watching', async () => {
  const mk = hub(); let clock = 0;
  const a = new Crew(mk, me('a', 'LoamyFox42'), { clock: () => clock });
  const b = new Crew(mk, me('b', 'DustyElk11'), { clock: () => clock });
  await a.place(50.1005, -122.9555);
  const pose = { lat: 50.1005, lon: -122.9555, y: 1200, yaw: 0, speed: 8 };
  a.tick(pose); assert.equal(a.t.sent, 0, 'alone: nothing sent');
  await b.place(50.1012, -122.9561);   // another pin, same mountain
  assert.equal(a.room, b.room);
  assert.equal(a.count, 2); assert.equal(b.peers.get('a').name, 'LoamyFox42');
  for (let i = 0; i < 10; i++) { clock += 170; a.tick({ ...pose, lat: pose.lat + i * 1e-5 }); }
  assert.ok(a.t.sent >= 9, `${a.t.sent} sent`);
  const rs = b.riders(clock + DELAY);
  assert.equal(rs.length, 1); assert.equal(rs[0].name, 'LoamyFox42');
  assert.ok(Math.abs(rs[0].s.lat - (pose.lat + 9e-5)) < 2e-5);
  // standing still drops to 1 Hz
  for (let i = 0; i < 30; i++) { clock += 100; a.tick({ ...pose, speed: 0 }); }
  const before = a.t.sent; for (let i = 0; i < 30; i++) { clock += 100; a.tick({ ...pose, speed: 0 }); }
  assert.ok(a.t.sent - before <= 4, `${a.t.sent - before} sends while idle`);
  // a rider that goes quiet stops being drawn
  assert.equal(b.riders(clock + 20000).length, 0);
  // renaming reaches the other rider
  a.rename('RootyLynx77'); assert.equal(b.peers.get('a').name, 'RootyLynx77');
  // leaving
  a.leave(); assert.equal(b.peers.size, 0);
  assert.ok(b.feed.some((f) => f.kind === 'leave'));
});

test('crews are private: same code, same room, wherever you are', async () => {
  const mk = hub();
  const a = new Crew(mk, me('a', 'A1x')), b = new Crew(mk, me('b', 'B1x')), c = new Crew(mk, me('c', 'C1x'));
  await a.place(50.1, -122.9); await b.place(50.1, -122.9); await c.place(50.1, -122.9);
  assert.equal(a.count, 3);
  const code = makeInvite();
  await a.setCrew(code, 50.1, -122.9); await b.setCrew(code, 39.88, -105.76);
  assert.equal(a.count, 2); assert.equal(c.count, 1);
  assert.equal(a.room, `crew-${code}`);
  // moving does not drop you out of a crew
  await a.place(39.0, -100.0); assert.equal(a.room, `crew-${code}`);
  await a.setCrew(null, 50.1, -122.9); assert.equal(a.room, c.room);
});

test('group runs: shared start time, finish order, guards', async () => {
  const mk = hub(); let now = 1e12;
  const opts = { now: () => now };
  const a = new Crew(mk, me('a', 'Alpha'), opts), b = new Crew(mk, me('b', 'Bravo'), opts), c = new Crew(mk, me('c', 'Charlie'), opts);
  for (const x of [a, b, c]) await x.place(50.1, -122.9);
  const g = a.callGroup('mtb:a-line', 'A-Line');
  assert.equal(b.group.at, g.at); assert.equal(b.group.by, 'Alpha'); assert.equal(b.group.joined, false);
  b.group.joined = true; c.group.joined = true;
  now = g.at + 70000;
  b.finish('mtb:a-line', 64.2); a.finish('mtb:a-line', 61.5); c.finish('mtb:other', 50);
  assert.deepEqual(a.standings().map((r) => r.name), ['Alpha', 'Bravo']);
  assert.deepEqual(c.standings().map((r) => r.name), ['Alpha', 'Bravo']);   // c finished a different trail
  assert.ok(a.standings()[0].you);
  // a stale or far-future call is ignored; so is a bad finish time
  const before = c.group;
  c.receive({ type: 'group', key: 'mtb:x', name: 'X', at: now + 3600e3 }, 'b'); assert.equal(c.group, before);
  c.receive({ type: 'fin', key: 'mtb:a-line', time: -1 }, 'a'); assert.equal(c.standings().length, 2);
});

test('reactions only from the fixed set', async () => {
  const mk = hub(); const a = new Crew(mk, me('a', 'Alpha')), b = new Crew(mk, me('b', 'Bravo'));
  await a.place(1, 1); await b.place(1, 1);
  const seen = []; b.onChange = (k, d) => { if (k === 'react') seen.push(d.e); };
  a.react(REACTIONS[0]); a.react('<script>');
  assert.deepEqual(seen, [REACTIONS[0]]);
});

test('a failed join closes its channel and a retry of the same room joins', async () => {
  let n = 0; const left = [];
  const mk = () => { const id = ++n; return { onMessage() {}, onPeers() {}, send() {}, update() {}, leave() { left.push(id); },
    async join() { if (id === 1) throw new Error('TIMED_OUT'); } }; };
  const a = new Crew(mk, me('a', 'Alpha'));
  await assert.rejects(a.place(50.1, -122.9));
  assert.deepEqual(left, [1]);
  assert.equal(a.room, null);
  await a.place(50.1, -122.9);
  assert.ok(a.room && a.t);
});

test('a group run carries the field its riders race: the same to everybody, also to one who comes late, and nonsense is dropped', async () => {
  const mk = hub(); let now = 1e12; const o = { now: () => now, later: () => {} }, W2 = 50.15, L2 = -122.95;
  const a = new Crew(mk, { id: 'a', name: 'Alpha' }, o), b = new Crew(mk, { id: 'b', name: 'Bravo' }, o); await a.place(W2, L2); await b.place(W2, L2);
  const f = { n: 3, ref: 91.237, seed: 'q7' }; a.callGroup('mtb:a-line', 'A-Line', undefined, f);
  assert.deepEqual(a.group.field, b.group.field); assert.deepEqual(b.group.field, { n: 3, ref: 91.24, seed: 'q7' });
  const c = new Crew(mk, { id: 'c', name: 'Cass' }, o); await c.place(W2, L2); if (c.group) assert.deepEqual(c.group.field, a.group.field);
  now += 2e6; a.callGroup('mtb:a-line', 'A-Line'); assert.equal(b.group.field, null, 'called without a field');
  now += 2e6; a.callGroup('mtb:a-line', 'A-Line', undefined, { n: 5000, ref: 90, seed: 'x' }); assert.equal(b.group.field, null);
});

test('a group run on one of two trails of the same name takes everyone to the same one', async () => {
  const mk = hub(); let now = 1e12; const opts = { now: () => now }, a = new Crew(mk, me('a', 'Alpha'), opts), b = new Crew(mk, me('b', 'Bravo'), opts); for (const x of [a, b]) await x.place(50.1, -122.9);
  // each lists the nearest first, and they stand by different pieces of it
  const long = { kind: 'mtb', name: 'Blue Velvet', pts: [{ x: -320, z: 1476 }] }, short = { kind: 'mtb', name: 'Blue Velvet', pts: [{ x: 288, z: 2538 }] }, other = { kind: 'mtb', name: 'A-Line', pts: [{ x: -320, z: 1476 }] }, keyOf = (r) => `${r.kind}:${r.name.toLowerCase()}`, F = makeFrame(50.1, -122.9), G = makeFrame(50.11, -122.95);
  const g0 = F.toGeo(-320, 1476); a.callGroup('mtb:blue velvet', 'Blue Velvet', undefined, null, null, [g0.lat, g0.lon]);
  for (const [f, list] of [[F, [short, other, long]], [G, [short, other, long].map((r) => { const g = F.toGeo(r.pts[0].x, r.pts[0].z); return { ...r, pts: [G.toLocal(g.lat, g.lon)], of: r }; })]]) { const r = routeOf(list, keyOf, b.group.key, f.toLocal(...b.group.start)); assert.equal(r.of || r, long); }
  assert.equal(routeOf([short, long], keyOf, 'mtb:blue velvet'), short, 'an older version sends no start: the first, as before'); assert.equal(routeOf([other], keyOf, 'mtb:blue velvet', { x: 0, z: 0 }), null);
  const c = new Crew(mk, me('c', 'Cleo'), opts); await c.place(50.1, -122.9); if (c.group) assert.deepEqual(c.group.start, a.group.start);
  for (const bad of [null, 'x', [1], [91, 0], [0, 181], [NaN, 0], [1, 2, 3], ['1', 2]]) assert.equal(cleanStart(bad), null); assert.deepEqual(cleanStart([50.12345678, -122.5]), [50.123457, -122.5]);
});

test('a snowball goes to everybody here, whom it met too, and nobody can throw a storm of them', async () => {
  let t = 1e6; const mk = hub(), a = new Crew(mk, me('a', 'Alpha')), b = new Crew(mk, me('b', 'Bravo')), c = new Crew(mk, me('c', 'Cleo')); for (const x of [a, b, c]) { x.clock = () => t; await x.place(1, 1); }
  const got = []; for (const [w, x] of [['b', b], ['c', c]]) x.onChange = (k, d) => { if (k === 'ball' || k === 'hit') got.push([w, k, d.id, d.i, k === 'ball' ? d.g : d.w]); };
  a.ball({ lat: 1, lon: 1, h: 1.4, v: [1, 2, 3], i: 7, g: 'b' }); a.ballHit(7, 'b'); a.ballHit(7, 'nobody');
  assert.deepEqual(got.sort(), [['b', 'ball', 'a', 7, 'b'], ['b', 'hit', 'a', 7, 'b'], ['c', 'ball', 'a', 7, 'b'], ['c', 'hit', 'a', 7, 'b']]);
  got.length = 0; for (let i = 0; i < 50; i++) { t += 20; a.ball({ lat: 1, lon: 1, h: 1, v: [0, 0, 0], i, g: null }); } assert.ok(got.filter((g) => g[0] === 'b').length <= 2, `${got.length / 2} in a second`);
});
