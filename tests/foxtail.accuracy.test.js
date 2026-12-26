// Foxtail (src/foxtail.js): who has the tail, whose seconds count, what every rider reads, how a crew keeps it in step (src/crew.js), and
// how the tail itself hangs and swings (src/foxbrush.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { FOX, Fox, cleanFox, canJoinFox, foxRows, foxWords, foxNews } from '../src/foxtail.js';
import { BRUSH, Swing, thick } from '../src/foxbrush.js';
import { Crew } from '../src/crew.js';
import { Progress } from '../src/progress.js';

const name = (id) => (id === 'a' ? 'Ann' : { b: 'Bo', c: 'Cy' }[id]), R = (x, o = {}) => ({ x, y: 0, z: 0, down: false, here: true, hops: 0, ...o }), L = FOX.LOBBY;
// a game of these riders that has just begun, with the tail on the first of them
function on(ids, now = L) { const g = new Fox('g', ids[0], 0); for (const id of ids.slice(1)) g.join(id, 1); assert.ok(g.tick(now)); assert.equal(g.ph, 'fox'); g.give(ids[0], now, FOX.HEAD); return g; }
const at = (o) => new Map(Object.entries(o));
// rides on for ms, everyone where f says, looked at every 250 ms
const ride = (g, from, ms, f) => { let t = from; for (; t < from + ms; t += 250) { g.see(t, at(f(t - from))); g.tick(t); } return t; };

test('the tail changes hands within reach, after the head start, and not straight back', () => {
  const g = on(['a', 'b']); let t = ride(g, L, FOX.HEAD, () => ({ a: R(0), b: R(2) })); assert.equal(g.tail, 'a', 'a head start');
  assert.ok(g.see(t, at({ a: R(0), b: R(2) }))); assert.equal(g.tail, 'b'); t = ride(g, t + 250, FOX.SAFE - 500, () => ({ a: R(0), b: R(2) })); assert.equal(g.tail, 'b', 'not straight back'); g.see(t + 250, at({ a: R(0), b: R(2) })); assert.equal(g.tail, 'a');
  const far = on(['a', 'b']), late = L + FOX.HEAD; far.see(late, at({ a: R(0), b: R(FOX.REACH + 0.1) })); assert.equal(far.tail, 'a'); far.see(late + 250, at({ a: R(0), b: R(FOX.REACH - 0.1) })); assert.equal(far.tail, 'b');
  // the nearest gets it; not one who lies on the ground, sits on a lift, or rides on the bridge above
  const h = on(['a', 'b', 'c']); h.see(late, at({ a: R(0), b: R(1, { down: true }), c: R(1, { here: false }) })); assert.equal(h.tail, 'a'); h.see(late + 250, at({ a: R(0), b: R(1, { y: 9 }), c: R(3.5) })); assert.equal(h.tail, 'c');
  const y = on(['a', 'b']); y.see(late, at({ a: R(0), b: R(2, { y: 2.5 }) })); assert.equal(y.tail, 'b', 'their ground is not quite ours');
});

test('seconds count only while somebody is after you, and most seconds win', () => {
  const g = on(['a', 'b']); let t = ride(g, L, 10000, () => ({ a: R(0), b: R(100) })); assert.equal(g.tell(t).p[0][0], 'a'); assert.equal(g.tell(t).p[0][1], Math.floor((10000 - 250) / 100));
  t = ride(g, t, 20000, () => ({ a: R(0), b: R(500) })); assert.ok(g.p.get('a') <= 10000, 'nobody near: nothing'); assert.equal(g.tell(t).runs, 0);
  // near the edge it does not come and go
  g.see(t, at({ a: R(0), b: R(FOX.NEAR - 1) })); const n = g.n; g.see(t + 250, at({ a: R(0), b: R(FOX.NEAR + 5) })); assert.equal(g.runs, true); assert.equal(g.n, n); g.see(t + 500, at({ a: R(0), b: R(FOX.GONE + 1) })); assert.equal(g.runs, false);
  t += 750; g.see(t, at({ a: R(0), b: R(1) })); assert.equal(g.tail, 'b'); const end = L + FOX.TIME; ride(g, t + 250, end - t, () => ({ a: R(20), b: R(0) })); assert.equal(g.ph, 'over'); assert.equal(g.win, 'b');
  const s = cleanFox(g.tell(end)); assert.ok(s.p[0][1] * 100 > s.p[1][1] * 100 && s.p[0][1] + s.p[1][1] <= FOX.TIME / 100); assert.equal(g.tick(end + 1e6), false);
  // nobody was ever after the fox: a draw
  const d = on(['a', 'b']); ride(d, L, FOX.TIME + 500, () => ({ a: R(0), b: R(900) })); assert.equal(d.ph, 'over'); assert.equal(d.win, null);
});

