// The day's card (src/crewday.js, src/daycard.js): what is counted while riding together, that everybody gets the same card, who wins
// what, and that the lines land where they were ridden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, SUMS, NONE, AWARDS, CrewDay, Line, awards, cleanSums, packSums, sumWords, timeWords, dayLine } from '../src/crewday.js';
import { CARD, lineTones, viewOf, fillIn, guessWoods, wears, laid, beside } from '../src/daycard.js';
import { Crew } from '../src/crew.js';

const M = 111320, LAT = 50.1, LON = -122.95, KX = M * Math.cos(LAT * Math.PI / 180);
const at = (x, z, o = {}) => ({ lat: LAT - z / M, lon: LON + x / KX, y: 1000, yaw: 0, speed: 0, air: false, crashed: false, lift: false, ...o });
const wall = () => { const c = { t: 1.8e12 }; return { c, now: () => c.t }; };
const who = (id, name = id) => ({ id, name, jersey: 'red' });

test('what you do is counted only while somebody rides with you, and right', () => {
  const D = new CrewDay({ now: wall().now }); let t = 0, x = 0; const ride = (secs, v, down = 0) => { for (let i = 0; i < secs * 60; i++) { t += 1000 / 60; x += v / 60; y -= down / 60; D.step(t, at(x, 0, { y, speed: v }), 0); } }; let y = 1000;
  ride(10, 10, 1); assert.deepEqual(packSums(D.me), packSums(NONE()), 'alone: nothing');
  D.meet(t, [who('b')]); ride(20, 10, 1);
  assert.ok(Math.abs(D.me.dist - 200) < 1, `${D.me.dist} m`); assert.ok(Math.abs(D.me.down - 20) <= DAY.STEP + 0.1, `${D.me.down} m down`); assert.equal(D.me.top, 10);
  // small ups and downs are not a descent
  const was = D.me.down; for (let i = 0; i < 600; i++) { t += 16; D.step(t, at(x, 0, { y: y + 0.4 * Math.sin(i), speed: 0 }), 0); } assert.ok(D.me.down - was <= 1.5, `${D.me.down - was} m from rollers`);
});

test('a flight is as long as the ground it passed over; one that ends in a crash, or in being set down elsewhere, is none', () => {
  const D = new CrewDay({ now: wall().now }); D.meet(0, [who('b')]); let t = 0; const go = (x, o, hops = 0) => D.step((t += 16), at(x, 0, { speed: 9, ...o }), hops);
  go(0); go(0.2, { air: true }); go(5, { air: true }); go(8.5); assert.ok(Math.abs(D.me.fly - 8.5) < 0.02, `${D.me.fly} m`);
  go(9); go(10, { air: true }); go(30, { air: true, crashed: true }); go(31, { crashed: true }); assert.ok(D.me.fly < 9); assert.equal(D.me.falls, 1); go(31); assert.equal(D.me.falls, 1);
  go(32); go(33, { air: true }); go(80, {}, 1); assert.ok(D.me.fly < 9, 'teleported');
  const d = D.me.dist, y = D.me.down; go(81, { lift: true, y: 1000 }, 1); go(90, { lift: true, y: 1400 }, 1); go(91, { y: 1400 }, 1); assert.ok(D.me.dist - d < 0.4 && D.me.down === y, 'the lift is not ridden');
});

test('sums off the wire: whole numbers in reach, or nothing', () => {
  const s = { dist: 1234.4, down: 321.6, top: 14.27, fly: 8.44, man: 2.31, pts: 1240, falls: 2, gaps: 1, secs: 4000.7 }, d = packSums(s);
  assert.deepEqual(d, [1234, 322, 143, 84, 231, 1240, 2, 1, 4001]); assert.equal(cleanSums(d).top, 143); assert.ok(JSON.stringify({ type: 'day', d }).length < 80);
  for (const bad of [null, 'x', [], d.slice(1), d.map(String), d.map((v) => v + 0.5), d.map((v) => -v), SUMS.map(([, m]) => m + 1)]) assert.equal(cleanSums(bad), null);
  const D = new CrewDay({ now: wall().now }); assert.equal(D.hear(0, who('b'), { d: 'x' }), false); assert.equal(D.hear(0, who('b'), { d }), true); assert.equal(D.hear(10, who('b'), { d }), false, 'too soon');
  D.hear(5000, who('b'), { d: d.map(() => 0) }); assert.equal(D.riders.get('b').sums.dist, 1234, 'late or smaller: they only grow');
});

