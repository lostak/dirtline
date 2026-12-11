// Trails, ski runs and lifts from OpenStreetMap (Overpass JSON), in the local frame.
// Pure module: parsing, difficulty, a spatial index for "nearest trail", and trail features (jumps, rollers).
import { closestOnSeg, hashStr, rng } from './geo.js';

export const DIFF = [
  { id: 0, label: 'Easy', color: '#36c46a' },
  { id: 1, label: 'Intermediate', color: '#3b8cff' },
  { id: 2, label: 'Difficult', color: '#20242c' },
  { id: 3, label: 'Expert', color: '#0b0b0f' },
  { id: 4, label: 'Pro line', color: '#ff6a1a' },
];
export const UNRATED = { id: -1, label: 'Unrated', color: '#c9a27a' };

const RIDE_LIFTS = new Set(['chair_lift', 'gondola', 'cable_car', 'mixed_lift', 'funicular']);

// Difficulty 0..4 from MTB / piste tags, or -1 when nothing says.
export function difficulty(tags = {}) {
  const num = (v) => { const m = /^\s*(\d)/.exec(v || ''); return m ? Number(m[1]) : null; };
  const imba = num(tags['mtb:scale:imba']);
  if (imba != null) return [0, 0, 1, 2, 3][Math.min(4, imba)];
  const s = num(tags['mtb:scale:dh'] ?? tags['mtb:scale']);
  if (s != null) return [0, 1, 2, 3, 4, 4, 4][Math.min(6, s)];
  const p = tags['piste:difficulty'];
  if (p) return { novice: 0, easy: 0, intermediate: 1, advanced: 2, expert: 3, freeride: 4, extreme: 4 }[p] ?? -1;
  return -1;
}

export function isGravity(tags = {}, name = '') {
  if (tags['mtb:scale:dh'] != null) return true;
  if (/^(downhill|freeride|gravity|dirt_jump|enduro)$/.test(tags['mtb:type'] || '')) return true;
  // lift-served bike park trails: open to paying riders, usually one-way downhill
  if (tags.bicycle === 'customers' && (tags.oneway === 'yes' || tags['mtb:oneway'] === 'yes')) return true;
  return /\b(bike ?park|flow|jump|dh|downhill|freeride|berm)/i.test(name);
}

// Overpass query for everything a ride area needs, around a point.
export function areaQuery(lat, lon, radius) {
  const a = `(around:${radius},${lat.toFixed(5)},${lon.toFixed(5)})`;
  return `[out:json][timeout:40];(
    way["highway"~"^(path|track|bridleway|cycleway|footway)$"]["mtb:scale"]${a};
    way["highway"~"^(path|track|bridleway|cycleway|footway)$"]["mtb:scale:imba"]${a};
    way["highway"~"^(path|track|bridleway|cycleway|footway)$"]["mtb:scale:dh"]${a};
    way["highway"~"^(path|track|bridleway)$"]["bicycle"~"^(designated|yes|permissive)$"]${a};
    way["highway"~"^(path|track|bridleway)$"]["mtb"~"^(yes|designated)$"]${a};
    way["highway"="path"]${a};
    way["highway"="track"]["tracktype"!~"grade1"]${a};
    relation["route"="mtb"]${a};
    way["piste:type"="downhill"]${a};
    way["aerialway"]${a};
  );out geom tags qt 25000;`;
}

