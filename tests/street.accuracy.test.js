// What stands along a village's roads (src/street.js, src/cars.js): parked cars in the bays painted for them, at the kerb and in
// drives, as solid as they look; street lamps; and the gardens round the houses (Buildings.yard, World.mown).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { BODY, carBody } from '../src/carbody.js';
import { CARS, KINDS, carShape, carBlock, bikesShape, softGeometry, bikeWheel } from '../src/cars.js';
import { Shape } from '../src/lifts.js';
import { PAINT_VERT_PARS, WHEEL_NORMAL, PAINT_VERT, PAINT_FRAG_PARS, PAINT_FUNCS, PAINT_COLOUR, PAINT_LIGHT } from '../src/carpaint.js';
import { STREET, planStreet, Street, carMaterial, lampShape } from '../src/street.js';
import { ROAD, layRoads, RoadIndex, roadMesh, roadGeo, roadMaterial } from '../src/roads.js';
import { yardsOf, Buildings, BUILDING } from '../src/buildings.js';
import { windowLight } from '../src/scene.js';

const road = (o) => ({ cls: 'minor', w: 5.5, paved: true, bridge: false, lined: false, lot: false, pts: [[0, 0], [200, 0]], ...o }), LOT = { cls: 'service', w: ROAD.AISLE + 2 * ROAD.BAY, lot: true };
const open = { yard: () => 2, free: () => true };

test('four kinds of car, real sizes, lighter the further off they are', () => {
  for (const k of KINDS) {
    const C = CARS[k], n = [carShape(k), carShape(k, true), carBlock(k)].map(({ S }, far) => { const lo = [9, 9, 9], hi = [-9, -9, -9]; S.pos.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); }); assert.ok(Math.abs(hi[2] - lo[2] - C.L) < 0.25, `${k} ${(hi[2] - lo[2]).toFixed(2)} m long`); assert.ok(hi[0] - lo[0] > C.W - 0.12 && hi[0] - lo[0] < C.W + 0.5); assert.ok(hi[1] > C.H - 0.06 && hi[1] < C.H + 0.3, `${k} ${hi[1].toFixed(2)} m high`); assert.ok(far === 2 ? lo[1] < 0.31 : lo[1] > -0.09 && lo[1] < 0.01, 'its wheels on the ground (the dark of the arches just under it); the block from afar down to the sill'); return S.pos.length / 9; });
    assert.ok(n[0] < 1000 && n[1] <= 280 && n[2] === 20, n.join(' ')); assert.ok(C.L > 4 && C.L < 6 && C.W < ROAD.STALL - 0.4, 'fits its bay');
    const g = softGeometry(carShape(k)), N = g.attributes.normal; let odd = 0; for (let i = 0; i < N.count; i++) if (Math.abs(Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) - 1) > 1e-3) odd++; assert.ok(odd <= 6, 'two faces on the roof line have no size and so no side'); assert.equal(g.attributes.tinted.count, N.count);
    if (C.bikes) assert.ok(bikesShape(k).S.pos.length > 900);
  }
  // the skin looks outwards: from a car's middle every painted side faces away
  const { S, skin } = carShape('hatch'); let out = 0, all = 0; for (let i = 0; i < skin * 3; i += 9) { const p = S.pos.slice(i, i + 9), a = [p[3] - p[0], p[4] - p[1], p[5] - p[2]], b = [p[6] - p[0], p[7] - p[1], p[8] - p[2]], n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], m = [(p[0] + p[3] + p[6]) / 3, (p[1] + p[4] + p[7]) / 3 - 0.7, (p[2] + p[5] + p[8]) / 3 * 0.4]; if (Math.hypot(...n) < 1e-7) continue; all++; if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] > 0) out++; } assert.ok(out / all > 0.97, `${out} of ${all}`);
});

