// Loads and decodes map tiles off the main thread so the game never stutters while the world streams in.
import { paintLarches } from './larch.js';
import { paintAutumn, turningShare } from './autumn.js';
import { greenAt, greenUp } from './greenup.js';
import { findTrees, groundTint, canopyGrid, coverGrid, markCrowns, CROWNS, canopy as treeAt, outOfGloom } from './decode.js';
import { Terrain } from './terrain.js';
import { buildGrid, buildAdaptive } from './grid.js';
const gridCaches = new Map();   // per tile: heights + RTIN error map, reused while the rider moves
import { decodePng } from './png.js';
import { clipPicture } from './clipmap.js';
import { loadHeights } from './heights.js';
import { paintFun } from './funmaps.js';
import { findSpires } from './spires.js';
import { markFields } from './fields.js';
import { paintSward } from './sward-paint.js';
import { paintRock } from './rock-paint.js';
import { barkPieces } from './bark-paint.js';
import { slickPieces } from './slick-paint.js';
import { paintBillow, paintVeil } from './cloudpaint.js';
import { paintCards } from './farpaint.js';
import { tarSteps } from './tarpaint.js';
import { paintRibs } from './ribs-paint.js';
import { floorSteps } from './floor-paint.js';
import { paintDetail } from './detail-paint.js';
import { coatSteps, baySteps } from './facade-paint.js';
import { foliageSteps } from './foliage-paint.js';
import { mapsOf, mapAt, clearClouds, SEEN } from './cloudless.js';
import { meltSnow, landUnder, snowShare } from './melt.js';
import { tileKey, pxToLat, pxToLon } from './geo.js';
import { bakedImage, drawCuts, again, bytesOf, sureSquare, tileUrl } from './loader.js';
import { pixelsIn, fits, lay, fill, pieceOf } from './pixels.js';
import { liftShadows } from './lift.js';
import { paintFolds, foldsOf, layFolds } from './gullies.js';
import { paleWoods } from './kin.js';
import { REGIONS, woodMask, leafOut } from './woods.js';
import { tileTemplate } from './osmtiles.js';
import { decodeTile } from './mvt.js';

// the woods on the map, per tile, kept for when its photo sharpens; null when the map can't be had
const woods = new Map(), WOODS_KEPT = 48, ALL_WOODS = new Uint8Array([1]);   // (ALL_WOODS: where a country is forest wherever nothing else is, and the map leaves most of it out)
function woodsOf([z, x, y]) {
  const key = tileKey(z, x, y); let p = woods.get(key); if (p) return p;
  p = tileTemplate().then((t) => again(() => bytesOf(t.replace('{z}', z).replace('{x}', x).replace('{y}', y), {}, 6000), [300, 900], { most: 6000 })).then((b) => { if (!b) throw new Error('none'); return b; })
    .then((b) => woodMask(decodeTile(new Uint8Array(b), new Set(['landcover'])).landcover)).catch(() => { woods.delete(key); return null; });
  woods.set(key, p); if (woods.size > WOODS_KEPT) woods.delete(woods.keys().next().value);
  return p;
}
// a small picture's pixels, for the clouds
const pixelsOf = async (url) => { const N = SEEN.N, buf = await getTile(url, 8000), p = await pixelsIn(buf); if (fits(p, N)) { if (p.w === N) return p.px; const px = new Uint8ClampedArray(N * N * 4); lay(px, N, p, 0, 0, N); return px; } const b = await createImageBitmap(new Blob([buf])), g = new OffscreenCanvas(N, N).getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0, N, N); b.close && b.close(); return g.getImageData(0, 0, N, N).data; };
let leaves = null;
let folds = null;   // the folds of mountainsides, asked for when the first one is there (src/gullies.js)
const cutSlope = async () => { try { const r = await fetch(new URL('../data/slope.bin', import.meta.url)); return paintFolds(r.ok ? new Int8Array(await r.arrayBuffer()) : null); } catch { return paintFolds(); } };
const foldsAt = new Map();   // and per tile, how they lie there
const inLeaf = (r, g, b) => treeAt(r, g, b) > 0.35;

// the worker's own copy of the heights, per zoom, for building meshes here
const stores = new Map();
const storeFor = (z, frame) => {
  let s = stores.get(z);
  if (!s) { s = new Terrain(frame || { lat0: 0, lon0: 0, kx: 1, kz: 1 }, z); stores.set(z, s); }
  return s;
};

