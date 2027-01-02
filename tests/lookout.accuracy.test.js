// The viewpoints (src/lookout.js): benches go where the land falls away and the ranges stand up behind, apart from each other, the same for everybody; no tree stands in
// the view, and what you found is remembered by where it is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VIEWS, viewFrom, lookouts, shutsView, before, Views, panAt } from '../src/lookout.js';

const all = (it) => { let s, n = 0; while (!(s = it.next()).done) n++; return { list: s.value, turns: n }; };
const trail = (pts, id = 'a', kind = 'mtb') => { let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); return { id, kind, pts, len, width: 1.2 }; };
// a ridge along z at x = 0: to the east (x > 0) the land falls 600 m into a valley with a high range 6 km off, to the west it is a wall
const ridge = (x, z) => (x < 0 ? 1000 + Math.min(400, -x * 0.8) : x < 2000 ? 1000 - x * 0.3 : x < 4500 ? 400 : Math.min(1900, 400 + (x - 4500) * 0.9)) + z * 0;

test('one looks where the land falls away and mountains stand behind', () => {
  const v = viewFrom(0, 0, ridge); assert.ok(v.dx > 0.9, `east: ${v.dx}`); assert.ok(Math.abs(Math.hypot(v.dx, v.dz) - 1) < 1e-9);
  const flat = viewFrom(0, 0, () => 500); assert.ok(v.score > VIEWS.LEAST && (!flat || flat.score < VIEWS.LEAST), 'a plain is no view');
  const pit = viewFrom(0, 0, (x, z) => 500 + Math.hypot(x, z) * 0.5); assert.equal(pit, null, 'shut in all round'); assert.equal(viewFrom(0, 0, () => null), null, 'not known yet');
  const turned = viewFrom(0, 0, (x, z) => ridge(z, x)); assert.ok(turned.dz > 0.9 && Math.abs(turned.score - v.score) < 1e-9, 'the same whichever way it lies');
});
test('benches beside the trail, on the side of the view, far enough apart and the same every time', () => {
  const r = [trail(Array.from({ length: 81 }, (_, i) => ({ x: 0, z: i * 50 })))], { list, turns } = all(lookouts(r, ridge)); assert.equal(list.length, VIEWS.N); assert.ok(turns > 50, 'it may wait between any two places');
  for (const a of list) { assert.ok(Math.abs(a.x - (0.6 + VIEWS.OFF)) < 1e-9, `on the valley side, clear of the trail: ${a.x}`); assert.ok(a.z > VIEWS.FROM - 1 && a.z < 4000 - VIEWS.FROM + 1); for (const b of list) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= VIEWS.APART); }
  assert.deepEqual(all(lookouts(r, ridge)).list, list); assert.equal(new Set(list.map((a) => a.id)).size, list.length);
  const near = all(lookouts(r, ridge, { taken: [{ x: 0, z: 2000 }] })).list; assert.ok(near.every((a) => Math.hypot(a.x, a.z - 2000) >= VIEWS.APART), 'none by a bench that is there already');
  assert.ok(all(lookouts(r, ridge, { ok: (o) => o.z > 2000 })).list.every((o) => o.z > 2000), 'none where it may not stand'); assert.equal(all(lookouts(r, ridge, { n: 2 })).list.length, 2);
  assert.equal(all(lookouts(r, () => 500)).list.length, 0); assert.equal(all(lookouts([trail(r[0].pts, 'b', 'path')], ridge)).list.length, 0, 'along bike trails only'); assert.equal(all(lookouts([trail([{ x: 0, z: 0 }, { x: 0, z: 100 }])], ridge)).list.length, 0);
});
test('gentle country has a few modest ones, high mountains none of those', () => {
  const hills = (x, z) => 300 + (x > 0 ? -Math.min(90, x * 0.1) : 0) + (x > 3000 ? Math.min(160, (x - 3000) * 0.08) : 0), r = [trail(Array.from({ length: 81 }, (_, i) => ({ x: 0, z: i * 50 })))], { list } = all(lookouts(r, hills)); assert.equal(list.length, VIEWS.FEW[0]); assert.ok(list.every((o) => o.score >= VIEWS.FEW[1] && o.score < VIEWS.LEAST), list.map((o) => o.score).join());
  assert.equal(all(lookouts(r, hills, { taken: [{ x: 0, z: 0 }, { x: 0, z: 900 }] })).list.length, 1); const both = (x, z) => (z < 1400 ? ridge : hills)(x, z); assert.ok(all(lookouts(r, both)).list.every((o) => o.score >= VIEWS.LEAST || all(lookouts(r, both)).list.length <= VIEWS.FEW[0]));
});
test('a mountain with many trails is looked at in no more than so many places', () => {
  let asked = new Set(); const r = Array.from({ length: 40 }, (_, k) => trail(Array.from({ length: 121 }, (_, i) => ({ x: k * 40, z: i * 50 })), `t${k}`)), h = (x, z) => ridge(x, z); all(lookouts(r, (x, z) => { asked.add(`${x}|${z}`); return h(x, z); })); assert.ok(asked.size < (VIEWS.MOST + r.length) * (VIEWS.WAYS * VIEWS.AT.length + 1));
});
test('no tree stands in the view, and the wood round it stays', () => {
  const c = [{ x: 0, z: 0, dx: 1, dz: 0, eye: 101.7 }]; assert.ok(shutsView(c, 30, 0, 95)); assert.ok(shutsView(c, 10, 2, 60), 'right before the bench nothing'); assert.ok(!shutsView(c, 60, 0, 101.7 - 60 * VIEWS.DOWN - VIEWS.TALL - 1), 'one looks over those far below'); assert.ok(shutsView(c, 60, 0, 101.7 - 60 * VIEWS.DOWN - VIEWS.TALL + 1));
  assert.ok(!shutsView(c, 30, 30, 95), 'beside the view'); assert.ok(!shutsView(c, -20, 0, 100), 'behind the bench'); assert.ok(shutsView(c, -3, 0, 100)); assert.ok(!shutsView(c, VIEWS.CUT[0] + 1, 0, 101)); assert.ok(!shutsView([], 1, 1, 0));
  for (const [x, z] of before({ x: 5, z: 7, dx: 0, dz: -1 })) assert.ok(z < 7 && Math.hypot(x - 5, z - 7) < 45);
});
test('what you found is kept, by where it is, and goes to your account and back', () => {
  const kept = {}, store = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }, v = new Views(store); assert.ok(v.find(50.1, -122.9)); assert.ok(!v.find(50.1, -122.9), 'once'); assert.ok(v.has(50.10005, -122.9), 'the same bench, 6 m off'); assert.ok(!v.has(50.1003, -122.9), '33 m off is another');
  const again = new Views(store); assert.ok(again.has(50.1, -122.9)); const other = new Views(null); assert.equal(other.take(JSON.parse(JSON.stringify(again.out()))), 1); assert.equal(other.take(again.out()), 0);
  assert.equal(other.take([['a', 1], null, [91, 0], [0, 181], [1, NaN], 3]), 0); assert.equal(other.take('no'), 0); kept[VIEWS.KEY] = '{broken'; assert.equal(new Views(store).rows.length, 0);
  for (let i = 0; i < VIEWS.KEEP + 20; i++) other.find(-60 + i * 0.01, 10); assert.equal(other.rows.length, VIEWS.KEEP);
});
test('the look round begins and ends at the riding camera, passes over the bench and turns smoothly along the view', () => {
  const o = { x: 10, y: 200, z: 20, dx: 0, dz: 1 }, a = panAt(o, 0), e = panAt(o, VIEWS.LONG), m = panAt(o, VIEWS.LONG / 2); assert.equal(a.k, 0); assert.equal(e.k, 0); assert.equal(m.k, 1); assert.ok(a.eye.z < 20 && m.eye.z > 22 && m.eye.y > 202);
  let last = null, lo = 0, hi = 0; for (let t = 0; t <= VIEWS.LONG; t += 0.05) { const p = panAt(o, t), yaw = Math.atan2(p.look.x - p.eye.x, p.look.z - p.eye.z); lo = Math.min(lo, yaw); hi = Math.max(hi, yaw); if (last) { assert.ok(Math.abs(yaw - last.yaw) / 0.05 < 0.15, 'rad a second'); assert.ok(Math.hypot(p.eye.x - last.p.eye.x, p.eye.y - last.p.eye.y, p.eye.z - last.p.eye.z) / 0.05 < 2, 'm a second'); } last = { p, yaw }; }
  assert.ok(lo < -0.4 && hi > 0.4, 'to both sides of it');
});
