// The real stars over each park (src/stars.js, data/stars.bin)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { FAINT, STARP, MILKY_U, STAR_U, packStars, unpackStars, equatorial, skyTurn, turned, tonight, seen, starsFor, loadStars, showStars, turnStars } from '../src/stars.js';
import { sunPosition } from '../src/live.js';

const b = readFileSync(new URL('../data/stars.bin', import.meta.url)), buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), S = unpackStars(buf), rad = Math.PI / 180;
const where = (m, v) => { const d = turned(m, v); return { el: Math.asin(d[1]) / rad, az: (Math.atan2(d[0], -d[2]) / rad + 360) % 360 }; }, near = (a, c, tol, m) => assert.ok(Math.abs(a - c) <= tol, `${m} ${a} vs ${c}`);
// the brightest star within a degree of a place in the sky
const at = (ra, dec) => { const v = equatorial(ra, dec); for (let i = 0; i < S.n; i++) if (v[0] * S.dir[i * 3] + v[1] * S.dir[i * 3 + 1] + v[2] * S.dir[i * 3 + 2] > Math.cos(rad)) return { mag: S.look[i * 2], kelvin: S.look[i * 2 + 1], off: Math.acos(Math.min(1, v[0] * S.dir[i * 3] + v[1] * S.dir[i * 3 + 1] + v[2] * S.dir[i * 3 + 2])) / rad }; };

test('stars: all you can see from a dark place, the brightest first, the famous ones where the almanac has them', () => {
  assert.ok(S.n > 8000 && S.n < 9000, `${S.n}`); for (let i = 1; i < S.n; i++) assert.ok(S.look[i * 2] >= S.look[i * 2 - 2] - 1e-6 && S.look[i * 2] <= FAINT + 0.05);
  // J2000: Sirius, Canopus, Vega, Betelgeuse, Polaris, Antares, Acrux
  for (const [ra, dec, mag, name] of [[101.287, -16.716, -1.46, 'Sirius'], [95.988, -52.696, -0.72, 'Canopus'], [279.235, 38.784, 0.03, 'Vega'], [88.793, 7.407, 0.5, 'Betelgeuse'], [37.955, 89.264, 2.0, 'Polaris'], [247.352, -26.432, 0.96, 'Antares'], [186.65, -63.099, 1.33, 'Acrux']]) { const s = at(ra, dec); near(s.off, 0, 0.03, name); near(s.mag, mag, 0.12, name); }
  assert.ok(at(88.793, 7.407).kelvin < 4000 && at(78.634, -8.202).kelvin > 9000, 'Betelgeuse is red, Rigel blue');
  // Orion's belt: three alike in a row
  const belt = [[83.002, -0.299], [84.053, -1.202], [85.19, -1.943]].map((p) => at(...p)); for (const s of belt) assert.ok(s.off < 0.03 && s.mag < 2.3);
});

test('stars: they stand where they do over a park: Polaris at its latitude due north, and the sky goes round in a sidereal day', () => {
  const t = Date.parse('2026-12-25T05:30:00Z');
  for (const [lat, lon] of [[50.1, -122.95], [34.87, -111.76], [46.2, 6.77]]) { const p = where(skyTurn(lat, lon, t), equatorial(37.955, 89.264)); near(p.el, lat, 0.8, 'Polaris'); assert.ok(p.az < 1.5 || p.az > 358.5, `${p.az}`); }
  const down = where(skyTurn(-36.5, 148.3, t), equatorial(37.955, 89.264)); assert.ok(down.el < -30, 'never seen from Thredbo');
  const m = skyTurn(50.1, -122.95, t), n = skyTurn(50.1, -122.95, t + 86164090), h = skyTurn(50.1, -122.95, t + 3600000); m.flat().forEach((v, i) => near(v, n.flat()[i], 1e-4, 'a sidereal day on')); assert.ok(Math.abs(m[0][0] - h[0][0]) > 0.05);
  // the same turn puts the sun where src/live.js has it (its place among the stars at the March equinox: 0, 0)
  const eq = Date.parse('2025-03-20T09:01:00Z'); for (const [lat, lon] of [[50, 20], [-41, 147], [0, 60]]) { const a = where(skyTurn(lat, lon, eq), [1, 0, 0]), s = sunPosition(lat, lon, eq); near(a.el, s.el, 0.4, 'sun height'); near(Math.cos((a.az - s.az) * rad), 1, 1e-3, 'sun bearing'); }
  // it is a turn, not a mirror
  const [x, y, z] = m, cross = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]; cross.forEach((v, i) => near(v, z[i], 1e-9, 'right-handed'));
});