test('the car you stand beside: the same car, all of it; its arches clear of the wheels, its lamps and glass where they belong', () => {
  const size = (P) => { const lo = [9, 9, 9], hi = [-9, -9, -9]; P.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); }); return [lo, hi]; };
  for (const k of KINDS) {
    const C = CARS[k], { S, skin } = carBody(k), n = S.pos.length / 9, [a0, a1] = size(S.pos), [b0, b1] = size(carShape(k).S.pos); assert.ok(n > 1800 && n < BODY.LIMIT, `${k}: ${n} triangles`); assert.ok(S.pos.every(Number.isFinite));
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(a0[i] - b0[i]) < 0.1 && Math.abs(a1[i] - b1[i]) < 0.1, `${k} is as big as from further off: ${a0} ${a1} / ${b0} ${b1}`); assert.ok(Math.abs(a0[1]) < 0.012, 'on the ground');
    // no paint inside a wheel's own circle, and every painted side looks away from the middle
    let out = 0, all = 0; const seen = {}; for (let i = 0; i < skin; i += 3) { const p = S.pos.slice(i * 3, i * 3 + 9), m = [0, 1, 2].map((j) => (p[j] + p[j + 3] + p[j + 6]) / 3), col = S.col[i]; if (col === '#0c0d0e') continue; seen[col] = [Math.min(seen[col]?.[0] ?? 9, m[1]), Math.max(seen[col]?.[1] ?? -9, m[1])];
      if (Math.abs(m[0]) > C.W / 2 - 0.2 && m[1] > 0.06) for (const z of C.axles) assert.ok(Math.hypot(m[1] - C.wheel, m[2] - z) > C.wheel, `${k}: body in the wheel at ${m}`);
      const u = [p[3] - p[0], p[4] - p[1], p[5] - p[2]], v = [p[6] - p[0], p[7] - p[1], p[8] - p[2]], q = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if (Math.hypot(...q) < 1e-6 || Math.abs(m[0]) > C.W / 2 + 0.03) continue;   // (its mirrors are bodies of their own)
      all++; if (q[0] * m[0] + q[1] * (m[1] - 0.7) + q[2] * m[2] * 0.4 > 0) out++; }
    assert.ok(out / all > 0.96, `${k}: ${out} of ${all} look out`); assert.ok(seen['#1c242b'][0] > 0.8, 'glass over the doors'); assert.ok(seen['#dfe3e2'][0] > 0.45 && seen['#dfe3e2'][1] < 1.2 && seen['#8f1512'][1] < 1.4, 'lamps at their height');
    // mirrored: what is on one side is on the other
    let x = 0; for (let i = 0; i < skin * 3; i += 3) x += S.pos[i]; assert.ok(Math.abs(x) / skin < 1e-3, `${x}`);
  }
});

test('a car park: every car stands in the middle of a painted bay, across the lane, none in the lane; some are full, some are not', () => {
  const shares = []; for (let k = 0; k < 40; k++) {
    const r = layRoads([road({ ...LOT, pts: [[k * 300, 7], [k * 300 + 120, 7 + k]] })])[0], p = planStreet(r, open), dx = 120 / Math.hypot(120, k), dz = k / Math.hypot(120, k);
    for (const c of p.cars) { const x = c.x - k * 300, z = c.z - 7, s = x * dx + z * dz, lat = Math.abs(z * dx - x * dz), bay = s / ROAD.STALL; assert.ok(Math.abs(bay - Math.floor(bay) - 0.5) < 1e-6, 'between two lines'); assert.ok(lat - CARS[c.kind].L / 2 > ROAD.AISLE / 2 - 0.65 && lat + CARS[c.kind].L / 2 < r.w / 2 + 0.8, `${lat.toFixed(2)} m from the middle`); assert.ok(Math.abs(Math.sin(c.yaw) * dx + Math.cos(c.yaw) * dz) < 0.06, 'square to the lane'); }
    shares.push(p.cars.length / (2 * 118 / ROAD.STALL)); assert.equal(planStreet(r, { ...open, yard: () => 0 }).lamps.length, 0, 'dark out in the woods');
    // its lamps: along one side, evenly spaced, on a line between two bays at their far end, the arm over the cars
    assert.ok(p.lamps.length >= 4, `${p.lamps.length}`); const side = new Set(); let was = null; for (const l of p.lamps) { const x = l.x - k * 300, z = l.z - 7, s = x * dx + z * dz, lat = z * dx - x * dz, line = s / ROAD.STALL; side.add(Math.sign(lat)); assert.ok(Math.abs(line - Math.round(line)) < 1e-6); assert.ok(Math.abs(Math.abs(lat) - r.w / 2 + 0.15) < 1e-6 && (l.dx * -dz + l.dz * dx) * lat < 0); if (was != null) assert.ok(Math.abs(s - was - STREET.LAMP.BAYS * ROAD.STALL) <= ROAD.STALL + 1e-6); was = s; assert.equal(l.k, STREET.LAMP.LOT);
      for (const c of p.cars) assert.ok(Math.hypot(c.x - l.x, c.z - l.z) > STREET.CLEAR, 'in no car'); } assert.equal(side.size, 1);
  }
  assert.ok(Math.min(...shares) < 0.4 && Math.max(...shares) > 0.7, `${Math.min(...shares).toFixed(2)} .. ${Math.max(...shares).toFixed(2)} full`);
  assert.match(roadShader(), new RegExp(`fract\\(s \\* ${(1 / ROAD.STALL).toFixed(5).replace('.', '\\.')}\\)`), 'the lines are painted as far apart'); assert.match(roadShader(), new RegExp(`smoothstep\\(${(ROAD.AISLE / 2).toFixed(2)}, `));
});
const roadShader = () => { const L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; roadMaterial().onBeforeCompile(sh); return sh.fragmentShader; };

