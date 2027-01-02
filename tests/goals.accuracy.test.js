// The goals of a trail (src/goals.js, src/trailgoals.js): which jumps are its own, when one counts as flown, what each trail asks, what is kept
// and what it is worth.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GOALS, Tally, goalWords, cleanGoals, countOf, marksHtml } from '../src/goals.js';
import { jumpsOn, goalsOf, needOf } from '../src/trailgoals.js';
import { prepareArea } from '../src/area.js';
import { mergeRoutes } from '../src/runs.js';
import { FeatureIndex, parseArea, pointAt, progressAlong } from '../src/trails.js';
import { makeFrame, unpackPark } from '../src/geo.js';
import { TestTerrain } from '../src/terrain.js';
import { newBike, step, placeBike } from '../src/bike.js';
import { Progress, ACH, xpFrom } from '../src/progress.js';
import { STATIONS } from '../src/garage.js';

const G = GOALS, table = (z, o = {}) => ({ kind: 'table', h: 1.2, ramp: 4, len: 11, halfW: 1.4, x: 0, z, dx: 0, dz: -1, wood: 0, gap: 0, ...o });
const trail = (len = 400) => ({ kind: 'mtb', len, pts: Array.from({ length: len / 10 + 1 }, (_, i) => ({ x: 0, z: -i * 10 })) });
const drop = (z, o = {}) => ({ kind: 'drop', h: 1.2, run: 6, face: 2, len: 8, halfW: 1.4, x: 0, z, dx: 0, dz: -1, ...o });
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('which jumps are a trail\'s own, and where their lips are', () => {
  const F = [table(-100), table(-60, { dz: 1 }), table(-150, { x: 3 }), table(-200, { dx: 1, dz: 0 }), { ...table(-220), kind: 'roller' }, drop(-250), drop(-280, { dz: 1 }), drop(-300, { len: 0, step: 0.4 }), table(-340, { land: 6, dz: 1 }), table(-2), table(-395)], J = jumpsOn(trail(), F);
  assert.deepEqual(J.map((j) => -j.f.z), [60, 100, 250], 'both ways over a tabletop, one way off a drop; none beside it, across it, or at its very ends');
  assert.deepEqual(J.map((j) => j.s), [60 - 1.5, 100 - 1.5, 250 + 2]);   // (a tabletop's lip: ramp 4 of 11 m; a drop's: where its run-up ends)
});

test('how many of them: all of a few, three quarters of many', () => { assert.deepEqual([3, 4, 5, 6, 8, 10, 20, 35].map(needOf), [3, 4, 5, 5, 6, 8, 15, 27]); });

test('what a trail asks: its jumps when it has three, else a speed its own fall allows; points that grow with the jumps', () => {
  const flat = (x, z) => 0, hill = (x, z) => 500 + z * 0.12, jumpy = goalsOf(trail(), [table(-60), table(-100), table(-150)], hill); assert.deepEqual([jumpy.need, jumpy.top, jumpy.style], [3, 0, 650]);
  const two = goalsOf(trail(), [table(-60), table(-100)], hill), none = goalsOf(trail(), [], hill), level = goalsOf(trail(), [], flat); assert.deepEqual([two.need, two.style, none.style], [0, 500, 300]);
  assert.equal(two.top, none.top); assert.ok(none.top > level.top + 5, `${none.top} on a hill, ${level.top} on the flat`); assert.ok(level.top >= G.TOP[0] && none.top <= G.TOP[1]);
  assert.equal(goalsOf(trail(2000), Array.from({ length: 40 }, (_, i) => table(-30 - i * 48)), hill).style, G.STYLE_MOST);
});

test('a run: what counts as flown, as style, as fast and as clean', () => {
  const g = goalsOf(trail(), [table(-60), table(-100), table(-150)], () => 0), c = new Tally(g); assert.equal(c.done(), 0); assert.equal(c.done(true), G.CLEAN);
  c.launch(58); assert.ok(!c.land(59, 0.2), 'a skip over the lip'); c.launch(58); assert.ok(!c.land(59.2, 0.5), 'down again on its deck\'s edge'); assert.ok(!c.land(70, 1), 'no launch, no flight'); c.launch(63); assert.ok(!c.land(70, 0.6), 'off its far side');
  c.launch(58); assert.ok(c.land(66, 0.7)); assert.equal(c.flown.size, 1); c.launch(58); assert.ok(!c.land(66, 0.7), 'the same one again'); assert.equal(c.flown.size, 1);
  c.launch(98); c.crash(); assert.ok(!c.land(110, 1), 'a crash is not a landing'); assert.equal(c.done(true), 0); c.launch(98); c.land(108, 0.8); c.launch(147); c.land(158, 0.9); assert.equal(c.done(), G.RIDE);
  c.score(-50); c.score(640); assert.equal(c.done(), G.RIDE); c.score(10); assert.equal(c.done(), G.RIDE | G.STYLE);
  const s = goalsOf(trail(), [], (x, z) => z * 0.1), d = new Tally(s); d.ride((s.top - 0.5) / 3.6); assert.equal(d.done(), 0); d.ride(s.top / 3.6 + 1e-6); d.ride(1); assert.equal(d.done(true), G.RIDE | G.CLEAN);
});

