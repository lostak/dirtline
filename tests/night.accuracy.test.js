// Night riding (src/night.js): the real moon (position and phase), moonlight, the helmet lamp's beam, the stars,
// and the night preset's place among the others.
import test from 'node:test';
import { aces, srgbToLinear, linearToSrgb } from '../src/phototrue.js';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { moonPosition, nightLight, NIGHT, LAMP, LAMP_P, LAMP_A, LAMP_R, LAMP_GLSL, lampBeam, lampLight, lampEye, installLamp, Headlamp, STARS, starAt, starIn, MOON_GLSL, moonSide, moonLitAt } from '../src/night.js';
import { sunPosition, sunDir, liveLight } from '../src/live.js';
import { LIGHTS, lightLevelOf } from '../src/scene.js';
import { buildRider, RIDER_LIGHTS, LIGHT_GLOW, setRiderLights } from '../src/model.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const rad = Math.PI / 180;
const vec = (p) => [Math.cos(p.el * rad) * Math.sin(p.az * rad), Math.sin(p.el * rad), Math.cos(p.el * rad) * Math.cos(p.az * rad)];
const sep = (a, b) => { const x = vec(a), y = vec(b); return Math.acos(Math.min(1, x[0] * y[0] + x[1] * y[1] + x[2] * y[2])) / rad; };

test('the moon: total solar eclipses put it on the sun to a fraction of a degree, seen from the ground', () => {
  // totality: Dallas 8 Apr 2024 18:42 UTC, Nashville 21 Aug 2017 18:28 UTC, Cleveland 8 Apr 2024 19:15 UTC
  for (const [lat, lon, iso] of [[32.78, -96.80, '2024-04-08T18:42:00Z'], [36.16, -86.78, '2017-08-21T18:28:00Z'], [41.50, -81.69, '2024-04-08T19:15:00Z']]) {
    const t = Date.parse(iso), s = sunPosition(lat, lon, t), m = moonPosition(lat, lon, t);
    assert.ok(sep(s, m) < 0.35, `${iso}: sun and moon ${sep(s, m).toFixed(2)} degrees apart`);
    assert.ok(m.illum < 0.001, 'new moon: dark face');
  }
  // the ground-level correction matters: without the ~1 degree parallax the moon would sit well off the sun
});

test('the moon\'s phase: full, new and first quarter on the dates they happened', () => {
  near(moonPosition(0, 0, Date.parse('2024-04-23T23:49:00Z')).illum, 1, 0.005, 'full moon 23 Apr 2024');
  near(moonPosition(0, 0, Date.parse('2024-04-08T18:21:00Z')).illum, 0, 0.005, 'new moon 8 Apr 2024');
  near(moonPosition(0, 0, Date.parse('2024-04-15T19:13:00Z')).illum, 0.5, 0.03, 'first quarter 15 Apr 2024');
  const full = moonPosition(0, 0, Date.parse('2024-04-23T23:49:00Z'));
  assert.ok(full.elong > 175, 'a full moon is opposite the sun');
  // it moves: about 13 degrees a day across the sky's background, so an hour later it's elsewhere in the sky
  const a = moonPosition(50.1, -122.95, Date.parse('2026-12-21T06:00:00Z')), b = moonPosition(50.1, -122.95, Date.parse('2026-12-21T07:00:00Z'));
  assert.ok(sep(a, b) > 8 && sep(a, b) < 20, `an hour of the sky turning: ${sep(a, b)}`);
});

test('the moon\'s face: lit on the side toward the sun, as much of it as the phase says', () => {
  // first quarter at sunset: the moon due south, the sun just down in the west -> the western half is lit
  const south = [0, 0.5, Math.sqrt(0.75)], west = [-1, -0.05, 0], east = [1, -0.05, 0];
  assert.equal(moonSide(south, west), 1); assert.equal(moonSide(south, east), -1);
  // t = moon x up points west for a southern moon: +t is the lit side when side is +1
  assert.ok(moonLitAt([0.5, 0], [0.5, 1]) && !moonLitAt([-0.5, 0], [0.5, 1]), 'half moon: one side');
  assert.ok(!moonLitAt([0.5, 0], [0.5, -1]) && moonLitAt([-0.5, 0], [0.5, -1]), 'the other way round');
  // the lit share of the disc matches the phase (area on the disc, sampled)
  for (const k of [0.1, 0.3, 0.5, 0.75, 0.95]) {
    let lit = 0, n = 0;
    for (let x = -1; x <= 1; x += 0.01) for (let y = -1; y <= 1; y += 0.01) if (x * x + y * y < 1) { n++; if (moonLitAt([x, y], [k, 1])) lit++; }
    near(lit / n, k, 0.02, `phase ${k}`);
  }
  assert.ok(MOON_GLSL.includes('phase.y * mp.x * si + z * ci'), 'the shader uses the same terminator');
  // live: the real moon's phase reaches the sky
  const r = liveLight(LIGHTS, 50.1, -122.95, Date.parse('2026-12-21T06:00:00Z'));
  assert.equal(r.L.phase[0], r.moon.illum); assert.ok(Math.abs(r.L.phase[1]) === 1);
});

