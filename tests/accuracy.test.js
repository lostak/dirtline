// Accuracy tests worked out by hand: daily trail seeding (same UTC date → same spot and trail for everyone),
// run timing and medals, route measurement and difficulty estimates, generated trail features, rider XP.
import { isHip } from '../src/hips.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, dailySpot, dailyRoute, dailyBoard, msToNextDay } from '../src/daily.js';
import { FEATURED } from '../src/spots.js';
import { hashStr, rng } from '../src/geo.js';
import { fmtTime, medalFor, medalTimes, refTime, MEDAL_PACE, routeStats, mergeRoutes, Run, ghostAt, encodeGhost, linkGhost, decodeGhost, GRADE_STEPS } from '../src/runs.js';
import { planFeatures, featureProfile, featureHeight, bermHeight, circleThrough, pointAt, progressAlong, polyLen, FeatureIndex } from '../src/trails.js';
import { Progress, levelOf, levelXp } from '../src/progress.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b} (±${tol})`);
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

// ---------- daily ----------
test('hash and PRNG: FNV-1a test vectors, pinned mulberry32 stream', () => {
  assert.equal(hashStr(''), 2166136261);
  assert.equal(hashStr('a'), 0xe40c292c);
  const r = rng(1);
  assert.deepEqual([r(), r(), r()], [0.6270739405881613, 0.002735721180215478, 0.5274470399599522]);
  assert.equal(rng(0)(), rng(1)(), 'seed 0 is treated as 1');
});

test('daily spot: pinned for known dates (UTC), independent of list order', () => {
  const pins = { '2026-12-01': 'thredbo', '2026-12-12': 'les2alpes', '2026-12-13': 'crestedbutte', '2026-12-18': 'sunpeaks', '2026-12-25': 'bigsky', '2027-01-01': 'leogang' };
  for (const [day, id] of Object.entries(pins)) {
    assert.equal(dailySpot(day, FEATURED).id, id, day);
    assert.equal(dailySpot(day, [...FEATURED].reverse()).id, id, day + ' reversed');
  }
  // only parks are ever picked, never trail networks
  for (let i = 0; i < 120; i++) { const d = new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10); assert.equal(dailySpot(d, FEATURED).kind, 'park'); }
});

test('daily spot: a park added later never reshuffles earlier days; an empty list gives null', () => {
  const future = [...FEATURED, { id: 'aaa-new', kind: 'park', added: '2027-06-01' }];
  for (const d of ['2026-12-18', '2027-01-01', '2027-05-31']) assert.equal(dailySpot(d, future).id, dailySpot(d, FEATURED).id, d);
  assert.equal(dailySpot('2026-12-18', []), null);
  assert.equal(dailySpot('2026-12-18', FEATURED.filter((s) => s.kind !== 'park')), null);
});

test('daily trail: only named descents ≥ 600 m long and ≥ 60 m drop; the longest piece of the chosen name', () => {
  const R = (name, len, drop, kind = 'mtb') => ({ name, len, drop, kind });
  const routes = [R('A-Line', 1400, 300), R('A-Line', 900, 200), R('Crank It Up', 1200, 280), R('Dirt Merchant', 1500, 320), R('Short', 500, 200), R('Flat', 900, 30), R('Lift', 900, 300, 'lift'), R(null, 2000, 400)];
  assert.deepEqual(['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'].map((d) => dailyRoute(d, routes).name), ['A-Line', 'Crank It Up', 'Dirt Merchant', 'Crank It Up']);
  assert.equal(dailyRoute('2026-12-18', routes).len, 1400);
  for (let i = 0; i < 60; i++) assert.ok(['A-Line', 'Crank It Up', 'Dirt Merchant'].includes(dailyRoute('d' + i, routes).name));
  assert.equal(dailyRoute('2026-12-18', [R('Edge', 600, 60)]).name, 'Edge', 'boundaries are inclusive');
  assert.equal(dailyRoute('2026-12-18', [R('Edge', 599, 60), R('Edge2', 600, 59)]).name, 'Edge2', 'no such descent: the best there is');
  assert.equal(dailyRoute('2026-12-18', [R('Edge', 599, 60), R('Edge', 600, 60), R('Low', 900, 59)]).name, 'Edge', 'never while there is one');
  assert.equal(dailyRoute('2026-12-18', [R('Edge', 249, 60), R('Edge2', 600, 11.9)]), null);
});

