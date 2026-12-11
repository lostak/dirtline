import test from 'node:test';
import assert from 'node:assert/strict';
import { makeFrame } from '../src/geo.js';
import { difficulty, parseArea, TrailIndex, planFeatures, featureProfile, featureHeight, FeatureIndex, areaQuery, isGravity } from '../src/trails.js';
import { mergeRoutes, listRoutes, routeStats, Run, ghostAt, fmtTime, Records } from '../src/runs.js';
import { resample } from '../src/world.js';

const frame = makeFrame(50, -123);
const geo = (pts) => pts.map(([x, z]) => frame.toGeo(x, z)).map((g) => ({ lat: g.lat, lon: g.lon }));

test('difficulty from MTB, IMBA and piste tags', () => {
  assert.equal(difficulty({ 'mtb:scale': '0' }), 0);
  assert.equal(difficulty({ 'mtb:scale': '2+' }), 2);
  assert.equal(difficulty({ 'mtb:scale:imba': '2' }), 1);
  assert.equal(difficulty({ 'mtb:scale:dh': '4' }), 4);
  assert.equal(difficulty({ 'piste:difficulty': 'advanced' }), 2);
  assert.equal(difficulty({}), -1);
  assert.ok(isGravity({ 'mtb:type': 'downhill' }));
  assert.ok(isGravity({}, 'Lower Whistler Bike Park Flow'));
  assert.ok(!isGravity({}, 'Lakeside Loop'));
});

test('area query asks for trails, routes, runs and lifts', () => {
  const q = areaQuery(50, -123, 5000);
  for (const k of ['mtb:scale', 'route"="mtb', 'piste:type', 'aerialway']) assert.ok(q.includes(k), k);
});

test('parses ways, relation members, lifts; skips no-bike paths and run areas', () => {
  const els = [
    { type: 'way', id: 1, tags: { highway: 'path', name: 'Flow', 'mtb:scale': '1' }, geometry: geo([[0, 0], [100, 0]]) },
    { type: 'way', id: 2, tags: { highway: 'path', bicycle: 'no' }, geometry: geo([[0, 10], [100, 10]]) },
    { type: 'way', id: 3, tags: { 'piste:type': 'downhill', name: 'Bowl' }, geometry: geo([[0, 0], [50, 0], [50, 50], [0, 0]]) },
    { type: 'way', id: 4, tags: { aerialway: 'chair_lift', name: 'Express' }, geometry: geo([[0, 0], [0, -900]]) },
    { type: 'way', id: 5, tags: { aerialway: 't-bar' }, geometry: geo([[10, 0], [10, -300]]) },
    { type: 'relation', id: 9, tags: { route: 'mtb', name: 'Big Loop', 'mtb:scale': '2' }, members: [{ type: 'way', ref: 6, geometry: geo([[0, 200], [300, 200]]) }] },
  ];
  const { trails, lifts } = parseArea(els, frame);
  assert.deepEqual(trails.map((t) => t.id).sort(), ['way/1', 'way/6']);
  const loop = trails.find((t) => t.id === 'way/6');
  assert.equal(loop.name, 'Big Loop'); assert.equal(loop.kind, 'mtb'); assert.equal(loop.diff, 2);
  assert.equal(lifts.length, 2);
  assert.ok(lifts.find((l) => l.name === 'Express').rideable);
  assert.ok(!lifts.find((l) => l.type === 't-bar' || l.type === 't_bar')?.rideable);
  assert.ok(Math.abs(trails.find((t) => t.id === 'way/1').len - 100) < 1);
});

test('nearest trail prefers bike trails and reports direction', () => {
  const trails = [
    { id: 'a', kind: 'path', pts: [{ x: 0, z: 0 }, { x: 100, z: 0 }] },
    { id: 'b', kind: 'mtb', pts: [{ x: 0, z: 3 }, { x: 100, z: 3 }] },
  ];
  const idx = new TrailIndex(trails);
  const n = idx.nearest(50, 1.5, 10);
  assert.equal(n.trail.id, 'b');
  assert.ok(Math.abs(n.dir.x - 1) < 1e-6);
  assert.equal(idx.nearest(50, 80, 10), null);
});

