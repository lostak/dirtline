import test from 'node:test';
import assert from 'node:assert/strict';
import { BASIN, coverOfLake, reachOf, digLake, digTile, joinParts, shoreCells, SHORE } from '../src/basin.js';
import { makeFrame, tileAt, tileRect, latToPx, lonToPx, rng } from '../src/geo.js';
import { Terrain } from '../src/terrain.js';
import { lakeLevel, boxOf, inPoly, triangulate, Water, WATER } from '../src/water.js';
import { wade, WADE } from '../src/bike.js';
import { iceSnow } from '../src/winter.js';

const Z = 14, frame = makeFrame(46.5, 10.1), at = tileAt(frame, Z, 0, 0), PX = 1 / new Terrain(frame, Z).pxPerM;
const ring = (cx, cz, r, n = 40, wob = 0) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, R = r * (1 + wob * Math.sin(a * 3)); return [cx + Math.cos(a) * R, cz + Math.sin(a) * R]; });
// rough ground round 100 m, as a height map has it
const rough = (seed, amp = 3) => { const r = rng(seed); return Float32Array.from({ length: 65536 }, () => 100 + (r() - 0.4) * 2 * amp); };
const centre = (k) => { const f = frame, gx = at.tx * 256 + (k & 255) + 0.5, gy = at.ty * 256 + (k >> 8) + 0.5; const [x0, x1, z0, z1] = tileBox(); return [x0 + ((k & 255) + 0.5) / 256 * (x1 - x0), z0 + ((k >> 8) + 0.5) / 256 * (z1 - z0)]; };
function tileBox() { const r = tileRect(frame, Z, at.tx, at.ty); return Array.isArray(r) ? r : [r.x0, r.x1, r.z0, r.z1]; }
const [X0, X1, Z0, Z1] = tileBox(), MX = (X0 + X1) / 2, MZ = (Z0 + Z1) / 2;
const dug = (H, d) => { const o = H.slice(); if (d) d.idx.forEach((k, i) => { o[k] = d.h[i]; }); return o; };

test('the share of a pixel under water adds up to the area of the lake, islands left out', () => {
  const lake = { outer: ring(MX, MZ, 300, 60, 0.2), holes: [ring(MX + 40, MZ, 50)] };
  const c = coverOfLake(lake, frame, Z, [at.tx * 256, at.ty * 256, at.tx * 256 + 256, at.ty * 256 + 256], 4), area = (r) => Math.abs(r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  const got = c.cover.reduce((a, b) => a + b, 0) / 9 * PX * PX, want = area(lake.outer) - area(lake.holes[0]);
  assert.ok(Math.abs(got / want - 1) < 0.02, `${got.toFixed(0)} m2 of ${want.toFixed(0)}`);
  assert.equal(coverOfLake({ outer: ring(MX + 9000, MZ, 50), holes: [] }, frame, Z, [at.tx * 256, at.ty * 256, at.tx * 256 + 256, at.ty * 256 + 256], 4), null);
});

test('distance to the water is right to a few per cent', () => {
  const w = 60, h = 50, set = new Uint8Array(w * h); set[25 * w + 30] = 1; const d = reachOf(set, w, h);
  for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) { const t = Math.hypot(x - 30, y - 25), v = d[y * w + x]; assert.ok(v >= t - 1e-3 && v <= t * 1.09 + 1e-3, `${v} for ${t}`); }
});

test('the whole lake shows: the drawn ground lies under the water inside the shore, and over it outside', () => {
  const H = rough(3), lake = { outer: ring(MX, MZ, 260, 60, 0.15), holes: [ring(MX, MZ, 60)], level: 98.6 }, T = new Terrain(frame, Z);
  T.setTile(at.tx, at.ty, H); const buried = (t) => { let n = 0, over = 0; for (let x = MX - 320; x < MX + 320; x += 7) for (let z = MZ - 320; z < MZ + 320; z += 7) if (inPoly(lake, x, z)) { n++; if (t.ground(x, z) > lake.level + 0.06) over++; } return over / n; };
  const was = buried(T), d = digLake(H, lake, frame, Z, at.tx, at.ty); T.setPixels(at.tx, at.ty, d.idx, d.h); const is = buried(T);
  assert.ok(was > 0.5 && is < 0.06, `${(was * 100).toFixed(0)}% of it lay under the ground, now ${(is * 100).toFixed(1)}%`);
  assert.ok(T.ground(MX, MZ) > lake.level, 'the island stands out of it');
});

