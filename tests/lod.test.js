import test from 'node:test';
import assert from 'node:assert/strict';
import { thinRun, atFeet } from '../src/lod.js';

const line = (n, step, f = () => 0) => Array.from({ length: n }, (_, i) => ({ x: 0, z: -i * step, s: i * step, ...f(i) }));

test('a straight trail on even ground keeps a point every ≤ 4.5 m (1.5 m samples → every third)', () => {
  const pts = line(101, 1.5), out = thinRun(pts, (x, z) => 0.1 * z);
  assert.equal(out[0], pts[0]); assert.equal(out[out.length - 1], pts[100]);
  for (let i = 1; i < out.length; i++) assert.ok(out[i].s - out[i - 1].s <= 4.5 + 1e-9, `gap ${out[i].s - out[i - 1].s}`);
  assert.equal(out.length, 35, 'every 3rd sample (4.5 m) plus the last');
});

test('bends keep their points: a 90° switchback at 1.5 m samples loses nothing in the turn', () => {
  const pts = [];
  for (let i = 0; i <= 20; i++) pts.push({ x: 0, z: -i * 1.5 });
  for (let i = 1; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; pts.push({ x: 6 - 6 * Math.cos(a), z: -30 - 6 * Math.sin(a) }); }
  const out = thinRun(pts, () => 0);
  const inTurn = out.filter((p) => p.z < -30 - 1e-9);
  assert.ok(inTurn.length >= 9, `turn points kept: ${inTurn.length}`);
});

test('ground that bends under a straight trail keeps its points (ribbon never sinks into a crest)', () => {
  const pts = line(41, 1.5), bump = (x, z) => 2 * Math.exp(-(((z + 30) / 5) ** 2));
  const out = thinRun(pts, bump);
  // check every skipped sample: its ground is within 5 cm of the chord between kept neighbours
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1], b = out[i];
    for (const q of pts) if (q.z < a.z && q.z > b.z) {
      const t = (a.z - q.z) / (a.z - b.z), chord = bump(0, a.z) + (bump(0, b.z) - bump(0, a.z)) * t;
      assert.ok(Math.abs(bump(0, q.z) - chord) <= 0.05 + 1e-9, `skipped point ${q.z} off by ${Math.abs(bump(0, q.z) - chord)}`);
    }
  }
  assert.ok(out.length < pts.length, 'still thins the flat ends');
});

test('short runs pass through', () => {
  const two = [{ x: 0, z: 0 }, { x: 1, z: 0 }];
  assert.deepEqual(thinRun(two, () => 0), two);
});

import { thinProfile } from '../src/lod.js';
import { featureProfile } from '../src/trails.js';

test('thinProfile: a tabletop keeps its ramps fine and its flat deck coarse, within 1.5 cm everywhere', () => {
  const f = { kind: 'table', h: 1.6, ramp: 4, len: 13.5, halfW: 1.4 };
  const A = f.len / 2 + 0.5, na = Math.ceil((2 * A) / 0.4), a = (i) => -A + (2 * A * i) / na, h = (i) => featureProfile(f, a(i)) || 0;
  const kept = thinProfile(na + 1, a, h);
  assert.equal(kept[0], 0); assert.equal(kept[kept.length - 1], na);
  assert.ok(kept.length < (na + 1) * 0.75, `thinned ${na + 1} → ${kept.length}`);
  for (let q = 1; q < kept.length; q++) {
    const i0 = kept[q - 1], i1 = kept[q];
    assert.ok(a(i1) - a(i0) <= 1.2 + 1e-9, 'max step');
    for (let j = i0 + 1; j < i1; j++) { const lin = h(i0) + (h(i1) - h(i0)) * (a(j) - a(i0)) / (a(i1) - a(i0)); assert.ok(Math.abs(h(j) - lin) <= 0.015 + 1e-12, `off by ${Math.abs(h(j) - lin)} at ${a(j)}`); }
  }
});

test('thinProfile: a straight line collapses to max-step spacing; tiny inputs pass through', () => {
  const kept = thinProfile(31, (i) => i * 0.4, (i) => i * 0.05);
  assert.deepEqual(kept, [0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30]);
  assert.deepEqual(thinProfile(2, (i) => i, () => 0), [0, 1]);
});

