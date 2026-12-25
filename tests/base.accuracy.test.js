// The feet of the lifts (src/base.js): laid out clear of everything that is on the map, the same for everybody, standing on the
// ground, solid where it looks solid, and the board shows this park as it is.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { BASE, INK, Bases, baseMaterial, baseShape, mapFrame, paintMap, planBase, twoFaces } from '../src/base.js';
import { bodyMaterial, planLift } from '../src/lifts.js';
import { Roads } from '../src/roads.js';
import { onRoads } from '../src/bridges.js';
import { roomFor } from '../src/crowd.js';
import { step, newBike } from '../src/bike.js';

const calls = []; const ctx = () => new Proxy({ measureText: (t) => ({ width: t.length * 20 }) }, { get: (o, k) => o[k] ?? ((...a) => { calls.push([k, ...a, o.fillStyle, o.strokeStyle]); }), set: (o, k, v) => { o[k] = v; return true; } });
globalThis.document ||= {}; globalThis.document.createElement = () => { const c = ctx(); return { getContext: () => c }; };
const flat = (x, z) => 100 - z * 0.05, lift = (o = {}) => ({ id: 'way/7', type: 'chair_lift', pts: [{ x: 30, z: 40 }, { x: 130, z: -500 }], len: 550, rideable: true, ...o }), plan = (o, g = flat) => planLift(lift(o), g), free = () => true;
const local = (B, x, z) => [(x - B.x) * B.dz - (z - B.z) * B.dx, (x - B.x) * B.dx + (z - B.z) * B.dz];

test('a base has it all, on its own gravel, nothing in anything else, inside the room the woods leave; the same for everybody', () => {
  const kinds = new Set();
  for (const [kind, dx, dz] of [['chair_lift', 100, -540], ['chair_lift', -300, 300], ['gondola', 0, -500], ['gondola', 400, 60], ['cable_car', -20, 700]]) {
    const P = plan({ id: `way/${dx}`, type: kind, pts: [{ x: 30, z: 40 }, { x: 30 + dx, z: 40 + dz }] }, () => 100), B = planBase(P, () => 100, free); assert.ok(B.things.length === 8 && B.folk.length >= 2, `${kind} ${B.things.length}`); assert.equal(B.yard.length, 2);
    assert.deepEqual(planBase(P, () => 100, free), B); const R = new Roads(new THREE.Group()); R.yard(B.id, B.yard);
    for (const o of [...B.things, ...B.folk]) { if (o.kind) kinds.add(o.kind); assert.ok(R.on(o.x, o.z, 0.8), `${kind} ${o.kind || 'rider'} off the yard`); assert.ok(Math.hypot(o.x - B.x, o.z - B.z) < BASE.ROOM, 'where no tree is planted'); for (const q of B.things) if (q !== o) assert.ok(Math.hypot(o.x - q.x, o.z - q.z) > (o.r || 0.7) + q.r, 'apart'); }
    // the way to the lift stays open: nothing straight behind the way in
    for (const o of B.things) { const [x, z] = local(B, o.x, o.z); assert.ok(z < 3.5, 'none up the line'); assert.ok(!(Math.abs(x) < 3 && z > -4), 'none on the platform'); }
  }
  assert.deepEqual([...kinds].sort(), ['board', 'flag', 'rack', 'table']);
});

test('it waits for the ground, keeps off trails, roads and houses, and a steep hillside or a drag lift has none', () => {
  const P = plan(); assert.equal(planBase(P, () => null, free), undefined); assert.equal(planBase(P, (x, z) => (x > 38 ? null : 100), free), undefined, 'half of it is not here yet');
  assert.equal(planBase(plan({ type: 'drag_lift' }), flat, free), null); const cliff = planBase(plan({}, (x, z) => 100 - z * 0.5), (x, z) => 100 - z * 0.5, free); assert.equal(cliff.things.length + cliff.yard.length, 0);
  // a trail straight through it
  const trail = (x, z, r) => Math.abs(z - x * 0.2 - 45) > 1 + r, B = planBase(P, flat, trail), all = planBase(P, flat, free); assert.ok(B.things.length >= 2 && B.things.length < all.things.length); for (const o of [...B.things, ...B.folk]) assert.ok(trail(o.x, o.z, o.r || 0.7)); for (const o of B.things) assert.equal(o.y, flat(o.x, o.z));
});

