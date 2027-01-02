// Winter: how much snow lies where and when, that the shaders that show it are switched by one number and cost a dry summer
// nothing, and that what falls on snow is snow.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { SNOW, SNOW_ON, SNOW_GROUND, FOREST_GLSL, SNOW_DRIFTS, DRIFTS, driftAt, SNOW_TRAIL, SNOW_JUMP, trodAt, deepWinter, snowLine, snowThere, seasonSnow } from '../src/winter.js';
import { creakGain, SNOWY } from '../src/sound.js';
import { GRIME, newGrime, getDirty, fallDirty, getSnowy, powderAt, wearGrime } from '../src/grime.js';
import { Tracks, SNOW_TRACK, TRACK, prints, inSnow } from '../src/fx.js';
import { wetSurface, SNOWED } from '../src/bike.js';
import { landOf } from '../src/wildlife.js';
import { WET, WET_U, setSnow, setWeather, snowing, kickup, POWDER, MUD, DUST, wettenAs, dampen, Rain, Drips, RAIN } from '../src/rain.js';

const spot = (id) => { const j = JSON.parse(readFileSync(new URL(`../data/trails/${id}.json`, import.meta.url))); return [j.lat, j.lon]; }, on = (m, d) => new Date(2026, m - 1, d);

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
  assert.ok(SNOW.WHITE.every((v) => v > 0.75 && v < 0.96) && SNOW.WHITE[2] > SNOW.WHITE[0]);
});
test('snow creaks under the tyres, more beside the line than on it, and never without snow; herds are in their barns', () => {
  assert.equal(creakGain(0, 10, false), 0); assert.equal(creakGain(1, 0, false), 0); assert.ok(creakGain(1, 8, false) > creakGain(1, 8, true) && creakGain(1, 8, true) > 0); assert.equal(creakGain(1, 30, false), SNOWY.CREAK);
  const land = landOf({ coverAt: () => [70, 90, 50] }); setSnow(0); assert.ok(land.green(0, 0) > 0.55); setSnow(1); assert.equal(land.green(0, 0), 0); setSnow(0);
});
test('tyres print the snow beside the trail, in snow colours, and the prints outlast those in dirt', () => {
  assert.ok(prints({ onTrail: true }) && !prints({}) && prints({}, 0.5)); assert.ok(prints({}, 0, 1) && !prints({ paved: true }, 0, 1), 'a cleared road shows none');
  const on = (dist) => ({ onTrail: true, dist, trail: { width: 2 } }); assert.ok(inSnow({}, 1) && !inSnow({}, 0) && !inSnow({ paved: true }, 1) && !inSnow(on(0.2), 1) && inSnow(on(0.9), 1), 'the bare line stays brown');
  const t = new Tracks({ add() {} }, 8, 30), up = () => 0; for (const [who, snow] of [['a', false], ['b', true]]) { t.lay(0, 0, up, 0, undefined, who, snow); t.lay(0, 1, up, 0, undefined, who, snow); }
  t.update(0.3); assert.deepEqual([t.life[1], t.life[13]], [0, 1], 'the second is pressed into snow'); assert.ok(t.left(1, 2) > t.left(0, 2)); assert.ok(SNOW_TRACK.COLOR.every((v, i) => v > TRACK[i] * 4));
  const wide = (k) => Math.abs(t.pos[k * 12] - t.pos[k * 12 + 3]); assert.ok(Math.abs(wide(1) / wide(0) - SNOW_TRACK.WIDE) < 1e-6);
  t.update(100); assert.equal(t.left(0, 2), 0); assert.ok(t.left(1, 2) > SNOW_TRACK.ALPHA * 0.5); t.update(SNOW_TRACK.FADE); assert.equal(t.left(1, 2), 0);
});
test('snow on the rider: a tumble cakes them in it, riding shakes it off, falling snow keeps a little on, and no dust', () => {
  const v = newGrime().value; getDirty(v, 5000, {}, 0, 1); assert.equal(v[0], 0); assert.ok(v[1] > 0 && v[1] < 1); const off = newGrime().value; getDirty(off, 5000, { onTrail: false }, 0, 1); assert.equal(off[1], 0);
  const f = fallDirty(newGrime().value, 0, 1); assert.equal(f[0], 0); assert.ok(Math.abs(f[3] - GRIME.SNOW.CRASH) < 1e-6);
  const run = (v, secs, o, lies, fall, dt = 0.05) => { for (let k = 0; k < secs / dt; k++) getSnowy(v, dt, o, lies, fall); return v[3]; };
  const from = () => { const v = newGrime().value; v[3] = 0.75; return v; }; assert.ok(run(from(), 30, { speed: 8 }, 1, 0) < 0.1); assert.ok(run(from(), 30, { speed: 0 }, 1, 0) > 0.5, 'it stays on while you sit');
  assert.ok(Math.abs(run(newGrime().value, 300, { speed: 8 }, 1, 1) - GRIME.SNOW.FALLING) < 0.01); assert.equal(run(from(), 300, { speed: 8 }, 0, 0), 0, 'gone where no snow lies');
  assert.ok(Math.abs(run(from(), 10, { speed: 8 }, 1, 0, 0.1) - run(from(), 10, { speed: 8 }, 1, 0, 0.016)) < 0.01, 'whatever the frame rate');
});
test('grip in snow: the line keeps most of it, deep snow beside it drags, and no snow changes nothing', () => {
  const on = { onTrail: true, rough: 0 }, off = { onTrail: false }, road = { road: 'residential', paved: true }; for (const s of [on, off, road]) for (const w of [0, 0.5, 1]) assert.deepEqual(wetSurface(s, w, 0), wetSurface(s, w));
  assert.ok(Math.abs(wetSurface(on, 0, 1).grip - (1 - SNOWED.LINE)) < 1e-9); assert.ok(wetSurface(off, 0, 1).grip < wetSurface(on, 0, 1).grip); assert.ok(Math.abs(wetSurface(off, 0, 1).roll - 1 - SNOWED.PLOUGH) < 1e-9); assert.equal(wetSurface(road, 0, 1).roll, 1);
  for (const s of [on, off, road]) assert.ok(wetSurface(s, 1, 1).grip <= wetSurface(s, 1).grip && wetSurface(s, 0, 0.5).grip > wetSurface(s, 0, 1).grip);
});
test('a berm in the snow: its low rim is as white as the trail shoulder it lies on, its wall brown where it is ridden', async () => {
  const { belowLip, BANKED } = await import('../src/trails.js'); assert.ok(belowLip({ kind: 'berm', len: 8 }, 0) > BANKED); for (const kind of ['table', 'roller']) for (const a of [-6, 0, 6]) assert.ok(belowLip({ kind, len: 12, ramp: 3 }, a) < BANKED, kind);
  const rim = /float rimS = (.*?), lineS/.exec(SNOW_JUMP)[1], at = (banked, x) => new Function('banked', 'vRide', 'side', 'min', `return ${rim}`)(banked, { x }, Math.abs(x), Math.min), ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, want = (s) => SNOW.TRAIL.MID + (SNOW.TRAIL.EDGE - SNOW.TRAIL.MID) * ss(0.35, 0.95, s);
  for (const x of [-0.5, -0.3, -0.24]) assert.ok(want(at(true, x)) > 1, 'all white below the line'); assert.ok(want(at(true, 0)) < 0.25 && want(at(true, 0.4)) < 0.3, 'brown on the wall'); for (const x of [-0.9, -0.3, 0.3, 0.9]) assert.equal(at(false, x), Math.abs(x), 'jumps as they were');
});

