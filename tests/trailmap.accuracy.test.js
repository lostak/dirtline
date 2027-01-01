// What the trail map draws beside its trails (src/trailmap.js): railways with their ticks, and the drops.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TICK, dropMark, railTicks } from '../src/trailmap.js';

test('a railway: ticks across it, evenly spaced over its bends, as far apart on the screen at any zoom, none off it', () => {
  const l = { n: 40, x: [], z: [] }; for (let i = 0; i < 40; i++) { l.x.push(Math.sin(i / 9) * 200); l.z.push(i * 20); } let len = 0; for (let i = 1; i < 40; i++) len += Math.hypot(l.x[i] - l.x[i - 1], l.z[i] - l.z[i - 1]);
  const all = { x0: -1e4, x1: 1e4, z0: -1e4, z1: 1e4 };
  for (const px of [0.5, 1, 4]) {
    const t = railTicks(l, all, px); assert.ok(Math.abs(t.length - len / (TICK * px)) <= 1, `${t.length} on ${len} m`);
    for (const [a, b, c, d] of t) { assert.ok(Math.abs(Math.hypot(c - a, d - b) - 6 * px) < 1e-9); const mx = (a + c) / 2, mz = (b + d) / 2; let near = 9e9; for (let i = 1; i < 40; i++) { const ux = l.x[i] - l.x[i - 1], uz = l.z[i] - l.z[i - 1], L = Math.hypot(ux, uz), s = ((mx - l.x[i - 1]) * ux + (mz - l.z[i - 1]) * uz) / L; if (s >= -1e-6 && s <= L + 1e-6) near = Math.min(near, Math.abs((mx - l.x[i - 1]) * uz - (mz - l.z[i - 1]) * ux) / L); } assert.ok(near < 1e-6); }
  }
  assert.ok(railTicks(l, { ...all, z1: 400 }, 1).every(([, b, , d]) => (b + d) / 2 < 400));
});

test('a drop: its base on the edge, its tip down the hill, the same size on the screen at any zoom', () => {
  const f = { x: 10, z: 20, dx: 0.6, dz: 0.8, run: 8, len: 9.5 }, e = [10 + 0.6 * 3.25, 20 + 0.8 * 3.25];
  for (const px of [0.5, 2]) { const [a, b, t] = dropMark(f, px); for (const i of [0, 1]) assert.ok(Math.abs((a[i] + b[i]) / 2 - e[i]) < 1e-9); assert.ok(Math.abs(((t[0] - e[0]) * 0.6 + (t[1] - e[1]) * 0.8) / px - 8) < 1e-9); assert.ok(Math.abs(Math.hypot(a[0] - b[0], a[1] - b[1]) / px - 10) < 1e-9); }
});
