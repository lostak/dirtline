// Where a ride starts follows from the place alone: two friends who open one link stand at the same trail, however fast each one's
// ground came in, and a drop guessed from half a trail never beats a measured one (src/runs.js startRoute).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { FEATURED } from '../src/spots.js';
import { gunzipSync } from 'node:zlib';
import { parseArea } from '../src/trails.js';
import { makeFrame, tileAt, unpackPark } from '../src/geo.js';
import { mergeRoutes, listRoutes, startRoute, START_NEAR } from '../src/runs.js';
import { World } from '../src/world.js';

const j = JSON.parse(gunzipSync(await readFile(new URL('./fixtures/whistler.json.gz', import.meta.url)))), frame = makeFrame(j.lat, j.lon);
const onStart = (x, z) => World.prototype.onStart.call({ frame }, x, z), hill = (x, z) => 1200 + z * 0.09 - x * 0.05 + 40 * Math.sin(x / 300) * Math.cos(z / 410);
const start = (has) => { const L = listRoutes(mergeRoutes(parseArea(j.elements, frame).trails), (x, z) => (has(x, z) ? hill(x, z) : 0), has); return { L, r: startRoute(L, onStart), any: startRoute(L.map((r) => ({ ...r, statsOk: false }))) }; };

test('the ground a ride waits for: the pin\'s tile and the eight round it', () => {
  const o = tileAt(frame, 14, 0, 0); let n = 0; const seen = new Set();
  for (let x = -6000; x <= 6000; x += 150) for (let z = -6000; z <= 6000; z += 150) { const t = tileAt(frame, 14, x, z), want = Math.abs(t.tx - o.tx) <= 1 && Math.abs(t.ty - o.ty) <= 1; assert.equal(onStart(x, z), want); if (want) { n++; seen.add(`${t.tx}/${t.ty}`); } }
  assert.equal(seen.size, 9); assert.ok(n > 100);
});

test('the same trail for everybody, whichever tiles past those nine are there already', () => {
  const o = tileAt(frame, 14, 0, 0), all = start(() => true), only = start(onStart); assert.ok(all.r && all.r.statsOk && all.r.drop > 20 && Math.hypot(all.r.pts[0].x, all.r.pts[0].z) < START_NEAR);
  const others = new Set([all.any.id]);
  for (let k = 0; k < 24; k++) {
    const has = (x, z) => { const t = tileAt(frame, 14, x, z), a = t.tx - o.tx, b = t.ty - o.ty; return onStart(x, z) || ((a * 7 + b * 13 + 60) * (k + 3)) % 5 < 2; }, s = start(has);
    assert.equal(s.r.id, all.r.id, `with other tiles (${k}): ${s.r.name}, not ${all.r.name}`); assert.deepEqual(s.r.pts[0], all.r.pts[0]); others.add(s.any.id);
  }
  assert.equal(only.r.id, all.r.id); assert.ok(others.size > 1, 'going by whatever was there, it was not the same trail each time');
});

test('at every featured park: by the drops that came with it, a start on that ground, the best there or nearly, whatever has loaded', () => {
  let n = 0, best = 0;
  for (const f of FEATURED) {
    const s = unpackPark(JSON.parse(readFileSync(new URL(`../data/trails/${f.id}.json`, import.meta.url), 'utf8'))), F = makeFrame(s.lat, s.lon), o = tileAt(F, 14, 0, 0), on = (x, z) => World.prototype.onStart.call({ frame: F }, x, z), picks = [];
    for (const ring of [0, 1, 2, 9]) {
      const has = (x, z) => { const t = tileAt(F, 14, x, z); return Math.max(Math.abs(t.tx - o.tx), Math.abs(t.ty - o.ty)) <= ring; }, L = listRoutes(mergeRoutes(parseArea(s.elements, F).trails), (x, z) => (has(x, z) ? hill(x, z) : 0), has, s.drops);
      // (the made-up ground here may run the other way than the real one: each trail goes the way of its real drop all the same)
      const raw = new Map(mergeRoutes(parseArea(s.elements, F).trails).map((r) => [r.id, r.pts])); for (const r of L) if (r.fall > 2) assert.deepEqual(r.pts[0], raw.get(r.id).at(s.drops[r.id] < 0 ? -1 : 0), r.name);
      const r = startRoute(L, on); picks.push(r && r.id); if (ring === 0 && r) { n++; assert.ok(r.fall > 20 && on(r.pts[0].x, r.pts[0].z), `${f.id}: ${r.name}`); if (startRoute(L).id === r.id) best++; }
    }
    assert.equal(new Set(picks).size, 1, `${f.id}: ${picks}`);
  }
  // (since the trails without a name count too, two more parks have a better one just past the first ground: Livigno, Verbier)
  assert.ok(n > 34 && best > n * 0.8, `${n} parks, ${best} at the very best trail near`);
});

test('no trail whole on that ground: the best there is; none at all: none', () => {
  const p = (x) => [{ x, z: 0 }, { x: x + 100, z: 0 }], a = { id: 'a', kind: 'mtb', diff: 1, drop: 90, len: 500, pts: p(0) }, b = { ...a, id: 'b', drop: 60 };
  assert.equal(startRoute([b, a], () => false), a); assert.equal(startRoute([b, a].map((r) => ({ ...r, statsOk: r.id === 'b' })), () => true).id, 'b', 'measured before guessed');
  assert.equal(startRoute([]), null); assert.equal(startRoute([{ ...a, kind: 'run' }, { ...a, drop: 5 }, { ...a, pts: p(5000) }]), null);
  assert.equal(startRoute([{ ...a, id: 'z' }, { ...a, id: 'c' }]).id, 'c', 'a tie goes by the trail, not by the order they were listed in');
});

test('a trail the map has no name for is where you start only where it is much the better one', () => {
  const r = (id, fall, len, o = {}) => ({ id, kind: 'mtb', diff: 1, len, fall, pts: [{ x: 0, z: 0 }, { x: 0, z: -len }], ...o }), named = r('way/1', 200, 1500), bare = (fall) => r('way/2', fall, 1500, { nameless: true });
  assert.equal(startRoute([named, bare(300)]).id, 'way/1'); assert.equal(startRoute([named, bare(380)]).id, 'way/2'); assert.equal(startRoute([bare(90)]).id, 'way/2'); assert.equal(startRoute([named, r('way/3', 210, 1500, { via: true })]).id, 'way/3', 'one named by its route is as good as any');
});
