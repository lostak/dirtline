// The shadows of rocks and shrubs (src/groundshade.js): one for each that is drawn, where it stands, lying on the slope.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import '../src/terrainshade.js';
import { GSHADE, GroundShade, shadeMaterial } from '../src/groundshade.js';
import { darkMaterial } from '../src/castshade.js';
import { SEE_U } from '../src/foliage.js';
import { UNDER, BUSHY, DUCK_GLSL, Understory } from '../src/understory.js';
import { Scrub } from '../src/scrub.js';
import { TrailDetailView, rockGeometry, cutBelow, SEAT, seatY } from '../src/rocks.js';
import { LIGHTS } from '../src/scene.js';
import { sprigWide, Strew } from '../src/strew.js';

const DAY = new THREE.Vector3(...LIGHTS.day.dir).normalize(), slope = (x, z) => 0.3 * x - 0.15 * z;
// shrubs on a 4 m grid, as the undergrowth (six numbers each) and as the shrubs past it (four each) keep them
const spots = []; for (let x = -90; x <= 90; x += 4) for (let z = -90; z <= 90; z += 4) spots.push([x + 0.5, z + 0.5]);
const near = (sage = 0) => ({ chunks: new Map([[1, { shrubs: new Float32Array(spots.flatMap(([x, z]) => [x, slope(x, z), z, 0.8, 0, 0.3 + sage])) }]]) });
const far = () => ({ chunks: new Map([[1, { at: new Float32Array(spots.flatMap(([x, z]) => [x, slope(x, z) - 0.08, z, 0.8])) }]]) });
const stones = { turn: 1, lying: [{ x: 1, y: 0.2, z: 2, r: 0.4, h: 0.25, fx: 0.1, fz: 0 }] };
const read = (G) => { const g = G.mesh.geometry, S = g.attributes.spot, T = g.attributes.tilt; return Array.from({ length: g.instanceCount }, (_, i) => ({ x: S.getX(i), y: S.getY(i), z: S.getZ(i), r: S.getW(i), fx: T.getX(i), fz: T.getY(i), h: T.getZ(i), leaf: T.getW(i) })); };
const make = (q = 'low') => { const G = new GroundShade(new THREE.Scene()); G.setQuality(q); return G; };

test('every stone and every shrub within reach has one shadow, at its foot, and nothing has two', () => {
  for (const q of ['low', 'medium', 'high']) {
    const G = make(q), { R, MAX } = GSHADE[q]; G.update(0, 0, DAY, 1, slope, stones, near(), far()); const L = read(G);
    const want = spots.filter(([x, z]) => Math.hypot(x, z) < R).length; assert.ok(want + 1 < MAX, 'room for all'); assert.equal(L.length, want + 1);
    assert.equal(new Set(L.map((s) => `${s.x},${s.z}`)).size, L.length); assert.equal(L[0].leaf, 0); assert.ok(Math.abs(L[0].r - 0.4) < 1e-6 && Math.abs(L[0].h - 0.25) < 1e-6, 'the stone, as big as it is');
    for (const s of L.slice(1)) {
      assert.ok(Math.abs(s.y - slope(s.x, s.z)) < 1e-4, 'on the ground'); assert.ok(Math.abs(s.fx + 0.3) < 1e-3 && Math.abs(s.fz - 0.15) < 1e-3, `lying on it: ${s.fx} ${s.fz}`);
      assert.ok(s.leaf > 0 && s.leaf <= 1); assert.ok(Math.abs(s.r - 0.8 * GSHADE.SHRUB.R) < 1e-6);
    }
    assert.ok(G.mesh.visible && G.mesh.geometry.index.count === 18, "six triangles each");
  }
  const G = make(); G.update(0, 0, DAY, 1, slope, null, near(1), far()); const L = read(G), inner = L.filter((s) => Math.hypot(s.x, s.z) < UNDER.low.R - 4); assert.ok(inner.every((s) => Math.abs(s.r - 0.8 * BUSHY * GSHADE.SHRUB.R) < 1e-5), 'sagebrush is drawn wider');
});

