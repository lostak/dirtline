// The manual (src/manual.js): a real balance, forgiving with auto-level on; what it does to the bike, the points and the others' screens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newBike, placeBike, step, forwardOf, TUNING, blendPose } from '../src/bike.js';
import { MANUAL, LINE, HALF, pulls, sway } from '../src/manual.js';
import { TRICKS, TrickSession, trickPoints, trickWords, packTrick, unpackTrick, worthTelling, describeLanding } from '../src/tricks.js';
import { matches } from '../src/bikegame.js';
import { encodeState, decodeState } from '../src/crew.js';
import { Progress } from '../src/progress.js';

const DT = 1 / 120, near = (a, b, e, m = '') => assert.ok(Math.abs(a - b) <= e, `${m} ${a} vs ${b}`);
const slope = (g, extra = () => 0) => ({ height: (x, z) => z * g + extra(z), normal: (x, z) => { const s = (z + 0.05) * g + extra(z + 0.05) - (z - 0.05) * g - extra(z - 0.05), l = Math.hypot(1, s / 0.1); return { x: 0, y: 1 / l, z: -s / 0.1 / l }; }, surface: () => ({ grip: 1, roll: 0.012, onTrail: true, dir: null }) });
const IDLE = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false };
// rides for T s; player(b, t) gives what is held
function ride(player, { T = 12, help = 1, v = 8, world = slope(0.06), each } = {}) {
  const was = TUNING.autoLevel; TUNING.autoLevel = help; const b = newBike(0, 0, 0, 0), out = []; placeBike(world, b, 0, 0, 0); b.v = { x: 0, y: 0, z: -v };
  for (let i = 0; i < T / DT; i++) { const evs = step(world, b, { ...IDLE, ...player(b, i * DT) }, DT); for (const e of evs) out.push({ at: i * DT, ...e }); if (each) each(b, i * DT); }
  TUNING.autoLevel = was; return { b, evs: out };
}
// somebody balancing it: pulls when it is low, a while after they see it
const balancer = (lag, forward = 9) => { const q = []; return (b) => { q.push(b.up); const seen = q[Math.max(0, q.length - 1 - Math.round(lag / DT))]; return { trick: true, lean: seen < 0.55 ? -1 : seen > forward ? 1 : 0 }; }; };

test('PUMP held and pulling back lifts the front; without the one or the other, or too slow, it stays down', () => {
  assert.ok(pulls({ trick: true, lean: -1 }) && !pulls({ trick: true, lean: 0 }) && !pulls({ trick: false, lean: -1 }));
  const top = (held, v) => { let m = 0; ride(() => held, { T: 0.8, v, each: (b) => { m = Math.max(m, b.up); } }); return m; };
  assert.ok(top({ trick: true, lean: -1 }, 8) > 0.4); assert.equal(top({ trick: true }, 8), 0); assert.equal(top({ lean: -1 }, 8), 0); assert.equal(top({ trick: true, lean: -1 }, 1), 0);
});

test('it is a balance: hands off it always comes down, held back it goes over, and somebody with a slow hand keeps it up for a good while', () => {
  const off = ride((b, t) => ({ trick: true, lean: t < 0.5 ? -1 : 0 })), m = off.evs.find((e) => e.type === 'manual'); assert.ok(m && m.why === 'down' && m.time < 4, 'comes down by itself'); assert.equal(off.b.up, 0);
  const held = ride(() => ({ trick: true, lean: -1 }), { T: 2.5 }).evs; assert.equal(held.find((e) => e.type === 'manual').why, 'saved', 'auto-level: the brake catches it'); assert.ok(!held.some((e) => e.type === 'crash'));
  const loop = ride(() => ({ trick: true, lean: -1 }), { T: 1.5, help: 0 }).evs.find((e) => e.type === 'crash'); assert.equal(loop.why, 'Looped out'); assert.ok(loop.at > 0.4 && loop.at < 1.2);
  for (const lag of [0.1, 0.2, 0.3]) { const r = ride(balancer(lag), { T: 9 }); assert.ok(!r.evs.length && r.b.man && r.b.man.t > 8, `a hand ${lag} s late still has it after 9 s: ${JSON.stringify(r.evs)}`); }
  // on your own it takes a quicker one, that pushes forward too
  assert.ok(ride(balancer(0.08, 0.7), { T: 9, help: 0 }).b.man); assert.ok(ride(balancer(0.3), { T: 9, help: 0 }).evs.some((e) => e.type === 'crash'));
  assert.ok(Math.abs(sway(0)) < 1e-9 && Math.max(...Array.from({ length: 200 }, (_, i) => Math.abs(sway(i / 5)))) <= 1, 'it sways more the longer it takes');
});

