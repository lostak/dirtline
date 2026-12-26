// Houses on a slope (src/uphill.js, src/buildings.js): the door stands on the ground before it, no window is under it, and the walls have no holes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { shelvesOf } from '../src/eaveshade.js';
import { UPHILL, HOLE, doorLift, sunkBays, isSunk, aroundDoor, columns } from '../src/uphill.js';
import { buildingMesh, uphillSkin, mesh, piece, doorOf, baysOf } from '../src/buildings.js';
import { dress } from '../src/house-dress.js';
import { holesOf } from '../src/climbers.js';
import { sillsOf } from '../src/house-trim.js';
import { windowsOf } from '../src/lightfield.js';
import { firstDeck } from '../src/shopfront.js';
import { BAY, COAT } from '../src/facade-paint.js';
import { placeAt } from '../src/house-style.js';

const ring = [[0, 0], [12, 0], [12, 8], [0, 8]], AT = [[46, 10], [44, 8], [43.6, -72.8], [-45, 168.7], [50, -122], [51, 8]];
const land = (a, b) => (x, z) => 100 + a * x + b * z, house = (place, id, ground, o = {}) => { const low = ring.map(([x, z]) => ground(x, z)), base = Math.min(...low), b = { outer: ring, holes: [], h: 6.4, known: false, colour: null, id, ...o }, M = mesh(); buildingMesh(b, base, M, place, low, ground); return { b, M, base }; };
const each = (fn, slopes = [[0.12, 0], [0, 0.2], [-0.16, 0.08], [0, -0.3]]) => { for (const at of AT) for (const [i, s] of slopes.entries()) for (let k = 1; k <= 25; k++) fn(house(placeAt(...at), k * 7919 + i, land(...s)), land(...s)); };

test('how far a door goes up: to the ground before it, by whole boards, and with room for its head', () => {
  const up = (y) => () => y; assert.equal(doorLift(up(0.1), 5, 6, COAT.PLASTER), 0); for (const y of [0.4, 0.93, 1.7]) { const l = doorLift(up(y), 5, 6, COAT.PLASTER); assert.ok(l >= y - 0.02 && l < y + 0.06, `${l} for ${y}`); }
  const s = doorLift(up(0.93), 5, 6, COAT.SIDING); assert.ok(Math.abs(s * 6 - Math.round(s * 6)) < 1e-6 && s > 0.88 && s < 1.1); assert.ok(doorLift(up(3), 5, 4, COAT.LOGS) <= 4 - UPHILL.HEAD); assert.equal(doorLift(up(3), 5, 2.3, COAT.LOGS), 0);
});

test('on level ground nothing changes; on a slope doors stand on it, and nothing opens into the earth', () => {
  let lifted = 0, sunk = 0, n = 0; for (const at of AT) for (let k = 1; k < 30; k++) { const { b } = house(placeAt(...at), k * 7919, land(0, 0)); assert.equal(b.doorUp, 0); assert.equal(b.sunk, null); }
  each(({ b, base }, ground) => {
    n++; const d = doorOf(b); if (d) { const g = ground(d.x, d.z) - base; if (b.doorUp) { lifted++; assert.ok(b.doorUp > g - 0.12 && b.doorUp < g + 0.35, `door ${b.doorUp} on ${g}`); assert.ok(base + b.doorUp + 2.3 <= b.top + 0.01); assert.equal(b.style.garage, false); } else assert.ok(g < 0.4, `a door ${g} m under the ground`); const deck = firstDeck(b); if (deck) assert.ok(deck * b.style.floor - b.doorUp > 2.2, 'under the balcony'); }
    if (b.sunk) sunk++; for (let i = 0; i < 4; i++) { const A = b.ring[i], B = b.ring[(i + 1) % 4], L = Math.hypot(B[0] - A[0], B[1] - A[1]); for (const [a, c, lo, hi] of holesOf(b, i)) { if (lo === -Infinity) continue; const s = (a + c) / 2, g = ground(A[0] + (B[0] - A[0]) * s / L, A[1] + (B[1] - A[1]) * s / L); assert.ok(lo > g - 0.12, `a window's sill ${lo - g} m over the ground`); assert.ok(hi > lo); } }
    for (const w of windowsOf(b)) assert.ok(w.y > ground(w.x, w.z) + 0.3, 'light out of the earth'); for (const w of sillsOf(b)) assert.ok(w.y > ground(w.x, w.z));
  });
  assert.ok(lifted > n * 0.12, `${lifted} of ${n}`); assert.ok(sunk > n * 0.4, `${sunk} of ${n}`);
});

