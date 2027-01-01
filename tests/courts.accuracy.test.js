// Courts, pitches and playgrounds (src/courts.js): the right ones from the map, in their real sizes, whole across a tile's rim, clear of
// trails and houses, with nets and fences where one runs into them and nothing growing on them
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { COURT, FLOORS, TOYS, Courts, buildFloor, buildStands, courtsFromTile, fenceOf, fitCourts, floorGeo, floorMaterial, hull, inBox, joinCourts, levelEnough, netMaterial, planCourts, planToys, tightBox } from '../src/courts.js';
import { makeFrame, lonToPx, latToPx } from '../src/geo.js';
import { ringArea } from '../src/water.js';

const flat = () => 100, turn = (pts, a, x = 0, z = 0) => pts.map(([p, q]) => [x + p * Math.cos(a) - q * Math.sin(a), z + p * Math.sin(a) + q * Math.cos(a)]);
const box = (l, w, a = 0, x = 0, z = 0) => turn([[-l / 2, -w / 2], [l / 2, -w / 2], [l / 2, w / 2], [-l / 2, w / 2]], a, x, z), near = (a, b, e = 0.02) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
const ground = (ring, id = 7, o = {}) => ({ ring, play: false, cut: false, tile: 'a', id, ...o }), says = (kind, x = 0, z = 0) => ({ kind, x, z });

