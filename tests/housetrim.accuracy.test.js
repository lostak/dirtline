// Flower boxes, corner boards, roof windows and solar panels (src/house-trim.js): each where a real one is, on every phone the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { TRIM, oddOne, sillsOf, onSlopes, dormered, beam, gables } from '../src/house-trim.js';
import * as THREE from '../vendor/three.module.min.js';
import { buildingMesh, facadeGeometry, mesh, piece } from '../src/buildings.js';
import { dress, chimneyAt, DRESS } from '../src/house-dress.js';
import { PLACES, placeAt, houseStyle } from '../src/house-style.js';
import { COAT, BAY, paintBays } from '../src/facade-paint.js';
import { PLAN, bayOf } from '../src/facade-plan.js';

const ALPS = placeAt(46, 10), EAST = placeAt(44, -72), SOUTH = placeAt(-45, 168), HILLS = placeAt(51, 8);
const box = (id, w = 12, d = 8, h = 5.7) => ({ outer: [[0, 0], [w, 0], [w, d], [0, d]], holes: [], h, known: false, colour: null, id });
const built = (place, id, o = {}, low) => { const b = { ...box(id, o.w, o.d, o.h), ...o }; buildingMesh(b, 100, mesh(), place, low); return b; };
const many = (place, n, o, low) => Array.from({ length: n }, (_, i) => built(place, (i + 1) * 7919, o, low));

test('which window is the odd one: the same worked out in a phone\'s short numbers, and as the shader has it', async () => {
  const f = Math.fround, m = (v) => Math.floor(f(f(v + 0.5) - f(251 * Math.floor(f(f(v + 0.5) / 251))))); let odd = 0, n = 0;
  for (let s = 0; s < 251; s++) for (let i = 0; i < 12; i++) for (let j = 0; j < 7; j++) { const a = m(f(s + i * 37 + j * 101 + 2510)), b = m(f(a * a + i * 11 + j * 5 + 527)), c = f(f(m(f(b * b + a * 29)) + 0.5) / 251); assert.ok(Math.abs(c - oddOne(s, i, j)) < 1e-6, `${[s, i, j]}`); n++; if (c < 0.24) odd++; }
  assert.ok(Math.abs(odd / n - 0.24) < 0.03, `${odd / n}`);
  const src = await readFile(new URL('../src/buildings.js', import.meta.url), 'utf8'); for (const t of ['M251(vWin.z + cell.x * 37.0 + cell.y * 101.0 + 2510.0)', 'M251(h1 * h1 + cell.x * 11.0 + cell.y * 5.0 + 527.0)', 'M251(h2 * h2 + h1 * 29.0)']) assert.ok(src.includes(t), t);
});

test('a box hangs right under the window that is painted there, as wide as it, and never in front of the glass', () => {
  const N = 256, bays = paintBays(N), at = (l, x, y) => { const i = Math.floor((x / BAY.W + 0.5) * N), j = Math.floor(y / BAY.H * N), o = (l * N * N + j * N + i) * 4; return [bays[o + 1], bays[o + 3]]; }; let seen = new Set();
  for (const p of PLACES) for (const b of many(p, 60)) for (const s of sillsOf(b)) {
    const S = b.style, what = bayOf(b.plans[s.i], S.seed, s.i === b.face ? Math.floor(S.seed / 251 * b.bays(s.i).n) : 255, s.c, s.j, S.ground < BAY.GARAGE), kind = s.j === 0 ? S.ground : what ? S.other : S.upper, w = b.bays(s.i), y = (s.y - b.base - s.j * S.floor) / S.floor * BAY.H, half = s.half * w.k * BAY.W; seen.add(kind); assert.ok(what <= PLAN.OTHER, 'no flowers under a stairwell, a balcony door or on bare wall');
    assert.ok(at(kind, 0, y - 0.03)[0] < 128, 'no glass at its top'); const mid = kind === BAY.PAIR ? 0.5 : 0; assert.ok(at(kind, mid, y + 0.32)[0] > 100 || at(kind, mid + 0.1, y + 0.32)[0] > 100, `kind ${kind}: the glass begins just over it`);
    let wide = 0; for (let x = 0; x < 1.45; x += 0.01) if (at(kind, x, y + 0.36)[0] > 100) wide = x; assert.ok(half > wide - 0.12 && half < wide + 0.35, `kind ${kind}: half ${half.toFixed(2)}, glass to ${wide.toFixed(2)}`);
  }
  assert.ok(seen.size >= 5, [...seen].join());
});

