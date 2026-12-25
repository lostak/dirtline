// What stands round the gardens: whose land goes how far, that nothing blocks a road, a trail or a door, and that one runs into what one sees.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { GARDEN, GARDENS, gardenOf, rectOf, cornersOf, planGarden, buildGarden, Gardens } from '../src/gardens.js';
import { mesh, piece } from '../src/buildings.js';
import { houseStyle, PLACES } from '../src/house-style.js';
import { layRoads, RoadIndex } from '../src/roads.js';
import { COAT } from '../src/facade-paint.js';

const house = (id, x, z, w = 12, d = 9, turn = 0) => ({ id, outer: [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => [x + a * Math.cos(turn) - b * Math.sin(turn), z + a * Math.sin(turn) + b * Math.cos(turn)]), holes: [] });
const road = (o) => ({ cls: 'minor', w: 5.5, paved: true, bridge: false, lined: false, lot: false, pts: [[-300, 0], [300, 0]], ...o });
const at = (o = {}) => ({ region: 'sauerland', houses: () => [], roads: () => [], free: () => true, ...o }), withOne = (region = 'sauerland', test = () => true) => { for (let id = 1; ; id++) { const g = gardenOf(house(id, 0, 0), region); if (g && test(g)) return id; } };
const all = (g) => g.runs.flat(), seg = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t); };
const inBox = (R, p, m = 0) => { const x = p[0] - R.c[0], z = p[1] - R.c[1]; return Math.abs(x * R.u[0] + z * R.u[1]) < R.hl + m && Math.abs(x * R.v[0] + z * R.v[1]) < R.hw + m; };