test('letting go of PUMP sets the front down softly, and the brake drops it', () => {
  let last = null, quick = 0; const r = ride((b, t) => (t < 2 ? balancer(0.05)(b) : {}), { T: 3, each: (b, t) => { if (t > 2 && last != null) quick = Math.max(quick, last - b.up); last = b.up; } });
  assert.equal(r.b.up, 0); assert.ok(quick <= MANUAL.DOWN * DT + 1e-9, 'no faster than that'); const e = r.evs.find((x) => x.type === 'manual'); near(e.time, 2, 0.03); near(e.dist, 2 * 8, 2.5, 'as far as it went');
  const at = (held) => { let t0 = null; ride((b, t) => { if (t < 1.2) return balancer(0.05)(b); if (t0 == null && !b.man) t0 = t; return { trick: true, lean: -0.4, ...held }; }, { T: 4, each: () => {} }); return t0 ?? 9; };
  assert.ok(at({ brake: 1 }) < 1.2 + 0.7 && at({ brake: 1 }) < at({}) - 0.3);
});

test('the bike keeps its speed, steers less, and never jumps on screen: not when it leaves a lip, nor with a hop, which goes higher', () => {
  const plain = ride(() => ({}), { T: 5 }).b, man = ride(balancer(0.1), { T: 5 }).b; near(man.speed, plain.speed, 0.15);
  const turn = (p) => { const r = ride((b, t) => ({ ...p(b), steer: t > 1.5 ? 0.6 : 0 }), { T: 2.2 }); return Math.abs(r.b.yaw); }; assert.ok(turn(balancer(0.1)) < turn(() => ({})) * 0.75);
  // where the rear hub is, as drawn: about it in a manual (src/model.js), about the middle otherwise
  const hub = (b) => { const f = forwardOf(b.yaw), p = b.pitch; return b.up > 0 || b.grounded ? { y: b.p.y - Math.sin(p) * HALF, z: b.p.z - f.z * HALF * Math.cos(p) } : { y: b.p.y - Math.sin(p) * HALF, z: b.p.z - f.z * HALF * Math.cos(p) }; };
  const lip = slope(0.03, (z) => (z > -16 ? 0 : z > -20 ? (-16 - z) * 0.3 : Math.max(0, 1.2 + (z + 20) * 0.6)));
  let was = null, jump = 0, left = null; const r = ride((b) => (b.grounded ? balancer(0.02)(b) : { trick: false }), { T: 5, v: 9, world: lip, each: (b) => { const h = hub(b); if (was && was.g && !b.grounded) { jump = Math.hypot(h.y - was.y, h.z - was.z); left = [was.nose, b.pitch]; } was = { ...h, g: b.grounded, nose: b.pitch + b.up }; } });
  assert.ok(left, 'left the lip'); assert.ok(jump < 9 * DT * 1.6 + 0.02, `rear wheel moved ${jump.toFixed(3)} m in the step it took off`); near(left[0], left[1], 0.06, 'the nose where it was'); assert.equal(r.evs.find((e) => e.type === 'manual').why, 'air');
  const hop = (p) => { let top = 0; ride((b, t) => ({ ...(t < 1 ? p(b) : p(b)), hop: t > 1 && t < 1.5 }), { T: 2.6, world: slope(0), each: (b) => { top = Math.max(top, b.p.y); } }); return top; };
  assert.ok(hop(balancer(0.05)) > hop(() => ({})) * 1.1, 'a hop out of it goes higher');
  const out = {}; assert.ok(blendPose({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, lean: 0, wheel: 0, up: 0.2 }, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, lean: 0, wheel: 0, up: 0.4 }, 0.5, out)); near(out.up, 0.3, 1e-12);
});

