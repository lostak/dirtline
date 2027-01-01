// The pump track (src/pumptrack.js): its shape, where it goes, that pumping keeps you going and pedals aren't needed, the laps, who catches whom, and that
// what is drawn is what is ridden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LOOP, PUMP, Chase, Laps, Pumps, WIDEST, bedOf, bendAt, cleanLap, cleanPump, findFlat, fits, highAt, lapOf, medalOf, onLoop, packPump, paceOf, shapeAt, spotOn, startAt, startOf, topOf, turnAt, whereOn } from '../src/pumptrack.js';
import { pumpGeometry, tarMaterial, turfMaterial, PumpLook } from '../src/pumptrack-look.js';
import { newBike, placeBike, step, TUNING } from '../src/bike.js';
import { TestTerrain } from '../src/terrain.js';
import { FeatureIndex } from '../src/trails.js';
import { Progress } from '../src/progress.js';
import * as THREE from '../vendor/three.module.min.js';

const near = (a, b, e, m = '') => assert.ok(Math.abs(a - b) <= e, `${m} ${a} vs ${b}`), free = () => true, RIM = PUMP.HALF + PUMP.EDGE, L = LOOP.len;
const tilted = (gx, gz = 0) => (x, z) => 100 + gx * x + gz * z;
function place(ground, yaw = 0, x = 0, z = 0) {
  const T = new TestTerrain(ground), P = new Pumps(), { b } = P.put('me', x, z, yaw, {}, 0); P.lay(ground); T.pumps = P;
  return { b, P, T, w: { height: (a, c) => T.height(a, c), normal: (a, c) => T.normal(a, c), surface: (a, c) => P.surface(a, c) || { grip: 0.85, roll: 0.03, onTrail: false, dir: null } } };
}
// Somebody rides for T s without a pedal, from v m/s at the line. push(wave, t): PUMP held? wave: where in a wave they are, late: s they are late
function ride(ground, { v = 6, T = 50, late = 0, yaw = 0, push = (u) => u > PUMP.PUSH[0] || u < PUMP.PUSH[1] - 1, steer = 0 } = {}) {
  const { b, P, w } = place(ground, yaw), s0 = startOf(b), k = newBike(0, 0, 0, 0), laps = new Laps(), out = { laps: [], crash: 0, air: 0, wide: 0 }; placeBike(w, k, s0.x, s0.z, s0.yaw); k.v = { x: -Math.sin(s0.yaw) * v, y: 0, z: -Math.cos(s0.yaw) * v }; const was = TUNING.assist; TUNING.assist = 1;
  for (let t = 0; t < T; t += 1 / 120) {
    const o = P.on(k.p.x, k.p.z, 0.4), u = o ? (((o.s - k.speed * late) / L * PUMP.WAVES) % 1 + 1) % 1 : 0.5; for (const e of step(w, k, { pedal: 0, brake: 0, steer, lean: 0, hop: false, trick: !!o && push(u, t), tuck: false, sprint: false }, 1 / 120)) if (e.type === 'crash') out.crash++;
    if (!k.grounded) out.air += 1 / 120; if (o) out.wide = Math.max(out.wide, Math.abs(o.c)); const e = laps.step(t, o, !!o, false); if (e && e.kind === 'lap') out.laps.push(e.time); if (k.speed < 0.3 && t > 1) break;
  }
  TUNING.assist = was; return { ...out, v: k.speed };
}

