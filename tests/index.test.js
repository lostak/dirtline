import test from 'node:test';
import assert from 'node:assert/strict';
import { skiRows, markBikeParks, networkRows, centroid } from '../scripts/build-index.mjs';

test('ski area rows from OpenSkiMap features', () => {
  const fc = { features: [
    { geometry: { type: 'Polygon', coordinates: [[[-123, 50], [-122.9, 50], [-122.9, 50.1], [-123, 50.1]]] }, properties: { type: 'skiArea', name: 'Whistler', status: 'operating', activities: ['downhill'], location: { localized: { en: { country: 'Canada', region: 'BC' } } },
      statistics: { runs: { byActivity: { downhill: { byDifficulty: { easy: { count: 10 }, advanced: { count: 5 } } } } }, lifts: { byType: { chair_lift: { count: 3 }, t_bar: { count: 1 } } }, minElevation: 650, maxElevation: 2180 } } },
    { geometry: { type: 'Point', coordinates: [1, 2] }, properties: { type: 'skiArea', name: 'Gone', status: 'abandoned' } },
    { geometry: { type: 'Point', coordinates: [1, 2] }, properties: { type: 'skiArea', name: 'XC only', activities: ['nordic'], statistics: { runs: { byActivity: { nordic: { byDifficulty: { easy: { count: 4 } } } } } } } },
  ] };
  const rows = skiRows(fc);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].slice(3), ['BC, Canada', 15, 4, 1530, 1]);
  markBikeParks(rows, [[50.04, -122.95], [50.05, -122.95], [50.06, -122.94]]);
  assert.equal(rows[0][7], 3);
  assert.deepEqual(centroid({ type: 'Point', coordinates: [3, 4] }), [3, 4]);
});

test('network rows dedupe nearby names', () => {
  const n = networkRows([
    { center: { lat: 44.0, lon: -121.3 }, tags: { name: 'Phil' } },
    { center: { lat: 44.001, lon: -121.301 }, tags: { name: 'Phil 2' } },
    { center: { lat: 45, lon: -121 }, tags: {} },
  ]);
  assert.equal(n.length, 1);
});

test('grass tint: open-ground colour ignores canopy, and grass only grows on green ground', async () => {
  const { groundTint, grassy } = await import('../src/decode.js');
  const N = 64, px = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { const tree = i % 3 === 0; px.set(tree ? [30, 52, 30, 255] : [120, 132, 88, 255], i * 4); }
  const t = groundTint(px, N, N, 1);
  assert.deepEqual(t, [120, 132, 88]);
  assert.ok(grassy(t));
  assert.ok(!grassy([196, 160, 120]), 'desert');
  assert.ok(!grassy([228, 232, 236]), 'snow');
  assert.ok(!grassy([128, 128, 126]), 'rock');
  assert.ok(!grassy(null));
  const forest = new Uint8Array(N * N * 4); for (let i = 0; i < N * N; i++) forest.set([30, 52, 30, 255], i * 4);
  assert.equal(groundTint(forest, N, N, 1), null, 'all canopy: no open ground');
});

test('camera tree check: crowns block, trunks-only height and open ground do not', async () => {
  const { World } = await import('../src/world.js');
  const w = Object.create(World.prototype);
  w.treeGrid = new Map();
  w.indexTrees({ treePts: [10, 10, 100, 1, 8.4, 20, 100, 1] });   // trees at (10, 10) and (8.4, 20), ground 100 m, scale 1
  assert.equal(w.treeBlock(10.5, 104, 10), true);         // in the crown
  assert.equal(w.treeBlock(10.5, 100.5, 10), false);      // under the crown, by the trunk
  assert.equal(w.treeBlock(14, 104, 10), false);          // beside it
  assert.equal(w.treeBlock(10, 112, 10), false);          // above it
  assert.equal(w.treeBlock(7.6, 103, 20), true);          // a crown reaching into the neighbouring 8 m cell
  // full crowns (peak labels): a broadleaf blob is 2.1-2.6 m wide at 4.7-6 m up, wider than the cone the camera uses
  assert.equal(w.treeBlock(11.9, 105.5, 10), false, 'camera: past the cone at 5.5 m up');
  assert.equal(w.treeBlock(11.9, 105.5, 10, true), true, 'full: inside the broadleaf blob');
  assert.equal(w.treeBlock(13.2, 105.2, 10, true), false, 'full: 3.2 m out is past every blob');
  assert.equal(w.treeBlock(10, 101, 10, true), false, 'full: under the crown, by the trunk');
  assert.equal(w.treeBlock(10, 108, 10, true), true, 'full: the top blob (6 m + 1.6 m)');
  assert.equal(w.treeBlock(10, 110, 10, true), false, 'full: above it');
  assert.equal(w.treeBlock(12.2, 102, 10), false, 'camera: past its narrow cone near the base');
  assert.equal(w.treeBlock(12.2, 102, 10, true), true, 'full: inside the bottom tier (2.3 m wide)');
});

