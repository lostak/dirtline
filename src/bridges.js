// Wooden trail bridges where trails cross mapped streams and rivers (OpenFreeMap waterway lines, the same
// tiles the water draws from). Each is a straight plank deck along the trail across the channel, sat on stone
// abutments, rising into a shallow arch when the creek needs more clearance than the banks give. Short stream
// bridges get low wheel guards, long ones and river bridges handrails on posts. The deck is part of the
// ground the bike rides (terrain.height asks at()), with short ramps up from the trail at each end.
// planBridges / deck geometry are pure (tested); Bridges wires them to three.js.
import * as THREE from '../vendor/three.module.min.js';
import { partOf } from './matter.js';
import { wettenAs } from './rain.js';
import { ballOf, castNear } from './nearcast.js';
import { onLength, resolveDeck, rise } from './ladders.js';
import { BARK, BARK_U } from './foliage.js';
import { BARKS } from './bark-paint.js';
import { MOSS_U } from './deadwood.js';
import { SEESAW, resolveSaw, stepSaw } from './seesaw.js';
import { OVER, ceiling } from './overpass.js';
import { LOGS, resolveLog, holdOf, thickAt, flatOf } from './logs.js';

export const BRIDGE = {
  MIN_CREEK: 2,          // m: narrower waterways (ditches, drains) run through a culvert
  END: 1.2,              // m of deck past each bank
  MIN_LEN: 4, MAX_LEN: 30,
  TREES: 1.8,   // m from its boards that no tree stands in
  CLEAR: 0.5, CLEAR_RIVER: 1.4,   // m from the creek bed to the deck's underside, at least
  DECK: 0.22,            // m: deck top above the trail at its ends (planks on stringers)
  SEEN: 800,             // m: from further than this (and 12 m more for each m of its size) one is under a pixel high
  RAMP: 1.4,             // m: approach ramps from the trail onto the deck
  RAIL_LEN: 6,           // m: bridges this long (and river bridges) get handrails
  PLANK: 0.16, GAP: 0.025,
  MERGE: 6,              // m: crossings this close (two trails on one line, a wiggling creek) share a bridge
  CELL: 16, JOIN: 400,
  BUILD: 950, FIRST: 300, MOVED: 120, // m: those nearer than this are put together, the nearest first; looked again after so many m
  JOINED: 8,             // so many new ones at most before they are shown
};
const SKIP = new Set(['run', 'aerialway', 'lift']);
const ck = (cx, cz) => cx * 73856093 ^ cz * 19349663;

// Trails x waterway lines -> [{ x0, z0, x1, z1, L, hw, cx, cz, creek, river, trail }].
// built: decks that are there already (src/ladders.js planMapped): what they cross needs no other
export function planBridges(trails, lines, built = []) {
  const C = BRIDGE.CELL, grid = new Map(), segs = [];
  for (const l of lines || []) {
    if (!(l.w >= BRIDGE.MIN_CREEK) || l.dry) continue;   // (nobody bridges a wash: the trail runs through it)
    for (let i = 1; i < l.pts.length; i++) {
      const [ax, az] = l.pts[i - 1], [bx, bz] = l.pts[i], s = { ax, az, bx, bz, l };
      for (let cx = Math.floor(Math.min(ax, bx) / C); cx <= Math.floor(Math.max(ax, bx) / C); cx++)
        for (let cz = Math.floor(Math.min(az, bz) / C); cz <= Math.floor(Math.max(az, bz) / C); cz++) {
          const k = ck(cx, cz); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(segs.length);
        }
      segs.push(s);
    }
  }
  const out = [], M = BRIDGE.MERGE, made = new Map(), cell = (v) => Math.floor(v / M);   // (those made, by where they are: a park has thousands of crossings)
  const close = (X, Z) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of made.get(ck(cell(X) + i, cell(Z) + j)) || []) if (Math.hypot(o.cx - X, o.cz - Z) < M) return true; return false; };
  if (!segs.length) return out;
  for (const t of trails || []) {
    if (SKIP.has(t.kind) || !t.pts || t.pts.length < 2) continue;
    for (let i = 1; i < t.pts.length; i++) {
      const a = t.pts[i - 1], b = t.pts[i]; let seen = null;
      for (let cx = Math.floor(Math.min(a.x, b.x) / C); cx <= Math.floor(Math.max(a.x, b.x) / C); cx++)
        for (let cz = Math.floor(Math.min(a.z, b.z) / C); cz <= Math.floor(Math.max(a.z, b.z) / C); cz++) {
          const here = grid.get(ck(cx, cz)); if (!here) continue; seen ||= new Set();   // (nearly every metre of trail is far from any creek: nothing is made for it)
          for (const j of here) {
            if (seen.has(j)) continue; seen.add(j);
            const s = segs[j], rx = b.x - a.x, rz = b.z - a.z, qx = s.bx - s.ax, qz = s.bz - s.az;
            const den = rx * qz - rz * qx;
            if (Math.abs(den) < 1e-9) continue;
            const wx = s.ax - a.x, wz = s.az - a.z, u = (wx * qz - wz * qx) / den, v = (wx * rz - wz * rx) / den;
            if (u < 0 || u > 1 || v < 0 || v > 1) continue;
            const X = a.x + rx * u, Z = a.z + rz * u;
            if (close(X, Z) || built.some((o) => under(o, X, Z, BRIDGE.MERGE))) continue;
            const rl = Math.hypot(rx, rz), ql = Math.hypot(qx, qz), dx = rx / rl, dz = rz / rl;
            const sin = Math.abs(den) / (rl * ql);                       // crossing obliquely: a longer span
            const L = Math.min(BRIDGE.MAX_LEN, Math.max(BRIDGE.MIN_LEN, s.l.w / Math.max(0.35, sin) + 2 * BRIDGE.END));
            out.push({ x0: X - dx * L / 2, z0: Z - dz * L / 2, x1: X + dx * L / 2, z1: Z + dz * L / 2, L, hw: (t.width || 1.3) / 2 + 0.35,
              cx: X, cz: Z, creek: s.l.w, river: s.l.cls === 'river' || s.l.w >= 5, trail: t.name || null });
            const k = ck(cell(X), cell(Z)), a2 = made.get(k); if (a2) a2.push(out[out.length - 1]); else made.set(k, [out[out.length - 1]]);
          }
        }
    }
  }
  return out;
}

