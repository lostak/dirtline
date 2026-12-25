// The poles and wires along a village's roads (src/poles.js, drawn by src/street.js): evenly spaced beside the road, across from its
// lamps, the same in every game; wires from each to the next that sag as the picture shows; a line to a house near by; solid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { POLES, planPoles, wired, hooks, joinPoles, dropAt, poleShape, wireGeometry, wireMaterial, wireY } from '../src/poles.js';
import { Street, planStreet } from '../src/street.js';
import { layRoads } from '../src/roads.js';

const road = (o) => ({ cls: 'minor', w: 5.5, paved: true, bridge: false, lined: false, lot: false, pts: [[0, 0], [600, 0]], ...o }), open = { yard: () => 2, town: () => 0, free: () => true };
// a road that has them, laid out as the game does it
const withPoles = (o = {}, region = 'west') => { for (let k = 0; k < 60; k++) { const L = layRoads([road({ pts: [[0, k * 40], [600, k * 40 + 1]], ...o })]); if (wired(L[0], region)) return L; } throw new Error('none'); };

test('which roads have them: most in America, few in the Alps, hardly any in Germany; no lanes of a car park, dirt roads or bridges', () => {
  const share = (region) => { let n = 0; for (let id = 1; id <= 2000; id++) if (wired(road({ id }), region)) n++; return n / 2000; };
  for (const [region, want] of Object.entries(POLES.SHARE)) assert.ok(Math.abs(share(region) - want) < 0.04, `${region} ${share(region)}`); assert.ok(share('west') > 2 * share('alps') && share('alps') > 1.5 * share('sauerland'));
  for (const o of [{ paved: false }, { lot: true }, { cls: 'service' }, { cls: 'motorway' }]) for (let id = 1; id < 40; id++) assert.equal(wired(road({ id, ...o }), 'west'), false);
  const L = withPoles(); assert.ok(L.flatMap((r) => planPoles(r, open)).length > 10); assert.equal(planPoles({ ...L[0], bridge: true }, open).length, 0);
});

test('evenly along the road over all its pieces, beside it and across from its lamps; by houses only, not in a town\'s middle, not on a trail', () => {
  const L = withPoles(), all = L.flatMap((r) => planPoles(r, open)).sort((a, b) => a.k - b.k); assert.ok(L.length > 1, 'more than one piece');
  for (let i = 1; i < all.length; i++) { assert.equal(all[i].k, all[i - 1].k + 1, 'none missing or twice'); assert.ok(Math.abs(Math.hypot(all[i].x - all[i - 1].x, all[i].z - all[i - 1].z) - POLES.EVERY) < 0.1); }
  const [a, b] = [L[0].pts[0], L[L.length - 1].pts.at(-1)], len = Math.hypot(b[0] - a[0], b[1] - a[1]), lat = (p) => ((b[0] - a[0]) * (p.z - a[1]) - (b[1] - a[1]) * (p.x - a[0])) / len;
  const lamps = L.flatMap((r) => planStreet(r, open).lamps); assert.ok(lamps.length > 5); for (const p of all) { assert.ok(Math.abs(Math.abs(lat(p)) - 5.5 / 2 - POLES.OFF) < 0.05); for (const l of lamps) assert.ok(lat(p) * lat(l) < 0, 'the other side'); }
  assert.equal(L.flatMap((r) => planPoles(r, { ...open, yard: () => 0 })).length, 0); assert.equal(L.flatMap((r) => planPoles(r, { ...open, town: () => 2 })).length, 0);
  const cut = L.flatMap((r) => planPoles(r, { ...open, free: (x, z, w) => Math.abs(x - 200) > 30 + w })); assert.ok(cut.length < all.length && cut.length > 5); for (const p of cut) assert.ok(Math.abs(p.x - 200) > 30);
  assert.deepEqual(L.flatMap((r) => planPoles(r, open)), L.flatMap((r) => planPoles(r, open)), 'the same every time'); const cans = (region) => { let n = 0, of = 0; for (let k = 0; k < 40; k++) for (const r of layRoads([road({ pts: [[0, k * 40], [600, k * 40 + 1]] })])) for (const p of planPoles(r, open, region)) { of++; if (p.can) n++; } return n / of; }; assert.ok(cans('west') > 0.1 && cans('west') < 0.35); assert.equal(cans('alps'), 0);
});

test('wires go to the next pole, past one that is missing, never through a house; the line to a house ends just outside its wall', () => {
  const P = [1, 2, 3, 5, 9].map((k) => ({ id: 7, k, x: k * 41, y: 0, z: 4, dx: 1, dz: 0, sd: 1 })), of = (id, k) => P.find((p) => p.id === id && p.k === k); assert.equal(joinPoles(P[0], of).k, 2); assert.equal(joinPoles(P[2], of).k, 5, 'past the missing one'); assert.equal(joinPoles(P[3], of), null, 'too far');
  assert.equal(joinPoles(P[0], of, (x) => x > 55 && x < 70), null, 'a house in between'); const h = hooks(P[0]); assert.equal(h.length, 4); for (const [x, y, z] of h) assert.ok(Math.abs(x - 41) < 1e-9 && y > 6 && y < POLES.H && Math.abs(z - 4) <= POLES.ARM);
  const house = { top: 7 }, at = (x, z) => (x > 36 && x < 46 && z > 16 && z < 25 ? house : null), d = dropAt(P[0], at); assert.equal(d.b, house); assert.ok(!at(d.x, d.z) && d.z > 15 && d.z < 16.1 && Math.abs(d.x - 41) < 1); assert.equal(dropAt(P[0], () => null), null);
  assert.equal(dropAt(P[0], (x, z) => (z > 5 ? house : null)), null, 'a pole against the wall needs none'); assert.equal(dropAt(P[0], (x, z) => (z < -5 ? house : null)), null, 'not over the road');
});