test('thinRun side check: ground that bends beside a straight trail (its shoulders) keeps the points', () => {
  const pts = line(41, 1.5), ditch = (x, z) => (x > 1 ? 0.8 * Math.exp(-(((z + 30) / 4) ** 2)) : 0);
  const centreOnly = thinRun(pts, ditch), withSide = thinRun(pts, ditch, { side: 2 });
  assert.equal(centreOnly.length, 15, 'flat under the centre line: thinned to max step');
  assert.ok(withSide.length > centreOnly.length, `shoulder bump kept: ${withSide.length}`);
  // every skipped sample's shoulder ground is within 5 cm of the chord between kept neighbours
  for (let i = 1; i < withSide.length; i++) {
    const a = withSide[i - 1], b = withSide[i];
    for (const q of pts) if (q.z < a.z && q.z > b.z) {
      const t = (a.z - q.z) / (a.z - b.z), chord = ditch(2, a.z) + (ditch(2, b.z) - ditch(2, a.z)) * t;
      assert.ok(Math.abs(ditch(2, q.z) - chord) <= 0.05 + 1e-9, `shoulder off by ${Math.abs(ditch(2, q.z) - chord)} at ${q.z}`);
    }
  }
});

// ---- chunked dressing: near/far feature meshes ----
import { featureGrid, featureCells, coarsePick, chunkRects, rectDist, DRESS } from '../src/lod.js';
import { featureHeight } from '../src/trails.js';

const BERM = { kind: 'berm', h: 1.3, w: 1.3, R: 9, cx: 0, cz: 0, a0: 0.4, x: 9 * Math.cos(0.4), z: 9 * Math.sin(0.4), dx: -Math.sin(0.4), dz: Math.cos(0.4), len: 14, halfW: 3.8 };
const TABLE = { kind: 'table', h: 1.6, ramp: 4, len: 12, halfW: 1.4, x: 5, z: -3, dx: 0.6, dz: -0.8 };
// height of the mesh inside cell (i, j) at fractions (u, v), split the way featureCells splits it (a c b / b c d)
const meshAt = (g, i, j, u, v) => {
  const H = (ii, jj) => g.hs[jj * g.na + ii];
  const a = H(i, j), b = H(i + 1, j), c = H(i, j + 1), d = H(i + 1, j + 1);
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
};
const posAt = (g, i, j, u, v) => {
  const P = (k, ii, jj) => g[k][jj * g.na + ii];
  const lerp = (k) => (u + v <= 1 ? P(k, i, j) + (P(k, i + 1, j) - P(k, i, j)) * u + (P(k, i, j + 1) - P(k, i, j)) * v
    : P(k, i + 1, j + 1) + (P(k, i, j + 1) - P(k, i + 1, j + 1)) * (1 - u) + (P(k, i + 1, j) - P(k, i + 1, j + 1)) * (1 - v));
  return [lerp('xs'), lerp('zs')];
};
const worst = (f, g) => {
  let e = 0;
  for (let j = 0; j < g.nb - 1; j++) for (let i = 0; i < g.na - 1; i++) for (const [u, v] of [[0.5, 0.25], [0.25, 0.5], [0.33, 0.33], [0.7, 0.2], [0.2, 0.7], [0.6, 0.35]]) {
    const [x, z] = posAt(g, i, j, u, v);
    e = Math.max(e, Math.abs(meshAt(g, i, j, u, v) - featureHeight(f, x, z)));
  }
  return e;
};
const tris = (g) => featureCells(g, 0).length / 3;

test('berm mesh follows the arc: full version within 3 cm of the wall, far version within 15 cm (under a pixel at the switch distance), edges meet the ground', () => {
  const near = featureGrid(BERM, false, featureProfile, featureHeight), far = featureGrid(BERM, true, featureProfile, featureHeight);
  assert.ok(worst(BERM, near) < 0.03, `near error ${worst(BERM, near).toFixed(3)} m`);
  assert.ok(worst(BERM, far) < 0.15, `far error ${worst(BERM, far).toFixed(3)} m`);
  for (const g of [near, far]) {
    for (let i = 0; i < g.na; i++) { assert.ok(g.hs[i] < 0.02, 'inner edge at ground'); assert.ok(g.hs[(g.nb - 1) * g.na + i] < 0.02, 'outer edge at ground'); }
    for (let j = 0; j < g.nb; j++) { assert.ok(g.hs[j * g.na] < 0.02, 'entry at ground'); assert.ok(g.hs[j * g.na + g.na - 1] < 0.02, 'exit at ground'); }
  }
  // the top of the wall is in the mesh: some vertex reaches 90% of the berm height
  assert.ok(Math.max(...near.hs) > BERM.h * 0.9, `peak ${Math.max(...near.hs).toFixed(2)}`);
  // cheaper than the old straight box grid (0.4 m columns x 8 rows across len + 1 m)
  const old = Math.ceil((BERM.len + 1) / 0.4) * 8 * 2;
  assert.ok(tris(near) < old * 0.6, `near ${tris(near)} vs old ${old}`);
  assert.ok(tris(far) <= tris(near) * 0.25, `far ${tris(far)} vs near ${tris(near)}`);
});

