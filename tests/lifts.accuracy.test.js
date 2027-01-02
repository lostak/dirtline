// The ski lifts (src/lifts.js): where the towers and the rope stand, that nothing hanging on it touches the ground, that
// the chairs keep their distance, and that a ride takes you from the bottom to the top.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { LIFT, liftKind, planLift, ropeAt, liftBody, isStation, carrier, sitter, LADDER, LAMPLIGHT, STATION, Lifts, bodyMaterial, carrierMaterial, rideSpeed, hang, LookRound, LOOK, above, floor } from '../src/lifts.js';

// a hillside with humps up to 5 m
const hill = (x, z) => 900 - z * 0.25 + Math.sin(z / 23) * 2.5 + Math.cos(x / 17 + z / 41) * 2.5;
const lift = (type = 'chair_lift', o = {}) => { const pts = o.pts || [{ x: 0, z: 0 }, { x: 60, z: -400 }, { x: 40, z: -1200 }]; let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); return { id: o.id || 'way/7', type, pts, len }; };
const TYPES = ['chair_lift', 'gondola', 'cable_car', 'drag_lift'];
const each = (P, step, f) => { const o = {}; for (let d = 0; d < P.loop.len; d += step) { ropeAt(P.loop, d, o); f(o, d); } };

test('what the map calls it decides what hangs on it', () => {
  assert.deepEqual(['chair_lift', 'gondola', 'mixed_lift', 'cable_car', 't-bar', 'j-bar', 'platter', 'drag_lift', 'rope_tow', 'magic_carpet', undefined].map(liftKind),
    ['chair', 'cabin', 'chair', 'car', 'drag', 'drag', 'drag', 'drag', 'drag', 'drag', 'chair']);
});

test('towers stand on the ground, a sensible way apart, stations at both ends, the way up first', () => {
  for (const type of TYPES) for (const rev of [false, true]) {
    const l = lift(type); if (rev) l.pts = l.pts.slice().reverse();
    const T = planLift(l, hill).towers, K = LIFT[liftKind(type)];
    assert.ok(T[0].g < T[T.length - 1].g, 'bottom first'); assert.deepEqual(T.map((t) => t.end), T.map((_, i) => i === 0 || i === T.length - 1));
    T.forEach((t, i) => {
      assert.equal(t.g, hill(t.x, t.z)); assert.ok(Math.abs(Math.hypot(t.dx, t.dz) - 1) < 1e-9);
      if (t.end) assert.ok(t.y >= t.g + K.low && t.y < t.g + K.low + 5); else assert.ok(t.y - t.g >= K.H - 1e-9 && t.y - t.g <= K.H * 2.2 + 1e-9);
      if (i) { const d = Math.hypot(t.x - T[i - 1].x, t.z - T[i - 1].z); assert.ok(d > 40 && d < 110, `${d} m apart`); }
    });
    for (const p of l.pts) assert.ok(T.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < 1e-9), 'mapped corners keep a tower');
  }
});

test('the rope is one closed loop: up on the right, down on the left, sagging between towers', () => {
  for (const type of TYPES) {
    const P = planLift(lift(type), hill), { p, s, len, up } = P.loop, n = p.length / 3, K = LIFT[P.kind];
    assert.deepEqual(p.slice(0, 3), p.slice(-3)); assert.equal(s.length, n); assert.equal(s[n - 1], len);
    for (let i = 1; i < n; i++) assert.ok(s[i] > s[i - 1] && s[i] - s[i - 1] < 30, `piece ${i}: ${s[i] - s[i - 1]}`);
    assert.ok(Math.abs(up - len / 2) < len * 0.02 + 10, `${up} of ${len} goes up`);
    // on the towers, half a gauge to the right of the way up
    const T = P.towers; T.forEach((t, i) => { const k = i * 6 * 3; assert.ok(Math.hypot(p[k] - (t.x - t.dz * K.half), p[k + 1] - t.y, p[k + 2] - (t.z + t.dx * K.half)) < 1e-9); });
    for (let i = 1; i < T.length; i++) { const k = (i * 6 - 3) * 3, sag = (T[i].y + T[i - 1].y) / 2 - p[k + 1], d = Math.hypot(p[k + 9] - p[k - 9], p[k + 11] - p[k - 7]); assert.ok(sag > d * 0.006 && sag < d * 0.03, `${sag} m over ${d}`); }
  }
});

test('nothing that hangs there touches the ground, on humps too', () => {
  for (const type of TYPES) {
    const P = planLift(lift(type), hill), K = LIFT[P.kind], ends = [P.towers[0], P.towers[P.towers.length - 1]]; let low = Infinity;
    each(P, 2, (o) => { const out = Math.min(...ends.map((e) => Math.hypot(o.x - e.x, o.z - e.z))); const free = o.y - K.hang - hill(o.x, o.z); low = Math.min(low, free); if (out > 30) assert.ok(free > K.clear * 0.6, `${type}: ${free.toFixed(2)} m, ${out.toFixed(0)} m out`); });
    assert.ok(low > 0, `${type}: lowest ${low}`);
  }
});

