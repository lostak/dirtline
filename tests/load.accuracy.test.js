// Load-time work (Dec 18 2026, "make the builds even faster"): the faster pieces must give the same answers.
// pointAt walks a trail by binary search over cached running lengths instead of a scan from the start;
// planFeatures (berms, jumps along every trail) leans on it.
import { HIP } from '../src/hips.js';
import { WALL } from '../src/wallride.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { pointAt, planFeatures, RUNUP } from '../src/trails.js';
import { BEND } from '../src/bends.js';

// the scan pointAt used before (reference)
function scanAt(pts, s) {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    if (acc + L >= s || i === pts.length - 1) {
      const t = L > 0 ? Math.min(1, Math.max(0, (s - acc) / L)) : 0;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: L ? (b.x - a.x) / L : 1, dz: L ? (b.z - a.z) / L : 0, seg: i };
    }
    acc += L;
  }
  const p = pts[pts.length - 1] || { x: 0, z: 0 };
  return { x: p.x, z: p.z, dx: 1, dz: 0, seg: 1 };
}
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
function wiggle(n, step = 3) {
  const pts = [{ x: 0, z: 0 }]; let a = 0;
  for (let i = 1; i < n; i++) {
    a += (rnd() - 0.5) * 0.9;
    const d = rnd() < 0.05 ? 0 : step * (0.3 + rnd());   // some repeated points (zero-length segments)
    pts.push({ x: pts[i - 1].x + Math.cos(a) * d, z: pts[i - 1].z + Math.sin(a) * d });
  }
  return pts;
}

test('pointAt: same point, direction and segment as the scan, anywhere along (and off the ends of) a trail', () => {
  for (const n of [0, 1, 2, 3, 17, 400]) {
    const pts = wiggle(n);
    let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    const at = [-5, 0, len, len + 9, ...Array.from({ length: 300 }, () => rnd() * len)];
    // exact segment ends too: the scan picks the first segment whose end reaches s
    let acc = 0; for (let i = 1; i < pts.length; i++) { acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); at.push(acc); }
    for (const s of at) assert.deepEqual(pointAt(pts, s), scanAt(pts, s), `n ${n}, s ${s}`);
  }
});

test('pointAt: a trail edited in place (points added, reversed, moved) is measured afresh', () => {
  const pts = wiggle(50);
  pointAt(pts, 20);
  pts.push({ x: pts[49].x + 40, z: pts[49].z });
  assert.deepEqual(pointAt(pts, 1e6), scanAt(pts, 1e6), 'grown');
  pts.reverse();
  for (const s of [3, 30, 90]) assert.deepEqual(pointAt(pts, s), scanAt(pts, s), 'reversed in place');
  pts[pts.length - 1] = { x: 999, z: 999 };
  assert.deepEqual(pointAt(pts, 1e6), scanAt(pts, 1e6), 'last point moved');
});

test('planFeatures: a 40 km gravity trail plans in well under a second (the scan took seconds)', () => {
  const t = { id: 'long', kind: 'mtb', diff: 2, gravity: true, width: 1.5, pts: wiggle(20000, 2) };
  t.len = 0; for (let i = 1; i < t.pts.length; i++) t.len += Math.hypot(t.pts[i].x - t.pts[i - 1].x, t.pts[i].z - t.pts[i - 1].z);
  const t0 = performance.now();
  const f = planFeatures([t]);
  const ms = performance.now() - t0;
  assert.ok(f.length > 50, `${f.length} features`);
  assert.ok(f.some((x) => x.kind === 'berm'), 'berms in the corners');
  assert.ok(ms < 400, `${ms.toFixed(0)} ms`);
});

test('GPU uploads: ground meshes nearest the rider first, then imagery, then the backdrop; ties in arrival order', async () => {
  const { World } = await import('../src/world.js');
  const w = { uploadQueue: [] }, done = [];
  const up = (name, pri) => World.prototype.upload.call(w, pri, Object.assign(() => done.push(name)));
  const tile = { ring: 2 };
  up('backdrop', 30); up('img r0', 10); up('mesh r2', () => tile.ring); up('mesh r0 a', 0); up('img r1', 11); up('mesh r0 b', 0);
  tile.ring = 0;   // the rider moved: that tile is now under them, and its mesh goes with the nearest
  while (w.uploadQueue.length) World.prototype.nextUpload.call(w)();
  assert.deepEqual(done, ['mesh r2', 'mesh r0 a', 'mesh r0 b', 'img r0', 'img r1', 'backdrop']);
});

// ---- Dec 19: a repeat visit was CPU-bound on planning the park (~1 s on a 4x-slowed CPU after the ground was in).
// The faster pieces below must plan exactly the same park.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { dirAt } from '../src/trails.js';
import { segD2, closestOnSeg, makeFrame } from '../src/geo.js';
import { vnoise, walkNoise } from '../src/detail.js';
import { parseArea } from '../src/trails.js';
import { areaSteps } from '../src/world.js';

test('dirAt: the same direction as pointAt, anywhere along a trail', () => {
  for (const n of [1, 2, 17, 400]) {
    const pts = wiggle(n), o = { dx: 0, dz: 0 };
    for (let s = -5; s < n * 12 + 9; s += 0.37) { const p = pointAt(pts, s); dirAt(pts, s, o); assert.equal(o.dx, p.dx); assert.equal(o.dz, p.dz); }
  }
});

test('segD2: closestOnSeg\'s squared distance without the object', () => {
  for (let i = 0; i < 2000; i++) {
    const v = Array.from({ length: 6 }, () => (rnd() - 0.5) * 200);
    if (i % 50 === 0) { v[4] = v[2]; v[5] = v[3]; }   // a zero-length segment
    assert.ok(Math.abs(segD2(...v) - closestOnSeg(...v).d2) <= 1e-9 * (1 + closestOnSeg(...v).d2));
  }
});