test('land is only ever taken down, by CUT at most, and not at all past REACH', () => {
  const H = rough(5, 6), lake = { outer: ring(MX, MZ, 200), holes: [], level: 97 }, d = digLake(H, lake, frame, Z, at.tx, at.ty), G = dug(H, d);
  let banks = 0;
  for (let k = 0; k < 65536; k++) {
    const [x, z] = centre(k), off = Math.hypot(x - MX, z - MZ) - 200; assert.ok(G[k] <= H[k]);
    if (off > PX && off < BASIN.REACH) { banks++; assert.ok(H[k] - G[k] <= BASIN.CUT + 1e-3); assert.ok(G[k] >= Math.min(H[k], lake.level + BASIN.LIP - 1e-3), 'no bank under water'); }
    if (off > BASIN.REACH + PX) assert.equal(G[k], H[k]);
    if (off < -2 * PX) assert.ok(G[k] <= lake.level - BASIN.DEEP + 1e-3);
  }
  assert.ok(banks > 500);
});

test('a steep shore stays steep: no new cliff where the digging ends', () => {
  const H = new Float32Array(65536).map((_, k) => { const [x] = centre(k); return x < MX ? 100 : 100 + (x - MX); });   // (45 degrees)
  const lake = { outer: [[MX - 300, MZ - 300], [MX, MZ - 300], [MX, MZ + 300], [MX - 300, MZ + 300]], holes: [], level: 100 }, G = dug(H, digLake(H, lake, frame, Z, at.tx, at.ty));
  for (let x = 129; x < 160; x++) { const k = 128 * 256 + x; assert.ok(G[k + 1] - G[k] < 1.35 * PX, `${(G[k + 1] - G[k]).toFixed(1)} m up in one pixel`); assert.ok(G[k + 1] >= G[k] - 1e-3); }
});

test('a trail by the shore keeps its ground', () => {
  const H = rough(9, 5), lake = { outer: ring(MX, MZ, 200), holes: [], level: 97 }, edge = MX + 212, room = (x, _, max = Infinity) => { const r = Math.abs(x - edge) - 0.8; return r > max ? Infinity : r; }, G = dug(H, digLake(H, lake, frame, Z, at.tx, at.ty, room)), free = dug(H, digLake(H, lake, frame, Z, at.tx, at.ty));
  let held = 0; for (let k = 0; k < 65536; k++) { const [x] = centre(k), r = room(x); if (r < BASIN.KEEP[2]) assert.ok(H[k] - G[k] <= Math.max(0, r - BASIN.KEEP[0]) * BASIN.KEEP[1] + 1e-3); else assert.equal(G[k], free[k]); if (r < 3 && free[k] < H[k]) held++; }
  assert.ok(held > 5, `${held}`);
});

test('tiles agree, whatever order lakes are dug in, and a tile without a lake is left alone', () => {
  const H = rough(11), a = { outer: ring(MX, MZ, 120), holes: [], level: 98 }, b = { outer: ring(MX + 180, MZ, 60), holes: [], level: 98.4 };
  assert.deepEqual(dug(H, digTile(H, [a, b], frame, Z, at.tx, at.ty)), dug(H, digTile(H, [b, a], frame, Z, at.tx, at.ty)));
  assert.equal(digTile(H, [a], frame, Z, at.tx + 3, at.ty), null); assert.equal(digTile(H, [], frame, Z, at.tx, at.ty), null);
  // a lake over the edge between two tiles: both cut the same shore as a tile that held it whole
  const over = { outer: ring(X1, MZ, 150), holes: [], level: 98 }, flat = new Float32Array(65536).fill(103), L = dug(flat, digLake(flat, over, frame, Z, at.tx, at.ty)), R = dug(flat, digLake(flat, over, frame, Z, at.tx + 1, at.ty));
  for (let y = 0; y < 256; y++) assert.ok(Math.abs(L[y * 256 + 255] - R[y * 256]) < 2.2, `row ${y}: ${L[y * 256 + 255]} ${R[y * 256]}`);
});