test('ropeAt walks the rope evenly, and going on from an earlier point gives the same place', () => {
  const { loop } = planLift(lift(), hill), o = {}, q = {}; let from = 0, was = null;
  for (let d = 0; d <= loop.len; d += 1) {
    from = ropeAt(loop, d, o, from); ropeAt(loop, d, q); assert.deepEqual(o, q); assert.ok(Math.abs(Math.hypot(o.dx, o.dz) - 1) < 1e-9);
    if (was) { const m = Math.hypot(o.x - was.x, o.y - was.y, o.z - was.z); assert.ok(m <= 1 + 1e-6 && m > 0.7, `${m} m at ${d}`); } was = { ...o };
  }
});

test('shapes: real sizes, faces turned outwards, a seat under the sitter, few faces far off', () => {
  const size = (g) => { g.computeBoundingBox(); return g.boundingBox; };
  for (const [kind, w, h] of [['chair', 2.4, 3], ['cabin', 2, 3.9], ['car', 3.4, 7], ['drag', 0.9, 3]]) {
    const g = carrier(kind).geometry(), b = size(g), f = carrier(kind, true).geometry(), fb = size(f);
    assert.ok(Math.abs(b.max.x - b.min.x - w) < 0.25, `${kind} ${b.max.x - b.min.x} m wide`); assert.ok(Math.abs(-b.min.y - h) < 0.15, `${kind} hangs ${-b.min.y}`); assert.ok(-b.min.y <= LIFT[kind].hang + 0.1);
    assert.ok(Math.abs(fb.min.y - b.min.y) < 0.15, `${kind} far reaches as low`); assert.ok(f.attributes.position.count <= 200 && f.attributes.position.count * 3 < g.attributes.position.count);
    for (const a of [g, f]) { assert.ok(a.attributes.normal && a.attributes.tinted.count === a.attributes.position.count); assert.ok([...a.attributes.position.array, ...a.attributes.normal.array].every(Number.isFinite)); }
  }
  // the cabin's walls are seen from outside
  const g = carrier('cabin').geometry(), p = g.attributes.position, n = g.attributes.normal; let out = 0, all = 0;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < -2.2 && p.getY(i) > -3.5 && Math.abs(p.getX(i)) > 0.8 && Math.abs(p.getX(i)) < 0.99) { all++; if (n.getX(i) * p.getX(i) + n.getZ(i) * p.getZ(i) > 0) out++; }
  assert.ok(all > 20 && out > all * 0.9, `${out} of ${all}`);
  const s = size(sitter().geometry()); assert.ok(s.min.y > -3.4 && s.max.y < -1.8 && s.max.x < 0.4);
});

test('the towers and stations reach from under the ground to the rope', () => {
  const P = planLift(lift(), hill), g = liftBody(P), p = g.attributes.position;
  for (const t of P.towers) { let lo = Infinity, hi = -Infinity; for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i) - t.x, p.getZ(i) - t.z) < 9) { lo = Math.min(lo, p.getY(i)); hi = Math.max(hi, p.getY(i)); } assert.ok(lo < t.g - 0.4 && hi > t.y && hi < t.y + 4, `${lo - t.g} ${hi - t.y}`); }
});

test('the wheels under the rope: on both sides of the towers near you, tipped along the rope, and a tower stays cheap', () => {
  const L = new Lifts(new THREE.Group()), P = L.add(lift(), hill), T = P.towers.slice(1, -1), me = T[3]; L.update(0, me.x, me.z);
  const w = L.sets.get('chair wheels'), near = T.filter((t) => Math.hypot(t.x - me.x, t.z - me.z) < LIFT.WHEELS); assert.equal(w.im.count, near.length); assert.ok(near.length < T.length);
  const i = near.indexOf(me), m = new THREE.Matrix4().fromArray(w.im.instanceMatrix.array, i * 16);
  for (const h of [-1, 1]) for (const z of [-1, 1]) { const p = new THREE.Vector3(h * LIFT.chair.half, 0.04, z).applyMatrix4(m), rope = me.y + z * me.tip; assert.ok(Math.abs(p.y - rope) < 0.05, `${p.y - rope}`); assert.ok(Math.abs(Math.hypot(p.x - me.x, p.z - me.z) - Math.hypot(LIFT.chair.half, 1)) < 1e-3); }
  assert.ok(P.towers.every((t) => t.tip > -0.1), 'the line climbs'); const tris = liftBody(P).attributes.position.count / 3; assert.ok(tris < T.length * 50 + 2 * 420, `${tris} faces for ${T.length} towers`);
});