test('what changes about the walls lies a finger before them, over every window that would open into the earth, once, and under no other', () => {
  let n = 0; each(({ b, base }) => {
    const M = mesh(), made = uphillSkin(b, M); assert.equal(made > 0, !!(b.sunk || b.doorUp)); if (!made) return; const S = b.style, F = S.floor;
    for (let i = 0; i < 4; i++) {
      const A = b.ring[i], B = b.ring[(i + 1) % 4], L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], w = b.bays(i), door = i === b.face ? Math.floor((S.seed / 251) * w.n) : -1, T = [];
      for (let q = 0; q < M.pos.length; q += 9) { const p = [0, 3, 6].map((o) => { const x = M.pos[q + o] - A[0], z = M.pos[q + o + 2] - A[1]; return [x * u[0] + z * u[1], M.pos[q + o + 1] - base, z * u[0] - x * u[1]]; }); if (p.every((v) => Math.abs(v[2] - UPHILL.SKIN) < 1e-4)) T.push({ p }); }
      const at = (x, y) => T.filter(({ p: [a, b1, c] }) => { const s = (p, q) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]), k = [s(a, b1), s(b1, c), s(c, a)]; return k.every((v) => v > 0) || k.every((v) => v < 0); }).length;
      for (let c = 0; c < w.n; c++) for (let j = 0; j < S.storeys; j++) { const x = L / 2 + (c + 0.5 - w.n / 2) / w.k, y = (j + 0.53) * F; if (base + y > Math.min(...b.ends[i])) continue; if (isSunk(b, i, c, j)) { n++; assert.equal(at(x + 0.03, y), 1, `window ${c} of storey ${j} of wall ${i}`); } else if (c !== door) assert.equal(at(x + 0.03, y), 0, `window ${c} of storey ${j} of wall ${i} is hidden for nothing`); }
      if (i === b.face && b.doorUp) for (const x of [-1.2, -0.5, 0, 0.5, 1.2]) for (const y of [-0.4, 0.3, b.doorUp + 0.3, b.doorUp + 1.9]) { const c = L / 2 + (door + 0.5 - w.n / 2) / w.k; if (Math.abs(x) < 0.5 / w.k) assert.equal(at(c + x + 0.01, y), 1, `by the door, ${x}, ${y}, up ${b.doorUp}`); }
    }
  }, [[0.05, 0], [0, 0.2], [-0.16, 0.08], [0, -0.3]]);
  assert.ok(n > 300, `${n}`);
});

test('the porch goes up with its door', () => {
  let n = 0; each(({ b, base }) => { if (!b.doorUp || firstDeck(b)) return; const d = doorOf(b), M = mesh(); dress(b, M, piece); let lo = Infinity; for (let i = 0; i < M.pos.length; i += 3) { const x = M.pos[i] - d.x, z = M.pos[i + 2] - d.z, o = x * d.nx + z * d.nz, a = Math.abs(x * d.nz - z * d.nx); if (o > 1 && o < 1.12 && a < 1 && M.pos[i + 1] > base + b.doorUp + 0.5) lo = Math.min(lo, M.pos[i + 1]); } if (lo < Infinity) { n++; assert.ok(lo - base - b.doorUp > 2.1 && lo - base - b.doorUp < 3.2, `${lo - base - b.doorUp}`); } }); assert.ok(n > 10, `${n}`);
});