let painting = Promise.resolve();
let reading = 0;   // height tiles being read now
// a break in the painting: what came meanwhile goes first, a ride's ground all of it. (By message: timers in a row are held back.) The
// start waits for the leaves, so the other painters, half a second each on a phone, come after them (LATER)
const turn = new MessageChannel(), resting = [], breath = async () => { do await new Promise((r) => { resting.push(r); turn.port2.postMessage(0); }); while (reading); };
turn.port1.onmessage = () => resting.shift()();   // (one message each: several may rest at once)
const piecemeal = async (it) => { let r = it.next(); while (!r.done) { await breath(); r = it.next(); } return r.value; };
const LATER = new Set(['detail', 'sward', 'rock', 'slick', 'bark', 'clouds', 'floor', 'facades', 'ribs', 'cards', 'tar']);
async function fetchBitmap(url, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, mode: 'cors' });
    if (!res.ok) throw new Error(`${res.status}`);
    return await createImageBitmap(await res.blob());
  } finally { clearTimeout(t); }
}

// Elevation pixels must be exact: decode the PNG bytes ourselves (canvas reads can be noised by privacy
// features). The canvas path is only a fallback for a format the decoder doesn't know.
async function fetchHeights(url, ms = 12000) {
  return readHeights(await getTile(url, ms));
}
async function getTile(url, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, mode: 'cors' });
    if (!res.ok) throw new Error(`${res.status}`);
    return await res.arrayBuffer();
  } finally { clearTimeout(t); }
}
async function readHeights(buf) { reading++; try { return await decodeHeights(buf); } finally { reading--; } }
async function decodeHeights(buf) {
  try {
    const png = await decodePng(buf);
    if (png.width === 256 && png.height === 256) return png.rgba;
  } catch { /* fall through to the canvas */ }
  const bmp = await createImageBitmap(new Blob([buf]));
  const cv = new OffscreenCanvas(256, 256), g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0); bmp.close && bmp.close();
  return g.getImageData(0, 0, 256, 256).data;
}

