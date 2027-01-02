// Slopestyle (src/slopestyle.js): a course only where the hill is open and steep enough, one the real bike gets down without a fall, judges whose
// marks add up and who like what real ones like, and a contest in which the better of two runs counts
import test from 'node:test';
import assert from 'node:assert/strict';
import { JUDGE, Judges, MEDALS, SHOW as S, Show, advice, canJoinShow, cleanShow, fits, isCourse, jumpMark, kindsIn, layout, markText, medalFor, showNews, showRows, showWords, worse } from '../src/slopestyle.js';
import { findCourse } from '../src/slalom.js';
import { KIND, PIECES, halfOf, refit } from '../src/pieces.js';
import { STYLES, codeOf, decodeTrail, wayOf } from '../src/drawn.js';
import { FeatureIndex, TrailIndex, parseArea, planFeatures, pointAt } from '../src/trails.js';
import { makeFrame } from '../src/geo.js';
import { newBike, placeBike, step } from '../src/bike.js';
import { TestTerrain } from '../src/terrain.js';
import { Progress } from '../src/progress.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`), FR = makeFrame(46, 7), OWN = STYLES.findIndex((s) => s.id === 'own'), hill = (g) => (x, z) => 900 + z * g, yes = () => true;
const made = (f, H, name = S.NAME) => { const mk = (pieces) => decodeTrail(codeOf(f.pts, { name, style: OWN, grade: 2, down: true, pieces }, FR)), bare = parseArea([wayOf(mk([]))], FR).trails[0], want = layout(bare.len), P = refit(bare, want, { ground: H, other: null, creek: null }, 6), t = mk(P); return { t, want, P, trail: parseArea([wayOf(t)], FR).trails[0] }; };
const CODE = codeOf(fits(0, 0, 0, -1, hill(0.16), yes).pts, { name: S.NAME, style: OWN, grade: 2, down: true, pieces: layout(330) }, FR);
const ev = (o = {}) => ({ quality: 'clean', airtime: 1.05, flips: 0, spins: 0, tails: 0, bars: 0, ...o });