test('snow on the rider is powder: thick on the shoulders, a dusting on the sides, nothing under an arm, and never without snow', () => {
  const mean = (w, up) => { let t = 0; for (let i = 0; i <= 20; i++) for (let k = 0; k <= 20; k++) t += powderAt(w, up, 0.3 + 0.02 * i, k / 20) / 441; return t; }, w = GRIME.SNOW.FALLING + GRIME.SNOW.OFF;
  assert.ok(mean(w, 1) > 0.5 && mean(w, 0) < 0.25 && mean(w, 0) > 0.02 && mean(w, -1) < 0.01, [1, 0, -1].map((u) => mean(w, u).toFixed(2)).join(' '));
  assert.ok(mean(GRIME.SNOW.CRASH, 0.4) > mean(w, 0.4) * 1.3, 'more of it after a tumble'); assert.equal(mean(0, 1), 0);
  // no hard edges: from the top of a shoulder to its side it thins out bit by bit
  for (let up = -1; up < 1; up += 0.05) assert.ok(mean(w, up + 0.05) - mean(w, up) < 0.06);
  // the shader has the same numbers
  const m = wearGrime(new THREE.MeshStandardMaterial(), { value: newGrime() }), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; m.onBeforeCompile(sh);
  const got = /float snowK = smoothstep\(0\.0, ([\d.]+), uGrime\.w \* ([\d.]+) \+ ([\d.]+) \* up \+ ([\d.]+) \* \(clump - 0\.5\) - ([\d.]+) \+ ([\d.]+) \* grain\)/.exec(sh.fragmentShader).slice(1).map(Number), L = GRIME.SNOW.LIES;
  assert.deepEqual(got, [L[5], L[0], L[1], L[2], L[3], L[4]]);
});

