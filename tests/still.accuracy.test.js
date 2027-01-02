// The work left out of each frame: things that stand still, trail lookups, lift ropes.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { Still } from '../src/still.js';
import { TrailIndex } from '../src/trails.js';
import { closestOnSeg } from '../src/geo.js';
import { World } from '../src/world.js';

test('a still group puts everything where a plain one would, whatever moves or comes in later', () => {
  const make = (G) => { const root = new THREE.Group(), g = new G(), kids = []; root.add(g); const more = (i) => { const o = new THREE.Object3D(); o.position.set(i * 3, 1, -i); o.rotation.y = i; const c = new THREE.Object3D(); c.position.x = 2; o.add(c); g.add(o); kids.push(o, c); }; more(1); more(2); return { root, g, kids, more }; };
  const a = make(THREE.Group), b = make(Still), same = (why) => { a.root.updateMatrixWorld(); b.root.updateMatrixWorld(); a.kids.forEach((o, i) => o.matrixWorld.elements.forEach((v, k) => assert.ok(Math.abs(v - b.kids[i].matrixWorld.elements[k]) < 1e-9, `${why}: ${i}`))); };
  same('at first'); a.more(3); b.more(3); same('one more'); for (const q of [a, b]) q.root.position.set(100, 5, -40); same('the whole park moved'); for (const q of [a, b]) q.root.rotation.y = 0.3; same('turned');
  a.kids[0].position.x = 9; b.kids[0].position.x = 9; b.g.fresh = true; same('one moved, and said so');
  for (const q of [a, b]) { const p = new THREE.Group(); p.position.z = 7; p.add(q.g); q.root.add(p); } same('hung somewhere else');
});

test('and does nothing while nothing has changed', () => {
  const root = new THREE.Group(), g = new Still(); let n = 0; const o = new THREE.Object3D(), was = o.updateMatrixWorld; o.updateMatrixWorld = function (f) { n++; was.call(this, f); }; g.add(o); root.add(g);
  for (let i = 0; i < 50; i++) root.updateMatrixWorld(); assert.equal(n, 1); root.position.x = 1; root.updateMatrixWorld(); assert.equal(n, 2);
});

test('the nearest trail is the one a look at every stretch finds', () => {
  let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, trails = [];
  for (let t = 0; t < 14; t++) { const pts = [{ x: R() * 400 - 200, z: R() * 400 - 200 }]; let a = R() * 6; for (let i = 0; i < 40; i++) { a += R() - 0.5; const l = 1 + R() * (t % 4 ? 12 : 55), p = pts.at(-1); pts.push({ x: p.x + Math.cos(a) * l, z: p.z + Math.sin(a) * l }); } trails.push({ pts, kind: ['mtb', 'path', 'run'][t % 3], width: 2 }); }
  const ix = new TrailIndex(trails), filters = [null, (t) => t.kind !== 'run', (t) => t.kind === 'mtb']; let hits = 0;
  for (let k = 0; k < 4000; k++) {
    const x = R() * 500 - 250, z = R() * 500 - 250, D = [2, 4.5, 6, 15, 33][k % 5], f = filters[k % 3]; let best = Infinity, d = 0, who = null;
    trails.forEach((t) => { if (f && !f(t)) return; for (let i = 1; i < t.pts.length; i++) { const q = closestOnSeg(x, z, t.pts[i - 1].x, t.pts[i - 1].z, t.pts[i].x, t.pts[i].z); if (q.d2 > D * D) continue; const c = (q.d2 + 1) * (t.kind === 'mtb' ? 0.6 : t.kind === 'run' ? 1.5 : 1); if (c < best) { best = c; d = Math.sqrt(q.d2); who = t; } } });
    const n = ix.nearest(x, z, D, f); assert.equal(!!n, !!who); if (!n) continue; hits++; assert.equal(n.trail, who); assert.ok(Math.abs(n.dist - d) < 1e-6); assert.ok(Math.abs(Math.hypot(n.x - x, n.z - z) - d) < 1e-6); assert.ok(Math.abs(Math.hypot(n.dir.x, n.dir.z) - 1) < 1e-9);
  }
  assert.ok(hits > 500, `${hits}`);
});

test('at a corner of a trail the same stretch is named from every side', () => {
  const ix = new TrailIndex([{ pts: [{ x: 19, z: 0 }, { x: 20, z: 0 }, { x: 20, z: 1 }], kind: 'mtb', width: 2 }]);
  for (const D of [3, 15, 30]) { const n = ix.nearest(22, -2, D); assert.equal(n.seg, 1); assert.equal(n.t, 1); }
});
// (Dec 25: with 60 ms for all of them a machine that draws one picture a second took twice as long to its first trees)
test('one frame that stuck is not a slow machine: the next ones are not given more to build for it', () => {
  const w = Object.create(World.prototype); w.frameMs = 16; const run = (...L) => { for (const ms of L) w.tookFrame(ms); return w.frameMs; };
  assert.ok(Math.abs(run(16, 17, 350, 16, 17, 16, 400, 15, 16) - 16) < 0.5, `${w.frameMs}`); w.began = performance.now(); assert.ok(w.slice(1.2) < 1.7);
  // frames that go on being long do count: after half a minute of one a second it builds for that
  for (let i = 0; i < 30; i++) w.tookFrame(1000); assert.ok(w.frameMs > 900, `${w.frameMs}`); for (let i = 0; i < 60; i++) w.tookFrame(16); assert.ok(w.frameMs < 20);
  // and a pace that swings is its middle, neither end
  for (let i = 0; i < 90; i++) w.tookFrame([30, 50, 40][i % 3]); assert.ok(Math.abs(w.frameMs - 40) < 3, `${w.frameMs}`);
});

test('one purse for all the work of a frame, and a slow machine is not starved by it', () => {
  const slice = (frameMs, spent, ms = 3, o = {}) => World.prototype.slice.call({ frameMs, began: performance.now() - spent, dressBudget: 3, ...o }, ms);
  assert.ok(Math.abs(slice(16, 0) - 3) < 0.1); assert.ok(slice(16, 4) < 1.1); assert.equal(slice(16, 50), 0.4, 'the purse is empty: a little even so');
  for (const spent of [0, 60, 120, 180, 235]) assert.ok(slice(1000, spent) > 59, `at one frame a second the ${spent / 60 + 1}. kind of work still gets its 60 ms`); assert.equal(slice(1000, 400), 0.4);
  assert.equal(slice(16, 50, 3, { waited: true }), 3, 'behind the loading screen nobody waits');
});