test('a mapped building that is the lift\'s station gives way to ours; hotels, halls and neighbours stay', () => {
  const l = [lift('chair_lift', { pts: [{ x: 100, z: 50 }, { x: 100, z: -900 }] })], box = (x, z, w, d) => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];
  assert.equal(isStation(l, box(100, 50, 9, 14)), true, 'round the wheel'); assert.equal(isStation(l, box(100, -897, 9, 14)), true, 'at the top'); assert.equal(isStation(l, box(104, 47, 10, 6).reverse()), true, 'half over it, drawn the other way round');
  assert.equal(isStation(l, box(101, 48, 2, 2)), true, 'a hut under the roof'); assert.equal(isStation(l, box(100, 50, 40, 60)), false, 'a hall'); assert.equal(isStation(l, box(114, 50, 9, 9)), false, 'next door'); assert.equal(isStation(l, box(100, -400, 9, 9)), false, 'under the line'); assert.equal(isStation([], box(100, 50, 9, 9)), false);
});

test('on a steep slope a station\'s slab reaches down into the ground all round', () => {
  const steep = (x, z) => 500 - z * 0.55, P = planLift(lift('gondola'), steep), p = liftBody(P).attributes.position, t = P.towers[0];
  let lo = Infinity; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); if (Math.hypot(x - t.x, z - t.z) < 14) lo = Math.min(lo, p.getY(i)); }
  const down = Math.min(...[-10, 0, 10].map((x) => steep(t.x + x, t.z + 6.3))); assert.ok(lo < down, `${lo} against ${down}`); assert.ok(lo > down - 5);
});

// where the instances of a shape stand
const spots = (L, name) => { const s = L.sets.get(name), a = []; if (s) for (let i = 0; i < s.im.count; i++) a.push([...s.im.instanceMatrix.array.slice(i * 16 + 12, i * 16 + 15)]); return a; };
const all = (L, kind) => [...spots(L, kind), ...spots(L, `${kind} far`)];

test('chairs: evenly spaced on the rope, moving at the lift\'s pace, in full only near you, none when far away', () => {
  const root = new THREE.Group(), L = new Lifts(root), P = L.add(lift(), hill);
  L.update(0, 0, 0); const a = all(L, 'chair'); assert.equal(a.length, P.n); assert.ok(Math.abs(P.loop.len / P.n - LIFT.chair.gap) < 2);
  for (const c of spots(L, 'chair')) assert.ok(Math.hypot(c[0], c[2]) <= LIFT.NEAR + 1e-3); for (const c of spots(L, 'chair far')) assert.ok(Math.hypot(c[0], c[2]) > LIFT.NEAR - 1e-3);
  const riders = all(L, 'rider').length; assert.ok(riders > P.n * 0.08 && riders < P.n * 0.6, `${riders} riders on ${P.n} chairs`);
  // each one has moved v * dt
  const off = P.off; L.update(0.5, 0, 0); assert.ok(Math.abs(P.off - off - LIFT.chair.v * 0.5) < 1e-9);
  for (const c of all(L, 'chair')) { const m = Math.min(...a.map((q) => Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]))); assert.ok(m < 2.3 && m > 1.4, `${m}`); }
  L.update(0, 9000, 9000); assert.equal(all(L, 'chair').length, 0);
  L.clear(); assert.equal(L.has('way/7'), false); assert.equal(root.children.filter((c) => c.name === 'lift' || c.name === 'rope').length, 0); L.dispose(); assert.equal(root.children.length, 0);
});

test('a chair keeps its riders all the way up, and nobody rides down', () => {
  const L = new Lifts(new THREE.Group()), P = L.add(lift(), hill), o = {};
  for (let t = 0; t < 400; t++) { L.update(1, 0, 0); for (const r of all(L, 'rider')) { let best = Infinity, at = 0; for (let d = 0; d < P.loop.len; d += 4) { ropeAt(P.loop, d, o); const m = Math.hypot(o.x - r[0], o.z - r[2]); if (m < best) { best = m; at = d; } } assert.ok(at < P.loop.up + 5, `${at}`); } t += 39; }
});

