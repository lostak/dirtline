// The far land as geometry clipmaps (src/clipmap.js, src/clipland.js): nested squares that cover everything once, meet without a crack, and stand where the real mountains are.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { CLIP, clipPicture, clipShader, half, hidden, middles, patches, pointAt, skyline, slid, tileFit, wedge, within } from '../src/clipmap.js';
import { ClipTile } from '../src/clipland.js';
import { Terrain } from '../src/terrain.js';
import { pxToLat, pxToLon } from '../src/geo.js';
import { FARV } from '../src/farview.js';

const lat = 50.1, lon = -122.95, R = 111320, frame = { lat0: lat, lon0: lon, kx: R * Math.cos(lat * Math.PI / 180), kz: R }, Z = FARV.Z, T0 = [81, 173];
const land = (x, y) => 1500 + 900 * Math.sin(x / 23) * Math.cos(y / 31) + 300 * Math.sin((x + 2 * y) / 9), store = new Terrain(frame, Z);
for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const h = new Float32Array(65536), X = (T0[0] + i) * 256, Y = (T0[1] + j) * 256; for (let q = 0; q < 65536; q++) h[q] = land(X + (q & 255) + 0.5, Y + (q >> 8) + 0.5); store.setTile(T0[0] + i, T0[1] + j, h); }
const riders = [[0.5, 0.5], [3, 3], [128, 128], [200.7, 31.2], [255.9, 0.1], [64, 191.9]].map(([a, b]) => [T0[0] * 256 + a, T0[1] * 256 + b]);
const all = (x, y, hole) => { const out = []; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) out.push(...patches(x, y, T0[0] + i, T0[1] + j, hole).map((p) => [...p, i, j])); return out; };

test('every spot of the nine tiles is drawn once, wherever in the middle one the rider is, and the finer the nearer', () => {
  for (const [x, y] of riders) {
    const L = all(x, y), seen = new Uint8Array(768 * 768), X = (T0[0] - 1) * 256, Y = (T0[1] - 1) * 256;
    for (const [px, py, c, l, i, j] of L) { const s = c * CLIP.N; assert.ok(px >= (T0[0] + i) * 256 && px + s <= (T0[0] + i + 1) * 256 && py >= (T0[1] + j) * 256 && py + s <= (T0[1] + j + 1) * 256, 'never over a tile\'s edge'); assert.equal(c, CLIP.CELL * 2 ** l); for (let b = 0; b < s; b++) for (let a = 0; a < s; a++) seen[(py - Y + b) * 768 + px - X + a]++; }
    assert.ok(seen.every((v) => v === 1)); for (const p of L) { const d = Math.max(Math.abs(p[0] + p[2] * 8 - x), Math.abs(p[1] + p[2] * 8 - y)); assert.ok(p[2] <= Math.max(CLIP.CELL, d / 20), `cells of ${p[2]} at ${d}`); }
    assert.ok(L.length * CLIP.N * CLIP.N * 2 < 280000, `${L.length * 512} triangles`);
  }
});

test('nothing is drawn wholly within the nearer mountains, and all of what lies outside', () => {
  const [x, y] = riders[2], hole = [x - 96, y - 96, x + 96, y + 96], L = all(x, y, hole), full = all(x, y); assert.ok(L.length < full.length); const key = (p) => p.slice(0, 3).join(), kept = new Set(L.map(key));
  for (const p of full) { const s = p[2] * CLIP.N, inside = p[0] > hole[0] && p[1] > hole[1] && p[0] + s < hole[2] && p[1] + s < hole[3]; assert.equal(kept.has(key(p)), !inside); }
});

