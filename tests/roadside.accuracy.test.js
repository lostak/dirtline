// What stands beside the roads (src/roadside.js): where, which way it looks, what it looks like in each country, and that it is as solid as drawn.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { SIDE, planRoadside, solids, sideShape, sideParts, setDown, number, Roadside } from '../src/roadside.js';
import { layRoads } from '../src/roads.js';
import { nearFirst } from '../src/world.js';
import { Shape } from '../src/lifts.js';

const road = (o) => ({ cls: 'secondary', w: 6, paved: true, bridge: false, lined: true, lot: false, pts: [[0, 0], [600, 0]], ...o });
const at = (o = {}) => ({ yard: () => 0, town: () => 0, free: () => true, ground: () => 100, house: () => false, left: false, ...o });
const plan = (o, a, region) => layRoads([road(o)]).flatMap((r) => planRoadside(r, at(a), region)), kinds = (L) => L.reduce((m, t) => { const k = t.to ? 'rail' : t.kind; m[k] = (m[k] || 0) + 1; return m; }, {});
const REGIONS = ['west', 'east', 'desert', 'south', 'highlands', 'riviera', 'alps', 'sauerland'], KINDS = ['rail', 'rail from', 'rail to', 'bend left', 'bend right', 'post', 'limit', 'hydrant', 'letters', 'bench', 'bin', 'tub'];

test('a rail stands where the ground falls away, on that side only, whole, and dips into the ground at both ends', () => {
  // the road runs along x; the ground drops towards +z between x = 200 and 400
  const ground = (x, z) => 100 - (x > 200 && x < 400 && z > 3 ? (z - 3) * 0.6 : 0), L = plan({}, { ground }, 'alps').filter((t) => t.to).sort((a, b) => a.x - b.x || a.to[0] - b.to[0]); assert.ok(L.length > 40, `${L.length}`);
  const lo = Math.min(...L.flatMap((t) => [t.x, t.to[0]])), hi = Math.max(...L.flatMap((t) => [t.x, t.to[0]])); assert.ok(lo > 190 && lo < 206 && hi > 394 && hi < 410, `${lo} ${hi}`);
  for (const t of L) { assert.ok(Math.abs(t.z - 3 - SIDE.RAIL.OFF) < 1e-6, 'beside the lane, on the side of the drop'); assert.ok(t.dz < -0.99, 'its road side to the road'); }
  const ends = L.flatMap((t) => [t.x, t.to[0]]).sort((a, b) => a - b); for (let i = 1; i < ends.length - 1; i += 2) assert.ok(Math.abs(ends[i] - ends[i + 1]) < 1e-6, 'no gap between two lengths');
  const k = kinds(L); assert.equal(L.filter((t) => t.kind === 'rail from').length, 1); assert.equal(L.filter((t) => t.kind === 'rail to').length, 1); assert.equal(k.rail, L.length);
  assert.equal(kinds(plan({}, { ground: (x, z) => 100 - z * 0.12 }, 'alps')).rail, undefined, 'none on a gentle slope'); assert.equal(kinds(plan({}, { ground: () => 100 }, 'alps')).rail, undefined); assert.equal(kinds(plan({}, { ground, yard: () => 2 }, 'alps')).rail, undefined, 'none in a village');
  const cut = plan({}, { ground, free: (x, z, w) => Math.abs(x - 300) > 2 + w }, 'alps').filter((t) => t.to); for (const t of cut) assert.ok(Math.min(Math.abs(t.x - 300), Math.abs(t.to[0] - 300)) > 0.5, 'open where a trail crosses'); assert.ok(cut.length > 30);
});

test('no bridge, car park, dirt road or motorway has any of it', () => { for (const o of [{ paved: false }, { lot: true }, { cls: 'motorway' }, { cls: 'service' }]) assert.equal(plan(o, { yard: () => 2, town: () => 2, ground: (x, z) => -z }, 'west').length, 0); assert.equal(planRoadside({ ...layRoads([road()])[0], bridge: true }, at(), 'west').length, 0); });

