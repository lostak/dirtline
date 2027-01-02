#!/usr/bin/env node
// Bake cleanly licensed imagery: one georeferenced JPEG per job plus a sidecar JSON (src/baked.js has the format,
// shared with Kickline), for portal builds that must not stream Esri tiles. Sources (scripts/imagery/sources.json)
// are tried in order and each fills the pixels it has; Copernicus Sentinel-2 (AWS open data) fills the rest.
//
//   node scripts/bake-imagery.mjs --out data/imagery --dirtline [whistler,bigsky]   Dirtline's featured spots, 3 levels each
//   node scripts/bake-imagery.mjs --out dir --spots jobs.json                       [{ id, lat, lon, halfSize, mpp }, ...]
//   node scripts/bake-imagery.mjs --out dir --id x --lat 50.1 --lon -122.9 --half 330 --mpp 0.5
//   node scripts/bake-imagery.mjs --probe                                           fetch a small image from every source
// Options: --sources file, --quality 80, --skip-existing, --only sourceId,sourceId (debug)
// Needs `npm i --no-save sharp geotiff` (not game dependencies). The hosts are blocked in the cloud sandbox: run it in
// GitHub Actions (.github/workflows/imagery.yml) or on a desktop.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { keepMpp, plan, sourcesFor, chunks, exportUrl, xyzPlan, xyzUrl, credit, granulesFor, summer, utm, dirtlineJobs, redundant, reaches, spotBox } from './imagery/geo.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const UA = 'dirtline-imagery-bake/1 (+https://github.com/lostak/dirtline)';

function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2), v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
    o[k] = v;
  }
  return o;
}

let sharp, GeoTIFF;
async function libs() {
  sharp ||= (await import('sharp')).default;
  GeoTIFF ||= await import('geotiff');
}

let probing = false;   // one look at every source: who does not answer soon is not waited for (a dead server held the probe past its limit, and the whole run read as cancelled, Jan 2)
async function get(url, { tries = 3, ms = 90000, text = false } = {}) {
  if (probing) { tries = 1; ms = Math.min(ms, 20000); }
  let err;
  for (let i = 0; i < tries; i++) {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), ms);
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA }, signal: ctrl.signal });
      if (r.status === 404) return null;
      if (!r.ok) { const e = new Error(`HTTP ${r.status}`); e.status = r.status; if (r.status < 500 && r.status !== 429) { e.final = true; throw e; } throw e; }
      return text ? await r.text() : Buffer.from(await r.arrayBuffer());
    } catch (e) { err = e; if (e.final) break; await new Promise((res) => setTimeout(res, 1500 * 2 ** i)); } finally { clearTimeout(t); }
  }
  const out = new Error(`${url.slice(0, 120)}: ${err && err.message}`);
  out.status = err && err.status;   // undefined: a timeout or a dropped connection
  throw out;
}
async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}