test('land under the water is raised to a bank that holds it, and falls away behind: all round, and by the rules for trails and rivers', () => {
  const H = Float32Array.from({ length: 65536 }, (_, k) => { const [x] = centre(k); return 100 - Math.max(0, x - MX - 120) * 0.05; }), lake = { outer: ring(MX, MZ, 160), holes: [], level: 100 }, go = (...a) => dug(H, digTile(H, [lake], frame, Z, at.tx, at.ty, ...a)), G = go();
  let low = 0, held = 0; const off = (k) => { const [x, z] = centre(k); return Math.hypot(x - MX, z - MZ) - 160; };
  for (let k = 0; k < 65536; k++) {
    const d = off(k); if (d > PX && d < 1.5 * PX) { assert.ok(G[k] >= lake.level + 0.2, `${d.toFixed(1)} m out: ${G[k]}`); held++; if (H[k] < lake.level) low++; }
    assert.ok(G[k] - H[k] <= BASIN.RIM[0] + 1e-3); if (d > BASIN.REACH + PX) assert.equal(G[k], H[k]); if (d < -2 * PX) assert.ok(G[k] <= lake.level - BASIN.DEEP + 1e-3);
    if (d > 2 * PX && (k & 255) < 254) assert.ok(Math.abs(G[k] - G[k + 1]) < (BASIN.RIM[2] * 1.45 + 0.1) * PX + 1e-3, `a step of ${Math.abs(G[k] - G[k + 1]).toFixed(1)} m behind it`);
  }
  assert.ok(held > 80 && low > 20, `${held} ${low}`);
  // the water drawn ends on that bank, nowhere along the map's outline
  const T = new Terrain(frame, Z); T.setTile(at.tx, at.ty, G); const S = shoreCells([lake], T, MX, MZ, 0.06); let rim = 0; for (let i = 0; i < S.pos.length; i += 3) { const d = Math.hypot(S.pos[i] - MX, S.pos[i + 2] - MZ) - 160; assert.ok(d < 1.5 * PX, `water ${d.toFixed(1)} m past the shore`); if (d > -PX && S.deep[i / 3 * 2] === 0) rim++; } assert.ok(rim > 100, `${rim} of ${S.pos.length / 3}`);
  // and the wet earth over it fades out wherever it is not followed any further
  const cut = new Terrain(frame, Z); cut.setTile(at.tx, at.ty, H); for (const Q of [T, cut]) { const D = shoreCells([lake], Q, MX, MZ, 0.06).damp, sides = new Map(), key = (i) => `${D[i * 4].toFixed(2)},${D[i * 4 + 2].toFixed(2)}`; for (let t = 0; t < D.length / 4; t += 3) for (const [a, b] of [[t, t + 1], [t + 1, t + 2], [t + 2, t]]) { const k = [key(a), key(b)].sort().join('|'), w = Math.min(D[a * 4 + 3], D[b * 4 + 3]), q = sides.get(k); if (q) q.n++; else sides.set(k, { n: 1, w, y: Math.max(D[a * 4 + 1], D[b * 4 + 1]) }); } let ends = 0; for (const e of sides.values()) if (e.n === 1 && e.w > 0.05 && e.y > lake.level + 0.061) ends++; assert.equal(ends, 0, `${ends} hard ends`); }
  // nor is there water on land that lies over it, also where the water would run off and ends along the map's outline
  const bumpy = new Terrain(frame, Z); bumpy.setTile(at.tx, at.ty, Float32Array.from(H, (h, k) => h + 0.5 * Math.sin(k * 0.9) * Math.sin(k >> 8))); const over = shoreCells([{ ...lake, tris: triangulate(lake) }], bumpy, MX, MZ, 0.06); let high = -9; for (let i = 0; i < over.pos.length; i += 3) if (over.deep[i / 3 * 2] < SHORE.OPEN) high = Math.max(high, bumpy.ground(over.pos[i], over.pos[i + 2]) - over.pos[i + 1]); assert.ok(high < 0.06, `${high.toFixed(2)} m of land over the water`);
  // a trail keeps its ground; where a river runs there is a gap
  const edge = MX + 168, room = (x, _, max = Infinity) => { const r = Math.abs(x - edge) - 0.8; return r > max ? Infinity : r; }, A = go(room), B = go(null, (x, z) => x > MX && Math.abs(z - MZ) < 20); let gap = 0;
  for (let k = 0; k < 65536; k++) { const [x, z] = centre(k), r = room(x); if (r < BASIN.KEEP[2]) assert.ok(Math.abs(A[k] - H[k]) <= Math.max(0, r - BASIN.KEEP[0]) * BASIN.KEEP[1] + 1e-3); if (x > MX && Math.abs(z - MZ) < 20) { assert.ok(B[k] <= H[k]); if (G[k] > H[k]) gap++; } } assert.ok(gap > 3);
  // the bank of one does not stand in its neighbour, lower down
  const low2 = { outer: ring(MX + 230, MZ, 55), holes: [], level: 97 }, two = dug(H, digTile(H, [lake, low2], frame, Z, at.tx, at.ty)); assert.deepEqual(two, dug(H, digTile(H, [low2, lake], frame, Z, at.tx, at.ty)));
  for (let k = 0; k < 65536; k++) { const [x, z] = centre(k); if (Math.hypot(x - MX - 230, z - MZ) < 55 - 2 * PX) assert.ok(two[k] <= 97 - BASIN.DEEP + 1e-3); }
});

