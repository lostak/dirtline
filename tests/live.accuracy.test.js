// Live light (src/live.js): the real sun's position, the presets it blends, and the weather it follows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sunPosition, sunDir, sunMix, blendLights, liveLight, rainy, snowy, grey, LIVE, fetchWeather } from '../src/live.js';
import { LIGHTS } from '../src/scene.js';

const WH = [50.1163, -122.9574];   // Whistler village
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (±${tol})`);

test('sun position: noon heights at the solstices, the equinox at the equator, sunrise and sunset', () => {
  // local solar noon: 90 - lat ± 23.44, due south
  let p = sunPosition(...WH, Date.parse('2026-06-21T20:13:00Z'));
  near(p.el, 90 - 50.1163 + 23.44, 0.3, 'June noon'); near(p.az, 180, 1.5, 'June noon bearing');
  p = sunPosition(...WH, Date.parse('2026-12-21T20:08:00Z'));
  near(p.el, 90 - 50.1163 - 23.44, 0.3, 'December noon'); near(p.az, 180, 1.5, 'December noon bearing');
  near(sunPosition(0, 0, Date.parse('2026-03-20T12:07:00Z')).el, 90, 0.5, 'equinox at the equator');
  // Whistler, Dec 20 2026: sunrise 08:05 PST, sunset 16:15 PST (published tables); the disc's top then is at -0.83°
  near(sunPosition(...WH, Date.parse('2026-12-20T16:05:00Z')).el, -0.83, 0.6, 'sunrise');
  near(sunPosition(...WH, Date.parse('2026-12-21T00:15:00Z')).el, -0.83, 0.6, 'sunset');
  // morning sun in the south-east, afternoon in the south-west
  const am = sunPosition(...WH, Date.parse('2026-12-20T18:00:00Z')), pm = sunPosition(...WH, Date.parse('2026-12-20T23:00:00Z'));
  assert.ok(am.az > 120 && am.az < 180 && pm.az > 180 && pm.az < 240, `${am.az} ${pm.az}`);
});

test('sun direction in world axes (x east, z south) and never below the floor', () => {
  const d = sunDir(30, 180);            // due south, 30 degrees up
  near(d[0], 0, 1e-9, 'x'); near(d[1], 0.5, 1e-9, 'y'); near(d[2], Math.cos(Math.PI / 6), 1e-9, 'z (south is +z)');
  const w = sunDir(10, 270);            // west
  assert.ok(w[0] < -0.9 && Math.abs(w[2]) < 1e-9);
  near(sunDir(-10, 200)[1], Math.sin(LIVE.MIN_EL * Math.PI / 180), 1e-9, 'after sunset: kept at the floor');
  near(Math.hypot(...sunDir(17, 133)), 1, 1e-9, 'unit');
});

test('presets by the sun\'s height: day, golden hour, dusk, night, smooth between', () => {
  assert.deepEqual(sunMix(40), { day: 1, golden: 0, dusk: 0, night: 0 });
  assert.deepEqual(sunMix(8), { day: 0, golden: 1, dusk: 0, night: 0 });
  assert.deepEqual(sunMix(-3), { day: 0, golden: 0, dusk: 1, night: 0 });
  near(sunMix(-7.5).night, 0.5, 1e-9, 'half night half way to nautical dusk');
  assert.deepEqual(sunMix(-20), { day: 0, golden: 0, dusk: 0, night: 1 });
  for (let e = -20; e < 40; e += 0.25) { const a = sunMix(e), b = sunMix(e + 0.25); const s = a.day + a.golden + a.dusk + a.night; near(s, 1, 1e-9, 'sums to 1');
    assert.ok(Math.abs(a.day - b.day) < 0.03 && Math.abs(a.golden - b.golden) < 0.05 && Math.abs(a.dusk - b.dusk) < 0.05 && Math.abs(a.night - b.night) < 0.05, `no jump at ${e}`); }
});

test('blending presets: colours and numbers weighted, a half-half mix in the middle', () => {
  const m = blendLights([[{ c: '#000000', n: 0, a: [0, 2] }, 0.5], [{ c: '#ffffff', n: 2, a: [2, 4] }, 0.5]]);
  assert.equal(m.c, '#808080'); assert.equal(m.n, 1); assert.deepEqual(m.a, [1, 3]);
  // a preset without a key (no mist on a clear day) counts as none of it
  assert.deepEqual(blendLights([[LIGHTS.day, 0.5], [LIGHTS.golden, 0.5]]).mist, LIGHTS.golden.mist.map((v) => v / 2));
});

test('live light: the real sun, the nearest preset\'s name, clouds and rain from the weather', () => {
  const noon = Date.parse('2026-06-21T20:13:00Z'), pm = Date.parse('2026-12-20T23:00:00Z'), night = Date.parse('2026-12-21T06:00:00Z');
  let r = liveLight(LIGHTS, ...WH, noon);
  assert.equal(r.name, 'day'); assert.equal(r.L.si, LIGHTS.day.si);
  near(r.L.dir[1], Math.sin(63.3 * Math.PI / 180), 0.01, 'the real sun height');
  r = liveLight(LIGHTS, ...WH, pm);
  assert.equal(r.name, 'golden', `sun ${r.el}`);
  assert.ok(r.L.dir[0] < 0 && r.L.dir[2] > 0, 'from the south-west');
  r = liveLight(LIGHTS, ...WH, night);
  assert.equal(r.name, 'night', `sun ${r.el}`); assert.equal(r.L.wet, 0); assert.equal(r.L.lamp, 1); assert.equal(r.L.stars, 1);
  // dusk: the sun just down (find the moment it's 5 degrees under)
  let t = pm; while (sunPosition(...WH, t).el > -5) t += 60000;
  r = liveLight(LIGHTS, ...WH, t);
  assert.equal(r.name, 'dusk'); assert.ok(r.L.lamp > 0 && r.L.lamp < 0.5, `the lamp coming on: ${r.L.lamp}`);
  // cloud: overcast past CLOUDY[1]; light cloud changes nothing
  assert.equal(liveLight(LIGHTS, ...WH, noon, { code: 3, cloud: 95 }).name, 'overcast');
  assert.equal(liveLight(LIGHTS, ...WH, noon, { code: 1, cloud: 30 }).L.si, LIGHTS.day.si);
  const half = liveLight(LIGHTS, ...WH, noon, { code: 2, cloud: (LIVE.CLOUDY[0] + LIVE.CLOUDY[1]) / 2 }).L.si;
  near(half, (LIGHTS.day.si + LIGHTS.overcast.si) / 2, 1e-6, 'half way to overcast');
  // rain codes: rain (wet trails and all)
  const rain = liveLight(LIGHTS, ...WH, noon, { code: 63, cloud: 100 });
  assert.equal(rain.name, 'rain'); assert.equal(rain.L.wet, 1); assert.equal(rain.L.rain, 1);
  assert.ok(rainy(61) && rainy(81) && rainy(95) && !rainy(3) && !rainy(71) && grey(45) && grey(73));
  // the sun moves in steps (each step redraws the shadows): within a step the light is the same
  const a = liveLight(LIGHTS, ...WH, pm), b = liveLight(LIGHTS, ...WH, pm + 20000);
  assert.deepEqual(a.L.dir, b.L.dir);
});

test('weather: Open-Meteo current conditions, and nothing (clear by the clock) when it fails', async () => {
  const real = globalThis.fetch;
  try {
    let asked = '';
    globalThis.fetch = async (u) => { asked = u; return { ok: true, json: async () => ({ current: { weather_code: 61, cloud_cover: 88 } }) }; };
    assert.deepEqual(await fetchWeather(...WH), { code: 61, cloud: 88 });
    assert.match(asked, /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?latitude=50\.116&longitude=-122\.957&current=weather_code,cloud_cover,snow_depth$/);
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ current: { weather_code: 73, cloud_cover: 100, snow_depth: 0.42 } }) });
    assert.deepEqual(await fetchWeather(...WH), { code: 73, cloud: 100, snow: 0.42 }); assert.ok(snowy(73) && snowy(86) && !snowy(61) && !snowy(3));
    globalThis.fetch = async (u) => (/snow_depth/.test(u) ? { ok: false, status: 400 } : { ok: true, status: 200, json: async () => ({ current: { weather_code: 3, cloud_cover: 60 } }) });
    assert.deepEqual(await fetchWeather(...WH), { code: 3, cloud: 60 }, 'the sky, where no snow depth is to be had');
    globalThis.fetch = async () => { throw new Error('offline'); };
    assert.equal(await fetchWeather(...WH), null);
    globalThis.fetch = async () => ({ ok: false });
    assert.equal(await fetchWeather(...WH), null);
  } finally { globalThis.fetch = real; }
});
