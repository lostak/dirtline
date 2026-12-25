// What stands in the gardens (src/outside.js): the same for everybody, in nobody's way, solid, and built looking outwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OUTSIDE, KEEP, planOutside, footing, buildThing, kindAt, toBox, atWall, ATWALL } from '../src/outside.js';
import { rectOf, Gardens } from '../src/gardens.js';
import { piece, facadeGeometry } from '../src/buildings.js';
import { BAY } from '../src/facade-paint.js';

const house = (id, x, z, l = 11, w = 8) => ({ id, outer: [[x - l / 2, z - w / 2], [x + l / 2, z - w / 2], [x + l / 2, z + w / 2], [x - l / 2, z + w / 2]] });
const at = (o = {}) => ({ region: 'alps', street: [0, -1], houses: [], hedges: [], free: () => true, ...o });
const mesh = () => ({ pos: [], fac: [], col: [], acc: [], sty: [], win: [] });
const S = { door: 0, upper: 0, other: 0, ground: 0, seed: 1, accent: [0.5, 0.5, 0.5], frame: 1 };

test('the same things for everybody, behind the house or beside it, clear of walls, neighbours, hedges, roads and each other', () => {
  let n = 0; const kinds = new Set();
  for (let id = 1; id < 400; id++) {
    const b = house(id, 0, 0), R = rectOf(b), next = rectOf(house(1000 + id, 21, 4)), run = [[-12, -14], [-12, 14], [8, 14]], w = at({ houses: [next], hedges: [{ run, W: 0.7 }], free: (x, z) => z > -9 && Math.hypot(x + 4, z - 9) > 2 }), L = planOutside(b, R, w);
    assert.deepEqual(L, planOutside(house(id, 0, 0), rectOf(house(id, 0, 0)), w)); assert.ok(L.length <= KEEP.MOST);
    L.forEach((o, i) => {
      const T = OUTSIDE[o.kind]; n++; kinds.add(o.kind); assert.ok(toBox(R, o.x, o.z) >= T.R + KEEP.WALL - 1e-6, 'the way round the house is free'); assert.ok(o.z > -4 - T.R, 'not towards the road');
      assert.ok(toBox(next, o.x, o.z) > T.R + 1 && toBox(next, o.x, o.z) > toBox(R, o.x, o.z), 'on its own side'); assert.ok(Math.abs(o.x + 12) >= T.R + 0.35 + KEEP.HEDGE - 1e-6 || Math.abs(o.z) > 14); assert.ok(w.free(o.x, o.z) && w.free(o.x, o.z - T.R));
      for (const q of L.slice(0, i)) { assert.ok(Math.hypot(q.x - o.x, q.z - o.z) >= OUTSIDE[q.kind].R + T.R); assert.notEqual(q.kind, o.kind); } assert.ok(Math.abs(Math.hypot(...o.u) - 1) < 1e-9);
    });
  }
  assert.ok(n > 150 && n < 700, `${n} things round 399 houses`); assert.equal(kinds.size, 6);
  assert.deepEqual(planOutside({ ...house(5, 0, 0), trades: [{}] }, rectOf(house(5, 0, 0)), at()), [], 'none at a shop'); assert.deepEqual(planOutside(house(5, 0, 0, 40, 30), rectOf(house(5, 0, 0, 40, 30)), at()), [], 'nor at a hall');
});

test('each region has its own: every kind is one that can be built', () => {
  for (const r of ['alps', 'desert', 'highlands', 'riviera', 'west']) { const n = {}; for (let i = 0; i < 1000; i++) { const k = kindAt(r, i / 1000); assert.ok(OUTSIDE[k]); n[k] = (n[k] || 0) + 1; } if (r === 'desert') assert.ok(!n.beds && !n.washing); assert.ok(Math.max(...Object.values(n)) < 700); }
});

