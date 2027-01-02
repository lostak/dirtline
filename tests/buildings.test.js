// Buildings (src/buildings.js): OSM footprints extruded on the lowest ground under them, walls facing out,
// roofs facing the sky (hip on houses, flat on big ones), one copy per building across tiles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { ridThrough, cutBack, freeTrails, THROUGH, buildingsFromTile, buildingMesh, Buildings, BUILDING, offsetRing, rectOf, seesAll, facadeMaterial, minRect, convex, mesh, guessHeight, facadeGeometry, LIT, untangle } from '../src/buildings.js';
import { placeAt } from '../src/house-style.js';
import { ringArea } from '../src/water.js';
import { TrailIndex } from '../src/trails.js';
import { makeFrame, lonToPx, latToPx } from '../src/geo.js';

const sq = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
const ALPS = placeAt(46.5, 10.1), WEST = placeAt(50.1, -122.9);
const tri = (pos, k) => { const a = new THREE.Vector3(pos[k], pos[k + 1], pos[k + 2]), b = new THREE.Vector3(pos[k + 3], pos[k + 4], pos[k + 5]), c = new THREE.Vector3(pos[k + 6], pos[k + 7], pos[k + 8]); return { a, b, c, n: b.clone().sub(a).cross(c.clone().sub(a)), m: a.clone().add(b).add(c).divideScalar(3) }; };

test('buildingsFromTile: heights, defaults, tiny sheds and lifted parts out, each building once', () => {
  const lat = 50.1, lon = -122.95, z = 14, frame = makeFrame(lat, lon);
  const tx = Math.floor(lonToPx(lon, z) / 256), ty = Math.floor(latToPx(lat, z) / 256);
  const layers = { building: { extent: 4096, features: [
    { type: 3, tags: { render_height: 14 }, geom: [sq(100, 100, 140, 140)] },            // ~15 m square lodge
    { type: 3, tags: { colour: 'Brown' }, geom: [sq(300, 300, 330, 320)] },                 // no height: default
    { type: 3, tags: {}, geom: [sq(500, 500, 504, 504)] },                                // 1.5 m shed: out
    { type: 3, tags: { render_height: 5 }, geom: [sq(900, 900, 930, 920)] },              // what the map says where nobody knows
    { type: 3, tags: { render_height: 9, render_min_height: 5 }, geom: [sq(700, 700, 760, 760)] }, // walkway
    { type: 3, tags: {}, geom: [sq(-30, 200, 20, 240)] },                                 // starts in the buffer: neighbour's
  ] } };
  const b = buildingsFromTile(layers, z, tx, ty, frame);
  assert.equal(b.length, 3); assert.deepEqual(b.map((q) => q.known), [true, false, false]);
  assert.equal(b[0].h, 14); for (const q of b.slice(1)) assert.equal(q.h, guessHeight(q.id, Math.abs(ringArea(q.outer)))); assert.equal(b[1].colour, 'brown'); assert.equal(b[0].colour, null);
  const m = 40075016.7 * Math.cos(lat * Math.PI / 180) / 2 ** z / 4096;               // metres per tile unit
  assert.ok(Math.abs(Math.abs(ringArea(b[0].outer)) / (40 * m) ** 2 - 1) < 0.02, 'footprint area in m²');
});