// is (x, z) under a deck, or within m of it?
// could a deck come within m of another at all? (their boxes)
export const beside = (a, b, m = 0) => { const R = m + a.hw; return Math.min(b.x0, b.x1) <= Math.max(a.x0, a.x1) + R && Math.max(b.x0, b.x1) >= Math.min(a.x0, a.x1) - R && Math.min(b.z0, b.z1) <= Math.max(a.z0, a.z1) + R && Math.max(b.z0, b.z1) >= Math.min(a.z0, a.z1) - R; };
export function under(b, x, z, m = 0) {
  if (x < Math.min(b.x0, b.x1) - m - b.hw || x > Math.max(b.x0, b.x1) + m + b.hw || z < Math.min(b.z0, b.z1) - m - b.hw || z > Math.max(b.z0, b.z1) + m + b.hw) return false;
  if (!b.path) { const { t, s } = local(b, x, z); return Math.abs(s) <= b.hw + m && t >= -m / b.L && t <= 1 + m / b.L; }
  return b.path.some((p) => Math.hypot(p.x - x, p.z - z) <= b.hw + m);
}
// Jumps and berms are planned from the trail alone (src/trails.js), before the creeks are known, so now and then one lies
// across a creek or on top of a bridge: the deck stuck out of a dirt wall and the water ran into it. Nobody builds there.
// The built features to leave out: [f, ...]. index: a FeatureIndex, lines: the water's lines, list: planBridges'
export const CLEAR_STEP = 2;       // m between the spots looked at along a creek
export function inTheWay(index, list, lines, built) {
  const out = new Set(), look = (x, z) => { for (const f of index.at(x, z)) if (!out.has(f) && built(f, x, z) > 0.03) out.add(f); };
  for (const b of list) {
    if (b.path) { for (const p of b.path) for (const s of [-b.hw, 0, b.hw]) look(p.x - p.dz * s, p.z + p.dx * s); continue; }
    const ux = (b.x1 - b.x0) / b.L, uz = (b.z1 - b.z0) / b.L, R = BRIDGE.RAMP;
    for (let a = -R, n = Math.ceil((b.L + 2 * R) / 0.8), i = 0; i <= n; i++) for (const s of [-b.hw, 0, b.hw]) { const d = a + ((b.L + 2 * R) * i) / n; look(b.x0 + ux * d - uz * s, b.z0 + uz * d + ux * s); }
  }
  for (const l of lines || []) if (l.w >= BRIDGE.MIN_CREEK) for (let i = 1; i < l.pts.length; i++) {
    const [ax, az] = l.pts[i - 1], [bx, bz] = l.pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / CLEAR_STEP));
    for (let k = 0; k <= n; k++) look(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n);
  }
  return [...out];
}

// The same for roads (src/roads.js RoadIndex), but not those on a bridge overhead: nobody builds a jump on the tarmac
export function onRoads(features, roads, built, step = 0.8) {
  const out = [];
  for (const f of features) {
    const R = f.len / 2 + f.halfW + 2;
    const r0 = roads.at(f.x, f.z, R); if (!r0 || r0.yard) continue;   // (a yard keeps to the jumps, not they to it)
    let hit = false;
    for (let x = f.x - R; x <= f.x + R && !hit; x += step) for (let z = f.z - R; z <= f.z + R; z += step) {
      if (!((x - f.x) ** 2 + (z - f.z) ** 2 <= R * R)) continue;
      const r = roads.at(x, z, 0.3); if (r && !r.bridge && !r.yard && built(f, x, z) > 0.03) { hit = true; break; }
    }
    if (hit) out.push(f);
  }
  return out;
}

// Deck heights for a bridge from the trail (base) at its ends and the creek bed (ground) under its middle;
// false while that ground isn't loaded. Sets b.ya, b.yb (deck top at the ends) and b.arch.
export function resolveBridge(b, base, ground) {
  if (b.saw) return resolveSaw(b, base);
  if (b.log) return resolveLog(b, base);
  if (b.settle) return b.settle(b, base);   // (a jetty: src/jetty.js)
  if (b.path) return resolveDeck(b, base, SINK);
  const a = base(b.x0, b.z0), c = base(b.x1, b.z1), g = ground(b.cx, b.cz);
  if (a == null || c == null || g == null) return false;
  b.ya = a + BRIDGE.DECK; b.yb = c + BRIDGE.DECK;
  const need = g + (b.river ? BRIDGE.CLEAR_RIVER : BRIDGE.CLEAR) + BRIDGE.DECK;
  b.arch = Math.max(0, need - (b.ya + b.yb) / 2);
  return true;
}
// how steeply it rises there, metres a metre: planks, beams and rails lie along it (level ones made a staircase of a bridge
// down a slope, with the creek showing between the steps)
export const deckGrade = (b, t) => (b.yb - b.ya + b.arch * 4 * (1 - 2 * t)) / b.L;
// deck top at t (0..1 along the bridge)
export const deckY = (b, t) => b.ya + (b.yb - b.ya) * t + b.arch * 4 * t * (1 - t);

// (x, z) in the bridge's frame: t along (0..1 on the deck), s across (m)
const local = (b, x, z) => {
  const ux = (b.x1 - b.x0) / b.L, uz = (b.z1 - b.z0) / b.L, dx = x - b.x0, dz = z - b.z0;
  return { t: (dx * ux + dz * uz) / b.L, s: dz * ux - dx * uz };
};

