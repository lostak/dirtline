// Cinder Cone's volcanic ground (src/ash.js) and the lake of lava in its crater: what counts as ash, where it lies, that nothing grows on it, that the lava is
// where the land has its hole, that the trails and vents keep out of it, and that riding in puts you back on its shore.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/terrainshade.js';
import '../src/scene.js';
import { ASH, LAVA, lavaLight, lavaHeard, ashShare, barren, inLava, ashore, lavaShine, ASH_ON, ASH_OFF, ASH_MAP, LAVA_LIGHT } from '../src/ash.js';
import { FUN, findFun, funArea, funHeight, funVents, paintFun } from '../src/funmaps.js';
import { makeFrame, tileAt } from '../src/geo.js';
import { srgbToLinear } from '../src/phototrue.js';
import { newBike, placeBike, step } from '../src/bike.js';
import { groundMaterial } from '../src/world.js';
import { EveningLight } from '../src/lightfield.js';
import { SOIL } from '../src/soil.js';
import * as THREE from '../vendor/three.module.min.js';
import { funWorld, ride } from './funrider.js';

const M = findFun('fun-cinder'), L = M.lava, lin = (c) => c.map((v) => srgbToLinear(v / 255));

test('ash is what is neither green nor a beach', () => {
  for (const c of [[47, 45, 47], [88, 51, 42], [31, 30, 33], [132, 118, 70]]) assert.ok(ashShare(lin(c)) > 0.9, `${c}: ${ashShare(lin(c))}`);
  for (const c of [[104, 124, 66], [42, 62, 32], [212, 197, 158]]) assert.ok(ashShare(lin(c)) < 0.05, `${c}: ${ashShare(lin(c))}`);
  let n = 0; for (let i = 0; i < 1000; i++) if (!barren(1, i / 1000)) n++; assert.ok(Math.abs(n / 1000 - ASH.LEFT) < 0.005, 'a plant here and there'); assert.ok(!barren(0.2, 0.9));
});

test('the cone is ash from the crater down, and green at its foot', () => {
  const f = makeFrame(M.lat, M.lon), N = 512, high = [0, 0], low = [0, 0];
  for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const c = tileAt(f, 14, 0, 0), tx = c.tx + dx, ty = c.ty + dz, px = new Uint8ClampedArray(N * N * 4); paintFun(px, N, [14, tx, ty]);
    for (let j = 5; j < N; j += 16) for (let i = 5; i < N; i += 16) {
      const n = 2 ** 14, lon = (tx + (i + 0.5) / N) / n * 360 - 180, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (ty + (j + 0.5) / N) / n))) * 180 / Math.PI, p = f.toLocal(lat, lon), h = funHeight(M, p.x, p.z), k = (j * N + i) * 4, s = ashShare(lin([px[k], px[k + 1], px[k + 2]]));
      if (h > 90) { high[0] += s; high[1]++; } else if (h > 9 && h < 16) { low[0] += s; low[1]++; }
    }
  }
  assert.ok(high[1] > 500 && high[0] / high[1] > 0.97, `above 90 m ${(high[0] / high[1] * 100).toFixed(1)}% ash`); assert.ok(low[1] > 50 && low[0] / low[1] < 0.4, `at the foot ${(low[0] / low[1] * 100).toFixed(1)}%`);
  for (const m of FUN) if (m !== M) assert.ok(!m.ash && !m.lava, `${m.id} is no volcano`);
  assert.ok(M.soil[0] > M.soil[1] && M.soil[1] > M.soil[2]); const lum = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; assert.ok(lum(M.soil) < lum(SOIL.REF), 'its dirt is darker than a brown one');
});

test('the lava fills the hole in the crater: land all round it, and the trail down to it stops short', () => {
  for (let a = 0; a < 6.28; a += 0.1) {
    const at = (r) => funHeight(M, L.x + Math.cos(a) * r, L.z + Math.sin(a) * r);
    for (let r = 0; r < L.r * 0.9; r += 2) assert.ok(at(r) < L.y - LAVA.LOW, `at ${r} m the ground is ${at(r)}`); for (const r of [L.r * LAVA.OVER, L.r * 1.6, 90, 150]) assert.ok(at(r) > L.y, `its shore at ${r} m: ${at(r)}`);
    let wet = 0; for (let r = 0; r < 200; r += 0.25) if (at(r) < L.y) { assert.ok(wet >= 0); wet = r; } assert.ok(wet > L.r * 0.9 && wet < L.r * LAVA.OVER, `it reaches ${wet} m`);
  }
  const f = makeFrame(M.lat, M.lon), lines = funArea(M).elements.flatMap((e) => e.geometry.map((g) => f.toLocal(g.lat, g.lon))); for (const p of lines) assert.ok(funHeight(M, p.x, p.z) > L.y + 8 || Math.hypot(p.x - L.x, p.z - L.z) > 200, 'no trail or lift goes near');
  const w = funWorld(M), bowl = w.trails.find((t) => t.name === "Devil's Bowl"), R = ride(w, bowl); w.lava = L; assert.ok(bowl.pts.every((p) => Math.hypot(p.x - L.x, p.z - L.z) < 165), 'one trail stays in the crater'); assert.ok(R.done && R.crashes.length === 0 && R.air.length >= 5, `ridden to its end, ${R.air.length} jumps, ${R.crashes.length} crashes`);
  const V = funVents(M); assert.equal(V.length, 26); assert.equal(new Set(V.map((v) => v.id)).size, 26); for (const v of V) { assert.ok(Math.hypot(v.x - L.x, v.z - L.z) > L.r * LAVA.OVER); assert.ok(funHeight(M, v.x, v.z) > 20); } assert.deepEqual(funVents(findFun('fun-airtime')), []);
});

