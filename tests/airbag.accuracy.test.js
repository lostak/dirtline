// The air bag (src/airbag.js): what is ridden is what is drawn, its run-up gives the speed it is made for, no fall on it hurts, and friends have the same one
import test from 'node:test';
import assert from 'node:assert/strict';
import { BAG, Bags, FOOT, HEAD, KICK, bagAt, cleanBag, fits, flight, highAt, kickerAt, lineAt, lipSpeed, missing, packBag, sinkAt, worse, spotOn, whereOn } from '../src/airbag.js';
import { DENTS, BagLook, bagGeometry, bagMaterial, kickerShape } from '../src/airbag-look.js';
import { findCourse, yawOf } from '../src/slalom.js';
import { newBike, placeBike, step } from '../src/bike.js';
import { TestTerrain } from '../src/terrain.js';
import { World } from '../src/world.js';
import { Crew } from '../src/crew.js';
import * as THREE from '../vendor/three.module.min.js';

const near = (a, b, e, m = '') => assert.ok(Math.abs(a - b) <= e, `${m} ${a} vs ${b}`), N = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
const hill = (slope) => (x, z) => slope * z, free = () => true;
function world(slope) {
  const T = new TestTerrain(hill(slope)), f = fits(0, 0, 0, -1, hill(slope), free), B = new Bags(); if (f) B.put('me', 0, 0, yawOf(f), f.run, 0);
  const w = Object.assign(Object.create(World.prototype), { terrain: T, bridges: null, banks: null, water: { inRiver: () => false }, bareRock: () => 0, seaAround: () => 0, wall: () => null, treeHit: () => null, under: () => ({ grip: 1, roll: 0.03, onTrail: false, dir: null, dist: 99, rough: 0.3 }) }); w.setBags(B); return { w, f, B };
}
// rides it from the start: keys(b) -> what is pressed
function ride(slope, keys, { x = 0, secs = 24, kind = 'trail' } = {}) {
  const { w, f, B } = world(slope), b = newBike(0, 0, 0, 0, kind), ev = []; placeBike(w, b, x, f.run + BAG.BACK, 0);
  for (let t = 0; t < secs && b.p.z > -FOOT - 12; t += 1 / 120) for (const e of step(w, b, { ...N, ...keys(b) }, 1 / 120)) ev.push({ ...e, at: whereOn(B.all[0], b.p.x, b.p.z)[0], v: b.speed }); return { ev, b, f, of: (k) => ev.filter((e) => e.type === k) };
}
const SLOPES = [0.12, 0.18, 0.25, 0.33];

