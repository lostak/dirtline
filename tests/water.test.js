// Water (src/water.js): OSM lakes/rivers/creeks from vector tiles, clipped to their tile, lakes flat at their
// level, rivers draped, triangulation that covers exactly the water.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ringArea, clipRing, clipLine, waterFromTile, lakeLevel, triangulate, inPoly, tilesAround, WATER, WaterIndex } from '../src/water.js';
import { makeFrame, lonToPx, latToPx } from '../src/geo.js';

const triArea = (t) => { let a = 0; for (let k = 0; k < t.length; k += 6) a += Math.abs((t[k + 2] - t[k]) * (t[k + 5] - t[k + 1]) - (t[k + 4] - t[k]) * (t[k + 3] - t[k + 1])) / 2; return a; };
const sq = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];   // clockwise in y-down

test('ring winding: MVT outer rings are positive (clockwise, y down), holes negative', () => {
  assert.equal(ringArea(sq(0, 0, 10, 10).slice(0, -1)), 100);
  assert.equal(ringArea([...sq(0, 0, 10, 10)].reverse().slice(0, -1)), -100);
});

test('clipRing keeps only the part inside the tile; clipLine keeps the runs inside', () => {
  const c = clipRing(sq(-50, -50, 100, 100), 4096);
  assert.equal(Math.abs(ringArea(c)), 100 * 100);
  assert.ok(c.every(([x, y]) => x >= 0 && y >= 0 && x <= 4096 && y <= 4096));
  assert.equal(clipRing(sq(5000, 5000, 6000, 6000), 4096).length, 0, 'outside: nothing');
  // a line in, out and back in: two runs, ends on the border
  const runs = clipLine([[-100, 100], [200, 100], [200, -50], [300, -50], [300, 200]], 4096);
  assert.equal(runs.length, 2);
  assert.deepEqual(runs[0][0], [0, 100]); assert.deepEqual(runs[0][runs[0].length - 1], [200, 0]);
  assert.deepEqual(runs[1][0], [300, 0]); assert.deepEqual(runs[1][1], [300, 200]);
});

test('waterFromTile: lakes with islands, rivers draped, creeks with widths; culverts and pipes skipped', () => {
  const lat = 50.1, lon = -122.95, z = 14, frame = makeFrame(lat, lon);
  const tx = Math.floor(lonToPx(lon, z) / 256), ty = Math.floor(latToPx(lat, z) / 256);
  const layers = {
    water: { extent: 4096, features: [
      { type: 3, tags: { class: 'lake' }, geom: [sq(1000, 1000, 2000, 2000), [...sq(1400, 1400, 1600, 1600)].reverse()] },
      { type: 3, tags: { class: 'river' }, geom: [sq(-80, 3000, 600, 3100)] },
    ] },
    waterway: { extent: 4096, features: [
      { type: 2, tags: { class: 'stream' }, geom: [[[100, 100], [900, 400]]] },
      { type: 2, tags: { class: 'stream', brunnel: 'tunnel' }, geom: [[[100, 900], [900, 900]]] },
      { type: 2, tags: { class: 'river' }, geom: [[[4000, 10], [4200, 10]]] },
    ] },
  };
  const w = waterFromTile(layers, z, tx, ty, frame);
  assert.equal(w.polys.length, 2);
  const [lake, river] = w.polys;
  assert.equal(lake.flat, true); assert.equal(lake.holes.length, 1, 'island kept as a hole');
  assert.equal(river.flat, false, 'rivers follow their valley');
  // a z14 tile is ~1563 m x 1563 m at 50.1 N (x) / the same scaled by mercator: the 1000-unit lake is ~1/4.1 of it
  const tileM = 40075016.7 * Math.cos(lat * Math.PI / 180) / 2 ** z, side = tileM * 1000 / 4096;
  const a = Math.abs(ringArea(lake.outer)) - Math.abs(ringArea(lake.holes[0]));
  assert.ok(Math.abs(a / (side * side * (1 - 0.04)) - 1) < 0.03, `lake area ${a.toFixed(0)} m² vs ${(side * side * 0.96).toFixed(0)}`);
  assert.ok(Math.abs(ringArea(river.outer)) < tileM * 680 / 4096 * tileM * 100 / 4096 * 1.03, 'river clipped at the tile edge');
  assert.equal(w.lines.length, 2, 'tunnel skipped');
  assert.equal(w.lines[0].w, WATER.WIDTH.stream); assert.equal(w.lines[1].w, WATER.WIDTH.river);
  const L0 = w.lines[1].pts, len = Math.hypot(L0[1][0] - L0[0][0], L0[1][1] - L0[0][1]);
  assert.ok(Math.abs(len - tileM * 96 / 4096) < 0.5, `river line clipped to 96 units: ${len.toFixed(1)} m`);
});