test('a tree is whitest at its top, where nothing stands over it; a bush is not taken for one', async () => {
  const { spruce, pine, wearFoliage } = await import('../src/foliage.js'), own = globalThis.document, [from, to, more] = SNOW.TOP;
  for (const tree of [spruce(1), pine(1)]) { const g = tree.geometry || tree; g.computeBoundingBox(); const H = g.boundingBox.max.y; assert.ok(from > H * 0.4 && to < H * 0.9, `${H} m high`); }
  assert.ok(more > 0.3 && more < 0.6);
  globalThis.document ||= { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ data: [] }) }) }) };
  try { const put = (window) => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; wearFoliage(sh, window); return sh.vertexShader; }, line = `smoothstep(${from.toFixed(1)}, ${to.toFixed(1)}, position.y)`;
    assert.ok(put(true).includes(line)); assert.ok(!put(false).includes(line)); } finally { if (!own) delete globalThis.document; }
});

test('far broadleaf trees stand bare in the snow, and only there; needles and junipers keep theirs', async () => {
  const { spireMaterial } = await import('../src/farforest.js'), { CARD } = await import('../src/farpaint.js');
  const put = (desert) => { const m = spireMaterial({ value: [0, 1] }, desert), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; m.onBeforeCompile(sh); return sh; };
  const sh = put(false), at = /float cell = form\.z \+ \(abs\(mod\(form\.z, ([\d.]+)\) - 1\.0\) < 0\.5 && wetP\.w > 0\.5 && uEver < 0\.5 \? ([\d.]+) : 0\.0\);/.exec(sh.vertexShader).slice(1).map(Number); assert.deepEqual(at, [CARD.COLS, CARD.BARE]);
  const cellOf = (z, snow) => z + (Math.abs(z % at[0] - 1) < 0.5 && snow > 0.5 ? at[1] : 0);
  assert.deepEqual(CARD.leafy.map(([c]) => cellOf(c, 1)), [3, 7]); for (const [c] of [...CARD.spruce, ...CARD.pine]) assert.equal(cellOf(c, 1), c); for (const [c] of CARD.leafy) assert.equal(cellOf(c, 0), c);
  assert.ok(sh.fragmentShader.includes('vSnow < 0.0')); assert.ok(put(true).vertexShader.includes('float cell = form.z;'));
});