test('a course goes down the fall line of an open hill that is steep enough, and nowhere else', () => {
  const f = fits(0, 0, 0, -1, hill(0.16), yes); assert.equal(f.len, S.LEN[1]); near(f.slope, 0.16); f.pts.forEach((p, i) => { near(p.x, 0, 1e-6); near(p.z, -i * S.STEP, 1e-6); });
  for (const g of [0, 0.08, 0.27, 0.5, -0.16]) assert.equal(fits(0, 0, 0, -1, hill(g), yes), null, `a slope of ${g}`); assert.equal(fits(0, 0, 0, -1, () => null, yes), null, 'no heights there');
  // it bends after the hill, never tighter than a rider at speed can follow
  const round = (x, z) => 900 - 0.16 * Math.hypot(x + 400, z), q = fits(-100, 0, 0.9, -0.4, round, yes); assert.ok(q); for (let i = 2; i < q.pts.length; i++) { const d = (k) => Math.atan2(q.pts[k].x - q.pts[k - 1].x, q.pts[k].z - q.pts[k - 1].z), t = Math.abs(d(i) - d(i - 1)); assert.ok(t <= S.TURN + 1e-9, `${t}`); }
  // a tree, a road, water in the way: it ends before, or is none
  const until = (m) => (x, z) => z > -m; assert.equal(fits(0, 0, 0, -1, hill(0.16), until(300)).len, 294); assert.equal(fits(0, 0, 0, -1, hill(0.16), until(200)), null); assert.equal(fits(0, 0, 0, -1, hill(0.16), (x) => x < 3), null, 'room to both sides');
  assert.equal(fits(0, 0, 0, -1, (x, z) => 900 + z * 0.16 + x * 0.4, yes), null, 'across a steep side'); assert.ok(worse({ len: 330, slope: 0.16 }) < worse({ len: 250, slope: 0.16 }) && worse({ len: 330, slope: 0.16 }) < worse({ len: 330, slope: 0.23 }));
  const g = findCourse(0, 0, (x, z) => 900 + (x > 300 ? z * 0.16 : 0), yes, S.REACH, fits, worse); let r; do r = g.next(); while (!r.done); assert.ok(r.value && r.value.x > 300, 'the hill next door'); assert.equal(r.value.len, 330);
});
test('the jumps of a course: between four and seven, none on another, the biggest last, all inside it', () => {
  for (let len = S.LEN[0]; len <= S.LEN[1]; len += 5) { const L = layout(len); assert.ok(L.length >= 4 && L.length <= 7, `${len}: ${L.length}`); assert.equal(L[0].k, KIND.kicker); assert.equal(L[0].size, 0); assert.deepEqual([L[L.length - 1].k, L[L.length - 1].size], [KIND.kicker, 2]);
    L.forEach((p, i) => { assert.ok(p.s - halfOf(p) >= S.ROLL - 1 && p.s + halfOf(p) <= len - S.OUT + 8, `${len} m: ${JSON.stringify(p)}`); if (i) assert.ok(p.s - halfOf(p) - (L[i - 1].s + halfOf(L[i - 1])) >= S.GAP - 1.1, `${len}`); }); }
  assert.equal(layout(330).length, 7); assert.ok(isCourse(decodeTrail(CODE))); assert.ok(!isCourse(null) && !isCourse({ name: 'Mine', pieces: [] })); assert.ok(CODE.length < 120, `${CODE.length} letters`);
});
test('the real bike gets down the whole course without a fall, coasting, pedalling or sprinting, in the air over every jump', () => {
  for (const g of [0.13, 0.18, 0.23]) { const H = (x, z) => 900 + z * g + 1.2 * Math.sin(x / 40) * Math.sin(z / 55), { P, want, trail } = made(fits(0, 0, 0, -1, H, yes), H); assert.equal(P.length, want.length, 'every jump finds its place');
    for (const top of [11, 13, 16]) { const w = new TestTerrain(H); w.features = new FeatureIndex(planFeatures([trail], w)); w.index = new TrailIndex([trail]); w.surface = () => ({ grip: 1, roll: 0.02, onTrail: true, dir: null, dist: 0 });
      const a = pointAt(trail.pts, 3), b = newBike(a.x, 0, a.z, 0), J = new Judges(P.map((p) => ({ s: p.s, half: halfOf(p), label: PIECES[p.k].label }))); placeBike(w, b, a.x, a.z, Math.atan2(-a.dx, -a.dz)); let s = 3;
      for (let k = 0; k < 120 * 70 && s < trail.len - 12; k++) { let m = Infinity; for (let q = Math.max(0, s - 2), at = s; q < at + 9; q += 0.5) { const e = pointAt(trail.pts, q), d = Math.hypot(e.x - b.p.x, e.z - b.p.z); if (d < m) { m = d; s = q; } }
        const l = pointAt(trail.pts, s + 4 + b.speed * 0.5), e = Math.atan2(-(l.x - b.p.x), -(l.z - b.p.z)) - b.yaw, go = b.speed < top ? 1 : 0; J.ride(1 / 120, s, b.speed, b.crashed > 0);
        // (W stays down the whole way, as on a keyboard: it pedals on the ground and would tip the nose in the air)
        for (const q of step(w, b, { pedal: b.grounded ? go : 0, brake: b.speed > top + 1 ? 0.5 : 0, steer: b.grounded ? Math.max(-1, Math.min(1, -2.2 * Math.atan2(Math.sin(e), Math.cos(e)))) : 0, lean: b.grounded ? 0 : go, hop: false, trick: false, sprint: top === 16 }, 1 / 120)) { if (q.type === 'launch') J.launch(s); if (q.type === 'land') J.land(q); assert.notEqual(q.type, 'crash', `${g}, ${top} m/s, ${s.toFixed(0)} m: ${q.why}`); } }
      assert.ok(s >= trail.len - 12, `${g}, ${top}: stuck at ${s.toFixed(0)} m`); assert.equal(J.ridden, P.length, `${g}, ${top}: ${J.jumps.filter((j) => j.mark === null).map((j) => j.label)}`); const M = J.marks; assert.equal(M.falls + M.stops, 0); assert.ok(M.total > 22 && M.total < 35, `a run without a trick: ${M.total}`); } }
});
test('a jump: a harder trick, a higher one and a cleaner landing are worth more, one they have seen less, and ten is never passed', () => {
  const m = (o, again) => jumpMark(ev(o), again); assert.ok(m({}) > 1 && m({}) < 3); assert.ok(m({ bars: 1 }) > m({}) + 1); assert.ok(m({ flips: 1, flipDir: -1 }) > m({ bars: 1 })); assert.ok(m({ flips: 2, flipDir: -1 }) > m({ flips: 1, flipDir: -1 })); assert.ok(m({ flips: 1, flipDir: -1, tails: 1 }) > m({ flips: 1, flipDir: -1 }));
  for (const o of [{}, { bars: 1 }, { flips: 1, flipDir: 1 }]) { assert.ok(m({ ...o, quality: 'perfect' }) > m(o) && m(o) > m({ ...o, quality: 'sketchy' })); assert.ok(m({ ...o, airtime: 1 }) > m({ ...o, airtime: 0.4 })); } assert.ok(m({ flips: 1, flipDir: -1 }, true) < 0.65 * m({ flips: 1, flipDir: -1 }));
  assert.ok(m({ flips: 9, flipDir: 1, spins: 9, tails: 9, bars: 9, airtime: 9, quality: 'perfect' }) <= 10); assert.equal(m({ quality: 'crash' }), 0); assert.equal(m({ airtime: 3 }), m({ airtime: JUDGE.PAR })); assert.deepEqual(kindsIn(ev({ flips: 1, flipDir: 1, tails: 2 })), ['front', 'tail']); assert.notDeepEqual(kindsIn(ev({ flips: 1, flipDir: 1 })), kindsIn(ev({ flips: 1, flipDir: -1 })));
});
test('a run: what the parts give adds up, variety and flow count, falls and stops cost, and a jump is judged where it was taken', () => {
  const J = () => new Judges([50, 90, 130, 170, 210].map((s) => ({ s, half: 8, label: 'Kicker' }))), run = (tricks) => { const j = J(); tricks.forEach((t, i) => { if (t) { j.launch(50 + i * 40); j.land(ev({ quality: 'perfect', ...t })); } }); return j; };
  const five = [{ flips: 1, flipDir: -1 }, { spins: 1 }, { tails: 1 }, { bars: 2 }, { flips: 1, flipDir: 1 }], A = run(five), M = A.marks; near(M.total, M.jumps + M.variety + M.flow, 0.11); assert.equal(M.variety, JUDGE.VARIETY); assert.equal(M.flow, JUDGE.FLOW); near(M.jumps, JUDGE.JUMPS * A.jumps.reduce((a, j) => a + j.mark, 0) / 50, 0.051); assert.ok(M.total > MEDALS.silver, `${M.total}`);
  const same = run(Array(5).fill({ spins: 1 })).marks; assert.ok(same.total < run(five.map((t, i) => (i ? t : { spins: 1 }))).marks.total); assert.equal(same.kinds, 1); near(same.variety, JUDGE.VARIETY / 5, 0.051); assert.equal(run([null, null, null, null, null]).marks.total, 0); assert.ok(run([...five.slice(0, 4), null]).marks.total < M.total - 10);
  const B = run(five); B.launch(210); B.crash(212); assert.equal(B.marks.falls, 1); near(B.marks.total, M.total - JUDGE.FALL, 0.11); assert.equal(B.jumps[4].mark, A.jumps[4].mark, 'landed before: that stands'); const C = run(five.slice(0, 4)); C.launch(210); C.crash(222); assert.equal(C.jumps[4].mark, 0); assert.ok(C.jumps[4].fell); assert.equal(C.ridden, 5);
  // again at the same jump: the better one
  const D = J(); D.launch(50); const first = D.land(ev()); D.launch(50); assert.equal(D.land(ev({ quality: 'sketchy' })), null); D.launch(50); assert.equal(D.land(ev({ flips: 1, flipDir: -1 })), first); assert.equal(D.ridden, 1);
  // off a bump between two jumps, and into an airbag: not for the judges; the foot and the lip are still the jump
  const E = J(); E.launch(70); assert.equal(E.land(ev({ flips: 1, flipDir: 1 })), null); E.launch(50); assert.equal(E.land(ev({ bag: true })), null); E.launch(50 - 11); assert.ok(E.land(ev())); assert.ok(E.on); assert.equal(E.land(ev()), null, 'no take-off');
  // standing about costs once each time, not at the start and not while down
  const F = J(); for (let t = 0; t < 3; t += 0.1) F.ride(0.1, 5, 0, false); for (let t = 0; t < 3; t += 0.1) F.ride(0.1, 100, 0, true); assert.equal(F.stops, 0); for (let k = 0; k < 2; k++) { for (let t = 0; t < 3; t += 0.1) F.ride(0.1, 100, 0.5, false); F.ride(0.1, 110, 9, false); } assert.equal(F.stops, 2); assert.equal(F.marks.total, 0, 'never below nothing');
  assert.deepEqual([0, 44.9, 45, 62, 79.9, 80].map(medalFor), [0, 0, 1, 2, 2, 3]);
  const say = (t, f) => { const j = run(t); if (f) f(j); return advice(j); }; assert.match(say(five, (j) => j.crash(212)), /^The fall cost 7 points/); assert.match(say([...five.slice(0, 3), null, null]), /^2 jumps left out/); assert.match(say([...five.slice(0, 4), {}]), /^1 jump without a trick/); assert.match(say(Array(5).fill({ spins: 1 })), /seen that one/); assert.match(say([...five.slice(0, 4), { flips: 1, flipDir: 1, quality: 'sketchy' }]), /^Level out/); assert.match(say([...five.slice(0, 4), { spins: 2 }]), /^4 kinds of trick\. 5 are/); assert.match(say(five), /^Two tricks in one jump/);
});
test('a contest: two runs each, the better one counts, in turn; joining late, leaving, a draw; the same told to everybody', () => {
  const g = new Show('g', 'a', 1000, false, CODE); assert.equal(g.ends, 1000 + S.LOBBY); assert.ok(!g.done('a', 0, 400, 0, 1100), 'not yet'); assert.ok(g.join('b', 2000)); assert.ok(!g.join('b', 2000)); assert.ok(!g.tick(5000)); assert.ok(g.tick(1000 + S.LOBBY)); assert.equal(g.ph, 'ride');
  const t = 20000; assert.ok(g.done('a', 0, 501, 1, t)); for (const bad of [['a', 0, 900, 0], ['a', 2, 900, 0], ['b', 1, 900, 0], ['x', 0, 900, 0], ['b', 0, 0, 0], ['b', 0, 1002, 0], ['b', 0, 50.5, 0], ['b', 0, 500, -1], ['b', 0, NaN, 0]]) assert.ok(!g.done(...bad, t), String(bad));
  const told = cleanShow(JSON.parse(JSON.stringify(g.tell(t)))); assert.deepEqual(told.p, [['a', 501, 1, 0, 0], ['b', 0, 0, 0, 0]]); assert.equal(told.c, CODE); assert.ok(canJoinShow(told, told.left)); assert.ok(g.join('c', t)); assert.ok(g.quit('c', t)); assert.ok(!g.join('d', g.ends - S.LATE + 1), 'too late');
  g.done('b', 0, 631, 0, t); g.done('a', 1, 401, 2, t); assert.equal(g.ph, 'ride'); g.done('b', 1, 1, 9, t); assert.equal(g.ph, 'over'); assert.equal(g.win, 'b', 'the better of two, not the last'); assert.deepEqual(showRows(g.tell(t)), [['b', 631, 2], ['a', 501, 2]]); assert.ok(!g.tick(t + S.OVER * 2)); assert.ok(!g.quit('a', t)); assert.equal(cleanShow(g.tell(t)).win, 'b');
  const d = new Show('d', 'a', 0, false, CODE); d.join('b', 1); d.tick(S.LOBBY); d.done('a', 0, 500, 0, t); d.done('b', 0, 500, 0, t); d.tick(d.ends); assert.equal(d.ph, 'over', 'the time is up'); assert.equal(d.win, null, 'a draw'); const n = new Show('n', 'a', 0, false, CODE); n.join('b', 1); n.tick(S.LOBBY); n.done('a', 0, 1, 3, t); n.tick(n.ends); assert.equal(n.win, null, 'nobody has a point');
  const q = new Show('q', 'a', 0, false, CODE); q.join('b', 1); q.tick(S.LOBBY); q.done('a', 0, 500, 0, t); q.done('a', 1, 300, 0, t); q.quit('b', t); assert.equal(q.ph, 'over', 'who is left has ridden'); const one = new Show('o', 'a', 0, true, CODE); assert.ok(one.tick(S.ALONE)); assert.equal(one.ends, S.ALONE + S.FREE); one.done('a', 0, 500, 0, t); one.done('a', 1, 300, 0, t); assert.equal(one.win, null);
});
test('what comes in from others is looked at: only how a contest can stand gets through', () => {
  const g = new Show('g', 'a', 0, false, CODE); g.join('b', 0); g.tick(S.LOBBY); g.done('a', 0, 501, 1, 1); const ok = g.tell(1); assert.ok(cleanShow(ok)); const own = codeOf(fits(0, 0, 0, -1, hill(0.16), yes).pts, { name: 'Mine', style: OWN, grade: 2, down: true, pieces: [] }, FR);
  for (const bad of [null, 5, 'x', {}, { ...ok, k: 'dash' }, { ...ok, id: '' }, { ...ok, id: 'x'.repeat(65) }, { ...ok, n: -1 }, { ...ok, ph: 'boo' }, { ...ok, left: 1e9 }, { ...ok, left: NaN }, { ...ok, c: 'nonsense' }, { ...ok, c: null }, { ...ok, c: own }, { ...ok, p: [] }, { ...ok, p: {} }, { ...ok, p: Array.from({ length: S.MAX + 1 }, (_, i) => [`${i}`, 0, 0, 0, 0]) }, { ...ok, p: [['a', 1, 0, 0, 0], ['a', 1, 0, 0, 0]] }, { ...ok, p: [['a', 1002, 0, 0, 0]] }, { ...ok, p: [['a', 5, 100, 0, 0]] }, { ...ok, p: [['a', 0, 0, 5, 0]] }, { ...ok, p: [[7, 0, 0, 0, 0]] }, { ...ok, p: [['a', '<b>', 0, 0, 0]] }]) assert.equal(cleanShow(bad), null, JSON.stringify(bad)?.slice(0, 90));
  assert.equal(cleanShow({ ...ok, win: 'a' }).win, null, 'nobody has won while it runs'); assert.equal(cleanShow({ ...ok, ph: 'over', win: 'zz' }).win, null); assert.deepEqual(cleanShow({ ...ok, p: [['a', 5, 1, 0, 0, 'more']], more: 1 }).p, [['a', 5, 1, 0, 0]]);
});
test('in words, for each of them, and what is news', () => {
  const name = (id) => ({ a: 'Alpha', b: 'Bravo' })[id], s = (ph, p, win = null) => ({ id: 'g', k: 'show', ph, win, c: CODE, p }), say = (q, me, ...r) => showWords(q, me, name, ...r); assert.deepEqual([0, 1, 502, 1001].map(markText), ['–', '0.0', '50.1', '100.0']);
  assert.equal(say(s('lobby', [['a', 0, 0, 0, 0]]), 'b'), 'Alpha calls a slopestyle contest'); assert.equal(say(s('lobby', [['a', 0, 0, 0, 0]]), 'a'), 'Slopestyle: building the course'); assert.equal(say(s('lobby', [['a', 0, 0, 0, 0], ['b', 0, 0, 0, 0]]), 'a'), 'Slopestyle: 2 riders are in');
  const mid = s('ride', [['a', 502, 0, 0, 0], ['b', 0, 0, 0, 0]]); assert.equal(say(mid, 'b'), 'Run 1 of 2: a trick off every jump'); assert.equal(say(mid, 'b', { of: 7, at: 3, total: 21.44 }), 'Run 1: 3 of 7 jumps, 21.4'); assert.equal(say(mid, 'a'), '50.1. Run 2 of 2: the better one counts'); assert.equal(say(mid, 'c'), 'Slopestyle: Alpha leads with 50.1');
  const end = s('ride', [['a', 502, 0, 300, 2], ['b', 631, 0, 0, 0]]); assert.equal(say(end, 'a'), '12.9 behind Bravo'); assert.equal(say(s('ride', [['a', 702, 0, 300, 2], ['b', 631, 0, 0, 0]]), 'a'), '70.1: you lead');
  const over = s('over', [['a', 502, 0, 300, 2], ['b', 631, 0, 1, 3]], 'b'); assert.equal(say(over, 'b'), 'You win with 63.0!'); assert.equal(say(over, 'a'), 'Bravo wins with 63.0'); const alone = s('over', [['a', 502, 0, 300, 2]]); assert.equal(say(alone, 'a', null, 40), '50.1: your best yet'); assert.equal(say(alone, 'a', null, 62.3), '50.1. Your best: 62.3');
  const lob = s('lobby', [['a', 0, 0, 0, 0], ['b', 0, 0, 0, 0]]); assert.equal(showNews(null, lob, 'c'), 'call'); assert.equal(showNews(lob, lob, 'c'), null); assert.equal(showNews(lob, mid, 'a'), 'go'); assert.equal(showNews(mid, mid, 'a'), null); assert.equal(showNews(mid, s('ride', [['a', 502, 0, 0, 0], ['b', 631, 0, 0, 0]]), 'b'), 'lead'); assert.equal(showNews(end, over, 'b'), 'win'); assert.equal(showNews(end, over, 'a'), 'end'); assert.equal(showNews(null, over, 'a'), null);
});
test('what is kept of it: runs, the best one, the wins, and what they bring', () => {
  const P = new Progress(null); P.judged(41.2); P.judged(66.6); P.judged(50); near(P.stats.showBest, 66.6); P.show(false); P.show(true); assert.deepEqual([P.stats.shows, P.stats.showWins], [3, 1]); const has = (id) => !!P.unlocked[id]; assert.ok(has('show1') && has('showwin') && !has('show2')); P.judged(81); assert.ok(has('show2'));
});