test('daily day key is the UTC date; the countdown hits 0 exactly at UTC midnight', () => {
  assert.equal(dayKey(new Date('2026-12-18T23:59:59.999Z')), '2026-12-18');
  assert.equal(dayKey(new Date('2026-12-19T00:00:00.000Z')), '2026-12-19');
  // a rider in UTC−8 at 17:00 local on the 18th is already on the 19th's trail
  assert.equal(dayKey(new Date('2026-12-18T17:00:00-08:00')), '2026-12-19');
  assert.equal(msToNextDay(Date.parse('2026-12-31T23:59:59Z')), 1000);
  assert.equal(msToNextDay(Date.parse('2026-12-18T00:00:00Z')), 86400000);
  assert.equal(msToNextDay(Date.parse('2028-02-28T12:00:00Z')), 12 * 3600000);
  assert.equal(dailyBoard('2026-12-18'), 'day:2026-12-18');
});

// ---------- runs, times, medals ----------
test('fmtTime: m:ss.hh, rounding never shows 60 seconds (regression)', () => {
  assert.deepEqual([0, -1, NaN, Infinity].map(fmtTime), ['--:--', '--:--', '--:--', '--:--']);
  assert.equal(fmtTime(0.004), '0:00.00');
  assert.equal(fmtTime(9.999), '0:10.00');
  assert.equal(fmtTime(59.994), '0:59.99');
  assert.equal(fmtTime(59.996), '1:00.00');
  assert.equal(fmtTime(61.5), '1:01.50');
  assert.equal(fmtTime(119.995), '2:00.00');
  assert.equal(fmtTime(600), '10:00.00');
  assert.equal(fmtTime(3599.99), '59:59.99');
});

test('medals: pace multiples rounded to tenths, inclusive thresholds', () => {
  assert.deepEqual(MEDAL_PACE, { gold: 1.1, silver: 1.3, bronze: 1.65 });
  const route = { pts: [{ x: 0, z: -1000 }, { x: 0, z: 0 }], statsOk: true };
  const m = medalTimes(route, (x, z) => -z * 0.3);       // a steep 1 km straight
  // at the 14 m/s cap most of the way: ≈ 1000/14 = 71.4 s plus the run-up from 2 m/s
  near(m.ref, 72.8027, 1e-3, 'reference time');
  assert.deepEqual({ gold: m.gold, silver: m.silver, bronze: m.bronze, ok: m.ok }, { gold: 80.1, silver: 94.6, bronze: 120.1, ok: true });
  assert.equal(medalTimes(route, () => 0), m, 'cached once measured');
  assert.deepEqual([80.1, 80.11, 94.6, 94.61, 120.1, 120.11, 0, -5, NaN].map((t) => medalFor(t, m)), [3, 2, 2, 1, 1, 0, 0, 0, 0]);
  assert.equal(medalFor(50, null), 0);
});

test('reference times: steeper is faster, uphill is a crawl, flat is pedal pace', () => {
  const pts = [{ x: 0, z: -1000 }, { x: 0, z: 0 }];
  const steep = refTime(pts, (x, z) => -z * 0.3), mild = refTime(pts, (x, z) => -z * 0.02), flat = refTime(pts, () => 0);
  assert.ok(steep < mild && mild < flat);
  near(flat, 109.02, 0.01, 'flat km');
  assert.ok(refTime(pts, (x, z) => z * 0.3) > 900, 'uphill floors at 1 m/s');
  assert.equal(refTime([{ x: 0, z: 0 }, { x: 0, z: -4 }], () => 0), 0, 'too short to time');
});

