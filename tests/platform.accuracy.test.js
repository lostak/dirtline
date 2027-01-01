// Hairpins on a platform of fill (src/trails.js TREAD.TURN): where a line doubles back, how much fill, and what is ridden there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TREAD, TreadIndex, fillUnder, hairpins, pointAt, polyLen } from '../src/trails.js';
import { bendAll } from '../src/bends.js';
import { TestTerrain } from '../src/terrain.js';

const T = TREAD.TURN, sums = (P) => P.reduce((S, p, i) => (i ? [...S, S[i - 1] + Math.hypot(p.x - P[i - 1].x, p.z - P[i - 1].z)] : [0]), []);
// a switchback on a slope of 40 %: along it one way, round, and back a little lower
const trail = (kind = 'mtb', turn = 3) => { const t = { id: kind + turn, kind, width: 1.3, pts: [[-60, 6], [-30, 3], [0, 0], [turn === 3 ? 4 : 30, 1.5], [0, -4], [-30, -7], [-60, -10]].map(([x, z]) => ({ x, z: -z })) }; bendAll([t]); t.len = polyLen(t.pts); return t; }, hill = (x, z) => 500 - 0.4 * z;
const along = (t, H, s) => { const p = pointAt(t.pts, s); return H(p.x, p.z); }, steepest = (t, H, a, b) => { let m = 0; for (let s = a; s < b; s += 0.5) m = Math.max(m, Math.abs(along(t, H, s + 1) - along(t, H, s - 1)) / 2); return m; };

test('a hairpin is where a line turns right round within a few metres; a wide bend is none, and a corner neither', () => {
  const t = trail(), h = hairpins(t.pts, sums(t.pts)); assert.equal(h.length, 1); const p = pointAt(t.pts, (h[0][0] + h[0][1]) / 2), far = Math.max(...t.pts.map((q) => q.x)); assert.ok(far - p.x < 0.8, `in the middle of it: ${p.x} of ${far}`);
  const line = (P) => hairpins(P, sums(P)).length, arc = (r) => [{ x: -20, z: -r }, ...Array.from({ length: 41 }, (_, i) => ({ x: Math.sin(i / 40 * Math.PI) * r, z: -Math.cos(i / 40 * Math.PI) * r })), { x: -20, z: r }]; assert.equal(line(arc(2.6)), 1); assert.equal(line(arc(6)), 0); assert.equal(line([{ x: 0, z: 0 }, { x: 20, z: 0 }, { x: 20, z: 20 }]), 0); assert.equal(line([{ x: 0, z: 0 }, { x: 3, z: 0 }]), 0);
});
test('fill: only ever up, none where the ground is easy, no more than asked, and then it falls no faster than it may', () => {
  const easy = Float64Array.from({ length: 30 }, (_, i) => 10 - i * 0.1); assert.ok(fillUnder(easy, () => 0.14, 1).every((v) => v < 1e-9));
  const drop = Float64Array.from({ length: 40 }, (_, i) => 10 - Math.min(0.6, Math.max(0, (i - 18) * 0.3)) - i * 0.05), F = fillUnder(drop, () => 0.14, 50); assert.ok(F.every((v) => v >= 0)); let was = 0, now = 0; for (let i = 1; i < 40; i++) { was = Math.max(was, drop[i - 1] - drop[i]); now = Math.max(now, drop[i - 1] + F[i - 1] - drop[i] - F[i]); } assert.ok(was > 0.3 && now < 0.26, `${was} -> ${now}`);
  const cliff = Float64Array.from({ length: 40 }, (_, i) => (i < 20 ? 30 : 0)); assert.ok(Math.max(...fillUnder(cliff, () => 0.14, 1.1)) <= 1.1); const up = fillUnder(Float64Array.from(drop).reverse(), () => 0.14, 50); up.reverse().forEach((v, i) => assert.ok(Math.abs(v - F[i]) < 1e-9, 'the same whichever way one rides'));
});
test('the turn itself is far less steep, the legs stay easy, and the land beside it is the land', () => {
  const t = trail(), I = new TreadIndex([t]), H = (x, z) => I.height(hill, x, z), [[a, b]] = hairpins(t.pts, sums(t.pts)), was = TREAD.TURN.MOST; TREAD.TURN.MOST = 0; const J = new TreadIndex([t]), old = (x, z) => J.height(hill, x, z), before = steepest(t, old, a - 2, b + 2); J.height(hill, 0, 0); TREAD.TURN.MOST = was;
  const after = steepest(t, H, a - 2, b + 2); assert.ok(before > 0.33 && after < before * 0.7, `${before} -> ${after}`); assert.ok(steepest(t, H, b + 2, b + 16) < 0.34, `${steepest(t, H, b + 2, b + 16)}`);
  let most = 0; for (let s = 0; s <= t.len; s += 0.5) { const d = along(t, H, s) - along(t, old, s); assert.ok(d > -1e-9 && d <= T.MOST + 1e-9); most = Math.max(most, d); if (s < a - T.LEAD - T.EASE || s > b + T.LEAD + T.EASE) assert.ok(d < 1e-9, `${s}`); } assert.ok(most > 0.3, `${most}`);
  for (let x = -60; x < 12; x += 1.7) for (let z = -12; z < 16; z += 1.3) { let m = 99; for (let s = 0; s <= t.len; s += 0.5) { const p = pointAt(t.pts, s); m = Math.min(m, Math.hypot(p.x - x, p.z - z)); } if (m > t.width / 2 + TREAD.SH + 0.3) assert.equal(H(x, z), hill(x, z)); else assert.ok(H(x, z) >= hill(x, z) - 0.08); }
  // no step in it anywhere, along or across
  for (let s = a - 14; s < b + 14; s += 0.25) { const p = pointAt(t.pts, s); let l = null; for (let o = -3; o <= 3; o += 0.05) { const y = H(p.x - p.dz * o, p.z + p.dx * o); if (l != null) assert.ok(Math.abs(y - l) < 0.14, `${s} ${o}: ${y - l}`); l = y; } }
});
test('a footpath is left as it is, and the fill follows when finer land comes in', () => {
  const f = trail('path'), I = new TreadIndex([f]); assert.equal(I.platforms(0), null); const t = trail(), K = new TreadIndex([t]), s = hairpins(t.pts, sums(t.pts))[0][1] + 1, p = pointAt(t.pts, s), one = K.height(hill, p.x, p.z, 0) - hill(p.x, p.z), flat = () => 400; assert.ok(one > 0.1); assert.ok(Math.abs(K.height(flat, p.x, p.z, 1) - 400) < 0.08); assert.ok(Math.abs(K.height(hill, p.x, p.z, 2) - hill(p.x, p.z) - one) < 1e-9);
  const W = new TestTerrain(hill); W.tread = K; assert.ok(Math.abs(W.base(p.x, p.z) - hill(p.x, p.z) - one) < 1e-9, 'the ground one rides on');
});
