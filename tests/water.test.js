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
  assert.equal(w.bodies, 1); assert.equal(w.pending, 2); assert.ok(w.dirty);
  w.build(ground);
  assert.equal(w.bodies, 2); assert.equal(w.creeks, 1); assert.equal(w.pending, 0); assert.ok(!w.dirty);
  assert.equal(root.children.length, 1, 'one draw call');
  const P = root.children[0].geometry.attributes.position;
  let lakeN = 0, riverN = 0, creekN = 0;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    if (x <= 100) { lakeN++; assert.ok(Math.abs(y - (500 + WATER.LIFT)) < 1e-4, `lake at ${y}`); }
    else if (x <= 210) { riverN++; assert.ok(Math.abs(y - (600 - z * 0.1 + 2 * WATER.LIFT)) < 1e-3, `river at ${y} (z ${z})`); }
    else { creekN++; assert.ok(Math.abs(x - 300) <= 1.1 + 1e-4, `creek half width ${Math.abs(x - 300)}`); assert.ok(Math.abs(y - (600 - z * 0.1 + WATER.LIFT)) < 1e-3); }
  }
  assert.ok(lakeN >= 6 && riverN >= 6 && creekN >= 6, `${lakeN} ${riverN} ${creekN}`);
  // every triangle faces the sky (three.js draws front faces only: a face-down lake was invisible from above)
  const geo = root.children[0].geometry, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < P.count; i += 3) {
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
  const { hillMirror, waterMaterial } = await import('../src/water.js');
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
  assert.ok(/#ifdef TERRAIN_RAY\s*hit = terrainRay\(vWP, Rf\);\s*#endif/.test(f));
  assert.ok(f.includes(`vec3(${WATER.HILL_SHADE.join(', ')})`) && f.includes(`vec3(${WATER.HILL_LIT.join(', ')})`) && f.includes(`-${WATER.HILL_HAZE.toFixed(1)} * hit.x`));
  assert.ok(f.includes('else if (hit.x < -1.5)'), 'no fields: the old low-ray darkening');
  // ripples finer than a pixel fade out (no moire on far water; a calm mirror for the far shore)
  assert.ok(f.includes(`fwidth(ph) * ${WATER.RIPPLE_AA.toFixed(2)}`));
  const fade = (px) => Math.min(1, Math.max(0, 1.5 - px * WATER.RIPPLE_AA));   // px: radians of phase per pixel
  assert.equal(fade(0.5), 1, 'near: full ripples'); assert.equal(fade(3), 0, 'far: none'); assert.ok(fade(2) > 0 && fade(2) < 1);
});

test('creeks run downhill: flow points downstream by the ground, faster when steeper, white water on steep drops', async () => {
  const THREE = await import('../vendor/three.module.min.js');
  const { Water, flowOf, flowSpeed, foamShare, waterMaterial } = await import('../src/water.js');
  // drawn downstream (OSM's convention) and drawn the wrong way: both come out pointing downhill
  assert.deepEqual(flowOf(110, 100, 1, 0, 100), [1, 0, 0.1]);
  assert.deepEqual(flowOf(100, 110, 1, 0, 100), [-1, -0, 0.1]);
  // a flat stretch still drifts; steeper runs faster (sqrt of grade); 2% is calm, 20% is white water
  assert.ok(flowSpeed(0) >= WATER.FLOW_MIN && flowSpeed(0.01) < flowSpeed(0.1) && flowSpeed(0.1) < flowSpeed(0.3));
  assert.ok(Math.abs(flowSpeed(0.04) - WATER.FLOW_V * 0.2) < 1e-9);
  assert.equal(foamShare(0.02), 0); assert.equal(foamShare(0.2), 1); assert.ok(foamShare(0.1) > 0.2 && foamShare(0.1) < 0.8);
  // built: every creek corner carries its stretch's downstream direction and grade; lakes carry none
  const root = new THREE.Group(), w = new Water(root);
  const lake = { cls: 'lake', flat: true, outer: [[0, 0], [100, 0], [100, 100], [0, 100]], holes: [] };
  // a creek drawn UPHILL (z 50 -> 0) on ground that falls 10% toward +z, steepening to 25% past z 30
  const ground = (x, z) => (x < 150 ? 500 : 600 - z * 0.1 - Math.max(0, z - 30) * 0.15);
  w.set({ polys: [lake], lines: [{ cls: 'stream', w: 2.2, pts: [[300, 50], [300, 0]] }] });
  w.build(ground);
  const geo = root.children[0].geometry, P = geo.attributes.position, F = geo.attributes.flow;
  assert.equal(F.count, P.count);
  let creek = 0, steep = 0, blend = 0;
  for (let i = 0; i < P.count; i++) {
    if (P.getX(i) < 150) { assert.deepEqual([F.getX(i), F.getY(i), F.getZ(i)], [0, 0, 0]); continue; }
    creek++;
    assert.ok(Math.abs(F.getX(i)) < 1e-9 && Math.abs(F.getY(i) - 1) < 1e-9, 'downstream is +z, whichever way it was drawn');
    const z = P.getZ(i), g = F.getZ(i);
    if (z < 25) assert.ok(Math.abs(g - 0.1) < 1e-6, `grade ${g} at z ${z}`);
    if (z > 36) { assert.ok(Math.abs(g - 0.25) < 1e-6, `grade ${g} at z ${z}`); steep++; }
    assert.ok(g >= 0.1 - 1e-6 && g <= 0.25 + 1e-6);
    if (g > 0.11 && g < 0.24) blend++;
  }
  // where the creek steepens, the corners in between carry a blend (white water fades in, no hard edge)
  assert.ok(creek >= 12 && steep >= 6 && blend >= 2, `blend ${blend}`);
  // the shader reads the same constants
  const m = waterMaterial({ value: 0 }), sh = { uniforms: {}, vertexShader: '#include <common>\n#include <worldpos_vertex>', fragmentShader: '#include <common>\n#include <normal_fragment_maps>\n#include <opaque_fragment>' };
  m.onBeforeCompile(sh);
  assert.ok(sh.vertexShader.includes('attribute vec3 flow;') && sh.fragmentShader.includes(`smoothstep(${WATER.FOAM[0].toFixed(3)}, ${WATER.FOAM[1].toFixed(3)}, vFlow.z)`));
  assert.ok(sh.fragmentShader.includes(`${WATER.FLOW_V.toFixed(1)} * max(${(WATER.FLOW_MIN / WATER.FLOW_V).toFixed(4)}, sqrt(vFlow.z))`));
  w.dispose();
});