test('a line: what you string together counts for more; rolling along ends it, so does a crash', () => {
  const play = (b, t) => { const c = t % 3; return c < 1.4 ? balancer(0.05)(b) : {}; }, r = ride(play, { T: 9.2 }).evs.filter((e) => e.type === 'manual'); assert.deepEqual(r.map((e) => e.link), [0, 0, 0], 'too long between them');
  const quick = ride((b, t) => (t % 2.2 < 1.5 ? balancer(0.05)(b) : {}), { T: 8.8 }).evs.filter((e) => e.type === 'manual'); assert.deepEqual(quick.map((e) => e.link), [0, 1, 2, 3]);
  const man = (time, link) => ({ type: 'manual', time, dist: 20, link }); assert.equal(trickPoints(man(3, 0)), 3 * TRICKS.POINTS.air); assert.equal(trickPoints(man(3, 2)), Math.round(3 * TRICKS.POINTS.air * (1 + 2 * TRICKS.LINE) / 10) * 10);
  const flip = { flips: 1, flipDir: -1, airtime: 1, quality: 'clean' }; assert.equal(trickPoints({ ...flip, link: 4 }), trickPoints(flip) * 2); assert.equal(trickPoints({ ...flip, link: 99 }), trickPoints({ ...flip, link: LINE.MOST }));
  const p = new Progress({ getItem: () => null, setItem() {} }); p.manual({ type: 'manual', time: 2.4, link: 4 }); p.manual({ type: 'manual', time: 1, link: 0 }); assert.equal(p.stats.bigManual, 2.4); assert.equal(p.stats.bigLine, 5);
});

test('the others see it, hear of it, and can match it in a game of B-I-K-E', () => {
  const s = { lat: 47, lon: 12, y: 900, yaw: 1, speed: 8 }, wire = (o) => decodeState(JSON.parse(JSON.stringify(encodeState({ ...s, ...o }, 5)))); near(wire({ up: 0.614 }).up, 0.61, 1e-9); assert.equal(wire({}).up, 0);
  assert.equal(encodeState(s, 5)[10].length, 5, 'not a byte more when both wheels are down'); assert.ok(wire({ up: 99 }).up <= 1.2);
  const ev = { type: 'manual', time: 4.24, dist: 31, link: 2 }, got = unpackTrick(JSON.parse(JSON.stringify(packTrick(ev))), 2); assert.equal(trickWords(got), 'Manual 4.2 s'); assert.equal(trickWords(ev), 'Manual 4.2 s'); near(trickPoints(got), trickPoints(ev), 10); assert.deepEqual(describeLanding(got), ['Manual']);
  assert.ok(worthTelling(ev) && !worthTelling({ ...ev, time: 1 })); assert.equal(unpackTrick([1, 0, 4, 40, 1]), null); assert.equal(unpackTrick([0, 0, 4, 5, 1]), null, 'too short'); for (const l of ['3', -1, 1.5, NaN]) assert.equal(unpackTrick(packTrick(ev), l).link, undefined); assert.equal(unpackTrick(packTrick(ev), 1e6).link, LINE.MOST);
  const call = packTrick(ev), air = { spins: 0, flips: 0, airtime: 9, quality: 'perfect' }; assert.ok(matches(call, { type: 'manual', time: 3.9 }) && !matches(call, { type: 'manual', time: 2 }) && !matches(call, air)); assert.ok(!matches(packTrick({ ...air, airtime: 1.2 }), { type: 'manual', time: 9 }), 'one is not the other');
  const T = new TrickSession(); assert.equal(T.add('a', 'A', ev).row.best.words, 'Manual 4.2 s');
});

test('drawn: up about the rear wheel, which stays on the ground, hands on the bar', async () => {
  const THREE = await import('../vendor/three.module.min.js'), { buildRider, poseRider } = await import('../src/model.js'), { HUB } = await import('../src/bikeparts.js'); globalThis.document ||= undefined;
  const m = buildRider({ frame: '#f00', jersey: '#00f', helmet: '#fff', rims: '#111' }), u = m.userData, at = (up) => { poseRider(m, { up }); m.updateMatrixWorld(true); const w = (h) => new THREE.Vector3(...h.toArray()).applyMatrix4(u.swing.matrixWorld); return [w(HUB.rear), w(HUB.front)]; };
  const [r0, f0] = at(0), [r1, f1] = at(0.6); assert.ok(f1.y - f0.y > 0.55, 'the front is up'); near(r1.y - HUB.rear.y * Math.cos(0.6), 0, 1e-6); near(r0.y, HUB.rear.y, 1e-9);
  assert.ok(Math.hypot(r1.y - r0.y, r1.z - r0.z) < 0.24);
});
