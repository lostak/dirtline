// Fallen logs (src/deadwood.js): their shape, how they lie, what grows on them where, and their shadows (src/groundshade.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import '../src/terrainshade.js';
import { LOG, logGeometry, runAt, bed, ageAt, logMaterial, logLook, sheetOf } from '../src/deadwood.js';
import { BARKS } from '../src/bark-paint.js';
import { barkOf, KINDS, BARK_U } from '../src/foliage.js';
import { mossAt, MOSS } from '../src/kin.js';
import { GSHADE, GroundShade, logTilt } from '../src/groundshade.js';
import { LIGHTS } from '../src/scene.js';

test('a log is closed, faces outward everywhere, thick at the sawn end, thin at the broken one, and light enough for a phone', () => {
  const g = logGeometry(), P = g.attributes.position, L = g.attributes.aLog, I = g.index, N = g.attributes.normal; assert.ok(I.count / 3 <= 170, `${I.count / 3} triangles`);
  const v = (i) => new THREE.Vector3().fromBufferAttribute(P, i), key = (i) => [P.getX(i), P.getY(i), P.getZ(i)].map((q) => Math.round(q * 1e4) + 0).join(), edges = new Map();
  let vol = 0;
  for (let t = 0; t < I.count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => I.getX(t + k)), n = v(b).sub(v(a)).cross(v(c).sub(v(a))), m = new THREE.Vector3(); for (const i of [a, b, c]) m.add(new THREE.Vector3().fromBufferAttribute(N, i));
    assert.ok(n.length() > 1e-7 && n.dot(m) > 0, `triangle ${t / 3} faces in`); vol += v(a).dot(v(b).cross(v(c))) / 6;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = [key(p), key(q)].sort().join('|'); edges.set(k, (edges.get(k) || 0) + 1); }
  }
  assert.ok(vol > 0); const open = [...edges.values()].filter((n) => n === 1).length; assert.equal(open, LOG.STUBS.length * 3, 'no gap but the stubs\' feet, which are inside it');
  // thickness along it, from its corners; and every part of it within the length it was given, bar the splinters
  const r = LOG.RUN.map(([x, want, side, up], i) => { let s = 0; for (let k = 0; k < LOG.SIDES; k++) { const o = i * (LOG.SIDES + 1) + k; s += Math.hypot(P.getY(o) - up, P.getZ(o) - side) / LOG.SIDES; } assert.ok(Math.abs(s - want) < LOG.LUMP, `${x}: ${s}`); return s; });
  for (let i = 1; i < r.length; i++) assert.ok(r[i] < r[i - 1]); for (let i = 0; i < P.count; i++) assert.ok(P.getX(i) >= -0.5 && P.getX(i) <= 0.5 + LOG.SPLINTER[1]);
  assert.deepEqual([...new Set(Array.from({ length: L.count }, (_, i) => L.getY(i)))].sort(), [0, 1, 2]);
  // the seam of its bark lies underneath
  for (let i = 0; i < LOG.SIDES + 1; i += LOG.SIDES) assert.ok(P.getY(i) < -0.9 && Math.abs(P.getZ(i) - LOG.RUN[0][2]) < 1e-6);
});

test('its stubs grow out of it: they start inside, stand out as far as they should and none points into the ground', () => {
  const g = logGeometry(), P = g.attributes.position, n0 = P.count - LOG.STUBS.length * 9;
  LOG.STUBS.forEach(([x, a, out], s) => {
    const [r, side, up] = runAt(x), far = [0, 3].map((o) => { let y = 0, z = 0; for (let k = 0; k < 3; k++) { y += P.getY(n0 + s * 9 + o + k) / 3; z += P.getZ(n0 + s * 9 + o + k) / 3; } return Math.hypot(y - up, z - side); });
    assert.ok(far[0] < r * 0.9, 'from inside'); assert.ok(Math.abs(far[1] - r - out) < 0.02); assert.ok(Math.cos(a) > 0.2 && out <= 1.6);
  });
});

test('it lies on the line that fits the ground best: on a slope exactly, over a hollow or a hump half in and half out', () => {
  for (const [a, b, L] of [[12, 0.3, 8], [-3, -0.7, 4]]) { const [y, k] = bed((t) => a + b * t * L / 2, L); assert.ok(Math.abs(y - a) < 1e-9 && Math.abs(k - b) < 1e-9); }
  for (const h of [0.6, -0.6]) { const at = (t) => h * t * t, [y, k] = bed(at, 6); assert.ok(Math.abs(k) < 1e-9); let up = 0, down = 0; for (let t = -1; t <= 1; t += 0.05) { up = Math.max(up, at(t) - y); down = Math.max(down, y - at(t)); } assert.ok(up < 0.4 && down < 0.4, `${up} ${down}: from its two ends alone one side is out by 0.6`); }
});

test('the shader says how old each log is as ageAt does, young and old in equal shares', () => {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }, m = logMaterial(); m.onBeforeCompile(sh);
  const [, a, b, c, d] = sh.vertexShader.match(/age = fract\(fract\(instanceMatrix\[3\]\.x \* ([\d.]+)\) \* ([\d.]+) \+ fract\(instanceMatrix\[3\]\.z \* ([\d.]+)\) \* ([\d.]+)\)/).map(Number), fr = (v) => v - Math.floor(v), bins = [0, 0, 0, 0];
  for (let i = 0; i < 4000; i++) { const x = (i * 37.7) % 991 - 400, z = (i * 91.3) % 877 - 500, g = ageAt(x, z); assert.ok(Math.abs(g - fr(fr(x * a) * b + fr(z * c) * d)) < 1e-9); bins[Math.floor(g * 4)]++; }
  for (const n of bins) assert.ok(n > 800 && n < 1200, `${bins}`);
  for (const s of ['#include <begin_vertex>', '#include <color_fragment>']) assert.ok((sh.vertexShader + sh.fragmentShader).includes(s)); assert.ok(sh.fragmentShader.includes('mossK') && sh.uniforms.mossK && sh.uniforms.wetP, 'wet and snowed on as all wood is');
  assert.ok(!/sin\([^)]*\) \* 43758/.test(sh.fragmentShader)); assert.ok(LOG.BARE[0] > LOG.BARE[1], 'the old ones have lost more bark');
});