test('route measurement: drop, grade, steepest pitch, and the difficulty estimate boundary', () => {
  // score = avg grade % + 0.3 × steepest %; 10% even → 13 (Easy, < 13.5); 11% even → 14.3 (Intermediate)
  const a = { pts: [{ x: 0, z: -1000 }, { x: 0, z: 0 }], len: 1000, kind: 'mtb', diff: -1 };
  assert.equal(routeStats(a, (x, z) => -z * 0.10), true);
  near(a.drop, 100, 1e-9); near(a.grade, 0.1, 1e-12); near(a.steep, 0.1, 1e-12);
  assert.equal(a.diff, 0); assert.equal(a.diffEst, true);
  const b = { pts: [{ x: 0, z: 0 }, { x: 0, z: -1000 }], len: 1000, kind: 'mtb', diff: -1 };
  routeStats(b, (x, z) => -z * 0.11);
  assert.equal(b.diff, 1);
  assert.deepEqual(b.pts[0], { x: 0, z: -1000 }, 'turned to run downhill');
  assert.deepEqual(GRADE_STEPS, [13.5, 25, 34]);
  // a rated trail keeps its rating; missing terrain means "not yet"
  const c = { pts: [{ x: 0, z: -1000 }, { x: 0, z: 0 }], len: 1000, kind: 'mtb', diff: 3 };
  routeStats(c, (x, z) => -z * 0.1); assert.equal(c.diff, 3);
  assert.equal(routeStats({ ...c }, () => 0, () => false), false);
});

test('route merging joins pieces end to end in any orientation, exact length', () => {
  const t = (id, pts) => ({ id, name: 'Flow', kind: 'mtb', diff: 1, pts });
  const r = mergeRoutes([t('w2', [{ x: 100, z: 0 }, { x: 200, z: 0 }]), t('w1', [{ x: 100, z: 0 }, { x: 0, z: 0 }]), t('w3', [{ x: 300, z: 0 }, { x: 200, z: 1 }])]);
  assert.equal(r.length, 1);
  assert.equal(r[0].parts, 3);
  assert.equal(r[0].id, 'w1');
  // w3's far end (200, 1) is within 4 m of (200, 0): the joint keeps one point, so the line runs 0 → 300 straight
  near(r[0].len, 300, 1e-9);
  assert.deepEqual(r[0].pts, [{ x: 0, z: 0 }, { x: 100, z: 0 }, { x: 200, z: 0 }, { x: 300, z: 0 }]);
});

test('a timed run: progress along the route, finish within 15 m of the end', () => {
  const route = { pts: [{ x: 0, z: 0 }, { x: 0, z: -200 }], len: 200 };
  const run = new Run(route); run.start();
  const b = { p: { x: 0, y: 0, z: 0 }, yaw: 0 };
  let res = null, n = 0;
  while (!res && n < 10000) { b.p.z -= 0.1; res = run.tick(0.01, b); n++; }   // 10 m/s
  assert.equal(res, 'finished');
  near(-b.p.z, 185.1, 1e-6, 'finishes just past len − 15');
  near(run.t, 18.51, 1e-9);
  near(run.progress, 185.1 / 200, 1e-9);
  const off = new Run(route); off.start();
  for (let i = 0; i < 700 && off.state === 'running'; i++) off.tick(0.01, { p: { x: 60, y: 0, z: -i * 0.1 }, yaw: 0 });
  assert.equal(off.state, 'off', 'more than 45 m off the line for 6 s');
});

test('ghost samples stay 0.1 s apart at any frame rate, so a ghost replays at your real pace (regression)', () => {
  // ghostAt plays samples back 0.1 s apart; recording used to reset its clock to 0 and lose the remainder,
  // so at 60 fps a sample came every 7 frames (0.117 s) and the ghost replayed ~14% too fast
  const route = { pts: [{ x: 0, z: 0 }, { x: 0, z: -2000 }], len: 2000 };
  for (const fps of [30, 60, 120, 144, 165]) {
    const run = new Run(route); run.start();
    const dt = 1 / fps, frames = fps * 20;                            // 20 s of riding at 5 m/s
    for (let i = 1; i <= frames; i++) run.tick(dt, { p: { x: 0, y: 0, z: -5 * i * dt }, yaw: 0 });
    const n = run.ghost.length / 4;
    assert.ok(Math.abs(n - 200) <= 1, `${fps} fps: ${n} samples in 20 s`);
    const g = ghostAt(run.ghost, 10);
    near(g.z, -50, 0.75, `${fps} fps: ghost at 10 s`);   // within one sample (0.1 s · 5 m/s) + a frame
  }
});