test('riding: you get on at the bottom, every step is smooth, you get off at the top, and the lift slows again', () => {
  for (const type of TYPES) {
    const L = new Lifts(new THREE.Group()), l = lift(type), P = L.add(l, hill), v = l.len / 22, bottom = P.towers[0], top = P.towers[P.towers.length - 1];
    assert.equal(L.board('nope', 5, '#fff'), null); assert.equal(L.ride(0.1), null);
    const me = L.board(l.id, v, '#123456'); let was = L.ride(0), t = 0; assert.ok(Math.hypot(was.x - bottom.x, was.z - bottom.z) < 10);
    for (;;) {
      const o = L.ride(1 / 60); L.update(1 / 60, was.x, was.z); if (!o) break; t += 1 / 60; const m = Math.hypot(o.x - was.x, o.y - was.y, o.z - was.z); assert.ok(m <= v / 60 + 1e-6, `${m}`);
      if (t % 1 < 1 / 60) { const near = all(L, P.kind).map((c) => Math.hypot(c[0] - o.x, c[1] - o.y, c[2] - o.z)); assert.ok(Math.min(...near) < 0.01, `a carrier hangs where you sit (${Math.min(...near)})`); if (type === 'chair_lift') assert.ok(spots(L, 'rider').some((r) => Math.hypot(r[0] - o.x, r[2] - o.z) < 0.35), 'and you are on it'); }
      was = o;
    }
    assert.ok(Math.hypot(was.x - top.x, was.z - top.z) < 6, `${type}: off ${Math.hypot(was.x - top.x, was.z - top.z)} m from the top`); assert.ok(t > 20 && t < 26, `${t} s`);
    assert.equal(L.me, me); L.leave(); assert.equal(L.me, null); assert.equal(P.v, LIFT[P.kind].v);
  }
});

test('through your own eyes you are not drawn; many lifts grow the lists without losing any', () => {
  const L = new Lifts(new THREE.Group()), P = L.add(lift(), hill); L.board('way/7', 5, '#fff'); const at = L.ride(0.1);
  const mine = () => spots(L, 'rider').filter((r) => Math.hypot(r[0] - at.x, r[2] - at.z) < 0.35).length; L.update(0, at.x, at.z); assert.equal(mine(), 1); L.me.eyes = true; L.update(0, at.x, at.z); assert.equal(mine(), 0); L.leave();
  let n = P.n; for (let i = 0; i < 8; i++) n += L.add(lift('chair_lift', { id: `w${i}`, pts: [{ x: i * 30 + 90, z: 0 }, { x: i * 30 + 90, z: -1200 }] }), hill).n;
  L.update(0, 0, -300); assert.equal(all(L, 'chair').length, n); assert.ok(L.sets.get('chair far').cap >= n / 2);
});

// ---- friends on the lift ----
const kinds = ['chair_lift', 'gondola', 'cable_car'], long = (type) => lift(type, { pts: [{ x: 0, z: 0 }, { x: 60, z: -700 }, { x: 40, z: -1500 }] });
// a friend's own game: their lift with its own phase, them riding it -> where they say they are, a little late
const theirs = (l, off, v = rideSpeed(l.len)) => { const L = new Lifts(new THREE.Group()), P = L.add(l, hill); P.off = off; L.board(l.id, v, '#fff'); return (dt) => { const o = L.ride(dt); L.update(dt, 0, 0); return o; }; };

test('a friend on a lift sits on a chair that hangs here, near where they are, and goes up smoothly', () => {
  for (const type of kinds) for (const off of [0, 7, 19]) {
    const l = long(type), L = new Lifts(new THREE.Group()), P = L.add(l, hill), go = theirs(l, off), v = rideSpeed(l.len); P.off = 11; let was = null, last = 0, worst = 0, t = 0;
    for (let i = 0; ; i++) {
      const at = go(1 / 30); if (!at) break; const g = L.hail('a', at.x, at.z, () => '#ff0000'); assert.ok(g && g.P === P); L.update(1 / 30, at.x, at.z); t += 1 / 30;
      assert.equal(P.v, v, 'the lift runs at a ride\'s pace');
      if (i % 15 === 0) { const near = all(L, P.kind).map((c) => Math.hypot(c[0] - g.o.x, c[1] - g.o.y, c[2] - g.o.z)); assert.ok(Math.min(...near) < 0.01, 'on a carrier'); if (P.kind === 'chair') assert.equal(spots(L, 'rider').filter((r) => Math.hypot(r[0] - g.o.x, r[2] - g.o.z) < 0.4).length, 1, 'one person on their seat'); }
      if (was && t > 0.2) worst = Math.max(worst, Math.hypot(g.o.x - was.x, g.o.z - was.z)); was = { ...g.o }; last = Math.hypot(at.x - g.o.x, at.z - g.o.z);
      if (t > 3) assert.ok(last < 1, `${type}: drawn ${last} m from where they are`);
    }
    assert.ok(worst < v / 30 + 2.2, `${type}: a step of ${worst} m`); assert.ok(t > 15);
    L.update(0.1, 0, 0); L.update(0.1, 0, 0); assert.equal(L.guests.size, 0, 'off at the top'); assert.equal(P.v, LIFT[P.kind].v);
  }
});

