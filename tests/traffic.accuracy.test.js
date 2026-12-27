// The cars that drive through the villages (src/traffic.js): where they are goes by the map and the clock alone, on the right side of the
// road, no faster than it allows, round the corner where a road ends; and they stop for whoever is in front of them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { TRAFFIC, leftHand, linesOf, pathOf, place, onPath, carsAt, Traffic, LIGHTS, lightsGeometry } from '../src/traffic.js';
import { layRoads, RoadIndex } from '../src/roads.js';
import { CARS } from '../src/cars.js';
import { Street, STREET } from '../src/street.js';
import { FakeCtx, installGlobals } from './fakeaudio.js';

const road = (cls, pts, o = {}) => ({ cls, w: { primary: 9, secondary: 8, tertiary: 7, minor: 5.5 }[cls], paved: true, bridge: false, lined: cls !== 'minor', lot: false, pts, ...o });
// a high street of two classes with a bridge in it, a side street that ends at it, a lane that is too short and a dirt road
const map = () => [road('primary', [[-900, 0], [0, 0]]), road('primary', [[0, 0], [40, 0]], { bridge: true }), road('secondary', [[40, 0], [900, 60]]), road('minor', [[-300, 0], [-300, 260], [-200, 600]]), road('minor', [[200, 11], [200, 200]]), road('minor', [[-900, 300], [900, 330]], { paved: false }), road('service', [[-600, 0], [-600, 700]])];
const laid = (m = map()) => { const L = layRoads(m); for (const r of L) r.rank = 0; return { list: L, index: new RoadIndex(L) }; };
const DT = 1 / 30, make = (o = {}) => { const roads = laid(o.map); return new Traffic({ roads, ground: () => 5, yard: () => 0, left: false, look: (s) => ({ kind: ['hatch', 'wagon', 'pickup', 'van'][s & 3], tint: '#fff', bikes: null }), ...o }); };
const run = (T, t0, secs, x, z, riders = [], each = null) => { for (let t = t0; t < t0 + secs; t += DT) { T.update(DT, t, x, z, riders, 'high'); if (each) each(T, t); } return T; };

test('left or right: the British Isles, New Zealand, Tasmania, Thredbo; the rest of the places on the right', () => {
  for (const [a, b] of [[56.8, -5], [-45, 168.7], [-38.1, 176.2], [-41.2, 147.9], [-36.5, 148.3], [51.7, -3.4]]) assert.equal(leftHand(a, b), true, `${a} ${b}`); for (const [a, b] of [[50.1, -122.9], [46.2, 6.7], [39.6, -106.5], [44.2, 8.3], [51.2, 8.5], [35.3, -82.8], [47.4, 12.6]]) assert.equal(leftHand(a, b), false, `${a} ${b}`);
});

test('lines: one road through every change of its class and over its bridge; a side street turns off into it; short and dirt ones have none; the same in whatever order the map comes', () => {
  const L = linesOf(laid().list).sort((a, b) => b.len - a.len); assert.equal(L.length, 2); assert.equal(L[0].parts.length, 3); assert.ok(Math.abs(L[0].len - 1802) < 3); assert.deepEqual(L[0].ends, [null, null]); assert.ok(L[1].ends.filter(Boolean).length === 1 && L[1].ends.find(Boolean).pts.length >= 2);
  const key = (l) => `${l.key} ${l.len.toFixed(0)} ${l.x0.toFixed(0)}`; for (const m of [map().reverse(), [3, 0, 6, 2, 5, 1, 4].map((i) => map()[i]), map().map((r) => ({ ...r, pts: r.pts.slice().reverse() }))]) assert.deepEqual(linesOf(laid(m).list).map(key).sort(), L.map(key).sort());
  const ring = [road('tertiary', Array.from({ length: 41 }, (_, i) => [Math.cos(i / 20 * Math.PI) * 100, Math.sin(i / 20 * Math.PI) * 100]))]; assert.equal(linesOf(laid(ring).list).length, 1); assert.equal(linesOf([]).length, 0);
});