test('a fall, a lift, "Ride to" or going home gives the tail away; being set down next to the fox does not get it', () => {
  const T = L + 1000, all = (a) => at({ a, b: R(60), c: R(40) });
  for (const [what, r] of [['a fall', R(0, { down: true })], ['a lift', R(0, { here: false })], ['set down elsewhere', R(5000, { hops: 1 })]]) { const g = on(['a', 'b', 'c']); g.see(T, all(R(0))); assert.ok(g.see(T + 250, all(r)), what); assert.equal(g.tail, 'c', `${what}: to the nearest`); }
  const gone = on(['a', 'b', 'c']); gone.see(T, all(R(0))); gone.see(T + 250, at({ b: R(60), c: R(40) })); assert.equal(gone.tail, 'c'); assert.ok(gone.quit('c', T + 300)); assert.equal(gone.tail, 'b'); assert.ok(gone.quit('a', T + 300)); assert.equal(gone.ph, 'over', 'nobody left to ride with');
  // everyone is down: it stays, and the clock does not count
  const g = on(['a', 'b']); g.see(T, at({ a: R(0), b: R(50) })); assert.equal(g.runs, true); assert.ok(g.see(T + 250, at({ a: R(0, { down: true }), b: R(50, { down: true }) }))); assert.equal(g.tail, 'a'); assert.equal(g.runs, false);
  const hop = on(['a', 'b']), late = L + FOX.HEAD; hop.see(late, at({ a: R(0), b: R(900) })); hop.see(late + 250, at({ a: R(0), b: R(2, { hops: 1 }) })); assert.equal(hop.tail, 'a'); let t = ride(hop, late + 500, FOX.WAIT - 500, () => ({ a: R(0), b: R(2, { hops: 1 }) })); assert.equal(hop.tail, 'a'); hop.see(t + 250, at({ a: R(0), b: R(2, { hops: 1 }) })); assert.equal(hop.tail, 'b');
});

test('the lobby: two at least, late but not too late, who starts is anyone', () => {
  const one = new Fox('g', 'a', 0); assert.ok(one.tick(L)); assert.equal(one.ph, 'over'); assert.equal(one.win, null); assert.equal(foxWords(cleanFox(one.tell(L)), 'a', name), 'Foxtail: nobody to ride with');
  const g = on(['a', 'b']), last = L + FOX.TIME - FOX.LATE; assert.ok(g.join('c', last)); assert.equal(g.join('d', last + 1), false); assert.equal(g.join('c', last), false);
  assert.equal(canJoinFox({ ph: 'fox' }, FOX.LATE), true); assert.equal(canJoinFox({ ph: 'fox' }, FOX.LATE - 1), false); assert.equal(canJoinFox({ ph: 'lobby' }, 1), true); assert.equal(canJoinFox({ ph: 'over' }, 9e9), false);
  const full = new Fox('g', 'r0', 0); for (let i = 1; i < 12; i++) full.join('r' + i, 1); assert.equal(full.p.size, FOX.MAX);
  const first = {}; for (let i = 0; i < 300; i++) { const q = new Fox('game' + i * 7, 'a', 0); q.join('b', 1); q.join('c', 1); q.tick(L); first[q.tail] = (first[q.tail] || 0) + 1; } for (const id of 'abc') assert.ok(first[id] > 60, JSON.stringify(first));
});

test('what is not a game of Foxtail is thrown away', () => {
  const g = on(['a', 'b']); g.see(L + 250, at({ a: R(0), b: R(50) })); const s = JSON.parse(JSON.stringify(g.tell(L + 1000))); assert.deepEqual(cleanFox(s), { id: 'g', n: g.n, k: 'fox', ph: 'fox', left: FOX.TIME - 1000, win: null, tail: 'a', safe: FOX.HEAD - 1000, runs: 1, p: [['a', 0], ['b', 0]] });
  for (const bad of [null, 'x', {}, { ...s, k: 'jam' }, { ...s, ph: 'jam' }, { ...s, left: -1 }, { ...s, left: 1e9 }, { ...s, n: 0.5 }, { ...s, tail: 'zz' }, { ...s, tail: null }, { ...s, safe: 1e6 }, { ...s, runs: 2 }, { ...s, p: [] }, { ...s, p: [['a', -1]] }, { ...s, p: [['a', 1e5]] }, { ...s, p: [['a', 1], ['a', 2]] }, { ...s, p: 'ab' }]) assert.equal(cleanFox(bad), null, JSON.stringify(bad));
  assert.equal(JSON.stringify(cleanFox({ ...s, win: '<b>', x: '<b>' })).includes('<b>'), false);
});

