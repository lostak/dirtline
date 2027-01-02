// The hay meadows beside the featured parks' trails, as OpenStreetMap has them (landuse=meadow, ODbL, through OpenFreeMap's tiles), for
// src/hay.js. They hardly ever change, so this is run by hand: node scripts/bake-hay.mjs [id ...]
// data/hay/<id>.json: { v, attribution, fields: [[ring, ring ...] ...] } (packLine texts, src/geo.js; a point in an odd number of a field's
// rings is on it). HAY_FROM: a folder with the tiles, <x>_<y>, to work from.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { decodeTile } from '../src/mvt.js';
import { makeFrame, packLine, unpackPark, latToPx, lonToPx, pxToLat, pxToLon } from '../src/geo.js';
import { thin } from './bake-golf.mjs';

const Z = 14, REACH = 2, FINE = 1.2, LEAST = 3000, MOST = 45000, NEAR = 140, WILD = new Set(['mammoth', 'northstar', 'keystone', 'queenstown', 'downieville']), from = process.env.HAY_FROM;
const area = (P) => { let a = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) a += P[j][0] * P[i][1] - P[i][0] * P[j][1]; return Math.abs(a / 2); };
// a ring cut off at its tile's edge: what is past it, the next tile has
export function clip(P, E) {
  for (const [k, at, s] of [[0, 0, 1], [0, E, -1], [1, 0, 1], [1, E, -1]]) { const out = []; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[j], b = P[i], A = (a[k] - at) * s >= 0, B = (b[k] - at) * s >= 0; if (A !== B) { const t = (at - a[k]) / (b[k] - a[k]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } if (B) out.push(b); } P = out; if (P.length < 3) return []; } return P;
}
export const isIn = (rings, x, z) => { let on = false; for (const P of rings) for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, az] = P[j], [cx, cz] = P[i]; if ((az > z) !== (cz > z) && x < (cx - ax) * (z - az) / (cz - az) + ax) on = !on; } return on; };
const far = (rings, x, z) => { let d = Infinity; for (const P of rings) for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, az] = P[j], dx = P[i][0] - ax, dz = P[i][1] - az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0; d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return d; };
// tiles: [{ x, y, layers }]; trails: [{ x, z }] in the park's metres
export function packHay({ lat, lon }, tiles, trails, { of = 'meadow', least = LEAST, near = NEAR } = {}) {
  const F = makeFrame(lat, lon), fields = [];
  for (const { x, y, layers } of tiles) for (const f of (layers.landcover || { features: [] }).features) {
    if (f.type !== 3 || f.tags.subclass !== of) continue; const E = layers.landcover.extent, turn = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a; };
    // (WILD: up there a meadow is no hayfield)
    // (a feature can hold several meadows, each with its holes behind it)
    const some = []; for (const g of f.geom) { const c = clip(g, E); if (c.length < 3) continue; if (turn(g) > 0 || !some.length) some.push([c]); else some.at(-1).push(c); }
    for (const R of some) {
      const geo = R.map((r) => r.map((p) => ({ lat: pxToLat((y + p[1] / E) * 256, Z), lon: pxToLon((x + p[0] / E) * 256, Z) }))), loc = geo.map((r) => r.map((p) => { const q = F.toLocal(p.lat, p.lon); return [q.x, q.z]; })); if (area(loc[0]) < least) continue;
      const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const [X, Q] of loc[0]) { b[0] = Math.min(b[0], X); b[1] = Math.min(b[1], Q); b[2] = Math.max(b[2], X); b[3] = Math.max(b[3], Q); }
      if (!trails.some((p) => p.x > b[0] - near && p.x < b[2] + near && p.z > b[1] - near && p.z < b[3] + near && (isIn(loc, p.x, p.z) || far(loc, p.x, p.z) < near))) continue;
      fields.push(loc.map((P, i) => (area(P) < 60 ? null : packLine(thin(P.concat([P[0]]), FINE).slice(0, -1).map((k) => geo[i][k])))).filter(Boolean));
    }
  }
  fields.sort((a, b) => (a[0] < b[0] ? -1 : 1)); return { v: 1, attribution: '© OpenStreetMap contributors, ODbL', fields };
}
if (process.argv[1] && process.argv[1].endsWith('bake-hay.mjs')) {
  const dir = new URL('../data/', import.meta.url), only = process.argv.slice(2), url = from ? '' : (await (await fetch('https://tiles.openfreemap.org/planet')).json()).tiles[0]; mkdirSync(new URL('hay/', dir), { recursive: true });
  for (const file of readdirSync(new URL('trails/', dir))) {
    const id = file.replace('.json', ''); if (!file.endsWith('.json') || only.length && !only.includes(id) || WILD.has(id)) continue; const j = JSON.parse(readFileSync(new URL('trails/' + file, dir), 'utf8')), X = Math.floor(lonToPx(j.lon, Z) / 256), Y = Math.floor(latToPx(j.lat, Z) / 256), tiles = [];
    for (let a = -REACH; a <= REACH; a++) for (let b = -REACH; b <= REACH; b++) { const x = X + a, y = Y + b, at = `${from}/${x}_${y}`, raw = from ? existsSync(at) && readFileSync(at) : Buffer.from(await (await fetch(url.replace('{z}', Z).replace('{x}', x).replace('{y}', y))).arrayBuffer()); if (raw && raw.length) tiles.push({ x, y, layers: decodeTile(new Uint8Array(raw), new Set(['landcover'])) }); }
    const F = makeFrame(j.lat, j.lon), trails = unpackPark(j).elements.flatMap((e) => (e.geometry || []).filter((_, i) => i % 2 === 0).map((p) => F.toLocal(p.lat, p.lon))), full = packHay(j, tiles, trails); if (full.fields.length < 3) continue;
    let h = full; for (const near of [90, 60, 30, 10]) { if (JSON.stringify(h).length < MOST) break; h = packHay(j, tiles, trails, { near }); }   // (a valley full of them: those nearest the trails)
    const text = JSON.stringify(h); writeFileSync(new URL(`hay/${id}.json`, dir), text); console.log(id, `${(text.length / 1024).toFixed(1)} KB`, h.fields.length, 'meadows');
  }
  // (which parks have some: HAY_AT in src/hay-at.js, held against the files by tests/hay.accuracy.test.js)
}
