// Riders' own shadows (src/castshade.js): where the sun's ray through a rider meets the ground, whatever the ground does.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import '../src/terrainshade.js';
import { CAST, CastShade, sunPlane, patchOf, patchMaterial, plainShape } from '../src/castshade.js';
import { castPoint } from '../src/treeshade.js';
import { LIGHTS } from '../src/scene.js';
import { buildRider } from '../src/model.js';

const sunOf = (d) => new THREE.Vector3(...d).normalize(), DAY = sunOf(LIGHTS.day.dir), GOLD = sunOf(LIGHTS.golden.dir);
const flat = () => 3, slope = (x, z) => 0.35 * x - 0.2 * z, bumps = (x, z) => 0.4 * Math.sin(x * 0.9) * Math.cos(z * 0.7);
// where the shadow of a point really falls: walk down the ray in small steps (no secant, no shortcut)
const falls = (q, s, ground) => { let t = 0; while (q.y - s.y * t > ground(q.x - s.x * t, q.z - s.z * t) && t < 80) t += 0.002; return [q.x - s.x * t, q.z - s.z * t]; };
// a stand-in for the graphics card
const gpu = () => { const log = []; let rt = null, col = new THREE.Color('#123456'), al = 0.5; return { log, autoClear: true, getRenderTarget: () => rt, setRenderTarget(t) { rt = t; }, getClearAlpha: () => al, getClearColor: (c) => c.copy(col), setClearColor(c, a = 1) { col = new THREE.Color(c); al = a; }, clear() {}, state: () => [rt, col.getHexString(), al],
  render(set, cam) { let tris = 0; set.children[0].traverseVisible((o) => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; }); log.push({ who: set.children[0], x: rt.viewport.x, y: rt.viewport.y, tris, cam: cam.matrixWorldInverse.clone(), proj: cam.projectionMatrix.clone() }); } }; };
const rider = (x, y, z, yaw = 0) => { const m = buildRider(); m.position.set(x, y, z); m.rotation.order = 'YXZ'; m.rotation.y = yaw; return m; };

test('the patch holds the whole shadow, wheels to helmet, on the flat, on slopes and bumps, and under a jump', () => {
  for (const s of [DAY, GOLD, sunOf([0.1, 1, 0.05])]) for (const g of [flat, slope, bumps]) for (const air of [0, 1.5, 4]) {
    const p = { x: 2, y: g(2, -1) + air, z: -1 }, P = patchOf(p, s, g);
    for (const h of [0.1, 0.9, 1.85]) {
      const [x, z] = falls({ x: p.x, y: p.y + h, z: p.z }, s, g), a = (x - P.x) * P.sx + (z - P.z) * P.sz, b = -(x - P.x) * P.sz + (z - P.z) * P.sx;
      assert.ok(Math.abs(b) < 0.05, 'down the middle'); if (P.half < CAST.LONG) assert.ok(Math.abs(a) < P.half - 0.25, `${h} m up, ${air} m in the air: ${a.toFixed(2)} of ${P.half.toFixed(2)}`);
    }
  }
});

