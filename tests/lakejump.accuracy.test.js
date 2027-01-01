// Off the end of a jetty into the lake (src/jetty.js, src/main.js): the ride holds together, it counts as a trick, and the water goes up.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { TestTerrain } from '../src/terrain.js';
import { Bridges, under } from '../src/bridges.js';
import { planJetties } from '../src/jetty.js';
import { newBike, placeBike, step } from '../src/bike.js';
import { TRICKS, BOOK, describeLanding, trickPoints, trickWords, worthTelling, packTrick, unpackTrick } from '../src/tricks.js';
import { Progress } from '../src/progress.js';
import { Dust, PLUNGE } from '../src/fx.js';
import { WATER } from '../src/rain.js';
import { World, WADE } from '../src/world.js';

// a lake north of z = 0 (the bike rides to -z), level 100, its bed a metre down as src/basin.js digs them; a jetty 24 m out
const LAKE = { cls: 'lake', flat: true, level: 100 }, water = (x, z) => (z < 0 ? LAKE : null), bed = (x, z) => 100 - Math.min(1, Math.max(-6, -z / 8));
const NONE = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
function off(v, pedal = 1) {
  const w = new TestTerrain(bed), [b] = planJetties([{ pts: [[0, -1], [0, -24]] }], water), G = w.bridges = new Bridges(new THREE.Group()); G.set([b]); G.build(bed, bed);
  const deep = (x, z) => (z < 0 ? Math.max(0, 100.06 - w.height(x, z)) : 0); w.surface = (x, z) => ({ grip: 1, roll: 0.012, onTrail: false, dir: null, dist: 99, deep: deep(x, z) || undefined });
  const k = newBike(0, 0, 0, 0), out = { crash: null, land: null, from: null }; placeBike(w, k, 0, 4, 0); k.v = { x: 0, y: 0, z: -v };
  for (let t = 0; t < 14 && !out.land; t += 1 / 120) for (const e of step(w, k, { ...NONE, pedal }, 1 / 120)) { if (e.type === 'launch') out.from = { ...k.p }; if (e.type === 'crash') out.crash = e.why; if (e.type === 'land' && k.p.z < -23) { out.land = e; out.at = { ...k.p }; out.deep = deep(k.p.x, k.p.z); } }
  return { ...out, b };
}

test('ridden along the boards and off the end, at any speed: into the water on your wheels', () => {
  for (const v of [4, 6, 9, 12]) { const r = off(v), m = `${v} m/s ${JSON.stringify({ ...r, b: 0 })}`; assert.equal(r.crash, null, m); assert.ok(r.land, m); assert.ok(r.deep > 0.8, m); assert.ok(r.at.z < -24.5, m); assert.ok(under(r.b, r.from.x, r.from.z, 1.2), `left from the jetty: ${m}`); assert.ok(r.land.airtime > 0.3, m); }
  assert.ok(off(12).at.z < off(4).at.z - 2, 'faster is further');
});

test('it is a trick: named, worth points, in the book and counted; over the wire goes the jump without it', () => {
  const plain = { type: 'land', airtime: 0.6, quality: 'clean', height: 1.2 }, ev = { ...plain, lake: true }; assert.deepEqual(describeLanding(ev), ['Jetty jump']); assert.equal(trickWords(ev), 'Jetty jump'); assert.equal(trickPoints(ev) - trickPoints(plain), TRICKS.POINTS.lake); assert.ok(worthTelling(ev));
  assert.deepEqual(describeLanding({ ...ev, whip: true }), ['Whip', 'Jetty jump']); assert.deepEqual(packTrick(ev), packTrick(plain)); const back = unpackTrick(packTrick({ ...ev, whip: true })); assert.ok(back.whip && !back.lake);
  const p = new Progress({ getItem: () => null, setItem() {} }), got = p.landed(ev); assert.equal(p.stats.lakes, 1); assert.ok(JSON.stringify(got).includes('lake1')); p.landed(plain); assert.equal(p.stats.lakes, 1); const B = BOOK.find((b) => b.stat === 'lakes'); assert.equal(B.points, TRICKS.POINTS.lake); assert.equal(B.key, B.touch, 'no key named'); assert.ok(!/<kbd>/.test(B.touch));
});

test('the splash: all round and on ahead, more of it the harder you come down', () => {
  const scene = new THREE.Scene(), W = new Dust(scene, 300), d = new Dust(scene, 40, W); W.setKind(WATER); const n = d.plunge(5, 100, -3, 4, 0, -10); assert.equal(n, PLUNGE.EACH * 4); assert.ok(d.plunge(5, 100, -3, 2) < n); assert.ok(d.plunge(5, 100, -3, 50) <= PLUNGE.MOST);
  const one = new Dust(scene, 300), e = new Dust(scene, 40, one); one.setKind(WATER); const m = e.plunge(5, 100, -3, 4, 0, -10); let l = 0, r = 0, z = 0, up = 0; for (let i = 0; i < m; i++) { if (one.vel[i * 3] < -0.3) l++; if (one.vel[i * 3] > 0.3) r++; z += one.vel[i * 3 + 2] / m; up = Math.max(up, one.vel[i * 3 + 1]); } assert.ok(l > m * 0.25 && r > m * 0.25); assert.ok(z < -2.5 && z > -4.5, `${z}`); assert.ok(up > 1.5, `${up}`); assert.equal(new Dust(scene, 40).plunge(0, 0, 0, 5), 0);
  // seen on a dry day too, until the last drop is down
  e.update(1 / 60); assert.equal(one.points.visible, true); { let top = -Infinity; for (let i = 0; i < m; i++) top = Math.max(top, one.pos[i * 3 + 1]); assert.ok(top > 100.02, `the drops fly: ${top}`); } for (let i = 0; i < 90; i++) e.update(1 / 60); assert.equal(one.points.visible, false); assert.ok(one.alpha.every((a) => a === 0), 'none left hanging'); one.wet = true; e.update(1 / 60); assert.equal(one.points.visible, true, 'and as before in the rain');
});

test('by the sea as by a lake: its water is there for the wheels, but not on a jetty, a road or a trail, nor where land stands up in it', () => {
  const SEA = { cls: 'ocean', flat: true, level: 0 }, w = Object.create(World.prototype); let road = false, trail = null, h = 0;
  Object.assign(w, { water: { index: { at: (x) => (x > 0 ? SEA : null) }, lakeAt: () => null, inRiver: () => false }, terrain: { height: () => h }, roads: { at: () => road }, index: { nearest: () => trail } });
  assert.equal(w.deepAt(5, 0), WADE.DEEP); assert.ok(WADE.DEEP > 0.3, 'deep enough for a splash (LAKE_JUMP in src/main.js)'); assert.equal(w.deepAt(-5, 0), 0, 'ashore');
  h = 1.06; assert.equal(w.deepAt(5, 0), 0, 'on the boards'); h = 0; road = true; assert.equal(w.deepAt(5, 0), 0); road = false; trail = { dist: 0.4, trail: { width: 1 } }; assert.equal(w.deepAt(5, 0), 0); trail.dist = 2; assert.equal(w.deepAt(5, 0), WADE.DEEP);
  const s = w.surface.call(Object.assign(w, { under: () => ({ onTrail: false, grip: 0.88, roll: 0.04, rough: 0.6, dist: 99 }), bareRock: () => 0, golf: null }), 5, 0); assert.equal(s.deep, WADE.DEEP); assert.equal(s.grip, 0.7);
});
