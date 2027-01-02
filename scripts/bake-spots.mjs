// Pre-bakes the OpenStreetMap data (trails, routes, ski runs, lifts) around every featured spot into
// data/trails/<id>.json (the ways as short texts: packLine, src/geo.js), so featured parks load instantly even when the public Overpass servers are busy.
// Run by .github/workflows/spots.yml. Node 20+, no dependencies.
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { packPark } from '../src/geo.js';
import { FEATURED } from '../src/spots.js';
import { areaQuery } from '../src/trails.js';
import { loadAreaFromTiles } from '../src/osmtiles.js';
import { dropsOf } from './spot-drops.mjs';
import { readFileSync } from 'node:fs';

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const KEEP = /^(name|name:en|ref|highway|bicycle|mtb|mtb:.*|piste:.*|aerialway|route|oneway|tracktype|access|bridge|surface)$/;

// Smaller files: only the tags the game reads, coordinates to ~10 cm.
export function slim(json) {
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  const tags = (t) => { const o = {}; for (const k in t || {}) if (KEEP.test(k)) o[k] = t[k]; return o; };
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
        console.log(' ', url, r.status);
      } catch (e) { console.log(' ', url, e.message); }
    }
    if (round < 1) await new Promise((s) => setTimeout(s, 15000));
  }
  return null;
}

async function main() {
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
      const s = slim(j); let drops; try { drops = await dropsOf({ lat: f.lat, lon: f.lon, ...s }); } catch (e) { console.log('  drops', e.message); }   // (without them the game measures for itself)
      writeFileSync(file, JSON.stringify({ v: 2, id: f.id, lat: f.lat, lon: f.lon, radius: 5000, source, built: new Date().toISOString().slice(0, 10), attribution: '© OpenStreetMap contributors, ODbL' + (source === 'openfreemap' ? '; tiles by OpenFreeMap / OpenMapTiles' : ''), ...(drops ? { drops } : null), ...packPark(s) }));
      console.log(f.id, s.elements.length, 'elements from', source); ok++;
    } else { console.log(f.id, 'FAILED', prev ? '(kept old file)' : ''); fail++; }
    await new Promise((s) => setTimeout(s, 4000));
  }
  console.log(`baked ${ok}, failed ${fail}`);
}
if (import.meta.url === `file://${process.argv[1]}`) await main();