const CLOSE = 0.35;   // m round a log ride that are kept free
export class Bridges {
  constructor(root) { this.on1 = { t: 0, s: 0 }; this.root = root; this.list = []; this.grid = new Map(); this.meshes = new Map(); this.saws = []; this.logs = []; this.planks = new Map(); this.dirty = false; this.pending = 0; this.overs = []; this.level = Infinity; }   // level: how high up the one is who asks for a height (World.level): on a deck over another trail, or under it
  set(list) {
    this.drop(); this.list = list; this.saws = list.filter((b) => b.saw); this.logs = list.filter((b) => b.log); this.overs = list.filter((b) => b.over); this.grid = new Map(); this.dirty = list.length > 0; this.pending = list.length;
    const C = BRIDGE.CELL, R = BRIDGE.RAMP + 1;
    for (const b of list) {
      // a deck that winds: each of its lengths, in the squares it is in
      if (b.path) { for (let i = 0; i + 1 < b.path.length; i++) { const p = b.path[i], q = b.path[i + 1], e = { b, i }, r = b.hw + R; for (let cx = Math.floor((Math.min(p.x, q.x) - r) / C); cx <= Math.floor((Math.max(p.x, q.x) + r) / C); cx++) for (let cz = Math.floor((Math.min(p.z, q.z) - r) / C); cz <= Math.floor((Math.max(p.z, q.z) + r) / C); cz++) { const k = ck(cx, cz); let a = this.grid.get(k); if (!a) this.grid.set(k, (a = [])); a.push(e); } } continue; }
      for (let cx = Math.floor((Math.min(b.x0, b.x1) - R) / C); cx <= Math.floor((Math.max(b.x0, b.x1) + R) / C); cx++)
        for (let cz = Math.floor((Math.min(b.z0, b.z1) - R) / C); cz <= Math.floor((Math.max(b.z0, b.z1) + R) / C); cz++) {
          const k = ck(cx, cz); let a = this.grid.get(k); if (!a) this.grid.set(k, (a = [])); a.push(b);
        }
    }
  }
  // the deck (or its ramps) under (x, z): height, or null. base: the trail/ground height at (x, z).
  at(x, z, base) {
    const a = this.grid.get(ck(Math.floor(x / BRIDGE.CELL), Math.floor(z / BRIDGE.CELL)));
    if (!a) return null;
    let best = null;
    for (const b of a) {
      if (b.b) { const y = this.along(b, x, z); if (y != null && y > base && (best == null || y > best)) best = y; continue; }
      if (b.ya == null) continue;
      const { t, s } = local(b, x, z);
      if (Math.abs(s) > b.hw) continue;
      let y;
      if (t >= 0 && t <= 1) y = deckY(b, t);
      else {
        const d = (t < 0 ? -t : t - 1) * b.L;
        if (d > BRIDGE.RAMP) continue;
        const e = t < 0 ? b.ya : b.yb, k = d / BRIDGE.RAMP;
        y = e + (base - e) * k * k * (3 - 2 * k);                   // smooth ramp down to the trail
      }
      y = Math.max(y, base);
      if (best == null || y > best) best = y;
    }
    return best;
  }
  // the height of a winding deck at (x, z), where that is on this length of it; else null. slope: how steeply it rises there instead
  // (any: also where the one who asks is under it)
  along({ b, i }, x, z, slope = false, any = false) {
    if (b.ya == null) return null; const o = onLength(b, i, x, z, this.on1), more = b.hw * 0.12; if (Math.abs(o.s) > b.hw || o.t < (i ? -more : 0) || o.t > (i + 2 < b.path.length ? 1 + more : 1)) return null;
    const v = slope ? b.up : b.y, t = Math.max(0, Math.min(1, o.t)); if (b.over && !any && this.level < b.y[i] * (1 - t) + b.y[i + 1] * t - OVER.UNDER) return null; return v[i] * (1 - t) + v[i + 1] * t;
  }
  // the winding deck at (x, z), and how far along it that is: { b, s }, or null
  ladderAt(x, z) {
    const a = this.grid.get(ck(Math.floor(x / BRIDGE.CELL), Math.floor(z / BRIDGE.CELL))); if (!a) return null;
    for (const e of a) if (e.b && e.b.ladder && this.along(e, x, z) != null) { const p = e.b.path; return { b: e.b, s: p[e.i].s + this.on1.t * (p[e.i + 1].s - p[e.i].s) }; }
    return null;
  }
  // the log ride that holds a bike at (x, z) to its middle (src/logs.js holdOf), or null
  holdAt(x, z) {
    if (!this.logs.length) return null;
    for (const b of this.logs) { if (b.ya == null || Math.abs(x - b.cx) > b.L || Math.abs(z - b.cz) > b.L) continue; const h = holdOf(b, x, z); if (h && h.k > 0) return h; }
    return null;
  }
  // how high a camera may be there that follows who is under one
  ceiling(x, z) { return this.overs.length ? ceiling(this.overs, x, z, this.level) : Infinity; }
  // are there boards over or under (x, z)?
  under(x, z) {
    const a = this.grid.get(ck(Math.floor(x / BRIDGE.CELL), Math.floor(z / BRIDGE.CELL))); if (!a) return false;
    for (const e of a) { if (e.b) { if (this.along(e, x, z, false, true) != null) return true; } else if (e.ya != null) { const { t, s } = local(e, x, z); if (Math.abs(s) <= e.hw && t >= 0 && t <= 1) return true; } }
    return false;
  }
  // which way up is on the deck at (x, z): square to its boards, whatever lies beside it (a wheel near the edge was pulled over it);
  // null off a deck, and on the ramps of a straight one. base: the trail there
  tilt(x, z, base) {
    const a = this.grid.get(ck(Math.floor(x / BRIDGE.CELL), Math.floor(z / BRIDGE.CELL))); if (!a) return null; let best = null, top = base;
    for (const e of a) {
      let y, g, ux, uz;
      if (e.b) { y = this.along(e, x, z); if (y == null) continue; g = this.along(e, x, z, true); const p = e.b.path[e.i], q = e.b.path[e.i + 1], l = Math.hypot(q.x - p.x, q.z - p.z); ux = (q.x - p.x) / l; uz = (q.z - p.z) / l; }
      else { if (e.ya == null) continue; const { t, s } = local(e, x, z); if (Math.abs(s) > e.hw || t < 0 || t > 1) continue; y = deckY(e, t); g = deckGrade(e, t); ux = (e.x1 - e.x0) / e.L; uz = (e.z1 - e.z0) / e.L; }
      if (y > top) { top = y; const l = Math.hypot(1, g); best = { x: -ux * g / l, y: 1 / l, z: -uz * g / l }; }
    }
    return best;
  }
  // on a deck (not its ramps), with a little margin: trail ribbons and rocks stay off
  // (fixed: not a see-saw: the trail goes on under it)
  // (a log lies close beside the trail: the trail's own rocks stay)
  // (by: a trail's id: the one that runs under a deck goes on there. Who asks for what is under the tyres (most 0) and is under it is not on it)
  on(x, z, most = 0.5, fixed = false, by = null) {
    const a = this.grid.get(ck(Math.floor(x / BRIDGE.CELL), Math.floor(z / BRIDGE.CELL)));
    if (a) for (const b of a) {
      if (b.b && (b.b.none || b.b.saw && fixed)) continue;
      if (b.b && b.b.over) { if (by && b.b.over.some((c) => c.id === by)) continue; if (!most && !fixed && this.along(b, x, z, false, true) != null && this.along(b, x, z) == null) continue; }
      if (b.b) { const margin = b.b.log ? Math.min(most, CLOSE) : most; const { path, hw, L, ramp } = b.b, o = onLength(b.b, b.i, x, z, this.on1), l = path[b.i + 1].s - path[b.i].s, s = path[b.i].s + o.t * l; if (Math.abs(o.s) <= hw + margin && o.t * l >= -margin - 0.1 && (o.t - 1) * l <= margin + 0.1 && rise(s, L, ramp) > (margin > 0 ? -1 : 0.12)) return true; continue; }
      const { t, s } = local(b, x, z); if (Math.abs(s) <= b.hw + most && t >= -most / b.L && t <= 1 + most / b.L) return true;
    }
    return false;
  }
  // resolve what can be and build what's new, up to budget ms (resumes next call); base/ground return null
  // where not loaded. Each bridge's triangles are kept, so the one mesh is only re-joined, never re-made.
  // first: the loading screen waits for them, so only those round the start; rest() asks for the others
  build(base, ground, budget = Infinity, first = false) {
    if (!this.dirty) return;
    const t0 = performance.now();
    let pending = 0, added = false, out = false, list = this.list;
    if (this.from) { const { x, z } = this.from, d = (b) => Math.hypot(b.cx - x, b.cz - z) - b.L / 2; list = list.filter((b) => !b.geo && d(b) < (first ? BRIDGE.FIRST : BRIDGE.BUILD)).map((b) => [d(b), b]).sort((p, q) => p[0] - q[0]).map((p) => p[1]); }
    for (const b of list) {
      if (b.geo) continue;
      if (out || (b.ya == null && !resolveBridge(b, base, ground))) { pending++; continue; }
      b.geo = b.saw ? standMesh(b, ground) : b.log ? logMesh(b, ground) : b.path ? deckMesh(b, ground) : bridgeMesh(b, ground, base); added = true; this.fresh = (this.fresh || 0) + 1;
      if (performance.now() - t0 > budget) out = true;
    }
    if (added) this.joinLater = true;
    if (this.joinLater && (!out || this.fresh >= BRIDGE.JOINED)) { const all = this.join(t0 + budget); this.joinLater = !all; if (all) this.fresh = 0; else out = true; }   // join once this pass is all done, or there are a few
    this.held ||= first; this.pending = pending; this.dirty = out;                      // out of time: carry on next call; else wait for touch()
  }
  rest() { if (this.held) { this.held = false; this.dirty = true; } }
  // more ground came in: try the waiting bridges again
  touch() { if (this.pending > 0) this.dirty = true; }
  // the ground in these boxes [x0, x1, z0, z1] has changed: bridges there are set down again
  redo(boxes) { for (const b of this.list) if (boxes.some((o) => Math.max(b.x0, b.x1) > o[0] && Math.min(b.x0, b.x1) < o[1] && Math.max(b.z0, b.z1) > o[2] && Math.min(b.z0, b.z1) < o[3])) { b.geo = null; b.ya = null; this.dirty = true; } }
  // the trunks of the log rides round (x, z), for the shade under them (src/groundshade.js): { turn, lying }
  shade(x, z, ground, R = 120) {
    const S = this.dark ||= { x: Infinity, z: 0, n: -1, turn: 0, lying: [] }, n = this.logs.reduce((k, b) => k + (b.geo ? 1 : 0), 0); if (S.n === n && (S.x - x) ** 2 + (S.z - z) ** 2 < 400) return S;
    S.x = x; S.z = z; S.n = n; S.turn++; S.lying = []; for (const b of this.logs) {
      if (!b.geo || b.none || Math.hypot(b.cx - x, b.cz - z) > R) continue; const { dx, dz } = b.path[0], h = b.trunk / 2, [a, e, l, r, m] = [[-h, 0], [h, 0], [0, -0.8], [0, 0.8], [0, 0]].map(([u, c]) => ground(b.cx + dx * u - dz * c, b.cz + dz * u + dx * c)), al = (a - e) / b.trunk, ac = (l - r) / 1.6;
      if (Number.isFinite(al + ac + m)) S.lying.push({ x: b.cx, y: Math.max(m, (a + e) / 2), z: b.cz, r: (LOGS.R[0] + LOGS.R[1]) / 2, h: 0.3, fx: al * dx - ac * dz, fz: al * dz + ac * dx, long: b.trunk, yaw: (Math.atan2(-dz, dx) + 2 * Math.PI) % Math.PI });
    } return S;
  }
  // the see-saws turn under these riders (src/seesaw.js stepSaw). -> the ends that have just hit the ground: [{ b, rate, x, z }]
  sway(riders, dt, exact = false) {
    let hit = null; for (const b of this.saws) { if (b.ya == null) continue; const r = stepSaw(b, riders, dt, exact); if (r) { const p = b.path[b.tilt > 0 ? 0 : 2]; (hit ||= []).push({ b, rate: r, x: p.x, z: p.z }); } }
    return hit;
  }
  // their planks as they lie now; part: how far it is from the last step to this one (the bike is drawn so too)
  planksAt(x, z, part = 1) {
    for (const b of this.saws) {
      let m = this.planks.get(b); const near = b.ya != null && Math.hypot(b.cx - x, b.cz - z) < SEEN_PLANK; if (!near) { if (m) m.visible = false; continue; }
      if (!m) { m = new THREE.Mesh(this.plank ||= timberMesh(plankParts()), this.mat ||= timberLook()); m.name = 'seesaw'; m.castShadow = m.receiveShadow = true; m.rotation.order = 'YXZ'; const p = b.path[1]; m.rotation.y = Math.atan2(-p.dz, p.dx); this.planks.set(b, m); this.root.add(m); }
      m.visible = true; m.position.set(b.path[1].x, b.pivot, b.path[1].z); m.rotation.z = b.was + (b.tilt - b.was) * part;
    }
  }
  // One mesh for each square of BRIDGE.JOIN metres, so that what is behind the rider or far down the hill is not drawn; a square
  // whose bridges are the same as before keeps its mesh. One square a call at least, until `until`; true: all of them are done
  join(until = Infinity) {
    const at = new Map();
    for (const b of this.list) if (b.geo && b.geo.pos.length) { const k = ck(Math.floor((b.x0 + b.x1) / 2 / BRIDGE.JOIN), Math.floor((b.z0 + b.z1) / 2 / BRIDGE.JOIN)); let a = at.get(k); if (!a) at.set(k, (a = [])); a.push(b.geo); }
    for (const [k, m] of this.meshes) { const a = at.get(k); if (a && a.length === m.userData.of.length && a.every((g, i) => g === m.userData.of[i])) at.delete(k); else if (!a) this.lose(k, m); }
    let some = false;
    for (const [k, of] of at) {
      if (some && performance.now() > until) return false; some = true; const old = this.meshes.get(k); if (old) this.lose(k, old);
      const n = of.reduce((s, g) => s + g.pos.length, 0), all = {}, cast = []; for (const f of ['pos', 'col', 'nrm', 'wood']) all[f] = new Float32Array(n);
      let o = 0; for (const g of of) { for (const f in all) all[f].set(g[f], o); cast.push({ start: o / 3, count: g.pos.length / 3, ...ballOf(g.pos, 0, g.pos.length / 3) }); o += g.pos.length; }
      const m = castNear(new THREE.Mesh(timberMesh(all), this.mat ||= timberLook()));
      m.geometry.userData.parts = cast; m.userData.of = of; m.userData.far = BRIDGE.SEEN + 12 * Math.max(...cast.map((c) => c.r)); m.name = 'bridges'; m.castShadow = true; m.receiveShadow = true;
      this.meshes.set(k, m); this.root.add(m);
    }
    return true;
  }
  // those too far away to make out are not drawn: a longer one is seen from further off
  look(x, z) {
    if (!this.from || Math.hypot(x - this.from.x, z - this.from.z) > BRIDGE.MOVED) { this.from = { x, z }; if (this.list.some((b) => !b.geo && Math.hypot(b.cx - x, b.cz - z) < BRIDGE.BUILD + b.L)) this.dirty = true; }
    for (const m of this.meshes.values()) { const s = m.geometry.boundingSphere, d = Math.hypot(s.center.x - x, s.center.z - z) - s.radius; m.visible = d < m.userData.far * (m.visible ? 1.04 : 1); }
  }
  lose(k, m) { this.root.remove(m); m.geometry.dispose(); this.meshes.delete(k); }
  drop() { for (const [k, m] of this.meshes) this.lose(k, m); for (const m of this.planks.values()) this.root.remove(m); this.planks.clear(); }
  dispose() { this.drop(); if (this.plank) this.plank.dispose(); if (this.mat) this.mat.dispose(); }
}