test('moonlight: full and high gives the night preset\'s light; with the moon down only starlight from overhead', () => {
  const D = (e, a) => sunDir(e, a, 0);
  const full = nightLight(LIGHTS.night, { el: 50, az: 180, illum: 1 }, D);
  near(full.si, NIGHT.MOON_SI, 1e-9, 'full moon light');
  near(full.dir[1], Math.sin(50 * rad), 1e-9, 'from the moon');
  assert.ok(full.dir[2] > 0.6, 'from the south (+z)');
  assert.equal(full.disc, 1);
  const half = nightLight(LIGHTS.night, { el: 50, az: 180, illum: 0.5 }, D);
  assert.ok(half.si > NIGHT.STAR_SI && half.si < (NIGHT.MOON_SI + NIGHT.STAR_SI) / 2, `a half moon gives less than half: ${half.si}`);
  const down = nightLight(LIGHTS.night, { el: -20, az: 0, illum: 1 }, D);
  near(down.si, NIGHT.STAR_SI, 1e-9, 'starlight only'); assert.deepEqual(down.dir, NIGHT.STAR_DIR); assert.equal(down.disc, 0);
  // rising: the light grows smoothly as it clears the horizon
  let last = NIGHT.STAR_SI;
  for (let e = -2; e <= 14; e += 0.5) { const s = nightLight(LIGHTS.night, { el: e, az: 120, illum: 1 }, D).si; assert.ok(s >= last - 1e-12 && s - last < 0.02, `moonrise ${e}`); last = s; }
});

test('live light at night: lit by the real moon, stars hidden by cloud, rain at night keeps the lamp', () => {
  const WH = [50.1, -122.95], t = Date.parse('2026-12-21T06:00:00Z');
  const r = liveLight(LIGHTS, ...WH, t), m = moonPosition(...WH, t);
  assert.equal(r.name, 'night');
  if (m.el > 12) {
    const want = sunDir(Math.round(m.el * 2) / 2, Math.round(m.az * 2) / 2, 0);
    assert.ok(want.reduce((s, v, i) => s + v * r.L.dir[i], 0) > 0.999, 'the light comes from the moon');
  }
  const cloudy = liveLight(LIGHTS, ...WH, t, { code: 3, cloud: 100 });
  assert.equal(cloudy.L.stars, 0); assert.equal(cloudy.L.disc, 0); assert.equal(cloudy.L.lamp, 1);
  const wet = liveLight(LIGHTS, ...WH, t, { code: 63, cloud: 100 });
  assert.equal(wet.L.wet, 1); assert.equal(wet.L.rain, 1); near(wet.L.lamp, 1, 1e-9, 'lamp'); assert.equal(wet.L.stars, 0);
  assert.ok(wet.L.si < LIGHTS.rain.si * 0.8, 'night rain is dark');
});

test('the night preset: lamp and stars on, the darkest light; no other has stars, and only dusk a lamp, half as strong', () => {
  const N = LIGHTS.night;
  assert.equal(N.lamp, 1); assert.equal(N.stars, 1); assert.equal(N.night, 1); assert.equal(N.lit, 1); assert.equal(N.rays, 0);
  for (const [k, L] of Object.entries(LIGHTS)) if (k !== 'night') { assert.ok((k === 'dusk' ? L.lamp > 0.3 && L.lamp < 0.6 : !L.lamp) && !L.stars && !L.night, k); assert.equal(L.disc, 1, `${k} shows its sun`); }
  near(lightLevelOf(LIGHTS.day), 1, 1e-9, 'day');
  assert.ok(lightLevelOf(N) < 0.35 && lightLevelOf(N) < lightLevelOf(LIGHTS.dusk) && lightLevelOf(LIGHTS.dusk) < 1);
});