test('stars: the Night setting shows tonight at half past ten by the sun, wherever the park is', () => {
  for (const lon of [-122.95, 6.77, 148.3, 0]) for (const now of [Date.parse('2026-06-01T03:00:00Z'), Date.parse('2026-12-24T22:00:00Z')]) { const t = tonight(lon, now), local = (t / 3600000 + lon / 15) % 24; near(local, 22.5, 1e-6, `at ${lon}`); assert.ok(Math.abs(t - now) < 86400000); assert.equal(Math.floor((t + lon * 240000) / 86400000), Math.floor((now + lon * 240000) / 86400000), 'the same date there'); }
});

test('stars: packed and read back to a hundredth of a degree; a bright one looks brighter, but not a hundred times', () => {
  const some = [{ ra: 0, dec: -90, mag: -1.46, kelvin: 3000 }, { ra: 359.999, dec: 12.345, mag: 6.5, kelvin: 25000 }, { ra: 123.456, dec: -45.6, mag: 3.21, kelvin: 5800 }], r = unpackStars(packStars(some).buffer);
  some.forEach((s, i) => { const v = equatorial(s.ra, s.dec), d = r.dir.slice(i * 3, i * 3 + 3); assert.ok(Math.hypot(v[0] - d[0], v[1] - d[1], v[2] - d[2]) < 1.8e-4); near(r.look[i * 2], s.mag, 0.017, 'mag'); near(r.look[i * 2 + 1], s.kelvin, 50, 'kelvin'); });
  near(seen(2), 1, 1e-9, 'the Plough'); near(seen(2) / seen(7), 100 ** STARP.EYE, 1e-6, 'five magnitudes'); assert.ok(seen(FAINT) * STARP.GLOW > 0.3);
});

test('stars: nothing is drawn or downloaded by day; at night both skies show them, sent for once; a failed download is tried again', async () => {
  const A = new THREE.Scene(), B = new THREE.Scene(), a = starsFor(A), c = starsFor(B), sky = { stars: { value: 0 }, cloud: { value: 0.3 }, time: { value: 5 }, post: { value: 1 } }, dome = new THREE.Vector3(10, 0, 20), moon = new THREE.Vector3(0, 1, 0), was = globalThis.fetch; let asked = 0;
  globalThis.fetch = async (u) => { asked++; assert.equal(u, 'data/stars.bin'); return asked === 1 ? { ok: false, status: 500 } : { ok: true, arrayBuffer: async () => buf }; };
  try {
    showStars(sky, dome, moon, 2); assert.equal(asked, 0); assert.ok(!a.visible && !c.visible);
    sky.stars.value = 1; showStars(sky, dome, moon, 2); await new Promise((r) => setTimeout(r, 5)); assert.ok(!a.visible); showStars(sky, dome, moon, 2); await loadStars(); showStars(sky, dome, moon, 2); assert.equal(asked, 2); assert.ok(a.visible && c.visible && a.geometry === c.geometry && a.geometry.getAttribute('position').count === S.n);
    assert.deepEqual([STAR_U.level.value, STAR_U.ratio.value, STAR_U.dome.value.x, STAR_U.post.value], [1, 2, 10, 1]); sky.stars.value = 0; showStars(sky, dome, moon, 2); assert.ok(!a.visible);
  } finally { globalThis.fetch = was; }
});

test('the Milky Way lies through Cygnus and the Archer, its bright middle there; not through the Lion', () => {
  const t = Date.parse('2026-07-15T06:00:00Z'); turnStars(38.6, -109.5, t); const m = skyTurn(38.6, -109.5, t), P = MILKY_U.milkyPole.value, C = MILKY_U.milkyCore.value, off = (ra, dec) => Math.abs(P.dot(new THREE.Vector3(...turned(m, equatorial(ra, dec)))));
  assert.ok(off(310.36, 45.28) < 0.1, 'Deneb'); assert.ok(off(266.4, -28.9) < 0.01, 'the middle'); assert.ok(off(152.09, 11.97) > 0.6, 'Regulus'); near(P.length(), 1, 1e-6, 'pole'); assert.ok(Math.abs(P.dot(C)) < 0.01);
});
