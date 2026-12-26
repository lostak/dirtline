// Beds along the walls of houses (src/plantings.js): who has them, where a bush may stand, how high it is cut, and the earth under it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BEDS, planBeds, buildBeds } from '../src/plantings.js';
import { holesOf } from '../src/climbers.js';
import { buildingMesh, mesh, piece, doorOf } from '../src/buildings.js';
import { PLACES, placeAt } from '../src/house-style.js';
import { setBlooms, bloomsAt, bloomAt, BLOOM } from '../src/kin.js';
import { shrubGeometry } from '../src/foliage.js';

const ring = [[0, 0], [12, 0], [12, 8], [0, 8]], EAST = placeAt(43.6, -72.8);
const built = (place, id, o = {}) => { const b = { outer: ring, holes: [], h: 5.7, known: false, colour: null, id, ...o }; buildingMesh(b, 100, mesh(), place, null); return b; };
const flat = { ground: () => 100, free: () => true }, ctx = (o = {}) => ({ region: 'east', ...flat, ...o });
const many = (place, n, o) => Array.from({ length: n }, (_, i) => built(place, (i + 1) * 7919, o));
const bushes = (g) => Array.from({ length: g.at.length / 7 }, (_, i) => { const [x, y, z, size, yaw, tone, high] = g.at.slice(i * 7, i * 7 + 7); return { x, y, z, size, yaw, tone, high }; });
// how far from the walls, on which one and how far along it
const by = (b, x, z) => { let best = null; b.ring.forEach((A, i) => { const B = b.ring[(i + 1) % 4], L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], s = (x - A[0]) * u[0] + (z - A[1]) * u[1], o = -(x - A[0]) * u[1] + (z - A[1]) * u[0]; if (s > -0.3 && s < L + 0.3 && o > 0 && (!best || o < best.o)) best = { i, s, o, L }; }); return best; };

test('who has them: many a house where people garden, none in the desert, by a shop, a barn or a church; the same for everybody', () => {
  const share = {}; for (const place of [EAST, placeAt(46, 10), placeAt(38.5, -109.6), placeAt(-45, 168.7)]) { const L = many(place, 200); let n = 0; for (const b of L) { const g = planBeds(b, ctx({ region: place.name })); assert.deepEqual(g, planBeds(built(place, b.id), ctx({ region: place.name }))); if (g) n++; } share[place.name] = n / 200; }
  assert.equal(share.desert, 0); assert.ok(share.east > 0.6 && share.east < 0.98, `${share.east}`); assert.ok(share.alps > 0.25 && share.alps < share.east, JSON.stringify(share));
  const b = many(EAST, 40).find((q) => planBeds(q, ctx())); for (const o of [{ church: true }, { trades: [{ i: 0 }] }, { base: undefined }, { style: { ...b.style, hut: true } }, { style: { ...b.style, hall: true } }]) assert.equal(planBeds({ ...b, ...o }, ctx()), null);
});

test('a bush stands outside its wall, clear of doors, no higher than the window over it, near enough to the next to be a row', () => {
  let n = 0, close = 0, pairs = 0; for (const b of many(EAST, 200)) {
    const g = planBeds(b, ctx()); if (!g) continue; const d = doorOf(b), P = bushes(g); assert.ok(P.length <= BEDS.MOST); let was = null;
    for (const q of P) {
      n++; const w = by(b, q.x, q.z); assert.ok(w && w.o > 0.4 && w.o < 0.9, JSON.stringify([q, w])); assert.ok(w.s > 0 && w.s < w.L); assert.equal(q.y, 100); assert.ok(q.high >= BEDS.LOW - 1e-6 && q.high <= BEDS.HIGH + 1e-6 && q.size > 0.7 && q.size < 1.35);
      if (d) assert.ok(Math.hypot(q.x - d.x, q.z - d.z) > 0.9, 'before the door');
      for (const [a, c, lo, hi] of holesOf(b, w.i)) if (hi > 100 && w.s > a && w.s < c) { assert.ok(lo > 100.35, 'before a way out'); assert.ok(100 + q.high <= Math.max(lo, 100 + BEDS.LOW) + 1e-6, `${q.high} m under a sill at ${lo - 100}`); }
      if (was && was.w.i === w.i) { pairs++; if (Math.abs(was.w.s - w.s) < 1.2) close++; } was = { w };
    }
  }
  assert.ok(n > 900, `${n}`); assert.ok(close / pairs > 0.8, `${close} of ${pairs}`);
  // its height is what the shrub is scaled by
  const p = shrubGeometry().attributes?.position?.array || shrubGeometry().pos; let top = 0; for (let i = 1; i < p.length; i += 3) top = Math.max(top, p[i]); assert.ok(Math.abs(top - BEDS.TALL) < 0.06, `${top}`);
});

