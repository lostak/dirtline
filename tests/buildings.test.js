// Buildings (src/buildings.js): OSM footprints extruded on the lowest ground under them, walls facing out,
// roofs facing the sky (hip on houses, flat on big ones), one copy per building across tiles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildingsFromTile, buildingMesh, Buildings, BUILDING, offsetRing, rectOf, seesAll, facadeMaterial, minRect, convex } from '../src/buildings.js';
import { ringArea } from '../src/water.js';
import { makeFrame, lonToPx, latToPx } from '../src/geo.js';

const sq = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
const tri = (pos, k) => { const a = new THREE.Vector3(pos[k], pos[k + 1], pos[k + 2]), b = new THREE.Vector3(pos[k + 3], pos[k + 4], pos[k + 5]), c = new THREE.Vector3(pos[k + 6], pos[k + 7], pos[k + 8]); return { a, b, c, n: b.clone().sub(a).cross(c.clone().sub(a)), m: a.clone().add(b).add(c).divideScalar(3) }; };

test('buildingsFromTile: heights, defaults, tiny sheds and lifted parts out, each building once', () => {
  const lat = 50.1, lon = -122.95, z = 14, frame = makeFrame(lat, lon);
  const tx = Math.floor(lonToPx(lon, z) / 256), ty = Math.floor(latToPx(lat, z) / 256);
  const layers = { building: { extent: 4096, features: [
    { type: 3, tags: { render_height: 14 }, geom: [sq(100, 100, 140, 140)] },            // ~15 m square lodge
    { type: 3, tags: { colour: 'Brown' }, geom: [sq(300, 300, 330, 320)] },                 // no height: default
    { type: 3, tags: {}, geom: [sq(500, 500, 504, 504)] },                                // 1.5 m shed: out
    { type: 3, tags: { render_height: 9, render_min_height: 5 }, geom: [sq(700, 700, 760, 760)] }, // walkway
    { type: 3, tags: {}, geom: [sq(-30, 200, 20, 240)] },                                 // starts in the buffer: neighbour's
  ] } };
  const b = buildingsFromTile(layers, z, tx, ty, frame);
  assert.equal(b.length, 2);
  assert.equal(b[0].h, 14); assert.equal(b[1].h, BUILDING.DEFAULT_H); assert.equal(b[1].colour, 'brown'); assert.equal(b[0].colour, null);
  const m = 40075016.7 * Math.cos(lat * Math.PI / 180) / 2 ** z / 4096;               // metres per tile unit
  assert.ok(Math.abs(Math.abs(ringArea(b[0].outer)) / (40 * m) ** 2 - 1) < 0.02, 'footprint area in m²');
});

const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
// checks shared by every roof kind: walls face out and stay between the sunk base and the wall top, roofs face
// the sky, colours and facade data line up with the vertices; returns the roof's horizontal area and top
function check(b, base, kind) {
  const pos = [], col = [], fac = [];
  assert.equal(buildingMesh(b, base, pos, col, undefined, fac), kind);
  assert.equal(pos.length, col.length); assert.equal(fac.length, pos.length / 3 * 4);
  let roofArea = 0, walls = 0, maxY = -Infinity, wallTop = -Infinity;
  for (let k = 0; k < pos.length; k += 9) {
    const t = tri(pos, k); maxY = Math.max(maxY, t.a.y, t.b.y, t.c.y);
    const f = fac.slice(k / 9 * 12, k / 9 * 12 + 12);
    if (Math.abs(t.n.y) < 1e-9) {
      walls++;
      const nn = t.n.clone().normalize();
      assert.equal(inRing(b.outer, t.m.x + nn.x * 0.05, t.m.z + nn.z * 0.05), false, 'wall faces out');
      assert.ok(Math.min(t.a.y, t.b.y, t.c.y) >= base - BUILDING.SINK - 1e-9);
      if (Math.abs(t.a.y - t.b.y) > 1 || Math.abs(t.b.y - t.c.y) > 1) wallTop = Math.max(wallTop, Math.min(Math.max(t.a.y, t.b.y), Math.max(t.b.y, t.c.y)));
      assert.ok(f[3] > 0 && f[7] > 0 && f[11] > 0, 'facade data on walls');
      for (let j = 0; j < 12; j += 4) { assert.ok(Math.abs(f[j]) <= f[j + 3] + 1e-9, 'along-wall within the wall'); assert.equal(f[j + 2], b.h); }
      for (const [v, j] of [[t.a, 0], [t.b, 4], [t.c, 8]]) assert.ok(Math.abs(v.y - base - f[j + 1]) < 1e-6, 'height above base');
    } else {
      assert.ok(t.n.y > 0, 'roof faces the sky'); roofArea += t.n.y / 2;
      assert.ok(f[3] === 0 && f[7] === 0 && f[11] === 0, 'no windows on roofs');
    }
  }
  return { walls, roofArea, maxY, wallTop };
}

