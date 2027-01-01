// A relay (src/relay.js): teams, legs, when the baton changes hands, the clock, and what everyone reads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RELAY, Line, Relay, cleanRelay, cutLegs, legAfter, legsFor, relayBest, relayMedal, relayNews, relayRows, relayTeam, relayTime, relayWords, rollAt, teamsOf } from '../src/relay.js';

const LAT = 46.5, LON = 8.1, M = 111320, KX = M * Math.cos(LAT * Math.PI / 180), geo = (x, z) => [LAT + z / M, LON + x / KX];
// 900 m due north, then 300 m east
const PTS = [...Array.from({ length: 91 }, (_, i) => geo(0, i * 10)), ...Array.from({ length: 30 }, (_, i) => geo((i + 1) * 10, 900))], C = (o = {}) => ({ line: PTS, name: 'Long Way', medals: [100, 120, 150], ref: 91, cost: () => 0, ...o });
const on = (s) => (s <= 900 ? [0, s] : [s - 900, 900]);
const who = (s, o = {}) => { const [x, z] = Array.isArray(s) ? s : on(s), [lat, lon] = geo(x, z); return { x, z, y: 0, lat, lon, down: false, here: true, ...o }; };
// a game as it is played: pos[id] = m along the trail; v(id, t, s) -> m/s
function play(ids, ride, { c = C(), step = 250, max = 400 } = {}) {
  const G = new Relay('g', ids[0], 0, c); for (const id of ids.slice(1)) assert.ok(G.join(id, 100)); let now = RELAY.LOBBY; assert.ok(G.tick(now)); const said = []; const pos = new Map();
  for (const t of G.T) t.o.forEach((id) => pos.set(id, id === t.c ? 0 : G.h[legAfter(G.tell(now), id) ?? 0])); let was = G.tell(now); now += RELAY.SET; assert.ok(G.tick(now));
  for (let i = 0; i < max * 1000 / step && G.ph === 'run'; i++) {
    now += step; for (const id of ids) pos.set(id, Math.min(1200, pos.get(id) + ride(id, G, pos) * step / 1000)); G.see(now, new Map(ids.map((id) => [id, who(pos.get(id))]))); G.tick(now); const s = G.tell(now); if (s.n !== was.n) { { const q = JSON.parse(JSON.stringify(s)); assert.deepEqual(cleanRelay(q), q, 'what is told can be read'); } for (const id of ids) { const n = relayNews(was, s, id); if (n) { said.push([id, n]); if (n === 'gave') { const j = legAfter(s, id); if (j !== null) pos.set(id, G.h[j]); } } } was = s; }
  }
  return { G, said, pos, now };
}
// rides at v with the baton; waits for it, and rolls off when told to
const fair = (v) => (id, G, pos) => { const t = G.T.find((q) => q.o.includes(id)); if (t.c === id) { const j = t.j, k = pos.get(id) - G.h[j]; return Math.min(v, Math.sqrt(2 * RELAY.PULL * Math.max(0.5, k + 8))); } const j = legAfter(G.tell(0), id); if (j !== t.j + 1) return 0; const gap = pos.get(id) - pos.get(t.c), k = pos.get(id) - G.h[j]; return k > RELAY.EASE && gap > RELAY.REACH ? v * 0.6 : gap <= rollAt(v) ? Math.min(v, Math.sqrt(2 * RELAY.PULL * Math.max(0.3, k + 0.1))) : 0; };