test('on their own side of the road, each way; no faster than the road, houses and bends allow; off, round bends and on the brakes like a car', () => {
  const [A, B] = linesOf(laid().list).sort((a, b) => b.len - a.len);
  for (const left of [false, true]) for (const back of [false, true]) {
    const p = pathOf(A, back, left); for (const s of [200, 500, 1300]) { const o = onPath(p, s), y = o.x < 40 ? 0 : (o.x - 40) * 60 / 860, off = (o.z - y) * Math.sign(o.dx); assert.ok(off * (left ? -1 : 1) > 1.6 && Math.abs(off) < 2.6, `${off} m to the right (left: ${left})`); }   // going east, south (+z) is right
    assert.ok(Math.max(...p.V) <= TRAFFIC.GO.primary[0] && Math.max(...p.V) > 16.9); for (let i = 1; i < p.n; i++) { assert.ok(p.T[i] > p.T[i - 1] && p.S[i] - p.S[i - 1] < 6); const a = (p.V[i] ** 2 - p.V[i - 1] ** 2) / 2 / (p.S[i] - p.S[i - 1]); assert.ok(a < TRAFFIC.PICK + 0.01 && a > -TRAFFIC.BRAKE - 0.01, `${a}`); }
  }
  assert.ok(Math.max(...pathOf(A, false, false, () => 2).V) <= TRAFFIC.TOWN);
  // the side street: slows down, turns, and is on its side of the high street
  for (const back of [false, true]) { const p = pathOf(B, back), at = Array.from({ length: p.n }, (_, i) => i).filter((i) => Math.hypot(p.x[i] + 300, p.z[i]) < 9); assert.ok(at.length && Math.min(...at.map((i) => p.V[i])) < 7, 'slowly round the corner'); let turn = 0; for (let i = 2; i < p.n; i++) turn = Math.max(turn, Math.abs(Math.atan2(...(([a, b, c, d]) => [a * d - b * c, a * c + b * d])([p.x[i - 1] - p.x[i - 2], p.z[i - 1] - p.z[i - 2], p.x[i] - p.x[i - 1], p.z[i] - p.z[i - 1]])))); assert.ok(turn < 0.75, `${turn}`);
    for (let i = 0; i < p.n; i++) if (Math.abs(p.z[i]) < 4 && Math.abs(p.x[i] + 300) > 20) { const d = Math.sign(p.x[Math.min(p.n - 1, i + 1)] - p.x[Math.max(0, i - 1)]); assert.ok(p.z[i] * d > 1.2 && Math.abs(p.z[i]) < 3, 'in its lane'); } }
});

test('by the clock alone: two phones that looked at other times see the same cars in the same places; they move evenly', () => {
  const at = (T) => new Map(T.cars.map((c) => [c.key, [c.x, c.z, c.kind]])), a = at(run(make(), 5000, 40, 0, 0)), b = at(run(make(), 5030, 10, 30, 20)); assert.ok(a.size >= 4, `${a.size} cars`); let n = 0; for (const [k, p] of a) if (b.has(k)) { n++; const q = b.get(k); assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.6, `${Math.hypot(p[0] - q[0], p[1] - q[1])}`); assert.equal(p[2], q[2]); } assert.ok(n >= 4);
  const last = new Map(); let most = 0; run(make(), 900, 60, 0, 0, [], (T) => { for (const c of T.cars) { const l = last.get(c.key); if (l) { const d = Math.hypot(c.x - l[0], c.z - l[1]); most = Math.max(most, d); assert.ok(d < 17.5 * 1.12 * DT * 1.35 + 0.02, `${d} m in a frame`); } last.set(c.key, [c.x, c.z]); } }); assert.ok(most > 0.3);
  // as many as the road says, and never two alike in time
  const p = pathOf(linesOf(laid().list).sort((x, y) => y.len - x.len)[0], false); let sum = 0; for (let k = 0; k < 200; k++) sum += carsAt(p, 1000 + k * 37).length; const want = p.T[p.n - 1] / p.every * 0.82; assert.ok(Math.abs(sum / 200 - want) < want * 0.12, `${sum / 200} for ${want}`);
  assert.equal(place(p, -1), null); assert.equal(place(p, 1e6), null); const s0 = place(p, 10).s, s1 = place(p, 10.1).s; assert.ok(Math.abs((s1 - s0) / 0.1 - place(p, 10.05).v) < 0.05, 'the speed it says');
});

