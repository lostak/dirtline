// The first download of a ride, sent off before anything else happens. A phone needs most of a second to shape the rider, paint
// the trees and set the scene up, and until now nothing was asked for in all that time: the line stood idle, then the loading
// screen waited on it. This runs ahead of the rest of the game (index.html starts it by itself, as soon
// as the few files it needs are in), reads the ride out of the link and
// asks for its ground and its trails, so they come in while the phone is busy.
import { Loader, TERRAIN_URL, tileUrl, fetchTimeout } from './loader.js';
import { latToPx, lonToPx, unpackPark } from './geo.js';
import { FEATURED, findFeatured } from './spots.js';
import { funAt } from './funmaps.js';
import { loadClimate } from './climate.js';

const Z = 14;   // the ground's zoom level (src/world.js)
// the heights the loading screen waits on: the tile the ride starts on and the eight round it, nearest first
export function startTiles(lat, lon) {
  const x = Math.floor(lonToPx(lon, Z) / 256), y = Math.floor(latToPx(lat, Z) / 256), out = [];
  for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) out.push([dx * dx + dy * dy, tileUrl(TERRAIN_URL, Z, x + dx, y + dy)]);
  return out.sort((a, b) => a[0] - b[0]).map((o) => o[1]);
}
// the featured spot a ride is at: named, or right there
export const spotOf = (p) => (p.id ? findFeatured(p.id) : FEATURED.find((f) => Math.abs(f.lat - p.lat) < 0.01 && Math.abs(f.lon - p.lon) < 0.015)) || null;
// the ride in a link's query: { id, lat, lon }, or null
export function rideOf(search) {
  const q = new URLSearchParams(search), at = (q.get('at') || '').split(','), lat = Number(at[0]), lon = Number(at[1]);
  if (at.length !== 2 || !at[0] || !at[1] || !(Math.abs(lat) < 85) || !(Math.abs(lon) <= 180)) return null;
  const f = findFeatured(q.get('s') || ''); return { id: f ? f.id : undefined, lat, lon };
}
// The trails baked for a spot; what was asked for ahead is handed over once. A worker reads them and works out all that needs no ground
// (src/area.worker.js: most of a second on a slow phone): { ...the file, elements, plan }, for src/area.js openSteps; else the bare file
let early = null;
async function planned(id, lat, lon) {
  const w = window.areaWorker || new Worker(new URL('./area.worker.js', import.meta.url), { type: 'module' }); window.areaWorker = null; let late, plan = null;
  try {
    const got = new Promise((done, fail) => { w.onerror = () => fail(new Error('no worker')); w.onmessage = (e) => { if (e.data.done) w.terminate(); else if (e.data.ok) done(Object.assign(e.data.say, { kept: !!e.data.kept })); else fail(new Error(e.data.error)); }; }); got.catch(() => {});
    const r = await fetchTimeout(`data/trails/${id}.json`, {}, 10000); if (!r.ok) throw new Error(`${r.status}`); const text = await r.text(); w.postMessage({ text, lat, lon });
    plan = await Promise.race([got, new Promise((ok) => { late = setTimeout(ok, 6000); })]).catch(() => null); return parkOf(text, plan);   // (no plan: the page works it out itself)
  } finally { clearTimeout(late); if (!plan) w.terminate(); }   // (with one it has something left to do: it puts that away for the next ride here, src/plankeep.js)
}
// a park from its file and what the worker made of it. With a plan its elements are read only when they are asked for: somebody drew a
// trail of their own there (src/main.js ways)
export function parkOf(text, plan) {
  let raw = null; const read = () => (raw ||= unpackPark(JSON.parse(text))); if (!plan) return read();
  return { ...plan.about, plan, get elements() { return read().elements; } };
}
// the bare file: where no worker can be had
const ask = (id, get) => get(`data/trails/${id}.json`, {}, 10000).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.json(); }).then(unpackPark);
export function spotData(id, get = fetchTimeout) {
  if (early && early.id === id) { const p = early.p; early = null; return p; }
  return ask(id, get);
}
export function ahead(loader, p, get = fetchTimeout) {
  if (funAt(p.lat, p.lon)) { loader.ahead([]); return; }   // a made-up map: nothing about it is downloaded
  // the trails first: what is worked out from them (src/world.js areaSteps, 0.6 s on a slow phone) is done while the ground comes in,
  // and nothing can be done with the ground until all of it is here
  const spot = spotOf(p); if (spot && !(early && early.id === spot.id)) { early = { id: spot.id, p: get === fetchTimeout && typeof Worker !== 'undefined' ? planned(spot.id, p.lat, p.lon).catch(() => ask(spot.id, get)) : ask(spot.id, get) }; early.p.catch(() => { early = null; }); }
  loader.ahead(startTiles(p.lat, p.lon));
}

export let loader = null;
if (typeof document !== 'undefined') {
  loader = new Loader();
  const p = rideOf(location.search); if (p) { ahead(loader, p); loadClimate().catch(() => {}); }
}