test('boxes: on the outside of the wall, clear of the ground, none over the door, in a garage, a shop or behind a balcony', () => {
  let n = 0; for (const b of many(ALPS, 80)) for (const s of sillsOf(b)) {
    n++; assert.ok(Math.min(Math.abs(s.x), Math.abs(s.x - 12), Math.abs(s.z), Math.abs(s.z - 8)) < 1e-6); const x = s.x + s.nx, z = s.z + s.nz; assert.ok(x < 0 || x > 12 || z < 0 || z > 8, 'looks out'); assert.ok(s.half < 1.6 && s.y > b.base && s.y < b.top);
    if (s.i === b.face) { assert.ok(!(s.j === 0 && b.style.garage)); if (b.deck0) assert.ok(s.j < b.deck0 - 1); if (s.j === 0) assert.notEqual(s.c, Math.floor(b.style.seed / 251 * b.bays(s.i).n)); }
  }
  assert.ok(n > 300);
  for (const b of many(ALPS, 40, {}, [103, 103, 100, 100])) for (const s of sillsOf(b)) if (s.z < 0.01) assert.ok(s.y >= 103.49, 'not in the hill behind the house');
  const shop = built(ALPS, 71, { trades: [{ i: 1, kind: 'shop' }], wall: 1 }); assert.ok(!sillsOf(shop).some((s) => s.i === 1 && s.j === 0)); assert.equal(sillsOf(built(ALPS, 5, { w: 6, d: 5, h: 2.5 })).length, 0, 'nor on a shed');
});

test('corner boards at a clapboard house\'s outer corners only', () => {
  const L = [[0, 0], [14, 0], [14, 8], [8, 8], [8, 16], [0, 16]]; let seen = 0;
  for (let i = 1; i < 60; i++) for (const outer of [L, box(1).outer]) {
    const b = { ...box(i * 7919), outer }; buildingMesh(b, 100, mesh(), EAST); if (b.style.coat !== COAT.SIDING) continue; const at = new Set(); const S = b.style; b.style = { ...S, flowers: false, base: null, balcony: false };
    dress(b, {}, (M, s, P, F, o) => { if (o.colour !== (S.frame > 0.5 ? '#dcd8cc' : '#3a2d22')) return; for (const [x, , z] of P) for (const [k, c] of outer.entries()) if (Math.hypot(x - c[0], z - c[1]) < 0.04) at.add(k); }); seen++; assert.deepEqual([...at].sort(), outer === L ? [0, 1, 2, 4, 5] : [0, 1, 2, 3], `${S.frame}`);
  }
  assert.ok(seen > 40);
});

