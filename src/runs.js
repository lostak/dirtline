// Runs: named trails joined end to end, timed descents, best times and ghosts. Pure logic.
import { pointAt, polyLen, progressAlong } from './trails.js';
import { isDrawn } from './drawnid.js';

// Join OSM ways that share a name and kind and meet end to end into whole trails.
export function mergeRoutes(trails, tol = 4, lifts = []) {
  const groups = new Map(), bare = [];
  for (const t of trails) {
    if (!t.name && t.kind === 'mtb' && !(t.tags && t.tags.highway === 'track')) bare.push(t);
    if (!t.name || t.kind === 'track') continue;
    const k = isDrawn(t.id) ? t.id : `${t.kind}|${t.name.toLowerCase()}${t.via ? '|via' : ''}`;   // (two people may give their own trails one name)
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  const routes = [], taken = new Map(), low = (r) => r.name.toLowerCase();
  const count = (r) => { const k = low(r), n = (taken.get(k) || 0) + 1; taken.set(k, n); return n; };
  for (const list of groups.values()) if (!list[0].via) for (const r of chains(list, tol)) { routes.push(r); taken.set(low(r), 1); }
  // named by the bike route they are part of: one route may come in pieces, with roads between them. The longest has the name, the next "... 2"
  for (const list of groups.values()) if (list[0].via) for (const r of chains(list, tol).sort((a, b) => b.len - a.len || byId(a, b))) { r.via = true; if (r.len > SHORT) { const n = count(r); if (n > 1) r.name += ` ${n}`; } routes.push(r); }
  // and those nobody gave a name: whole ones, from end to end, called after the lift they start or end at
  for (const r of chains(bare.sort(byId), tol, true).filter((r) => r.len >= NAMELESS.LEN).sort(byId)) { const l = liftNear(r, lifts); r.nameless = true; r.name = l ? `${l} trail` : 'Trail'; r.name += ` ${count(r)}`; routes.push(r); }
  return routes;
}
// Trails the map has without a name. LEN: m, shorter ones are links; LIFT: m from one of their ends to a lift's, to go by its name; TURN: of several that go on, the straightest, and none that turns back (cosine)
export const NAMELESS = { LEN: 300, LIFT: 500, TURN: -0.5 };
const SHORT = 120, num = (id) => Number(String(id).split('/').pop()) || 0, byId = (a, b) => num(a.id) - num(b.id) || (String(a.id) < String(b.id) ? -1 : 1);
function liftNear(r, lifts) {
  let best = null, bd = NAMELESS.LIFT; for (const l of lifts) { if (!l.rideable || !l.name || l.pts.length < 2 || PLAIN_LIFT.test(l.name)) continue; for (const p of [l.pts[0], l.pts[l.pts.length - 1]]) for (const q of [r.pts[0], r.pts[r.pts.length - 1]]) { const d = Math.hypot(p.x - q.x, p.z - q.z); if (d < bd) { bd = d; best = liftName(l.name); } } }
  return best;
}
// A lift's name as one says it: without its number on the piste map, the kind of chair or the station the map put the name on
export function liftName(s) {
  const n = s.replace(/^\d+[a-z]?\s*\((\D+)\)$/i, '$1').replace(/^\d+\s*-\s+(?=\D)/, '').replace(/\s*\([^)]*\)\s*$/, '').replace(/^(tal|berg|mittel)station\s+/i, '').replace(/\s+(top|bottom|lower|upper|mid|tal|berg)[\s-]*station$/i, '').replace(/\s+(upper|lower) lift house$/i, '').replace(/\s*-\s*(high speed|upper|lower)$/i, '').trim();
  return n || s;
}
const PLAIN_LIFT = /^(chairlift|gondola|cable car|chair\/gondola|funicular|lift)$/i;   // (what a lift without a name is called: src/trails.js liftLabel)
// Ways that meet end to end, as whole lines. straight: where several go on from an end, the one that goes straight on
function chains(list, tol, straight = false) {
  const close = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < tol, routes = [], left = list.slice();
  // (how a line goes on from p, having come from o, along q: 1 straight on, -1 back)
  const on = (o, p, q) => { const ax = p.x - o.x, az = p.z - o.z, bx = q.x - p.x, bz = q.z - p.z; return (ax * bx + az * bz) / ((Math.hypot(ax, az) || 1) * (Math.hypot(bx, bz) || 1)); };
  while (left.length) {
    const first = left.shift(); let pts = first.pts.slice(), grew = true; const parts = [first];
    while (grew) {
      grew = false; let pick = null;
      for (let i = 0; i < left.length; i++) {
        const q = left[i].pts, s = q[0], e = q[q.length - 1], S = pts[0], E = pts[pts.length - 1], way = close(E, s) ? 0 : close(E, e) ? 1 : close(S, e) ? 2 : close(S, s) ? 3 : -1; if (way < 0) continue;
        if (!straight) { pick = { i, way }; break; }
        const k = way < 2 ? on(pts[pts.length - 2], E, way ? q[q.length - 2] : q[1]) : on(pts[1], S, way === 2 ? q[q.length - 2] : q[1]); if (k >= NAMELESS.TURN && (!pick || k > pick.k)) pick = { i, way, k };
      }
      if (!pick) break; const t = left[pick.i], fwd = t.pts, back = () => fwd.slice().reverse();
      pts = pick.way === 0 ? pts.concat(fwd.slice(1)) : pick.way === 1 ? pts.concat(back().slice(1)) : pick.way === 2 ? fwd.slice(0, -1).concat(pts) : back().slice(0, -1).concat(pts);
      parts.push(t); left.splice(pick.i, 1); grew = true;
    }
    const diff = Math.max(...parts.map((p) => p.diff));
    routes.push({ id: parts.map((p) => p.id).sort()[0], name: first.name, kind: first.kind, diff, gravity: parts.some((p) => p.gravity), pts, len: polyLen(pts), width: first.width, parts: parts.length, ...(parts.every((p) => p.late) && { late: true }) });
  }
  return routes;
}
// The routes worth listing: bike trails first, then ski runs, then long paths.
// hasAt (optional) says whether terrain is loaded at a point; routes measured before their terrain
// arrived keep statsOk = false and can be measured again later with routeStats.
// drops (optional): how far each one falls, measured beforehand (scripts/spot-drops.mjs). It is what every phone goes by where
// all must agree (fall), and stands in for the drop of a trail whose ground isn't here yet
export const listable = (r) => (r.kind === 'mtb' && r.len > 120) || (r.kind === 'run' && r.len > 250) || (r.kind === 'path' && r.len > 500);
export function listRoutes(routes, heightAt, hasAt, drops) {
  const out = routes.filter(listable);
  for (const r of out) {
    const fall = drops && drops[r.id];
    // (which way is down is settled by it, once: a phone with less of the ground in would otherwise ride the trail the other way round)
    if (Number.isFinite(fall)) { r.fall = Math.abs(fall); if (r.fall > 2 && !r.set) { if (fall < 0) r.pts = r.pts.slice().reverse(); r.set = true; } }
    if (heightAt && routeStats(r, heightAt, hasAt)) continue;
    if (Number.isFinite(fall)) { r.drop = r.fall; continue; }
    const a = r.pts[0], b = r.pts[r.pts.length - 1];
    const ha = heightAt ? heightAt(a.x, a.z) : 0, hb = heightAt ? heightAt(b.x, b.z) : 0;
    if (hb > ha + 2) { r.pts = r.pts.slice().reverse(); r.drop = hb - ha; } else r.drop = ha - hb;
  }
  const rank = { mtb: 0, run: 1, path: 2 };
  return out.sort((x, y) => rank[x.kind] - rank[y.kind] || (y.drop || 0) - (x.drop || 0));
}

