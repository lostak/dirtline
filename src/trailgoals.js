// What a trail asks of you beside its medals (src/goals.js): its jumps, or a speed, and points. From the trail and the ground alone
import { progressAlong } from './trails.js';
import { edgeOf } from './drops.js';
import { pace } from './runs.js';
import { GOALS } from './goals.js';
const G = GOALS;
// The jumps of a trail in the order you meet them: [{ s: m along of the lip, f }]. features: the world's (src/trails.js); rollers and berms are none
export function jumpsOn(route, features) {
  const pts = route.pts; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.z < z0) z0 = p.z; if (p.z > z1) z1 = p.z; }
  const out = [];
  for (const f of features || []) {
    if ((f.kind !== 'table' && f.kind !== 'drop') || f.x < x0 - 2 || f.x > x1 + 2 || f.z < z0 - 2 || f.z > z1 + 2) continue;
    if (f.kind === 'drop' && !(f.len > 0)) continue;   // (one that waits for its ground: src/drops.js settle)
    const on = progressAlong(route, f.x, f.z); if (on.dist > G.NEAR) continue;
    const a = progressAlong(route, f.x - f.dx * 1.5, f.z - f.dz * 1.5).at, b = progressAlong(route, f.x + f.dx * 1.5, f.z + f.dz * 1.5).at, way = (b - a) / 3;
    if (Math.abs(way) < G.WAY || ((f.kind === 'drop' || f.land) && way < 0)) continue;   // (a drop and a kicker go one way only)
    const s = on.at + (f.kind === 'drop' ? edgeOf(f) : f.ramp - f.len / 2); if (s > 4 && s < route.len - 16) out.push({ s, f });
  }
  return out.sort((a, b) => a.s - b.s).filter((j, i, l) => !i || j.s - l[i - 1].s > 1);
}
export const needOf = (n) => (n <= G.EVERY ? n : Math.ceil(n * G.SHARE));
// { jumps, need, top: km/h or 0, style: points } of a trail. heightAt: the ground without what is built on it
export function goalsOf(route, features, heightAt) {
  const jumps = jumpsOn(route, features), n = jumps.length, style = Math.round(Math.min(G.STYLE_MOST, G.STYLE_BASE + G.STYLE_JUMP * n) / 50) * 50;
  if (n >= G.JUMPS) return { jumps, need: needOf(n), top: 0, style };
  const v = Math.max(...pace(route.pts, heightAt, G.PACE).v) * 3.6; return { jumps, need: 0, top: Math.max(G.TOP[0], Math.min(G.TOP[1], Math.round(v * G.FAST))), style };
}