test('a swimming pool on a slope stands on a level piece of ground: no lawn over its water', () => {
  const H = Float32Array.from({ length: 65536 }, (_, k) => 100 + (centre(k)[1] - MZ) * 0.35), p = { cls: 'swimming_pool', flat: true, outer: [[MX - 12, MZ - 4], [MX + 12, MZ - 4], [MX + 12, MZ + 4], [MX - 12, MZ + 4]], holes: [] }, T = new Terrain(frame, Z); T.setTile(at.tx, at.ty, H);
  p.level = lakeLevel(p, (x, z) => T.ground(x, z)); const buried = () => { let n = 0; for (let x = -12; x <= 12; x += 2) for (let z = -4; z <= 4; z++) if (T.ground(MX + x, MZ + z) > p.level + 0.14) n++; return n; }; assert.ok(buried() > 20); const d = digTile(H, [p], frame, Z, at.tx, at.ty); T.setPixels(at.tx, at.ty, d.idx, d.h);
  assert.equal(buried(), 0); for (let x = -12; x <= 12; x += 4) for (const z of [-4.5, 4.5]) assert.ok(Math.abs(T.ground(MX + x, MZ + z) - p.level) < 0.1, `${T.ground(MX + x, MZ + z) - p.level}`);
});

test('a lake never stands over the land that holds it', () => {
  // flat land round 100 m with the lake's own ground a little higher (a height map's noise): the water goes under its banks
  const p = { cls: 'lake', flat: true, outer: ring(0, 0, 100), holes: [] }, inside = (x, z) => Math.hypot(x, z) < 101, at2 = (rim, lake = 100.2) => lakeLevel(p, (x, z) => (inside(x, z) ? lake : rim(Math.atan2(z, x))));
  const [, share, under, most] = WATER.BANKS; assert.ok(Math.abs(at2(() => 100) - (100 - under)) < 1e-9); assert.equal(at2(() => 103), 100.2, 'high banks: as it was'); assert.ok(Math.abs(at2(() => 90) - (100.2 - most)) < 1e-9, 'and never far: the land is raised there');
  assert.equal(at2((a) => (Math.abs(a) < share * 2.5 ? 90 : 101)), 100.2, 'a gap for the stream that leaves it does not empty it');
  assert.equal(lakeLevel({ ...p, cls: 'swimming_pool' }, (x, z) => (inside(x, z) ? 100 : 90)), 100, 'a pool has its wall'); assert.equal(lakeLevel(p, (x, z) => (inside(x, z) ? 100 : undefined)), null, 'waits for the banks');
  // not where the map's tiles cut it: there is water on the other side
  const [l, r] = joinParts([{ outer: [[0, 0], [100, 0], [100, 80], [0, 80]], holes: [] }, { outer: [[100, 0], [180, 0], [180, 80], [100, 80]], holes: [] }]); assert.equal(lakeLevel(l, (x, z) => (x > 0 && x < 180 && z > 0 && z < 80 ? 50 : 52)), 50); assert.equal(lakeLevel(r, (x, z) => (x > 0 && x < 180 && z > 0 && z < 80 ? 50 : 52)), 50);
});

test('a lake cut up by map tiles is one lake with one level; its neighbour is another', () => {
  const left = { outer: [[0, 0], [100, 0], [100, 80], [0, 80]], holes: [] }, right = { outer: [[100.004, 20], [180, 20], [180, 60], [100.004, 60]], holes: [] }, pond = { outer: ring(400, 0, 30), holes: [] };
  joinParts([left, right, pond]); assert.equal(left.parts, right.parts); assert.equal(left.parts.length, 2); assert.deepEqual(pond.parts, [pond]);
  const ground = (x) => 50 + x / 100; assert.equal(lakeLevel(left, ground), lakeLevel(right, ground)); assert.notEqual(lakeLevel(pond, ground), lakeLevel(left, ground));
  assert.equal(lakeLevel(left, (x) => (x > 150 ? undefined : 50)), null, 'waits for ground on its way');
  assert.equal(lakeLevel(left, (x) => (x > 150 ? null : 50)), 50 - WATER.BANKS[2], 'not for ground that is not coming');
});

test('water holds a bike back by its depth, and lets it out again', () => {
  assert.ok(wade(0.5, 8) > 15 && wade(0.5, 8) <= WADE.MOST); assert.ok(wade(0.2, 5) < wade(0.6, 5));
  // 10 m/s into half a metre of it: down to walking pace within 4 m
  let u = 10, x = 0; while (u > 2) { u -= wade(0.5, u) / 200; x += u / 200; } assert.ok(x > 0.5 && x < 5, `${x.toFixed(1)} m`);
  assert.ok(wade(0.8, 1) < 1.6, 'a rider can still push on out');
});

test('a frozen lake is mostly under drifted snow, with bare ice in between', () => {
  let s = 0, bare = 0, n = 0; for (let x = 0; x < 900; x += 3) for (let z = 0; z < 900; z += 3) { const v = iceSnow(x, z); n++; s += v; if (v < 0.1) bare++; }
  assert.ok(s / n > 0.55 && s / n < 0.85, `${s / n}`); assert.ok(bare / n > 0.08 && bare / n < 0.32, `${bare / n}`);
});