test('a late report counts from where the friend is by now', () => {
  const l = long('chair_lift'), L = new Lifts(new THREE.Group()); L.add(l, hill); const a = L.hail('a', 30, -350, () => '#fff').at, b = L.hail('b', 30, -350, () => '#fff', 0.25).at, up = L.hail('c', 40, -1495, () => '#fff', 5);
  assert.ok(Math.abs(b - a - rideSpeed(l.len) * 0.25) < 1e-9); assert.ok(up.at < up.P.loop.up);
});

test('off the lift, or with no lift standing there, a friend has no seat', () => {
  const L = new Lifts(new THREE.Group()); assert.equal(L.hail('a', 0, 0, () => '#fff'), null); L.add(long('chair_lift'), hill);
  assert.equal(L.hail('a', 300, -300, () => '#fff'), null); const g = L.hail('a', 30, -350, () => '#fff'); assert.ok(g.at > 300 && g.at < 420, `${g.at}`); assert.equal(g.o, null, 'not drawn yet');
  assert.equal(L.hail('a', 900, 900, () => '#fff'), null); assert.equal(L.guests.size, 0); L.hail('a', 30, -350, () => '#fff'); L.clear(); assert.equal(L.guests.size, 0);
});

test('getting on just after a friend you share their chair, side by side, in both games', () => {
  for (const type of kinds) {
    const l = long(type), v = rideSpeed(l.len), A = new Lifts(new THREE.Group()), B = new Lifts(new THREE.Group()), PA = A.add(l, hill), PB = B.add(l, hill); PA.off = 3; PB.off = 21; const dt = 1 / 30;
    A.board(l.id, v, '#aa0000'); let a = null, b = null; const step = () => { a = A.ride(dt); if (b !== null) { b = B.ride(dt); } if (a) B.hail('a', a.x, a.z, () => '#aa0000'); if (b) A.hail('b', b.x, b.z, () => '#0000aa'); A.update(dt, 0, 0); B.update(dt, 0, 0); };
    for (let i = 0; i < 60; i++) step();   // two seconds behind
    const pal = B.near(l.id); assert.equal(pal && pal.id, 'a'); const me = B.board(l.id, v, '#0000aa'); assert.equal(me.friend, 'a'); assert.ok(me.d > 30 && me.d < LIFT.JOIN * v, `${me.d}`); b = {};
    for (let i = 0; i < 90; i++) step();
    const inA = A.guests.get('b'), inB = B.guests.get('a'); assert.equal(inA.slot, A.me.slot, `${type}: A sees B beside them`); assert.equal(inB.slot, B.me.slot, `${type}: B sees A beside them`); assert.deepEqual([inA.seat, inB.seat], [1, 1]);
    if (type === 'chair_lift') { const on = spots(A, 'rider').concat(spots(A, 'rider far')).filter((r) => Math.hypot(r[0] - a.x, r[2] - a.z) < 1); assert.equal(on.length, 2); assert.ok(Math.abs(Math.hypot(on[0][0] - on[1][0], on[0][2] - on[1][2]) - 0.56) < 0.01, 'two seats, side by side'); }
  }
  // too far up to catch: the next chair
  const l = long('chair_lift'), L = new Lifts(new THREE.Group()); L.add(l, hill); L.hail('a', 55, -650, () => '#fff'); L.update(0, 0, 0); assert.equal(L.near(l.id), null); const me = L.board(l.id, 6, '#fff'); assert.equal(me.d, 5); assert.equal(me.friend, undefined);
  L.leave(); const g = L.hail('a', 55, -650, () => '#fff'); L.update(0, 0, 0); assert.equal(L.board(l.id, 6, '#fff', g).slot, g.slot, 'asked for by name: wherever they are');
});

test('on a friend\'s chair you stay on it, however much slower or faster one of the two games runs', () => {
  for (const type of kinds) for (const pace of [0.6, 0.85, 1.2, 1.4]) {   // (their game's time against yours)
    const l = long(type), v = rideSpeed(l.len), A = new Lifts(new THREE.Group()), B = new Lifts(new THREE.Group()); A.add(l, hill).off = 3; B.add(l, hill).off = 21; const dt = 1 / 30;
    A.board(l.id, v, '#aa0000'); let a = null, b = null, was = 0; const step = () => { a = A.ride(dt * pace); if (b) b = B.ride(dt); if (a) B.hail('a', a.x, a.z, () => '#aa0000'); if (b) A.hail('b', b.x, b.z, () => '#0000aa'); A.update(dt * pace, 0, 0); B.update(dt, 0, 0); };
    for (let i = 0; i < 40; i++) step(); B.board(l.id, v, '#0000aa', B.guests.get('a')); b = {}; was = B.me.d;
    for (let i = 0; i < 360; i++) {
      step(); const by = B.me.d - was; was = B.me.d; assert.ok(by > v * dt * 0.3 && by < v * dt * 1.7, `${type}: always up, never in jumps: ${by}`); assert.ok(Math.abs(B.me.by - by) < 1e-9);
      if (i > 120) { assert.ok(Math.abs(A.me.d - B.me.d) < v * 0.45, `${type} at ${pace}: ${(A.me.d - B.me.d).toFixed(1)} m apart`); }
    }
    if (type === 'chair_lift' && pace > 0.8 && pace < 1.3) assert.equal(A.guests.get('b').slot, A.me.slot, `${pace}: one chair`);
  }
  // alone, or with a friend who rides another chair, yours goes at its own pace
  const l = long('chair_lift'), L = new Lifts(new THREE.Group()); L.add(l, hill); L.board(l.id, 10, '#fff'); L.hail('a', 55, -650, () => '#fff'); L.ride(0.1); assert.ok(Math.abs(L.me.by - 1) < 1e-12);
});

