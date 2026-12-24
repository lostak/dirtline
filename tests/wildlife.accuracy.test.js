// Animals beside the trails (src/wildlife.js) and their bodies (src/beasts.js): built and moving right, standing where they
// may, the same for everyone, and out of the way when you come.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import '../src/cloudshade.js';
import '../src/terrainshade.js';
import '../src/treeshade.js';
import { BEASTS, BODY, NECK, LEG, HORN, SWING, PER, beastGeometry, beastMaterial, posed } from '../src/beasts.js';
import { WILD, Wildlife, angle, escape, grazerAt, herdAt, landOf, tend } from '../src/wildlife.js';

const STILL = { neck: 0, look: 0, pace: 0, phase: 0 };
const verts = (kind) => { const g = beastGeometry(kind), A = g.attributes; return Array.from({ length: A.position.count }, (_, i) => ({ p: [0, 1, 2].map((k) => A.position.array[i * 3 + k]), n: [0, 1, 2].map((k) => A.normal.array[i * 3 + k]), j: [...A.joint.array.slice(i * 4, i * 4 + 4)], b: [...A.bend.array.slice(i * 4, i * 4 + 4)], t: [...A.tint.array.slice(i * 4, i * 4 + 4)] })); };
const at = (kind, V, s) => V.map((v) => posed(kind, v.p, v.j, v.b, s));

test('every body stands on its hooves at its right height, faces outward all round, and is cheap', () => {
  for (const kind in BEASTS) {
    const K = BEASTS[kind], V = verts(kind), g = beastGeometry(kind), q = at(kind, V, STILL); assert.ok(g.index.count / 3 < 520, kind);
    q.forEach((p, i) => p.forEach((c, k) => assert.ok(Math.abs(c - V[i].p[k]) < 1e-9, 'standing still it is the mesh itself')));
    const low = Math.min(...V.map((v) => v.p[1])); assert.ok(low > -0.045 && low <= 0.001, `${kind} ${low}`);
    const back = Math.max(...V.filter((v) => v.j[0] === BODY && Math.abs(v.p[2] - K.front.at[0][1]) < 0.35).map((v) => v.p[1])); assert.ok(Math.abs(back - K.shoulder) < 0.08 * K.shoulder, `${kind} shoulder ${back}`);
    let out = 0, all = 0; const { index } = g, P = g.attributes.position; // each triangle of the trunk faces away from the line through its middle
    for (let i = 0; i < index.count; i += 3) { const T = [0, 1, 2].map((k) => index.getX(i + k)); if (T.some((k) => V[k].j[0] !== BODY || !V[k].t[3])) continue; const [a, b, c] = T.map((k) => new THREE.Vector3().fromBufferAttribute(P, k)), n = b.clone().sub(a).cross(c.clone().sub(a)); if (n.length() < 1e-9) continue; const m = a.clone().add(b).add(c).divideScalar(3); all++; if (n.x * m.x + n.y * (m.y - (K.body[3][0])) + n.z * m.z > 0) out++; }
    assert.ok(out / all > 0.9, `${kind} ${out}/${all}`);
    for (const v of V) { assert.ok(v.n.every(Number.isFinite)); assert.ok(v.t.every((c) => c >= 0 && c <= 1.6)); }
  }
});

test('grazing, the mouth is at the grass; watching, the head is up; the feet stay where they are', () => {
  for (const kind in BEASTS) {
    const K = BEASTS[kind], V = verts(kind), muzzle = V.map((v, i) => [v, i]).filter(([v]) => v.b[0] === 1 && v.j[0] === NECK).sort((a, b) => b[0].p[2] - a[0].p[2])[0][1];
    const down = at(kind, V, { ...STILL, neck: 1 }), up = at(kind, V, STILL); assert.ok(down[muzzle][1] > -0.02 && down[muzzle][1] < 0.25, `${kind} ${down[muzzle][1]}`); assert.ok(up[muzzle][1] > K.shoulder * 0.68); assert.ok(down[muzzle][2] > K.front.at[4][1], 'in front of its feet');
    V.forEach((v, i) => { if (v.j[0] === LEG || v.j[0] === BODY) assert.deepEqual(down[i], up[i]); });
    const side = at(kind, V, { ...STILL, look: 1 })[muzzle]; assert.ok(side[0] > 0.2, 'it looks to its left (+x)');
  }
});

