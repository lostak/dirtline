// Holes in the elevation data are filled from the level above, so no park has walls that aren't there (src/heights.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { HOLE, holed, quarter, mend, above, loadHeights, forgetAbove, seams, closeSeams } from '../src/heights.js';
import { decodeHeights } from '../src/decode.js';

// a mountainside, as metres at zoom-14 pixel (X, Y); a tile of it at any zoom from 14 up, averaged the way the source is
const land = (X, Y) => 1500 + 0.9 * X - 0.6 * Y + 40 * Math.sin(X / 31) * Math.cos(Y / 27);
const TX = 8470, TY = 5892;
const metres = (z, tx, ty) => { const k = 2 ** (14 - z), h = new Float32Array(65536); for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const X = ((tx * 256 + x + 0.5) * k) - TX * 256, Y = ((ty * 256 + y + 0.5) * k) - TY * 256; h[y * 256 + x] = land(X, Y); } return h; };
const rgbaOf = (h) => { const o = new Uint8ClampedArray(h.length * 4); for (let i = 0; i < h.length; i++) { const v = Math.round((h[i] + 32768) * 256); o[i * 4] = v >> 16; o[i * 4 + 1] = (v >> 8) & 255; o[i * 4 + 2] = v & 255; o[i * 4 + 3] = 255; } return o; };
const url = (z, x, y) => `https://dem.test/terrarium/${z}/${x}/${y}.png`;
// a server whose tiles are the land, but for those `odd` changes; it counts what is asked for
const server = (odd = {}) => { const asked = []; return { asked, read: async (u) => { asked.push(u); const [z, x, y] = u.match(/(\d+)\/(\d+)\/(\d+)\.png/).slice(1).map(Number), h = metres(z, x, y), f = odd[`${z}/${x}/${y}`]; if (f === null) throw new Error('404'); if (f) f(h); return rgbaOf(h); } }; };
const worst = (a, b, skip = 1) => { let w = 0; for (let y = skip; y < 256 - skip; y++) for (let x = skip; x < 256 - skip; x++) w = Math.max(w, Math.abs(a[y * 256 + x] - b[y * 256 + x])); return w; };
const truth = metres(14, TX, TY), key = `14/${TX}/${TY}`;

test('a good tile is read as before, with one request', async () => {
  forgetAbove(); const s = server(), r = await loadHeights(url(14, TX, TY), s.read);
  assert.equal(r.mended, ''); assert.equal(s.asked.length, 1);
  assert.deepEqual(r.heights, decodeHeights(rgbaOf(truth)));
});

test('an empty tile becomes the same land from the level above, within 2 m, and meets its neighbours', async () => {
  forgetAbove(); const s = server({ [key]: (h) => h.fill(-32768) }), r = await loadHeights(url(14, TX, TY), s.read);
  assert.equal(r.mended, 'all'); assert.deepEqual(s.asked, [url(14, TX, TY), url(13, TX >> 1, TY >> 1)]);
  assert.ok(worst(r.heights, truth) < 2, `worst ${worst(r.heights, truth).toFixed(2)} m`);
  const right = (await loadHeights(url(14, TX + 1, TY), s.read)).heights;
  for (let y = 1; y < 255; y++) assert.ok(Math.abs(r.heights[y * 256 + 255] - right[y * 256]) < 4, `step at the edge, row ${y}`);
  // all four quarters of the tile above land where they belong
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1]]) {
    const t = metres(14, TX + dx, TY + dy), q = quarter(metres(13, (TX + dx) >> 1, (TY + dy) >> 1), TX + dx, TY + dy);
    assert.ok(worst(q, t) < 2, `quarter ${dx},${dy}: ${worst(q, t).toFixed(2)}`);
  }
});

test('a row or a pit of nothing is patched and the rest of the tile is left exactly alone', async () => {
  forgetAbove(); const s = server({ [key]: (h) => { for (let x = 0; x < 256; x++) h[189 * 256 + x] = -5400; h[40 * 256 + 60] = -1110; h[40 * 256 + 61] = truth[40 * 256 + 61] - 90; } });
  const r = await loadHeights(url(14, TX, TY), s.read), plain = decodeHeights(rgbaOf(truth)); assert.equal(r.mended, 'part');
  assert.ok(worst(r.heights, truth) < 3, `worst ${worst(r.heights, truth).toFixed(2)} m`);
  for (const y of [10, 100, 150, 220]) for (let x = 0; x < 256; x++) assert.equal(r.heights[y * 256 + x], plain[y * 256 + x]);
});

