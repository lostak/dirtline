// Tile loading: a small priority queue in front of a worker (or the main thread when workers can't draw).
import { findTrees, groundTint, canopyGrid, coverGrid, outOfGloom } from './decode.js';
import { findSpires } from './spires.js';
import { markFields } from './fields.js';
import { paintSward } from './sward-paint.js';
import { paintRock } from './rock-paint.js';
import { paintBark } from './bark-paint.js';
import { paintSlick } from './slick-paint.js';
import { paintBillow, paintVeil } from './cloudpaint.js';
import { paintCards } from './farpaint.js';
import { paintTar } from './tarpaint.js';
import { paintRibs } from './ribs-paint.js';
import { paintFloor } from './floor-paint.js';
import { paintCoats, paintBays } from './facade-paint.js';
import { foliageLevels } from './foliage-paint.js';
import { decodePng } from './png.js';
import { loadHeights } from './heights.js';
import { paintFun } from './funmaps.js';

export const TERRAIN_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
// sky: there are clouds in some of the sharp photos, and none in the coarse ones (src/cloudless.js)
export const IMAGERY = {
  esri: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', max: 18, sky: true, label: 'Esri World Imagery', attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' },
  s2: { url: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg', max: 14, label: 'Sentinel-2 cloudless (EOX)', attribution: 'Sentinel-2 cloudless by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2020)' },
  // commercially clean imagery baked by scripts/bake-imagery.mjs and shipped with the game (portal builds): national
  // orthophotos where they are open, Copernicus Sentinel-2 elsewhere; a few photos per spot, listed in one index and
  // cut into ground tiles by the tile worker (src/baked.js). Absolute here: the worker resolves URLs against its script
  open: { baked: `${pageBase()}data/imagery/index.json`, max: 17, label: 'Open imagery (national orthophotos, Copernicus)', attribution: 'Imagery: national orthophotos; contains modified Copernicus Sentinel data' },
};
function pageBase() {
  try { return new URL('./', typeof document !== 'undefined' && document.baseURI ? document.baseURI : 'http://localhost/').href; } catch { return ''; }
}
// a fun map's ground is painted, not fetched (src/funmaps.js)
export const FUN_IMAGERY = { url: '', max: 17, label: 'Fun map', attribution: '' };
export const tileUrl = (tpl, z, x, y) => tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y);

function workerUsable() {
  try { return typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && !!new OffscreenCanvas(1, 1).getContext('2d'); } catch { return false; }
}

// ms without a word from a tile worker that never spoke, with jobs waiting: a second one starts beside it, and the first to answer stays; as long again and the
// page does the work itself. (A worker whose script never comes says nothing at all, not even an error: each job then waited half a minute, four times
// over, and the loading screen stood still)
export const SILENT = 9000;
const newWorker = () => new Worker(new URL('./tiles.worker.js', import.meta.url), { type: 'module' });

