// Backup trail source: OpenStreetMap paths, tracks and lifts read from OpenFreeMap vector tiles
// (OpenMapTiles schema, z14). Used when the public Overpass servers are busy. The output mimics an
// Overpass "out geom" reply, so parseArea / mergeRoutes work on it unchanged.
// What tiles don't carry: ski runs, mtb route relations, mtb:scale:imba. Paths and lifts are enough to ride.

import { decodeTile } from './mvt.js';
import { lonToPx, latToPx, pxToLat, pxToLon, makeFrame, hashStr, closestOnSeg } from './geo.js';
import { fetchTimeout, again, bytesOf } from './loader.js';

export const OFM_TILEJSON = 'https://tiles.openfreemap.org/planet';
export const Z = 14;
const PATHS = new Set(['path', 'cycleway', 'bridleway', 'footway']);
const LAYERS = new Set(['transportation', 'transportation_name']);

// Tiles (z14) whose square touches a circle of radius metres around lat/lon, nearest first.
export function tilesForArea(lat, lon, radius, z = Z) {
  const n = 2 ** z, mpp = (2 * Math.PI * 6378137 * Math.cos(lat * Math.PI / 180)) / (256 * n);
  const cx = lonToPx(lon, z) / 256, cy = latToPx(lat, z) / 256, rt = radius / (mpp * 256);
  const out = [];
  for (let ty = Math.floor(cy - rt); ty <= Math.floor(cy + rt); ty++) {
    for (let tx = Math.floor(cx - rt); tx <= Math.floor(cx + rt); tx++) {
      const nx = Math.max(tx, Math.min(cx, tx + 1)), ny = Math.max(ty, Math.min(cy, ty + 1));
      const d = Math.hypot(nx - cx, ny - cy);
      if (d <= rt) out.push({ z, x: ((tx % n) + n) % n, y: ty, d });
    }
  }
  return out.sort((a, b) => a.d - b.d);
}

// Clip a polyline (tile units) to the box [0, ext]^2, so buffered copies in neighbour tiles don't double up.
export function clipLine(pts, ext) {
  const out = []; let cur = null;
  const inside = (p) => p[0] >= 0 && p[0] <= ext && p[1] >= 0 && p[1] <= ext;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    let t0 = 0, t1 = 1;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const clipEdge = (p, q) => {
      if (p === 0) return q >= 0;
      const r = q / p;
      if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
      return true;
    };
    if (!(clipEdge(-dx, a[0]) && clipEdge(dx, ext - a[0]) && clipEdge(-dy, a[1]) && clipEdge(dy, ext - a[1]))) { cur = null; continue; }
    const p0 = [a[0] + dx * t0, a[1] + dy * t0], p1 = [a[0] + dx * t1, a[1] + dy * t1];
    if (!cur || t0 > 0 || !inside(a)) { cur = [p0]; out.push(cur); }
    cur.push(p1);
    if (t1 < 1) cur = null;
  }
  return out.filter((l) => l.length > 1);
}

// Tags for an Overpass-like way from an OpenMapTiles transportation feature; null to skip it.
export function omtTags(t) {
  const cls = t.class, sub = t.subclass;
  if (cls === 'aerialway') return sub ? { aerialway: sub } : null;
  if (cls === 'track') {
    if (t.mtb_scale == null && t.bicycle == null && /paved|asphalt|concrete/.test(t.surface || '')) return null;
    return clean({ highway: 'track', 'mtb:scale': t.mtb_scale, bicycle: t.bicycle, oneway: t.oneway === 1 ? 'yes' : null });
  }
  if (cls !== 'path' || !PATHS.has(sub)) return null;
  // footways only when somebody marked them for bikes (same rule as the Overpass query)
  if (sub === 'footway' && t.mtb_scale == null && !/^(yes|designated|permissive|customers)$/.test(t.bicycle || '')) return null;
  if (t.indoor === 1 || t.brunnel === 'tunnel') return null;
  return clean({ highway: sub, 'mtb:scale': t.mtb_scale, bicycle: t.bicycle, oneway: t.oneway === 1 ? 'yes' : null, ...(sub === 'cycleway' && { surface: t.surface, foot: t.foot === 'no' ? 'no' : null, access: t.access === 'no' ? 'no' : null }) });   // (what tells a bike park's line from a valley's cycle path: src/trails.js isLine)
}
const clean = (o) => { for (const k of Object.keys(o)) if (o[k] == null || o[k] === '') delete o[k]; else o[k] = String(o[k]); return o; };

