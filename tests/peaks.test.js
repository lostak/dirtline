// Peak names (src/peaks.js): named summits from the OpenFreeMap mountain_peak layer land at the right place with
// the right height; a ridge in front hides a summit and open air doesn't; labels never overlap and the best win.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { peakTiles, peaksFromTile, mergePeaks, inSight, declutter, peakScore, loadPeaks, PeakLabels, PEAKS } from '../src/peaks.js';
import { makeFrame, lonToPx, latToPx, metersPerPx } from '../src/geo.js';

test('peakTiles: every z10 tile within the radius, and only those', () => {
  const lat = 50.08, lon = -122.95, t = peakTiles(lat, lon, 24000);
  const mpp = metersPerPx(lat, 10), px = lonToPx(lon, 10), py = latToPx(lat, 10), r = 24000 / mpp;
  for (const c of [[px - r, py], [px + r, py], [px, py - r], [px, py + r], [px, py]])
    assert.ok(t.some((k) => k.x === Math.floor(c[0] / 256) && k.y === Math.floor(c[1] / 256)), 'a tile under every edge of the circle');
  assert.ok(t.length >= 1 && t.length <= 9, `${t.length} tiles`);
  assert.ok(t.every((k) => k.z === 10));
});

test('peaksFromTile: named peaks at their spot with their height; saddles, unnamed and silly heights out', () => {
  const lat = 50.08, lon = -122.95, z = 10, frame = makeFrame(lat, lon);
  const px = lonToPx(lon, z), py = latToPx(lat, z), tx = Math.floor(px / 256), ty = Math.floor(py / 256);
  // a point 2 km east and 1 km north of the frame origin, in tile units
  const mpp = metersPerPx(lat, z), ex = ((px + 2000 / mpp) / 256 - tx) * 4096, ey = ((py - 1000 / mpp) / 256 - ty) * 4096;
  const F = (tags) => ({ type: 1, tags, geom: [[[ex, ey]]] });
  const layers = { mountain_peak: { extent: 4096, features: [
    F({ class: 'peak', name: 'Whistler Mountain', ele: 2182, rank: 1 }),
    F({ class: 'saddle', name: 'Some Pass', ele: 1800 }),
    F({ class: 'peak', ele: 1601 }),
    F({ class: 'volcano', name: 'Fire Hill', ele: 99999 }),
    F({ class: 'peak', name_int: 'Intl Name', ele: 1500 }),
  ] } };
  const p = peaksFromTile(layers, z, tx, ty, frame);
  assert.deepEqual(p.map((q) => q.name), ['Whistler Mountain', 'Fire Hill', 'Intl Name']);
  assert.ok(Math.abs(p[0].x - 2000) < 30 && Math.abs(p[0].z + 1000) < 30, `at ${p[0].x.toFixed(0)}, ${p[0].z.toFixed(0)}: 2 km east, 1 km north (north is -z)`);
  assert.equal(p[0].ele, 2182); assert.equal(p[0].rank, 1);
  assert.equal(p[1].ele, null, 'a 99 km summit is bad data: no height shown');
  assert.deepEqual(peaksFromTile({}, z, tx, ty, frame), []);
});

test('mergePeaks: one peak from two tiles keeps a height; two peaks with one name far apart stay two', () => {
  const m = mergePeaks([
    { name: 'A', ele: null, x: 0, z: 0, rank: 3 }, { name: 'A', ele: 2000, x: 40, z: 0, rank: 1 },
    { name: 'A', ele: 1500, x: 5000, z: 0, rank: 2 }, { name: 'B', ele: 1700, x: 10, z: 0, rank: 1 },
  ]);
  assert.equal(m.length, 3);
  assert.deepEqual([m[0].ele, m[0].rank], [2000, 1]);
});

