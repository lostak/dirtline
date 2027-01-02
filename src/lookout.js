// The best views of a mountain: where a trail runs by a place the land falls away from and the far ranges stand up behind, worked out from the heights alone,
// so that they are the same for everybody. A bench goes there (src/wayside.js), no tree grows in the way, and who stops there has found it. Views is the book of
// what you found. Pure (tests/lookout.accuracy.test.js); src/world.js looks for them once the far land is in, src/main.js offers the seat.
import { pointAt } from './trails.js';

export const VIEWS = {
  EVERY: 70, FROM: 60, MOST: 900,                  // m of trail between two places tried; m from a trail's ends; places tried at most
  OFF: 4.5,                                        // m from the trail's middle to the bench
  WAYS: 24, ARC: 5,                                // directions looked in, and how many side by side make a view (75 degrees)
  AT: [30, 60, 110, 200, 360, 650, 1100, 1900, 3200, 5200, 8000],   // m out the land is looked at
  EYE: 1.7, SHUT: 0.04,                            // m; land this steeply up within the first three is a wall
  APART: 450, N: 6, LEAST: 2.3, FEW: [3, 1.4],                    // m between two; how many on a mountain; a good view; where there are fewer than so many good ones, this will do
  CUT: [150, 0.38], TALL: 32, DOWN: 0.08,          // m and radians (half) before the bench where no tree grows that stands this high into the view; m; the slope one looks down at over their tops
  NEAR: 9, SLOW: 1.2, SAME: 14, KEEP: 600, TRAIL: 45, KEY: 'dirtline:views',   // m to the bench and m/s to have found it; m: the same one; how many are remembered; a bench of the map's this near to a trail counts too
  LONG: 16, FADE: 1.4,                             // s the look round takes, and eases in and out
};
const TURN = Math.PI * 2, c01 = (v) => Math.max(0, Math.min(1, v));

// How good the view is from x, z: { score, dx, dz } (the way one looks), or null where the land isn't known or it is all shut in. height(x, z) -> m or null
export function viewFrom(x, z, height) {
  const h0 = height(x, z); if (h0 == null) return null; const eye = h0 + VIEWS.EYE, S = [];
  for (let i = 0; i < VIEWS.WAYS; i++) {
    const a = i / VIEWS.WAYS * TURN, sx = Math.sin(a), cz = Math.cos(a); let top = -Infinity, far = 0, low = 0, sky = 0, shut = false;
    for (const [k, d] of VIEWS.AT.entries()) { const h = height(x + sx * d, z + cz * d); if (h == null) break; const t = (h - eye) / d; if (k < 3 && t > VIEWS.SHUT) { shut = true; break; } if (t > top) { top = t; far = d; low = Math.max(low, eye - h); if (d >= 1900) sky = Math.max(sky, t); } }
    S.push(shut ? 0 : Math.log2(1 + far / 400) * 0.3 + 1.3 * c01(low / 350) + 1.4 * c01(sky * 7));
  }
  let best = null; for (let i = 0; i < VIEWS.WAYS; i++) { let s = 0, least = Infinity; for (let k = 0; k < VIEWS.ARC; k++) { const v = S[(i + k) % VIEWS.WAYS]; s += v; least = Math.min(least, v); } s = s / VIEWS.ARC * 0.8 + least * 0.2; if (!best || s > best.score) { const a = (i + (VIEWS.ARC - 1) / 2) / VIEWS.WAYS * TURN; best = { score: s, dx: Math.sin(a), dz: Math.cos(a) }; } }
  return best && best.score > 0 ? best : null;
}
const hash = (x, z) => (Math.imul(Math.round(x), 73856093) ^ Math.imul(Math.round(z), 19349663)) >>> 0;
// The places for a mountain, best first: [{ x, z, dx, dz, score, id }]. A generator: it yields between places so that no frame waits for it. taken: [{ x, z }] benches that
// are there already; ok(place): may one stand there, with no house before it?
export function* lookouts(routes, height, { taken = [], n = VIEWS.N, ok = () => true } = {}) {
  const list = routes.filter((r) => r.kind === 'mtb' && r.len > VIEWS.FROM * 3), all = list.reduce((a, r) => a + Math.floor((r.len - VIEWS.FROM * 2) / VIEWS.EVERY) + 1, 0), step = VIEWS.EVERY * Math.max(1, all / VIEWS.MOST), got = [];
  for (const r of list) for (let s = VIEWS.FROM; s < r.len - VIEWS.FROM; s += step) {
    const p = pointAt(r.pts, s), v = viewFrom(p.x, p.z, height); yield; if (!v || v.score < VIEWS.FEW[1]) continue;
    // on the side one looks to, clear of the trail; along it when one looks down it
    const k = p.dx * v.dz - p.dz * v.dx > 0 ? 1 : -1, off = (r.width || 1.2) / 2 + VIEWS.OFF, x = p.x - p.dz * k * off, z = p.z + p.dx * k * off; got.push({ x, z, dx: v.dx, dz: v.dz, score: v.score, id: hash(x, z) });
  }
  got.sort((a, b) => b.score - a.score || a.id - b.id); const out = []; for (const o of got) { if (out.length >= n || o.score < VIEWS.LEAST && out.length + taken.length >= VIEWS.FEW[0]) break; if ([...out, ...taken].every((q) => Math.hypot(q.x - o.x, q.z - o.z) >= VIEWS.APART) && ok(o)) out.push(o); yield; } return out;
}
// Does a tree on ground at height y at x, z stand in the view from one of them? cuts: [{ x, z, dx, dz, eye: m above the sea }]. Right before the bench nothing does
export function shutsView(cuts, x, z, y) {
  for (const c of cuts) { const X = x - c.x, Z = z - c.z, d = Math.hypot(X, Z); if (d < VIEWS.CUT[0] && (d < 4 || X * c.dx + Z * c.dz > d * Math.cos(VIEWS.CUT[1]) && (d < 14 || y + VIEWS.TALL > c.eye - d * VIEWS.DOWN))) return true; } return false;
}
// the points before a bench where a wall would shut the view
export const before = (o) => [6, 14, 26, 44].flatMap((d) => [-0.3, 0, 0.3].map((a) => { const c = Math.cos(a), s = Math.sin(a); return [o.x + (o.dx * c + o.dz * s) * d, o.z + (o.dz * c - o.dx * s) * d]; }));