test('tabletop mesh: full version within 2 cm of the true shape (the lip is exact), far within 15 cm, far has under 40% of the triangles', () => {
  const near = featureGrid(TABLE, false, featureProfile, featureHeight), far = featureGrid(TABLE, true, featureProfile, featureHeight);
  assert.ok(worst(TABLE, near) < 0.02, `near error ${worst(TABLE, near).toFixed(3)} m`);
  assert.ok(worst(TABLE, far) < 0.15, `far error ${worst(TABLE, far).toFixed(3)} m`);
  assert.ok(tris(far) < tris(near) * 0.4, `far ${tris(far)} vs near ${tris(near)}`);
  // the deck is in both: a vertex at full height
  for (const g of [near, far]) assert.ok(Math.max(...g.hs) > TABLE.h - 1e-6);
});

test('a jump from further off: fewer of the same corners, within 12 cm of its shape (18 the biggest), edges and deck kept, all facing up', () => {
  const ROLL = { ...TABLE, kind: 'roller', len: 5, h: 0.6 }, BIG = { ...TABLE, h: 2.4, ramp: 6.6, len: 20, halfW: 1.9 };
  for (const f of [BERM, { ...BERM, h: 0.7 }, TABLE, ROLL, BIG]) {
    const g = featureGrid(f, false, featureProfile, featureHeight), pick = coarsePick(g), { rows, cols } = pick, take = (a) => rows.flatMap((j) => cols.map((i) => a[j * g.na + i]));
    assert.deepEqual([rows[0], rows.at(-1), cols[0], cols.at(-1)], [0, g.nb - 1, 0, g.na - 1]); for (const a of [rows, cols]) for (let i = 1; i < a.length; i++) assert.ok(a[i] > a[i - 1]);
    const sub = { na: cols.length, nb: rows.length, xs: take(g.xs), zs: take(g.zs), hs: take(g.hs) }, T = featureCells(g, 0, [], null, pick);
    assert.ok(worst(f, sub) < (f.h > 2 ? 0.18 : 0.12), `${f.kind}: ${worst(f, sub).toFixed(3)} m`); assert.ok(T.length < featureCells(g, 0).length * 0.42, `${f.kind}: ${T.length / 3} of ${tris(g)}`);
    assert.ok(Math.max(...sub.hs) > Math.max(...g.hs) - 0.081);
    for (let i = 0; i < T.length; i += 3) { const [a, b, c] = T.slice(i, i + 3); assert.ok((g.zs[b] - g.zs[a]) * (g.xs[c] - g.xs[a]) - (g.xs[b] - g.xs[a]) * (g.zs[c] - g.zs[a]) > -1e-9, 'faces up'); }
  }
});

test('every triangle of a jump or a berm faces up, whichever way it lies: only that side is drawn', () => {
  for (const f of [BERM, { ...BERM, a0: 3.5, x: 9 * Math.cos(3.5), z: 9 * Math.sin(3.5) }, TABLE, { ...TABLE, dx: -0.6, dz: 0.8 }]) for (const far of [false, true]) {
    const g = featureGrid(f, far, featureProfile, featureHeight), T = featureCells(g, 0); let flat = 0; assert.ok(T.length > 60);
    for (let i = 0; i < T.length; i += 3) {
      const [a, b, c] = T.slice(i, i + 3), up = (g.zs[b] - g.zs[a]) * (g.xs[c] - g.xs[a]) - (g.xs[b] - g.xs[a]) * (g.zs[c] - g.zs[a]);
      assert.ok(up > -1e-9, `${f.kind} ${far ? 'far' : 'near'}: triangle ${i / 3} faces down`); if (up < 1e-9) flat++;
    }
    assert.ok(flat < T.length / 3 * 0.1, `${flat} of no width`);
  }
});

