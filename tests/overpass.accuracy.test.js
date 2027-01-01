// Bridges over other trails (src/overpass.js): where they are, that there is room under each, and that a bike rides under one and over it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { DUCK, OVER, ceiling, crossings, onward, overDeck } from '../src/overpass.js';
import { planMapped, sharpest } from '../src/ladders.js';
import { Bridges, clearOf, deckMesh, resolveBridge } from '../src/bridges.js';
import { parseArea, polyLen, pointAt } from '../src/trails.js';
import { TestTerrain } from '../src/terrain.js';
import { newBike, placeBike, step } from '../src/bike.js';
import { makeFrame, unpackPark } from '../src/geo.js';

const way = (id, pts, tags = {}, kind = 'mtb') => { const P = pts.map(([x, z]) => ({ x, z })); return { id, kind, tags, pts: P, len: polyLen(P), width: 1.3, name: id.replace(/\d/g, '') }; };
// a trail north to south whose middle 10 m are a bridge, and one that runs through under it from west to east
const park = () => [way('top1', [[0, -60], [0, -5]]), way('top2', [[0, -5], [0, 5]], { bridge: 'yes', layer: '1' }), way('top3', [[0, 5], [0, 60]]), way('low', [[-50, 0], [50, 0]])];
const stand = (trails, land = (x, z) => 100 - 0.05 * z) => { const T = new TestTerrain(land), B = new Bridges(new THREE.Group()), L = planMapped(trails, overDeck); B.set(L); for (const b of L) assert.ok(resolveBridge(b, (x, z) => T.base(x, z), (x, z) => T.ground(x, z))); T.bridges = B;
  return { T, B, L, world: { height: (x, z) => T.height(x, z), normal: (x, z) => T.normal(x, z), surface: () => ({ grip: 1, roll: 0.012, onTrail: true, dir: null, dist: 0 }), lip: () => null, hip: () => null, level: (y) => { B.level = y; }, deck: (x, z) => B.under(x, z) } }; };
const ride = (w, x, z, yaw, v, secs, each) => { const b = newBike(x, 0, z, yaw, 'trail'); placeBike(w, b, x, z, yaw); b.v = { x: -Math.sin(yaw) * v, y: 0, z: -Math.cos(yaw) * v }; const ev = []; for (let i = 0; i < secs * 120; i++) { ev.push(...step(w, b, { pedal: 1, brake: 0, steer: 0, lean: 0 }, 1 / 120)); each && each(b); } return { b, ev }; };