test('inSight: a ridge between hides the summit, open air or no data does not', () => {
  const flat = () => 1000, ridge = (x) => (Math.abs(x - 5000) < 300 ? 2600 : 1000), none = () => null;
  // eye at 1010 m, summit 10 km away at 2500 m
  assert.equal(inSight(flat, 0, 1010, 0, 10000, 2500, 0), true);
  assert.equal(inSight(ridge, 0, 1010, 0, 10000, 2500, 0), false, 'a 2600 m ridge halfway blocks the line (~1755 m there)');
  const low = (x) => (Math.abs(x - 5000) < 300 ? 1700 : 1000);
  assert.equal(inSight(low, 0, 1010, 0, 10000, 2500, 0), true, 'a 1700 m ridge stays under the line');
  assert.equal(inSight(none, 0, 1010, 0, 10000, 2500, 0), true);
  // a knoll 60 m ahead that rises 2 m over the line: a 167 m even spacing would step right over it
  const knoll = (x) => (Math.abs(x - 60) < 8 ? 1010 + 60 * (1490 / 10000) + 2 : 1000);
  assert.equal(inSight(knoll, 0, 1010, 0, 10000, 2500, 0), false, 'a near knoll hides the summit');
  // just under the line: 3 m under at 64 m still shows the summit (0.6 m margin there); 3 m under at 5 km does not (9 m)
  const under = (at, by, w) => (x) => (Math.abs(x - at) < w ? 1010 + x * 0.149 - by : 1000);
  assert.equal(inSight(under(64, 3, 10), 0, 1010, 0, 10000, 2500, 0), true);
  assert.equal(inSight(under(5000, 3, 200), 0, 1010, 0, 10000, 2500, 0), false);
  // the summit's own slope (last few %) never hides it
  const cone = (x) => 2500 - Math.abs(10000 - x) * 0.6;
  assert.equal(inSight(cone, 0, 1010, 0, 10000, 2500, 0), true);
});

test('declutter: overlapping labels keep the better one, the cap holds, separate ones all stay', () => {
  const B = (x, y, score) => ({ x, y, w: 100, h: 40, score });
  assert.deepEqual(declutter([B(100, 100, 1), B(150, 110, 5), B(400, 100, 2)], 9).sort(), [1, 2]);
  assert.deepEqual(declutter([B(100, 100, 1), B(300, 100, 2), B(500, 100, 3)], 2), [2, 1]);
  assert.equal(declutter([B(100, 100, 1), B(100, 200, 1)], 9).length, 2, 'one above the other with room between');
  // score: a 3000 m giant 15 km off beats a 1400 m knoll 3 km off
  assert.ok(peakScore({ ele: 3000, rank: 1 }, 15000) > peakScore({ ele: 1400, rank: 1 }, 3000));
});

test('loadPeaks: fetches each tile once, merges, keeps only those within the radius, survives a failed tile', async () => {
  const lat = 50.08, lon = -122.95, frame = makeFrame(lat, lon), z = 10;
  const px = lonToPx(lon, z), py = latToPx(lat, z), tx = Math.floor(px / 256), ty = Math.floor(py / 256);
  const asked = [];
  const p = await loadPeaks(lat, lon, frame, {
    template: async () => 'T/{z}/{x}/{y}',
    fetch: async (u) => { asked.push(u); if (u === `T/10/${tx}/${ty}`) return { ok: true, arrayBuffer: async () => new ArrayBuffer(0) }; throw new Error('down'); },
    decode: () => ({ mountain_peak: { extent: 4096, features: [
      { tags: { class: 'peak', name: 'Here', ele: 2000 }, geom: [[[((px - tx * 256) / 256) * 4096, ((py - ty * 256) / 256) * 4096]]] },
      { tags: { class: 'peak', name: 'Far', ele: 2000 }, geom: [[[4095, 4095]]] },
    ] } }),
  });
  assert.equal(new Set(asked).size, asked.length);
  assert.equal(asked.length, peakTiles(lat, lon).length);
  assert.ok(p.some((q) => q.name === 'Here'));
  assert.ok(p.every((q) => Math.hypot(q.x, q.z) < PEAKS.RADIUS));
});

// a tiny DOM stand-in: enough for PeakLabels to make and move its labels
function fakeEl() {
  const mk = () => { const e = { children: [], style: { setProperty(k, v) { this[k] = v; } }, dataset: {}, cls: new Set(), textContent: '', removed: false,
    classList: { add: (c) => e.cls.add(c), remove: (c) => e.cls.delete(c) }, appendChild: (c) => { e.children.push(c); return c; }, remove: () => { e.removed = true; } };
    Object.defineProperty(e, 'innerHTML', { set() { e.children = [mk(), mk(), mk()]; } });
    Object.defineProperty(e, 'firstChild', { get() { return e.children[0]; } });
    return e; };
  globalThis.document = { createElement: () => mk() };
  return mk();
}