// The picture being built: RGB plus which pixels are filled.
// at or above this in all three channels a pixel is near-white
export const WHITE = 248;
// White counts as no data only where a whole block is white: IGN and basemap.at paint everything outside their
// country white (Dec 20 bake), but a 0.5 m city photo has white roofs, painted concrete and glints that must stay
// (a Sentinel blotch there marks the photo sentinel-filled and Kickline drops it). A block is white when at least
// WHITE_SHARE of its opaque pixels are near-white; near-white pixels in blocks touching a white block are no data
// too, so the country edge has no white fringe. Only white blocks joined to the edge of the picture count: the
// outside of a country runs off the edge, a big white warehouse roof in the middle of a city does not. White that is
// held back and that no later source fills (clipped glacier snow: Sentinel-2 masks snow) goes back in at the end.
export const WHITE_BLOCK = 16, WHITE_SHARE = 0.98;
const near = (a, s) => a[s] >= WHITE && a[s + 1] >= WHITE && a[s + 2] >= WHITE;
export function whiteMask(rgba, cw, ch) {
  const bw = Math.ceil(cw / WHITE_BLOCK), bh = Math.ceil(ch / WHITE_BLOCK), blk = new Uint8Array(bw * bh);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let n = 0, w = 0;
    for (let y = by * WHITE_BLOCK; y < Math.min(ch, (by + 1) * WHITE_BLOCK); y++) for (let x = bx * WHITE_BLOCK; x < Math.min(cw, (bx + 1) * WHITE_BLOCK); x++) {
      const s = (y * cw + x) * 4; if (rgba[s + 3] < 128) continue;
      n++; if (near(rgba, s)) w++;
    }
    blk[by * bw + bx] = n > 0 && w >= WHITE_SHARE * n ? 1 : 0;
  }
  // keep the white blocks reachable from the picture's edge
  const keep = new Uint8Array(bw * bh), todo = [];
  for (let i = 0; i < bw * bh; i++) {
    const x = i % bw, y = (i / bw) | 0;
    if (blk[i] && (x === 0 || y === 0 || x === bw - 1 || y === bh - 1)) { keep[i] = 1; todo.push(i); }
  }
  while (todo.length) {
    const i = todo.pop(), x = i % bw, y = (i / bw) | 0;
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
      const j = ny * bw + nx;
      if (nx >= 0 && ny >= 0 && nx < bw && ny < bh && blk[j] && !keep[j]) { keep[j] = 1; todo.push(j); }
    }
  }
  blk.set(keep);
  // 1 = white block, 2 = touches one (its near-white pixels are fringe)
  const out = blk.slice();
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    if (blk[by * bw + bx]) continue;
    for (let dy = -1; dy <= 1 && !out[by * bw + bx]; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = bx + dx, y = by + dy;
      if (x >= 0 && y >= 0 && x < bw && y < bh && blk[y * bw + x]) { out[by * bw + bx] = 2; break; }
    }
  }
  return { bw, at: (x, y) => out[((y / WHITE_BLOCK) | 0) * bw + ((x / WHITE_BLOCK) | 0)] };
}
// The country edge is blended (resampling, JPEG): pale grey pixels within EDGE_PX of white, in white or fringe
// blocks, next to held white (the border runs through mixed fringe blocks), belong to the white too, or the border shows a light line (leogang-far, Dec 20 3rd bake).
export const EDGE_PX = 2, EDGE_MIN = 190, EDGE_GREY = 40;
export function softEdge(rgba, cw, ch, m) {
  const out = new Uint8Array(cw * ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const s = (y * cw + x) * 4, r = rgba[s], g = rgba[s + 1], b = rgba[s + 2];
    const lo = Math.min(r, g, b);
    if (lo < EDGE_MIN || Math.max(r, g, b) - lo > EDGE_GREY || near(rgba, s) || !m.at(x, y)) continue;
    search: for (let dy = -EDGE_PX; dy <= EDGE_PX; dy++) for (let dx = -EDGE_PX; dx <= EDGE_PX; dx++) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= cw || Y >= ch) continue;
      const t = (Y * cw + X) * 4;
      if (rgba[t + 3] >= 128 && near(rgba, t) && m.at(X, Y)) { out[y * cw + x] = 1; break search; }
    }
  }
  return out;
}
export class Canvas {
  constructor(w, h) { this.w = w; this.h = h; this.rgb = Buffer.alloc(w * h * 3); this.got = new Uint8Array(w * h); this.n = 0; this.held = new Uint8Array(w * h); this.heldN = 0; }
  get share() { return this.n / (this.w * this.h); }
  // RGBA pixels (cw x ch) placed at (px, py): fill the empty ones that are opaque and not pure black (no data).
  // white: near-white in white blocks (and their fringe) is no data too, see whiteMask
  put(rgba, px, py, cw, ch, white = false) {
    const m = white ? whiteMask(rgba, cw, ch) : null, soft = m ? softEdge(rgba, cw, ch, m) : null;
    let added = 0;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const k = ((py + y) * this.w + px + x), s = (y * cw + x) * 4;
      if (this.got[k] || rgba[s + 3] < 128 || (rgba[s] | rgba[s + 1] | rgba[s + 2]) === 0) continue;
      if (m && m.at(x, y) && (near(rgba, s) || soft[y * cw + x])) {
        if (!this.held[k]) { this.held[k] = 1; this.heldN++; this.rgb[k * 3] = rgba[s]; this.rgb[k * 3 + 1] = rgba[s + 1]; this.rgb[k * 3 + 2] = rgba[s + 2]; }
        continue;
      }
      this.rgb[k * 3] = rgba[s]; this.rgb[k * 3 + 1] = rgba[s + 1]; this.rgb[k * 3 + 2] = rgba[s + 2];
      this.got[k] = 1; added++;
    }
    this.n += added; return added;
  }
  // white held back as no data that nothing else filled is put back (its colour is already in rgb)
  restore() {
    let n = 0;
    for (let k = 0; k < this.got.length; k++) if (this.held[k] && !this.got[k]) { this.got[k] = 1; n++; }
    this.n += n; return n;
  }
  // chunks with no empty pixel need no request
  full(px, py, cw, ch) {
    for (let y = 0; y < ch; y++) { const r = (py + y) * this.w + px; for (let x = 0; x < cw; x++) if (!this.got[r + x]) return false; }
    return true;
  }
}