test('features: tabletop profile and placement on bike trails only', () => {
  const f = { kind: 'table', h: 1.5, ramp: 4, len: 12, halfW: 1.4, x: 0, z: 0, dx: 1, dz: 0 };
  assert.equal(featureProfile(f, -7), 0);
  assert.ok(featureProfile(f, -3) > 0 && featureProfile(f, -3) < 1.5);
  assert.equal(featureProfile(f, 0), 1.5);
  const idx = new FeatureIndex([f]);
  assert.equal(idx.height(0, 0), 1.5);
  assert.ok(idx.height(0, 2.2) > 0 && idx.height(0, 2.2) < 1.5);
  assert.equal(idx.height(0, 5), 0);
  const line = (id, kind) => ({ id, kind, diff: 2, gravity: true, pts: [{ x: 0, z: 0 }, { x: 800, z: 0 }], len: 800 });
  const feats = planFeatures([line('x', 'mtb'), line('y', 'path')]);
  assert.ok(feats.length >= 4, `features ${feats.length}`);
  assert.ok(feats.every((q) => q.trail === 'x'));
  assert.deepEqual(planFeatures([line('x', 'mtb')]), feats, 'seeded: same trail, same features');
});

test('routes: same-name ways join end to end and list top-down', () => {
  const t = (id, pts) => ({ id, name: 'Dusty', kind: 'mtb', diff: 1, pts: pts.map(([x, z]) => ({ x, z })), width: 1.3 });
  const routes = mergeRoutes([t('w1', [[0, 0], [100, 0]]), t('w3', [[300, 0], [200, 0]]), t('w2', [[100, 0], [200, 0]])]);
  assert.equal(routes.length, 1);
  assert.equal(routes[0].parts, 3);
  assert.ok(Math.abs(routes[0].len - 300) < 1);
  // height rises with x: listing reverses so the route starts at the top
  const listed = listRoutes(routes, (x) => x * 0.2);
  assert.equal(listed[0].pts[0].x, 300);
  assert.ok(Math.abs(listed[0].drop - 60) < 1e-6);
});

test('a run finishes at the bottom and ghosts replay', () => {
  const route = { id: 'r', name: 'R', pts: [{ x: 0, z: 0 }, { x: 0, z: -200 }], len: 200 };
  const run = new Run(route); run.start();
  let res = null;
  for (let i = 0; i <= 200 && !res; i++) res = run.tick(0.1, { p: { x: 0, y: 0, z: -i }, yaw: 0 });
  assert.equal(res, 'finished');
  const g = ghostAt(run.ghost, 1.05);
  assert.ok(g && g.z < -9 && g.z > -12, JSON.stringify(g));
  assert.equal(fmtTime(65.432), '1:05.43');
  const mem = new Map(); const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const rec = new Records(store);
  assert.equal(rec.submit('p', 'r', 50, run.ghost).best, true);
  assert.equal(rec.submit('p', 'r', 60, run.ghost).best, false);
  assert.equal(rec.get('p', 'r').time, 50);
});

test('a run going off course stops', () => {
  const route = { id: 'r', name: 'R', pts: [{ x: 0, z: 0 }, { x: 0, z: -200 }], len: 200 };
  const run = new Run(route); run.start();
  let res = null;
  for (let i = 0; i < 100 && !res; i++) res = run.tick(0.1, { p: { x: 100, y: 0, z: -50 }, yaw: 0 });
  assert.equal(res, 'off');
});

test('resample spaces points evenly', () => {
  const r = resample([{ x: 0, z: 0 }, { x: 10, z: 0 }], 1.5);
  assert.equal(r[0].x, 0); assert.equal(r[r.length - 1].x, 10);
  assert.ok(Math.abs(r[1].x - 1.5) < 1e-9);
});

test('challenge ghosts survive the URL round trip', async () => {
  const { encodeGhost, decodeGhost, ghostAt } = await import('../src/runs.js');
  const g = [];
  for (let i = 0; i < 600; i++) g.push(-3200 + i * 1.3, 1800 - i * 0.4, 2500 - i * 0.9, 0);
  const s = encodeGhost(g);
  assert.ok(/^[A-Za-z0-9_-]+$/.test(s));
  assert.ok(s.length < 2500, `length ${s.length}`);
  const d = decodeGhost(s);
  assert.equal(d.length / 4, 300);
  const p = ghostAt(d, 10, 0.2), q = ghostAt(g, 10);
  assert.ok(Math.abs(p.x - q.x) < 0.3 && Math.abs(p.y - q.y) < 0.3 && Math.abs(p.z - q.z) < 0.3, JSON.stringify([p, q]));
  assert.equal(decodeGhost('!!!'), null);
});