test('the line: how far along, no short cuts, and the way a bike looks there', () => {
  const L = new Line(PTS); assert.ok(Math.abs(L.len - 1200) < 0.5, L.len); for (const s of [0, 5, 444, 899, 930, 1199]) assert.ok(Math.abs(L.along(...geo(...on(s)), Math.max(0, s - 20)) - s) < 0.3, `${s}`);
  assert.equal(L.along(...geo(0, 500), 400), null, 'set down 100 m further on'); assert.equal(L.along(...geo(RELAY.WIDE + 2, 400), 395), null, 'beside the trail'); assert.ok(L.along(...geo(RELAY.WIDE - 3, 400), 395) !== null); assert.equal(L.along(...geo(300, 900), 600), null, 'the next bend is not reached through the woods');
  const [a, o, yaw] = L.at(450); assert.ok(Math.abs(a - geo(0, 450)[0]) < 1e-7 && Math.abs(o - LON) < 1e-7 && Math.abs(yaw) < 1e-6, 'north: the game looks along -z'); assert.ok(Math.abs(L.at(1000)[2] + Math.PI / 2) < 1e-6, 'east');
});
test('legs: everybody rides, none is too short, and they begin at good places', () => {
  assert.equal(legsFor(90, 2, 1200), 2); assert.equal(legsFor(160, 2, 1200), 4); assert.equal(legsFor(40, 4, 1200), 4, 'four riders, four legs'); assert.equal(legsFor(900, 2, 9000), 8); assert.equal(legsFor(90, 4, 200), 2, 'no room for more');
  const h = cutLegs(1200, 4); assert.deepEqual(h, [0, 300, 600, 900, 1200 - RELAY.FIN]); const bad = cutLegs(1200, 4, (s) => (Math.abs(s - 300) < 28 ? 1 : 0)); assert.ok(Math.abs(bad[1] - 300) >= 28 && Math.abs(bad[1] - 300) <= 35, `${bad[1]}`); assert.deepEqual(bad.slice(2), h.slice(2));
  assert.deepEqual(teamsOf(['a', 'b', 'c']), [['a', 'b', 'c']]); assert.deepEqual(teamsOf(['a', 'b', 'c', 'd']), [['a', 'd'], ['b', 'c']]); assert.deepEqual(teamsOf([...'abcdefgh']).map((t) => t.length), [4, 4]);
});
test('when to roll: whoever heeds it is caught, and is on their way by then', () => {
  for (const late of [0, 0.3, 0.6]) for (const pull of [1.7, 2.2]) for (const v of [5, 8, 11, 13]) {
    let c = -rollAt(v), w = 0, u = 0, t = 0; const dt = 0.01; while (c < w - RELAY.REACH && t < 20) { t += dt; c += v * dt; if (t > late) { u = Math.min(v, u + pull * dt); w += u * dt; } }
    assert.ok(t < 20, `never met at ${v}, ${late}, ${pull}`); if (v >= 8 && late <= 0.3) assert.ok(u > v * 0.2, `${v}: ${u.toFixed(1)}`); assert.ok(w < RELAY.PAST * 0.6, `${w}`);
  }
  assert.equal(rollAt(0), RELAY.ROLL[0]); assert.equal(rollAt(30), RELAY.ROLL[1]);
});
test('two riders, four legs: the baton goes back and forth, the clock never stops, and the legs add up', () => {
  const { G, said } = play(['ann', 'bo'], fair(10), { c: C({ ref: 160 }) }), t = G.T[0]; assert.equal(G.ph, 'over'); assert.equal(t.l.length, 4); assert.equal(t.w.length, 3); assert.equal(t.miss, 0);
  assert.ok(Math.abs(t.l.reduce((a, b) => a + b) - t.t) <= 3, 'the legs are the whole time'); assert.ok(t.t / 100 > (1196 - 3 * RELAY.REACH) / 10 && t.t / 100 < 1196 / 10 + 12, `${t.t}`); assert.ok(t.w.every((w) => w > 60 && w <= 101), `handed over at ${t.w}`);
  assert.deepEqual(said.filter((r) => r[1] === 'yours').map((r) => r[0]), ['bo', 'ann', 'bo']); assert.deepEqual(said.filter((r) => r[1] === 'gave').map((r) => r[0]), ['ann', 'bo', 'ann']); assert.ok(said.some((r) => r[1] === 'end'));
});
test('the time is right to a tenth, however the looks fall', () => {
  for (const step of [90, 250, 333]) { const { G } = play(['ann', 'bo'], (id, G) => (G.T[0].c === id ? 12 : 0), { step, c: C({ cost: () => 0 }) }); assert.ok(Math.abs(G.T[0].t / 100 - (1196 - (G.T[0].w.length ? 0 : 0)) / 12) < 0.45, `${step}: ${G.T[0].t}`); }
});
test('nobody at the flags: who has it goes on, and the other takes the next leg', () => {
  const G = new Relay('g', 'ann', 0, C({ ref: 160 })); G.join('bo', 1); G.tick(RELAY.LOBBY); G.tick(RELAY.LOBBY + RELAY.SET); let now = RELAY.LOBBY + RELAY.SET, s = 0; const t = G.T[0], go = (to, bo) => { while (s < to) { s += 2.5; now += 250; G.see(now, new Map([['ann', who(s)], ...(bo === null ? [] : [['bo', bo]])])); } };
  go(G.h[1] + RELAY.PAST - 5, who(100)); assert.equal(t.j, 0, 'not yet'); go(G.h[1] + RELAY.PAST + 5, who(100)); assert.equal(t.j, 1); assert.equal(t.c, 'ann'); assert.equal(t.miss, 1); assert.equal(legAfter(G.tell(now), 'bo'), 2, 'bo is up at the next flags');
  go(G.h[2] - RELAY.LEAD - 6, who(G.h[2])); assert.equal(t.c, 'ann'); go(G.h[2] + 2, who(G.h[2], { down: true })); assert.equal(t.c, 'ann', 'lying on the ground is no handover'); go(G.h[2] + 6, who(G.h[2] + 4)); assert.equal(t.c, 'bo'); assert.equal(t.j, 2);
});
test('a friend two floors up or too early is not beside you', () => {
  const G = new Relay('g', 'ann', 0, C()); G.join('bo', 1); G.tick(RELAY.LOBBY); let now = RELAY.LOBBY + RELAY.SET; G.tick(now); const f = G.h[1]; for (let s = 0; s < f - 20; s += 5) G.see(now += 250, new Map([['ann', who(s)], ['bo', who(s)]])); assert.equal(G.T[0].c, 'ann', 'side by side before the flags: not yet');
  for (let s = f - 20; s < f + 3; s += 3) G.see(now += 250, new Map([['ann', who(s)], ['bo', who(s, { y: 9 })]])); assert.equal(G.T[0].c, 'ann'); G.see(now += 250, new Map([['ann', who(f + 3)], ['bo', who(f + 5, { y: 2 })]])); assert.equal(G.T[0].c, 'bo');
});
test('off the trail does not count, and is said', () => {
  const G = new Relay('g', 'ann', 0, C()); G.join('bo', 1); G.tick(RELAY.LOBBY); let now = RELAY.LOBBY + RELAY.SET; G.tick(now); for (let s = 0; s <= 100; s += 5) G.see(now += 250, new Map([['ann', who(s)], ['bo', who(600)]]));
  for (let i = 0; i < 12; i++) G.see(now += 250, new Map([['ann', who([60, 100 + i * 20])], ['bo', who(600)]])); assert.ok(Math.abs(G.T[0].g - 100) < 0.1); assert.equal(G.T[0].x, 1); assert.equal(relayWords(G.tell(now), 'ann', String), 'Back to the trail!'); G.see(now += 250, new Map([['ann', who(110)], ['bo', who(600)]])); assert.equal(G.T[0].x, 0); assert.ok(Math.abs(G.T[0].g - 110) < 0.1);
});
test('four riders, two teams: the faster one wins, and everybody reads the same', () => {
  const ids = ['ann', 'bo', 'cy', 'di'], { G } = play(ids, (id, G, pos) => fair(['ann', 'di'].includes(id) ? 11 : 9)(id, G, pos), { c: C({ ref: 80 }) }), s = G.tell(0); assert.equal(s.T.length, 2); assert.equal(s.h.length, 3); assert.equal(G.ph, 'over'); assert.equal(G.win, 0); assert.deepEqual(s.T.map((t) => t.l.length), [2, 2]);
  const gap = ((s.T[1].t - s.T[0].t) / 100).toFixed(1), n = (id) => id; assert.equal(relayWords(s, 'ann', n), `Your team wins by ${gap} s!`); assert.equal(relayWords(s, 'di', n), `Your team wins by ${gap} s!`); assert.equal(relayWords(s, 'cy', n), `The other team wins by ${gap} s`); assert.match(relayWords(s, 'zoe', n), /^(ann and di|di and ann) win by/); assert.deepEqual(relayRows(s).map((r) => r.i), [0, 1]);
});
test('whoever leaves: the others ride their legs; the last one alone ends it', () => {
  const G = new Relay('g', 'ann', 0, C({ ref: 200 })); G.join('bo', 1); G.join('cy', 2); G.tick(RELAY.LOBBY); let now = RELAY.LOBBY + RELAY.SET; G.tick(now); assert.equal(G.h.length, 6); const t = G.T[0]; assert.ok(G.quit('ann', now += 1000)); assert.equal(t.c, 'bo', 'the baton goes to the next'); assert.equal(t.j, 0); assert.deepEqual([0, 1, 2, 3, 4].map((j) => t.o[j % 2]), ['bo', 'cy', 'bo', 'cy', 'bo']); assert.ok(cleanRelay(G.tell(now))); assert.ok(G.quit('cy', now)); assert.equal(G.ph, 'over');
  const H = new Relay('h', 'ann', 0, C()); H.tick(RELAY.LOBBY); assert.equal(H.ph, 'over'); assert.equal(relayWords(H.tell(0), 'ann', String), 'Relay: nobody to ride with'); assert.ok(cleanRelay(H.tell(RELAY.LOBBY)));
});
test('it ends by itself, and the second team gets a fair time after the first', () => {
  const G = new Relay('g', 'a', 0, C()); for (const id of 'bcd') G.join(id, 1); G.tick(RELAY.LOBBY); let now = RELAY.LOBBY + RELAY.SET; G.tick(now); assert.equal(G.ends, now + G.limit); assert.ok(G.limit > 150000 * 1.5); G.there(G.T[0], now + 90000, now + 90000); assert.equal(G.ends, now + 90000 + 45000); assert.ok(!G.tick(now + 134999)); assert.ok(G.tick(now + 135000)); assert.equal(G.ph, 'over'); assert.equal(G.win, 0); assert.equal(relayWords(G.tell(0), 'b', String), 'The other team wins');
});
test('medals, the best leg and handover, times', () => {
  const s = { b: [10000, 12000, 15000] }; assert.deepEqual([9999, 10000, 10001, 12001, 15001, RELAY.LOST / 10, 0].map((t) => relayMedal(s, { t })), [3, 3, 2, 1, 0, 0, 0]); assert.deepEqual(relayBest({ l: [3000, 2500, 2800], w: [71, 88] }), { leg: 2500, by: 1, hand: 8.8 }); assert.equal(relayTime(9245), '1:32.5'); assert.equal(relayTime(605), '0:06.0');
});
test('what each one reads', () => {
  const G = new Relay('g', 'ann', 0, C({ ref: 160 })), w = (id, near) => relayWords(G.tell(0), id, (q) => ({ ann: 'Ann', bo: 'Bo' })[q], near); assert.equal(w('ann'), 'Relay: waiting for riders'); assert.equal(w('bo'), 'Ann calls a relay'); G.join('bo', 1); assert.equal(w('bo'), '2 riders are in the relay'); G.tick(RELAY.LOBBY); assert.equal(w('ann'), 'You start. Bo waits at the flags'); assert.equal(w('bo'), 'You ride leg 2: wait at the flags');
  G.tick(RELAY.LOBBY + RELAY.SET); assert.equal(w('ann'), 'Bring it to Bo at the flags'); assert.equal(w('ann', { d: 10, v: 9 }), 'Up close to Bo!'); assert.equal(w('bo', { d: 120, v: 9 }), 'Ann brings it: 120 m to you'); assert.equal(w('bo', { d: 15, v: 9 }), 'Roll! Ann is right behind you'); assert.equal(w('bo', { d: 15, v: 9, past: 20 }), "Ease off: Ann can't reach you"); assert.equal(w('zoe'), '2 riders ride a relay');
});
test('only what a game can look like comes in', () => {
  const G = new Relay('g', 'ann', 0, C()); G.join('bo', 1); G.tick(RELAY.LOBBY); const s = G.tell(RELAY.LOBBY); assert.ok(cleanRelay(s)); for (const bad of [{ k: 'dash' }, { ph: 'x' }, { w: 'x'.repeat(40) }, { h: [] }, { h: Array(12).fill([1, 1, 1]) }, { T: [] }, { T: [s.T[0], s.T[0], s.T[0]] }, { T: [{ ...s.T[0], o: ['a', 'a'] }] }, { T: [{ ...s.T[0], j: 9 }] }, { p: [] }, { p: [['a', 0], ['a', 0]] }, { b: [1, 2] }, { gone: -1 }, { left: 1e12 }]) assert.equal(cleanRelay({ ...s, ...bad }), null, JSON.stringify(bad).slice(0, 60)); assert.ok(JSON.stringify(s).length < 700, `${JSON.stringify(s).length}`);
});
test('the ribbon is a smooth curve through its string, and the flags stand either side of the trail', async () => {
  const { bendAt, flagsShape } = await import('../src/relayride.js'), { BRUSH } = await import('../src/foxbrush.js'), { Vector3 } = await import('../vendor/three.module.min.js'), p = new Float64Array(BRUSH.N * 3).map((_, i) => (i % 3 === 0 ? Math.sin(i * 0.2) : i % 3 === 1 ? i / 30 : 0)), o = new Vector3(), w = new Vector3(), q = new Vector3(), was = new Vector3();
  for (let i = 0; i < BRUSH.N; i++) { bendAt(p, i, o, w); for (const [k, v] of [o.x, o.y, o.z].entries()) assert.ok(Math.abs(v - p[i * 3 + k]) < 1e-9, `${i}`); } bendAt(p, 0, q, was); was.normalize(); for (let u = 0.1; u <= BRUSH.N - 1; u += 0.1) { bendAt(p, u, o, w); assert.ok(o.distanceTo(q) < 0.25); w.normalize(); assert.ok(w.angleTo(was) < 0.45, `a kink at ${u}`); q.copy(o); was.copy(w); }
  const g = flagsShape(0, 0, 0, (x, z) => 100 - z * 0.1, false).geometry('#ff8a2b'); g.computeBoundingBox(); const b = g.boundingBox; assert.ok(b.min.x < -1.8 && b.max.x > 1.8 && b.min.x > -3.7 && b.max.x < 3.7 && b.max.y > 3 && b.max.y < 4.5 && b.max.z - b.min.z < 1.8, JSON.stringify(b));
});
test('who waits at the flags stands there, on a steep trail too, until they pedal or are told to roll; who rides off is left alone', async () => {
  const { RelayRide, WAIT } = await import('../src/relayride.js'), { newBike, placeBike, step } = await import('../src/bike.js'), { TestTerrain } = await import('../src/terrain.js'), none = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false };
  const w = new TestTerrain((x, z) => z * 0.35); w.surface = () => ({ grip: 0.9, roll: 0.02, onTrail: true, dir: null, dist: 0 }); const b = newBike(0, 0, 0, 0), h = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const s = (c, j) => ({ id: 'g', k: 'relay', n: 1, ph: 'run', h, T: [{ o: ['a', 'b'], c, j, g: 0, t: 0, l: [], w: [], x: 0 }], p: [['a', 0], ['b', 0]] }), told = [], R = new RelayRide({ me: () => 'b', bike: () => b, toLocal: () => ({ x: 0, z: 0 }), put: () => {}, goal: () => {}, told: (n) => told.push(n), rider: () => ({ d: far, v: 12 }) }); let far = 200; R.id = 'g'; R.s = s('a', 0); R.at = 1; placeBike(w, b, 0, 0, 0);
  const sit = (secs, o = {}) => { for (let t = 0; t < secs; t += 1 / 120) { const inp = { ...none, ...o }; if (R.waits(inp)) inp.brake = 1; step(w, b, inp, 1 / 120); } return Math.hypot(b.p.x, b.p.z); };
  assert.ok(sit(60) < 0.3, 'a minute on a slope of 35 in 100'); assert.ok(!R.waits({ ...none, pedal: 1 }) && !R.waits({ ...none, hop: true })); far = 8; R.step(0.02); assert.deepEqual(told, ['roll']); assert.ok(!R.waits(none)); assert.ok(sit(2) > 3, 'away');
  const at = (x, z, v) => { placeBike(w, b, x, z, 0); b.v.z = -v; b.speed = v; return R.waits(none); }; R.rolled = -1; assert.ok(at(0, 1, 0)); assert.ok(!at(0, -WAIT.NEAR - 1, 0), 'gone for a ride'); assert.ok(!at(0, 1, WAIT.SPEED + 1), 'riding by'); R.s = s('b', 0); assert.ok(!at(0, 0, 0), 'you have the baton'); R.s = { ...s('a', 0), ph: 'over' }; assert.ok(!at(0, 0, 0)); R.s = null; assert.ok(!at(0, 0, 0));
});
