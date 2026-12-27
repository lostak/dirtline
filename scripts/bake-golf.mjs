// The golf courses round the featured parks, hole by hole as they are on the map (OpenStreetMap, ODbL): fairways, greens, tees, bunkers and
// flags, for src/golf.js. Courses hardly ever change, so this is run by hand: node scripts/bake-golf.mjs [id ...]
// data/golf/<id>.json: { v, attribution, parts: [[kind, ring, ring ...] ...], pins } (rings and pins as packLine texts, src/geo.js; a point in
// an odd number of a part's rings is on it).
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { makeFrame, packLine } from '../src/geo.js';

const KINDS = ['fairway', 'tee', 'green', 'bunker'], FINE = [0.8, 0.3, 0.3, 0.35], LEAST = [80, 6, 60, 6], MOST = 3000, REACH = 5000, cache = process.env.GOLF_FROM;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function ask(j) {
  if (cache) return JSON.parse(readFileSync(`${cache}/${j.id}.json`, 'utf8')).elements;
  const q = `[out:json][timeout:60];nwr(around:${REACH},${j.lat},${j.lon})[golf];out geom qt;`;
  for (let k = 0; ; k++) try { const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'map-bake/1.0' }, body: 'data=' + encodeURIComponent(q) }); if (!r.ok) throw new Error(`${r.status}`); return (await r.json()).elements; } catch (e) { if (k > 4) throw e; await sleep(8000); }
}
// a ring with the points left out that lie within tol m of the line between their neighbours
export function thin(P, tol) {
  const far = (a, b) => { let d = 0, at = -1; for (let i = a + 1; i < b; i++) { const [x0, z0] = P[a], dx = P[b][0] - x0, dz = P[b][1] - z0, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((P[i][0] - x0) * dx + (P[i][1] - z0) * dz) / l)) : 0, e = Math.hypot(P[i][0] - x0 - dx * t, P[i][1] - z0 - dz * t); if (e > d) { d = e; at = i; } } return d > tol ? at : -1; };
  const keep = new Set([0, P.length - 1]), todo = [[0, P.length - 1]]; if (P.length > 4) { let m = 0, d = 0; P.forEach((p, i) => { const e = Math.hypot(p[0] - P[0][0], p[1] - P[0][1]); if (e > d) { d = e; m = i; } }); keep.add(m); todo.splice(0, 1, [0, m], [m, P.length - 1]); }
  while (todo.length) { const [a, b] = todo.pop(), i = far(a, b); if (i > 0) { keep.add(i); todo.push([a, i], [i, b]); } } return [...keep].sort((a, b) => a - b);
}
const area = (P) => { let a = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) a += P[j][0] * P[i][1] - P[i][0] * P[j][1]; return Math.abs(a / 2); };
// a relation's ways, joined to rings
function joined(ways) {
  const out = [], left = ways.map((w) => w.slice()), same = (a, b) => a.lat === b.lat && a.lon === b.lon;
  while (left.length) { const r = left.pop(); for (let on = true; on && !same(r[0], r.at(-1));) { on = false; for (let i = 0; i < left.length; i++) { const w = left[i]; if (same(w[0], r.at(-1))) r.push(...w.slice(1)); else if (same(w.at(-1), r.at(-1))) r.push(...w.reverse().slice(1)); else continue; left.splice(i, 1); on = true; break; } } if (r.length > 3 && same(r[0], r.at(-1))) out.push(r); }
  return out;
}
export function packCourse(j, els) {
  const F = makeFrame(j.lat, j.lon), parts = [], pins = [], holes = [];
  for (const e of els) {
    const k = KINDS.indexOf(e.tags.golf); if (e.tags.golf === 'pin' && e.type === 'node') { pins.push({ lat: e.lat, lon: e.lon }); continue; } if (e.tags.golf === 'hole' && e.geometry) { holes.push(e.geometry.at(-1)); continue; } if (k < 0) continue;
    const rings = (e.type === 'relation' ? joined(e.members.filter((m) => m.geometry).map((m) => m.geometry)) : e.geometry ? [e.geometry] : []).filter((r) => r.length > 3 && r[0].lat === r.at(-1).lat && r[0].lon === r.at(-1).lon);
    const size = Math.max(0, ...rings.map((r) => area(r.map((p) => { const q = F.toLocal(p.lat, p.lon); return [q.x, q.z]; })))), kind = k === 2 && size > MOST ? 0 : k;   // (a whole hole mapped as its green: mown, but no putting green)
    const lines = rings.map((r) => { const P = r.map((p) => { const q = F.toLocal(p.lat, p.lon); return [q.x, q.z]; }); return area(P) < LEAST[k] ? null : packLine(thin(P, FINE[k]).slice(0, -1).map((i) => r[i])); }).filter(Boolean);
    if (lines.length) parts.push([kind, ...lines]);
  }
  parts.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1)); for (const h of holes) if (!pins.some((p) => Math.hypot(p.lat - h.lat, (p.lon - h.lon) * Math.cos(h.lat * Math.PI / 180)) * 111320 < 25)) pins.push(h);   // (where nobody mapped the flag, the hole's line ends at it)
  pins.sort((a, b) => a.lat - b.lat || a.lon - b.lon); return { v: 1, attribution: '© OpenStreetMap contributors, ODbL', parts, pins: packLine(pins) };
}
if (process.argv[1] && process.argv[1].endsWith('bake-golf.mjs')) {
  const dir = new URL('../data/', import.meta.url), only = process.argv.slice(2); mkdirSync(new URL('golf/', dir), { recursive: true });
  for (const f of readdirSync(new URL('trails/', dir))) {
    const id = f.replace('.json', ''); if (!f.endsWith('.json') || only.length && !only.includes(id)) continue; const { lat, lon } = JSON.parse(readFileSync(new URL('trails/' + f, dir), 'utf8'));
    if (cache && !existsSync(`${cache}/${id}.json`)) { console.log(id, 'not there'); continue; }
    const c = packCourse({ id, lat, lon }, await ask({ id, lat, lon })), n = KINDS.map((_, k) => c.parts.filter((p) => p[0] === k).length); if (n[0] + n[2] < 3) continue;
    const text = JSON.stringify(c); writeFileSync(new URL(`golf/${id}.json`, dir), text); console.log(id, `${(text.length / 1024).toFixed(0)} KB`, n.join(' '), 'flags', c.pins.length);
    if (!cache) await sleep(1500);
  }
  // (which parks have one: COURSES in src/golf-at.js, held against the files by tests/golf.accuracy.test.js)
}