test('dressed stones up the outer corners of masonry houses, long and short by turns, clear of the windows', () => {
  const L = [[0, 0], [14, 0], [14, 8], [8, 8], [8, 16], [0, 16]], Q = TRIM.QUOIN, hewn = [COAT.STONE, COAT.PLASTER, COAT.BRICK]; let seen = 0, none = 0;
  for (const p of PLACES) { let n = 0; for (let i = 0; i < 4000; i++) n += houseStyle(p, i * 4099 + 17, 120, 5.7).quoins ? 1 / 4000 : 0; assert.ok(Math.abs(n - (p.quoins ? p.quoins[0] : 0)) < 0.03, `${p.name} ${n}`); assert.equal(houseStyle(p, 5, 20, 2.5).quoins, null, 'none on a shed'); }
  for (const p of PLACES) for (let i = 1; i < 60; i++) {
    const b = { ...box(i * 7919), outer: L }; buildingMesh(b, 100, mesh(), p, [100, 99.2, 100, 100, 100, 100]); const S = b.style, got = new Map(), tones = p.quoins && [0.92, 1, 1.07].map((k) => '#' + [1, 3, 5].map((j) => Math.round(parseInt(p.quoins[1].slice(j, j + 2), 16) * k).toString(16).padStart(2, '0')).join(''));
    dress(b, {}, (M, s, P, F, o) => { if (!tones || !tones.includes(o.colour) || o.coat !== COAT.PLASTER) return; for (const [x, y, z] of P) { let k = 0; for (let c = 1; c < 6; c++) if (Math.hypot(x - L[c][0], z - L[c][1]) < Math.hypot(x - L[k][0], z - L[k][1])) k = c; let g = got.get(k); if (!g) got.set(k, (g = [])); g.push([x - L[k][0], y, z - L[k][1]]); } });
    const wall = S.base ? S.base[0] : S.coat; if (!S.quoins || !hewn.includes(wall)) { assert.equal(got.size, 0); none++; continue; } seen++;
    assert.deepEqual([...got.keys()].sort(), [0, 1, 2, 4, 5], 'not in the inner corner'); const most = S.ground === BAY.SHOP ? Q.SHOP : Q.LONG;
    for (const [k, V] of got) { const top = S.base ? b.base + S.floor : Math.max(...b.ends[k]), out = Math.max(...V.map(([x, , z]) => Math.max(Math.min(Math.abs(x), Math.abs(z))))); assert.ok(out < Q.OUT + 1e-6, 'they lie on the walls'); assert.ok(V.every(([x, y, z]) => Math.max(Math.abs(x), Math.abs(z)) < most + Q.OUT + 1e-6 && y < top && y > (k === 1 ? 98.8 : 99.4)));
      // every other course is long along the one wall and short along the other, the ones between the other way round
      const rows = new Map(); for (let i = 0; i < V.length; i += 3) { const T = V.slice(i, i + 3), r = Math.floor(Math.min(...T.map((v) => v[1])) / Q.H + 1e-3 - (Math.min(...V.map((v) => v[1])) / Q.H % 1)), g = rows.get(r) || [0, 0]; rows.set(r, [Math.max(g[0], ...T.map((v) => Math.abs(v[0]))), Math.max(g[1], ...T.map((v) => Math.abs(v[2])))]); }
      const R = [...rows].sort((a, c) => a[0] - c[0]).map((r) => r[1]); assert.ok(R.length > 4); R.forEach((r, i) => { assert.ok(Math.abs(r[0] - r[1]) > 0.05, `${r}`); if (i) assert.ok((r[0] > r[1]) !== (R[i - 1][0] > R[i - 1][1]), 'by turns'); }); }
  }
  assert.ok(seen > 60 && none > 200, `${seen} ${none}`);
  // no window comes as near to a corner as the longest stone (a shop's front does, so its are shorter)
  const N = BAY.N, px = paintBays(N); for (let l = 0; l <= BAY.SMALL; l++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (px[(l * N * N + j * N + i) * 4 + 3] > 128) { const x = Math.abs((i + 0.5) / N - 0.5) * BAY.W; assert.ok(0.35 + (BAY.W / 2 - x) * 2.5 / BAY.W > Q.LONG, `${l} ${x}`); }
});

test('panels lie on the sunny slope and windows on the roof: inside its edges, clear of the chimney, never with dormers', () => {
  let panels = 0, lights = 0;
  for (const [place, sun] of [[HILLS, 1], [SOUTH, -1], [ALPS, 1]]) for (const b of many(place, 400)) {
    const L = onSlopes(b), S = b.style; if (dormered(b)) assert.equal(L.length, 0); if (!S.solar && !S.rooflight) assert.equal(L.length, 0); if (!L.length) continue; const g = b.wings[0], k = Math.hypot(1, S.pitch), c = chimneyAt(b);
    for (const q of L) {
      assert.ok(q.w - q.H / 2 / k > 0.2 && q.w + q.H / 2 / k < g.hw, 'between ridge and eaves'); assert.ok(Math.abs(q.a) + q.W / 2 < (b.roof === 'gable' ? g.hl : g.hl - g.hw * 0.5));
      if (q.kind === 'panel') { panels++; assert.ok(g.v[1] * q.sd * sun > 0, 'towards the sun'); } else lights++;
      if (c) { const x = (c.c[0] - g.c[0]) * g.u[0] + (c.c[1] - g.c[1]) * g.u[1]; assert.ok(Math.abs(q.a - x) > q.W / 2 + 0.3, 'not through the chimney'); }
    }
    for (let i = 0; i < L.length; i++) for (let j = 0; j < i; j++) if (L[i].sd === L[j].sd) assert.ok(Math.abs(L[i].a - L[j].a) >= (L[i].W + L[j].W) / 2 - 1e-6 || Math.abs(L[i].w - L[j].w) * k >= (L[i].H + L[j].H) / 2 - 1e-6, 'side by side');
  }
  assert.ok(panels > 300 && lights > 60, `${panels} ${lights}`);
});

test('each country has its share of them; a whole chalet\'s things stay cheap', () => {
  for (const p of PLACES) { const n = { flowers: 0, solar: 0, rooflight: 0 }; for (let i = 0; i < 4000; i++) { const s = houseStyle(p, i * 4099 + 17, 120, 5.7); for (const k in n) n[k] += s[k] / 4000; } for (const k in n) assert.ok(Math.abs(n[k] - (p[k] || 0)) < 0.03, `${p.name} ${k} ${n[k].toFixed(2)}`); }
  let most = 0, all = 0, n = 0; for (const b of many(ALPS, 120)) { const M = mesh(); dress(b, M, piece); most = Math.max(most, M.pos.length / 9); all += M.pos.length / 9; n++; } assert.ok(most < 2100 && all / n < 1090, `${most} at most, ${(all / n).toFixed(0)} triangles a house`);
  assert.ok(TRIM.BOX.CLEAR > 0.3);
});

test('a wall that no wing\'s roof reaches has an edge along its top', () => {
  // a long house with a small bay the wings leave out
  const outer = [[0, 0], [30, 0], [30, 9], [18, 9], [18, 13], [16.6, 13], [16.6, 9], [0, 9]]; let bare = 0;
  for (let i = 1; i < 20; i++) { const b = { ...box(i * 7919), outer }; buildingMesh(b, 100, mesh(), ALPS); if (!b.wings) continue; const S = b.style, out = b.ring.map(([x, z]) => !b.wings.some((g) => { const X = x - g.c[0], Z = z - g.c[1]; return Math.abs(X * g.u[0] + Z * g.u[1]) <= g.hl + S.eave * 0.8 && Math.abs(X * g.v[0] + Z * g.v[1]) <= g.hw + S.eave; })); b.bare.forEach((v, k) => { if (Math.abs(b.ring[k][1] - 13) < 0.01) { assert.equal(v, out[k]); if (v) bare++; } }); }
  assert.ok(bare > 0);
});

test('the smallest things are their own mesh, shown from close by only, and gone with the rest', async () => {
  const { HouseDress, DRESS } = await import('../src/house-dress.js'), { facadeGeometry } = await import('../src/buildings.js'), THREE = await import('../vendor/three.module.min.js');
  const root = new THREE.Group(), H = new HouseDress(root, null, { make: facadeGeometry, piece, mesh }); H.setQuality('high'); const b = many(ALPS, 60).find((q) => q.style.flowers && sillsOf(q).length > 6); H.set([b]);
  const go = (d) => { for (let i = 0; i < 5; i++) H.update(DRESS.CELL / 2 + d, DRESS.CELL / 2, 50); return ['housedress', 'housetrim'].map((n) => { const m = root.children.find((c) => c.name === n); return !!m && m.visible; }); };
  assert.deepEqual(go(20), [true, true]); assert.deepEqual(go(DRESS.NEAR.high + 10), [true, false]); assert.deepEqual(go(30), [true, true]); assert.deepEqual(go(DRESS.R.high * DRESS.KEEP + 20), [false, false]); assert.equal(root.children.length, 0);
});

test('the blossoms have a colour of their own, not the shutters\'', () => {
  const hex = (c) => { const k = new THREE.Color(c); return [k.r, k.g, k.b].map((v) => Math.round(Math.sqrt(Math.max(0.012, Math.min(0.75, v))) * 255)); }, own = TRIM.FLOWERS.map(hex); let seen = 0;
  for (const b of many(ALPS, 40)) { if (!b.style.flowers) continue; const M = mesh(); dress(b, M, piece); const g = facadeGeometry(M), A = g.attributes.acc, S = g.attributes.sty;
    for (let i = 0; i < A.count; i++) { if (S.getX(i) !== COAT.FLOWERS) continue; const c = [0, 1, 2].map((k) => (A.normalized ? Math.round(A.getComponent(i, k) * 255) : A.getComponent(i, k))); assert.ok(own.some((o) => o.every((v, k) => Math.abs(v - c[k]) < 3)), `${c}`); seen++; } }
  assert.ok(seen > 500, `${seen}`);
});

test('a beam is a closed box that faces out, as thick as it should be', () => {
  for (const [A, B, side] of [[[0, 0, 0], [3, 0, 0], [0, 0, 1]], [[1, 2, 3], [1, 4, 5], [1, 0, 0]], [[0, 5, 0], [0, 6, 0], [1, 0, 0]]]) {
    const T = []; beam(A, B, side, 0.1, 0.3, {}, (way, a, b, c, d) => { const n = [0, 1, 2].map((i) => { const e = b.map((v, k) => v - a[k]), f = c.map((v, k) => v - a[k]); return e[(i + 1) % 3] * f[(i + 2) % 3] - e[(i + 2) % 3] * f[(i + 1) % 3]; }); T.push(n.reduce((s, v, k) => s + v * way[k], 0) < 0 ? [b, a, d, c] : [a, b, c, d]); });
    let vol = 0; for (const [a, b, c, d] of T) for (const [p, q, r] of [[a, b, c], [a, c, d]]) vol += (p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0])) / 6;
    const L = Math.hypot(...B.map((v, k) => v - A[k])); assert.equal(T.length, 6); assert.ok(Math.abs(vol - L * 0.2 * 0.3) < 1e-9, `${vol}`);
  }
});