test('a hole in the level above too: looks further up, but not for ever; with nothing above it still loads', async () => {
  forgetAbove(); const void_ = (h) => h.fill(-32768), up = (n) => `${14 - n}/${TX >> n}/${TY >> n}`;
  const two = server({ [key]: void_, [up(1)]: void_ }), r = await loadHeights(url(14, TX, TY), two.read);
  assert.equal(two.asked.length, 3); assert.ok(worst(r.heights, truth) < 8, `from two up: ${worst(r.heights, truth).toFixed(1)}`);
  forgetAbove(); const all = server(Object.fromEntries([0, 1, 2, 3, 4, 5].map((n) => [up(n), void_])));
  const f = await loadHeights(url(14, TX, TY), all.read); assert.equal(all.asked.length, 1 + HOLE.UP); assert.ok(f.heights.every(Number.isFinite));
  forgetAbove(); const off = server({ [key]: void_, [up(1)]: null }), o = await loadHeights(url(14, TX, TY), off.read);
  assert.equal(o.mended, ''); assert.ok(o.heights.every(Number.isFinite));
});

test('the tile above is fetched once for all its children', async () => {
  forgetAbove(); const odd = {}; for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) odd[`14/${TX + dx}/${TY + dy}`] = (h) => h.fill(-32768);
  const s = server(odd); await Promise.all(Object.keys(odd).map((k) => loadHeights(`https://dem.test/terrarium/${k}.png`, s.read)));
  assert.equal(s.asked.filter((u) => u.includes('/13/')).length, 1);
});

test('sea is not a hole: a coast running down to the deep asks for nothing', async () => {
  const sea = new Float32Array(65536); for (let i = 0; i < 65536; i++) sea[i] = 30 - (i % 256) * 9;      // a steep shelf, 2 km deep
  assert.equal(holed(sea), false); assert.equal(holed(new Float32Array(65536).fill(-4200)), false); assert.equal(holed(new Float32Array(65536).fill(-430)), false);
  assert.equal(holed(new Float32Array(65536).fill(-32768)), true);
  const pit = new Float32Array(65536).fill(187); pit[5000] = -1110; assert.equal(holed(pit), true);
  assert.equal(holed(truth), false);
});

test('checked against the level above: a good tile stays, a poor stand-in for the land goes', () => {
  const p = quarter(metres(13, TX >> 1, TY >> 1), TX, TY), good = truth.slice();
  assert.equal(mend(good, p), ''); assert.deepEqual(good, truth);
  const poor = truth.map((v, i) => v + 14 * Math.sin(i / 900)); assert.equal(mend(poor, p), 'all'); assert.deepEqual(poor, p);
});

test('the tile above: right numbers, whatever else is in the address', () => {
  assert.equal(above(url(14, 8471, 5893)), url(13, 4235, 2946));
  assert.equal(above('https://s3.test/a/v1/terrarium/3/5/2.png?k=1'), 'https://s3.test/a/v1/terrarium/2/2/1.png?k=1');
  assert.equal(above(url(0, 0, 0)), null); assert.equal(above('https://x.test/tile.png'), null);
});

// two sheets of the survey meet at pixel `at`: some of nothing (0 m) in each of these (as at 5 W over Fort William, and at 50 N)
const SLOT = [0.02, 0.12, 0.29, 0.34, 0.2, 0.05], slot = (h, at, across = false) => h.map((v, i) => { const k = (across ? i >> 8 : i & 255) - at; return v * (1 - (SLOT[k] || 0)); });
test('a slot where two sheets of the survey meet is found, closed to within a metre, and nothing else is touched', () => {
  for (const at of [6, 113, 228, 244]) for (const across of [false, true]) {
    const h = slot(truth, at, across); assert.ok(Math.max(...truth.map((v, i) => v - h[i])) > 400, 'a deep one'); const found = seams(h, across); assert.equal(found.length, 1); assert.ok(found[0].a <= at && found[0].b >= at + 5 && found[0].from === 0 && found[0].to === 255, JSON.stringify(found)); assert.equal(seams(h, !across).length, 0);
    assert.equal(closeSeams(h), 1); let worst = 0, moved = 0; for (let i = 0; i < 65536; i++) { const d = Math.abs(h[i] - truth[i]), k = (across ? i >> 8 : i & 255) - at; worst = Math.max(worst, d); if (d > 0.001 && (k < -4 || k > 9)) moved++; } assert.ok(worst < 1, `${at} ${across}: ${worst}`); assert.equal(moved, 0);
  }
});
test('a slot that begins inside the tile (Cornwall) is closed from there on', () => {
  for (const up of [false, true]) { const whole = slot(truth, 90), h = truth.map((v, i) => ((i >> 8) >= 120 !== up ? whole[i] : v)), [s] = seams(h); assert.ok(up ? s.from === 0 && Math.abs(s.to - 120) < 5 : s.to === 255 && Math.abs(s.from - 120) < 5, JSON.stringify(s)); assert.equal(closeSeams(h), 1); assert.ok(h.every((v, i) => Math.abs(v - truth[i]) < 1)); }
});
test('no slot where there is none: the land, a cliff, a canal, a steep gully, a sea', () => {
  const X = (i) => i & 255, Y = (i) => i >> 8, whole = (h, n) => { const was = h.slice(); assert.equal(closeSeams(h), 0, n); assert.deepEqual(h, was, n); };
  whole(truth.slice(), 'land'); whole(truth.map((v, i) => (X(i) > 120 ? v - 300 : v)), 'a cliff'); whole(truth.map((v, i) => (Math.abs(X(i) - 90) < 3 ? 1500 + 0.9 * 90 - 0.6 * 128 - 40 : v)), 'a railway cutting, level');
  whole(new Float32Array(65536).map((_, i) => (Math.abs(X(i) - 90) < 2 ? 42 : 45)), 'a canal'); whole(new Float32Array(65536), 'the sea');
  whole(truth.map((v, i) => (Math.abs(X(i) - 90) < 3 && Y(i) > 60 && Y(i) < 190 ? v * 0.75 : v)), 'a quarry, in from every edge');
  whole(truth.map((v, i) => v - 300 * Math.max(0, 1 - Math.abs(X(i) - 90 - Y(i) / 12) / 4)), 'a gully that is not quite straight');
});
test('a tile comes out of the loader with its slot closed', async () => {
  forgetAbove(); const u = url(15, 9, 9), got = (await loadHeights(u, async () => rgbaOf(slot(truth, 113)))).heights, want = decodeHeights(rgbaOf(truth)); let worst = 0; for (let i = 0; i < 65536; i++) worst = Math.max(worst, Math.abs(got[i] - want[i])); assert.ok(worst < 1, `${worst}`);
});