const row = (id, o) => ({ id, name: id, sums: o && { ...NONE(), ...o } });
test('who wins what: the most, never when level, never for next to nothing; nobody goes without a word when there is one', () => {
  const A = awards([row('a', { fly: 120, top: 130, dist: 5000, falls: 1 }), row('b', { fly: 100, top: 150, dist: 5000, falls: 3 }), row('c', { fly: 90, top: 120, dist: 4000 })]);
  assert.deepEqual(A.get('a').got.map((g) => g.k), ['fly']); assert.deepEqual(A.get('b').got.map((g) => g.k), ['top', 'falls']); assert.deepEqual(A.get('c'), { got: [], extra: { k: 'up', name: 'Never crashed', v: 0 } });
  const B = awards([row('a', { fly: 120, falls: 1, dist: 3000 }), row('b', { fly: 110, falls: 1, dist: 2000 }), row('c', { fly: 50 })]); assert.deepEqual(B.get('b').extra, { k: 'fly', name: 'Second longest flight', v: 110 }); assert.equal(B.get('c').extra, null);
  assert.deepEqual(awards([row('a', { fly: 30, top: 40 }), row('b', {})]).get('a').got, [], 'too little');
  assert.deepEqual(awards([row('a', { fly: 300 }), row('b', null)]).get('a').got, [], 'nobody to compare with: an older game sends nothing');
  assert.equal(new Set(AWARDS.map((a) => a.name)).size, AWARDS.length);
});

// rooms in memory, as in tests/crew.test.js
function hub() {
  const rooms = new Map(), emit = (room) => { for (const t of rooms.get(room) || []) t.peerFns.forEach((f) => f([...rooms.get(room)].filter((o) => o !== t && !o.listening).map((o) => o.me))); };
  return () => ({ fns: [], peerFns: [], async join(room, me, o = {}) { this.room = room; this.me = me; this.listening = !!o.listen; if (!rooms.has(room)) rooms.set(room, new Set()); rooms.get(room).add(this); emit(room); }, listen(on) { this.listening = on; emit(this.room); },
    send(m) { for (const o of [...(rooms.get(this.room) || [])]) if (o !== this) o.fns.forEach((f) => f(JSON.parse(JSON.stringify({ ...m, from: this.me.id })), this.me.id)); }, update(me) { this.me = me; emit(this.room); }, onMessage(f) { this.fns.push(f); }, onPeers(f) { this.peerFns.push(f); }, leave() { const r = rooms.get(this.room); if (r) { r.delete(this); emit(this.room); } } });
}
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('three friends ride for two minutes: everybody has the same card, also when one has left, and a page that was thrown away carries on', async () => {
  const make = hub(), W = wall(), clk = { t: 1000 }, kept = store(), heard = []; const mk = (id, name, jersey, st) => new Crew(make, { id, name, frame: 'orange', jersey }, { clock: () => clk.t, now: W.now, day: new CrewDay({ store: st, now: W.now }), onChange: (k, d) => { if (k === 'day') heard.push([id, d]); }, later: () => {} });
  const A = mk('a', 'Ann', 'blue', kept), B = mk('b', 'Bo', 'red', null), C = mk('c', 'Cy', 'green', null), all = [A, B, C]; for (const c of all) await c.setCrew('ABC234', LAT, LON);
  const speed = { a: 8, b: 12, c: 5 }, run = (secs, list) => { for (let i = 0; i < secs * 20; i++) { clk.t += 50; W.c.t += 50; list.forEach((c, j) => { const v = speed[c.me.id], p = (c.px = (c.px || 0) + v / 20); c.tick(at(j * 5, p, { y: 1500 - p / 5, speed: v })); }); } };
  run(120, all); B.trick({ type: 'land', airtime: 1.2, quality: 'perfect', flips: 1, gap: true }); for (const c of all) c.tellDay(true);
  const card = (c) => c.day.rows(c.me).map((r) => [r.name, r.jersey, r.won, ...SUMS.filter(([k]) => k !== 'secs').map(([k]) => r.sums[k])]);
  assert.equal(card(A).length, 3); assert.deepEqual(card(A), card(B)); assert.deepEqual(card(B), card(C)); assert.equal(card(A)[0][0], 'Bo'); assert.deepEqual(card(A)[0][2].got.map((g) => g.k), ['top', 'pts', 'down', 'gaps', 'dist']);
  const sums = A.day.rows(A.me).find((r) => r.id === 'b').sums; assert.ok(Math.abs(sums.dist - 1440) < 15 && Math.abs(sums.down - 288) < 5, JSON.stringify(sums));
  // their line: where they rode, a point every 20 m
  const L = A.day.riders.get('b').line.p, len = (L.length - 1) * DAY.APART; assert.ok(len > 1300 && len <= 1450, `${L.length} points`);
  // one leaves; the others ride on, and still have them
  const before = card(A).find((r) => r[0] === 'Cy'); C.leave(); assert.equal(heard.at(-1)[0], 'c'); assert.equal(heard.at(-1)[1].length, 3); assert.equal(C.day.ready, false); run(20, [A, B]); assert.deepEqual(card(A).find((r) => r[0] === 'Cy').slice(3), before.slice(3));
  // the phone throws the page away: a new one, the same day
  const had = packSums(A.day.me); A.tellDay(true); A.leaveRoom(); const A2 = mk('a', 'Ann', 'blue', kept); await A2.setCrew('ABC234', LAT, LON); A2.px = A.px; run(2, [A2, B]); const now = packSums(A2.day.me); assert.ok(now[0] >= had[0] && now[0] < had[0] + 30, `${had[0]} to ${now[0]} m`); assert.equal(A2.day.riders.size, 2); { const c = A2.day.line.pieces(); assert.ok(c.length >= 2 && c[0].pts.length > 1 && c.every((q) => q.pts.length), "the line goes on in a piece of its own"); }
  // another crew: a new day, and somebody else's is not picked up
  await A2.setCrew('ZZZ999', LAT, LON); assert.equal(A2.day.ready, false); const N = new CrewDay({ store: kept, now: W.now }); assert.equal(N.load('ABC234', 'x', at(0, 0)), false); assert.equal(N.load('', 'a', at(0, 0)), false); assert.equal(N.load('ABC234', 'a', at(0, 0)), true);
  W.c.t += DAY.FRESH + 1; assert.equal(new CrewDay({ store: kept, now: W.now }).load('ABC234', 'a', at(0, 0)), false, 'yesterday');
  kept.setItem(DAY.KEY, '{"v":1'); assert.equal(new CrewDay({ store: kept, now: W.now }).load('ABC234', 'a', at(0, 0)), false);
});