test('walkNoise: bit-identical to vnoise along a walk (and after jumps)', () => {
  for (const seed of [0.3, 17.1, 140.9]) {
    const w = walkNoise(seed);
    for (let x = seed; x < seed + 80; x += 0.5 / 28) assert.equal(w(x), vnoise(x, seed));
    for (const x of [500.2, 3.7, 3.71, 4.2, 900]) assert.equal(w(x), vnoise(x, seed), `jump to ${x}`);
  }
});

const boxOf = (S) => { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const p of S) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); } return [x0, x1, z0, z1]; };
test('a trail\'s samples are made when they are first asked for, and only then: half of a park is never walked before one rides', () => {
  const e = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/whistler.json.gz', import.meta.url)))).elements, area = parseArea(e, makeFrame(50.1, -122.95)); for (const s of areaSteps(area)) s();
  const made = (t) => 'value' in Object.getOwnPropertyDescriptor(t, 'samples'); let km = 0, all = 0; for (const t of area.trails) { all += t.len; if (made(t)) km += t.len; } assert.ok(km < all * 0.6, `${km / 1000} of ${all / 1000} km`);
  const t = area.trails.find((x) => !made(x) && x.len > 100), S = t.samples; assert.ok(made(t) && S === t.samples && S.length > 50); assert.equal(S[0].s, 0); assert.ok(Math.abs(S[S.length - 1].s - t.len) < 1.5); t.samples = null; assert.equal(t.samples, null);
});
test('planning two real parks gives the same berms, jumps, rocks, roots, samples and tread as before', () => {
  // fingerprints of the plan made by the code before the speed-up (Dec 19), numbers rounded to 1e-6. The parks are frozen
  // copies from that day: data/trails is re-baked weekly, and new map data is not a planning change
  // (Dec 22: new fingerprints for bent, branching roots, then for thinner ones that go only partway; berms, jumps, samples and tread were checked to be the same as before.
  // Dec 24: roots bend less and wander more; the same check. A side root that lands on a jump is left out with its random draws, so a few items after it move.
  // Dec 25: the trails run in curves (src/bends.js, tests/bends.accuracy.test.js); the planning itself is as it was, on those lines;
  // then without what stands in another trail's way, tests/flow.accuracy.test.js;
  // and without counting the tread's cells, which are filled as they are asked for since: tests/sent.accuracy.test.js.
  // Jan 1: without wall rides (src/wallride.js, tests/wallride.accuracy.test.js) and hips (src/hips.js), which take the roots and stones under them away; those have tests/hips.accuracy.test.js.
  // Jan 2 2027: both again: 26 cycle paths of Whistler's valley, like the Valley Trail, are paths now, and a one-way cycle path in each park is a bike trail (src/trails.js isLine, which marks 20 of Big Sky's too); no planning file changed.
  // And once more that day for Whistler: Lord of the Squirrels, Cut Yer Bars, Emerald Forest and nine others with a name that bikes may ride are bike trails, src/trails.js isRidden)
  const share = HIP.SHARE, walls = WALL.SHARE, turn = RUNUP.TURN, round = BEND.ROUND; HIP.SHARE = WALL.SHARE = 0; RUNUP.TURN = Infinity; BEND.ROUND = [];   // (and with the jumps where luck put them: tests/runup.accuracy.test.js)
  const want = { whistler: '2ff6d6190fa3bc0e82d4377e30b88deff6ac3d64', bigsky: '3bc5d3a495e372015d834a4811a647ed37178426' };
  const r6 = (v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v);
  const flat = (f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, r6(v)]));
  for (const spot of Object.keys(want)) {
    const e = JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/${spot}.json.gz`, import.meta.url)))).elements;
    let lat = 0, lon = 0, n = 0;
    for (const x of e) if (x.lat) { lat += x.lat; lon += x.lon; n++; } else if (x.geometry) for (const g of x.geometry) { lat += g.lat; lon += g.lon; n++; }
    const area = parseArea(e, makeFrame(lat / n, lon / n));
    for (const s of areaSteps(area)) s();
    const P = area.prepared;
    const out = { feat: P.featureList.map(({ wood, gap, step, ...f }) => flat(f))   /* (which are planked, and which are gaps: tests/woodjump.accuracy.test.js, gap.accuracy.test.js) */, detail: P.detail.all().map(flat), samples: area.trails.map((t) => (t.samples || []).map((p) => [r6(p.x), r6(p.z), r6(p.s)])),
      boxes: area.trails.map((t) => boxOf(t.samples || []).map(r6)), segs: P.tread.of.length };
    assert.equal(createHash('sha1').update(JSON.stringify(out)).digest('hex'), want[spot], spot);
    // the box a dressing chunk goes by holds the whole trail, with less than a sample's length to spare
    for (const t of area.trails) if (t.samples && t.samples.length) { const b = boxOf(t.samples); for (const i of [0, 2]) assert.ok(t.box[i] <= b[i] + 1e-9 && t.box[i] > b[i] - 1.5 && t.box[i + 1] >= b[i + 1] - 1e-9 && t.box[i + 1] < b[i + 1] + 1.5, `${t.id}: ${t.box} for ${b}`); }
    // berms keep 14 m from every feature placed before them
    const L = P.featureList;
    L.forEach((f, i) => { if (f.kind === 'berm') for (let j = 0; j < i; j++) assert.ok(Math.hypot(L[j].x - f.x, L[j].z - f.z) >= 14); });
  }
  HIP.SHARE = share; WALL.SHARE = walls; RUNUP.TURN = turn; BEND.ROUND = round;
});