test('the wide tarmac of a car park follows the ground across too, and only car parks get lines', () => {
  const hump = (x, z) => 3 * Math.exp(-z * z / 20), g = roadGeo(), [r] = layRoads([road({ ...LOT, pts: [[0, 0], [30, 0]] })]); assert.ok(roadMesh(r, hump, g)); let top = 0; for (let i = 0; i < g.pos.length; i += 3) if (Math.abs(g.pos[i + 2]) < 0.1 && g.pos[i] > 1 && g.pos[i] < 29) top = Math.max(top, g.pos[i + 1]); assert.ok(top > 3, `over the hump: ${top}`);
  for (let i = 0; i < g.idx.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((q) => g.pos[g.idx[i + k] * 3 + q])), y = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]); assert.ok(y > -1e-6, 'faces the sky'); }
  // the grain lies on the ground as it is, round the ends too: as far along and across in the picture as on the ground
  const flat = roadGeo(); roadMesh(r, () => 0, flat); for (let i = 0; i < flat.pos.length / 3; i++) { const o = i * 4, edge = Math.hypot(flat.side[o], flat.side[o + 1], flat.side[o + 2]) > 0; assert.ok(Math.abs(flat.rd[o + 1] - flat.pos[i * 3]) < 1e-6 && Math.abs((edge ? flat.rd[o] : flat.side[o + 3]) - flat.pos[i * 3 + 2]) < 1e-6, `corner ${i}`); }
  assert.ok(g.look.filter((_, i) => i % 4 === 3).every((v) => v === 255)); const h = roadGeo(); roadMesh(layRoads([road({ pts: [[0, 0], [30, 0]] })])[0], () => 0, h); assert.ok(h.look.filter((_, i) => i % 4 === 3).every((v) => v === 0));
});

test('kerbs and drives: only where houses are, along the road and leaving it room; lamps evenly spaced beside it, their arms over it', () => {
  const [r] = layRoads([road({ pts: [[0, 0], [240, 0]] })]), out = planStreet(r, { ...open, yard: () => 0 }); assert.equal(out.cars.length + out.lamps.length, 0, 'none in the wild');
  let cars = 0; for (let k = 0; k < 30; k++) { const q = layRoads([road({ pts: [[0, k * 50], [240, k * 50]] })])[0], p = planStreet(q, open); cars += p.cars.length; for (const c of p.cars) { assert.ok(Math.abs(Math.cos(c.yaw)) < 1e-6, 'along the road'); assert.ok(Math.abs(c.z - k * 50) - CARS[c.kind].W / 2 > 0.75, 'the other half stays free'); } const X = p.lamps.map((l) => l.x).sort((a, b) => a - b); for (let i = 1; i < X.length; i++) assert.ok(Math.abs(X[i] - X[i - 1] - STREET.LAMP.EVERY) < 1e-6); assert.ok(X.length >= 6); for (const l of p.lamps) { assert.ok(Math.abs(l.z - k * 50) > 2.75, 'off the tarmac'); assert.ok((l.z - k * 50) * l.dz < 0 && Math.abs(l.dx) < 1e-9, 'its arm reaches over the road'); } }
  assert.ok(cars / 30 > 5 && cars / 30 < 16, `${cars / 30} a street`);
  let drives = 0; for (let k = 0; k < 100; k++) { const p = planStreet(layRoads([road({ cls: 'service', w: 3.5, pts: [[0, k * 20], [0, k * 20 + 15]] })])[0], { yard: (x, z) => (z > k * 20 + 9 ? 2 : 0), free: open.free }); assert.ok(p.cars.length < 2 && !p.lamps.length); if (p.cars.length) { drives++; assert.ok(p.cars[0].z > k * 20 + 9); } } assert.ok(Math.abs(drives / 100 - STREET.DRIVE) < 0.16, `${drives} of 100`);
  for (const o of [{ bridge: true }, { paved: false }]) assert.equal(planStreet(road(o), open).cars.length, 0);
});

