// Pre-bakes the OpenStreetMap data (trails, routes, ski runs, lifts) around every featured spot into
// data/trails/<id>.json (the ways as short texts: packLine, src/geo.js), so featured parks load instantly even when the public Overpass servers are busy.
// Run by .github/workflows/spots.yml. Node 20+, no dependencies.
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { packPark, unpackPark } from '../src/geo.js';
import { FEATURED } from '../src/spots.js';
import { areaQuery } from '../src/trails.js';
import { loadAreaFromTiles } from '../src/osmtiles.js';
import { dropsOf } from './spot-drops.mjs';
import { cityWays } from '../src/city.js';
import { readFileSync } from 'node:fs';

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const KEEP = /^(name|name:en|ref|highway|bicycle|mtb|mtb:.*|piste:.*|aerialway|route|oneway|tracktype|access|bridge|surface|foot)$/;

// Smaller files: only the tags the game reads, coordinates to ~10 cm.
export function slim(json) {
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  const tags = (t) => { const o = {}; for (const k in t || {}) if (KEEP.test(k) && (k !== 'foot' || (t.highway === 'cycleway' && t.foot === 'no'))) o[k] = t[k]; return o; };
  const geom = (g) => g && g.map((p) => ({ lat: r6(p.lat), lon: r6(p.lon) }));
  const here = new Set((json.elements || []).filter((el) => el.type === 'way' && el.tags && el.tags.highway).map((el) => el.id));   // (a tour's other ways are in other valleys)
  return {
    elements: (json.elements || []).map((el) => {
      const o = { type: el.type, id: el.id, tags: tags(el.tags) };
      if (el.geometry) o.geometry = geom(el.geometry);
      if (el.members) o.ways = el.members.filter((m) => m.type === 'way' && here.has(m.ref)).map((m) => m.ref);
      return o;
    }).filter((o) => o.type !== 'relation' || !o.ways || o.ways.length),
  };
}

async function query(q) {
  for (let round = 0; round < 2; round++) {
    for (const url of OVERPASS) {
      try {
        const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'dirtline-spots (github.com/lostak/dirtline)' }, signal: AbortSignal.timeout(90000) });
        if (r.ok) {
          const j = await r.json();
          // a timed-out query still answers 200, with a remark and no elements
          if (j && j.elements && j.elements.length) return j;
          console.log(' ', url, 'empty', j && j.remark ? String(j.remark).slice(0, 80) : '');
          continue;
        }
        console.log(' ', url, r.status); if (r.status === 429) await new Promise((s) => setTimeout(s, 60000));   // (asked too much too fast: a free server everybody shares)
      } catch (e) { console.log(' ', url, e.message); }
    }
    if (round < 1) await new Promise((s) => setTimeout(s, 15000));
  }
  return null;
}

// Only the bike routes, for the files there are: which of a park's own ways each runs over. A few small questions by the routes' numbers,
// and not one line on the map changes (SPOTS=routes). Gives how many of the routes asked for are known
export function giveWays(park, rels) {
  const here = new Set(park.elements.filter((el) => el.type === 'way' && el.tags && el.tags.highway).map((el) => el.id)); let n = 0;
  park.elements = park.elements.filter((el) => { if (el.type !== 'relation') return true; const r = rels.get(el.id); if (!r) return true; n++; el.ways = (r.members || []).filter((m) => m.type === 'way' && here.has(m.ref)).map((m) => m.ref); return el.ways.length > 0; });
  return n;
}
async function routesOnly() {
  const parks = FEATURED.map((f) => `data/trails/${f.id}.json`).filter(existsSync).map((file) => ({ file, j: JSON.parse(readFileSync(file, 'utf8')) })).map((p) => ({ ...p, park: unpackPark(p.j) })), want = new Set();
  for (const { park } of parks) for (const el of park.elements) if (el.type === 'relation' && !el.ways) want.add(el.id);
  const ids = [...want], rels = new Map(); console.log(`${ids.length} routes to ask for`);
  for (let i = 0; i < ids.length; i += 300) { const j = await query(`[out:json][timeout:60];relation(id:${ids.slice(i, i + 300).join()});out body;`); for (const r of (j && j.elements) || []) rels.set(r.id, r); console.log(`${rels.size} known`); if (i + 300 < ids.length) await new Promise((s) => setTimeout(s, 20000)); }
  for (const { file, j, park } of parks) {
    const n = giveWays(park, rels), s = { elements: park.elements }; if (!n) continue;
    try { const drops = await dropsOf({ lat: j.lat, lon: j.lon, ...s }); if (drops) j.drops = drops; } catch (e) { console.log('  drops', e.message); }
    writeFileSync(file, JSON.stringify({ ...j, ...packPark(s) })); console.log(file, n, 'routes');
  }
}

async function main() {
  if (process.env.SPOTS === 'routes') return routesOnly();
  mkdirSync('data/trails', { recursive: true });
  const only = process.env.SPOTS ? process.env.SPOTS.split(',') : null;
  let ok = 0, fail = 0, overpassDown = 0;
  for (const f of FEATURED) {
    if (only && !only.includes(f.id)) continue;
    const file = `data/trails/${f.id}.json`;
    let prev = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
    if (prev && !(prev.elements && prev.elements.length)) prev = null;   // an empty bake is no bake
    // Overpass down for several spots in a row: stop waiting on it and bake the rest from tiles
    let j = overpassDown >= 3 && overpassDown % 8 ? null : await query(areaQuery(f.lat, f.lon, 5000)), source = 'overpass';
    overpassDown = j && j.elements ? 0 : overpassDown + 1;
    // Overpass busy: OpenFreeMap vector tiles (paths, tracks, lifts; no ski runs), unless an Overpass bake exists
    if (!(j && j.elements) && !(prev && prev.source !== 'openfreemap')) {
      try { j = await loadAreaFromTiles(f.lat, f.lon, 5000); source = 'openfreemap'; } catch (e) { console.log('  tiles', e.message); j = null; }
    }
    if (j && j.elements && j.elements.length) {
      const s = slim(j); s.elements.push(...cityWays(f.id));   // (a town's downhill lines: src/city.js)
      let drops; try { drops = await dropsOf({ lat: f.lat, lon: f.lon, ...s }); } catch (e) { console.log('  drops', e.message); }   // (without them the game measures for itself)
      writeFileSync(file, JSON.stringify({ v: 2, id: f.id, lat: f.lat, lon: f.lon, radius: 5000, source, built: new Date().toISOString().slice(0, 10), attribution: '© OpenStreetMap contributors, ODbL' + (source === 'openfreemap' ? '; tiles by OpenFreeMap / OpenMapTiles' : ''), ...(drops ? { drops } : null), ...packPark(s) }));
      console.log(f.id, s.elements.length, 'elements from', source); ok++;
    } else { console.log(f.id, 'FAILED', prev ? '(kept old file)' : ''); fail++; }
    await new Promise((s) => setTimeout(s, source === 'overpass' && !overpassDown ? 20000 : 4000));   // (eleven mountains at four seconds apart, and it let in no more)
  }
  console.log(`baked ${ok}, failed ${fail}`);
}
if (import.meta.url === `file://${process.argv[1]}`) await main();
