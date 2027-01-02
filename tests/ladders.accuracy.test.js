// Ladder bridges, footbridges and boardwalks (src/ladders.js, src/bridges.js): the same for every rider, clear of whatever else is
// built, their boards where the wheels are, over the ground everywhere; a rider keeps his wheels on one at any speed, drops off its
// side, is stopped by it from below, and hears about it only when he rode it from end to end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { LADDERS, CROSSING, Crossing, lay, sharpest, deckAlong, rise, shareAt, planLadders, planMapped, wooden, resolveDeck } from '../src/ladders.js';
import { Bridges, BRIDGE, SINK, THICK, KIND, WOODWORK, deckMesh, planBridges, under, bridgeMaterial } from '../src/bridges.js';
import { parseArea, FeatureIndex, TrailIndex } from '../src/trails.js';
import { makeFrame } from '../src/geo.js';
import { prepareArea } from '../src/world.js';
import { TestTerrain } from '../src/terrain.js';
import { Progress } from '../src/progress.js';
import { newBike, step, LEDGE } from '../src/bike.js';
import { elementsFromTiles } from '../src/osmtiles.js';
import { slim } from '../scripts/bake-spots.mjs';

const j = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/whistler.json.gz', import.meta.url)))), area = parseArea(j.elements, makeFrame(50.1, -122.95)), P = prepareArea(area);
const plan = () => planLadders(area.trails, P.features, P.index, shareAt(50.1, -122.95));
const root = { add() {}, remove() {} }, wavy = Array.from({ length: 80 }, (_, i) => ({ x: 6 * Math.sin(i / 7), z: -i * 2 }));
const line = (x, z) => { let best = { dist: 99 }; for (let i = 0; i + 1 < wavy.length; i++) { const a = wavy[i], b = wavy[i + 1], ex = b.x - a.x, ez = b.z - a.z, l = Math.hypot(ex, ez), t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / l / l)), cx = a.x + ex * t, cz = a.z + ez * t, d = Math.hypot(cx - x, cz - z); if (d < best.dist) best = { dist: d, dir: { x: ex / l, z: ez / l }, cx, cz }; } return best; };
function world({ grade = 0.1, high = 0.8, hw = 0.5, s0 = 30, flat = 14 } = {}) {
  const T = new TestTerrain((x, z) => 100 + grade * z + 0.12 * x + 0.1 * Math.sin(z / 2)), br = new Bridges(root), ramp = LADDERS.RAMP[0] + LADDERS.RAMP[1] * high, b = deckAlong(lay(wavy, s0, s0 + 2 * ramp + flat), { hw, high, ramp, ragged: 0.12, ladder: true });
  br.set([b]); br.build(T.fn, T.fn); T.bridges = br; return { b, br, T, height: (x, z) => T.height(x, z), normal: (x, z) => T.normal(x, z), deck: (x, z) => br.under(x, z), surface: (x, z) => ({ grip: 1, roll: 0.014, onTrail: true, rough: 0.05, ...line(x, z) }) };
}
const NONE = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };

test('planned from the trail alone: the same every time, whatever order the trails come in; more on the coast, none in the desert', () => {
  const a = plan(), key = (l) => l.map((b) => `${b.id} ${b.path[0].x.toFixed(3)} ${b.high.toFixed(4)}`).sort(); assert.ok(a.length > 40, `${a.length}`);
  assert.deepEqual(key(planLadders([...area.trails].reverse(), P.features, P.index, shareAt(50.1, -122.95))), key(a));
  const alps = planLadders(area.trails, P.features, P.index, shareAt(47.4, 12.6)); assert.ok(alps.length < a.length * 0.6 && alps.length > 5, `${alps.length} of ${a.length}`); assert.equal(planLadders(area.trails, P.features, P.index, shareAt(38.6, -109.5, true)).length, 0);
  assert.equal(shareAt(49.35, -123.05), LADDERS.SHARE.coast);
});
test('each fits: on a bike trail that is no road or jump line, along its line, no tighter than its bend, clear of jumps, berms and other trails', () => {
  for (const b of plan()) {
    const t = area.trails.find((q) => q.id === b.id); assert.ok(t.kind === 'mtb' && !LADDERS.SMOOTH.test(t.name)); assert.ok(sharpest(b.path) < 1 / LADDERS.BEND); assert.ok(b.high >= LADDERS.HIGH[0] && b.high <= LADDERS.HIGH[1] && b.L > 2 * b.ramp + LADDERS.FLAT[0] - 1);
    for (const p of b.path) { assert.ok(P.index.nearest(p.x, p.z, 2, (q) => q === t).dist < 0.35); assert.equal(P.features.height(p.x, p.z), 0); assert.ok(!P.index.nearest(p.x, p.z, LADDERS.APART - 0.01, (q) => q !== t && q.kind !== 'run')); }
  }
  const by = {}; for (const b of plan()) by[b.id] = (by[b.id] || 0) + 1; assert.ok(Math.max(...Object.values(by)) <= LADDERS.MOST[1]);
});
test('what the map says is built: bridges in one span, winding ones and boardwalks along the way; the rest is left alone', () => {
  assert.deepEqual([{ bridge: 'yes' }, { bridge: 'boardwalk' }, { surface: 'wood' }, { bridge: 'no' }, { surface: 'gravel' }, {}].map(wooden), ['bridge', 'boardwalk', 'boardwalk', null, null, null]);
  const T = (pts, tags, kind = 'path') => ({ kind, tags, pts, len: pts.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - pts[i].x, p.z - pts[i].z), 0), width: 1.3, id: 'w' });
  const straight = [{ x: 0, z: 0 }, { x: 0, z: 18 }], bent = Array.from({ length: 12 }, (_, i) => ({ x: 20 * Math.cos(i / 6), z: 20 * Math.sin(i / 6) }));
  const out = planMapped([T(straight, { bridge: 'yes' }), T(bent, { bridge: 'yes' }), T(straight, { surface: 'wood' }), T(straight, { bridge: 'no' }), T([{ x: 0, z: 0 }, { x: 0, z: 1 }], { bridge: 'yes' }), T(straight, { bridge: 'yes' }, 'run')]);
  assert.equal(out.length, 3); assert.ok(!out[0].path && out[0].L === 18 && out[0].river); assert.ok(out[1].path && out[1].rails); assert.ok(out[2].path && !out[2].rails && Math.abs(out[2].L - 18 - 2 * LADDERS.MAP.RAMP) < 1e-6);
  // a creek under one of them needs no bridge of ours; ten metres on it does
  const creek = (z) => [{ w: 3, cls: 'stream', pts: [[-20, z], [20, z]] }], long = T([{ x: 0, z: -40 }, { x: 0, z: 60 }], {}); assert.equal(planBridges([long], creek(9), out.slice(0, 1)).length, 0); assert.equal(planBridges([long], creek(40), out.slice(0, 1)).length, 1); assert.ok(under(out[0], 0, 9) && !under(out[0], 3, 9));
  // and the baked parks keep the tags that say so
  assert.deepEqual(slim({ elements: [{ type: 'way', id: 1, tags: { highway: 'path', bridge: 'yes', surface: 'wood', note: 'x' }, geometry: [] }] }).elements[0].tags, { highway: 'path', bridge: 'yes', surface: 'wood' });
});
test('its boards lie over the ground everywhere between its ramps, start in the trail at both ends, and rise and fall gently', () => {
  for (const grade of [0, 0.1, 0.3]) for (const high of [0.4, 0.95]) {
    const { b, T } = world({ grade, high }), n = b.path.length;
    for (let i = 0; i < n; i++) { const p = b.path[i]; for (const s of [-1, 0, 1]) { const g = T.fn(p.x - p.dz * b.hw * s, p.z + p.dx * b.hw * s); if (b.path[i].s > 1.5 && b.path[i].s < b.L - 1.5) assert.ok(b.y[i] > g - 0.001 + high * rise(p.s, b.L, b.ramp)); if (rise(p.s, b.L, b.ramp) === 1) assert.ok(b.y[i] - g < high + 0.45); } }
    for (const i of [0, n - 1]) assert.ok(Math.abs(b.y[i] - T.fn(b.path[i].x, b.path[i].z) + SINK) < 1e-9);
    // no kink a wheel would feel: its slope changes by less than a fifth a metre
    for (let i = 2; i + 2 < n; i++) assert.ok(Math.abs(b.up[i + 1] - b.up[i]) < 0.2, `${grade} ${high} ${i}: ${b.up[i + 1] - b.up[i]}`);
  }
  const { b } = world(); assert.equal(resolveDeck(b, (x, z) => (z < -45 ? null : 0)), false);   // (its ground is not in yet)
});
test('a wheel anywhere on it stands on the boards as drawn, with no gap in the bends, and beside it on the ground', () => {
  const { b, br, T } = world(), g = deckMesh(b, T.fn), tops = [];
  for (let k = 0; k < g.pos.length; k += 9) if (g.wood[k + 2] === KIND.DECK && g.nrm[k + 1] > 0.5) tops.push(g.pos.slice(k, k + 9));
  const drawn = (x, z) => { let y = null; for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of tops) { const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz), u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, w = 1 - u - v; if (u >= -1e-6 && v >= -1e-6 && w >= -1e-6) y = Math.max(y ?? -1e9, u * ay + v * by + w * cy); } return y; };
  let looked = 0; for (let s = 1.6; s < b.L - 1.6; s += 0.11) for (const o of [-0.98, -0.5, 0, 0.5, 0.98]) {
    let i = 0; while (b.path[i + 1].s < s) i++; const t = (s - b.path[i].s) / (b.path[i + 1].s - b.path[i].s), m = (f) => b.path[i][f] * (1 - t) + b.path[i + 1][f] * t, l = Math.hypot(m('dx'), m('dz')), x = m('x') - m('dz') / l * b.hw * o, z = m('z') + m('dx') / l * b.hw * o, y = T.height(x, z), d = drawn(x, z);
    assert.ok(d != null && Math.abs(y - d) < 0.025, `${s} ${o}: ${y} ${d}`); assert.ok(br.under(x, z) && br.on(x, z, 0) === rise(s, b.L, b.ramp) > 0.12 || Math.abs(rise(s, b.L, b.ramp) - 0.12) < 0.12); looked++;
  }
  assert.ok(looked > 500); const p = b.path[14]; for (const o of [-1.1, 1.1]) { const x = p.x - p.dz * b.hw * o, z = p.z + p.dx * b.hw * o; assert.equal(T.height(x, z), T.fn(x, z)); assert.ok(!br.under(x, z) && br.on(x, z, 0.3)); }
  // which way is up: square to the boards right up to the edge
  for (const o of [0, 0.9]) { const n = T.normal(p.x - p.dz * b.hw * o, p.z + p.dx * b.hw * o); assert.ok(Math.abs(n.x * -p.dz + n.z * p.dx) < 0.02 && n.y > 0.95, `${o} ${JSON.stringify(n)}`); }
  // posts reach into the ground, and nothing of it hangs under it but them
  assert.ok(g.pos.length === g.nrm.length && g.pos.length === g.wood.length && g.pos.length === g.col.length && g.pos.every(Number.isFinite)); assert.ok(g.pos.length / 9 < 2600, `${g.pos.length / 9} triangles`);
});
test('split boards: the strip is as wide as the longest of them, and the shader cuts each', () => {
  assert.equal(LADDERS.RAGGED, WOODWORK.RAGGED); const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>' }; bridgeMaterial().onBeforeCompile(sh); assert.ok(sh.fragmentShader.includes(`abs(q.y) > 1.0 + ${WOODWORK.RAGGED.toFixed(3)} * mix`));
});