test('the wire in the picture hangs as wireY says, joins both ends, and never closer to the road than a lorry is high', () => {
  assert.equal(wireY(8, 9, 41, 0), 8); assert.equal(wireY(8, 9, 41, 1), 9); const low = Math.min(...Array.from({ length: 21 }, (_, i) => wireY(POLES.LOW, POLES.LOW, 2 * POLES.EVERY, i / 20))); assert.ok(low > 4.4, `${low}`); const sag = 8 - wireY(8, 8, POLES.EVERY, 0.5); assert.ok(sag > 0.5 && sag < 1.2, `${sag}`);
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader }; wireMaterial().onBeforeCompile(sh); assert.match(sh.vertexShader, /transformed\.y -= 4\.0 \* position\.x \* \(1\.0 - position\.x\) \* wb\.w/); assert.match(sh.vertexShader, /mvPosition\.xyz \+= ax/); assert.match(sh.fragmentShader, /vThin/);
  const g = wireGeometry(4); assert.equal(g.attributes.wa.count, 4); assert.ok(g.index.count / 3 <= 20);
  for (const [can, far] of [[false, false], [true, false], [false, true]]) { const G = poleShape(can, far).geometry(); G.computeBoundingBox(); const { min, max } = G.boundingBox; assert.ok(min.y < -0.5 && Math.abs(max.y - POLES.H) < 0.1 && max.x <= POLES.ARM + 0.01); assert.ok(G.attributes.position.count / 3 < (far ? 40 : 260)); }
});

test('in the game: every pole stands on the ground with its wires on it, one draw call for all wires, solid to ride into, gone after a reset', () => {
  const L = withPoles(), slope = (x, z) => 5 + x * 0.03, house = { top: null }, S = new Street(new THREE.Group(), { roads: { list: L }, region: 'west', yard: () => 2, ground: (x, z) => (late && x > 300 ? null : slope(x, z)), other: () => false, free: () => true, town: () => 0, inside: () => false, house: (x, z) => (Math.abs(z - L[0].pts[0][1]) > 14 ? house : null) });
  let late = true; const go = (n = 20) => { for (let i = 0; i < n; i++) { S.last = null; S.update(250, L[0].pts[0][1], 50); } };
  go(); const few = S.poles.size; late = false; go(200); assert.ok(S.poles.size > few && S.poles.size >= 13, `${few} then ${S.poles.size}`);
  const cars = [...S.plans.values()].flatMap((p) => p.cars), fresh = new Street(new THREE.Group(), S.o); for (let i = 0; i < 20; i++) fresh.update(250, L[0].pts[0][1], 50); assert.equal(cars.length, [...fresh.plans.values()].flatMap((p) => p.cars).length, 'ground that came late changes nothing');
  for (const p of S.poles.values()) assert.equal(p.y, slope(p.x, p.z)); const lines = S.root.children.filter((m) => m.name === 'wires'); assert.equal(lines.length, 1); assert.ok(lines[0].visible);
  const joined = S.wires.n; assert.ok(joined >= 4 * 4 && joined % 4 === 0, `${joined}: no line to a house whose height is not known`); house.top = 14; go(5); assert.ok(S.wires.n > joined);
  const { wa, wb } = S.wires.mesh.geometry.attributes, tips = [...S.poles.values()].flatMap(hooks); for (let i = 0; i < S.wires.n; i++) { const a = [wa.getX(i), wa.getY(i), wa.getZ(i)]; assert.ok(tips.some((t) => Math.hypot(t[0] - a[0], t[1] - a[1], t[2] - a[2]) < 0.01), 'starts on a pole'); assert.ok(Math.abs(wb.getW(i) - Math.hypot(wb.getX(i) - a[0], wb.getZ(i) - a[2]) * POLES.SAG) < 1e-4); }
  const p = [...S.poles.values()][3]; assert.ok(S.post(p.x + 0.3, p.y + 1, p.z)); assert.equal(S.post(p.x + 0.8, p.y + 1, p.z), null); assert.equal(S.post(p.x, p.y + POLES.H + 1, p.z), null, 'over the top'); const l = [...S.plans.values()].flatMap((q) => q.lamps)[0]; assert.ok(S.post(l.x, l.y + 1, l.z), 'and the lamps');
  S.reset(); assert.equal(S.post(p.x, p.y + 1, p.z), null); assert.equal(S.wires.mesh.visible, false);
});
