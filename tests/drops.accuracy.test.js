// Every featured trail's drop comes with the park's data (scripts/spot-drops.mjs), so the daily trail is the same one on every
// phone, whatever ground has come in, and it starts at the top.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parseArea } from '../src/trails.js';
import { areaSteps } from '../src/world.js';
import { makeFrame, tileAt, unpackPark } from '../src/geo.js';
import { mergeRoutes, listRoutes, listable, routeStats } from '../src/runs.js';
import { dailyRoute, dailySpot } from '../src/daily.js';
import { FEATURED } from '../src/spots.js';
import { dropsOf } from '../scripts/spot-drops.mjs';

const read = (id) => unpackPark(JSON.parse(readFileSync(new URL(`../data/trails/${id}.json`, import.meta.url), 'utf8')));
const routesOf = (j, frame = makeFrame(j.lat, j.lon)) => mergeRoutes(parseArea(j.elements, frame).trails);

test('every trail the game lists at every featured spot has its drop', () => {
  for (const f of readdirSync(new URL('../data/trails/', import.meta.url))) {
    const j = read(f.slice(0, -5)), ids = routesOf(j).filter(listable).map((r) => r.id); assert.ok(j.drops, f);
    assert.deepEqual(ids.filter((id) => !Number.isFinite(j.drops[id])), [], f); assert.equal(Object.keys(j.drops).length, new Set(ids).size, f);
    for (const id of ids) assert.ok(Math.abs(j.drops[id]) < 2300, `${f} ${id}: ${j.drops[id]} m`);
  }
});

test('the game works the trails out in steps and still finds the same ones', () => {
  const j = read('whistler'), area = parseArea(j.elements, makeFrame(j.lat, j.lon)); for (const s of areaSteps(area)) s();
  const R = mergeRoutes(area.trails).filter(listable); assert.ok(R.length > 100); for (const r of R) assert.ok(Number.isFinite(j.drops[r.id]), r.name);
});

test('the drops are the ground\'s: read from the tiles, both ends, the way the game reads them', async () => {
  const j = read('angelfire'), frame = makeFrame(j.lat, j.lon), hill = (px, py) => 2600 + (px % 100000) * 0.02 - (py % 100000) * 0.03, asked = new Set();
  const D = await dropsOf(j, async (url) => { asked.add(url); const [, x, y] = /14\/(\d+)\/(\d+)\.png/.exec(url).map(Number), px = new Uint8Array(256 * 256 * 4); for (let i = 0; i < 65536; i++) { const h = Math.round((hill(x * 256 + (i & 255), y * 256 + (i >> 8)) + 32768) * 256); px.set([h >> 16, (h >> 8) & 255, h & 255, 255], i * 4); } return px; });
  const { lonToPx, latToPx } = await import('../src/geo.js'), at = (p) => hill(lonToPx(frame.lon0 + p.x / frame.kx, 14) - 0.5, latToPx(frame.lat0 - p.z / frame.kz, 14) - 0.5); let n = 0;
  for (const r of routesOf(j, frame).filter(listable)) { const want = at(r.pts[0]) - at(r.pts[r.pts.length - 1]); assert.ok(Math.abs(D[r.id] - want) < 0.15, `${r.name}: ${D[r.id]} and ${want.toFixed(2)}`); n++; }
  assert.ok(n > 20 && asked.size < 80, `${n} trails, ${asked.size} tiles`);
});

test('the daily is one trail for everybody, from the top down, on a slow line and a fast one', () => {
  const days = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 11, 10 + i)).toISOString().slice(0, 10)); let old = 0, turned = 0;
  for (const day of days) {
    const j = read(dailySpot(day, FEATURED).id), frame = makeFrame(j.lat, j.lon), o = tileAt(frame, 14, 0, 0), hill = (x, z) => 1500 + z * 0.13 - x * 0.07, picks = new Set(), was = new Set();
    for (const ring of [1, 2, 9]) {
      const has = (x, z) => { const t = tileAt(frame, 14, x, z); return Math.max(Math.abs(t.tx - o.tx), Math.abs(t.ty - o.ty)) <= ring; }, h = (x, z) => (has(x, z) ? hill(x, z) : 0);
      const r = dailyRoute(day, listRoutes(routesOf(j, frame), h, has, j.drops)); assert.ok(r && r.fall >= 12, `${day}: there is one`); picks.add(r.id);
      const w = dailyRoute(day, listRoutes(routesOf(j, frame), h, has)); was.add(w && w.id);
      // its ground not here yet: still the right way round, with its true drop
      if (!r.statsOk) { const d = j.drops[r.id], raw = routesOf(j, frame).find((q) => q.id === r.id); assert.equal(r.drop, Math.abs(d)); assert.deepEqual(r.pts[0], d < -2 ? raw.pts[raw.pts.length - 1] : raw.pts[0], `${day}: ${r.name} starts at its top`); turned++; }
    }
    assert.equal(picks.size, 1, `${day}: ${[...picks]}`); if (was.size > 1) old++;
  }
  assert.ok(old > 5, `measured on the spot it differed on ${old} of 30 days`); assert.ok(turned > 5, `${turned} times its ground was not in`);
});

test('there is a daily at every park, and a proper descent wherever the map has one', () => {
  let small = 0;
  for (const f of FEATURED.filter((s) => s.kind === 'park')) {
    const j = read(f.id), L = listRoutes(routesOf(j), null, null, j.drops), big = L.some((r) => r.kind === 'mtb' && r.fall >= 60 && r.len >= 600);
    for (const day of ['2026-12-01', '2026-12-26', '2027-03-04'].filter((d) => !f.added || d >= f.added)) { const r = dailyRoute(day, L); assert.ok(r, `${f.id}: none`); if (big) assert.ok(r.fall >= 60 && r.len >= 600, `${f.id}: ${r.name} ${r.fall} m`); }
    if (!big) small++;
  }
  assert.ok(small >= 1 && small <= 4, `${small} parks have to do with less`);
});

test('every trail runs the same way on every phone, whatever ground is in, and never turns round later', () => {
  const j = read('whistler'), frame = makeFrame(j.lat, j.lon), o = tileAt(frame, 14, 0, 0), hill = (x, z) => 1500 - z * 0.2 + x * 0.1, tops = [], L = [];   // (a made-up slope that runs against many of the real ones)
  for (const ring of [0, 1, 2, 9]) {
    const has = (x, z) => { const t = tileAt(frame, 14, x, z); return Math.max(Math.abs(t.tx - o.tx), Math.abs(t.ty - o.ty)) <= ring; }, list = listRoutes(routesOf(j, frame), (x, z) => (has(x, z) ? hill(x, z) : 0), has, j.drops);
    tops.push(new Map(list.map((r) => [r.id, r.pts[0]]))); L.push(list);
  }
  const sure = L[0].filter((r) => r.fall > 2); assert.ok(sure.length > 100); for (const r of sure) for (const t of tops) assert.deepEqual(t.get(r.id), tops[0].get(r.id), r.name);
  let against = 0; for (const r of sure) { const top = r.pts[0]; assert.ok(routeStats(r, hill) && r.statsOk); assert.equal(r.pts[0], top); if (hill(r.pts.at(-1).x, r.pts.at(-1).z) > hill(top.x, top.z) + 2) against++; } assert.ok(against > 20, `${against} would have turned round`);
});