test('nobody parks on a trail, in a house, on another road\'s lane or on top of another; the same cars in every game', () => {
  const roads = layRoads([road({ ...LOT, pts: [[0, 0], [90, 0]] }), road({ ...LOT, pts: [[0, 10], [90, 10]] }), road({ pts: [[45, -60], [45, 60]] })]), ix = new RoadIndex(roads), root = new THREE.Group();
  const make = () => new Street(new THREE.Group(), { roads: { list: roads }, region: 'west', yard: () => 2, ground: () => 5, other: (x, z, r, w) => ix.at(x, z, w, r.id, true), free: (x, z, w) => Math.abs(x - 20) > 1 + w }), all = (S) => [...S.plans.values()].flatMap((p) => p.cars);
  const S = make(); for (let i = 0; i < 40; i++) S.update(30, 0, 50); const cars = all(S); assert.ok(cars.length > 15, `${cars.length} cars`);
  for (const c of cars) { assert.ok(Math.abs(c.x - 20) > 2, 'the trail stays free'); const o = ix.at(c.x, c.z, 0, roads.find((r) => r.lot && Math.abs(Math.abs(c.z - r.pts[0][1]) - 5.1) < 0.2)?.id ?? -9, true); if (Math.abs(c.x - 45) > 6) assert.ok(!o || !o.lot || Math.abs(c.z - 5) > 9, 'nor in the next lane'); for (const d of cars) if (d !== c) assert.ok(Math.hypot(c.x - d.x, c.z - d.z) > 2, 'not in one another'); }
  const T = make(); for (let i = 0; i < 40; i++) T.update(60, 5, 50); const key = (c) => `${c.x.toFixed(3)} ${c.z.toFixed(3)} ${c.kind} ${c.tint}`, a = new Set(cars.map(key)), b = all(T).map(key); assert.ok(b.filter((k) => a.has(k)).length >= b.length * 0.9, 'as good as the same wherever you came from');
  // the lamps between the two rows stand in no car of either
  const lamps = [...S.plans.entries()].filter(([r]) => r.lot).flatMap(([, p]) => p.lamps); assert.ok(lamps.length >= 3 && lamps.every((l) => cars.every((c) => Math.hypot(c.x - l.x, c.z - l.z) >= STREET.CLEAR)), `${lamps.length}`); for (const l of lamps) assert.ok(S.beside(l.x + 1, l.z, 1.1)); assert.ok(!S.beside(-500, 0, 5));
  // solid: inside its outline and below its roof, and nowhere else
  const c = cars[0]; assert.ok(S.hit(c.x, c.y + 0.5, c.z) && !S.hit(c.x, c.y + 3.5, c.z) && !S.hit(20, 5.5, 0)); for (const q of [0.45, 0.55]) assert.equal(S.hit(c.x + Math.sin(c.yaw) * CARS[c.kind].L * q, c.y + 0.5, c.z + Math.cos(c.yaw) * CARS[c.kind].L * q) && cars.length > 0, q < 0.5 || cars.some((d) => d !== c && Math.hypot(d.x - c.x - Math.sin(c.yaw) * CARS[c.kind].L * q, d.z - c.z - Math.cos(c.yaw) * CARS[c.kind].L * q) < 2.6 && S.hit(c.x + Math.sin(c.yaw) * CARS[c.kind].L * q, c.y + 0.5, c.z + Math.cos(c.yaw) * CARS[c.kind].L * q)));
});