test('it stops for a rider in its lane, waits, hoots at the one who plays here, and catches up; the ones behind it queue', () => {
  const T = make(), P = [-100, 2.2]; let min = Infinity, hoots = 0, stood = 0; const me = { x: P[0], z: P[1], me: true };
  run(T, 2000, 120, 0, 0, [me], () => { for (const c of T.cars) { const dx = P[0] - c.x, dz = P[1] - c.z, f = dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw), s = Math.abs(dx * Math.cos(c.yaw) - dz * Math.sin(c.yaw)); if (s < 1.2) min = Math.min(min, Math.abs(f) - CARS[c.kind].L / 2); if (c.v < 0.05) stood++; } if (T.hoot) hoots++; });
  assert.ok(min > 0.5 && min < 4, `${min} m short`); assert.ok(stood > 300 && hoots >= 2 && hoots < 40, `${hoots} hoots`); const queue = T.cars.filter((c) => c.v < 0.05 && Math.sin(c.yaw) > 0.9 && Math.abs(c.z) < 4).sort((a, b) => b.x - a.x); assert.ok(queue.length >= 2, `${queue.length} waiting`); for (let i = 1; i < queue.length; i++) assert.ok(queue[i - 1].x - queue[i].x > (CARS[queue[i].kind].L + CARS[queue[i - 1].kind].L) / 2 + 0.4, 'not into each other ' + queue.map((c) => [c.x.toFixed(1), c.z.toFixed(1), c.kind, c.key]).join(' | '));
  assert.equal(T.hit(P[0], 5.5, P[1]), null); const c = queue[0]; assert.ok(T.hit(c.x, c.y + 0.5, c.z)); assert.equal(T.hit(c.x, c.y + 4, c.z), null);
  const lag = c.lag; run(T, 2120, 20, 0, 0, []); const on = T.cars.find((q) => q.key === c.key); if (on) assert.ok(on.v > 5 && on.lag < lag + 4.5, 'and off it goes' + on.v + ' ' + on.lag + ' ' + lag); let early = 0; run(make(), 2000, 60, 0, 0, [{ x: P[0], z: P[1] }], (Q) => { if (Q.hoot) early++; }); assert.equal(early, 0, 'no hoot at you for a friend in the way');
});

test('a rider who crosses in front of it at speed is not run over; no two cars through each other, at the corner neither', () => {
  let near = Infinity; for (let k = 0; k < 6; k++) { const T = make(), r = { x: -100, z: -30, vx: 0, vz: 7 }; run(T, 3000 + k * 13, 9, 0, 0, [r], () => { r.z += r.vz * DT; const c = T.hit(r.x, 5.5, r.z); if (c && c.v > 3) near = 0; }); } assert.ok(near > 0);
  const T = make(); let hits = 0, frames = 0; run(T, 7000, 240, -250, 0, [], () => { frames++; const C = T.cars; for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) { const a = C[i], b = C[j]; if (Math.hypot(a.x - b.x, a.z - b.z) < 1.5) hits++; } }); assert.ok(hits < frames * 0.004, `${hits} of ${frames}`);
});

test('round a car parked in its lane, and back; on the ground as it lies; over a bridge; none on a map without roads', () => {
  const block = { x: -150, z: 3.4, kind: 'wagon' }, T = make({ parked: (x, z, r) => (Math.hypot(x - block.x, z - block.z) < r ? block : null), ground: (x, z) => 20 + x * 0.05 }); let close = Infinity, back = 0; run(T, 4000, 90, 0, 0, [], () => { for (const c of T.cars) if (Math.sin(c.yaw) > 0.9) { if (Math.abs(c.x - block.x) < 2.5) close = Math.min(close, Math.abs(c.z - block.z) - (CARS[c.kind].W + CARS.wagon.W) / 2); if (c.x > -90 && c.x < -60) back = Math.max(back, Math.abs(c.side)); } });
  assert.ok(close > 0.1 && close < 1.2, `${close} m past it`); assert.ok(back < 0.05, 'in its lane again');
  const c = T.cars.find((q) => q.x < -60 || q.x > 60); assert.ok(Math.abs(c.y - (20 + c.x * 0.05 + 0.1)) < 0.05); assert.ok(Math.abs(c.m.determinant() - 1) < 1e-6); const up = new THREE.Vector3().setFromMatrixColumn(c.m, 1); assert.ok(Math.abs(up.x + 0.05) < 0.01 && up.y > 0.99);
  const over = make({ ground: (x) => (x > 2 && x < 38 ? -30 : 5) }); let low = Infinity, n = 0; run(over, 4000, 60, 20, 0, [], () => { for (const q of over.cars) if (q.x > 6 && q.x < 34 && Math.abs(q.z) < 4) { n++; low = Math.min(low, q.y); } }); assert.ok(n > 20 && low > 5, `on the deck, not in the river: ${n} ${low}`);
  const none = make({ map: [] }); assert.equal(none.update(DT, 5, 0, 0, []).length, 0); const wait = make({ ground: () => null }); run(wait, 100, 1, 0, 0); assert.equal(wait.cars.length, 0);
});

