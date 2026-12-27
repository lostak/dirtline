// Dormers (src/dormer.js): under the big roof's ridge, coming out of its slope, closed all round, every face looking out, with an edge to their roofs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DORMER, dormerOf, buildDormer } from '../src/dormer.js';
import { dress, overWing, shedDormers } from '../src/house-dress.js';
import { dormered } from '../src/house-trim.js';
import { PLACES } from '../src/house-style.js';
import { mesh, piece, buildingMesh } from '../src/buildings.js';
import { COAT } from '../src/facade-paint.js';

const roofs = []; for (let hw = 2.6; hw < 9; hw += 0.4) for (let p = 0.42; p < 0.96; p += 0.06) if (hw * p > 2.3) roofs.push({ hw, p, ridge: 10 });
const L = { wall: { colour: '#ffffff', coat: COAT.PLASTER }, cheek: { colour: '#eeeeee', coat: COAT.BOARDS }, roof: { colour: '#884433', coat: COAT.TILES }, edge: { colour: '#443322', coat: COAT.PLASTER } };
const built = (g, tiles = false) => { const out = []; buildDormer(g, (o, w, y) => [o, y, w], { across: [1, 0, 0], out: [0, 0, 1] }, L, (P, F, l) => out.push({ P, F, l }), tiles); return out; };
const normal = ([A, B, C]) => { const e = B.map((v, i) => v - A[i]), f = C.map((v, i) => v - A[i]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n); return l < 1e-9 ? null : n.map((v) => v / l); };

test('it fits its roof: the foot on the slope, its own ridge under the big one\'s, and where its lines run into the tiles they are on them', () => {
  for (const r of roofs) for (const shed of [false, true]) {
    if (shed && r.p <= 0.5) continue; const g = dormerOf(r, shed), on = (w) => r.ridge - w * r.p; assert.ok(Math.abs(g.y0 - on(g.foot)) < 1e-9 && g.foot >= r.hw * 0.62 - 1e-9 && g.foot <= r.hw * 0.86 + 1e-9); assert.ok(g.top + (shed ? 0 : DORMER.THICK) <= r.ridge - 0.05, `${g.top} under ${r.ridge}`); assert.ok(g.back > 0.1 && g.deep > 0.1 && g.back < g.foot);
    assert.ok(Math.abs(on(shed ? g.back : g.deep) - g.top) < 1e-9, 'its ridge ends on the slope'); if (!shed) assert.ok(Math.abs(on(g.back) - g.y1) < 1e-9, 'and its eaves'); else assert.ok(Math.abs(g.y1 + (g.foot - g.back) * g.slope - g.top) < 1e-9 && g.slope < r.p * 0.4);
    assert.ok(g.y1 - g.y0 >= 0.9 && g.y1 - g.y0 <= DORMER.H + 1e-9, `${g.y1 - g.y0} m high at ${r.hw} ${r.p}`);
  }
});