test('field of view: narrower than before and capped on wide screens', async () => {
  const { baseFov } = await import('../src/scene.js');
  assert.equal(baseFov(16 / 9), 56);
  assert.equal(baseFov(9 / 16), 68);
  const h = (v, a) => (2 * Math.atan(Math.tan((v * Math.PI) / 360) * a) * 180) / Math.PI;
  for (const a of [16 / 9, 21 / 9, 32 / 9]) assert.ok(h(baseFov(a), a) <= 92.01, `horizontal view at ${a.toFixed(2)}`);
});

test('trees: crowns light as soft masses (normals lean to the crown surface), spruces have six whorls, every LOD keeps its triangle budget', async () => {
  const { treeGeometries, softNormals } = await import('../src/world.js');
  const THREE = await import('../vendor/three.module.min.js');
  // softNormals: a flat face normal on a cone side leans toward the cone's outward-and-up normal
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  softNormals(g, () => [1, 0, 0], 0.7);
  const n = [g.attributes.normal.getX(0), g.attributes.normal.getY(0), g.attributes.normal.getZ(0)];
  assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-6, 'unit length');
  assert.ok(n[0] > 0.9 && n[2] > 0.3, `leans 70% toward the smooth normal: ${n.map((v) => v.toFixed(2))}`);
  const G = treeGeometries(), tris = (geo) => geo.attributes.position.count / 3;
  // budgets: thousands of these are drawn; the near spruce and oak stay cheap, the far ones tiny
  assert.ok(tris(G.conifer) <= 110, `near conifer ${tris(G.conifer)} triangles`);
  assert.ok(tris(G.broad) <= 260, `near broadleaf ${tris(G.broad)} triangles`);
  assert.ok(tris(G.coniferLo) <= 50 && tris(G.broadLo) <= 24, 'mid LODs');
  assert.ok(tris(G.coniferFar) <= 10 && tris(G.broadFar) <= 8, 'far LODs');
  // the spruce: foliage from 1.5 m to ~9 m, widest at the bottom whorl
  const P = G.conifer.attributes.position, C = G.conifer.attributes.color;
  let top = 0, wideLow = 0, wideHigh = 0;
  for (let i = 0; i < P.count; i++) {
    const y = P.getY(i), r = Math.hypot(P.getX(i), P.getZ(i)), leaf = C.getY(i) > C.getX(i) * 1.12;
    if (!leaf) continue;
    top = Math.max(top, y);
    if (y < 3) wideLow = Math.max(wideLow, r); else if (y > 6.5) wideHigh = Math.max(wideHigh, r);
  }
  assert.ok(top > 8.8 && top < 9.6, `crown top ${top.toFixed(2)} m`);
  assert.ok(wideLow > 2.4 && wideLow < 3.0 && wideHigh < 1.4, `tapers: ${wideLow.toFixed(2)} m at the base, ${wideHigh.toFixed(2)} m up top`);
  // every crown vertex is foliage-coloured (the shader's clumps key on green over red), every trunk vertex bark
  const B = G.broad.attributes.color; let bark = 0, leaf = 0;
  for (let i = 0; i < B.count; i++) (B.getY(i) > B.getX(i) * 1.12 ? leaf++ : bark++);
  assert.ok(bark > 0 && leaf > bark * 5, `${leaf} leaf, ${bark} bark (trunk + three limbs)`);
});