test('a tight bend has a board for each way you come: outside it, facing you, its arrows the way the road goes', () => {
  // going east, then turning sharply to the south (+z): a right-hand bend
  const pts = [[0, 0], [80, 0]]; for (let a = 0; a <= 90; a += 10) pts.push([80 + 14 * Math.sin(a * Math.PI / 180), 14 - 14 * Math.cos(a * Math.PI / 180)]); pts.push([94, 100]);
  const L = plan({ pts }, {}, 'alps').filter((t) => t.kind.startsWith('bend')); assert.equal(L.length, 2); const [a, b] = ['bend right', 'bend left'].map((k) => L.find((t) => t.kind === k)); assert.ok(a && b);
  for (const t of L) assert.ok(Math.hypot(t.x - 80, t.z - 14) > 14 + 3, 'on the outer side'); assert.ok(a.dx < -0.8, 'whoever comes from the west reads it, and turns right'); assert.ok(b.dz > 0.8, 'whoever comes from the south turns left');
  assert.equal(plan({}, {}, 'alps').filter((t) => t.kind.startsWith('bend')).length, 0, 'none on the straight');
  const soft = []; for (let i = 0; i < 40; i++) soft.push([i * 10, 160 - Math.sqrt(400 * 400 - (i * 10 - 200) ** 2) / 400 * 160]); assert.equal(plan({ pts: soft }, {}, 'alps').filter((t) => t.kind.startsWith('bend')).length, 0, 'none in a wide one');
  // the arrows themselves: the tip of `right` lies towards its viewer's right (+x, looked at from +z)
  for (const [k, sd] of [['bend right', 1], ['bend left', -1]]) for (const region of ['west', 'alps']) { const S = sideShape(k, region), P = []; for (let i = 0; i < S.col.length; i++) if (S.col[i] === (region === 'west' ? '#1b1c1d' : '#b3202a')) P.push(S.pos.slice(i * 3, i * 3 + 3)); const mid = P.filter((p) => Math.abs(p[1] - (P.reduce((s, q) => s + q[1], 0) / P.length)) < 1e-6), top = Math.max(...P.map((p) => p[1])), av = (L) => L.reduce((s, p) => s + p[0], 0) / L.length; assert.ok((av(mid) - av(P.filter((p) => p[1] === top))) * sd > 0.1, `${region} ${k}`); }
});

test('the speed limit stands where the houses begin, on the side you drive on, facing you', () => {
  for (const left of [false, true]) { const L = plan({}, { yard: (x) => (x > 200 ? 2 : 0), left }, 'alps').filter((t) => t.kind === 'limit'); assert.equal(L.length, 1); const t = L[0]; assert.ok(t.x > 180 && t.x < 206, `${t.x}`); assert.ok(t.dx < -0.99); assert.ok(left ? t.z < -3 : t.z > 3); }
  const two = plan({}, { yard: (x) => (x > 200 && x < 420 ? 2 : 0) }, 'west').filter((t) => t.kind === 'limit'); assert.equal(two.length, 2); assert.ok(two.some((t) => t.dx > 0.99 && t.z < 0) && two.some((t) => t.dx < -0.99 && t.z > 0));
  assert.equal(plan({}, { yard: () => 2 }, 'west').filter((t) => t.kind === 'limit').length, 0, 'none in the middle');
});

