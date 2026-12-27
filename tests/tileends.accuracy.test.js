// The edges of a clay roof (src/house-dress.js, COAT.ENDS in src/facade-paint.js): rows of tile ends along the eaves, a round tile over the
// gable's edge and along the ridge, and the gutter under the first row or none at all.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COAT, ENDS, paintCoats } from '../src/facade-paint.js';
import { SKIN } from '../src/skins.js';
import { PLACES } from '../src/house-style.js';
import { mesh, piece, buildingMesh } from '../src/buildings.js';
import { dress, gutterless, DRESS } from '../src/house-dress.js';

const RIVIERA = PLACES.find((p) => p.name === 'riviera'), ONE = COAT.M / ENDS.ACROSS, ROW = COAT.M / ENDS.ROWS;
const house = (id, place, w = 12, d = 8, h = 6) => { const b = { id, outer: [[0, 0], [w, 0], [w, d], [0, d]], holes: [], h, known: true, colour: null }; buildingMesh(b, 100, mesh(), place); return b; };
const parts = (b) => { const all = [], M = mesh(); dress(b, M, (m, S, P, F, o) => { piece(m, S, P, F, o); all.push({ P, F, o }); }); return all; };
const many = (place, n = 160) => Array.from({ length: n }, (_, i) => house((i + 1) * 7919, place, 8 + (i % 7) * 1.3, 6 + (i % 5) * 1.1));

test('the paint: as many tiles across as the roof has, clay round mortar, each row on the gaps of the one below', () => {
  assert.ok(Math.abs(ONE - SKIN.TILES.EVERY) < 1e-9, 'a tile is as wide as on the roof'); assert.equal(ENDS.ROWS % 2, 0, 'it comes again without a seam');
  const N = 256, px = paintCoats(N), at = (x, y) => { const i = Math.floor(((x / COAT.M) % 1) * N), j = Math.floor(((y / COAT.M) % 1) * N), p = (COAT.ENDS * N * N + j * N + i) * 4; return [px[p] / 255, px[p + 1] / 255]; };
  for (let row = 0; row < ENDS.ROWS; row++) for (let k = 0; k < ENDS.ACROSS; k++) {
    const mid = (k + 0.5 + (row & 1) * 0.5) * ONE, y = row * ROW; assert.ok(at(mid, y + 0.012)[1] > 0.95, 'mortar in the arch'); assert.equal(at(mid, y + ROW - 0.01)[1], 0, 'clay over it'); assert.equal(at(mid + ONE / 2 - 0.004, y + 0.012)[1], 0, 'and at its foot');
    assert.ok(at(mid + ONE / 2 - 0.004, y + ROW - 0.006)[0] < at(mid, y + ROW - 0.01)[0] * 0.75, 'dark where two meet');
  }
});

test('on the Riviera no roof has a board round it: tile ends along every eave, a tile over every gable edge, both as large as life', () => {
  const kinds = { gable: 0, hip: 0 };
  for (const b of many(RIVIERA)) {
    const S = b.style, all = parts(b); if (b.roof === 'flat') continue; kinds[b.roof]++;
    const g = b.wings[0], O = S.eave, eave = b.top - O * S.pitch, HL = g.hl + (b.roof === 'gable' ? O * 0.8 : O), HW = g.hw + O, ends = all.filter((q) => q.o.coat === COAT.ENDS); let run = 0;
    for (const { P, F, o } of ends) { assert.equal(o.colour, S.roofColour); for (let i = 0; i < P.length; i += 3) for (const [a, c] of [[0, 1], [1, 2], [2, 0]]) { const A = P[i + a], C = P[i + c], d = Math.hypot(A[0] - C[0], A[2] - C[2]), u = Math.abs(F[i + a][0] - F[i + c][0]); assert.ok(Math.abs(d - u) < 1e-6, 'as wide as in the paint'); } const L = Math.max(...F.map((f) => f[0])) - Math.min(...F.map((f) => f[0])); run += L; assert.equal(Math.max(...P.map((p) => p[1])).toFixed(6), eave.toFixed(6)); assert.ok(Math.max(...F.map((f) => f[1])) === 2 * ROW, 'two whole rows'); }
    assert.ok(Math.abs(run - (b.roof === 'gable' ? 4 * HL : 4 * HL + 4 * HW)) < 1e-6, `${run} m of eaves`);
    // the gable's edge: one tile wide, as long as the slope
    const slope = HW * Math.hypot(1, S.pitch), edge = all.filter((q) => q.o.coat === COAT.TILES && Math.max(...q.F.map((f) => f[0])) === ONE && Math.abs(Math.max(...q.F.map((f) => f[1])) - slope) < 1e-9); assert.equal(edge.length, b.roof === 'gable' ? 4 : 0);
  }
  assert.ok(kinds.gable > 20 && kinds.hip > 20, JSON.stringify(kinds));
  // (a tall one with a flat roof: three rows, each further out)
  let rows = 0; for (let i = 1; i < 60; i++) { const b = house(i * 7919, RIVIERA, 14, 11, 30), E = parts(b).filter((q) => q.o.coat === COAT.ENDS); assert.equal(b.roof, 'flat'); assert.ok(E.length === 0 || E.length === 4 * DRESS.ROWS.length); rows += E.length > 0; } assert.ok(rows > 25, `${rows}`);
});