test('PeakLabels: a summit in view gets its name and "height · distance"; behind a ridge or behind you it does not', () => {
  const root = fakeEl(), L = new PeakLabels(root);
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 60000);
  cam.position.set(0, 1010, 0); cam.lookAt(0, 1010, -1); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  L.set([{ name: 'Ahead', ele: 2500, x: 0, z: -9000, rank: 1 }, { name: 'Behind', ele: 2600, x: 0, z: 9000, rank: 1 }, { name: 'Hidden', ele: 2400, x: 3000, z: -12000, rank: 1 }]);
  const ground = (x, z) => {
    if (Math.hypot(x, z + 9000) < 200) return 2500 - Math.hypot(x, z + 9000);
    if (Math.hypot(x, z - 9000) < 200) return 2600;
    if (Math.hypot(x - 3000, z + 12000) < 200) return 2400;
    if (z < -5500 && z > -6500 && x > 1000) return 2900;   // a wall in front of "Hidden" only
    return 1000;
  };
  for (let i = 0; i < 6; i++) L.update(cam, ground, 1600, 900, (e, d) => `${e} m · ${(d / 1000).toFixed(1)} km`, false);
  const shown = L.peaks.filter((p) => p.shown).map((p) => p.name);
  assert.deepEqual(shown, ['Ahead']);
  const a = L.peaks[0];
  assert.equal(a.tag.children[0].textContent, 'Ahead');
  assert.equal(a.tag.children[1].textContent, '2500 m · 9.0 km');
  const m = /translate\(([\d.]+)px, ([\d.]+)px\)/.exec(a.tag.style.transform);
  assert.ok(Math.abs(+m[1] - 800) < 2, 'dead ahead: centred');
  assert.ok(+m[2] < 450, 'above the horizon: the summit is 1.5 km higher than the eye');
  // turned off: everything hides
  L.on = false; L.update(cam, ground, 1600, 900, () => '', false);
  assert.equal(L.peaks.some((p) => p.shown), false);
  // a new park drops the old labels
  L.set([]); assert.equal(a.tag.removed, true);
  delete globalThis.document;
});

test('PeakLabels: closer than NEAR (standing on it) or past FAR (lost in the haze) gets no label', () => {
  const root = fakeEl(), L = new PeakLabels(root);
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 60000);
  cam.position.set(0, 1010, 0); cam.lookAt(0, 1010, -1); cam.updateMatrixWorld();
  L.set([{ name: 'Near', ele: 1100, x: 0, z: -(PEAKS.NEAR - 50), rank: 1 }, { name: 'Far', ele: 3000, x: 0, z: -(PEAKS.FAR + 500), rank: 1 }]);
  for (let i = 0; i < 4; i++) L.update(cam, () => 1000, 1600, 900, () => '', false);
  assert.equal(L.peaks.some((p) => p.shown), false);
  delete globalThis.document;
});

test('nearClear: a tree crown on the first stretch of the line hides the summit; one beyond the reach, or beside the line, does not', async () => {
  const { nearClear } = await import('../src/peaks.js');
  const tree = (tx, tz) => (x, y, z) => Math.hypot(x - tx, z - tz) < 3 && y < 1030;
  assert.equal(nearClear(tree(0, -40), 0, 1010, 0, 0, 2500, -9000), false, 'crown 40 m ahead, line at ~1017 m there');
  assert.equal(nearClear(tree(0, -400), 0, 1010, 0, 0, 2500, -9000), true, 'past the 140 m reach: the far forest is the terrain test\'s job');
  assert.equal(nearClear(tree(30, -40), 0, 1010, 0, 0, 2500, -9000), true, 'beside the line');
  assert.equal(nearClear(null, 0, 1010, 0, 0, 2500, -9000), true);
});

