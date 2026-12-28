// The forest ring (src/forest.js): planted at the stand density the imagery's canopy shows, kept off trails,
// deterministic and seamless across chunks; and the canopy grid it reads (src/decode.js canopyGrid).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { plantChunk, broadShare, boulderOdds, Forest, FOREST, LONE, CHUNK, DEBRIS, nearFirst } from '../src/forest.js';
import { inView } from '../src/inview.js';
import { SPRUCE } from '../src/foliage.js';
import { STATURE, openness } from '../src/stature.js';
import { canopyGrid } from '../src/decode.js';
import { TrailIndex } from '../src/trails.js';

const world = (canopy, clear = () => true) => ({ canopyAt: canopy, clear, has: () => true, ground: (x, z) => 1000 + 0.1 * x });
const trees = (w, S, n = 6) => { const out = []; for (let cj = -n; cj < n; cj++) for (let ci = -n; ci < n; ci++) { const a = plantChunk(w, ci, cj, S).trees; for (let k = 0; k < a.length; k += 5) out.push([a[k], a[k + 1], a[k + 2], a[k + 3], a[k + 4]]); } return out; };

test('full canopy: one tree per S x S site, the stand density the quality promises', () => {
  for (const [name, q] of Object.entries(FOREST)) {
    const t = trees(world(() => 1), q.S);
    const area = (12 * CHUNK) ** 2 / 10000;                       // ha
    const perHa = t.length / area, want = 10000 / (q.S * q.S);
    assert.ok(Math.abs(perHa - want) / want < 0.03, `${name}: ${perHa.toFixed(0)}/ha vs ${want.toFixed(0)}`);
  }
  assert.ok(10000 / FOREST.high.S ** 2 > 750, 'high quality plants a dense stand (>750 stems/ha)');
});

test('canopy share sets the share of sites planted; open ground stays open', () => {
  const S = 3.5, full = trees(world(() => 1), S).length;
  assert.equal(trees(world(() => 0), S).length, 0);
  // (and in half open woods a few young ones in the empty places)
  const young = (c, share) => { const o = openness(() => c, 0, 0); return share + (1 - share) * STATURE.MORE * 4 * o * (1 - o); };
  for (const c of [0.4, 0.7]) { const r = trees(world(() => c), S).length / full; assert.ok(Math.abs(r - young(c, c)) < 0.03, `canopy ${c}: ${r}`); }
  // thin cover (under 30%) is mostly open ground: half as many again
  const r = trees(world(() => 0.2), S).length / full; assert.ok(Math.abs(r - young(0.2, 0.1)) < 0.02, `canopy 0.2: ${r}`);
});

test('no tree on or beside a trail', () => {
  const trail = { id: 'way/1', kind: 'mtb', width: 1.3, pts: [{ x: -200, z: -150 }, { x: 0, z: 10 }, { x: 180, z: 120 }] };
  const idx = new TrailIndex([trail]);
  const clear = (x, z) => { const n = idx.nearest(x, z, 5); return !(n && n.dist < n.trail.width / 2 + 1.7); };
  const t = trees(world(() => 1, clear), 3.5);
  assert.ok(t.length > 5000);
  for (const [x, , z] of t) { const n = idx.nearest(x, z, 5); assert.ok(!n || n.dist >= 0.65 + 1.7, `tree ${n && n.dist} m from the trail`); }
});

test('deterministic and seamless: the same trees every time, each site in exactly one chunk', () => {
  const w = world((x) => (x > 0 ? 1 : 0.5));
  assert.deepEqual(plantChunk(w, 3, -2, 3.9).trees, plantChunk(w, 3, -2, 3.9).trees);
  const t = trees(w, 3.9, 3), seen = new Set();
  for (const [x, , z] of t) { const k = `${x.toFixed(3)},${z.toFixed(3)}`; assert.ok(!seen.has(k), 'duplicate'); seen.add(k); }
  const a = plantChunk(w, 1, 1, 3.9).trees;
  // a site's jitter can carry its tree up to one spacing past the chunk's far edge, never before its start
  for (let k = 0; k < a.length; k += 5) assert.ok(a[k] >= CHUNK && a[k] < 2 * CHUNK + 3.9 && a[k + 2] >= CHUNK && a[k + 2] < 2 * CHUNK + 3.9);
  // spruces stand on the ground, others a little into it, each its own depth (UNEVEN); young ones are let down into it as far as their lowest branches
  for (let k = 0; k < a.length; k += 5) { const down = 1000 + 0.1 * a[k] - a[k + 1]; if (a[k + 3] >= 0.8) assert.ok(a[k + 4] === 0 ? Math.abs(down) < 1e-3 : down > -1e-3 && down <= STATURE.UNEVEN * a[k + 3] + 1e-3, `${down}`); else assert.ok(down > 1.7 * a[k + 3] && down < 2.95 * a[k + 3], `${down} m down at ${a[k + 3]}`); }
});