// Parse Overpass elements into { trails, lifts } in local coords. frame.toLocal(lat, lon) -> {x, z}.
export function parseArea(elements, frame) {
  const routeOf = new Map();  // way id -> mtb route relation tags
  for (const el of elements) {
    if (el.type !== 'relation' || !el.tags || el.tags.route !== 'mtb') continue;
    for (const m of el.members || []) if (m.type === 'way') routeOf.set(m.ref, el.tags);
  }
  const trails = [], lifts = [], seen = new Set();
  const addWay = (id, tags, geom, route) => {
    if (!geom || geom.length < 2 || seen.has(id)) return;
    seen.add(id);
    const pts = geom.map((g) => frame.toLocal(g.lat, g.lon));
    if (tags.aerialway) {
      if (tags.aerialway === 'station' || tags.aerialway === 'pylon' || tags.aerialway === 'zip_line') return;
      lifts.push({ id: `way/${id}`, name: tags.name || liftLabel(tags.aerialway), type: tags.aerialway, rideable: RIDE_LIFTS.has(tags.aerialway) && tags.bicycle !== 'no', pts, len: polyLen(pts) });
      return;
    }
    const run = tags['piste:type'] === 'downhill' && !tags.highway;
    const mtbTagged = !!(route || tags['mtb:scale'] || tags['mtb:scale:imba'] || tags['mtb:scale:dh'] || /^(yes|designated)$/.test(tags.mtb || '') || /^(designated|customers)$/.test(tags.bicycle || '') || tags['mtb:type']);
    if (!run && /^(no|dismount)$/.test(tags.bicycle || '') && !mtbTagged) return;
    const kind = run ? 'run' : mtbTagged ? 'mtb' : tags.highway === 'track' ? 'track' : 'path';
    const name = tags.name || tags['piste:name'] || (route && route.name) || tags.ref || '';
    let diff = difficulty(tags);
    if (diff < 0 && route) diff = difficulty(route);
    const closedLoop = pts.length > 3 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z) < 2;
    if (run && closedLoop) return;   // run areas (polygons) aren't lines to ride
    trails.push({
      id: `way/${id}`, name, kind, diff, gravity: kind === 'mtb' && isGravity(tags, name),
      width: kind === 'track' ? 3 : run ? 6 : tags.highway === 'cycleway' ? 2.2 : 1.3,
      oneway: tags.oneway === 'yes' || tags['mtb:oneway'] === 'yes' || tags['piste:type'] === 'downhill',
      pts, len: polyLen(pts), tags,
    });
  };
  for (const el of elements) {
    if (el.type === 'way') addWay(el.id, el.tags || {}, el.geometry, routeOf.get(el.id));
    else if (el.type === 'relation' && el.tags && el.tags.route === 'mtb') {
      for (const m of el.members || []) if (m.type === 'way' && m.geometry) addWay(m.ref, { highway: 'path' }, m.geometry, el.tags);
    }
  }
  return { trails, lifts };
}

function liftLabel(t) { return ({ chair_lift: 'Chairlift', gondola: 'Gondola', cable_car: 'Cable car', mixed_lift: 'Chair/gondola', funicular: 'Funicular', drag_lift: 'Drag lift', t_bar: 'T-bar', j_bar: 'J-bar', platter: 'Platter', rope_tow: 'Rope tow', magic_carpet: 'Magic carpet' })[t] || 'Lift'; }

export function polyLen(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); return L; }

// Grid index over trail segments for nearest-trail queries.
export class TrailIndex {
  constructor(trails, cell = 40) {
    this.cell = cell; this.trails = trails; this.map = new Map();
    trails.forEach((t, ti) => {
      for (let i = 1; i < t.pts.length; i++) {
        const a = t.pts[i - 1], b = t.pts[i];
        const x0 = Math.floor(Math.min(a.x, b.x) / cell), x1 = Math.floor(Math.max(a.x, b.x) / cell);
        const z0 = Math.floor(Math.min(a.z, b.z) / cell), z1 = Math.floor(Math.max(a.z, b.z) / cell);
        for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
          const k = cx * 73856093 ^ cz * 19349663;
          let arr = this.map.get(k); if (!arr) this.map.set(k, (arr = []));
          arr.push(ti, i);
        }
      }
    });
  }
  // nearest trail segment within maxD metres: { trail, seg, t, dist, dir:{x,z} } or null
  nearest(x, z, maxD = 15, filter = null) {
    const c = this.cell, r = Math.ceil(maxD / c);
    const cx0 = Math.floor(x / c), cz0 = Math.floor(z / c);
    let best = null, bestScore = Infinity;
    const max2 = maxD * maxD;
    for (let cx = cx0 - r; cx <= cx0 + r; cx++) for (let cz = cz0 - r; cz <= cz0 + r; cz++) {
      const arr = this.map.get(cx * 73856093 ^ cz * 19349663); if (!arr) continue;
      for (let k = 0; k < arr.length; k += 2) {
        const t = this.trails[arr[k]], i = arr[k + 1];
        if (filter && !filter(t)) continue;
        const a = t.pts[i - 1], b = t.pts[i];
        const q = closestOnSeg(x, z, a.x, a.z, b.x, b.z);
        if (q.d2 > max2) continue;
        // prefer bike trails when two are about equally close
        const score = (q.d2 + 1) * (t.kind === 'mtb' ? 0.6 : t.kind === 'run' ? 1.5 : 1);
        if (score >= bestScore) continue;
        bestScore = score;
        const L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        best = { trail: t, seg: i, t: q.t, dist: Math.sqrt(q.d2), x: q.x, z: q.z, dir: { x: (b.x - a.x) / L, z: (b.z - a.z) / L } };
      }
    }
    return best;
  }
}