test('each region has its own kinds, in the shares written; shops, churches, huts and halls have none', () => {
  for (const p of PLACES) assert.ok(GARDENS[p.name], p.name);
  for (const [region, list] of Object.entries(GARDENS)) { const n = {}, N = 6000; for (let id = 1; id <= N; id++) { const g = gardenOf(house(id, 0, 0), region); if (g) { n[g.name + g.kind] = (n[g.name + g.kind] || 0) + 1; assert.match(g.colour, /^#[0-9a-f]{6}$/); } } const want = {}; for (const [k, S] of list) want[S.name + S.kind] = (want[S.name + S.kind] || 0) + k; for (const k in want) assert.ok(Math.abs(n[k] / N - want[k] / 10) < 0.03, `${region} ${k} ${n[k] / N}`); }
  const id = withOne(); assert.equal(gardenOf({ ...house(id, 0, 0), trades: [{}] }, 'sauerland'), null); assert.equal(gardenOf({ ...house(id, 0, 0), church: {} }, 'sauerland'), null); assert.equal(gardenOf(house(id, 0, 0, 4, 4), 'sauerland'), null); assert.equal(gardenOf(house(id, 0, 0, 60, 30), 'sauerland'), null);
});
test('a turned house is boxed along its walls', () => { const R = rectOf(house(1, 50, -20, 14, 8, 0.7)); assert.ok(Math.abs(R.hl - 7) < 1e-9 && Math.abs(R.hw - 4) < 1e-9 && Math.hypot(R.c[0] - 50, R.c[1] + 20) < 1e-9); assert.equal(cornersOf(R).length, 4); });
test('it goes round the house, with one gate, towards the road, and room for a pavement before it', () => {
  const [r] = layRoads([road({ pts: [[-60, 0], [60, 0]] })]); let n = 0; for (let id = 1; id < 60; id++) for (const turn of [0, 0.4]) {
    const b = house(id, 0, 14, 12, 9, turn), g = planGarden(b, at({ roads: () => [r] })); if (!g) continue; n++; const R = rectOf(b); assert.ok(g.runs.length >= 2);
    for (const run of g.runs) for (let i = 0; i < run.length; i++) { const p = run[i]; assert.ok(p[1] >= 2.75 + GARDEN.ROAD - 1e-6, 'off the street'); assert.ok(!inBox(R, p, GARDEN.CLOSE - 0.01)); assert.ok(inBox(R, p, GARDEN.ROOM[0] + GARDEN.ROOM[1] + 0.01)); if (i) { const d = Math.hypot(p[0] - run[i - 1][0], p[1] - run[i - 1][1]); assert.ok(d > 0.05 && d < GARDEN.STEP * 1.6); } }
    // walk round: the one hole in it is the gate, on the street's side
    const ends = g.runs.flatMap((q) => [q[0], q[q.length - 1]]), holes = ends.filter((p) => ends.filter((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.01).length < 2); assert.equal(holes.length, 2, `${holes.length} loose ends`); assert.ok(Math.abs(Math.hypot(holes[0][0] - holes[1][0], holes[0][1] - holes[1][1]) - GARDEN.GATE) < 1e-6); assert.ok((holes[0][1] + holes[1][1]) / 2 < 14, 'towards the street'); assert.ok(g.front.some((f) => f) && g.front.length === g.runs.length);
  } assert.ok(n > 40);
});
test('neighbours: half way each, one hedge between them, never in a house; a house at the street has nothing in front', () => {
  const ids = []; for (let id = 1; ids.length < 2; id++) if (gardenOf(house(id, 0, 0), 'sauerland')) ids.push(id); const A = house(ids[0], 0, 0), B = house(ids[1], 20, 1, 12, 9, 0.2), near = { houses: () => [A, B] }, a = planGarden(A, at(near)), b = planGarden(B, at(near)), RA = rectOf(A), RB = rectOf(B);
  for (const p of [...all(a), ...all(b)]) assert.ok(!inBox(RA, p, 1) && !inBox(RB, p, 1)); const mid = (g) => g.runs.reduce((n, run) => n + run.slice(1).filter((p, i) => { const m = [(p[0] + run[i][0]) / 2, (p[1] + run[i][1]) / 2]; return m[0] > 7 && m[0] < 13 && Math.abs(m[1]) < 4; }).length, 0); assert.ok(mid(a) > 1 && mid(b) === 0, `${mid(a)} ${mid(b)}`); assert.ok(Math.max(...all(a).map((p) => p[0])) < Math.min(...cornersOf(RB).map((p) => p[0])));
  const [r] = layRoads([road()]), c = planGarden(house(ids[0], 0, 8.5), at({ roads: () => [r] })); assert.ok(c.runs.length === 1); for (const run of c.runs) for (let i = 1; i < run.length; i++) assert.ok((run[i][1] + run[i - 1][1]) / 2 > 2.75 + GARDEN.ROAD + 0.3, 'nothing along the street'); assert.equal(planGarden(house(ids[0], 0, 0.5), at({ roads: () => [r] })), null, 'a road through the house');
});
test('open wherever something has to get through', () => {
  const id = withOne(), whole = all(planGarden(house(id, 0, 0), at())).length, free = (x, z) => Math.abs(x - 3) > 1.5, g = planGarden(house(id, 0, 0), at({ free })); assert.ok(all(g).length < whole); for (const p of all(g)) assert.ok(free(...p)); for (const run of g.runs) for (let i = 1; i < run.length; i++) assert.ok((run[i][0] - 3) * (run[i - 1][0] - 3) > 0, 'no bit across the trail');
});
const S = houseStyle(PLACES[0], 5, 100, 5), solid = (g, ground) => { const M = mesh(), n = buildGarden(g, S, M, piece, ground), G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(M.pos, 3)); return { M, n, m: new THREE.Mesh(G, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })) }; };
test('built: as high as written, on the ground, every face outwards, and light enough for a phone', () => {
  const kinds = new Map(); for (const region in GARDENS) for (const [, q] of GARDENS[region]) kinds.set(q.kind + (q.coat ?? ''), [region, q]);
  for (const [region, q] of kinds.values()) for (const ground of [() => 0, (x, z) => 0.2 * x + 0.1 * z]) {
    const id = withOne(region, (g) => g.kind === q.kind && g.coat === q.coat), g = planGarden(house(id, 0, 0), at({ region })), { M, n, m } = solid(g, ground); assert.ok(n > 10); assert.equal(M.pos.length / 3, M.fac.length / 4); const tris = M.pos.length / 9; assert.ok(tris < 2000, `${q.kind} ${tris}`); if (q.kind === 'hedge') assert.ok(M.sty.some((v, i) => i % 4 === 0 && v === COAT.LEAVES));
    let hi = -9, lo = 9; for (let i = 0; i < M.pos.length; i += 3) { const h = M.pos[i + 1] - ground(M.pos[i], M.pos[i + 2]); hi = Math.max(hi, h); lo = Math.min(lo, h); } assert.ok(hi > q.H - 0.03 && hi < q.H + 0.2, `${q.kind} ${hi}`); assert.ok(lo > -0.7);
    const R = new THREE.Raycaster(); let hits = 0; for (let k = 0; k < 240; k++) { const a = k * 2.4, d = 22 + (k % 7), from = new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d), to = new THREE.Vector3(Math.sin(k * 1.7) * 7, 0, Math.cos(k * 1.3) * 6); from.y = ground(from.x, from.z) + 0.3 + (k % 5) * 0.7; to.y = ground(to.x, to.z) + 0.5; R.set(from, to.clone().sub(from).normalize()); const h = R.intersectObject(m)[0], looks = (q) => q.face.normal.dot(R.ray.direction) < 0.02; if (!h || h.point.y < ground(h.point.x, h.point.z)) continue; hits++; if (q.kind !== 'pickets') assert.ok(looks(h), `${q.kind}: ray ${k} meets the back of a face`); } assert.ok(hits > 30, `${q.kind} ${hits}`);
  }
});
test('nothing hangs in the air: not over ground that is not in, not down a bank', () => {
  const g = planGarden(house(withOne(), 0, 0), at()), a = solid(g, () => 0), b = solid(g, (x) => (x > 0 ? null : 0)), c = solid(g, (x) => x * 3); assert.ok(b.n > 0 && b.n < a.n); for (let i = 0; i < b.M.pos.length; i += 3) assert.ok(b.M.pos[i] < 0.5); assert.ok(c.n < a.n);
});
test('one runs into what one sees, and can jump over it; through the gate one rides', () => {
  const [r] = layRoads([road()]), id = withOne(), b = house(id, 0, 14), o = { region: 'sauerland', roads: () => new RoadIndex([r]), free: () => true, ground: () => 100, town: () => 0 }, G = new Gardens(o); assert.equal(G.hit(0, 100, 0), null); G.set([b]); const g = G.plan(b), run = g.runs[0], m = [(run[0][0] + run[1][0]) / 2, (run[0][1] + run[1][1]) / 2];
  assert.equal(G.hit(m[0], 100, m[1]), g.name); assert.equal(G.hit(m[0], 100 + g.H, m[1]), null, 'over it'); assert.equal(G.hit(0, 100, 14), null); assert.equal(G.plan(b), g); for (let x = -40; x < 40; x += 0.4) assert.equal(G.hit(x, 100, 0), null, 'the street is free');
  let through = false; for (let x = -12; x < 12; x += 0.2) { let ok = true; for (let z = 3; z < 9; z += 0.1) if (G.hit(x, 100, z)) ok = false; through ||= ok; } assert.ok(through, 'a way in');
  const T = new Gardens({ ...o, town: () => 2 }); T.set([b]); assert.equal(T.plan(b), null, 'none in the middle of a town'); G.set([]); assert.equal(G.hit(m[0], 100, m[1]), null);
});
test('a picket is a front and a back, each looking out of the fence', () => {
  const { M } = solid({ kind: 'pickets', H: 1, W: 0.1, colour: '#888888', runs: [[[0, 0], [2, 0]]], front: [true] }, () => 0); let n = 0; for (let i = 0; i < M.pos.length; i += 9) { const [a, b, c] = [0, 3, 6].map((k) => new THREE.Vector3().fromArray(M.pos, i + k)); if (Math.abs(Math.abs(a.z) - 0.035) > 1e-6) continue; n++; assert.ok(b.sub(a).cross(c.sub(a)).z * a.z > 0); } assert.equal(n, 44);
});