test('it stands on the ground: not on a steep slope, and only once the ground is known', () => {
  const o = { kind: 'table', x: 3, z: 4, u: [1, 0], id: 1 }; assert.equal(footing(o, () => 7), 7); assert.equal(footing(o, () => null), null); assert.equal(footing(o, (x) => x * 0.6), null); const y = footing(o, (x) => x * 0.1); assert.ok(Math.abs(y - 0.3) < 0.06);
});

test('built: inside its own ground, down to the grass, every face looking outwards, and few enough of them', () => {
  for (const kind of Object.keys(OUTSIDE)) for (const id of [3, 8, 21]) {
    const o = { kind, x: 50, z: -20, u: [Math.cos(0.4), Math.sin(0.4)], id }, M = mesh(); buildThing(o, 10, S, M, piece); const p = M.pos, T = OUTSIDE[kind]; let lo = Infinity, hi = -Infinity, far = 0;
    for (let i = 0; i < p.length; i += 3) { lo = Math.min(lo, p[i + 1]); hi = Math.max(hi, p[i + 1]); far = Math.max(far, Math.hypot(p[i] - 50, p[i + 2] + 20)); assert.ok(p.slice(i, i + 3).every(Number.isFinite)); }
    assert.ok(Math.abs(lo - 10 + KEEP.DEEP) < 1e-6, `${kind}: feet in the ground, ${lo}`); assert.ok(hi > 10 + T.H - 0.2 && hi < 12.6, `${kind}: ${hi - 10} m high`); assert.ok(far < T.R + 0.25, `${kind}: ${far.toFixed(2)} m out`); assert.ok(p.length / 9 < 330, `${kind}: ${p.length / 9} triangles`);
    assert.ok(facadeGeometry(M).attributes.position.count === p.length / 3);
  }
  // a shed is closed: its walls and roof look away from its middle
  const M = mesh(); buildThing({ kind: 'shed', x: 0, z: 0, u: [1, 0], id: 4 }, 0, S, M, piece); const p = M.pos; let out = 0, all = 0; for (let i = 0; i < p.length; i += 9) { const [a, b, c] = [0, 3, 6].map((k) => p.slice(i + k, i + k + 3)), e = b.map((v, k) => v - a[k]), f = c.map((v, k) => v - a[k]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], m = a.map((v, k) => (v + b[k] + c[k]) / 3); if (Math.hypot(...n) < 1e-6) continue; all++; if (n[0] * m[0] + n[1] * (m[1] - 1) + n[2] * m[2] > 0) out++; } assert.ok(out >= all - 4, `${out} of ${all}`);   // (the roof's underside looks down)
});

test('in the snow the washing and the parasols are indoors, and nothing grows in the beds', () => {
  for (const kind of ['washing', 'beds']) { const a = mesh(), b = mesh(), o = { kind, x: 0, z: 0, u: [1, 0], id: 9 }; buildThing(o, 0, S, a, piece); buildThing(o, 0, S, b, piece, true); assert.ok(b.pos.length < a.pos.length * 0.9 && b.pos.length > 0, kind); }
});

test('in the world: solid, one can jump over what is low, plants keep off, and its shadow lies there', () => {
  const G = new Gardens({ region: 'alps', roads: () => ({ near: () => [], at: () => null }), town: () => 0, free: () => true, ground: () => 100 }), hs = []; for (let i = 0; i < 30; i++) hs.push(house(i + 1, (i % 6) * 40, Math.floor(i / 6) * 40)); G.set(hs);
  const all = hs.flatMap((b) => G.things(b)); assert.ok(all.length > 12); let low = 0;
  for (const o of all) {
    const T = OUTSIDE[o.kind]; assert.equal(G.hit(o.x, 100.2, o.z), T.name); assert.equal(G.hit(o.x + T.HIT + 0.3, 100.2, o.z), null); if (T.H < 1) { low++; assert.equal(G.hit(o.x, 100 + T.H + 0.05, o.z), null, 'over it'); }
    assert.equal(G.on(o.x, o.z), !!T.ON); assert.equal(G.on(o.x + T.R + 0.5, o.z, 0.9), true, 'no tree in it'); assert.equal(G.on(o.x + T.R + 0.5, o.z), false);
  }
  assert.ok(low > 3); const s = G.shade(all[0].x, all[0].z, 5000); assert.ok(s.lying.some((q) => q.x === all[0].x && q.y === 100 && q.r > 0)); const turn = s.turn; assert.equal(G.shade(all[0].x + 1, all[0].z, 5100).turn, turn, 'not gathered again for a step');
  G.o.up = () => false; assert.equal(G.shade(all[0].x, all[0].z, 9000).lying.length, 0, 'no shadow before the thing is drawn'); G.o.up = () => true; assert.ok(G.shade(all[0].x, all[0].z, 13000).lying.length > 0); delete G.o.up;
});

