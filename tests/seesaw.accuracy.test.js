// See-saws (src/seesaw.js, src/bridges.js): the same for every rider, standing where one can stand, turning as a plank with a rider on it does, lying
// the right way for whoever comes, the same in both friends' games and in a replay.
// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { makeFrame } from '../src/geo.js';
import { parseArea } from '../src/trails.js';
import { prepareArea, laddersOf } from '../src/area.js';
import { LADDERS, Crossing, deckAlong, shareAt, planLadders } from '../src/ladders.js';
import { SEESAW as S, planSeesaws, stepSaw, sawAhead, spotOf } from '../src/seesaw.js';
import { Bridges, plankParts, standMesh } from '../src/bridges.js';
import { TestTerrain } from '../src/terrain.js';
import { newBike, placeBike, step } from '../src/bike.js';

const F = makeFrame(50.1, -122.95), j = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/whistler.json.gz', import.meta.url)))), area = parseArea(j.elements, F), P = prepareArea(area), share = shareAt(50.1, -122.95);
const L = planLadders(area.trails, P.features, P.index, share), plan = (trails = area.trails, k = share) => planSeesaws(trails, P.features, P.index, k, L);
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`), DT = 1 / 120, NONE = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
// one across a trail that runs toward -z, on ground that rises with z by `grade`
function stand(grade = 0, bump = null) {
  const at = (q) => ({ x: 0, z: -q, dx: 0, dz: -1, s: q + S.LONG / 2 }), b = deckAlong([at(-S.LONG / 2), at(0), at(S.LONG / 2)], { hw: S.HALF, high: S.HIGH, ramp: 0.5, ladder: true, saw: true, id: 1 }), T = new TestTerrain((x, z) => 100 + grade * z + (bump ? bump(x, z) : 0)), br = new Bridges({ add() {}, remove() {} });
  br.set([b]); br.build(T.fn, T.fn); T.bridges = br; return { b, br, T, height: (x, z) => T.height(x, z), normal: (x, z) => T.normal(x, z), deck: (x, z) => br.under(x, z), surface: () => ({ grip: 1, roll: 0.014, onTrail: true, rough: 0.05, dir: { x: 0, z: -1 }, dist: 0 }) };
}
function ride(w, v, from = 25) {
  const k = newBike(0, 0, 0, 0), ev = [], C = new Crossing(), out = { high: 0, off: 0, hits: [], air: 0, over: null }; placeBike(w, k, 0, from, 0); k.v = { x: 0, y: 0, z: -v };
  for (let i = 0; i < 120 * 30 && k.p.z > -12 && !k.crashed; i++) {
    const u = k.p.z; ev.push(...step(w, k, { ...NONE, pedal: k.speed < v ? 1 : 0, brake: k.speed > v + 0.3 && u > 3 ? 0.4 : 0 }, DT)); const h = w.br.sway([{ x: k.p.x, z: k.p.z, vx: k.v.x, vz: k.v.z, air: !k.grounded }], DT); if (h) out.hits.push({ z: k.p.z, ...h[0] });
    const on = w.br.ladderAt(k.p.x, k.p.z); if (on) { out.high = Math.max(out.high, k.p.y - w.T.fn(k.p.x, k.p.z)); if (k.grounded) out.off = Math.max(out.off, Math.abs(k.p.y - w.height(k.p.x, k.p.z))); } if (!k.grounded) out.air += DT; out.over ||= C.step(on, !!k.crashed, DT);
  }
  return { ...out, ev, k };
}

test('planned from the trail alone: the same every time and in the area worker, never on a beginners\' trail, a road or a jump line', () => {
  const a = plan(), key = (l) => l.map((b) => `${b.id} ${b.path[1].x.toFixed(3)} ${b.path[1].z.toFixed(3)}`).sort(); assert.ok(a.length > 8 && a.length < L.length, `${a.length} see-saws, ${L.length} ladders`);
  assert.deepEqual(key(plan([...area.trails].reverse())), key(a)); assert.equal(plan(area.trails, 0).length, 0); assert.ok(plan(area.trails, LADDERS.SHARE.woods).length < a.length);
  const all = laddersOf(area.trails, P, F); assert.deepEqual(key(all.filter((b) => b.saw)), key(a)); assert.deepEqual(key(all.filter((b) => !b.saw && !b.log)), key(L), 'and the ladders stayed where they were');
  const by = {};
  for (const b of a) {
    const t = area.trails.find((q) => q.id === b.id); by[b.id] = (by[b.id] || 0) + 1; assert.ok(t.kind === 'mtb' && t.diff !== 0 && !LADDERS.SMOOTH.test(t.name || '')); near(b.L, S.LONG, 1e-9);
    for (const p of b.path) { assert.ok(P.index.nearest(p.x, p.z, 2, (q) => q === t).dist < 0.3); assert.equal(P.features.height(p.x, p.z), 0); assert.ok(!P.index.nearest(p.x, p.z, LADDERS.APART - 0.6, (q) => q !== t && q.kind !== 'run')); }
    for (const o of L) if (o.id === b.id) for (const p of o.path) assert.ok(Math.hypot(p.x - b.cx, p.z - b.cz) >= S.APART - 1e-9);
  }
  assert.ok(Math.max(...Object.values(by)) <= S.MOST);
});
test('it stands with an end on the ground, whichever way it lies; where the ground is too steep or a hump is in the way there is none', () => {
  for (const g of [0, 0.06, -0.1]) {
    const { b, T, br } = stand(g); assert.equal(b.none, false); assert.equal(b.home, g < 0 ? 1 : 0, 'it waits for who comes down the hill');
    for (const [i, e] of b.ends.entries()) { const low = b.path[i ? 2 : 0], tall = b.path[i ? 0 : 2]; b.tilt = e; stepSaw(b, [{ x: low.x, z: low.z, vx: 0, vz: 0 }], DT); near(T.height(low.x, low.z) - T.fn(low.x, low.z), S.LIP, 0.011, 'the low end'); assert.ok(T.height(tall.x, tall.z * 0.999) - T.fn(tall.x, tall.z) > 0.9 * 2 * S.HIGH - 0.1); }
    assert.ok(standMesh(b, T.fn).pos.length > 0); assert.equal(br.on(0, 0, 0), true); assert.equal(br.on(0, 0, 0, true), false, 'the trail goes on under it'); assert.equal(br.at(S.HALF + 0.05, 0, 100), null);
  }
  for (const w of [stand(0.3), stand(0, (x, z) => 0.9 * Math.exp(-((z - 1.5) ** 2)))]) { assert.equal(w.b.none, true); assert.equal(w.br.at(0, 0, 100), null); assert.equal(w.br.on(0, 0, 0), false); assert.equal(w.br.pending, 0); assert.equal(standMesh(w.b, w.T.fn).pos.length, 0); assert.equal(w.br.sway([{ x: 0, z: 0, vx: 0, vz: 0 }], DT), null); }
  // its plank: as long and as wide as it is ridden, its beams never under the ground
  const g = plankParts(); let x = 0, z = 0, deep = Infinity; for (let i = 0; i < g.pos.length; i += 3) { x = Math.max(x, Math.abs(g.pos[i])); z = Math.max(z, Math.abs(g.pos[i + 2])); deep = Math.min(deep, g.pos[i + 1] - Math.abs(g.pos[i]) * Math.tan(0.24) + S.HIGH); } near(x, S.LONG / 2, 1e-9); near(z, S.HALF, 1e-9); assert.ok(deep > -0.03, `${deep}`);
});
test('it turns as a plank with so much weight on it does, and only past its middle', () => {
  const { b } = stand(), at = (u) => [{ x: 0, z: -u, vx: 0, vz: 0 }]; for (let i = 0; i < 240; i++) stepSaw(b, at(-0.4), DT); assert.equal(b.tilt, b.ends[0], 'before the middle it lies still');
  // held still at 1 m past it: the angle after t is about half the torque over the inertia, times t²
  const want = S.RIDER * S.G * 1 / (S.INERTIA + S.RIDER), t = 0.2; for (let i = 0; i < t / DT; i++) stepSaw(b, at(1), DT); near(b.ends[0] - b.tilt, want * t * t / 2, want * t * t / 2 * 0.1);
  let hit = 0; for (let i = 0; i < 240; i++) hit = Math.max(hit, stepSaw(b, at(1), DT)); assert.ok(hit > 1 && hit < 3, `${hit} rad/s`); near(b.tilt, b.ends[1], 1e-9); assert.equal(b.rate, 0, 'and it is at rest');
  // nobody near: back to where it is ridden from, in a second or two; off it in the air weighs nothing
  let s = 0; while (b.tilt < b.ends[0] && s < 10) { stepSaw(b, [], DT); s += DT; } assert.ok(s > 0.6 && s < 2, `${s} s`); for (let i = 0; i < 200; i++) stepSaw(b, [{ ...at(1)[0], air: true }], DT); assert.equal(b.tilt, b.ends[0]);
  // the same at another frame rate
  const end = (dt) => { const q = stand().b; for (let i = 0; i < Math.round(0.3 / dt); i++) stepSaw(q, at(1.2), dt); return q.tilt; }; near(end(1 / 120), end(1 / 60), 0.02);
});
test('over it: slowly it tips and lets you down, fast you fly off its end; nobody is thrown off', () => {
  for (const g of [0, 0.08]) for (const v of [2, 3, 4.5]) { const r = ride(stand(g), v); assert.ok(!r.k.crashed && r.k.p.z < -11, `${v} m/s on ${g}`); near(r.k.p.x, 0, 0.05); assert.ok(r.high > S.HIGH - 0.05 && r.high < S.HIGH + 0.45); assert.ok(r.off < 0.05, `wheels on it: ${r.off}`); assert.equal(r.air, 0); assert.ok(r.hits.some((h) => h.b.path[2].z === h.z && h.z < 0), 'heard'); assert.ok(r.over && r.over.len === S.LONG && r.over.time > 0.5, 'and told'); }
  const fast = ride(stand(0.05), 10); assert.ok(!fast.k.crashed && fast.air > 0.3, `${fast.air} s`); assert.ok(fast.ev.some((e) => e.type === 'launch') && !fast.ev.some((e) => e.type === 'crash'));
});
test('from the other side too: it lies with its end down by the time you get there', () => {
  for (const [g, v] of [[-0.03, 3], [-0.06, 5], [-0.04, 9]]) { const w = stand(g); assert.equal(w.b.home, 1); const r = ride(w, v, 45); assert.ok(!r.ev.some((e) => e.type === 'crash'), `${v} m/s`); assert.ok(r.high > S.HIGH - 0.05 && r.k.p.z < -11); }
  // who has just left it does not hold it down for the next one
  const { b } = stand(), gone = { x: 0, z: -4, vx: 0, vz: -4 }, next = { x: 0, z: 9, vx: 0, vz: -4 }; for (let i = 0; i < 240; i++) stepSaw(b, [gone, next], DT); assert.equal(b.tilt, b.ends[0]); for (let i = 0; i < 240; i++) stepSaw(b, [{ ...gone, vz: 4 }], DT); assert.equal(b.tilt, b.ends[1]);
});
test('two games and a replay: a friend weighs it down as you do, and a recording lies as it was ridden', () => {
  const a = stand(0.04), b = stand(0.04), rec = []; const k = newBike(0, 0, 0, 0); placeBike(a, k, 0, 14, 0); k.v = { x: 0, y: 0, z: -3 };
  // (theirs hears of it 20 times a second)
  let seen = null, worst = 0; for (let i = 0; i < 120 * 12 && k.p.z > -8; i++) { step(a, k, { ...NONE, pedal: k.speed < 3 ? 1 : 0 }, DT); const r = { x: k.p.x, z: k.p.z, vx: k.v.x, vz: k.v.z, air: !k.grounded, y: k.p.y }; if (i % 6 === 0) seen = r; a.br.sway([r], DT); b.br.sway([{ ...seen, x: seen.x + seen.vx * (i % 6) * DT, z: seen.z + seen.vz * (i % 6) * DT }], DT); worst = Math.max(worst, Math.abs(a.b.tilt - b.b.tilt)); if (i % 4 === 0) rec.push({ ...r, air: false, tilt: a.b.tilt }); }
  assert.ok(k.p.z <= -8 && worst < 0.05, `${worst} rad apart`);
  const c = stand(0.04); for (const order of [rec, [...rec].reverse()]) for (const f of order) { c.br.sway([f], 1e-4, true); const [u] = spotOf(c.b, f.x, f.z); if (Math.abs(u) > 0.6 && Math.abs(u) < S.LONG / 2) near(c.height(f.x, f.z), f.y, 0.03, 'forwards and backwards'); }
});
test('the hint comes for one ahead of you, not beside or behind', () => {
  const { b, br } = stand(), d = { x: 0, z: -1 }; assert.equal(sawAhead(br.saws, { x: 0, z: 20 }, d, S.TIP), b); for (const [p, q] of [[{ x: 0, z: 60 }, d], [{ x: 9, z: 20 }, d], [{ x: 0, z: -20 }, d], [{ x: 0, z: 20 }, { x: 1, z: 0 }]]) assert.equal(sawAhead(br.saws, p, q, S.TIP), null);
  assert.equal(sawAhead(br.saws, { x: 0, z: -20 }, { x: 0, z: 1 }, S.TIP), b);
});