export class Loader {
  constructor({ parallel = 6, usable = workerUsable, make = newWorker, here = mainThread, silent = SILENT } = {}) {
    this.parallel = parallel; this.active = 0; this.queue = []; this.pending = new Map(); this.seq = 0; this.sent = new Map(); this.make = make; this.here = here; this.silent = silent;
    this.worker = null; this.trying = []; this.spoke = false;
    if (usable()) {
      // index.html has started one already
      const early = typeof window !== 'undefined' && window.tileWorker; if (early) window.tileWorker = null;
      this.hire(early || null);
    }
  }
  hire(w) {
    try { w ||= this.make(); } catch { return false; }
    this.trying.push(w); this.worker ||= w;
    w.onmessage = (e) => {
      if (!this.spoke) { this.spoke = true; clearTimeout(this.watch); for (const o of this.trying) if (o !== w) o.terminate(); this.trying = [w]; this.worker = w; }
      const p = this.pending.get(e.data.id); if (p) { this.pending.delete(e.data.id); p.done(e.data); }
    };
    w.onerror = () => { if (this.spoke ? this.worker !== w : !this.trying.includes(w)) return; this.trying = this.trying.filter((o) => o !== w); this.worker = this.trying[0] || null; if (!this.worker) this.alone(); };
    return true;
  }
  // nobody has answered yet
  listen() {
    if (this.spoke || this.watch || !this.worker) return;
    this.watch = setTimeout(() => {
      this.watch = null; if (this.spoke || !this.worker) return;
      const again = this.trying.length < 2 && this.hire(null); if (!again) { for (const o of this.trying) o.terminate(); this.trying = []; this.worker = null; this.alone(); return; }
      const w = this.trying[this.trying.length - 1]; for (const [id, p] of this.pending) w.postMessage({ ...p.msg, id }); this.worker = w; this.listen();
    }, this.silent);
  }
  // no worker (any more): what it was asked for is done here
  alone() { clearTimeout(this.watch); this.watch = null; const left = [...this.pending.values()]; this.pending.clear(); for (const p of left) this.byHand(p.msg).then(p.done); }
  byHand(job) { return this.here(job).catch((e) => ({ ok: false, error: String(e) })); }
  // job: { kind, priority (lower first), stillWanted() -> bool, ...payload }. Resolves to the worker's reply.
  // Downloads share `parallel` slots; meshing needs no network and goes straight to the worker, so a ground
  // mesh never waits behind slow imagery downloads (on a phone that held the start tile ~3 s, Dec 18).
  request(job) {
    // urgent: the heights the loading screen waits on go out at once, all of them, so their downloads don't
    // wait for the main thread to come back between requests
    if ((job.kind === 'mesh' && this.worker) || job.urgent) return this.run(job);
    return new Promise((resolve) => {
      this.queue.push({ job, resolve });
      this.pump();
    });
  }
  pump() {
    while (this.active < this.parallel && this.queue.length) {
      this.queue.sort((a, b) => a.job.priority - b.job.priority);
      const { job, resolve } = this.queue.shift();
      if (job.stillWanted && !job.stillWanted()) { resolve({ ok: false, cancelled: true }); continue; }
      this.active++;
      this.run(job).then((r) => { this.active--; resolve(r); this.pump(); });
    }
  }
  // height tiles that will be asked for in a moment (src/headstart.js): sent for now, handed to the worker with the job. From
  // this thread: its downloads go on while it is busy, those of a worker that is just starting wait for it. Each is handed
  // over once, and those of a place left again are dropped
  ahead(urls, get = fetchTimeout) {
    if (!this.worker) return;
    for (const u of this.sent.keys()) if (!urls.includes(u)) this.sent.delete(u);
    for (const u of urls) if (!this.sent.has(u)) this.sent.set(u, get(u, { mode: 'cors' }, 12000).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null));
  }
  forget(z, tx, ty) { if (this.worker) this.worker.postMessage({ kind: 'forget', z, tx, ty }); }
  dig(z, tx, ty, idx, h) { if (this.worker) this.worker.postMessage({ kind: 'dig', z, tx, ty, idx, h }); }
  reprioritize(fn) { for (const q of this.queue) q.job.priority = fn(q.job); }
  run(job) {
    const early = job.kind === 'height' && this.sent.get(job.url);
    if (early) { this.sent.delete(job.url); return early.then((png) => this.run(png ? { ...job, png } : job)); }
    if (this.worker) {
      const id = ++this.seq;
      return new Promise((res) => {
        const t = setTimeout(() => { this.pending.delete(id); res({ ok: false, error: 'timeout' }); }, 30000);
        const { stillWanted, priority, prio, urgent, png, ...msg } = job;   // (png is given away with the message: whoever does it again fetches it again)
        this.pending.set(id, { msg, done: (d) => { clearTimeout(t); res(d); } });
        this.worker.postMessage(png ? { ...msg, png, id } : { ...msg, id }, png ? [png] : []); this.listen();
      });
    }
    return this.byHand(job);
  }
}

function loadImage(url, ms = 12000) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const t = setTimeout(() => { img.src = ''; reject(new Error('timeout')); }, ms);
    img.onload = () => { clearTimeout(t); resolve(img); };
    img.onerror = () => { clearTimeout(t); reject(new Error('image')); };
    img.src = url;
  });
}

// a height tile's pixels: exact bytes first (see png.js); the canvas only if the decoder can't read the file
async function readHeights(url) {
  try {
    const res = await fetchTimeout(url, { mode: 'cors' }, 12000);
    if (res.ok) { const png = await decodePng(await res.arrayBuffer()); if (png.width === 256 && png.height === 256) return png.rgba; }
  } catch { /* canvas below */ }
  const img = await loadImage(url);
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  return g.getImageData(0, 0, 256, 256).data;
}