test('lake level: the low quarter of the ground inside the shore (the DEM is flat over water, banks rise)', () => {
  const p = { outer: [[0, 0], [100, 0], [100, 100], [0, 100]], holes: [] };
  // flat water at 500 m with the bank rising over the last 15 m toward each edge
  const g = (x, z) => 500 + Math.max(0, 15 - Math.min(x, z, 100 - x, 100 - z)) * 0.8;
  assert.equal(lakeLevel(p, g), 500);
  assert.equal(lakeLevel(p, () => null), null, 'ground not in yet');
  // a thin pond (narrower than a sample step) falls back to its shore
  assert.equal(lakeLevel({ outer: [[0, 0], [3, 0], [3, 3], [0, 3]], holes: [] }, () => 812), 812);
});

test('triangulate covers exactly the water (hole excluded), and splits for draping', () => {
  const p = { outer: [[0, 0], [60, 0], [60, 40], [0, 40]], holes: [[[20, 10], [20, 30], [40, 30], [40, 10]]] };
  const t = triangulate(p);
  assert.ok(Math.abs(triArea(t) - (2400 - 400)) < 1e-6, `area ${triArea(t)}`);
  for (let k = 0; k < t.length; k += 6) {
    const cx = (t[k] + t[k + 2] + t[k + 4]) / 3, cz = (t[k + 1] + t[k + 3] + t[k + 5]) / 3;
    assert.ok(inPoly(p, cx, cz), `triangle centre ${cx},${cz} is on water`);
  }
  const d = triangulate(p, WATER.STEP);
  assert.ok(Math.abs(triArea(d) - 2000) < 1e-6);
  for (let k = 0; k < d.length; k += 6) for (const [i, j] of [[0, 2], [2, 4], [4, 0]]) assert.ok(Math.hypot(d[k + j] - d[k + i], d[k + j + 1] - d[k + i + 1]) <= WATER.STEP + 1e-9);
});

test('tilesAround: the z14 tiles within a radius', () => {
  const t = tilesAround(50.1, -122.95, 2000);
  assert.ok(t.length >= 9 && t.length <= 16, `${t.length} tiles`);
  assert.ok(t.every((q) => q.z === 14));
});

test('Water.build: lakes at their level, rivers and creeks on the ground, waits for ground still loading', async () => {
  const THREE = await import('../vendor/three.module.min.js');
  const { Water } = await import('../src/water.js');
  const root = new THREE.Group(), w = new Water(root);
  const lake = { cls: 'lake', flat: true, outer: [[0, 0], [100, 0], [100, 100], [0, 100]], holes: [] };
  const river = { cls: 'river', flat: false, outer: [[200, 0], [210, 0], [210, 80], [200, 80]], holes: [] };
  w.set({ polys: [lake, river], lines: [{ cls: 'stream', w: 2.2, pts: [[300, 0], [300, 50]] }] });
  const ground = (x, z) => (x < 150 ? 500 + Math.max(0, 15 - Math.min(x, z, 100 - x, 100 - z)) : 600 - z * 0.1);
  // the river's ground isn't in yet: the lake shows, the rest waits
  w.build((x, z) => (x < 150 ? ground(x, z) : null));
  assert.equal(w.bodies, 1); assert.equal(w.pending, 0); w.follow(250, 25, (x, z) => (x < 150 ? ground(x, z) : null), 1); assert.equal(root.children.length, 1); assert.equal(w.creeks.at.waits, 1);
  assert.equal(w.follow(250, 25, ground, 1), false, 'not asked again before more ground came in'); assert.equal(w.follow(250, 25, ground, 2), true); w.follow(250, 25, ground, 2);
  assert.equal(w.creeks.at.waits, 0); assert.deepEqual(root.children.map((m) => m.name).sort(), ['creeks', 'water', 'water']);
  let lakeN = 0, riverN = 0; const water = root.children.filter((m) => m.name === 'water');
  for (const m of water) { const P = m.geometry.attributes.position; for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    if (x <= 100) { lakeN++; assert.ok(Math.abs(y - (500 + WATER.LIFT)) < 1e-4, `lake at ${y}`); }
    else { riverN++; assert.ok(x <= 210 && Math.abs(y - (600 - z * 0.1 + WATER.EDGE[0][2])) < 1e-3, `river at ${y} (z ${z})`); }
  } }
  assert.ok(lakeN >= 6 && riverN >= 6, `${lakeN} ${riverN}`);
  // every triangle faces the sky (three.js draws front faces only: a face-down lake was invisible from above)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const { geometry: { attributes: { position: P } } } of water) for (let i = 0; i < P.count; i += 3) {
    a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1); c.fromBufferAttribute(P, i + 2);
    const n = b.sub(a).cross(c.sub(a)); assert.ok(n.y > 0, `triangle ${i / 3} faces down`);
  }
  const ray = new THREE.Raycaster(new THREE.Vector3(50, 900, 50), new THREE.Vector3(0, -1, 0));
  const hit = ray.intersectObject(root.children[0])[0];
  assert.ok(hit && Math.abs(hit.point.y - (500 + WATER.LIFT)) < 1e-3, 'a ray from the sky lands on the lake');
  w.dispose(); assert.equal(root.children.length, 0);
});

