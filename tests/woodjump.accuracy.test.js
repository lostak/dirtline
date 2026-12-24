// Wooden jumps: which they are, where the planks lie, and that what is drawn is what the tyres ride on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WOOD, TREAD, TreadIndex, FeatureIndex, woodKind, planFeatures, featureHeight, featureProfile } from '../src/trails.js';
import { TestTerrain } from '../src/terrain.js';
import { featureGrid, featureCells } from '../src/lod.js';
import { parts, WOODWORK, KIND, timberMesh } from '../src/bridges.js';
import { LADDER, planked, dropOf, onPlanks, sunkAt, woodJump } from '../src/woodjump.js';
import { kick } from '../src/fx.js';
import { boardRate, boardGain, BOARDS } from '../src/sound.js';

const jump = (wood, o = {}) => ({ kind: 'table', h: 1.5, ramp: 4, len: 12, halfW: 1.4, x: 100, z: -40, dx: 0.6, dz: 0.8, wood, ...o });
const spot = (f, a, b) => [f.x + f.dx * a - f.dz * b, f.z + f.dz * a + f.dx * b];
// a hillside falling away along the jump, a little askew
const hill = (g, askew = 0.05) => (x, z) => 900 - g * ((x - 100) * 0.6 + (z + 40) * 0.8) + askew * (-(x - 100) * 0.8 + (z + 40) * 0.6);
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`);

test('which jumps are wood: the shares asked for, the same for everybody, some trails with none', () => {
  let n = 0, wood = 0, lip = 0, bare = 0; const T = 3000, K = 8;
  for (let t = 0; t < T; t++) { let any = 0; for (let k = 0; k < K; k++) { const w = woodKind('way/' + (4e7 + t * 13), k); n++; if (w) { wood++; any++; } if (w === 2) lip++; } if (!any) bare++; }
  near(wood / n, WOOD.TRAILS * WOOD.SHARE, 0.02, 'share of all'); near(lip / wood, WOOD.LIP, 0.02, 'take-off only'); near(bare / T, 1 - WOOD.TRAILS + WOOD.TRAILS * (1 - WOOD.SHARE) ** K, 0.03, 'trails with none');
  assert.equal(woodKind('way/123', 4), woodKind('way/123', 4));
});

test('being wood moves nothing: the jumps stand where they stood, as high and as long', () => {
  const pts = Array.from({ length: 200 }, (_, i) => ({ x: Math.sin(i / 30) * 40, z: -i * 10 })); let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  let seen = 0;
  for (let i = 0; i < 12; i++) {
    const F = planFeatures([{ id: 'w' + i, kind: 'mtb', gravity: true, diff: 2, len, pts, width: 1.4 }]); assert.ok(F.length > 8); let k = 0;
    for (const f of F) { if (f.kind !== 'table') { assert.ok(!f.wood); continue; } assert.equal(f.wood, woodKind('w' + i, k++)); if (f.wood) seen++;
      for (let a = -f.len / 2; a <= f.len / 2; a += 0.3) for (const b of [0, 0.7, -1.39]) { const [x, z] = spot(f, a, b), d = { ...f, wood: 0 }, more = featureHeight(f, x, z) - featureHeight(d, x, z); near(more, featureHeight(d, x, z) > 0.3 && f.wood && Math.abs(b) < 0.7 ? 0.07 * (1 - (b / 0.7) ** 2) : 0, featureHeight(d, x, z) > 0.3 ? 1e-9 : f.wood ? 0.07 : 0, 'as high, but for the rut'); } }
  }
  assert.ok(seen > 20);
});

test('the soil against the planks: no step anywhere, steepest by them, gone at the same distance', () => {
  const f = jump(1); let last = featureHeight(f, ...spot(f, 0, 1.4));
  near(last, 1.5, 1e-9); let steep = 0, before = Infinity;
  for (let b = 1.42; b < 3.1; b += 0.02) { const h = featureHeight(f, ...spot(f, 0, b)), s = (last - h) / 0.02; assert.ok(s >= -1e-9 && s < 2.2, 'no wall'); assert.ok(s <= before + 1e-9, 'easing off outwards'); before = s; steep = Math.max(steep, s); last = h; }
  assert.ok(last < 1e-9 && steep > 1.6);
});

test('the planks: from end to end, or only on the ramp riders coming down the hill take off from', () => {
  const f = jump(1), foot = 6 - 4 * Math.sqrt(LADDER.FOOT / 1.5);
  assert.equal(planked(jump(0)), null); const [p, q] = planked(f); near(p, -foot, 1e-12); near(q, foot, 1e-12); near(featureProfile(f, p), LADDER.FOOT, 1e-9);
  const L = jump(2); assert.ok(dropOf(L, hill(0.2)) > 0 && dropOf(L, hill(-0.2)) < 0);
  const down = planked(L, dropOf(L, hill(0.2))), up = planked(L, dropOf(L, hill(-0.2)));
  near(down[0], -foot, 1e-12); assert.equal(down[1], -2); assert.equal(up[0], 2); near(up[1], foot, 1e-12);
  // and the tyres know
  const on = (g, k, a, b) => onPlanks(k, ...spot(k, a, b), hill(g));
  assert.ok(on(0.2, f, 0, 0) && on(0.2, f, 4, 1.3) && !on(0.2, f, 0, 1.5) && !on(0.2, f, 5.9, 0) && !on(0.2, jump(0), 0, 0));
  assert.ok(on(0.2, L, -3, 0) && !on(0.2, L, 0, 0) && !on(0.2, L, 3, 0) && on(-0.2, L, 3, 0) && !on(-0.2, L, -3, 0));
});

test('what is drawn is what is ridden: planks within 7 cm of the tyres, right side up, dirt below them', () => {
  for (const far of [false, true]) for (const wood of [1, 2]) for (const g of [0.25, -0.25]) {
    const f = jump(wood), base = hill(g), gr = featureGrid(f, far, featureProfile, featureHeight), cols = gr.as.slice(0, gr.na), m = woodJump(parts(), f, cols, base, featureProfile, far), span = planked(f, dropOf(f, base));
    assert.ok(m.pos.length === m.nrm.length && m.pos.length === m.wood.length && m.pos.length === m.col.length && m.pos.length % 9 === 0 && m.pos.every(Number.isFinite));
    let top = 0, lo = Infinity, hi = -Infinity;
    for (let i = 0; i < m.pos.length; i += 9) {
      const N = m.nrm.slice(i, i + 3); if (m.wood[i + 2] !== KIND.DECK || N[1] < 0.5) continue; top++;
      const c = [0, 1, 2].map((k) => (m.pos[i + k] + m.pos[i + 3 + k] + m.pos[i + 6 + k]) / 3), a = (m.wood[i] + m.wood[i + 3] + m.wood[i + 6]) / 3; lo = Math.min(lo, m.wood[i], m.wood[i + 3], m.wood[i + 6]); hi = Math.max(hi, m.wood[i], m.wood[i + 3], m.wood[i + 6]);
      near((c[0] - f.x) * f.dx + (c[2] - f.z) * f.dz, a, 1e-6, 'metres along, for the boards');
      // wound the way its normal says
      const P = [0, 3, 6].map((k) => m.pos.slice(i + k, i + k + 3)), u = P[1].map((v, k) => v - P[0][k]), v = P[2].map((w, k) => w - P[0][k]); assert.ok(u[2] * v[0] - u[0] * v[2] > 0);
      const ride = base(c[0], c[2]) + featureHeight(f, c[0], c[2]); assert.ok(c[1] - ride > 0 && c[1] - ride < (far ? 0.2 : 0.09), `planks ${c[1] - ride} over the ride`);
    }
    assert.ok(top >= (far ? 2 : 12), 'planked'); near(lo, span[0], 1e-9); near(hi, span[1], 1e-9);
    // the dirt mesh dips under them, and nowhere else
    for (let k = 0; k < gr.hs.length; k++) { const s = sunkAt(span, gr.as[k], gr.ls[k], gr.hs[k]), under = Math.abs(gr.ls[k]) <= 1.001 && gr.as[k] > span[0] && gr.as[k] < span[1]; if (!under && (gr.as[k] < span[0] - 0.02 || gr.as[k] > span[1] + 0.02 || Math.abs(gr.ls[k]) > 1.01)) assert.equal(s, 0); if (under && gr.hs[k] > 0.3) assert.equal(s, LADDER.SUNK); }
  }
  assert.equal(sunkAt(null, 0, 0, 1), 0);
  // dirt nobody can see isn't drawn: only cells wholly under the planks are left out
  const f = jump(1), g = featureGrid(f, false, featureProfile, featureHeight), span = planked(f), hid = (k) => Math.abs(g.ls[k]) < 1.001 && g.as[k] >= span[0] && g.as[k] <= span[1], all = featureCells(g, 0), T = featureCells(g, 0, [], hid), left = new Set();
  for (let i = 0; i < T.length; i += 6) left.add(T.slice(i, i + 6).join()); let gone = 0;
  for (let i = 0; i < all.length; i += 6) if (!left.has(all.slice(i, i + 6).join())) { gone++; assert.ok(all.slice(i, i + 6).every(hid)); }
  assert.ok(gone > 10 && T.length === all.length - gone * 6);
});

test('planks lie straight across the rut under them, and the tyres ride them there', () => {
  const line = { id: 'x', kind: 'mtb', width: 1.4, pts: [{ x: 0, z: 0 }, { x: 0, z: -60 }] }, T = new TestTerrain((x, z) => 300 + 0.15 * z), f = { ...jump(1), x: 0, z: -30, dx: 0, dz: -1, rut: { half: 0.7, deep: TREAD.RUT.mtb } };
  T.tread = new TreadIndex([line]); T.features = new FeatureIndex([f]);
  assert.ok(T.base(0.69, -30) - T.base(0, -30) > 0.06, 'a rut');
  for (let a = -4; a <= 4; a += 0.5) { const H = [-0.65, -0.3, 0, 0.3, 0.65].map((b) => T.height(b, -30 - a)); assert.ok(Math.max(...H) - Math.min(...H) < 0.004, `level across at ${a}`); }
  const m = woodJump(parts(), f, featureGrid(f, false, featureProfile, featureHeight).as.slice(0, 20), (x, z) => T.base(x, z), featureProfile, true);
  for (let i = 0; i < m.pos.length; i += 3) if (m.nrm[i + 1] > 0.5) assert.ok(Math.abs(m.pos[i]) > 1.3);
});

test('its logs and posts: only up close, clear of the way over, posts down into the ground', () => {
  const f = jump(1), base = hill(0.2), cols = (far) => { const g = featureGrid(f, far, featureProfile, featureHeight); return g.as.slice(0, g.na); };
  const N = woodJump(parts(), f, cols(false), base, featureProfile), F = woodJump(parts(), f, cols(true), base, featureProfile, true);
  assert.ok(F.pos.length < N.pos.length / 4); assert.ok(N.pos.length / 9 < 1400, `${N.pos.length / 9} triangles`); assert.ok(F.wood.every((v, i) => i % 3 !== 2 || v === KIND.DECK));
  let deep = 0;
  for (let i = 0; i < N.pos.length; i += 3) if (N.wood[i + 2] === KIND.TIMBER) {
    const [x, y, z] = N.pos.slice(i, i + 3), b = Math.abs((z - f.z) * f.dx - (x - f.x) * f.dz); assert.ok(b > f.halfW - 0.06, 'nothing stands on the planks');
    if (y < base(x, z) - 0.2) deep++;
  }
  assert.ok(deep > 40); const g = timberMesh(N); assert.equal(g.attributes.wood.count, N.pos.length / 3); assert.ok(g.boundingSphere.radius > 5 && g.boundingSphere.radius < 9);
});

test('tyres on planks: no dust, and a knock a board', () => {
  assert.deepEqual(kick({ speed: 12, paved: true }), { rate: 0, thick: 0 });
  near(boardRate(10) * WOODWORK.STEP, 10, 1e-9); assert.equal(boardRate(-1), 0); assert.equal(boardGain(0), 0); assert.equal(boardGain(BOARDS.FULL * 3), BOARDS.LOUD); near(boardGain(BOARDS.FULL / 2), BOARDS.LOUD / 2, 1e-12);
});