self.onmessage = async (e) => {
  const m = e.data;
  if (LATER.has(m.kind)) await painting;
  try {
    if (m.kind === 'height') {
      const { heights: h, mended } = await loadHeights(m.url, (url, ms) => (m.png && url === m.url ? readHeights(m.png) : fetchHeights(url, ms)), m);   // png: it came ahead (src/loader.js)
      if (m.keep) { storeFor(m.z).setTile(m.tx, m.ty, h); gridCaches.delete(`${m.z}/${m.tx}/${m.ty}`); const copy = h.slice(); self.postMessage({ id: m.id, ok: true, heights: copy, mended }, [copy.buffer]); }
      else self.postMessage({ id: m.id, ok: true, heights: h, mended }, [h.buffer]);
    } else if (m.kind === 'mesh') {
      const st = storeFor(m.z);
      let g;
      if (m.lod) {
        // adaptive mesh around the rider; the tile's heights and error map are kept for the next rebuild
        const key = `${m.z}/${m.tx}/${m.ty}`;
        let cache = gridCaches.get(key); if (!cache) gridCaches.set(key, (cache = {}));
        g = buildAdaptive(m.frame, st, m.z, m.tx, m.ty, m.seg, m.drop || 0, { ...m.lod, cache });
      } else g = buildGrid(m.frame, st, m.z, m.tx, m.ty, m.seg, m.drop || 0);
      self.postMessage({ id: m.id, ok: true, ...g }, [g.pos.buffer, g.nor.buffer, g.uv.buffer, g.idx.buffer]);
    } else if (m.kind === 'clip') {
      const p = clipPicture(m.frame, storeFor(m.z), m.z, m.tx, m.ty); self.postMessage({ id: m.id, ok: true, ...p }, [p.px.buffer, p.tops.buffer]);
    } else if (m.kind === 'sward') {
      const px = paintSward(undefined, undefined, undefined, m.light); self.postMessage({ id: m.id, ok: true, px }, [px.buffer]);
    } else if (m.kind === 'detail') {
      const px = paintDetail(); self.postMessage({ id: m.id, ok: true, px }, [px.buffer]);
    } else if (m.kind === 'rock') {
      const px = paintRock(); self.postMessage({ id: m.id, ok: true, px }, [px.buffer]);
    } else if (m.kind === 'bark') {
      const px = await piecemeal(barkPieces()); self.postMessage({ id: m.id, ok: true, px }, [px.buffer]);
    } else if (m.kind === 'slick') {
      const px = await piecemeal(slickPieces()); self.postMessage({ id: m.id, ok: true, px }, [px.buffer]);
    } else if (m.kind === 'clouds') {
      const billow = paintBillow(), veil = paintVeil(); self.postMessage({ id: m.id, ok: true, billow, veil }, [billow.buffer, veil.buffer]);
    } else if (m.kind === 'leaves') {
      // (a piece at a time, and one kind after another: a ride's ground must not wait for them)
      await (painting = painting.then(async () => { leaves = await piecemeal(foliageSteps(m.pines, leaves, m.desert)); }));
      const levels = leaves.map((l) => ({ ...l, data: l.data.slice() }));   // (kept: the next kind of conifer is painted over it)
      self.postMessage({ id: m.id, ok: true, levels }, levels.map((l) => l.data.buffer));
    } else if (m.kind === 'floor') {
      const px = await piecemeal(floorSteps()); self.postMessage({ id: m.id, ok: true, px }, [px.buffer]);
    } else if (m.kind === 'facades') {
      const coats = await piecemeal(coatSteps()), bays = await piecemeal(baySteps()); self.postMessage({ id: m.id, ok: true, coats, bays }, [coats.buffer, bays.buffer]);
    } else if (m.kind === 'ribs') {
      const px = paintRibs(); self.postMessage({ id: m.id, ok: true, px }, [px.buffer]);
    } else if (m.kind === 'cards') {
      const px = paintCards(); self.postMessage({ id: m.id, ok: true, px }, [px.buffer]);
    } else if (m.kind === 'tar') {
      const px = await piecemeal(tarSteps()); self.postMessage({ id: m.id, ok: true, px }, [px.buffer]);
    } else if (m.kind === 'forget') {
      const st = stores.get(m.z); if (st) st.dropTile(m.tx, m.ty);
      gridCaches.delete(`${m.z}/${m.tx}/${m.ty}`);
    } else if (m.kind === 'dig') {
      const st = stores.get(m.z); if (st) st.setPixels(m.tx, m.ty, m.idx, m.h);
      gridCaches.delete(`${m.z}/${m.tx}/${m.ty}`);
    } else if (m.kind === 'image') {
      // the photo, put together from its tiles. On a canvas only where that can't be helped (src/pixels.js)
      const N = m.size; let cv = null, g = null, shot = null;
      const canvas = () => { if (g) return g; cv = new OffscreenCanvas(N, N); g = cv.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#56603f'; g.fillRect(0, 0, N, N); return g; };
      const step = N / m.n, onMap = m.at && !m.fun && (m.wood || m.woods && m.woods.map) ? woodsOf(m.at) : null, clouds = m.sky ? mapsOf(m.at).map((w) => [w, mapAt(w, (z, x, y) => pixelsOf(tileUrl(m.sky, z, x, y)), breath)]) : [];   // (asked for beside the photo, not after it)
      let ok = 0, sharp = 0, bare = 0;
      if (m.fun) { shot = new ImageData(N, N); paintFun(shot.data, N, m.at); ok = 1; }
      else if (m.baked) ok = await drawCuts(canvas(), m.baked, (url) => bakedImage(url, fetchBitmap));
      else {
        // (one that isn't to be had: a piece of a coarser one, src/loader.js)
        const [tpl, zi, x0, y0] = m.from, shared = new Map(), open = async (url, ms) => { const buf = await getTile(url, ms), p = await pixelsIn(buf); return p && p.w === p.h ? p : createImageBitmap(new Blob([buf])); };
        const got = await Promise.all(m.urls.map(async ([, dx, dy]) => {
          const s = await sureSquare(open, tpl, zi, x0 + dx, y0 + dy, shared); if (!s) { bare++; return null; }
          if (!s.up) { sharp++; return s.p.px && !fits(s.p, step) ? pieceOf(s.p, 1, [0, 0], step) : s.p; }
          if (s.p.px) return pieceOf(s.p, 2 ** s.up, s.at, step);
          const w = s.p.width / 2 ** s.up, c = new OffscreenCanvas(step, step).getContext('2d', { willReadFrequently: true }); c.drawImage(s.p, s.at[0] * w, s.at[1] * w, w, w, 0, 0, step, step); return { w: step, h: step, px: c.getImageData(0, 0, step, step).data };
        }));
        ok = got.filter(Boolean).length;
        if (got.every((p) => !p || p.px)) { shot = new ImageData(N, N); fill(shot.data, 0x56, 0x60, 0x3f); got.forEach((p, i) => p && lay(shot.data, N, p, m.urls[i][1] * step, m.urls[i][2] * step, step)); }
        else got.forEach((b, i) => { if (!b) return; const x = m.urls[i][1] * step, y = m.urls[i][2] * step; if (b.px) { const part = new ImageData(step, step); lay(part.data, step, b, 0, 0, step); canvas().putImageData(part, x, y); } else { canvas().drawImage(b, x, y, step, step); b.close && b.close(); } });
      }
      if (!ok) { self.postMessage({ id: m.id, ok: false, error: 'no imagery' }); return; }
      let trees = new Float32Array(0), tint = null, canopy = null, cover = null;
      if (!shot) shot = g.getImageData(0, 0, N, N); const px = shot.data; let cleared = 0;
      // (a slow line must not hold the ground up: then the clouds stay in)
      if (clouds.length) { const late = new Promise((r) => setTimeout(r, 6000, null)); for (const [w, map] of clouds) cleared += clearClouds(px, N, await Promise.race([map, late]), w); }
      // (its heights are always here first: src/world.js asks for the photo once the ground stands)
      const land = m.at && stores.has(m.at[0]) && stores.get(m.at[0]).tiles.get(tileKey(...m.at));
      // (a first look comes sooner: from the heights there are. Without any, one with snow in it is not shown)
      const under = !land && m.look ? landUnder(stores, m.at) : null; if (m.look && !land && !under && snowShare(px, N) > 0.02) { self.postMessage({ id: m.id, ok: false, error: 'snow' }); return; }
      const lat = m.at && pxToLat((m.at[2] + 0.5) * 256, m.at[0]), melted = land ? meltSnow(px, N, land, lat) : under && meltSnow(px, N, under, lat, 32);
      if (!m.fun) outOfGloom(px, N);
      const region = m.woods && REGIONS.find((r) => r.id === m.woods.id), aspens = m.woods && m.woods.id === 'aspen', leaf = aspens ? undefined : m.woods ? leafOut(px, N, await onMap, region, inLeaf) : undefined;
      markFields(px, N, [await onMap, 1], [leaf, 128], ...(region && region.photo ? [inLeaf] : []));   // (from here on px is only read for what grows where)
      const closed = region && region.closed; if (m.trees || closed && m.spires) markCrowns(px, N, closed ? ALL_WOODS : await onMap, m.wood !== 'pines', closed ? CROWNS.CLOSED : undefined);
      const woodsPale = aspens ? paleWoods(px, N, inLeaf) : undefined;
      if (m.trees) { trees = findTrees(px, N, N, m.trees.spacing, m.trees.max, m.trees.seed); canopy = canopyGrid(px, N, N, 256); cover = coverGrid(px, N, N); }
      const spires = m.spires ? findSpires(px, N, N, m.spires.n, m.spires.seed, closed) : null;
      tint = groundTint(px, N, N, Math.max(2, N >> 7));
      if (m.fall && m.at) {
        const [z, x, y] = m.at, box = [pxToLat(y * 256, z), pxToLat(y * 256 + 256, z), pxToLon(x * 256, z), pxToLon(x * 256 + 256, z)], mpp = 40075016.7 * Math.cos(box[0] * Math.PI / 180) / 2 ** z / N;
        const turns = turningShare(m.fall, box, land || under || null, woodsPale, leaf || null);
        paintAutumn(px, N, m.fall, turns, mpp, x * N, y * N, treeAt); paintLarches(px, N, box, land || under || null, turns, mpp, x * N, y * N, treeAt);
      }
      // (after all that read the photo for woods: green grass would pass for trees)
      if (m.at && !m.fun) { const k = greenAt(lat, pxToLon((m.at[1] + 0.5) * 256, m.at[0])); if (k) { greenUp(px, k); greenUp(cover, k, 3); greenUp(tint, k, 3); } }
      if (m.at) liftShadows(px, N, 40075016.7 * Math.cos(pxToLat((m.at[2] + 0.5) * 256, m.at[0]) * Math.PI / 180) / 2 ** m.at[0] / N);
      if (land && !m.fun && m.at[0] >= 13) {   // (kept: a tile's photo sharpens a few times)
        const F = Math.min(512, N), key = tileKey(...m.at); let had = foldsAt.get(key);
        if (!had || had.land !== land || had.F !== F) { had = { land, F, folds: await piecemeal(foldsOf(land, 40075016.7 * Math.cos(lat * Math.PI / 180) / 2 ** m.at[0] / 256, m.at[1], m.at[2], F, await (folds ||= cutSlope()))) }; foldsAt.delete(key); foldsAt.set(key, had); if (foldsAt.size > 40) foldsAt.delete(foldsAt.keys().next().value); }
        if (had.folds) await piecemeal(layFolds(px, N, had.folds, F));
      }
      for (let k = 3; k < px.length; k += 4) px[k] = 255;   // (markFields' notes are not part of the picture)
      const bitmap = await createImageBitmap(shot, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), pale = aspens ? woodsPale : leaf;
      self.postMessage({ id: m.id, ok: true, bitmap, trees, tint, canopy, cover, spires, leaf: pale, partial: !m.baked && !m.fun && sharp < m.urls.length, sharp, bare }, [bitmap, trees.buffer, canopy, cover, spires, pale].filter(Boolean).map((b) => b.buffer || b));
    }
  } catch (err) {
    self.postMessage({ id: m.id, ok: false, error: String(err && err.message || err) });
  }
};