test('ice carries a rider, over the bed, and nothing where there is none', () => {
  const T = new Terrain(frame, Z); T.setTile(at.tx, at.ty, new Float32Array(65536).fill(-3)); assert.equal(T.height(MX, MZ), -3);
  T.ice = () => null; assert.equal(T.height(MX, MZ), -3); T.ice = () => -2; assert.equal(T.height(MX, MZ), -2); T.ice = () => -4; assert.equal(T.height(MX, MZ), -3);
});

test('the world: tiles are dug as they come and when a lake is found, the worker told the same, and put back when trails change', async () => {
  const { World } = await import('../src/world.js'), { WET } = await import('../src/rain.js'), { ICE } = await import('../src/winter.js');
  const H = rough(21), T = new Terrain(frame, Z), copy = H.slice(), W = new Water({ add() {}, remove() {} }), t = { key: `14/${at.tx}/${at.ty}`, tx: at.tx, ty: at.ty, state: 'ready', ring: 0 };
  W.set({ polys: [{ cls: 'lake', flat: true, outer: ring(MX, MZ, 200), holes: [] }, { cls: 'ocean', flat: true, outer: ring(MX + 600, MZ, 80), holes: [] }], lines: [] });
  T.setTile(at.tx, at.ty, H.slice());
  const w = Object.assign(Object.create(World.prototype), { frame, terrain: T, water: W, tiles: new Map([[t.key, t]]), toDig: new Set(), index: { nearest: () => null }, roads: { at: () => null }, loader: { dig(z, tx, ty, idx, h) { idx.forEach((k, i) => { copy[k] = h[i]; }); } } }), g = (x, z) => T.ground(x, z), now = () => T.tiles.get(t.key);
  assert.equal(w.digOut(t), false); w.dig(W.build(g)); assert.deepEqual([...w.toDig], [t]); assert.ok(w.digOut(t)); const first = now().slice();
  assert.notDeepEqual(first, H); assert.deepEqual(copy, first, 'the worker has the same ground');
  const sea = Math.round(128 * 256 + 128 + 600 / PX); assert.equal(first[sea], H[sea], 'the sea bed is let be');
  w.digOut(t); assert.deepEqual(now(), first, 'dug again: the same'); assert.deepEqual(copy, first);
  // a trail straight through the lake now: the ground under it is the map's again
  w.index = { nearest: (x, z, max) => (Math.abs(x - MX) < max ? { dist: Math.abs(x - MX), trail: { width: 2 } } : null) }; w.digOut(t); let kept = 0;
  for (let k = 0; k < 65536; k++) if (Math.abs(centre(k)[0] - MX) < 4) { assert.equal(now()[k], H[k]); if (first[k] !== H[k]) kept++; } assert.ok(kept > 30); assert.deepEqual(copy, now());
  // in it: water to wade in summer, ice to ride on in winter
  const x = MX + 60, was = WET[3], lake = W.lakeAt(x, MZ), top = lake.level + WATER.LIFT; T.ice = (a, b) => (WET[3] > ICE.BEARS ? top : null);
  WET[3] = 0; assert.ok(w.deepAt(x, MZ) > 0.8 && w.surface(x, MZ).deep === w.deepAt(x, MZ)); assert.equal(w.deepAt(MX + 260, MZ), 0); assert.equal(w.poolAt(x, MZ), 1);
  WET[3] = 1; assert.equal(T.height(x, MZ), top); assert.equal(w.surface(x, MZ).deep, 0); assert.ok(w.surface(x, MZ).grip < 0.87); WET[3] = was;
  // a river: its shallow water drags on whoever rides in it, off the trail only
  W.set({ polys: [{ cls: 'river', flat: false, outer: ring(MX, MZ, 60), holes: [] }], lines: [] }); w.index = { nearest: () => null }; assert.equal(w.surface(x - 60, MZ).deep, WATER.EDGE[0][2]); assert.equal(w.surface(x + 30, MZ).deep, undefined);
  w.index = { nearest: () => ({ dist: 0.1, trail: { width: 2, kind: 'mtb' }, dir: { x: 1, z: 0 } }) }; assert.equal(w.surface(x - 60, MZ).deep, undefined, 'a trail across it is a ford or a bridge');
});

test('ice is for lakes alone: the shader freezes neither rivers nor the sea, and a fallen log holds its snow', async () => {
  const { waterMaterial } = await import('../src/water.js'), { SNOW } = await import('../src/winter.js'), { readFile } = await import('node:fs/promises');
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <worldpos_vertex>', fragmentShader: '#include <common>\n#include <normal_fragment_maps>\n#include <opaque_fragment>' }; waterMaterial({ value: 0 }).onBeforeCompile(sh);
  assert.ok(sh.fragmentShader.includes('float ice = vSea < 0.1 ? wetP.w : 0.0;'));
  assert.ok((await readFile(new URL('../src/water.js', import.meta.url), 'utf8')).includes('fill(0.25)'), 'rivers say so');
  assert.ok(SNOW.COVER.log > 0.8 && (await readFile(new URL('../src/deadwood.js', import.meta.url), 'utf8')).includes("'wood', SNOW.COVER.log"));
});