test('while you ride, a friend never moves your lift, and a cable car far from them lends no seat', () => {
  const l = long('cable_car'), L = new Lifts(new THREE.Group()), P = L.add(l, hill); L.board(l.id, rideSpeed(l.len), '#fff'); let at = L.ride(1); const off = P.off;
  const g = L.hail('a', 60, -700, () => '#fff'); L.update(0.1, at.x, at.z); assert.equal(P.off, off); assert.equal(g.slot, -1); assert.ok(Math.hypot(g.o.x - 60, g.o.z + 700) < LIFT.car.half + 1); assert.equal(all(L, 'car').length, P.n + 1, 'a car of their own');
});

test('a bike hangs clear of the seats, one beside another, and the rider is off it', () => {
  const at = []; for (const kind of ['chair', 'cabin', 'car']) for (let s = 0; s < 4; s++) { const u = { body: { visible: true }, bike: new THREE.Object3D() }; hang(u, kind, s); assert.equal(u.body.visible, false); assert.ok(Math.abs(u.bike.rotation.x - Math.PI / 2) < 1e-9); const p = u.bike.position; if (kind === 'chair') assert.ok(Math.abs(p.x) > 1.3 && Math.abs(p.x) < LIFT.chair.half - 1); else assert.ok(p.z > 1.2); at.push([kind, p.x, p.z]); }
  for (const a of at) for (const b of at) if (a !== b && a[0] === b[0]) assert.ok(Math.hypot(a[1] - b[1], a[2] - b[2]) >= 0.49);
});

test('looking round: the view follows the finger, stays put while held, and swings back a moment after', () => {
  const L = new LookRound(); L.held = true; L.drag(100, 0); assert.ok(Math.abs(L.yaw + 100 * LOOK.PER) < 1e-9); L.drag(-100, 5000); assert.ok(Math.abs(L.yaw) < 1e-9); assert.equal(L.pitch, LOOK.UP); L.drag(0, -9999); assert.equal(L.pitch, LOOK.DOWN);
  L.drag(-300, 0); const y = L.yaw; for (let i = 0; i < 600; i++) L.tick(1 / 60); assert.equal(L.yaw, y, 'held'); L.held = false;
  for (let i = 0; i < 60; i++) L.tick(1 / 60); assert.equal(L.yaw, y, 'a moment'); let was = y; for (let i = 0; i < 400; i++) { L.tick(1 / 60); assert.ok(L.yaw <= was && was - L.yaw < 0.06, 'no jump'); was = L.yaw; } assert.ok(Math.abs(L.yaw) < 0.01 && Math.abs(L.pitch) < 0.01);
  L.drag(9000, 0); assert.ok(Math.abs(L.yaw) <= Math.PI, 'the short way back');
});