test('snow lies in drifts: soft ones, gone before they are finer than a dot, and the shader tilts the light as the sums here do', () => {
  // the shader's own lines, run as they stand
  assert.match(SNOW_DRIFTS.trim(), /^if \(snowOn > 0\.0\) \{/);
  const body = SNOW_DRIFTS.slice(SNOW_DRIFTS.indexOf('b;') + 2, SNOW_DRIFTS.indexOf('normal = ')).replace(/^ *#.*$/gm, '').replace(/dot\(vWorldP\.xz, vec2\((-?[\d.]+), (-?[\d.]+)\)\)/g, '(x * ($1) + z * ($2))').replace(/dg \+= ([^;]+) \* vec2\((-?[\d.]+), (-?[\d.]+)\);/g, 'e = $1; gx += e * ($2); gz += e * ($3);');
  const run = new Function('x', 'z', 'camD', `const { sin, cos } = Math, smoothstep = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }; let gx = 0, gz = 0, e = 0, bend = 0, b = 0; ${body} return [gx, gz];`);
  let most = 0, sum = 0; const N = 4000;
  for (let i = 0; i < N; i++) {
    const x = Math.sin(i * 1.7) * 900, z = Math.cos(i * 2.3) * 900, d = [5, 40, 200, 900, 3000][i % 5], a = driftAt(x, z, d), b = run(x, z, d);
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 2e-3, `${x} ${z} ${d}: ${a} ${b}`); if (i % 5 === 0) { most = Math.max(most, Math.hypot(...a)); sum += Math.hypot(...a); }
  }
  assert.ok(most < 0.6 && sum / (N / 5) > 0.08 && sum / (N / 5) < 0.3, `as steep as ${most.toFixed(2)}, ${(sum / (N / 5)).toFixed(2)} on the whole`);
  assert.deepEqual(driftAt(123, 456, 5000).map(Math.abs), [0, 0]);
  // a phone sees some 900 dots over a radian: every wave is gone while it is still four of them or more, even lying at a slant of one in four
  for (const [L, , , from, to] of DRIFTS.WAVES) { assert.ok(from < to); assert.ok(L / to * 900 / 4 > 2, `${L} m at ${to} m`); }
  // flat snow in the sun keeps its white; what is turned away is darker and bluer
  const t = (v) => { const [a, b] = DRIFTS.TURN, k = Math.min(1, Math.max(0, (v - a) / (b - a))), s = k * k * (3 - 2 * k); return DRIFTS.SHADE.map((c) => c + (DRIFTS.LIT - c) * s); };
  assert.ok(t(1)[0] > 0.95 && t(1)[0] < 1.12, `${t(1)}`); assert.ok(t(0.3)[2] / t(0.3)[0] > 1.3 && t(0.3)[0] < 0.7);
});

test('shrubs are snowed in: white on top with twigs under it, near and far, and as they were without snow', async () => {
  const { scrubMaterial, SNOWED: S } = await import('../src/scrub.js'), { CAPPED } = await import('../src/understory.js');
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; scrubMaterial({ value: new THREE.Vector3() }).onBeforeCompile(sh);
  assert.ok(sh.vertexShader.includes(`size *= 1.0 - ${(1 - S.SIZE).toFixed(2)} * wetP.w`) && sh.vertexShader.includes('if (wetP.w > 0.0 && uEver < 0.5) vScrub'));
  // evergreen brush keeps its leaves: flecks on its sprays, never a white cap, and no shrub is white all over
  assert.ok(sh.fragmentShader.includes('if (vFleck.z > 0.0)') && S.EVER[2] < 0.8 && S.EVER[0] < S.EVER[1]); assert.ok(SNOW.BRUSH.OPEN > 0.4 && SNOW_GROUND.includes('brushOn'));
  assert.ok(sh.uniforms.wetP === WET_U);
  assert.ok(S.CAP[0] > 0.1 && S.CAP[1] < 0.84 && S.SIZE > 0.5 && S.SIZE < 1, 'both show: twigs at the foot, snow at the top (a shrub is 0.84 high)');
  assert.ok(CAPPED.CAP[0] < CAPPED.CAP[1] && CAPPED.HOLD[0] < CAPPED.HOLD[1] && CAPPED.HOLD[1] < 0.35 + 0.8);
  assert.ok(SNOW.TWIG.every((v, i) => v < SNOW.WHITE[i] * 0.25), 'twigs stand out against the snow');
});
test('gums and the bush of New Zealand keep their leaves in winter, near and far, with less snow on them; maples and aspens stand bare', async () => {
  const { leavesStay } = await import('../src/autumn.js'), { EVER_U } = await import('../src/winter.js'), { wearFoliage } = await import('../src/foliage.js'), { spireMaterial } = await import('../src/farforest.js'), { scrubMaterial } = await import('../src/scrub.js'), spots = (s) => JSON.parse(readFileSync(new URL(`../data/trails/${s}.json`, import.meta.url)));
  for (const s of ['thredbo', 'derby', 'rotorua']) { const p = spots(s); assert.equal(leavesStay(p.lat, p.lon), true, s); } for (const s of ['whistler', 'killington', 'queenstown', 'leogang', 'crestedbutte', 'bentonville']) { const p = spots(s); assert.equal(leavesStay(p.lat, p.lon), false, s); }
  assert.equal(EVER_U.value, 0); assert.ok(SNOW.EVER > 0.6 && SNOW.EVER < 1);
  const make = (f) => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; f(sh); assert.equal(sh.uniforms.uEver, EVER_U); assert.equal(sh.vertexShader.match(/uniform float [^;]*uEver/g).length, 1); return sh.vertexShader; };
  assert.match(make((sh) => wearFoliage(sh)), /float evergreen = uEver;[^]*vSnow = wetP\.w \* \(evergreen < 0\.5 && aFol\.z > 0\.5/); assert.match(make((sh) => scrubMaterial({ value: null }).onBeforeCompile(sh)), /vScrub, uEver\)/);
  const far = make((sh) => spireMaterial({ value: null }).onBeforeCompile(sh)); assert.equal(far.match(/uEver < 0\.5/g).length, 3, 'its card, its snow and its colour');
});