test('a bridge in the vector tiles is told of beside its trail, which stays one trail', () => {
  const ext = 4096, f = (y0, y1, brunnel) => ({ type: 2, tags: { class: 'path', subclass: 'path', ...(brunnel ? { brunnel } : {}) }, geom: [[[2000, y0], [2000, y1]]] }), z = 14, x = 2592, y = 5612;
  const got = elementsFromTiles([{ z, x, y, layers: { transportation: { extent: ext, features: [f(1000, 1500), f(1500, 1530, 'bridge'), f(1530, 2200)] } } }], 49.35, -123.05).elements; assert.deepEqual(got.map((e) => e.type), ['way', 'span']); assert.deepEqual(got[1].tags, { highway: 'path', bridge: 'yes' });
  const A = parseArea(got, makeFrame(49.35, -123.05)); assert.equal(A.trails.length, 1); assert.equal(A.spans.length, 1); assert.ok(A.trails[0].len > 20 * A.spans[0].len); const [b] = planMapped(A.spans); assert.ok(b && Math.abs(b.L - A.spans[0].len) < 0.1 && A.trails[0].pts.some((p) => Math.hypot(p.x - b.cx, p.z - b.cz) < 400));
});

test('a park full of them: only those near the rider are put together, the nearest first, the others as he comes', () => {
  const br = new Bridges(root), l = plan(); br.set(l); const at = l[20], far = (b) => Math.hypot(b.cx - at.cx, b.cz - at.cz) - b.L / 2; br.look(at.cx, at.cz); br.build(() => 0, () => 0, 0); assert.ok(at.geo && l.filter((b) => b.geo).length === 1, 'the nearest first');
  let n = 0; while (br.dirty && n++ < 500) br.build(() => 0, () => 0, 0); assert.ok(l.every((b) => !!b.geo === far(b) < BRIDGE.BUILD)); assert.ok(l.some((b) => !b.geo)); assert.equal([...br.meshes.values()].reduce((s, m) => s + m.userData.of.length, 0), l.filter((b) => b.geo).length);
  const next = l.find((b) => !b.geo); br.look(at.cx + 10, at.cz); assert.ok(!br.dirty); br.look(next.cx, next.cz); assert.ok(br.dirty); br.build(() => 0, () => 0); assert.ok(next.geo && !br.dirty);
});