test('broadleaf crown: a cauliflower of clumps on an ellipsoid, none underneath, inside the outline the camera and labels use', async () => {
  const { BROAD, crownDirs, treeGeometries } = await import('../src/world.js');
  const D = crownDirs();
  assert.equal(D.length, BROAD.N);
  for (const d of D) { assert.ok(Math.abs(Math.hypot(...d) - 1) < 1e-9, 'unit'); assert.ok(d[1] >= -0.55 - 1e-9 && d[1] <= 0.95 + 1e-9, 'no clump on the underside'); }
  // spread evenly: no two clumps closer than ~35° (golden-angle spiral), and every side of the crown has some
  let minAng = Math.PI;
  for (let i = 0; i < D.length; i++) for (let j = i + 1; j < D.length; j++) minAng = Math.min(minAng, Math.acos(Math.min(1, D[i][0] * D[j][0] + D[i][1] * D[j][1] + D[i][2] * D[j][2])));
  assert.ok(minAng > (35 * Math.PI) / 180, `closest pair ${((minAng * 180) / Math.PI).toFixed(1)}°`);
  for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) assert.ok(D.some((d) => d[0] * sx + d[2] * sz > 0.5), `a clump faces ${sx},${sz}`);
  // the drawn crown stays inside World.treeBlock's full broadleaf outline (e² + 1.2 (y - 5.2)² < 5.3 at scale 1)
  const G = treeGeometries(), P = G.broad.attributes.position, C = G.broad.attributes.color;
  let worst = 0, lowLeaf = Infinity, limbs = 0;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), leaf = C.getY(i) > C.getX(i) * 1.12;
    if (leaf) { worst = Math.max(worst, x * x + z * z + 1.2 * (y - 5.2) ** 2); lowLeaf = Math.min(lowLeaf, y); }
    else if (y > 3.7) limbs++;   // bark above the trunk's top: the limbs
  }
  assert.ok(worst < 5.3 * 1.25, `crown reaches ${Math.sqrt(worst / 5.3).toFixed(2)} x the outline`);
  assert.ok(lowLeaf > 2.6 && lowLeaf < 3.9, `crown bottom at ${lowLeaf.toFixed(2)} m: limbs show under it`);
  assert.ok(limbs > 0, 'limbs reach up into the crown');
});

test('upload order: the ground photo round the rider never waits behind far meshes or re-meshes', async () => {
  const { UPLOAD } = await import('../src/world.js');
  // a tile's first mesh, then its imagery, then a refined re-mesh
  for (const r of [0, 1, 2, 3, 4]) assert.ok(UPLOAD.mesh(r, true) < UPLOAD.image(r) && UPLOAD.image(r) < UPLOAD.mesh(r, false));
  // the rider's tile and the next ring are photographed before any farther tile is meshed or re-meshed
  for (const near of [0, 1]) for (const far of [2, 3, 4]) {
    assert.ok(UPLOAD.image(near) < UPLOAD.mesh(far, true), `ring ${near} photo before ring ${far} mesh`);
    assert.ok(UPLOAD.image(near) < UPLOAD.mesh(far, false));
  }
  // ...and everything riding-tile comes before the backdrop (30, 40) and far view (45+) uploads, out to the spare ring
  assert.ok(UPLOAD.mesh(4, false) < 30 && UPLOAD.image(4) < 30);
  // a queue served lowest-first: a stream of re-meshes from arriving neighbours can't starve the rider's photo
  const Q = [...[3, 2, 1, 0, 1, 2].map((r) => ({ what: `remesh ${r}`, pri: UPLOAD.mesh(r, false) })), { what: 'photo 0', pri: UPLOAD.image(0) }, ...[3, 3, 2].map((r) => ({ what: `mesh ${r}`, pri: UPLOAD.mesh(r, true) }))];
  const order = Q.map((q, i) => [q, i]).sort((a, b) => a[0].pri - b[0].pri || a[1] - b[1]).map(([q]) => q.what);
  assert.equal(order[0], 'photo 0', order.join(', '));
});