test('which windows are under it: by how high the ground is before each, and none over a door that went up into their storey', () => {
  const S = { floor: 2.8, storeys: 3, seed: 40, ground: BAY.CASEMENT, upper: BAY.CASEMENT, other: BAY.SMALL }, w = baysOf(13, false), sill = HOLE[BAY.CASEMENT][1] * 2.8 / BAY.H; assert.ok(w.n >= 4);
  assert.equal(sunkBays(S, 15, 13, w, 255, () => 0), null); assert.equal(sunkBays(S, 15, 13, w, 255, () => sill - 0.2), null); assert.deepEqual([...sunkBays(S, 15, 13, w, 255, () => sill + 0.2)], Array.from({ length: w.n }, (_, c) => c)); const two = sunkBays(S, 15, 13, w, 255, () => 2.8 + sill + 0.2); assert.equal(two.size, 2 * w.n);
  const left = sunkBays(S, 15, 13, w, 255, (s) => (s < 6.5 ? 1.5 : 0)); assert.ok(left.has(0) && !left.has(w.n - 1)); const d = sunkBays(S, 15, 13, w, 1, () => 0.5, 0.5); assert.ok(d.has(101) && !d.has(1) && !d.has(201)); assert.ok(isSunk({ sunk: [d] }, 0, 1, 1) && !isSunk({ sunk: null }, 0, 1, 1) && !isSunk({}, 0, 1, 1));
});

test('a strip along the wall stops at a lifted door and goes on behind it, and passes over or under one it does not touch', () => {
  const A = [3, 4], b = { base: 100, doorUp: 1.5, doorS: 5, front: [A, [13, 4]] }, F = UPHILL.FRAME;
  assert.deepEqual(aroundDoor(b, A, 10, 102.6, 102.8), [[0, 5 - F], [5 + F, 10]], 'across the door');
  assert.deepEqual(aroundDoor(b, A, 10, 101.2, 101.4), [[0, 10]], 'below its sill'); assert.deepEqual(aroundDoor(b, A, 10, 103.9, 104.1), [[0, 10]], 'above its head');
  assert.deepEqual(aroundDoor(b, [13, 4], 6, 102.6, 102.8), [[0, 6]], 'another wall'); assert.deepEqual(aroundDoor({ ...b, doorUp: 0 }, A, 10, 100.5, 100.7), [[0, 10]], 'a door that is where it always was');
  assert.deepEqual(aroundDoor({ ...b, doorS: 0.6 }, A, 10, 102.6, 102.8), [[0.6 + F, 10]], 'no scrap in the corner');
});

test('the shade of a porch comes down from where the porch is', () => {
  const b = { style: { seed: 40, storeys: 2, floor: 2.8 }, base: 100, top: 106, front: [[0, 0], [8, 0]], trades: null }, low = shelvesOf(b, 0), up = shelvesOf({ ...b, doorUp: 1.5 }, 0);
  assert.ok(Math.abs(up.y - low.y - 1.5) < 1e-9); assert.deepEqual([up.s0, up.s1], [low.s0, low.s1]);
});

test('beside a lifted door no window shows a sliver, and a house on a slope costs no more than one on the flat until somebody is near', () => {
  const w = { n: 4, k: 1 / 3 }, cut = (at, lift, sunk) => columns(w, 6, at, lift, sunk && new Set(sunk));
  assert.deepEqual(cut(255, 0, [0, 1, 2]).stretches, [[-6, 3, 1]]); assert.deepEqual(cut(255, 0, [0, 100, 1, 3]).stretches, [[-6, -3, 2], [-3, 0, 1], [3, 6, 1]]); assert.deepEqual(cut(255, 0, null).stretches, []);
  const d = cut(1, 0.6, [101]); assert.deepEqual(d.stretches, [[-3, d.mid - d.half, 2], [d.mid + d.half, 0, 2]]); assert.deepEqual(cut(1, 0.2, null).stretches.map((q) => q[2]), [1, 1], 'nor the old door');
  const count = (s) => { let t = 0; for (const at of AT) for (let k = 1; k <= 30; k++) t += house(placeAt(...at), k * 7919, land(...s)).M.pos.length; return t; }, flat = count([0, 0]);
  for (const s of [[0.05, 0], [0.12, 0], [0, 0.2], [0, -0.3]]) assert.ok(count(s) <= flat * 1.12, `${s}: ${count(s) / flat}`);
});