test('every face looks out: the window to the valley, the cheeks to the sides, tiles up, the undersides down, lead on the slope', () => {
  for (const r of roofs.filter((_, i) => i % 5 === 0)) for (const shed of [false, true]) {
    if (shed && r.p <= 0.5) continue; const g = dormerOf(r, shed), all = built(g, !shed); let sides = 0, up = 0, down = 0; for (const { P, F, l } of all) { assert.equal(P.length, F.length); assert.ok(P.flat().every(Number.isFinite));
      const N = []; for (let i = 0; i < P.length; i += 3) { const n = normal(P.slice(i, i + 3)); if (n) N.push(n); } for (const n of N) assert.ok(n[0] * N[0][0] + n[1] * N[0][1] + n[2] * N[0][2] > 0.95, 'one piece is flat');
      const n = N[0]; if (l === L.roof) { assert.ok(n[1] > 0.5); up++; } else if (l === L.cheek) { const x = P.reduce((s, p) => s + p[0], 0); assert.ok(n[0] * Math.sign(x) > 0.99); sides++; } else if (l.ground !== undefined || l === L.wall) assert.ok(n[2] > 0.99); else if (l === L.edge) { if (n[1] < -0.5) down++; else assert.ok(Math.abs(n[1]) < 0.2 && (n[2] > 0.9 || n[0] * P[0][0] > 0)); }
      else { for (const p of P) { const h = p[1] - (r.ridge - p[2] * r.p); assert.ok(h > 0.005 && h < 0.03, `lead ${h} over the tiles`); } } }
    assert.equal(sides, 2); assert.ok(up >= (shed ? 1 : 2) && down >= 2);
    // nothing of it over the big ridge, nor out past the eaves
    for (const { P } of all) for (const p of P) { assert.ok(p[1] < r.ridge + 0.02, `${p[1]}`); assert.ok(p[2] < r.hw * 0.86 + 0.3); assert.ok(p[1] > r.ridge - p[2] * r.p - 0.16 || Math.abs(p[0]) >= g.d - 1e-9, 'not in under the tiles where one would see it'); }
  }
});

test('its tiles lie in courses along its eaves, as large as life', () => {
  const g = dormerOf({ hw: 5, p: 0.8, ridge: 9 }, false); for (const { P, F, l } of built(g)) if (l === L.roof) for (let i = 0; i < 6; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const A = P[i + a], B = P[i + b]; if (Math.abs(A[1] - B[1]) < 1e-9) assert.equal(F[i + a][1], F[i + b][1], 'level along a course'); if (Math.abs(A[2] - B[2]) < 1e-9 && Math.abs(A[1] - B[1]) > 0.1) assert.ok(Math.abs(Math.hypot(A[0] - B[0], A[1] - B[1]) - Math.abs(F[i + a][1] - F[i + b][1])) < 0.02); }
});

test('on real houses: both sorts where roofs are steep, only the little gables in the Alps, and always the same', () => {
  const seen = {}; for (const place of PLACES) for (let i = 1; i < 260; i++) { const b = { id: i * 7919, outer: [[0, 0], [13, 0], [13, 9.5], [0, 9.5]], holes: [], h: 6, known: true, colour: null }; buildingMesh(b, 0, mesh(), place); if (!dormered(b)) continue; const s = seen[place.name] ||= [0, 0]; s[+shedDormers(b)]++; assert.equal(shedDormers(b), shedDormers({ ...b })); if (i < 60) { const M = mesh(); dress(b, M, piece); assert.ok(M.pos.every(Number.isFinite)); } }
  for (const [k, [gable, shed]] of Object.entries(seen)) { const steep = PLACES.find((p) => p.name === k).pitch[0] > 0.5; if (steep) assert.ok(Math.abs(shed / (gable + shed) - DORMER.SHED.SHARE) < 0.17, `${k} ${gable} ${shed}`); if (k === 'alps') assert.ok(shed <= 1); } assert.ok(Object.keys(seen).length >= 4, JSON.stringify(seen));
});

test('where one wing\'s edge ends over another\'s roof is known, and nowhere else', () => {
  const wing = (c, u, hl, hw) => ({ c, u, v: [-u[1], u[0]], hl, hw }), main = wing([0, 0], [1, 0], 8, 4), side = wing([3, 5], [0, 1], 5, 2.5), b = { wings: [main, side], style: { eave: 0.5 } };
  assert.equal(overWing(b, side, [3, 0, 2]), true, 'the side wing\'s inner end is over the big roof'); assert.equal(overWing(b, side, [3, 0, 10]), false, 'its outer end is not');
  assert.equal(overWing(b, main, [8, 0, 0]), false); assert.equal(overWing(b, main, [3, 0, 4]), true); assert.equal(overWing({ wings: [main], style: b.style }, main, [0, 0, 0]), false, 'never over itself');
});
