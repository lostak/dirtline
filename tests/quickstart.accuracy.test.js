// What the loading screen no longer waits for, and that it comes to the same: trails looked at only where a tile is, decks only where others are near,
// roots at the start first
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { World } from '../src/world.js';
import { prepareArea, SAMPLE } from '../src/area.js';
import { parseArea } from '../src/trails.js';
import { makeFrame } from '../src/geo.js';
import { beside, under } from '../src/bridges.js';
import { DRESS } from '../src/lod.js';

const area = () => { const j = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/whistler.json.gz', import.meta.url)))), a = parseArea(j.elements, makeFrame(50.1, -122.95)); prepareArea(a); return a; };

test('the trails across a tile: the same points as when every one of them was looked at, and only trails that come by are laid out', () => {
  const A = area(), B = area(), laid = () => B.trails.filter((t) => Object.getOwnPropertyDescriptor(t, 'samples').value).length, before = laid(), w = Object.assign(Object.create(World.prototype), { trails: B.trails, trailsVer: 1, q: {}, focus: { x: 0, z: 0 } });
  let seen = 0; for (const [cx, cz] of [[0, 0], [700, -300], [-1500, 900], [2400, 2400], [60000, 0]]) {
    const b = [cx - 780, cx + 780, cz - 780, cz + 780], t = { bounds: b }, seg = 64, got = w.meshLod(t, seg), m = 30, want = [];
    for (const tr of A.trails) { if (tr.kind === 'run') continue; let on = false; for (const p of tr.samples) { if (p.x > b[0] - m && p.x < b[1] + m && p.z > b[2] - m && p.z < b[3] + m) { want.push((p.x - b[0]) / (b[1] - b[0]) * seg, (p.z - b[2]) / (b[3] - b[2]) * seg); on = true; } else if (on) { want.push(NaN, NaN); on = false; } } if (on) want.push(NaN, NaN); }
    assert.deepEqual([...got.trails], [...new Float32Array(want)]); seen += want.length; assert.ok(got.trailReach >= 1);
  }
  assert.ok(seen > 2000, `${seen}`); assert.ok(before === B.trails.length || laid() < B.trails.length * 0.9, `${laid()} of ${B.trails.length}, ${before} before`);
  for (const t of A.trails) for (let i = 1, S = t.samples; i < S.length; i++) assert.ok(Math.hypot(S[i].x - S[i - 1].x, S[i].z - S[i - 1].z) < SAMPLE.STEP + 0.01);
});

test('a deck beside another: whoever finds one within reach had it let through', () => {
  let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, line = (x, z, a, n) => { const path = Array.from({ length: n }, (_, i) => ({ x: x + Math.cos(a) * i, z: z + Math.sin(a) * i })), X = path.map((p) => p.x), Z = path.map((p) => p.z); return { path, hw: 0.5 + rnd(), x0: Math.min(...X), x1: Math.max(...X), z0: Math.min(...Z), z1: Math.max(...Z) }; };
  let near = 0, spared = 0; for (let i = 0; i < 4000; i++) { const a = line(rnd() * 60, rnd() * 60, rnd() * 7, 4 + Math.floor(rnd() * 20)), b = line(rnd() * 60, rnd() * 60, rnd() * 7, 4 + Math.floor(rnd() * 20)), is = b.path.some((p) => under(a, p.x, p.z, 6)); if (is) { near++; assert.ok(beside(a, b, 6)); } else if (!beside(a, b, 6)) spared++; }
  assert.ok(near > 300 && spared > 1000, `${near} ${spared}`);
});

test('behind the loading screen only the roots at the start are sorted out; the others once you ride, each tile once', () => {
  const jobs = [], far = DRESS.first + 1, T = (x) => ({ key: `${x}`, bounds: [x, x + 1000, -500, 500] }), a = T(-500), b = T(far), w = Object.assign(Object.create(World.prototype), { waited: true, focus: { x: 0, z: 0 }, tiles: new Map([['-500', a], [`${far}`, b]]), detail: {}, upload(p, f) { jobs.push(f); }, rooting: function* () { yield; }, slice: () => 1e9 });
  w.rootsSoon(a); w.rootsSoon(b); assert.equal(jobs.length, 1); assert.ok(a.rooting && !a.rootsDue && b.rootsDue && !b.rooting && w.rootsDue);
  w.focus.x = 200; w.rootsDue = false; w.rootsSoon(b); assert.equal(jobs.length, 2, 'the start turned out to be over there'); assert.ok(!b.rootsDue);
  b.rooting = null; w.focus.x = 0; w.waited = false; w.rootsSoon(b); assert.equal(jobs.length, 3); for (const f of jobs) f(); assert.equal(b.rooting, null);
});

test('behind the loading screen the trees further off wait their turn until you ride, and nothing else does', () => {
  const T = (x) => ({ bounds: [x, x + 1500, -700, 800] }), here = T(-700), far = T(900), order = [], w = Object.assign(Object.create(World.prototype), { waited: true, focus: { x: 0, z: 0 }, uploadQueue: [] }), put = (pri, name, t) => w.upload(pri, () => order.push(name), t), run = () => { for (let f; w.uploadQueue.length && (f = w.nextUpload());) f(); };
  put(4, 'far woods', far); put(() => 6, 'far photo'); put(1, 'woods here', here); put(3, 'ground'); put(6, 'far forest', far); run(); assert.deepEqual(order, ['woods here', 'ground', 'far photo']); assert.equal(w.uploadQueue.length, 2); assert.equal(w.nextUpload(), null);
  w.focus.x = 800; run(); assert.deepEqual(order.slice(3), ['far woods', 'far forest'], 'the start is nearer to them after all'); put(4, 'later', T(-9000)); run(); assert.equal(order.length, 5); w.waited = false; run(); assert.equal(order.at(-1), 'later');
});

test('and the ground further off is laid round the trails once you ride; at the start it is at once, and where there is none yet', () => {
  const src = readFileSync(new URL('../src/world.js', import.meta.url), 'utf8'), m = /while \((this\.buildQueue\.length && [^\n]*?)\) this\.buildTile\(this\.buildQueue\.shift\(\)\);/.exec(src); assert.ok(m); const go = new Function('performance', 't0', 'most', `return !!(${m[1]})`), on = (waited, ring, mesh) => go.call({ waited, buildQueue: [{ ring, mesh }] }, { now: () => 0 }, 0, 5);
  assert.deepEqual([on(true, 0, {}), on(true, 1, {}), on(true, 2, {}), on(true, 2, null), on(false, 2, {})], [true, true, false, true, true]);
});