test('ride into the lava and you are back on its shore, looking away from it', () => {
  const w = funWorld(M), b = newBike(0, 0, 0, 0); w.lava = L; placeBike(w, b, 12, 85, 0);
  let fell = 0, back = 0; for (let i = 0; i < 60 * 25 && !back; i++) for (const e of step(w, b, { pedal: 1, steer: 0, brake: 0 }, 1 / 60)) { if (e.type === 'crash') { fell++; assert.equal(e.why, 'The lava got you'); } if (e.type === 'respawn') back = i; }
  assert.equal(fell, 1); assert.ok(back > 0); const d = Math.hypot(b.p.x - L.x, b.p.z - L.z), out = (-Math.sin(b.yaw) * (b.p.x - L.x) - Math.cos(b.yaw) * (b.p.z - L.z)) / d;
  assert.ok(b.p.y > L.y + 0.3 && d > L.r && d < L.r * 2, `${d} m from its middle, ${b.p.y - L.y} m over it`); assert.ok(out > 0.99, `faces away: ${out}`);
  for (let i = 0; i < 60 * 4; i++) for (const e of step(w, b, { pedal: 0, steer: 0, brake: 1 }, 1 / 60)) assert.notEqual(e.type, 'crash', 'and does not roll back in');
  assert.ok(!inLava(null, 0, 0, 0)); assert.ok(!inLava(L, L.x, L.y + 2, L.z), 'flying over it is fine'); assert.ok(inLava(L, L.x + 5, L.y - 1, L.z));
  for (const [x, z] of [[0, 0], [20, 0], [0, -31], [-15, 15]]) { const s = ashore(L, x, z, (a, c) => funHeight(M, a, c)); assert.ok(funHeight(M, s.x, s.z) > L.y + 0.3 && Number.isFinite(s.yaw)); }
});

test('the ground shader: ash before the forest floor, over the other covers; the lava lights it, more by night', () => {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; groundMaterial(null, true).onBeforeCompile(sh); const F = sh.fragmentShader, at = (s) => { const i = F.indexOf(s.trim().slice(0, 60)); assert.ok(i > 0, s.slice(0, 60)); return i; };
  assert.ok(sh.uniforms.ashK && sh.uniforms.lavaP); assert.ok(at(ASH_ON) < at(ASH_OFF) && at(ASH_OFF) < at('float cfade') && at('float cfade') < at(ASH_MAP) && at(ASH_MAP) < at(LAVA_LIGHT)); assert.ok(F.indexOf('vec3 totalEmissiveRadiance') < at(LAVA_LIGHT));
  assert.ok(lavaShine(1) > lavaShine(0.5) && lavaShine(0.5) > lavaShine(0) && lavaShine(0) > 0 && lavaShine(1) < 1);
});

test('after dark it lights the riders and rocks round it, and you hear it from its side; neither reaches over the rim', () => {
  const at = (d) => lavaLight(L, L.x + L.r + d, L.z); assert.ok(at(0)[1] > at(20)[1] && at(20)[1] > at(50)[1] && at(0)[1] <= 0.5 && at(0)[1] > at(0)[0]); assert.equal(at(LAVA.FAR + 1), null); assert.deepEqual(lavaLight(L, L.x, L.z), at(0));
  const F = new EveningLight(null), W = { lava: L, buildings: { list: [], built: 0 }, ground: (x, z) => funHeight(M, x, z) }; for (let i = 0; i < 4000 && !(F.field && F.up >= 1); i++) F.update(W, L.x + 60, L.z, 1, i * 16);
  const g = (x) => funHeight(M, x, L.z), lit = F.at(L.x + 52, g(L.x + 52) + 1, L.z, 0); assert.ok(lit > 0.05, `beside it ${lit}`); assert.ok(F.at(L.x + 110, g(L.x + 110) + 1, L.z, 0) < 0.01); assert.ok(F.at(L.x + 52, g(L.x + 52) + 9, L.z, 0) < 0.01, 'high in the air it is out of it');
  F.update(W, L.x + 60, L.z, 0, 1e6); assert.equal(F.at(L.x + 52, g(L.x + 52) + 1, L.z, 0), 0, 'off by day');
  const near = lavaHeard(L, L.x + L.r + 5, L.y + 3, L.z, 1, 0), far = lavaHeard(L, L.x + 130, L.y + 50, L.z, 1, 0); assert.ok(near.loud > 0.8 && far.loud < near.loud * 0.6); assert.ok(near.pan < -0.4, 'on its own side'); assert.ok(lavaHeard(L, L.x + L.r + 5, L.y, L.z, -1, 0).pan > 0.4); assert.equal(lavaHeard(L, L.x + 400, L.y, L.z, 1, 0), null); assert.equal(lavaHeard(null, 0, 0, 0, 1, 0), null);
});
