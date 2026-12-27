// Dual slalom (src/slalom.js, src/slalomrun.js): two courses alike, laid only where a slope is open; a gate counts when one goes round its
// outside, times are taken to the hundredth on the line itself, everybody rides both courses, and the lowest total wins
import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSES, GAME_RIDER, GateRun, SLALOM as S, Slalom, cleanSlalom, courseOf, findCourse, fits, gatesOf, laneAt, laneOf, lineOn, rivalPace, rivalSkill, slalomNews, slalomRows, slalomWords, slotOf, spotOn, whereOn, yawOf } from '../src/slalom.js';
import { buildCourse, SlalomRun } from '../src/slalomrun.js';
import { Local } from '../src/locals.js';
import { Progress } from '../src/progress.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`), course = (a = 0, len = 120, x = 0, z = 0) => ({ x, z, dx: -Math.sin(a), dz: -Math.cos(a), len }), GEO = { lat: 46.5, lon: 10.1, yaw: 0.7, len: 120 };
const ride = (c, lane, way, v = 8) => { const R = new GateRun(c, lane), news = []; for (let s = -3, t = 0; s < c.len + 4; s += v / 60, t += 1 / 60) { const p = spotOn(c, s, way(s)), n = R.step(t, p.x, p.z); if (n) news.push(n); } return { R, news }; };

