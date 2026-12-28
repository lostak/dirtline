// The big houses at the lifts (src/hotel.js): a skirt of roof, gables over the stacks of balconies, two skins, a balcony before every French window.
import test from 'node:test'; import assert from 'node:assert/strict';
import { buildingMesh, mesh, piece, BUILDING, uphillSkin } from '../src/buildings.js';
import { dress, decks, DRESS } from '../src/house-dress.js';
import { fences } from '../src/railing.js';
import { placeAt, PLACES } from '../src/house-style.js';
import { PLAN, PLANS, bayOf } from '../src/facade-plan.js';
import { HOTEL, balconiesOf, runsOf, skinAt, skirtOf, stacked, stretchesOf } from '../src/hotel.js';
import { onRoof } from '../src/rooftop.js';
import { inRing, ringArea } from '../src/water.js';

const WEST = placeAt(50, -120), SHAPES = { slab: [[0, 0], [60, 0], [60, 18], [0, 18]], ell: [[0, 0], [70, 0], [70, 18], [18, 18], [18, 60], [0, 60]], jog: [[0, 0], [30, 0], [30, 1], [64, 1], [64, 20], [0, 20]] };
const make = (shape, id, h = 18, place = WEST, o = {}, low = null) => { const b = { outer: SHAPES[shape] || shape, holes: [], h, h0: 0, id, known: true, ...o }, M = mesh(); buildingMesh(b, 0, M, place, low); return { b, M }; };
const tris = function* (M) { for (let i = 0; i < M.pos.length; i += 9) { const p = M.pos.slice(i, i + 9), a = [p[3] - p[0], p[4] - p[1], p[5] - p[2]], c = [p[6] - p[0], p[7] - p[1], p[8] - p[2]]; yield { p, n: [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]], coat: M.sty[i / 9 * 12] % 32, col: M.col.slice(i / 9 * 12, i / 9 * 12 + 3).join() }; } };
const ALL = Object.keys(SHAPES).flatMap((s) => Array.from({ length: 24 }, (_, i) => [s, i * 7919 + 13]));

test('which houses are: long ones of two storeys and more; no home, no church, no factory, the same for everybody', () => {
  for (const [s, id] of ALL) { const { b } = make(s, id), again = make(s, id).b; assert.ok(b.hotel); assert.deepEqual(b.hotel, again.hotel); assert.ok(b.style.base && !b.style.balcony && !b.style.garage); }
  assert.ok(!make([[0, 0], [12, 0], [12, 10], [0, 10]], 5, 9).b.hotel, 'a home'); assert.ok(!make('slab', 5, 18, WEST, { church: true }).b.hotel, 'a church'); assert.ok(!make([[0, 0], [150, 0], [150, 100], [0, 100]], 5).b.hotel, 'a factory'); assert.ok(!make('slab', 5, 3).b.hotel, 'one storey');
});

test('the skirt goes all the way round, out over the walls and up to its crest; with it the roof has no hole, and no part of it stands outside its eaves', () => {
  let skirts = 0, gables = 0; for (const [s, id] of ALL) {
    const { b, M } = make(s, id), K = b.hotel.skirt; if (!K) { assert.ok(b.rim > b.top + 0.5, 'a parapet'); continue; } skirts++; gables += b.hotel.gables.length; assert.equal(b.rim, b.top); assert.ok(K.eave < b.top && K.crest > b.top + 0.8 && b.roofY === K.crest);
    // seen from right above: the skirt's slopes and the flat roof cover all of the ring of its eaves, the gables lie over them
    let over = 0; for (const { n, p } of tris(M)) if (n[1] > 1e-6 && Math.max(p[1], p[4], p[7]) <= K.crest + 1e-6 && !(p[1] === b.top && p[4] === b.top && p[7] === b.top)) over += n[1] / 2;
    const band = Math.abs(ringArea(K.out)) - Math.abs(ringArea(K.in)); assert.ok(over > band - 1e-3, `${s} ${id}: ${over.toFixed(1)} of ${band.toFixed(1)}`);
    for (let i = 0; i < M.pos.length; i += 3) assert.ok(inRing(K.out, M.pos[i], M.pos[i + 2]) || K.out.some((q, k) => { const r = K.out[(k + 1) % K.out.length], L = Math.hypot(r[0] - q[0], r[1] - q[1]); return Math.abs((r[0] - q[0]) * (M.pos[i + 2] - q[1]) - (r[1] - q[1]) * (M.pos[i] - q[0])) / L < 0.02; }), 'nothing outside the eaves');
  }
  assert.ok(skirts > 50 && skirts < ALL.length && gables > 60, `${skirts} ${gables}`);
  for (const p of PLACES) { const on = [3, 700, 9001, 12].map((id) => !!make('slab', id, 26, p).b.hotel.skirt); if (HOTEL.FLAT.includes(p.name)) assert.ok(!on.some(Boolean), `flat roofs in the ${p.name}`); }
  const S = make('slab', 13).b.style; assert.equal(skirtOf([[0, 0], [40, 0], [40, 2.5], [0, 2.5]], S, 13, 18, WEST), null, 'none on a house too narrow for it'); assert.ok(!make('slab', 13, 18, WEST, { deck: true }).b.hotel.skirt, 'nor where a taller one stands on it');
});