test('the game\'s own bike: pedalled at a tabletop it flies it, rolled over slowly it does not', () => {
  const f = table(-60, { h: 1.4 }), T = trail(200), g = goalsOf(T, [f, table(-500), table(-510)], () => 0); g.need = 1; const ride = (v) => {
    const w = new TestTerrain((x, z) => z * 0.1, 200); w.features = new FeatureIndex([f]); const b = newBike(0, 0, -20, 0, 'trail'); placeBike(w, b, 0, -20, 0); b.v = { x: 0, y: -v * 0.1, z: -v }; const c = new Tally(g);
    for (let i = 0; i < 1200 && b.p.z > -110; i++) for (const e of step(w, b, { pedal: b.speed < v ? 1 : 0, brake: b.speed > v + 0.5 ? 0.6 : 0, steer: 0, lean: 0 }, 1 / 120)) { const s = progressAlong(T, b.p.x, b.p.z).at; if (e.type === 'launch') c.launch(s); if (e.type === 'land') c.land(s, e.airtime); if (e.type === 'crash') c.crash(); }
    return c; };
  const fast = ride(10), slow = ride(2.5); assert.equal(fast.flown.size, 1); assert.equal(fast.falls, 0); assert.equal(slow.flown.size, 0);
});

test('Whistler: every bike trail has its three, most of them ask for jumps, and every jump is one you come over', () => {
  const j = unpackPark(JSON.parse(readFileSync(new URL('../data/trails/whistler.json', import.meta.url), 'utf8'))), frame = makeFrame(j.lat, j.lon), area = parseArea(j.elements, frame), F = prepareArea(area).featureList;
  const R = mergeRoutes(area.trails).filter((r) => r.kind === 'mtb' && r.name && r.len > 300); let jumpy = 0, all = 0; assert.ok(R.length > 100 && F.length > 300, `${R.length} trails, ${F.length} things`);
  for (const r of R) {
    const g = goalsOf(r, F, () => 0); assert.ok(g.style >= G.STYLE_BASE && g.style <= G.STYLE_MOST && g.style % 50 === 0); assert.ok(g.need ? g.need <= g.jumps.length && !g.top : g.top >= G.TOP[0] && g.top <= G.TOP[1]);
    if (g.need) jumpy++; for (const q of g.jumps) { all++; const p = pointAt(r.pts, q.s); assert.ok(Math.hypot(p.x - q.f.x, p.z - q.f.z) < q.f.len / 2 + 2, r.name); }
  }
  assert.ok(jumpy > R.length / 3, `${jumpy} of ${R.length} ask for jumps`); console.log(`${jumpy} of ${R.length} trails ask for jumps, ${all} jumps`);
});

test('in words: what is asked, how far you are, in both units, and nothing that reads wrong', () => {
  const g = goalsOf(trail(), Array.from({ length: 7 }, (_, i) => table(-40 - i * 40)), () => 0), c = new Tally(g); c.flown = new Set([0, 1]); c.points = 350; const w = goalWords(g, c);
  assert.deepEqual(w.map((x) => x.text), ['Top to bottom without a crash', 'Fly 6 of the 7 jumps', `${1050 - 0 > 999 ? '1 050' : ''} points of tricks`]); assert.deepEqual(w.map((x) => x.at), ['so far', '2/6', '350/1 050']);
  const s = goalsOf(trail(), [], () => 0), mph = goalWords(s, null, (v) => `${Math.round(v / 1.609344)} mph`); assert.match(mph[1].text, /^Touch \d\d mph$/); assert.equal(goalWords(goalsOf(trail(), [1, 2, 3].map((i) => table(-60 * i)), () => 0))[1].text, 'Fly all 3 jumps');
  assert.equal((marksHtml(5).match(/class="on"/g) || []).length, 2); assert.match(marksHtml(5), /2 of 3 goals/);
});

test('kept with your progress: each goal once, in whichever run; merged with the account\'s copy; XP; trophies', () => {
  const st = store(), P = new Progress(st); let r = P.reached('a', G.CLEAN | G.STYLE); assert.equal(r.fresh, 5); assert.equal(P.goalsOf('a'), 5); const xp = P.xp; r = P.reached('a', G.CLEAN); assert.equal(r.fresh, 0); assert.equal(P.xp, xp);
  r = P.reached('a', G.RIDE); assert.deepEqual([r.fresh, r.all], [G.RIDE, G.ALL]); assert.deepEqual(r.list.map((a) => a.id), ['goal1']); assert.equal(P.stats.goals, 3); assert.equal(P.stats.goalTrails, 1); assert.equal(P.stats.goalRuns, 0);
  assert.equal(xpFrom({ stats: { goals: 3 } }), 3 * G.XP); r = P.reached('b', G.ALL); assert.deepEqual(r.list.map((a) => a.id).filter(Boolean), ['goal3']); P.save(); const Q = new Progress(st); assert.deepEqual(Q.goals, { a: 7, b: 7 }); assert.equal(Q.stats.goals, 6);
  const O = new Progress(store()); O.reached('a', 1); O.reached('c', 4); O.merge(JSON.parse(JSON.stringify(P.toJSON()))); assert.deepEqual(O.goals, { a: 7, c: 4, b: 7 }); assert.equal(O.stats.goals, 7); assert.equal(O.stats.goalTrails, 2);
  assert.deepEqual(cleanGoals({ a: 3, b: 0, c: 8, d: '2', e: 1.5, f: null }), { a: 3 }); assert.deepEqual(cleanGoals([1]), {}); assert.deepEqual(cleanGoals('x'), {}); assert.deepEqual([0, 1, 5, 7].map(countOf), [0, 1, 2, 3]);
  const T = STATIONS.find((s) => s.id === 'trophy'); assert.ok(ACH.length <= T.cols * 7, `${ACH.length} trophies`);
});