// The bike trail a ride starts on: the best of those near the pin, and the same for everybody. Its first metres have to lie on the
// ground every phone waits for (onStart: src/headstart.js's nine tiles), and it goes by the drop that came with the park's trails, or
// else one measured on that ground alone. Which other ground is in by then is a matter of how fast it came: going by that, two
// friends with one link started on trails 2 km apart, and a drop guessed from half a trail beat the measured ones
// (and one the map has a name for before one it has none for, unless that is much the better trail)
export const START_NEAR = 2600;   // m
export function startRoute(listed, onStart = () => true) {
  const drop = (r) => r.fall ?? r.drop, near = listed.filter((r) => r.kind === 'mtb' && drop(r) > 20 && Math.hypot(r.pts[0].x, r.pts[0].z) < START_NEAR);
  const sure = near.filter((r) => (Number.isFinite(r.fall) ? onStart(r.pts[0].x, r.pts[0].z) : r.statsOk && r.pts.every((p) => onStart(p.x, p.z))));
  // (nobody rated it: by how steep it is on the whole, its steepest 50 m taken for twice that: they are only known once all its
  // ground is here)
  const hard = (r) => (r.diff >= 0 && !r.diffEst ? r.diff : gradeOf(160 * drop(r) / (r.len || 1)));
  const score = (r) => [200, 300, 150][hard(r)] || 50, id = (r) => String(r.id), all = (r) => score(r) + Math.min(400, drop(r)) + Math.min(200, r.len / 8) + (r.gravity ? 150 : 0) - (r.nameless ? 150 : 0);
  return (sure.length ? sure : near).sort((a, b) => all(b) - all(a) || (id(a) < id(b) ? -1 : 1))[0] || null;
}