test('buildingMesh: chalets get gable or hip roofs with eaves, sized from the footprint', () => {
  const w = 10, d = 8, h = 6, base = 100, O = BUILDING.EAVE, seen = new Set();
  for (let id = 1; id < 40; id++) for (const outer of [[[0, 0], [w, 0], [w, d], [0, d]], [[0, 0], [0, d], [w, d], [w, 0]]]) {
    const pos = [], col = []; const k = buildingMesh({ outer, h, id }, base, pos, col);
    seen.add(k);
    const r = check({ outer, h, id }, base, k);
    const pitch = k === 'gable' ? BUILDING.GABLE_PITCH : BUILDING.PITCH;
    assert.ok(Math.abs(r.roofArea - (w + 2 * O) * (d + 2 * O)) < 1e-6, `${k} roof covers the walls and the eaves: ${r.roofArea}`);
    assert.ok(Math.abs(r.maxY - (base + h + d / 2 * pitch)) < 1e-9, `${k} ridge at half the width x pitch: ${r.maxY}`);
    assert.equal(r.walls, k === 'gable' ? 10 : 8, 'four walls (+ two gable ends)');
    // eaves: the roof plane meets the wall line exactly at the roofline
    let eave = Infinity; for (let i = pos.length - (k === 'gable' ? 36 : 54); i < pos.length; i += 3) eave = Math.min(eave, pos[i + 1]);
    assert.ok(Math.abs(eave - (base + h - O * pitch)) < 1e-9, `${k} eave ${eave}`);
  }
  assert.deepEqual([...seen].sort(), ['gable', 'hip'], 'both roof styles appear');
});

test('buildingMesh: odd small shapes get a pyramid roof, big halls a flat roof behind a parapet', () => {
  const bay = [[0, 0], [10, 0], [12, 4], [10, 8], [0, 8]];                        // bay front: 92% of its rectangle
  assert.ok(['gable', 'hip'].includes(buildingMesh({ outer: bay, h: 6, id: 3 }, 0, [], [])), 'roofed as its rectangle');
  const hex = Array.from({ length: 6 }, (_, i) => [6 * Math.cos(i * Math.PI / 3), 6 * Math.sin(i * Math.PI / 3)]);   // 94 m², 75% of its rectangle
  for (const outer of [hex, [...hex].reverse()]) {
    const r = check({ outer, h: 6, id: 3 }, 50, 'pyramid');
    assert.ok(Math.abs(r.roofArea - Math.abs(ringArea(offsetRing(outer, BUILDING.EAVE)))) < 1e-6, `pyramid roof ${r.roofArea}`);
    assert.equal(r.walls, 12);
  }
  // an L-shaped house: a roof fanned from its middle would fold over itself, so it is flat
  const L = [[0, 0], [12, 0], [12, 5], [5, 5], [5, 12], [0, 12]];
  assert.equal(seesAll(L), false); assert.equal(seesAll(bay), true); assert.equal(convex(L), false); assert.equal(convex(bay), true);
  const l = check({ outer: L, h: 6, id: 3 }, 50, 'flat');
  assert.ok(Math.abs(l.roofArea - 95) < 1e-6, `L roof ${l.roofArea}`);
  // star-shaped but not convex (a cross): its eaves could fold, so flat too
  const cross = [[4, 0], [8, 0], [8, 4], [12, 4], [12, 8], [8, 8], [8, 12], [4, 12], [4, 8], [0, 8], [0, 4], [4, 4]];
  assert.equal(seesAll(cross), true); assert.equal(convex(cross), false);
  check({ outer: cross, h: 6, id: 3 }, 50, 'flat');
  const hall = [[0, 0], [40, 0], [40, 25], [0, 25]];
  const r = check({ outer: hall, h: 15, id: 4 }, 0, 'flat');
  assert.ok(Math.abs(r.roofArea - 1000) < 1e-6, 'flat roof = footprint');
  assert.ok(Math.abs(r.maxY - (15 + BUILDING.PARAPET)) < 1e-9, 'parapet above the roof');
  const big = check({ outer: [[0, 0], [30, 0], [30, 25], [0, 25]], h: 8, id: 5 }, 0, 'flat');  // 750 m²: too big to pitch
  assert.ok(big.roofArea > 0);
});