test('the shallows end where the land comes out of the water, know how deep it is, and reach only round the rider', () => {
  const H = rough(31), lake = { outer: ring(MX, MZ, 180, 50, 0.1), holes: [], level: 98.5 }, T = new Terrain(frame, Z); T.setTile(at.tx, at.ty, H); const d = digLake(H, lake, frame, Z, at.tx, at.ty); T.setPixels(at.tx, at.ty, d.idx, d.h);
  const S = shoreCells([lake], T, MX, MZ, 0.06), top = lake.level + 0.06; assert.ok(S.pos.length > 900 && S.pos.length / 3 === S.deep.length / 2 && S.pos.length % 9 === 0 && S.damp.length % 12 === 0);
  let open = 0; for (let k = 0; k < S.pos.length / 3; k++) {
    const x = S.pos[k * 3], z = S.pos[k * 3 + 2], deep = S.deep[k * 2]; assert.ok(Math.abs(S.pos[k * 3 + 1] - top) < 1e-3);
    // (cut corners lie on the drawn mesh's own triangles; atPx bends a hair between the corners)
    if (deep === SHORE.OPEN) { open++; assert.ok(top - T.ground(x, z) > SHORE.DEEP - 0.3, 'open water is deep'); continue; }
    assert.ok(deep > -1e-3 && Math.abs(top - T.ground(x, z) - deep) < 0.45, `${deep} m deep, the ground says ${top - T.ground(x, z)}`); assert.ok(S.deep[k * 2 + 1] >= 0);
  }
  assert.ok(open > 50, 'and the middle of the lake is among it'); let rim = 0; for (let k = 0; k < S.deep.length; k += 2) if (S.deep[k] < 1e-6) rim++; assert.ok(rim > 100, 'it runs out to nothing');
  let as = 0; for (let k = 0; k < S.damp.length; k += 4) { const [, y, , wet] = S.damp.slice(k, k + 4); assert.ok(y >= top - 1e-3 && y <= top + SHORE.DAMP + 1e-3 && wet >= -1e-3 && wet <= 1.001); const by = 1 - (y - top) / SHORE.DAMP; assert.ok(wet <= by + 1e-3); if (by - wet < 1e-3) as++; } assert.ok(as > S.damp.length / 4 * 0.75, `as wet as it is low, but where it ends: ${as} of ${S.damp.length / 4}`);
  const part = shoreCells([lake], T, MX + 180, MZ, 0.06, 60); assert.ok(part.pos.length < S.pos.length / 2 && part.pos.length > 0);
  for (let k = 0; k < part.pos.length; k += 3) assert.ok(Math.abs(part.pos[k] - MX - 180) < 60 + 2 * PX);
  assert.equal(shoreCells([lake], T, MX + 2000, MZ, 0.06).pos.length, 0);
});

test('one cell on a plain slope: the water covers just the part of it that lies low', () => {
  const H = new Float32Array(65536).map((_, k) => 100 + ((k & 255) - 128) * 0.1), T = new Terrain(frame, Z); T.setTile(at.tx, at.ty, H);
  const lake = { outer: [[X0 + 40, MZ - 200], [MX, MZ - 200], [MX, MZ + 200], [X0 + 40, MZ + 200]], holes: [], level: 100 }, S = shoreCells([lake], T, MX, MZ, 0, 100);
  // corner i lies at 100 + (i - 0.5 - 128) * 0.1: the water ends at i = 128.5
  let far = -Infinity; for (let k = 0; k < S.pos.length; k += 3) far = Math.max(far, S.pos[k]); assert.ok(Math.abs(far - (X0 + 128.5 * (X1 - X0) / 256)) < 0.05, `${far - MX}`);
  for (let k = 1; k < S.deep.length; k += 2) if (S.deep[k - 1] !== SHORE.OPEN) assert.ok(Math.abs(S.deep[k] - 0.1 / PX) < 0.002, `falls ${S.deep[k]}`);
});