test('of all that only what the camera sees: every patch in the picture is there, and on a phone a fifth of them or less', () => {
  const [x, y] = riders[2], full = all(x, y, [x - 94, y - 94, x + 94, y + 94]), v = new THREE.Vector3(); let most = 0;
  for (const [aspect, fov, limit] of [[0.46, 64, 0.32], [2.1, 56, 0.55]]) for (let k = 0; k < 24; k++) for (const pitch of [-0.5, -0.1, 0.3]) {
    const cam = new THREE.PerspectiveCamera(fov, aspect, 1, 1e6); cam.rotation.set(pitch, k * 0.2618, (k % 3 - 1) * 0.15, 'YXZ'); cam.updateMatrixWorld(); const e = cam.projectionMatrixInverse.elements, w = wedge(cam.matrixWorld.elements, e[0], e[5]); if (!w) continue;
    const shown = full.filter(([px, py, c]) => within(w, px + c * 8 - x, py + c * 8 - y, c * 16 * 0.7072)), S = new Set(shown); if (Math.abs(pitch) < 0.2) most = Math.max(most, shown.length / full.length); if (pitch === -0.1) assert.ok(shown.length < full.length * limit, `${aspect}: ${(shown.length / full.length).toFixed(2)}`);
    for (const p of full) if (!S.has(p)) for (const [a, b] of [[0, 0], [16, 0], [0, 16], [16, 16], [8, 8]]) for (const h of [-6, 0, 6]) { v.set(p[0] + a * p[2] - x, h, p[1] + b * p[2] - y).project(cam); const back = v.z > 1 || v.z < -1; assert.ok(back || Math.abs(v.x) > 1 || Math.abs(v.y) > 1, `left out though in the picture: ${p}`); }
  }
  assert.equal(wedge(new THREE.Matrix4().makeRotationX(-1.5).elements, 0.5, 0.5), null, 'straight down: all round');
});

test('a mountain that nearer ones hide is not drawn; one that shows, however little, is', () => {
  // a ring of ridges 6 km off with a gap in the south, and mountains behind
  const eye = 1200, near = (x, z) => { const d = Math.hypot(x, z), a = Math.atan2(z, x); return 1200 + 900 * Math.exp(-(((d - 6000) / 900) ** 2)) * (Math.abs(a - 1.57) < 0.25 ? 0 : 1); }, it = skyline(near, 0, 0, eye, 18000); let q, n = 0; while (!(q = it.next()).done) n++; const line = q.value; assert.ok(n >= 50, 'a little at a time');
  const mpp = 196; let hid = 0, all = 0, saw = 0;
  for (let j = -300; j <= 300; j += 16) for (let i = -300; i <= 300; i += 16) { const d = Math.hypot(i, j); if (d < 110) continue; all++; const top = 1200 + 2600 * (0.5 + 0.5 * Math.sin(i / 37) * Math.cos(j / 41)); if (!hidden(line, eye, i, j, 11.4, mpp, top)) { saw++; continue; } hid++;
    for (const [a, b] of [[0, 0], [-8, -8], [8, -8], [-8, 8], [8, 8]]) { const x = (i + a) * mpp, z = (j + b) * mpp, D = Math.hypot(x, z), up = (top - eye) / D; let over = false; for (let s = 2500; s < 18000 && !over; s += 20) over = (near(x / D * s, z / D * s) - eye) / s > up; assert.ok(over, `hidden, but shows: ${[i, j, top]}`); } }
  assert.ok(hid > all * 0.3 && saw > all * 0.05, `${hid} of ${all}`); for (let j = 110; j < 300; j += 10) assert.ok(!hidden(line, eye, 0, j, 11.4, mpp, 3000), 'through the gap'); assert.ok(!hidden(line, eye, 3, 3, 11.4, mpp, 0), 'where one stands');
  const pic = clipPicture(frame, store, Z, ...T0), t = new ClipTile(...T0, tileFit(frame, Z, ...T0), pic, () => new THREE.MeshBasicMaterial()); for (const p of [[0, 0, 1], [32, 64, 2], [192, 128, 4]]) { let m = -Infinity; for (let b = 0; b <= p[2] * 16; b++) for (let a = 0; a <= p[2] * 16; a++) m = Math.max(m, store.atPx(T0[0] * 256 + p[0] + a, T0[1] * 256 + p[1] + b)); assert.ok(Math.abs(t.top([T0[0] * 256 + p[0], T0[1] * 256 + p[1], p[2]]) - m) < 1e-2); }
});