// ---- export-style sources (ArcGIS, WMS): one request per chunk ----
// A chunk the server times out on (big exports of a wide area: USGS answered 504) is asked for again as four
// smaller ones; what still fails is left to the next source, the rest of this one's chunks still come.
async function fillChunk(src, cv, c, log, depth = 0) {
  if (cv.full(c.px, c.py, c.w, c.h) || !reaches(src, c.bbox)) return 0;
  let buf;
  try { buf = await get(exportUrl(src, c.bbox, c.w, c.h), { tries: 4 }); } catch (e) {
    // smaller pieces help a server that timed out (5xx, no answer), not one that refused (4xx)
    if (depth < 2 && c.w >= 256 && c.h >= 256 && !(e.status >= 400 && e.status < 500)) {
      let n = 0;
      for (const q of chunks(c.bbox, c.w, c.h, Math.ceil(Math.max(c.w, c.h) / 2))) n += await fillChunk(src, cv, { ...q, px: c.px + q.px, py: c.py + q.py }, log, depth + 1);
      return n;
    }
    log(`  ${src.id}: chunk ${c.w}x${c.h} at ${c.px},${c.py} failed (${e.message.slice(-40)})`);
    return 0;
  }
  if (!buf) return 0;
  const raw = await sharp(buf).ensureAlpha().resize(c.w, c.h, { fit: 'fill' }).raw().toBuffer();
  return cv.put(raw, c.px, c.py, c.w, c.h, src.whiteNoData !== false);
}
async function fillExport(src, cv, bbox, log = () => {}) {
  let added = 0;
  for (const c of chunks(bbox, cv.w, cv.h, src.maxPx || 2048)) added += await fillChunk(src, cv, c, log);
  return added;
}

// ---- XYZ sources: stitch the tiles, then cut and scale to the box ----
async function fillXyz(src, cv, bbox) {
  const p = xyzPlan(src, bbox, cv.w), nx = p.x1 - p.x0 + 1, ny = p.y1 - p.y0 + 1;
  if (nx * ny > 2500) throw new Error(`too many tiles (${nx * ny})`);
  const W = nx * 256, H = ny * 256, mosaic = Buffer.alloc(W * H * 4);
  const tiles = []; for (let y = p.y0; y <= p.y1; y++) for (let x = p.x0; x <= p.x1; x++) tiles.push([x, y]);
  await pool(tiles, 8, async ([x, y]) => {
    const buf = await get(xyzUrl(src, p.z, x, y)).catch(() => null);
    if (!buf) return;
    const raw = await sharp(buf).ensureAlpha().resize(256, 256, { fit: 'fill' }).raw().toBuffer();
    const ox = (x - p.x0) * 256, oy = (y - p.y0) * 256;
    for (let r = 0; r < 256; r++) raw.copy(mosaic, ((oy + r) * W + ox) * 4, r * 1024, r * 1024 + 1024);
  });
  const fx = W / (p.box[2] - p.box[0]), fy = H / (p.box[3] - p.box[1]);
  const left = Math.max(0, Math.round((bbox[0] - p.box[0]) * fx)), top = Math.max(0, Math.round((p.box[3] - bbox[3]) * fy));
  const width = Math.min(W - left, Math.round((bbox[2] - bbox[0]) * fx)), height = Math.min(H - top, Math.round((bbox[3] - bbox[1]) * fy));
  const raw = await sharp(mosaic, { raw: { width: W, height: H, channels: 4 } }).extract({ left, top, width, height }).resize(cv.w, cv.h, { fit: 'fill' }).raw().toBuffer();
  return cv.put(raw, 0, 0, cv.w, cv.h, src.whiteNoData !== false);
}