test('each country has its own: hydrants and letter boxes where they stand on the street, reflectors along the open road, flowers in the middle of a town', () => {
  const town = { yard: () => 2, town: () => 2, house: (x, z) => Math.abs(z) > 8 }, sum = (region, a, o = {}) => kinds(Array.from({ length: 12 }, (_, k) => plan({ cls: 'minor', pts: [[0, k * 50], [600, k * 50 + 0.5]], ...o }, { ...a, house: (x, z) => Math.abs(z - k * 50 - x / 1200) > (a.house ? 8 : 1e9) }, region)).flat());
  for (const r of REGIONS) { const us = ['west', 'east', 'desert'].includes(r), t = sum(r, town), v = sum(r, { yard: () => 2 }), o = sum(r, {}, { cls: 'secondary' }); assert.equal(!!t.hydrant, us, r); assert.equal(!!v.letters, us || r === 'south', r); assert.ok(t.bench > 10 && t.bin > 3 && t.tub > 60, JSON.stringify(t)); assert.ok(t.bin < t.bench); assert.equal(t.post, undefined); assert.ok(o.post > 100, `${r} ${o.post}`); assert.deepEqual(Object.keys(o), ['post']); assert.equal(v.tub, undefined); }
  const L = plan({ cls: 'minor' }, town, 'alps'); for (const t of L) { assert.ok(Math.abs(t.z) > 3, 'off the lane'); assert.ok(t.dz * t.z < 0, `${t.kind} looks at the road`); assert.ok(Math.abs(t.z) < 8, 'and in no house'); }
  assert.equal(kinds(plan({ cls: 'minor' }, { ...town, door: () => true }, 'alps')).tub, undefined, 'not in front of a door');
});

test('a bench only stands on level ground; everything keeps to what is free; the same every time', () => {
  const v = { yard: () => 2, town: () => 1 }, k = kinds(plan({}, { ...v, ground: (x) => 100 + x * 0.3 }, 'west')); assert.equal(k.bench, undefined); assert.equal(k.hydrant, undefined);
  const free = (x, z, w) => Math.abs(x - 300) > 100 + w; for (const t of plan({}, { ...v, free }, 'west')) assert.ok(Math.abs(t.x - 300) > 100); assert.equal(plan({}, { ...v, free: () => false }, 'west').length, 0);
  assert.deepEqual(plan({}, v, 'west'), plan({}, v, 'west'));
});

test('every shape stands on the ground, faces outwards, and is light enough to have hundreds of', () => {
  for (const region of REGIONS) for (const kind of KINDS) {
    const p = sideParts(kind, region), ys = []; assert.ok(p.n % 3 === 0 && p.n > 0 && p.n < 1100, `${region} ${kind} ${p.n}`); for (const a of [p.pos, p.nor, p.col]) assert.ok(a.every(Number.isFinite)); for (let i = 1; i < p.pos.length; i += 3) ys.push(p.pos[i]);
    assert.ok(Math.min(...ys) <= 0.001, `${region} ${kind} reaches the ground`); assert.ok(Math.max(...ys) < 2.7);
  }
  // the volume inside the faces is positive when they all look outwards (closed shapes)
  const vol = (k, r) => { const P = sideParts(k, r).pos; let v = 0; for (let i = 0; i < P.length; i += 9) v += (P[i] * (P[i + 4] * P[i + 8] - P[i + 5] * P[i + 7]) - P[i + 1] * (P[i + 3] * P[i + 8] - P[i + 5] * P[i + 6]) + P[i + 2] * (P[i + 3] * P[i + 7] - P[i + 4] * P[i + 6])) / 6; return v; }; for (const [k, r] of [['bench', 'alps'], ['post', 'alps'], ['hydrant', 'west'], ['tub', 'riviera'], ['letters', 'south']]) assert.ok(vol(k, r) > 0, `${k} ${vol(k, r)}`);
});

test('the numbers on the signs can be read from the front', () => {
  for (const d of ['2', '5', '0', '3']) { const S = number(new Shape(), d, 0, 0, 0, 1, '#000'), P = S.pos; let area = 0; for (let i = 0; i < P.length; i += 9) area += ((P[i + 3] - P[i]) * (P[i + 7] - P[i + 1]) - (P[i + 6] - P[i]) * (P[i + 4] - P[i + 1])) / 2; assert.ok(area > 0.15 && area < 0.7, `${d}: ${area}`); for (let i = 0; i < P.length; i += 9) assert.ok((P[i + 3] - P[i]) * (P[i + 7] - P[i + 1]) - (P[i + 6] - P[i]) * (P[i + 4] - P[i + 1]) > 0, 'its faces look at you'); }
});