// Which ones you have found, by where they are, on every mountain
export class Views {
  constructor(store = null) { this.store = store; this.rows = []; this.take(this.read(), false); }
  read() { try { return JSON.parse((this.store && this.store.getItem(VIEWS.KEY)) || '[]'); } catch { return []; } }
  has(lat, lon) { const k = Math.cos(lat * Math.PI / 180); return this.rows.some((r) => Math.hypot(r[0] - lat, (r[1] - lon) * k) * 111195 < VIEWS.SAME); }
  find(lat, lon) { if (this.has(lat, lon)) return false; this.rows.push([+lat.toFixed(6), +lon.toFixed(6)]); if (this.rows.length > VIEWS.KEEP) this.rows.shift(); this.save(); return true; }
  save() { try { if (this.store) this.store.setItem(VIEWS.KEY, JSON.stringify(this.rows)); } catch { /* full, or not allowed */ } }
  // for your account, and what comes back from it. How many were new here
  out() { return this.rows; }
  take(list, save = true) { let n = 0; for (const r of Array.isArray(list) ? list.slice(-VIEWS.KEEP) : []) if (Array.isArray(r) && Number.isFinite(r[0]) && Number.isFinite(r[1]) && Math.abs(r[0]) <= 85 && Math.abs(r[1]) <= 180 && !this.has(r[0], r[1])) { this.rows.push([r[0], r[1]]); n++; } if (n && save) this.save(); return n; }
}

// The look round, t s in: from behind the bench, over it and its board, and then slowly along the view. o: { x, y, z (the bench, on the ground), dx, dz };
// -> { eye, look } and how far it has taken over from the riding camera (0 .. 1)
export function panAt(o, t) {
  const ease = (v) => v * v * (3 - 2 * v), k = c01(t / VIEWS.LONG), on = ease(c01(k / 0.4)), a = 0.5 - Math.cos(c01((k - 0.12) / 0.88) * Math.PI) / 2, yaw = Math.atan2(o.dx, o.dz) + (a - 0.5) * 0.95, ahead = -3.4 + 6.4 * on, up = 1.75 + 1.05 * on;
  return { eye: { x: o.x + o.dx * ahead, y: o.y + up, z: o.z + o.dz * ahead }, look: { x: o.x + o.dx * ahead + Math.sin(yaw) * 100, y: o.y + up - 2, z: o.z + o.dz * ahead + Math.cos(yaw) * 100 }, k: ease(c01(t / VIEWS.FADE)) * ease(c01((VIEWS.LONG - t) / VIEWS.FADE)) };
}
