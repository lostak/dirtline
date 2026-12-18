import test from 'node:test';
import assert from 'node:assert/strict';
import { thinRun } from '../src/lod.js';

const line = (n, step, f = () => 0) => Array.from({ length: n }, (_, i) => ({ x: 0, z: -i * step, s: i * step, ...f(i) }));

test('a straight trail on even ground keeps a point every ≤ 4.5 m (1.5 m samples → every third)', () => {
  const pts = line(101, 1.5), out = thinRun(pts, (x, z) => 0.1 * z);
  assert.equal(out[0], pts[0]); assert.equal(out[out.length - 1], pts[100]);
  for (let i = 1; i < out.length; i++) assert.ok(out[i].s - out[i - 1].s <= 4.5 + 1e-9, `gap ${out[i].s - out[i - 1].s}`);
  assert.equal(out.length, 35, 'every 3rd sample (4.5 m) plus the last');
});

test('bends keep their points: a 90° switchback at 1.5 m samples loses nothing in the turn', () => {
  const pts = [];
  for (let i = 0; i <= 20; i++) pts.push({ x: 0, z: -i * 1.5 });
  for (let i = 1; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; pts.push({ x: 6 - 6 * Math.cos(a), z: -30 - 6 * Math.sin(a) }); }
  const out = thinRun(pts, () => 0);
  const inTurn = out.filter((p) => p.z < -30 - 1e-9);
  assert.ok(inTurn.length >= 9, `turn points kept: ${inTurn.length}`);
});

test('ground that bends under a straight trail keeps its points (ribbon never sinks into a crest)', () => {
  const pts = line(41, 1.5), bump = (x, z) => 2 * Math.exp(-(((z + 30) / 5) ** 2));
  const out = thinRun(pts, bump);
  // check every skipped sample: its ground is within 5 cm of the chord between kept neighbours
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1], b = out[i];
    for (const q of pts) if (q.z < a.z && q.z > b.z) {
      const t = (a.z - q.z) / (a.z - b.z), chord = bump(0, a.z) + (bump(0, b.z) - bump(0, a.z)) * t;
      assert.ok(Math.abs(bump(0, q.z) - chord) <= 0.05 + 1e-9, `skipped point ${q.z} off by ${Math.abs(bump(0, q.z) - chord)}`);
    }
  }
  assert.ok(out.length < pts.length, 'still thins the flat ends');
});

test('short runs pass through', () => {
  const two = [{ x: 0, z: 0 }, { x: 1, z: 0 }];
  assert.deepEqual(thinRun(two, () => 0), two);
});

import { thinProfile } from '../src/lod.js';
import { featureProfile } from '../src/trails.js';

test('thinProfile: a tabletop keeps its ramps fine and its flat deck coarse, within 1.5 cm everywhere', () => {
  const f = { kind: 'table', h: 1.6, ramp: 4, len: 13.5, halfW: 1.4 };
  const A = f.len / 2 + 0.5, na = Math.ceil((2 * A) / 0.4), a = (i) => -A + (2 * A * i) / na, h = (i) => featureProfile(f, a(i)) || 0;
  const kept = thinProfile(na + 1, a, h);
  assert.equal(kept[0], 0); assert.equal(kept[kept.length - 1], na);
  assert.ok(kept.length < (na + 1) * 0.75, `thinned ${na + 1} → ${kept.length}`);
  for (let q = 1; q < kept.length; q++) {
    const i0 = kept[q - 1], i1 = kept[q];
    assert.ok(a(i1) - a(i0) <= 1.2 + 1e-9, 'max step');
    for (let j = i0 + 1; j < i1; j++) { const lin = h(i0) + (h(i1) - h(i0)) * (a(j) - a(i0)) / (a(i1) - a(i0)); assert.ok(Math.abs(h(j) - lin) <= 0.015 + 1e-12, `off by ${Math.abs(h(j) - lin)} at ${a(j)}`); }
  }
});

test('thinProfile: a straight line collapses to max-step spacing; tiny inputs pass through', () => {
  const kept = thinProfile(31, (i) => i * 0.4, (i) => i * 0.05);
  assert.deepEqual(kept, [0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30]);
  assert.deepEqual(thinProfile(2, (i) => i, () => 0), [0, 1]);
});

test('thinRun side check: ground that bends beside a straight trail (its shoulders) keeps the points', () => {
  const pts = line(41, 1.5), ditch = (x, z) => (x > 1 ? 0.8 * Math.exp(-(((z + 30) / 4) ** 2)) : 0);
  const centreOnly = thinRun(pts, ditch), withSide = thinRun(pts, ditch, { side: 2 });
  assert.equal(centreOnly.length, 15, 'flat under the centre line: thinned to max step');
  assert.ok(withSide.length > centreOnly.length, `shoulder bump kept: ${withSide.length}`);
  // every skipped sample's shoulder ground is within 5 cm of the chord between kept neighbours
  for (let i = 1; i < withSide.length; i++) {
    const a = withSide[i - 1], b = withSide[i];
    for (const q of pts) if (q.z < a.z && q.z > b.z) {
      const t = (a.z - q.z) / (a.z - b.z), chord = ditch(2, a.z) + (ditch(2, b.z) - ditch(2, a.z)) * t;
      assert.ok(Math.abs(ditch(2, q.z) - chord) <= 0.05 + 1e-9, `shoulder off by ${Math.abs(ditch(2, q.z) - chord)} at ${q.z}`);
    }
  }
});