test('what stands there: on its foot, of a real size, light, every colour a real one; flags and umbrellas move, the rest does not', () => {
  const B = planBase(plan(), flat, free), g = baseShape(B).geometry(B.tint), p = g.attributes.position, sway = g.attributes.sway, c = g.attributes.color; assert.equal(sway.count, p.count); assert.ok(p.count / 3 < 14000, `${p.count / 3} faces`);
  for (let i = 0; i < p.count; i++) { assert.ok([p.getX(i), p.getY(i), p.getZ(i), c.getX(i)].every(Number.isFinite)); assert.ok(sway.getX(i) >= 0 && sway.getX(i) < 0.12, `${sway.getX(i)}`); const x = p.getX(i) + B.x, z = p.getZ(i) + B.z, o = B.things.reduce((a, b) => (Math.hypot(a.x - x, a.z - z) - a.r < Math.hypot(b.x - x, b.z - z) - b.r ? a : b)); assert.ok(Math.hypot(o.x - x, o.z - z) < o.r + 0.75, `${o.kind} ${Math.hypot(o.x - x, o.z - z).toFixed(2)}`); }
  for (const kind of ['table', 'rack', 'flag', 'board']) { const o = B.things.find((t) => t.kind === kind), h = new THREE.Box3().setFromBufferAttribute(baseShape({ ...B, x: o.x, y: o.y, z: o.z, things: [o] }).geometry(B.tint).attributes.position), s = baseShape({ ...B, x: o.x, y: o.y, z: o.z, things: [o] }); assert.ok(h.min.y > -0.45 && h.min.y < 0.02 && h.max.y > 0.9 && h.max.y < 3.9, `${kind} ${h.min.y} ${h.max.y}`); assert.equal(Math.max(...s.sway) > 0.01, kind === 'table' || kind === 'flag', kind); }
});

const trails = [{ kind: 'mtb', diff: 1, pts: [{ x: 0, z: 0 }, { x: 90, z: 60 }, { x: 40, z: 300 }] }, { kind: 'mtb', diff: 2, pts: [{ x: -200, z: 10 }, { x: 40, z: 300 }] }, { kind: 'mtb', diff: 0, pts: [{ x: 300, z: 10 }, { x: 40, z: 300 }] }], far = { kind: 'mtb', diff: 4, pts: [{ x: 9000, z: 0 }, { x: 9100, z: 50 }] };
const paint = (o = {}) => { calls.length = 0; const cv = document.createElement(); let n = 0; for (const _ of paintMap(cv, { trails, lifts: [lift()], name: 'Whistler', here: { x: 40, z: 300 }, ground: (x, z) => 500 - z, ...o })) n++; return n; };
test('the board: every trail near by in its own colour, the lifts, the name, where you are; painted in pieces, north up', () => {
  const F = mapFrame(trails); for (const t of trails) for (const p of t.pts) { const x = F.x(p.x), y = F.y(p.z); assert.ok(x > 0 && x < BASE.PX[0] && y > 0 && y < BASE.PX[1]); const b = F.back(x, y); assert.ok(Math.hypot(b[0] - p.x, b[1] - p.z) < 1e-6); } assert.ok(F.y(-50) < F.y(50) && F.x(-50) < F.x(50)); assert.equal(mapFrame([]), null);
  assert.ok(paint({ trails: [...trails, far] }) > 5); const inks = calls.filter((c) => c[0] === 'stroke').map((c) => c.at(-1)); for (const t of trails) assert.ok(inks.includes(INK[t.diff]), `rating ${t.diff}`); assert.ok(!inks.includes(INK[4]), 'one 9 km away is not on it'); assert.ok(inks.includes('#b3261e'), 'the lift');
  const words = calls.filter((c) => c[0] === 'fillText').map((c) => String(c[1])); assert.ok(words.some((w) => /whistler/i.test(w)) && words.includes('TRAIL MAP'));
  const at = (i) => calls.filter((c) => c[0] === 'lineTo')[i]; assert.ok(at(0)[1] > 0 && Math.abs(at(0)[1] - mapFrame(trails).x(90)) < 1e-6, 'drawn to scale'); paint({ ground: () => null }); paint({ trails: [] });
});
test('both sides of the board can be read', () => {
  const g = twoFaces(3, 2, 0.01, 0.08), p = g.attributes.position, uv = g.attributes.uv, v = (i) => new THREE.Vector3().fromBufferAttribute(p, i), ix = g.index.array;
  for (let i = 0; i < ix.length; i += 3) { const [a, b, c] = [v(ix[i]), v(ix[i + 1]), v(ix[i + 2])], n = b.clone().sub(a).cross(c.clone().sub(a)); assert.ok(n.z * a.z > 0, 'faces out'); }
  for (const s of [0, 4]) { const out = Math.sign(p.getZ(s)), left = [0, 1, 2, 3].map((i) => s + i).filter((i) => uv.getX(i) === 0); for (const i of left) assert.equal(Math.sign(p.getX(i)), -out, 'the words start on the reader\'s left'); }
});