// per-vertex normals of flat triangles (each triangle's own face normal)
export function flatNormals(pos) {
  const n = new Float32Array(pos.length);
  for (let k = 0; k < pos.length; k += 9) {
    const ax = pos[k + 3] - pos[k], ay = pos[k + 4] - pos[k + 1], az = pos[k + 5] - pos[k + 2];
    const bx = pos[k + 6] - pos[k], by = pos[k + 7] - pos[k + 1], bz = pos[k + 8] - pos[k + 2];
    let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const L = Math.hypot(x, y, z) || 1; x /= L; y /= L; z /= L;
    for (let j = 0; j < 9; j += 3) { n[k + j] = x; n[k + j + 1] = y; n[k + j + 2] = z; }
  }
  return n;
}

// What a bridge is put together from: corners, their colour, normal and `wood` (what the shader draws on them, WOODWORK):
// [along, across, kind]; metres, but across a deck -1 .. 1.
export const parts = () => ({ pos: [], col: [], nrm: [], wood: [] });
export function timberMesh(all) {
  const geo = new THREE.BufferGeometry();
  for (const [name, k] of [['position', 'pos'], ['color', 'col'], ['normal', 'nrm'], ['wood', 'wood']]) geo.setAttribute(name, new THREE.BufferAttribute(all[k] instanceof Float32Array ? all[k] : new Float32Array(all[k]), 3));
  geo.computeBoundingSphere(); return geo;
}
export const KIND = { TIMBER: 0, DECK: 1, STONE: 2, BARK: 3, HEWN: 4 };
const face = (g, P, c, shade, W, N = null) => {
  const at = g.pos.length; for (const p of P) g.pos.push(...p);
  g.nrm.push(...(N ? N.flat() : flatNormals(g.pos.slice(at)))); for (const w of W) { g.wood.push(...w); g.col.push(c.r * shade, c.g * shade, c.b * shade); }
};
const two = (q) => [q[0], q[1], q[2], q[0], q[2], q[3]];