test('every spot of the patch looks up the point of the rider the sun\'s ray to it passes', () => {
  const r = gpu(), scene = new THREE.Scene(), C = new CastShade(r, scene), eye = new THREE.Vector3(0, 3, 6);
  for (const s of [DAY, GOLD]) for (const g of [flat, slope, bumps]) {
    const m = rider(1, g(1, 1) + 0.6, 1, 0.8); C.cells.length = 0; C.update([{ model: m }], eye, s, 1, g);
    const A = C.attr, pic = r.log.at(-1), c = new THREE.Vector3(1, m.position.y + CAST.MID, 1), { right, up } = sunPlane(s); let n = 0;
    assert.ok(Math.abs(right.dot(up)) < 1e-9 && Math.abs(right.dot(s)) < 1e-9 && Math.abs(up.dot(s)) < 1e-9 && up.y > 0);
    for (let k = 0; k < CAST.ALONG * CAST.ACROSS; k++) {
      const p = new THREE.Vector3().fromBufferAttribute(A.position, k); assert.ok(Math.abs(p.y - g(p.x, p.z)) < 1e-4, 'on the ground');
      // up the ray, the point level with the rider's middle; the picture's camera must put it on the very same spot
      const q = p.clone().addScaledVector(s, c.clone().sub(p).dot(s)), v = q.clone().applyMatrix4(pic.cam).applyMatrix4(pic.proj);
      assert.ok(Math.abs(v.x - A.castAt.getX(k)) < 1e-3 && Math.abs(v.y - A.castAt.getY(k)) < 1e-3, `${v.x} ${A.castAt.getX(k)}`); if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1) n++;
      assert.ok(A.normal.getY(k) > 0.5 && Math.abs(Math.hypot(A.normal.getX(k), A.normal.getY(k), A.normal.getZ(k)) - 1) < 1e-4);
    }
    assert.ok(n > 25, `${n} corners in the shadow`);
    if (g === slope) for (let k = 0; k < 20; k++) assert.ok(new THREE.Vector3().fromBufferAttribute(A.normal, k).distanceTo(new THREE.Vector3(-0.35, 1, 0.2).normalize()) < 1e-3, 'tilted as the slope is');
    const [x, z] = castPoint(1, c.y, 1, s.x / s.y, s.z / s.y, g, g(1, 1)), [fx, fz] = falls(c, s, g); if (g !== bumps) assert.ok(Math.hypot(x - fx, z - fz) < 0.05);
  }
});

test('it goes with the light: strong by day, less under cloud, gone when the sun is down on the land, and never up a bank toward the sun', () => {
  const C = new CastShade(gpu(), new THREE.Scene()), eye = new THREE.Vector3(0, 3, 6), m = rider(0, 3, 0), W = () => { let k = 0; for (let i = 0; i < CAST.ALONG * CAST.ACROSS; i++) k = Math.max(k, C.attr.castAt.getW(i)); return k; };
  C.update([{ model: m }], eye, DAY, 1, flat); assert.equal(W(), 1); C.update([{ model: m }], eye, GOLD, 1, flat); assert.equal(W(), 1);
  C.update([{ model: m }], eye, DAY, 0.45, flat); assert.ok(Math.abs(W() - 0.45) < 1e-6);
  C.update([{ model: m }], eye, sunOf(LIGHTS.dusk.dir), 1, flat); assert.ok(W() < 0.05); C.update([{ model: m }], eye, DAY, 1, flat, false); assert.equal(W(), 0, 'the shadow map draws it on High');
  // the dark spot under the bike is there in every light, and gone in the air
  const U = () => { let k = 0; for (let i = 0; i < CAST.ALONG * CAST.ACROSS; i++) k = Math.max(k, C.attr.underAt.getZ(i)); return k; };
  assert.equal(U(), CAST.UNDER); m.position.y = 3 + CAST.UNDER_H; C.update([{ model: m }], eye, DAY, 1, flat); assert.equal(U(), 0); m.position.y = 3;
  const wall = (x, z) => 3 + 6 * Math.max(0, x * DAY.x + z * DAY.z); C.update([{ model: m }], eye, DAY, 1, wall);
  for (let i = 0; i < CAST.ALONG * CAST.ACROSS; i++) { const p = new THREE.Vector3().fromBufferAttribute(C.attr.position, i); if (p.sub(new THREE.Vector3(0, 3 + CAST.MID, 0)).dot(DAY) > CAST.R) assert.equal(C.attr.castAt.getW(i), 0); }
});

