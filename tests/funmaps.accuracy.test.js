// The made-up fun maps (src/funmaps.js): their land joins up at every zoom, nothing of them is downloaded, every trail runs
// downhill and can be ridden to its end, and they stay out of what belongs to the real parks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FUN, FUN_START, REGION, funAt, findFun, funArea, funHeight, funHeights, funTile, inRegion, paintFun, trace } from '../src/funmaps.js';
import { FEATURED, findFeatured } from '../src/spots.js';
import { loadHeights } from '../src/heights.js';
import { canopyGrid, groundTint, grassy } from '../src/decode.js';
import { makeFrame, tileAt, haversine, metersPerPx } from '../src/geo.js';
import { mergeRoutes, listRoutes } from '../src/runs.js';
import { funWorld, ride } from './funrider.js';

const worlds = new Map(FUN.map((m) => [m.id, funWorld(m)]));
const at = (m) => tileAt(makeFrame(m.lat, m.lon), 14, 0, 0);

test('four maps, far apart in open sea, each found by its id and its place', () => {
  assert.equal(FUN.length, 4); assert.equal(new Set(FUN.map((m) => m.id)).size, 4); assert.equal(FUN_START.id, 'fun-airtime');
  for (const m of FUN) {
    assert.equal(findFun(m.id), m); assert.equal(funAt(m.lat, m.lon), m); assert.equal(funAt(Number(m.lat.toFixed(5)) + 0.03, m.lon - 0.03), m);
    assert.ok(m.lat - 1.5 > REGION.S && m.lat + 1.5 < REGION.N && m.lon - 1.5 > REGION.W && m.lon + 1.5 < REGION.E, 'its whole far view (70 km and more) is made up too');
    for (const o of FUN) if (o !== m) assert.ok(haversine(m.lat, m.lon, o.lat, o.lon) > 300000);
  }
  for (const s of FEATURED) { assert.ok(!inRegion(s.lat, s.lon)); assert.equal(funAt(s.lat, s.lon), null); assert.equal(findFun(s.id), null); }
  for (const m of FUN) assert.ok(!findFeatured(m.id), 'not among the real parks, so never the day\'s trail');
  for (const [file, la, lo] of [['resorts', 1, 2], ['networks', 1, 2]]) { const j = JSON.parse(readFileSync(new URL(`../data/${file}.json`, import.meta.url))); const rows = Array.isArray(j) ? j : j.rows || j.items || Object.values(j).find(Array.isArray); assert.ok(rows.length > 100); assert.ok(rows.every((r) => !inRegion(r[la], r[lo])), file); }
});

test('height tiles are worked out, never downloaded, and are the land itself', async () => {
  for (const m of FUN) {
    const c = at(m), got = await loadHeights(`https://x/terrarium/14/${c.tx}/${c.ty}.png`, () => { throw new Error('downloaded'); });
    assert.equal(got.heights.length, 65536); assert.equal(got.mended, ''); assert.deepEqual(got.heights, funHeights(14, c.tx, c.ty));
    // metres at the pin: the tiles give what the map's own shape says there, within what 8 m pixels round off
    const w = worlds.get(m.id); for (const [x, z] of [[0, 300], [200, -200], [-400, 100]]) assert.ok(Math.abs(w.ground(x, z) - funHeight(m, x, z)) < 0.8, `${m.id} ${x},${z}: ${w.ground(x, z)} ${funHeight(m, x, z)}`);
  }
  let asked = 0; await loadHeights('https://x/terrarium/14/8000/5000.png', async () => { asked++; const p = new Uint8Array(262144); for (let i = 0; i < p.length; i += 4) { p[i] = 130; p[i + 3] = 255; } return p; }); assert.equal(asked, 1, 'a real place still comes from the map server');
  assert.ok(!funTile(14, 8000, 5000));
});

test('neighbouring tiles and the coarser zooms are one and the same land; the sea is level', () => {
  for (const m of FUN) {
    const c = at(m), a = funHeights(14, c.tx, c.ty), b = funHeights(14, c.tx + 1, c.ty), d = funHeights(14, c.tx, c.ty + 1);
    let gap = 0, in1 = 0;
    for (let i = 0; i < 256; i++) { gap = Math.max(gap, Math.abs(a[i * 256 + 255] - b[i * 256]), Math.abs(a[65280 + i] - d[i])); in1 = Math.max(in1, Math.abs(a[i * 256 + 254] - a[i * 256 + 255]), Math.abs(a[65024 + i] - a[65280 + i])); }
    assert.ok(gap < in1 + 1, `${m.id}: ${gap} m between two pixels over a tile's edge (${in1} inside)`);
    // a pixel of zoom 11 covers 8 x 8 of zoom 14: their mean is near it
    const up = funHeights(11, c.tx >> 3, c.ty >> 3), ox = (c.tx & 7) * 32, oy = (c.ty & 7) * 32; let off = 0, n = 0;
    for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) { let s = 0; for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) s += a[(j * 8 + v) * 256 + i * 8 + u]; off += Math.abs(s / 64 - up[(oy + j) * 256 + ox + i]); n++; }
    assert.ok(off / n < 4, `${m.id}: ${off / n} m between zoom 14 and 11`);
    assert.ok([...funHeights(14, c.tx + 6, c.ty)].every((h) => h === 0), 'open sea 13 km out'); assert.ok(a.every((h) => h >= 0 && h < 500));
  }
});