test('the shallows are laid once, again after a ride or new ground, and cleared away', () => {
  const T = new Terrain(frame, Z), group = new Set(), W = new Water({ add: (m) => group.add(m), remove: (m) => group.delete(m) }), H = rough(41); T.setTile(at.tx, at.ty, H);
  W.set({ polys: [{ cls: 'lake', flat: true, outer: ring(MX, MZ, 150), holes: [] }], lines: [] }); W.build((x, z) => T.ground(x, z)); const l = W.polys[0], d = digLake(H.slice(), l, frame, Z, at.tx, at.ty); T.setPixels(at.tx, at.ty, d.idx, d.h);
  assert.equal(W.shallows(MX, MZ, T), true); const names = () => [...group].map((m) => m.name).sort(); assert.deepEqual(names(), ['damp', 'water', 'water']);
  assert.equal(W.shallows(MX + 20, MZ, T), false); assert.equal(W.shallows(MX + SHORE.STEP + 1, MZ, T), true); T.epoch++; assert.equal(W.shallows(MX + SHORE.STEP + 1, MZ, T), true); assert.deepEqual(names(), ['damp', 'water', 'water']);
  assert.equal(W.shallows(MX + 3000, MZ, T), true); assert.deepEqual(names(), ['water']);
  // what stands by the water: nothing where the ground lies under it, just outside the map's shore; and it is dry land further off
  assert.ok(W.drowned(MX + 153, MZ, l.level - 0.2)); assert.ok(!W.drowned(MX + 153, MZ, l.level + 0.4)); assert.ok(!W.drowned(MX + 190, MZ, l.level - 0.2)); W.dispose(); assert.equal(group.size, 0);
});

test('in the box round the rider the shallows are the whole lake: every place under water once, none on the beach the map calls lake, all face up', () => {
  const H = rough(31), lake = { outer: ring(MX, MZ, 180, 50, 0.1), holes: [], level: 98.5 }, T = new Terrain(frame, Z); T.setTile(at.tx, at.ty, H); const d = digLake(H, lake, frame, Z, at.tx, at.ty); T.setPixels(at.tx, at.ty, d.idx, d.h);
  for (const k of d.idx) if (centre(k)[0] < MX - 60) T.setPixels(at.tx, at.ty, Uint32Array.of(k), Float32Array.of(101));   // a wide beach
  const S = shoreCells([lake], T, MX, MZ, 0.06), P = S.pos, on = (x, z) => { let n = 0; for (let k = 0; k < P.length; k += 9) { const s = [0, 3, 6].map((e) => { const f = (e + 3) % 9; return (P[k + f] - P[k + e]) * (z - P[k + e + 2]) - (P[k + f + 2] - P[k + e + 2]) * (x - P[k + e]); }); if (s.every((v) => v < 0)) n++; else assert.ok(!s.every((v) => v > 1e-3), 'face up'); } return n; };
  let wet = 0, dry = 0; for (let a = 0; a < 6.28; a += 0.37) for (const r of [20, 70, 110, 150, 163]) {
    const x = MX + r * Math.cos(a) + 0.123, z = MZ + r * Math.sin(a) + 0.077, up = T.ground(x, z) - 98.56, n = on(x, z); if (up > 0.5) { dry++; assert.equal(n, 0, `water ${up} m over the beach`); } else if (up < -0.5 && r <= 150) { wet++; assert.ok(n >= 1, `no water where it is ${-up} m deep`); }
  }
  assert.ok(wet > 30 && dry > 15, `${wet} ${dry}`); assert.ok(S.box[0] < MX - SHORE.R + 1 && S.box[1] > MX + SHORE.R - 1 && S.box[2] < MZ - SHORE.R + 1 && S.box[3] > MZ + SHORE.R - 1);
});

test('a lake the map cuts in two has no ridge along the cut', () => {
  const H = new Float32Array(65536).fill(100), half = (s) => ({ outer: [[MX, MZ - 150], [MX + s * 200, MZ - 150], [MX + s * 200, MZ + 150], [MX, MZ + 150]], holes: [], level: 100 }), L = joinParts([half(-1), half(1)]);
  assert.deepEqual(L[0].cuts, [[0, MX, MZ - 150, MZ + 150]]); assert.deepEqual(L[1].cuts, L[0].cuts);
  const bed = (lakes) => { const G = H.slice(); const c = digTile(G, lakes, frame, Z, at.tx, at.ty); c.idx.forEach((k, i) => { G[k] = c.h[i]; }); let hi = -1e9; for (let k = 0; k < 65536; k++) { const [x, z] = centre(k); if (Math.abs(x - MX) < 120 && Math.abs(z - MZ) < 100) hi = Math.max(hi, G[k]); } return hi; };
  assert.equal(bed(L), 100 - BASIN.DEEP); assert.equal(bed(L.map((l) => ({ ...l, cuts: [] }))), Math.fround(100 - BASIN.SHORE), 'as it was');
  let edge = 0; const G = H.slice(), c = digTile(G, L, frame, Z, at.tx, at.ty); c.idx.forEach((k, i) => { if (Math.abs(centre(k)[1] - MZ + 150) < PX && Math.abs(centre(k)[0] - MX) < 100 && c.h[i] > 99) edge++; }); assert.ok(edge > 10, 'the real shore is one still');
});

