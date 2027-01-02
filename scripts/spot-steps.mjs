// Is the land of a featured spot fit to ride? The world's height map has places where two surveys meet in a step tens of metres high (Åre: 465 of
// them on its trails, so it is not in src/spots.js). Counts where a trail of a baked spot climbs or falls more than STEP m in EVERY m. Ask before a
// new spot goes in:   node scripts/spot-steps.mjs [id ...]    Node 20+, no dependencies.
import { readFileSync, readdirSync } from 'node:fs';
import { parseArea, pointAt } from '../src/trails.js';
import { makeFrame, tileAt, unpackPark } from '../src/geo.js';
import { Terrain } from '../src/terrain.js';
import { loadHeights } from '../src/heights.js';
import { getTile } from './spot-drops.mjs';

export const STEPS = { EVERY: 6, STEP: 7, MOST: 0.5 };   // m, m; so many a km and the land is broken
// { km, steps, worst: m in EVERY m } of trails (src/trails.js) on a ground(x, z) that answers null where it has none
export function stepsOf(trails, ground) {
  let km = 0, steps = 0, worst = 0;
  for (const t of trails) for (let s = 0; s + STEPS.EVERY <= t.len; s += STEPS.EVERY) { const a = pointAt(t.pts, s), b = pointAt(t.pts, s + STEPS.EVERY), p = ground(a.x, a.z), q = ground(b.x, b.z); if (p === null || q === null) continue; const d = Math.abs(p - q); km += STEPS.EVERY / 1000; if (d > STEPS.STEP) steps++; worst = Math.max(worst, d); }
  return { km, steps, worst, broken: steps > STEPS.MOST * Math.max(km, 1) };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = new URL('../data/trails/', import.meta.url), only = process.argv.slice(2), Z = 14;
  for (const file of readdirSync(dir).sort()) {
    const id = file.replace('.json', ''); if (only.length && !only.includes(id)) continue;
    const j = unpackPark(JSON.parse(readFileSync(new URL(file, dir), 'utf8'))), frame = makeFrame(j.lat, j.lon), trails = parseArea(j.elements, frame).trails.filter((t) => t.kind === 'mtb'), T = new Terrain(frame, Z), want = new Map();
    for (const t of trails) for (const p of t.pts) { const q = tileAt(frame, Z, p.x, p.z); want.set(`${q.tx}/${q.ty}`, q); } const list = [...want.values()];
    await Promise.all(Array.from({ length: 6 }, async () => { for (let t; (t = list.pop());) T.setTile(t.tx, t.ty, (await loadHeights(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${t.tx}/${t.ty}.png`, getTile)).heights); }));
    const r = stepsOf(trails, (x, z) => (T.has(x, z) ? T.ground(x, z) : null)); console.log(id.padEnd(13), `${r.km.toFixed(0)} km, ${r.steps} steps, the worst ${r.worst.toFixed(1)} m${r.broken ? '   BROKEN' : ''}`);
  }
}