// Decoded tiles -> { elements } in Overpass "out geom" form.
// tiles: [{ z, x, y, layers }] where layers = decodeTile(...) output.
export function elementsFromTiles(tiles, lat0, lon0) {
  const frame = makeFrame(lat0, lon0);
  const ways = [], names = [], spans = [];
  for (const { z, x, y, layers } of tiles) {
    const toGeo = (ext) => (p) => ({ lat: pxToLat((y + p[1] / ext) * 256, z), lon: pxToLon((x + p[0] / ext) * 256, z) });
    const tr = layers.transportation;
    if (tr) {
      const g = toGeo(tr.extent);
      for (const f of tr.features) {
        if (f.type !== 2) continue;
        const tags = omtTags(f.tags);
        if (!tags) continue;
        for (const line of f.geom) for (const piece of clipLine(line, tr.extent)) { ways.push({ tags, geometry: piece.map(g) }); if (f.tags.brunnel === 'bridge' && !tags.aerialway) spans.push({ tags: { highway: tags.highway, bridge: 'yes' }, geometry: piece.map(g) }); }
      }
    }
    const tn = layers.transportation_name;
    if (tn) {
      const g = toGeo(tn.extent);
      for (const f of tn.features) {
        if (f.type !== 2 || !f.tags.name) continue;
        for (const line of f.geom) names.push({ name: f.tags.name, cls: f.tags.class, pts: line.map(g).map((q) => frame.toLocal(q.lat, q.lon)) });
      }
    }
  }
  attachNames(ways, names, frame);
  const joined = joinPieces(ways, frame);
  return {
    source: 'openfreemap',
    // (a way keeps its one piece over its bridges, or a trail would be three trails; where those are is told beside it)
    elements: [...joined.map((w) => {
      const a = w.geometry[0], b = w.geometry[w.geometry.length - 1];
      const id = 9e12 + hashStr(`${a.lat.toFixed(6)},${a.lon.toFixed(6)}|${b.lat.toFixed(6)},${b.lon.toFixed(6)}|${w.tags.name || ''}`);
      return { type: 'way', id, tags: w.tags, geometry: w.geometry.map((q) => ({ lat: +q.lat.toFixed(6), lon: +q.lon.toFixed(6) })) };
    }), ...joinPieces(spans, frame).map((w, i) => ({ type: 'span', id: i + 1, tags: w.tags, geometry: w.geometry.map((q) => ({ lat: +q.lat.toFixed(6), lon: +q.lon.toFixed(6) })) }))],
  };
}

