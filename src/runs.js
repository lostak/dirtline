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
// hasAt (optional) says whether terrain is loaded at a point; routes measured before their terrain
// arrived keep statsOk = false and can be measured again later with routeStats.
export function listRoutes(routes, heightAt, hasAt) {
  const out = routes.filter((r) => (r.kind === 'mtb' && r.len > 120) || (r.kind === 'run' && r.len > 250) || (r.kind === 'path' && r.len > 500));
  for (const r of out) {
    if (heightAt && routeStats(r, heightAt, hasAt)) continue;
    const a = r.pts[0], b = r.pts[r.pts.length - 1];
    const ha = heightAt ? heightAt(a.x, a.z) : 0, hb = heightAt ? heightAt(b.x, b.z) : 0;
    if (hb > ha + 2) { r.pts = r.pts.slice().reverse(); r.drop = hb - ha; } else r.drop = ha - hb;
  }
  const rank = { mtb: 0, run: 1, path: 2 };
  return out.sort((x, y) => rank[x.kind] - rank[y.kind] || (y.drop || 0) - (x.drop || 0));
}

// Measure a route on the terrain: orient it downhill, its drop, average grade and steepest sustained
// grade (over ~50 m), and, for bike trails nobody rated, an estimated difficulty. False if terrain is missing.
// The estimate blends average and steepest grade (calibrated on Whistler's rated trails: EZ Does It
// green, B-Line / Crank It Up blue, Million Dollar black, Ride Don't Slide double black).
export const GRADE_STEPS = [13.5, 25, 34];   // score = avg % + 0.3 x steepest %
export function routeStats(r, heightAt, hasAt) {
  const S = sampleAlong(r.pts, 25);
  if (hasAt && S.some((p) => !hasAt(p.x, p.z))) return false;
  let h = S.map((p) => heightAt(p.x, p.z));
  if (h[h.length - 1] > h[0] + 2) { r.pts = r.pts.slice().reverse(); h = h.reverse(); }
  r.drop = Math.max(0, h[0] - h[h.length - 1]);
  let steep = 0;
  for (let i = 2; i < h.length; i++) steep = Math.max(steep, (h[i - 2] - h[i]) / 50);
  if (h.length < 3 && r.len > 0) steep = r.drop / r.len;
  r.steep = steep;
  r.grade = r.len > 0 ? r.drop / r.len : 0;
  if (r.kind === 'mtb' && (r.diff < 0 || r.diffEst)) {
    const score = r.grade * 100 + 0.3 * steep * 100;
    r.diff = score < GRADE_STEPS[0] ? 0 : score < GRADE_STEPS[1] ? 1 : score < GRADE_STEPS[2] ? 2 : 3;
    r.diffEst = true;
  }
  r.statsOk = true;
  return true;
}

// Points every `step` metres along a polyline (always includes both ends).
function sampleAlong(pts, step) {
  const out = [pts[0]]; let carry = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z);
    let d = step - carry;
    while (d <= L) { const t = d / L; out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }); d += step; }
    carry = L - (d - step);
  }
  const e = pts[pts.length - 1], l = out[out.length - 1];
  if (Math.hypot(e.x - l.x, e.z - l.z) > 1) out.push(e);
  return out;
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
export function ghostAt(g, t, step = 0.1) {
  const n = g.length / 4; if (!n) return null;
  const f = Math.min(n - 1, t / step), i = Math.floor(f), k = f - i, j = Math.min(n - 1, i + 1);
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

// Challenge links: a ghost packed into the URL. Every 2nd sample (0.2 s). Header: start in whole metres;
// then each point as a 16-bit delta in decimetres from the previous one.
const clamp16 = (v) => Math.max(-32768, Math.min(32767, v));
export function encodeGhost(g) {
  const n = Math.floor(g.length / 8);
  if (!n) return '';
  const out = new Int16Array(3 + n * 3);
  const hx = Math.round(g[0]), hy = Math.round(g[1]), hz = Math.round(g[2]);
  out[0] = hx; out[1] = hy; out[2] = hz;
  let px = hx * 10, py = hy * 10, pz = hz * 10;
  for (let i = 0; i < n; i++) {
    const k = 3 + i * 3;
    out[k] = clamp16(Math.round(g[i * 8] * 10) - px); out[k + 1] = clamp16(Math.round(g[i * 8 + 1] * 10) - py); out[k + 2] = clamp16(Math.round(g[i * 8 + 2] * 10) - pz);
    px += out[k]; py += out[k + 1]; pz += out[k + 2];
  }
  const bytes = new Uint8Array(out.buffer);
  let bin = ''; for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// back to the 4-per-sample format ghostAt reads (use step 0.2)
export function decodeGhost(str) {
  try {
    const b = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) bytes[i] = b.charCodeAt(i);
    const d = new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2));
    if (d.length < 6) return null;
    let x = d[0] * 10, y = d[1] * 10, z = d[2] * 10;
    const n = Math.floor((d.length - 3) / 3), g = [];
    for (let i = 0; i < n; i++) { const k = 3 + i * 3; x += d[k]; y += d[k + 1]; z += d[k + 2]; g.push(x / 10, y / 10, z / 10, 0); }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), c = Math.min(n - 1, i + 1);
      const dx = g[c * 4] - g[a * 4], dz = g[c * 4 + 2] - g[a * 4 + 2];
      g[i * 4 + 3] = dx || dz ? Math.atan2(-dx, -dz) : (i ? g[(i - 1) * 4 + 3] : 0);
    }
    return g;
  } catch { return null; }
}