test('a stranger who only passed by is not on the card', () => {
  const D = new CrewDay({ now: wall().now }); let t = 0; for (; t < 40000; t += 200) D.meet(t, [who('s')]); assert.equal(D.ready, false); for (; t < 70000; t += 200) D.meet(t, [who('s')]); assert.equal(D.ready, true);
  for (let i = 0; i < 60; i++) D.meet((t += 200), [who(`p${i}`)]); assert.ok(D.riders.size <= DAY.RIDERS && D.riders.has('s'));
});

test('a line: a point every 20 m, thinned out on a long day, with rides up and jumps to other places as pieces of their own', () => {
  const l = new Line(); for (let i = 0; i <= 1000; i++) l.put(at(i, 0), 0); assert.equal(l.p.length, 51); for (let i = 0; i < 200; i++) l.put(at(1000 + i, -i, { lift: true }), 0); for (let i = 0; i < 300; i++) l.put(at(9000, i), 1);
  const one = new Line(); one.put({ lat: LAT, lon: LON }, 0); assert.equal(one.pieces()[0].pts.length, 1, 'who hardly moved is still somewhere');
  const c = l.pieces(); assert.deepEqual(c.map((q) => q.lift), [false, true, false]); assert.deepEqual(c[1].pts[0], c[0].pts.at(-1), 'the lift starts where the ride ended'); assert.ok(Math.abs((c[2].pts[0][1] - LON) * KX - 9000) < 1);
  for (let i = 0; i < 60000; i += 5) l.put(at(9000, 300 + i), 1); assert.ok(l.p.length <= DAY.KEEP && l.gap > DAY.APART); assert.ok(JSON.stringify(l.p).length < 12000, 'a small thing to keep');
});

test('the words, in both units', () => {
  const f = { len: (m) => `${(m / 1000).toFixed(1)} km`, alt: (m) => `${m} m`, near: (m) => `${m.toFixed(1)} m`, speed: (v) => `${Math.round(v * 3.6)} km/h` };
  assert.equal(sumWords('fly', 84, f), '8.4 m'); assert.equal(sumWords('top', 143, f), '51 km/h'); assert.equal(sumWords('man', 231, f), '2.3 s'); assert.equal(sumWords('down', 322, f), '322 m'); assert.equal(sumWords('pts', 12400, f), '12,400');
  assert.equal(timeWords(20), '1 min'); assert.equal(timeWords(3600), '1 h'); assert.equal(timeWords(4320), '1 h 12 min'); assert.equal(dayLine([row('a', { dist: 5200, secs: 4300 }), row('b', { dist: 5300, secs: 4320 })], f), '2 riders · 1 h 12 min · 10.5 km between them');
});