const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const house = (o) => ({ holes: [], known: true, colour: null, ...o });
// checks shared by every roof kind: walls face out and stay between the sunk base and the roof, roofs face the sky, what the shader
// is told lines up with the corners. Returns the walls' and the roof's area seen from the side and from above, and the top
function check(b, base, place = WEST) {
  const M = mesh(), kind = buildingMesh(b, base, M, place), n = M.pos.length / 3, r = { kind, M, roofs: 0, walls: 0, maxY: -Infinity, eave: Infinity, S: b.style };
  for (const k of ['col', 'acc', 'fac', 'sty', 'win']) assert.equal(M[k].length, n * 4, k);
  for (const k of ['col', 'acc', 'sty', 'win']) for (const v of M[k]) assert.ok(Number.isInteger(v) && v >= 0 && v <= 255, `${k} ${v} fits a byte`);
  for (let k = 0; k < M.pos.length; k += 9) {
    const t = tri(M.pos, k), o = k / 3 * 4, f = M.fac.slice(o, o + 12), up = t.n.clone().normalize().y; r.maxY = Math.max(r.maxY, t.a.y, t.b.y, t.c.y);
    if (Math.abs(up) < 1e-6) {
      r.walls += t.n.length() / 2; const q = t.n.clone().normalize(); assert.equal(inRing(b.outer, t.m.x + q.x * 0.05, t.m.z + q.z * 0.05), false, 'wall faces out'); assert.equal(inRing(b.outer, t.m.x - q.x * 0.05, t.m.z - q.z * 0.05), true);
      assert.ok(Math.min(t.a.y, t.b.y, t.c.y) >= base - BUILDING.SINK - 1e-9);
      const gable = f[3] < 0 || t.a.y >= b.top - 1e-9 && t.b.y >= b.top - 1e-9; for (const [v, j] of [[t.a, 0], [t.b, 4], [t.c, 8]]) assert.ok(Math.abs(v.y - (gable ? b.top : base) - f[j + 1]) < 1e-6, 'metres up');
      assert.ok(Math.abs(Math.hypot(t.b.x - t.a.x, t.b.z - t.a.z) - Math.abs(f[4] - f[0])) < 1e-6, 'metres along');
    } else { assert.ok(up > 0, 'roof faces the sky'); r.roofs += t.n.y / 2; r.eave = Math.min(r.eave, t.a.y, t.b.y, t.c.y); assert.equal(M.win[o + 3], 0, 'no windows on roofs'); assert.equal(M.col[o + 3], 0); }
  }
  return r;
}

test('houses get gable or hip roofs, sized from the footprint, the eaves and the pitch of the place', () => {
  const w = 10, d = 8, h = 6, base = 100, seen = new Set();
  for (const place of [ALPS, WEST, placeAt(57, -5), placeAt(44.2, 8.3)]) for (let id = 1; id < 30; id++) for (const outer of [[[0, 0], [w, 0], [w, d], [0, d]], [[0, 0], [0, d], [w, d], [w, 0]]]) {
    const b = house({ outer, h, id, known: false }), r = check(b, base, place), { eave: O, pitch: p } = r.S, along = r.kind === 'gable' ? O * 0.8 : O; seen.add(r.kind);
    assert.ok(Math.abs(r.roofs - (w + 2 * along) * (d + 2 * O)) < 1e-6, `${r.kind} roof covers the walls and the eaves: ${r.roofs}`);
    assert.ok(Math.abs(b.top - base - h) < 1e-9 && Math.abs(r.maxY - (b.top + d / 2 * p)) < 1e-9, `${r.kind} ridge at half the width x pitch: ${r.maxY}`); assert.equal(b.roofY, r.maxY);
    assert.ok(Math.abs(r.eave - (b.top - O * p)) < 1e-9, `the roof meets the wall line at the wall's top: ${r.eave}`);
    assert.ok(Math.abs(r.walls - (2 * (w + d) * (h + BUILDING.SINK) + (r.kind === 'gable' ? d * (d / 2 * p + BUILDING.TUCK) : 0))) < 1e-6, 'four walls (and two gable ends), nothing twice');
  }
  assert.deepEqual([...seen].sort(), ['gable', 'hip'], 'both roof styles appear');
});

test('a height from the map is the whole house, roof and all; on a slope the uphill side still stands a storey out of the ground', () => {
  const outer = [[0, 0], [12, 0], [12, 9], [0, 9]];
  for (let id = 1; id < 30; id++) { const b = house({ outer, h: 9, id }), r = check(b, 0, ALPS); assert.ok(r.maxY > 7.5 && r.maxY < 10.2, `9 m on the map, ${r.maxY.toFixed(1)} m here`); }
  const b = house({ outer, h: 3, id: 5 }), M = mesh(); buildingMesh(b, 100, M, WEST, [100, 100, 104, 104]); assert.ok(b.top >= 104 + 2.3 - 1e-9);
  assert.deepEqual(b.front.map((p) => p[1]), [0, 0], 'the door is on the side where the ground is low');
});