test('the ankle-high plants close by stand in their own shadow, and are drawn after it, solid, so it never darkens them', () => {
  // eight numbers each, as src/strew.js keeps them, on ground that falls as `slope` does
  const l = Math.hypot(0.3, 1, 0.15), sprigs = spots.flatMap(([x, z], i) => [x, slope(x, z), z, 0.7, -0.3 / l, 0.15 / l, 1, (i % 10) / 10]), low = { chunks: new Map([[1, { sprigs: new Float32Array(sprigs) }]]) };
  const G = make(), P = GSHADE.SPRIG; G.update(0, 0, DAY, 1, slope, null, { chunks: new Map() }, { chunks: new Map() }, low); const L = read(G);
  assert.equal(L.length, spots.filter(([x, z]) => Math.hypot(x, z) < P.REACH + GSHADE.MOVE).length); assert.ok(L.length > 20);
  for (const s of L) { assert.ok(Math.abs(s.y - slope(s.x, s.z)) < 1e-4 && Math.abs(s.fx + 0.3) < 1e-3 && Math.abs(s.fz - 0.15) < 1e-3, 'on the slope'); assert.ok(s.leaf > 1 && s.leaf <= 2, 'told apart, for they fade nearer'); assert.ok(Math.abs(s.h - 0.7 * P.H) < 1e-6); }
  // the shadow is as wide as the plant is drawn, which is also what the plant ducks by: told another size, one shrank and not the other
  const drawn = new Map(spots.map(([x, z], i) => [`${x.toFixed(3)},${z.toFixed(3)}`, sprigWide(0.7, (i % 10) / 10)])), widths = new Set();
  for (const s of L) { const w = drawn.get(`${s.x.toFixed(3)},${s.z.toFixed(3)}`); assert.ok(Math.abs(s.r - w * P.R) < 1e-6, `${s.r} for a plant ${w} wide`); widths.add(s.r.toFixed(3)); }
  assert.ok(widths.size > 5);
  const S = new Strew(new THREE.Scene()); S.setQuality('low'); assert.equal(S.sprigs.count, 0); assert.equal(S.sprigs.frustumCulled, false, 'they follow you: never judged by where they were first'); assert.equal(S.sprigs.visible, false);
});

test('all that throws one is drawn after the shadows and before tracks and riders\' shadows, solid: none lies under its own', () => {
  const G = make();
  for (const [q, smooth] of [['low', false], ['medium', true], ['high', true], ['low', true], ['high', false]]) {
    const scene = new THREE.Scene(), S = new Strew(scene), U = new Understory(scene), C = new Scrub(scene), V = new TrailDetailView(new THREE.Group(), 30); S.setQuality(q, smooth); U.setQuality(q === 'low' ? 'high' : 'low', !smooth); U.setQuality(q, smooth); C.setQuality(q); C.build();
    for (const [im, soft] of [[S.sprigs, smooth], [U.meshes[1], smooth], [C.mesh, false], [V.rocks, false]]) {
      const m = im.material; assert.ok(im.renderOrder > G.mesh.renderOrder && im.renderOrder < 2, im.name); assert.ok(m.transparent && m.depthWrite && m.depthTest && m.forceSinglePass && m.opacity === 1); assert.equal(m.blending, THREE.NoBlending);
      assert.equal('OPAQUE' in m.defines, !soft, 'whole in the canvas; with MSAA the alpha is the coverage'); assert.equal(im.frustumCulled, false);
    }
    assert.equal(U.meshes[0].renderOrder, 0, 'ferns throw none');
  }
});

test('gathered again when you have moved on or something new stands there, not every frame; never more than there is room for', () => {
  const G = make(); let asked = 0; const g = (x, z) => { asked++; return slope(x, z); }, N = near(), F = far(), go = (x, st = stones) => { asked = 0; G.update(x, 0, DAY, 1, g, st, N, F); return G.cx; };
  go(0); assert.ok(asked > 500); assert.equal(go(1), 0); assert.equal(asked, 0); assert.equal(go(GSHADE.MOVE + 0.1), GSHADE.MOVE + 0.1); assert.ok(asked < 200, `only the new ones' ground is looked up: ${asked}`);
  assert.equal(go(4, { ...stones, turn: 2 }), 4, 'other stones'); G.reset(); assert.equal(G.mesh.geometry.instanceCount, 0); go(0); assert.ok(G.mesh.geometry.instanceCount > 0);
  const many = { turn: 9, lying: Array.from({ length: 5000 }, (_, i) => ({ x: i, y: 0, z: 0, r: 0.2, h: 0.1, fx: 0, fz: 0 })) }; go(50, many); assert.equal(G.mesh.geometry.instanceCount, GSHADE.low.MAX);
  G.setQuality('none'); assert.equal(G.mesh, null); G.update(0, 0, DAY, 1, g, stones, N, F);
});