test('walking, no hoof slides: while it is down it goes back under the body as fast as the body goes on', () => {
  for (const kind in BEASTS) for (const leg of [0, 1, 2, 3]) {
    const V = verts(kind), F = leg < 2 ? BEASTS[kind].front : BEASTS[kind].back, hoof = V.filter((v) => v.j[0] === LEG && v.p[1] < 0.03 && Math.sign(v.p[0]) === (leg % 2 ? -1 : 1) && Math.abs(v.p[2] - F.at[4][1]) < 0.1), mid = (s) => { const q = at(kind, hoof, s); return [1, 2].map((k) => q.reduce((a, p) => a + p[k], 0) / q.length); };
    // the part of a step the shin is not folded: half of it
    let z = 0; const N = 200, down = []; for (let i = 0; i <= N; i++) { const f = i / N, bent = Math.cos((f + hoof[0].j[3]) * Math.PI * 2) > 0; down.push([bent, mid({ neck: 0, look: 0, pace: 0.35, phase: f })[1]]); }
    for (let i = 1; i <= N; i++) if (!down[i][0] && !down[i - 1][0]) z += down[i - 1][1] - down[i][1];
    const want = WILD.KIND[kind].stride[0] / 2; assert.ok(z > 0 && Math.abs(z - want) < want * 0.12, `${kind} ${leg}: ${z.toFixed(2)} m back, ${want} m on`);
  }
  assert.ok(SWING[1] > SWING[0]);
});

test('each mountain has the animals it has: cows in the Alps, sheep in New Zealand and Britain, brumbies in Australia', () => {
  assert.equal(grazerAt(47.39, 12.64), 'cow'); assert.equal(grazerAt(46.5, 10.1), 'cow'); assert.equal(grazerAt(-45.0, 168.7), 'sheep'); assert.equal(grazerAt(56.8, -5.0), 'sheep'); assert.equal(grazerAt(-36.5, 148.3), 'horse');
  for (const p of [[50.1, -122.9], [38.6, -109.5], [44.2, 8.3]]) assert.equal(grazerAt(...p), null);
});

// a slope with a trail along x = 0, a lake at x 60..80, a wood past z = 300
const fake = (o = {}) => ({
  frame: { lat0: 47.39, lon0: 12.64 }, index: { nearest: (x, z, r) => (Math.abs(x) < r ? { dist: Math.abs(x), trail: { width: 1.6 } } : null) }, features: { height: () => 0 }, wet: (x) => x > 60 && x < 80, nearLift: () => false, bridges: null, trunkNear: () => false,
  terrain: { has: () => true }, ground: (x, z) => 900 + x * 0.1 + z * 0.05, normal: () => ({ x: 0, y: 0.99, z: 0 }), canopyAt: (x, z) => (z > 300 ? 0.9 : 0), coverAt: () => [96, 120, 60], dryAt: () => 0, ...o });
const herds = (w, grazer = 'cow', deer = true, span = 10) => { const L = landOf(w), out = []; for (let i = -2; i < 2; i++) for (let j = -span; j < span; j++) { const h = herdAt(L, grazer, deer, i, j); if (h) out.push(h); } return out; };