test('the line is one smooth loop that never comes near itself', () => {
  near(L, 101, 3); assert.equal(LOOP.pts.length, LOOP.N); let turn = 0; LOOP.pts.forEach((p, i) => { const q = LOOP.pts[(i + 1) % LOOP.N]; near(Math.hypot(q[0] - p[0], q[1] - p[1]), LOOP.step, 0.002); turn += LOOP.turn[i] * LOOP.step; near(LOOP.turn[i], LOOP.turn[(i + 1) % LOOP.N], 0.03, 'no kink'); assert.ok(Math.abs(LOOP.turn[i]) < 1 / 5.5); }); near(turn, -2 * Math.PI, 0.05, 'once round, to the left');
  for (let i = 0; i < LOOP.N; i += 4) for (let j = 0; j < LOOP.N; j += 4) { const d = Math.min(Math.abs(i - j), LOOP.N - Math.abs(i - j)) * LOOP.step; if (d > 14) assert.ok(Math.hypot(LOOP.pts[i][0] - LOOP.pts[j][0], LOOP.pts[i][1] - LOOP.pts[j][1]) > 2 * RIM, `${i} ${j}`); }
});
test('a place beside the line is found as far along and across as it was set', () => {
  for (let i = 0; i < LOOP.N; i += 7) for (const c of [-2.9, -1.5, -0.4, 0, 0.7, 1.5, 3]) { const p = LOOP.pts[i], d = LOOP.dir[i], o = onLoop(p[0] + d[1] * c, p[1] - d[0] * c); near(o.c, c, 0.03, `across at ${i}`); near(((o.s - i * LOOP.step + L * 1.5) % L) - L / 2, 0, 0.06, `along at ${i} ${c}`); } assert.equal(onLoop(90, 0), null);
});
test('rollers on the straights, banked outwards in the turns, and no step or hole anywhere', () => {
  let hi = 0, flat = 0; for (let i = 0; i < LOOP.N; i++) { const o = { s: i * LOOP.step, i, t: 0 }, k = bendAt(o), y = [-1.4, 0, 1.4].map((c) => shapeAt(o, c)); hi = Math.max(hi, ...y); if (Math.abs(k) < 0.02) { flat++; near(y[0], y[2], 0.03); } if (Math.abs(k) > 0.95) assert.ok((k < 0 ? y[2] - y[0] : y[0] - y[2]) > 1.1, `outside higher at ${i}`); assert.ok(Math.sign(k) === Math.sign(turnAt(o)) || Math.abs(k) < 0.1); } assert.ok(hi > 1.4 && hi < 2); assert.ok(flat > LOOP.N * 0.2);
  for (let a = -24; a < 24; a += 0.1) for (let e = -15; e < 12; e += 0.1) { const h = highAt(a, e); assert.ok(h >= 0 && Math.abs(highAt(a + 0.1, e) - h) < 0.2 && Math.abs(highAt(a, e + 0.1) - h) < 0.2, `${a} ${e}`); }
});
test('it lies as the land does, a little at most, never under it, and where there is no room there is none', () => {
  const g = (x, z) => 50 + 0.08 * x + 0.03 * z + 0.15 * Math.sin(x / 5), { b, T } = place(g, 0.7, 30, -20); assert.ok(Math.hypot(b.bed.ga, b.bed.ge) <= PUMP.TILT + 1e-9); assert.ok(b.bed.fill > PUMP.FREE && b.bed.fill < PUMP.FILL); near(Math.hypot(...[b.bed.ga, b.bed.ge]), PUMP.TILT, 1e-6);
  for (let a = -23; a < 23; a += 0.7) for (let e = -14; e < 11; e += 0.7) { const p = spotOn(b, a, e), o = onLoop(a, e); assert.ok(T.height(p.x, p.z) >= g(p.x, p.z) - 1e-9); if (o.c < RIM) near(T.height(p.x, p.z), topOf(b, a, e), 1e-9); } const far = spotOn(b, 60, 0); assert.equal(T.height(far.x, far.z), g(far.x, far.z));
  assert.ok(fits(0, 0, 0, tilted(0.03), free)); assert.equal(fits(0, 0, 0, tilted(0.3), free), null, 'too steep'); assert.equal(fits(0, 0, 0, tilted(0), (x, z) => Math.hypot(x - 5, z - 3) > 2), null, 'a tree in the middle'); assert.equal(fits(0, 0, 0, (x) => (x > 15 ? null : 0), free), null, 'land that is not in yet'); assert.equal(bedOf({ x: 0, z: 0, yaw: 0 }, () => null), null);
  const it = findFlat(0, 0, (x, z) => (x < 120 ? 0.3 * x : 36), (x) => x > 60); let r; do r = it.next(); while (!r.done); assert.ok(r.value && r.value.x > 120, 'on the flat, past the slope'); assert.ok(Math.hypot(r.value.x, r.value.z) < 190, 'and the nearest');
});
test('pumping where it is painted keeps anybody going, a little early or late too; who only sits there rolls to a stop', () => {
  for (const [late, most] of [[0, 12.8], [0.1, 15], [-0.1, 15.5]]) for (const g of [tilted(0), tilted(0.04, -0.03)]) { const r = ride(g, { late }); assert.equal(r.crash, 0); assert.ok(r.laps.length >= 2 && r.laps.at(-1) < most + (g === free ? 0 : 1) && r.v > 4.5, `${late}: ${r.laps} ${r.v}`); assert.ok(r.wide < 1.3, `on the asphalt: ${r.wide}`); }
  for (const push of [() => false, () => true, (u) => u > 0.38 && u < 0.86]) { const r = ride(tilted(0), { push }); assert.ok(r.v < 0.5 && r.laps.length === 0, `${push}: ${r.v}`); }   // (not at all, all the time, and the wrong way round)
});
test('the better you pump the quicker the lap, and gold is there for a good rider, not for everybody', () => {
  const t = [0, 0.1, 0.16].map((late) => ride(tilted(0), { late }).laps.at(-1)); assert.ok(t[0] < t[1] && t[1] < t[2], `${t}`); assert.equal(medalOf(t[0]), 'gold'); assert.notEqual(medalOf(t[1]), 'gold'); assert.equal(medalOf(PUMP.MEDALS[2] + 0.01), null); near(lapOf(paceOf(13.37)), 13.37, 0.002); assert.ok(paceOf(13) > paceOf(14)); assert.equal(lapOf(0), null);
});
test('a lap is timed from line to line to the thousandth, counts only without pedals, all the way round, the right way', () => {
  const go = (v, { dt = 1 / 60, T = 60, s0 = L - 5, pedal = () => false, on = () => true } = {}) => { const A = new Laps(), out = []; let s = s0; for (let t = 0; t < T; t += dt) { const e = A.step(t, { s: ((s % L) + L) % L }, on(t), pedal(t)); if (e) out.push(e); s += v * dt; } return out; };
  const a = go(7.3, { dt: 0.037 }); assert.deepEqual(a[0], { kind: 'start' }); assert.ok(a.length >= 4); for (const e of a.slice(1)) { near(e.time, L / 7.3, 1e-6); assert.ok(e.clean); }
  const b = go(8, { pedal: (t) => t > 5 && t < 5.2 }).slice(1); assert.ok(!b[0].clean && b[1].clean); assert.ok(go(8, { pedal: (t) => t < 0.5 })[1].clean, 'up to speed before the line'); assert.deepEqual(go(-8), [], 'the wrong way round');
  const c = go(8, { on: (t) => t < 8 || t > 9.5 }); assert.deepEqual(c.slice(0, 2).map((e) => e.kind), ['start', 'off']); assert.equal(c[2].kind, 'start', 'and it begins anew'); assert.equal(go(8, { on: (t) => t < 8 || t > 8.5 })[1].kind, 'lap', 'a wheel beside it for a moment ends nothing');
  const A = new Laps(), to = []; let t = 0; for (const s of [95, 98, 100.9, 0.5, 2, 0.4, L - 0.6, 0.3, 3]) { const e = A.step((t += 0.2), { s }, true, false); if (e) to.push(e.kind); } assert.deepEqual(to, ['start'], 'back and forth over the line is no lap');
});
test('whoever closes up from at least a quarter of a lap has caught the other, once, and both games say the same', () => {
  const A = new Chase(), B = new Chase(), a = [], b = []; for (let t = 0; t < 60; t += 1 / 30) { const sa = (7 * t) % L, sb = (L / 2 + 5 * t) % L; for (const e of A.step(sa, [{ id: 'b', s: sb }])) a.push([e.mine, t]); for (const e of B.step(sb, [{ id: 'a', s: sa }])) b.push([e.mine, t]); }
  assert.deepEqual(a.map((e) => e[0]), [true]); assert.deepEqual(b.map((e) => e[0]), [false]); near(a[0][1], (L / 2 - PUMP.CATCH) / 2, 0.1); near(a[0][1], b[0][1], 0.1); const C = new Chase(), c = []; for (let t = 0; t < 30; t += 1 / 30) c.push(...C.step(7 * t % L, [{ id: 'b', s: (3 + 7 * t) % L }, { id: 'c', s: (20 + 7 * t) % L }])); assert.deepEqual(c, [], 'riding along behind is no catch'); near(C.next().gap, 3, 1e-6); C.step(null, []); assert.equal(C.next(), null);
});
test('you set off at the line, or as far as can be from those who are on it', () => {
  near(startAt(), L - PUMP.START, 1e-9); near(startAt([L - 5]), L / 2 - 5, 1e-9); near(startAt([10]), 10 + L / 2, 1e-9); const s = startAt([5, 40, 90]); near(s, 65, 1e-9); const t = startAt([2, 20, 60]); near(t, (60 + L + 2) / 2, 1e-9); const { b } = place(tilted(0.02), 1.3, 5, 6), p = startOf(b, 0, 40); near(onLoop(...whereOn(b, p.x, p.z)).s, 40, 0.2);
});
test('over the wire: a few numbers, cleaned; a lap nobody could ride is none', () => {
  const p = packPump({ lat: 39.88681234, lon: -105.76251, yaw: 7.5, s: 1100.2 }); assert.deepEqual(cleanPump(JSON.parse(JSON.stringify(p))), { lat: 39.886812, lon: -105.76251, yaw: +(7.5 - 2 * Math.PI).toFixed(3), s: 1100 }); for (const bad of [null, {}, { ...p, lat: 'x' }, { ...p, lon: 181 }, { ...p, yaw: 9 }, { ...p, s: -1 }]) assert.equal(cleanPump(bad), null); assert.equal(cleanPump({ ...p, s: 1e9 }).s, PUMP.LAST);
  assert.equal(cleanLap(13.4567), 13.46); for (const t of [3, 200, NaN, '13', undefined]) assert.equal(cleanLap(t), null);
});
test('two games lay the same one the same way, also turned round', () => {
  const g = (x, z) => 50 + 0.02 * x - 0.03 * z + 0.2 * Math.sin(z / 7), A = place(g, 2.2, 40, 50), B = place(g, 2.2, 40, 50); for (let i = 0; i < 200; i++) { const x = 40 + Math.sin(i) * 20, z = 50 + Math.cos(i * 1.7) * 15; assert.equal(A.T.height(x, z), B.T.height(x, z)); }
  const s = startOf(A.b), o = onLoop(...whereOn(A.b, s.x, s.z)); near(o.s, L - PUMP.START, 0.2); near(o.c, 0, 0.01); const on = { x: s.x - Math.sin(s.yaw), z: s.z - Math.cos(s.yaw) }, q = onLoop(...whereOn(A.b, on.x, on.z)); near(q.s - o.s, 1, 0.02, 'facing the way one rides'); const side = startOf(A.b, 0.8); near(onLoop(...whereOn(A.b, side.x, side.z)).c, 0.8, 0.02);
  const u = A.P.surface(s.x, s.z); near(u.dir.x * -Math.sin(s.yaw) + u.dir.z * -Math.cos(s.yaw), 1, 0.01); assert.ok(u.onTrail && u.paved && u.dist < 0.05); assert.equal(A.P.surface(40, 50).turf, true); assert.equal(A.P.surface(140, 50), null);
});
test('what is drawn is what is ridden, its top faces up, and nothing of the land comes through', () => {
  const g = (x, z) => 50 + 0.03 * x + 0.1 * Math.sin(z / 4), { b, T } = place(g, 1.1, 200, -90); for (const fine of [true, false]) {
    const G = pumpGeometry(b, undefined, fine); for (const [k, e] of [['tar', 0.001], ['turf', 0.001]]) { const P = G[k].attributes.position.array, N = G[k].attributes.normal.array, S = G[k].attributes.spot.array; for (let i = 0; i < P.length; i += 3) { const x = P[i] + b.x, z = P[i + 2] + b.z, c = S[i / 3 * 2 + 1], y = P[i + 1] + b.bed.y; if (Math.abs(c) < RIM) near(y, T.height(x, z), 0.02 + e, `${k} at ${S[i / 3 * 2]} ${c}`); assert.ok(N[i + 1] > 0.2, `${k} faces up: ${N[i + 1]}`); } }
    // between its corners too: the middle of each piece of asphalt
    const P = G.tar.attributes.position.array, I = G.tar.index.array; for (let t = 0; t < I.length; t += 3) { const m = [0, 1, 2].map((d) => (P[I[t] * 3 + d] + P[I[t + 1] * 3 + d] + P[I[t + 2] * 3 + d]) / 3); near(m[1] + b.bed.y, T.height(m[0] + b.x, m[2] + b.z), fine ? 0.02 : 0.05); } assert.ok((G.tar.index.count + G.turf.index.count) / 3 < (fine ? 26000 : 13000));
  }
  const sc = new THREE.Scene(), K = new PumpLook(sc), P = new Pumps(); P.put('a', 0, 0, 0, {}, 0); K.show(P.all); assert.equal(sc.children.length, 0, 'not before the land is there'); P.lay(() => 5); K.show(P.all); K.show(P.all); assert.equal(sc.children.length, 3); P.lay(() => 6, 1); K.show(P.all); assert.equal(sc.children.length, 3); K.show([]); assert.equal(sc.children.length, 0);
  for (const m of [tarMaterial(), turfMaterial()]) { const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <alphamap_fragment>' }; m.onBeforeCompile(sh, {}); assert.match(sh.vertexShader, /vSpot = spot/); assert.match(sh.fragmentShader, /vLies/); }
});
test('nothing grows or stands on it: what asks for the jumps hears of it too, and the ground is counted once', () => {
  const { P, T, b } = place(tilted(0.01)); const F = new FeatureIndex([]); F.more = (x, z, base) => P.high(x, z, base || ((a, c) => T.base(a, c))); T.features = F; const q = spotOn(b, LOOP.pts[40][0], LOOP.pts[40][1]); assert.ok(F.height(q.x, q.z) > 0.2 && !F.grown(q.x, q.z)); assert.equal(F.height(80, 0), 0); assert.ok(F.grown(80, 0)); near(T.height(q.x, q.z), topOf(b, ...LOOP.pts[40]), 1e-9);
  assert.ok(P.clears(q.x, q.z) && P.clears(0, 0) && !P.clears(WIDEST + 12, 0)); P.take('me'); assert.ok(!P.clears(0, 0)); assert.equal(F.height(q.x, q.z), 0);
});
test('laps, the best one and catches are kept, and earn their achievements', () => {
  const p = new Progress({ getItem: () => null, setItem() {} }), a = p.lap(16); assert.ok(a.best); assert.ok(a.list.some((x) => x.id === 'pump1')); assert.ok(!p.lap(17).best); const g = p.lap(13.1); assert.ok(g.best && g.list.some((x) => x.id === 'pump3')); near(lapOf(p.stats.pumpBest), 13.1, 0.001); assert.equal(p.stats.pumpLaps, 3); p.stats.pumpCatches++; assert.ok(p.check().some((x) => x.id === 'catch1'));
});
