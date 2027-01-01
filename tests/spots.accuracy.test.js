// The featured places: each has its map data, enough to ride, and the land under it is whole (scripts/spot-steps.mjs)
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, readdirSync } from 'node:fs';
import { FEATURED } from '../src/spots.js'; import { parseArea } from '../src/trails.js'; import { makeFrame, unpackPark } from '../src/geo.js'; import { stepsOf, STEPS } from '../scripts/spot-steps.mjs';

test('each place has a file of its own, baked round the point the list names, with trails enough and no two places alike', () => {
  const ids = FEATURED.map((f) => f.id); assert.equal(new Set(ids).size, ids.length); assert.equal(new Set(FEATURED.map((f) => f.name)).size, ids.length); assert.ok(ids.length >= 58, `${ids.length}`);
  assert.deepEqual(readdirSync(new URL('../data/trails/', import.meta.url)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort(), [...ids].sort());
  for (const f of FEATURED) {
    const j = unpackPark(JSON.parse(readFileSync(new URL(`../data/trails/${f.id}.json`, import.meta.url)))); assert.equal(j.lat, f.lat, f.id); assert.equal(j.lon, f.lon, f.id); assert.ok(f.blurb.length > 20 && f.blurb.length <= 90 && f.blurb.endsWith('.'), `${f.id}: ${f.blurb}`);
    if (!f.added || f.added < '2027-01-01') continue; const T = parseArea(j.elements, makeFrame(f.lat, f.lon)).trails.filter((t) => t.kind === 'mtb'), km = T.reduce((s, t) => s + t.len, 0) / 1000, named = new Set(T.map((t) => t.name).filter(Boolean)).size;
    assert.ok(km > 8 && named >= 5, `${f.id}: ${km.toFixed(0)} km, ${named} names`); assert.ok(Object.keys(j.drops || {}).length >= 5, `${f.id}: how far its trails drop came with it`);
  }
});
test('a step in the land is told from a steep trail', () => {
  const t = { pts: [{ x: 0, z: 0 }, { x: 2990, z: 0 }], len: 2990 }; let r = stepsOf([t], (x) => x * 0.6); assert.equal(r.steps, 0); assert.ok(Math.abs(r.worst - 3.6) < 1e-6); assert.ok(Math.abs(r.km - 2.99) < 0.01); assert.equal(r.broken, false);
  r = stepsOf([t], (x) => 45 * Math.floor(x / 500)); assert.equal(r.steps, 5); assert.equal(r.broken, true); assert.equal(stepsOf([t], () => null).km, 0); assert.ok(STEPS.STEP > STEPS.EVERY);
});
