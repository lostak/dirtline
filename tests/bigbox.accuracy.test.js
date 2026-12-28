// The wide low buildings of a town (src/bigbox.js): which they are, that their walls are whole, their doors, glass and loading doors where they belong.
import test from 'node:test'; import assert from 'node:assert/strict';
import { buildingMesh, mesh, piece, doorOf, BUILDING } from '../src/buildings.js';
import { BAY } from '../src/facade-paint.js';
import { dress } from '../src/house-dress.js';
import { placeAt } from '../src/house-style.js';
import { BIGBOX, isBigBox, staysOf, portalOf, piersOf } from '../src/bigbox.js';

const WEST = placeAt(50, -120), SHAPES = { square: [[0, 0], [60, 0], [60, 50], [0, 50]], long: [[0, 0], [120, 0], [120, 40], [0, 40]], step: [[0, 0], [70, 0], [70, 40], [50, 40], [50, 55], [0, 55]] };
const make = (shape, id, h = 7, o = {}, low = null) => { const b = { outer: SHAPES[shape] || shape, holes: [], h, h0: 0, id, known: true, ...o }, M = mesh(); buildingMesh(b, 0, M, WEST, low); return { b, M }; };
const ALL = Object.keys(SHAPES).flatMap((s) => Array.from({ length: 30 }, (_, i) => [s, i * 7919 + 13]));
const walls = function* (M) { for (let i = 0; i < M.pos.length; i += 9) { const p = M.pos.slice(i, i + 9), a = [p[3] - p[0], p[4] - p[1], p[5] - p[2]], c = [p[6] - p[0], p[7] - p[1], p[8] - p[2]], v = i / 9 * 12; yield { p, n: [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]], ground: M.sty[v + 3], bays: M.win[v + 3], door: M.win[v] }; } };

test('which are: wide and low ones; no wing with rooms along it, no tall house, no church', () => {
  for (const [s, id] of ALL) { const { b } = make(s, id); assert.ok(b.big && !b.hotel && b.roof === 'flat', s); assert.deepEqual(make(s, id).b.big, b.big); }
  assert.ok(!make([[0, 0], [100, 0], [100, 18], [0, 18]], 5).b.big, 'a wing 18 m deep'); assert.ok(!make('square', 5, 16).b.big, 'five storeys'); assert.ok(!make('square', 5, 7, { church: true }).b.big); assert.ok(!isBigBox({ hall: false }, SHAPES.square, 3000, 7));
  const stores = Array.from({ length: 2000 }, (_, i) => make('square', i * 37).b.big.store).filter(Boolean).length / 2000; assert.ok(Math.abs(stores - BIGBOX.STORE) < 0.04, String(stores));
});

test('its walls are whole: every one covered once from under the ground to the roof\'s edge', () => {
  for (const [s, id] of ALL) { const { b, M } = make(s, id); b.ring.forEach((A, i) => { const B = b.ring[(i + 1) % b.ring.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L]; let a = 0;
    for (const { p, n } of walls(M)) if (Math.abs(n[1]) < 1e-9 && n[0] * -u[1] + n[2] * u[0] > 0 && [0, 3, 6].every((q) => Math.abs((p[q] - A[0]) * u[1] - (p[q + 2] - A[1]) * u[0]) < 1e-6 && (p[q] - A[0]) * u[0] + (p[q + 2] - A[1]) * u[1] > -1e-6 && (p[q] - B[0]) * u[0] + (p[q + 2] - B[1]) * u[1] < 1e-6)) a += Math.hypot(...n) / 2; assert.ok(Math.abs(a - L * (b.rim + BUILDING.SINK)) < 1e-3, `${s} ${id} ${i}: ${a} of ${L * (b.rim + BUILDING.SINK)}`); }); assert.ok(M.pos.every(Number.isFinite)); }
});

test('stretches: end to end, in whole bays; the door is in glass or among windows; loading doors only at the back of a store', () => {
  let docks = 0, shut = 0; for (let id = 1; id < 400; id++) for (const n of [1, 3, 8, 19, 38]) for (const [door, back] of [[255, false], [255, true], [Math.floor(n / 2), false], [0, false], [n - 1, false]]) for (const store of [true, false]) {
    const T = staysOf({ store }, id, 2, n, door, back); assert.equal(T[0][0], 0); assert.equal(T[T.length - 1][1], n); T.forEach((q, k) => { assert.ok(q[1] > q[0]); if (k) assert.equal(q[0], T[k - 1][1]); });
    const what = new Set(T.map((q) => q[2])); if (door < 255) { const at = T.find((q) => door >= q[0] && door < q[1])[2]; assert.equal(at, store ? 'glass' : 'rows'); } else assert.ok(!what.has('glass')); assert.equal(what.has('dock'), store && back && n > 7); if (what.has('dock')) docks++; if (!store) { assert.ok(!what.has('glass')); if (n > 8) { assert.ok(what.has('rows')); if (what.has('shut')) shut++; } }
  } assert.ok(docks > 900 && shut > 1000, `${docks} ${shut}`);
});

test('built: a store\'s glass has goods behind it, its portal stands before its door, higher than the roof, and leaves the way in free', () => {
  let portals = 0, docks = 0; for (const [s, id] of ALL) { const { b, M } = make(s, id), d = doorOf(b); let goods = 0, windows = 0, gate = 0, high = 0; for (const t of walls(M)) { if (!t.bays) { high = Math.max(high, t.p[1], t.p[4], t.p[7]); continue; } if (t.ground >= BAY.SHOP) goods++; else if (t.ground === BAY.GARAGE) gate++; else windows++; }
    if (!b.big.store) { assert.equal(goods + gate, 0); assert.ok(windows > 8); continue; } assert.equal(goods, 2); assert.ok(gate <= 2); if (gate) docks++; portals++; assert.ok(Math.abs(high - (b.rim + BIGBOX.PORTAL.OVER)) < 1e-6, `${high} ${b.rim}`);
    // nothing of it hangs or stands before the door, up to 2.3 m
    for (const { p } of walls(M)) { const x = (p[0] + p[3] + p[6]) / 3 - d.x, z = (p[2] + p[5] + p[8]) / 3 - d.z, o = x * d.nx + z * d.nz, a = Math.abs(x * d.nz - z * d.nx); assert.ok(!(o > 0.05 && o < 3 && a < 1 && Math.min(p[1], p[4], p[7]) < 2.3 && Math.min(p[1], p[4], p[7]) > -0.5), 'the way in'); }
    const D = mesh(); dress(b, D, piece); assert.ok(D.pos.every(Number.isFinite)); }
  assert.ok(portals > 40 && docks > 30, `${portals} ${docks}`);
});

test('piers divide a long closed wall evenly, up to its band and no further', () => {
  const box = { store: true, other: { colour: '#aaa', coat: 0 } }, w = { n: 20, k: 0.32 }, hl = 31.6, T = [[0, 12, 'shut'], [12, 16, 'dock'], [16, 20, 'shut']], P = piersOf(box, T, w, hl, 5, -0.6), [W, O] = BIGBOX.PIER;
  assert.ok(Math.abs(P[0].s0 + hl) < 1e-9 && Math.abs(P[P.length - 1].s1 - hl) < 1e-9); for (const p of P) { assert.ok(Math.abs(p.s1 - p.s0 - W) < 1e-9 && p.o1 === O && p.y1 === 5); const c = (p.s0 + p.s1) / 2 * w.k + 10; assert.ok(c < 12 || c > 16, 'none before a loading door'); }
  assert.deepEqual(portalOf(box, [[0, 20, 'shut']], w, 3, 7, -1), []);
});