test('what carries a wide roof stays under it and out of the house, and reaches no further than its edge', () => {
  let some = 0, truss = 0; const all = many(ALPS, 160); for (const b of all) {
    const P = []; gables(b, { facing: (way, ...q) => P.push(...q.slice(0, 4)) }, DRESS.THICK); if (b.roof !== 'gable' || b.style.hut) { assert.equal(P.length, 0); continue; } if (P.length) some++;
    const g = b.wings[0], S = b.style, HL = g.hl + S.eave * 0.8; if (P.length > 200) truss++;
    for (const [x, y, z] of P) { const a = Math.abs((x - g.c[0]) * g.u[0] + (z - g.c[1]) * g.u[1]), w = Math.abs((x - g.c[0]) * g.v[0] + (z - g.c[1]) * g.v[1]); assert.ok(a > g.hl - 0.11 && a < HL + 0.001, `${b.id}: ${a - g.hl} out`); assert.ok(y < g.ridge - DRESS.THICK - w * S.pitch + 0.06 && y > b.top - 0.6, `${b.id}: ${y - (g.ridge - DRESS.THICK - w * S.pitch)} over the boards`); }
  }
  assert.ok(some > all.length * 0.7, `${some}`); for (const b of many(EAST, 40)) { const P = []; gables(b, { facing: (way, ...q) => P.push(...q.slice(0, 4)) }, DRESS.THICK); assert.ok(P.length <= (b.style.peak ? 32 : 0), 'narrow eaves need none'); }
});

