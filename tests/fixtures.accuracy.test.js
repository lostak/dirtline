// What hangs on the walls of houses and leans against them (src/fixtures.js): who has what, where there is room for it, and that it is built where it is planned.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIXTURES, FIX, planFixtures, buildFixture } from '../src/fixtures.js';
import { climberOf, holesOf } from '../src/climbers.js';
import { atWall } from '../src/outside.js';
import { buildingMesh, mesh, piece, doorOf } from '../src/buildings.js';
import { PLACES, placeAt } from '../src/house-style.js';

const ring = [[0, 0], [12, 0], [12, 8], [0, 8]], AT = { alps: [46, 10], riviera: [44, 8], highlands: [56, -5], desert: [38.5, -109.6], south: [-45, 168.7], east: [43.6, -72.8], west: [50, -122] };
const made = new Map(), built = (place, id, o) => { const b = { outer: ring, holes: [], h: 5.7, known: false, colour: null, id, ...o }; buildingMesh(b, 100, mesh(), place, null); return b; };
const many = (name, n = 200) => { if (!made.has(name)) made.set(name, Array.from({ length: n }, (_, i) => built(placeAt(...AT[name]), (i + 1) * 7919))); return made.get(name); };
const ctx = (region, b, o = {}) => ({ region, ground: () => 100, by: doorOf(b) ? atWall(b, doorOf(b), region, () => 100) : [], ...o });
const plan = (region, b, o) => planFixtures(b, ctx(region, b, o));

test('places have what is usual there, and the same for everybody', () => {
  const share = {}; for (const k of Object.keys(AT)) {
    const c = (share[k] = {}), L = many(k); for (const b of L) { const g = plan(k, b); assert.deepEqual(g, plan(k, built(placeAt(...AT[k]), b.id))); assert.ok(g.length <= FIX.MOST); assert.equal(new Set(g.map((o) => o.kind)).size, g.length); for (const o of g) c[o.kind] = (c[o.kind] || 0) + 1 / L.length; }
  }
  for (const k of ['west', 'east', 'south', 'desert']) { assert.ok(share[k].meter > 0.35, `${k} ${share[k].meter}`); assert.ok(!share[k].box); } for (const k of ['alps', 'riviera', 'highlands']) { assert.ok(!share[k].meter); assert.ok(share[k].box > 0.25, `${k} ${share[k].box}`); }
  assert.ok(share.riviera.cooler > 0.3 && share.desert.cooler > 0.3 && !share.highlands.cooler); assert.ok(share.highlands.dish > 2 * (share.west.dish || 0)); assert.ok(share.alps.ladder > (share.east.ladder || 0)); for (const k of Object.keys(AT)) assert.ok(share[k].bike > 0.25 && share[k].bike < 0.6, `${k} ${share[k].bike}`);
  for (const T of Object.values(FIXTURES)) assert.ok(T.share.other !== undefined && Object.keys(T.share).every((k) => k === 'other' || PLACES.some((p) => p.name === k)));
  const b = many('alps').find((q) => plan('alps', q).length > 1); for (const o of [{ church: true }, { base: undefined }, { style: { ...b.style, hut: true } }]) assert.deepEqual(plan('alps', { ...b, ...o }), []);
});

test('each has a free piece of wall: off the windows, the door, the ivy, the balcony and each other, over the ground and under the eaves', () => {
  let n = 0; for (const k of Object.keys(AT)) for (const b of many(k)) for (const snow of [false, true]) {
    const g = plan(k, b, { snow }), ivy = climberOf(b, k), d = doorOf(b); for (const o of g) {
      n++; const T = FIXTURES[o.kind], A = ring[0] && b.ring[o.wall], B = b.ring[(o.wall + 1) % b.ring.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]), top = T.PIPE ? o.top : o.y + T.HIGH, say = `${k} ${o.kind}`;
      assert.ok(o.s - T.W > 0.4 && o.s + T.W < L - 0.4, say); assert.ok(o.y - T.LOW >= 100 - 1e-6 && o.y + T.HIGH < o.top, say); assert.ok(Math.abs((o.x - A[0]) * o.n[0] + (o.z - A[1]) * o.n[1]) < 1e-6, 'on the wall'); assert.ok((o.x + o.n[0] - 6) ** 2 + (o.z + o.n[1] - 4) ** 2 > (o.x - 6) ** 2 + (o.z - 4) ** 2, 'looks out');
      for (const [a, c, lo, hi] of holesOf(b, o.wall)) if (o.s + T.W > a && o.s - T.W < c && top > lo && o.y - T.LOW < hi) assert.ok(T.OVER && lo > 100, `${say} over a window or a door`);
      if (ivy && ivy.wall === o.wall) for (const p of ivy.at) assert.ok(Math.abs((p[0] - o.x) * o.u[0] + (p[2] - o.z) * o.u[1]) > T.W, 'in the ivy'); if (d && b.face === o.wall && o.y < 102) assert.ok(Math.hypot(d.x - o.x, d.z - o.z) > T.W + 0.9, `${say} before the door`);
      for (const q of g) if (q !== o && q.wall === o.wall) assert.ok(Math.abs(q.s - o.s) > T.W + FIXTURES[q.kind].W || q.y - FIXTURES[q.kind].LOW > top || (FIXTURES[q.kind].PIPE ? q.top : q.y + FIXTURES[q.kind].HIGH) < o.y - T.LOW, `${say} and ${q.kind}`);
    }
  }
  assert.ok(n > 2500, `${n}`);
});

