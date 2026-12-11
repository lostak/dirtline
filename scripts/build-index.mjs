// Builds data/resorts.json (every ski area worldwide, from OpenSkiMap) and data/networks.json
// (named MTB trail networks from OpenStreetMap route=mtb relations). Run by .github/workflows/index.yml.
// Node 20+, no dependencies. Each source is optional: a failure keeps the previous file.
import { writeFileSync, readFileSync, existsSync } from 'node:fs';

const OSKI = 'https://tiles.openskimap.org/geojson/ski_areas.geojson';
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

export function centroid(g) {
  if (!g) return null;
  if (g.type === 'Point') return g.coordinates;
  const pts = [];
  const walk = (c) => { if (typeof c[0] === 'number') pts.push(c); else c.forEach(walk); };
  walk(g.coordinates);
  if (!pts.length) return null;
  let x = 0, y = 0; for (const p of pts) { x += p[0]; y += p[1]; }
  return [x / pts.length, y / pts.length];
}
const sumCounts = (o) => { let n = 0; if (!o || typeof o !== 'object') return 0; for (const v of Object.values(o)) n += v && typeof v.count === 'number' ? v.count : 0; return n; };

// One compact row per operating downhill ski area: [name, lat, lon, place, runs, lifts, vertical, flags]
// flags: 1 = has chairlifts/gondolas (lift-served biking possible), 2 = mapped gravity bike trails nearby
export function skiRows(geojson) {
  const rows = [];
  for (const f of geojson.features || []) {
    const p = f.properties || {};
    if (p.type && p.type !== 'skiArea') continue;
    if (!p.name) continue;
    if (p.status && !/operating/.test(p.status)) continue;
    if (Array.isArray(p.activities) && p.activities.length && !p.activities.includes('downhill')) continue;
    const c = centroid(f.geometry); if (!c) continue;
    const st = p.statistics || {};
    let runs = 0;
    for (const a of Object.values((st.runs && st.runs.byActivity) || {})) runs += sumCounts(a.byDifficulty);
    const liftTypes = (st.lifts && st.lifts.byType) || {};
    const lifts = sumCounts(liftTypes);
    const chairs = ['chair_lift', 'gondola', 'cable_car', 'mixed_lift'].some((k) => liftTypes[k] && liftTypes[k].count > 0);
    const vert = st.maxElevation != null && st.minElevation != null ? Math.round(st.maxElevation - st.minElevation) : 0;
    if (runs < 2 && lifts < 1) continue;
    const loc = (p.location && p.location.localized && (p.location.localized.en || Object.values(p.location.localized)[0])) || {};
    const place = [loc.region, loc.country].filter(Boolean).join(', ');
    rows.push([String(p.name).slice(0, 80), +c[1].toFixed(4), +c[0].toFixed(4), place, runs, lifts, vert, chairs ? 1 : 0]);
  }
  return rows;
}

// Mark ski areas with mapped gravity trails within 5 km.
export function markBikeParks(rows, pts) {
  const cell = 0.05, grid = new Map();
  for (const [lat, lon] of pts) { const k = `${Math.floor(lat / cell)},${Math.floor(lon / cell)}`; grid.set(k, (grid.get(k) || 0) + 1); }
  for (const r of rows) {
    let n = 0;
    const ci = Math.floor(r[1] / cell), cj = Math.floor(r[2] / cell);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) n += grid.get(`${ci + i},${cj + j}`) || 0;
    if (n >= 3) r[7] |= 2;
  }
  return rows;
}

// Named networks, one per ~2 km (the most-mapped name wins).
export function networkRows(elements) {
  const out = [], seen = new Set();
  for (const el of elements) {
    const c = el.center || (el.lat != null ? el : null);
    const name = el.tags && (el.tags.name || el.tags['name:en']);
    if (!c || !name) continue;
    const k = `${Math.round(c.lat / 0.02)},${Math.round(c.lon / 0.02)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push([String(name).slice(0, 80), +c.lat.toFixed(4), +c.lon.toFixed(4)]);
  }
  return out;
}

async function overpass(q, { attempts = 2, ms = 400 * 1000 } = {}) {
  for (const url of OVERPASS) {
    for (let attempt = 0; attempt < attempts; attempt++) {
      try {
        const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'dirtline-index (github.com/lostak/dirtline)' }, signal: AbortSignal.timeout(ms) });
        if (r.ok) return await r.json();
        console.log(url, r.status);
      } catch (e) { console.log(url, e.message); }
      await new Promise((s) => setTimeout(s, 30000));
    }
  }
  return null;
}

async function main() {
  const built = new Date().toISOString().slice(0, 10);
  // 1. ski areas
  let rows = null;
  try {
    const r = await fetch(OSKI, { signal: AbortSignal.timeout(600000) });
    if (r.ok) rows = skiRows(await r.json());
    console.log('ski areas', rows && rows.length);
  } catch (e) { console.log('OpenSkiMap failed', e.message); }
  if (!rows && existsSync('data/resorts.json')) rows = JSON.parse(readFileSync('data/resorts.json', 'utf8')).items;
  // 2. gravity trails -> bike park flags
  const dh = await overpass('[out:json][timeout:900];(way["mtb:scale:dh"];way["mtb:type"~"^(downhill|freeride|gravity)$"];);out center qt;', { attempts: 1 });
  if (rows && dh) { markBikeParks(rows, dh.elements.filter((e) => e.center).map((e) => [e.center.lat, e.center.lon])); console.log('bike parks', rows.filter((r) => r[7] & 2).length); }
  if (rows) writeFileSync('data/resorts.json', JSON.stringify({ v: 1, built, source: 'OpenSkiMap (© OpenStreetMap contributors, ODbL)', cols: ['name', 'lat', 'lon', 'place', 'runs', 'lifts', 'vertical', 'flags'], items: rows }));
  // 3. MTB networks, queried in 30x60 degree boxes so no single request is too big for Overpass.
  // A box that fails keeps last run's rows, and the file is rewritten after every box, so a slow
  // Overpass day (or a job timeout) never loses what already worked.
  const prev = existsSync('data/networks.json') ? JSON.parse(readFileSync('data/networks.json', 'utf8')).items || [] : [];
  const inBox = (r, s, w) => r[1] >= s && r[1] < s + 30 && r[2] >= w && r[2] < w + 60;
  const byBox = new Map(); let boxes = 0, okBoxes = 0;
  for (let s = -60; s < 75; s += 30) for (let w = -180; w < 180; w += 60) {
    boxes++;
    const j = await overpass(`[out:json][timeout:180];relation["route"="mtb"]["name"](${s},${w},${s + 30},${w + 60});out center tags qt;`, { attempts: 1, ms: 200 * 1000 });
    byBox.set(`${s},${w}`, j ? networkRows(j.elements) : prev.filter((r) => inBox(r, s, w)));
    if (j) okBoxes++;
    console.log('box', s, w, j ? 'ok' : 'kept old', byBox.get(`${s},${w}`).length);
    const items = [...byBox.values()].flat().concat(prev.filter((r) => ![...byBox.keys()].some((k) => { const [bs, bw] = k.split(',').map(Number); return inBox(r, bs, bw); })));
    if (items.length) writeFileSync('data/networks.json', JSON.stringify({ v: 1, built, source: '© OpenStreetMap contributors, ODbL', cols: ['name', 'lat', 'lon'], items }));
    await new Promise((r) => setTimeout(r, 5000));
  }
  console.log('network boxes', okBoxes, '/', boxes);
}
if (import.meta.url === `file://${process.argv[1]}`) await main();
