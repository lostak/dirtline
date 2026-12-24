// Winter: how much snow lies where and when, that the shaders that show it are switched by one number and cost a dry summer
// nothing, and that what falls on snow is snow.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { SNOW, SNOW_ON, SNOW_GROUND, SNOW_TRAIL, SNOW_JUMP, deepWinter, snowLine, snowThere, seasonSnow } from '../src/winter.js';
import { WET, WET_U, setSnow, setWeather, snowing, kickup, POWDER, MUD, DUST, wettenAs, dampen, Rain, Drips, RAIN } from '../src/rain.js';

const spot = (id) => { const j = JSON.parse(readFileSync(new URL(`../data/spots/${id}.json`, import.meta.url))); return [j.lat, j.lon]; }, on = (m, d) => new Date(2026, m - 1, d);

test('midwinter is January in the north and July in the south, and summer has none', () => {
  for (const [m, d] of [[12, 24], [1, 20], [2, 15]]) { assert.ok(deepWinter(45, on(m, d)) > 0.95, `${m}/${d}`); assert.equal(deepWinter(-45, on(m, d)), 0); }
  for (const [m, d] of [[7, 20], [8, 5]]) { assert.equal(deepWinter(45, on(m, d)), 0); assert.ok(deepWinter(-45, on(m, d)) > 0.95); }
  let was = 1; for (let k = 0; k < 120; k++) { const v = deepWinter(45, new Date(2027, 0, 20 + k)); assert.ok(v <= was + 1e-9 && was - v < 0.05, 'it goes a little at a time'); was = v; }
});
test('snow lies on Whistler, Killington and Crested Butte at Christmas, not in Moab, Bentonville, North Vancouver or Rotorua', () => {
  const xmas = on(12, 24);
  for (const [id, y] of [['killington', 700], ['kingdom', 400], ['crestedbutte', 2850], ['steamboat', 2150], ['saalbach', 1100], ['whistler', 1100], ['mtstanne', 300], ['sunvalley', 1800]]) assert.ok(snowThere(...spot(id), y, xmas) > 0.9, `${id}: ${snowThere(...spot(id), y, xmas)}`);
  for (const [id, y] of [['moab', 1300], ['bentonville', 400], ['northshore', 300], ['rotorua', 350], ['thredbo', 1500], ['finale', 250], ['bpw', 400], ['fortwilliam', 300]]) assert.equal(snowThere(...spot(id), y, xmas), 0, `${id}, line at ${snowLine(...spot(id))}`);
  assert.ok(snowThere(...spot('thredbo'), 1900, on(7, 20)) > 0.9); assert.equal(snowThere(...spot('killington'), 700, on(7, 20)), 0);
});
test('Live goes by the snow measured there today once it is known; Winter is white everywhere, Summer and Fall never', () => {
  const K = spot('killington');
  assert.equal(seasonSnow('live', ...K, 700, on(1, 10), 0), 0, 'a bare January'); assert.equal(seasonSnow('live', ...K, 700, on(4, 20), 0.5), 1); assert.ok(seasonSnow('live', ...spot('moab'), 1300, on(1, 5), 0.03) > 0.2);
  assert.equal(seasonSnow('live', ...K, 700, on(1, 10), null), 1); assert.equal(seasonSnow('winter', ...spot('moab'), 1300, on(7, 1), 0), 1);
  for (const s of ['summer', 'fall']) assert.equal(seasonSnow(s, ...K, 700, on(1, 10), 1), 0);
});
test('where snow lies nothing gets wet, what falls is snow, and the tyres throw powder; it all turns back', () => {
  setWeather(1, 1); assert.deepEqual([...WET.subarray(0, 2)], [1, 1]); assert.equal(snowing(), false); assert.equal(kickup(WET[0], WET[3]), MUD);
  setSnow(1); assert.deepEqual([...WET.subarray(0, 2)], [0, 1]); assert.equal(snowing(), true); assert.equal(kickup(WET[0], WET[3]), POWDER);
  setWeather(1, 0.7); assert.equal(WET[0], 0); assert.equal(snowing(), true); setWeather(0, 0); assert.equal(snowing(), false); assert.equal(kickup(WET[0], WET[3]), POWDER);
  setSnow(0); assert.equal(kickup(WET[0], WET[3]), DUST); setWeather(1, 1); assert.equal(WET[0], 1); setWeather(0, 0);
  const s = new THREE.Scene(), r = new Rain(s), d = new Drips(s); setSnow(1); setWeather(1, 1); r.update(new THREE.Vector3(), null, RAIN.N.low); d.update(0.016, new THREE.Vector3(), new THREE.Vector3(0, 0, -1), () => 0, null); assert.equal(r.mesh.visible, true); assert.equal(d.points.visible, false, 'flakes do not splash'); setSnow(0); setWeather(0, 0);
});
test('every bit of snow in a shader sits behind the one switch, and braces close', () => {
  for (const [name, g] of Object.entries({ SNOW_GROUND, SNOW_TRAIL, SNOW_JUMP, on: SNOW_ON(0.5) })) { assert.match(g.trim(), /^if \(wetP\.w > 0\.0\) \{/, name); let n = 0; for (const c of g) { if (c === '{') n++; if (c === '}') n--; } assert.equal(n, 0, name); assert.ok(!/sin\(/.test(g), `${name}: no sin hash on world positions`); }
  const m = wettenAs(new THREE.MeshLambertMaterial(), 'roof'), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; m.onBeforeCompile(sh); assert.equal(sh.uniforms.wetP, WET_U); assert.ok(sh.fragmentShader.includes('snUp'));
  const p = { uniforms: {}, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; dampen(p, 0.6); assert.ok(p.fragmentShader.includes('wetP.w * 0.60')); const q = { uniforms: {}, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; dampen(q); assert.ok(!q.fragmentShader.includes('wetP.w'));
});
test('the riding line stays brown and the shoulders are white, so you see where the trail goes', () => {
  const T = SNOW.TRAIL, ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const cover = (edge, line) => { const want = (T.MID + (T.EDGE - T.MID) * ss(0.3, 0.95, edge)) * (1 - 0.6 * line); let s = 0; for (let k = 0; k <= 100; k++) s += ss(1 - want - T.SOFT, 1 - want + T.SOFT, k / 100); return s / 101; };
  assert.ok(cover(0, 1) < 0.3, `${cover(0, 1)}`); assert.ok(cover(1, 0) > 0.92); assert.ok(cover(0.5, 0) > cover(0, 1));
  assert.ok(SNOW.WHITE.every((v) => v > 0.6 && v < 0.85) && SNOW.WHITE[2] > SNOW.WHITE[0]);
});