test('overlapsAny: a label touching a HUD panel is out, one clear of every panel stays', async () => {
  const { overlapsAny } = await import('../src/peaks.js');
  const hud = [{ left: 520, right: 760, top: 10, bottom: 120 }];
  assert.equal(overlapsAny({ x: 640, y: 130, w: 120, h: 40 }, hud), true, 'its top runs into the run clock');
  assert.equal(overlapsAny({ x: 640, y: 200, w: 120, h: 40 }, hud), false);
  assert.equal(overlapsAny({ x: 300, y: 100, w: 120, h: 40 }, hud), false, 'beside it');
  assert.equal(overlapsAny({ x: 300, y: 100, w: 120, h: 40 }, []), false);
});

test('the labels give out with the haze: full up close, fading from FADE, gone past FAR, which is inside the haze edge', async () => {
  const { peakFade } = await import('../src/peaks.js');
  const { HAZE_EDGE } = await import('../src/scene.js');
  assert.ok(PEAKS.FAR < HAZE_EDGE * 0.9, 'no label on a mountain the haze has erased');
  assert.equal(peakFade(2000), 1); assert.equal(peakFade(PEAKS.FADE), 1);
  assert.ok(Math.abs(peakFade(PEAKS.FAR) - 0.45) < 1e-9);
  assert.ok(peakFade(10000) < 1 && peakFade(10000) > 0.45);
  for (let d = 0; d < PEAKS.FAR; d += 500) assert.ok(peakFade(d + 500) <= peakFade(d), 'never brighter farther out');
});

test('mapPeaks: the trail map shows summits on screen only, highest first when two would overlap', async () => {
  const { mapPeaks } = await import('../src/peaks.js');
  const P = [
    { name: 'Low', ele: 1500, x: 0, z: 0, rank: 1 }, { name: 'High', ele: 2400, x: 10, z: 2, rank: 1 },
    { name: 'Apart', ele: 1200, x: 600, z: 0, rank: 1 }, { name: 'Offscreen', ele: 3000, x: 5000, z: 0, rank: 1 },
  ];
  const got = mapPeaks(P, (x, z) => [400 + x * 0.5, 300 + z * 0.5], 800, 600).map((m) => m.p.name);
  assert.deepEqual(got.sort(), ['Apart', 'High']);
  const m = mapPeaks(P, (x, z) => [400 + x * 0.5, 300 + z * 0.5], 800, 600).find((q) => q.p.name === 'Apart');
  assert.deepEqual([m.sx, m.sy], [700, 300]);
});

test('placesFromTile: towns, villages, hamlets and lakes with their kind; suburbs, reserves and rivers out', async () => {
  const { placesFromTile } = await import('../src/peaks.js');
  const lat = 46.27, lon = 6.84, z = 10, frame = makeFrame(lat, lon);
  const tx = Math.floor(lonToPx(lon, z) / 256), ty = Math.floor(latToPx(lat, z) / 256);
  const pt = (tags) => ({ type: 1, tags, geom: [[[2048, 2048]]] });
  const layers = {
    place: { extent: 4096, features: [pt({ class: 'village', name: 'Châtel', rank: 11 }), pt({ class: 'town', name: 'Monthey' }), pt({ class: 'suburb', name: 'Nordic' }), pt({ class: 'aboriginal_lands', name: 'Reserve 3' }), pt({ class: 'hamlet', name: 'Les Neyres' })] },
    water_name: { extent: 4096, features: [pt({ class: 'lake', name: 'Lac de Vonnes' }), pt({ class: 'river', name: 'La Dranse' }), { type: 2, tags: { class: 'lake', name: 'Line lake' }, geom: [[[0, 0], [10, 10]]] }] },
  };
  const p = placesFromTile(layers, z, tx, ty, frame);
  assert.deepEqual(p.map((q) => `${q.name}/${q.kind}/${q.cls}`), ['Châtel/place/village', 'Monthey/place/town', 'Les Neyres/place/hamlet', 'Lac de Vonnes/lake/lake']);
  assert.ok(p.every((q) => q.ele === null));
});