test('a gable stands over a stack of balconies, in the middle of it, its roof over the house and shut on every side', () => {
  for (const [s, id] of ALL) { const { b, M } = make(s, id), h = b.hotel; for (const g of h.gables) {
    const w = h.runs[g.i], A = b.ring[g.i], B = b.ring[(g.i + 1) % b.ring.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]), c = Math.floor((g.s - L / 2) * w.k + w.n / 2); assert.ok(stacked(h.plan, b.style.seed, w.door, c)); assert.ok(g.s - g.half > -1e-9 && g.s + g.half < L + 1e-9);
    const foot = [g.c[0] + g.v[0] * g.deep, g.c[1] + g.v[1] * g.deep]; assert.ok(inRing(b.outer, ...foot)); assert.ok(g.ridge > b.top + 1.4);
    // its front looks out of the wall, and there is one
    let front = 0; for (const { p, n } of tris(M)) if (Math.max(p[1], p[4], p[7]) > g.ridge - 1e-6 && Math.abs(n[1]) < 1e-6) { const m = [(p[0] + p[3] + p[6]) / 3 - g.c[0], (p[2] + p[5] + p[8]) / 3 - g.c[1]]; if (Math.hypot(...m) < 0.3) { front++; assert.ok(n[0] * g.v[0] + n[2] * g.v[1] < 0); } } assert.equal(front, 1);
  } }
});

test('a wall is covered from end to end by its two skins, and the second one is on its stacks', () => {
  let two = 0; for (const [s, id] of ALL) { const { b, M } = make(s, id), h = b.hotel; b.ring.forEach((A, i) => { const w = h.runs[i]; if (!w) return; const B = b.ring[(i + 1) % b.ring.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]), t = stretchesOf(w, L / 2);
    assert.equal(t[0][0], -L / 2); assert.equal(t[t.length - 1][1], L / 2); t.forEach((q, k) => { assert.ok(q[1] > q[0]); if (k) { assert.equal(q[0], t[k - 1][1]); assert.notEqual(q[2], t[k - 1][2]); } assert.equal(skinAt(h, i, (q[0] + q[1]) / 2, 'own'), q[2] ? h.second : 'own'); }); if (t.length > 1) two++;
    // as much wall as there is, no more
    let a = 0; const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L]; for (const { p, n } of tris(M)) if (Math.abs(n[1]) < 1e-9 && [0, 3, 6].every((q) => Math.abs((p[q] - A[0]) * u[1] - (p[q + 2] - A[1]) * u[0]) < 1e-6 && p[q + 1] <= b.rim + 1e-6)) a += Math.hypot(...n) / 2; assert.ok(Math.abs(a - L * (b.rim + BUILDING.SINK)) < 0.02 * L + 1e-3, `${a} of ${L * (b.rim + BUILDING.SINK)}`); }); assert.notEqual(h.second.coat, b.style.coat); }
  assert.ok(two > 100, String(two));
});

test('a balcony before every French window over the ground and nowhere else, clear of the hill; a tower has them all the way up', () => {
  for (const seed of [4, 5, 90, 201]) for (const plan of HOTEL.PLANS) for (const n of [4, 9, 23]) for (const door of [255, 2]) for (const storeys of [3, 6, 11]) {
    const S = { seed, storeys, floor: 3 }, k = 1 / 3, L = n / k + 0.7, h = { plan, runs: [{ list: runsOf(plan, seed, door, n), n, k, door }] }, D = balconiesOf(h, 0, S, L), at = (c, j) => D.some((q) => q.j === j && c >= q.c0 && c < q.c1);
    for (let j = 0; j < storeys; j++) for (let c = 0; c < n; c++) assert.equal(at(c, j), j > 0 && bayOf(plan, seed, door, c, j) === PLAN.FRENCH, `${plan} ${c} ${j}`); for (const q of D) { assert.ok(q.s0 > 0 && q.s1 < L && q.s1 - q.s0 > 2); assert.equal(q.y, q.j * 3); }
    if (storeys > 9 && n > 20) assert.ok(D.some((q) => q.j > 8), 'up to the top'); for (const q of balconiesOf(h, 0, S, L, [5, 5])) assert.ok(q.y >= 5 + HOTEL.CLEAR); for (const q of balconiesOf(h, 0, S, L, [0, 0], 3)) assert.ok(q.j >= 3);
  }
  assert.ok(HOTEL.PLANS.every((p) => Array.from({ length: PLAN.W }, (_, c) => stacked(p, 0, 255, c)).filter(Boolean).length >= 3), 'each plan has stacks'); assert.ok(PLANS.length <= PLAN.NONE);
});