test('stations up close: drawn at both ends only near you, faces outwards, clear of the chairs that swing round the wheel', () => {
  for (const kind of ['chair', 'cabin', 'car']) {
    const K = LIFT[kind], h = K.half, reach = kind === 'car' ? 1.8 : 1.2;
    for (const [S, y0] of [[above(kind), 0], [floor(kind), K.low], [floor(kind, true), K.low]]) {
      assert.ok(S.pos.length / 9 < 1500, `${S.pos.length / 9} faces`); let low = 0;
      for (let k = 0; k < S.pos.length; k += 9) {
        const [x, y, z] = [0, 1, 2].map((i) => (S.pos[k + i] + S.pos[k + 3 + i] + S.pos[k + 6 + i]) / 3), under = y - y0;   // metres from the rope
        const from = z > 0 ? Math.abs(Math.abs(x) - h) : Math.abs(Math.hypot(x, z) - h); if (from < reach && under < -0.45 && under > -K.hang) low++;
      }
      assert.equal(low, 0, `${kind}: ${low} faces in the way of what hangs there`);
    }
  }
  const root = new THREE.Group(), L = new Lifts(root), g = (x) => x * 0.2, P = L.add({ id: 7, type: 'chair_lift', pts: [{ x: 0, z: 0 }, { x: 900, z: 0 }], len: 900 }, g), n = (k) => (L.sets.get('chair ' + k) || { n: 0 }).n;
  L.update(0.02, 0, 30); assert.deepEqual([n('above'), n('floor'), n('landing')], [1, 1, 0]); L.update(0.02, 450, 0); assert.equal(n('above') + n('floor') + n('landing'), 0); L.update(0.02, 880, 10); assert.deepEqual([n('above'), n('floor'), n('landing')], [1, 0, 1]);
  const m = L.sets.get('chair above').im.instanceMatrix.array, t = P.towers[P.towers.length - 1]; assert.ok(Math.abs(m[12] - t.x) < 1e-3 && Math.abs(m[13] - t.y) < 1e-3 && m[8] < -0.99, 'at the rope, looking back down the line');
});

test('lifts go up one a frame, the nearest first, once their ground is here and the loading screen is gone', async () => {
  const { World } = await import('../src/world.js'), L = (id, x, rideable = true) => ({ id, rideable, pts: [{ x, z: 0 }, { x, z: 900 }] });
  const up = [], bases = [], here = new Set([500, -200, 1500]), w = { lifts: [L('a', 1500), L('b', 500, false), L('c', -200), L('d', 50)], terrain: { has: (x) => here.has(x), ground: () => 5 }, liftLines: { has: (id) => up.includes(id), add: (l, g) => { assert.equal(g(0, 0), 5); up.push(l.id); return l.id; } }, bases: { add: (P) => bases.push(P) } };
  const go = () => World.prototype.raiseLift.call(w, 0, 0); for (const n of [1, 2, 3]) { assert.equal(go(), true); assert.equal(up.length, n); assert.equal(w.liftsDue, true); }
  assert.deepEqual(up, ['c', 'b', 'a']); assert.deepEqual(bases, ['c', 'a']); assert.equal(go(), false); assert.equal(w.liftsDue, false, 'd waits for its ground'); here.add(50); assert.equal(go(), true); assert.deepEqual(up, ['c', 'b', 'a', 'd']);
  const { readFileSync } = await import('node:fs'), src = readFileSync(new URL('../src/world.js', import.meta.url), 'utf8'), main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(src, /if \(this\.liftsDue && !this\.waited\) this\.raiseLift\(x, z\);/); assert.ok(main.indexOf('world.waited = true') < main.indexOf("mark('near')") && main.indexOf('world.waited = false') < main.indexOf("mark('riding')") && main.indexOf('world.waited = false') > main.indexOf("mark('near')"));
});

test('a ladder up every tower stands clear of the steel all the way, as wide as a ladder, seen from both sides', () => {
  const P = planLift(lift(), hill), g = liftBody(P), p = g.attributes.position, c = g.attributes.color, own = [], steel = []; for (let i = 0; i < p.count; i++) (c.getZ(i) > 0.9 && c.getX(i) < 0.1 ? own : steel).push(i);
  const T = P.towers.filter((t) => !t.end); assert.equal(own.length, T.length * 12);
  for (const t of T) {
    const mine = own.filter((i) => Math.hypot(p.getX(i) - t.x, p.getZ(i) - t.z) < 1.5), Y = mine.map((i) => p.getY(i) - t.g); assert.equal(mine.length, 12); assert.ok(Math.min(...Y) > 1.5 && Math.max(...Y) < t.y - t.g + 0.5);
    // the column's own corners at its foot and its top: between them it is straight, and so is the ladder
    for (const [k, i] of mine.entries()) { const y = p.getY(i), r = Math.hypot(p.getX(i) - t.x, p.getZ(i) - t.z), ring = (top) => { let m = 0; for (const j of steel) { const d = Math.hypot(p.getX(j) - t.x, p.getZ(j) - t.z); if (d < 0.7 && (top ? Math.abs(p.getY(j) - t.y - 0.55) < 0.02 : Math.abs(p.getY(j) - t.g + 0.5) < 0.02)) m = Math.max(m, d); } return m; }, a = ring(false), b = ring(true), at = a + (b - a) * (y - t.g + 0.5) / (t.y - t.g + 1.05); assert.ok(b > 0 && a > b && r > at + 0.08, `${k}: ${r} ${at}`); }
    const L = mine.filter((i) => c.getY(i) < 0.5), R = mine.filter((i) => c.getY(i) > 0.5); assert.equal(L.length, 6); assert.equal(R.length, 6);
  }
  assert.ok(LADDER.EVERY > 2 * LADDER.RUNG);
});

