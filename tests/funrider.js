// A fun map's ground and trails as the game builds them, with a simple rider for the tests: looks ahead down the trail,
// steers there, brakes for corners and keeps under a top speed. No tricks, no hops.
import { makeFrame, tileAt, tilesAround } from '../src/geo.js';
import { Terrain } from '../src/terrain.js';
import { parseArea, planFeatures, FeatureIndex, TreadIndex, TrailIndex, pointAt, dirAt } from '../src/trails.js';
import { newBike, placeBike, step } from '../src/bike.js';
import { funArea, funHeights } from '../src/funmaps.js';

const NONE = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
export function funWorld(map, Z = 14, R = 1) {
  const frame = makeFrame(map.lat, map.lon), w = new Terrain(frame, Z), c = tileAt(frame, Z, 0, 0);
  for (const t of tilesAround(c.tx, c.ty, R)) w.setTile(t.tx, t.ty, funHeights(Z, t.tx, t.ty));
  const area = parseArea(funArea(map).elements, frame);
  w.trails = area.trails; w.lifts = area.lifts; w.list = planFeatures(area.trails); w.features = new FeatureIndex(w.list); w.tread = new TreadIndex(area.trails); w.index = new TrailIndex(area.trails);
  w.surface = (x, z) => { const n = w.index.nearest(x, z, 6), on = n && n.dist < n.trail.width / 2 + 0.5; return on ? { onTrail: true, grip: 1, roll: 0.012, dir: n.dir, dist: n.dist } : { onTrail: false, grip: 0.8, roll: 0.03, dir: null, dist: 99 }; };
  return w;
}
export function ride(w, trail, { top = 13, secs = 700 } = {}) {
  const P = trail.pts, a = P[0], b1 = P[2], b = newBike(0, 0, 0, 0), o = { dx: 0, dz: 0 }, out = { crashes: [], air: [], off: 0, t: 0, done: false, max: 0 };
  placeBike(w, b, a.x, a.z, Math.atan2(-(b1.x - a.x), -(b1.z - a.z)));
  let s = 0; const dt = 1 / 60;
  for (let i = 0; i < secs * 60; i++) {
    let best = Infinity, at = s;
    for (let q = Math.max(0, s - 6); q < s + 14; q += 0.5) { const p = pointAt(P, q), d = Math.hypot(p.x - b.p.x, p.z - b.p.z); if (d < best) { best = d; at = q; } }
    s = at; if (best > 6) out.off += dt; if (s > trail.len - 12) { out.done = true; break; }
    const v = Math.hypot(b.v.x, b.v.z), aim = pointAt(P, Math.min(trail.len, s + 3 + v * 0.45)), want = Math.atan2(-(aim.x - b.p.x), -(aim.z - b.p.z));
    const e = Math.atan2(Math.sin(want - b.yaw), Math.cos(want - b.yaw));
    // the tightest bend in the next few seconds sets the speed
    let lim = top; for (let q = 4; q < 8 + v * 1.6; q += 4) { const d0 = dirAt(P, s + q - 4, { ...o }), d1 = dirAt(P, s + q + 4, { ...o }), k = Math.abs(Math.atan2(d0.dx * d1.dz - d0.dz * d1.dx, d0.dx * d1.dx + d0.dz * d1.dz)) / 8; if (k > 0.01) lim = Math.min(lim, Math.max(4.5, Math.sqrt(5.5 / k + 5.5 * q * 0.7))); }
    const ev = step(w, b, { ...NONE, steer: Math.max(-1, Math.min(1, -e * 2.6)), pedal: v < lim - 1 ? 1 : 0, brake: v > lim ? Math.min(1, (v - lim) * 0.6) : 0 }, dt);
    for (const x of ev) { if (x.type === 'crash') out.crashes.push({ s: Math.round(s), why: x.why || x.reason, v: +v.toFixed(1) }); if (x.type === 'land') out.air.push(x.airtime); }
    out.max = Math.max(out.max, v); out.t += dt; out.s = s;
  }
  return out;
}