test('herds stand off the trail, never in water or among trunks, on ground level enough, and are the same for everyone', () => {
  const A = herds(fake()), B = herds(fake()); assert.ok(A.length > 4 && A.length < 40, `${A.length}`);
  assert.deepEqual(A.map((h) => h.all.map((b) => [b.x, b.z, b.size])), B.map((h) => h.all.map((b) => [b.x, b.z, b.size])));
  const kinds = new Set(A.map((h) => h.kind)); assert.deepEqual([...kinds].sort(), ['cow', 'deer']);
  for (const h of A) {
    const K = h.K; assert.equal(h.kind, h.z > 318 ? 'deer' : h.z < 282 ? 'cow' : h.kind); assert.ok(h.all.length >= 2 && h.all.length <= K.n[1]);
    for (const b of h.all) { assert.ok(Math.abs(b.x) - 0.8 >= K.off); assert.ok(!(b.x > 60 && b.x < 80)); assert.ok(Math.abs(b.y - (900 + b.x * 0.1 + b.z * 0.05)) < 1e-6); assert.ok(Math.abs(b.sx - 0.1) < 1e-6 && Math.abs(b.sz - 0.05) < 1e-6); for (const c of h.all) if (c !== b) assert.ok(Math.hypot(c.x - b.x, c.z - b.z) > 1, 'not inside one another'); }
  }
  assert.equal(herds(fake({ normal: () => ({ y: 0.7 }) })).length, 0, 'too steep'); assert.equal(herds(fake({ trunkNear: () => true })).length, 0);
  assert.ok(herds(fake({ canopyAt: () => 0.9 }), 'horse', false).every((h) => h.kind === 'horse'), 'no deer in Australia'); assert.ok(herds(fake({ canopyAt: () => 0.9 }), 'sheep').every((h) => h.kind === 'deer'), 'no sheep in the woods'); assert.ok(herds(fake({ dryAt: () => 1 }), 'cow').every((h) => h.kind === 'deer'), 'no cows in the desert');
  assert.equal(herdAt(landOf(fake({ terrain: { has: () => false } })), 'cow', true, 0, 0), undefined, 'asked again once the land is in');
});

const ride = (kind, w = fake(), side = 1) => {
  const L = landOf(w), K = WILD.KIND[kind], b = { x: 12 * side, z: 0, hx: 12 * side, hz: 0, y: 0, sx: 0, sz: 0, h: 1, do: 'graze', t: 3, neck: 1, look: 0, pace: 0, v: 0, phase: 0.3, gone: 0, u: 0.4, v0: 0.5 }, h = { kind, K, all: [b] }, log = [];
  for (let t = 0; t < 16; t += 1 / 60) { const z = -70 + t * 9, d = Math.hypot(b.x, b.z - z), x0 = b.x, z0 = b.z; if (h.scared > 0) h.scared -= 1 / 60; tend(b, h, L, { x: 0, z, d, speed: 9 }, 1 / 60); assert.ok(Math.hypot(b.x - x0, b.z - z0) <= K.run / 60 + 1e-6); assert.ok(!L.shut(b.x, b.z)); log.push({ t, d, do: b.do, neck: b.neck, look: b.look, v: b.v, way: angle(Math.atan2(0 - b.x, z - b.z) - b.h) }); }
  return { b, log };
};
test('a deer looks up as you come and bounds off before you are there; a cow only looks', () => {
  const D = ride('deer'), up = D.log.findIndex((s) => s.do === 'watch'), off = D.log.findIndex((s) => s.do === 'flee'); assert.ok(up >= 0 && off > up, `${up} ${off}`); assert.ok(D.log[up].d > 30 && D.log[off].d > 20 && D.log[off].d < 36);
  assert.ok(D.log[off - 1].neck < 0.1, 'head up by then'); assert.ok(Math.max(...D.log.map((s) => s.v)) > 8); assert.ok(Math.min(...D.log.map((s) => s.d)) > 9); assert.ok(Math.abs(D.b.x) - 0.8 > 3, 'not standing on the trail'); assert.ok(D.b.v <= WILD.KIND.deer.walk + 0.05 && D.b.do !== 'flee', `and it stops again: ${D.b.do} ${D.b.v}`); assert.ok(D.b.x < 60, 'not into the lake');
  const C = ride('cow'); assert.ok(C.log.every((s) => s.do !== 'flee')); const w = C.log.filter((s) => s.do === 'watch'); assert.ok(w.length > 60); const by = w[w.length >> 1]; assert.ok(Math.abs(by.look) > 0.3 && Math.sign(by.look) === Math.sign(by.way), 'its head follows you');
  assert.ok(C.log[C.log.length - 1].d > 20);
});
test('with water behind it, it runs round it', () => {
  const L = landOf(fake({ wet: (x) => x > 15 })), b = { x: 12, z: 0, y: 0, h: 0 }, a = escape(L, WILD.KIND.deer, { ...b, y: L.ground(12, 0) }, 0, 0); assert.ok(Math.abs(Math.sin(a)) < 0.5, `${a}`);
  assert.ok(Math.abs(angle(escape(landOf(fake()), WILD.KIND.deer, { ...b, y: L.ground(12, 0) }, 0, 0) - Math.PI / 2)) < 0.5, 'else straight away');
});