test('the ground is painted: forest where trees should grow, none in the desert, and grass is green', () => {
  const N = 512, of = (m) => { const c = at(m), px = new Uint8ClampedArray(N * N * 4); paintFun(px, N, [14, c.tx, c.ty]); return px; };
  const share = (px) => { const g = canopyGrid(px, N, N, 64); return g.reduce((s, v) => s + v, 0) / g.length / 255; };
  const px = Object.fromEntries(FUN.map((m) => [m.id, of(m)]));
  assert.ok(share(px['fun-corkscrew']) > 0.3, `forest ${share(px['fun-corkscrew'])}`); assert.ok(share(px['fun-sidewinder']) < 0.01, 'no trees in the canyon');
  assert.ok(grassy(groundTint(px['fun-airtime'], N, N))); assert.ok(!grassy(groundTint(px['fun-sidewinder'], N, N))); for (const p of Object.values(px)) for (let k = 3; k < p.length; k += 4097 * 4) assert.equal(p[k], 255);
  // the same place looks the same however sharp the photo is
  const m = FUN[0], c = at(m), small = new Uint8ClampedArray(256 * 256 * 4); paintFun(small, 256, [14, c.tx, c.ty]); const mean = (p) => { let s = 0; for (let k = 0; k < p.length; k += 4) s += p[k + 1]; return s / (p.length / 4); };
  assert.ok(Math.abs(mean(small) - mean(px[m.id])) < 4);
  assert.ok(metersPerPx(m.lat, 14) < 9);
});

test('every trail is named, rated, downhill all the way, and has its jumps', () => {
  const names = new Set();
  for (const m of FUN) {
    const w = worlds.get(m.id), list = listRoutes(mergeRoutes(w.trails), (x, z) => w.ground(x, z), (x, z) => w.has(x, z));
    assert.ok(list.some((r) => r.name === m.trail), `${m.id} starts on ${m.trail}`); assert.ok(list.length >= 3); assert.equal(w.lifts.length, 1); assert.ok(w.lifts[0].rideable);
    const lift = w.lifts[0].pts, top = lift.at(-1); assert.ok(funHeight(m, top.x, top.z) - funHeight(m, lift[0].x, lift[0].z) > 180, 'the lift goes up');
    const starts = Math.min(...w.trails.map((t) => Math.hypot(t.pts[0].x - top.x, t.pts[0].z - top.z))); assert.ok(starts < 450, `from the lift's top it is ${starts} m to a trail`);
    for (const t of w.trails) {
      const [long, drop, some] = t.name === "Devil's Bowl" ? [450, 60, 6] : [1200, 170, 15];   // (down the inside of a crater there is only so much room)
      names.add(t.name); assert.equal(t.kind, 'mtb'); assert.ok(t.gravity && t.oneway && t.diff >= 0 && t.diff <= 3); assert.ok(t.len > long && t.len < 4200, `${t.name} ${t.len}`);
      const h = (q) => w.ground(q.x, q.z), a = h(t.pts[0]), b = h(t.pts.at(-1)), r = list.find((x) => x.name === t.name); assert.ok(a - b > drop, `${t.name} drops ${a - b}`); assert.equal(r.pts[0].x, t.pts[0].x, 'ridden the way it was drawn'); assert.ok(b > 3, 'ends on dry land');
      // no climbs to speak of: 60 m on you are always lower
      for (let i = 0; i + 20 < t.pts.length; i++) assert.ok(h(t.pts[i + 20]) < h(t.pts[i]) + 0.5, `${t.name} climbs at point ${i}`);
      const f = w.list.filter((x) => x.trail === t.id), tables = f.filter((x) => x.kind === 'table'); assert.ok(f.length >= some, `${t.name}: ${f.length} features`);
      const [h0, h1, , , rolls] = t.build; for (const x of tables) assert.ok(x.h >= h0 * 0.9 && x.h <= h1 * 1.1, `${t.name} jump ${x.h}`); assert.equal(tables.length === 0, rolls === 1);
      if (tables.length > 8) { const avg = (l) => l.reduce((s, x) => s + x.h, 0) / l.length; assert.ok(avg(tables.slice(-4)) > avg(tables.slice(0, 4)) * 1.2, `${t.name}: the jumps get bigger`); }
    }
  }
  assert.equal(names.size, 14); assert.ok(worlds.get('fun-corkscrew').list.filter((f) => f.kind === 'berm').length > 25, 'berms on the berm mountain');
});

for (const m of FUN) test(`${m.name}: a careful rider and a quick one get down every trail`, () => {
  const w = worlds.get(m.id);
  for (const t of w.trails) for (const top of [9, 13]) {
    const o = ride(w, t, { top }); assert.ok(o.done, `${t.name} at ${top} m/s: stopped ${o.s} m down`); assert.ok(o.crashes.length <= 1, `${t.name}: ${JSON.stringify(o.crashes)}`); assert.ok(o.off < 6, `${t.name}: ${o.off} s off the trail`);
    if (top === 13 && t.build[4] < 1) assert.ok(o.air.filter((s) => s > 0.6).length >= 6, `${t.name}: real air`);
  }
});

test('trace: goes down at the grade it was asked for, never turning tighter than it may', () => {
  const p = trace('corkscrew', [-60, -70], { grade: 0.08, len: 1200 }), m = FUN[3]; let L = 0;
  for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  const drop = funHeight(m, ...p[60]) - funHeight(m, ...p.at(-1)); assert.ok(Math.abs(drop / (L - 180) - 0.08) < 0.02, `${drop / (L - 180)}`);
  for (let i = 2; i < p.length; i++) { const a = Math.atan2(p[i - 1][1] - p[i - 2][1], p[i - 1][0] - p[i - 2][0]), b = Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0]), d = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))); assert.ok(d <= 3 / 9 + 1e-9); }
  assert.equal(funArea(FUN[0]), funArea(FUN[0]), 'worked out once');
});