test('WaterIndex.wet matches point-in-polygon everywhere (islands dry)', () => {
  const polys = [
    { outer: [[0, 0], [300, 0], [300, 200], [0, 200]], holes: [[[100, 50], [100, 150], [200, 150], [200, 50]]] },
    { outer: [[400, -50], [470, 10], [430, 120]], holes: [] },
  ];
  const idx = new WaterIndex(polys);
  let n = 0, wetN = 0;
  for (let x = -40; x <= 520; x += 3.7) for (let z = -80; z <= 260; z += 4.3) {
    const want = polys.some((p) => inPoly(p, x, z)); assert.equal(idx.wet(x, z), want, `at ${x},${z}`); n++; if (want) wetN++;
  }
  assert.ok(n > 10000 && wetN > 2000);
  assert.equal(idx.wet(150, 100), false, 'island'); assert.equal(idx.wet(50, 100), true, 'lake');
});

test('mirrored hills: sunlit brighter than shaded, near ones dark, far ones fade into the haze; the shader traces them', async () => {
  const { hillMirror, waterMaterial, RUFFLE } = await import('../src/water.js');
  const day = [0.66, 0.74, 0.82], dusk = [0.9, 0.55, 0.35], lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const near = hillMirror(500, 1, day), shade = hillMirror(500, 0, day), far = hillMirror(40000, 1, day);
  assert.ok(lum(near) > lum(shade) * 1.6, 'sun on the hill');
  assert.ok(lum(near) < lum(day) * 0.55, 'a near hill reads darker than the sky beside it');
  assert.ok(Math.abs(lum(far) - lum(day)) < 0.02, 'a hill 40 km off is nearly the haze');
  assert.ok(lum(hillMirror(3000, 1, day)) > lum(near) && lum(hillMirror(3000, 1, day)) < lum(far), 'monotonic with distance');
  // the colour follows the light preset: a dusk sky gives warm hills
  const d = hillMirror(1500, 1, dusk); assert.ok(d[0] > d[2], 'dusk-warm');
  // the shader: guarded by the height fields' define, the same constants as the twin, sky fallback kept
  const m = waterMaterial({ value: 0 }), sh = { uniforms: {}, vertexShader: '#include <common>\n#include <worldpos_vertex>', fragmentShader: '#include <common>\n#include <normal_fragment_maps>\n#include <opaque_fragment>' };
  m.onBeforeCompile(sh);
  const f = sh.fragmentShader;
  assert.ok(/#ifdef TERRAIN_RAY\s*if \(seen\.a \* much >= 1\.0\) hit = vec2\(1\.0, 0\.5\); else if \(blur < 1\.0\) hit = ringed > 0\.5 && Rf\.y > ridge\.x \* [\d.]+ \+ [\d.]+ \? vec2\(-1\.0, 1\.0\) : terrainRay\(vWP, Rf\);\s*#endif/.test(f));
  assert.ok(f.includes(`vec3(${WATER.HILL_SHADE.join(', ')})`) && f.includes(`vec3(${WATER.HILL_LIT.join(', ')})`) && f.includes('airOver(hill, hit.x > 0.0 ? hit.x : 900.0, low)'));
  assert.ok(f.includes('else if (hit.x < -1.5 && ringed < 0.5)'), 'neither fields nor a skyline: the old low-ray darkening');
  // ripples finer than a pixel fade out (no moire on far water; a calm mirror for the far shore)
  assert.ok(f.includes('texture2D(waveT, wp * waveK.x)') && /texture2D\(waveT, vec2\([^;]+\* waveK\.y\)/.test(f), 'both patches of the wind\'s waves (src/waves.js), whose smaller copies smooth out what is finer than a pixel');
  { const a = RUFFLE.ANGLE, turn = ([x, y], k) => [x * Math.cos(a) + y * k * Math.sin(a), y * Math.cos(a) - x * k * Math.sin(a)], [x, y] = turn(turn([3, 4], 1), -1); assert.ok(Math.hypot(x - 3, y - 4) < 1e-9 && f.includes(Math.sin(a).toFixed(4)) && f.includes((-Math.sin(a)).toFixed(4)), 'the short ones lie turned, and their slopes are turned back'); }
});


test('rivers come in cells: finer near the rider, one cell a call, together covering just the river; those out of view are not drawn', async () => {
  const THREE = await import('../vendor/three.module.min.js'), { Water, riverCells, riverLevel, finer } = await import('../src/water.js');
  const bend = { cls: 'river', flat: false, outer: [[0, 0], [900, 60], [1500, 700], [1470, 730], [880, 100], [0, 40]], holes: [] }, area = (T) => { let s = 0; for (let k = 0; k < T.length; k += 6) s += Math.abs((T[k + 2] - T[k]) * (T[k + 5] - T[k + 1]) - (T[k + 4] - T[k]) * (T[k + 3] - T[k + 1])) / 2; return s; };
  const cells = riverCells([bend]), want = Math.abs(ringArea(bend.outer)); assert.ok(cells.length > 4); assert.ok(Math.abs(cells.reduce((s, c) => s + area(c.tris), 0) / want - 1) < 1e-6);
  for (const c of cells) for (const [, e] of WATER.EDGE) { const T = finer(c.tris, e); assert.ok(Math.abs(area(T) / area(c.tris) - 1) < 1e-6); for (let k = 0; k < T.length; k += 6) for (const [p, q] of [[0, 2], [2, 4], [4, 0]]) assert.ok(Math.hypot(T[k + p] - T[k + q], T[k + p + 1] - T[k + q + 1]) <= e + 1e-6); }
  // no flicker between two levels at a border
  const D = WATER.EDGE[0][0]; assert.equal(riverLevel(D - 1), 0); assert.equal(riverLevel(D + 1), 1); assert.equal(riverLevel(D + 10, 0), 0); assert.equal(riverLevel(D + WATER.SLACK + 1, 0), 1); assert.equal(riverLevel(D - 1, 1), 0); assert.equal(riverLevel(1e5, 2), 2);
  const root = new THREE.Group(), w = new Water(root); w.set({ polys: [bend], lines: [] }); let calls = 0, worst = 0; const ground = () => (calls++, 100);
  let built = 0; while (w.follow(0, 0, ground, 1)) { built++; worst = Math.max(worst, calls); calls = 0; assert.ok(built < 100); } assert.equal(built, cells.length); assert.ok(worst < 12000, `${worst} looks at the ground at once`);
  const count = () => w.cells.reduce((s, c) => s + c.mesh.geometry.attributes.position.count / 3, 0); assert.ok(count() < 0.4 * finer(riverCells([bend]).flatMap((c) => c.tris), 6).length / 6, 'far fewer than all of it fine');
  for (const c of w.cells) assert.ok(c.mesh.frustumCulled && riverLevel(Math.max(0, Math.hypot(c.x, c.z) - c.r)) === c.k);
  while (w.follow(1480, 710, ground, 1)); for (const c of w.cells) if (Math.hypot(c.x - 1480, c.z - 710) < c.r) assert.equal(c.k, 0, 'the end you rode to is fine now'); w.dispose(); assert.equal(root.children.length, 0);
});

test('a river close by gets shallows along its banks and a damp strip on the land, but none where the map only cuts it', async () => {
  const THREE = await import('../vendor/three.module.min.js'), { Water } = await import('../src/water.js');
  // a river running at a slant, 40 m wide, in two pieces: the map's tiles cut it along x = 0
  const Z = (x) => x * 0.3, piece = (a, b) => ({ cls: 'river', flat: false, outer: [[a, Z(a)], [b, Z(b)], [b, Z(b) + 40], [a, Z(a) + 40]], holes: [] });
  const root = new THREE.Group(), w = new Water(root), ground = (x, z) => 50 + x * 0.01; w.set({ polys: [piece(-150, 0), piece(0, 150)], lines: [] });
  for (let i = 0; i < 100 && w.follow(0, 20, ground, 1); i++);
  const side = Math.cos(Math.atan(0.3)), off = (x, z) => Math.min(Math.abs(z - Z(x)), Math.abs(z - Z(x) - 40)) * side;   // m to the nearer bank
  let n = 0, mid = 0; for (const c of w.cells) {
    const p = c.mesh.geometry.attributes.position, d = c.mesh.geometry.attributes.deep;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); if (Math.abs(x) > 140) continue; n++; assert.ok(Math.abs(d.getX(i) - off(x, z) * WATER.FALL) < 1e-3, `${x},${z}: ${d.getX(i)}`); if (Math.abs(x) < 0.01) mid = Math.max(mid, d.getX(i)); }
  }
  assert.ok(n > 500); assert.ok(mid > 12 * WATER.FALL, 'the cut across the river is not a bank: it is deep there');
  let area = 0; for (const c of w.cells) if (c.land && c.land.mesh) {
    const p = c.land.mesh.geometry.attributes.position, wet = c.land.mesh.geometry.attributes.wet;
    for (let i = 0; i < p.count; i += 3) { const [A, B, C] = [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]), up = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]); assert.ok(up > 0, 'its drawn side looks up'); area += up / 2; }
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), out = z < Z(x) + 20 ? (Z(x) - z) * side : (z - Z(x) - 40) * side; assert.ok(out < WATER.WET + 0.01 && out > -2.3); assert.ok(Math.abs(p.getY(i) - ground(x, z) - 0.02) < 1e-3, 'on the ground'); assert.equal(wet.getX(i) > 0.99, out < 0.01, 'wet at the water, dry at its upper edge'); }
  }
  // both banks once, never twice: the cells share them out
  const long = 2 * 300 / side; assert.ok(Math.abs(area / (long * (WATER.WET + 2.2)) - 1) < 0.02, `${area} of ${long * (WATER.WET + 2.2)}`);
  // ridden away: coarse again, and the strip goes too
  for (let i = 0; i < 100 && w.follow(0, 5000, ground, 2); i++); assert.ok(w.cells.every((c) => !c.land || !c.land.mesh)); w.dispose(); assert.equal(root.children.length, 0);
});
test('a river that begins with a short straight end has a bank there too', async () => {
  const THREE = await import('../vendor/three.module.min.js'), { Water } = await import('../src/water.js');
  // it widens from an end 4 m wide that runs due north, as the map draws a pond by the way
  const w = new Water(new THREE.Group()); w.set({ polys: [{ cls: 'river', flat: false, outer: [[0, 0], [60, -20], [60, 24], [0, 4]], holes: [] }], lines: [] });
  for (let i = 0; i < 60 && w.follow(0, 2, () => 50, 1); i++); const B = w.cells.flatMap((c) => c.banks || []);
  assert.ok(B.some(([ax, , bx, , nx]) => ax === 0 && bx === 0 && nx < -0.99), 'its end is a bank, and the land is outside'); assert.ok(!B.some(([ax, , bx]) => ax === 60 && bx === 60), 'a long straight cut is the edge of a tile');
  let far = 0; for (const c of w.cells) if (c.land && c.land.mesh) { const p = c.land.mesh.geometry.attributes.position; for (let i = 0; i < p.count; i++) far = Math.min(far, p.getX(i)); } assert.ok(Math.abs(far + WATER.WET) < 0.01, `${far}`); w.dispose();
});
test('running water shows streaks of sky from a way off, and is as it was close by', async () => {
  const { RUNS, waterMaterial } = await import('../src/water.js'), creek = await import('../src/creek.js'), THREE = await import('../vendor/three.module.min.js');
  for (const R of [RUNS, creek.RUNS]) { assert.ok(R.FROM >= 4 && R.FULL > R.FROM * 3); assert.ok(R.LEAN > 0.5 && R.LEAN <= 1); assert.ok(R.WHITE[0] > 0.55 && R.WHITE[1] > R.WHITE[0] && R.WHITE[2] < 1); }
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.phong.vertexShader, fragmentShader: THREE.ShaderLib.phong.fragmentShader }; waterMaterial({ value: 0 }).onBeforeCompile(sh);
  assert.ok(sh.fragmentShader.includes('vSea > 0.1 && vSea < 0.5 ? smoothstep('), 'rivers only: no lake, no sea'); assert.ok(sh.fragmentShader.indexOf('Rf = normalize(Rf)') < sh.fragmentShader.indexOf('skylineAt(vWP, Rf.xz)'), 'before anything is looked for along it');
});