test('in the world: put up near you, one a time, its board painted, let go of when you leave; solid where it looks solid', () => {
  const root = new THREE.Group(), laid = [], W = new Bases(root, { ground: flat, free, yard: (id, r) => laid.push([id, r.length]) }); W.info = () => ({ trails, lifts: [lift()], name: 'Whistler' });
  W.add(plan()); W.add(plan({ id: 'way/8', pts: [{ x: 130, z: 40 }, { x: 230, z: -500 }] })); W.add(plan({ id: 'way/9', pts: [{ x: 5000, z: 40 }, { x: 5000, z: -500 }] }));
  for (let i = 0; i < 90; i++) { if (i % 30 === 0) W.update(30, 60); const n = root.children.length; W.tick(); if (i < 5) assert.equal(root.children.length, 0, 'in pieces'); assert.ok(root.children.length <= n + 1); } assert.deepEqual(laid.map((l) => l[0]).sort(), ['way/7', 'way/8']); assert.equal(root.children.length, 2); assert.equal(W.waiting.length, 1); for (const B of W.list) assert.ok(B.face.visible, 'each has its map'); assert.ok(W.folk.length >= 4 && W.folk.every((f) => f.base));
  const B = W.list.find((b) => b.id === 'way/7'); for (const o of B.things) { assert.equal(W.hit(o.x, o.y + 0.5, o.z), o.what); assert.equal(W.hit(o.x, o.y + 5, o.z), null, 'over it'); assert.equal(W.hit(o.x + o.r + 0.3, o.y + 0.5, o.z + o.r + 0.3), null, 'past it'); } assert.equal(W.hit(B.x, B.y + 1, B.z), null);
  const gone = []; root.children.forEach((m) => m.geometry.addEventListener('dispose', () => gone.push(m))); W.update(30, 500); W.update(30, 500); assert.equal(root.children.length, 0); assert.equal(gone.length, 2); W.update(30, 60); for (let i = 0; i < 12; i++) W.tick(); assert.equal(root.children.length, 1); W.clear(); W.tick(); assert.equal(root.children.length + W.folk.length + W.list.length, 0); W.dispose();
});

test('its gravel: under the roads of the map, kept when the map comes again, and no jump or parked car gives way to it', () => {
  const B = planBase(plan(), flat, free), R = new Roads(new THREE.Group()), o = B.things[0], main = { cls: 'minor', w: 6, paved: true, lined: false, bridge: false, pts: [[B.x - 60, B.z + 9], [B.x + 60, B.z + 9]] };
  R.yard(B.id, B.yard); assert.ok(R.at(o.x, o.z).yard); assert.equal(R.mapped(o.x, o.z), null); R.yard(B.id, B.yard); const n = R.list.length; R.set([main]); assert.equal(R.list.filter((r) => r.yard).length, n); assert.ok(R.at(o.x, o.z), 'still there');
  const both = [B.x - 5, B.z + 9]; assert.equal(R.at(...both).cls, 'minor'); assert.equal(R.mapped(...both).cls, 'minor'); assert.equal(R.index.at(o.x, o.z, 0, -1, true)?.yard, undefined, 'nobody parks by it');
  const f = { x: o.x, z: o.z, len: 3, halfW: 1 }; const only = new Roads(new THREE.Group()); only.yard('a', B.yard); assert.deepEqual(onRoads([f], only.index, () => 1), []);
  while (R.dirty) R.build(flat); assert.equal(R.pending, 0); const c = [...R.chunks.values()].find((q) => q.rs.some((r) => r.yard)); assert.ok(c.rs[0].yard, 'drawn first');
});

test('the riders there stand where the base put them; you are told what you hit', () => {
  const land = { has: () => true, canopy: () => 0, shut: () => true, trunk: () => true, edge: () => 0, road: () => true }; assert.equal(roomFor({ x: 0, z: 0, base: true }, land, () => 1), true); assert.equal(roomFor({ x: 0, z: 0 }, land, () => 1), false); assert.equal(roomFor({ x: 0, z: 0, base: true }, { ...land, canopy: () => undefined }, () => 1), undefined);
  for (const [hit, say] of [['a picnic table', 'Hit a picnic table'], [true, 'Hit a tree'], ['wall', 'Hit a wall'], ['car', 'Hit a parked car'], ['pole', 'Hit a pole']]) {
    const w = { height: () => 0, normal: () => ({ x: 0, y: 1, z: 0 }), surface: () => ({ grip: 1, roll: 0.01, onTrail: false, dir: null, dist: 9 }), treeHit: () => hit }, b = newBike(0, 0, 0, 0); const ev = step(w, b, { throttle: 0, brake: 0, steer: 0, lean: 0 }, 1 / 60); assert.ok(b.crashed, say); assert.ok(JSON.stringify([ev, b]).includes(say), say);
  }
});

test('the shaders: hooks land in three.js Lambert', () => {
  const L = THREE.ShaderLib.lambert; for (const [m, V, F] of [[baseMaterial(), /attribute float sway[\s\S]*transformed\.xz \+=/, /wetP/], [bodyMaterial(), /vAt = \(modelMatrix/, /texture2D\(tarMap[\s\S]*wetP/]]) { const sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; m.onBeforeCompile(sh); assert.match(sh.vertexShader, V); assert.match(sh.fragmentShader, F); assert.match(m.customProgramCacheKey(), /^dl-/); }
});
