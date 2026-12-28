// The way into a big hotel (src/portico.js): a gable roof on two pillars before its door, a lobby of glass, no balcony in its way, no post on a road.
import test from 'node:test'; import assert from 'node:assert/strict';
import { buildingMesh, mesh, piece } from '../src/buildings.js';
import { dress, decks, doorSpot } from '../src/house-dress.js';
import { fences } from '../src/railing.js';
import { placeAt } from '../src/house-style.js';
import { PORTICO, inItsWay, porticoOf, ridgeOver, roomFor } from '../src/portico.js';

const WEST = placeAt(50, -120), SHAPES = [[[0, 0], [60, 0], [60, 18], [0, 18]], [[0, 0], [70, 0], [70, 18], [18, 18], [18, 60], [0, 60]], [[0, 0], [30, 0], [30, 1], [64, 1], [64, 20], [0, 20]]];
const make = (outer, id, o = {}) => { const b = { outer, holes: [], h: 18, h0: 0, id, known: true, ...o }; buildingMesh(b, 0, mesh(), WEST, null); return b; }, ALL = SHAPES.flatMap((s) => Array.from({ length: 20 }, (_, i) => make(s, i * 7919 + 13)));
const ways = (b) => { const [A, B] = b.front, L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], o = [-u[1], u[0]]; return { L, A, u, o, s: (x, z) => (x - A[0]) * u[0] + (z - A[1]) * u[1], d: (x, z) => (x - A[0]) * o[0] + (z - A[1]) * o[1] }; };
const land = (h = -0.3) => ({ free: () => true, ground: () => h });

test('where it fits: before the door or a little aside, on its wall, and only a hotel has one', () => {
  assert.equal(roomFor(5, 4.9), null); assert.equal(roomFor(0.6, 40), null, 'a door in the corner'); for (const [s, L] of [[20, 40], [4, 40], [36.5, 40], [3, 5.6]]) { const q = roomFor(s, L); assert.ok(q && Math.abs(q.s - s) <= PORTICO.ASIDE && q.half >= PORTICO.HALF[1] && q.half <= PORTICO.HALF[0]); assert.ok(q.s - q.half - PORTICO.EDGE > -1e-9 && q.s + q.half + PORTICO.EDGE < L + 1e-9); }
  let n = 0; for (const b of ALL) { const q = porticoOf(b, doorSpot(b), land()); if (!q) continue; n++; assert.equal(q.deep, PORTICO.DEEP[0]); assert.deepEqual(q, porticoOf(b, doorSpot(b), land())); } assert.ok(n > 45, `${n} of ${ALL.length}`);
  const home = make([[0, 0], [12, 0], [12, 10], [0, 10]], 5, { h: 9 }); assert.equal(porticoOf(home, doorSpot(home), land()), null); const b = ALL.find((q) => porticoOf(q, doorSpot(q), land())); assert.equal(porticoOf({ ...b, trades: [] }, doorSpot(b), land()), null, 'one with a sign keeps its sign');
});
test('the land has its say: nothing of it on a road, shorter where one goes by, none on a bank', () => {
  let short = 0, none = 0; for (const b of ALL) {
    const at = doorSpot(b); if (!porticoOf(b, at, land())) continue; const { d } = ways(b), road = (m) => ({ ground: () => -0.3, free: (x, z) => d(x, z) < m }), q = porticoOf(b, at, road(4.4)); assert.equal(q.deep, PORTICO.DEEP[1]); short++; assert.equal(porticoOf(b, at, road(3)), null); none++;
    assert.equal(porticoOf(b, at, { free: () => true, ground: (x, z) => -d(x, z) * 0.7 }), null, 'too steep'); assert.equal(porticoOf(b, at, land(at.yd + 1)), null, 'a bank before the door'); assert.ok(porticoOf(b, at, { free: () => true, ground: () => null }), 'land not in yet');
    // steps down to the ground, the last of them no higher over it than a step
    for (const h of [0, 0.1, 0.5, 1.2]) { const p = porticoOf(b, at, land(at.yd - h)), left = h + 0.05 - p.steps * PORTICO.STEP[0]; assert.ok(left <= PORTICO.STEP[0] + 1e-9 && (left > 0 || !p.steps), `${h}: ${p.steps}`); assert.ok(p.foot < at.yd - h, 'pillars reach the ground'); }
  } assert.ok(short > 45 && none > 45);
});
test('built: in front of its wall, no deeper and no wider than it says, a car fits under it, and it turns no balcony into a ledge in the roof', () => {
  let n = 0, gone = 0; for (const b of ALL) {
    const at = doorSpot(b), plain = mesh(), M = mesh(); b.portico = null; dress(b, plain, piece, mesh()); let all = 0, kept = 0; const D0 = mesh(); for (let i = 0; i < b.ring.length; i++) all += decks(b, i, D0, piece, fences());
    b.portico = porticoOf(b, at, land(at.yd - 0.4)); if (!b.portico) continue; n++; dress(b, M, piece, mesh()); const q = b.portico, w = ways(b), top = q.yd + ridgeOver(q.half);
    // what is not in the plain house is its own
    const key = (P, i) => P.slice(i, i + 9).map((v) => v.toFixed(3)).join(), had = new Set(); for (let i = 0; i < plain.pos.length; i += 9) had.add(key(plain.pos, i)); let own = 0, hi = -9, out = 0;
    for (let i = 0; i < M.pos.length; i += 9) { if (had.has(key(M.pos, i))) continue; own++; for (let k = 0; k < 9; k += 3) { const [x, y, z] = M.pos.slice(i + k, i + k + 3), d = w.d(x, z), s = w.s(x, z); assert.ok(Number.isFinite(y)); assert.ok(d > -1e-6 && d < q.deep + PORTICO.EDGE + 1e-6 + (y < q.yd ? 1 : 0), `${d}`); assert.ok(Math.abs(s - q.s) < q.half + PORTICO.EDGE + 1e-6); hi = Math.max(hi, y); out = Math.max(out, d);
      if (d > 1.5 && Math.abs(s - q.s) < q.half - 0.7 && y > q.yd + 0.06) assert.ok(y > q.yd + PORTICO.CLEAR - 0.9, `clear under it: ${y - q.yd}`); } }
    assert.ok(own > 60 && own < 400, `${own} triangles`); assert.ok(Math.abs(hi - top) < 1e-6, `${hi} ${top}`); assert.ok(out > q.deep);
    const D = mesh(); for (let i = 0; i < b.ring.length; i++) { const from = D.pos.length; kept += decks(b, i, D, piece, fences()); if (i === b.face) for (let k = from; k < D.pos.length; k += 3) if (Math.abs(w.s(D.pos[k], D.pos[k + 2]) - q.s) < q.half && w.d(D.pos[k], D.pos[k + 2]) > 0.1) assert.ok(D.pos[k + 1] > top, 'no balcony in its roof'); } gone += D0.pos.length > D.pos.length ? 1 : 0;
  }
  assert.ok(n > 45 && gone > 5, `${n} ${gone}`); assert.equal(inItsWay({ s: 10, half: 3, yd: 0 }, 0, 6, 2.8), false); assert.equal(inItsWay({ s: 10, half: 3, yd: 0 }, 5, 7, 2.8), true); assert.equal(inItsWay({ s: 10, half: 3, yd: 0 }, 5, 7, 5.6), false);
});
