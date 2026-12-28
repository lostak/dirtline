// The pavements of the towns: where they are laid, how they join the houses and roads, and that what is drawn is what one rides on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { PAVE, planPavement, townOf, deckAt, paveMesh, paveGeo, paveMaterial, Pavements } from '../src/pavement.js';
import { ROAD, layRoads, RoadIndex } from '../src/roads.js';

const road = (o) => ({ cls: 'minor', w: 5.5, paved: true, bridge: false, lined: false, lot: false, pts: [[0, 0], [120, 0]], ...o });
const all = { town: () => 1, yard: () => 2, free: () => true, house: () => false }, one = (o, at) => planPavement(layRoads([road(o)])[0], { ...all, ...at });
const len = (p) => p.at[p.at.length - 1].s - p.at[0].s, flat = () => 0, hill = (x, z) => x * 0.08 + 2 * Math.sin(z * 0.2);
const mesh = (plan, ground) => { const g = paveGeo(); assert.ok(paveMesh(plan, ground, g)); return g; };
const drawn = (g) => { const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3)); G.setIndex(g.ix); const m = new THREE.Mesh(G, new THREE.MeshBasicMaterial()), R = new THREE.Raycaster(); return (x, z) => { R.set(new THREE.Vector3(x, 500, z), new THREE.Vector3(0, -1, 0)); const h = R.intersectObject(m)[0]; return h ? h.point.y : null; }; };