// A box: centre (x, y, z), u = unit direction along (x, z), half sizes along u, across, up. Outward faces.
export function box(g, c, x, y, z, ux, uz, hl, hw, hh, shade = 1, kind = KIND.TIMBER, grade = 0) {
  const vx = -uz, vz = ux, P = [], M = [];
  for (const sy of [-1, 1]) for (const sv of [-1, 1]) for (const su of [-1, 1]) { P.push([x + ux * hl * su + vx * hw * sv, y + hh * sy + hl * su * grade, z + uz * hl * su + vz * hw * sv]); M.push([hl * su, hw * sv, hh * sy]); }
  // corners: index = (sy>0)*4 + (sv>0)*2 + (su>0); faces wound counter-clockwise from outside
  const F = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]], L = [0.55, 1, 0.8, 0.8, 0.7, 0.9];
  // stones lie in level courses: along the wall, and up it
  F.forEach((q, i) => face(g, two(q).map((k) => P[k]), c, shade * L[i], two(q).map((k) => (kind === KIND.STONE ? [i < 2 ? M[k][0] : i < 4 ? M[k][0] + 3.1 : M[k][1], i < 2 ? M[k][1] : M[k][2], kind] : [M[k][0], M[k][1] + M[k][2], kind]))));
}
// A round pole from A to B, r thick, with its two sawn ends (paler). Smooth normals: SIDES flats look round.
export const SIDES = 6;
export function pole(g, c, A, B, r, shade = 1, ends = true) {
  const d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], L = Math.hypot(...d), u = d.map((v) => v / L), flat = Math.hypot(u[0], u[2]);
  const e = flat > 1e-3 ? [-u[2] / flat, 0, u[0] / flat] : [1, 0, 0], f = [e[2] * u[1] - e[1] * u[2], e[0] * u[2] - e[2] * u[0], e[1] * u[0] - e[0] * u[1]];
  const out = (i) => { const a = (i / SIDES) * 2 * Math.PI, C = Math.cos(a), S = Math.sin(a); return [0, 1, 2].map((k) => e[k] * C + f[k] * S); }, at = (O, n) => O.map((v, k) => v + n[k] * r);
  for (let i = 0; i < SIDES; i++) {
    const n = out(i), m = out(i + 1), w = i * r, v = (i + 1) * r;
    face(g, two([at(A, n), at(A, m), at(B, m), at(B, n)]), c, shade, two([[0, w, 0], [0, v, 0], [L, v, 0], [L, w, 0]]), two([n, m, m, n]));
    if (ends && i > 0 && i < SIDES - 1) { const o = out(0); face(g, [at(A, o), at(A, m), at(A, n)], c, shade * 1.5, [[0, 0, 0], [0, 0, 0], [0, 0, 0]]); face(g, [at(B, o), at(B, n), at(B, m)], c, shade * 1.5, [[0, 0, 0], [0, 0, 0], [0, 0, 0]]); }
  }
}
// Boards laid side by side along a line: row(i) = { x, y, z, a } its middle and metres along, for i = 0 .. n; half as wide as
// hw, THICK. The boards, their gaps and ends are drawn by the shader: as separate boxes the gaps, 2.5 cm wide, made a comb of
// flickering stripes a few metres off.
export const THICK = 0.05;
export function boards(g, c, row, n, ux, uz, hw) {
  const vx = -uz, vz = ux, K = KIND.DECK, at = (r, s, dy = 0) => [r.x + vx * hw * s, r.y + dy, r.z + vz * hw * s];
  for (let i = 0; i < n; i++) {
    const p = row(i), q = row(i + 1);
    face(g, two([at(p, -1), at(p, 1), at(q, 1), at(q, -1)]), c, 1, two([[p.a, -1, K], [p.a, 1, K], [q.a, 1, K], [q.a, -1, K]]));
    face(g, two([at(p, 1, -THICK), at(p, -1, -THICK), at(q, -1, -THICK), at(q, 1, -THICK)]), c, 0.45, two([[p.a, 1, K], [p.a, -1, K], [q.a, -1, K], [q.a, 1, K]]));
    for (const s of [-1, 1]) { const Q = [at(p, s, -THICK), at(p, s), at(q, s), at(q, s, -THICK)], W = [[p.a, s, K], [p.a, s, K], [q.a, s, K], [q.a, s, K]]; face(g, two(s < 0 ? Q : Q.reverse()), c, 0.75, two(s < 0 ? W : W.reverse())); }
  }
}