// ---- Sentinel-2 L2A: summer scenes from the AWS open-data bucket, cloud-masked by the scene classification ----
const CLEAR = new Set([2, 4, 5, 6]);   // SCL: dark/terrain shadow, vegetation, bare, water (not cloud, cloud shadow, snow, unclassified)
async function s2Items(src, g, lat, years) {
  const out = [];
  for (const y of years) for (const m of summer(lat)) {
    const prefix = `sentinel-s2-l2a-cogs/${g.zone}/${g.band}/${g.square}/${y}/${m}/`;
    const bucket = src.url.replace(/\/sentinel-s2-l2a-cogs$/, '');
    const xml = await get(`${bucket}/?list-type=2&delimiter=/&prefix=${encodeURIComponent(prefix)}`, { text: true }).catch(() => '');
    for (const mm of String(xml || '').matchAll(/<Prefix>([^<]+_L2A\/)<\/Prefix>/g)) out.push(`${bucket}/${mm[1].replace(/\/$/, '')}`);
  }
  const items = await pool(out, 12, async (dir) => {
    const id = dir.split('/').pop(), j = await get(`${dir}/${id}.json`, { text: true }).catch(() => null);
    if (!j) return null;
    const p = JSON.parse(j).properties || {};
    return { dir, id, date: String(p.datetime || '').slice(0, 10), epsg: p['proj:epsg'], cloud: p['eo:cloud_cover'] ?? 100, snow: p['s2:snow_ice_percentage'] ?? 0, nodata: p['s2:nodata_pixel_percentage'] ?? 0 };
  });
  return items.filter((i) => i && i.epsg && i.nodata < 95).map((i) => ({ ...i, score: i.cloud + 0.5 * i.snow + 0.2 * i.nodata }));
}
// UTM coordinates of every output pixel centre for a zone (cached: the same zone serves several granules)
function utmGrid(cv, bbox, epsg, cache) {
  if (cache.has(epsg)) return cache.get(epsg);
  const zone = epsg % 100, south = epsg > 32700, ux = new Float64Array(cv.w * cv.h), uy = new Float64Array(cv.w * cv.h);
  const R = 6378137, D = 180 / Math.PI;
  for (let j = 0; j < cv.h; j++) {
    const my = bbox[3] - ((j + 0.5) / cv.h) * (bbox[3] - bbox[1]), lat = (2 * Math.atan(Math.exp(my / R)) - Math.PI / 2) * D;
    for (let i = 0; i < cv.w; i++) {
      const lon = (bbox[0] + ((i + 0.5) / cv.w) * (bbox[2] - bbox[0])) / R * D, [e, n] = utm(lat, lon, zone, south), k = j * cv.w + i;
      ux[k] = e; uy[k] = n;
    }
  }
  const g = { ux, uy }; cache.set(epsg, g); return g;
}
async function s2Read(item, grid, cv, mpp) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let k = 0; k < grid.ux.length; k++) { const e = grid.ux[k], n = grid.uy[k]; if (e < x0) x0 = e; if (e > x1) x1 = e; if (n < y0) y0 = n; if (n > y1) y1 = n; }
  const tci = await GeoTIFF.fromUrl(`${item.dir}/TCI.tif`, { headers: { 'user-agent': UA } });
  const gb = (await tci.getImage()).getBoundingBox();
  const r = Math.max(10, mpp * 0.9), pad = 2 * r;
  const bb = [Math.max(gb[0], x0 - pad), Math.max(gb[1], y0 - pad), Math.min(gb[2], x1 + pad), Math.min(gb[3], y1 + pad)];
  if (!(bb[2] > bb[0] && bb[3] > bb[1])) return null;
  const width = Math.max(2, Math.round((bb[2] - bb[0]) / r)), height = Math.max(2, Math.round((bb[3] - bb[1]) / r));
  const rgb = await tci.readRasters({ bbox: bb, width, height, interleave: true, resampleMethod: 'bilinear' });
  let scl = null;
  try { const s = await GeoTIFF.fromUrl(`${item.dir}/SCL.tif`, { headers: { 'user-agent': UA } }); scl = (await s.readRasters({ bbox: bb, width, height, resampleMethod: 'nearest' }))[0]; } catch { /* no mask: pass 2 only */ }
  return { bb, width, height, rgb, scl };
}
// The scene's colour at output pixel k (bilinear), or null off the scene, on no-data, or (strict) under cloud/snow
function s2At(grid, rd, k, strict, out) {
  const { bb, width, height, rgb, scl } = rd;
  const fx = (grid.ux[k] - bb[0]) * width / (bb[2] - bb[0]) - 0.5, fy = (bb[3] - grid.uy[k]) * height / (bb[3] - bb[1]) - 0.5;
  if (fx < 0 || fy < 0 || fx > width - 1 || fy > height - 1) return null;
  const ix = Math.floor(fx), iy = Math.floor(fy), ax = fx - ix, ay = fy - iy, i1 = Math.min(ix + 1, width - 1), j1 = Math.min(iy + 1, height - 1);
  if (scl && strict && !CLEAR.has(scl[Math.round(fy) * width + Math.round(fx)])) return null;
  const a = (iy * width + ix) * 3, b = (iy * width + i1) * 3, c = (j1 * width + ix) * 3, d = (j1 * width + i1) * 3;
  if (!(rgb[a] | rgb[a + 1] | rgb[a + 2]) || !(rgb[b] | rgb[b + 1] | rgb[b + 2]) || !(rgb[c] | rgb[c + 1] | rgb[c + 2]) || !(rgb[d] | rgb[d + 1] | rgb[d + 2])) return null;   // touches no-data
  for (let ch = 0; ch < 3; ch++) out[ch] = (rgb[a + ch] * (1 - ax) + rgb[b + ch] * ax) * (1 - ay) + (rgb[c + ch] * (1 - ax) + rgb[d + ch] * ax) * ay;
  return out;
}
// Sentinel-2 true colour is dark next to aerial photos: a gamma lift brings it to their brightness
// (Whistler: TCI mean 38/46/30 -> 81/91/71 at gamma 0.6, aerial 77/91/75)
export const S2_GAMMA = 0.6;
export const s2Tone = (v, g = S2_GAMMA) => 255 * Math.pow(Math.min(255, Math.max(0, v)) / 255, g);
// per-channel gain matching a scene to the pixels already filled where both have clear data (hides seams)
export function matchGain(pairs) {
  const g = [1, 1, 1];
  if (pairs.n < 200) return g;
  for (let c = 0; c < 3; c++) g[c] = Math.min(1.5, Math.max(0.67, pairs.have[c] / Math.max(1, pairs.scene[c])));
  return g;
}
function s2Put(cv, grid, rd, strict, gamma = S2_GAMMA) {
  const px = [0, 0, 0], N = cv.got.length, LUT = new Float32Array(256);
  for (let v = 0; v < 256; v++) LUT[v] = s2Tone(v, gamma);
  const tone = (v) => { const i = Math.min(254, Math.floor(v)), f = v - i; return LUT[i] * (1 - f) + LUT[i + 1] * f; };
  // overlap with what's there: up to ~20k samples
  const pairs = { n: 0, have: [0, 0, 0], scene: [0, 0, 0] }, step = Math.max(1, Math.floor(N / 20000));
  if (cv.n) for (let k = 0; k < N; k += step) {
    if (!cv.got[k] || !s2At(grid, rd, k, true, px)) continue;
    pairs.n++; for (let c = 0; c < 3; c++) { pairs.have[c] += cv.rgb[k * 3 + c]; pairs.scene[c] += tone(px[c]); }
  }
  const gain = matchGain(pairs);
  let added = 0;
  for (let k = 0; k < N; k++) {
    if (cv.got[k] || !s2At(grid, rd, k, strict, px)) continue;
    for (let c = 0; c < 3; c++) cv.rgb[k * 3 + c] = Math.min(255, Math.round(tone(px[c]) * gain[c]));
    cv.got[k] = 1; added++;
  }
  cv.n += added; return added;
}
async function fillS2(src, cv, bbox, job, log) {
  const grans = granulesFor(bbox, Math.min(20000, (bbox[2] - bbox[0]) / 2));
  const year = new Date().getUTCFullYear(), years = [year - 1, year - 2];
  let items = [];
  for (const g of grans) {
    const its = (await s2Items(src, g, job.lat, years)).sort((a, b) => a.score - b.score).slice(0, 10);
    items.push(...its);
  }
  items.sort((a, b) => a.score - b.score);
  log(`  sentinel-2: ${grans.map((g) => g.code).join(' ')}, ${items.length} candidate scenes`);
  const cache = new Map(), reads = [], dates = new Set();
  // pass 1: clear pixels only, best scenes first
  for (const it of items) {
    if (cv.share > 0.999) break;
    const rd = await s2Read(it, utmGrid(cv, bbox, it.epsg, cache), cv, job.mpp).catch((e) => { log(`  ${it.id}: ${e.message}`); return null; });
    if (!rd) continue;
    reads.push([it, rd]);
    if (s2Put(cv, cache.get(it.epsg), rd, true, src.gamma)) dates.add(it.date);
  }
  // pass 2: anything still empty from the best scene that has it (snow, cloud)
  for (const [it, rd] of reads) { if (cv.share > 0.9999) break; if (s2Put(cv, cache.get(it.epsg), rd, false, src.gamma)) dates.add(it.date); }
  return { dates: [...dates].sort() };
}