test('what the tile says: pitches and playgrounds as shapes, the sport as a dot; what lies wholly in the rim is the next one\'s', () => {
  const lat = 46.5, lon = 10.1, z = 14, tx = Math.floor(lonToPx(lon, z) / 256), ty = Math.floor(latToPx(lat, z) / 256), frame = makeFrame(lat, lon), E = 4096, sq = (x, y, l, w) => [[x, y], [x + l, y], [x + l, y + w], [x, y + w], [x, y]];
  const f = (cls, g) => ({ type: 3, tags: { class: cls }, geom: [g] }), poi = (cls, sub, x, y) => ({ type: 1, tags: { class: cls, subclass: sub }, geom: [[[x, y]]] });
  const got = courtsFromTile({ landuse: { extent: E, features: [f('pitch', sq(1000, 1000, 90, 45)), f('playground', sq(2000, 2000, 60, 60)), f('school', sq(500, 500, 60, 60)), f('pitch', sq(4080, 100, 60, 40)), f('pitch', sq(4100, 300, 40, 40)), f('pitch', sq(1000, 1000, 90, 45).reverse())] }, poi: { extent: E, features: [poi('pitch', 'tennis', 1040, 1020), poi('pitch', 'cricket', 1, 1), poi('shop', 'tennis', 5, 5), poi('pitch', 'soccer', -4, 9)] } }, z, tx, ty, frame);
  assert.deepEqual(got.grounds.map((g) => [g.play, g.cut]), [[false, false], [true, false], [false, true]]); assert.deepEqual(got.sports.map((s) => s.kind), ['tennis']); assert.equal(got.grounds[0].ring.length, 4); assert.ok(inBox(tightBox(got.grounds[0].ring), got.sports[0].x, got.sports[0].z)); assert.equal(new Set(got.grounds.map((g) => g.id)).size, 3);
  assert.deepEqual(courtsFromTile({}, z, tx, ty, frame), { grounds: [], sports: [] });
});
test('a ground on the rim of two tiles is one ground of its whole size; two beside each other stay two', () => {
  const whole = box(100, 60, 0.4), a = { ...ground(box(70, 60, 0.4, -15 * Math.cos(0.4), -15 * Math.sin(0.4))), cut: true }, b = { ...ground(box(50, 60, 0.4, 25 * Math.cos(0.4), 25 * Math.sin(0.4))), cut: true, tile: 'b' }, J = joinCourts([a, b]);
  assert.equal(J.length, 1); near(Math.abs(ringArea(J[0].ring)), Math.abs(ringArea(whole)), 1); const B = tightBox(J[0].ring); near(B.hl, 50, 0.1); near(B.hw, 30, 0.1); near(Math.abs(B.u[0]), Math.cos(0.4));
  assert.equal(joinCourts([a, { ...b, tile: 'a' }]).length, 2, 'both of one tile'); assert.equal(joinCourts([a, { ...b, ring: box(50, 60, 0.4, 25 * Math.cos(0.4) - 60 * Math.sin(0.4) * 0.9, 25 * Math.sin(0.4) + 60 * Math.cos(0.4) * 0.9) }]).length, 2, 'one beside the other');
  assert.equal(hull([[0, 0], [2, 0], [1, 0.5], [2, 2], [0, 2], [1, 1]]).length, 4);
});
test('courts in their real sizes, as many as there is room for, and the ground round them', () => {
  const one = (l, w, kind, a = 0.3, o) => planCourts([ground(box(l, w, a))], kind ? [says(kind)] : [], o)[0], T = one(36, 18, 'tennis'); assert.equal(T.courts.length, 1); near(T.courts[0].hl * 2, 23.77); near(T.courts[0].hw * 2, 10.97); near(T.hl, 18); near(T.hw, 9);
  const L = one(23.8, 11, 'tennis'); near(L.hl, 23.77 / 2 + COURT.tennis.room[0]); near(L.hw, 10.97 / 2 + COURT.tennis.room[1]);   // (drawn along its lines)
  for (const [l, w, n] of [[36, 34, 2], [36, 51, 3], [72, 34, 4], [34, 16, 1], [120, 36, 8]]) { const p = one(l, w, 'tennis'); assert.equal(p.courts.length, n, `${l} x ${w}`); for (const c of p.courts) { for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) assert.ok(inBox(p, c.c[0] + c.u[0] * c.hl * i + c.v[0] * c.hw * j, c.c[1] + c.u[1] * c.hl * i + c.v[1] * c.hw * j, 0.01)); for (const d of p.courts) if (d !== c) { const X = d.c[0] - c.c[0], Z = d.c[1] - c.c[1]; assert.ok(Math.abs(X * c.u[0] + Z * c.u[1]) > 2 * c.hl || Math.abs(X * c.v[0] + Z * c.v[1]) > 2 * c.hw, 'no court on another'); } } }
  const F = one(105, 68, 'foot'); near(F.courts[0].hl * 2, 101); near(F.courts[0].hw * 2, 64); assert.ok(one(170, 90, 'foot').courts[0].hl * 2 <= 105); assert.equal(one(70, 45, null).kind, 'foot', 'big, and no sport named'); assert.equal(one(30, 16, null), undefined); assert.equal(one(120, 30, null), undefined, 'too long for a pitch'); assert.equal(one(12, 6, 'tennis'), undefined);
  const H = one(14, 11, 'ball'); assert.equal(H.courts[0].one, true); assert.equal(one(30, 17, 'ball').courts[0].one, false); assert.equal(one(18, 10, 'beach').floor, 5); assert.equal(fitCourts('tennis', { hl: 10, hw: 10 }), null);
  assert.equal(one(36, 18, 'tennis', 0, { region: 'alps' }).floor, 0, 'clay in the Alps'); for (let id = 1; id < 30; id++) { const f = planCourts([ground(box(36, 18), id)], [says('tennis')], { region: 'west' })[0].floor; assert.ok(f === 1 || f === 2); assert.ok(FLOORS[f]); }
  assert.equal(planCourts([ground([[0, 0], [40, 0], [0, 30]])], [says('tennis', 8, 8)]).length, 0, 'a triangle is no court');
});
test('courts with outlines of their own side by side share a ground and a fence; a pitch drawn twice is one', () => {
  const [p, ...more] = planCourts([0, 1, 2].map((i) => ground(box(34, 16, 0.2, -16 * i * Math.sin(0.2), 16 * i * Math.cos(0.2)), i + 1)), [0, 1, 2].map((i) => says('tennis', -16 * i * Math.sin(0.2), 16 * i * Math.cos(0.2)))); assert.equal(more.length, 0); assert.equal(p.courts.length, 3); near(p.hw * 2, 48, 0.4); near(p.hl * 2, 34, 0.4);
  assert.equal(planCourts([ground(box(36, 18), 1), ground(box(36, 18, 0, 60, 0), 2)], [says('tennis'), says('tennis', 60, 0)]).length, 2);
  const twice = planCourts([ground(box(150, 80), 1), ground(box(104, 66, 0, 3, 1), 2)], [says('foot')]); assert.equal(twice.length, 1); near(twice[0].hl * 2, 104);
});
test('none across a trail, a road or a house; the fence draws back from what is close, and where there is no room there is none', () => {
  const g = [ground(box(36, 18))], s = [says('tennis')]; assert.equal(planCourts(g, s, { free: (x) => Math.abs(x) > 1 }).length, 0); const p = planCourts(g, s, { free: (x) => x < 16.5 })[0]; assert.ok(p.hl < 16.6 && !p.bare); assert.ok(fenceOf(p).flat().every(([x]) => x < 16.6)); const q = planCourts(g, s, { free: (x) => x < 12.2 })[0]; assert.equal(q.bare, true); assert.deepEqual(fenceOf(q), []);
  const F = fenceOf(planCourts(g, s)[0]), len = F.reduce((n, [a, b]) => n + Math.hypot(a[0] - b[0], a[1] - b[1]), 0); near(len, 2 * (36 + 18) - COURT.GATE, 0.01); for (const [a, b] of F) assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 4.6);
  const P = planCourts(g, s)[0]; assert.equal(levelEnough(P, flat), true); assert.equal(levelEnough(P, (x) => x * 0.1), true); assert.equal(levelEnough(P, (x) => x * 0.2), false); assert.equal(levelEnough(P, () => null), null);
});
test('a playground: its things stand in it, clear of each other and of a path through it', () => {
  let all = 0; for (let id = 1; id < 40; id++) for (const [l, w] of [[9, 7], [20, 14], [40, 25]]) { const p = planCourts([ground(box(l, w, id), id, { play: true })], [])[0], free = (x, z) => Math.abs(x) > 1, T = planToys(p, free); all += T.length; assert.ok(T.length <= 7); for (const t of T) { assert.ok(Math.abs(t.x) + TOYS[t.kind].R > 1); assert.ok(inBox(p, t.x, t.z)); for (const o of T) if (o !== t) assert.ok(Math.hypot(o.x - t.x, o.z - t.z) >= TOYS[o.kind].R + TOYS[t.kind].R); } assert.deepEqual(planToys(p, free), T, 'for everybody the same'); }
  assert.ok(all > 150, `${all} things`); assert.equal(planCourts([ground(box(4, 4), 1, { play: true })], []).length, 0);
});
test('built: the ground looks up and lies just over the land, each piece knows its place on its court, bars look outwards', () => {
  const hill = (x, z) => 100 + x * 0.05 - z * 0.03, p = planCourts([ground(box(36, 34, 0.7, 20, -10))], [says('tennis', 20, -10)])[0], g = floorGeo(); assert.equal(buildFloor(p, hill, g), true); let area = 0; const c = new Set();
  for (let i = 0; i < g.pos.length; i += 9) { const [ax, ay, az, bx, by, bz, cx, cy, cz] = g.pos.slice(i, i + 9), n = (bz - az) * (cx - ax) - (bx - ax) * (cz - az); assert.ok(n > 0, 'looks up'); area += n / 2; near(ay, hill(ax, az) + COURT.UP, 1e-6); }
  near(area, 4 * p.hl * p.hw, 0.1); for (let i = 0; i < g.at.length; i += 4) { const x = g.pos[i / 4 * 3], z = g.pos[i / 4 * 3 + 2], k = p.courts.find((q) => Math.abs((x - q.c[0]) * q.u[0] + (z - q.c[1]) * q.u[1] - g.at[i]) < 1e-6 && Math.abs((x - q.c[0]) * q.v[0] + (z - q.c[1]) * q.v[1] - g.at[i + 1]) < 1e-6); assert.ok(k); c.add(k); } assert.equal(c.size, 2);
  assert.equal(buildFloor(p, (x) => (x > 25 ? null : 100), floorGeo()), false); const m = { pos: [], nor: [], col: [] }, w = { pos: [], nor: [], net: [] }; assert.equal(buildStands(p, () => null, m, w), false);
  for (const kind of ['tennis', 'pickle', 'ball', 'beach', 'foot', 'play']) {
    const q = planCourts([ground(kind === 'foot' ? box(100, 60) : kind === 'play' ? box(40, 30) : box(36, 18), 5, { play: kind === 'play' })], [says(kind)])[0], M = { pos: [], nor: [], col: [] }, W = { pos: [], nor: [], net: [] }; assert.equal(q.kind, kind); assert.equal(buildStands(q, flat, M, W, { toys: q.kind === 'play' ? planToys(q) : [] }), true); assert.ok(M.pos.length > 300 && M.pos.every(Number.isFinite), kind); assert.equal(M.pos.length, M.nor.length); assert.equal(M.pos.length, M.col.length); assert.equal(W.pos.length, W.net.length); assert.ok(W.pos.every(Number.isFinite));
    for (let i = 0; i < M.pos.length; i += 9) { const P = M.pos.slice(i, i + 9), e = [P[3] - P[0], P[4] - P[1], P[5] - P[2]], f = [P[6] - P[0], P[7] - P[1], P[8] - P[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; assert.ok(n[0] * M.nor[i] + n[1] * M.nor[i + 1] + n[2] * M.nor[i + 2] > 0, `${kind}: a face turned inside out`); }
    const top = Math.max(...M.pos.filter((_, i) => i % 3 === 1)) - 100; near(top, { tennis: 3.06, pickle: 2.46, ball: 3.95, beach: 2.5, foot: 2.5, play: 3.6 }[kind], 0.1);
  }
});
test('in the world: three draws near you and none far off, nothing grows there, one runs into nets and fences but rides through the gate', () => {
  const root = new THREE.Group(), C = new Courts(root, { region: 'west', ground: flat, free: () => true, snow: () => false }), run = (x, z) => { C.update(x, z); for (let i = 0; i < 99 && C.work; i++) C.tick(); };
  run(0, 0); assert.equal(root.children.length, 0); C.set({ grounds: [ground(box(36, 18)), ground(box(100, 60, 0, 120, 0), 9), ground(box(20, 20, 0, -60, 0), 11, { play: true })], sports: [says('tennis'), says('foot', 120, 0)] }); run(0, 0);
  assert.deepEqual(root.children.map((m) => m.name), ['courts', 'court-stands', 'court-nets']); assert.ok(root.children.every((m) => m.geometry.boundingSphere.radius > 50 && !m.matrixAutoUpdate));
  assert.equal(C.on(0, 0), true); assert.equal(C.on(120, 20), true); assert.equal(C.on(0, 30), false); const t = C.list.find((p) => p.kind === 'play').toys[0]; assert.equal(C.on(t.x, t.z), true); assert.equal(C.hit(t.x, 100.5, t.z), TOYS[t.kind].name); assert.equal(C.darks(0, 0, 90).length, C.list.find((p) => p.kind === 'play').toys.length);
  assert.equal(C.hit(0, 100.4, 0), 'a net'); assert.equal(C.hit(0, 101.2, 0), null, 'over it'); assert.equal(C.hit(6, 100.4, 0), null); const F = fenceOf(C.list[0]); for (const [a, b] of F) assert.equal(C.hit((a[0] + b[0]) / 2, 101, (a[1] + b[1]) / 2), 'a fence'); assert.equal(C.hit(F[0][0][0], 104, F[0][0][1]), null);
  let gate = 0; for (let i = 0; i < 400; i++) { const q = i / 400 * 108, [x, z] = q < 36 ? [q - 18, -9] : q < 54 ? [18, q - 36 - 9] : q < 90 ? [18 - (q - 54), 9] : [-18, 9 - (q - 90)]; if (!C.hit(x, 101, z)) gate += 108 / 400; } assert.ok(gate > 1.8 && gate < COURT.GATE + 0.3, `${gate} m open`);
  assert.equal(C.hit(120 - 48.5, 100.5, 3.66), 'a goal'); assert.equal(C.hit(120 - 48.5, 100.5, 0), null, 'into the goal'); run(2000, 0); assert.equal(root.children.length, 0); C.set(); run(0, 0); assert.equal(root.children.length, 3); C.set({ grounds: [], sports: [] }); run(0, 0); assert.equal(root.children.length, 0);
  const S = new Courts(root, { region: 'west', ground: flat, free: () => true, snow: () => true }); S.set({ grounds: [ground(box(36, 18))], sports: [says('tennis')] }); S.update(0, 0); while (S.work) S.tick(); assert.ok(!root.children.some((m) => m.name === 'courts'), 'under snow'); assert.ok(root.children.some((m) => m.name === 'court-stands')); assert.equal(S.hit(0, 100.4, 0), null, 'the net is put away'); S.dispose(); assert.equal(root.children.length, 0);
  let late = null; const L = new Courts(root, { region: 'west', ground: () => late, free: () => true }); L.set({ grounds: [ground(box(36, 18))], sports: [says('tennis')] }); L.update(0, 0); while (L.work) L.tick(); assert.equal(root.children.length, 0); assert.equal(L.on(0, 0), false); late = 100; L.wait = 1e-9; L.update(0, 0); while (L.work) L.tick(); assert.equal(root.children.length, 3, 'when the ground is in');
  assert.equal(floorMaterial().customProgramCacheKey().includes('dl-court-1'), true); assert.equal(netMaterial().depthWrite, false);
});
test('which courts are near is the same asked through the big squares as asked of them all', () => {
  const C = new Courts(new THREE.Group(), { region: 'west', ground: flat, free: () => true, snow: () => false }); C.list = Array.from({ length: 300 }, (_, i) => ({ kind: 'court', c: [((i * 977) % 2000) - 1000, ((i * 613) % 2000) - 1000], hl: 6 + (i % 30), hw: 4 + (i % 11), a: i, u: [Math.cos(i), Math.sin(i)], v: [-Math.sin(i), Math.cos(i)] }));
  const S = new Courts(new THREE.Group(), C.o); S.list = C.list; S.about = () => S.list; let some = 0;
  for (let k = 0; k < 6000; k++) { const x = ((k * 331.7) % 2200) - 1100, z = ((k * 173.3) % 2200) - 1100, a = C.near(x, z), b = S.near(x, z); assert.deepEqual(a.map((p) => p.a), b.map((p) => p.a)); some += a.length > 0; } assert.ok(some > 200, `${some}`); assert.ok(C.big.size < C.cells.size / 20);
});