test('on screen: only those in view and in reach, one draw call a kind, two shadows each that lie on the slope, bells only near', () => {
  const S = new THREE.Scene(), sun = { value: new THREE.Vector4(1, 0, 1, 1) }, W = new Wildlife(S, sun), w = fake(), cam = new THREE.PerspectiveCamera(70, 0.5); W.setQuality('low'); cam.position.set(0, 905, 0); cam.updateMatrixWorld();
  let bells = 0; for (let i = 0; i < 1500; i++) { W.update(1 / 60, w, { x: 0, z: 0 }, [], cam); for (const c of W.calls) { assert.equal(c.kind, 'bell'); assert.ok(Math.hypot(c.x, c.z) < WILD.HEAR + 40); bells++; } }
  assert.ok(W.count > 0 && W.count <= WILD.low.MAX, `${W.count}`); assert.ok(bells > 5);
  const m = W.meshes.cow, A = m.geometry.attributes, n = m.geometry.instanceCount; for (let i = 0; i < n; i++) { const x = A.at.getX(i), z = A.at.getZ(i); assert.ok(z < 4, 'in front'); assert.ok(Math.hypot(x, z) <= WILD.low.R); }
  assert.equal(S.children.filter((c) => c.visible).length, Object.values(W.meshes).filter((q) => q.visible).length + 1); assert.equal(W.shade.geometry.instanceCount, W.count * 2); assert.equal(W.shade.material !== undefined && W.U.gSun, sun);
  const s = W.shade.geometry.attributes; for (let i = 0; i < W.count * 2; i++) { assert.ok(Math.abs(s.spot.getY(i) - (900 + s.spot.getX(i) * 0.1 + s.spot.getZ(i) * 0.05)) < 0.01); assert.ok(Math.abs(s.tilt.getX(i) + 0.1) < 1e-5); }
  cam.position.set(0, 905, 0); cam.rotation.y = Math.PI; cam.updateMatrixWorld(); W.update(1 / 60, w, { x: 0, z: 0 }, [], cam); const g = W.meshes.cow.geometry; for (let i = 0; i < g.instanceCount; i++) assert.ok(g.attributes.at.getZ(i) > -4);
  W.setQuality('high'); assert.equal(S.children.length, 0, 'made anew'); W.reset(); assert.equal(W.herds.size, 0); W.setQuality('off'); W.update(1 / 60, w, { x: 0, z: 0 }); assert.equal(W.count, 0);
});

test('the shader moves them by the same numbers, and says so when a hook into three.js is gone', () => {
  for (const kind in BEASTS) {
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }, m = beastMaterial(kind, { value: 0 }); m.onBeforeCompile(sh); const V = sh.vertexShader, K = BEASTS[kind];
    for (const v of [...K.graze, ...SWING, K.shoulder * 0.7, K.shoulder * 0.6]) assert.ok(V.includes(v.toFixed(4)), `${kind} ${v}`); for (const k in PER) assert.ok(new RegExp(`attribute (vec4|float)[^;]*\\b${k}\\b`).test(V), k);
    for (const h of ['#include <beginnormal_vertex>', '#include <begin_vertex>']) assert.ok(!V.includes(h)); assert.ok(!sh.fragmentShader.includes('#include <color_fragment>') && sh.fragmentShader.includes('vTint.rgb * mix(vec3(1.0), hide, vTint.a)')); assert.equal(m.customProgramCacheKey(), `dirtline-beast1-${kind}`);
  }
  assert.ok(HORN > 0);
});
