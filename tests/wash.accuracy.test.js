// Washes (src/creek.js DRY): a creek the map calls intermittent is a bed of sand until it rains. Round Sedona that is 174 of 177
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { CREEK, creekMaterial, Creeks, stations, strayAt, strip, wideAt } from '../src/creek.js';
import { waterFromTile } from '../src/water.js';
import { planBridges } from '../src/bridges.js';
import { brookAt } from '../src/ambience.js';

const flat = (x, z) => 100 - x * 0.05, line = { cls: 'stream', w: 2.2, pts: [[0, 0], [200, 0]] }, of = (...lines) => { const c = new Creeks(new THREE.Group(), new THREE.MeshLambertMaterial()); c.set(lines); return c; };
test('the map says which run only after rain', () => {
  const frame = { toLocal: (la, lo) => ({ x: lo * 1e5, z: -la * 1e5 }) }, f = (tags) => ({ type: 2, tags: { class: 'stream', ...tags }, geom: [[[100, 100], [900, 900]]] });
  const { lines } = waterFromTile({ waterway: { extent: 4096, features: [f({}), f({ intermittent: 0 }), f({ intermittent: 1 })] } }, 14, 8192, 8192, frame); assert.deepEqual(lines.map((l) => !!l.dry), [false, false, true]);
});
test('no bridge over a wash, and still one over a creek beside it', () => {
  const trail = { kind: 'mtb', width: 1.2, pts: [{ x: 50, z: -30 }, { x: 50, z: 80 }] }, creek = { ...line, pts: [[0, 50], [200, 50]] };
  const got = planBridges([trail], [{ ...line, dry: true }, creek]); assert.equal(got.length, 1); assert.ok(Math.abs(got[0].cz - 50) < 1e-6);
});
test('its strip is a creek\'s, marked; it makes no sound until the land is wet', () => {
  const P = stations(line.pts), a = { pos: [], creek: [], idx: [] }, b = { pos: [], creek: [], idx: [] }; assert.ok(strip(P, 0, P.length - 1, 2.2, flat, a) && strip(P, 0, P.length - 1, 2.2, flat, b, true)); assert.deepEqual(a.pos, b.pos);
  for (let i = 0; i < a.creek.length; i += 4) { assert.ok(a.creek[i + 2] > 0); assert.equal(b.creek[i + 2], -a.creek[i + 2]); assert.equal(b.creek[i + 1], a.creek[i + 1]); }
  const c = of({ ...line, dry: true }), w = of(line); assert.equal(c.around(100, 0, 40, flat, 0).length, 0); assert.ok(c.around(100, 0, 40, flat, 1).length > 10); assert.equal(w.around(100, 0, 40, flat, 0).length, w.around(100, 0, 40, flat, 1).length);
  assert.equal(brookAt(c.around(100, 0, 40, flat, 0), 100, 0), null); assert.ok(brookAt(c.around(100, 0, 40, flat, 1), 100, 0).loud > 0);
  c.update(100, 0, flat); const Z = c.mesh.geometry.attributes.creek; for (let i = 0; i < Z.count; i++) assert.ok(Z.getZ(i) < 0);
});
test('where one rides through it: as wide as it is drawn, all along it, and nowhere in a creek that always runs', () => {
  const c = of({ ...line, dry: true }), w = of(line); for (let x = 4; x < 196; x += 0.37) {
    const s = strayAt(x, 0), hw = 1.1 * wideAt(x, 0); assert.ok(c.washAt(x, s) > hw - 0.25, `gap at ${x}`); assert.ok(c.washAt(x, s + hw - 0.3) > 0 && c.washAt(x, s - hw + 0.3) > 0); assert.equal(Math.max(0, c.washAt(x, s + hw + 0.3)), 0); assert.equal(w.washAt(x, s), 0);
  }
  assert.equal(c.washAt(100, 60), 0); assert.equal(new Creeks(new THREE.Group(), new THREE.MeshLambertMaterial()).washAt(0, 0), 0);
  const src = readFileSync(new URL('../src/world.js', import.meta.url), 'utf8'), at = src.indexOf('poolAt(x, z, slack = 0) {'), body = src.slice(at, at + 700); assert.ok(body.indexOf('WET[0] > 0.5') < body.indexOf('creeks.washAt(x, z) > 0 && !this.onWood(x, z)) return CREEK.DRY.POOL')); assert.ok(CREEK.DRY.POOL > 0.4 && CREEK.DRY.POOL <= 1);
});
test('the shader: no water while the land is dry, all of it in the rain, and the creeks that always run are as they were', () => {
  const m = creekMaterial({ time: { value: 0 }, horizon: { value: null }, zenith: { value: null }, detail: null, sward: null }), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; m.onBeforeCompile(sh); const f = sh.fragmentShader;
  assert.ok(f.includes('float dry = vCreek.z < 0.0 ? 1.0 - smoothstep(0.1, 0.9, wetP.x) : 0.0;') && f.includes('float water = dry > 0.99 ? 0.0 :') && f.includes('abs(vCreek.z) - abs(vCreek.y)')); assert.ok(!/[^s(]\(?vCreek\.z - /.test(f), 'half its width is never read with its sign');
  // twin: the water's edge at a wetness, from the middle of a wash hw wide
  const S = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, inW = (across, hw, wet, bump) => hw - across + bump - (1 - S(0.1, 0.9, wet)) * (hw + 0.7);
  for (const bump of [-0.5, 0, 0.55]) { assert.ok(inW(0, 1.1, 0, bump) <= 0, 'dry in the middle'); assert.ok(inW(0, 1.1, 1, bump) > 0.5, 'full'); } assert.ok(inW(0, 1.1, 0.5, 0) > 0 && inW(0.9, 1.1, 0.5, 0) < 0, 'it comes up from the middle');
});