test('L, T and cross shaped houses: a roof to each wing, that cross, over all of the house and no hole into it', () => {
  const L = [[0, 0], [14, 0], [14, 6], [6, 6], [6, 14], [0, 14]], T = [[0, 0], [16, 0], [16, 6], [11, 6], [11, 13], [5, 13], [5, 6], [0, 6]], cross = [[4, 0], [8, 0], [8, 4], [12, 4], [12, 8], [8, 8], [8, 12], [4, 12], [4, 8], [0, 8], [0, 4], [4, 4]];
  assert.equal(seesAll(L), false); assert.equal(seesAll(cross), true); assert.equal(convex(L), false); assert.equal(convex(cross), false); const a = 0.4, turned = L.map(([x, z]) => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)]);
  for (const outer of [L, [...L].reverse(), turned, T, cross]) for (let id = 1; id < 8; id++) {
    const b = house({ outer, h: 6, id }), r = check(b, 50, ALPS); assert.ok(r.kind === 'gable' || r.kind === 'hip'); assert.equal(b.wings.length, 2, 'two wings');
    // seen from above, every spot of the house lies under a roof that is above its walls' top (or the ceiling just under it)
    const roofs = []; for (let k = 0; k < r.M.pos.length; k += 9) { const t = tri(r.M.pos, k); if (t.n.y > 1e-6) roofs.push(t); }
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of outer) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let x = x0 + 0.23; x < x1; x += 0.7) for (let z = z0 + 0.31; z < z1; z += 0.7) {
      if (!inRing(outer, x, z)) continue; let y = -1; for (const t of roofs) if (inRing([[t.a.x, t.a.z], [t.b.x, t.b.z], [t.c.x, t.c.z]], x, z)) y = Math.max(y, t.a.y - ((x - t.a.x) * t.n.x + (z - t.a.z) * t.n.z) / t.n.y);
      assert.ok(y > b.top - 0.06, `a roof over ${x.toFixed(1)}, ${z.toFixed(1)}: ${y}`);
    }
  }
});

test('round and big ones: a pyramid roof on small odd shapes, a flat one behind a parapet on halls and towers', () => {
  const hex = Array.from({ length: 6 }, (_, i) => [6 * Math.cos(i * Math.PI / 3), 6 * Math.sin(i * Math.PI / 3)]);   // 94 m2
  for (const outer of [hex, [...hex].reverse()]) { const r = check(house({ outer, h: 6, id: 3 }), 50); assert.equal(r.kind, 'pyramid'); assert.ok(Math.abs(r.roofs - Math.abs(ringArea(offsetRing(outer, r.S.eave)))) < 1e-6, `pyramid roof ${r.roofs}`); }
  const hall = check(house({ outer: [[0, 0], [150, 0], [150, 100], [0, 100]], h: 20, id: 4 }), 0);   // (a factory: smaller ones are hotels, lower ones stores: tests/hotel.accuracy.test.js, tests/bigbox.accuracy.test.js)
  assert.equal(hall.kind, 'flat'); assert.ok(Math.abs(hall.roofs - 15000) < 1e-6, 'flat roof = footprint'); assert.ok(Math.abs(hall.maxY - (20 + BUILDING.PARAPET)) < 1e-9, 'parapet above the roof');
  assert.equal(check(house({ outer: [[0, 0], [20, 0], [20, 15], [0, 15]], h: 40, id: 4 }), 0).kind, 'flat', 'nor a pitched roof on a tower');
});

test('notched house: pitched roof over its smallest rectangle, roof faces never overlap', () => {
  const N = [[0, 0], [5, 0], [5, 1], [7, 1], [7, 0], [12, 0], [12, 8], [0, 8]], m = minRect(N);   // fills 97.9% of its rectangle
  assert.ok(Math.abs(m.area - 96) < 1e-9 && Math.abs(m.hl - 6) < 1e-9 && Math.abs(m.hw - 4) < 1e-9);
  for (let id = 1; id < 12; id++) { const b = house({ outer: N, h: 6, id }), M = mesh(), k = buildingMesh(b, 0, M, WEST); assert.ok(k === 'gable' || k === 'hip', k); assert.equal(b.wings.length, 1); let a = 0; for (let i = 0; i < M.pos.length; i += 9) a += Math.max(0, tri(M.pos, i).n.y / 2); assert.ok(Math.abs(a - (12 + 2 * b.style.eave * (k === 'gable' ? 0.8 : 1)) * (8 + 2 * b.style.eave)) < 1e-6, `rectangle + eaves exactly: ${a}`); }
});