test('you every other frame, one friend in between, a new face at once; the scene and the graphics card are left as they were', () => {
  const r = gpu(), C = new CastShade(r, new THREE.Scene()), eye = new THREE.Vector3(0, 3, 6), all = [0, 3, 6, 9, 12].map((x) => ({ model: rider(x, 3, 0) })), far = { model: rider(80, 3, 0) }, was = r.state();
  const shapes = []; all[0].model.traverse((o) => { if (o.isMesh) shapes.push([o, o.geometry]); });
  const go = (L) => { r.log.length = 0; C.update(L, eye, DAY, 1, flat); return r.log.map((q) => all.findIndex((a) => a.model === q.who)); };
  assert.deepEqual(go([all[0], all[1], all[2], far]), [0, 1, 2], 'all three at first, nobody 80 m off');
  assert.equal(new Set(r.log.map((q) => q.x + ',' + q.y)).size, 3, 'a cell each'); assert.equal(C.mesh.geometry.drawRange.count, 3 * (CAST.ALONG - 1) * (CAST.ACROSS - 1) * 6);
  const seen = []; for (let i = 0; i < 8; i++) { const d = go([all[0], all[1], all[2]]); assert.equal(d.length, 1, 'one picture a frame'); seen.push(d[0]); }
  assert.deepEqual(seen.filter((v, i) => i % 2 === 0), [0, 0, 0, 0]); assert.deepEqual([...new Set(seen.filter((v, i) => i % 2))].sort(), [1, 2]);
  assert.deepEqual(go([all[0], all[3], all[2]]), [3], 'somebody else in the cell'); assert.deepEqual(go(all), [1, 3], 'four at most: the two whose cells changed hands'); assert.equal(C.cells.length, 4);
  for (const [o, g] of shapes) assert.equal(o.geometry, g, 'the rider you see keeps every detail'); assert.deepEqual(r.state(), was); assert.equal(r.autoClear, true); assert.equal(C.set.children.length, 0); assert.equal(all[0].model.parent, null);
  C.on = false; go(all); assert.equal(C.mesh.visible, false); assert.equal(r.log.length, 0); all[0].model.visible = false; C.on = true; go([all[0]]); assert.equal(C.mesh.visible, false, 'no rider, no shadow');
});

test('the plain shapes: a third of the triangles, the same outline, bending with the same bones', () => {
  const m = rider(0, 0, 0), near = []; let full = 0, few = 0; m.updateMatrixWorld(true);
  m.traverse((o) => {
    if (!o.isMesh) return; const g = o.geometry, q = plainShape(g), n = (h) => (h.index ? h.index.count : h.attributes.position.count) / 3; full += n(g); few += n(q); assert.equal(plainShape(g), q, 'made once');
    if (q === g) return; for (const k of ['position', 'skinIndex', 'skinWeight']) assert.equal(q.attributes[k], g.attributes[k]);
    for (const i of new Set(q.index.array)) near.push(new THREE.Vector3().fromBufferAttribute(g.attributes.position, i).applyMatrix4(o.matrixWorld));
  });
  assert.ok(few < full * 0.36 && few > 3000, `${few} of ${full}`);
  // nothing of the rider or the bike is lost: every corner of the full shapes has one of the plain ones close by
  const v = new THREE.Vector3(); let n = 0, off = 0;
  m.traverse((o) => { const g = o.isMesh && o.geometry; if (!g || plainShape(g) === g) return; for (const i of new Set(g.index.array)) { if (i % 7) continue; v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(o.matrixWorld); n++; if (!near.some((p) => p.distanceToSquared(v) < 0.07 ** 2)) off++; } });
  assert.ok(n > 500 && off / n < 0.005, `${off} of ${n}`);
});

test('the patch\'s shader fits the current three.js, and only ever darkens', () => {
  const L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }, tex = {}, m = patchMaterial(tex); m.onBeforeCompile(sh);
  assert.equal(sh.uniforms.castMap.value, tex); for (const s of ['attribute vec4 castAt, underAt', 'treeShade(cP)', 'vCast = castAt', 'gl_Position.z = cQ.z']) assert.ok(sh.vertexShader.includes(s), s);
  assert.equal(m.blendSrc, THREE.ZeroFactor); assert.equal(m.blendDst, THREE.SrcColorFactor); assert.equal(m.depthWrite, false); assert.equal(m.fog, false);
  assert.throws(() => m.onBeforeCompile({ uniforms: {}, vertexShader: '', fragmentShader: '' }), /not in the shader/);
});