// What the shader draws on it. STEP: a board and its gap; GAP: the share of it the gap is; COURSE: m high a row of stones,
// LONG: m a stone; MUD: how much of the way riders' tyres have browned the middle.
export const WOODWORK = { STEP: BRIDGE.PLANK + BRIDGE.GAP, GAP: BRIDGE.GAP / (BRIDGE.PLANK + BRIDGE.GAP), COURSE: 0.21, LONG: 0.42, JOINT: 0.09, MUD: 0.45, RAGGED: 0.12, SOIL: [0.13, 0.085, 0.05], MOSS: [0.1, 0.13, 0.05] };
// a hewn trunk (src/logs.js): m from one cut across its flat to the next, and the share of that it is wide
export const HEWN = { CUT: 0.13, WIDE: 0.16 };
// the share of a pixel w wide (in boards) at x that is gap (JS twin of the shader's line): exact at any distance, so it never flickers
export const gapShare = (x, w, G = WOODWORK.GAP) => { const I = (v) => Math.floor(v) * G + Math.min(v - Math.floor(v), G); return (I(x + w / 2) - I(x - w / 2)) / w; };
// planks and poles, and the stones they rest on; mud on them is no smoother than on the trail
export const timberLook = () => wettenAs(bridgeMaterial(), 'wood', undefined, 'wood', `if (vWood.z > 1.5 && vWood.z < 2.5) ${partOf('rock', '1.0')}`);
const MOSSY = [0.1, 0.125, 0.043];   // linear: moss on a trunk
export function bridgeMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true }), f2 = (v) => v.toFixed(3), W = WOODWORK, v3 = (v) => `vec3(${v.map(f2).join(', ')})`;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.barkMap = BARK_U; sh.uniforms.mossK = MOSS_U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 wood;\nvarying vec3 vWood;\nvarying float vMossy;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWood = wood; vMossy = normal.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWood; varying float vMossy; uniform mediump sampler2DArray barkMap; uniform float mossK;
      float bh(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      float bn(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); return mix(mix(bh(i), bh(i + vec2(1, 0)), f.x), mix(bh(i + vec2(0, 1)), bh(i + vec2(1, 1)), f.x), f.y); }
      vec2 gapI(vec2 v) { vec2 i = floor(v); return i * ${f2(W.GAP)} + min(v - i, ${f2(W.GAP)}); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec2 q = vWood.xy; vec2 pw = max(fwidth(q), vec2(1e-4));
        if (vWood.z > 3.5) {
          // hewn flat with an axe and a saw: pale wood, its grain along it, a cut across every hand's breadth for the tyres, mud down the middle
          float s = abs(q.y), px = pw.x / ${f2(HEWN.CUT)}, c = q.x / ${f2(HEWN.CUT)} + (bn(vec2(q.x * 3.0, q.y * 2.0)) - 0.5) * 0.3, e = abs(fract(c) - 0.5) * 2.0;
          float cut = mix(${f2(HEWN.WIDE)}, 1.0 - smoothstep(${f2(HEWN.WIDE)} - px, ${f2(HEWN.WIDE)} + px, 1.0 - e), clamp(1.6 - 2.0 * px, 0.0, 1.0));
          float gw = pw.y * 22.0, grain = (bn(vec2(q.x * 1.1, q.y * 6.0)) - 0.5) * 0.5; if (gw < 1.4) grain += (bn(vec2(q.x * 2.3, q.y * 22.0)) - 0.5) * min(1.4 - gw, 1.0);
          diffuseColor.rgb *= (1.0 + 0.5 * grain) * (1.0 - 0.5 * cut);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))) * vec3(1.06, 1.03, 1.0), 0.35);
          float mud = (1.0 - smoothstep(0.2, 0.9, s + (bn(vec2(q.x * 1.7, q.y * 2.0)) - 0.5) * 0.7)) * (0.5 + 0.9 * bn(vec2(q.x * 9.0, q.y * 7.0)));
          diffuseColor.rgb = mix(diffuseColor.rgb, ${v3(W.SOIL)}, ${f2(W.MUD)} * clamp(mud, 0.0, 1.0));
        } else if (vWood.z > 2.5) {
          // its bark: the painted sheet the trees wear (src/bark-paint.js), here and there come off down to the grey wood, moss on top of it
          vec2 uv = vec2(q.y, q.x); vec4 bark = texture(barkMap, vec3(uv * vec2(${BARKS.M.map((v) => f2(1 / v)).join(', ')}), ${BARKS.FURROWS}.0)); float patches = bn(vec2(q.y * 1.6, q.x * 0.7) + 11.0), off = patches + (bark.r - 0.5) * 0.16, bare = smoothstep(0.8, 0.83, off);
          diffuseColor.rgb = mix(diffuseColor.rgb * (${f2(BARK.TONE[0])} + ${f2(BARK.TONE[1])} * bark.r) * (1.0 - 0.6 * smoothstep(0.74, 0.8, off)), vec3(0.215, 0.185, 0.145) * (0.5 + 0.9 * bark.r), bare);
          float cushion = bn(vec2(q.y * 7.0, q.x * 5.0) + 3.0), moss = mossK * smoothstep(0.3, 0.55, 0.5 * vMossy + (patches - 0.5) * 0.6 + (cushion - 0.5) * 0.45 + (bark.r - 0.5) * 0.4 + 0.2);
          diffuseColor.rgb = mix(diffuseColor.rgb, ${v3(MOSSY)} * (0.5 + 0.7 * cushion) * (0.4 + 1.2 * bark.r), moss);
          diffuseColor.rgb *= mix(0.3, 1.0, smoothstep(-0.95, 0.15, vMossy));   // little light gets in under it
        } else if (vWood.z > 1.5) {
          // stones laid dry, each its own grey, dark joints between them, moss in the joints
          float row = floor(q.y / ${f2(W.COURSE)}), h = bh(vec2(row, 7.0)), sx = q.x / ${f2(W.LONG)} * (0.75 + 0.6 * h) + h * 9.0 + (bn(q * 7.0) - 0.5) * 0.16, col = floor(sx);
          vec2 f = abs(vec2(sx - col, q.y / ${f2(W.COURSE)} + (bn(q.yx * 7.0 + 3.0) - 0.5) * 0.2 - row) - 0.5), e = pw / vec2(${f2(W.LONG)}, ${f2(W.COURSE)});
          float joint = max(smoothstep(0.5 - ${f2(W.JOINT)} * 0.5 - e.x, 0.5, f.x), smoothstep(0.5 - ${f2(W.JOINT)} - e.y, 0.5, f.y));
          diffuseColor.rgb *= 0.62 + 0.5 * bh(vec2(col, row)) + 0.3 * (bn(q * 23.0) - 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, ${v3(W.MOSS)} * 0.35, joint * 0.85);
        } else {
          float deck = step(0.5, vWood.z), x = q.x / ${f2(W.STEP)}, w = pw.x / ${f2(W.STEP)}, i = floor(x), near = clamp(1.5 - 2.0 * w, 0.0, 1.0) * deck, own = bh(vec2(i, 3.0));
          if (deck > 0.5 && abs(q.y) > 1.0 + ${f2(W.RAGGED)} * mix(0.5, bh(vec2(i, q.y > 0.0 ? 17.0 : 23.0)), near)) discard;   // split boards: each as long as it came off the block
          // the grain runs along a pole, and across the deck along each board
          vec2 gr = deck > 0.5 ? vec2(q.y * 1.3 + own * 31.0, q.x * 62.0) : vec2(q.x * 1.9, q.y * 48.0); float gw = deck > 0.5 ? pw.x * 62.0 : pw.y * 48.0;
          float grain = (bn(gr * vec2(1.7, 0.23)) - 0.5) * 0.8; if (gw < 1.4) grain += (bn(gr) - 0.5) * min(1.4 - gw, 1.0);
          diffuseColor.rgb *= 1.0 + 0.42 * grain + 0.42 * near * (own - 0.5);
          // silvered by the weather, some boards more than others
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))) * vec3(1.08, 1.04, 1.0), 0.28 + 0.3 * near * bh(vec2(i, 11.0)));
          if (deck > 0.5) {
            float mud = (1.0 - smoothstep(0.15, 0.75, abs(q.y) + (bn(vec2(q.x * 1.7, q.y * 2.0)) - 0.5) * 0.7)) * (0.6 + 0.8 * bn(vec2(q.x * 9.0, q.y * 11.0)));
            diffuseColor.rgb = mix(diffuseColor.rgb, ${v3(W.SOIL)}, ${f2(W.MUD)} * clamp(mud, 0.0, 1.0));
            vec2 g = gapI(vec2(x + 0.5 * w, x - 0.5 * w)); diffuseColor.rgb *= 1.0 - 0.88 * (g.x - g.y) / w;
          }
        }
      }`);
  };
  m.customProgramCacheKey = () => 'dirtline-bridge4';
  return m;
}

const WOOD = new THREE.Color('#9c7f60'), BEAM = new THREE.Color('#4f3a28'), RAIL = new THREE.Color('#93745a'), STONE = new THREE.Color('#8c8a84');
// beams and rails follow the deck in 1 m pieces when it arches, in one piece when it's straight
export const pieces = (b) => (b.arch > 0.01 ? Math.max(2, Math.ceil(b.L / 1)) : 1);
// a ramp is so many pieces, and its foot goes SINK m into the trail: level with it, the two would flicker through each other
export const RAMPS = 4, SINK = 0.06;
const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export function bridgeMesh(b, ground, base = ground) {
  const g = parts(), ux = (b.x1 - b.x0) / b.L, uz = (b.z1 - b.z0) / b.L, vx = -uz, vz = ux, m = pieces(b);
  const P = (t, s) => [b.x0 + ux * t * b.L + vx * s, b.z0 + uz * t * b.L + vz * s];
  // the deck, and the approach ramps: boards from the trail up to it, the same curve the wheels follow (Bridges.at)
  const deck = (i) => { const [x, z] = P(i / m, 0); return { x, y: deckY(b, i / m), z, a: i / m * b.L }; };
  boards(g, WOOD, deck, m, ux, uz, b.hw);
  for (const end of [0, 1]) {
    const e = end ? b.yb : b.ya, ramp = (i) => {
      const k = i / RAMPS, d = k * BRIDGE.RAMP, [x, z] = P(end ? 1 + d / b.L : -d / b.L, 0), f = base(x, z) ?? e - BRIDGE.DECK;
      return { x, y: Math.max(f, e + (f - e) * k * k * (3 - 2 * k)) - SINK * k * k * k, z, a: end ? b.L + d : -d };
    };
    boards(g, WOOD, end ? ramp : (i) => ramp(RAMPS - i), RAMPS, ux, uz, b.hw - 0.1);
  }
  // stringers under the planks, following the deck (and its arch)
  for (let i = 0; i < m; i++) {
    const t = (i + 0.5) / m;
    for (const s of [-(b.hw - 0.25), b.hw - 0.25]) { const [x, z] = P(t, s); box(g, BEAM, x, deckY(b, t) - THICK - 0.14, z, ux, uz, b.L / m / 2 + 0.01, 0.08, 0.14, 1, KIND.TIMBER, deckGrade(b, t)); }
  }
  // stone abutments at the banks, down into the ground
  for (const t of [0.04, 0.96]) {
    const [x, z] = P(t, 0), f = ground(x, z) ?? deckY(b, t) - 0.6, top = deckY(b, t) - 0.33, bot = Math.min(f, top) - 0.4;
    box(g, STONE, x, (top + bot) / 2, z, ux, uz, 0.35, b.hw + 0.12, Math.max(0.05, (top - bot) / 2), 0.9 + 0.2 * rnd(b.cz + t), KIND.STONE);
  }
  // a line of poles along the deck, s across and h up, one a piece of it
  const line = (s, h, r) => { for (let i = 0; i < m; i++) { const [A, B] = [i / m, (i + 1) / m].map((t) => { const [x, z] = P(t, s); return [x, deckY(b, t) + h, z]; }); pole(g, RAIL, A, B, r, 0.9 + 0.2 * rnd(s + h + b.cx), i === 0 || i === m - 1); } };
  if (b.L >= BRIDGE.RAIL_LEN || b.river) {
    // handrails: posts every ~1.5 m, a top rail and a mid rail, both sides
    const k = Math.max(2, Math.round(b.L / 1.5));
    for (const s of [-b.hw + 0.05, b.hw - 0.05]) {
      for (let i = 0; i <= k; i++) { const t = i / k, [x, z] = P(t, s), y = deckY(b, t); pole(g, BEAM, [x, y - THICK, z], [x, y + 1.03, z], 0.06, 1 + 0.4 * rnd(i + s)); }
      line(s, 0.95, 0.045); line(s, 0.5, 0.038);
    }
  } else for (const s of [-b.hw + 0.08, b.hw - 0.08]) line(s, 0.07, 0.085);   // wheel guards: a low log along each edge
  return g;
}

// A winding deck (src/ladders.js): boards across the trail's curve, on two poles, on posts. b.ragged: how far the ends of its split
// boards stick out, a share of its half width (the shader cuts each at its own length: WOODWORK), 0 for sawn ones; b.rails: with handrails
export const DECKED = { POST: 2.4, R: 0.07, LOG: 0.085, BRACE: 0.75, IN: 0.16, RAIL: [0.95, 0.5] };
const SPLIT = new THREE.Color('#a58a68');
// where its posts stand, m along: none in the way of a trail that runs under it (src/overpass.js), a pair to either side of that
export function clearOf(S, over) { if (!over) return S; const open = (s) => over.every((c) => Math.abs(s - c.s) > c.free - 0.01); return [...S.filter((s) => open(s) && over.every((c) => Math.abs(Math.abs(s - c.s) - c.free) > 0.8)), ...over.flatMap((c) => [c.s - c.free, c.s + c.free]).filter(open)].sort((a, b) => a - b); }
export function deckMesh(b, ground) {
  const g = parts(), P = b.path, n = P.length, D = DECKED, out = 1 + (b.ragged || 0), K = KIND.DECK, wood = b.ragged ? SPLIT : WOOD;
  const at = (i, s, dy = 0) => [P[i].x - P[i].dz * b.hw * s, b.y[i] + dy, P[i].z + P[i].dx * b.hw * s];
  // anywhere along it, metres from its start and across
  const spot = (s, o) => { let i = 0; while (i + 2 < n && P[i + 1].s < s) i++; const t = (s - P[i].s) / (P[i + 1].s - P[i].s), m = (f) => P[i][f] * (1 - t) + P[i + 1][f] * t; return [m('x') - m('dz') * o, b.y[i] * (1 - t) + b.y[i + 1] * t, m('z') + m('dx') * o]; };
  for (let i = 0; i + 1 < n; i++) {
    const a = P[i].s, c = P[i + 1].s;
    face(g, two([at(i, -out), at(i, out), at(i + 1, out), at(i + 1, -out)]), wood, 1, two([[a, -out, K], [a, out, K], [c, out, K], [c, -out, K]]));
    face(g, two([at(i, out, -THICK), at(i, -out, -THICK), at(i + 1, -out, -THICK), at(i + 1, out, -THICK)]), wood, 0.42, two([[a, out, K], [a, -out, K], [c, -out, K], [c, out, K]]));
    for (const s of [-1, 1]) { const Q = [at(i, s, -THICK), at(i, s), at(i + 1, s), at(i + 1, s, -THICK)], W = [[a, s, K], [a, s, K], [c, s, K], [c, s, K]]; face(g, two(s < 0 ? Q : Q.reverse()), wood, 0.7, two(s < 0 ? W : W.reverse())); }
  }
  const o = b.hw - D.IN, down = THICK + D.LOG, k = Math.max(1, Math.round(b.L / (b.beam || 2))), len = b.L / k;
  for (const s of [-1, 1]) for (let i = 0; i < k; i++) { const A = spot(i * len, s * o), B = spot((i + 1) * len, s * o); A[1] -= down; B[1] -= down; pole(g, BEAM, A, B, D.LOG, 1.25 + 0.3 * rnd(i + s + b.cx), i === 0 || i === k - 1); }
  // posts in pairs, a brace across the tall ones
  const m = Math.max(1, Math.round((b.L - 1) / (b.every || D.POST))), stand = clearOf(Array.from({ length: m + 1 }, (_, i) => 0.5 + (b.L - 1) * i / m), b.over);
  for (const [i, s] of stand.entries()) {
    const F = [-1, 1].map((e) => { const p = spot(s, e * (o + D.LOG + D.R * 0.6)), f = ground(p[0], p[2]); return [p, f == null ? p[1] - 0.6 : f]; }); if (F.every(([p, f]) => p[1] - f < 0.2)) continue;
    F.forEach(([p, f], e) => pole(g, BEAM, [p[0], Math.min(f, p[1]) - 0.3, p[2]], [p[0], p[1] + (b.rails ? D.RAIL[0] + 0.08 : b.posts && i % 2 === 0 ? b.posts : -THICK - 0.01), p[2]], D.R, 1.1 + 0.4 * rnd(i * 3 + e + b.cz)));
    const [[p, f], [q, h]] = F; if (!b.posts && Math.min(p[1] - f, q[1] - h) > D.BRACE) { const [u, v] = i & 1 ? [p, q] : [q, p], [fu] = i & 1 ? [f] : [h]; pole(g, BEAM, [u[0], fu + 0.12, u[2]], [v[0], v[1] - THICK - 0.12, v[2]], D.R * 0.6, 1.2); }
  }
  if (b.rails) for (const s of [-1, 1]) for (const [j, h] of D.RAIL.entries()) for (let i = 0; i < k; i++) { const A = spot(i * len, s * (o + D.LOG)), B = spot((i + 1) * len, s * (o + D.LOG)); A[1] += h; B[1] += h; pole(g, RAIL, A, B, j ? 0.036 : 0.044, 0.9 + 0.2 * rnd(s + h + b.cx), i === 0 || i === k - 1); }
  return g;
}

// A see-saw: its plank, lying level along x with the top of its middle at 0, and what it turns on: an axle between two trestles
const SEEN_PLANK = 260, SAW = { BEAM: 0.37, R: 0.055, OUT: 0.13, SPREAD: 0.42, AXLE: 0.045 };   // m; BEAM: share of its length the beams under it reach to either side (their ends stay off the ground)
export function plankParts() {
  const g = parts(), L = SEESAW.LONG, hw = SEESAW.HALF; boards(g, SPLIT, (i) => ({ x: (i - 0.5) * L, y: 0, z: 0, a: i * L }), 1, 1, 0, hw);
  for (const s of [-1, 1]) { face(g, two(s < 0 ? [[-L / 2, -THICK, hw], [-L / 2, -THICK, -hw], [-L / 2, 0, -hw], [-L / 2, 0, hw]].reverse() : [[L / 2, -THICK, hw], [L / 2, -THICK, -hw], [L / 2, 0, -hw], [L / 2, 0, hw]]), BEAM, 1.3, two([[0, 0, 0], [0.8, 0, 0], [0.8, 0.05, 0], [0, 0.05, 0]])); pole(g, BEAM, [-L * SAW.BEAM, -THICK - SAW.R, s * (hw - 0.12)], [L * SAW.BEAM, -THICK - SAW.R, s * (hw - 0.12)], SAW.R, 1.3); }
  return g;
}
export function standMesh(b, ground) {
  const g = parts(); if (b.none) return g; const p = b.path[1], y = b.pivot - THICK - 2 * SAW.R - SAW.AXLE, at = (u, c, h) => [p.x + p.dx * u - p.dz * c, h, p.z + p.dz * u + p.dx * c], w = b.hw + SAW.OUT;
  pole(g, BEAM, at(0, -w - 0.1, y), at(0, w + 0.1, y), SAW.AXLE, 0.8);
  for (const s of [-1, 1]) for (const e of [-1, 1]) { const q = at(e * SAW.SPREAD, s * w, 0), f = ground(q[0], q[2]); pole(g, BEAM, [q[0], (f == null ? b.pivot - b.high : f) - 0.25, q[2]], at(-e * 0.07, s * (w + e * 0.05), y + 0.12), 0.06, 1.15 + 0.3 * rnd(s + 2 * e + b.cx)); }
  return g;
}

// A log ride (src/logs.js): the trunk, round but for the flat hewn along its top, its bark on, sawn off at both ends, the stubs of its boughs;
// and a ramp of split boards on two poles up to either end
const TRUNK = { SIDES: 11, STEP: 1.1, LUMP: 0.045, STUBS: 5, STUB: [0.1, 0.3] }, SKIN = new THREE.Color('#8a7360'), HEART = new THREE.Color('#b8976b');
export function logMesh(b, ground) {
  const g = parts(); if (b.none) return g; const P = b.path, n = P.length, s0 = b.ramp, s1 = b.L - b.ramp, hw = b.hw, p0 = P[0], ux = p0.dx, uz = p0.dz, N = TRUNK.SIDES;
  const yAt = (s) => { let i = 0; while (i + 2 < n && P[i + 1].s < s) i++; const t = (s - P[i].s) / (P[i + 1].s - P[i].s); return b.y[i] * (1 - t) + b.y[i + 1] * t; }, at = (s, o, y) => [p0.x + ux * s - uz * o, y, p0.z + uz * s + ux * o];
  // round it from one edge of the flat to the other, the long way: its middle hangs under the flat
  const k = Math.max(4, Math.round(b.trunk / TRUNK.STEP)), rings = []; for (let i = 0; i <= k; i++) {
    const s = s0 + b.trunk * i / k, r = thickAt(b, s), y = yAt(s), from = Math.acos(flatOf(r) / r), R = []; for (let j = 0; j <= N; j++) {
      const a = from + (2 * Math.PI - 2 * from) * j / N, edge = j === 0 || j === N, lump = edge ? 1 : 1 + (rnd(j * 7 + b.cx) - 0.5) * 2 * TRUNK.LUMP + (rnd(j * 3 + i * 5 + b.cz) - 0.5) * TRUNK.LUMP, o = Math.sin(a) * r * lump, h = Math.cos(a) * r * lump;
      R.push({ p: at(s, o, y - flatOf(r) + h), n: [-uz * Math.sin(a), Math.cos(a), ux * Math.sin(a)], w: [s, a * 0.38, KIND.BARK] }); } rings.push({ s, y, R, c: at(s, 0, y - flatOf(r)) });
  }
  const quad = (Q, c, shade) => face(g, two(Q).map((q) => q.p), c, shade, two(Q).map((q) => q.w), two(Q).map((q) => q.n));
  for (let i = 0; i < k; i++) {
    const A = rings[i], B = rings[i + 1]; for (let j = 0; j < N; j++) quad([A.R[j], A.R[j + 1], B.R[j + 1], B.R[j]], SKIN, 1);
    const top = (q, o) => ({ p: at(q.s, o * hw, q.y), n: [0, 1, 0], w: [q.s, o, KIND.HEWN] }); quad([top(A, -1), top(A, 1), top(B, 1), top(B, -1)], SPLIT, 1.08);
  }
  // its sawn ends, the rings of its years round the middle
  for (const [q, d] of [[rings[0], -1], [rings[k], 1]]) { const m = [ux * d, 0, uz * d], rim = q.R; for (let j = 0; j <= N; j++) { const a = rim[j], e = rim[(j + 1) % (N + 1)], T = [q.c, a.p, e.p]; if (d < 0) T.reverse(); const R = thickAt(b, q.s); face(g, T, HEART, 0.9, (d < 0 ? [R, R, 0] : [0, R, R]).map((v) => [0.3, v * 0.7, KIND.TIMBER]), [m, m, m]); } }
  // stubs, sawn off short, on the sides and below
  for (let i = 0; i < TRUNK.STUBS; i++) {
    const s = s0 + b.trunk * (0.12 + 0.76 * (i + rnd(i + b.cz)) / TRUNK.STUBS), r = thickAt(b, s), y = yAt(s) - flatOf(r), e = i % 2 ? 1 : -1, a = e * (1.75 + 0.6 * rnd(i * 5 + b.cx)), l = r + TRUNK.STUB[0] + (TRUNK.STUB[1] - TRUNK.STUB[0]) * rnd(i * 11 + b.cz) * (e === -b.side ? 0.3 : 1);
    pole(g, SKIN, at(s, Math.sin(a) * r * 0.7, y + Math.cos(a) * r * 0.7), at(s + 0.08, Math.sin(a) * l, y + Math.cos(a) * l), 0.035 + 0.03 * rnd(i * 3 + b.cx), 1.1);
  }
  // the ramps
  for (const far of [0, 1]) {
    let q = P.map((p, i) => ({ ...p, y: b.y[i] })).filter((p) => (far ? p.s >= s1 : p.s <= s0)); const e = { ...at2(at, far ? s1 : s0), dx: ux, dz: uz, s: far ? s1 : s0, y: yAt(far ? s1 : s0) };
    if (far) { if (q[0].s - s1 > 0.05) q = [e, ...q]; else q[0] = e; } else if (s0 - q[q.length - 1].s > 0.05) q = [...q, e]; else q[q.length - 1] = e;
    const path = q.map((p) => ({ ...p, s: p.s - q[0].s })), m = deckMesh({ path, y: q.map((p) => p.y), hw: hw + 0.03, L: path[path.length - 1].s, ragged: 0.12, cx: b.cx + far, cz: b.cz, every: 1.5 }, ground); for (const f of ['pos', 'col', 'nrm', 'wood']) for (const v of m[f]) g[f].push(v);
  }
  return g;
}
const at2 = (at, s) => { const [x, , z] = at(s, 0, 0); return { x, z }; };