test('windows: each wall is shared out evenly, none runs over a corner, one door to a house, in its front', () => {
  for (let id = 1; id < 60; id++) for (const [w, d] of [[7, 6], [10, 8], [22, 11], [31, 18]]) {
    const outer = [[0, 0], [w, 0], [w, d], [0, d]], b = house({ outer, h: 6, id, known: false }), M = mesh(); buildingMesh(b, 0, M, ALPS); const doors = new Set();
    for (let v = 0; v < M.pos.length / 3; v++) { const n = M.win[v * 4 + 3], k = M.fac[v * 4 + 2], door = M.win[v * 4]; if (!n || M.fac[v * 4 + 3] < 0) continue; const len = Math.max(...[0, 1, 2].map((q) => Math.abs(M.fac[(v - v % 3 + q) * 4]))) * 2; assert.ok(n / k <= len - 2 * BUILDING.EDGE + 1.2, `${n} windows ${(n / k).toFixed(1)} m on ${len} m`); assert.ok(1 / k >= BUILDING.BAY[0] - 1e-9 && 1 / k <= BUILDING.BAY[1] + 1e-9); if (door < 255) { assert.ok(door < n); const y = M.pos[v * 3 + 2], x = M.pos[v * 3]; doors.add(`${door}`); assert.ok(b.front.some((p) => Math.abs(p[0] - x) + Math.abs(p[1] - y) < 1e-9)); } }
    assert.equal(doors.size, 1, 'one door');
  }
});

