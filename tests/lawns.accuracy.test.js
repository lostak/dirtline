// Lawns (src/lawns.js): on the house's own land, off the street and out of the house, following the ground, and the same on every phone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LAWNS, areaOf, within, inside, lawnFor, planLawn, buildLawn } from '../src/lawns.js';
import { landOf, rectOf, planGarden, Gardens } from '../src/gardens.js';
import { mesh, piece } from '../src/buildings.js';
import { houseStyle, PLACES } from '../src/house-style.js';
import { layRoads } from '../src/roads.js';
import { COAT } from '../src/facade-paint.js';

const house = (id, x, z, w = 12, d = 9, turn = 0, shape) => ({ id, outer: (shape || [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]).map(([a, b]) => [x + a * Math.cos(turn) - b * Math.sin(turn), z + a * Math.sin(turn) + b * Math.cos(turn)]), holes: [] });
const at = (o = {}) => ({ region: 'west', houses: () => [], roads: () => [], free: () => true, ...o }), S = houseStyle(PLACES[0], 5, 100, 5);
const streets = layRoads([{ cls: 'minor', w: 5.5, paved: true, bridge: false, lined: false, lot: false, pts: [[-300, 0], [300, 0]] }]);
const plan = (b, o = {}) => { const T = landOf(b, at(o), LAWNS.ROOM); return T && planLawn(b, T.S.map((s) => s.p), rectOf(b), at(o)); };
const green = (n, o = {}, make = (id) => house(id, 0, 16)) => { const out = []; for (let id = 1; out.length < n; id++) { const b = make(id), l = plan(b, o); if (l) out.push([b, l]); } return out; };
const lay = (b, l, ground = () => 0) => { const M = mesh(), n = buildLawn(l, rectOf(b), S, M, piece, ground); return { M, n, tris: Array.from({ length: n }, (_, i) => [0, 3, 6].map((k) => M.pos.slice(i * 9 + k, i * 9 + k + 3))) }; };
const size = (t) => ((t[1][2] - t[0][2]) * (t[2][0] - t[0][0]) - (t[1][0] - t[0][0]) * (t[2][2] - t[0][2])) / 2;   // seen from above: positive when it faces up

