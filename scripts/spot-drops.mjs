// How far every trail of a featured spot drops, measured once and shipped with its map data (data/trails/<id>.json: drops). A phone
// measures a trail when the ground under both its ends is in; until then it guessed, and the daily trail, which is picked by drop,
// was not the same on a fast line and a slow one. Same tiles and same reading as the game's (src/heights.js), so the same number.
//   node scripts/spot-drops.mjs [id ...]    bake-spots.mjs does it for every spot it bakes. Node 20+, no dependencies.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { parseArea } from '../src/trails.js';
import { mergeRoutes, listable } from '../src/runs.js';
import { makeFrame, tileAt, packPark, unpackPark } from '../src/geo.js';
import { Terrain } from '../src/terrain.js';
import { loadHeights } from '../src/heights.js';
import { decodePng } from '../src/png.js';
import { gradePoints, gradeTile } from '../src/city.js';

const TILE = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', Z = 14;
const kept = new Map();
export async function getTile(url) {
  for (let k = 0; ; k++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`${r.status} ${url}`); return (await decodePng(await r.arrayBuffer())).rgba; }
    catch (e) { if (k >= 3) throw e; await new Promise((s) => setTimeout(s, 1000 * 2 ** k)); }
  }
}
// { trail's id: metres from its first point down to its last (less than 0: the map has it the other way round) }
export async function dropsOf(spot, read = getTile) {
  const frame = makeFrame(spot.lat, spot.lon), routes = mergeRoutes(parseArea(spot.elements, frame).trails).filter(listable), T = new Terrain(frame, Z), want = new Map(), town = gradePoints(frame);
  for (const r of routes) for (const p of [r.pts[0], r.pts[r.pts.length - 1]]) for (const [a, b] of [[-12, -12], [12, -12], [-12, 12], [12, 12]]) { const t = tileAt(frame, Z, p.x + a, p.z + b); want.set(`${t.tx}/${t.ty}`, t); }   // (heights are blended across a tile's edge)
  const list = [...want.values()];
  await Promise.all(Array.from({ length: 6 }, async () => { for (let t; (t = list.pop());) { const url = TILE.replace('{z}', Z).replace('{x}', t.tx).replace('{y}', t.ty); let p = kept.get(url); if (!p) kept.set(url, (p = loadHeights(url, read))); const H = (await p).heights.slice(); gradeTile(H, frame, Z, t.tx, t.ty, town); T.setTile(t.tx, t.ty, H); } }));
  const out = {}; for (const r of routes) { const a = r.pts[0], b = r.pts[r.pts.length - 1]; out[r.id] = Math.round((T.ground(a.x, a.z) - T.ground(b.x, b.z)) * 10) / 10; }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = new URL('../data/trails/', import.meta.url), only = process.argv.slice(2);
  for (const f of readdirSync(dir).sort()) {
    if (only.length && !only.includes(f.slice(0, -5))) continue;
    const at = new URL(f, dir), { drops, elements, ...j } = unpackPark(JSON.parse(readFileSync(at, 'utf8'))); kept.clear();
    const now = await dropsOf({ ...j, elements }); writeFileSync(at, JSON.stringify(packPark({ ...j, drops: now, elements }))); console.log(j.id, Object.keys(now).length, 'trails measured');
  }
}