test('at the door: benches and bins stand on the ground by the wall, clear of the door and of each other, none in front of a garage', () => {
  let bench = 0, bins = 0; for (let id = 1; id < 600; id++) {
    const L = 7 + (id % 6), b = { id, base: 50, front: [[0, 0], [L, 0]], style: { ground: BAY.CASEMENT } }, ds = L * (0.2 + 0.6 * ((id * 7) % 10) / 9), door = { x: ds, z: 0, nx: 0, nz: 1 }, out = atWall(b, door, 'alps', () => 49.8), at = Object.fromEntries(out.map((o) => [o.kind, o]));
    for (const o of out) { assert.equal(o.y, 49.8); const w = ATWALL.WIDE[o.kind]; assert.ok(o.x - w > 0 && o.x + w < L, `${o.kind} within the wall`); assert.ok(Math.abs(o.x - ds) > w + 0.5, `${o.kind} beside the door`); const M = mesh(); buildThing(o, o.y, S, M, piece); for (let i = 0; i < M.pos.length; i += 3) assert.ok(M.pos[i + 2] > 0 && M.pos[i + 2] < 0.85, 'outside the wall, close to it'); }
    if (at.bench) bench++; if (at.bins) bins++; if (at.bench && at.bins) assert.ok(Math.abs(at.bench.x - at.bins.x) > 1.38);
    assert.deepEqual(atWall({ ...b, style: { ground: BAY.GARAGE } }, door, 'alps', () => 49.8), []); assert.deepEqual(atWall(b, door, 'alps', () => 50.6), [], 'nor where the bank is up to the windows'); assert.deepEqual(atWall(b, door, 'alps', (x) => 49 + x * 0.6), []);
  }
  assert.ok(bench > 150 && bins > 60, `${bench} benches, ${bins} bins`);
});

test('gutters: along the eaves just under the roof edge, a pipe against the wall down from each', async () => {
  const { dress, DRESS } = await import('../src/house-dress.js'), W = { c: [0, 0], u: [1, 0], v: [0, 1], hl: 6, hw: 4, ridge: 8.6 }, b = { id: 12, base: 0, top: 5.6, roof: 'gable', wings: [W], outer: [[-6, -4], [6, -4], [6, 4], [-6, 4]], style: { eave: 0.5, pitch: 0.6, frame: 1, coat: 0, colour: '#ccc', roof: 7, roofColour: '#a53', storeys: 2, floor: 2.8 } };
  const P = []; dress(b, {}, (M, st, T, F, o) => { if (o.colour === '#c9c7bf') P.push(...T); }); const eave = 5.6 - 0.5 * 0.6, G = P.filter((p) => p[1] > eave - 0.2), pipe = P.filter((p) => p[1] <= eave - 0.4);
  assert.ok(G.every((p) => p[1] <= eave)); assert.ok(Math.max(...G.map((p) => Math.abs(p[2]))) <= 4.5 + DRESS.GUTTER[0] + 1e-9); assert.ok(pipe.length >= 48); for (const sd of [1, -1]) { const q = pipe.filter((p) => p[2] * sd > 0); assert.ok(q.length && q.every((p) => Math.abs(p[2]) > 4 && Math.abs(p[2]) < 4.15 && Math.abs(p[0]) < 6), 'on the wall'); assert.ok(Math.min(...q.map((p) => p[1])) < 0); }
});