// Measure a route on the terrain: orient it downhill, its drop, average grade and steepest sustained
// grade (over ~50 m), and, for bike trails nobody rated, an estimated difficulty. False if terrain is missing.
// The estimate blends average and steepest grade (calibrated on Whistler's rated trails: EZ Does It
// green, B-Line / Crank It Up blue, Million Dollar black, Ride Don't Slide double black).
export const GRADE_STEPS = [13.5, 25, 34];   // score = avg % + 0.3 x steepest %
export const gradeOf = (v) => GRADE_STEPS.filter((g) => v >= g).length;   // 0 green ... 3 double black
export function routeStats(r, heightAt, hasAt) {
  const S = sampleAlong(r.pts, 25);
  if (hasAt && S.some((p) => !hasAt(p.x, p.z))) return false;
  let h = S.map((p) => heightAt(p.x, p.z));
  if (!r.set && h[h.length - 1] > h[0] + 2) { r.pts = r.pts.slice().reverse(); h = h.reverse(); }
  r.drop = Math.max(0, h[0] - h[h.length - 1]);
  let steep = 0;
  for (let i = 2; i < h.length; i++) steep = Math.max(steep, (h[i - 2] - h[i]) / 50);
  if (h.length < 3 && r.len > 0) steep = r.drop / r.len;
  r.steep = steep;
  r.grade = r.len > 0 ? r.drop / r.len : 0;
  if (r.kind === 'mtb' && (r.diff < 0 || r.diffEst)) {
    const score = r.grade * 100 + 0.3 * steep * 100;
    r.diff = gradeOf(score);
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

// Where the start gate stands, m into the trail, and the clock's line: the bike's place as its front wheel goes through
export const GATE_IN = 2.5, WHEEL = 0.6;
export const gateIn = (len) => Math.min(GATE_IN, len * 0.1);
// WIDE: m past the gate's posts that still count as through; LEFT: m from the start at which a rider who never went through has gone for a ride of their own
const THROUGH = { WIDE: 2.5, LEFT: 70, SECS: 1.5 };

// A timed run down one route. ready: the lights count down; gate: it is open and the clock waits for you; running; done; off (you left the trail)
export class Run {
  constructor(route) { this.route = route; this.t = 0; this.state = 'ready'; this.best = 0; this.off = 0; this.ghost = []; this.gt = 0; this.at = 0; }
  // the gate is open: the clock starts when you go through it, not before
  open() { this.state = 'gate'; this.t = 0; this.off = 0; this.was = null; }
  // per frame while it waits: 'go' (your front wheel is through, and the clock runs from that very moment), 'left' (you rode off somewhere else) | null
  wait(dt, b) {
    if (this.state !== 'gate') return null; const { pts, len, width } = this.route, line = this.line ||= pointAt(pts, gateIn(len)), x = b.p.x - line.x, z = b.p.z - line.z, wide = Math.max(1.5, (width || 1.2) / 2 + 0.75) + THROUGH.WIDE;
    const now = { on: x * line.dx + z * line.dz + WHEEL, side: x * line.dz - z * line.dx }, was = this.was || now; this.was = now;
    if (now.on >= 0 && (was.on < 0 || (was === now && now.on < 6))) { const k = was === now ? 1 : was.on / (was.on - now.on); if (Math.abs(was.side + (now.side - was.side) * k) < wide) { this.start(dt * (1 - k)); return 'go'; } }
    this.off = Math.hypot(b.p.x - pts[0].x, b.p.z - pts[0].z) > THROUGH.LEFT ? this.off + dt : 0; this.near = this.off > 0 && progressAlong(this.route, b.p.x, b.p.z).dist < 15; return this.off > THROUGH.SECS ? 'left' : null;
  }
  // t: how long ago that was, s
  start(t = 0) { this.state = 'running'; this.t = t; this.off = 0; this.ghost = []; this.gt = 0; }
  // per frame while running: returns 'finished' | 'off' | null
  tick(dt, b) {
    if (this.state !== 'running') return null;
    this.t += dt;
    this.gt += dt;
    if (this.gt >= 0.1) { this.gt -= 0.1; this.ghost.push(Math.round(b.p.x * 10) / 10, Math.round(b.p.y * 10) / 10, Math.round(b.p.z * 10) / 10, Math.round(b.yaw * 100) / 100); }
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
  // round to hundredths first, so 59.996 s reads 1:00.00 (not 0:60.00)
  const cs = Math.round(s * 100), m = Math.floor(cs / 6000), r = (cs - m * 6000) / 100;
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
  submit(place, route, time, ghost, look) {
    const cur = this.get(place, route);
    if (cur && cur.time <= time) return { best: false, prev: cur.time };
    try { this.s.setItem(this.key(place, route), JSON.stringify({ time, ghost: ghost.slice(0, 4 * 6000), at: Date.now(), ...(look && { look }) })); } catch { /* full */ }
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
// the same for a link, a third to half as long: how much each step differs from the one before, in as few bytes as that takes. '2~' tells it apart
const LINK = '2~', ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export function linkGhost(g) {
  const n = Math.floor(g.length / 8); if (!n) return ''; const b = [], put = (v) => { let z = v < 0 ? -2 * v - 1 : 2 * v; do { b.push(z % 128 + (z > 127 ? 128 : 0)); z = Math.floor(z / 128); } while (z > 0); }, P = [0, 0, 0], V = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) { const q = Math.round(g[i * 8 + a] * 10), v = q - P[a]; put(v - V[a]); P[a] = q; V[a] = i ? v : 0; }
  let s = ''; for (let i = 0; i < b.length; i += 3) { const v = b[i] << 16 | (b[i + 1] || 0) << 8 | (b[i + 2] || 0); s += ABC[v >> 18] + ABC[v >> 12 & 63] + (i + 1 < b.length ? ABC[v >> 6 & 63] : '') + (i + 2 < b.length ? ABC[v & 63] : ''); } return LINK + s;
}
function fromLink(s) {
  const b = Uint8Array.from(atob(s.slice(2).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)), P = [0, 0, 0], V = [0, 0, 0], g = []; let i = 0, a = 0, first = true;
  while (i < b.length && g.length < 4 * 20000) { let z = 0, k = 1; for (;;) { if (i >= b.length) return first ? null : g; const v = b[i++]; z += (v & 127) * k; if (v < 128) break; k *= 128; if (k > 2 ** 35) return null; } const d = z % 2 ? -(z + 1) / 2 : z / 2, v = V[a] + d; P[a] += v; V[a] = first ? 0 : v; if (++a === 3) { a = 0; first = false; g.push(P[0] / 10, P[1] / 10, P[2] / 10, 0); } }
  return g.length ? g : null;
}
// which way it points at each of them
function turned(g) {
  const n = g ? g.length / 4 : 0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), c = Math.min(n - 1, i + 1);
    const dx = g[c * 4] - g[a * 4], dz = g[c * 4 + 2] - g[a * 4 + 2];
    g[i * 4 + 3] = dx || dz ? Math.atan2(-dx, -dz) : (i ? g[(i - 1) * 4 + 3] : 0);
  }
  return g;
}
// back to the 4-per-sample format ghostAt reads (use step 0.2)
export function decodeGhost(str) {
  try {
    if (str.startsWith(LINK)) return turned(fromLink(str));
    const b = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) bytes[i] = b.charCodeAt(i);
    const d = new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2));
    if (d.length < 6) return null;
    let x = d[0] * 10, y = d[1] * 10, z = d[2] * 10;
    const n = Math.floor((d.length - 3) / 3), g = [];
    for (let i = 0; i < n; i++) { const k = 3 + i * 3; x += d[k]; y += d[k + 1]; z += d[k + 2]; g.push(x / 10, y / 10, z / 10, 0); }
    return turned(g);
  } catch { return null; }
}