async function mainThread(job) {
  if (job.kind === 'rock') return { ok: true, px: paintRock() };
  if (job.kind === 'bark') return { ok: true, px: paintBark() };
  if (job.kind === 'slick') return { ok: true, px: paintSlick() };
  if (job.kind === 'clouds') return { ok: true, billow: paintBillow(), veil: paintVeil() };
  if (job.kind === 'sward') return { ok: true, px: paintSward(undefined, undefined, undefined, job.light) };
  if (job.kind === 'cards') return { ok: true, px: paintCards() };
  if (job.kind === 'leaves') return { ok: true, levels: foliageLevels(job.pines, null, job.desert) };
  if (job.kind === 'floor') return { ok: true, px: paintFloor() };
  if (job.kind === 'facades') return { ok: true, coats: paintCoats(), bays: paintBays() };
  if (job.kind === 'ribs') return { ok: true, px: paintRibs() };
  if (job.kind === 'tar') return { ok: true, px: paintTar() };
  if (job.kind === 'height') {
    return { ok: true, ...await loadHeights(job.url, readHeights, job) };
  }
  const N = job.size, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#56603f'; g.fillRect(0, 0, N, N);
  const step = N / job.n; let ok = 0, sharp = 0, bare = 0;
  if (job.fun) { const made = g.createImageData(N, N); paintFun(made.data, N, job.at); g.putImageData(made, 0, 0); ok = 1; }
  else if (job.baked) ok = await drawCuts(g, job.baked, (url) => bakedImage(url, loadImage));
  else {
    const [tpl, zi, x0, y0] = job.from, shared = new Map();
    await Promise.all(job.urls.map(([, dx, dy]) => sureSquare(loadImage, tpl, zi, x0 + dx, y0 + dy, shared).then((s) => {
      if (!s) { bare++; return; }
      const w = s.p.width / 2 ** s.up, h = s.p.height / 2 ** s.up; g.drawImage(s.p, s.at[0] * w, s.at[1] * h, w, h, dx * step, dy * step, step, step); ok++; if (!s.up) sharp++;
    })));
  }
  if (!ok) return { ok: false };
  const px = g.getImageData(0, 0, N, N).data;
  if (!job.fun) outOfGloom(px, N);
  markFields(px, N);
  const trees = job.trees ? findTrees(px, N, N, job.trees.spacing, job.trees.max, job.trees.seed) : new Float32Array(0);
  return { ok: true, bitmap: cv, partial: !job.baked && !job.fun && sharp < job.urls.length, sharp, bare, trees, tint: groundTint(px, N, N, Math.max(2, N >> 7)), canopy: job.trees ? canopyGrid(px, N, N, 256) : null, cover: job.trees ? coverGrid(px, N, N) : null, spires: job.spires ? findSpires(px, N, N, job.spires.n, job.spires.seed) : null };
}

// Baked spot photos (src/baked.js): each is fetched and decoded once, then cut into tiles. A few are kept
// (a spot has up to three; the previous spot's go once the cache is full).
const BAKED_KEEP = 6, baked = new Map();
export function bakedImage(url, load) {
  let p = baked.get(url);
  if (p) { baked.delete(url); baked.set(url, p); return p; }
  p = load(url, 60000);
  baked.set(url, p);
  p.catch(() => baked.delete(url));
  while (baked.size > BAKED_KEEP) baked.delete(baked.keys().next().value);
  return p;
}
// One square of the aerial photo, on a line that drops things: asked for, once more if it failed at once (one that took the
// whole wait would again), and then the piece of a coarser square that covers it, which its neighbours want too and which is
// often here already. { p: what get gave, up: how many zooms coarser, at: [x, y] of the piece in squares of its size }, or
// null when there is none of it. All of it in SURE.ALL ms: the ground waits for its slowest square.
// get(url, ms) fetches one; shared: a Map for one photo, so that four squares ask for their coarser one once
export const SURE = { FIRST: 12000, AGAIN: 4000, PAUSE: 250, ALL: 17000, UP: 3 };
export async function sureSquare(get, tpl, z, x, y, shared = new Map(), A = SURE, now = () => performance.now(), wait = (ms) => new Promise((r) => setTimeout(r, ms))) {
  const t0 = now(), left = () => A.ALL - (now() - t0), ask = (url, ms) => get(url, ms).then((p) => p || null, () => null);
  let p = await ask(tileUrl(tpl, z, x, y), A.FIRST); if (p) return { p, up: 0, at: [0, 0] };
  if (now() - t0 < A.AGAIN) { await wait(A.PAUSE); p = await ask(tileUrl(tpl, z, x, y), Math.min(A.FIRST, left())); if (p) return { p, up: 0, at: [0, 0] }; }
  for (let up = 1; up <= A.UP && z - up >= 0 && left() > 0; up++) {
    const n = 2 ** up, url = tileUrl(tpl, z - up, Math.floor(x / n), Math.floor(y / n));
    if (!shared.has(url)) shared.set(url, ask(url, left()));
    p = await shared.get(url); if (p) return { p, up, at: [x % n, y % n] };
  }
  return null;
}
// draw the cuts in order (coarse first, finest on top); how many drew
export async function drawCuts(g, cuts, get) {
  const ims = await Promise.all(cuts.map((c) => get(c.url).catch(() => null)));
  let ok = 0;
  cuts.forEach((c, i) => { if (ims[i]) { g.drawImage(ims[i], c.sx, c.sy, c.sw, c.sh, c.dx, c.dy, c.dw, c.dh); ok++; } });
  return ok;
}