test('no crack: along the edge between two patches every point of either lies on the other\'s edge, on a square\'s rim too', () => {
  for (const [x, y] of riders) {
    const M = middles(x, y), rims = new Map();
    // points on each patch's four sides, by the line they lie on
    for (const p of all(x, y)) { const N = CLIP.N; for (let k = 0; k <= N; k++) for (const [i, j, v] of [[0, k, 1], [N, k, 1], [k, 0, 0], [k, N, 0]]) { const q = pointAt(p, i, j, M), line = v ? `x${q[0]}` : `y${q[1]}`, side = v ? (i ? 'a' : 'b') : j ? 'a' : 'b'; let r = rims.get(line); if (!r) rims.set(line, (r = { a: [], b: [] })); r[side].push(v ? q[1] : q[0]); } }
    // (both sides of a line: the same points where both have land)
    let n = 0; for (const { a, b } of rims.values()) { if (!a.length || !b.length) continue; const lo = Math.max(Math.min(...a), Math.min(...b)), hi = Math.min(Math.max(...a), Math.max(...b)), of = (s) => [...new Set(s.filter((v) => v >= lo && v <= hi).map((v) => v.toFixed(6)))].sort(); if (hi - lo < 767) continue; const A = of(a), B = of(b); assert.deepEqual(A, B); n++; } assert.ok(n > 4, `${n} lines`);
  }
  assert.equal(slid(0, 128), 0); assert.equal(slid(128, 128), 1); assert.ok(slid(128 * (1 - CLIP.SLIDE / 2), 128) > 0.49 && slid(128 * (1 - CLIP.SLIDE / 2), 128) < 0.51);
});

test('a tile\'s picture: the land\'s heights to a metre or two, its slopes, and the same at the edge two tiles share', () => {
  const a = clipPicture(frame, store, Z, ...T0), b = clipPicture(frame, store, Z, T0[0] + 1, T0[1]), n = CLIP.GRID, back = THREE.DataUtils.fromHalfFloat, mpp = (pxToLon(T0[0] * 256 + 256, Z) - pxToLon(T0[0] * 256, Z)) * frame.kx / 256; let off = 0, lean = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = (j * n + i) * 4, X = T0[0] * 256 + i, Y = T0[1] * 256 + j; off = Math.max(off, Math.abs(back(a.px[q]) - store.atPx(X, Y))); lean = Math.max(lean, Math.abs(back(a.px[q + 1]) - (store.atPx(X + 1, Y) - store.atPx(X - 1, Y)) / 2 / mpp)); }
  assert.ok(off <= 1.01, `${off} m`); assert.ok(lean < 0.002, `${lean}`); assert.ok(a.lo < a.hi && a.hi < 2800);
  for (let j = 0; j < n; j++) for (let c = 0; c < 3; c++) assert.equal(a.px[(j * n + n - 1) * 4 + c], b.px[j * n * 4 + c]);
  for (const v of [0, 1, -1, 0.333, 1500.4, 8848, -430, 1e-6, 0.00012]) assert.ok(Math.abs(back(half(v)) - v) <= Math.max(6.2e-5, Math.abs(v) / 2048), `${v}`);
  // with no land beyond it the edge leans as the land inside does
  const lone = new Terrain(frame, Z), h = new Float32Array(65536); for (let q = 0; q < 65536; q++) h[q] = (q & 255) * 20; lone.setTile(...T0, h); const p = clipPicture(frame, lone, Z, ...T0); assert.ok(p.px.every((v) => v !== 0x7e00)); assert.ok(Math.abs(back(p.px[(100 * n + 3) * 4 + 1]) - 20 / mpp) < 1e-3);
});

