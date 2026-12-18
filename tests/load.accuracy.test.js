// Load-time work (Dec 18 2026, "make the builds even faster"): the faster pieces must give the same answers.
// pointAt walks a trail by binary search over cached running lengths instead of a scan from the start;
// planFeatures (berms, jumps along every trail) leans on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pointAt, planFeatures } from '../src/trails.js';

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