test('two courses, one the mirror of the other: as many gates, as far apart, left and right by turns; right is right', () => {
  for (const a of [0, 1, 2.5, -2]) { const c = course(a, 120, 50, -30), [L, R] = [0, 1].map((k) => gatesOf(c, k)); assert.equal(L.length, 7); L.forEach((g, i) => { assert.equal(g.s, R[i].s); near(g.lat, -R[i].lat); assert.equal(g.side, -R[i].side); if (i) { assert.equal(g.side, -L[i - 1].side); near(g.s - L[i - 1].s, S.GATE); } near(g.lat, laneAt(0) + g.side * S.SIDE); }); assert.ok(L[6].s < c.len - 5);
    const p = spotOn(c, 20, 3), q = whereOn(c, p.x, p.z); near(q.s, 20); near(q.lat, 3); near(yawOf(c), Math.atan2(Math.sin(a), Math.cos(a))); }
  const p = spotOn(course(0), 10, 2); near(p.x, 2); near(p.z, -10);   // riding north: right is east
});
test('a gate counts when one goes round its outside, not inside, not a field away; the time is the one on the line', () => {
  const c = course(0.4), lane = 1, G = gatesOf(c, lane), by = (d) => (s) => { const g = G.reduce((p, q) => (Math.abs(q.s - s) < Math.abs(p.s - s) ? q : p)); return g.lat + g.side * d; };
  const good = ride(c, lane, by(0.6)); assert.equal(good.R.missed, 0); assert.deepEqual(good.news, [...G.map(() => 'round'), 'done']); near(good.R.time, 123 / 8, 0.001); assert.equal(good.R.total, 15375);
  const bad = ride(c, lane, by(-0.6)); assert.equal(bad.R.missed, G.length); assert.equal(bad.R.total, 15375 + G.length * S.MISS); assert.equal(ride(c, lane, by(-0.2)).R.missed, 0, 'brushing the pole is allowed'); assert.equal(ride(c, lane, by(6)).R.missed, G.length);
  const one = ride(c, lane, (s) => (s > G[2].s - 4 && s < G[2].s + 4 ? G[2].lat - G[2].side : by(0.6)(s))); assert.equal(one.R.missed, 1); assert.equal(one.news.filter((n) => n === 'missed').length, 1);
  // back up the hill and round it after all
  const R = new GateRun(c, lane), go = (s, lat, t) => { const p = spotOn(c, s, lat); return R.step(t, p.x, p.z); }, g = G[0]; go(g.s - 2, g.lat - g.side, 1); assert.equal(R.next(), R.gates[0]); assert.equal(go(g.s + 1, g.lat - g.side, 2), 'missed'); assert.equal(R.next(), R.gates[1]); go(g.s - 1, g.lat + g.side, 4); assert.equal(R.next(), R.gates[0]); assert.equal(go(g.s + 1, g.lat + g.side, 5), 'round'); assert.equal(R.missed, G.length - 1);
  assert.equal(new GateRun(c, 0).step(0, 0, 0), null); go(g.s + 1, 0, 6); assert.equal(go(c.len + 5, 0, 7), null, 'taken there by a jump on the map: no time');
});
test('the line through the gates goes round every one, and the game\'s rider takes it, faster the better they are', () => {
  const times = []; for (const lane of [0, 1]) { const c = course(1.2), P = lineOn(c, lane), R = new GateRun(c, lane); let t = 0; for (const p of P) R.step(t += 0.25, p.x, p.z); assert.equal(R.missed, 0); assert.ok(R.time > 0);
    for (const u of [0, 1, 2]) { const o = new Local({ pts: P, len: c.len + S.RUNOUT + S.BACK }, 0.01, 0.5), W = new GateRun(c, lane); Object.assign(o, rivalSkill(u), { v: 0 }); let T = 0; while (!W.time && T < 60) { o.step(1 / 60, () => 0); W.step(T += 1 / 60, o.x, o.z); } assert.equal(W.missed, 0); if (!lane) times.push(W.time); else near(W.time, times[u], 0.15); } }
  assert.ok(times[0] > times[1] + 0.5 && times[1] > times[2] + 0.3, String(times)); assert.ok(times[0] < 21 && times[2] > 9 && times[2] < 14, String(times)); assert.ok(rivalPace(0, 0) < rivalPace(3, 0)); assert.ok(rivalPace(0, 5) >= 0 && rivalPace(99, 0) <= 2.2);
});
test('a course lies down an open slope: no tree, no cliff, not across the hill, not on the flat', () => {
  const hill = (k) => (x, z) => 500 + z * k, free = () => true, look = (g, o, x = 0, z = 0) => { const it = findCourse(x, z, g, o); let r; while (!(r = it.next()).done); return r.value; };
  const c = look(hill(0.17), free); assert.ok(c); near(c.x, 0); near(c.dz, -1, 0.01); assert.equal(c.len, 120); near(c.slope, 0.17, 0.002); assert.equal((c.len - 6 - S.FIRST) % S.GATE, 0);
  assert.equal(look(hill(0.01), free), null, 'flat'); assert.equal(look(hill(0.48), free), null, 'too steep'); assert.equal(look(hill(0.17), () => false), null); assert.equal(look(() => null, free), null, 'ground not in'); assert.equal(fits(0, 0, 1, 0, hill(0.3), free), null, 'across the hill');
  const trees = [[1, -60], [30, -20], [-25, -90], [8, -100]], open = (x, z) => trees.every(([a, b]) => Math.hypot(a - x, b - z) > 1), d = look(hill(0.17), open); assert.ok(d); for (const [x, z] of trees) { const q = whereOn(d, x, z); assert.ok(q.s < -8 || q.s > d.len + S.RUNOUT - 4 || Math.abs(q.lat) > S.WIDE - 1.8, `a tree in it: ${q.s} ${q.lat}`); }
  const bumpy = (x, z) => 500 + z * 0.17 + (z < -50 && z > -62 ? 6 : 0); const e = look(bumpy, free); assert.ok(!e || e.z < -50 || e.z - e.len > -50 || Math.abs(e.dz) < 0.9, 'no wall across it');
});
test('two runs: everybody has both courses, and who stood in the second row stands in the first', () => {
  for (const n of [2, 3, 4]) { const A = [0, 1].map((r) => Array.from({ length: n }, (_, i) => slotOf(i, n, r))); for (const a of A) assert.equal(new Set(a.map((o) => `${o.lane}/${o.s}`)).size, n, 'nobody on top of anybody'); for (let i = 0; i < n; i++) { assert.notEqual(A[0][i].lane, A[1][i].lane); if (n > 2) near(A[0][i].s + A[1][i].s, -2 * S.BACK - S.ROW); } }
});
test('a game: called, joined, two runs, the lowest total wins; a run without a time costs a minute', () => {
  const g = new Slalom('g1', 'a', 1000, false, GEO, 5), ok = () => { const s = g.tell(g.ends - 100), c = cleanSlalom(JSON.parse(JSON.stringify(s))); assert.deepEqual(c, s); return s; }, name = (id) => ({ a: 'You', b: 'Bo', [GAME_RIDER]: 'Juno' })[id] || id; ok();
  assert.equal(slalomWords(ok(), 'b', name), 'You calls a dual slalom'); assert.ok(g.join('b', 2000)); assert.ok(!g.join('b', 2000)); assert.equal(slalomWords(ok(), 'a', name), 'Dual slalom: 2 riders are in'); assert.ok(!g.tick(5000)); const lobby = ok(); assert.ok(g.tick(1000 + S.LOBBY)); assert.equal(g.ph, 'set'); assert.equal(g.p.size, 2); const set = ok();
  assert.equal(slalomNews(null, lobby, 'c'), 'call'); assert.equal(slalomNews(lobby, set, 'a'), 'set'); assert.equal(slalomWords(set, 'a', name), 'Run 1 of 2: you have the red gates'); assert.equal(COURSES[laneOf(set, 'b')], 'blue'); assert.ok(!g.done('a', 0, 9000, 0, g.ends - 1), 'not before the gate drops');
  g.tick(g.ends); assert.equal(g.ph, 'run'); const run = ok(); assert.equal(slalomNews(set, run, 'a'), 'go'); assert.equal(slalomNews(run, run, 'a'), null); assert.ok(g.done('a', 0, 15234, 1, 40000)); assert.ok(!g.done('a', 0, 9000, 0, 40000), 'once'); assert.ok(!g.done('x', 0, 9000, 0, 40000)); assert.ok(!g.done('b', 1, 9000, 0, 40000)); assert.equal(slalomWords(ok(), 'a', name), '15.23, 1 gate missed'); assert.ok(g.done('b', 0, 14900, 0, 41000)); assert.equal(g.ph, 'see');
  assert.deepEqual(slalomRows(ok()), [['b', 1490, 1, 0], ['a', 1523, 1, 1]]); assert.equal(slalomWords(ok(), 'a', name), '0.33 s behind Bo'); assert.equal(slalomWords(ok(), 'b', (id) => (id === 'b' ? 'You' : 'Al')), 'You lead by 0.33 s'); g.tick(g.ends); assert.equal(g.r, 1); assert.equal(slalomWords(ok(), 'a', name), 'Run 2 of 2: you have the blue gates'); g.tick(g.ends); const last = ok();
  g.done('a', 1, 14100, 0, 90000); g.done('b', 1, 14600, 0, 90500); const over = ok(); assert.equal(over.ph, 'over'); assert.equal(over.win, 'a'); assert.equal(slalomNews(last, over, 'a'), 'win'); assert.equal(slalomNews(last, over, 'b'), 'end'); assert.equal(slalomWords(over, 'a', name), 'You win by 0.17 s!'); assert.equal(slalomWords(over, 'b', (id) => (id === 'a' ? 'Al' : 'You')), 'Al wins by 0.17 s');
  const L = new Slalom('g2', 'a', 0, true, GEO, 5); L.tick(S.ALONE); assert.deepEqual([...L.p.keys()], ['a', GAME_RIDER]); L.tick(L.ends); L.done(GAME_RIDER, 0, 16000, 0, L.ends - 9); L.tick(L.ends); assert.equal(L.ph, 'see'); const s = L.tell(L.ends); assert.equal(s.p[0][1], S.LOST / 10); assert.equal(slalomWords(s, 'a', name), 'No time on that one'); L.tick(L.ends); L.tick(L.ends); L.done('a', 1, 14000, 0, L.ends - 9); L.done(GAME_RIDER, 1, 16000, 0, L.ends - 8); assert.equal(L.win, GAME_RIDER);
  const N = new Slalom('g3', 'a', 0, true, GEO, 5); for (let i = 0; i < 9 && N.ph !== 'over'; i++) N.tick(N.ends); assert.equal(N.win, null); assert.equal(slalomWords(N.tell(N.ends), 'a', name), 'Dual slalom: a draw');
  const Q = new Slalom('g4', 'a', 0, false, GEO, 5); Q.join('b', 1); Q.join('c', 1); Q.tick(Q.ends); Q.tick(Q.ends); Q.done('a', 0, 9000, 0, Q.ends - 9); Q.done('b', 0, 9100, 0, Q.ends - 9); Q.quit('c', Q.ends - 8); assert.equal(Q.ph, 'see', 'nobody waits for who has left'); Q.quit('b', Q.ends - 1); assert.equal(Q.ph, 'over');
});
test('nothing that could not be a game gets in; the course lands where the caller laid it', () => {
  const s = new Slalom('g1', 'a', 0, true, GEO, 5).tell(0), bad = (o) => assert.equal(cleanSlalom({ ...s, ...o }), null, JSON.stringify(o)); assert.ok(cleanSlalom(s)); for (const o of [{ k: 'fox' }, { ph: 'x' }, { left: 1e9 }, { r: 2 }, { v: 0.5 }, { p: [] }, { p: [['a', 0, 0, 0, 0], ['a', 0, 0, 0, 0]] }, { p: [['a', 7000, 0, 0, 0]] }, { p: [['a', 1, 0]] }, { g: [1, 2, 3] }, { g: [1, 2, 3, 500] }, { g: [1e10, 2, 3, 120] }, { id: '' }]) bad(o); assert.equal(cleanSlalom(null), null); assert.equal(cleanSlalom({ ...s, win: 'z', ph: 'over' }).win, null);
  assert.ok(JSON.stringify(s).length < 260, 'a small message'); assert.ok(!('from' in s)); const c = courseOf(s, (lat, lon) => ({ x: (lon - 10) * 1e3, z: (46 - lat) * 1e3 })); near(c.x, 100, 1e-3); near(c.z, -500, 1e-3); near(yawOf(c), 0.7, 1e-4); assert.equal(c.len, 120);
  const p = new Progress(); assert.deepEqual(p.slalom(false), []); assert.deepEqual(p.slalom(true).map((a) => a.id).filter(Boolean), ['slalom1']); assert.deepEqual([p.stats.slaloms, p.stats.slalomWins], [2, 1]);
});
test('what stands there: a pole at every gate, its point to the side one goes round, the finish over both courses, all of it on the ground', () => {
  const c = course(0.9, 104, 10, 20), g = (x, z) => 100 + x * 0.1 - z * 0.05, M = buildCourse(c, g), P = []; assert.ok(M.pos.every(Number.isFinite)); for (let i = 0; i < M.pos.length; i += 3) { const q = whereOn(c, M.pos[i], M.pos[i + 2]); P.push([q.s, q.lat, M.pos[i + 1] - g(M.pos[i], M.pos[i + 2]), M.col[i / 3]]); }
  const tint = []; for (const lane of [0, 1]) for (const k of gatesOf(c, lane)) { const near1 = P.filter((q) => Math.abs(q[0] - k.s) < 0.2 && Math.abs(q[1] - k.lat) < 1); assert.ok(near1.length > 50); const far = near1.reduce((a, b) => (k.side * b[1] > k.side * a[1] ? b : a)); near(k.side * (far[1] - k.lat), 0.78, 0.01); assert.ok(far[2] > 1.2 && far[2] < 1.7); tint[lane] = far[3]; } assert.notEqual(tint[0], tint[1]);
  const over = P.filter((q) => q[0] > c.len && q[2] > 3); assert.ok(Math.min(...over.map((q) => q[1])) < -S.WIDE + 1 && Math.max(...over.map((q) => q[1])) > S.WIDE - 1); assert.ok(Math.min(...over.map((q) => q[2])) > 2.9, 'room to ride under'); assert.ok(P.every((q) => q[2] > -0.5));
});
test('two pictures a second: the game\'s rider still gets the time they would have had, before the clock runs out', () => {
  const ride = (fps) => {
    const told = [], c = course(0.9, 104, 10, 20), h = { figure: {}, me: () => 'a', world: () => ({ terrain: { has: () => false }, ground: () => 0, height: () => 0 }), bike: () => ({ p: { x: 0, z: 900 } }), pace: () => 1, eye: () => ({ x: 0, z: 0 }), seen: () => false, down: (...a) => told.push(a) };
    const R = new SlalomRun(h); R.c = c; R.run = { r: 0, time: 1, step: () => null, next: () => null }; R.t = 0; R.wait = 0.2; R.since = null; R.rival = Object.assign(new Local({ pts: lineOn(c, 1), len: c.len + S.RUNOUT + S.BACK }, 0.01, 0.5), rivalSkill(1), { v: 0 }); R.fig = { draw() {} };
    let now = 5000; for (; !told.length && now < 5000 + S.LIMIT; now += 1000 / fps) { const dt = Math.min(0.05, 1 / fps); R.draw(dt, now, true); R.step(dt, true); } return [told, now - 5000];
  }, [fast, at] = ride(60), [slow, late] = ride(2); assert.equal(fast.length, 1); assert.equal(slow.length, 1); assert.ok(at < 30000 && late > 35000 && late < S.LIMIT - 3000, `${at} ${late}`);
  assert.deepEqual(slow[0].slice(0, 2), fast[0].slice(0, 2)); near(slow[0][2] / 1000, fast[0][2] / 1000, 0.35); assert.ok(fast[0][2] > 8000);
});
