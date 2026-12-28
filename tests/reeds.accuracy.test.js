// Reeds along the shores (src/reeds.js): they stand in shallow water and nowhere else, in belts with open shore between, and every game has the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { REEDS, STRAW, Reeds, beltAt, hasReeds, planReeds, reedGeometry, reedMaterial } from '../src/reeds.js';

// a round lake 200 m wide, level 100, whose bed falls 1 m in 8 from a shore that wobbles by a metre or two about the map's line
const N = 180, LEVEL = 100, R0 = 100;
const ring = Array.from({ length: N }, (_, i) => { const a = i / N * 2 * Math.PI; return [Math.cos(a) * R0, Math.sin(a) * R0]; });
const lake = (more = {}) => ({ outer: ring, holes: [], flat: true, cls: 'lake', level: LEVEL, ...more });
const ground = (x, z) => LEVEL - (R0 + 1.5 * Math.sin(Math.atan2(z, x) * 9) - Math.hypot(x, z)) / 8;
const wetIn = (x, z) => Math.hypot(x, z) < R0;
const world = (more = {}) => ({ ground, wet: wetIn, free: () => true, leafy: () => 1, ...more });
const plan = (p, x, z, R, o) => { const out = [], it = planReeds(p, x, z, R, o, out); let s = it.next(); while (!s.done) s = it.next(); return { out, all: s.value }; };

test('they stand in the shallows: never on land, never where it is deep, and in clumps enough to be seen', () => {
  const { out, all } = plan(lake(), 0, 0, 300, world()); assert.equal(all, true); assert.ok(out.length > 300, `${out.length}`);
  for (const [x, y, z, h] of out) { const deep = LEVEL - ground(x, z); assert.ok(deep >= REEDS.LEAST - 1e-9 && deep <= REEDS.DEEP + 1e-9, `${deep}`); assert.ok(Math.abs(y - (ground(x, z) - 0.05)) < 1e-9, 'its foot in the bed'); assert.ok(y + h > LEVEL + 0.3, 'and it comes out of the water'); }
});

test('in belts: a good part of the shore has them, a good part is open, and either goes on for a while', () => {
  let on = 0, turns = 0, was = null; const M = 40000; for (let i = 0; i < M; i++) { const b = beltAt(i * 0.5, 37.3) > REEDS.FROM[0]; on += b; if (was !== null && b !== was) turns++; was = b; }
  assert.ok(on / M > 0.3 && on / M < 0.7, `${on / M}`); const mean = M * 0.5 / turns; assert.ok(mean > 15 && mean < 80, `${mean} m`);
  for (let i = 0; i < 500; i++) { const b = beltAt(i * 31.7 - 7000, 9000 - i * 17.3); assert.ok(b >= 0 && b <= 1); assert.ok(Math.abs(b - beltAt(i * 31.7 - 7000 + 0.01, 9000 - i * 17.3)) < 0.002, 'no steps'); }
});

test('every game has the same ones, wherever its rider stands', () => {
  const key = (p) => p.map((v) => v.toFixed(4)).join(), a = plan(lake(), 90, 0, 150, world()).out, b = plan(lake(), 40, 70, 150, world()).out, B = new Set(b.map(key)); let both = 0;
  for (const p of a) if (Math.hypot(p[0] - 40, p[2] - 70) < 144 && Math.hypot(p[0] - 90, p[2]) < 144) { both++; assert.ok(B.has(key(p))); } assert.ok(both > 40, `${both}`);
});

test('none in the way of a trail, and none where the map cuts a lake in two', () => {
  const free = (x, z) => Math.abs(z) > 12, { out } = plan(lake(), 0, 0, 300, world({ free })); assert.ok(out.length && out.every((p) => Math.abs(p[2]) > 12));
  // the edge of a map tile: water on both sides of it, however shallow
  const half = lake({ outer: [[-100, -100], [100, -100], [100, 0], [-100, 0]] }); assert.equal(plan(half, 0, 0, 300, { ground: () => LEVEL - 0.3, wet: () => true, free: () => true, leafy: () => 1 }).out.length, 0);
});

test('ground that is still coming in is asked for again', () => {
  const { out, all } = plan(lake(), 0, 0, 300, world({ ground: (x, z) => (x > 0 ? null : ground(x, z)) })); assert.equal(all, false); assert.ok(out.length && out.every((p) => p[0] <= 0.001));
});