test('round tiles along the ridge and the hips: from end to end, over the roof and never more than a hand', () => {
  let n = 0; for (const place of PLACES) for (const b of many(place, 40)) {
    if (!b.wings || b.wings.length > 1) continue; const S = b.style, g = b.wings[0], all = parts(b).filter((q) => q.o.coat === COAT.TILES && Math.max(...q.F.map((f) => f[0])) === ONE / 2); if (S.roof !== COAT.TILES) { assert.equal(all.length, 0); continue; } n++;
    const over = (p) => { const x = p[0] - g.c[0], z = p[2] - g.c[1], a = Math.abs(x * g.u[0] + z * g.u[1]), w = Math.abs(x * g.v[0] + z * g.v[1]), side = b.top + (g.hw - w) * S.pitch; return p[1] - (b.roof === 'gable' ? side : Math.min(side, b.top + (g.hl - a) * S.pitch)); };
    let top = -Infinity, long = 0; for (const { P, F } of all) { for (const p of P) { assert.ok(over(p) > 0.015 && over(p) < 0.13, `${over(p)} m over the roof`); top = Math.max(top, p[1]); } long += Math.max(...F.map((f) => f[1])); }
    assert.ok(Math.abs(top - g.ridge - DRESS.CAP.UP) < 1e-9); const O = S.eave, HL = g.hl + (b.roof === 'gable' ? O * 0.8 : O), HW = g.hw + O, q = Math.max(0, HL - HW), hip = Math.hypot(HL - q, HW, HW * S.pitch); assert.ok(Math.abs(long - (b.roof === 'gable' ? 4 * HL : (q > 0.15 ? 4 * q : 0) + 8 * hip)) < 1e-6, `${long}`);
  } assert.ok(n > 60, `${n}`);
});

test('a gutter hangs under the first row of tile ends; the rest have none, the share as written, and no pipe either', () => {
  let bare = 0, n = 0; for (const b of many(RIVIERA, 600)) {
    if (!b.wings || b.style.hall || b.style.hut) continue; n++; const eave = b.top - b.style.eave * b.style.pitch, g = b.wings[0], reach = g.hw + b.style.eave + DRESS.GUTTER[0], far = parts(b).flatMap((q) => q.P).filter((p) => { const x = p[0] - g.c[0], z = p[2] - g.c[1]; return Math.abs(Math.abs(x * g.v[0] + z * g.v[1]) - reach) < 1e-6; });
    if (gutterless(b)) { bare++; assert.equal(far.length, 0); } else { const top = Math.max(...far.map((p) => p[1])); assert.ok(Math.abs(eave - top - ROW) < 1e-6, `${eave - top}`); }
  } assert.ok(Math.abs(bare / n - DRESS.GENOISE) < 0.07, `${bare} of ${n}`);
});

test('where roofs are of slate or tin nothing changed: boards round them, no tile ends', () => {
  let n = 0; for (const place of PLACES) for (const b of many(place, 30)) { if (b.style.roof === COAT.TILES && b.style.eave <= 0.9) continue; n++; assert.ok(parts(b).every((q) => q.o.coat !== COAT.ENDS)); } assert.ok(n > 100);
});