test('each point stands where its pixel is on the map, to half a metre', () => {
  for (const [tx, ty] of [T0, [T0[0], T0[1] + 1], [270, 180], [470, 330]]) { const f = { ...frame, lat0: pxToLat(ty * 256 + 99, Z), lon0: pxToLon(tx * 256 + 40, Z) }, { X, Z: K } = tileFit(f, Z, tx, ty); for (let p = 0; p <= 256; p += 8) { const x = (pxToLon(tx * 256 + p, Z) - f.lon0) * f.kx, z = -(pxToLat(ty * 256 + p, Z) - f.lat0) * f.kz; assert.ok(Math.abs(X[0] + X[1] * p - x) < 0.5); assert.ok(Math.abs(K[0] + p * (K[1] + p * (K[2] + p * K[3])) - z) < 0.5, `${p}: ${K[0] + p * (K[1] + p * (K[2] + p * K[3])) - z}`); } }
});

test('the drawn land is as near the real one as the eye can tell: within about three pixels of a phone from anywhere it shows', () => {
  const [x, y] = riders[2], M = middles(x, y), mpp = 40075016 * Math.cos(lat * Math.PI / 180) / (256 * 2 ** Z); let sum = 0, n = 0, worst = 0;
  for (const p of all(x, y, [x - 94, y - 94, x + 94, y + 94])) for (let j = 0; j < CLIP.N; j++) for (let i = 0; i < CLIP.N; i++) {
    const c = [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]].map(([a, b]) => pointAt(p, a, b, M)), mx = (c[0][0] + c[3][0]) / 2, my = (c[0][1] + c[3][1]) / 2, d = Math.hypot(mx - x, my - y) * mpp; if (d < 18000) continue;
    const on = (i + j) & 1 ? [c[1], c[2]] : [c[0], c[3]], h = (store.atPx(...on[0]) + store.atPx(...on[1])) / 2, e = Math.abs(h - store.atPx((on[0][0] + on[1][0]) / 2, (on[0][1] + on[1][1]) / 2)) / d; sum += e * e; n++; worst = Math.max(worst, e);
  }
  const px = 1 / 0.0012; assert.ok(Math.sqrt(sum / n) * px < 1, `${(Math.sqrt(sum / n) * px).toFixed(2)} pixels on the whole`); assert.ok(worst * px < 4, `${(worst * px).toFixed(1)} at worst`);
});

test('the mesh: one patch for all of them, laid out for a rider, hidden where it has none; the shader takes its place from the picture', () => {
  const pic = clipPicture(frame, store, Z, ...T0), t = new ClipTile(...T0, tileFit(frame, Z, ...T0), pic, () => new THREE.MeshBasicMaterial()), [x, y] = riders[1];
  const n = t.lay(x, y, null); assert.equal(n, patches(x, y, ...T0).length); assert.equal(t.geometry.instanceCount, n); assert.ok(t.mesh.visible); assert.equal(t.at.array[0], patches(x, y, ...T0)[0][0] - T0[0] * 256); assert.equal(t.lay(x, y, [x - 1e4, y - 1e4, x + 1e4, y + 1e4]), 0); assert.ok(!t.mesh.visible);
  for (const r of riders) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) assert.ok(patches(...r, T0[0] + i, T0[1] + j).length <= t.most);
  const b = t.geometry.boundingSphere; assert.ok(b.radius > 25000 && b.radius < 45000); assert.equal(t.geometry.index.count, CLIP.N ** 2 * 6);
  // wound to look up
  const I = t.geometry.index.array, P = t.geometry.attributes.position.array; for (let k = 0; k < I.length; k += 3) { const [a, c, d] = [0, 1, 2].map((q) => [P[I[k + q] * 3], P[I[k + q] * 3 + 2]]); assert.ok((c[1] - a[1]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[1] - a[1]) > 0); }
  const vs = clipShader(THREE.ShaderLib.lambert.vertexShader); assert.ok(!vs.includes('#include <beginnormal_vertex>') && !vs.includes('#include <begin_vertex>') && vs.includes('textureLod(clipMap')); assert.ok(vs.indexOf('clipT') < vs.indexOf('vec3 transformed'));
  const worker = readFileSync(new URL('../src/clipmap.js', import.meta.url), 'utf8'); assert.ok(!/three\.module/.test(worker), 'the tile worker loads it without three.js');
});
