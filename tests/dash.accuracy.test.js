// A race to a spot (src/dash.js, src/dashride.js): a place worth riding to is picked, a time is taken on the ring round it and not before you roll
// off when you ride alone, whoever is there first wins, being carried there does not count, and the finish stands on the ground
import test from 'node:test';
import assert from 'node:assert/strict';
import { DASH as D, Dash, DashRun, cleanDash, dashNews, dashRows, dashTime, dashWords, parPace, parTime, pickOpen, pickPlace, placesOf, slotAt, worth } from '../src/dash.js';
import { finishShape } from '../src/dashride.js';
import { Spots } from '../src/spot.js';
import { Progress } from '../src/progress.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`), TO = { lat: 46.5, lon: 10.1, from: [46.505, 10.1, 0.7], name: 'the end of A-Line', par: 80 };
const names = { a: 'You', b: 'Bo', c: 'Cy' }, name = (id) => names[id] || id, asB = (id) => (id === 'b' ? 'You' : id === 'a' ? 'Al' : 'Cy');
const ok = (g, now = g.ends - 100) => { const s = g.tell(now), c = cleanDash(JSON.parse(JSON.stringify(s))); assert.deepEqual(c, s); return s; };

test('places come from the map: the ends of trails and lifts, a lift told by its lower end, each name once and none too long', () => {
  const L = placesOf([{ name: 'A-Line', pts: [{ x: 0, z: 0 }, { x: 0, z: 900 }] }, { name: '', pts: [{ x: 1, z: 1 }, { x: 2, z: 2 }] }, { name: 'A-Line', pts: [{ x: 5, z: 5 }, { x: 6, z: 6 }] }, { name: 'x'.repeat(80), pts: [{ x: 9, z: 9 }, { x: 8, z: 8 }] }],
    [{ name: 'Gondola', pts: [{ x: 50, z: -400 }, { x: 60, z: 700 }] }], (a, b) => a.z > b.z);   // (lower to the south)
  assert.deepEqual(L.filter((p) => !/x{9}/.test(p.name)), [{ x: 0, z: 900, name: 'the end of A-Line' }, { x: 0, z: 0, name: 'the start of A-Line' }, { x: 60, z: 700, name: 'the foot of Gondola' }, { x: 50, z: -400, name: 'the top of Gondola' }]); assert.ok(L.every((p) => p.name.length <= D.NAME));
});
test('a place worth riding to: some way off, downhill, not up, not the same again, and never where the ground is not in', () => {
  assert.equal(worth(100, 10), null); assert.equal(worth(1600, 100), null); assert.ok(worth(620, 62) < 0.01); assert.ok(worth(620, -30) > worth(620, 5)); assert.ok(worth(300, 30) > worth(600, 60));
  const hill = (x, z) => 1000 - z * 0.12, P = [{ x: 0, z: 600, name: 'down' }, { x: 0, z: -600, name: 'up' }, { x: 100, z: 700, name: 'down too' }, { x: 0, z: 90, name: 'close' }, { x: 0, z: 5000, name: 'far' }], from = { x: 0, z: 0 };
  const got = new Set(Array.from({ length: 40 }, (_, i) => pickPlace(from, P, hill, () => i / 40).name)); assert.deepEqual([...got].sort(), ['down', 'down too']); assert.equal(pickPlace(from, P, hill, () => 0.99, ['down', 'down too']).name, 'up', 'better than none');
  assert.equal(pickPlace(from, P, (x, z) => (z > 0 ? null : hill(x, z)), () => 0).name, 'up'); assert.equal(pickPlace(from, P, () => null), null); assert.equal(pickPlace(from, [], hill), null);
  for (let i = 0; i < 20; i++) { const o = pickOpen(from, hill, (x) => x > 0, () => i / 20); assert.ok(o.x > 0 && o.z > 0, 'downhill and dry'); const d = Math.hypot(o.x, o.z); assert.ok(d >= 449 && d <= 801); } assert.equal(pickOpen(from, hill, () => false), null);
});
test('the time to beat: longer for farther, shorter for steeper, tighter for who keeps winning', () => {
  assert.ok(parTime(1000, 100) > parTime(500, 50)); assert.ok(parTime(600, 90) < parTime(600, 20)); assert.ok(parTime(600, 0) < parTime(600, -60)); near(parTime(620, 62), 82.8, 0.05); assert.ok(parPace(0, 0) > 1.1 && parPace(5, 0) < parPace(0, 0) && parPace(0, 9) <= 1.35 && parPace(99, 0) >= 0.72); assert.ok(parTime(620, 62, 0.72) > 40);
});
test('the clock: with friends from the word, alone from when you roll off; it stops on the ring, to the part of a frame', () => {
  const ride = (wait, still, v = 10, hz = 60) => { const R = new DashRun({ x: 0, z: 0 }, wait), news = []; let z = 100; for (let i = 0; i < 60 * hz && !R.done; i++) { const n = R.step(1 / hz, 0, z); if (n) news.push([n, i]); if (i >= still * hz) z -= v / hz; } return { R, news: news.map((n) => n[0]) }; };
  for (const hz of [60, 30, 144]) { const a = ride(false, 0, 10, hz); assert.deepEqual(a.news, ['there']); near(a.R.t, (100 - D.REACH) / 10, 0.002); near(a.R.ms, 9400, 2); }
  near(ride(false, 5).R.t, 14.4, 0.02); const b = ride(true, 5); assert.deepEqual(b.news, ['go', 'there']); near(b.R.t, (100 - D.REACH - D.ROLL) / 10, 0.04); near(ride(true, 40).R.t, b.R.t, 0.001);
  const c = new DashRun({ x: 0, z: 0 }); c.step(0.02, 0, 300); assert.equal(c.step(0.02, 0, 340), null, 'put back up the trail: still in it'); assert.equal(c.step(0.02, 0, 300), 'cut', 'carried nearer'); assert.equal(c.step(0.02, 0, 1), null, 'and out'); const f = new DashRun({ x: 0, z: 0 }); f.step(0.05, 0, 20); assert.equal(f.step(0.05, 0, 18), null, 'fast is fine');
});
test('at the start everybody has a place of their own, side by side across the way there', () => {
  for (const n of [1, 2, 3, 8]) for (const yaw of [0, 1.1]) { const P = Array.from({ length: n }, (_, i) => slotAt({ x: 10, z: 20 }, yaw, i, n)), f = [-Math.sin(yaw), -Math.cos(yaw)]; for (const p of P) near((p.x - 10) * f[0] + (p.z - 20) * f[1], 0); near(P.reduce((a, p) => a + p.x, 0) / n, 10, n % 2 ? 1e-9 : 1);
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(P[i].x - P[j].x, P[i].z - P[j].z) > D.ROW - 1e-9); }
});
test('a race: called, joined, first there wins, the others get a while longer, and who is not there is out', () => {
  const g = new Dash('g1', 'a', 1000, false, TO), lob = ok(g); assert.equal(dashWords(lob, 'b', asB), 'Al calls a race to a spot'); assert.deepEqual([1, 2].map((n) => dashWords({ ...lob, ph: 'set', p: [['a', 0], ['c', 0]].slice(0, n) }, 'b', asB)), ['1 rider races to a spot', '2 riders race to a spot']); assert.equal(dashNews(null, lob, 'b'), 'call'); assert.equal(dashNews(null, lob, 'a'), null);
  assert.ok(g.join('b', 2000)); assert.ok(!g.join('b', 2000)); assert.ok(g.join('c', 2100)); assert.equal(dashWords(ok(g), 'a', name), '3 riders are in the race'); assert.ok(!g.tick(5000)); assert.ok(g.tick(g.ends)); assert.equal(g.ph, 'set'); const set = ok(g); assert.equal(dashNews(lob, set, 'a'), 'set'); assert.ok(!g.join('d', 1)); assert.ok(!g.done('a', 0, 9000, 0, 1));
  g.tick(g.ends); const run = ok(g), t0 = g.ends - g.limit - D.LATE; assert.equal(dashNews(set, run, 'a'), 'go'); assert.equal(g.limit, 208000); assert.equal(dashWords(run, 'a', name), 'Any line: first there wins');
  assert.ok(g.done('b', 0, 60000, 0, t0 + 60000)); assert.equal(g.ends, t0 + 96000, 'six tenths of that longer'); assert.ok(!g.done('b', 0, 50000, 0, t0 + 60001), 'once'); assert.ok(!g.done('x', 0, 50000, 0, t0 + 60001)); assert.ok(!g.done('a', 0, 12.5, 0, 0)); const one = ok(g);
  assert.equal(dashNews(run, one, 'a'), 'other'); assert.equal(dashNews(run, one, 'b'), 'there'); assert.equal(dashWords(one, 'a', name), 'Bo is there. Keep going!'); assert.equal(dashWords(one, 'b', asB), 'You are there: 1:00.0');
  assert.deepEqual(dashRows(one, (id) => ({ a: 320, c: 90 })[id]), [['b', 6000, null], ['c', 0, 90], ['a', 0, 320]]);
  assert.ok(g.done('a', 0, 59400, 0, t0 + 61000), 'a time that came late but was better'); assert.equal(g.ends, t0 + 96000); assert.ok(g.tick(g.ends)); const over = ok(g); assert.equal(over.win, 'a'); assert.deepEqual(over.p[2], ['c', D.LOST / 10]); assert.equal(dashNews(one, over, 'a'), 'win'); assert.equal(dashNews(one, over, 'c'), 'end');
  assert.equal(dashWords(over, 'a', name), 'You were there first by 0.6 s!'); assert.equal(dashWords(over, 'b', asB), 'Al was there first'); assert.deepEqual(dashRows(over).map((r) => r[0]), ['a', 'b', 'c']);
  // the next one: who was in this one is in, but for who has left
  assert.ok(!g.quit('c', 1)); assert.deepEqual(g.riders, ['a', 'b']); const h = new Dash('g2', 'a', 0, false, { ...TO, with: g.riders }); assert.deepEqual([...h.p.keys()], ['a', 'b']); assert.equal(h.ends, D.AGAIN); assert.equal(dashNews(over, ok(h), 'b'), 'call');
  h.tick(h.ends); h.tick(h.ends); h.done('a', 0, D.LOST, 0, 0); assert.equal(dashWords(ok(h), 'a', name), 'You are out: only riding counts'); assert.equal(h.ph, 'run'); h.quit('b', 0); assert.equal(h.ph, 'over'); assert.equal(h.win, null); assert.equal(dashWords(ok(h), 'a', name), 'Not there this time');
  const q = new Dash('g3', 'a', 0, false, { ...TO, with: ['b'] }); q.tick(q.ends); q.tick(q.ends); q.quit('b', 0); q.done('a', 0, 99000, 0, 9); assert.equal(q.win, 'a', 'the others left'); assert.equal(dashWords(ok(q), 'a', name), 'You were there first!');
});
test('alone: against a time', () => {
  for (const [ms, win, say] of [[75000, 'a', '1:15.0: 5.0 s to spare'], [80000, 'a', '1:20.0: 0.0 s to spare'], [81230, null, '1:21.2. The time to beat was 1:20.0']]) { const g = new Dash('g', 'a', 0, true, TO); assert.equal(g.ends, D.ALONE); g.tick(g.ends); g.tick(g.ends); assert.equal(dashWords(ok(g), 'a', name), 'To the end of A-Line in 1:20.0'); g.done('a', 0, ms, 0, 9); assert.equal(g.ph, 'over'); assert.equal(g.win, win); assert.equal(dashWords(ok(g), 'a', name), say); }
  assert.equal(dashTime(5940), '59.4 s'); assert.equal(dashTime(6000), '1:00.0'); const p = new Progress(); assert.deepEqual(p.dash(false), []); assert.deepEqual(p.dash(true).map((a) => a.id).filter(Boolean), ['dash1']); assert.deepEqual([p.stats.dashes, p.stats.dashWins], [2, 1]);
});
test('nothing that could not be a race gets in, and a message is small', () => {
  const s = new Dash('g1', 'a', 0, true, TO).tell(0); assert.ok(cleanDash(s)); assert.ok(JSON.stringify(s).length < 260); for (const o of [{ k: 'fox' }, { ph: 'x' }, { left: 1e9 }, { w: '' }, { w: 'x'.repeat(D.NAME + 1) }, { w: 5 }, { b: 0 }, { g: [1] }, { f: [1, 2] }, { f: [1, 2, 0.5] }, { p: [] }, { p: [['a', -1]] }, { p: [['a', 0], ['a', 0]] }, { p: Array.from({ length: 9 }, (_, i) => [`${i}`, 0]) }]) assert.equal(cleanDash({ ...s, ...o }), null, JSON.stringify(o));
  assert.equal(cleanDash({ ...s, ph: 'over', win: 'zz' }).win, null);
});
test('the light over the finish stays when you get there, and is the first to get an arrow', () => {
  const S = new Spots(), place = (m) => ({ x: m.lon, z: 0 }); S.put('b', 'Bo', { lat: 0, lon: 50, k: 0 }, 0); S.goal({ lat: 0, lon: 400, name: 'the end of A-Line' }, 0, 6e5); assert.deepEqual(S.tick(10, 0, 0, place).map((m) => m.id), ['goal', 'b']); assert.ok(S.tick(10, 399, 0, place).some((m) => m.goal)); assert.ok(S.tick(10, 399, 0, place).some((m) => m.goal), 'still'); S.goal(null); assert.ok(!S.tick(20, 0, 0, place).some((m) => m.goal));
});
test('what stands there: a ring where the time is taken and four flags outside it, on the ground', () => {
  const g = (x, z) => 100 + x * 0.1 - z * 0.2, S = finishShape(30, -10, g), r = [], tall = []; assert.ok(S.pos.every(Number.isFinite)); for (let i = 0; i < S.pos.length; i += 3) { const [x, y, z] = S.pos.slice(i, i + 3), h = y + g(30, -10) - g(30 + x, z - 10), d = Math.hypot(x, z); assert.ok(h > -0.4 && h < 4.2, `${h}`); (h < 0.08 && h > 0.04 && d < D.REACH + 0.01 ? r : tall).push(d); }
  assert.ok(r.length > 1500 && Math.min(...r) > D.REACH - 0.85); assert.ok(Math.min(...tall) > D.REACH - 0.6 && Math.max(...tall) < D.REACH + 1.6, `${Math.min(...tall)} ${Math.max(...tall)}`); assert.ok(S.pos.length / 9 < 2600, `${S.pos.length / 9} triangles`); assert.equal(S.sway.length, S.pos.length / 3);
});