test('a station\'s lamps: under its hood, clear of what hangs there, and only what may shine is marked to', () => {
  for (const kind of ['chair', 'cabin', 'car']) {
    const marked = (S) => { const g = S.geometry(), T = g.attributes.tinted, P = g.attributes.position, at = []; for (let i = 0; i < T.count; i++) { const v = T.getX(i); assert.ok(v < 0.01 || v > 0.99 || Math.abs(v - 0.5) < 0.01, `${v}`); if (v > 0.25 && v < 0.75) at.push([P.getX(i), P.getY(i), P.getZ(i)]); } return at; };
    const lamps = marked(above(kind)), hut = marked(floor(kind)), K = LIFT[kind], root = new THREE.Group(), L = new Lifts(root); assert.ok(lamps.length >= 6 * 36, `${lamps.length}`);
    for (const [x, y] of lamps) assert.ok(y > -K.hang, `${kind}: a lamp ${y} from the rope hangs as low as the seats`); assert.ok(Math.abs(lamps.reduce((a, p) => a + p[0], 0)) < 1e-3, 'as many on either side');
    assert.ok(hut.length >= 4 * 36 && hut.every((p) => p[0] > K.half), 'the hut beside it has its panes and its door lamp'); assert.equal(marked(carrier(kind)).length, 0, 'what rides the rope stays dark');
    // the light on the ground falls from between them
    const P = L.add({ id: 7, type: { chair: 'chair_lift', cabin: 'gondola', car: 'cable_car' }[kind], pts: [{ x: 0, z: 0 }, { x: 900, z: 0 }], len: 900 }, () => 0), z = lamps.map((p) => p[2]), all = [...L.lamps()]; assert.equal(P.kind, kind); assert.equal(all.length, 4);
    for (const [i, end] of [[0, 0], [2, P.towers.length - 1]]) for (const l of all.slice(i, i + 2)) { const t = P.towers[end], s = end ? -1 : 1, on = ((l.x - t.x) * t.dx + (l.z - t.z) * t.dz) * s; assert.ok(on > Math.min(...z) && on < Math.max(...z), `${kind} ${on} ${Math.min(...z)} ${Math.max(...z)}`); assert.ok(Math.abs((l.x - t.x) * t.dz - (l.z - t.z) * t.dx) < 1e-6); }
    L.clear(); assert.equal([...L.lamps()].length, 0);
  }
  const L = new Lifts(new THREE.Group()); L.add({ id: 8, type: 'drag_lift', pts: [{ x: 0, z: 0 }, { x: 300, z: 0 }], len: 300 }, () => 0); assert.equal([...L.lamps()].length, 0, 'a drag lift has no hood to hang them under');
});

test('what is marked shines as strongly as the windows do, and nothing does by day', async () => {
  const { windowLight } = await import('../src/scene.js'), B = THREE.ShaderLib.lambert, made = (m) => { const sh = { uniforms: {}, vertexShader: B.vertexShader, fragmentShader: B.fragmentShader }; m.onBeforeCompile(sh); return sh; };
  for (const far of [false, true]) { const sh = made(carrierMaterial(far)); assert.equal(sh.uniforms.uLit, windowLight); assert.ok(sh.vertexShader.includes('vShine = tinted > 0.25 && tinted < 0.75 ? uLit : 0.0;') && sh.vertexShader.includes('step(0.75, tinted)'), 'a marked colour is its own, not the lift\'s'); assert.ok(sh.fragmentShader.includes(`* (${STATION.LAMP.toFixed(2)} * vShine)`)); }
  const sh = made(bodyMaterial()), m = /uLit \* \(1\.0 - smoothstep\(0\.015, 0\.04, distance\(vColor\.rgb, vec3\(([^)]*)\)/.exec(sh.fragmentShader); assert.equal(sh.uniforms.uLit, windowLight); assert.ok(sh.fragmentShader.includes('if (uLit > 0.0) totalEmissiveRadiance'));
  // the panes round the hood are told by their colour: it is on every station, and nothing else there comes near it
  const pane = m[1].split(',').map(Number); for (const type of TYPES) { const P = planLift(lift(type), hill), c = liftBody(P).attributes.color, seen = new Set(); let on = 0; for (let i = 0; i < c.count; i++) { const d = Math.hypot(c.getX(i) - pane[0], c.getY(i) - pane[1], c.getZ(i) - pane[2]); if (d < 0.015) on++; else seen.add(d); } assert.equal(on > 0, P.kind !== 'drag', type); assert.ok(!(Math.min(...seen) < 0.04), `${type} ${Math.min(...seen)}`); }
  assert.ok(LAMPLIGHT[0] > LAMPLIGHT[1] && LAMPLIGHT[1] > LAMPLIGHT[2], 'warm');
});