test('waits for data: a chunk without canopy or ground is incomplete and plants nothing there', () => {
  const r = plantChunk(world(() => undefined), 0, 0, 3.5);
  assert.equal(r.incomplete, true); assert.equal(r.trees.length, 0);
  const r2 = plantChunk({ ...world(() => 1), has: (x) => x < 16 }, 0, 0, 3.5);
  assert.equal(r2.incomplete, true); assert.ok(r2.trees.length > 0);
});

test('broadleaf share falls with elevation like the tile trees (half in valleys, none above 1450 m)', () => {
  assert.equal(broadShare(200), 0.5); assert.equal(broadShare(1450), 0); assert.equal(broadShare(2500), 0);
  close(broadShare(1000), 0.5); close(broadShare(1225), 0.25);
  function close(a, b) { assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`); }
});

test('Forest: every drawn tree is solid (in its 8 m collision cell), full detail near, light versions far', () => {
  const geo = new THREE.BoxGeometry(1, 1, 1), geos = { conifer: geo, broad: geo, coniferLo: geo, broadLo: geo, log: geo, boulder: geo };
  const root = new THREE.Group();
  const f = new Forest(root, world(() => 1), FOREST.medium, geos, () => new THREE.MeshBasicMaterial());
  f.update(10, -5, 1e9);
  assert.ok(f.count > 1500, `${f.count} trees`);
  let n = 0, near = 0;
  f.meshes.forEach((im, k) => {
    const m = new THREE.Matrix4(), p = new THREE.Vector3();
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m); p.setFromMatrixPosition(m);
      const cell = f.cell(Math.floor(p.x / 8), Math.floor(p.z / 8));
      let found = false; for (let j = 0; cell && j < cell.length; j += 4) if (Math.abs(cell[j] - p.x) < 1e-3 && Math.abs(cell[j + 1] - p.z) < 1e-3) found = true;
      assert.ok(found, `tree at ${p.x},${p.z} not solid`);
      const d = Math.hypot(p.x - 10, p.z + 5), sc = Math.hypot(m.elements[0], m.elements[2]), to = f.near * Math.min(1, 0.3 + sc);   // (small ones lose their detail sooner)
      if (k < 2) { near++; assert.ok(d <= to + 0.01, `full-detail tree ${d} m out`); } else assert.ok(d > to - 0.01);
      n++;
    }
  });
  assert.equal(n, f.count); assert.equal(near, f.nearCount);
  assert.equal(root.children.length, 8, 'four tree draw calls, two for lone trees further out, logs, boulders');
  assert.ok(f.logs > 0 && f.boulders > 0, `${f.logs} logs, ${f.boulders} boulders`);
  // debris colours are sRGB stone and bark, as dark as the trail rocks (they rendered near-white when set as linear)
  const c = new THREE.Color();
  for (const [im, lo, hi] of [[f.debris[1], 0.06, 0.32], [f.debris[0], 0.02, 0.24]]) for (let i = 0; i < im.count; i++) {
    im.getColorAt(i, c); c.r %= 2;   /* (a log's says in twos which bark it wears) */ const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    assert.ok(lum > lo && lum < hi, `linear luminance ${lum.toFixed(3)} in [${lo}, ${hi}]`);
  }
  f.debris[0].getColorAt(0, c); c.r %= 2; assert.ok(c.r > c.g && c.g > c.b, 'bark is brown');
  f.dispose(); assert.equal(root.children.length, 0);
});

test('canopyGrid: share of canopy pixels per cell', () => {
  const W = 512, H = 512, px = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = (y * W + x) * 4, forest = x < W / 2;
    px[k] = forest ? 30 : 170; px[k + 1] = forest ? 62 : 160; px[k + 2] = forest ? 28 : 120; px[k + 3] = 255;
  }
  const g = canopyGrid(px, W, H, 256);
  assert.equal(g.length, 256 * 256);
  assert.equal(g[10 * 256 + 5], 255, 'forest cell'); assert.equal(g[10 * 256 + 200], 0, 'open cell');
  // a cell straddling the edge: 128 cells per half exactly at this size, so the boundary is clean
  assert.equal(g[100 * 256 + 127], 255); assert.equal(g[100 * 256 + 128], 0);
});

// debris: every 8-number record [x, y, z, kind, size, yaw, pitch, length]
const debris = (w, S = 3.5, n = 8) => { const out = []; for (let cj = -n; cj < n; cj++) for (let ci = -n; ci < n; ci++) { const a = plantChunk(w, ci, cj, S).debris; for (let k = 0; k < a.length; k += 8) out.push([...a.slice(k, k + 8)]); } return out; };
const sites = (S = 3.5, n = 8) => (2 * n * CHUNK / S) ** 2;

test('fallen logs: only under canopy, at LOG x cover per site, lying on the ground along their slope', () => {
  const full = debris(world(() => 1)).filter((d) => d[3] === 0), half = debris(world(() => 0.5)).filter((d) => d[3] === 0);
  const thin = debris(world(() => DEBRIS.LOG_MIN_CANOPY - 0.01)).filter((d) => d[3] === 0);
  assert.equal(thin.length, 0, 'no logs in open woodland');
  const per = full.length / sites();
  assert.ok(Math.abs(per - DEBRIS.LOG) < DEBRIS.LOG * 0.15, `full canopy: ${per.toFixed(4)} logs per site`);
  assert.ok(Math.abs(half.length / full.length - 0.5) < 0.1, `half canopy: ${(half.length / full.length).toFixed(2)} of full`);
  for (const [x, y, z, , r, yaw, pitch, L] of full) {
    assert.ok(L >= 3 && L <= 10 && r >= 0.16 && r <= 0.34, `log ${L} m x ${r} m`);
    // ground rises 0.1 per metre in x: the log's pitch follows it along its own direction
    const ux = Math.cos(yaw), want = Math.atan2(0.1 * ux * L, L);
    assert.ok(Math.abs(pitch - want) < 1e-4, `pitch ${pitch} vs ${want}`);
    assert.ok(Math.abs(y - (1000 + 0.1 * x)) < 1e-3, 'centre on the ground');
  }
});

test('boulders: a few everywhere, many on steep ground', () => {
  const flat = debris(world(() => 0)).filter((d) => d[3] === 1);
  const steep = debris({ ...world(() => 0), ground: (x) => 1000 + 0.9 * x }).filter((d) => d[3] === 1);
  const pf = flat.length / sites(), ps = steep.length / sites();
  assert.ok(Math.abs(pf - boulderOdds(0.1)) < 0.004, `gentle slope ${pf.toFixed(4)} per site vs ${boulderOdds(0.1)}`);
  assert.ok(Math.abs(ps - boulderOdds(0.9)) < 0.02, `steep slope ${ps.toFixed(4)} per site vs ${boulderOdds(0.9)}`);
  assert.equal(boulderOdds(DEBRIS.STEEP), DEBRIS.BOULDER); assert.equal(boulderOdds(5), DEBRIS.BOULDER + DEBRIS.BOULDER_STEEP);
  for (const b of steep) assert.ok(b[4] >= 0.35 && b[4] <= 1.75, `boulder radius ${b[4]}`);
});

test('no log or boulder on a trail: a log never crosses the tread anywhere along its length', () => {
  const idx = new TrailIndex([{ id: 'way/1', kind: 'mtb', width: 1.2, pts: [{ x: -200, z: 3 }, { x: 200, z: 3 }] }]);
  const clear = (x, z) => { const n = idx.nearest(x, z, 4); return !n || n.dist > 0.6 + 1.7; };
  const all = debris({ ...world(() => 1, clear), ground: (x) => 1000 + 0.9 * x });
  assert.ok(all.length > 200, `${all.length} pieces`);
  const onTread = (x, z) => { const n = idx.nearest(x, z, 4); return n && n.dist < 0.6 + 0.3; };
  let logs = 0;
  for (const [x, , z, kind, , yaw, , L] of all) {
    if (kind === 1) { assert.ok(clear(x, z), `boulder at ${x.toFixed(1)},${z.toFixed(1)}`); continue; }
    logs++;
    for (let f = -1; f <= 1; f += 0.5 / L) { const px = x + Math.cos(yaw) * L / 2 * f, pz = z - Math.sin(yaw) * L / 2 * f; assert.ok(!onTread(px, pz), `log crosses the trail at ${px.toFixed(1)},${pz.toFixed(1)}`); }
  }
  assert.ok(logs > 50, `${logs} logs checked`);
});

test('trees that stand alone are drawn far out on open ground, each once, and every shadow has its tree', () => {
  const geo = new THREE.BoxGeometry(1, 1, 1), geos = { conifer: geo, broad: geo, coniferHero: geo, broadHero: geo, log: geo, boulder: geo }, build = (c, q, edges = []) => { const f = new Forest(new THREE.Group(), world(c), q, geos, (e) => { edges.push(e); return new THREE.MeshBasicMaterial(); }); f.edges = edges; return f; };
  const at = (im) => { const m = new THREE.Matrix4(), out = []; for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m); out.push([m.elements[12], m.elements[14]]); } return out; };
  const q = FOREST.low, f = build(() => 0.12, q); f.update(0, 0, 1e9); const ring = f.meshes.flatMap(at), lone = f.lone.flatMap(at), key = ([x, z]) => `${x.toFixed(2)},${z.toFixed(2)}`;
  assert.ok(lone.length > 60 && lone.length < q.N * 2, `${lone.length}`); assert.equal(new Set([...ring, ...lone].map(key)).size, ring.length + lone.length, 'none twice');
  // every site's tree out to L, wherever it is
  const want = trees(world(() => 0.12), q.S, 12).filter(([x, , z]) => Math.hypot(x, z) < q.L); const have = new Set([...ring, ...lone].map(key)); for (const [x, , z] of want) assert.ok(have.has(key([x, z])), `missing ${x},${z}`);
  // the ring's lone trees are never among those that shrink at its edge, not even 8 m of riding later; the far ones grow at L
  assert.equal(f.edges[0].value.x, q.R); for (const [x, z] of ring) assert.ok(Math.hypot(x, z) + 8 <= q.R - f.edges[0].value.y + 1e-6); assert.deepEqual([f.edges[1].value.x, f.edges[1].value.y], [q.L, LONE.FADE]); assert.equal(f.edges[1].center, f.edges[0].center);
  let n = 0; f.eachTree(-1e4, 1e4, -1e4, 1e4, (x, y, z) => { n++; assert.ok(have.has(key([x, z]))); }); assert.equal(n, have.size);
  // the woods have none (they are the ring's and the far forest's), and more than there is room for end nearer
  const w = build(() => 1, q); w.update(0, 0, 1e9); assert.equal(w.lone[0].count + w.lone[1].count, 0);
  const full = build(() => 0.12, { ...q, N: 20 }); full.update(0, 0, 1e9); assert.ok(full.edges[1].value.x < q.L && full.edges[1].value.x >= q.R && full.lone.every((im) => im.count <= 20));
  // arriving piece by piece: the same in the end
  const slow = build(() => 0.12, q); for (let k = 0; k < 4000; k++) slow.update(0, 0, 0.02); slow.atL = -1e9; slow.update(0, 0, 1e9); slow.dirtyL = true; slow.atL = -1e9; slow.update(0, 0, 0); assert.deepEqual(slow.lone.flatMap(at).map(key).sort(), lone.map(key).sort());
});

test('only the trees and logs the camera can see are drawn, with room to turn and ride before they are picked again; shadows and trunks stay all round', () => {
  const spots = (im, full) => { const out = [], a = full ? im.full.mat : im.instanceMatrix.array, n = full ? im.full.n : im.count; for (let i = 0; i < n; i++) out.push([a[i * 16 + 12], a[i * 16 + 13], a[i * 16 + 14]]); return out; };
  const cam = (x, z, yaw, o = {}) => { const c = new THREE.PerspectiveCamera(o.fov || 70, o.aspect || 2, 0.1, 3000); c.rotation.set(o.pitch || 0, yaw, o.lean || 0, 'YXZ'); const [, y] = [0, w0.ground(x, z) + 2.2]; c.position.set(x, y, z); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert(); return c; };
  const w0 = world((x, z) => (Math.sin(x / 40) * Math.cos(z / 30) > 0 ? 0.9 : 0.15)), geo = new THREE.BoxGeometry(1, 1, 1), geos = { conifer: geo, broad: geo, coniferHero: geo, broadHero: geo, log: geo, boulder: geo };
  const f = new Forest(new THREE.Group(), w0, FOREST.high, geos, () => new THREE.MeshBasicMaterial()); for (let k = 0; k < 5; k++) f.update(4, 0, 1e9);
  const all = f.layers().map((im) => spots(im, true)), total = all.flat().length; assert.ok(total > 1500, `${total}`); assert.deepEqual(f.layers().map((im) => im.count), all.map((a) => a.length));   // no camera yet: everything
  const drawn = f.drawn.length, solid = f.grid.size, v = new THREE.Vector3();
  for (const o of [{}, { aspect: 0.46, fov: 75 }, { pitch: -0.4 }, { pitch: 0.3, lean: 0.3 }, { aspect: 16 / 9, pitch: -0.25, lean: -0.4 }]) for (const yaw of [0, 1.3, -2.4]) {
    f.look(null); f.look(cam(0, 0, yaw, o)); assert.ok(f.view); const have = f.layers().map((im) => new Set(spots(im).map(String))), share = have.reduce((a, s) => a + s.size, 0) / total; assert.ok(share > 0.08 && share < 0.62, `${(share * 100).toFixed(0)}% drawn`);
    // turned a little and ridden on, nothing on the screen is missing: neither its trunk nor a bough 4 m to a side
    for (const [dx, dz, turn] of [[0, 0, 0], [2, 1.5, 0.13], [-1.5, 2, -0.13]]) { const c = cam(dx, dz, yaw + turn, o), view = f.view, n = f.meshes[0].count; f.look(c); assert.equal(f.view, view); assert.equal(f.meshes[0].count, n);
      all.forEach((spotsOf, k) => { for (const p of spotsOf) if (!have[k].has(String(p))) for (const [ax, az] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]]) for (const up of [0, 5, 14]) { v.set(p[0] + ax, p[1] + up, p[2] + az).project(c); assert.ok(!(v.z < 1 && v.z > -1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1), `missing at ${p}`); } }); }
    f.look(cam(0, 0, yaw + 1.2, o)); assert.ok(f.layers().some((im, k) => spots(im).some((p) => !have[k].has(String(p)))), 'picked again after a turn');
  }
  assert.equal(f.drawn.length, drawn); assert.equal(f.grid.size, solid);
  f.look(cam(0, 0, 0, { pitch: -1.5 })); assert.equal(f.view, null); assert.equal(f.layers().reduce((a, im) => a + im.count, 0), total);   // straight down: all round
  // the whole of each tree goes with it: matrix and colour of the same one
  f.look(cam(0, 0, 0.5)); for (const im of f.layers()) { const by = new Map(spots(im, true).map((p, i) => [String(p), i])); spots(im).forEach((p, i) => { const j = by.get(String(p)); assert.deepEqual([...im.instanceMatrix.array.slice(i * 16, i * 16 + 16), ...im.instanceColor.array.slice(i * 3, i * 3 + 3)], [...im.full.mat.slice(j * 16, j * 16 + 16), ...im.full.col.slice(j * 3, j * 3 + 3)]); }); }
});

test('the game shows the forest its camera', async () => { const { readFile } = await import('node:fs/promises'); assert.ok((await readFile(new URL('../src/main.js', import.meta.url), 'utf8')).includes('world.forest.look(S.camera)')); });

test('some conifers in the woods died standing: about as many as the place has, never by a trail, in the open or among broadleaf trees, and you can hit them', async () => {
  const { SNAG, snagShare, snagGeometry } = await import('../src/snag.js');
  assert.equal(snagShare(39.5, -106), 0.1); assert.equal(snagShare(50.1, -122.9), 0.07); assert.equal(snagShare(47.4, 12.7), SNAG.SHARE);   // Colorado, British Columbia, the Alps
  const kinds = (w) => { const t = trees(w, 3.5, 8).map((a) => a[4]); return [t.filter((k) => k === 4).length, t.length]; }, woods = { ...world(() => 0.95), leafyAt: () => 0 };
  for (const share of [0.035, 0.1]) { const [n, all] = kinds({ ...woods, snags: share }); assert.ok(all > 3000 && Math.abs(n / all - share) < share * 0.35, `${n} of ${all}`); }
  assert.equal(kinds(woods)[0], 0); assert.equal(kinds({ ...woods, leafyAt: () => 1, snags: 0.1 })[0], 0); assert.equal(kinds({ ...woods, canopyAt: () => 0.2, snags: 0.1 })[0], 0);
  // everybody else stands where they stood without them
  const at = (w) => trees(w, 3.5, 8).filter((a) => a[4] !== 4).map(([x, , z]) => `${x},${z}`), whole = new Set(at(woods)); for (const k of at({ ...woods, snags: 0.1 })) assert.ok(whole.has(k));
  const g = snagGeometry(); g.computeBoundingBox(); const b = g.boundingBox; assert.ok(g.index.count / 3 <= 100 && b.min.y <= -0.3 && b.max.y > SNAG.TALL && b.max.y < SPRUCE.TOP && Math.max(b.max.x, -b.min.x, b.max.z, -b.min.z) < 1.6);
  const geo = new THREE.BoxGeometry(1, 1, 1), geos = { conifer: geo, broad: geo, coniferHero: geo, broadHero: geo, log: geo, boulder: geo, snag: g };
  const f = new Forest(new THREE.Group(), { ...woods, snags: 0.1 }, FOREST.medium, geos, () => new THREE.MeshBasicMaterial()); f.update(0, 0, 1e9);
  assert.ok(f.snags.count > 60 && f.snags.count < f.snags.instanceMatrix.count); const m = new THREE.Matrix4();
  for (let i = 0; i < f.snags.count; i++) { f.snags.getMatrixAt(i, m); const [x, y, z] = [m.elements[12], m.elements[13], m.elements[14]]; assert.ok(Math.abs(y - woods.ground(x, z)) < 0.01, 'stands on the ground'); const c = f.cell(Math.floor(x / 8), Math.floor(z / 8)); assert.ok(c.some((v, k) => k % 4 === 0 && Math.abs(v - x) < 1e-3 && Math.abs(c[k + 1] - z) < 1e-3), 'solid'); }
  f.reset(); assert.ok(f.layers().every((im) => im.count === 0)); f.look(null); assert.ok(f.layers().every((im) => im.count === 0), 'a new place starts empty');
});

test('no two conifers quite the same green, a few of them rust red where many die', () => {
  const geo = new THREE.BoxGeometry(1, 1, 1), geos = { conifer: geo, broad: geo, coniferHero: geo, broadHero: geo, log: geo, boulder: geo }, c = new THREE.Color();
  const hues = (o) => { const f = new Forest(new THREE.Group(), { ...world(() => 0.95), ...o }, FOREST.medium, geos, () => new THREE.MeshBasicMaterial()); f.update(0, 0, 1e9); return [0, 2].flatMap((k) => { const out = []; for (let i = 0; i < f.meshes[k].count; i++) { f.meshes[k].getColorAt(i, c); out.push(c.r / c.b); } return out; }); };
  const alive = hues({ leafyAt: () => 0 }), lo = Math.min(...alive), hi = Math.max(...alive); assert.ok(lo > 0.84 && lo < 0.9 && hi > 1.1 && hi < 1.17, `${lo} .. ${hi}`);
  const dying = hues({ leafyAt: () => 0, snags: 0.1 }).filter((v) => v > 3).length / alive.length; assert.ok(dying > 0.015 && dying < 0.045, `${dying}`);
  // leaves know by the blue in their tint that they may turn in the fall (src/foliage.js): it stays above the junipers'
  const f = new Forest(new THREE.Group(), { ...world(() => 0.95), leafyAt: () => 1 }, FOREST.medium, geos, () => new THREE.MeshBasicMaterial()); f.update(0, 0, 1e9); for (let i = 0; i < f.meshes[1].count; i++) { f.meshes[1].getColorAt(i, c); assert.ok(c.b > c.r * 0.79); }
});

test('what stands nearest is drawn first, by the metre, and nothing in view is lost', () => {
  const n = 500, mat = new Float32Array(n * 16), want = []; let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < n; i++) { mat[i * 16 + 12] = 100 + (r() - 0.5) * 700; mat[i * 16 + 14] = -40 + (r() - 0.5) * 700; }
  const d = (i) => Math.hypot(mat[i * 16 + 12] - 100, mat[i * 16 + 14] + 40), view = { fx: 0, fz: -1, tan: 0.5, cos: Math.cos(0.5) }, O = new Uint32Array(n);
  const k = nearFirst(mat, n, 100, -40, null, O); assert.equal(k, n); assert.equal(new Set(O).size, n); for (let i = 1; i < n; i++) assert.ok(Math.min(254, Math.floor(d(O[i]))) >= Math.min(254, Math.floor(d(O[i - 1]))));
  const v = nearFirst(mat, n, 100, -40, view, O); for (let i = 0; i < n; i++) if (inView(mat[i * 16 + 12] - 100, mat[i * 16 + 14] + 40, 10, view)) want.push(i); assert.ok(want.length > 20 && want.length < n); assert.deepEqual([...O.slice(0, v)].sort((a, b) => a - b), want); for (let i = 1; i < v; i++) assert.ok(Math.min(254, Math.floor(d(O[i]))) >= Math.min(254, Math.floor(d(O[i - 1]))));
});
