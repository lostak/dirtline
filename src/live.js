// Live light: the sun where it really is over the place you ride, right now, and the weather there. Ride Whistler
// at 4 pm in December and the sun is low in the south-west, the valley already in the mountains' shadow; ride it
// in the rain and it rains. Built from the light presets (src/scene.js LIGHTS): the sun's height blends day ->
// golden hour -> dusk, the sky's cloud blends toward overcast, and rain is rain. The sun's direction is the real
// one (azimuth and height, kept at least a few degrees up so there is light to ride by after sunset).
// sunPosition is NOAA's low-precision solar position (good to ~0.1 degree for this century). Pure (tested).

import { moonPosition, nightLight, moonSide } from './night.js';
import { thundery, stormy } from './storm.js';

const rad = Math.PI / 180;
// the sun's height above the horizon and its compass bearing (degrees; 0 north, 90 east) at (lat, lon), time t (ms UTC)
export function sunPosition(lat, lon, t) {
  const n = t / 86400000 + 2440587.5 - 2451545.0;            // days since J2000.0
  const L = (280.46 + 0.9856474 * n) % 360, g = ((357.528 + 0.9856003 * n) % 360) * rad;
  const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, eps = (23.439 - 0.0000004 * n) * rad;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)), dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
  const ha = ((gmst + lon / 15) * 15) * rad - ra, phi = lat * rad;
  const el = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha));
  let az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha)) / rad;
  if (az < 0) az += 360;
  return { el: el / rad, az };
}
// world direction toward the sun (x east, y up, z south), height clamped to at least minEl degrees
export function sunDir(el, az, minEl = LIVE.MIN_EL) {
  const e = Math.max(minEl, el) * rad, a = az * rad;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
}
export const LIVE = {
  DAY: 28, GOLDEN: [14, 4], DUSK: -3,   // degrees: full day above DAY; golden from GOLDEN[0] to [1]; dusk by DUSK
  NIGHT: -12,                           // degrees: full night (the moon and stars, the lamp on) by nautical dusk
  MIN_EL: 4,                            // the light never comes from lower than this (twilight still lights the land)
  CLOUDY: [50, 90],                     // % cloud cover: from clear sky to overcast between these
  STEP: 0.5,                            // degrees: the sun moves in steps this size (each step redraws the shadows)
  REFRESH: 30000, WEATHER: 15 * 60000,  // ms between light updates / weather reads
};
// WMO weather codes (Open-Meteo): rain, showers, drizzle, thunder -> rain; snow and fog read as overcast
export const rainy = (code) => (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;
export const snowy = (code) => (code >= 71 && code <= 77) || code === 85 || code === 86;
export const grey = (code) => code === 45 || code === 48 || (code >= 71 && code <= 77) || code === 85 || code === 86;

// weights of the presets for a sun height (clear sky): { day, golden, dusk, night } summing to 1
export function sunMix(el) {
  const z = { day: 0, golden: 0, dusk: 0, night: 0 };
  if (el >= LIVE.DAY) return { ...z, day: 1 };
  if (el >= LIVE.GOLDEN[0]) { const t = (LIVE.DAY - el) / (LIVE.DAY - LIVE.GOLDEN[0]); return { ...z, day: 1 - t, golden: t }; }
  if (el >= LIVE.GOLDEN[1]) return { ...z, golden: 1 };
  if (el >= LIVE.DUSK) { const t = (LIVE.GOLDEN[1] - el) / (LIVE.GOLDEN[1] - LIVE.DUSK); return { ...z, golden: 1 - t, dusk: t }; }
  if (el >= LIVE.NIGHT) { const t = (LIVE.DUSK - el) / (LIVE.DUSK - LIVE.NIGHT); return { ...z, dusk: 1 - t, night: t }; }
  return { ...z, night: 1 };
}

// colours: '#rrggbb' mixed in sRGB (close enough for a blend between presets)
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const toHex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
// a weighted blend of presets: parts [[preset, weight], ...]
export function blendLights(parts) {
  const out = {}, keys = new Set();
  for (const [p] of parts) for (const k of Object.keys(p)) keys.add(k);
  for (const k of keys) {
    const vals = parts.map(([p, w]) => [p[k], w]);
    const v0 = vals.find(([v]) => v !== undefined)[0];
    if (typeof v0 === 'string' && v0[0] === '#') out[k] = toHex([0, 1, 2].map((i) => vals.reduce((s, [v, w]) => s + (v !== undefined ? hex(v)[i] : hex(v0)[i]) * w, 0)));
    else if (Array.isArray(v0)) out[k] = v0.map((_, i) => vals.reduce((s, [v, w]) => s + (v ? v[i] : 0) * w, 0));
    else if (typeof v0 === 'number') out[k] = vals.reduce((s, [v, w]) => s + (v ?? 0) * w, 0);
  }
  return out;
}

// The live light: LIGHTS (the presets), where and when, and the weather ({ code, cloud } or null: clear by the
// clock alone). Returns { L (a preset-like object for setLight), name (the nearest preset, for what keys on it) }.
export function liveLight(LIGHTS, lat, lon, t, weather = null) {
  const p = sunPosition(lat, lon, t);
  // the sun in steps (each new direction redraws the mountains' and trees' shadows)
  const el = Math.round(p.el / LIVE.STEP) * LIVE.STEP, az = Math.round(p.az / LIVE.STEP) * LIVE.STEP;
  const m = sunMix(el);
  // after dark: the real moon (stepped like the sun), how full it is, and where
  let night = LIGHTS.night, moon = null;
  if (m.night > 0 && LIGHTS.night) {
    const mp = moonPosition(lat, lon, t);
    moon = { el: Math.round(mp.el / LIVE.STEP) * LIVE.STEP, az: Math.round(mp.az / LIVE.STEP) * LIVE.STEP, illum: Math.round(mp.illum * 100) / 100 };
    night = nightLight(LIGHTS.night, moon, (e, a) => sunDir(e, a, 0));
    night.phase = [moon.illum, moonSide(sunDir(mp.el, mp.az, 0), sunDir(p.el, p.az, -90))];   // the lit side faces the sun
  }
  // the light's direction: the sun's, turning to the moon's (or overhead) as night falls
  const sd = sunDir(el, az), nw = night ? m.night : 0;
  const mix = night ? sd.map((v, i) => v * (1 - nw) + night.dir[i] * nw) : sd, ml = Math.hypot(...mix) || 1;
  const dir = mix.map((v) => v / ml);
  if (weather && rainy(weather.code)) {
    // rain by day, rain at night (the rain's flat light dimmed to the night's, the lamp on)
    const storm = thundery(weather.code), R = { ...(storm ? stormy(LIGHTS.rain) : LIGHTS.rain), dir: [dir[0] * 0.3, 0.9, dir[2] * 0.3] };
    if (!(nw > 0)) return { L: R, name: 'rain', el, az, moon, storm };
    const L = blendLights([[R, 1 - nw], [{ ...night, disc: 0, stars: 0 }, nw]]);
    L.dir = R.dir; L.wet = 1; L.rain = 1; L.cloud = 1;
    return { L, name: nw > 0.5 ? 'night' : 'rain', el, az, moon, storm };
  }
  let parts = [[LIGHTS.day, m.day], [LIGHTS.golden, m.golden], [LIGHTS.dusk, m.dusk], [night, nw]].filter(([P, w]) => P && w > 0);
  const cover = weather ? (grey(weather.code) ? 100 : weather.cloud ?? 0) : 0;
  const oc = Math.max(0, Math.min(1, (cover - LIVE.CLOUDY[0]) / (LIVE.CLOUDY[1] - LIVE.CLOUDY[0])));
  // overcast by day; under cloud at dusk it's still dusk, only greyer; at night cloud hides the moon and stars
  const ow = oc * (1 - (m.dusk + nw) * 0.6);
  if (ow > 0) parts = [...parts.map(([P, w]) => [P, w * (1 - ow)]), [LIGHTS.overcast, ow]];
  const L = blendLights(parts);
  L.dir = dir;
  // the clear sky's colours are those of the sun where it is (src/sky.js), down to some way under the horizon
  L.airK = parts.reduce((s, [P, w]) => s + (P.air ? w : 0), 0); if (L.airK > 0) L.air = [Math.max(-4, el), L.air[1] / L.airK]; else delete L.air;
  // at night: the lamp and the night sky don't dim under cloud (only the moon and stars hide)
  if (nw > 0) { L.phase = night.phase || [1, 1]; L.lamp = (night.lamp || 0) * nw; L.night = (night.night || 0) * nw; L.stars = (night.stars || 0) * nw * (1 - oc); L.disc = (L.disc ?? 0) * (1 - oc); if (oc > 0) L.si *= 1 - oc * 0.8; }
  // no rain or wet ground unless it's raining (presets without them count as 0)
  L.wet = 0; L.rain = 0;
  const top = parts.reduce((a, b) => (b[1] > a[1] ? b : a));
  const name = top[0] === night ? 'night' : Object.keys(LIGHTS).find((k) => LIGHTS[k] === top[0]) || 'day';
  return { L, name, el, az, moon };
}
// Open-Meteo's current weather for a spot (free, no key): { code, cloud } or null
export async function fetchWeather(lat, lon, ms = 5000) {
  const c = new AbortController(), timer = setTimeout(() => c.abort(), ms);
  try {
    const ask = (what) => fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=${what}`, { signal: c.signal });
    let r = await ask('weather_code,cloud_cover,snow_depth'); if (r.status === 400) r = await ask('weather_code,cloud_cover');   // (no snow known there: the sky all the same)
    if (!r.ok) return null;
    const j = await r.json(), cur = j && j.current;
    return cur && Number.isFinite(cur.weather_code) ? { code: cur.weather_code, cloud: Number(cur.cloud_cover) || 0, ...(Number.isFinite(cur.snow_depth) ? { snow: cur.snow_depth } : {}) } : null;
  } catch { return null; } finally { clearTimeout(timer); }
}