test('cars stand on their wheels on a slope, none where it is steep; the ground may come late; lamps shine only when windows do', () => {
  const roads = layRoads([road({ ...LOT, pts: [[0, 0], [90, 0]] }), road({ pts: [[0, 60], [200, 60]] })]), at = { k: 0.1, in: false }, root = new THREE.Group(), S = new Street(root, { roads: { list: roads }, region: 'alps', yard: () => 2, ground: (x) => (at.in ? x * at.k : null), other: () => null, free: () => true }), n = (k) => (S.sets.get(k) || { n: 0 }).n;
  for (let i = 0; i < 5; i++) S.update(20, 10, 50); assert.equal(S.plans.size, 0, 'waits for the ground'); at.in = true; for (let i = 0; i < 200; i++) S.update(20, 10, 50); assert.equal(S.plans.size, roads.length);
  const cars = [...S.plans.values()].flatMap((p) => p.cars), e = new THREE.Vector3(); assert.ok(cars.length > 5); for (const c of cars) { e.setFromMatrixColumn(c.m, 1); assert.ok(Math.abs(e.x + 0.1 / Math.hypot(1, 0.1)) < 0.02 && e.y > 0.99, 'upright to the slope'); assert.ok(Math.abs(c.y - c.x * 0.1 - ROAD.LIFT) < 0.2); assert.ok(Math.abs(c.m.determinant() - 1) < 1e-6, 'neither stretched nor turned inside out'); }
  const was = windowLight.value; try { windowLight.value = 0; S.last = null; S.update(20, 30, 5); assert.ok(n('lamp') > 3); assert.equal(n('lamp glow'), 0); windowLight.value = 1; S.update(20, 30, 5); assert.equal(n('lamp glow'), n('lamp')); } finally { windowLight.value = was; }
  S.update(5000, 0, 5); S.update(5000, 0, 5); for (const s of S.sets.values()) assert.equal(s.im.visible, false, 'nothing drawn from afar');
  at.k = 0.4; const T = new Street(new THREE.Group(), { ...S.o }); for (let i = 0; i < 5; i++) T.update(20, 10, 50); assert.equal([...T.plans.values()].flatMap((p) => p.cars).length, 0, 'too steep to park'); S.dispose(); assert.equal(root.children.length, 0); assert.ok(lampShape().pos.length / 9 < 160);
});

test('car paint: the shader hooks land', () => {
  const L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; carMaterial().onBeforeCompile(sh); for (const w of [PAINT_VERT_PARS, WHEEL_NORMAL, PAINT_VERT]) assert.ok(sh.vertexShader.includes(w)); for (const w of [PAINT_FRAG_PARS, PAINT_FUNCS, PAINT_COLOUR, PAINT_LIGHT]) assert.ok(sh.fragmentShader.includes(w)); assert.ok(sh.fragmentShader.indexOf(PAINT_COLOUR) < sh.fragmentShader.indexOf(PAINT_LIGHT)); assert.match(sh.vertexShader, /mix\(color, instanceColor\.rgb, step\(0\.75, tinted\)\)/);
});

test('gardens: within 9 m of a house, its street within 26 m, nothing beyond, and quick to ask', () => {
  const b = (x, z) => ({ outer: [[x, z], [x + 10, z], [x + 10, z + 8], [x, z + 8]], h: 6, holes: [], id: x * 7 + z }), Y = new Buildings(new THREE.Group()); assert.equal(Y.yard(0, 0), 0); Y.set([b(0, 0), b(300, 40)]); const [r2, r1] = BUILDING.YARD, c = BUILDING.YARD_CELL;
  assert.equal(Y.yard(5, 4), 2); assert.equal(Y.yard(5, 8 + r2 - 1), 2); assert.equal(Y.yard(5, 8 + r2 + c + 1), 1); assert.equal(Y.yard(5, 8 + r1 + c + 1), 0); assert.equal(Y.yard(150, 20), 0); assert.equal(Y.yard(304, 44), 2); assert.equal(Y.yard(-900, 9000), 0); assert.equal(yardsOf([]), null);
  const many = Array.from({ length: 6000 }, (_, i) => b((i % 80) * 60, Math.floor(i / 80) * 60)), t = performance.now(); yardsOf(many); assert.ok(performance.now() - t < 150);
});

