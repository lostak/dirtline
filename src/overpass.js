// Bridges over other trails: where the map has a bike trail on a bridge across another one, both can be ridden, one over the other. The deck climbs
// on a ramp along its own trail until there is room under it, and comes down again behind. Which decks those are is worked out from the trails alone.
// Who is under one and who is on it: src/bridges.js asks for the height of the rider it is for (level). Pure.
import { polyLen } from './trails.js';
import { deckAlong, lay, sharpest } from './ladders.js';

export const OVER = {
  HIGH: 2.4,               // m from the trail below to the boards: a rider passes under them
  RAMP: [14, 11, 8],       // m of ramp at either end, the longest that fits
  TOP: 1.1,                // m of it level beside the trail below
  SELF: 2, THROUGH: 4,     // m a crossing lies from the ends of the bridge; and the trail below goes on for on both sides of it
  MOST: 4, LONG: 160,      // no more trails under one than that; the longest bridge
  BEND: 4.5, LEAST: 2.6, JOIN: 1.2,    // m: the tightest bend it takes, and where it has to; a trail's end this near to another's is where they meet
  PAST: 1.4,               // m: the deck goes on so far past both ends of the bridge at least
  UNDER: 1.1,              // m: who is so much lower than the boards is under them
  ROOM: 0.55,              // m beside the trail below that stay free of posts
};
const KINDS = new Set(['mtb', 'path', 'track']), up = (t) => { const g = t.tags || {}; return !!(g.bridge && g.bridge !== 'no'); }, layer = (t) => +(t.tags && t.tags.layer) || 0;
const boxes = new WeakMap(), boxOf = (P) => { let b = boxes.get(P); if (!b) { b = [Infinity, -Infinity, Infinity, -Infinity]; for (const p of P) { b[0] = Math.min(b[0], p.x); b[1] = Math.max(b[1], p.x); b[2] = Math.min(b[2], p.z); b[3] = Math.max(b[3], p.z); } boxes.set(P, b); } return b; };
// the trails that run through under way t, which is a bridge: [{ s (m along t), x, z, dx, dz (the way of the trail below), sin, half, id }]
export function crossings(t, trails) {
  const P = t.pts, out = [], [x0, x1, z0, z1] = boxOf(P);
  const len = polyLen(P); for (const o of trails) {
    if (o === t || !KINDS.has(o.kind) || up(o) || layer(o) > layer(t) || !o.pts || o.pts.length < 2) continue; const q0 = boxOf(o.pts); if (q0[1] < x0 || q0[0] > x1 || q0[3] < z0 || q0[2] > z1) continue; let gone = 0;
    for (let i = 1; i < o.pts.length; i++) {
      const a = o.pts[i - 1], b = o.pts[i], rx = b.x - a.x, rz = b.z - a.z, rl = Math.hypot(rx, rz); gone += rl; if (Math.max(a.x, b.x) < x0 || Math.min(a.x, b.x) > x1 || Math.max(a.z, b.z) < z0 || Math.min(a.z, b.z) > z1) continue;
      for (let j = 1, S = 0; j < P.length; j++) {
        const p = P[j - 1], q = P[j], sx = q.x - p.x, sz = q.z - p.z, sl = Math.hypot(sx, sz), den = rx * sz - rz * sx; S += sl; if (Math.abs(den) < 1e-9) continue;
        const u = ((p.x - a.x) * sz - (p.z - a.z) * sx) / den, v = ((p.x - a.x) * rz - (p.z - a.z) * rx) / den; if (u < 0 || u > 1 || v < 0 || v > 1) continue;
        const s = S - sl + v * sl, e = gone - rl + u * rl; if (s < OVER.SELF || s > len - OVER.SELF || e < OVER.THROUGH || e > o.len - OVER.THROUGH || out.some((c) => c.id === o.id && Math.abs(c.s - s) < 1)) continue;
        out.push({ s, x: a.x + rx * u, z: a.z + rz * u, dx: rx / rl, dz: rz / rl, sin: Math.abs(den) / (rl * sl), half: (o.width || 1.3) / 2, id: o.id });
      }
    }
  }
  return out.sort((a, b) => a.s - b.s);
}
// where the trail goes on from an end of way t, as far as m: [points, the nearest first]; on: false when nothing joins it there
export function onward(t, trails, end, m, seen = new Set([t.id])) {
  const P = end ? t.pts : [...t.pts].reverse(), e = P[P.length - 1], f = P[P.length - 2], l = Math.hypot(e.x - f.x, e.z - f.z) || 1, d = { x: (e.x - f.x) / l, z: (e.z - f.z) / l }; let best = null;
  for (const o of trails) {
    if (seen.has(o.id) || !KINDS.has(o.kind) || !o.pts || o.pts.length < 2) continue; const q0 = boxOf(o.pts), J = OVER.JOIN; if (q0[1] < e.x - J || q0[0] > e.x + J || q0[3] < e.z - J || q0[2] > e.z + J) continue;
    for (let i = 0; i < o.pts.length; i++) if (Math.hypot(o.pts[i].x - e.x, o.pts[i].z - e.z) < OVER.JOIN) for (const w of [1, -1]) {
      const q = o.pts[i + w]; if (!q) continue; const k = Math.hypot(q.x - e.x, q.z - e.z) || 1, c = ((q.x - e.x) * d.x + (q.z - e.z) * d.z) / k + (o.name && o.name === t.name ? 0.3 : 0) + (o.kind === t.kind ? 0.1 : 0); if (c > 0.6 && (!best || c > best.c)) best = { c, o, i, w };
    }
  }
  const out = [], put = (q) => { const a = out.length ? out[out.length - 1] : e; if (Math.hypot(q.x - a.x, q.z - a.z) > 0.05) out.push({ x: q.x, z: q.z }); }; let left = m; seen.add(t.id);
  if (!best) { put({ x: e.x + d.x * m, z: e.z + d.z * m }); return out; }
  seen.add(best.o.id); let a = e; for (let i = best.i + best.w; best.o.pts[i] && left > 0; i += best.w) { const q = best.o.pts[i]; put(q); left -= Math.hypot(q.x - a.x, q.z - a.z); a = q; }
  return left > 0.1 ? [...out, ...onward({ ...best.o, pts: [...(out.length > 1 ? [out[out.length - 2]] : [e]), a] }, trails, 1, left, seen)] : out;
}
// The deck that carries bridge t over what runs under it. undefined: nothing does; null: there is no room for its ramps, and no bridge then: they meet
// on the level. hw: half its width
export function overDeck(t, trails, hw) {
  const len = polyLen(t.pts); if (len > OVER.LONG) return undefined; const C = crossings(t, trails); if (!C.length || new Set(C.map((c) => c.id)).size > OVER.MOST) return undefined;
  const from = onward(t, trails, 0, 30).reverse(), to = onward(t, trails, 1, 30), pts = [...from, ...t.pts, ...to], s0 = polyLen([...from, t.pts[0]]), all = polyLen(pts), side = (c) => OVER.TOP + c.half / Math.max(0.35, c.sin), A = Math.min(...C.map((c) => c.s - side(c))) + s0, B = Math.max(...C.map((c) => c.s + side(c))) + s0;
  if (!(all > 0) || !Number.isFinite(A + B)) return null;
  for (const [ramp, bend] of [...OVER.RAMP.map((r) => [r, OVER.BEND]), ...OVER.RAMP.slice(1).map((r) => [r, OVER.LEAST])]) {
    // (it reaches past both banks of a wide one, whatever runs under it)
    const a = Math.min(A - ramp, s0 - OVER.PAST), path = lay(pts, a, Math.max(B + ramp, s0 + len + OVER.PAST), all); if (sharpest(path) > 1 / bend) continue;
    return deckAlong(path, { hw, high: OVER.HIGH, ramp, trail: t.name || null, mapped: true, rails: true, span: [Math.max(0, s0 - a), s0 + len - a], over: C.map((c) => ({ ...c, s: c.s + s0 - a, free: c.half / Math.max(0.35, c.sin) + OVER.ROOM })) });
  }
  return null;
}
// how high a camera may be at (x, z) that follows somebody under one of these decks (level: how high he is): it ducks under the boards with him,
// gently on the way in and out. Infinity elsewhere
export const DUCK = { LOW: 0.6, EASE: 0.5, BESIDE: 3, FAR: 9 };   // m under the top of the boards; m a metre away from them; m along the deck from the trail below; m from it that count
export function ceiling(decks, x, z, level) {
  let h = Infinity; for (const b of decks) {
    if (b.ya == null || x < b.x0 - DUCK.FAR || x > b.x1 + DUCK.FAR || z < b.z0 - DUCK.FAR || z > b.z1 + DUCK.FAR) continue;
    for (const c of b.over) {
      const i = Math.max(0, Math.min(b.path.length - 1, Math.round(c.s / b.L * (b.path.length - 1)))), p = b.path[i], top = b.y[i]; if (!(level < top - OVER.UNDER)) continue;
      const dx = x - c.x, dz = z - c.z, a = Math.abs(dx * p.dx + dz * p.dz), r = Math.abs(dx * -p.dz + dz * p.dx) - b.hw; if (a > DUCK.FAR || r > DUCK.FAR) continue;
      h = Math.min(h, top - DUCK.LOW + DUCK.EASE * (Math.max(0, r) + Math.max(0, a - DUCK.BESIDE)));
    }
  }
  return h;
}