// Names live in a separate layer: give a way the name of the name-line that runs along it.
function attachNames(ways, names, frame) {
  if (!names.length) return;
  const CELL = 60, grid = new Map();
  const key = (cx, cz) => cx * 100003 + cz;
  names.forEach((n, ni) => {
    for (let i = 0; i + 1 < n.pts.length; i++) {
      const a = n.pts[i], b = n.pts[i + 1];
      const x0 = Math.floor(Math.min(a.x, b.x) / CELL), x1 = Math.floor(Math.max(a.x, b.x) / CELL);
      const z0 = Math.floor(Math.min(a.z, b.z) / CELL), z1 = Math.floor(Math.max(a.z, b.z) / CELL);
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
        const k = key(cx, cz);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push([ni, i]);
      }
    }
  });
  const nearestName = (p, cls) => {
    const cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL);
    let best = null, bd = 9;   // within 3 m
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      for (const [ni, i] of grid.get(key(cx + dx, cz + dz)) || []) {
        const n = names[ni];
        if (cls && n.cls && n.cls !== cls) continue;
        const c = closestOnSeg(p.x, p.z, n.pts[i].x, n.pts[i].z, n.pts[i + 1].x, n.pts[i + 1].z);
        if (c.d2 < bd) { bd = c.d2; best = n.name; }
      }
    }
    return best;
  };
  for (const w of ways) {
    const pts = w.geometry.map((q) => frame.toLocal(q.lat, q.lon));
    const cls = w.tags.aerialway ? 'aerialway' : w.tags.highway === 'track' ? 'track' : 'path';
    // sample the middle of each segment; most samples must agree
    const votes = new Map(); let n = 0;
    for (let i = 0; i + 1 < pts.length && n < 8; i += Math.max(1, Math.floor(pts.length / 8))) {
      const m = { x: (pts[i].x + pts[i + 1].x) / 2, z: (pts[i].z + pts[i + 1].z) / 2 };
      const nm = nearestName(m, cls); n++;
      if (nm) votes.set(nm, (votes.get(nm) || 0) + 1);
    }
    let top = null, tv = 0;
    for (const [nm, v] of votes) if (v > tv) { top = nm; tv = v; }
    if (top && tv * 2 >= n) w.tags = { ...w.tags, name: top };
  }
}

// Pieces cut at tile edges: join pieces with the same tags whose ends meet (within 1 m).
function joinPieces(ways, frame) {
  const groups = new Map();
  for (const w of ways) {
    const k = JSON.stringify(w.tags);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(w);
  }
  const out = [];
  const close = (a, b) => { const p = frame.toLocal(a.lat, a.lon), q = frame.toLocal(b.lat, b.lon); return Math.hypot(p.x - q.x, p.z - q.z) < 1; };
  for (const list of groups.values()) {
    const left = list.slice();
    while (left.length) {
      const w = left.shift();
      let g = w.geometry.slice(), grew = true;
      while (grew) {
        grew = false;
        for (let i = 0; i < left.length; i++) {
          const o = left[i].geometry, S = g[0], E = g[g.length - 1];
          if (close(E, o[0])) g = g.concat(o.slice(1));
          else if (close(S, o[o.length - 1])) g = o.slice(0, -1).concat(g);
          else continue;
          left.splice(i, 1); grew = true; break;
        }
      }
      if (g.length > 1) out.push({ tags: w.tags, geometry: g });
    }
  }
  return out;
}

let tplP = null;
export async function tileTemplate() {
  if (!tplP) {
    tplP = again(() => fetchTimeout(OFM_TILEJSON, {}, 10000).then((r) => { if (!r.ok) throw new Error('tilejson ' + r.status); return r.json(); }), [300, 900], { most: 9000 })
      .then((j) => { const t = j.tiles && j.tiles[0]; if (!t) throw new Error('no tiles'); return t; })
      .catch((e) => { tplP = null; throw e; });
  }
  return tplP;
}

// Fetch and decode the tiles around a point; resolves to an Overpass-like { elements }.
export async function loadAreaFromTiles(lat, lon, radius, { signal, concurrency = 6, ms = 15000, onProgress } = {}) {
  const tpl = await tileTemplate();
  const list = tilesForArea(lat, lon, radius);
  const tiles = []; let i = 0, done = 0, failed = 0;
  const worker = async () => {
    while (i < list.length) {
      const t = list[i++];
      if (signal?.aborted) return;
      try {
        const buf = await again(() => bytesOf(tpl.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y), { signal }, ms), [300, 900], { most: 9000, signal });
        if (buf) tiles.push({ ...t, layers: decodeTile(new Uint8Array(buf), LAYERS) });
      } catch { failed++; }
      done++; onProgress?.(done / list.length);
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  if (!tiles.length || failed > list.length / 3) throw new Error(`vector tiles failed (${failed}/${list.length})`);
  return elementsFromTiles(tiles, lat, lon);
}