async function bake(job, sources, opts, made, log) {
  const want = sourcesFor(sources, spotBox(job.lat, job.lon, job.halfSize));
  // no finer than the best source that reaches the box (Sentinel-2 alone: 10 m)
  const finest = Math.min(...want.map((s) => s.best || 0.3));
  const p = plan({ ...job, mpp: Math.max(job.mpp, finest) });
  const j = { ...job, ...p };
  if (redundant(j, made)) { log(`${job.id}: skipped (a bigger image of ${job.group} already has these pixels)`); return null; }
  const out = path.join(opts.out, `${job.id}.jpg`);
  if (opts.skipExisting && fs.existsSync(out) && fs.existsSync(out.replace(/\.jpg$/, '.json'))) { const m = JSON.parse(fs.readFileSync(out.replace(/\.jpg$/, '.json'), 'utf8')); made.push({ ...m, group: job.group }); return m; }
  const cv = new Canvas(p.w, p.h), used = [], heldBy = [];
  let taken = [];
  for (const src of want) {
    if (cv.share > 0.9999) break;
    if (opts.only && !opts.only.includes(src.id)) continue;
    const t0 = Date.now();
    try {
      const before = cv.n, heldBefore = cv.heldN;
      if (src.type === 's2-cog') taken = (await fillS2(src, cv, p.bbox, j, log)).dates;
      else if (src.type === 'xyz') await fillXyz(src, cv, p.bbox);
      else await fillExport(src, cv, p.bbox, log);
      const got = (cv.n - before) / (cv.w * cv.h);
      log(`  ${src.id}: +${(got * 100).toFixed(1)}% in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      if (got > 0) used.push(src);
      if (cv.heldN > heldBefore) heldBy.push(src);
    } catch (e) { log(`  ${src.id}: FAILED ${e.message}`); }
  }
  if (cv.restore()) for (const src of heldBy) if (!used.includes(src)) used.push(src);
  if (!used.length) { log(`${job.id}: no imagery`); return null; }
  // unfilled pixels (open sea past the last granule): a dark water tone rather than black
  for (let k = 0; k < cv.got.length; k++) if (!cv.got[k]) { cv.rgb[k * 3] = 28; cv.rgb[k * 3 + 1] = 52; cv.rgb[k * 3 + 2] = 66; }
  // a fine source reached the box but gave nothing (Quebec inside the USGS box): only coarse pixels came, so the
  // photo shrinks to them instead of shipping upsampled Sentinel-2, and may turn out redundant
  let rgb = cv.rgb;
  const keep = keepMpp(p.mpp, used);
  if (keep > p.mpp * 1.01) {
    const q = plan({ ...job, mpp: keep });
    if (redundant({ ...job, ...q }, made)) { log(`${job.id}: skipped (only ${keep} m imagery here, which a bigger image of ${job.group} has)`); return null; }
    rgb = await sharp(cv.rgb, { raw: { width: p.w, height: p.h, channels: 3 } }).resize(q.w, q.h, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer();
    Object.assign(p, q);
  }
  fs.mkdirSync(opts.out, { recursive: true });
  await sharp(rgb, { raw: { width: p.w, height: p.h, channels: 3 } }).jpeg({ quality: opts.quality, mozjpeg: true }).toFile(out);
  const side = {
    v: 1, id: job.id, ...credit(used), crs: 'EPSG:3857', bbox: p.bbox.map((v) => Number(v.toFixed(2))), w: p.w, h: p.h, mpp: Number(p.mpp.toFixed(4)),
    date: new Date().toISOString().slice(0, 10), ...(taken.length ? { taken: [taken[0], taken[taken.length - 1]] } : {}), filled: Number(cv.share.toFixed(4)),
  };
  fs.writeFileSync(out.replace(/\.jpg$/, '.json'), JSON.stringify(side, null, 1) + '\n');
  made.push({ ...side, group: job.group });
  log(`${job.id}: ${p.w}x${p.h} @ ${side.mpp} m, ${(fs.statSync(out).size / 1e6).toFixed(2)} MB, ${(cv.share * 100).toFixed(1)}% filled, ${side.source}`);
  return side;
}

// data/imagery/index.json: every sidecar in the folder (the game reads this one file)
export function writeIndex(dir) {
  const images = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json').sort().map((f) => {
    const m = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    return { ...m, file: f.replace(/\.json$/, '.jpg') };
  }).filter((m) => m.v === 1 && fs.existsSync(path.join(dir, m.file)));
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ v: 1, images }) + '\n');
  return images;
}

// What is published already (--keep folder) stays wherever this bake did not do as well: a photo it did not make (only a
// few spots were asked for) or made coarser. A map server that was away for an evening took Winterberg's sharp photos
// that way (Jan 1 2027): Sentinel-2 at 10 m stood in for the state's own at 1.5 m. Only for the ground the jobs ask
// for, so a spot that moved or went does not come back.
export function keepBetter(dir, was, jobs) {
  const read = (d, f) => { try { const m = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); return m.v === 1 && fs.existsSync(path.join(d, `${m.id}.jpg`)) ? m : null; } catch { return null; } };
  const kept = [];
  for (const f of fs.readdirSync(was).filter((n) => n.endsWith('.json') && n !== 'index.json').sort()) {
    const old = read(was, f), job = old && jobs.find((j) => j.id === old.id);
    if (!job) continue;
    const [x0, y0, x1, y1] = old.bbox, [a0, b0, a1, b1] = plan(job).bbox, off = (a1 - a0) * 0.02;
    if (Math.abs(x0 - a0) > off || Math.abs(y0 - b0) > off || Math.abs(x1 - a1) > off || Math.abs(y1 - b1) > off) continue;
    const now = read(dir, f);
    if (now && !(old.mpp < now.mpp * 0.9 && old.filled >= now.filled - 0.02)) continue;
    fs.mkdirSync(dir, { recursive: true });
    for (const n of [f, `${old.id}.jpg`]) fs.copyFileSync(path.join(was, n), path.join(dir, n));
    kept.push(old.id);
  }
  return kept;
}

async function main() {
  const a = args(process.argv.slice(2));
  const reg = JSON.parse(fs.readFileSync(a.sources || path.join(HERE, 'imagery/sources.json'), 'utf8'));
  const opts = { out: a.out || 'data/imagery', quality: Number(a.quality) || 80, skipExisting: !!a['skip-existing'], only: typeof a.only === 'string' ? a.only.split(',') : null };
  await libs();
  const log = (s) => console.log(s);
  let jobs = [], every = null;
  if (a.probe) {
    probing = true;
    for (const s of reg.sources) if (s.probe) jobs.push({ id: `probe-${s.id}`, group: `probe-${s.id}`, lat: s.probe[0], lon: s.probe[1], halfSize: 400, mpp: 400 / 256 });
    opts.out = a.out || 'dist/probe';
    const report = [];
    for (const j of jobs) {
      const src = reg.sources.find((s) => `probe-${s.id}` === j.id);
      const m = await bake(j, [src], { ...opts, only: null }, [], log).catch((e) => (log(`${j.id}: ${e.message}`), null));
      report.push({ source: src.id, ok: !!m && m.filled > 0.5, filled: m ? m.filled : 0 });
    }
    console.table(report);
    fs.writeFileSync(path.join(opts.out, 'probe.json'), JSON.stringify(report, null, 1));
    return;
  }
  if (a.dirtline) {
    const { FEATURED } = await import('../src/spots.js');
    const ids = typeof a.dirtline === 'string' ? a.dirtline.split(',') : null;
    jobs = dirtlineJobs(FEATURED.filter((f) => !ids || ids.includes(f.id)));
    every = dirtlineJobs(FEATURED);
  } else if (a.spots) {
    jobs = JSON.parse(fs.readFileSync(a.spots, 'utf8')).map((j) => ({ group: j.id, ...j }));
  } else if (a.id) {
    jobs = [{ id: a.id, group: a.id, lat: Number(a.lat), lon: Number(a.lon), halfSize: Number(a.half), mpp: Number(a.mpp) }];
  } else { console.error('nothing to bake: --dirtline, --spots file or --id/--lat/--lon/--half/--mpp'); process.exit(2); }
  for (const j of jobs) if (![j.lat, j.lon, j.halfSize, j.mpp].every(Number.isFinite) || !/^[\w.-]+$/.test(j.id)) throw new Error(`bad job ${JSON.stringify(j)}`);
  const made = [], fails = [];
  for (const j of jobs) {
    console.log(`${j.id} (${j.lat}, ${j.lon}) ±${j.halfSize} m @ ${j.mpp.toFixed(2)} m`);
    const m = await bake(j, reg.sources, opts, made, log).catch((e) => (console.log(`${j.id}: FAILED ${e.stack || e}`), undefined));
    if (m === undefined) fails.push(j.id);
  }
  if (typeof a.keep === 'string' && fs.existsSync(a.keep)) console.log(`kept from before: ${keepBetter(opts.out, a.keep, every || jobs).join(', ') || 'nothing'}`);
  const all = writeIndex(opts.out);
  const mb = all.reduce((s, m) => s + fs.statSync(path.join(opts.out, m.file)).size, 0) / 1e6;
  console.log(`index: ${all.length} images, ${mb.toFixed(1)} MB${fails.length ? `; failed: ${fails.join(', ')}` : ''}`);
  if (fails.length) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