test('words, rows and news for each rider', () => {
  const g = new Fox('g', 'a', 0), s = (now) => cleanFox(g.tell(now)); assert.equal(foxWords(s(0), 'a', name), 'Foxtail: waiting for riders'); assert.equal(foxWords(s(0), 'b', name), 'Ann calls a game of Foxtail'); g.join('b', 1); assert.equal(foxWords(s(1), 'b', name), 'Foxtail: 2 riders are in');
  let was = s(1); g.tick(L); g.give('a', L, FOX.HEAD); let now = s(L); assert.equal(foxNews(was, now, 'a'), 'got'); assert.equal(foxNews(was, now, 'b'), 'moved'); assert.equal(foxNews(was, now, 'c'), null);
  assert.equal(foxWords(now, 'a', name), 'You have the tail. Get away!'); assert.equal(foxWords(now, 'b', name), 'Ann has the tail and a head start'); assert.equal(foxWords(now, 'b', name, FOX.HEAD), 'Catch Ann!'); assert.equal(foxWords(now, 'c', name), 'Ann has the tail'); assert.equal(foxWords(now, 'a', name, FOX.HEAD), 'Nobody near: your clock stopped');
  g.see(L, at({ a: R(0), b: R(30) })); g.see(L + 1000, at({ a: R(0), b: R(30) })); now = s(L + 1000); assert.equal(foxWords(now, 'a', name, FOX.HEAD), 'Keep the tail!'); assert.deepEqual(foxRows(now, 0), [['a', 1], ['b', 0]]); assert.deepEqual(foxRows(now, 2000), [['a', 3], ['b', 0]]); assert.deepEqual(foxRows(now, 1e9), [['a', 4], ['b', 0]], 'unheard for long: it does not run on');
  was = now; g.give('b', L + 2000); now = s(L + 2000); assert.equal(foxNews(was, now, 'a'), 'lost'); assert.equal(foxNews(was, now, 'b'), 'got'); assert.equal(foxNews(now, now, 'b'), null);
  was = now; g.tick(L + FOX.TIME); now = s(L + FOX.TIME); assert.equal(foxNews(was, now, 'a'), 'win'); assert.equal(foxNews(was, now, 'b'), 'end'); assert.equal(foxWords(now, 'a', name), 'You win with 1 second!'); assert.equal(foxWords(now, 'b', name), 'Ann wins with 1 second');
});