test('behind the loading screen only the bridges round the start are put together, the others once one rides', () => {
  const br = new Bridges(root), l = plan(); br.set(l); const at = l[20], far = (b) => Math.hypot(b.cx - at.cx, b.cz - at.cz) - b.L / 2, up = (r) => assert.ok(l.every((b) => !!b.geo === far(b) < r), `those within ${r} m`), all = (first) => { let n = 0; while (br.dirty && n++ < 500) br.build(() => 0, () => 0, 0, first); };
  br.from = { x: at.cx, z: at.cz }; all(true); up(BRIDGE.FIRST); assert.ok(l.some((b) => !b.geo && far(b) < BRIDGE.BUILD), 'there is something to leave for later');
  br.look(at.cx, at.cz); assert.ok(!br.dirty, 'and nobody waits for it'); br.rest(); all(false); up(BRIDGE.BUILD); br.rest(); assert.ok(!br.dirty, 'once');
});

// a rider who looks where the trail goes
function ride(w, v, { from = 5, steer = null, secs = 40, end = -140 } = {}) {
  const b = newBike(wavy[from].x, 0, wavy[from].z), out = { evs: [], air: 0, off: 0, over: [], b }, C = new Crossing(); b.p.y = w.height(b.p.x, b.p.z); { const q = wavy[from + 1]; b.yaw = Math.atan2(-(q.x - b.p.x), -(q.z - b.p.z)); } b.v = { x: -Math.sin(b.yaw) * v, y: 0, z: -Math.cos(b.yaw) * v };
  for (let i = 0; i < secs * 120 && b.p.z > end && !b.crashed; i++) {
    const l = line(b.p.x, b.p.z), a = Math.max(2.5, b.speed * 0.45), want = Math.atan2(-(l.cx + l.dir.x * a - b.p.x), -(l.cz + l.dir.z * a - b.p.z)); let d = want - b.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); const sp = Math.hypot(b.v.x, b.v.z), was = b.p.y;
    out.evs.push(...step(w, b, { ...NONE, steer: steer ? steer(b, i / 120) ?? Math.max(-1, Math.min(1, -d * 3)) : Math.max(-1, Math.min(1, -d * 3)), pedal: sp < v ? 1 : 0, brake: sp > v + 0.5 ? 1 : 0 }, 1 / 120));
    if (!b.grounded) out.air += 1 / 120; out.jump = Math.max(out.jump || 0, Math.abs(b.p.y - was)); const o = C.step(w.br.ladderAt(b.p.x, b.p.z), !!b.crashed, 1 / 120); if (o) out.over.push(o); if (w.br.ladderAt(b.p.x, b.p.z)) out.rode = true; else if (out.rode && !out.over.length) out.off++;
  }
  return out;
}
test('ridden at any speed: wheels on the boards from end to end, no throw into the air, no crash, and it counts once', () => {
  for (const grade of [0, 0.12]) for (const high of [0.4, 0.95]) for (const v of [3, 6, 9]) {
    const w = world({ grade, high }), r = ride(w, v); assert.ok(!r.b.crashed && r.air < 0.15 && r.jump < 0.12, `${grade} ${high} ${v}: air ${r.air} jump ${r.jump} ${r.evs.map((e) => e.type)}`);
    assert.equal(r.over.length, 1, `${grade} ${high} ${v}`); assert.ok(Math.abs(r.over[0].len - w.b.L) < 1e-9 && Math.abs(r.over[0].time - w.b.L / v) < w.b.L / v * 0.35);
  }
});
test('ridden off the side: you drop, you are in the air on the way, you land beside it, and it does not count', () => {
  const w = world({ high: 0.95 }), r = ride(w, 5, { steer: (b) => (b.p.z < w.b.path[14].z ? 1 : null), secs: 9 }); assert.equal(r.over.length, 0); assert.ok(r.air > 0.12 && r.air < 0.9, `${r.air}`); assert.ok(r.jump < 0.12, `it fell, it was not put down: ${r.jump}`); assert.ok(r.evs.some((e) => e.type === 'land'));
});
test('from below its side is a wall: slowly you are turned along it, hard you are off; never on top of it all at once', () => {
  const w = world({ high: 0.95, grade: 0 }), m = w.b.path[14], side = [-m.dz, m.dx];
  for (const [v, off] of [[2.5, false], [8, true]]) {
    const b = newBike(m.x + side[0] * 4, 0, m.z + side[1] * 4); b.p.y = w.height(b.p.x, b.p.z); b.yaw = Math.atan2(side[0], side[1]); b.v = { x: -side[0] * v, y: 0, z: -side[1] * v }; let top = 0, why = null, was = b.p.y;
    for (let i = 0; i < 240 && !b.crashed; i++) { for (const e of step(w, b, { ...NONE, pedal: off ? 1 : 0.2 }, 1 / 120)) if (e.type === 'crash') why = e.why; top = Math.max(top, b.p.y - was); was = b.p.y; assert.ok(!(w.deck(b.p.x, b.p.z) && b.p.y < w.height(b.p.x, b.p.z) - LEDGE.UP)); }
    assert.equal(!!b.crashed, off, `${v} m/s`); if (off) assert.equal(why, 'Hit the woodwork'); assert.ok(top < 0.12, `${top}`);
  }
});
test('it counts only from end to end, either way, and not after a fall or from the side', () => {
  const b = { L: 20 }, go = (list) => { const C = new Crossing(), out = []; for (const s of list) { const o = C.step(s === null || s === 'x' ? null : { b, s }, s === 'x', 0.1); if (o) out.push(o); } return out.length; }, up = Array.from({ length: 41 }, (_, i) => Math.min(19.9, i / 2 + 0.05));
  assert.equal(go([null, ...up, null, null]), 1); assert.equal(go([null, ...[...up].reverse(), null]), 1); assert.equal(go([null, ...up.slice(0, 20), null, ...up.slice(20), null]), 0); assert.equal(go([null, ...up.slice(10), null]), 0); assert.equal(go([null, ...up.slice(0, 20), 'x', ...up.slice(20), null]), 0); assert.equal(go([null, ...up.slice(0, 20), ...up.slice(0, 20).reverse(), null]), 0); assert.ok(CROSSING.END > 1);
  const p = new Progress({ getItem: () => null, setItem() {} }), got = p.ladder(); assert.equal(p.stats.ladders, 1); assert.ok(JSON.stringify(got).includes('ladder1'));
});
test('dozens in one park cost little to plan and little to ask', () => {
  const t0 = performance.now(), l = plan(); assert.ok(performance.now() - t0 < 250); const br = new Bridges(root); br.set(l); br.build(() => 0, () => 0); let n = 0; const t1 = performance.now(); for (let k = 0; k < 40; k++) for (const b of l) for (const p of b.path) if (br.at(p.x, p.z, 0) != null) n++; const per = (performance.now() - t1) / (40 * l.length * l[0].path.length); assert.ok(n > 1000 && per < 0.02, `${per} ms`); assert.ok(BRIDGE.CELL === 16 && THICK > 0);
});