test('drawn with the parked ones: no more draw calls, theirs untouched, and gone when they are; lamps lit after dark, front white, back red', async () => {
  const { windowLight } = await import('../src/scene.js'), roads = laid(), S = new Street(new THREE.Group(), { roads, region: 'west', yard: () => 2, ground: () => 5, other: () => null, free: () => true }), n = () => S.root.children.filter((m) => m.name === 'street' && m.visible && m.count).length, was = windowLight.value;
  try {
    windowLight.value = 0; for (let i = 0; i < 30; i++) S.update(0, 0, 50); const calls = n(), still = [...S.sets].map(([k, s]) => [k, s.n]); for (let i = 0; i < 200; i++) S.drive(DT, 6000 + i * DT, 0, 0, []); assert.ok(S.traffic.cars.length > 2); for (const [k, c] of still) assert.equal(S.sets.get(k).n, c); assert.ok(n() <= calls + 2);
    const total = () => [...S.sets].filter(([k]) => CARS[k.split(' ')[0]] && !k.includes('bikes')).reduce((a, [, s]) => a + s.im.count - s.n, 0), close = S.traffic.cars.filter((c) => Math.hypot(c.x, c.z) < STREET.FAR.low).length; assert.equal(total(), S.traffic.cars.length); assert.ok(close > 0); assert.ok(!S.sets.has('lights'));
    windowLight.value = 1; S.drive(DT, 6007, 0, 0, []); assert.equal(S.sets.get('lights').im.count, S.traffic.cars.length); S.traffic.o.roads = { list: [] }; S.drive(DT, 6008, 0, 0, []); assert.equal(total(), 0); assert.equal(S.sets.get('lights').im.visible, false);
  } finally { windowLight.value = was; }
  assert.equal(LIGHTS.filter((l) => l[4] === 0 && l[2] > 2).length, 2); assert.equal(LIGHTS.filter((l) => l[4] === 1 && l[2] < -2).length, 2); assert.equal(lightsGeometry().index.count, 30);
});

test('heard as it goes by: louder near and fast, silent far away and when nothing is said of it; the hoot too', async () => {
  installGlobals(); const { Sound, carGain, LEASE } = await import('../src/sound.js'); assert.ok(carGain({ d: 3, v: 14 }).road > 3 * carGain({ d: 40, v: 14 }).road && carGain({ d: 3, v: 14 }).road > carGain({ d: 3, v: 3 }).road); assert.deepEqual(carGain({ d: 95, v: 14 }), { road: 0, hum: 0 }); assert.deepEqual(carGain(null), { road: 0, hum: 0 });
  globalThis.document.hidden = false; const s = new Sound(); s.wake(true); const c = FakeCtx.last; s.car(null); assert.ok(!s.motor, 'none built before one is near'); for (let i = 0; i < 60; i++) { c.currentTime += 1 / 60; s.car({ d: 4, pan: 0.5, v: 12, pull: 1 }); } assert.ok(s.motor.road.gain.at(c.currentTime) > 0.2); assert.ok(s.motor.road.gain.at(c.currentTime + LEASE + 1) < 0.01); s.hoot(6, 0);
});

test('at a railway\'s red lights the ones that come to it wait in front of the line, both ways; one that is over it drives on, and they go when the lights are out', () => {
  const lines = [{ x: 296, z: 17.9, to: [1, 0], r: 8 }, { x: 304, z: 18.4, to: [-1, 0], r: 8 }], on = (c) => Math.abs(c.z - 18) < 6 && Math.abs(c.x - 300) < 70, side = (c) => Math.sign(Math.sin(c.yaw)), nose = (c) => { const s = side(c), L = lines[s > 0 ? 0 : 1]; return (c.x + s * CARS[c.kind].L / 2 - L.x) * s; };   // m over the line, less than 0: not there yet
  const waited = new Set(); let went = 0; for (const t0 of [2000, 9000, 14000]) {
    const T = make(), was = new Map(); run(T, t0, 90, 300, 0); for (const c of T.cars) if (on(c)) was.set(c.key, nose(c));
    run(T, t0 + 90, 60, 300, 0, lines, () => { for (const c of T.cars) { if (!on(c)) continue; const n = nose(c), b = was.get(c.key); if (b == null) { was.set(c.key, n); continue; } if (b < -25) { assert.ok(n < 0.5, `${n} m over the line`); if (c.v < 0.1 && n > -4) waited.add(side(c)); } } });
    const held = T.cars.filter((c) => on(c) && c.v < 0.1).map((c) => [c.key, c.x]); run(T, t0 + 150, 12, 300, 0); for (const [k, x] of held) { const c = T.cars.find((q) => q.key === k); if (!c || Math.abs(c.x - x) > 5) went++; } }
  assert.deepEqual([...waited].sort(), [-1, 1]); assert.ok(went >= 2, `${went} went on`); 
  // the lights come on just as one is over the line: it does not stop on the rails
  const T = make(); let t = 2000, key = null; for (; t < 2600 && key == null; t += DT) { T.update(DT, t, 300, 0, [], 'high'); const c = T.cars.find((q) => on(q) && nose(q) > 0.4 && nose(q) < 3); if (c) key = c.key; } assert.ok(key != null); let least = 99; run(T, t, 2.5, 300, 0, lines, () => { const c = T.cars.find((q) => q.key === key); if (c) least = Math.min(least, c.v); }); assert.ok(least > 4 && least < 99, `${least}`);
});
