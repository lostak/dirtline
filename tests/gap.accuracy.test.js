// Gap jumps (src/trails.js GAP): which tabletops they are, what the pit between the lips is like to ride, when one counts as cleared,
// and that what is drawn is what is ridden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAP, SLACK, AHEAD, gapDeep, cleared, gapAhead, planFeatures, FeatureIndex, featureProfile, featureHeight } from '../src/trails.js';
import { newBike, step, placeBike } from '../src/bike.js';
import { TestTerrain } from '../src/terrain.js';
import { featureGrid } from '../src/lod.js';
import { STAKE, stakesOf, gapStakes } from '../src/woodjump.js';
import { parts } from '../src/bridges.js';
import { TRICKS, describeLanding, trickPoints, packTrick, unpackTrick } from '../src/tricks.js';
import { Progress } from '../src/progress.js';

const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`);
const jump = (h, deck, ramp, o = {}) => { const f = { kind: 'table', h, ramp, len: 2 * ramp + deck, halfW: 1.4, x: 0, z: -20, dx: 0, dz: -1, wood: 0, ...o }; let k = 1, t = 0; while (!(f.gap = gapDeep('t' + t, k, f))) t++; return f; };
const SHAPES = [[1.1, 3, 4.6], [1.1, 3, 3.4], [1.5, 4, 4], [1.9, 5.5, 4.6], [1.9, 5.5, 3.4], [1.9, 3, 3.4], [1.1, 5.5, 4]];

test('which tabletops are gaps: the share asked for, never the first of a trail, never a deck of planks, the same for everybody', () => {
  const f = { h: 1.5, ramp: 4, len: 12, wood: 0 }, T = 3000, K = 9; let n = 0, gaps = 0, none = 0;
  for (let t = 0; t < T; t++) { const id = 'way/' + (5e7 + t * 17); let any = 0; assert.equal(gapDeep(id, 0, f), 0); for (let k = 1; k < K; k++) { n++; const g = gapDeep(id, k, f); assert.equal(g, gapDeep(id, k, f)); if (g) { gaps++; any++; } assert.equal(gapDeep(id, k, { ...f, wood: 1 }), 0); assert.equal(gapDeep(id, k, { ...f, len: 8 + GAP.DECK - 0.01 }), 0); } if (!any) none++; }
  near(gaps / n, GAP.TRAILS * GAP.SHARE, 0.02, 'share'); near(none / T, 1 - GAP.TRAILS + GAP.TRAILS * (1 - GAP.SHARE) ** (K - 1), 0.03, 'trails with none');
});

test('digging them moves nothing: every jump stands where it stood, as high and as long', () => {
  const pts = Array.from({ length: 200 }, (_, i) => ({ x: Math.sin(i / 30) * 40, z: -i * 10 })); let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  let gaps = 0; for (let i = 0; i < 20; i++) {
    const F = planFeatures([{ id: 'g' + i, kind: 'mtb', gravity: true, diff: 2, len, pts, width: 1.4 }]); let k = 0;
    for (const f of F) { if (f.kind !== 'table') { assert.ok(!f.gap); continue; } assert.equal(f.gap, gapDeep('g' + i, k++, f)); if (f.gap) gaps++; near(Math.max(...[-1, 1].map((s) => featureProfile(f, s * (f.len / 2 - f.ramp)))), f.h, 1e-9, 'as high at the lip'); }
  }
  assert.ok(gaps > 20, `${gaps} gaps`);
});

test('the pit: level on both lips, deepest in the middle, the same from both sides, no steeper than a tyre climbs', () => {
  for (const [h, deck, ramp] of SHAPES) {
    const f = jump(h, deck, ramp), at = (a) => featureProfile(f, a), d = deck / 2; near(at(0), h - f.gap, 1e-9, 'the bottom'); assert.ok(f.gap > 0.4 * h && f.gap <= GAP.DEEP * h + 1e-9 && at(0) > 0.2, `${f.gap} of ${h}`);
    for (let a = 0; a <= f.len / 2; a += 0.05) near(at(a), at(-a), 1e-9); for (const a of [d - GAP.LIP, d - GAP.LIP / 2, d - 1e-6]) near(at(a), h, 1e-9, 'the lip');
    let steep = 0; for (let a = -d; a < d; a += 0.02) steep = Math.max(steep, Math.abs(at(a + 0.01) - at(a - 0.01)) / 0.02); assert.ok(steep <= GAP.STEEP * 1.001, `slope ${steep}`);
  }
});

// over one on a hillside with the pedals turning, v m/s at its foot
const NONE = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
function ride(f, v, slope) {
  const w = new TestTerrain((x, z) => z * slope), F = w.features = new FeatureIndex([f]); w.surface = () => ({ grip: 1, roll: 0.012, onTrail: false, dir: null, dist: 99 });
  const b = newBike(0, 0, 0, 0), out = { crash: null, cleared: 0, quality: [], through: false, low: 9 }; placeBike(w, b, 0, -20 + f.len / 2 + 0.5, 0); b.v = { x: 0, y: -v * slope, z: -v }; let from = null;
  for (let t = 0; t < 8 && !out.through; t += 1 / 120) {
    for (const e of step(w, b, { ...NONE, pedal: 1 }, 1 / 120)) { if (e.type === 'launch') from = { ...b.p }; if (e.type === 'land') { out.quality.push(e.quality); if (from && cleared(F, from, b.p) === f) out.cleared++; } if (e.type === 'crash') out.crash = e.why; }
    if (Math.abs(b.p.z + 20) < 0.3) out.low = Math.min(out.low, b.p.y - w.base(0, b.p.z)); out.through = b.p.z < -20 - f.len / 2 - 8;
  }
  return out;
}
test('ridden: slowly you roll through the pit, too slow for it costs you speed, fast enough you clear it, and none of it throws you off', () => {
  let over = 0, rolled = 0;
  for (const s of SHAPES) for (const slope of [0, 0.1, 0.2]) {
    const f = jump(...s); for (const v of [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]) { const r = ride(f, v, slope), m = `h ${s} slope ${slope} ${v} m/s ${JSON.stringify(r)}`; assert.equal(r.crash, null, m); assert.ok(r.through, m); if (v === 3) { assert.equal(r.cleared, 0, m); if (r.low < f.h - f.gap + 0.1) rolled++; } if (v === 13) over += Math.min(1, r.cleared); }
  }
  assert.ok(rolled >= 14, `rolled through the bottom ${rolled} of 21`); assert.ok(over >= 17, `cleared at 13 m/s ${over} of 21`);
});

test('cleared: off the one lip, down past the other, over the pit; not beside it, not from its deck, not a tabletop', () => {
  const f = jump(1.5, 4, 4), F = new FeatureIndex([f]), p = (a, b = 0) => ({ x: b, z: -20 - a }), lip = 2;
  for (const [a, c, ok] of [[-2.2, 2.4, true], [2.2, -2.4, true], [-lip + SLACK - 0.01, lip - SLACK + 0.01, true], [-5, 4, true], [-2.2, 1.4, false], [-1.2, 3, false], [2.2, 5, false]]) assert.equal(!!cleared(F, p(a), p(c)), ok, `${a} to ${c}`);
  assert.equal(cleared(F, p(-2.2, 2), p(2.4, 2)), null, 'beside it'); assert.equal(cleared(F, p(-2.2, -3), p(2.4, 3)), f, 'across it'); assert.equal(cleared(new FeatureIndex([{ ...f, gap: 0 }]), p(-2.2), p(2.4)), null, 'a tabletop');
  // you are told of one ahead on your line, once it is near
  const dir = { x: 0, z: -1 }, told = []; for (let a = 60; a > -10; a -= 1) if (gapAhead(F, p(-2 - a), dir) === f) told.push(a); assert.ok(told.length > 8 && Math.min(...told) >= AHEAD[0] && Math.max(...told) <= AHEAD[1], told.join(' '));
  assert.equal(gapAhead(F, p(-22), { x: 0, z: 1 }), null, 'riding away'); assert.equal(gapAhead(F, p(-22, 5), dir), null, 'riding by'); assert.equal(gapAhead(new FeatureIndex([{ ...f, gap: 0 }]), p(-22), dir), null);
});

test('it is worth points, in your own count and your book, and older games still take the jump', () => {
  const ev = { airtime: 1, quality: 'clean', gap: true }, plain = { airtime: 1, quality: 'clean' }; assert.deepEqual(describeLanding(ev), ['Gap']); assert.equal(trickPoints(ev) - trickPoints(plain), TRICKS.POINTS.gap);
  assert.deepEqual(packTrick(ev), packTrick(plain)); assert.ok(unpackTrick(packTrick(ev)));
  const p = new Progress({ getItem: () => null, setItem() {} }), got = p.landed({ ...ev, type: 'land', height: 1 }); assert.equal(p.stats.gaps, 1); assert.ok(JSON.stringify(got).includes('gap1')); p.landed({ ...plain, type: 'land', height: 1 }); assert.equal(p.stats.gaps, 1);
});

test('drawn as it is ridden, near and far, with a stake by every corner of its lips', () => {
  assert.equal(GAP.LIP, 0.3, 'src/lod.js has it too');
  for (const s of SHAPES) {
    const f = jump(...s); for (const [far, tol] of [[false, 0.03], [true, 0.16]]) {
      const g = featureGrid(f, far, featureProfile, featureHeight), j = g.ls.findIndex((l) => Math.abs(l) < 1e-6) / g.na | 0, A = g.as.slice(j * g.na, (j + 1) * g.na), H = g.hs.slice(j * g.na, (j + 1) * g.na);
      for (let a = -f.len / 2; a < f.len / 2; a += 0.1) { const i = Math.max(1, A.findIndex((v) => v >= a)), t = (a - A[i - 1]) / (A[i] - A[i - 1]); near(H[i - 1] + (H[i] - H[i - 1]) * t, featureProfile(f, a), tol, `${s} at ${a.toFixed(1)} ${far ? 'far' : 'near'}`); }
    }
    const S = stakesOf(f); assert.equal(S.length, 4); for (const [a, b] of S) { assert.ok(Math.abs(b) > f.halfW + 0.1, 'beside the way over'); near(featureProfile(f, a), f.h, 1e-9); }
  }
  assert.deepEqual(stakesOf({ ...jump(1.5, 4, 4), gap: 0 }), []);
  const f = jump(1.5, 4, 4), g = gapStakes(parts(), f, () => 100, (x, z) => featureHeight(f, x, z)); let top = 0, low = 999; for (let i = 1; i < g.pos.length; i += 3) { top = Math.max(top, g.pos[i]); low = Math.min(low, g.pos[i]); } assert.ok(top < 100 + f.h + STAKE.HIGH * 1.2 && top > 100 + f.h + 0.4, `${top}`); assert.ok(low < 100 + f.h, 'stuck in the ground');
});
