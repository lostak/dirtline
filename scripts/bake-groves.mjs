// The olive groves and vineyards beside the featured parks' trails, as OpenStreetMap has them (landuse=orchard and vineyard, ODbL, through
// OpenFreeMap's tiles), for src/grove.js. They hardly ever change, so this is run by hand: node scripts/bake-groves.mjs [id ...]
// data/groves/<id>.json: { v, attribution, olives, vines }, each [[ring, ring ...] ...] as in data/hay (scripts/bake-hay.mjs).
// Only where an orchard is one of olives: by the Mediterranean. GROVES_FROM: a folder with the tiles, <x>_<y>, to work from.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { decodeTile } from '../src/mvt.js';
import { makeFrame, unpackPark, latToPx, lonToPx } from '../src/geo.js';
import { packHay } from './bake-hay.mjs';

const Z = 14, REACH = 2, IDS = ['finale'], from = process.env.GROVES_FROM, dir = new URL('../data/', import.meta.url), only = process.argv.slice(2);
if (process.argv[1] && process.argv[1].endsWith('bake-groves.mjs')) {
  const url = from ? '' : (await (await fetch('https://tiles.openfreemap.org/planet')).json()).tiles[0]; mkdirSync(new URL('groves/', dir), { recursive: true });
  for (const id of only.length ? only : IDS) {
    const j = JSON.parse(readFileSync(new URL(`trails/${id}.json`, dir), 'utf8')), X = Math.floor(lonToPx(j.lon, Z) / 256), Y = Math.floor(latToPx(j.lat, Z) / 256), tiles = [];
    for (let a = -REACH; a <= REACH; a++) for (let b = -REACH; b <= REACH; b++) { const x = X + a, y = Y + b, at = `${from}/${x}_${y}`, raw = from ? existsSync(at) && readFileSync(at) : Buffer.from(await (await fetch(url.replace('{z}', Z).replace('{x}', x).replace('{y}', y))).arrayBuffer()); if (raw && raw.length) tiles.push({ x, y, layers: decodeTile(new Uint8Array(raw), new Set(['landcover'])) }); }
    const F = makeFrame(j.lat, j.lon), trails = unpackPark(j).elements.flatMap((e) => (e.geometry || []).filter((_, i) => i % 2 === 0).map((p) => F.toLocal(p.lat, p.lon))), pack = (of) => packHay(j, tiles, trails, { of, least: 500, near: 170 });
    const o = pack('orchard'), v = pack('vineyard'), text = JSON.stringify({ v: 1, attribution: o.attribution, olives: o.fields, vines: v.fields }); writeFileSync(new URL(`groves/${id}.json`, dir), text); console.log(id, `${(text.length / 1024).toFixed(1)} KB`, o.fields.length, 'groves', v.fields.length, 'vineyards');
  }
}
