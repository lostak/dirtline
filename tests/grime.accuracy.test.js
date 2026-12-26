// Dirt on the rider and the bike (src/grime.js): how fast it builds up, dry and wet, where it lands, and whose it is.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { GRIME, newGrime, getDirty, fallDirty, landsAt, wearGrime } from '../src/grime.js';
import { buildRider, poseRider } from '../src/model.js';
import { bikeParts, PAINT, TYRE } from '../src/bikeparts.js';

const ride = (m, step, o, wet, from = [0, 0]) => { const v = newGrime(...from).value; for (let k = 0; k < m / step; k++) getDirty(v, step, o, wet); return v; };
const near = (a, b, e, t) => assert.ok(Math.abs(a - b) < e, `${t}: ${a} for ${b}`), two = 1 - Math.exp(-1);
test('dust builds up with the metres ridden, whatever the frame rate', () => {
  for (const step of [0.2, 2, 30]) near(ride(GRIME.DUST_M, step, {}, 0)[0], two, 0.005, `in steps of ${step} m`);
  assert.equal(ride(3000, 3, {}, 0)[1], 0, 'no mud on a dry trail'); assert.ok(ride(60000, 10, {}, 0)[0] <= 1);
  assert.equal(ride(3000, 3, { grounded: false }, 0)[0], 0, 'none in the air'); const d = (o) => ride(600, 2, o, 0)[0];
  near(d({ paved: true }) / d({}), 0.12, 0.04, 'tarmac'); assert.ok(d({ loam: 1 }) < d({}) * 0.62 && d({ onTrail: false }) < d({}) * 0.75);
});
test('rain makes mud of it, and so does a puddle on a dry day', () => {
  const wet = ride(GRIME.MUD_M, 3, {}, 1); near(wet[1], two, 0.005, 'mud'); assert.equal(wet[0], 0, 'and no dust');
  near(ride(GRIME.WASH, 2, {}, 1, [0.8, 0])[0], 0.8 * Math.exp(-1), 0.005, 'the dust runs off');
  const dry = ride(12, 0.5, { pool: 1 }, 0), rain = ride(12, 0.5, {}, 1); assert.ok(dry[1] > rain[1] * 5 && dry[1] < 0.35 && dry[0] === 0, `${dry} ${rain}`);
  const half = ride(300, 3, {}, 0.5); assert.ok(half[0] > 0.02 && half[1] > 0.2 && half[1] < wet[1]);
  near(fallDirty(newGrime(0.5, 0).value, 0)[0], 0.5 + 0.5 * GRIME.CRASH, 1e-6, 'a fall on dry ground'); near(fallDirty(newGrime(0, 0).value, 1)[1], GRIME.CRASH, 1e-6, 'in the wet');
});
test('it lands low down most, a little of it higher up', () => {
  assert.equal(landsAt(0.1), 1); near(landsAt(1.6), GRIME.LEAST, 1e-9, 'the helmet'); for (let h = 0; h < 2; h += 0.05) assert.ok(landsAt(h) >= landsAt(h + 0.05)); assert.ok(landsAt(0.36) > 0.9, 'the hubs'); assert.ok(landsAt(0.9) < 0.6 && landsAt(0.9) > 0.3, 'the saddle');
});
const mats = (g) => { const s = new Set(); g.traverse((o) => o.isMesh && s.add(o.material)); return [...s]; };
const built = (m) => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; m.onBeforeCompile(sh, null); return sh; };
test('every rider wears their own, on the clothes and on the bike; a ghost and the goggles stay clean', () => {
  const mine = newGrime(0.3, 0.1), a = buildRider({ grime: mine }), b = buildRider(), g = buildRider({ ghost: true }); assert.equal(a.userData.grime, mine); assert.notEqual(a.userData.grime.value, b.userData.grime.value);
  const worn = mats(a).filter((m) => m.customProgramCacheKey().includes('-grime')); assert.ok(worn.length === 5, `${worn.length} materials`); assert.equal(mats(g).filter((m) => m.customProgramCacheKey().includes('-grime')).length, 0);
  for (const m of worn) {
    const sh = built(m); assert.equal(sh.uniforms.uGrime, mine); assert.equal(sh.fragmentShader.split('uGrime.x + uGrime.y > 0.01').length, 2, 'once'); assert.equal(sh.vertexShader.split('vGrime = vec4').length, 2);
    assert.ok(sh.fragmentShader.indexOf('uGrime.x + uGrime.y') < sh.fragmentShader.indexOf('#include <lights_physical_fragment>') && sh.fragmentShader.indexOf('uGrime.x + uGrime.y') > sh.fragmentShader.indexOf('#include <metalnessmap_fragment>'), 'over the paint, before the light');
  }
  // the clothes keep their folds, and the jersey alone has the stripe up the back; different shaders, different names
  const jersey = worn.filter((m) => built(m).fragmentShader.includes('abs(vGrime.x)')); assert.equal(jersey.length, 1); assert.ok(built(jersey[0]).fragmentShader.includes('vCloth')); const names = new Map(); for (const m of worn) { const k = m.customProgramCacheKey(), t = built(m).fragmentShader; assert.ok(!names.has(k) || names.get(k) === t, k); names.set(k, t); }
  a.position.y = 812.5; poseRider(a, {}); assert.equal(mine.value[2], 812.5, 'heights are from the ground under the rider');
  const plain = wearGrime(new THREE.MeshStandardMaterial(), newGrime()); assert.notEqual(plain.customProgramCacheKey(), new THREE.MeshStandardMaterial().customProgramCacheKey());
});
test('the tyres take the trail\'s colour first: packed between the knobs, worn off their tops, less down the sides, and only on the tyres', () => {
  const { parts } = bikeParts().wheels[0], P = parts.attributes.position, T = parts.attributes.tread, C = parts.attributes.color, rubber = new THREE.Color(PAINT.tyre); assert.equal(T.count, P.count); let crown = 0, tops = 0, sides = 0;
  for (let i = 0; i < P.count; i++) {
    const out = Math.hypot(P.getY(i), P.getZ(i)) - TYRE.R, x = P.getX(i), lift = Math.hypot(out, x) - TYRE.r, tyre = Math.abs(C.getX(i) - rubber.r) < 1e-6 && Math.abs(C.getZ(i) - rubber.b) < 1e-6; if (!tyre) { assert.equal(T.getX(i), 0); continue; } assert.ok(T.getX(i) > 0);
    if (lift > 0.006) { tops++; assert.ok(T.getX(i) < 0.5); } else if (out > 0.03) { crown++; assert.equal(T.getX(i), 1); } else if (out < -0.01) { sides++; assert.ok(T.getX(i) < 0.5); }
  } assert.ok(crown > 100 && tops > 300 && sides > 100, `${crown} ${tops} ${sides}`);
  const g = newGrime(), a = buildRider({ grime: g }), m = mats(a).filter((q) => q.customProgramCacheKey().endsWith('-grime4t')); assert.equal(m.length, 1); const sh = built(m[0]); assert.ok(sh.vertexShader.includes('vTread = tread;') && sh.fragmentShader.includes('if (vTread > 0.0)')); a.traverse((o) => { if (o.isMesh && o.material === m[0]) assert.ok(o.geometry.attributes.tread, 'every piece it is on has it'); });
  const v = ride(40, 0.5, {}, 0); assert.ok((v[0] + v[1]) * GRIME.TREAD[0] > 0.95, 'after 40 m'); assert.ok(landsAt(0.3) * v[0] < 0.05, 'when the frame has hardly any');
});