test('they follow the sun: its way, its height, its strength', () => {
  const G = make(), U = () => G.U.gSun.value, go = (d, sharp = 1) => G.update(0, 0, new THREE.Vector3(...d).normalize(), sharp, slope, stones, near(), far());
  go(LIGHTS.day.dir); const l = Math.hypot(DAY.x, DAY.z); assert.ok(Math.abs(U().x - DAY.x / l) < 1e-6 && Math.abs(U().y - DAY.z / l) < 1e-6); assert.ok(Math.abs(U().z - l / DAY.y) < 1e-6); assert.equal(U().w, 1);
  go(LIGHTS.golden.dir); assert.equal(U().z, GSHADE.RUN, 'long, not endless'); go(LIGHTS.dusk.dir); assert.ok(U().w < 0.05, 'the land in shade'); go(LIGHTS.overcast.dir, 0.45); assert.ok(Math.abs(U().w - 0.45) < 1e-6);
});

test('the stones say where they lie and how the ground falls there', () => {
  const V = new TrailDetailView(new THREE.Group(), 30); V.setIndex({ near: () => [{ kind: 'rock', x: 2, z: 3, r: 0.4, h: 0.2, yaw: 1, tone: 0.5 }, { kind: 'rock', x: 5, z: 3, r: 0.1, h: 0.02, yaw: 1, tone: 0.5 }] });
  V.update(0, 0, slope, () => null); assert.equal(V.turn, 1); assert.equal(V.lying.length, 1, 'none for a pebble'); const s = V.lying[0]; assert.ok(Math.abs(s.y - slope(2, 3)) < 1e-9 && Math.abs(s.fx + 0.3) < 1e-9 && Math.abs(s.fz - 0.15) < 1e-9 && s.r === 0.4 && s.h === 0.2);
  V.update(1, 0, slope, () => null); assert.equal(V.turn, 1);
});

test('a stone ends just under the ground, its sides run straight into it, and all that stands clear is as it was', () => {
  const whole = rockGeometry(), W = whole.attributes.position; for (const cut of [seatY, 0.46]) {
    const g = cutBelow(whole, cut), P = g.attributes.position, near = (a, b) => Math.abs(a - b) < 1e-6; assert.deepEqual(Object.keys(g.attributes).sort(), Object.keys(whole.attributes).sort()); for (const n in g.attributes) assert.equal(g.attributes[n].count, P.count);
    const above = (Q, y) => { const out = new Set(); for (let i = 0; i < Q.count; i++) if (Q.getY(i) > y) out.add([Q.getX(i), Q.getY(i), Q.getZ(i)].map((v) => v.toFixed(5)).join()); return out; }; assert.deepEqual(above(P, cut + 1e-6), above(W, cut + 1e-6)); let line = 0;
    for (let i = 0; i < P.count; i++) { assert.ok(P.getY(i) >= cut - 1e-6); if (!near(P.getY(i), cut)) continue; line++; const x = P.getX(i), z = P.getZ(i);   // it lies on one of the stone's own edges
      let on = false; for (let t = 0; t < W.count && !on; t += 3) for (let e = 0; e < 3; e++) { const a = t + e, b = t + (e + 1) % 3, f = (cut - W.getY(a)) / (W.getY(b) - W.getY(a)); if (f >= 0 && f <= 1 && Math.abs(W.getX(a) + (W.getX(b) - W.getX(a)) * f - x) < 1e-5 && Math.abs(W.getZ(a) + (W.getZ(b) - W.getZ(a)) * f - z) < 1e-5) { on = true; break; } } assert.ok(on, `${x} ${z}`); }
    assert.ok(line > 20 && P.count < W.count, `${line} ${P.count} of ${W.count}`);
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(); let out = 0, all = 0; for (let i = 0; i < P.count; i += 3) { A.fromBufferAttribute(P, i); B.fromBufferAttribute(P, i + 1).sub(A); C.fromBufferAttribute(P, i + 2).sub(A); const k = B.cross(C); if (k.length() < 1e-9) continue; all++; if (k.dot(A) > 0) out++; } assert.equal(out, all, 'every face still looks outwards');
  }
  const V = new TrailDetailView(new THREE.Group(), 30); V.setIndex({ near: () => [{ kind: 'rock', x: 2, z: 3, r: 0.5, h: 0.3, yaw: 1, tone: 0.5 }] }); V.update(0, 0, () => 10, () => null); const m = new THREE.Matrix4(), v = new THREE.Vector3(), Q = V.rocks.geometry.attributes.position; V.rocks.getMatrixAt(0, m); let low = 99, high = 0;
  for (let i = 0; i < Q.count; i++) { v.fromBufferAttribute(Q, i).applyMatrix4(m); low = Math.min(low, v.y); high = Math.max(high, v.y); } assert.ok(Math.abs(low - (10 - 0.3 * SEAT.UNDER)) < 2e-3, `${low}`); assert.ok(Math.abs(high - 10.3) < 1e-6, 'as high as the bump the tyres feel');
});