test('built up close: rails and slabs stand out of the wall by a balcony\'s depth, the roof\'s edge hangs under its tiles, what is on the roof keeps clear of skirt and gables', () => {
  let made = 0, things = 0; for (const [s, id] of ALL) {
    const { b } = make(s, id), M = mesh(), G = fences(); dress(b, M, piece); const before = M.pos.length; for (let i = 0; i < b.ring.length; i++) { const from = M.pos.length, k = decks(b, i, M, piece, G), A = b.ring[i], B = b.ring[(i + 1) % b.ring.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]), o = [-(B[1] - A[1]) / L, (B[0] - A[0]) / L]; made += k;
      for (let q = from; q < M.pos.length; q += 3) { const d = (M.pos[q] - A[0]) * o[0] + (M.pos[q + 2] - A[1]) * o[1]; assert.ok(d > -1e-6 && d < HOTEL.DECK + 1e-6, `${d}`); assert.ok(M.pos[q + 1] > 2 && M.pos[q + 1] < b.top + 0.1); } } assert.ok(M.pos.length >= before); assert.ok(M.pos.every(Number.isFinite) && G.pos.every(Number.isFinite));
    const K = b.hotel.skirt; if (K) { let edge = 0; for (let q = 1; q < before; q += 3) { const x = M.pos[q - 1], z = M.pos[q + 1], y = M.pos[q]; if (Math.abs(y - K.eave + DRESS.THICK) < 1e-6) edge++; if (y > b.top - 2 && !inRing(K.out, x, z) && K.out.every((A, k) => { const B = K.out[(k + 1) % K.out.length], l = Math.hypot(B[0] - A[0], B[1] - A[1]); return Math.abs((B[0] - A[0]) * (z - A[1]) - (B[1] - A[1]) * (x - A[0])) / l > 0.05; })) assert.ok(y > K.eave - 0.2, `${y - K.eave}`); } assert.ok(edge >= b.ring.length * 6, String(edge));
      for (const t of onRoof(b)) { things++; assert.ok(inRing(K.in, t.x, t.z)); for (const g of b.hotel.gables) { const X = t.x - g.c[0], Z = t.z - g.c[1]; assert.ok(Math.abs(X * g.u[0] + Z * g.u[1]) > g.half || X * g.v[0] + Z * g.v[1] > g.deep); } } }
  }
  assert.ok(made > 500 && things > 100, `${made} ${things}`);
});

test('on a slope its bare lower wall wears the skin it is under, and shops keep their floor', () => {
  let seen = 0; for (let id = 1; id < 40; id++) { const { b } = make('slab', id * 911, 18, WEST, {}, [0, 0, 7, 7]), M = mesh(); if (!uphillSkin(b, M)) continue; for (const { coat, p } of tris(M)) if (p[1] > b.style.floor + 0.1) { assert.ok([b.style.coat, b.hotel.second.coat].includes(coat)); if (coat === b.hotel.second.coat) seen++; } } assert.ok(seen > 5, String(seen));
});
test('a crooked or tall house in the mountains has a skirt of roof too, its walls whole and its style its own; a high street in America keeps its fronts', () => {
  const block = [[0, 0], [16, 0], [16, 17], [0, 17]]; let n = 0;
  for (let id = 1; id < 60; id++) {
    const alps = placeAt(46.2, 6.7), { b, M } = make(block, id * 577, 22, alps); if (b.roof !== 'flat') continue; n++; assert.ok(b.hotel && b.hotel.skirt, 'a roof on it'); assert.ok(b.hotel.runs.every((q) => q === null) && !b.hotel.gables.length);
    b.ring.forEach((A, i) => { const B = b.ring[(i + 1) % 4], L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L]; let a = 0; for (const { p, n: q } of tris(M)) if (Math.abs(q[1]) < 1e-9 && [0, 3, 6].every((k) => Math.abs((p[k] - A[0]) * u[1] - (p[k + 2] - A[1]) * u[0]) < 1e-6)) a += Math.hypot(...q) / 2; assert.ok(Math.abs(a - L * (b.top + BUILDING.SINK)) < 1e-3, `${a}`); assert.equal(decks(b, i, mesh(), piece, fences()), 0); });
    const D = mesh(); dress(b, D, piece); assert.ok(D.pos.every(Number.isFinite)); assert.ok(!make(block, id * 577, 22, alps, { church: true }).b.hotel); const shop = { trades: [{ i: 0, s: 0, w: 3, room: 8, kind: 'food', id: 5, name: 'x' }], wall: 0 }; assert.ok(!make(block, id * 577, 22, WEST, shop).b.hotel); assert.ok(make(block, id * 577, 22, alps, shop).b.hotel); assert.ok(!make(block, id * 577, 22, placeAt(44, 8.2)).b.hotel, 'the Riviera');
  } assert.ok(n > 40, String(n));
});