test('tall with brown heads in the low country, short sedge on an alp', () => {
  const tall = (leafy) => { const o = plan(lake(), 0, 0, 300, world({ leafy: () => leafy })).out.map((p) => p[3] - (LEVEL - ground(p[0], p[2]))); return o.reduce((s, v) => s + v, 0) / o.length; };
  const low = tall(1), alp = tall(0); assert.ok(low > 1.2 && low < 2, `${low}`); assert.ok(alp > 0.4 && alp < 0.85, `${alp}`); assert.ok(REEDS.TALL[0] * (1 + REEDS.VARY) < REEDS.HEADS && REEDS.TALL[1] > REEDS.HEADS);
});

test('not in a swimming pool, the sea or a river', () => {
  assert.ok(hasReeds(lake())); assert.ok(!hasReeds(lake({ cls: 'ocean' }))); assert.ok(!hasReeds(lake({ cls: 'swimming_pool' }))); assert.ok(!hasReeds(lake({ flat: false })));
});

test('one clump: a metre high, rooted in the ground, a few dozen triangles, stalks with heads', () => {
  const g = reedGeometry(), p = g.attributes.position; g.computeBoundingBox(); assert.ok(Math.abs(g.boundingBox.min.y) < 1e-6 && g.boundingBox.max.y > 0.9 && g.boundingBox.max.y < 1.1); assert.ok(g.index.count / 3 < 90, `${g.index.count / 3}`);
  for (const k of ['wide', 'color', 'head', 'normal']) assert.equal(g.attributes[k].count, p.count); assert.equal(new Set([...g.attributes.head.array]).size, 2);
  for (const v of g.index.array) assert.ok(v < p.count);
  // the one for further off: a third of it, as high, and it covers about as much
  const far = reedGeometry(1), cover = (q) => { let s = 0; const W = q.attributes.wide, H = q.attributes.head; for (let i = 0; i < W.count; i++) if (!H.getX(i)) s += Math.hypot(W.getX(i), W.getY(i)); return s; }; assert.ok(far.index.count < g.index.count * 0.4); far.computeBoundingBox(); assert.ok(far.boundingBox.max.y > 0.9); const k = cover(far) / cover(g); assert.ok(k > 0.7 && k < 1.1, `${k}`);
});

test('the shader: every hook lands, straw from the first frosts on', () => {
  const m = reedMaterial({ value: 90 }), L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; m.onBeforeCompile(sh);
  for (const k of ['transformed.xz += wide', 'attribute float head', 'float dry = max(wetP.w', STRAW[0].toFixed(3), 'reach - gd']) assert.ok(sh.vertexShader.includes(k), k); for (const k of ['uWind', 'reach', 'wetP', 'fallOn']) assert.ok(sh.uniforms[k], k); m.dispose();
});

test('drawn: the nearest first, no more than the quality allows, none on a setting without plants, and gathered anew only after a ride', () => {
  const root = new THREE.Group(), r = new Reeds(root, { ...world(), lakes: () => [lake()] }), run = () => { let n = 0; while (r.work && n++ < 1e5) r.tick(50); }; r.setQuality('off'); r.update(95, 0); assert.equal(r.work, null); assert.equal(root.children.length, 0);
  r.setQuality('low'); r.update(95, 0); run(); const ims = root.children.slice(), count = () => ims.reduce((s, im) => s + (im.visible ? im.count : 0), 0), n = count(); assert.deepEqual(ims.map((im) => im.name), ['reeds', 'reeds']); assert.ok(n > 50 && n <= REEDS.MAX.low, `${n}`); assert.equal(r.U.value, REEDS.R.low);
  const at = (im, i) => { const e = im.instanceMatrix.array; return Math.hypot(e[i * 16 + 12] - 95, e[i * 16 + 14]); }, all = plan(lake(), 95, 0, REEDS.R.low + REEDS.MOVE, world()).out.map((p) => Math.hypot(p[0] - 95, p[2])).sort((a, b) => a - b); let most = 0; ims.forEach((im, k) => { for (let i = 0; i < im.count; i++) { most = Math.max(most, at(im, i)); assert.equal(at(im, i) > REEDS.NEAR.low + 0.01, !!k, 'the plain ones further off'); } }); assert.ok(Math.abs(most - all[n - 1]) < 0.01, 'the nearest ones');
  r.update(95 + REEDS.MOVE * 0.5, 0); assert.equal(r.work, null); r.update(95 + REEDS.MOVE * 1.5, 0); assert.ok(r.work); run(); r.update(5000, 0); run(); assert.equal(count(), 0, 'far from any lake'); r.dispose(); assert.equal(root.children.length, 0);
});
