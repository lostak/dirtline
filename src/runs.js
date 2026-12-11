// Runs: named trails joined end to end, timed descents, best times and ghosts. Pure logic.
import { polyLen, progressAlong } from './trails.js';

// Join OSM ways that share a name and kind and meet end to end into whole trails.
export function mergeRoutes(trails, tol = 4) {
  const groups = new Map();
  for (const t of trails) {
    if (!t.name || t.kind === 'track') continue;
    const k = `${t.kind}|${t.name.toLowerCase()}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  const close = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < tol;
  const routes = [];
  for (const list of groups.values()) {
    const left = list.slice();
    while (left.length) {
      const first = left.shift();
      let pts = first.pts.slice(), parts = [first];
      let grew = true;
      while (grew) {
        grew = false;
        for (let i = 0; i < left.length; i++) {
          const t = left[i], s = t.pts[0], e = t.pts[t.pts.length - 1], S = pts[0], E = pts[pts.length - 1];
          if (close(E, s)) pts = pts.concat(t.pts.slice(1));
          else if (close(E, e)) pts = pts.concat(t.pts.slice(0, -1).reverse());
          else if (close(S, e)) pts = t.pts.slice(0, -1).concat(pts);
          else if (close(S, s)) pts = t.pts.slice(1).reverse().concat(pts);
          else continue;
          parts.push(t); left.splice(i, 1); grew = true; break;
        }
      }
      const diff = Math.max(...parts.map((p) => p.diff));
      routes.push({ id: parts.map((p) => p.id).sort()[0], name: first.name, kind: first.kind, diff, gravity: parts.some((p) => p.gravity), pts, len: polyLen(pts), width: first.width, parts: parts.length });
    }
  }
  return routes;
}

// The routes worth listing: bike trails first, then ski runs, then long paths.
export function listRoutes(routes, heightAt) {
  const out = routes.filter((r) => (r.kind === 'mtb' && r.len > 120) || (r.kind === 'run' && r.len > 250) || (r.kind === 'path' && r.len > 500));
  for (const r of out) {
    const a = r.pts[0], b = r.pts[r.pts.length - 1];
    const ha = heightAt ? heightAt(a.x, a.z) : 0, hb = heightAt ? heightAt(b.x, b.z) : 0;
    if (hb > ha + 2) { r.pts = r.pts.slice().reverse(); r.drop = hb - ha; } else r.drop = ha - hb;
  }
  const rank = { mtb: 0, run: 1, path: 2 };
  return out.sort((x, y) => rank[x.kind] - rank[y.kind] || (y.drop || 0) - (x.drop || 0));
}

// A timed run down one route.
export class Run {
  constructor(route) { this.route = route; this.t = 0; this.state = 'ready'; this.best = 0; this.off = 0; this.ghost = []; this.gt = 0; this.at = 0; }
  start() { this.state = 'running'; this.t = 0; this.off = 0; this.ghost = []; this.gt = 0; }
  // per frame while running: returns 'finished' | 'off' | null
  tick(dt, b) {
    if (this.state !== 'running') return null;
    this.t += dt;
    this.gt += dt;
    if (this.gt >= 0.1) { this.gt = 0; this.ghost.push(Math.round(b.p.x * 10) / 10, Math.round(b.p.y * 10) / 10, Math.round(b.p.z * 10) / 10, Math.round(b.yaw * 100) / 100); }
    const p = progressAlong(this.route, b.p.x, b.p.z);
    this.at = Math.max(this.at, p.at);
    this.off = p.dist > 45 ? this.off + dt : 0;
    if (this.off > 6) { this.state = 'off'; return 'off'; }
    if (this.at > this.route.len - 15 && p.dist < 30 && this.at > this.route.len * 0.7) { this.state = 'done'; return 'finished'; }
    return null;
  }
  get progress() { return this.route.len ? Math.min(1, this.at / this.route.len) : 0; }
}

export function fmtTime(s) {
  if (!Number.isFinite(s) || s <= 0) return '--:--';
  const m = Math.floor(s / 60), r = s - m * 60;
  return `${m}:${r < 10 ? '0' : ''}${r.toFixed(2)}`;
}

// Ghost playback: position at time t from samples every 0.1 s.
export function ghostAt(g, t) {
  const n = g.length / 4; if (!n) return null;
  const f = Math.min(n - 1, t / 0.1), i = Math.floor(f), k = f - i, j = Math.min(n - 1, i + 1);
  const L = (o) => g[i * 4 + o] + (g[j * 4 + o] - g[i * 4 + o]) * k;
  let dy = g[j * 4 + 3] - g[i * 4 + 3]; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  return { x: L(0), y: L(1), z: L(2), yaw: g[i * 4 + 3] + dy * k, done: f >= n - 1 };
}

// Best times and ghosts in localStorage, per place + route.
export class Records {
  constructor(store = globalThis.localStorage) { this.s = store; }
  key(place, route) { return `dirtline:best:${place}:${route}`; }
  get(place, route) { try { return JSON.parse(this.s.getItem(this.key(place, route))) || null; } catch { return null; } }
  submit(place, route, time, ghost) {
    const cur = this.get(place, route);
    if (cur && cur.time <= time) return { best: false, prev: cur.time };
    try { this.s.setItem(this.key(place, route), JSON.stringify({ time, ghost: ghost.slice(0, 4 * 6000), at: Date.now() })); } catch { /* full */ }
    return { best: true, prev: cur ? cur.time : 0 };
  }
}