function hub() {
  const rooms = new Map(), emit = (r) => { for (const t of rooms.get(r) || []) t.peerFns.forEach((f) => f([...rooms.get(r)].filter((o) => o !== t).map((o) => o.me))); }, net = { drop: () => false };
  net.make = () => ({ fns: [], peerFns: [],
    async join(room, me) { this.room = room; this.me = me; if (!rooms.has(room)) rooms.set(room, new Set()); rooms.get(room).add(this); emit(room); },
    listen() {}, update(me) { this.me = me; emit(this.room); }, onMessage(f) { this.fns.push(f); }, onPeers(f) { this.peerFns.push(f); },
    send(m) { if (net.drop(m)) return; for (const o of rooms.get(this.room) || []) if (o !== this && (!m.to || m.to === o.me.id)) o.fns.forEach((f) => f({ ...JSON.parse(JSON.stringify(m)), from: this.me.id }, this.me.id)); },
    leave() { const r = rooms.get(this.room); if (r) { r.delete(this); emit(this.room); } } }); return net;
}
test('a crew plays it: caught by riding, lost by falling, the same on every screen though messages get lost', async () => {
  const net = hub(), clock = { t: 1000 }, all = ['a', 'b', 'c'].map((id) => new Crew(net.make, { id, name: id }, { mesh: false, clock: () => clock.t })), [A, B, C] = all, LAT = 50.1, M = 1 / 111320; for (const r of all) await r.setCrew('ABCDEF', LAT, -122.9);
  const pos = { a: 0, b: 30, c: 80 }, off = {}, pose = (id) => ({ lat: LAT + pos[id] * M, lon: -122.9, y: 700, yaw: 0, speed: 8, pitch: 0, lean: 0, crashed: false, air: false, lift: false, crouch: 0, ...off[id] });
  const pass = (ms) => { for (let k = 0; k < ms; k += 50) { clock.t += 50; for (const r of all) r.tick(pose(r.me.id)); if (k % 250 === 0) for (const r of all) r.tickBike(); } }, same = () => { for (const r of all) { assert.equal(r.bike.s.tail, A.bike.s.tail); assert.equal(r.bike.s.ph, A.bike.s.ph); } };
  pass(2000); A.callBike('fox'); assert.equal(B.gameKind(), 'fox'); assert.equal(B.callBike(), null); B.joinBike(); C.joinBike(); assert.ok(C.inBike()); pass(L + 250); same(); assert.equal(B.bike.s.ph, 'fox');
  A.bike.game.give('a', clock.t, 0); pos.b = 30; pass(1000); same(); assert.equal(A.bike.s.tail, 'a'); pos.b = 20; pass(300); pos.b = 10; pass(300); pos.b = 2; pass(1000); same(); assert.equal(C.bike.s.tail, 'b', 'ridden up to');
  off.b = { crashed: true }; net.drop = (m) => m.type === 'fox'; pass(1000); net.drop = () => false; assert.equal(C.bike.s.tail, 'b', 'not heard yet'); pass(2600); same(); assert.equal(C.bike.s.tail, 'a', 'the nearest picks it up'); off.b = {}; pos.b = 60;
  pos.a = 900; pass(600); same(); assert.equal(A.bike.s.tail, 'c', '"Ride to" with the tail on: it stays behind'); assert.equal(A.hops, 1);
  B.send({ type: 'fox', s: { ...B.bike.s, n: 9999, tail: 'b' } }); assert.equal(C.bike.s.tail, 'c', 'only the caller keeps the score');
  pass(FOX.TIME); for (const r of all) { assert.equal(r.bike.s.ph, 'over'); assert.equal(r.bike.s.win, 'c'); assert.deepEqual(r.bike.s.p, A.bike.s.p); } pass(FOX.SHOW + 500); for (const r of all) assert.equal(r.bike, null); assert.ok(B.callBike('jam'));
});

test('it goes into your numbers', () => {
  const p = new Progress(); assert.deepEqual(p.fox(20, true).map((a) => a.id), ['fox1']); assert.deepEqual(p.fox(64, false).map((a) => a.id), ['fox2']); p.fox(5, false); assert.deepEqual([p.stats.foxBest, p.stats.foxWins, p.stats.foxes], [64, 1, 3]);
});

test('the tail hangs when you stand, streams when you ride, and never drags on the wheel or tears', () => {
  const back = [0, 0, 1], end = (s) => [s.p[(BRUSH.N - 1) * 3], s.p[(BRUSH.N - 1) * 3 + 1], s.p[(BRUSH.N - 1) * 3 + 2]], whole = (s) => { for (let i = 1; i < BRUSH.N; i++) assert.ok(Math.abs(Math.hypot(...[0, 1, 2].map((k) => s.p[i * 3 + k] - s.p[i * 3 - 3 + k])) - BRUSH.SEG) < 0.03, `joint ${i}`); };
  const s = new Swing(); for (let i = 0; i < 240; i++) s.step(1 / 60, [0, 1, 0], back); const still = end(s); whole(s); assert.ok(still[1] < 1 && still[1] >= 1 - BRUSH.SAG - 0.04 && still[2] > 0.2, `${still}`);
  for (let i = 1; i <= 240; i++) s.step(1 / 60, [0, 1, -12 * i / 60], back); whole(s); const run = end(s); assert.ok(run[2] + 48 > 0.45 && run[1] > still[1] + 0.05, `${run}`);
  // a slow frame rate gives the same tail; being set down elsewhere does not stretch it across the map
  const a = new Swing(), b = new Swing(); for (let i = 0; i <= 120; i++) a.step(1 / 60, [0, 1, -8 * i / 60], back); for (let i = 0; i <= 40; i++) b.step(1 / 20, [0, 1, -8 * i / 20], back); const [ea, eb] = [end(a), end(b)]; assert.ok(Math.hypot(ea[0] - eb[0], ea[1] - eb[1], ea[2] - eb[2]) < 0.12, `${ea} ${eb}`);
  s.step(1 / 60, [500, 40, 500], back); whole(s); assert.ok(Math.hypot(end(s)[0] - 500, end(s)[2] - 500) < 0.7); s.step(5, [500.5, 40, 500], back); whole(s); assert.ok([...s.p].every(Number.isFinite));
  assert.ok(thick(0) < 0.3 && thick(0.45) === 1 && thick(1) === 0 && thick(0.9) < 0.8);
});