test('the mesh handed to the GPU: the same corners, normals and colours in the same order, 76 bytes each, shared where two triangles are one flat piece', () => {
  for (const [id, outer] of [[3, [[0, 0], [10, 0], [10, 8], [0, 8]]], [77, [[0, 0], [30, 0], [30, 12], [12, 12], [12, 40], [0, 40]]], [9, [[0, 0], [9, 1], [12, 8], [6, 12], [-1, 7]]]]) {
    const b = house({ outer, h: 6 + id % 7, id }), M = mesh(); buildingMesh(b, 0, M, WEST); const g = facadeGeometry(M), n = M.pos.length / 3, m = g.attributes.position.count; let bytes = 0;
    for (const k in g.attributes) { const a = g.attributes[k]; assert.equal(a.count, m, k); bytes += a.array.BYTES_PER_ELEMENT * a.itemSize; } assert.equal(bytes, 76);
    assert.equal(g.index.count, n); assert.ok(m < n * 0.85, `${m} corners for ${n}`);
    for (let i = 0; i < n; i++) {
      const v = g.index.getX(i), t = tri(M.pos, (i - i % 3) * 3).n.normalize(), N = g.attributes.normal; assert.ok(v < m);
      assert.ok(Math.abs(N.getX(v) - t.x) < 0.02 && Math.abs(N.getY(v) - t.y) < 0.02 && Math.abs(N.getZ(v) - t.z) < 0.02);
      for (let k = 0; k < 3; k++) assert.equal(g.attributes.position.array[v * 3 + k], Math.fround(M.pos[i * 3 + k])); for (const a of ['fac', 'col', 'acc', 'sty', 'win']) for (let k = 0; k < 4; k++) assert.equal(g.attributes[a].array[v * 4 + k], a === 'fac' ? Math.fround(M.fac[i * 4 + k]) : M[a][i * 4 + k], a);
    }
  }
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

test('Buildings: big villages are built a slice per frame within the budget, each 1 km chunk its own mesh', () => {
  const root = new THREE.Group(), B = new Buildings(root), list = [];
  for (let i = 0; i < 60; i++) for (let j = 0; j < 60; j++) list.push({ outer: [[i * 15 + 600, j * 15], [i * 15 + 610, j * 15], [i * 15 + 610, j * 15 + 8], [i * 15 + 600, j * 15 + 8]], holes: [], h: 6, id: i * 100 + j });
  B.set(list);                                                                    // 900 m square across x = 1024: 2 chunks
  assert.equal(B.chunks.size, 2); assert.equal(B.pending, 3600);
  B.build(() => 0, 0);                                                            // zero budget: two buildings, no mesh yet
  assert.equal(root.children.length, 0); assert.equal(B.queue[0].work.i, 2); assert.ok(B.dirty);
  let calls = 1; while (B.queue.length) { B.build(() => 0, 0); calls++; }
  assert.ok(calls >= 3600 / 2, `sliced: ${calls} calls`);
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

test('facadeMaterial: every shader hook lands in three.js Lambert (coats, windows, sky in the glass)', () => {
  const m = facadeMaterial(), L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader };
  m.onBeforeCompile(sh);
  assert.match(sh.vertexShader, /attribute vec4 fac, col, acc, sty, win;[\s\S]*vFac = fac;/);
  for (const q of [/uniform mediump sampler2DArray coatMap, bayMap;/, /texture\(coatMap/, /texture\(bayMap/, /min\(abs\(qx\.x\) \+ abs\(qy\.x\), 0\.1\)\) b = vec4\(0\.5/, /vFac\.w > 0\.0 && vFac\.y < 0\.22/, /if \(cell\.y > vCol\.a - 1\.5 \|\| cell\.y < on - 0\.5\) role = 4\.0;/, /lies = wetP\.w \* smoothstep\(0\.55, 0\.8, dot\(normalize\(vNormal\), viewMatrix\[1\]\.xyz\)\)/, /diffuseColor\.rgb = wall;/, /totalEmissiveRadiance \+= vec3\(1\.0, 0\.56, 0\.22\) \* lamp/, /outgoingLight \+= bGlass/]) assert.match(sh.fragmentShader, q);
  assert.ok(!/\bsin\(/.test(sh.fragmentShader.slice(sh.fragmentShader.indexOf('vec2 coat'), sh.fragmentShader.indexOf('diffuseColor.rgb = wall')).replace(/\/\/.*/g, '')), 'no sin() hashes');
  assert.equal(m.side, THREE.FrontSide, 'every piece is wound to look outwards: the far walls of a house are not painted');
});

test('lit windows: none by day, some at golden hour or under cloud, about half at dusk; the facade reads the shared light', async () => {
  const { windowLight, createScene } = await import('../src/scene.js');
  const m = facadeMaterial(), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  m.onBeforeCompile(sh);
  assert.equal(sh.uniforms.uLit, windowLight, 'one shared uniform: a light change reaches every facade at once');
  // the shader's hash, in JS (float32 like the GPU), over a wall's worth of windows on many walls
  const f = Math.fround, fr = (x) => f(x - Math.floor(x));
  const hash = (cx, cy, z) => { let a = fr(f(f(cx + z) * f(0.1031))), b = fr(f(f(cy + f(z * f(0.37))) * f(0.1031))), c = a; const d = f(a * f(b + 33.33) + b * f(c + 33.33) + c * f(a + 33.33)); a = f(a + d); b = f(b + d); c = f(c + d); return fr(f(f(a + b) * c)); };
  const lit = (u) => { let n = 0, N = 0; for (let w = 0; w < 40; w++) for (let r = 0; r < 4; r++) for (let c = -6; c < 6; c++) { N++; if (hash(c + 6, r, w * 6 + 3) < LIT * u) n++; } return n / N; };
  assert.equal(lit(0), 0);
  assert.match(sh.fragmentShader, new RegExp(`step\\(${LIT.toFixed(2)} \\* uLit, rnd\\)`));
  assert.ok(Math.abs(lit(1) - LIT) < 0.04, `dusk: ${lit(1)}`);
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
  assert.ok(house.roofY > 106 && house.roofY <= 106 + 4 * house.style.pitch + 1e-9, `ridge ${house.roofY}`);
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

test('two houses in one place: the same one twice is left out, a tower stays with its walls clear of the hall\'s, neighbours and rows are untouched', () => {
  const at = (id, x, z, w, d, h) => ({ id, outer: [[x, z], [x + w, z], [x + w, z + d], [x, z + d]], holes: [], h, known: true, colour: null }), hall = at(1, 0, 0, 30, 20, 9), copy = at(2, 0.3, 0, 29.5, 20, 9), part = at(3, 0, 0, 10, 20, 7), tower = at(4, 0, 0, 6, 6, 22), next = at(5, 30, 0, 12, 20, 9), porch = at(6, 25, 14, 12, 12, 4), far = at(7, 400, 0, 10, 10, 6);
  const all = [part, tower, hall, copy, next, porch, far], out = untangle(all), ids = (l) => l.map((b) => b.id).sort().join(); assert.equal(ids(out), '1,4,5,6,7'); assert.equal(ids(untangle([...all].reverse())), ids(out)); for (const b of [hall, next, far]) assert.ok(out.includes(b), 'as it was');
  const t = out.find((b) => b.id === 4); for (const [x, z] of t.outer) assert.ok(x > 0.1 && z > 0.1 && x < 5.9 && z < 5.9 && x > 0 && z > 0, 'inside its own outline'); assert.equal(t.h, 22); assert.ok(Math.abs(ringArea(t.outer)) > 32);
  const p = out.find((b) => b.id === 6); assert.ok(p !== porch && Math.abs(p.outer[0][0] - 25 - BUILDING.APART) < 1e-9); assert.equal(untangle([]).length, 0);
  // a church keeps its roof under a small tower; the low house a tall block stands on gets a flat one, and nothing of it is higher than its walls
  assert.ok(!out.find((b) => b.id === 1).deck); const low = at(8, 100, 0, 14, 12, 7), block = at(9, 102, 0, 9, 11, 16), two = untangle([low, block]), base = two.find((b) => b.id === 8); assert.ok(base.deck && !two.find((b) => b.id === 9).deck && !low.deck);
  const roofed = (b) => { const M = mesh(); return buildingMesh({ ...b }, 0, M); }; assert.equal(roofed(base), 'flat'); assert.notEqual(roofed(low), 'flat');
});

test('no wall comes through the roof, and no gable leaves a gap, where a house on the map is not quite square', () => {
  const skew = [[[0, 0], [12, 0.35], [12, 9], [0, 8.7]], [[0, 0], [6, -0.3], [12, 0], [12, 9], [0, 9]], [[0, 0], [14, 0.2], [14, 6], [6.2, 6], [6, 14], [0, 13.8]]]; let slopes = 0, was = 0;
  for (const place of [ALPS, WEST]) for (const outer of skew) for (let id = 1; id < 24; id++) {
    const b = house({ outer, h: 6, id }), M = mesh(); buildingMesh(b, 0, M, place); if (!b.wings || b.roof === 'flat') continue; const p = b.style.pitch, O = b.style.eave, at = (x, z) => { let y = -Infinity; for (const g of b.wings) { const X = x - g.c[0], Z = z - g.c[1], a = Math.abs(X * g.u[0] + Z * g.u[1]), w = Math.abs(X * g.v[0] + Z * g.v[1]), over = b.roof === 'gable' ? a <= g.hl + O * 0.8 : a <= g.hl + O; if (over && w <= g.hw + O) y = Math.max(y, b.top + (b.roof === 'gable' ? g.hw - w : Math.min(g.hw - w, g.hl - a)) * p); } return y; };
    slopes++; outer.forEach(([x, z], i) => { const [X, Z] = outer[(i + 1) % outer.length]; for (let k = 0; k <= 10; k++) { const qx = x + (X - x) * k / 10, qz = z + (Z - z) * k / 10; if (at(qx, qz) < b.top - 0.02) was++; } });
    for (let i = 0; i < M.pos.length; i += 9) { const T = [0, 3, 6].map((k) => M.pos.slice(i + k, i + k + 3)), e = T[1].map((v, k) => v - T[0][k]), f = T[2].map((v, k) => v - T[0][k]); if (Math.abs(e[2] * f[0] - e[0] * f[2]) > 1e-4) continue;   // (upright ones: the walls)
      for (const [a, c] of [[0, 1], [1, 2], [2, 0]]) for (let k = 0; k <= 4; k++) { const q = T[a].map((v, j) => v + (T[c][j] - v) * k / 4), y = at(q[0], q[2]); assert.ok(q[1] <= y + 0.004, `${b.roof} ${id}: a wall ${(q[1] - y).toFixed(3)} m over the roof`); } }
  }
  assert.ok(slopes > 60 && was > 100, `${slopes} roofs, ${was} spots where a wall as high as before came through`);
});

test('a room behind each pane: its walls stand where the look through the glass says, and it is left out far away', async () => {
  const { ROOM } = await import('../src/buildings.js'), m = facadeMaterial(), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  m.onBeforeCompile(sh); const f = sh.fragmentShader;
  assert.ok(f.includes(`if (bGlass > 0.02 && far < ${ROOM.FAR.toFixed(1)})`), 'only where there is glass, and near'); assert.ok(ROOM.FADE < ROOM.FAR);
  // the shader's way through the room, in JS: from a dot on the pane along d to the first wall
  assert.ok(f.includes('vec3 t3 = (step(0.0, d) * size - at) / (d + vec3(equal(d, vec3(0.0))) * 1e-4)'));
  const hit = (at, d, size) => { const t3 = d.map((v, i) => ((v >= 0 ? size[i] : 0) - at[i]) / (v || 1e-4)), t = Math.min(...t3); return at.map((v, i) => (v + d[i] * t) / size[i]); };
  const size = [3, 2.8, ROOM.DEEP], at = [1.5, 1.4, 0];
  const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-3, `${a} for ${b}`));
  near(hit(at, [0, 0, 1], size), [0.5, 0.5, 1]);                      // straight in: the middle of the back wall
  near(hit(at, [0, 1, 0.2], size), [0.5, 1, 0.28 / ROOM.DEEP]);       // from below: the ceiling, close to the window
  near(hit(at, [0, -1, 0.2], size), [0.5, 0, 0.28 / ROOM.DEEP]);      // from above: the floor
  for (let i = 0; i < 400; i++) { const a = i * 0.7, b = Math.sin(i) * 1.2, d = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.abs(Math.sin(a) * Math.cos(b)) + 0.02], h = hit([(i % 29) / 29 * 3, (i % 23) / 23 * 2.8, 0], d, size); for (const v of h) assert.ok(v > -1e-6 && v < 1 + 1e-6, 'the look never leaves the room'); assert.ok(h.some((v) => v < 1e-6 || v > 1 - 1e-6)); }
  // right along the wall as seen from outside is where the metres along it (fac.x) count up
  const M = mesh(), b = { id: 5, h: 6, outer: [[0, 0], [12, 0], [12, 8], [0, 8]], holes: [] }; buildingMesh(b, 0, M, placeAt(46.5, 10.1)); const g = facadeGeometry(M).toNonIndexed(), P = g.attributes.position, N = g.attributes.normal, F = g.attributes.fac; let seen = 0;
  for (let i = 0; i < P.count; i += 3) { if (Math.abs(N.getY(i)) > 0.01 || !(M.win[i * 4 + 3] > 0)) continue; const n = [N.getX(i), N.getZ(i)], right = [n[1], -n[0]]; for (const [j, k] of [[i, i + 1], [i + 1, i + 2]]) { const along = (P.getX(k) - P.getX(j)) * right[0] + (P.getZ(k) - P.getZ(j)) * right[1]; assert.ok(Math.abs(along - (F.getX(k) - F.getX(j))) < 0.08, `${along} of ${F.getX(k) - F.getX(j)}`); } seen++; }
  assert.ok(seen >= 8);
});

// Jan 2 2027: a trail at Hafjell ran for 60 m through a hotel, and every rider came to a stop at its wall
test('a house in the middle of a bike trail is out of its way; one beside it, at its end, or on a path or a road stays', () => {
  const at = (id, x, z, w, d) => ({ id, outer: [[x, z], [x + w, z], [x + w, z + d], [x, z + d]], holes: [], h: 6 }), on = at(1, -5, 40, 10, 60), beside = at(2, 0.6, 120, 8, 10), door = at(3, -5, 196, 10, 10), list = [on, beside, door], trail = (pts, kind = 'mtb') => ({ kind, pts: pts.map(([x, z]) => ({ x, z })) }), ids = (l, T) => ridThrough(l, new TrailIndex(T)).map((r) => r.b.id);
  assert.deepEqual(ids(list, [trail([[0, 0], [0, 200]])]), [1]); assert.deepEqual(ids(list, [trail([[0, 200], [0, 110], [0, 0]])]), [1], 'whichever way it runs');
  assert.equal(ids(list, [trail([[0, 0], [0, 200]], 'path'), trail([[0, 0], [0, 200]], 'track')]).length, 0); assert.deepEqual(ids(list, [trail([[0, 30], [0, 52]])]), [1], 'well into it, where a trail is in pieces'); assert.equal(ids(list, [trail([[0, 30], [0, 40 + THROUGH.END - 1]])]).length, 0, 'it ends at the door');
  assert.deepEqual(ids([at(9, 0, 0, 1.2, 30)], [trail([[-20, 15], [20, 15]])]), [9], 'a wall across it'); assert.equal(ids([], [trail([[0, 0], [0, 9]])]).length, 0);
  // through its middle: left out. Past its corner: it ends beside the trail, and nothing of it is nearer than ROOM
  const same = [trail([[0, 0], [0, 200]])]; assert.deepEqual(freeTrails(list, new TrailIndex(same)).map((b) => b.id), [2, 3]); assert.equal(freeTrails([beside, door], new TrailIndex(same)).length, 2);
  const lodge = at(5, 0, 0, 40, 38), past = [trail([[-10, 8], [18, -6]]), trail([[36, -5], [36, 60]])], left = freeTrails([lodge], new TrailIndex(past)); assert.equal(left.length, 1); assert.equal(ridThrough(left, new TrailIndex(past)).length, 0);
  const A = Math.abs(ringArea(left[0].outer)); assert.ok(A > 0.6 * 40 * 38 && A < 40 * 38, `${A}`); for (const [x] of left[0].outer) assert.ok(x < 36 - THROUGH.ROOM + 1e-6); for (const [x, z] of left[0].outer) assert.ok(((x + 10) * 14 + (z - 8) * 28) / Math.hypot(14, 28) > THROUGH.ROOM - 1e-6, 'room beside the trail');
  assert.equal(lodge.outer.length, 4, 'the map\'s own stays as it was'); assert.equal(cutBack({ ...lodge, holes: [[[5, 5], [6, 5], [6, 6]]] }, [[1, 1], [9, 1]]), null);
});

test('no tree stands within a porch\'s depth of a wall, whatever side, and the garden past it is free for them', async () => {
  const { PORCH } = await import('../src/house-dress.js'), B = new Buildings(new THREE.Group()); assert.equal(B.walled(0, 0), false, 'no houses yet');
  B.set([{ id: 5, outer: [[0, 0], [10, 0], [10, 8], [0, 8]], holes: [], h: 6 }]);
  for (const [x, z] of [[5, 4], [5, -1.5], [5, 9.6], [-1.6, 4], [11.7, 4], [-1, -1]]) assert.ok(B.walled(x, z), `${x}, ${z}`);
  for (const [x, z] of [[5, -2.6], [5, 10.8], [-2.6, 4], [12.7, 4], [400, 4]]) assert.ok(!B.walled(x, z), `${x}, ${z}`);
  assert.ok(BUILDING.TRUNK > PORCH.DEEP + PORCH.STEP + 0.5, 'a trunk half a metre thick clears the step');
  const src = (await import('node:fs')).readFileSync(new URL('../src/world.js', import.meta.url), 'utf8'); assert.equal(src.split('this.buildings.walled(x, z)').length, 3, 'the trees of the photo and those of the woods');
});