test('a crossing is where a trail runs through under a bridge: not one that ends there, joins its end, is a bridge itself or lies higher', () => {
  const t = way('b', [[0, -5], [0, 5]], { bridge: 'yes', layer: '1' }), C = crossings(t, [t, way('low', [[-50, 0], [50, 1]])]); assert.equal(C.length, 1); assert.ok(Math.abs(C[0].s - 5.5) < 0.2 && Math.abs(C[0].x) < 1e-9 && C[0].sin > 0.99);
  for (const o of [way('ends', [[-50, 0], [2, 0]]), way('joins', [[-50, -5], [50, -5]]), way('own', [[-50, 0], [50, 0]], { bridge: 'yes' }), way('higher', [[-50, 0], [50, 0]], { layer: '2' }), way('piste', [[-50, 0], [50, 0]], {}, 'run'), way('beside', [[3, -50], [3, 50]])]) assert.equal(crossings(t, [t, o]).length, 0, o.id);
  assert.equal(overDeck(t, [t], 1), undefined, 'nothing under it: a bridge as any other');
});
test('its ramps follow the trail on both sides, also over the joint of two ways and round a bend', () => {
  const T = park(); T[2] = way('top3', [[0, 5], ...Array.from({ length: 16 }, (_, i) => [8 - Math.cos(i / 10) * 8, 10 + Math.sin(i / 10) * 8]), [30, 18]]); const far = onward(T[1], T, 1, 20); assert.ok(far.some((p) => p.x > 3)); assert.ok(polyLen([{ x: 0, z: 5 }, ...far]) >= 20);
  const b = overDeck(T[1], T, 1); assert.ok(b.path.every((p) => Math.abs(p.x) < 0.2 || p.z > 10)); assert.ok(b.path[b.path.length - 1].x > 0.5, 'round the bend'); assert.ok(sharpest(b.path) <= 1 / OVER.LEAST);
  const alone = onward(T[1], [T[1]], 1, 20); assert.ok(Math.abs(alone[alone.length - 1].z - 25) < 1e-6, 'nothing goes on there: straight on');
  // hairpins at both ends leave no room: no bridge, they cross on the level
  const H = park(); H[0] = way('top1', [[1, -60], [1, -7], [0, -5]]); H[0].pts = [{ x: 1.2, z: -60 }, { x: 1.2, z: -3.5 }, { x: 0.6, z: -6 }, { x: 0, z: -5 }]; H[2].pts = [{ x: 0, z: 5 }, { x: 0.6, z: 6 }, { x: 1.2, z: 3.5 }, { x: 1.2, z: 60 }]; const none = overDeck(H[1], H, 1); assert.ok(none === null || none.ramp <= OVER.RAMP[2]);
});
test('there is room under the boards, no post in the way, and the ramps are ones a bike climbs', () => {
  for (const land of [() => 50, (x, z) => 100 - 0.12 * z, (x, z) => 100 - 0.15 * x, (x, z) => 80 + Math.sin(x / 9) * 0.5 - 0.05 * z]) {
    const { L, T } = stand(park(), land), b = L[0], c = b.over[0], n = b.path.length, i = Math.round(c.s / b.L * (n - 1)); assert.equal(L.length, 1); const under = b.y[i] - 0.25 - land(c.x, c.z); assert.ok(under > 2 && under < 3.2, `${under} m`);
    for (let k = 1; k < n - 1; k++) assert.ok(Math.abs(b.up[k]) < 0.45, `${b.up[k]}`); assert.ok(Math.abs(b.y[0] - T.base(b.path[0].x, b.path[0].z)) < 0.1);
    const g = deckMesh(b, (x, z) => land(x, z)), lowest = new Map(); for (let k = 0; k < g.pos.length; k += 3) { const [x, y, z] = [g.pos[k], g.pos[k + 1], g.pos[k + 2]]; if (Math.abs(z) < 0.65 + OVER.ROOM - 0.15 && y < land(x, z) + 1.95) lowest.set(`${x.toFixed(1)},${z.toFixed(1)}`, y); } assert.equal(lowest.size, 0, `${[...lowest.keys()].slice(0, 3)} stand in the way`);
  }
  const S = clearOf([0, 2, 4, 6, 8, 10], [{ s: 5, free: 1.5 }]); assert.deepEqual(S, [0, 2, 3.5, 6.5, 8, 10]); assert.deepEqual(clearOf([0, 2], undefined), [0, 2]);
});
test('a bike on the trail below rides through under it, one on the trail above over it, and neither is thrown', () => {
  const { world, B, L, T } = stand(park()), b = L[0]; let top = -Infinity; const low = ride(world, -20, 0, -Math.PI / 2, 7, 6, (k) => { if (Math.abs(k.p.x) < 1) top = Math.max(top, k.p.y); }); assert.ok(low.b.p.x > 15, `it came to ${low.b.p.x}`); assert.ok(top < T.ground(0, 0) + 0.3, 'on the ground, under the boards'); assert.ok(!low.ev.some((e) => e.type === 'crash'));
  let high = -Infinity; const over = ride(world, 0, -30, Math.PI, 8, 8, (k) => { if (Math.abs(k.p.z) < 1) high = Math.max(high, k.p.y); }); assert.ok(over.b.p.z > 22, `it came to ${over.b.p.z}`); assert.ok(high > T.ground(0, 0) + 2.2, `${high - T.ground(0, 0)} m up`); assert.ok(!over.ev.some((e) => e.type === 'crash'));
  // who asks from above stands on the boards, who asks from below on the ground; nobody in particular: the boards
  const at = b.over[0]; for (const [y, h] of [[Infinity, true], [T.ground(0, 0), false], [T.ground(0, 0) + 2.4, true]]) { B.level = y; assert.equal(T.height(at.x, at.z) > T.ground(at.x, at.z) + 2, h); assert.equal(B.on(at.x, at.z, 0), h); assert.equal(B.on(at.x, at.z, 1), true, 'trees and stones stay off either way'); assert.equal(B.under(at.x, at.z), true); }
  assert.equal(B.on(at.x, at.z, 0, true, 'low'), false, 'the dirt of the trail below goes on'); assert.equal(B.on(at.x, at.z, 0, true, 'top2'), true);
});
test('the camera ducks under the boards with who rides there, in one smooth line, and only then', () => {
  const { L } = stand(park()), b = L[0], ground = 100, top = b.y[Math.round(b.over[0].s / b.L * (b.path.length - 1))]; assert.equal(ceiling(L, 0, 0, Infinity), Infinity); assert.equal(ceiling(L, 0, 0, top), Infinity, 'not on the bridge'); assert.equal(ceiling(L, 300, 0, ground), Infinity);
  const H = []; for (let x = -11; x <= 11; x += 0.1) H.push(ceiling(L, x, 0, ground)); const in9 = H.filter(Number.isFinite); assert.ok(Math.min(...in9) <= top - DUCK.LOW + 1e-9 && Math.min(...in9) > ground + 1.5); for (let i = 1; i < in9.length; i++) assert.ok(Math.abs(in9[i] - in9[i - 1]) <= 0.1 * DUCK.EASE + 1e-9); assert.ok(in9[0] > ground + 4.5 && in9.at(-1) > ground + 4.5, 'where it begins no camera is that high');
});
test('in every park: some forty of them, each with room, none with more than it can hold', () => {
  const dir = new URL('../data/trails/', import.meta.url); let n = 0, famous = 0, none = 0; for (const f of readdirSync(dir).filter((q) => /^[a-z0-9]+\.json$/.test(q))) {
    const d = unpackPark(JSON.parse(readFileSync(new URL(f, dir)))), tr = parseArea(d.elements, makeFrame(d.lat, d.lon)).trails, t0 = performance.now(), L = planMapped(tr, overDeck); assert.ok(performance.now() - t0 < 400, f); none += planMapped(tr).length - L.length;
    for (const b of L.filter((o) => o.over)) { n++; if (f.startsWith('whistler') && /Dirt Merchant|Lower A-Line|Lower Joyride/.test(b.trail)) famous++; assert.ok(b.rails && OVER.RAMP.includes(b.ramp) && b.path.every((p) => Number.isFinite(p.x + p.z)) && sharpest(b.path) <= 1 / OVER.LEAST + 1e-9, `${f} ${b.trail}`);
      for (const c of b.over) { const t = tr.find((o) => o.id === c.id), i = Math.round(c.s / b.L * (b.path.length - 1)); assert.ok(Math.hypot(b.path[i].x - c.x, b.path[i].z - c.z) < 1.2, 'it lies over that trail'); assert.ok(c.s >= b.ramp && b.L - c.s >= b.ramp, 'past its ramps'); assert.ok(pointAt(t.pts, 0)); } }
  }
  assert.ok(n >= 30 && n < 60, `${n}`); assert.equal(famous, 3); assert.ok(none >= 0 && none < 10, `${none} crossings on the level`);
});