test('a pond on a hillside: where its shore goes by the map it runs out to nothing there too, and no dot of it is open water beside the shallows', () => {
  const H = new Float32Array(65536).map((_, k) => 100 - ((k & 255) - 128) * 0.12), T = new Terrain(frame, Z), lake = { cls: 'pond', flat: true, outer: ring(MX, MZ, 24, 14), holes: [], level: 100 }; lake.tris = triangulate(lake);
  T.setTile(at.tx, at.ty, H); const d = digLake(H, lake, frame, Z, at.tx, at.ty); T.setPixels(at.tx, at.ty, d.idx, d.h); const S = shoreCells([lake], T, MX, MZ, 0.06), n = S.pos.length / 3; assert.ok(n > 60);
  const out = (x, z) => Math.min(...lake.outer.map((a, i) => { const b = lake.outer[(i + 1) % lake.outer.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); }));
  let low = 0, dry = 0, by = new Map(); for (let k = 0; k < n; k++) { const x = S.pos[k * 3], z = S.pos[k * 3 + 2], deep = S.deep[k * 2], o = out(x, z); if (deep === SHORE.OPEN) { assert.ok(0.06 + 100 - T.ground(x, z) > SHORE.DEEP - 0.3 && o > 1, `open water ${o} m from the shore`); continue; } assert.ok(deep < SHORE.DEEP * 1.5 + 1e-6, `${deep}`); assert.ok(S.deep[k * 2 + 1] >= 0);
    if (x > MX + 12 && o < 0.02) { low++; if (deep < 0.02) dry++; }
    // the same place has the same depth in whichever triangle it is a corner (but for the last steps to the outline)
    const key = `${x.toFixed(2)},${z.toFixed(2)}`, was = by.get(key); if (was !== undefined && o > SHORE.DEEP * 1.5 / SHORE.EDGE[0]) assert.ok(Math.abs(was - deep) < 0.02, `${was} ${deep}`); by.set(key, deep); }
  assert.ok(low > 6 && dry / low > 0.9, `${dry} of ${low} corners on the downhill shore`);   // (a pixel with land on both sides still goes by the land)
  for (let k = 0; k < n; k += 3) { const P = [0, 1, 2].map((e) => [S.pos[(k + e) * 3], S.pos[(k + e) * 3 + 2]]), a = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]); assert.ok(a < 1e-3, 'face up'); }
});

const { roundShore, CURVE, ringArea, inRing } = await import('../src/water.js');
test('a pond has no corners and no ruled shore: rounded close to the map, the same area, and never across itself', () => {
  const box = [[0, 0], [40, 0], [40, 24], [0, 24]], r = roundShore(box), off = (x, z) => Math.min(...box.map((a, i) => { const b = box[(i + 1) % 4], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); }));
  let turn = 0, n = r.length; for (let i = 0; i < n; i++) { const a = r[(i + n - 1) % n], p = r[i], b = r[(i + 1) % n], c = Math.atan2((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]), (p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1])); turn = Math.max(turn, Math.abs(c)); }
  assert.ok(turn < 0.75, `sharpest ${turn.toFixed(2)} (it was 1.57)`); assert.ok(r.every(([x, z]) => off(x, z) <= CURVE.CUT * 0.36)); assert.ok(Math.abs(ringArea(r)) > 960 * 0.9 && Math.abs(ringArea(r)) < 965); assert.ok(inRing(r, 20, 12) && !inRing(r, 1, 1), 'the corner is land');
  const cross = (a, b, c, d) => { const o = (p, q, s) => (q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
  for (const ring of [r, roundShore([[0, 0], [30, 2], [31, 4], [6, 5], [28, 9], [2, 14]])]) for (let i = 0; i < ring.length; i++) for (let j = i + 2; j < ring.length; j++) assert.ok(!cross(ring[i], ring[(i + 1) % ring.length], ring[j], ring[(j + 1) % ring.length]), `${i} ${j}`);
  // the other way round it is the same shore
  const back = roundShore([...box].reverse()); assert.ok(back.every(([x, z]) => r.some((q) => Math.hypot(q[0] - x, q[1] - z) < 1e-6)));
});
test('a pond cut by a map tile goes on from the same spot next door; fine outlines and tiny pools are left alone', () => {
  const half = [[0, 0], [20, 0], [20, 24], [0, 24]], r = roundShore(half, [false, true, true, false]), has = (x, z) => r.some((p) => p[0] === x && p[1] === z); assert.ok(has(20, 0) && has(20, 24) && !has(0, 0)); assert.equal(r.filter((p) => p[0] > 19.99).length, 2, 'the cut is straight');
  const fine = Array.from({ length: CURVE.MOST + 1 }, (_, i) => [60 * Math.cos(i / (CURVE.MOST + 1) * 6.2832), 60 * Math.sin(i / (CURVE.MOST + 1) * 6.2832)]); assert.equal(roundShore(fine), fine); const tiny = [[0, 0], [1, 0], [1, 1]]; assert.deepEqual(roundShore(tiny), tiny);
  for (const k of ['swimming_pool', 'dock', 'ocean']) assert.ok(CURVE.KEEP.has(k));
});