test('a car throws the shadow of a plainer one: only that goes through the shadow pass, and it has the same outline', async () => {
  const { withPlain, castPlain } = await import('../src/nearcast.js'), { carBody } = await import('../src/carbody.js'), { carShape, softGeometry, KINDS } = await import('../src/cars.js');
  for (const k of KINDS) for (const body of [carShape(k), carBody(k)]) {
    const own = softGeometry(body), n = own.attributes.position.count, was = own.attributes.position.array.slice(), plain = softGeometry(carShape(k, true)), m = plain.attributes.position.count, g = withPlain(own, plain), mesh = castPlain(new THREE.InstancedMesh(g, null, 1));
    assert.deepEqual([g.drawRange.start, g.drawRange.count], [0, n]); mesh.onBeforeShadow(null, mesh, null, null, g); assert.deepEqual([g.drawRange.start, g.drawRange.count], [n, m]); assert.ok(m * 2 < n, `${m} for ${n}`); mesh.onAfterShadow(null, mesh, null, null, g); assert.deepEqual([g.drawRange.start, g.drawRange.count], [0, n]);
    const P = g.attributes.position; assert.equal(P.count, n + m); assert.deepEqual(P.array.slice(0, n * 3), was); assert.deepEqual(P.array.slice(n * 3), plain.attributes.position.array);
    for (const a of Object.values(g.attributes)) assert.equal(a.count, n + m);
    const box = (a, b) => { const B = new THREE.Box3(), v = new THREE.Vector3(); for (let i = a; i < b; i++) B.expandByPoint(v.fromBufferAttribute(P, i)); return B; }, A = box(0, n), S = box(n, n + m);
    assert.ok(Math.abs(A.max.y - S.max.y) < 0.26 && Math.abs(A.min.y - S.min.y) < 0.08 && Math.abs(A.max.z - S.max.z) < 0.12 && Math.abs(A.min.z - S.min.z) < 0.12 && Math.abs(A.max.x - S.max.x) < 0.2, `${k}: ${JSON.stringify([A, S])}`);
  }
});

test('a bike\'s wheel on a rack: a ring without a gap, every side of it looking out, in the plane it is meant to stand in', () => {
  { const n = (f) => bikesShape('wagon', f).S.pos.length, far = new Shape(); bikeWheel(far, 0, 1, 0, 0, false); assert.ok(n(false) * 2.5 < n(true)); const y = far.pos.filter((_, i) => i % 3 === 1); assert.ok(Math.abs(Math.max(...y) - 1.377) < 0.02 && Math.abs(Math.min(...y) - 0.623) < 0.02, 'the far wheel is as big'); }
  for (const along of [0, 2]) {
    const S = new Shape(); bikeWheel(S, 1, 2, 3, along); const n = 20 * 5 * 2, edges = new Map(), key = (p) => p.map((v) => Math.round(v * 1e4)).join(); let out = 0;
    for (let i = 0, t = 0; t < n; i += 9) { if (S.col[i / 3] !== '#17181a') continue; t++; const p = [0, 3, 6].map((k) => S.pos.slice(i + k, i + k + 3)); for (let k = 0; k < 3; k++) { const e = [key(p[k]), key(p[(k + 1) % 3])].join('|'); edges.set(e, (edges.get(e) || 0) + 1); }
      const u = p[1].map((v, k) => v - p[0][k]), w = p[2].map((v, k) => v - p[0][k]), q = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], m = [0, 1, 2].map((k) => (p[0][k] + p[1][k] + p[2][k]) / 3 - [1, 2, 3][k]), h = Math.hypot(m[along], m[1]), c = [0, 0, 0]; c[along] = m[along] * 0.35 / h; c[1] = m[1] * 0.35 / h; if (q.reduce((a, v, k) => a + v * (m[k] - c[k]), 0) > 0) out++; }
    for (const [e, k] of edges) assert.equal(k, 1, e); for (const e of edges.keys()) assert.ok(edges.has(e.split('|').reverse().join('|')), 'closed'); assert.equal(out, n);
    const flat = along ? 0 : 2, mid = along ? 1 : 3, ax = [(flat + 1) % 3, (flat + 2) % 3]; let rim = 0; for (let i = 0; i < 20 * 14 * 9 * 2 && i < S.pos.length; i += 9) { if (S.col[i / 3] !== '#a9aeb2' || rim >= 80) continue; rim++; const p = S.pos.slice(i, i + 9), k = (p[3 + ax[0]] - p[ax[0]]) * (p[6 + ax[1]] - p[ax[1]]) - (p[3 + ax[1]] - p[ax[1]]) * (p[6 + ax[0]] - p[ax[0]]); assert.ok(k * (p[flat] - mid) > 0, 'the rim is seen from outside'); } assert.equal(rim, 80); for (let i = flat; i < S.pos.length; i += 3) assert.ok(Math.abs(S.pos[i] - mid) < 0.06);
  }
});