test('dusk: the trail in the shade of the mountain can be seen, darker than by day', () => {
  // the sun is behind the ridge: a trail of earth (12% of the light back) under the open sky alone, on the screen (0..255)
  const lin = (hex) => [1, 3, 5].map((i) => srgbToLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const seen = (L) => { const c = aces(lin(L.hs).map((v) => 0.12 * v * L.hi / Math.PI), L.exp); return 255 * linearToSrgb(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]); };
  const dusk = seen(LIGHTS.dusk), was = seen({ ...LIGHTS.dusk, hi: 0.8, exp: 1.25 }); assert.ok(dusk > was * 1.4 && dusk > seen(LIGHTS.day) * 0.6, `${dusk.toFixed(0)}, was ${was.toFixed(0)}, by day ${seen(LIGHTS.day).toFixed(0)}`);
  assert.ok(dusk < seen(LIGHTS.day) && seen(LIGHTS.night) < dusk);
});

// a lamp at the origin 1.7 m up, aimed like the Headlamp aims it on flat ground facing -z
function flatLamp() {
  const h = new Headlamp();
  h.update({ x: 0, y: 0, z: 0 }, 0, () => 0, 1, 1 / 60);
  return { P: [LAMP_P[0], LAMP_P[1], LAMP_P[2]], A: [LAMP_A[0], LAMP_A[1], LAMP_A[2]], R: [LAMP_R[0], LAMP_R[1], LAMP_R[2]], h };
}
const UP = [0, 1, 0];
test('the helmet lamp: aimed at the ground ahead, wide across the trail, no blow-out at the front wheel', () => {
  const { P, A, R } = flatLamp();
  near(P[1], LAMP.HEAD, 1e-6, 'on the helmet');
  // the axis hits the ground AHEAD m in front
  const t = -P[1] / A[1]; near(P[2] + A[2] * t, -(LAMP.AHEAD), 1e-6, 'aim point'); near(R[0], 1, 1e-9, 'right is +x when facing -z');
  const g = (x, z) => lampLight(P, A, R, [x, 0, z], UP, LAMP.POWER);
  const aim = g(0, -LAMP.AHEAD);
  // the trail lit across: 1.5 m either side at 10 m still well lit
  assert.ok(g(1.5, -10) > g(0, -10) * 0.7 && g(-1.5, -10) > g(0, -10) * 0.7, 'wide beam');
  near(g(1.5, -10), g(-1.5, -10), 1e-9, 'symmetric');
  // close in: bright but not blinding (within 3x of the aim spot); round the bike a soft pool, dimmer than the beam, gone soon
  for (const z of [-2, -3, -5, -8]) assert.ok(g(0, z) < aim * 3, `no hot spot at ${-z} m: ${g(0, z)} vs ${aim}`);
  for (const [x, z] of [[0, 1], [0, 2], [2, 0], [-2, 0], [2, 2]]) assert.ok(g(x, z) > aim * 0.15 && g(x, z) < aim * 0.8, `the ground beside the bike shows: ${(g(x, z) / aim).toFixed(2)} of the beam's`);
  assert.ok(g(0, 15) < aim * 0.01, 'but it is no floodlight'); let last = g(0, 0); for (let z = 0.25; z < 30; z += 0.25) { const v = g(0, z); assert.ok(v <= last + 1e-12, 'fading evenly'); last = v; }
  // even ground light from 3 m out to the aim spot (a cut-off beam), then the reach: 30 m out still lit
  for (const z of [3, 5, 8, 12]) { const k = g(0, -z) / aim; assert.ok(k > 0.8 && k < 2, `even at ${z} m: ${k}`); }
  assert.ok(g(0, -30) > aim * 0.15, `reach ${g(0, -30) / aim}`);
  assert.equal(g(0, -(LAMP.RANGE + 1)), 0);
  // narrow up and down: tree crowns 8 m up at 15 m stay dark next to the trail
  assert.ok(lampBeam(P, A, R, [0, 8, -15]) < lampBeam(P, A, R, [0, 0, -15]) * 0.05, 'crowns not floodlit');
  // a wall square on to the beam takes more than the ground at a glance (Lambert)
  assert.ok(lampLight(P, A, R, [0, 0.5, -10], [0, 0, 1], LAMP.POWER) > g(0, -10));
  // ... but never so much that it burns out: a jump's steep face or a trunk at any distance stays within 4 times the brightest ground, and
  // more light is still more light
  const face = (d, n) => lampLight(P, A, R, [0, 1, -d], n, LAMP.POWER), top = Math.max(...[3, 5, 8, 10, 12].map((d) => g(0, -d)));
  for (const d of [3, 5, 6, 8, 12]) for (const n of [[0, 0, 1], [0, 0.82, 0.57]]) assert.ok(face(d, n) < top * 4, `${d} m: ${(face(d, n) / top).toFixed(1)} x the ground`);
  for (let e = 0; e < 60; e += 0.5) assert.ok((e + 0.5) * lampEye(e + 0.5) > e * lampEye(e)); near(lampEye(1.3), 1, 1e-9, 'the ground ahead as it was');
});

