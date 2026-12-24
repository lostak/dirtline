// Trails and roads far off (src/slender.js): a strip is never thinner on the screen than it takes to be a whole line.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { LINE_PX, SLENDER, sidesOf, slender, wider } from '../src/slender.js';
import { roadGeo, roadMesh, roadMaterial } from '../src/roads.js';
import { trailMaterial } from '../src/world.js';

const H = 1477, cam = new THREE.PerspectiveCamera(70, 0.46, 0.1, 5000); cam.position.set(0, 60, 0); cam.lookAt(0, 0, -400); cam.updateMatrixWorld();
const px = 2 / (cam.projectionMatrix.elements[5] * H), screen = (p) => { const v = new THREE.Vector3(...p).project(cam); return [v.x * 0.5 * H * cam.aspect, v.y * 0.5 * H]; };
// how thick the strip is on the screen, square to the way it runs there, with its sides `out` further off
const thick = (mid, a, out) => { const t = [a[2], 0, -a[0]], p = screen(mid), q = screen(mid.map((c, i) => c + t[i] * 0.01)), l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l], s = [1, -1].map((e) => screen(mid.map((c, i) => c + (a[i] + out[i]) * e))); return Math.abs((s[0][0] - s[1][0]) * n[0] + (s[0][1] - s[1][1]) * n[1]); };

test('far off a strip is as many pixels thick as it takes, near by exactly as wide as it is', () => {
  let grown = 0;
  for (const z of [-20, -60, -150, -300, -600, -900]) for (const x of [-60, 0, 90]) for (const turn of [0, 0.5, 1.2, 1.57, 2.4]) for (const slope of [0, 0.3]) {
    const a = [Math.cos(turn) * 1.1, Math.cos(turn) * slope * 1.1, Math.sin(turn) * 1.1], mid = [x, z * 0.02, z], eye = mid.map((c, i) => c - cam.position.getComponent(i)), w = wider(eye, a, px, SLENDER.TRAIL), was = thick(mid, a, [0, 0, 0]), is = thick(mid, a, w.out);
    assert.ok(w.k >= 1 && w.k <= SLENDER.MAX && w.faint > 0 && w.faint <= 1); if (was > SLENDER.TRAIL * 1.6) { assert.equal(w.k, 1, 'left alone'); assert.ok(Math.hypot(...w.out) < 1e-9 && w.faint === 1); }
    // never further out than half its least thickness: a bend does not smear
    assert.ok(Math.hypot(...w.out) <= SLENDER.TRAIL / 2 * px * Math.hypot(...eye) + 1e-9);
    // (towards the edge of the picture a pixel covers less, so there it comes out a little thicker)
    if (w.k > 1) { grown++; assert.ok(is > SLENDER.TRAIL * 0.93 && is < SLENDER.TRAIL * 1.6, `${z} ${x} ${turn}: ${was.toFixed(2)} -> ${is.toFixed(2)}`); }
  }
  assert.ok(grown > 40, `${grown}`);
});

test('every vertex knows its side: the shoulders how far they are from the middle and how the ground falls there, the middle one the same', () => {
  const pos = []; for (let i = 0; i < 4; i++) for (const w of [-1.2, 0, 1.2]) pos.push(w, 5 + (w > 0 ? w * 0.5 : w * 0.1), i * 3);
  const s = sidesOf(pos, [1, 0, 1]); assert.equal(s.length, 4 * 3 * 4);
  for (let i = 0; i < 12; i++) { const v = s.subarray(i * 4, i * 4 + 4), q = i % 3; assert.equal(v[3], q === 1 ? 0 : 1); assert.ok(Math.abs(v[0] - (q === 0 ? -1.2 : 1.2)) < 1e-6 && Math.abs(v[1] - (q === 0 ? -0.12 : 0.6)) < 1e-6 && v[2] === 0); }
  const g = roadGeo(), r = { id: 1, w: 5, pts: [[0, 0], [60, 0], [120, 40]], paved: true, lined: false, bridge: 0, age: 0.4, rank: 0 }; assert.ok(roadMesh(r, (x, z) => x * 0.1 + z * 0.2, g)); assert.equal(g.side.length / 4, g.pos.length / 3);
  let n = 0; for (let i = 0; i + 1 < g.pos.length / 3; i++) if ((g.side[i * 4] || g.side[i * 4 + 2]) && g.rd[i * 4] > 0) { n++; const p = (j) => g.pos.slice(j * 3, j * 3 + 3), a = p(i), b = p(i + 1); for (let k = 0; k < 3; k++) { assert.ok(Math.abs(g.side[i * 4 + k] - (a[k] - b[k]) / 2) < 1e-6); assert.ok(Math.abs(g.side[(i + 1) * 4 + k] + g.side[i * 4 + k]) < 1e-9); } }
  assert.ok(n > 3);
});

test('both shaders do it, with the height of the picture, and fade as much as they widen', () => {
  for (const [m, least] of [[trailMaterial(), SLENDER.TRAIL], [roadMaterial(), SLENDER.ROAD]]) {
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; m.onBeforeCompile(sh); assert.equal(sh.uniforms.linePx, LINE_PX);
    const V = sh.vertexShader; assert.ok(V.includes(`d * ${least.toFixed(2)} / (projectionMatrix[1][1] * linePx)`) && V.indexOf('vFaint = 1.0;') > V.indexOf('#include <project_vertex>')); const F = sh.fragmentShader, at = F.indexOf('diffuseColor.a *= vFaint;'); assert.ok(at > 0 && at < F.indexOf('#include <opaque_fragment>') && F.split('vFaint;').length === 3);
  }
  assert.throws(() => slender({ uniforms: {}, vertexShader: '', fragmentShader: '' }, 1), /slender/);
});

test('a road thinner than a pixel is all road: no pixel of it is left to the see-through verge', () => {
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <opaque_fragment>' }; roadMaterial().onBeforeCompile(sh);
  const m = sh.fragmentShader.match(/float thin = (smoothstep\([^,]+,[^,]+, fw\)), a = (mix\(.*, thin\));/); assert.ok(m);
  const f = new Function('lat', 'hw', 'fw', `const { abs, min } = Math, mix = (a, b, t) => a + (b - a) * t, smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, thin = ${m[1]}; return ${m[2]};`);
  for (const hw of [1.5, 2.5, 4.5]) for (const lat of [-hw - 0.5, -hw * 0.7, 0, hw * 0.4, hw + 0.5]) { assert.equal(f(lat, hw, hw * 0.2), Math.abs(lat)); assert.ok(f(lat, hw, hw * 0.9) <= hw * 0.5); }
});