test('a car\'s face close up: lamps and lenses at the front, tail lamps behind, both the same left and right, plates in the middle, the grille set back', async () => {
  const { carBody } = await import('../src/carbody.js'), { PAINT_COLOUR } = await import('../src/carpaint.js'), WHITE = '#ffffff', LAMP = '#dfe3e2', TAIL = '#8f1512', PLATE = '#d9d8d0';
  for (const k of KINDS) {
    const { S } = carBody(k), at = CARS[k].at, T = at[0][0], N = at[at.length - 1][0], of = (c) => { const a = []; for (let i = 0; i < S.col.length; i++) if (S.col[i] === c) a.push(S.pos.slice(i * 3, i * 3 + 3)); return a; };
    const lens = of(WHITE), lamp = of(LAMP), tail = of(TAIL), plate = of(PLATE), y = (a) => a.map((p) => p[1]), lo = (a) => Math.min(...a), hi = (a) => Math.max(...a);
    for (const [name, a] of [['lens', lens], ['lamp', lamp], ['tail', tail], ['plate', plate]]) { assert.ok(a.length, `${k}: no ${name}`); const id = ([x, h, z], m) => [x * m, h, z].map((v) => Math.round(v * 1e3) + 0).join(), all = new Set(a.map((p) => id(p, 1))); assert.ok(a.every((p) => all.has(id(p, -1))), `${k}: ${name} left and right`); }
    assert.ok(lens.every((p) => p[2] > N - 0.45) && lamp.every((p) => p[2] > N - 0.5), `${k}: lamps in front`); assert.ok(tail.every((p) => p[2] < T + 0.35), `${k}: tail lamps behind`);
    assert.ok(lo(y(lens)) > lo(y(lamp)) - 0.02 && hi(y(lens)) < hi(y(lamp)) + 0.02, `${k}: the lenses are in the lamps`); assert.ok(lo(y(lamp)) > 0.45 && hi(y(lamp)) < 1.25, `${k}: lamps ${lo(y(lamp))} to ${hi(y(lamp))} m up`);
    assert.ok(plate.some((p) => p[2] > N - 0.1) && plate.some((p) => p[2] < T + 0.1) && plate.every((p) => Math.abs(p[0]) < 0.27 && p[1] > 0.25 && p[1] < 1.3), `${k}: a plate at each end`);
    // a slatted grille stands back from the nose; the body never does
    let front = -9; const dark = []; for (let i = 0; i < S.col.length; i++) { const [x, , z] = S.pos.slice(i * 3, i * 3 + 3); if (Math.abs(x) > 0.02 || z < N - 0.2) continue; if (S.col[i] === '#141517') dark.push(z); else if (!/d9d8d0|0c0d0e|3c4043/.test(S.col[i])) front = Math.max(front, z); } assert.ok(dark.length && hi(dark) < front - 0.02, `${k}: grille ${hi(dark)}, nose ${front}`);
  }
  // the shader tells a lens from the hollow it is in by its blue
  const cut = Number(/diffuseColor\.b > ([\d.]+) \?/.exec(PAINT_COLOUR)[1]), blue = (c) => new THREE.Color(c).b; assert.ok(blue(WHITE) > cut && blue(LAMP) < cut - 0.05, `${blue(LAMP)} | ${cut}`);
});