test('a house whose outline is no box gets the same as the others: a roof as thick, boards, a gutter all round, a pipe, a chimney that starts under its tiles', async () => {
  const { coneOf } = await import('../src/outline.js'), { DRESS, chimneyAt, gutterless } = await import('../src/house-dress.js'), { PLACES } = await import('../src/house-style.js'), { offsetRing } = await import('../src/outline.js');
  const shapes = [[[0, 0], [11, 1.5], [9, 10], [1, 8]], Array.from({ length: 6 }, (_, k) => [6 * Math.cos(k * Math.PI / 3), 6 * Math.sin(k * Math.PI / 3)]), [[0, 0], [9, 0], [12, 5], [7, 10], [0, 9]]]; let n = 0, stacks = 0;
  for (const place of PLACES) for (let i = 1; i < 14; i++) for (const s of shapes) for (const outer of [s, [...s].reverse()]) {
    const b = { id: i * 131, outer, holes: [], known: true, colour: null, h: 6 }, W = mesh(); buildingMesh(b, 100, W, place); if (b.roof !== 'pyramid') continue; n++; const k = coneOf(b), O = b.style.eave;
    // its slopes are those that were built
    for (let q = 0; q < W.pos.length; q += 3) if (W.pos[q + 1] > b.top + 0.3 && !b.church) assert.ok(Math.abs(W.pos[q + 1] - b.roofY) < 1e-6 && Math.hypot(W.pos[q] - k.c[0], W.pos[q + 2] - k.c[1]) < 1e-6, 'one point'); assert.ok(Math.abs(k.at(...k.c) - b.roofY) < 1e-6);
    const M = mesh(); let low = Infinity, edge = 0, gutter = 0; dress(b, M, (m, S, P, F, o) => {
      piece(m, S, P, F, o); const [A, B, C] = P, up = (B[0] - A[0]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[0] - A[0]);
      for (const p of P) { const at = k.ring.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[2]) < 1e-6); if (at < 0) continue; if (Math.abs(p[1] - k.eave) < 1e-6) edge |= 1 << at; if (Math.abs(p[1] - k.eave + DRESS.THICK) < 1e-6) low = Math.min(low, p[1]); }
      const G = offsetRing(k.ring, DRESS.GUTTER[0]); for (const p of P) { const at = G.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[2]) < 1e-6); if (at >= 0) gutter |= 1 << at; } void up;
    });
    const all = (1 << outer.length) - 1; assert.equal(edge, all, 'an edge at every eave'); assert.ok(low < k.eave); assert.equal(gutter, b.style.hut || b.church || gutterless(b) ? 0 : all);
    // nothing but the chimney comes through the slopes
    const c = chimneyAt(b); assert.equal(!!c, !!b.style.chimney); if (c) { stacks++; assert.ok(c.top[1] > b.roofY); let foot = Infinity; for (let q = 0; q < M.pos.length; q += 3) if (Math.hypot(M.pos[q] - c.c[0], M.pos[q + 2] - c.c[1]) < 0.7) foot = Math.min(foot, M.pos[q + 1] - k.at(M.pos[q], M.pos[q + 2])); assert.ok(foot < 0, `its foot ${foot}`); }
    if (!b.church && !b.style.wood) for (let q = 0; q < M.pos.length; q += 3) { const [x, y, z] = [M.pos[q], M.pos[q + 1], M.pos[q + 2]]; if (c && Math.hypot(x - c.c[0], z - c.c[1]) < 0.9 || O <= 0) continue; if (y > b.top - 0.1) assert.ok(y <= k.at(x, z) + (b.style.roof === COAT.TILES ? 0.1 : 0.02), `${x},${y},${z} is over the roof at ${k.at(x, z)}`); }
  }
  assert.ok(n > 60 && stacks > 10, `${n} ${stacks}`);
});