test('the run in a challenge link: to 0.1 m as before, in a good third less, whatever it does; and no nonsense gets in', () => {
  let x = 800, y = 1400, z = -3000, v = 6, yaw = 0.4; const g = []; for (let i = 0; i < 5000; i++) { yaw += Math.sin(i / 37) * 0.02 + Math.cos(i / 11) * 0.01; v += Math.sin(i / 53) * 0.06; x -= Math.sin(yaw) * v * 0.1; z -= Math.cos(yaw) * v * 0.1; y -= 0.08 + Math.max(0, Math.sin(i / 20)) * 0.1; g.push(x, y, z, yaw); }
  const s = linkGhost(g), d = decodeGhost(s), old = decodeGhost(encodeGhost(g)); assert.equal(d.length / 4, 2500); for (let i = 0; i < 2500; i++) for (let a = 0; a < 3; a++) near(d[i * 4 + a], g[i * 8 + a], 0.051); for (let i = 0; i < 2500; i += 50) near(Math.sin(d[i * 4 + 3] - old[i * 4 + 3]), 0, 0.03);
  assert.ok(s.length < encodeGhost(g).length * 0.66, `${s.length} ${encodeGhost(g).length}`); assert.match(s, /^2~[\w-]+$/);
  assert.equal(linkGhost([]), ''); for (const bad of ['2~', '2~!!!', '2~____', '2~' + '_'.repeat(4000)]) assert.ok(decodeGhost(bad) === null || decodeGhost(bad).every(Number.isFinite), bad.slice(0, 9)); const cut = decodeGhost(s.slice(0, 1000)); assert.ok(cut.length > 400 && Math.abs(cut[400] - d[400]) < 1e-9, 'a link that was cut short: what there is of it');
});

test('challenge ghost URL round trip keeps positions to 0.1 m', () => {
  const g = []; for (let i = 0; i < 100; i++) g.push(i * 1.234, 1000 - i * 0.5, -i * 2.345, 0);
  const d = decodeGhost(encodeGhost(g));
  assert.equal(d.length / 4, 50);
  for (let i = 0; i < 50; i++) { near(d[i * 4], g[i * 8], 0.051); near(d[i * 4 + 1], g[i * 8 + 1], 0.051); near(d[i * 4 + 2], g[i * 8 + 2], 0.051); }
  assert.equal(decodeGhost('!!!'), null);
});

// ---------- world / trail generation ----------
test('polyline helpers: length, point at distance, progress along', () => {
  const pts = [{ x: 0, z: 0 }, { x: 3, z: 4 }, { x: 3, z: 10 }];
  assert.equal(polyLen(pts), 11);
  assert.deepEqual(pointAt(pts, 2.5), { x: 1.5, z: 2, dx: 0.6, dz: 0.8, seg: 1 });
  assert.deepEqual(pointAt(pts, 8), { x: 3, z: 7, dx: 0, dz: 1, seg: 2 });
  assert.deepEqual(progressAlong({ pts }, 5, 7), { at: 8, dist: 2 });
  const c = circleThrough({ x: 10, z: 0 }, { x: 0, z: 10 }, { x: -10, z: 0 });
  near(c.x, 0, 1e-12); near(c.z, 0, 1e-12); near(c.R, 10, 1e-12);
  assert.equal(circleThrough({ x: 0, z: 0 }, { x: 1, z: 1 }, { x: 2, z: 2 }), null);
});

test('feature profiles: tabletop kicker is h·t², deck flat; roller is h·sin²', () => {
  const table = { kind: 'table', h: 1.6, ramp: 4, len: 13, halfW: 1.4, x: 0, z: 0, dx: 0, dz: -1 };
  assert.equal(featureProfile(table, -6.5), 0);
  near(featureProfile(table, -4.5), 1.6 * 0.25, 1e-12, 'halfway up the kicker');
  assert.equal(featureProfile(table, 0), 1.6);
  near(featureProfile(table, 5.5), 1.6 * (1 / 4) ** 2, 1e-12, 'landing mirrors the kicker');
  const roller = { kind: 'roller', h: 0.5, len: 6, halfW: 1.1, x: 0, z: 0, dx: 1, dz: 0 };
  near(featureProfile(roller, 0), 0.5, 1e-12);
  near(featureProfile(roller, -1.5), 0.25, 1e-12);
  // across the trail: full height inside halfW, smooth falloff over 1.6 m, nothing beyond
  assert.equal(featureHeight(table, 1.4, 0), 1.6);
  near(featureHeight(table, 1.4 + 0.8, 0), 1.6 * 0.5, 1e-12);
  assert.equal(featureHeight(table, 3.1, 0), 0);
});