test('unrated bike trails get a difficulty from their average and steepest grade', () => {
  const mk = (diff) => ({ id: 'r', name: 'X', kind: 'mtb', diff, pts: [{ x: 0, z: 0 }, { x: 400, z: 0 }], len: 400 });
  const flat = mk(-1); assert.ok(routeStats(flat, (x) => -x * 0.05)); assert.equal(flat.diff, 0); assert.ok(flat.diffEst);
  const mid = mk(-1); routeStats(mid, (x) => -x * 0.14); assert.equal(mid.diff, 1);
  // a 100 m, 40 % pitch inside an otherwise gentle trail makes it difficult
  const pitch = mk(-1); routeStats(pitch, (x) => -(x < 200 ? x * 0.05 : x < 300 ? 10 + (x - 200) * 0.4 : 50 + (x - 300) * 0.05)); assert.equal(pitch.diff, 2);
  const steep = mk(-1); routeStats(steep, (x) => -x * 0.4); assert.equal(steep.diff, 3);
  assert.ok(Math.abs(steep.drop - 160) < 1e-6);
  // mapped ratings win; missing terrain means "not yet"
  const rated = mk(1); routeStats(rated, (x) => -x * 0.4); assert.equal(rated.diff, 1); assert.ok(!rated.diffEst);
  const far = mk(-1); assert.equal(routeStats(far, () => 0, (x) => x < 200), false); assert.equal(far.diff, -1);
});

test('bike park trails (bicycle=customers, one-way) count as gravity bike trails', () => {
  const frame = makeFrame(50, -123);
  const g = [{ lat: 50, lon: -123 }, { lat: 50.001, lon: -123 }];
  const { trails } = parseArea([{ type: 'way', id: 1, tags: { highway: 'path', bicycle: 'customers', oneway: 'yes', name: 'A-Line' }, geometry: g }], frame);
  assert.equal(trails[0].kind, 'mtb');
  assert.ok(trails[0].gravity);
  assert.ok(trails[0].oneway);
});

test('gravity trails get berms in tight corners, banked toward the inside', () => {
  // straight 60 m east, a 90° right-hand corner of radius 10 m, then 60 m south
  const pts = [];
  for (let x = 0; x <= 60; x += 5) pts.push({ x, z: 0 });
  for (let k = 1; k <= 8; k++) { const a = -Math.PI / 2 + (k / 8) * (Math.PI / 2); pts.push({ x: 60 + 10 * Math.cos(a), z: 10 + 10 * Math.sin(a) }); }
  for (let z = 15; z <= 70; z += 5) pts.push({ x: 70, z });
  const len = pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) : 0), 0);
  const trail = { id: 'way/77', kind: 'mtb', gravity: true, diff: 2, pts, len };
  const berms = planFeatures([trail]).filter((f) => f.kind === 'berm');
  assert.equal(berms.length, 1, 'one berm');
  const b = berms[0];
  assert.ok(Math.abs(b.R - 10) < 3, `radius ${b.R}`);
  assert.ok(Math.hypot(b.cx - 60, b.cz - 10) < 3, 'centre near the corner centre');
  // apex direction from the centre: outside is higher than inside, far away is flat
  const ax = Math.cos(b.a0), az = Math.sin(b.a0);
  const out = featureHeight(b, b.cx + ax * (b.R + 1), b.cz + az * (b.R + 1)), inn = featureHeight(b, b.cx + ax * (b.R - 1), b.cz + az * (b.R - 1));
  assert.ok(out > inn + 0.3, `outside ${out} vs inside ${inn}`);
  assert.equal(featureHeight(b, 0, 0), 0);
  assert.equal(featureHeight(b, b.cx, b.cz), 0);
  const idx = new FeatureIndex([b]);
  assert.ok(idx.height(b.cx + ax * (b.R + 1), b.cz + az * (b.R + 1)) > 0.3);
  // non-gravity trail: no berms
  assert.equal(planFeatures([{ ...trail, gravity: false, diff: 0 }]).filter((f) => f.kind === 'berm').length, 0);
});