test('winter: skis and a shovel instead of the bike, and no hose', () => {
  let skis = 0; for (const b of many('alps')) { const s = plan('alps', b).map((o) => o.kind), w = plan('alps', b, { snow: true }).map((o) => o.kind); assert.ok(!s.includes('skis') && !w.includes('bike') && !w.includes('hose')); if (w.includes('skis')) skis++; } assert.ok(skis > 40, `${skis}`);
});

test('a dish hangs where it can see the satellite, and looks there: south, or north down under', () => {
  for (const equator of [[0, 1], [0, -1]]) { let n = 0; for (const b of many('highlands')) for (const o of plan('highlands', b, { equator })) if (o.kind === 'dish') {
    n++; assert.ok(o.n[1] * equator[1] > -0.31); const M = mesh(); buildFixture(o, b.style, M, piece, equator); let far = -Infinity, near = Infinity; for (let i = 0; i < M.pos.length; i += 3) { const v = (M.pos[i + 2] - o.z) * equator[1] + (M.pos[i] - o.x) * 0; far = Math.max(far, v); near = Math.min(near, v); } assert.ok(far > 0.25, `the arm reaches to the noon sun's side: ${far}`);
  } assert.ok(n > 30, `${n}`); }
});

test('nothing where the ground is unknown or a neighbour stands; a bike stands on its slope, and not on a steep one', () => {
  let tilted = 0; for (const b of many('alps')) {
    if (plan('alps', b).length) assert.equal(plan('alps', b, { ground: () => null }), undefined); assert.deepEqual(plan('alps', b, { free: () => false }), []);
    for (const o of plan('alps', b, { ground: (x, z) => 100 + x * 0.1 })) if (o.kind === 'bike') { assert.ok(Math.abs(o.tilt - o.u[0] * 0.1) < 1e-6); if (Math.abs(o.tilt) > 0.05) tilted++; const M = mesh(); buildFixture(o, b.style, M, piece); let gap = Infinity; for (let i = 0; i < M.pos.length; i += 3) gap = Math.min(gap, M.pos[i + 1] - (100 + M.pos[i] * 0.1)); assert.ok(Math.abs(gap) < 0.06, `its wheels are ${gap} m over the ground`); }
    for (const o of plan('alps', b, { ground: (x) => 100 + x * 0.3 })) if (o.kind === 'bike') assert.ok(Math.abs(o.u[0]) < 0.5);
  }
  assert.ok(tilted > 10, `${tilted}`);
});

test('built where it is planned: within its room, out of the wall, and few triangles', () => {
  const most = {}; for (const k of ['alps', 'riviera', 'west']) for (const b of many(k).slice(0, 120)) for (const snow of [false, true]) for (const o of plan(k, b, { snow })) {
    const M = mesh(), T = FIXTURES[o.kind]; buildFixture(o, b.style, M, piece); const tris = M.pos.length / 9; most[o.kind] = Math.max(most[o.kind] || 0, tris); assert.ok(tris > 10);
    for (let i = 0; i < M.pos.length; i += 3) { const x = M.pos[i] - o.x, z = M.pos[i + 2] - o.z, a = x * o.u[0] + z * o.u[1], w = x * o.n[0] + z * o.n[1], y = M.pos[i + 1]; assert.ok(Number.isFinite(a + w + y)); assert.ok(Math.abs(a) < T.W + 0.2, `${o.kind} ${a} along`); assert.ok(w > -0.03 && w < T.OUT + 0.25, `${o.kind} ${w} out`); assert.ok(y < (T.PIPE ? o.top : o.y + T.HIGH + 0.25), `${o.kind} up`); }
  }
  assert.deepEqual(Object.keys(most).sort(), Object.keys(FIXTURES).sort()); for (const [k, v] of Object.entries(most)) assert.ok(v < (k === 'bike' ? 420 : 220), `${k}: ${v}`);
});

test('no bush is planted where a bike leans', async () => {
  const { Gardens } = await import('../src/gardens.js'); let bikes = 0, bushes = 0; const L = many('east', 200).slice(0, 60).map((b, i) => { const dx = (i % 8) * 60, dz = Math.floor(i / 8) * 60, o = { outer: ring.map(([x, z]) => [x + dx, z + dz]), holes: [], h: 5.7, known: false, colour: null, id: b.id }; buildingMesh(o, 100, mesh(), placeAt(...AT.east), null); return o; });
  const G = new Gardens({ region: 'east', roads: () => ({ near: () => [], at: () => null }), town: () => 0, ground: () => 100, free: () => true, door: doorOf, up: () => true }); G.set(L);
  for (const b of L) { const B = G.fixed(b).filter((o) => o.kind === 'bike'), g = G.beds(b); if (!g || !B.length) continue; bikes++; for (let i = 0; i < g.at.length; i += 7) { bushes++; for (const o of B) assert.ok(Math.hypot(g.at[i] - o.x, g.at[i + 2] - o.z) > FIXTURES.bike.W + 0.1); } }
  assert.ok(bikes > 5 && bushes > 50, `${bikes} ${bushes}`);
});