test('moss by place: rain forest full of it, the dry mountains next to none', () => {
  const at = Object.fromEntries(['derby', 'rotorua', 'squamish', 'whistler', 'fortwilliam', 'pisgah', 'leogang', 'finale', 'northstar', 'mammoth', 'angelfire', 'crestedbutte', 'bend'].flatMap((s) => { try { const j = JSON.parse(readFileSync(new URL(`../data/trails/${s}.json`, import.meta.url))); return [[s, mossAt(j.lat, j.lon)]]; } catch { return []; } }));
  assert.ok(Object.keys(at).length >= 10, `${Object.keys(at)}`);
  for (const s of ['derby', 'rotorua', 'squamish', 'whistler', 'fortwilliam']) assert.ok(at[s] >= 0.95, s); for (const s of ['northstar', 'mammoth', 'angelfire', 'bend']) assert.ok(at[s] < 0.2, `${s} ${at[s]}`);
  assert.equal(at.pisgah, MOSS.REST); assert.equal(at.leogang, MOSS.REST); assert.ok(at.finale > 0.2 && at.finale < at.pisgah);
});

test('every log and boulder in the woods throws a shadow: a log\'s as long as it is, the way it lies', () => {
  const flat = () => 0, none = { chunks: new Map() }, lying = [{ x: 3, y: 0, z: 4, r: 0.2, h: 0.3, fx: 0.1, fz: -0.2, long: 7.3, yaw: 1.1 }, { x: -9, y: 0, z: 2, r: 0.8, h: 0.5, fx: 0, fz: 0 }, { x: 500, y: 0, z: 0, r: 0.2, h: 0.3, fx: 0, fz: 0, long: 5, yaw: 0 }];
  const G = new GroundShade(new THREE.Scene()); G.setQuality('low'); const sun = new THREE.Vector3(...LIGHTS.day.dir).normalize(); G.update(0, 0, sun, 1, flat, null, none, none, null, { lying, turn: 1 });
  const g = G.mesh.geometry, T = g.attributes.tilt; assert.equal(g.instanceCount, 2, 'the far one is left out'); assert.equal(T.getW(1), 0, 'a boulder: a stone\'s');
  const code = -T.getW(0) - 1; assert.ok(Math.abs(Math.floor(code) * 0.05 * 2 - 7.3) < 0.11); assert.ok(Math.abs((code % 1) * Math.PI - 1.1) < 1e-3);
  for (const yaw of [0, 0.4, 2, 3.13, Math.PI]) for (const long of [3, 6.62, 10]) { const c = Math.fround(-logTilt(long, yaw) - 1); assert.ok(Math.abs(Math.floor(c) / 10 - long) < 0.051 && Math.abs((c % 1) * Math.PI - yaw) < 0.005, `${long} ${yaw}`); }
  // moved on: gathered again when the forest was planted anew
  G.update(0, 0, sun, 1, flat, null, none, none, null, { lying: lying.slice(0, 1), turn: 2 }); assert.equal(g.instanceCount, 1);
  const vs = { vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader, uniforms: {} }; G.mesh.material.onBeforeCompile(vs);
  assert.ok(vs.vertexShader.includes('floor(code) * 0.05') && vs.vertexShader.includes('tilt.w < 0.0') && vs.fragmentShader.includes('abs(vSpot.y) + vSpot.w')); assert.ok(GSHADE.low.R >= 55);
});

test('a log wears the bark of the tree it was, and says which in front of its red, where the shader takes it off again', () => {
  const want = { spruce: BARKS.SCALES, pine: BARKS.PLATES, maple: BARKS.FURROWS, aspen: BARKS.WHITE, gum: BARKS.GUM, birch: BARKS.FURROWS };
  for (const [sort, sheet] of Object.entries(want)) { assert.equal(sheetOf(barkOf(sort).id), sheet, sort); for (const t of [0, 0.5, 1]) {
    const c = new Float32Array(3); logLook(sort, t, c, 0); assert.equal(Math.floor(c[0] / 2), sheet, `${sort} at ${t}`);
    const own = [c[0] - 2 * sheet, c[1], c[2]], foot = barkOf(sort).foot; own.forEach((v, k) => assert.ok(v > 0 && v < 1.9 && Math.abs(v / foot[k] - (0.72 + 0.4 * t)) < 0.01, `${sort}: ${own}`)); } }
  assert.ok(Object.keys(KINDS).every((k) => sheetOf(barkOf(k).id) < BARKS.N));
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; logMaterial().onBeforeCompile(sh);
  assert.ok(sh.vertexShader.includes('sheet = floor(instanceColor.r * 0.5); vColor.r -= sheet * 2.0;')); assert.ok(sh.vertexShader.indexOf('#include <color_vertex>') < sh.vertexShader.indexOf('sheet = floor('), 'after the colour is there');
  assert.equal(sh.uniforms.barkMap, BARK_U); assert.equal(sh.fragmentShader.split('texture(barkMap').length, 4, 'the bark, the wood under it, the moss');
  assert.ok(sh.fragmentShader.indexOf('#include <normal_fragment_begin>') < sh.fragmentShader.indexOf('logLean.x * cross(normal, run)'));
});