test('both loaders use it, and the world holds a hole\'s neighbours against the level above', async () => {
  const src = async (f) => readFile(new URL(`../src/${f}`, import.meta.url), 'utf8');
  assert.ok((await src('tiles.worker.js')).includes('await loadHeights(m.url, (url, ms) => (m.png && url === m.url ? readHeights(m.png) : fetchHeights(url, ms)), m)') && (await src('loader.js')).includes('await loadHeights(job.url, readHeights, job)'));
  const { World } = await import('../src/world.js');
  const asked = [], tiles = new Map(), loader = { request: (j) => { asked.push([j.tx, j.ty, j.check]); return Promise.resolve({ ok: true, heights: new Float32Array(65536), mended: j.ty === 11 ? 'all' : j.ty === 12 && j.check ? 'all' : '' }); } };
  const w = Object.assign(Object.create(World.prototype), { tiles, loader, terrain: { setTile() {} }, queueBuild() {}, digOut() {} });
  const { tileKey } = await import('../src/geo.js');
  for (const ty of [10, 11, 12, 13, 14, 15]) tiles.set(tileKey(14, 5, ty), { key: tileKey(14, 5, ty), tx: 5, ty, ring: 1, state: 'new' });
  for (const t of tiles.values()) w.requestHeights(t);
  for (let i = 0; i < 40; i++) await null;
  // 11 is a hole; 10 and 12 get checked, 12 turns out poor, so 13 is checked too, and it stops there
  assert.deepEqual(asked.filter((a) => a[2]).map((a) => a[1]).sort(), [10, 12, 13]);
  assert.ok([...tiles.values()].every((t) => t.state === 'ready'));
});
test('a rider\'s line over land that is not loaded yet gets its heights from there, the same to a hair as when it is', async () => {
  const { World } = await import('../src/world.js'), { Terrain } = await import('../src/terrain.js'), { makeFrame, tileKey } = await import('../src/geo.js');
  const F = makeFrame(50.06, -122.95), hill = (px, py) => 900 + 200 * Math.sin(px / 90) + 0.3 * (py % 700), tile = (tx, ty) => Float32Array.from({ length: 65536 }, (_, i) => hill(tx * 256 + (i & 255), ty * 256 + (i >> 8)));
  const T = new Terrain(F, 14), all = new Terrain(F, 14), cx = Math.floor(T.px0 / 256), cy = Math.floor(T.yOf(0) / 256); T.setTile(cx, cy, tile(cx, cy)); for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) all.setTile(cx + i, cy + j, tile(cx + i, cy + j));
  const g = []; for (let i = 0; i < 400; i++) { const x = -3000 + i * 15, z = 1800 * Math.sin(i / 50); g.push(x, T.ground(x, z), z, 0.5); } const asked = []; let fails = 2;
  const w = { frame: F, terrain: T, loader: { request: async (m) => { asked.push(tileKey(m.z, m.tx, m.ty)); if (fails-- > 0) return { ok: false }; return { ok: true, heights: tile(m.tx, m.ty) }; } } }, before = g.slice(), out = await World.prototype.groundLine.call(w, g);
  assert.equal(out, g); let worst = 0, was = 0; for (let i = 0; i < g.length; i += 4) { worst = Math.max(worst, Math.abs(g[i + 1] - all.ground(g[i], g[i + 2]))); was = Math.max(was, Math.abs(before[i + 1] - all.ground(g[i], g[i + 2]))); assert.deepEqual([g[i], g[i + 2], g[i + 3]], [before[i], before[i + 2], 0.5]); }
  assert.ok(was > 100 && worst < 0.01, `${was} ${worst}`); assert.equal(new Set(asked).size, asked.length - 2, 'each tile once, and again when it failed'); asked.length = 0; await World.prototype.groundLine.call({ ...w, terrain: all }, g); assert.equal(asked.length, 0);
});
