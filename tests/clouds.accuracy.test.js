// The sky's clouds: ray marched while you ride (src/cloudmarch.js), made of billows and a veil painted by src/cloudpaint.js, worn by src/clouds.js.
// (What comes out of the marching itself is looked at in tests/browser/sky.smoke.mjs: it takes a graphics card.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { CLOUDP, paintBillow, paintVeil } from '../src/cloudpaint.js';
import { CLOUD_U, CLOUD_SKY_GLSL, SKYC, deckTone, growClouds, fadeClouds, heaps } from '../src/clouds.js';
import { CloudMarch, DECK, MARCH, RIM, VOL_U, VOLUME_GLSL, deckOf, fromMap, tilesOf, toMap, upOf } from '../src/cloudmarch.js';
import { CLOUD, CLOUDS, CLOUD_AT, driftClouds, setClouds, shadeOff } from '../src/cloudshade.js';

const mean = (a) => a.reduce((t, v) => t + v, 0) / a.length, near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''} ${a} vs ${b}`), deg = 180 / Math.PI;
const dirOf = (az, el) => [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];

test('clouds: every bit of sky has its place in the round picture and comes back from it, and the shader puts it at the same one', () => {
  for (let el = 0.03; el < 1.56; el += 0.09) for (let az = 0; az < 6.2; az += 0.7) {
    const d = dirOf(az, el), q = deckOf(d), m = toMap(...q), b = fromMap(...m); near(b[0], q[0], 1e-9 * (1 + Math.abs(q[0]))); near(b[1], q[1], 1e-9 * (1 + Math.abs(q[1]))); near(upOf(...q), d[1], 1e-9, 'how high it is');
    const r = Math.hypot(...m); assert.ok(r < RIM, `${(el * deg).toFixed(1)} degrees up is ${r.toFixed(3)} out`); const k = 0.5 / (1 + Math.sqrt(1 + q[0] ** 2 + q[1] ** 2)); near(q[0] * k + 0.5, m[0] * 0.5 + 0.5, 1e-12);
  }
  assert.ok(VOLUME_GLSL.includes('return q * (0.5 / (1.0 + sqrt(1.0 + dot(q, q)))) + 0.5;') && VOLUME_GLSL.includes(`d.xz / (d.y + ${DECK.LIFT.toFixed(5)})`));
  // dots to a degree: enough where you look, low over the hills, as many across as up
  const at = (az, el) => toMap(...deckOf(dirOf(az, el))).map((v) => v * MARCH.SIZE.low / 2), far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * 1;
  for (const el of [0.15, 0.3, 0.5]) { const up = far(at(1, el), at(1, el + 1 / deg)), across = far(at(1, el), at(1 + 1 / deg / Math.cos(el), el)); assert.ok(up > 5 && across > 5 && up / across > 0.7 && up / across < 1.4, `${el}: ${up.toFixed(1)} up, ${across.toFixed(1)} across`); }
});

test('clouds: the tiles cover all the sky once and little else, those in front of you first', () => {
  for (const size of new Set(Object.values(MARCH.SIZE))) {
    const T = tilesOf(size), n = size / MARCH.TILE, has = new Set(T.map(([x, y]) => `${x},${y}`)); assert.equal(has.size, T.length); assert.ok(Number.isInteger(n));
    for (let el = 0.03; el < 1.57; el += 0.02) for (let az = 0; az < 6.28; az += 0.03) { const m = toMap(...deckOf(dirOf(az, el))).map((v) => Math.floor((v * 0.5 + 0.5) * n) * MARCH.TILE); assert.ok(has.has(m.join()), `${el} ${az}`); }
    assert.ok(T.length < n * n * 0.85, `${T.length} of ${n * n}`);
  }
  for (const yaw of [0, 1.1, -2.4]) { const T = tilesOf(1024, yaw), way = ([x, y]) => { const a = (x + 32) / 512 - 1, b = (y + 32) / 512 - 1; return (-Math.sin(yaw) * a - Math.cos(yaw) * b) / Math.hypot(a, b); }; assert.equal(T.length, tilesOf(1024).length); assert.ok(T.slice(0, 40).every((t) => way(t) > 0.5), 'ahead'); assert.ok(T.slice(-40).every((t) => way(t) < 0), 'behind'); }
});

test('clouds: the billows tile every way, use all of 0 to 1 and are lumps, not fog', () => {
  const n = CLOUDP.CUBE, px = paintBillow(); assert.equal(px.length, n ** 3 * 2);
  for (const c of [0, 1]) {
    const at = (x, y, z) => px[(z * n * n + y * n + x) * 2 + c] / 255, all = Array.from({ length: n ** 3 / 7 | 0 }, (_, i) => px[i * 14 + c] / 255).sort((a, b) => a - b); near(mean(all), 0.5, 0.08); assert.ok(all[all.length * 0.05 | 0] < 0.2 && all[all.length * 0.95 | 0] > 0.8);
    let edge = 0, inside = 0; for (let a = 0; a < n; a++) for (let b = 0; b < n; b += 3) { edge += Math.abs(at(0, a, b) - at(n - 1, a, b)) + Math.abs(at(a, 0, b) - at(a, n - 1, b)) + Math.abs(at(a, b, 0) - at(a, b, n - 1)); inside += Math.abs(at(30, a, b) - at(31, a, b)) + Math.abs(at(a, 30, b) - at(a, 31, b)) + Math.abs(at(a, b, 30) - at(a, b, 31)); } assert.ok(edge < inside * 1.4, `${edge} ${inside}`);
  }
});

test('clouds: the shade on the hills is that of the clouds you see: beside them, away from the sun, and it goes with them', () => {
  for (const dir of [[-0.45, 0.62, 0.64], [0.42, 0.62, 0.66], [0.3, 0.9, -0.2]]) {
    setClouds(0.55, true, dir); const g = [1234, -777], over = [g[0] + dir[0] / dir[1] * CLOUDS.BASE, g[1] + dir[2] / dir[1] * CLOUDS.BASE];      // the spot on the deck that stands between this ground and the sun
    for (const t of [0, 40]) { driftClouds(t); near(g[0] + CLOUD[0], over[0] + CLOUD_AT.x, 0.02, 'east'); near(g[1] + CLOUD[1], over[1] + CLOUD_AT.z, 0.02, 'south'); }
    near(CLOUD_AT.edge, 1 - CLOUD[2] - CLOUDS.EDGE, 1e-6, 'and a cloud begins where its shade does');
  }
  assert.equal(DECK.BASE, CLOUDS.BASE); near(Math.hypot(...shadeOff([1, 0.02, 0])), CLOUDS.REACH, 1e-6, 'a sun on the horizon does not throw it over the edge of the world');
});

// a graphics card that only writes down what it is asked for
const card = () => { const C = { target: null, autoClear: true, log: [], getRenderTarget: () => C.target, setRenderTarget: (t) => { C.target = t; }, render: () => { const s = C.target.scissor; C.log.push([C.target, C.target.scissorTest ? `${s.x},${s.y}` : 'where']); } }; return C; };
const start = async (tier = 'low') => { const m = new CloudMarch(), C = card(), now = { x: 0, z: 0, sun: new THREE.Vector3(0.3, 0.7, 0.2).normalize(), edge: 0.5, time: 0, yaw: 0, tier }; VOL_U.volK.value.set(0, 0); m.grow(new Uint8Array(16), 2); const go = (n, dt = 1 / 60, move) => { let most = 0; for (let i = 0; i < n; i++) { const was = m.marched; now.time += dt; if (move) move(now, dt); m.tend(C, now, dt); most = Math.max(most, m.marched - was); assert.equal(C.target, null); assert.equal(C.autoClear, true); } return most; }; go(1); await new Promise((r) => setTimeout(r)); return { m, C, now, go }; };

test('clouds: the first picture is quick, then it is a tile a frame at most, and nothing at all while nothing changes', async () => {
  const { m, C, now, go } = await start(), all = tilesOf(MARCH.SIZE.low).length, K = VOL_U.volK.value; assert.equal(K.x, 0, 'a plain sky until it is there');
  assert.equal(go(1 + Math.ceil(all / MARCH.FIRST)), MARCH.FIRST); assert.equal(m.marched, all); assert.equal(m.shown, 0); assert.equal(new Set(C.log.filter((l) => l[1] !== 'where').map((l) => l[1])).size, all); go(60 * MARCH.QUICK + 5); assert.equal(K.x, 1); assert.equal(K.y, 0);
  // standing still: the wind alone. Never two tiles, none on most frames
  const was = m.marched, frames = 60 * 60; assert.equal(go(frames), 1); const share = (m.marched - was) / frames; assert.ok(share > 0.05 && share < 0.25, `a tile on ${(share * 100).toFixed(0)} % of the frames`); assert.ok(now.time > 60);
});

test('clouds: a picture is never drawn into while it is seen, and one fades into the other without a jump', async () => {
  const { m, C, go } = await start('medium'), K = VOL_U.volK.value; let last = 0, both = 0, swaps = 0, shown = -1;
  go(3000, 1 / 60, (now, dt) => { now.x += 12 * dt; if (m.shown >= 0 && shown >= 0) { const seen = [K.y < 1 && m.maps[0], K.y > 0 && m.maps[1]].filter(Boolean); if (seen.length === 2) both++; for (const [t] of C.log.splice(0)) assert.ok(!seen.includes(t), 'drawn into while seen'); assert.ok(Math.abs(K.y - last) < 0.02 || K.x < 1); last = K.y; } else C.log.length = 0; if (m.shown !== shown) { shown = m.shown; swaps++; } });
  assert.ok(swaps >= 3 && both > 300, `${swaps} pictures, ${both} frames of fading`);
});

test('clouds: between two pictures they go along with the wind and your ride as a deck that high does', async () => {
  const { m, now, go } = await start(); go(200); const V = VOL_U.volAt.value, d = dirOf(0.4, 0.5), q = deckOf(d), p = [now.x + q[0] * DECK.BASE, now.z + q[1] * DECK.BASE]; now.x += 90; now.z -= 40; go(1);
  // the same spot of cloud, seen from where you are now, is read at the same place of the picture
  const q2 = [(p[0] - now.x) / DECK.BASE, (p[1] - now.z) / DECK.BASE], a = toMap(q2[0] + V.x, q2[1] + V.y), b = toMap(...q); near(a[0], b[0], 1e-9); near(a[1], b[1], 1e-9); assert.equal(m.shown, 0);
});

test('clouds: another light, a leap or another quality is caught up with soon, and the old clouds stay up until then', async () => {
  const { m, now, go } = await start(), K = VOL_U.volK.value, V = VOL_U.volAt.value; go(300); assert.equal(m.due(now), null);
  now.sun = new THREE.Vector3(-0.7, 0.2, 0.6).normalize(); assert.equal(m.due(now), 'sudden'); assert.equal(go(20), MARCH.HURRY); assert.equal(m.shown, 0); assert.equal(K.x, 1); go(60); assert.equal(m.shown, 1); go(60 * 2); assert.equal(K.y, 1);
  now.x += 9000; go(1); assert.ok(Math.hypot(V.z, V.w) < 0.01, 'put back at the start: the clouds over you come along'); go(100); assert.equal(m.shown, 0); go(200); assert.equal(m.due(now), null);
  now.tier = 'high'; go(1); assert.equal(m.maps[m.shown].width, MARCH.SIZE.low); assert.equal(K.x, 1); go(400); assert.equal(m.maps[m.shown].width, MARCH.SIZE.high); assert.equal(m.due(now), null);
  now.edge += 0.2; assert.equal(m.due(now), 'sudden'); m.lost(); assert.equal(K.x, 0); assert.equal(m.due(now), 'first');
});

test('clouds: the finer noise frays an edge and leaves clear sky clear and the middle solid', () => {
  const line = CLOUD_SKY_GLSL.match(/p\.a = clamp\(p\.a \+ fray \* ([\d.]+) \* p\.a \* \(1\.0 - p\.a\), 0\.0, 1\.0\)/); assert.ok(line); assert.equal(+line[1], SKYC.TEAR);
  const torn = (a, n) => Math.max(0, Math.min(1, a + (n - 0.5) * SKYC.TEAR * a * (1 - a))); for (const n of [0, 0.5, 1]) { assert.equal(torn(0, n), 0); assert.equal(torn(1, n), 1); } assert.ok(torn(0.5, 0.8) > 0.6 && torn(0.5, 0.2) < 0.4);
  for (let a = 0.05; a < 1; a += 0.05) for (const n of [0.15, 0.85]) assert.ok(torn(a + 0.02, n) >= torn(a, n) - 1e-9, 'no hole just inside an edge');
  assert.ok(SKYC.DECK[0] > 0.55 && SKYC.DECK[1] < 1, 'heaps on a fair day (cloud 0.55), one grey deck under full cloud');
});

test('clouds: a veil that tiles', () => {
  const N = CLOUDP.VEIL, v = paintVeil(), ch = [0, 1].map((c) => Array.from({ length: N * N }, (_, i) => v[i * 2 + c] / 255));
  for (const F of ch) {
    assert.ok(Math.abs(mean(F) - 0.5) < 0.03, `mean ${mean(F).toFixed(3)}`); assert.ok(Math.min(...F.slice(0, 9000)) < 0.25 && Math.max(...F.slice(0, 9000)) > 0.75);
    let e = 0, k = 0; for (let y = 0; y < N; y++) { e += Math.abs(F[y * N] - F[y * N + N - 1]) + Math.abs(F[y] - F[(N - 1) * N + y]); k += Math.abs(F[y * N + 77] - F[y * N + 78]) + Math.abs(F[77 * N + y] - F[78 * N + y]); } assert.ok(e < k * 1.6, `${e.toFixed(1)} at the edge, ${k.toFixed(1)} inside`);
  }
});

test('clouds: a dull day is one grey lid with light and dark rolls, no heaps and no holes, lighter toward the sun side of each', () => {
  assert.equal(deckTone(0.5, 0.5), 0.5); assert.ok(deckTone(0.6, 0.5) > deckTone(0.6, 0.6) && deckTone(0.6, 0.6) > deckTone(0.4, 0.4)); assert.equal(deckTone(1, 0), 1); assert.equal(deckTone(0, 1), 0);
  assert.ok(CLOUD_SKY_GLSL.includes(`clamp(0.5 + 1.3 * (a - 0.5) + (a - b) * ${(0.4 / SKYC.RELIEF).toFixed(4)}, 0.0, 1.0)`) && CLOUD_SKY_GLSL.includes('b = veil(p + normalize(sn.xz + 1e-5)'));
  // the veil as the lid wears it: seen all over it goes from dark to light, evenly round the middle, seldom flat out at either end
  const N = CLOUDP.VEIL, v = paintVeil(), step = Math.round(SKYC.RELIEF / CLOUDP.UNITS * N), T = []; for (let y = 0; y < N; y += 3) for (let x = 0; x < N; x += 3) T.push(deckTone(v[(y * N + x) * 2] / 255, v[(y * N + (x + step) % N) * 2] / 255));
  T.sort((a, b) => a - b); assert.ok(Math.abs(mean(T) - 0.5) < 0.05, `${mean(T)}`); assert.ok(T[T.length * 0.1 | 0] < 0.3 && T[T.length * 0.9 | 0] > 0.7, 'rolls one can see'); assert.ok(T.filter((t) => t === 0 || t === 1).length < T.length * 0.08, 'and not blotches');
  // full cloud never reads the heaps (nor marches any)
  const over = CLOUD_SKY_GLSL.slice(CLOUD_SKY_GLSL.indexOf('vec3 cloudOver(')); assert.ok(over.indexOf('if (deck >= 1.0) return grey;') > 0 && over.indexOf('if (deck >= 1.0) return grey;') < over.indexOf('volume(d)')); assert.match(over, /return mix\(c, grey, deck\);/);
});

test('clouds: a plain sky until the worker has them ready, once; then they fade in; when it fails they are asked for again', async () => {
  const jobs = [], tick = () => new Promise((r) => setTimeout(r)), ans = { ok: true, billow: new Uint8Array(CLOUDP.CUBE ** 3 * 2), veil: paintVeil() };
  assert.equal(heaps.noise, null); fadeClouds(1e9); assert.equal(CLOUD_U.skyIn.value, 0);
  const loader = { request: (j) => { jobs.push(j.kind); return Promise.resolve(jobs.length === 1 ? { ok: false } : ans); } };
  for (let k = 0; k < 4; k++) { growClouds(loader); await tick(); } assert.deepEqual(jobs, ['clouds', 'clouds']); assert.equal(CLOUD_U.tVeil.value.image.data, ans.veil); assert.equal(heaps.noise.image.data, ans.billow);
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'); assert.ok(main.includes("mark('riding'); world.growSky();"), 'the start does not wait for them');
  const t = performance.now(); fadeClouds(t + SKYC.FADE * 500); assert.ok(CLOUD_U.skyIn.value > 0.4 && CLOUD_U.skyIn.value < 0.6); fadeClouds(t + SKYC.FADE * 1100); assert.equal(CLOUD_U.skyIn.value, 1);
});

test('a small cloud on its own stays low and wide, a big one towers, and no cloud is a cone', async () => {
  const { growsTo } = await import('../src/cloudmarch.js'), round = (r) => (x, z) => { const d = Math.hypot(x, z) / r; return d >= 1 ? 0 : 1 - d * d * (3 - 2 * d); };
  const small = growsTo(round(300), 0, 0), big = growsTo(round(1400), 0, 0); near(growsTo(() => 1, 5, 5), 1, 1e-9); near(growsTo(() => 0, 5, 5), DECK.LOW, 1e-9);
  assert.ok(small * DECK.THICK < 2 * 300, `a cloud 600 m wide is ${small * DECK.THICK} m high`); assert.ok(small < 0.45 && big > 0.85, `small ${small}, big ${big}`);
  // (halfway out to the rim a cone has lost half of its height over the lowest, a heap of cloud much less)
  const half = (growsTo(round(1400), 700, 0) - DECK.LOW) / (big - DECK.LOW); assert.ok(half > 0.6, `halfway out it still has ${half}`);
  const src = readFileSync(new URL('../src/cloudmarch.js', import.meta.url), 'utf8'); assert.ok(src.includes('gl_FragColor = vec4(c, m * (2.0 - m), 0.0, 1.0);') && src.includes('* got.g, h = a / tall;') && src.includes('THREE.RGFormat)'), 'the shader goes by the same');
});

test('clouds: put down at another trail a kilometre off, the clouds over you come along and are not seen from aside, all smeared', async () => {
  const { m, now, go } = await start(), V = VOL_U.volAt.value; go(300); now.x += 20; go(1); const was = [V.x, V.y]; assert.ok(Math.hypot(...was) > 0.01);
  now.x += 700; now.z -= 300; go(1); near(V.x, was[0], 1e-6); near(V.y, was[1], 1e-6); assert.equal(m.why, 'on'); assert.equal(m.of.x, now.x, 'and the next is marched from here');
  go(30); assert.ok(m.next >= 0); now.x += 500; go(1); assert.equal(m.of.x, now.x, 'one half marched is begun again'); near(V.x, was[0], 1e-6); go(1800); assert.equal(m.due(now), null); assert.ok(MARCH.LEAP > 30 * 0.5 * 2, 'no ride is a leap, not at two frames a second');
});
