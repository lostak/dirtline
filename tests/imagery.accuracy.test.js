// Baked imagery: the shared sidecar maths (src/baked.js), the bake's map maths (scripts/imagery/geo.mjs) and the
// source registry. Reference UTM values are from PROJ (pyproj 3.7, EPSG:326xx/327xx); the MGRS squares and granule
// bounds were checked against the Sentinel-2 COG bucket (each point lies inside its granule's TCI.tif).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tileBox, spotBox, cutRect, cutsFor, creditsAt, bakedList, mercX, mercY, latOf, lonOf, C } from '../src/baked.js';
import { pxToLat, pxToLon } from '../src/geo.js';
import { keepMpp, utm, mgrsSquare, granulesFor, plan, reaches, sourcesFor, chunks, exportUrl, xyzPlan, xyzUrl, credit, dirtlineJobs, redundant, DIRTLINE_LEVELS, summer } from '../scripts/imagery/geo.mjs';
import { s2Tone, matchGain, writeIndex, keepBetter, Canvas, WHITE_BLOCK, whiteMask } from '../scripts/bake-imagery.mjs';
import { FEATURED } from '../src/spots.js';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b} (±${eps})`);

test('mercator: round trip, and tile boxes agree with the game\'s own tile maths', () => {
  for (const [lat, lon] of [[50.1005, -122.9555], [-45.032, 168.647], [0, 0], [84, 179.9]]) {
    near(latOf(mercY(lat)), lat, 1e-9, 'lat'); near(lonOf(mercX(lon)), lon, 1e-9, 'lon');
  }
  const [x0, y0, x1, y1] = tileBox(14, 2598, 5574);
  near(lonOf(x0), pxToLon(2598 * 256, 14), 1e-9, 'west'); near(lonOf(x1), pxToLon(2599 * 256, 14), 1e-9, 'east');
  near(latOf(y1), pxToLat(5574 * 256, 14), 1e-9, 'north'); near(latOf(y0), pxToLat(5575 * 256, 14), 1e-9, 'south');
  near(x1 - x0, C / 2 ** 14, 1e-6, 'width');
});

test('spot boxes: halfSize is ground metres (mercator stretches by 1/cos lat), centred on the spot', () => {
  const b = spotBox(50.1005, -122.9555, 1000);
  near((b[2] - b[0]) * Math.cos(50.1005 * Math.PI / 180), 2000, 1e-6, 'ground width');
  near(lonOf((b[0] + b[2]) / 2), -122.9555, 1e-9, 'centre lon'); near(latOf((b[1] + b[3]) / 2), 50.1005, 1e-9, 'centre lat');
  const p = plan({ lat: 50.1005, lon: -122.9555, halfSize: 330, mpp: 0.5 });
  assert.equal(p.w, 1320); assert.equal(p.h, 1320); near(p.mpp, 0.5, 1e-12, 'mpp');
});

test('cutRect: a ground point lands at the same place through the source and the destination rects', () => {
  const im = { bbox: [1000, 2000, 5000, 6000], w: 800, h: 800 };
  // tile straddling the image's north-east corner
  const b = [4000, 5500, 6000, 7500], N = 512, r = cutRect(im, b, N);
  near(r.cover, (1000 * 500) / (2000 * 2000), 1e-12, 'cover');
  for (const [x, y] of [[4000, 6000], [5000, 5500], [4500, 5750]]) {
    const ipx = (x - 1000) / 4000 * 800, ipy = (6000 - y) / 4000 * 800;   // in the image
    const tpx = (x - b[0]) / 2000 * N, tpy = (b[3] - y) / 2000 * N;        // on the tile
    near(r.dx + (ipx - r.sx) / r.sw * r.dw, tpx, 1e-9, 'x'); near(r.dy + (ipy - r.sy) / r.sh * r.dh, tpy, 1e-9, 'y');
  }
  assert.equal(cutRect(im, [6000, 0, 7000, 1000], N), null);
  const inside = cutRect(im, [2000, 3000, 3000, 4000], 256);
  assert.deepEqual([inside.dx, inside.dy, inside.dw, inside.dh, inside.cover], [0, 0, 256, 256, 1]);
  assert.deepEqual([inside.sx, inside.sy, inside.sw, inside.sh], [200, 400, 200, 200]);
});

test('cutsFor: nested photos draw coarse first, finest on top; coarse ones under a full fine cover are skipped', () => {
  const far = { url: 'far', bbox: [-64000, -64000, 64000, 64000], w: 2048, h: 2048, mpp: 62.5 };
  const mid = { url: 'mid', bbox: [-6000, -6000, 6000, 6000], w: 2048, h: 2048, mpp: 5.86 };
  const nearIm = { url: 'near', bbox: [-1500, -1500, 1500, 1500], w: 2048, h: 2048, mpp: 1.46 };
  const list = [nearIm, far, mid];
  assert.deepEqual(cutsFor(list, [-1000, -1000, 0, 0], 256).cuts.map((c) => c.url), ['near']);
  const edge = cutsFor(list, [1000, 1000, 2000, 2000], 256);
  assert.deepEqual(edge.cuts.map((c) => c.url), ['mid', 'near']); assert.equal(edge.cover, 1);
  const out = cutsFor(list, [60000, 60000, 70000, 70000], 256);
  assert.deepEqual(out.cuts.map((c) => c.url), ['far']); near(out.cover, 0.16, 1e-12, 'partial cover');
  assert.deepEqual(cutsFor(list, [70000, 70000, 80000, 80000], 256), { cuts: [], cover: 0 });
});

test('index: only valid sidecars, URLs resolved against the index; credits name what reaches the spot', () => {
  const idx = { v: 1, images: [
    { v: 1, id: 'a-mid', crs: 'EPSG:3857', bbox: spotBox(50, -123, 6000), w: 2048, h: 2048, mpp: 5.86, file: 'a-mid.jpg', attribution: 'Imagery: contains modified Copernicus Sentinel data' },
    { v: 1, id: 'b-mid', crs: 'EPSG:3857', bbox: spotBox(46, 6.6, 6000), w: 2048, h: 2048, mpp: 5.86, file: 'b-mid.jpg', attribution: 'Imagery: IGN BD ORTHO; Imagery: contains modified Copernicus Sentinel data' },
    { v: 1, id: 'bad', crs: 'EPSG:4326', bbox: [0, 0, 1, 1], w: 1, h: 1, file: 'x.jpg' },
    { v: 1, id: 'nofile', crs: 'EPSG:3857', bbox: [0, 0, 1, 1], w: 1, h: 1 },
  ] };
  const list = bakedList(idx, 'https://game.example/dl/data/imagery/index.json');
  assert.deepEqual(list.map((m) => m.url), ['https://game.example/dl/data/imagery/a-mid.jpg', 'https://game.example/dl/data/imagery/b-mid.jpg']);
  assert.deepEqual(bakedList({ v: 2, images: [] }, 'https://x/'), []);
  assert.deepEqual(creditsAt(list, 46, 6.6, 1000), ['Imagery: IGN BD ORTHO', 'Imagery: contains modified Copernicus Sentinel data']);
  assert.deepEqual(creditsAt(list, 50, -123, 0), ['Imagery: contains modified Copernicus Sentinel data']);
  assert.deepEqual(creditsAt(list, 10, 10, 1000), []);
});

test('UTM within a millimetre of PROJ, both hemispheres and zone edges', () => {
  const REF = [
    [50.1005, -122.9555, 10, false, 503182.532, 5549805.798], [46.155, 6.665, 32, false, 319703.020, 5113919.661],
    [-45.032, 168.647, 59, true, 314650.849, 5010801.338], [38.5815, -109.52, 12, false, 628910.523, 4271375.285],
    [49.7016, -123.13, 10, false, 490625.744, 5505462.196], [51.4, -120.5, 10, false, 673899.166, 5697273.773],
    [-36.504, 148.305, 55, true, 616866.589, 5959356.413], [56.845, -5.005, 30, false, 377704.606, 6301923.975],
  ];
  for (const [lat, lon, z, s, e, n] of REF) { const [x, y] = utm(lat, lon, z, s); near(x, e, 0.001, `E ${lat},${lon}`); near(y, n, 0.001, `N ${lat},${lon}`); }
});

test('MGRS squares name the Sentinel-2 granule that holds the point (checked against the bucket)', () => {
  const REF = { whistler: '10UEA', morzine: '32TLS', queenstown: '59GLL', moab: '12SXH', fortwilliam: '30VUJ', thredbo: '55HFV', derby: '55GEQ' };
  for (const [id, code] of Object.entries(REF)) { const f = FEATURED.find((s) => s.id === id) || { morzine: { lat: 46.155, lon: 6.665 } }[id]; assert.equal(mgrsSquare(f.lat, f.lon).code, code, id); }
  // Whistler's far photo (±64 km) spans six granules, two zone-10 columns over three rows
  const g = granulesFor(spotBox(50.1005, -122.9555, 64000)).map((x) => x.code).sort();
  assert.deepEqual(g, ['10UDA', '10UDB', '10UDV', '10UEA', '10UEB', '10UEV']);
  // Sun Peaks is 0.1 deg inside zone 11, where the grid has no granule (11UKS): zone 10's 10UGB (checked in the
  // bucket) covers it and must be asked for too
  const sp = granulesFor(spotBox(50.8833, -119.886, 6000)).map((x) => x.code);
  assert.ok(sp.includes('10UGB') && sp.includes('11ULS'), sp.join(' '));
  assert.equal(mgrsSquare(50.8833, -119.886, 10).code, '10UGB');
  assert.deepEqual(summer(50), [7, 8, 9]); assert.deepEqual(summer(-41), [1, 2, 3]);
});

test('registry: every source is commercially usable, credited, ordered national-first with Sentinel-2 last', () => {
  const reg = JSON.parse(fs.readFileSync(new URL('../scripts/imagery/sources.json', import.meta.url)));
  const S = reg.sources;
  assert.equal(S[S.length - 1].id, 'sentinel-2'); assert.equal(S[S.length - 1].regions, undefined, 'the fallback covers the world');
  for (const s of S) {
    assert.ok(s.licence && s.licenceUrl && /^Imagery: /.test(s.attribution), s.id);
    assert.ok(!/non-?commercial|NC\b/i.test(s.licence), `${s.id} must allow commercial use`);
    assert.ok(!/arcgisonline|eox\.at|google(apis)?\.com/i.test(s.url), `${s.id}: no Esri/EOX/Google`);
    assert.ok(['arcgis-image', 'arcgis-map', 'wms', 'xyz', 's2-cog'].includes(s.type), s.id);
    if (s.probe) assert.ok(reaches(s, spotBox(s.probe[0], s.probe[1], 100)), `${s.id} probe inside its region`);
  }
  const ids = (lat, lon) => sourcesFor(S, spotBox(lat, lon, 1500)).map((s) => s.id);
  assert.deepEqual(ids(38.5815, -109.52), ['usgs-naip-plus', 'sentinel-2']);          // Moab
  assert.deepEqual(ids(45.009, 6.124), ['ign-bdortho', 'sentinel-2']);                // Les 2 Alpes
  assert.deepEqual(ids(46.729, 9.557), ['swisstopo-swissimage', 'sentinel-2']);       // Lenzerheide
  assert.deepEqual(ids(47.4383, 12.7225), ['basemap-at-ortho', 'sentinel-2']);        // Leogang
  assert.deepEqual(ids(51.194, 8.532), ['nrw-dop', 'sentinel-2']);                    // Winterberg
  assert.deepEqual(ids(-36.504, 148.305), ['nsw-imagery', 'sentinel-2']);             // Thredbo
  assert.deepEqual(ids(-45.032, 168.647), ['sentinel-2']);                            // Queenstown
  assert.deepEqual(ids(50.1005, -122.9555), ['sentinel-2']);                          // Whistler
  assert.deepEqual(ids(41.3833, 2.1672), ['pnoa-ma', 'sentinel-2']);                  // Barcelona (MACBA)
  assert.deepEqual(ids(40.3997, -3.7197), ['pnoa-ma', 'sentinel-2']);                 // Madrid Río
  assert.deepEqual(ids(51.9178, 4.4744), ['pdok-luchtfoto', 'sentinel-2']);           // Rotterdam (Westblaak)
  assert.deepEqual(ids(50.0975, 14.4367), ['cuzk-ortofoto', 'sentinel-2']);           // Prague (Štvanice)
  assert.deepEqual(ids(38.6969, -9.4215), ['sentinel-2']);                            // Cascais: PNOA stops at the Portuguese border
  assert.ok(!ids(50.8503, 4.3517).includes('pdok-luchtfoto'));                        // Brussels: PDOK stops at the Belgian border
  // white is no data only for sources that paint outside their coverage white; transparent-edged (png32) or
  // border-cut sources keep every white pixel (Kickline's city roofs)
  const whiteRule = S.filter((s) => s.type !== 's2-cog' && s.whiteNoData !== false).map((s) => s.id);
  assert.deepEqual(whiteRule, ['ign-bdortho', 'swisstopo-swissimage', 'basemap-at-ortho', 'nrw-dop', 'nsw-imagery']);
  assert.deepEqual(credit([S[1], S[S.length - 1]]), { source: 'ign-bdortho; sentinel-2', licence: `${S[1].licence}; ${S[S.length - 1].licence}`, attribution: 'Imagery: IGN BD ORTHO; Imagery: contains modified Copernicus Sentinel data' });
});

test('requests: chunks tile the image exactly; export/WMS/XYZ URLs carry the right box and size', () => {
  const bb = [0, 0, 3000, 2000], cs = chunks(bb, 3000, 2000, 2048);
  assert.equal(cs.length, 2);
  assert.equal(cs.reduce((s, c) => s + c.w * c.h, 0), 3000 * 2000);
  assert.deepEqual(cs.map((c) => [c.px, c.py, c.w, c.h]), [[0, 0, 1500, 2000], [1500, 0, 1500, 2000]]);
  assert.deepEqual(cs[1].bbox, [1500, 0, 3000, 2000]);
  const reg = JSON.parse(fs.readFileSync(new URL('../scripts/imagery/sources.json', import.meta.url))).sources;
  const by = (id) => reg.find((s) => s.id === id);
  assert.match(exportUrl(by('usgs-naip-plus'), [1, 2, 3.25, 4], 10, 20), /exportImage\?bbox=1,2,3\.25,4&bboxSR=3857&imageSR=3857&size=10,20&format=png32.*&bandIds=0,1,2&f=image$/);
  assert.match(exportUrl(by('nsw-imagery'), [1, 2, 3, 4], 10, 20), /\/export\?bbox=1,2,3,4&bboxSR=3857&imageSR=3857&size=10,20&format=png32&transparent=true&f=image$/);
  const w = exportUrl(by('ign-bdortho'), [1, 2, 3, 4], 10, 20);
  assert.match(w, /CRS=EPSG:3857&BBOX=1,2,3,4&WIDTH=10&HEIGHT=20&FORMAT=image\/png&TRANSPARENT=TRUE$/);
  // XYZ: the zoom is the first whose pixels are at least as fine as the photo's, the tiles cover the box
  const b = spotBox(47.4383, 12.7225, 1500), xp = xyzPlan(by('basemap-at-ortho'), b, 2048);
  const merc = (b[2] - b[0]) / 2048, tile = C / 2 ** xp.z / 256;
  assert.ok(tile <= merc && tile * 2 > merc, `zoom ${xp.z}: ${tile} m vs ${merc} m`);
  assert.ok(xp.box[0] <= b[0] && xp.box[1] <= b[1] && xp.box[2] >= b[2] && xp.box[3] >= b[3]);
  assert.match(xyzUrl(by('pnoa-ma'), 18, 131070, 96980), /TileMatrixSet=GoogleMapsCompatible&TileMatrix=18&TileRow=96980&TileCol=131070$/);
  assert.equal(xyzUrl(by('pdok-luchtfoto'), 18, 134330, 86610), 'https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/18/134330/86610.jpeg');
  assert.equal(xyzUrl(by('basemap-at-ortho'), 17, 70000, 46000), 'https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/17/46000/70000.jpeg');
});

test('Dirtline jobs: three nested levels per spot of 2048 px; a level a bigger photo already covers is redundant', () => {
  const jobs = dirtlineJobs([{ id: 'whistler', lat: 50.1005, lon: -122.9555 }]);
  assert.deepEqual(jobs.map((j) => j.id), ['whistler-far', 'whistler-mid', 'whistler-near']);
  for (const [i, l] of DIRTLINE_LEVELS.entries()) near(jobs[i].mpp * 2048, 2 * l.halfSize, 1e-9, l.tag);
  // Sentinel-2 alone (10 m): mid is clamped to 10 m and near adds nothing over it
  const mid = { group: 'whistler', ...plan({ ...jobs[1], mpp: 10 }) }, nearS2 = { group: 'whistler', ...plan({ ...jobs[2], mpp: 10 }) };
  assert.equal(mid.w, 1200);
  assert.ok(redundant(nearS2, [mid]));
  // with aerial photos near is 1.46 m, finer than mid: kept
  assert.ok(!redundant({ group: 'whistler', ...plan(jobs[2]) }, [{ group: 'whistler', ...plan(jobs[1]) }]));
  assert.ok(!redundant(nearS2, [{ ...mid, group: 'other' }]));
});

test('Sentinel-2 tone: the gamma lift brings true colour to aerial brightness; seam gain matches scenes', () => {
  // Whistler means: TCI 38/46/30, Esri aerial 77/91/75 (same 7 km box)
  for (const [tci, aerial] of [[38, 77], [46, 91], [30, 75]]) near(s2Tone(tci), aerial, 8, `tone ${tci}`);
  assert.equal(s2Tone(0), 0); near(s2Tone(255), 255, 1e-9, 'white stays white');
  assert.deepEqual(matchGain({ n: 50, have: [1, 1, 1], scene: [2, 2, 2] }), [1, 1, 1], 'too few samples: no change');
  assert.deepEqual(matchGain({ n: 1000, have: [110, 100, 90], scene: [100, 100, 100] }), [1.1, 1, 0.9]);
  assert.deepEqual(matchGain({ n: 1000, have: [300, 10, 100], scene: [100, 100, 100] }), [1.5, 0.67, 1], 'clamped');
});

test('writeIndex lists every sidecar whose photo exists, with its file name', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-idx-'));
  const side = (id) => ({ v: 1, id, source: 'sentinel-2', licence: 'x', attribution: 'Imagery: y', crs: 'EPSG:3857', bbox: [0, 0, 1, 1], w: 4, h: 4, mpp: 10, date: '2026-12-20' });
  for (const id of ['a-far', 'a-mid', 'orphan']) fs.writeFileSync(`${dir}/${id}.json`, JSON.stringify(side(id)));
  fs.writeFileSync(`${dir}/a-far.jpg`, 'x'); fs.writeFileSync(`${dir}/a-mid.jpg`, 'x');
  const all = writeIndex(dir);
  assert.deepEqual(all.map((m) => [m.id, m.file]), [['a-far', 'a-far.jpg'], ['a-mid', 'a-mid.jpg']]);
  assert.deepEqual(JSON.parse(fs.readFileSync(`${dir}/index.json`)).images.map((m) => m.id), ['a-far', 'a-mid']);
  fs.rmSync(dir, { recursive: true });
});

test('trail map: a baked photo sits over its own ground in the local frame', async () => {
  const { bakedRect } = await import('../src/trailmap.js');
  const { makeFrame } = await import('../src/geo.js');
  const f = makeFrame(50.1005, -122.9555), bb = spotBox(50.1005, -122.9555, 6000), r = bakedRect(f, { bbox: bb });
  const nw = f.toGeo(r.x0, r.z0), se = f.toGeo(r.x1, r.z1);
  near(nw.lat, latOf(bb[3]), 1e-9, 'north'); near(nw.lon, lonOf(bb[0]), 1e-9, 'west'); near(se.lat, latOf(bb[1]), 1e-9, 'south'); near(se.lon, lonOf(bb[2]), 1e-9, 'east');
  near(r.x1 - r.x0, 12000, 30, 'about 12 km across'); assert.ok(r.z1 > r.z0, 'north is up (smaller z)');
});

test('a photo only coarse sources filled keeps their pixel size (no upsampled Sentinel-2 at 1.5 m)', () => {
  const naip = { best: 0.6 }, s2 = { best: 10 }, ign = { best: 0.5 };
  assert.equal(keepMpp(1.4648, [s2]), 10, 'Quebec inside the USGS box: only Sentinel-2 came');
  assert.equal(keepMpp(1.4648, [naip, s2]), 1.4648, 'aerial for part of it: keep the fine pixels');
  assert.equal(keepMpp(62.5, [s2]), 62.5, 'already coarser than every source');
  assert.equal(keepMpp(0.3, [ign]), 0.5);
  assert.equal(keepMpp(2, []), 2);
});

test('bake canvas: transparent and black pixels are no data; filled pixels stay; Sentinel-2 fills real white', () => {
  const px = (...c) => Uint8Array.from(c.flat());
  const cv = new Canvas(4, 1);
  const a = px([10, 20, 30, 0], [0, 0, 0, 255], [200, 210, 220, 255], [90, 110, 70, 255]);
  assert.equal(cv.put(a, 0, 0, 4, 1, true), 2);
  assert.deepEqual([...cv.got], [0, 0, 1, 1]);
  const b = px([60, 60, 60, 255], [61, 61, 61, 255], [1, 1, 1, 255], [1, 2, 3, 255]);
  assert.equal(cv.put(b, 0, 0, 4, 1, true), 2);
  assert.deepEqual([...cv.rgb.subarray(9, 12)], [90, 110, 70]);
  const cv2 = new Canvas(1, 1); assert.equal(cv2.put(px([255, 255, 255, 255]), 0, 0, 1, 1, false), 1);
  assert.equal(cv.share, 1);
});

test('bake canvas: the blended country edge goes with the white, a pale roof inside the photo stays', () => {
  const W = 64, H = 32, img = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // white to x 31, a 2-px blend (230, 205), then photo; a pale grey roof at 50..53 well inside the photo
    const v = x < 32 ? 255 : x === 32 ? 230 : x === 33 ? 205 : x >= 50 && x < 54 ? 225 : 80;
    img.set([v, v, v === 80 ? 95 : v, 255], (y * W + x) * 4);
  }
  const cv = new Canvas(W, H); cv.put(img, 0, 0, W, H, true);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < 34; x++) assert.equal(cv.got[y * W + x], 0, `white or blend ${x},${y}`);
    for (let x = 34; x < W; x++) assert.equal(cv.got[y * W + x], 1, `photo ${x},${y}`);
  }
  // a blend nothing else fills goes back in too, so no hole
  cv.restore(); assert.equal(cv.share, 1);
  // the border mid-block (the usual case): white to x 39, blend at 40-41, photo after
  const img2 = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = x < 40 ? 255 : x === 40 ? 234 : x === 41 ? 205 : 80;
    img2.set([v, v - (x === 40 ? 5 : 0), v, 255], (y * W + x) * 4);
  }
  const cv2 = new Canvas(W, H); cv2.put(img2, 0, 0, W, H, true);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < 42; x++) assert.equal(cv2.got[y * W + x], 0, `mid-block white or blend ${x},${y}`);
    for (let x = 42; x < W; x++) assert.equal(cv2.got[y * W + x], 1, `mid-block photo ${x},${y}`);
  }
});

test('bake canvas: white outside the country is no data, white roofs inside a photo stay', () => {
  const W = 64, H = 64, B = WHITE_BLOCK;
  // left half = outside the country (white), right half = city photo with white roofs and glints
  const img = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = (y * W + x) * 4, out = x < 32;
    const roof = !out && x >= 50 && x < 62 && y >= 26 && y < 38;         // 12x12 white roof across two blocks
    const glint = !out && (x * 7 + y * 13) % 29 === 0;                    // scattered bright pixels
    const v = out || roof || glint ? [255, 255, 252] : [70 + (x % 9), 90, 60 + (y % 7)];
    img.set([...v, 255], s);
  }
  const cv = new Canvas(W, H), added = cv.put(img, 0, 0, W, H, true);
  const got = (x, y) => cv.got[y * W + x];
  // every outside pixel left for the next source, fringe included
  for (let y = 0; y < H; y++) for (let x = 0; x < 32; x++) assert.equal(got(x, y), 0, `outside ${x},${y}`);
  // every photo pixel kept: roof, glints and ground (the block next to the white half is fringe only for near-white)
  let lost = 0;
  for (let y = 0; y < H; y++) for (let x = 32; x < W; x++) if (!got(x, y)) lost++;
  const fringeWhite = [...Array(H)].reduce((n, _, y) => n + [...Array(B)].filter((_, i) => (((32 + i) * 7 + y * 13) % 29 === 0)).length, 0);
  assert.equal(lost, fringeWhite, 'only near-white pixels in the block touching the white area are dropped');
  for (let y = 26; y < 38; y++) for (let x = 50; x < 62; x++) assert.equal(got(x, y), 1, `roof ${x},${y}`);
  assert.equal(added, 32 * H - lost);
  // a photo that is all white roof (one block) with ground round it stays whole
  const mask = whiteMask(img.map((v, i) => (i % 4 === 3 ? 255 : (Math.floor(i / 4) % W) < 32 ? 80 : v)), W, H);
  assert.equal(mask.at(55, 30), 0, 'a roof no bigger than a block never makes a white block');
  // a big white warehouse roof (48x48, whole white blocks) in the middle of a city photo stays too
  const N = 128, city = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const roof = x >= 40 && x < 88 && y >= 40 && y < 88;
    city.set(roof ? [255, 255, 255, 255] : [80, 95, 70, 255], (y * N + x) * 4);
  }
  const cc = new Canvas(N, N);
  assert.equal(cc.put(city, 0, 0, N, N, true), N * N, 'warehouse roof kept');
  // white held back that no later source fills (clipped glacier snow) goes back in, as it was
  const snow = new Canvas(32, 32), white = new Uint8Array(32 * 32 * 4).fill(255);
  assert.equal(snow.put(white, 0, 0, 32, 32, true), 0);
  const s2 = new Uint8Array(32 * 32 * 4); for (let i = 0; i < 16 * 32; i++) s2.set([90, 100, 80, 255], i * 4);
  assert.equal(snow.put(s2, 0, 0, 32, 32, false), 16 * 32, 'the next source fills the top half');
  assert.equal(snow.restore(), 16 * 32);
  assert.equal(snow.share, 1);
  assert.deepEqual([...snow.rgb.subarray(0, 3)], [90, 100, 80]);
  assert.deepEqual([...snow.rgb.subarray(31 * 32 * 3, 31 * 32 * 3 + 3)], [255, 255, 255]);
});


test('a map server that is away for an evening does not cost a spot the sharp photos it had', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-keep-')), was = `${root}/was`, now = `${root}/now`;
  const jobs = dirtlineJobs(FEATURED.filter((f) => f.id === 'winterberg' || f.id === 'whistler')), job = (id) => jobs.find((j) => j.id === id);
  const put = (dir, id, mpp, text, { filled = 1, bbox = plan(job(id)).bbox } = {}) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(`${dir}/${id}.json`, JSON.stringify({ v: 1, id, source: 's', bbox, w: 4, h: 4, mpp, filled }));
    fs.writeFileSync(`${dir}/${id}.jpg`, text);
  };
  put(was, 'winterberg-far', 62.5, 'old'); put(now, 'winterberg-far', 62.5, 'new');        // as good: the new one
  put(was, 'winterberg-mid', 5.86, 'old'); put(now, 'winterberg-mid', 10, 'new');           // coarser now: the old one
  put(was, 'winterberg-near', 1.46, 'old');                                                 // not made this time: the old one
  put(was, 'whistler-mid', 5.86, 'old', { filled: 0.5 }); put(now, 'whistler-mid', 10, 'new'); // sharp, but half of it was missing
  put(was, 'whistler-near', 1.46, 'old', { bbox: plan({ ...job('whistler-near'), lat: 50.2 }).bbox });  // the spot moved
  fs.writeFileSync(`${was}/gone-far.json`, JSON.stringify({ v: 1, id: 'gone-far', bbox: [0, 0, 1, 1], mpp: 62.5, filled: 1 })); fs.writeFileSync(`${was}/gone-far.jpg`, 'old');
  fs.writeFileSync(`${was}/index.json`, '{}');
  assert.deepEqual(keepBetter(now, was, jobs), ['winterberg-mid', 'winterberg-near']);
  const got = Object.fromEntries(writeIndex(now).map((m) => [m.id, [m.mpp, fs.readFileSync(`${now}/${m.file}`, 'utf8')]]));
  assert.deepEqual(got, { 'winterberg-far': [62.5, 'new'], 'winterberg-mid': [5.86, 'old'], 'winterberg-near': [1.46, 'old'], 'whistler-mid': [10, 'new'] });
  fs.rmSync(root, { recursive: true });
});