test('a tile splits into DRESS.chunks² chunks that tile it exactly; rectDist is 0 inside and straight-line outside', () => {
  const b = [-800, 800, -790, 790], cs = chunkRects(b);
  assert.equal(cs.length, DRESS.chunks ** 2);
  const area = cs.reduce((s, c) => s + (c[1] - c[0]) * (c[3] - c[2]), 0);
  assert.ok(Math.abs(area - 1600 * 1580) < 1e-6);
  // every point of the tile is in exactly one chunk (half-open, as dressing uses)
  for (const [x, z] of [[-800, -790], [0, 0], [799, 789], [-1, 3], [400, -395]]) {
    assert.equal(cs.filter((c) => x >= c[0] && x < c[1] && z >= c[2] && z < c[3]).length, 1, `${x},${z}`);
  }
  assert.equal(rectDist([0, 10, 0, 10], 5, 5), 0);
  assert.equal(rectDist([0, 10, 0, 10], 13, 14), 5);
  assert.equal(rectDist([0, 10, 0, 10], -6, 5), 6);
});

// ---- trees: three levels of detail by distance to the tree's chunk ----
import { TREE_LOD, treeGeo, treeGeometries } from '../src/world.js';
test('trees: full within 400 m, light to 1 km, a spire beyond; each step at most half the triangles of the last', () => {
  const G = treeGeometries(), tri = (g) => (g.index || g.attributes.position).count / 3;
  for (const kind of [0, 1]) {
    const [n, m, f] = [10, TREE_LOD.near + 1, TREE_LOD.far + 1].map((d) => treeGeo(G, kind, d));
    assert.ok(n !== m && m !== f, 'three distinct versions');
    assert.ok(tri(m) <= tri(n) / 2 && tri(f) <= tri(m) / 2, `kind ${kind}: ${tri(n)} / ${tri(m)} / ${tri(f)}`);
    // the far one keeps the silhouette: about as tall and as wide as the full tree
    for (const g of [n, f]) g.computeBoundingBox();
    const hn = n.boundingBox.max.y, hf = f.boundingBox.max.y, wn = n.boundingBox.max.x - n.boundingBox.min.x, wf = f.boundingBox.max.x - f.boundingBox.min.x;
    assert.ok(Math.abs(hf / hn - 1) < 0.25, `height ${hf.toFixed(1)} vs ${hn.toFixed(1)}`);
    assert.ok(Math.abs(wf / wn - 1) < 0.35, `width ${wf.toFixed(1)} vs ${wn.toFixed(1)}`);
  }
});

test('a ribbon stays whole up to the foot of a jump, and is gone where its first dirt is up', () => {
  // a jump from 10 to 16 m along: up to 1.2 m over 3 m, down again
  const built = (x, z) => Math.max(0, 1.2 - Math.abs(z - 13) * 0.4), rib = [0.15, 0.32], line = [0, 4.5, 9, 13.5, 18, 22].map((z) => ({ x: 0, z, s: z + 100 })), out = atFeet(line, built, rib);
  const alpha = (h) => 1 - Math.min(1, Math.max(0, (h - rib[0]) / (rib[1] - rib[0]))), drawn = (L, z) => { let i = 1; while (L[i].z < z) i++; const a = L[i - 1], b = L[i], t = (z - a.z) / (b.z - a.z); return alpha(built(0, a.z)) * (1 - t) + alpha(built(0, b.z)) * t; };
  assert.ok(drawn(line, 9.9) < 0.85, 'as it was: see-through before the jump');
  for (let z = 0; z <= 22; z += 0.1) assert.ok(Math.abs(drawn(out, z) - alpha(built(0, z))) < 0.09, `${z.toFixed(1)}: ${drawn(out, z).toFixed(2)} for ${alpha(built(0, z)).toFixed(2)}`);
  assert.equal(out.length, line.length + 4); for (let i = 1; i < out.length; i++) assert.ok(out[i].z > out[i - 1].z + 0.02 && Math.abs(out[i].s - out[i].z - 100) < 1e-9); for (const p of line) assert.ok(out.includes(p), 'its own points stay');
  // a roller that lies wholly between two points is found too; flat ground gets nothing
  assert.equal(atFeet([{ x: 0, z: 0 }, { x: 0, z: 20 }], built, rib).length, 6); assert.deepEqual(atFeet(line, () => 0, rib), line);
});
test('a corner that several triangles of a tree meet at is worked out once, and the triangles are the same', () => {
  for (const [pines, desert] of [[false, false], [true, false], [false, true]]) for (const [k, g] of Object.entries(treeGeometries(pines, desert))) {
    const n = g.attributes.position.count; assert.ok(g.index && g.index.count % 3 === 0 && Math.max(...g.index.array) === n - 1, k); assert.ok(n <= g.index.count * (/Far/.test(k) ? 0.8 : 0.67), `${k}: ${n} corners for ${g.index.count}`);
  }
  assert.ok(treeGeometries(false).coniferHero.attributes.position.count <= 240 && treeGeometries(false).coniferHero.index.count === 630);
});