test('far off, woods stay woods under snow: the shader tells them by the photo\'s colour just as the tile worker does, and meadows, rock and water lie white', async () => {
  const { canopy } = await import('../src/decode.js'), F = SNOW.FOREST, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // the shader's own words, run here
  const [, when] = FOREST_GLSL.match(/if \((fc\.g > .*?)\) snowW =/), [, how] = FOREST_GLSL.match(/snowW = (smoothstep\(.*\));\n/), run = new Function('fc', 'fl', 'smoothstep', `return ${when} ? ${how} : 0;`), snowW = (r, g, b) => run({ r, g, b }, 0.299 * r + 0.587 * g + 0.114 * b, ss);
  let woods = 0, open = 0; for (let r = 10; r < 250; r += 8) for (let g = 10; g < 250; g += 8) for (let b = 10; b < 250; b += 8) { const c = canopy(r, g, b), k = snowW(r, g, b); if (0.299 * r + 0.587 * g + 0.114 * b > 105) { if (k > 0.5) assert.ok(g > 1.3 * Math.min(r, b), `${r} ${g} ${b}: ${k}`); continue; } if (c > F.FROM[1]) { woods++; assert.equal(k, 1); } if (c < F.FROM[0]) { open++; assert.equal(k, 0); } }
  assert.ok(woods > 500 && open > 200, `${woods} ${open}`);
  for (const c of [[62, 76, 50], [52, 70, 44], [70, 88, 56]]) assert.ok(snowW(...c) > 0.9, `woods ${c}: ${snowW(...c)}`); for (const c of [[150, 160, 110], [140, 128, 100], [120, 118, 112], [40, 60, 90], [170, 176, 120]]) assert.equal(snowW(...c), 0, `open ${c}`);
  assert.ok(F.OPEN > 0.5 && F.OPEN < 0.9); assert.match(SNOW_GROUND, /max\(0\.72 \* snowT, 0\.720 \* snowF\)/); assert.ok(F.BEHIND.every((v) => v < SNOW.WHITE[0] * 0.6));
});

