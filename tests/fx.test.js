import test from 'node:test';
import assert from 'node:assert/strict';
import { Tracks, PRINT } from '../src/fx.js';

const scene = { add() {} };
const flat = () => 100;

test('tyre tracks lay quads behind the wheel, skip teleports, and fade out', () => {
  const t = new Tracks(scene, 8, 10);
  t.lay(0, 0, flat, 0);                 // first point only anchors
  for (let z = 0.4; z <= 2.0; z += 0.4) t.lay(0, z, flat, 1);
  const laid = [...t.born].filter((b) => b > -1e8).length;
  assert.equal(laid, 5);
  assert.ok(Math.abs(t.pos[1] - 100.13) < 1e-4, 'marks sit just above the ground');
  t.lay(50, 50, flat, 1);               // a respawn: no 50 m streak across the map
  assert.equal([...t.born].filter((b) => b > -1e8).length, 5);
  t.update(0.3);
  assert.ok(t.col[3] > 0.5, 'a fresh skid mark is dark');
  t.update(11);
  assert.equal(t.col[3], 0, 'old marks are gone');
  for (let z = 0; z < 20; z += 0.4) t.lay(1, z, flat, 0);   // ring buffer wraps without growing
  assert.equal(t.born.length, 8);
});

test('tyre print: as wide as a trail tyre, and the knobs run on from piece to piece', () => {
  const t = new Tracks(scene, 64, 10), A = t.mesh.geometry.attributes;
  for (let z = 0; z <= 12; z += 0.4) t.lay(0, z, flat, 0);
  assert.ok(PRINT.W * 2 >= 0.055 && PRINT.W * 2 <= 0.1, `${PRINT.W * 200} cm across`);
  const n = [...t.born].filter((b) => b > -1e8).length; assert.ok(n > 20);
  for (let k = 0; k < n; k++) {
    const M = (j) => [0, 1, 2].map((c) => A.mark.array[(k * 4 + j) * 3 + c]), X = (j) => A.position.array[(k * 4 + j) * 3], Z = (j) => A.position.array[(k * 4 + j) * 3 + 2];
    assert.ok(Math.abs(Math.abs(X(0) - X(1)) - PRINT.W * 2) < 1e-6);
    assert.deepEqual([M(0)[0], M(1)[0], M(2)[0], M(3)[0]], [1, -1, 1, -1], 'edge to edge');
    assert.ok(Math.abs((M(2)[1] - M(0)[1]) - Math.abs(Z(2) - Z(0))) < 1e-4, 'metres along are metres ridden: knobs never stretch');
    if (k) assert.ok(Math.abs(M(0)[1] - A.mark.array[((k - 1) * 4 + 2) * 3 + 1]) < 1e-6, 'starts where the last piece ended');
  }
});

test('tyre print: a long ride keeps the knobs in step and the numbers small enough to stay sharp', () => {
  const t = new Tracks(scene, 8, 10); let prev = null;
  for (let i = 0; i < 500; i++) { t.lay(0, i * 0.5, flat, 0); if (!i) continue; const k = (t.i + 7) % 8, v0 = t.mark[k * 12 + 1], v1 = t.mark[k * 12 + 7]; assert.ok(v1 < PRINT.KNOB * 1000 + 1);
    if (prev !== null) { const d = Math.abs(v0 - prev) / PRINT.KNOB; assert.ok(Math.abs(d - Math.round(d)) < 1e-2, `whole knobs between pieces: ${d}`); } prev = v1; }
});