test('the lamp\'s shader is its JS twin, and it hooks every lit material', () => {
  for (const [k, v] of [['SPILL R', 1 / LAMP.SPILL.R ** 2], ['WIDE', LAMP.WIDE], ['TALL', LAMP.TALL], ['LOW', LAMP.LOW], ['NEAR', LAMP.NEAR], ['EYE', 1 / LAMP.EYE], ['EYE gain', 1 + 1.3 / LAMP.EYE], ['RANGE*RANGE', LAMP.RANGE * LAMP.RANGE]]) assert.ok(LAMP_GLSL.includes(v.toFixed(5)), k);
  const T = { ShaderChunk: { ...THREE.ShaderChunk }, ShaderLib: { lambert: { uniforms: {} }, standard: { uniforms: {} } } };
  if (THREE.ShaderChunk.lights_pars_begin.includes('lampBeam(')) {
    // the scene module already installed it on the real chunks
    assert.ok(THREE.ShaderChunk.lights_fragment_begin.includes('lampBeam( lampV, lampD2 )'));
    assert.equal(THREE.ShaderLib.lambert.uniforms.lampP.value, LAMP_P, 'shared by reference');
  } else {
    assert.equal(installLamp(T), true);
    assert.ok(T.ShaderChunk.lights_fragment_begin.includes('lampBeam( lampV, lampD2 )'));
    assert.equal(T.ShaderLib.lambert.uniforms.lampP.value, LAMP_P);
  }
  const L = THREE.ShaderChunk.lights_fragment_begin;
  assert.ok(L.indexOf('lampBeam(') < L.indexOf('#if defined( RE_IndirectDiffuse )'), 'direct light, before the sky light');
  assert.ok(/if \( lampP\.w > 0\.0 \)/.test(L), 'skipped by day (one uniform test)');
});

test('the lamp\'s aim follows the rider on a spring (no snaps), snaps only on a teleport, off by day', () => {
  const h = new Headlamp();
  h.update({ x: 0, y: 0, z: 0 }, 0, () => 0, 1, 1 / 60);
  // the rider swings 90 degrees in one frame: the beam swings over a few frames, never more than ~15% of the way per 60 Hz frame
  let prev = [...LAMP_A];
  for (let i = 0; i < 60; i++) {
    h.update({ x: 0, y: 0, z: 0 }, Math.PI / 2, () => 0, 1, 1 / 60);
    const turn = Math.acos(Math.min(1, prev.slice(0, 3).reduce((s, v, k) => s + v * LAMP_A[k], 0))) / rad;
    assert.ok(turn < 14, `frame ${i}: ${turn} degrees`); prev = [...LAMP_A];
  }
  assert.ok(LAMP_A[0] < -0.95, 'settled facing -x (yaw 90 degrees left)');
  h.update({ x: 500, y: 0, z: 0 }, 0, () => 0, 1, 1 / 60);
  assert.ok(LAMP_A[2] < -0.95, 'a teleport: aimed at once');
  h.update({ x: 500, y: 0, z: 0 }, 0, () => 0, 0, 1 / 60);
  assert.equal(LAMP_P[3], 0, 'off');
  h.update({ x: 0, y: 0, z: 0 }, 0, () => 0, 0.5, 1 / 60);
  near(LAMP_P[3], LAMP.POWER * 0.5, 1e-3, 'strength from the light');
  h.off();
});