test('winter: the dirt that shows through a ridden trail is brown, whatever the ground there is in summer', () => {
  const T = SNOW.TRAIL, lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]; assert.ok(Math.abs(lum(T.BARE) - 1) < 0.02, 'as light as it was'); const mix = (a, b, k) => a + (b - a) * k;
  for (const dirt of [[0.3, 0.37, 0.18], [0.42, 0.35, 0.22], [0.2, 0.19, 0.17]]) { const c = dirt.map((v, i) => mix(v, lum(dirt) * T.BARE[i], T.BROWN) * T.WET); assert.ok(c[0] > c[1] && c[1] > c[2], `${c}`); for (const k of [0.2, 0.5, 0.8]) { const o = c.map((v, i) => mix(v, SNOW.WHITE[i] * SNOW.PACKED, k)); assert.ok(o[1] < Math.max(o[0], o[2]) * 1.07, `not green under thin snow: ${o}`); } }
  for (const g of [SNOW_TRAIL, SNOW_JUMP]) assert.ok(g.includes(`vec3(${T.BARE.map((v) => v.toFixed(4)).join(', ')}), ${T.BROWN.toFixed(4)} * wetP.w)`) || g.includes(`${T.BROWN}`), g);
});
test('trodden snow lies on the tread: least on the wheels\' line, more beside it, and a trail still reads against the field', () => {
  const T = SNOW.TROD, lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], mean = (k) => { let s = 0; for (let i = 0; i <= 100; i++) s += trodAt(0.25 + 0.5 * i / 100, k); return s / 101; };
  assert.ok(mean(0) > 0.45 && mean(0) < 0.75, `${mean(0)}`); assert.ok(mean(1) < mean(0) * 0.5, `${mean(1)}`); assert.equal(trodAt(0, 0), 0); assert.ok(trodAt(1, 0) <= 1 - T.LEAST + 1e-9, 'soil shows through it at its thickest');
  // the lightness across a trail: soil on the line, trodden snow beside it, the field
  const soil = 0.12 * SNOW.TRAIL.WET, on = (k) => soil + (lum(T.TINT) - soil) * mean(k), field = lum(SNOW.WHITE); assert.ok(on(1) < on(0) * 0.75 && on(0) < field * 0.6, `${[on(1), on(0), field]}`);
  assert.ok(T.TINT[0] > T.TINT[1] && T.TINT[1] > T.TINT[2] && SNOW.WHITE[2] > SNOW.WHITE[0], 'brownish, where clean snow is bluish');
  for (const [g, k] of [[SNOW_TRAIL, 'line'], [SNOW_JUMP, 'lineS']]) { const m = new RegExp(`wetP\\.w \\* mix\\(([\\d.]+), ([\\d.]+), ${k}\\) \\* ([\\d.]+) \\* smoothstep\\(([\\d.]+), ([\\d.]+), `).exec(g); assert.deepEqual(m.slice(1).map(Number), [T.SHARE[1], T.SHARE[0], 1 - T.LEAST, ...T.AT]); assert.ok(!/texture2D/.test(g), 'not one look more'); }
});
test('snow lies on a log and along a root, and never on the side of a trunk', () => {
  const lies = (up) => { const t = Math.min(1, Math.max(0, (up - SNOW.BARK[0]) / (SNOW.BARK[1] - SNOW.BARK[0]))); return t * t * (3 - 2 * t); }, white = (up, n) => lies(up) * (0.55 + 0.9 * n) > 0.6;   // (n: its clods, 0 .. 1)
  for (const n of [0, 0.5, 1]) { assert.ok(!white(0, n) && !white(0.25, n), 'a trunk, however it leans'); assert.ok(n < 0.1 || white(0.95, n), 'the back of a log'); } assert.ok(SNOW.LOW > 0.5 && SNOW.LOW < 1);
});
