// The coarse photo a ground tile wears until its own is in (src/firstlook.js), and the heights that melt its snow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { FirstLook, LOOK, partOf } from '../src/firstlook.js';
import { landUnder, snowShare, meltSnow, summerSnowLine } from '../src/melt.js';
import { pxToLat, pxToLon, tileKey } from '../src/geo.js';

const flush = () => new Promise((r) => setTimeout(r, 0));
const rig = () => {
  const asked = [], worn = [], gone = [];
  const F = new FirstLook((z, x, y, wanted) => new Promise((ok) => asked.push({ key: `${z}/${x}/${y}`, wanted, ok, give() { const t = new THREE.Texture({ width: 256, height: 256, close() { gone.push(`${z}/${x}/${y}`); } }); ok(t); return flush(); }, fail() { ok(null); return flush(); } })), (u, t) => worn.push([u, t]));
  return { F, asked, worn, gone };
};
const tile = (tx, ty, z = 14) => ({ z, tx, ty });

test('the part of the picture is the very ground the tile covers', () => {
  for (const [z, tx, ty] of [[14, 2594, 5569], [14, 2595, 5568], [14, 16383, 0], [13, 1297, 2784]]) {
    const p = partOf(z, tx, ty), size = 256; assert.equal(p.z, LOOK.ZOOM);
    for (const [u, v] of [[0, 0], [1, 1], [0.25, 0.5]]) {
      const lon = pxToLon((p.x + p.at[0] + u * p.share) * size, p.z), lat = pxToLat((p.y + p.at[1] + v * p.share) * size, p.z);
      assert.ok(Math.abs(lon - pxToLon((tx + u) * size, z)) < 1e-9 && Math.abs(lat - pxToLat((ty + v) * size, z)) < 1e-9);
    }
  }
  assert.deepEqual(partOf(11, 324, 696), { z: 11, x: 324, y: 696, at: [0, 0], share: 1 });
});

test('sixteen tiles share one picture; each shows its own part as soon as its ground stands, whichever comes first', async () => {
  const { F, asked, worn } = rig(), T = []; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) T.push(tile(400 + x, 800 + y));
  T.forEach((t) => F.want(t)); assert.deepEqual(asked.map((a) => a.key), ['12/100/200']);
  F.stands(T[5]); assert.equal(worn.length, 0); await asked[0].give(); assert.deepEqual(worn.map(([u]) => u), [T[5]], 'ground first, then the picture');
  F.stands(T[14]); F.stands(T[14]); assert.equal(worn.length, 2, 'picture first, then the ground, once');
  assert.deepEqual([worn[0][1].offset.toArray(), worn[0][1].repeat.toArray()], [[0.25, 0.25], [0.25, 0.25]]); assert.deepEqual(worn[1][1].offset.toArray(), [0.5, 0.75]);
  assert.equal(worn[0][1].source, worn[1][1].source, 'one picture in memory'); assert.equal(asked.length, 1);
});

test('a tile with its own photo is never dressed in the coarse one again, and the picture goes with its last user', async () => {
  const { F, asked, worn, gone } = rig(), a = tile(400, 800), b = tile(401, 800); F.want(a); F.want(b); F.stands(a); F.stands(b);
  F.done(a); await asked[0].give(); assert.deepEqual(worn.map(([u]) => u), [b]); assert.equal(gone.length, 0); F.done(b); assert.deepEqual(gone, ['12/100/200']); assert.equal(F.pics.size, 0); assert.equal(F.users.size, 0); F.done(b);
  // everyone gone before it arrived: not wanted any more, and let go if it comes anyway
  const c = tile(500, 800); F.want(c); assert.equal(asked[1].wanted(), true); F.done(c); assert.equal(asked[1].wanted(), false); await asked[1].give(); assert.equal(gone.length, 2); assert.equal(worn.length, 1);
});

test('one that failed is asked for again once the ground stands, and not for ever', async () => {
  const { F, asked, worn } = rig(), a = tile(400, 800), b = tile(401, 800); F.want(a); F.want(b); await asked[0].fail(); assert.equal(asked.length, 1);
  F.stands(a); F.stands(b); assert.equal(asked.length, 2); await asked[1].give(); assert.equal(worn.length, 2);
  const c = tile(500, 800); F.want(c); F.stands(c); for (let i = 2; i < asked.length && i < 20; i++) await asked[i].fail(); assert.ok(asked.length <= 5, `${asked.length - 2} tries`);
});

test('heights under a coarse picture: from the fine tiles inside it, else the coarse one round it, null without any', () => {
  const at = [12, 100, 200], fill = (h) => new Float32Array(65536).fill(h), stores = new Map([[14, { tiles: new Map() }], [11, { tiles: new Map() }]]);
  assert.equal(landUnder(stores, at), null);
  stores.get(14).tiles.set(tileKey(14, 401, 802), fill(900)); let h = landUnder(stores, at, 32); assert.ok(h.every((v) => v === 900), 'the rest gets the mean');
  // z 11: 50/100 holds it in its north-west quarter; height = the column
  stores.get(11).tiles.set(tileKey(11, 50, 100), Float32Array.from({ length: 65536 }, (_, i) => i % 256)); h = landUnder(stores, at, 32);
  assert.equal(h[17 * 32 + 9], 900); assert.equal(h[0], 2); assert.equal(h[31], 126); assert.equal(h[31 * 32 + 16], 66);
});

test('its snow melts by those heights: gone below the summer line, still there above it', () => {
  const n = 64, lat = 46, line = summerSnowLine(lat), px = new Uint8ClampedArray(n * n * 4).fill(245), H = new Float32Array(32 * 32).map((_, i) => (i % 32 < 16 ? line - 1500 : line + 600));
  assert.ok(snowShare(px, n) > 0.95); assert.ok(meltSnow(px, n, H, lat, 32) > n * n * 0.4); const g = (x, y) => px[(y * n + x) * 4 + 2]; assert.ok(g(5, 30) < 150); assert.equal(g(60, 30), 245);
  assert.equal(snowShare(new Uint8ClampedArray(n * n * 4).fill(90), n), 0);
});