test('stars: a few percent of cells hold one, mostly faint, about a pixel wide at any resolution, gone at the horizon', () => {
  // the cell hash is even: the share of cells with a star matches STARS.SHARE
  let n = 0, faint = 0, N = 200000;
  for (let i = 0; i < N; i++) {
    const d = [Math.sin(i * 0.731) * 0.6, 0.5 + 0.5 * Math.abs(Math.sin(i * 1.37)), Math.cos(i * 0.917) * 0.6], l = Math.hypot(...d);
    const p = d.map((v) => (v / l) * STARS.GRID), c = p.map(Math.floor);
    const v = Math.sin(c[0] * 127.1 + c[1] * 311.7 + c[2] * 74.7) * 43758.5453, has = v - Math.floor(v);
    if (has < STARS.SHARE) { n++; if (Math.pow(has / STARS.SHARE, STARS.POW) * STARS.BRIGHT < 0.5) faint++; }
  }
  near(n / N, STARS.SHARE, STARS.SHARE * 0.15, 'share of cells');
  assert.ok(faint / n > 0.65, `mostly faint: ${faint / n}`);
  // the stars sit on the sky: count those that survive being pushed onto it, over the upper sky (a real dark sky
  // shows ~2,000-3,000 to the eye); and each glows the same number of pixels wide at any resolution
  const seen = new Set(); let kept = 0, onSky = 0;
  for (let i = 0; i < 400000; i++) {
    const u = 2 * Math.PI * ((i * 0.6180339887) % 1), y = (i + 0.5) / 400000, c = Math.sqrt(1 - y * y), d = [c * Math.cos(u), y, c * Math.sin(u)];
    const cell = d.map((v) => Math.floor(v * STARS.GRID)), key = cell.join(',');
    if (seen.has(key)) continue; seen.add(key);
    const v = Math.sin(cell[0] * 127.1 + cell[1] * 311.7 + cell[2] * 74.7) * 43758.5453;
    if (v - Math.floor(v) >= STARS.SHARE) continue;
    onSky++;
    const at = starIn(cell); if (!at) continue;
    kept++;
    const dir = at.map((x) => x / STARS.GRID), peak = starAt(dir, 0.3);
    if (kept < 200 && dir[1] > 0.4) {
      near(starAt(dir, 0.1), peak, peak * 1e-6, 'same peak at any resolution');
      const off = [dir[0] + 2 * 0.3 / STARS.GRID, dir[1], dir[2]], ol = Math.hypot(...off);
      assert.ok(starAt(off.map((x) => x / ol), 0.3) < peak * 0.01, 'a pixel or so wide');
    }
  }
  assert.ok(kept > 1200 && kept < 4000, `stars over the upper sky: ${kept} of ${onSky}`);
  // horizon: none below FADE[0]
  let low = 0;
  for (let i = 0; i < 20000; i++) { const a = i * 0.0031, d = [Math.cos(a), STARS.FADE[0] * 0.5, Math.sin(a)], l = Math.hypot(...d); low += starAt(d.map((v) => v / l)); }
  assert.equal(low, 0);
});

test('rider lights: every rider carries a white lamp and a red rear light on the helmet, glowing only at night', () => {
  const r = buildRider();
  let mesh = null; r.traverse((o) => { if (o.isMesh && o.material === RIDER_LIGHTS) mesh = o; });
  assert.ok(mesh, 'on the rider');
  const P = mesh.geometry.attributes.position, C = mesh.geometry.attributes.color;
  let front = 0, back = 0;
  for (let i = 0; i < P.count; i++) {
    if (C.getX(i) > 0.9 && C.getY(i) > 0.9) { front++; assert.ok(P.getZ(i) < 0, 'white faces forward (-z)'); }
    else { back++; assert.ok(P.getZ(i) > 0.1 && C.getY(i) < 0.1, 'red at the back'); }
  }
  assert.ok(front > 0 && back > 0);
  setRiderLights(1); near(RIDER_LIGHTS.color.r, LIGHT_GLOW.ON, 1e-6, 'on');
  setRiderLights(0); near(RIDER_LIGHTS.color.r, LIGHT_GLOW.OFF, 1e-6, 'off');
});
