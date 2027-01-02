// The riders you race (src/field.js): they do the times they are on for, ride like people, leave each other and you room, are the same
// for everybody in a group run, and the order and gaps shown are the true ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELD as F, Field, Plan, Racer, canRace, drawField, fieldRows, gridOf, howMany, inOrder, lineOn, nth, packWords, REAL, Replan, shortList, whoReal, withReal } from '../src/field.js';
import { LIE, encodeGhost, decodeGhost, fallsAs, lieOf, pace, refTime, MEDAL_PACE } from '../src/runs.js';
import { lineAt } from '../src/locals.js';
import { FeatureIndex, planFeatures } from '../src/trails.js';
import { cleanField, raceLog, timeAt } from '../src/crew.js';
import { Progress } from '../src/progress.js';

const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`), STEP = 1 / 60;
const trail = (wind = 1.1, n = 120) => { const pts = []; let x = 0, z = 0; for (let i = 0; i < n; i++) { pts.push({ x, z }); const h = Math.sin(i * 0.35) * wind; x += Math.sin(h) * 7; z -= Math.cos(h) * 7; } return { id: 'q', name: 'Q', kind: 'mtb', gravity: true, diff: 2, width: 1.4, pts, len: (n - 1) * 7 }; };
const hill = (run, jumps = true) => { const I = new FeatureIndex(jumps ? planFeatures([run]) : []); return (x, z) => 500 + z * 0.14 + I.height(x, z); };
const field = (run, o = {}) => { const H = hill(run, false), who = drawField({ seed: 'a', ref: refTime(run.pts, H), ...o }), P = pace(run.pts, H); return who.map((w, i) => ({ who: w, plan: new Plan(P, run.len, w, F.GRID[0] + (2 - Math.floor(i / 2)) * F.GRID[1]) })); };

test('who rides: the same field from the same number, times round your best or the medals, nobody faster than a rider can be', () => {
  const a = drawField({ seed: 'x', ref: 100 }), b = drawField({ seed: 'x', ref: 100 }), c = drawField({ seed: 'y', ref: 100 });
  assert.deepEqual(a, b); assert.notDeepEqual(a, c); assert.equal(a.length, F.N); assert.equal(new Set(a.map((r) => r.name)).size, F.N);
  for (let i = 1; i < a.length; i++) assert.ok(a[i].time >= a[i - 1].time);
  near(a[0].time / 100, MEDAL_PACE.gold, 0.02, 'the winner is a gold rider'); assert.ok(a.at(-1).time > 100 * MEDAL_PACE.bronze * 0.98);
  const best = drawField({ seed: 'x', ref: 100, best: 150 }); assert.ok(best.filter((r) => r.time < 150).length === 2, 'two quicker than your best, three slower'); assert.ok(best.every((r) => Math.abs(r.time / 150 - 1) < 0.15));
  for (const n of [1, 3, 8]) { const f = drawField({ seed: 3, n, ref: 100, best: 60 }); assert.equal(f.length, n); assert.ok(f.every((r) => r.time >= 100 * F.FLOOR), 'a best nobody could ride is not chased'); }
});

test('each crosses the line in just their time, never backwards, no harder on pedals or brakes than a rider can, and stops before the trail ends', () => {
  const run = trail(1.3, 150);
  for (const best of [0, 115]) for (const { who, plan } of field(run, { best })) {
    assert.equal(plan.when(0).s, plan.from); assert.equal(plan.when(plan.wait * 0.9).v, 0); near(plan.when(who.time).s, run.len - F.END, 0.02, 'at the line'); assert.ok(plan.when(who.time - 0.2).s < run.len - F.END);
    let was = plan.when(0), hard = 0; for (let t = 0; t < who.time + 8; t += 0.05) { const p = plan.when(t); assert.ok(p.s >= was.s - 1e-9 && p.v >= 0 && p.v < 20, `${p.v} m/s`); near(p.s - was.s, (p.v + was.v) / 2 * 0.05, 0.02, 'as far as the speed says'); hard = Math.max(hard, (p.v - was.v) / 0.05); was = p; }
    assert.ok(hard < 6, `${hard} m/s²`); assert.ok(was.v < 1e-6 && was.s < run.len && was.s > run.len - F.END + 2, `stops at ${was.s} of ${run.len}`);
    for (const s of [plan.from + 1, 60, 200, 500, run.len - F.END]) near(plan.when(plan.by(s)).s, s, 0.02, 'when they come by there'); assert.equal(plan.by(run.len), null);
  }
});

test('slower where the trail turns, and everybody in their own way', () => {
  const pts = []; for (let i = 0; i <= 60; i++) pts.push({ x: 0, z: -5 * i }); for (let i = 1; i <= 12; i++) pts.push({ x: 7 - 7 * Math.cos(i * Math.PI / 12), z: -300 - 7 * Math.sin(i * Math.PI / 12) }); for (let i = 1; i <= 40; i++) pts.push({ x: 14, z: -300 + 5 * i });
  const run = { pts, len: 300 + 7 * Math.PI + 200, kind: 'mtb', width: 1.4 }, L = field(run);
  for (const { plan } of L) { const v = (s) => plan.when(plan.by(s)).v; assert.ok(v(310) < v(260) * 0.75, `${v(310)} in the hairpin, ${v(260)} before it`); }
  const ratio = (s) => { const [a, b] = [L[0], L[1]].map(({ plan }) => plan.when(plan.by(s)).v); return a / b; }; assert.ok(Math.abs(ratio(120) - ratio(155)) > 0.01, 'stronger here, weaker there');
});

test('together on the trail: near the line, no sideways snap, nobody through anybody, and off the ground only over jumps', () => {
  const run = trail(1.1, 150), H = hill(run), L = field(run).map((r, i) => ({ ...r, o: new Racer(run, r.plan, r.who, i) })); let close = 0, through = 0, flights = 0;
  for (let t = 0; t < 60; t += STEP) {
    for (const r of L) r.s = r.plan.when(t).s;
    for (const r of L) { const o = r.o, side = o.side, y = o.y; o.clock = t; o.others = L.filter((x) => x !== r).map((x) => ({ s: x.s, side: x.o.side, v: x.o.v })); o.step(STEP, H); const p = lineAt(run.pts, o.s); near(Math.hypot(o.x - p.x, o.z - p.z), Math.abs(o.side), 1e-6); near(o.s, r.s, 1e-9); assert.ok(Math.abs(o.side) <= o.wide + 1e-9); assert.ok(Math.abs(o.side - side) <= F.SLIDE * STEP + 1e-9); if (y != null) assert.ok(Math.abs(o.y - y) < 0.35); assert.ok(o.y - H(o.x, o.z) > -0.2 && o.air < 2); if (o.air > 0.3) flights++; }
    for (let i = 0; i < L.length; i++) for (let j = 0; j < i; j++) if (Math.abs(L[i].s - L[j].s) < 1.4) { close++; if (Math.abs(L[i].o.side - L[j].o.side) < 0.5) through++; }
  }
  assert.ok(close > 60, `${close} times side by side`); assert.ok(through < close * 0.06, `${through} of ${close} through one another`); assert.ok(flights > 30);
});

test('they leave you room: you come through from behind, and one who rides behind you keeps out of your camera', () => {
  const run = trail(0.3, 150), H = hill(run, false), [r] = field(run, { n: 1 }), o = new Racer(run, r.plan, r.who, 0); let met = null;
  const you = { s: 0, side: o.lane * 0.8, v: 10, you: true }; let gap = -9;
  for (let t = 5; t < 40; t += STEP) { gap += 0.6 * STEP; you.s = r.plan.when(t).s + gap; o.clock = t; o.others = [you]; o.step(STEP, H); if (Math.abs(gap) < 0.05) met = Math.abs(o.side - you.side); if (gap > 4 && gap < 6) assert.ok(Math.abs(o.side - you.side) > F.ROOM - 0.02, `${o.side - you.side} m beside your line, ${gap} m behind you`); }
  assert.ok(met > F.ROOM - 0.02, `${met} m between you as you pass`);
});

test('how it stands: places by who is furthest down, gaps in seconds that come true, times once they are in', () => {
  const run = trail(1.1, 150), L = field(run), h = {}, mine = L[2].plan, at = (t) => mine.when(Math.max(0, t - 0.4)).s; let checked = 0;   // you: a shadow of the third, 0.4 s down
  const end = L[2].who.time + 0.4, seen = []; for (let t = 0; t < end; t += STEP) { raceLog(h, { tag: 1, at: at(t), t }); if (Math.round(t / STEP) % 300 === 299) seen.push([t, fieldRows(L, t, { at: at(t), t, hist: h.race.hist }, timeAt)]); }
  for (const [t, rows] of seen) {
    const all = inOrder([{ id: 'you', you: true, at: at(t), t }, ...rows]); assert.deepEqual(all.map((r) => r.place), all.map((_, i) => i + 1));
    for (const r of rows) { const { plan, who } = L.find((x) => x.who.id === r.id); assert.ok(r.bot); if (r.done) { assert.ok(t >= who.time && r.time === who.time && all.indexOf(all.find((x) => x.id === r.id)) < all.findIndex((x) => x.you)); continue; }
      near(r.at, plan.when(t).s, 1e-9); if (r.at >= at(t)) { near(r.gap, plan.by(at(t)) - t, 1e-6, 'ahead'); assert.ok(r.gap <= 0); } else { near(r.gap, t - (L[2].plan.by(r.at) + 0.4), 0.1, 'behind'); assert.ok(r.gap >= 0); } checked++; }
    near(rows[2].done ? -0.4 : rows[2].gap, -0.4, 0.15, 'the one you follow'); }
  assert.ok(checked > 20);
  const late = fieldRows(L, 999, { at: 3, t: 999, hist: h.race.hist }, timeAt); assert.ok(late.every((r) => r.done)); assert.equal(inOrder([{ id: 'you', done: true, time: L[1].who.time + 0.01 }, ...late]).find((r) => r.id === 'you').place, 3);
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 103, 111].map(nth), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '103rd', '111th']);
});

test('how a trail falls, in a few numbers: right where the land is there, a fair guess where it is not', () => {
  const run = trail(1.1, 150), H = (x, z) => 500 + z * 0.14 + 6 * Math.sin(z / 90), at = (s) => { const p = lineAt(run.pts, s); return H(p.x, p.z); }, top = at(0);
  const lie = lieOf(run.pts, H), h = fallsAs(lie, run.len); assert.equal(lie.length, Math.round(run.len / LIE.STEP)); assert.ok(lie.every(Number.isInteger));
  for (let s = 0; s <= run.len; s += 13) near(h(0, 0, s), at(s) - top, 1.5, `height ${s} m along`);
  near(h(0, 0, run.len), at(run.len) - top, 0.5, 'the whole of it');
  near(refTime(run.pts, h), refTime(run.pts, H), refTime(run.pts, H) * 0.02, 'as quick down it');
  // land that has come only here and there; the heights elsewhere are nonsense, as they are in the game
  const fall = top - at(run.len), some = (from, to) => { const z0 = lineAt(run.pts, from).z, z1 = lineAt(run.pts, to).z, has = (x, z) => z <= z0 && z >= z1; return fallsAs(lieOf(run.pts, (x, z) => (has(x, z) ? H(x, z) : -4000), has, fall), run.len); };
  for (const [from, to] of [[0, 400], [300, 700], [600, run.len]]) { const g = some(from, to); near(-g(0, 0, run.len), fall, 14, `from ${from} to ${to}`); let was = 1; for (let s = 0; s <= run.len; s += 60) { const y = g(0, 0, s); assert.ok(was - y < 25, 'no cliffs'); was = y; } }
  const none = lieOf(run.pts, () => 0, () => false, fall), flat = lieOf(run.pts, () => 0, () => false); near(none.reduce((a, b) => a + b, 0) / 10, fall, 1); assert.ok(flat.every((d) => d === 0));
  const long = { pts: trail(0.2, 1500).pts }; assert.equal(lieOf(long.pts, H).length, LIE.MAX);
});

test('friends race the same riders: what the call carries gives both the same field, metre for metre, at any frame rate', () => {
  const run = trail(1.1, 150), wire = cleanField(JSON.parse(JSON.stringify(cleanField({ n: 4, ref: 87.654321, seed: 'k3x9' })))); assert.deepEqual(wire, { n: 4, ref: 87.65, seed: 'k3x9' });
  const [a, b] = [0, 1].map(() => field(run, wire)); assert.equal(a.length, 4); for (let t = 0; t < 120; t += 7.3) a.forEach((r, i) => assert.deepEqual(r.plan.when(t), b[i].plan.when(t)));
  // one phone has all of its land, the other none of it yet: the call says how the trail falls
  const full = hill(run, false), call = cleanField(JSON.parse(JSON.stringify(cleanField({ ...wire, lie: lieOf(run.pts, full) })))), scene = { add() {}, remove() {} }, on = (ground, has) => { const f = new Field({ scene, tags: null }); f.meet(run, drawField(call), fallsAs(call.lie || lieOf(run.pts, ground, has), run.len)); return f.list; };
  const [here, there] = [on(full, () => true), on(() => 0, () => false)]; for (let t = 0; t < 120; t += 3.1) here.forEach((r, i) => assert.deepEqual(r.plan.when(t), there[i].plan.when(t)));
  const own = [full, () => 0].map((H) => new Plan(pace(run.pts, H), run.len, a[0].who, 5)); assert.ok(Math.abs(own[0].when(20).s - own[1].when(20).s) > 3, 'which it would not be by the land alone');
  for (const lie of ['1,2', [], ['3'], [NaN], [1e9], new Array(LIE.MAX + 1).fill(1)]) assert.deepEqual(cleanField({ ...wire, lie }), wire);
  const ride = (hz) => { const H = hill(run), o = new Racer(run, new Plan(pace(run.pts, hill(run, false)), run.len, a[0].who, 5), a[0].who, 0); for (let i = 1; i <= 30 * hz; i++) { o.clock = i / hz; o.step(1 / hz, H); } return o; }, s = ride(15), f = ride(120); near(s.s, f.s, 1e-6); near(s.x, f.x, 0.25); near(s.z, f.z, 0.25);
  for (const bad of [null, 5, {}, { n: 0, ref: 60 }, { n: 99, ref: 60 }, { n: 3, ref: 0 }, { n: 3, ref: 'x' }, { n: NaN, ref: 60 }]) assert.equal(cleanField(bad), null);
  assert.equal(cleanField({ n: 3, ref: 60, seed: 'x'.repeat(500) }).seed.length, 24);
  assert.ok(canRace(run)); assert.ok(!canRace({ ...run, len: 120 }) && !canRace({ ...run, kind: 'run' }) && !canRace(null));
});

test('in the picture: only the nearest few whole, the rest as light shapes, nothing left behind when it is over', () => {
  const run = trail(0.6, 150), log = { built: 0, dropped: 0, unmarks: 0 }, v = () => ({ set(...a) { this.at = a; } }), H = hill(run), world = { height: H }, tags = [];
  const f = new Field({ scene: { add() {} }, build: () => { log.built++; return { visible: true, position: v(), rotation: v() }; }, pose() {}, drop: () => log.dropped++, dust() {}, kick() {}, mark() {}, unmark: () => log.unmarks++ });
  assert.equal(f.on, false); assert.deepEqual(f.update(STEP, null, 0, { x: 0, z: 0, speed: 0 }, 'low', () => true, { position: { x: 0, z: 0 } }), []);
  f.meet(run, drawField({ seed: 1, ref: 80 }), hill(run, false)); let wholes = 0, fars = 0, most = 0;
  for (const q of ['low', 'high']) for (let t = 0; t < 30; t += STEP) { const p = lineAt(run.pts, f.list[4].plan.when(t).s - 1), out = f.update(STEP, world, t, { x: p.x, z: p.z, speed: 8 }, q, () => true, { position: { x: p.x - p.dx * 5, z: p.z - p.dz * 5 } }); const w = out.filter((o) => o.model).length; most = Math.max(most, w); assert.ok(w <= F.WHOLE[q], `${w} whole on ${q}`); for (const o of out) { assert.equal(!!o.model, !o.far, 'one of the two'); if (o.model) wholes++; else fars++; } assert.ok(f.list.filter((r) => r.fig.model && r.fig.model.visible).length === w); }
  assert.ok(wholes > 100 && fars > 100 && most > F.WHOLE.low);
  assert.equal(f.dots().length, F.N); f.hide(); assert.ok(f.list.every((r) => !r.fig.model || !r.fig.model.visible)); assert.ok(f.on, 'a replay may still want them');
  // out of sight and far away: nobody is worked out
  f.update(STEP, world, 60, { x: 5000, z: 5000, speed: 0 }, 'low', () => false, { position: { x: 5000, z: 5000 } }); assert.equal(f.out.length, 0);
  f.clear(); assert.equal(f.on, false); assert.equal(log.built, log.dropped); assert.ok(log.built > 0 && log.unmarks > 0);
});

test('a race counts: raced, on the podium, won', () => {
  const p = new Progress({ getItem: () => null, setItem() {} }); p.raced(4, 6); assert.deepEqual([p.stats.races, p.stats.racePodiums, p.stats.raceWins], [1, 0, 0]); p.raced(3, 6); p.raced(1, 6); p.raced(2, 2); assert.deepEqual([p.stats.races, p.stats.racePodiums, p.stats.raceWins], [4, 2, 1]);
  for (const id of ['race1', 'race2', 'race3']) assert.ok(p.unlocked[id], id); assert.ok(!p.unlocked.race4);
});

test('the same riders on two phones whose maps differ by a rounding error', () => {
  const N = F.N; let worst = 0;
  for (let q = 0; q < 60; q++) {
    const pts = []; let x = 0, z = 0, a = q; for (let i = 0; i < 120; i++) { pts.push({ x, z }); a += Math.sin(i * q) * 0.15; x += Math.cos(a) * 7; z += Math.sin(a) * 7; }
    const falls = (_, __, s) => -0.09 * s, len = 119 * 7, who = drawField({ seed: q, n: N, ref: 60 }), P = pace(pts, falls), rows = Math.ceil(N / 2);
    for (const e of [30, 0.9, 0.03]) { const Q = pace(pts.map((p) => ({ x: p.x + e, z: p.z - e / 3 })), falls);
      who.forEach((w, i) => { const from = F.GRID[0] + (rows - 1 - Math.floor(i / 2)) * F.GRID[1], A = new Plan(P, len, w, from), B = new Plan(Q, len, w, from); for (let t = 0; t < 70; t += 0.25) worst = Math.max(worst, Math.abs(A.when(t).s - B.when(t).s)); }); }
  }
  assert.ok(worst < 0.01, `${worst} m apart`);
});

// ---- a mass start (Jan 2 2027)
const pack = (run, o = {}) => { const H = hill(run, false), P = pace(run.pts, H), who = drawField({ seed: 'm', n: F.MASS.N, ref: refTime(run.pts, H), ...o }), n = who.length; return who.map((w, i) => { const g = gridOf(i, n); return { who: w, g, plan: new Plan(P, run.len, w, g.s, g.lag), o: null }; }); };

test('a mass start: 29 riders with names of their own, some quicker than you, most to be caught; an ordinary race is what it was', () => {
  const run = trail(0.8, 150), M = F.MASS, L = drawField({ seed: 'm', n: M.N, ref: 100, best: 150 });
  assert.equal(L.length, 29); assert.equal(new Set(L.map((r) => r.name)).size, 29); assert.ok(F.NAMES.length + M.NAMES.length >= 29 && new Set([...F.NAMES, ...M.NAMES]).size === F.NAMES.length + M.NAMES.length);
  const quicker = L.filter((r) => r.time < 150).length; assert.ok(quicker >= 3 && quicker <= 9, `${quicker} quicker than your best`); assert.ok(L.at(-1).time > 150 * 1.28);
  const R = drawField({ seed: 'm', n: M.N, ref: 100 }); assert.ok(R.every((r) => r.time >= 100 * F.FLOOR) && R.at(-1).time > 190, 'the last of them rides like a beginner');
  assert.equal(howMany(run), F.N); assert.equal(howMany(run, 1, true), 29); assert.equal(howMany({ ...run, len: M.LEN - 1 }, 1, true), F.N, 'too short for so many'); assert.equal(howMany(run, 4, true), 26); assert.equal(howMany(run, 30, true), M.WITH); assert.equal(howMany(run, 2), F.N - 1); assert.equal(howMany(run, 5), F.WITH);
  for (let i = 0; i < 5; i++) { const g = gridOf(i, 5); assert.deepEqual([g.s, g.side, g.lag], [F.GRID[0] + (2 - Math.floor(i / 2)) * F.GRID[1], (i % 2 ? 1 : -1) * F.GRID[2], null]); }
  assert.deepEqual(cleanField({ n: 29, ref: 90, seed: 'q' }), { n: 29, ref: 90, seed: 'q' }, 'friends can call one'); assert.equal(cleanField({ n: 31, ref: 90, seed: 'q' }), null);
});

test('off the line together: nobody stands on anybody, the front goes first, and thirty riders do not ride through one another', () => {
  const run = trail(1.1, 200), H = hill(run), L = pack(run, { best: refTime(run.pts, hill(run, false)) * 1.25 }); L.forEach((r, i) => { r.o = new Racer(run, r.plan, r.who, i, L.length); });
  for (let i = 0; i < L.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot((L[i].g.s - L[j].g.s) / 1.7, (L[i].g.side - L[j].g.side) / 0.9) >= 1, `${i} on ${j}`);
  assert.ok(Math.min(...L.map((r) => r.g.s)) > 2.5, 'all of them in front of you'); assert.ok(Math.max(...L.map((r) => r.g.s)) < 20);
  let close = 0, through = 0; for (let t = 0; t < 60; t += STEP) {
    for (const r of L) r.s = r.plan.when(t).s;
    for (const r of L) { const o = r.o, side = o.side; o.clock = t; o.others = L.filter((x) => x !== r).map((x) => ({ s: x.s, side: x.o.side, v: x.o.v })); o.step(STEP, H); assert.ok(Math.abs(o.side - side) <= F.SLIDE * STEP + 1e-9 && Math.abs(o.side) <= o.wide + 1e-9); }
    for (let i = 0; i < L.length; i++) for (let j = 0; j < i; j++) if (Math.abs(L[i].s - L[j].s) < 1.4) { close++; if (Math.abs(L[i].o.side - L[j].o.side) < 0.5) through++; }
  }
  assert.ok(close > 15000, `${close} times side by side`); assert.ok(through < close * 0.02, `${through} of ${close} through one another`);
  for (const { who, plan } of L) near(plan.when(who.time).s, run.len - F.END, 0.02, 'still in just their time');
});

test('a list of thirty is cut to what one reads, and says how many you passed', () => {
  const rows = (me, n = 30) => Array.from({ length: n }, (_, i) => (i === me ? { you: true } : { bot: true }));
  assert.deepEqual(shortList(rows(14)), [0, 1, 2, -1, 12, 13, 14, 15, 16, -1]); assert.deepEqual(shortList(rows(0)), [0, 1, 2, -1]); assert.deepEqual(shortList(rows(29)), [0, 1, 2, -1, 27, 28, 29]); assert.deepEqual(shortList(rows(4)), [0, 1, 2, 3, 4, 5, 6, -1]); assert.deepEqual(shortList(rows(2, 6)), [0, 1, 2, 3, 4, 5]);
  const friend = rows(14); friend[22] = { name: 'Ana' }; assert.deepEqual(shortList(friend), [0, 1, 2, -1, 12, 13, 14, 15, 16, -1, 22, -1]);
  assert.equal(packWords(rows(14)), 'Mass start · you passed 15 riders'); assert.equal(packWords(rows(28)), 'Mass start · you passed 1 rider'); assert.equal(packWords(rows(29)), 'Mass start · nobody passed yet'); assert.equal(packWords(rows(0)), 'Mass start · you passed all 29 riders'); assert.equal(packWords(rows(2, 6)), 'Race');
  const p = new Progress({ getItem: () => null, setItem() {} }); p.raced(2, 6); assert.equal(p.stats.massPassed, 0); p.raced(9, 30, true); assert.deepEqual([p.stats.masses, p.stats.massPassed, p.stats.massWins], [1, 21, 0]); p.raced(1, 30, true); p.raced(20, 30, true); assert.deepEqual([p.stats.masses, p.stats.massPassed, p.stats.massWins], [3, 29, 1]);
});

// ---- real riders, on the line they rode (Jan 2 2027)
// a run down a trail as the game records it: speed, a line that wanders to the side, a stop where they fell; through the same code as the board's
const rode = (run, { v = 7, wander = 0.8, fell = 0, late = 0.3 } = {}) => { const g = [], end = run.len - F.END; let s = 0, t = 0; for (; s < end; t += 0.1) { const p = lineAt(run.pts, s), w = wander * Math.sin(s / 23); g.push(p.x - p.dz * w, 500, p.z + p.dx * w, 0); if (t > late && !(fell && s > 200 && t < fell)) s += v * (1 + 0.25 * Math.sin(s / 40)) * 0.1; } return { time: t, ghost: decodeGhost(encodeGhost(g)) }; };

test('a real rider\'s run: where they were, when, and on which side, and over the line in just their time', () => {
  const run = trail(1.1, 150); for (const o of [{}, { v: 9, wander: 0.3 }, { v: 5, fell: 60 }]) {
    const { time, ghost } = rode(run, o), L = lineOn(run, ghost, time); assert.ok(L, JSON.stringify(o)); const P = new Replan(L, run.len, { time }, 8); let was = 0, worst = 0, side = 0, n = 0;
    for (let t = 0; t <= time + 5; t += 0.05) { const p = P.when(t); assert.ok(p.s >= was - 1e-9 && p.v >= 0 && p.v < 16, `${p.v}`); was = p.s; if (t < time - 0.5 && p.s > 75) { const g = Math.min(ghost.length / 4 - 1, Math.round(t / 0.2)), q = lineAt(run.pts, p.s), sd = P.side(t); worst = Math.max(worst, Math.hypot(q.x - q.dz * sd - ghost[g * 4], q.z + q.dx * sd - ghost[g * 4 + 2])); side = Math.max(side, Math.abs(sd)); n++; } }
    assert.ok(n > 500 && worst < (o.fell ? 3 : 1.5), `${worst} m from where they were`); near(side, (o.wander ?? 0.8), 0.25); near(P.when(time).s, run.len - F.END, 0.05, 'at the line'); assert.ok(P.when(time - 0.3).s < run.len - F.END); assert.ok(was < run.len);
    assert.equal(P.when(0).s, 8); for (const s of [90, 200.5, 700, run.len - F.END]) near(P.when(P.by(s)).s, s, 0.05, 'when they come by there'); assert.equal(P.by(run.len), null);
  }
  // no run down this trail: another trail's line, half of one, one whose time is not its own
  const { time, ghost } = rode(run); assert.equal(lineOn(trail(0.2, 150), ghost, time), null); assert.equal(lineOn(run, ghost.slice(0, ghost.length / 8 * 4), time / 2), null); assert.equal(lineOn(run, ghost, time + 9), null); assert.equal(lineOn(run, null, time), null);
});

test('which of them ride: the fastest and those nearest to you, each for a made-up one of much the same time', () => {
  const rows = [90, 100, 110, 118, 121, 125, 140, 190, 400].map((secs, id) => ({ id, rider: `R${id}`, secs }));
  assert.deepEqual(whoReal(rows, 120, 4).map((r) => r.secs), [90, 118, 121, 125]); assert.deepEqual(whoReal(rows, 120, 20).map((r) => r.secs), [90, 100, 110, 118, 121, 125, 140, 190], 'nobody you would never see'); assert.deepEqual(whoReal([], 120, 4), []);
  const who = drawField({ seed: 'x', ref: 100, best: 120 }), runs = whoReal(rows, 120, REAL.MOST[0]).map((r) => ({ id: r.id, name: r.rider, time: r.secs, line: {} })), W = withReal(who, runs);
  assert.equal(W.length, who.length); assert.equal(W.filter((w) => w.real).length, 4); assert.equal(new Set(W.map((w) => w.id)).size, W.length); for (let i = 1; i < W.length; i++) assert.ok(W[i].time >= W[i - 1].time); for (const r of runs) assert.equal(W.find((w) => w.id === `real:${r.id}`).time, r.time);
  assert.deepEqual(withReal(who, []), who);
});

test('real ones and made-up ones share a race: no side step, none through another, the places true', () => {
  const run = trail(1.1, 150), H = hill(run), ref = refTime(run.pts, hill(run, false)), P = pace(run.pts, hill(run, false)), runs = [{ v: 8 }, { v: 8.3, wander: 1.2 }, { v: 7.6, wander: 0.2 }].map((o, id) => { const { time, ghost } = rode(run, o); return { id, name: `R${id}`, time, line: lineOn(run, ghost, time) }; });
  const who = withReal(drawField({ seed: 'm', ref, best: runs[1].time }), runs), L = who.map((w, i) => { const g = gridOf(i, who.length), plan = w.line ? new Replan(w.line, run.len, w, g.s) : new Plan(P, run.len, w, g.s, g.lag); return { who: w, plan, o: new Racer(run, plan, w, i, who.length) }; }); assert.equal(L.filter((r) => r.plan instanceof Replan).length, 3);
  let close = 0, through = 0; for (let t = 0; t < 70; t += STEP) { for (const r of L) r.s = r.plan.when(t).s; for (const r of L) { const o = r.o, side = o.side; o.clock = t; o.others = L.filter((x) => x !== r).map((x) => ({ s: x.s, side: x.o.side, v: x.o.v })); o.step(STEP, H); assert.ok(Math.abs(o.side - side) <= F.SLIDE * STEP + 1e-9); } for (let i = 0; i < L.length; i++) for (let j = 0; j < i; j++) if (Math.abs(L[i].s - L[j].s) < 1.4) { close++; if (Math.abs(L[i].o.side - L[j].o.side) < 0.5) through++; } }
  assert.ok(close > 60 && through < close * 0.12, `${through} of ${close}`);
  const rows = inOrder(fieldRows(L, 30, { at: 120, t: 30, hist: [] }, () => null)); assert.equal(rows.filter((r) => r.real).length, 3); for (let i = 1; i < rows.length; i++) assert.ok(rows[i].at <= rows[i - 1].at);
});

test('the real riders of a group run: named in the call, the same on every phone, whether their line came or not', () => {
  const run = trail(1.1, 150), call = { n: 4, ref: 90, seed: 'k3', r: [[7, 'Ann', 88.123], ['b-9', 'Bo', 97]] }, wire = cleanField(JSON.parse(JSON.stringify(cleanField(call)))); assert.deepEqual(wire.r, [[7, 'Ann', 88.12], ['b-9', 'Bo', 97]]);
  const who = drawField(wire), plain = withReal(who, wire.r.map(([id, name, time]) => ({ id, name, time }))), line = { s: [0, run.len], w: [0, 0] }, lined = withReal(who, wire.r.map(([id, name, time], i) => ({ id, name, time, ...(i === 0 && { line, kit: [1, 2, 3] }) })));
  assert.equal(plain.length, 4); assert.deepEqual(plain.map((w) => [w.id, w.name, w.time]), lined.map((w) => [w.id, w.name, w.time])); assert.deepEqual(plain.filter((w) => w.real).map((w) => w.name), ['Ann', 'Bo']);
  for (const [i, w] of plain.entries()) { const P = new Plan(pace(run.pts, hill(run, false)), run.len, w, F.GRID[0] + (2 - Math.floor(i / 2)) * F.GRID[1]), o = P.when(w.time); assert.ok(Math.abs(o.s - (run.len - F.END)) < 0.6, `${w.name}: ${o.s} of ${run.len - F.END}`); }   // without their line: down in their time
  // what a stranger may not send
  for (const r of ['x', [[1, 'A']], [[{}, 'A', 60]], [['a b', 'A', 60]], [[1, 5, 60]], [[1, 'A', 1e9]], [[1, 'A', NaN]], [null]]) assert.equal(cleanField({ ...call, r }).r, undefined, JSON.stringify(r));
  const many = Array.from({ length: 40 }, (_, i) => [i, 'N'.repeat(99), 60 + i]); assert.equal(cleanField({ ...call, r: many }).r.length, 4); assert.equal(cleanField({ ...call, n: 29, r: many }).r.length, 10); assert.equal(cleanField({ ...call, r: many }).r[0][1].length, 24);
});
