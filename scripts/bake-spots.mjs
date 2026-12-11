// Pre-bakes the OpenStreetMap data (trails, routes, ski runs, lifts) around every featured spot into
// data/spots/<id>.json, so featured parks load instantly even when the public Overpass servers are busy.
// Run by .github/workflows/spots.yml. Node 20+, no dependencies.
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { FEATURED } from '../src/spots.js';
import { areaQuery } from '../src/trails.js';

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const KEEP = /^(name|name:en|ref|highway|bicycle|mtb|mtb:.*|piste:.*|aerialway|route|oneway|tracktype|access)$/;

// Smaller files: only the tags the game reads, coordinates to ~10 cm.
export function slim(json) {
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  const tags = (t) => { const o = {}; for (const k in t || {}) if (KEEP.test(k)) o[k] = t[k]; return o; };
  const geom = (g) => g && g.map((p) => ({ lat: r6(p.lat), lon: r6(p.lon) }));
  return {
    elements: (json.elements || []).map((el) => {
      const o = { type: el.type, id: el.id, tags: tags(el.tags) };
      if (el.geometry) o.geometry = geom(el.geometry);
      if (el.members) o.members = el.members.filter((m) => m.type === 'way').map((m) => ({ type: 'way', ref: m.ref, geometry: geom(m.geometry) }));
      return o;
    }),
  };
}

async function query(q) {
  for (let round = 0; round < 3; round++) {
    for (const url of OVERPASS) {
      try {
        const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'dirtline-spots (github.com/lostak/dirtline)' }, signal: AbortSignal.timeout(180000) });
        if (r.ok) return await r.json();
        console.log(' ', url, r.status);
      } catch (e) { console.log(' ', url, e.message); }
    }
    await new Promise((s) => setTimeout(s, 20000 * (round + 1)));
  }
  return null;
}

async function main() {
  mkdirSync('data/spots', { recursive: true });
  const only = process.env.SPOTS ? process.env.SPOTS.split(',') : null;
  let ok = 0, fail = 0;
  for (const f of FEATURED) {
    if (only && !only.includes(f.id)) continue;
    const j = await query(areaQuery(f.lat, f.lon, 5000));
    if (j && j.elements) {
      const s = slim(j);
      writeFileSync(`data/spots/${f.id}.json`, JSON.stringify({ v: 1, id: f.id, lat: f.lat, lon: f.lon, radius: 5000, built: new Date().toISOString().slice(0, 10), attribution: '© OpenStreetMap contributors, ODbL', ...s }));
      console.log(f.id, s.elements.length, 'elements'); ok++;
    } else { console.log(f.id, 'FAILED', existsSync(`data/spots/${f.id}.json`) ? '(kept old file)' : ''); fail++; }
    await new Promise((s) => setTimeout(s, 4000));
  }
  console.log(`baked ${ok}, failed ${fail}`);
}
if (import.meta.url === `file://${process.argv[1]}`) await main();
