// The steam vents, hot springs, mud pools and geysers round the featured parks, as OpenStreetMap has them (ODbL, through Overpass), for
// src/steam.js. Only Rotorua has more than one. Run by hand: node scripts/bake-steam.mjs [id ...]
// data/steam/<id>.json: { v, attribution, spots: [[kind, lat, lon, size] ...] }, kind: its place in KINDS, size: half as wide as it is, m
// (0: the map has it as a point). STEAM_FROM: a file with Overpass's answer, to work from.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { KINDS } from '../src/steam.js';
import { makeFrame } from '../src/geo.js';

const REACH = 7000, LEAST = 5, from = process.env.STEAM_FROM, root = new URL('../data/', import.meta.url);
const ask = async (j) => { if (from) return JSON.parse(readFileSync(from, 'utf8')).elements; const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'map-bake/1.0' }, body: 'data=' + encodeURIComponent(`[out:json][timeout:60];nwr(around:${REACH},${j.lat},${j.lon})[natural~"^(hot_spring|geyser|fumarole|mud)$"];out tags bb center;`) }); if (!r.ok) throw new Error(`${r.status}`); return (await r.json()).elements; };
// what the answer says about park j. Mud is a mud pool only where there are vents
export function packSteam(j, els) {
  const F = makeFrame(j.lat, j.lon), out = []; for (const e of els) {
    const k = KINDS.indexOf(e.tags && e.tags.natural), c = e.center || e; if (k < 0 || !Number.isFinite(c.lat)) continue; const q = F.toLocal(c.lat, c.lon); if (Math.hypot(q.x, q.z) > REACH) continue;
    let size = 0; if (e.bounds) { const a = F.toLocal(e.bounds.minlat, e.bounds.minlon), b = F.toLocal(e.bounds.maxlat, e.bounds.maxlon); size = Math.round(Math.min(Math.abs(b.x - a.x), Math.abs(b.z - a.z)) * 5) / 10; }
    out.push([k, +c.lat.toFixed(6), +c.lon.toFixed(6), size]);
  }
  return out.some(([k]) => KINDS[k] !== 'mud') ? out.sort((a, b) => a[1] - b[1] || a[2] - b[2]) : [];
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync(new URL('trails/', root)).map((f) => f.slice(0, -5)); mkdirSync(new URL('steam/', root), { recursive: true });
  for (const id of ids) { const j = JSON.parse(readFileSync(new URL(`trails/${id}.json`, root), 'utf8')), spots = packSteam(j, await ask(j)); if (spots.length < LEAST) { console.log(id, spots.length, 'left out'); continue; } writeFileSync(new URL(`steam/${id}.json`, root), JSON.stringify({ v: 1, attribution: 'OpenStreetMap contributors (ODbL)', spots }) + '\n'); console.log(id, spots.length); }
}