test('a shape gets smaller by what is asked all round, whichever way it goes', () => {
  for (const Q of [[[0, 0], [20, 0], [20, 10], [0, 10]], [[0, 10], [20, 10], [20, 0], [0, 0]]]) { assert.equal(Math.abs(areaOf(Q)), 200); const w = within(Q, 1); assert.ok(Math.abs(Math.abs(areaOf(w)) - 18 * 8) < 1e-9); assert.ok(inside(w, 10, 5) && !inside(w, 0.5, 5) && !inside(w, 10, 9.5)); assert.equal(within(Q, 6).length, 0); }
});
test('as many houses have one as the region says; no shop, church, shed or hall does', () => {
  for (const [region, share] of Object.entries(LAWNS.SHARE)) { let n = 0; for (let id = 1; id <= 4000; id++) { const b = house(id, 0, 0); if (lawnFor(b, rectOf(b), region)) n++; } assert.ok(Math.abs(n / 4000 - share) < 0.03, `${region} ${n / 4000}`); }
  const [[b]] = green(1), R = rectOf(b); assert.ok(lawnFor(b, R, 'west')); assert.ok(!lawnFor({ ...b, trades: [{}] }, R, 'west') && !lawnFor({ ...b, church: {} }, R, 'west')); for (const q of [house(b.id, 0, 0, 5, 5), house(b.id, 0, 0, 60, 40)]) assert.ok(!lawnFor(q, rectOf(q), 'west'));
});
test('it covers its land but for the house, once, facing up, and never the street', () => {
  for (const turn of [0, 0.5, 2.2]) for (const [b, l] of green(6, { roads: () => streets }, (id) => house(id, 0, 16, 12, 9, turn))) {
    const { tris, M, n } = lay(b, l); let sum = 0; for (const t of tris) { const s = size(t); assert.ok(s > -1e-6, 'faces up'); sum += s; for (const p of t) { assert.ok(p[2] > 2.75 + 0.3, 'off the street'); assert.ok(Math.abs(p[1] - LAWNS.UP) < 1e-9); } }
    const land = Math.abs(areaOf(l.shape)); assert.ok(sum <= land + 0.1 && sum >= land - 12 * 9 - 0.1, `${sum} of ${land}`); assert.ok(n < 400, `${n} pieces`); assert.ok(M.sty.every((v, i) => i % 4 || v === COAT.LAWN));
  }
});
test('it follows the ground, and leaves out what is too steep or has none', () => {
  const [[b, l]] = green(1), slope = (x, z) => 100 + 0.2 * x - 0.1 * z, a = lay(b, l, slope); assert.ok(a.n > 40); for (const t of a.tris) for (const p of t) assert.ok(Math.abs(p[1] - slope(p[0], p[2]) - LAWNS.UP) < 1e-9);
  assert.equal(lay(b, l, (x) => x * 2).n, 0); const some = lay(b, l, (x) => (x > 0 ? null : 0)); assert.ok(some.n > 10 && some.n < a.n); for (const t of some.tris) for (const p of t) assert.ok(p[0] <= 1e-6);
});
test('the corner of an L-shaped house is grass, not a hole', () => {
  const L = [[-8, -6], [8, -6], [8, 0], [0, 0], [0, 6], [-8, 6]], [[b, l]] = green(1, {}, (id) => house(id, 0, 0, 0, 0, 0, L)), { tris } = lay(b, l), over = (x, z) => tris.some((t) => { const s = (p, q) => (q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0]), d = [s(t[0], t[1]), s(t[1], t[2]), s(t[2], t[0])]; return d.every((v) => v <= 0) || d.every((v) => v >= 0); });
  for (const [x, z] of [[4, 3], [6.5, 1.2], [1.1, 4.9]]) assert.ok(over(x, z), `${x} ${z}`);
});
test('a trail across the land: no lawn; neighbours each keep their half', () => {
  const [[b]] = green(1); assert.equal(plan(b, { free: (x) => Math.abs(x - 9) > 2 }), null);
  const A = house(b.id, 0, 0); let id = b.id + 1; while (!plan(house(id, 21, 0))) id++; const B = house(id, 21, 0), o = { houses: () => [A, B] }, a = plan(A, o), c = plan(B, o); assert.ok(a && c); assert.ok(Math.max(...a.shape.map((p) => p[0])) < Math.min(...c.shape.map((p) => p[0])));
});
test('the same lawn whatever order the houses came in, and nothing wild on it', () => {
  const list = Array.from({ length: 24 }, (_, i) => house(1000 + i * 37, (i % 6) * 26 - 65, i < 12 ? 16 + Math.floor(i / 6) * 28 : -16 - Math.floor((i - 12) / 6) * 28)), index = { near: () => streets };
  const make = (order) => { const G = new Gardens({ region: 'west', roads: () => index, free: () => true, ground: () => 0, town: () => 0, way: () => null, door: () => null, snow: () => 0 }); G.add ? G.add(order) : G.set(order); return G; };
  const G = make(list), H = make([...list].reverse()); let n = 0, on = 0; for (const b of list) { const l = G.lawn(b); assert.deepEqual(H.lawn(b), l); if (l) n++; } assert.ok(n > 8, `${n}`);
  for (let x = -80; x <= 80; x += 3.1) for (let z = -50; z <= 50; z += 2.7) { const m = G.mown(x, z); assert.equal(m, list.some((b) => { const l = G.lawn(b); return !!l && inside(l.shape, x, z); })); if (m) { on++; assert.ok(Math.abs(z) > 3); } } assert.ok(on > 200, `${on}`);
});
test('under snow there is none to see', () => {
  const [[b]] = green(1), count = (snow) => { b.rect = null; b.style = S; const G = new Gardens({ region: 'west', roads: () => ({ near: () => streets }), free: () => true, ground: () => 0, town: () => 0, way: () => null, door: () => null, snow: () => snow }); G.set([b]); const M = mesh(); G.build(b, M, piece); return M.sty.filter((v, i) => i % 4 === 0 && v === COAT.LAWN).length; };
  assert.ok(count(false) > 100); assert.equal(count(true), 0);
});