// Distance along a trail of the projection of (x, z): used for run progress.
export function progressAlong(trail, x, z) {
  let best = Infinity, at = 0, acc = 0;
  for (let i = 1; i < trail.pts.length; i++) {
    const a = trail.pts[i - 1], b = trail.pts[i];
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    const q = closestOnSeg(x, z, a.x, a.z, b.x, b.z);
    if (q.d2 < best) { best = q.d2; at = acc + q.t * L; }
    acc += L;
  }
  return { at, dist: Math.sqrt(best) };
}

// Point and direction at arc length s along a polyline.
export function pointAt(pts, s) {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    if (acc + L >= s || i === pts.length - 1) {
      const t = L > 0 ? Math.min(1, Math.max(0, (s - acc) / L)) : 0;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: L ? (b.x - a.x) / L : 1, dz: L ? (b.z - a.z) / L : 0, seg: i };
    }
    acc += L;
  }
  const p = pts[pts.length - 1] || { x: 0, z: 0 };
  return { x: p.x, z: p.z, dx: 1, dz: 0, seg: 1 };
}

// ---------- trail features: tabletops and rollers built along bike trails ----------
// Profile height (m) of a feature at along-coordinate a (centre 0).
export function featureProfile(f, a) {
  const half = f.len / 2;
  if (a <= -half || a >= half) return 0;
  if (f.kind === 'roller') { const t = (a + half) / f.len; return f.h * Math.sin(Math.PI * t) ** 2; }
  // tabletop: concave kicker, flat deck, mirrored landing (rideable both ways)
  const ramp = f.ramp, deck = f.len - 2 * ramp;
  const u = a + half;
  if (u < ramp) { const t = u / ramp; return f.h * t * t; }
  if (u < ramp + deck) return f.h;
  const t = (f.len - u) / ramp; return f.h * t * t;
}

export function featureHeight(f, x, z) {
  const rx = x - f.x, rz = z - f.z;
  const a = rx * f.dx + rz * f.dz, b = Math.abs(-rx * f.dz + rz * f.dx);
  if (b > f.halfW + 1.6) return 0;
  const p = featureProfile(f, a);
  if (!p) return 0;
  const fall = b <= f.halfW ? 1 : 1 - (b - f.halfW) / 1.6;
  return p * fall * fall * (3 - 2 * fall);
}

// Place features along bike trails, seeded by trail id so a trail always gets the same line.
export function planFeatures(trails) {
  const out = [];
  for (const t of trails) {
    if (t.kind !== 'mtb' || t.len < 60) continue;
    const r = rng(hashStr(t.id));
    const gravity = t.gravity || t.diff >= 2;
    let s = 25 + r() * 30;
    while (s < t.len - 25) {
      const p = pointAt(t.pts, s);
      // skip tight corners: compare direction a few metres either side
      const p0 = pointAt(t.pts, s - 6), p1 = pointAt(t.pts, s + 6);
      const turn = Math.abs(Math.atan2(p0.dx * p1.dz - p0.dz * p1.dx, p0.dx * p1.dx + p0.dz * p1.dz));
      if (turn < 0.35) {
        const table = gravity && r() < 0.6;
        const f = table
          ? { kind: 'table', h: 1.1 + r() * 0.8, ramp: 3.4 + r() * 1.2, len: 0, halfW: 1.4 }
          : { kind: 'roller', h: 0.35 + r() * 0.35, len: 5 + r() * 3, halfW: 1.1 };
        if (table) f.len = 2 * f.ramp + 2.5 + r() * 3;
        Object.assign(f, { x: p.x, z: p.z, dx: p.dx, dz: p.dz, trail: t.id });
        out.push(f);
        s += f.len + (gravity ? 35 + r() * 50 : 60 + r() * 90);
      } else s += 8;
    }
  }
  return out;
}

export class FeatureIndex {
  constructor(features, cell = 32) {
    this.cell = cell; this.map = new Map(); this.list = features;
    for (const f of features) {
      const R = f.len / 2 + f.halfW + 2;
      for (let cx = Math.floor((f.x - R) / cell); cx <= Math.floor((f.x + R) / cell); cx++)
        for (let cz = Math.floor((f.z - R) / cell); cz <= Math.floor((f.z + R) / cell); cz++) {
          const k = cx * 73856093 ^ cz * 19349663;
          let a = this.map.get(k); if (!a) this.map.set(k, (a = [])); a.push(f);
        }
    }
  }
  height(x, z) {
    const a = this.map.get(Math.floor(x / this.cell) * 73856093 ^ Math.floor(z / this.cell) * 19349663);
    if (!a) return 0;
    let h = 0;
    for (const f of a) { const v = featureHeight(f, x, z); if (v > h) h = v; }
    return h;
  }
}
