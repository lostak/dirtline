// Log rides (src/logs.js, src/bridges.js): the same for every rider, beside the trail and never on it, lying on the ground as a tree does, no kink to
// throw you off, and rideable: steer onto one and let go, and it carries you to its far end.
// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { makeFrame } from '../src/geo.js';
import { parseArea, pointAt } from '../src/trails.js';
import { prepareArea, laddersOf } from '../src/area.js';
import { LADDERS, Crossing, shareAt } from '../src/ladders.js';
import { LOGS as K, planLogs, resolveLog, thickAt, flatOf, onLog, holdOf, logAhead } from '../src/logs.js';
import { Bridges, logMesh, KIND } from '../src/bridges.js';
import { TestTerrain } from '../src/terrain.js';
import { newBike, placeBike, step } from '../src/bike.js';

const F = makeFrame(50.1, -122.95), j = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/whistler.json.gz', import.meta.url)))), area = parseArea(j.elements, F), P = prepareArea(area), share = shareAt(50.1, -122.95);
const all = laddersOf(area.trails, P, F), logs = all.filter((b) => b.log), wood = all.filter((b) => !b.log), key = (l) => l.map((b) => `${b.id} ${b.cx.toFixed(3)} ${b.cz.toFixed(3)}`).sort();
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`), DT = 1 / 120, NONE = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
// one beside a straight trail that runs toward -z from (0, 0), on ground of this height
const TRAIL = { id: 7, kind: 'mtb', diff: 2, width: 1.3, len: 200, tags: {}, pts: [{ x: 0, z: 0 }, { x: 0, z: -200 }] };
function one(h = () => 100) {
  let t = TRAIL, l = []; for (let id = 1; !l.length; id++) l = planLogs([t = { ...TRAIL, id }], null, null, 1); const b = structuredClone(l[0]), T = new TestTerrain(h), br = new Bridges({ add() {}, remove() {} }); br.set([b]); br.build(T.fn, T.fn); T.bridges = br;
  const surface = (x, z) => { const d = Math.abs(x), s = { onTrail: d < 1.15, grip: 1, roll: 0.014, rough: 0.05, dir: { x: 0, z: -1 }, dist: d, cx: 0, cz: z }, H = br.holdAt(x, z); return H ? { ...s, hold: H } : s; };
  return { b, br, T, fn: T.fn, height: (x, z) => T.height(x, z), normal: (x, z) => T.normal(x, z), deck: (x, z) => br.under(x, z), surface };
}

test('planned from the trail alone: the same every time and for the area worker, and no ladder, see-saw or jump moved for them', () => {
  assert.ok(logs.length > 20, `${logs.length}`); assert.deepEqual(key(planLogs([...area.trails].reverse(), P.features, P.index, share, wood)), key(logs)); assert.equal(planLogs(area.trails, P.features, P.index, 0, wood).length, 0);
  assert.ok(planLogs(area.trails, P.features, P.index, LADDERS.SHARE.woods, wood).length < logs.length); const by = {};
  for (const b of logs) { const t = area.trails.find((q) => q.id === b.id); by[b.id] = (by[b.id] || 0) + 1; assert.ok(t.kind === 'mtb' && t.diff !== 0 && !LADDERS.SMOOTH.test(t.name || '')); assert.ok(b.trunk >= K.LONG[0] && b.trunk <= K.LONG[1]); near(b.L, b.trunk + 2 * K.RAMP, 1e-9); }
  assert.ok(Math.max(...Object.values(by)) <= K.MOST);
});
test('beside the trail: room between them all the way, its butt never in the way of who stays on the trail, and clear of everything else built', () => {
  for (const b of logs) {
    const t = area.trails.find((q) => q.id === b.id); for (const p of b.path) {
      const d = P.index.nearest(p.x, p.z, 6, (q) => q === t).dist, r = thickAt(b, p.s); assert.ok(d - r > t.width / 2 + 0.05, `${t.name}: ${d - r}`); assert.ok(d < 2.2 + t.width / 2, `${d}`); assert.equal(P.features.height(p.x, p.z), 0);
      assert.ok(!P.index.nearest(p.x, p.z, 2.5, (q) => q !== t && q.kind !== 'run'));
    }
    for (const o of all) if (o !== b && o.id === b.id) assert.ok(o.path.every((p) => b.path.every((q) => Math.hypot(p.x - q.x, p.z - q.z) > 3)));
  }
});
test('it lies on the ground as a trunk does: straight, round under its flat, neither hanging in the air nor buried; where none could lie there is none', () => {
  for (const h of [() => 100, (x, z) => 100 + 0.12 * z, (x, z) => 100 + 0.1 * Math.sin(z / 6)]) {
    const { b, T, br } = one(h); assert.equal(b.none, false); const on = b.path.map((p, i) => [p, b.y[i]]).filter(([p]) => p.s > b.ramp && p.s < b.L - b.ramp);
    for (let i = 1; i + 1 < on.length; i++) near(on[i][1], (on[i - 1][1] + on[i + 1][1]) / 2, 1e-9, 'straight');
    for (const [p, y] of on) { const r = thickAt(b, p.s), up = y - T.fn(p.x, p.z); assert.ok(up > 0.35 && up < 1, `${up}`); assert.ok(up - r - flatOf(r) < K.GROUND.HANG); near(T.height(p.x, p.z), y, 1e-9); assert.equal(br.on(p.x, p.z, 0), true); assert.equal(br.at(p.x + K.HALF + 0.03, p.z, 0), null, 'no wider than its flat'); }
    near(b.ya, T.fn(b.path[0].x, b.path[0].z), 0.07, 'its ramps begin at the ground'); near(b.yb, T.fn(b.path.at(-1).x, b.path.at(-1).z), 0.07);
    assert.equal(br.on(0, b.cz, 0), false, 'the trail goes on beside it'); assert.equal(br.on(0, b.cz, 1.5), false, 'and keeps its rocks');
  }
  for (const h of [(x) => 100 + 0.6 * x, (x, z) => 100 + 1.5 * Math.sin(z / 3), (x) => 100 - (Math.abs(x) > 0.9 ? 0.8 : 0)]) { const { b, br, T } = one(h); assert.equal(b.none, true); assert.equal(br.at(b.cx, b.cz, 100), null); assert.equal(br.on(b.cx, b.cz, 0), false); assert.equal(br.holdAt(b.cx, b.cz), null); assert.equal(logMesh(b, T.fn).pos.length, 0); assert.equal(br.pending, 0); }
  assert.equal(resolveLog(structuredClone(logs[0]), () => null), false, 'and it waits for its ground');
});
test('what is drawn is what is ridden: the flat where the tyres are, as wide, sound triangles, their sides facing out', () => {
  const { b, T } = one((x, z) => 100 + 0.08 * z), g = logMesh(b, T.fn), n = g.pos.length / 3; for (const f of ['col', 'nrm', 'wood']) assert.equal(g[f].length, g.pos.length); assert.ok(g.pos.every(Number.isFinite) && g.nrm.every(Number.isFinite)); let flat = 0, out = 0, bark = 0;
  for (let i = 0; i < n; i++) { const k = g.wood[3 * i + 2], x = g.pos[3 * i], y = g.pos[3 * i + 1], z = g.pos[3 * i + 2], [s, c] = onLog(b, x, z); if (k === KIND.HEWN) { flat++; near(Math.abs(c), K.HALF, 1e-6); near(y, T.height(x - (x - b.cx) * 0.02, z), 2e-3); } if (k === KIND.BARK) { bark++; assert.ok(Math.abs(c) < K.R[0] * 1.1 && s > b.ramp - 1e-6 && s < b.L - b.ramp + 1e-6); } }
  assert.ok(flat > 30 && bark > 300);
  for (let i = 0; i < n; i += 3) { const k = g.wood[3 * i + 2]; if (k !== KIND.BARK && k !== KIND.HEWN) continue; const v = (q) => [0, 1, 2].map((e) => g.pos[3 * (i + q) + e]), [A, B, C] = [v(0), v(1), v(2)], e = B.map((q, a) => q - A[a]), f = C.map((q, a) => q - A[a]), N = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; if (Math.hypot(...N) < 1e-9) continue; const d = N[0] * g.nrm[3 * i] + N[1] * g.nrm[3 * i + 1] + N[2] * g.nrm[3 * i + 2]; assert.ok(d > 0, 'wound the way it faces'); out++; }
  assert.ok(out > 100); assert.ok(n < 4000, `${n}`);
});
// rides at it from `from` m before its ramp, `c` m beside its line, at v m/s, hands off once at its line; steer: more input
function ride(w, v, c = 0, from = 8, more = () => ({})) {
  const { b } = w, a = b.path[0], dz = a.dz, k = newBike(0, 0, 0, 0), C = new Crossing(), out = { over: null, air: 0, off: 0, most: 0, k, tilt: 0 }; placeBike(w, k, a.x - dz * c, a.z - dz * from, 0); k.v = { x: 0, y: 0, z: -v };
  for (let i = 0; i < 120 * 40 && !k.crashed; i++) { const [u, q] = onLog(b, k.p.x, k.p.z); if (u > b.L + 6) break; step(w, k, { ...NONE, pedal: k.speed < v ? 0.6 : 0, brake: k.speed > v + 0.3 ? 0.3 : 0, ...more(u, q, k) }, DT); if (u > 0 && u < b.L) { out.most = Math.max(out.most, Math.abs(q)); if (!k.grounded) out.air += DT; } out.over ||= C.step(w.br.ladderAt(k.p.x, k.p.z), !!k.crashed, DT); }
  return out;
}
test('on its line you let go, and it carries you from end to end: at every pace one rides them, on the flat and down a hill, from a little beside it too', () => {
  for (const h of [() => 100, (x, z) => 100 + 0.12 * z]) for (const v of [2.5, 4, 6, 7.5]) for (const c of [0, 0.2, -0.3]) {
    const w = one(h), r = ride(w, v, c); assert.ok(r.over && r.over.b === w.b && !r.k.crashed, `${v} m/s, ${c} beside: ${JSON.stringify({ u: onLog(w.b, r.k.p.x, r.k.p.z), most: r.most, air: r.air })}`); assert.ok(r.most < K.HALF + Math.abs(c)); assert.ok(r.air < 0.35, `${r.air} s in the air at ${v}`);
  }
});
test('who keeps to the trail never notices it, who steers off it drops to the ground, and the help comes and goes without a step', () => {
  const w = one(), { b } = w, k = newBike(0, 0, 0, 0); placeBike(w, k, 0, b.path[0].z + 10, 0); k.v = { x: 0, y: 0, z: -6 }; let wide = 0; for (let i = 0; i < 120 * 8; i++) { step(w, k, { ...NONE, pedal: k.speed < 6 ? 0.6 : 0 }, DT); wide = Math.max(wide, Math.abs(k.p.x)); near(k.p.y, 100, 0.02); } assert.ok(wide < 0.15, `${wide}`);
  const r = ride(w, 4, 0, 8, (u) => (u > b.L / 2 ? { steer: 0.9 } : {})); assert.equal(r.over, null); assert.ok(!r.k.crashed, 'half a metre is no fall');
  assert.equal(holdOf(b, 0, b.cz), null); let was = null; for (let q = -K.LEAD - 1; q < b.L + K.LEAD + 1; q += 0.05) { const h = holdOf(b, b.path[0].x, b.path[0].z - q), v = h ? h.k : 0; if (was != null) assert.ok(Math.abs(v - was) < 0.03); was = v; }
  was = null; for (let c = -1; c < 1; c += 0.01) { const h = holdOf(b, b.cx + c, b.cz), v = h ? h.k : 0; if (was != null) assert.ok(Math.abs(v - was) < 0.06); was = v; if (Math.abs(c) < K.HALF) near(v, 1, 1e-9); }
});
test('the hint names the side it is on, whichever way you come, and only when you ride at it', () => {
  const { b, br } = one(), x = b.path[0].x, dir = (s) => ({ x: 0, z: -s }), a = b.path[0].z + 15, e = b.path.at(-1).z - 15;
  assert.equal(logAhead(br.logs, { x: 0, z: a }, dir(1)).left, x < 0); assert.equal(logAhead(br.logs, { x: 0, z: e }, dir(-1)).left, x > 0); assert.equal(logAhead(br.logs, { x: 0, z: a }, dir(-1)), null); assert.equal(logAhead(br.logs, { x: 0, z: a }, { x: 1, z: 0 }), null); assert.equal(logAhead(br.logs, { x: 30, z: a }, dir(1)), null);
});