// fetch with a hard timeout (and an outer abort signal), so nothing can hang a loading screen
export async function fetchTimeout(url, opts = {}, ms = 15000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  const outer = opts.signal;
  if (outer) { if (outer.aborted) ctrl.abort(); else outer.addEventListener('abort', () => ctrl.abort(), { once: true }); }
  try { return await fetch(url, { ...opts, signal: ctrl.signal }); } finally { clearTimeout(t); }
}

// fn once more when it failed, after a pause each time a little longer: on a line that drops things the map's lakes, houses and
// roads would be missing for the whole ride. Not after `most` ms, nor once the signal says stop
export async function again(fn, waits = [400, 1200, 3000, 6000], { most = 20000, signal, now = () => performance.now(), wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  for (let i = 0, t0 = now(); ; i++) try { return await fn(); } catch (e) { if (i >= waits.length || now() - t0 + waits[i] > most || (signal && signal.aborted)) throw e; await wait(waits[i]); }
}
// a file's bytes; null when there is none (a map tile out at sea). Anything else is an error, to be tried again
export async function bytesOf(url, opts = {}, ms = 15000, get = fetchTimeout) {
  const r = await get(url, opts, ms); if (r.status === 204 || r.status === 404) return null; if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer();
}

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const CACHE = 'dirtline-osm-v1';
let bestMirror = 0;
// Overpass with mirrors, an overall budget and a persistent cache (a place you've ridden loads instantly).
export async function overpass(query, { signal, ms = 20000 } = {}) {
  const key = `https://cache.dirtline.local/q/${query.length}/${encodeURIComponent(query).slice(0, 1500)}`;
  try { if (self.caches) { const hit = await (await caches.open(CACHE)).match(key); if (hit) return await hit.json(); } } catch { /* no cache */ }
  let err; const start = Date.now();
  for (let k = 0; k < OVERPASS.length; k++) {
    if (k && Date.now() - start > ms * 1.5) break;
    const i = (bestMirror + k) % OVERPASS.length;
    try {
      const res = await fetchTimeout(OVERPASS[i], { method: 'POST', body: 'data=' + encodeURIComponent(query), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal }, ms);
      if (!res.ok) throw new Error('Overpass ' + res.status);
      const json = await res.json();
      if (!json || !Array.isArray(json.elements)) throw new Error('Overpass: bad reply');
      if (json.remark && /runtime error|timed out|out of memory/i.test(json.remark) && !json.elements.length) throw new Error('Overpass: ' + json.remark);
      bestMirror = i;
      try { if (self.caches) await (await caches.open(CACHE)).put(key, new Response(JSON.stringify(json), { headers: { 'Content-Type': 'application/json' } })); } catch { /* full */ }
      return json;
    } catch (e) { if (signal && signal.aborted) throw e; err = e; }
  }
  throw err || new Error('Map server unavailable');
}

let lastSearch = 0;
export async function searchPlace(q, signal) {
  const wait = 1100 - (Date.now() - lastSearch);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastSearch = Date.now();
  const res = await fetchTimeout(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&q=${encodeURIComponent(q)}`, { signal, headers: { 'Accept-Language': 'en' } }, 10000);
  if (!res.ok) throw new Error('Search failed');
  return (await res.json()).map((r) => ({ name: r.display_name, lat: Number(r.lat), lon: Number(r.lon) }));
}
