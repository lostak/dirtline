// The first download of a ride, sent off before anything else happens. A phone needs most of a second to shape the rider, paint
// the trees and set the scene up, and until now nothing was asked for in all that time: the line stood idle, then the loading
// screen waited on it. This runs ahead of the rest of the game (index.html starts it by itself, as soon
// as the few files it needs are in), reads the ride out of the link and
// asks for its ground and its trails, so they come in while the phone is busy.
import { Loader, TERRAIN_URL, tileUrl, fetchTimeout } from './loader.js';
import { latToPx, lonToPx } from './geo.js';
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
// the trails baked for a spot; what was asked for ahead is handed over once
let early = null;
const ask = (id, get) => get(`data/spots/${id}.json`, {}, 10000).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.json(); });
export function spotData(id, get = fetchTimeout) {
  if (early && early.id === id) { const p = early.p; early = null; return p; }
  return ask(id, get);
}
export function ahead(loader, p, get = fetchTimeout) {
  if (funAt(p.lat, p.lon)) { loader.ahead([]); return; }   // a made-up map: nothing about it is downloaded
  // the trails first: what is worked out from them (src/world.js areaSteps, 0.6 s on a slow phone) is done while the ground comes in,
  // and nothing can be done with the ground until all of it is here
  const spot = spotOf(p); if (spot && !(early && early.id === spot.id)) { early = { id: spot.id, p: ask(spot.id, get) }; early.p.catch(() => { early = null; }); }
  loader.ahead(startTiles(p.lat, p.lon));
}

export let loader = null;
if (typeof document !== 'undefined') {
  loader = new Loader();
  const p = rideOf(location.search); if (p) { ahead(loader, p); loadClimate().catch(() => {}); }
}