test('the shader fits the current three.js, in one pass: in two, the far side would be lit from below and the sun lost', () => {
  const L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }, U = { gSun: { value: 1 }, gFar: { value: 2 } }, m = shadeMaterial(U); m.onBeforeCompile(sh);
  assert.equal(m.forceSinglePass, true); assert.equal(sh.uniforms.gSun, U.gSun); for (const s of ['attribute vec4 spot, tilt', 'vec3 objectNormal = normalize(vec3(tilt.x', 'treeShade(cP)', 'min(1.50, 0.060 + 0.0030 *']) assert.ok(sh.vertexShader.includes(s), s); assert.ok(!sh.vertexShader.includes('PULLED'));
  // a plant that ducks takes its shadow along, by the plant's own rule and at the plant's own size; a stone never does
  assert.ok(sh.vertexShader.includes(DUCK_GLSL)); assert.equal(new GroundShade(new THREE.Scene()).U.uSee, SEE_U); const k = /float up = tilt\.w > 0\.01 \? standing\(spot\.xyz - cameraPosition, spot\.w \* \(tilt\.w > 1\.0 \? ([\d.]+) : ([\d.]+)\)\) : 1\.0, wide = spot\.w \* max\(up, 0\.05\);/.exec(sh.vertexShader); assert.ok(Math.abs(k[1] * GSHADE.SPRIG.R - 1) < 5e-3 && Math.abs(k[2] * GSHADE.SHRUB.R - 1) < 5e-3);
  // and the shadow shrinks as the plant does, across and along: a sprout left of a bush had the whole bush's shadow round it
  const V = sh.vertexShader; for (const l of ['len = tilt.z * up * gSun.z', 'float edge = wide * ', 'vSpot = vec4(al / wide, ac / wide, len / wide, kindS)', 'gone *= min(1.0, up *']) assert.ok(V.includes(l), l); assert.equal(V.match(/spot\.w/g).length, 2);
  assert.throws(() => darkMaterial('x', {}, { pars: '' }, { pars: '', main: '' }).onBeforeCompile({ uniforms: {}, vertexShader: '', fragmentShader: '' }), /not in the shader/);
});

test('a square planted anew has its shadows anew, though there are as many squares as before', () => {
  const G = make(), at = (x) => new Map([[1, { shrubs: new Float32Array([x, 0, 3, 1, 0, 0.5]), mx: 0, mz: 0 }]]), U = { chunks: at(2), turn: 1 }, none = { chunks: new Map(), close: 0 };
  const go = () => { G.update(0, 0, DAY, 1, () => 0, null, U, none); return Array.from({ length: G.mesh.geometry.instanceCount }, (_, i) => G.mesh.geometry.attributes.spot.getX(i)); };
  assert.deepEqual(go(), [2]); U.chunks = at(-4); U.turn = 2; assert.deepEqual(go(), [-4]); U.chunks = new Map([[1, { shrubs: new Float32Array(0), mx: 0, mz: 0 }]]); U.turn = 3; assert.deepEqual(go(), [], 'no bush, no shadow');
  const S = new Strew(new THREE.Scene()), W = new Understory(new THREE.Scene()); assert.equal(S.turn, 0); assert.equal(W.turn, 0);
});