test('not where the land falls away, not on a path; and nothing is said before the ground is there', () => {
  const L = many(EAST, 80); let cut = 0; for (const b of L) {
    const g = planBeds(b, ctx()); if (!g) continue; assert.equal(planBeds(b, ctx({ ground: () => null })), undefined); assert.equal(planBeds(b, ctx({ ground: (x, z) => 100 - Math.max(0, -x, x - 12, -z, z - 8) })), null, 'a bank');
    const path = (x) => x < 5 || x > 7, h = planBeds(b, ctx({ free: path })); for (const q of h ? bushes(h) : []) assert.ok(path(q.x)); if ((h ? h.at.length : 0) < g.at.length) cut++;
    // on a slope each stands on its own ground
    const slope = (x, z) => 100 + x * 0.1, s = planBeds(b, ctx({ ground: slope })); for (const q of s ? bushes(s) : []) assert.ok(Math.abs(q.y - slope(q.x)) < 0.06);
  }
  assert.ok(cut > 10);
});

test('about half of the kinds flower, where something flowers at all', () => {
  setBlooms(bloomsAt(43.6, -72.8)); assert.ok(BLOOM.A.value[3] > 0); let on = 0, n = 0; for (const b of many(EAST, 200)) { const g = planBeds(b, ctx()); for (const q of g ? bushes(g) : []) { n++; if (bloomAt(q.x, q.z) >= 0) on++; } } assert.ok(on / n > BEDS.BLOOM - 0.2 && on / n < BEDS.BLOOM + 0.15, `${on / n}`);
});

test('the earth lies under every bush, faces up, and its edges are in the ground', () => {
  let n = 0; for (const b of many(EAST, 60)) {
    const g = planBeds(b, ctx()); if (!g) continue; const M = mesh(), k = buildBeds(g, b.style, M, piece); assert.equal(M.pos.length, k * 9); n++; let low = 999, top = 0;
    for (let i = 0; i < M.pos.length; i += 9) { const p = M.pos.slice(i, i + 9), ny = (p[5] - p[2]) * (p[6] - p[0]) - (p[3] - p[0]) * (p[8] - p[2]); assert.ok(ny > 0); low = Math.min(low, p[1], p[4], p[7]); top = Math.max(top, p[1], p[4], p[7]); } assert.ok(low < 100 && top > 100.04 && top < 100.15);
    for (const q of bushes(g)) assert.ok(g.runs.some((R) => R.some((m) => Math.hypot(m[0] - q.x, m[1] - q.z) < 0.5)));
  }
  assert.ok(n > 20); assert.ok(Object.keys(BEDS.FRONT).every((k) => PLACES.some((p) => (p.name || p) === k)));
});

test('the garden knows them: planned a few at a time, only for houses that stand, not across the path to the door', async () => {
  const { Gardens } = await import('../src/gardens.js'), { rectOf } = await import('../src/buildings.js'); const L = []; for (let i = 0; i < 9; i++) { const b = built(EAST, (i + 3) * 7919); const dx = (i % 3) * 60, dz = Math.floor(i / 3) * 60; const o = { outer: ring.map(([x, z]) => [x + dx, z + dz]), holes: [], h: 5.7, known: false, colour: null, id: b.id }; buildingMesh(o, 100, mesh(), EAST, null); L.push(o); } assert.ok(rectOf(L[0].outer));
  const up = new Set(L.slice(0, 5)), G = new Gardens({ region: 'east', roads: () => ({ near: () => [], at: () => null }), town: () => 0, ground: () => 100, free: () => true, door: doorOf, up: (b) => up.has(b) }); G.set(L); let n = 0, left = G.planted(60, 60, 200, -1, () => n++); assert.equal(left, true, 'no time for more than one');
  for (let i = 0; i < 6; i++) { n = 0; left = G.planted(60, 60, 200, Infinity, (x, y, z, size, yaw, tone, high) => { assert.ok([x, y, z, size, yaw, tone, high].every(Number.isFinite)); n++; }); } assert.equal(left, true, 'four do not stand yet'); const five = n; assert.ok(five > 5, `${five}`); for (const b of L) up.add(b); n = 0; assert.equal(G.planted(60, 60, 200, Infinity, () => n++), false); assert.ok(n > five);
  n = 0; G.planted(0, 0, 5, Infinity, (x, y, z) => { n++; assert.ok(Math.hypot(x, z) < 5); }); G.set([]); assert.equal(G.planted(60, 60, 200, Infinity, () => assert.fail()), false);
});