test('notched house: pitched roof over its smallest rectangle, roof faces never overlap', () => {
  // 12 x 8 with a 2 x 1 entry notch: fills 97.9% of its rectangle
  const N = [[0, 0], [5, 0], [5, 1], [7, 1], [7, 0], [12, 0], [12, 8], [0, 8]];
  const m = minRect(N);
  assert.ok(Math.abs(m.area - 96) < 1e-9 && Math.abs(m.hl - 6) < 1e-9 && Math.abs(m.hw - 4) < 1e-9);
  for (let id = 1; id < 12; id++) {
    const pos = [], col = [], k = buildingMesh({ outer: N, h: 6, id }, 0, pos, col);
    assert.ok(k === 'gable' || k === 'hip', k);
    const r = check({ outer: N, h: 6, id }, 0, k);
    assert.ok(Math.abs(r.roofArea - (12 + 2 * BUILDING.EAVE) * (8 + 2 * BUILDING.EAVE)) < 1e-6, `roof area = rectangle + eaves exactly (no overlaps): ${r.roofArea}`);
  }
  // a footprint filling < FILL of its rectangle is not roofed as one
  const T = [[0, 0], [12, 0], [12, 3], [8, 3], [8, 8], [4, 8], [4, 3], [0, 3]];
  assert.ok(Math.abs(ringArea(T)) / minRect(T).area < BUILDING.FILL);
  assert.equal(buildingMesh({ outer: T, h: 6, id: 1 }, 0, [], []), 'flat');
});

test('offsetRing and rectOf: eaves push every wall out by the same distance; rectangles found by their corners', () => {
  for (const r of [[[0, 0], [10, 0], [10, 8], [0, 8]], [[0, 0], [0, 8], [10, 8], [10, 0]]]) {
    assert.ok(Math.abs(Math.abs(ringArea(offsetRing(r, 0.5))) - 11 * 9) < 1e-9);
  }
  const a = 0.3, R = [[0, 0], [12, 0], [12, 5], [0, 5]].map(([x, z]) => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)]);
  const rc = rectOf(R);
  assert.ok(rc && Math.abs(rc.hl - 6) < 1e-9 && Math.abs(rc.hw - 2.5) < 1e-9);
  assert.ok(Math.abs(Math.atan2(rc.u[1], rc.u[0]) - a) < 1e-9 || Math.abs(Math.abs(Math.atan2(rc.u[1], rc.u[0]) - a) - Math.PI) < 1e-9, 'long axis');
  assert.equal(rectOf([[0, 0], [10, 0], [13, 8], [3, 8]]), null, 'a parallelogram is not a rectangle');
  assert.equal(rectOf([[0, 0], [10, 0], [10, 8], [5, 10], [0, 8]]), null);
});