test('berms: full height at the outside edge on the apex, zero on the inside edge', () => {
  const f = { kind: 'berm', h: 1, w: 1.3, R: 10, cx: 0, cz: 0, a0: 0, len: 12 };
  near(bermHeight(f, 10 + 1.3, 0), 1, 1e-12, 'top of the wall');
  near(bermHeight(f, 10 - 1.3, 0), 0, 1e-12, 'inside edge');
  near(bermHeight(f, 10, 0), 0.25, 1e-12, 'trail centre: ((0 + w)/(2w))² = ¼');
  assert.equal(bermHeight(f, 10 + 1.3 + 1.5, 0), 0);
  assert.equal(bermHeight(f, 0, 10 + 1.3), 0, 'past the end of the corner');
});

test('seeded trail features: pinned plan for a gravity trail, same id → same line', () => {
  const trail = { id: 'way/1', kind: 'mtb', gravity: true, diff: 2, pts: [{ x: 0, z: 0 }, { x: 0, z: -400 }, { x: 200, z: -800 }] };
  trail.len = polyLen(trail.pts);
  const f = planFeatures([trail]);
  const r = (v) => Math.round(v * 1000) / 1000;
  // (a hip in its one bend, after all the others: src/hips.js)
  assert.ok(f.filter(isHip).length <= 1 && f.slice(0, 12).every((x) => !isHip(x)));
  assert.deepEqual(f.filter((x) => !isHip(x)).map((x) => [x.kind, r(x.h), r(x.len), r(x.x), r(x.z)]), [
    ['roller', 0.63, 7.329, 0, -27.297], ['table', 1.205, 11.468, 0, -70.154], ['roller', 0.517, 6.837, 0, -126.165],
    ['roller', 0.432, 6.154, 0, -207.258], ['table', 1.86, 12.039, 0, -294.517], ['table', 1.39, 10.697, 0, -357.421],
    ['roller', 0.62, 7.426, 21.961, -443.922], ['roller', 0.6, 7.728, 44.702, -489.403], ['table', 1.29, 10.443, 85.47, -570.94],
    ['table', 1.588, 14.379, 119.244, -638.488], ['roller', 0.694, 6.468, 163.671, -727.343], ['roller', 0.43, 6.108, 188.352, -776.704],
  ]);
  assert.deepEqual(planFeatures([{ ...trail }]), f);
  for (const x of f) if (x.kind === 'table' && !isHip(x)) { assert.ok(x.h >= 1.1 && x.h <= 1.9); near(x.len, 2 * x.ramp + (x.len - 2 * x.ramp), 1e-12); assert.ok(x.len - 2 * x.ramp >= 2.5 && x.len - 2 * x.ramp <= 5.5); }
  // the index answers the same heights as checking every feature
  const idx = new FeatureIndex(f);
  for (let z = 0; z > -800; z -= 3.7) for (const x of [0, 0.9, 50, 120]) {
    const brute = Math.max(0, ...f.map((q) => featureHeight(q, x, z)));
    near(idx.height(x, z), brute, 1e-12, `${x},${z}`);
  }
  // no features on trails that are not bike trails, or too short
  assert.deepEqual(planFeatures([{ ...trail, kind: 'path' }, { ...trail, id: 'w2', len: 50 }]), []);
});

// ---------- rider XP ----------
test('rider XP: hand-summed from every stat, medal and achievement', () => {
  const p = new Progress(mem());
  Object.assign(p.stats, { dist: 12345, vert: 678, air: 12.5, runs: 3, perfects: 4, flips: 1, spins: 2, whips: 3, lifts: 5 });
  p.trails.add('a'); p.trails.add('b'); p.places.add('x');
  p.medals = { a: 3, b: 1 };
  // 123.45 + 67.8 + 25 + 120 + 60 + 60 + 20 + 60 + 15 + 50 + (80 + 20) = 701.25 → 701
  assert.equal(p.xp, 701);
  assert.deepEqual([1, 2, 3, 4, 10].map(levelXp), [0, 300, 900, 1800, 13500]);
  assert.deepEqual(levelOf(701), { level: 2, into: 401, need: 600 });
  assert.deepEqual(levelOf(13499), { level: 9, into: 13499 - 10800, need: 2700 });
});
