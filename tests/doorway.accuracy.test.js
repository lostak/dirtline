// The way in: a house's door looks at its road where the ground lets it, and a path leads from the door to the road, round the house where it must.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOORWAY, nearestRoad, streetOf, faces, planPath, buildPath, pathLook } from '../src/doorway.js';
import { buildingMesh, mesh, piece, doorOf } from '../src/buildings.js';
import { Gardens, cornersOf, rectOf } from '../src/gardens.js';
import { houseStyle, placeAt } from '../src/house-style.js';
import { COAT } from '../src/facade-paint.js';

const road = (o) => ({ id: 1, cls: 'minor', w: 6, paved: true, bridge: false, yard: false, pts: [[-200, 0], [200, 0]], ...o }), PLACE = placeAt(47.4, 12.7);
const house = (id, x, z, turn = 0, w = 12, d = 9) => ({ id, h: 6, known: true, outer: [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => [x + a * Math.cos(turn) - b * Math.sin(turn), z + a * Math.sin(turn) + b * Math.cos(turn)]), holes: [] });
const built = (b, roads, low = null) => { b.street = streetOf(b, () => roads); buildingMesh(b, 0, mesh(), PLACE, low); return b; };
const long = (P) => P.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) : 0), 0);

test('the nearest road, to its edge; a lift\'s yard, a bridge and a motorway are nobody\'s street', () => {
  const near = nearestRoad([road(), road({ pts: [[-200, 40], [200, 40]] })], 10, 15); assert.deepEqual([near.x, near.z, near.d], [10, 0, 12]);
  for (const o of [{ yard: true }, { bridge: true }, { cls: 'motorway' }]) assert.equal(nearestRoad([road(o)], 0, 10), null);
  const s = streetOf(house(1, 5, 20), () => [road()]); assert.ok(Math.abs(s[0]) < 1e-9 && Math.abs(s[1] + 1) < 1e-9); assert.equal(streetOf(house(1, 0, 20), () => []), null);
});
test('on the level the door is in the wall that looks at the road, whichever way the house stands and however its outline runs', () => {
  for (let id = 1; id < 25; id++) for (const turn of [0, 0.3, 1.2, 2, 3.5, 5]) for (const flip of [0, 1]) {
    const b = house(id, 0, 16, turn); if (flip) b.outer.reverse(); built(b, [road()]); const d = doorOf(b); if (!d) continue;
    const best = Math.max(...[0, 1, 2, 3].map((i) => -Math.sin(turn + i * Math.PI / 2 - Math.PI / 2) )); assert.ok(-d.nz >= Math.min(best, 0.7) - 0.02, `house ${id} turned ${turn}: looks ${(-d.nz).toFixed(2)} of ${best.toFixed(2)} at the road`);
    const [A, B] = b.front, L = Math.hypot(B[0] - A[0], B[1] - A[1]), s = ((d.x - A[0]) * (B[0] - A[0]) + (d.z - A[1]) * (B[1] - A[1])) / L; assert.ok(s > 0.8 && s < L - 0.8, 'a door in its wall');
    assert.ok(!(Math.hypot(d.x + d.nx * 2 - 0, d.z + d.nz * 2 - 16) < Math.hypot(d.x, d.z - 16)), 'and it looks out');
  }
});
test('where the ground stands high at that wall the door stays on the free side; without a road nothing changes', () => {
  const b = built(house(3, 0, 16), [road()], [2.5, 2.5, 0, 0]); assert.ok(doorOf(b).nz > 0.9, 'the road is uphill of it'); assert.ok(faces([0, -1], [0, 0], [1, 0], 2) === 0); assert.equal(faces(null, [0, 0], [1, 0], 0), 0);
  const c = built(house(3, 0, 16), [], [0, 0, 1.2, 1.2]); assert.ok(doorOf(c).nz < -0.9);
});
test('the path: from the door to the road\'s edge, never through the house, through the gate where there is one', () => {
  let n = 0, round = 0; for (let id = 1; id < 40; id++) for (const turn of [0, 0.5, 1.6, 3.1]) for (const back of [0, 1]) {
    const b = built(house(id, 0, 13, turn), [road()], back ? [2.5, 2.5, 0, 0] : null), d = doorOf(b), R = rectOf(b), into = (x, z, m) => { const X = x - R.c[0], Z = z - R.c[1]; return Math.abs(X * R.u[0] + Z * R.u[1]) < R.hl + m && Math.abs(X * R.v[0] + Z * R.v[1]) < R.hw + m; };
    const gate = id % 3 ? null : [4, 5.6], P = planPath({ door: [d.x, d.z, d.nx, d.nz], corners: cornersOf(R, DOORWAY.ROUND), gate, roads: [road()], free: (x, z) => z > 3, inside: (x, z) => into(x, z, 0.4) }); if (!P) continue; n++;
    assert.ok(Math.hypot(P[0][0] - d.x, P[0][1] - d.z) < 0.11); assert.ok(Math.abs(P[P.length - 1][1] - 3) < 0.05, `ends at ${P[P.length - 1]}`); assert.ok(long(P) <= DOORWAY.LONGEST + 1e-6);
    for (let i = 2; i < P.length; i++) { assert.ok(!into(P[i][0], P[i][1], 0.2), 'not through the house'); assert.ok(Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) < DOORWAY.STEP * 1.5 + 0.01); }
    if (gate) assert.ok(Math.min(...P.map((p) => Math.hypot(p[0] - gate[0], p[1] - gate[1]))) < 1, 'through the gate'); if (d.nz > 0.5) round++;
  }
  assert.ok(n > 200, `${n} paths`); assert.ok(round > 20, `${round} of them round the house`);
  const at = { door: [0, 8, 0, -1], corners: [], gate: null, roads: [road()], inside: () => false }; assert.ok(planPath({ ...at, free: () => true })); assert.equal(planPath({ ...at, free: (x, z) => z > 6 }), null, 'something in the way: none'); assert.equal(planPath({ ...at, door: [0, 60, 0, -1], free: () => true }), null, 'too far');
});
test('as built: its top just over the ground and looking up, its sides down into it, all of one kind; none where it is too steep or not there yet', () => {
  const S = houseStyle(PLACE, 1, 100, 6), run = [[0, 0], [0, 1], [0.3, 2], [1, 2.8]], ground = (x, z) => 5 + 0.2 * z, look = { coat: COAT.STONE, colour: '#9a958a' }, M = mesh(), s = buildPath(run, look, S, M, piece, ground); assert.ok(Math.abs(s - long(run)) < 1e-9);
  let up = 0; for (let v = 0; v < M.pos.length / 9; v++) { const [a, b, c] = [0, 1, 2].map((k) => M.pos.slice(v * 9 + k * 3, v * 9 + k * 3 + 3)), u = b.map((q, i) => q - a[i]), w = c.map((q, i) => q - a[i]), ny = u[2] * w[0] - u[0] * w[2], flat = [a, b, c].every((p) => Math.abs(p[1] - ground(p[0], p[2]) - DOORWAY.LIFT) < 1e-9); if (flat) { up++; assert.ok(ny > 0, 'looks up'); } else { const n = [u[1] * w[2] - u[2] * w[1], u[0] * w[1] - u[1] * w[0]], m = [(a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3]; let q = null; for (let i = 1; i < run.length; i++) { const mx = (run[i][0] + run[i - 1][0]) / 2, mz = (run[i][1] + run[i - 1][1]) / 2, D = Math.hypot(m[0] - mx, m[1] - mz); if (!q || D < q[0]) q = [D, mx, mz]; } assert.ok(n[0] * (m[0] - q[1]) + n[1] * (m[1] - q[2]) > 0, 'a side looks out'); } }
  assert.equal(up, 2 * (run.length - 1)); assert.equal(buildPath(run, look, S, mesh(), piece, (x, z) => 0.8 * z), 0); assert.equal(buildPath(run, look, S, mesh(), piece, (x, z) => (z > 1.5 ? null : 0)), 0);
  for (const region of ['alps', 'highlands', 'desert', 'west', 'nowhere']) for (let id = 0; id < 50; id++) { const l = pathLook(id, region); assert.ok([COAT.STONE, COAT.GRAVEL].includes(l.coat) && /^#[0-9a-f]{6}$/.test(l.colour)); assert.deepEqual(pathLook(id, region), l); }
});
test('nothing grows on a path; beside it things do', () => {
  const r = road(), b = built(house(4, 0, 13), [r]); let asked = 0; const G = new Gardens({ region: 'west', roads: () => ({ near: () => { asked++; return [r]; }, at: () => null }), town: () => 0, ground: () => 0, free: () => true, way: () => true, door: doorOf }); G.set([b]);
  const P = G.path(b); assert.ok(P); for (const p of P.slice(1, -1)) assert.ok(G.on(p[0], p[1])); const m = P[P.length >> 1]; assert.ok(!G.on(m[0] + 3, m[1])); const n = asked; for (let i = 0; i < 50; i++) G.on(m[0], m[1]); assert.equal(asked, n, 'worked out once');
  const c = house(5, 200, 13); G.set([c]); assert.equal(G.on(200, 6), false); assert.equal(c.path, undefined, 'a house not built yet is asked again'); G.set([]); assert.equal(G.on(0, 5), false);
});