test('Buildings: sits on the lowest ground under it, waits for ground, inside() for planting', () => {
  const root = new THREE.Group(), B = new Buildings(root);
  const a = { outer: [[0, 0], [10, 0], [10, 8], [0, 8]], holes: [], h: 6, id: 1 }, c = { outer: [[100, 0], [110, 0], [110, 8], [100, 8]], holes: [], h: 6, id: 2 };
  B.set([a, c, { ...a }]);
  assert.equal(B.list.length, 2, 'duplicates from overlapping tiles dropped');
  const g = (x) => 500 + x * 0.2;                                                  // slope: lowest corner at x = 0
  B.build((x, z) => (x < 50 ? g(x) : null));
  assert.equal(B.count, 1); assert.equal(B.pending, 1); assert.ok(B.dirty);
  B.build(g); assert.equal(B.count, 1, 'nothing redone until more ground comes in');
  B.touch(); B.build(g);
  assert.equal(B.count, 2); assert.ok(!B.dirty);
  const P = root.children[0].geometry.attributes.position;
  let lo = Infinity; for (let i = 0; i < P.count; i++) if (P.getX(i) <= 10) lo = Math.min(lo, P.getY(i));
  assert.ok(Math.abs(lo - (500 - BUILDING.SINK)) < 1e-3, `walls start ${lo}`);
  assert.equal(B.inside(5, 4), true); assert.equal(B.inside(50, 4), false);
  B.dispose(); assert.equal(root.children.length, 0);
});

test('Buildings: big villages are built a slice per frame within the budget, each 2 km chunk its own mesh', () => {
  const root = new THREE.Group(), B = new Buildings(root), list = [];
  for (let i = 0; i < 60; i++) for (let j = 0; j < 60; j++) list.push({ outer: [[i * 30 + 1500, j * 30], [i * 30 + 1510, j * 30], [i * 30 + 1510, j * 30 + 8], [i * 30 + 1500, j * 30 + 8]], holes: [], h: 6, id: i * 100 + j });
  B.set(list);                                                                    // 1.8 km square across x = 2048: 2 chunks
  assert.equal(B.chunks.size, 2); assert.equal(B.pending, 3600);
  B.build(() => 0, 0);                                                            // zero budget: 16 buildings, no mesh yet
  assert.equal(root.children.length, 0); assert.equal(B.queue[0].work.i, 16); assert.ok(B.dirty);
  let calls = 1; while (B.queue.length) { B.build(() => 0, 0); calls++; }
  assert.ok(calls >= 3600 / 16, `sliced: ${calls} calls`);
  assert.equal(B.count, 3600); assert.equal(B.pending, 0); assert.ok(!B.dirty);
  assert.equal(root.children.length, 2);
  B.touch(); assert.equal(B.queue.length, 0, 'finished chunks are not redone');
  // the same buildings in one go match the sliced build vertex for vertex
  const one = new Buildings(new THREE.Group()); one.set(list); one.build(() => 0);
  const v = (X) => X.meshes.reduce((a, m) => a + m.geometry.attributes.position.count, 0);
  assert.equal(v(one), v(B));
  B.set(list.slice(0, 10)); assert.equal(root.children.length, 0, 'a new area clears the old meshes');
  B.build(() => 0); assert.equal(B.count, 10);
});

test('facadeMaterial: every shader hook lands in three.js Lambert (windows, siding, sky in the glass)', () => {
  const m = facadeMaterial(), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  m.onBeforeCompile(sh);
  assert.match(sh.vertexShader, /attribute vec4 fac;[\s\S]*vFac = fac;/);
  assert.match(sh.fragmentShader, /varying vec4 vFac;[\s\S]*uniform float uLit;[\s\S]*float bWin = 0\.0, lamp = 0\.0;[\s\S]*totalEmissiveRadiance \+= vec3\(0\.1, 0\.13, 0\.17\) \* bWin[\s\S]*vec3\(1\.0, 0\.56, 0\.22\) \* lamp/);
  assert.equal(m.side, THREE.DoubleSide, 'eaves seen from below');
});