test('every line can be told apart from the others and from the land', () => {
  const C = ['#1f6feb', '#22262d', '#c62828', '#c62828', '#2e7d4f', '#eeeeee', '#1f6feb', undefined], T = lineTones(C), rgb = T.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
  for (const c of T) assert.match(c, /^#[0-9a-f]{6}$/); for (let i = 0; i < T.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(...rgb[i].map((v, k) => v - rgb[j][k])) > 55, `${T[i]} and ${T[j]}`);
  for (const [r, g, b] of rgb) assert.ok(r * 0.3 + g * 0.59 + b * 0.11 > 90); const [r, g, b] = rgb[0]; assert.ok(b > r && b > g, 'blue stays blue');
});

test('the mountain is seen from below, whichever way it falls, and all of what was ridden is in the picture', () => {
  const box = { x0: 80, y0: 250, x1: 1000, y1: 800 };
  for (const [dx, dz] of [[1, 0], [-0.6, 0.8], [0, -1], [0.7, 0.7]]) {
    const l = Array.from({ length: 60 }, (_, i) => ({ x: dx * i * 30 + 40 * Math.sin(i), z: dz * i * 30, y: 1500 - i * 8 })), v = viewOf([l], box), P = l.map((p) => v.at(p.x, p.z, p.y));
    for (const [x, y] of P) assert.ok(x >= box.x0 - 0.01 && x <= box.x1 + 0.01 && y >= box.y0 - 0.01 && y <= box.y1 + 0.01, `${x} ${y}`); assert.ok(P.at(-1)[1] - P[0][1] > 300, 'down the mountain is down the card'); assert.ok(Math.abs(P.at(-1)[0] - P[0][0]) < 80);
    // side by side: so many dots apart, on the same side all along
    const deep = new Float32Array(1080 * 900).fill(-1e9), a = laid(l, v, deep, 1080, 900, -5), b = laid(l, v, deep, 1080, 900, 5); a.forEach((p, i) => { assert.ok(Math.abs(Math.hypot(p[0] - b[i][0], p[1] - b[i][1]) - 10) < 1e-6); assert.equal(p[2], false); }); assert.ok(a.every((p, i) => Math.sign(p[0] - b[i][0]) === Math.sign(a[0][0] - b[0][0])));
  }
  const short = viewOf([[{ x: 0, z: 0, y: 5 }, { x: 10, z: 0, y: 5 }]], box); assert.ok(short.k <= (box.x1 - box.x0) / CARD.LEAST + 1e-9, 'not blown up'); assert.equal(viewOf([], box), null);
});

test('everybody has a dot where they were last, none under another, nobody moved who need not be', () => {
  const d = 25, at = [[500, 400], [503, 401], null, [500, 400], [499, 420], [900, 700], [500, 400], [510, 395]], o = beside(at, d); assert.equal(o.length, at.length); assert.equal(o[2], null); assert.deepEqual(o[0], [500, 400]); assert.deepEqual(o[5], [900, 700]);
  o.forEach((p, i) => p && o.forEach((q, j) => q && j < i && assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) >= d - 1e-3, `${i} on ${j}`))); o.forEach((p, i) => p && assert.ok(Math.abs(p[1] - at[i][1]) < 1e-9 && Math.abs(p[0] - at[i][0]) < d * 4)); assert.deepEqual(beside([], d), []);
});

test('heights and woods nobody has loaded are taken from what is known', () => {
  const N = NaN, h = fillIn(Float32Array.from([N, N, N, N, 5, 7, N, N, N]), 3, 3); assert.deepEqual([...h], [5, 5, 7, 5, 5, 7, 5, 5, 7]); assert.ok([...fillIn(Float32Array.from([N, N]), 2, 1)].every((v) => v === 0));
  const nx = 20, nz = 20, y = Float32Array.from({ length: 400 }, (_, q) => Math.floor(q / nx) * 10), t = Float32Array.from({ length: 400 }, (_, q) => (q % nx > 9 ? N : q / nx < 10 ? 1 : 0)); guessWoods(t, y, nx, nz); assert.ok(t[2 * nx + 15] > 0.9 && t[17 * nx + 15] < 0.1);
  const lum = (c) => c[0] + c[1] + c[2], [g] = wears(), [r] = wears({ dry: 1, red: 1 }), [s] = wears({ snow: 1 }); assert.ok(g[1] > g[0] && r[0] > r[1] * 1.5 && lum(s) > lum(g) * 2.5);
});

test('what is told twice within a second is told once more when the others listen again, and only then', () => {
  const D = new CrewDay({ now: () => 1e6 }), F = new CrewDay({ now: () => 1e6 }); D.company = true; const say = (t, soon) => { const d = D.tell(t, soon); if (d) F.hear(t, { id: 'a', name: 'Ann' }, { d }); return !!d; };
  D.me.dist = 100; assert.ok(say(1000, true)); D.me.dist = 900; assert.ok(say(1300, true)); assert.equal(F.riders.get('a').sums.dist, 100, 'the second one came too soon');
  let told = 0; for (let t = 1500; t < 14000; t += 200) if (say(t)) told++; assert.equal(told, 1); assert.equal(F.riders.get('a').sums.dist, 900, 'and is made good');
  D.company = false; assert.equal(D.tell(40000, true), null, 'alone: to nobody');
});