test('the kicker bends up evenly, the bag begins where it ends, and comes down all the way to its foot', () => {
  assert.equal(kickerAt(0, 0), 0); near(kickerAt(KICK.len, 0), KICK.high, 1e-9); assert.equal(kickerAt(1, BAG.HALF + 0.01), 0); let g = 0; for (let s = 0.1; s < KICK.len; s += 0.1) { const d = kickerAt(s, 0) - kickerAt(s - 0.1, 0); assert.ok(d > g, 'steeper and steeper'); g = d; }
  assert.equal(HEAD, KICK.len); assert.ok(bagAt(HEAD + 0.01, 0) < KICK.high && bagAt(HEAD + 0.01, 0) > KICK.high - 0.5, 'who rolls off the lip drops onto it, not into a hole');
  let last = 9; for (let s = HEAD + BAG.TOP; s < FOOT; s += 0.25) { const h = bagAt(s, 0); assert.ok(h <= last + 1e-9); last = h; } assert.equal(bagAt(FOOT + 0.01, 0), 0); assert.equal(bagAt(HEAD + 5, BAG.WIDE + 0.01), 0); near(bagAt(HEAD + 9, 2), bagAt(HEAD + 9, -2), 1e-12);
});
test('metres on it and metres on the map go both ways', () => {
  const b = { x: 120, z: -40, yaw: 2.1, run: 30 }; for (const [s, c] of [[0, 0], [12, 3], [-20, -1], [30, -5]]) { const p = spotOn(b, s, c), q = whereOn(b, p.x, p.z); near(q[0], s, 1e-9); near(q[1], c, 1e-9); }
  const p = spotOn({ x: 0, z: 0, yaw: 0 }, 5, 1); near(p.z, -5, 1e-9, 'north'); near(p.x, 1, 1e-9, 'right is east');
});
test('the run-up is as long as the hill asks for, and the jump comes down well on the bag, pedalling or sprinting', () => {
  let was = 99; for (const s of SLOPES) {
    const r = ride(s, () => ({ pedal: 1 })), q = ride(s, () => ({ pedal: 1, sprint: true })); assert.ok(r.f.run <= was && r.f.run >= BAG.RUN[0] && r.f.run <= BAG.RUN[1], `${s}: ${r.f.run}`); was = r.f.run;
    for (const o of [r, q]) { assert.equal(o.of('launch').length, 1, `${s}`); near(o.of('launch')[0].at, KICK.len, 0.15, 'off the lip'); const L = o.of('land'); assert.equal(L.length, 1); assert.ok(L[0].bag && L[0].at > HEAD + 4 && L[0].at < FOOT - 6, `${s}: ${L[0].at}`); assert.ok(L[0].airtime > 1.1 && L[0].airtime < 1.9, `${L[0].airtime} s`); assert.equal(o.of('crash').length + o.of('sunk').length, 0); assert.ok(o.b.p.z < -FOOT, 'and rides off its foot'); }
  }
  near(flight(ride(0.18, () => ({ pedal: 1 })).of('launch')[0].v, 0.18), ride(0.18, () => ({ pedal: 1 })).of('land')[0].at - HEAD, 2.5, 'as worked out beforehand'); assert.ok(lipSpeed(40, 0.2) > lipSpeed(20, 0.2) && lipSpeed(40, 0.25) > lipSpeed(40, 0.2));
  assert.equal(ride(0.18, () => ({})).of('land').length, 1, 'also for who only rolls');
});
test('no fall on it hurts: it says what was missing, and you are up again at its foot', () => {
  const back = ride(0.18, (b) => (b.grounded ? { pedal: 1 } : { lean: -1 })), q = back.of('sunk'); assert.equal(q.length, 1); assert.match(q[0].why, /^Backflip \d+° short$/); assert.equal(back.of('crash').length, 0); assert.equal(back.of('respawn').length, 1); near(back.of('respawn')[0].at, FOOT + 3, 0.5);
  assert.match(ride(0.18, (b) => (b.grounded ? { pedal: 1 } : { lean: b.air.t > 0.05 ? 1 : 0 })).of('sunk')[0].why, /^Front flip \d+° short$/); assert.match(ride(0.18, (b) => (b.grounded ? { pedal: 1 } : { steer: b.air.t > 0.4 ? 1 : 0 })).of('sunk')[0].why, /^Spin \d+° short$/); assert.equal(ride(0.18, (b) => (b.grounded ? { pedal: 1 } : { trick: true })).of('sunk')[0].why, 'Bring the bike back sooner');
  // with all you have a backflip comes round: a landing like any other
  const all = ride(0.25, (b) => (b.grounded ? { pedal: 1, sprint: true } : { lean: -1 })).of('land')[0]; assert.ok(all && all.flips === 1 && all.bag, JSON.stringify(all));
  assert.equal(missing({ pitch: 1, flip: 5.2 }), 'Backflip 55° too far'); assert.equal(missing({ pitch: -1, flip: 5.2 }), 'Backflip 55° short'); assert.equal(missing({ pitch: 1 }), 'Nose 55° too high'); assert.equal(missing({ yaw: -1.57, spin: 4.7 }), 'Spin 90° short'); assert.equal(missing({ yaw: 1.57, spin: 7.8 }), 'Spin 90° too far'); assert.equal(missing({}), 'Soft landing');
});
test('ridden against its side or its head you are stopped, not thrown off; the ground beside it is as it was', () => {
  const r = ride(0.18, () => ({ pedal: 1 }), { x: 3.4 }); assert.equal(r.of('crash').length, 0); assert.ok(r.b.p.z > -HEAD - 0.1, 'it does not go through'); const { w } = world(0.18), T = new TestTerrain(hill(0.18)); for (const [x, z] of [[7, -10], [0, 20], [0, -FOOT - 1], [-30, 4]]) assert.equal(w.height(x, z), T.height(x, z)); assert.ok(w.height(0, -12) > T.height(0, -12) + 2);
  assert.equal(w.surface(0, -12).bag, true); assert.ok(w.surface(0, 10).dir && !w.surface(0, 10).onTrail, 'a line to hold on the run-up'); assert.equal(w.surface(6.9, -10).dir, null); w.setBags(new Bags()); assert.equal(w.height(0, -12), T.height(0, -12)); assert.equal(w.bag(0, -12), null);
});
test('a place for one is open, even and steep enough, and the nearest good one is found', () => {
  assert.equal(fits(0, 0, 0, -1, hill(0.03), free), null, 'too flat'); assert.equal(fits(0, 0, 0, -1, hill(0.5), free), null, 'too steep'); assert.equal(fits(0, 0, 0, -1, (x, z) => 0.18 * z + 0.3 * x, free), null, 'tilted'); assert.equal(fits(0, 0, 0, -1, (x, z) => 0.18 * z + (z < -12 && z > -22 ? 2 : 0), free), null, 'a bump'); assert.equal(fits(0, 0, 0, -1, hill(0.18), (x, z) => Math.hypot(x - 2, z + 15) > 2), null, 'a tree on the bag'); assert.equal(fits(0, 0, 0, -1, hill(0.18), (x, z) => Math.hypot(x, z - 12) > 2), null, 'a tree on the run-up');
  const known = fits(0, 0, 0, -1, (x, z) => (z > 30 ? null : 0.28 * z), free); assert.ok(known && known.run <= 30, 'not past what is known of the land'); assert.equal(fits(0, 0, 0, -1, (x, z) => (z > 30 ? null : 0.14 * z), free), null, 'too little of a run-up');
  const wood = (x, z) => x > 60, L = findCourse(0, 0, hill(0.2), wood, 700, fits, worse); let r; do r = L.next(); while (!r.done); assert.ok(r.value && r.value.x > 60 + BAG.WIDE && r.value.x < 160); for (let s = -r.value.run; s < FOOT; s += 2) { const p = spotOn({ ...r.value, yaw: yawOf(r.value) }, s, 0); assert.ok(wood(p.x, p.z)); }
});
test('one each, never in another\'s way, for twenty minutes, and not taken from under somebody', () => {
  const B = new Bags(), a = B.put('ana', 0, 0, 0, 30, 100); assert.ok(a.news); assert.ok(!B.put('ana', 0.5, 0, 0, 30, 101, 1300).news); assert.equal(B.all.length, 1); assert.ok(!B.put('ben', 20, 20, 0, 30, 102).news, 'too near'); assert.ok(B.put('ben', 300, 0, 1, 30, 102).news); assert.ok(B.put('ana', -300, 0, 1, 30, 103).news); assert.equal(B.all.length, 2, 'her new one takes the old one\'s place');
  for (let i = 0; i < 9; i++) B.put(`r${i}`, i * 300, 900, 0, 30, 104); assert.equal(B.all.length, BAG.N); B.step(104 + BAG.LAST, (b) => b.id === 'r8'); assert.deepEqual(B.all.map((b) => b.id), ['r8']); assert.ok(B.take('r8')); assert.ok(!B.take('r8')); B.ask('Ana', B.put('ana', 0, 0, 0, 30, 0).b, 0); assert.ok(B.invited(BAG.ASK)); assert.equal(B.invited(BAG.ASK + 1), null);
});
test('somebody who comes down presses it in at once and it comes back slowly; on the ground beside it nobody sinks', () => {
  near(sinkAt(0, 9), 0, 1e-9); near(sinkAt(0.14, 9), BAG.SINK, 1e-9); near(sinkAt(99, 9), BAG.REST_IN, 1e-6); for (let t = 0; t < 4; t += 1 / 60) assert.ok(Math.abs(sinkAt(t + 1 / 60, 9) - sinkAt(t, 9)) < 0.2 && sinkAt(t, 9) >= 0, `${t}`);
  const B = new Bags(); B.put('a', 0, 0, 0, 30, 0); B.press([{ id: 'me', x: 0, z: -14, air: true, v: 9 }], 1); assert.equal(B.dents.length, 0); B.press([{ id: 'me', x: 0, z: -14, air: false, v: 0 }], 1.1); B.press([{ id: 'me', x: 0, z: -14, air: false, v: 0 }], 1.24); near(B.sag(0, -14), BAG.SINK, 0.01); assert.ok(B.sag(1.5, -14) < 0.3 && B.sag(1.5, -14) > 0); assert.equal(B.sag(7, -14), 0); B.press([{ id: 'me', x: 9, z: -14 }], 2); assert.equal(B.dents.length, 0);
  B.press([{ id: 'x', x: 0, z: -FOOT + 0.3 }], 3); assert.ok(B.sag(0, -FOOT + 0.3) <= bagAt(FOOT - 0.3, 0) * 0.7 + 1e-9, 'never through the ground');
});
test('what is drawn is what is ridden, and it lies on the ground', () => {
  for (const s of [0.1, 0.3]) for (const fine of [true, false]) {
    const g = hill(s), b = { x: 200, z: -90, yaw: 1.2, run: 30 }, G = bagGeometry(b, g, fine), P = G.attributes.position.array, S = G.attributes.spot.array; let low = 9, tris = G.index.count / 3; assert.ok(tris < (fine ? 11000 : 2500), `${tris}`);
    for (let i = 0; i < P.length; i += 3) { const x = P[i] + b.x, z = P[i + 2] + b.z, over = P[i + 1] - g(x, z), [a, c] = whereOn(b, x, z); if (S[i + 2] === 0 && a > HEAD + 0.5 && a < FOOT - 1 && Math.abs(c) < BAG.WIDE - 1) near(over, highAt(a, c), 0.1, 'top'); low = Math.min(low, over); assert.ok(over < BAG.HIGH[1] + 0.12); } assert.ok(low < 0 && low > -0.5, `${low}`);
    const N2 = G.attributes.normal.array; let up = 0, n = 0; for (let i = 0; i < P.length; i += 3) if (S[i + 2] === 0 && S[i] < BAG.LEN - 0.5 && Math.abs(S[i + 1]) < BAG.WIDE - 0.5) { n++; if (N2[i + 1] > 0.2) up++; } assert.ok(up === n && n > 200, `its top faces up: ${up} of ${n}`);
  }
  const b = { x: 50, z: 60, yaw: -0.7, run: 30 }, g = hill(0.2); whereOn(b, 0, 0); const M = kickerShape(b, g).geometry('#ffffff'), P = M.attributes.position.array; let top = -9; for (let i = 0; i < P.length; i += 3) { const x = P[i] + b.x, z = P[i + 2] + b.z, [s, c] = whereOn(b, x, z), over = P[i + 1] + g(b.x, b.z) - g(x, z); if (s > 0.1 && s < KICK.len && Math.abs(c) < BAG.HALF + 0.001) { assert.ok(over <= kickerAt(s, 0) + 0.02, `${s} ${c} ${over}`); top = Math.max(top, over); } } near(top, KICK.high, 0.03);
});
test('its cloth is pressed in where the riders are, as far as they sink', () => {
  const U = { value: [] }, sh = { uniforms: {}, vertexShader: '#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>' }; const m = bagMaterial(U); m.onBeforeCompile(sh, {}); assert.match(sh.vertexShader, /transformed\.y -= press\.x/); assert.match(sh.vertexShader, new RegExp(`dents\\[${DENTS}\\]`)); assert.match(sh.fragmentShader, /vSpot/); assert.equal(sh.uniforms.dents, U);
  const sc = new THREE.Scene(), L = new BagLook(sc), B = new Bags(); B.put('a', 0, 0, 0, 30, 0); L.show(B.all, hill(0.2), () => false); assert.equal(sc.children.length, 0, 'not before the land is there'); L.show(B.all, hill(0.2), () => true); L.show(B.all, hill(0.2), () => true); assert.equal(sc.children.length, 2); L.press([{ x: 1, z: -12, d: 0.5 }]); assert.deepEqual(L.U.value[0].toArray(), [1, -12, 0.5, 0]); assert.equal(L.U.value[1].z, 0); L.show(B.all, hill(0.21), () => true); assert.equal(sc.children.length, 2, 'once more when the land came in finer'); L.show([], hill(0.2), () => true); assert.equal(sc.children.length, 0);
});
test('over the wire: a few numbers, cleaned, and only from near enough', () => {
  const g = { lat: 47.43512345, lon: 12.71998765, yaw: 1.23456, run: 32, s: 900.4 }, p = packBag(g); assert.deepEqual(cleanBag(JSON.parse(JSON.stringify(p))), { lat: 47.435123, lon: 12.719988, yaw: 1.235, run: 32, s: 900 }); assert.ok(JSON.stringify(p).length < 90);
  for (const bad of [null, {}, { ...p, lat: 'x' }, { ...p, lat: 91 }, { ...p, yaw: 9 }, { ...p, s: 0 }, { ...p, run: NaN }]) assert.equal(cleanBag(bad), null); assert.equal(cleanBag({ ...p, run: 1e9 }).run, BAG.RUN[1]); assert.equal(cleanBag({ ...p, s: 1e9 }).s, BAG.LAST);
  assert.equal(typeof Crew.prototype.bag, 'function'); assert.ok(lineAt({ x: 0, z: 0, yaw: 0, run: 30 }, 1, 10).dist === 1);
});