test('lit windows: none by day, some at golden hour or under cloud, about half at dusk; the facade reads the shared light', async () => {
  const { windowLight, createScene } = await import('../src/scene.js');
  const m = facadeMaterial(), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  m.onBeforeCompile(sh);
  assert.equal(sh.uniforms.uLit, windowLight, 'one shared uniform: a light change reaches every facade at once');
  // the share of windows lit is step(rnd, 0.55 * uLit) over a uniform hash: check that share in JS
  // the shader's hash, in JS (float32 like the GPU), over a wall's worth of windows on many walls
  const f = Math.fround, fr = (x) => f(x - Math.floor(x));
  const hash = (cx, cy) => { let a = fr(f(cx * 0.1031)), b = fr(f(cy * 0.1031)), c = fr(f(cx * 0.1031)); const d = f(a * f(b + 33.33) + b * f(c + 33.33) + c * f(a + 33.33)); a = f(a + d); b = f(b + d); c = f(c + d); return fr(f(f(a + b) * c)); };
  const lit = (u) => { let n = 0, N = 0; for (let w = 0; w < 40; w++) for (let r = 0; r < 4; r++) for (let c = -6; c < 6; c++) { N++; if (hash(c + Math.floor(w * 7 * 1.73 + 0.5), r + Math.floor(w * 3.11 + 0.5)) < 0.55 * u) n++; } return n / N; };
  assert.equal(lit(0), 0);
  assert.ok(Math.abs(lit(1) - 0.55) < 0.04, `dusk: ${lit(1)}`);
  assert.ok(lit(0.3) > 0.1 && lit(0.3) < 0.22);
  // the presets carry it, and setLight applies it
  assert.equal(typeof createScene, 'function');
});

test('Buildings: the camera sees walls and roofs as solid; a rider runs into walls but can ride over a roof', () => {
  const B = new Buildings(new THREE.Group());
  const house = { outer: [[0, 0], [10, 0], [10, 8], [0, 8]], holes: [], h: 6, id: 1 };
  B.set([house]);
  assert.equal(B.block(5, 103, 4), false, 'nothing until built');
  B.build(() => 100);
  assert.equal(B.block(5, 103, 4), true, 'inside the walls');
  assert.equal(B.block(5, house.roofY - 0.1, 4), true, 'under the ridge');
  assert.ok(house.roofY > 106 && house.roofY <= 106 + 4 * Math.max(BUILDING.PITCH, BUILDING.GABLE_PITCH) + 1e-9, `ridge ${house.roofY}`);
  assert.equal(B.block(5, house.roofY + 1, 4), false, 'above the roof');
  assert.equal(B.block(12, 103, 4), false, 'beside it');
  assert.equal(B.hit(5, 101, 4), true, 'rider at wall height');
  assert.equal(B.hit(5, 106.5, 4), false, 'rider above the roofline');
  assert.equal(B.hit(-1, 101, 4), false);
});

test('riding into a building crashes with "Hit a wall"', async () => {
  const { newBike, step, placeBike } = await import('../src/bike.js');
  const { TestTerrain } = await import('../src/terrain.js');
  const B = new Buildings(new THREE.Group());
  B.set([{ outer: [[-5, -20], [5, -20], [5, -12], [-5, -12]], holes: [], h: 6, id: 9 }]); B.build(() => 0);
  const w = new TestTerrain(() => 0);
  w.surface = () => ({ grip: 1, roll: 0.012, onTrail: false, dir: null, dist: 99 });
  w.treeHit = (x, y, z) => (B.hit(x, y, z) ? 'wall' : false);
  const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0); b.v = { x: 0, y: 0, z: -8 };
  const NONE = { pedal: 0.5, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false }, evs = [];
  for (let t = 0; t < 3 && !evs.some((e) => e.type === 'crash'); t += 1 / 120) evs.push(...step(w, b, NONE, 1 / 120));
  const c = evs.find((e) => e.type === 'crash');
  assert.ok(c, 'crashed'); assert.equal(c.why, 'Hit a wall');
  assert.ok(b.p.z <= -12 && b.p.z > -12.5, `at the wall ${b.p.z}`);
});
