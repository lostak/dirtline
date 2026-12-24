// Breath in the cold (src/breath.js) and warm legs (src/winter.js): the rhythm, where it comes out, and only where snow lies.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { BREATH, STEAM, breathEvery, breathe, steam } from '../src/breath.js';
import { Dust } from '../src/fx.js';
import { tightsOver } from '../src/winter.js';
import { folkMaterial } from '../src/crowd.js';
import { wearTights } from '../src/body.js';
import { buildRider } from '../src/model.js';

test('one breath every few seconds, faster when you ride hard, the same whatever the frame rate', () => {
  assert.equal(breathEvery(0), BREATH.REST); assert.equal(breathEvery(30), BREATH.HARD); assert.ok(breathEvery(5) < BREATH.REST && breathEvery(5) > BREATH.HARD);
  for (const speed of [0, 6, 14]) for (const fps of [20, 60, 120]) { const u = {}; let n = 0; const secs = breathEvery(speed) * 10; for (let k = 0; k < secs * fps; k++) n += breathe(u, speed, 1 / fps); assert.ok(Math.abs(n - 10 * BREATH.PUFFS) <= 1, `${n} puffs at ${fps} a second`); }
  // all of it in the first part of the breath, then nothing while they breathe in
  const u = {}, at = []; for (let k = 0; k < 340; k++) if (breathe(u, 0, 0.01)) at.push(k / 340); assert.ok(Math.max(...at) <= BREATH.OUT + 0.01 && at.length === BREATH.PUFFS);
});
test('it comes out before the chin, goes along with the rider, and only where snow lies', () => {
  const air = new Dust(new THREE.Scene(), 40); air.setKind(STEAM); const head = { x: 10, y: 101.6, z: -5 }; let asked = 0; const at = () => { asked++; return head; };
  for (let k = 0; k < 300; k++) steam(air, {}, at, 0, 5, 1 / 60, 0); assert.equal(asked, 0); const u = {}; let n = 0; while (!n) n = steam(air, u, at, 0, 5, 1 / 60, 1);
  assert.ok(asked === 1 && air.alive > 0); assert.ok(Math.abs(air.pos[0] - 10) < 0.05 && Math.abs(air.pos[2] - (-5 - BREATH.CHIN[1])) < 0.05 && Math.abs(air.pos[1] - (101.6 + BREATH.CHIN[0])) < 0.02, [...air.pos.slice(0, 3)].join());
  assert.ok(air.vel[2] < -2 && air.vel[2] > -5, 'forwards, slower than the rider'); assert.equal(air.points.material.uniforms.pure.value, 1); for (let k = 0; k < 90; k++) air.update(1 / 60); assert.equal(Math.max(...air.alpha), 0, 'gone in a second and a half');
});
test('bare legs get tights in the snow, and nothing else changes colour', () => {
  assert.equal(tightsOver([0.5, 0.29, 0.175], 1), 1); assert.equal(tightsOver([0.5, 0.29, 0.175], 0), 0); for (const c of [[0.62, 0.62, 0.6], [2, 2, 2], [0.1, 0.1, 0.11], [0.3, 0.31, 0.35]]) assert.equal(tightsOver(c, 1), 0);
  const built = (m, lib) => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib[lib].vertexShader, fragmentShader: THREE.ShaderLib[lib].fragmentShader }; m.onBeforeCompile(sh); return sh; };
  const gear = built(wearTights(new THREE.MeshStandardMaterial({ vertexColors: true })), 'standard'); assert.ok(gear.uniforms.wetP && gear.fragmentShader.includes('leg = mix(leg') && !gear.fragmentShader.includes('#include <color_fragment>'));
  const wears = new Set(); buildRider().traverse((o) => { if (o.isSkinnedMesh && o.material.customProgramCacheKey().includes('-tights')) wears.add(o.material); }); assert.equal(wears.size, 1, 'the piece the shins are in');
  const folk = built(folkMaterial({ value: 0 }, [[0, 0], [0, 0]]), 'lambert'); assert.ok(folk.uniforms.wetP && /part\.y < 0\.5 && position\.y < 0\.95\) \{ vHue = mix/.test(folk.vertexShader), 'legs, not faces');
});