// ---------- medals: bronze / silver / gold target times for every trail ----------
// A reference time from the trail's own shape: a point-mass rider with the bike's power, drag and
// rolling resistance (see bike.js), held back where corners are too tight to carry speed (at 60% of the
// tyres' grip: nobody rides the perfect line) and to 50 km/h on the straights, braking at 0.78 g.
// Calibrated with a bot riding Whistler on the real physics: a clean, unhurried bot lands at ~1.17x the
// reference (silver); gold needs tucking, clean lines and no crashes.
export const MEDAL_PACE = { gold: 1.1, silver: 1.3, bronze: 1.65 };
export const MEDALS = ['', 'bronze', 'silver', 'gold'];
// How that rider goes, point by point: { at: m along, v: m/s there, t: s from the top to the bottom }
// How a trail falls, in a few numbers: the drop from each of its even steps to the next, in dm. A phone that has not all of its land yet
// would work out another pace than the next one, so whoever calls a race sends this along (src/field.js, src/crew.js cleanField).
// hasAt: is the land there loaded? Where it is not, the trail goes down evenly from what is known on one side to the other, and with
// nothing beyond by its mean grade: fall (m, start over end) where that is known
export const LIE = { STEP: 60, MAX: 48, MOST: 3000 };
export function lieOf(pts, heightAt, hasAt = null, fall = null) {
  let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  const n = Math.max(1, Math.min(LIE.MAX, Math.round(len / LIE.STEP))), S = sampleAlong(pts, len / n), last = pts[pts.length - 1];
  const h = Array.from({ length: n + 1 }, (_, i) => { const p = i === n ? last : S[i] || last; return !hasAt || hasAt(p.x, p.z) ? heightAt(p.x, p.z) : null; });
  const known = h.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0), a = known[0], b = known[known.length - 1];
  const mean = Number.isFinite(fall) ? fall / n : b > a ? (h[a] - h[b]) / (b - a) : 0;
  if (!known.length) return new Array(n).fill(Math.round(mean * 10));
  for (let i = 0; i <= n; i++) if (h[i] == null) {
    if (i < a) h[i] = h[a] + mean * (a - i); else if (i > b) h[i] = h[b] - mean * (i - b);
    else { let j = i; while (h[j] == null) j++; h[i] = h[i - 1] + (h[j] - h[i - 1]) / (j - i + 1); }
  }
  return h.slice(1).map((v, i) => Math.max(-LIE.MOST, Math.min(LIE.MOST, Math.round((h[i] - v) * 10))) || 0);
}
// heights along a trail as pace() asks for them, from its lie; len: how long it is, m
export function fallsAs(lie, len) {
  const n = lie.length, h = [0]; for (const d of lie) h.push(h[h.length - 1] - d / 10);
  return (x, z, s) => { const q = Math.max(0, Math.min(n, s / len * n)), i = Math.min(n - 1, Math.floor(q)); return h[i] + (h[i + 1] - h[i]) * (q - i); };
}
export function pace(pts, heightAt, { step = 5, grip = 1.05, roll = 0.014, CdA = 0.36, mass = 95, power = 330, vmax = 14, corner = 0.6 } = {}) {
  const S = sampleAlong(pts, step), at = [0];
  if (S.length < 3) return { at, v: [0], t: 0 };
  const n = S.length, ds = [], h = S.map((p, i) => heightAt(p.x, p.z, i * step)), cap = new Array(n).fill(Infinity);
  for (let i = 0; i + 1 < n; i++) ds.push(Math.max(0.5, Math.hypot(S[i + 1].x - S[i].x, S[i + 1].z - S[i].z)));
  // corner speed limit from the turn over ~3 samples either side (smooths out map wiggle)
  const latA = grip * 9.81 * 0.95 * 1.12 * corner;
  for (let i = 3; i + 3 < n; i++) {
    const a = S[i - 3], b = S[i], c = S[i + 3];
    const t1 = Math.atan2(b.z - a.z, b.x - a.x), t2 = Math.atan2(c.z - b.z, c.x - b.x);
    const turn = Math.abs(Math.atan2(Math.sin(t2 - t1), Math.cos(t2 - t1)));
    const arc = Math.hypot(b.x - a.x, b.z - a.z) + Math.hypot(c.x - b.x, c.z - b.z);
    if (turn > 0.05) cap[i] = Math.sqrt(latA * Math.max(4, arc / turn));
  }
  const v = new Array(n).fill(0);
  v[0] = 2;
  for (let i = 0; i + 1 < n; i++) {
    const sin = (h[i] - h[i + 1]) / Math.hypot(ds[i], h[i + 1] - h[i]);
    let a = 9.81 * sin - roll * 9.81 - (0.5 * 1.2 * CdA * v[i] * v[i]) / mass;
    if (v[i] < 17) a += (Math.min(power / Math.max(v[i], 1.8), 230) / mass) * Math.min(1, (17 - v[i]) / 4);
    v[i + 1] = Math.min(vmax, cap[i + 1], Math.sqrt(Math.max(1, v[i] * v[i] + 2 * a * ds[i])));
  }
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * 0.78 * 9.81 * grip * ds[i]));
  let t = 0;
  for (let i = 0; i + 1 < n; i++) { t += ds[i] / Math.max(1, (v[i] + v[i + 1]) / 2); at.push(at[i] + ds[i]); }
  return { at, v, t };
}
export const refTime = (pts, heightAt, how) => pace(pts, heightAt, how).t;
// Target times for a route (cached on it once its terrain was measured). Rounded to tenths so they read well.
export function medalTimes(route, heightAt) {
  if (route.medals && route.medals.ok) return route.medals;
  const ref = refTime(route.pts, heightAt);
  const r1 = (x) => Math.round(x * 10) / 10;
  const m = { ref, gold: r1(ref * MEDAL_PACE.gold), silver: r1(ref * MEDAL_PACE.silver), bronze: r1(ref * MEDAL_PACE.bronze), ok: !!route.statsOk };
  route.medals = m;
  return m;
}
// 3 gold, 2 silver, 1 bronze, 0 none
export const medalFor = (time, m) => (!m || !(time > 0) ? 0 : time <= m.gold ? 3 : time <= m.silver ? 2 : time <= m.bronze ? 1 : 0);

// The route of a list that has this key: a trail can come in pieces far apart under one name, so with `at` ({ x, z }: where it begins on
// the map of whoever called a run on it) it is the one that begins nearest. Without, the first
export function routeOf(list, keyOf, key, at = null) {
  let best = null, bd = Infinity;
  for (const r of list) { if (keyOf(r) !== key) continue; if (!at) return r; const d = Math.hypot(r.pts[0].x - at.x, r.pts[0].z - at.z); if (d < bd) { bd = d; best = r; } }
  return best;
}