test('label priority: a town outranks a nearby knoll, a big summit outranks a village, hamlets come last', () => {
  const town = { kind: 'place', cls: 'town', rank: 11 }, village = { kind: 'place', cls: 'village', rank: 11 }, hamlet = { kind: 'place', cls: 'hamlet', rank: 11 };
  assert.ok(peakScore(town, 4000) > peakScore({ ele: 1600, rank: 2, kind: 'peak' }, 4000));
  assert.ok(peakScore({ ele: 3200, rank: 1, kind: 'peak' }, 8000) > peakScore(village, 8000));
  assert.ok(peakScore(hamlet, 2000) < peakScore(village, 2000));
  // the same name as a peak and as a village stays two labels
  assert.equal(mergePeaks([{ name: 'Morgins', x: 0, z: 0, kind: 'place', rank: 1 }, { name: 'Morgins', x: 50, z: 0, kind: 'peak', ele: 1800, rank: 1 }]).length, 2);
});

test('valley towns and lakes stop showing sooner than summits: at 10 km the peak keeps its label, the town does not', async () => {
  const { labelFar, peakFade } = await import('../src/peaks.js');
  assert.ok(PEAKS.PLACE_FAR < PEAKS.FAR && PEAKS.PLACE_FAR > PEAKS.FADE * 0.75);
  assert.equal(labelFar({ kind: 'peak' }), PEAKS.FAR); assert.equal(labelFar({}), PEAKS.FAR);
  assert.equal(labelFar({ kind: 'place' }), PEAKS.PLACE_FAR); assert.equal(labelFar({ kind: 'lake' }), PEAKS.PLACE_FAR);
  assert.ok(Math.abs(peakFade(PEAKS.PLACE_FAR, PEAKS.PLACE_FAR) - 0.45) < 1e-9, 'a town fades to the same floor at its own edge');
  assert.ok(peakFade(7000, PEAKS.PLACE_FAR) < peakFade(7000), 'and fades earlier');
  const root = fakeEl(), L = new PeakLabels(root);
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 60000);
  cam.position.set(0, 1010, 0); cam.lookAt(0, 1010, -1); cam.updateMatrixWorld();
  L.set([{ name: 'Summit', ele: 3000, x: -300, z: -10000, rank: 1, kind: 'peak' }, { name: 'Town', ele: null, x: 300, z: -10000, rank: 9, kind: 'place', cls: 'town' }]);
  const ground = (x, z) => (Math.hypot(x + 300, z + 10000) < 50 ? 3000 : Math.hypot(x - 300, z + 10000) < 50 ? 1000 : 400);
  for (let i = 0; i < 6; i++) L.update(cam, ground, 1600, 900, () => '', false);
  assert.deepEqual(L.peaks.filter((p) => p.shown).map((p) => p.name), ['Summit']);
  delete globalThis.document;
});

test('mapPeaks: a label that would sit under the map header or key is left out; its box covers the name and height under the mark', async () => {
  const { mapPeaks } = await import('../src/peaks.js');
  const P = [{ name: 'Under head', ele: 2000, x: 0, z: -500, rank: 1 }, { name: 'Clear', ele: 1800, x: 0, z: 0, rank: 1 }, { name: 'On key', ele: 2500, x: -600, z: 520, rank: 1 }];
  const ts = (x, z) => [400 + x * 0.5, 300 + z * 0.5];
  const head = { left: 12, right: 788, top: 12, bottom: 70 }, key = { left: 12, right: 300, top: 540, bottom: 580 };
  assert.deepEqual(mapPeaks(P, ts, 800, 600).map((m) => m.p.name).sort(), ['Clear', 'On key', 'Under head'], 'no panels: every mark shows');
  assert.deepEqual(mapPeaks(P, ts, 800, 600, 24, [head, key]).map((m) => m.p.name), ['Clear']);
  // the height line hangs to ~28 px under the mark: two marks 30 px apart vertically would collide
  const stack = [{ name: 'Upper', ele: 2000, x: 0, z: 0, rank: 1 }, { name: 'Lower', ele: 1900, x: 0, z: 60, rank: 1 }];
  assert.deepEqual(mapPeaks(stack, ts, 800, 600).map((m) => m.p.name), ['Upper']);
  // a mark near the edge whose name would be cut off is left out
  assert.deepEqual(mapPeaks([{ name: 'Le Chamossaire', ele: 2100, x: 760, z: 0, rank: 1 }], ts, 800, 600), []);
});
