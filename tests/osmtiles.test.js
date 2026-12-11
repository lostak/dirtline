import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeTile } from '../src/mvt.js';
import { tilesForArea, clipLine, omtTags, elementsFromTiles } from '../src/osmtiles.js';
import { parseArea } from '../src/trails.js';
import { mergeRoutes } from '../src/runs.js';
import { makeFrame, lonToPx, latToPx } from '../src/geo.js';

import { encodeTile } from './mvtenc.js';

test('mvt decodes layers, tags and line geometry', () => {
  const buf = encodeTile({
    transportation: [{ tags: { class: 'path', subclass: 'path', mtb_scale: 3 }, lines: [[[10, 20], [100, 200], [50, 4000]]] }],
    water: [{ tags: { class: 'lake' }, lines: [[[0, 0], [5, 5]]] }],
  });
  const all = decodeTile(buf);
  assert.deepEqual(Object.keys(all).sort(), ['transportation', 'water']);
  const t = all.transportation;
  assert.equal(t.extent, 4096);
  assert.equal(t.features.length, 1);
  assert.deepEqual(t.features[0].tags, { class: 'path', subclass: 'path', mtb_scale: 3 });
  assert.deepEqual(t.features[0].geom, [[[10, 20], [100, 200], [50, 4000]]]);
  const only = decodeTile(buf, new Set(['water']));
  assert.deepEqual(Object.keys(only), ['water']);
});

test('tilesForArea covers the circle, nearest first', () => {
  const ts = tilesForArea(50.11, -122.95, 5000);
  assert.ok(ts.length > 20 && ts.length < 80, `got ${ts.length}`);
  const cx = Math.floor(lonToPx(-122.95, 14) / 256), cy = Math.floor(latToPx(50.11, 14) / 256);
  assert.deepEqual([ts[0].x, ts[0].y], [cx, cy]);
  for (let i = 1; i < ts.length; i++) assert.ok(ts[i].d >= ts[i - 1].d);
});

test('clipLine trims buffered geometry to the tile', () => {
  assert.deepEqual(clipLine([[-100, 50], [100, 50]], 4096), [[[0, 50], [100, 50]]]);
  const parts = clipLine([[100, 100], [5000, 100], [5000, 200], [100, 200]], 4096);
  assert.equal(parts.length, 2);
  assert.deepEqual(parts[0], [[100, 100], [4096, 100]]);
  assert.deepEqual(parts[1], [[4096, 200], [100, 200]]);
  assert.deepEqual(clipLine([[-10, -10], [-5, -20]], 4096), []);
});

test('omtTags keeps rideable ways and lifts only', () => {
  assert.deepEqual(omtTags({ class: 'path', subclass: 'path', mtb_scale: 2 }), { highway: 'path', 'mtb:scale': '2' });
  assert.equal(omtTags({ class: 'path', subclass: 'footway' }), null);
  assert.deepEqual(omtTags({ class: 'path', subclass: 'footway', bicycle: 'yes' }), { highway: 'footway', bicycle: 'yes' });
  assert.equal(omtTags({ class: 'path', subclass: 'steps' }), null);
  assert.equal(omtTags({ class: 'primary' }), null);
  assert.deepEqual(omtTags({ class: 'aerialway', subclass: 'chair_lift' }), { aerialway: 'chair_lift' });
  assert.deepEqual(omtTags({ class: 'track', oneway: 1 }), { highway: 'track', oneway: 'yes' });
});

test('tiles become Overpass-like ways: clipped, joined across tiles, named', () => {
  const lat = 50.1, lon = -122.95;
  const tx = Math.floor(lonToPx(lon, 14) / 256), ty = Math.floor(latToPx(lat, 14) / 256);
  // one trail running east across the boundary of two tiles (each tile has the buffered overlap), named in the name layer
  const A = encodeTile({
    transportation: [
      { tags: { class: 'path', subclass: 'path', mtb_scale: 3 }, lines: [[[3000, 1000], [3600, 1300], [4300, 1400]]] },
      { tags: { class: 'aerialway', subclass: 'chair_lift' }, lines: [[[500, 3000], [1500, 500]]] },
      { tags: { class: 'path', subclass: 'steps' }, lines: [[[10, 10], [20, 20]]] },
    ],
    transportation_name: [
      { tags: { class: 'path', subclass: 'path', name: 'Dirt Merchant' }, lines: [[[3000, 1000], [3600, 1300], [4300, 1400]]] },
      { tags: { class: 'aerialway', name: 'Fitz Express' }, lines: [[[500, 3000], [1500, 500]]] },
    ],
  });
  const B = encodeTile({
    transportation: [{ tags: { class: 'path', subclass: 'path', mtb_scale: 3 }, lines: [[[-496, 1300], [204, 1400], [900, 1900]]] }],
    transportation_name: [{ tags: { class: 'path', name: 'Dirt Merchant' }, lines: [[[-496, 1300], [204, 1400], [900, 1900]]] }],
  });
  const tiles = [
    { z: 14, x: tx, y: ty, layers: decodeTile(A) },
    { z: 14, x: tx + 1, y: ty, layers: decodeTile(B) },
  ];
  const { elements } = elementsFromTiles(tiles, lat, lon);
  const trails = elements.filter((e) => e.tags.highway);
  const lifts = elements.filter((e) => e.tags.aerialway);
  assert.equal(lifts.length, 1);
  assert.equal(lifts[0].tags.name, 'Fitz Express');
  assert.ok(!elements.some((e) => e.tags.highway === 'steps'));
  assert.ok(trails.every((e) => e.tags.name === 'Dirt Merchant'));
  const area = parseArea(elements, makeFrame(lat, lon));
  assert.equal(area.lifts.length, 1);
  assert.ok(area.lifts[0].rideable);
  assert.ok(area.trails.every((t) => t.kind === 'mtb' && t.diff >= 0));
  const routes = mergeRoutes(area.trails);
  assert.equal(routes.length, 1, 'tile pieces merge into one route');
  assert.ok(routes[0].len > 400, `len ${routes[0].len}`);
  // stable ids between loads
  assert.deepEqual(elementsFromTiles(tiles, lat, lon).elements.map((e) => e.id), elements.map((e) => e.id));
});