test('the roof over a door: on posts that reach the ground, and where a road goes by the door on brackets, nothing of it on the road', async () => {
  const { PORCH, porchOf, doorSpot } = await import('../src/house-dress.js'); let posts = 0, brackets = 0;
  for (const place of [ALPS, EAST, SOUTH, HILLS]) for (let i = 1; i < 30; i++) for (const road of [false, true]) {
    const b = built(place, i * 7919); if (!b.front || b.trades || b.style.hut) continue; const [A, B] = b.front, L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], o = [-u[1], u[0]], away = (x, z) => (x - A[0]) * o[0] + (z - A[1]) * o[1], ground = (x, z) => 99 - 0.4 * away(x, z);
    b.porch = porchOf(b, { ground, free: (x, z) => !road || away(x, z) < 0.65 }); assert.equal(b.porch.deep, road ? PORCH.TIGHT : PORCH.DEEP); const { s, yd, y } = doorSpot(b), M = mesh(), N = mesh(), T = mesh(), porch = b.porch; dress(b, M, piece, N); b.porch = { deep: porch.deep, foot: 1 }; dress(b, T, piece, mesh());
    // (what reaches down to a ground that lies far lower is the porch's)
    const own = []; for (let q = 0; q < T.pos.length; q += 3) if (T.pos[q + 1] < 2) own.push(q); if (!own.length) continue; assert.equal(T.pos.length, M.pos.length); let out = 0;
    for (const q of own) { const d = away(M.pos[q], M.pos[q + 2]); out = Math.max(out, d); assert.ok(M.pos[q + 1] < ground(M.pos[q], M.pos[q + 2]) + 0.01, 'its foot is in the ground'); }
    if (road) { brackets++; assert.ok(out < PORCH.STEP + 0.01, `${out}`); for (let q = 0; q < M.pos.length; q += 3) { const x = M.pos[q] - A[0], z = M.pos[q + 2] - A[1], a = x * u[0] + z * u[1]; if (Math.abs(a - s) < PORCH.HALF && M.pos[q + 1] < y - 0.05 && M.pos[q + 1] > yd - 0.5) assert.ok(away(M.pos[q], M.pos[q + 2]) < PORCH.TIGHT, 'clear of the road'); } } else { posts++; assert.ok(out > 1); }
  }
  assert.ok(posts > 20 && brackets > 20, `${posts} ${brackets}`);
});