test('only in towns, only beside paved streets, on both sides of the bigger ones', () => {
  assert.equal(one({}, { town: () => 0 }).length, 0); assert.equal(one({}, { yard: () => 0 }).length, 0);
  for (const o of [{ paved: false }, { bridge: true }, { lot: true }, { yard: true }, { cls: 'service' }, { cls: 'motorway' }]) assert.equal(one(o).length, 0, JSON.stringify(o));
  assert.equal(one({}).length, 1, 'a back street has one'); assert.equal(one({}, { town: () => 2 }).length, 2, 'a shopping street two'); assert.equal(one({ cls: 'secondary', w: 8 }).length, 2);
  for (const p of one({ cls: 'secondary', w: 8 })) { assert.ok(len(p) > 119); for (const a of p.at) { assert.ok(Math.abs(Math.abs(a.z) - 4) < 1e-9, 'its kerb is at the edge of the tarmac'); assert.ok(a.oz * a.z > 0, 'and it goes away from it'); assert.equal(a.w, PAVE.WIDE[0]); } }
});
test('a town is many houses or a few shops near each other', () => {
  const house = (x, z, n = 0) => ({ outer: [[x, z], [x + 8, z], [x + 8, z + 8]], trades: Array(n).fill({}) }), few = Array.from({ length: 6 }, (_, i) => house(i * 15, 0)), many = Array.from({ length: 20 }, (_, i) => house((i % 5) * 18, Math.floor(i / 5) * 20));
  assert.equal(townOf(few)(20, 5), 0); assert.equal(townOf(many)(20, 5), 1); assert.equal(townOf(many)(500, 5), 0); assert.equal(townOf([...few, house(10, 20, 2)])(20, 5), 1); assert.equal(townOf([...few, house(10, 20, 3)])(20, 5), 2); assert.equal(townOf([])(0, 0), 0);
});
test('it ends at kerbs let down to the road, before a side street, a house or a trail; short holes and short bits do not stay', () => {
  const side = { free: (x) => Math.abs(x - 60) > 4 }, P = one({}, { town: () => 2, ...side }); assert.equal(P.length, 4);
  for (const p of P) { assert.equal(p.at[0].k, 0); assert.equal(p.at[p.at.length - 1].k, 0); for (let i = 1; i < p.at.length - 1; i++) assert.equal(p.at[i].k, 1); for (const a of p.at) assert.ok(Math.abs(a.x - 60) > 4); for (let i = 1; i < p.at.length; i++) assert.ok(p.at[i].s > p.at[i - 1].s); assert.ok(p.at[1].s - p.at[0].s <= PAVE.RAMP + 1e-6); }
  assert.equal(one({ pts: [[0, 0], [12, 0]] }).length, 0, 'a few metres are not worth it');
  assert.equal(one({}, { yard: (x) => (x > 50 && x < 58 ? 0 : 2) }).length, 1, 'a gap between two houses is walked'); assert.equal(one({}, { yard: (x) => (x > 30 && x < 80 ? 0 : 2) }).length, 2, 'a field is not');
  // little room: a narrow one; no room: none
  const tight = one({}, { town: () => 2, free: (x, z) => Math.abs(z) < 2.75 + 1.4 }); for (const p of tight) for (const a of p.at) assert.equal(a.w, PAVE.WIDE[1]); assert.equal(one({}, { town: () => 2, free: (x, z) => Math.abs(z) < 2.75 + 0.8 }).length, 0);
  // long roads come in pieces: it runs on from one to the next
  const Q = layRoads([road({ pts: [[0, 0], [600, 0]], cls: 'primary', w: 9 })]); assert.ok(Q.length > 1); const a = planPavement(Q[0], all)[0], b = planPavement(Q[1], all)[0]; assert.equal(a.at[a.at.length - 1].k, 1); assert.equal(b.at[0].k, 1); assert.ok(Math.abs(a.at[a.at.length - 1].x - b.at[0].x) < 1e-6);
});
test('in the middle of a town it reaches the houses, and only there', () => {
  const house = (x, z) => z > 2.75 + 4 && z < 20 && (x > 20 && x < 45 || x > 53 && x < 90), at = { house, free: (x, z) => !house(x, z) }, P = one({}, { town: () => 2, ...at }).find((p) => p.at[0].z > 0), n = one({ cls: 'secondary', w: 5.5 }, at).find((p) => p.at[0].z > 0);
  for (const a of n.at) assert.equal(a.w, PAVE.WIDE[0], 'not in a quiet street'); let deep = 0; for (const a of P.at) { if (a.x > 23 && a.x < 87) { deep++; assert.ok(a.w >= 4 && a.w < 4.7, `${a.x} ${a.w}`); } if (a.x < 17 || a.x > 93) assert.equal(a.w, PAVE.WIDE[0]); } assert.ok(deep > 20);
  // from narrow to deep at once: no slanting edge
  for (let i = 1; i < P.at.length; i++) { const a = P.at[i - 1], b = P.at[i]; if (Math.abs(a.w - b.w) > 1.2) assert.ok(b.s - a.s < 0.1); }
  const far = (x, z) => z > 2.75 + PAVE.FRONT + 1; for (const a of one({}, { town: () => 2, house: far, free: (x, z) => !far(x, z) })[0].at) assert.equal(a.w, PAVE.WIDE[0]);
});
test('it never folds over itself in a bend, and every face looks outwards', () => {
  const bends = [[[0, 0], [40, 0], [70, 25], [70, 80]], [[0, 0], [30, 5], [45, 30], [30, 55], [0, 60]], [[0, 0], [50, 0], [52, 45]]]; let faces = 0;
  for (const pts of bends) for (const house of [() => false, (x, z) => Math.min(...pts.slice(1).map((b, i) => { const a = pts[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); })) > 8]) {
    const P = one({ cls: 'secondary', pts }, { town: () => 2, house, free: (x, z) => !house(x, z) }); assert.ok(P.length > 1); const g = mesh(P, flat);
    for (let i = 0; i < g.ix.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromArray(g.pos, g.ix[i + k] * 3)), n = b.clone().sub(a).cross(c.clone().sub(a)); if (n.length() < 0.02) continue; const v = new THREE.Vector3().fromArray(g.nor, g.ix[i] * 3).add(new THREE.Vector3().fromArray(g.nor, g.ix[i + 1] * 3)); assert.ok(n.normalize().dot(v) > 0, `face ${i / 3}`); faces++; }
  } assert.ok(faces > 500);
});
test('the kerb is as high as it should be, and wheels stand on what is drawn', () => {
  const house = (x, z) => Math.abs(z) > 2.75 + 5, at = { town: () => 2, house, free: (x, z) => !house(x, z) }; for (const ground of [flat, hill]) {
    const P = one({}, at), top = drawn(mesh(P, ground)); let n = 0; for (let x = 6; x < 114; x += 3.7) for (const d of [0.05, 0.6, 1.5, 3, 4.6]) for (const sd of [1, -1]) { const z = sd * (2.75 + d), y = top(x, z); let h = null; for (const p of P) for (let i = 1; i < p.at.length && h == null; i++) h = deckAt(p.at[i - 1], p.at[i], x, z, ground); assert.ok(y != null && h != null, `${x} ${z}`); assert.ok(Math.abs(y - h) < 0.06, `${x} ${z}: ${y} ${h}`); assert.ok(y > ground(x, z) - 0.02, 'over the ground'); n++; } assert.ok(n > 200);
    if (ground === flat) { assert.ok(Math.abs(top(60, 2.8) - top(60, 2.6) - PAVE.KERB) < 0.04); assert.ok(top(60, 2.6) > ROAD.LIFT + 0.005, 'the gutter lies on the tarmac'); assert.equal(top(60, 2), null); }
  }
});
test('the material: tarmac grain, own program, in rain and snow too', () => {
  const m = paveMaterial(), L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; m.onBeforeCompile(sh); assert.match(sh.fragmentShader, /joint\(/); assert.match(sh.vertexShader, /vPv = pv/); assert.ok(sh.uniforms.tarMap && sh.uniforms.slabs && sh.uniforms.wetP); assert.match(m.customProgramCacheKey(), /pave/);
});
test('every road near a spot is found, and no other', () => {
  let s = 7; const u = () => (s = (s * 16807) % 2147483647) / 2147483647, L = layRoads(Array.from({ length: 40 }, () => { const x = u() * 400, z = u() * 400; return road({ pts: [[x, z], [x + u() * 120 - 60, z + u() * 120 - 60]] }); })), I = new RoadIndex(L);
  for (let k = 0; k < 200; k++) { const x = u() * 400, z = u() * 400, d = (r) => Math.min(...r.pts.slice(1).map((b, i) => { const a = r.pts[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); })); assert.deepEqual(I.near(x, z, 13).map((r) => L.indexOf(r)).sort(), L.filter((r) => d(r) <= r.w / 2 + 13).map((r) => L.indexOf(r)).sort()); }
});
test('Pavements: one mesh near you, made in pieces, gone when the houses change; at() knows it everywhere', () => {
  const list = layRoads([road({ cls: 'secondary', w: 8 }), road({ pts: [[2000, 0], [2120, 0]], cls: 'secondary', w: 8 })]), root = new THREE.Group(), houses = [0, 2000].flatMap((o) => Array.from({ length: 14 }, (_, i) => ({ outer: [[o + i * 8, 14]] }))); let ready = false;
  const P = new Pavements(root, { roads: { list, index: new RoadIndex(list) }, yard: () => 2, free: () => true, house: () => false, ground: (x) => (ready || x < 60 ? 0 : null) }); assert.equal(P.at(50, 5), 0, 'before the houses are known'); P.set(houses);
  const run = () => { P.update(50, 0); for (let i = 0; i < 50; i++) P.tick(); }; run(); assert.equal(root.children.length, 0, 'waits for the ground'); ready = true; P.wait = 1; run(); assert.equal(root.children.length, 1); const g = root.children[0].geometry; g.computeBoundingBox(); assert.ok(g.boundingBox.max.x < 200, 'only what is near');
  assert.ok(Math.abs(P.at(50, 5) - PAVE.KERB - ROAD.LIFT) < 0.08); assert.ok(P.at(2050, -5) > 0.1, 'far off too'); assert.equal(P.at(50, 0), 0); assert.equal(P.at(50, 7), 0); let gone = 0; g.addEventListener('dispose', () => gone++); P.set([]); assert.equal(root.children.length, 0); assert.equal(gone, 1); assert.equal(P.at(50, 5), 0);
});

test('at() knows every bit of pavement that is laid, at the edge of the town too, so nothing grows up through it', () => {
  // houses on one side of the line where a square of the town ends, the road along it or across
  for (const [pts, houses] of [[[[-200, 235], [200, 235.4]], (i) => [i * 6 - 40, 170]], [[[-200, 100], [200, 380]], (i) => [i * 4 - 20, 230 + (i % 3) * 8]], [[[3, -200], [-4, 200]], (i) => [-30, i * 7 - 50]]]) {
    const list = layRoads([road({ pts, cls: 'secondary', w: 8 })]), P = new Pavements(new THREE.Group(), { roads: { list, index: new RoadIndex(list) }, yard: () => 2, free: () => true, house: () => false, ground: () => 0 }); P.set(Array.from({ length: 16 }, (_, i) => ({ outer: [houses(i)] })));
    let n = 0, edge = 0; for (const r of list) for (const run of P.plan(r)) for (let i = 1; i < run.at.length; i++) { const a = run.at[i - 1], b = run.at[i]; for (const u of [0.1, 0.5, 0.9]) { const x = (a.x + b.x) / 2 + a.ox * a.w * u, z = (a.z + b.z) / 2 + a.oz * a.w * u, C = PAVE.CELL; n++; if (!P.town((Math.floor(x / C) + 0.5) * C, (Math.floor(z / C) + 0.5) * C)) edge++; assert.ok(P.at(x, z) > 0, `${x.toFixed(1)} ${z.toFixed(1)}`); } }
    assert.ok(n > 60, `${n}`); if (pts[0][1] === 235) assert.ok(edge > 10, `${edge} spots past the edge`);
  }
});