test('set down, a rail goes from one end to the other, up the slope, its road side to the road, on either side of it', () => {
  const part = sideParts('rail', 'alps');
  for (const sd of [1, -1]) {
    const t = { kind: 'rail', x: 10, z: 5 * sd, dx: 0, dz: -sd, to: [13.8, 5 * sd] }, n = part.n, o = { pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), col: new Float32Array(n * 3) }; assert.equal(setDown(t, part, 100, 101, o, 0), n);
    let a = [Infinity, 0], b = [-Infinity, 0], toRoad = 0; for (let i = 0; i < n; i++) { const [x, y, z] = o.pos.slice(i * 3, i * 3 + 3); if (y > 100.35) { if (x < a[0] - 1e-4) a = [x, y]; if (x > b[0] + 1e-4) b = [x, y]; } toRoad = Math.max(toRoad, -z * sd + 5); }
    assert.ok(Math.abs(a[0] - 10) < 1e-3 && Math.abs(b[0] - 13.8) < 1e-3); assert.ok(Math.abs(toRoad - 0.07) < 1e-3, `${toRoad}`);
    // its triangles are wound the way their normals say
    for (let i = 0; i < n * 3; i += 9) { const P = o.pos, u = [P[i + 3] - P[i], P[i + 4] - P[i + 1], P[i + 5] - P[i + 2]], v = [P[i + 6] - P[i], P[i + 7] - P[i + 1], P[i + 8] - P[i + 2]], c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; assert.ok(c[0] * o.nor[i] + c[1] * o.nor[i + 1] + c[2] * o.nor[i + 2] > -1e-6); }
  }
});

test('solid where it is drawn: a rail along its whole length, a post with reflectors gives way', () => {
  const t = { kind: 'rail', x: 0, z: 0, dx: 0, dz: 1, to: [4, 0] }, S = solids(t); assert.ok(S.every((c) => c.what === 'a guard rail')); for (let x = 0; x <= 4; x += 0.1) assert.ok(S.some((c) => Math.hypot(c.x - x, c.z) < c.r + 0.38), `${x}`); assert.equal(solids({ kind: 'post', x: 0, z: 0, dx: 0, dz: 1 }).length, 0); for (const k of ['bench', 'tub', 'hydrant', 'limit', 'letters', 'bin', 'bend left']) assert.ok(solids({ kind: k, x: 1, z: 2, dx: 0, dz: 1 }).length && solids({ kind: k, x: 1, z: 2, dx: 0, dz: 1 })[0].what, k);
});

test('all of it near you is one mesh, made a little at a time; the old one stays till the new one is whole', () => {
  const root = new THREE.Group(), R = new Roadside(root, { ground: () => 5, region: 'alps' }), L = plan({ cls: 'minor' }, { yard: () => 2, town: () => 2, house: (x, z) => Math.abs(z) > 8 }, 'alps'); R.setQuality('high');
  let n = 0; while (!R.mesh && n++ < 5000) R.update(300, 0, () => L, false, 0); assert.ok(R.mesh && n > 20, `${n} turns`); assert.equal(root.children.length, 1); const near = L.filter((t) => Math.hypot(t.x - 300, t.z) < SIDE.R.high * 0.6); assert.ok(R.mesh.geometry.userData.parts.length >= near.length * 0.9); const first = R.mesh; assert.ok(R.mesh.geometry.boundingSphere.radius < 400);
  R.update(420, 0, () => L, false, 0); assert.equal(R.mesh, first); for (let i = 0; i < 5000 && R.mesh === first; i++) R.update(420, 0, () => L, false, 0); assert.notEqual(R.mesh, first); assert.equal(root.children.length, 1); R.dispose(); assert.equal(root.children.length, 0);
});

test('what waits to be built comes nearest first, and what is begun is finished', () => {
  const Q = [500, 90, 300, 40].map((d) => ({ d })), at0 = (c) => [c.d, 0]; assert.equal(nearFirst(Q, 0, 0, at0), 40); assert.equal(Q[0].d, 40); assert.equal(Q.length, 4); Q.find((c) => c.d === 90).work = {}; nearFirst(Q, 0, 0, at0); assert.equal(Q[0].d, 90, 'begun, and not much further'); nearFirst(Q, 520, 0, at0); assert.equal(Q[0].d, 500); assert.equal(nearFirst([], 0, 0, at0), Infinity);
});
