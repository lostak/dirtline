// Trails, ski runs and lifts from OpenStreetMap (Overpass JSON), in the local frame.
// Pure module: parsing, difficulty, a spatial index for "nearest trail", and trail features (jumps, rollers).
import { WIDE, laneFrom } from './city.js';
import { ownFeatures, wallAmong, inTheWay, wallFrom, piecesFrom } from './pieces.js';
import { segD2, hashStr, rng } from './geo.js';
import { bendAll } from './bends.js';
import { HIP, along as onHip, hipsOn } from './hips.js';
import { wallOf } from './wallride.js';
import { DROP, before, dropProfile, edgeOf, may, reach, shape } from './drops.js';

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

// A bike park's line that the map has as a cycle path, with nothing to say it is for mountain bikes (half the lines of Leogang, Winterberg and
// Schladming, missing here until Jan 2 2027): not paved, and one-way, closed to walkers, for the park's guests, or named like one. What is left are
// the cycle paths of towns and valleys
const HARD = '^(asphalt|paved|concrete|concrete:plates|concrete:lanes|paving_stones|sett|cobblestone|metal)$', LINE = '(line|downhill|jump|flow|shred|pump ?track)( |$)', hard = new RegExp(HARD), line = new RegExp(LINE, 'i');
export const isLine = (tags, name = '') => tags.highway === 'cycleway' && !hard.test(tags.surface || '') && !/^(no|dismount)$/.test(tags.bicycle || '') && (tags.oneway === 'yes' || tags.foot === 'no' || /^(no|customers|permit)$/.test(tags.access || '') || tags.bicycle === 'customers' || line.test(name));

// A bike trail the map calls a plain path (the whole bike park of Silver Star, every trail of Pisgah, missing here as bike trails until Jan 2 2027):
// one with a name that bikes are allowed on or a bike route runs over and that is no town path (paved, graded or groomed for skiing), one named a bike trail, or one that its bike park
// or riding area lists by that name (KNOWN: where the map has no more than the name; [names, imba, the park's own downhill lines]). A name that is a bike trail is one over all its length, bridges too
export const KNOWN = [
  { lat: 50.36, lon: -119.06, km: 9, of: [[['Paradise', 'Challenger'], 1, true], [['Comet Trail', 'Super Star', 'SuperStar', 'Jedi Mind Trick', 'Shazam', 'Flow'], 2, true], [['Rockstar', 'Pipe Dream', 'PS Walk The Line', 'LTG', 'Snake Pit', 'Double Dog', "Dog's Downhill"], 3, true]] },   // Silver Star
  { lat: 51.28, lon: -117.05, km: 16, of: [[["Devil's Disco"], 3, true], [['Buzz'], 0, false]] },   // Kicking Horse and Golden
  { lat: 50.11, lon: -122.97, km: 16, of: [[['Lord of the Squirrels', 'Cut Yer Bars', 'Cut Yer Bars Middle', 'Emerald Forest', 'Emerald Forest 2', "A River Runs Through It/Bart's Dark Trail"], 0, false]] },   // Whistler
  { lat: 49.72, lon: -123.14, km: 14, of: [[['Bonsai', 'Bonsai North'], 0, false]] },   // Squamish
  { lat: 42.61, lon: -72.87, km: 8, of: [[['E. Stranged Moose'], 2, true]] },   // Thunder Mountain
];
const TOWN = /^(gravel|fine_gravel|compacted|pebblestone|woodchips|boardwalk)$/, NAMED = /\b(mountain ?bike|mtb|bike (trail|loop|park)|downhill trail)\b/i;
const plainPath = (g) => g.highway === 'path' && !!g.name && !/^(no|dismount)$/.test(g.bicycle || '') && !/^(no|private)$/.test(g.access || '') && !hard.test(g.surface || '') && !/nordic/.test(g['piste:type'] || '');
export const isRidden = (g) => plainPath(g) && !TOWN.test(g.surface || '') && (/^(yes|permissive)$/.test(g.bicycle || '') || NAMED.test(g.name));
// the names of the paths here that are bike trails (of: the routes over each way, routesOf) -> what else is known of each, as tags
export function riddenNames(elements, lat, lon, of = null) {
  const out = new Map(); for (const e of elements) { const g = e.tags; if (!g || e.type === 'relation') continue; const r = of && of.get(e.id); if (r && plainPath(g) && !TOWN.test(g.surface || '')) out.set(g.name, Object.fromEntries(['mtb:scale', 'mtb:scale:imba', 'mtb:scale:dh', 'mtb:type'].filter((k) => r.tags[k]).map((k) => [k, r.tags[k]]))); else if (isRidden(g) && !out.has(g.name)) out.set(g.name, {}); }
  for (const k of KNOWN) if (Math.hypot((lat - k.lat) * 111.2, (lon - k.lon) * 111.3 * Math.cos(k.lat * Math.PI / 180)) < k.km) for (const [names, imba, park] of k.of) for (const n of names) out.set(n, { ...(imba && { 'mtb:scale:imba': String(imba) }), ...(park && { 'mtb:type': 'downhill' }) });
  return out;
}

// Overpass query for everything a ride area needs, around a point. Ways with their shape; of the bike routes which ways they run over ("out tags"
// leaves that out: until Jan 2 2027 no trail anywhere got the name of its route, and the parks of the Alps were networks nobody could pick a trail of).
export function areaQuery(lat, lon, radius) {
  const a = `(around:${radius},${lat.toFixed(5)},${lon.toFixed(5)})`;
  return `[out:json][timeout:40];(
    way["highway"~"^(path|track|bridleway|cycleway|footway)$"]["mtb:scale"]${a};
    way["highway"~"^(path|track|bridleway|cycleway|footway)$"]["mtb:scale:imba"]${a};
    way["highway"~"^(path|track|bridleway|cycleway|footway)$"]["mtb:scale:dh"]${a};
    way["highway"~"^(cycleway|footway)$"]["mtb"~"^(yes|designated)$"]${a};
    way["highway"~"^(cycleway|footway)$"]["mtb:type"]${a};
    way["highway"="cycleway"]["oneway"="yes"]["surface"!~"${HARD}"]${a};
    way["highway"="cycleway"]["foot"="no"]["surface"!~"${HARD}"]${a};
    way["highway"="cycleway"]["access"~"^(no|customers|permit)$"]["surface"!~"${HARD}"]${a};
    way["highway"="cycleway"]["bicycle"="customers"]${a};
    way["highway"="cycleway"]["name"~"${LINE}",i]["surface"!~"${HARD}"]${a};
    way["highway"~"^(path|track|bridleway)$"]["bicycle"~"^(designated|yes|permissive)$"]${a};
    way["highway"~"^(path|track|bridleway)$"]["mtb"~"^(yes|designated)$"]${a};
    way["highway"="path"]${a};
    way["highway"="track"]["tracktype"!~"grade1"]${a};
    way["piste:type"="downhill"]${a};
    way["aerialway"]${a};
  );out geom tags qt 25000;
  relation["route"="mtb"]${a};out body qt 400;`;
}

// Which bike route a way without a name of its own goes by, where several run over it: a park's downhill piste before an enduro before a tour, and
// the shorter one (fewer ways) before one across half a country
const SORT = { downhill: 0, freeride: 0, dirt_jump: 0, enduro: 1 }, waysOf = (el) => el.ways || (el.members || []).filter((m) => m.type === 'way').map((m) => m.ref);
export function routesOf(elements) {
  const of = new Map(); for (const el of elements) {
    if (el.type !== 'relation' || !el.tags || el.tags.route !== 'mtb') continue; const ways = waysOf(el), q = [SORT[el.tags['mtb:type']] ?? 2, el.tags.name ? 0 : 1, ways.length, Number(el.id) || 0];
    for (const w of ways) { const o = of.get(w); if (!o || (q[0] - o.q[0] || q[1] - o.q[1] || q[2] - o.q[2] || q[3] - o.q[3]) < 0) of.set(w, { q, tags: el.tags }); }
  }
  return of;
}
// Parse Overpass elements into { trails, lifts } in local coords. frame.toLocal(lat, lon) -> {x, z}.
export function parseArea(elements, frame) {
  const routeOf = routesOf(elements), ridden = riddenNames(elements, frame.lat0, frame.lon0, routeOf);   // way id -> the tags of the bike route over it
  const trails = [], lifts = [], spans = [], seen = new Set();   // spans: bridges told of apart from the way they are on (src/osmtiles.js)
  const addWay = (id, tags, geom, over) => {
    if (!geom || geom.length < 2 || seen.has(id)) return;
    seen.add(id);
    const pts = geom.map((g) => frame.toLocal(g.lat, g.lon));
    if (tags.aerialway) {
      if (tags.aerialway === 'station' || tags.aerialway === 'pylon' || tags.aerialway === 'zip_line') return;
      lifts.push({ id: `way/${id}`, name: tags.name || liftLabel(tags.aerialway), type: tags.aerialway, rideable: RIDE_LIFTS.has(tags.aerialway) && tags.bicycle !== 'no', pts, len: polyLen(pts) });
      return;
    }
    const run = tags['piste:type'] === 'downhill' && !tags.highway;
    // (a way with a name of its own keeps it: isRidden; a forest road under a tour stays a road)
    const route = over && !run && tags.highway !== 'track' && !tags.name && !tags['piste:name'] && !tags.ref && !/^(no|dismount)$/.test(tags.bicycle || '') ? over.tags : null;
    const rated = !!(route || tags['mtb:scale'] || tags['mtb:scale:imba'] || tags['mtb:scale:dh'] || /^(yes|designated)$/.test(tags.mtb || '') || tags['mtb:type']), more = !rated && !run && plainPath(tags) && !/^designated$/.test(tags.bicycle || '') && ridden.get(tags.name), late = !rated && (!!more || isLine(tags, tags.name || tags['piste:name'])); if (more) tags = { ...tags, ...more };
    const mtbTagged = rated || late || (tags.highway !== 'cycleway' && /^(designated|customers)$/.test(tags.bicycle || ''));
    if (!run && /^(no|dismount)$/.test(tags.bicycle || '') && !mtbTagged) return;
    const kind = run ? 'run' : mtbTagged ? 'mtb' : tags.highway === 'track' ? 'track' : 'path';
    const name = tags.name || tags['piste:name'] || (route && (route.name || route.ref)) || tags.ref || '';
    let diff = difficulty(tags);
    if (diff < 0 && route) diff = difficulty(route);
    const closedLoop = pts.length > 3 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z) < 2;
    if (run && closedLoop) return;   // run areas (polygons) aren't lines to ride
    trails.push({
      id: `way/${id}`, name, kind, diff, gravity: kind === 'mtb' && (isGravity(tags, tags['dirtline:drawn'] ? '' : name) || !!route && isGravity(route)), ...(route ? { via: true } : {}), ...(late ? { late: true } : {}),   // (via: its name is its route's; late: known here only since Jan 2 2027, src/daily.js)
     
      width: tags['dirtline:lane'] ? WIDE : kind === 'track' ? 3 : run ? 6 : tags.highway === 'cycleway' ? 2.2 : tags['dirtline:jumps'] && tags['mtb:type'] ? 2 : 1.3,
      oneway: tags.oneway === 'yes' || tags['mtb:oneway'] === 'yes' || tags['piste:type'] === 'downhill',
      pts, len: polyLen(pts), tags, ...(tags['dirtline:jumps'] ? { build: tags['dirtline:jumps'].split(' ').map(Number) } : {}), ...(tags['dirtline:lane'] ? { lane: laneFrom(tags['dirtline:lane']) } : {}), ...(tags['dirtline:pieces'] != null ? { own: piecesFrom(tags['dirtline:pieces']) } : {}),   // a made-up trail says what is built on it (src/funmaps.js, src/pieces.js)
    });
  };
  for (const el of elements) {
    if (el.type === 'span' && el.geometry && el.geometry.length > 1) { const pts = el.geometry.map((g) => frame.toLocal(g.lat, g.lon)); spans.push({ id: `span/${el.id}`, kind: el.tags.highway === 'track' ? 'track' : 'path', tags: el.tags, pts, len: polyLen(pts), width: el.tags.highway === 'track' ? 3 : 1.3 }); }
    else if (el.type === 'way') addWay(el.id, el.tags || {}, el.geometry, routeOf.get(el.id));
    else if (el.type === 'relation' && el.tags && el.tags.route === 'mtb') {
      for (const m of el.members || []) if (m.type === 'way' && m.geometry) addWay(m.ref, { highway: 'path' }, m.geometry, { tags: el.tags });
    }
  }
  for (const t of bendAll(trails)) t.len = polyLen(t.pts);
  return { trails, lifts, spans };
}

function liftLabel(t) { return ({ chair_lift: 'Chairlift', gondola: 'Gondola', cable_car: 'Cable car', mixed_lift: 'Chair/gondola', funicular: 'Funicular', drag_lift: 'Drag lift', t_bar: 'T-bar', j_bar: 'J-bar', platter: 'Platter', rope_tow: 'Rope tow', magic_carpet: 'Magic carpet' })[t] || 'Lift'; }

export function polyLen(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); return L; }

// Grid index over trail segments for nearest-trail queries.
export class TrailIndex {
  constructor(trails, cell = 20) {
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
  // the trails that pass one of these features built on another trail, as far as a square of the index tells
  passing(features) {
    const c = this.cell, out = new Set();
    for (const f of features) {
      const R = reach(f) + f.halfW + 2, x1 = Math.floor((f.x + R) / c), z1 = Math.floor((f.z + R) / c);
      for (let cx = Math.floor((f.x - R) / c); cx <= x1; cx++) for (let cz = Math.floor((f.z - R) / c); cz <= z1; cz++) { const arr = this.map.get(cx * 73856093 ^ cz * 19349663); if (arr) for (let k = 0; k < arr.length; k += 2) { const t = this.trails[arr[k]]; if (t.id !== f.trail) out.add(t); } }
    }
    return out;
  }
  // nearest trail segment within maxD metres: { trail, seg, t, dist, dir:{x,z} } or null
  nearest(x, z, maxD = 15, filter = null) {
    // (a stretch lies in every square its box touches, so the squares within maxD hold all there is. Asked for every tree, tuft and stone:
    // it looks at the squares it must, one or two mostly, and builds nothing before it is sure)
    const c = this.cell, xa = Math.floor((x - maxD) / c), xb = Math.floor((x + maxD) / c), za = Math.floor((z - maxD) / c), zb = Math.floor((z + maxD) / c);
    let best = null, bT = null, bI = 0, bU = 0, bD = 0, bestScore = Infinity;
    const max2 = maxD * maxD;
    for (let cx = xa; cx <= xb; cx++) for (let cz = za; cz <= zb; cz++) {
      const arr = this.map.get(cx * 73856093 ^ cz * 19349663); if (!arr) continue;
      for (let k = 0; k < arr.length; k += 2) {
        const t = this.trails[arr[k]], i = arr[k + 1], a = t.pts[i - 1], b = t.pts[i], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz;
        let u = L2 > 0 ? ((x - a.x) * dx + (z - a.z) * dz) / L2 : 0; u = u < 0 ? 0 : u > 1 ? 1 : u;
        const ex = x - (a.x + dx * u), ez = z - (a.z + dz * u), d2 = ex * ex + ez * ez; if (d2 > max2 || (d2 + 1) * 0.6 > bestScore) continue;
        // prefer bike trails when two are about equally close
        const score = (d2 + 1) * (t.kind === 'mtb' ? 0.6 : t.kind === 'run' ? 1.5 : 1);
        if (score > bestScore || (filter && !filter(t))) continue;
        if (score === bestScore && (arr[k] > bT || (arr[k] === bT && i >= bI))) continue;   // (at the corner of two stretches: the earlier one, wherever you ask from)
        bestScore = score; bT = arr[k]; bI = i; bU = u; bD = d2;
      }
    }
    if (bT !== null) { const t = this.trails[bT], a = t.pts[bI - 1], b = t.pts[bI], L = Math.hypot(b.x - a.x, b.z - a.z) || 1; best = { trail: t, seg: bI, t: bU, dist: Math.sqrt(bD), x: a.x + (b.x - a.x) * bU, z: a.z + (b.z - a.z) * bU, dir: { x: (b.x - a.x) / L, z: (b.z - a.z) / L } }; }
    // which way it goes there: that of the stretch in its middle, turning evenly into the next one's (from one stretch to the next it jumped)
    if (best) {
      const P = best.trail.pts, i = best.seg, k = best.t < 0.5 ? i - 1 : i + 1, w = Math.abs(best.t - 0.5); if (k > 0 && k < P.length && w > 0) {
        const a = P[k - 1], b = P[k], L = Math.hypot(b.x - a.x, b.z - a.z), d = best.dir; if (L > 0) { const x = d.x * (1 - w) + (b.x - a.x) / L * w, z = d.z * (1 - w) + (b.z - a.z) / L * w, m = Math.hypot(x, z); if (m > 0.2) best.dir = { x: x / m, z: z / m }; }
      }
    }
    return best;
  }
}

// Distance along a trail of the projection of (x, z): used for run progress.
export function progressAlong(trail, x, z) {
  // (asked every frame, of trails with thousands of points: the running lengths are kept and nothing is made on the way)
  const pts = trail.pts, c = cumOf(pts).a; let best = Infinity, at = 0, a = pts[0];
  for (let i = 1; i < pts.length; i++) {
    const b = pts[i], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz; let t = l2 > 0 ? ((x - a.x) * dx + (z - a.z) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = x - a.x - dx * t, ez = z - a.z - dz * t, d2 = ex * ex + ez * ez; if (d2 < best) { best = d2; at = c[i - 1] + t * (c[i] - c[i - 1]); } a = b;
  }
  return { at, dist: Math.sqrt(best) };
}

// The stretches of a line within r of (x, z), as [first point, last point] pairs in `out`: what the small map has to draw.
// By boxes of STRETCH points, made once a line: a park has 60 000 points, the circle a few hundred.
const STRETCH = 24, BOXES = new WeakMap();
export function stretchesNear(pts, x, z, r, out = []) {
  let B = BOXES.get(pts); out.length = 0;
  if (!B || B.n !== pts.length) {
    B = { n: pts.length, b: [] };
    for (let i = 0; i < pts.length - 1; i += STRETCH) { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (let k = i; k <= Math.min(i + STRETCH, pts.length - 1); k++) { const p = pts[k]; a = Math.min(a, p.x); b = Math.max(b, p.x); c = Math.min(c, p.z); d = Math.max(d, p.z); } B.b.push(a, b, c, d); }
    BOXES.set(pts, B);
  }
  for (let k = 0; k < B.b.length; k += 4) {
    if (x < B.b[k] - r || x > B.b[k + 1] + r || z < B.b[k + 2] - r || z > B.b[k + 3] + r) continue;
    const i = k / 4 * STRETCH, e = Math.min(i + STRETCH, pts.length - 1); if (out.length && out[out.length - 1] === i) out[out.length - 1] = e; else out.push(i, e);
  }
  return out;
}
// how far along the line its point i is
export const alongAt = (pts, i) => cumOf(pts).a[i];

// Point and direction at arc length s along a polyline. The running lengths are kept per polyline (checked
// against its length and last point), so a walk along a trail is a binary search a step, not a scan from
// the start: planFeatures was quadratic and cost ~0.3 s of a phone's load (Dec 18). Same numbers as a scan.
const CUM = new WeakMap();
function cumOf(pts) {
  const n = pts.length, last = pts[n - 1];
  let c = CUM.get(pts);
  if (c && c.n === n && c.lx === last.x && c.lz === last.z) return c;
  const a = new Float64Array(n);
  for (let i = 1; i < n; i++) a[i] = a[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  c = { a, n, lx: last.x, lz: last.z };
  CUM.set(pts, c);
  return c;
}
// pointAt's direction only, written into o (no allocation: the berm search asks it thousands of times)
const DA = { dx: 1, dz: 0 }, DB = { dx: 1, dz: 0 };
export function dirAt(pts, s, o) {
  if (pts.length < 2) { const p = pointAt(pts, s); o.dx = p.dx; o.dz = p.dz; return o; }
  const c = cumOf(pts).a, n = pts.length;
  let lo = 1, hi = n - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (c[m] >= s) hi = m; else lo = m + 1; }
  const a = pts[lo - 1], b = pts[lo], L = Math.hypot(b.x - a.x, b.z - a.z);   // the same arithmetic as pointAt
  o.dx = L ? (b.x - a.x) / L : 1; o.dz = L ? (b.z - a.z) / L : 0;
  return o;
}
// the same for whoever walks along a line: s never goes back, so the stretch is found from the last one on, and the answer is written over the last
export function walker(pts) {
  const c = cumOf(pts).a, n = pts.length, o = { x: 0, z: 0, dx: 1, dz: 0, seg: 1 }; let i = 1;
  return (s) => { while (i < n - 1 && c[i] < s) i++; const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.z - a.z), t = L > 0 ? Math.min(1, Math.max(0, (s - c[i - 1]) / L)) : 0; o.x = a.x + (b.x - a.x) * t; o.z = a.z + (b.z - a.z) * t; o.dx = L ? (b.x - a.x) / L : 1; o.dz = L ? (b.z - a.z) / L : 0; o.seg = i; return o; };
}
export function pointAt(pts, s) {
  if (pts.length >= 2) {
    const c = cumOf(pts).a, n = pts.length;
    // first i in 1..n-1 whose running length reaches s, else the last segment
    let lo = 1, hi = n - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (c[m] >= s) hi = m; else lo = m + 1; }
    const i = lo, a = pts[i - 1], b = pts[i], acc = c[i - 1];
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    const t = L > 0 ? Math.min(1, Math.max(0, (s - acc) / L)) : 0;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: L ? (b.x - a.x) / L : 1, dz: L ? (b.z - a.z) / L : 0, seg: i };
  }
  const p = pts[pts.length - 1] || { x: 0, z: 0 };
  return { x: p.x, z: p.z, dx: 1, dz: 0, seg: 1 };
}

// Riding on from (x, z), headed yaw, along the trail they are on: m -> { x, z, yaw } from there on, as far to its side as they were.
// null: on no trail, or across it. For friends nothing is heard of for a moment (src/crew.js)
export function onward(index, x, z, yaw) {
  const n = index && index.nearest(x, z, 4, (t) => t.kind !== 'run'); if (!n || n.dist > n.trail.width / 2 + 1) return null;
  const pts = n.trail.pts, len = polyLen(pts), s0 = progressAlong(n.trail, x, z).at;
  // (the line's own corners are rounded off over two metres, and past its end it goes straight on)
  const spot = (s, off) => { const k = Math.max(0, Math.min(len, s)), q = pointAt(pts, k), b = pointAt(pts, k + 1), d = pointAt(pts, k - 1), L = Math.hypot(b.x - d.x, b.z - d.z) || 1, dx = (b.x - d.x) / L, dz = (b.z - d.z) / L; return { x: q.x - dz * off + dx * (s - k), z: q.z + dx * off + dz * (s - k), dx, dz }; };
  const a = spot(s0, 0), c = -Math.sin(yaw) * a.dx - Math.cos(yaw) * a.dz; if (Math.abs(c) < 0.8) return null;
  const dir = c > 0 ? 1 : -1, side = (z - a.z) * a.dx - (x - a.x) * a.dz, from = spot(s0, side);
  return (m) => { const q = spot(s0 + dir * m, side); return { x: q.x - from.x, z: q.z - from.z, yaw: Math.atan2(q.dz * from.dx * -1 + q.dx * from.dz, q.dx * from.dx + q.dz * from.dz) }; };
}

// the same by latitude and longitude, its z running north, as a friend's does (src/crew.js)
export function trailAhead(index, frame, lat, lon, yaw) { const l = frame.toLocal(lat, lon), on = onward(index, l.x, l.z, yaw); return on && ((m) => { const q = on(m); return { x: q.x, z: -q.z, yaw: q.yaw }; }); }

// ---------- trail features: tabletops and rollers built along bike trails ----------
// Profile height (m) of a feature at along-coordinate a (centre 0).
export function featureProfile(f, a) {
  const half = f.len / 2;
  if (a <= -half || a >= half) return 0;
  if (f.kind === 'drop') return dropProfile(f, a);
  if (f.kind === 'roller') { const t = (a + half) / f.len; return f.h * Math.sin(Math.PI * t) ** 2; }
  // tabletop: concave kicker, flat deck, mirrored landing (rideable both ways)
  const ramp = f.ramp, land = f.land || ramp, deck = f.len - ramp - land;   // (land: a kicker's landing, longer than its lip and one way only: src/pieces.js)
  const u = a + half;
  if (u < ramp) { const t = u / ramp; return f.h * t * t; }
  if (u < ramp + deck) return f.gap ? f.h - pit(f, a, deck) : f.h;
  const t = (f.len - u) / land; return f.h * t * t;
}

// Gap jumps: a tabletop whose deck was never filled in. Between the two lips is a pit you clear, or roll through when you are slow. TRAILS:
// the share of the trails with tabletops that have any; SHARE: of the tabletops on those, the first one never (you learn the way of a
// trail on it); DECK: m from lip to lip at least; LIP: m of flat ground left on top of each; DEEP: of the jump's height, at most; STEEP: how
// steep its sides may be, so that a tyre can climb out again
export const GAP = { TRAILS: 0.7, SHARE: 0.5, DECK: 3, LIP: 0.3, DEEP: 0.72, STEEP: 1.05 };
// how deep the k-th tabletop of a trail is dug out, m (0: not at all). By the trail's own name, as woodKind is; a deck of planks has no pit
export function gapDeep(trail, k, f) {
  const u = (s) => rng(hashStr(`${trail}/${s}`))(), deck = f.len - 2 * f.ramp;
  if (!k || f.wood === 1 || deck < GAP.DECK || u('gaps') >= GAP.TRAILS || u(k + 'gap') >= GAP.SHARE) return 0;
  return Math.min(GAP.DEEP * f.h, GAP.STEEP * (deck - 2 * GAP.LIP) / Math.PI);
}
function pit(f, a, deck) { const t = Math.abs(a) / (deck / 2 - GAP.LIP); return t < 1 ? f.gap * (0.5 + 0.5 * Math.cos(Math.PI * t)) : 0; }
// The gap jump cleared by a flight from p to q, or null: off one lip (or before it) and down past the other, over the pit and not beside it.
// SLACK: m short of a lip that still counts, half a wheel
export const SLACK = 0.35;
export function cleared(index, p, q) {
  for (const f of index.at((p.x + q.x) / 2, (p.z + q.z) / 2)) {
    if (!f.gap) continue; const lip = f.len / 2 - f.ramp - SLACK, of = (v) => { const x = v.x - f.x, z = v.z - f.z; return [x * f.dx + z * f.dz, z * f.dx - x * f.dz]; }, [a, b] = of(p), [c, d] = of(q);
    if (a * c < 0 && Math.min(Math.abs(a), Math.abs(c)) >= lip && Math.abs(b + (d - b) * a / (a - c)) <= f.halfW) return f;
  }
  return null;
}
// the gap jump or the drop you are riding at, dir a unit vector: its first lip AHEAD m on, or less; or null
export const AHEAD = [14, 30];
export function gapAhead(index, p, dir) {
  for (const s of [16, 26]) for (const f of index.at(p.x + dir.x * s, p.z + dir.z * s)) {
    const d = before(f, p, dir); if (d > AHEAD[0] && d < AHEAD[1]) return f;
    if (!f.gap) continue; const x = f.x - p.x, z = f.z - p.z, on = x * dir.x + z * dir.z - f.len / 2 + f.ramp; if (on > AHEAD[0] && on < AHEAD[1] && Math.abs(x * f.dz - z * f.dx) < 2 && Math.abs(dir.x * f.dx + dir.z * f.dz) > 0.9) return f;
  }
  return null;
}

// how far below the lip of a tabletop's take-off (or its landing's) a spot along it is, m: less than 0 on its deck. Rollers and berms have none: far below it, all of them (a berm
// more than BANKED: that is how the paint knows one)
export const BANKED = 15;
export const belowLip = (f, a) => (f.kind === 'table' ? Math.abs(a) - (f.len / 2 - (a > 0 && f.land || f.ramp)) : f.kind === 'drop' ? a - edgeOf(f) : f.kind === 'berm' ? BANKED + 5 : 9);
// is (x, z) on the side of a built one that grass has grown up on, clear of what is ridden? (planks have bare soil thrown up against them)
export const GROWN = { FROM: 1.2, BERM: 0.35 };
export function grownSide(f, x, z) {
  if (f.wood) return false;
  if (f.kind === 'berm') return Math.hypot(x - f.cx, z - f.cz) - f.R > f.w + GROWN.BERM;
  return Math.abs(f.ex === undefined ? -(x - f.x) * f.dz + (z - f.z) * f.dx : onHip(f, x, z)[1]) > f.halfW * GROWN.FROM;
}

// Berm: a banked wall on the outside of a corner, following the corner's circle (centre cx,cz, radius R).
// Height rises across the trail toward the outside, tops out just past the trail edge, then falls away.
export function bermHeight(f, x, z) {
  const ox = x - f.cx, oz = z - f.cz, d = Math.hypot(ox, oz);
  const b = d - f.R;                                  // + = outside of the turn
  const low = f.low ?? f.w;                            // (a wall ride begins further in than it is wide: src/wallride.js)
  if (b < -low || b > f.w + 1.5) return 0;
  let ang = Math.atan2(oz, ox) - f.a0;
  ang = ((ang + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  const t = Math.abs(ang * f.R) / (f.len / 2);
  if (t >= 1) return 0;
  const along = Math.cos(t * Math.PI / 2) ** 2;
  const across = b <= f.w ? ((b + low) / (low + f.w)) ** 2 : (1 - (b - f.w) / 1.5) ** 2;
  return f.h * along * across;
}

// Centre of the circle through three points (null when they're nearly in a line).
export function circleThrough(a, b, c) {
  const d = 2 * (a.x * (b.z - c.z) + b.x * (c.z - a.z) + c.x * (a.z - b.z));
  if (Math.abs(d) < 1e-6) return null;
  const a2 = a.x * a.x + a.z * a.z, b2 = b.x * b.x + b.z * b.z, c2 = c.x * c.x + c.z * c.z;
  const x = (a2 * (b.z - c.z) + b2 * (c.z - a.z) + c2 * (a.z - b.z)) / d;
  const z = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  return { x, z, R: Math.hypot(a.x - x, a.z - z) };
}

// base: the ground it stands on, so that a wooden one lies straight across it (without it: as over level ground); epoch: changes with it
export function featureHeight(f, x, z, base = null, epoch = 0) {
  if (f.kind === 'berm') return bermHeight(f, x, z);
  const rx = x - f.x, rz = z - f.z;
  let a = rx * f.dx + rz * f.dz, c = -rx * f.dz + rz * f.dx;
  if (f.ex !== undefined && rx * (f.dx + f.ex) + rz * (f.dz + f.ez) > 0) { a = rx * f.ex + rz * f.ez; c = -rx * f.ez + rz * f.ex; }   // (the far half of a hip: src/hips.js along)
  const b = Math.abs(c);
  if (b > f.halfW + 1.6) return 0;
  const p = featureProfile(f, a);
  if (!p) return 0;
  const fall = b <= f.halfW ? 1 : 1 - (b - f.halfW) / 1.6;
  if (f.wood) return Math.max(0, (p + (base ? deckLevel(f, a, c, p, base, epoch) : 0)) * fall * fall);   // soil thrown up against planks (src/woodjump.js): steep by them, long at the foot
  return p * fall * fall * (3 - 2 * fall);
}

// A deck of planks is straight from side to side, whatever the ground does under it: the bench cut for the trail, its rut, the hillside. It
// follows the slope across at the foot of a ramp, and higher up it is built nearly level: LEVEL of the slope is taken out, all of that
// from FULL m up. STEP: m along it between two looks at the ground
export const DECK = { STEP: 0.5, LEVEL: 0.75, FULL: 0.6, FOOT: 0.12 };
export function deckOf(f, base, epoch = 0) {
  if (f.deck && f.deck.epoch === epoch) return f.deck;
  const n = Math.ceil(f.len / DECK.STEP) + 1, w = f.halfW; let mid = new Float64Array(n), roll = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = f.len * (i / (n - 1) - 0.5), at = (b) => base(f.x + f.dx * a - f.dz * b, f.z + f.dz * a + f.dx * b), l = at(-w), r = at(w), m = (l + r) / 2, k = (r - l) / 2; let over = 0;
    for (const b of [-0.7, 0, 0.7]) over = Math.max(over, at(b) - m - k * b / w);   // (no ground comes through it)
    mid[i] = m + over; roll[i] = k * (1 - DECK.LEVEL * Math.min(1, featureProfile(f, a) / DECK.FULL));
  }
  const soft = (v) => v.map((x, i) => (v[Math.max(0, i - 1)] + 2 * x + v[Math.min(n - 1, i + 1)]) / 4);
  f.deck = { epoch, mid: soft(mid), roll: soft(roll) }; return f.deck;
}
// how much higher than the ground and the jump's own height p the deck is, a m along and b across; beyond its edges as at the edge
function deckLevel(f, a, b, p, base, epoch) {
  const d = deckOf(f, base, epoch), w = f.halfW, n = d.mid.length, u = Math.min(n - 1.001, Math.max(0, (a / f.len + 0.5) * (n - 1))), i = Math.floor(u), t = u - i, e = Math.max(-w, Math.min(w, b));
  const y = d.mid[i] * (1 - t) + d.mid[i + 1] * t + (d.roll[i] * (1 - t) + d.roll[i + 1] * t) * e / w;
  return (y - base(f.x + f.dx * a - f.dz * e, f.z + f.dz * a + f.dx * e)) * Math.min(1, p / DECK.FOOT);
}

// Some tabletops are built of wood (src/woodjump.js). TRAILS: the share of gravity trails somebody built any on; SHARE: of the
// tabletops on those; LIP: the share of them with only their take-off planked, the rest being dirt
export const WOOD = { TRAILS: 0.6, SHARE: 0.6, LIP: 0.45 };
// is the k-th tabletop of a trail wood? 0: dirt; 1: planked from end to end; 2: only its take-off. By the trail's own name,
// so every rider sees the same ones
export function woodKind(trail, k) {
  const u = (s) => rng(hashStr(`${trail}/${s}`))();
  return u('wood') >= WOOD.TRAILS || u(k) >= WOOD.SHARE ? 0 : u(k + 'lip') < WOOD.LIP ? 2 : 1;
}

// Place features along bike trails, seeded by trail id so a trail always gets the same line.
// how far a trail's line turns from 6 m before s to 6 m after, rad
export const turnAt = (pts, s) => { const a = dirAt(pts, s - 6, DA), b = dirAt(pts, s + 6, DB); return Math.abs(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz)); };
// the sharpest point of each of its corners: [m along it, rad it turns there]
export function* apexes(t) {
  for (let s = 14; s < t.len - 14;) {
    let best = s, bt = turnAt(t.pts, s); if (bt < 0.6) { s += 4; continue; }
    for (let q = s + 2; q < Math.min(t.len - 14, s + 14); q += 2) { const v = turnAt(t.pts, q); if (v > bt) { bt = v; best = q; } }
    yield [best, bt]; s = best + 16;
  }
}
// the berm in such a corner, or null: too tight or too wide for one, or crowded(x, z) by something else. r: luck, for its height
export function bermAt(t, s, turn, r, crowded = null) {
  const p = pointAt(t.pts, s), c = circleThrough(pointAt(t.pts, s - 6), p, pointAt(t.pts, s + 6)); if (!c || !(c.R > 4 && c.R < 26) || (crowded && crowded(p.x, p.z))) return null;
  return { kind: 'berm', h: (0.9 + r() * 0.5) * (t.build ? 1.4 : 1), w: t.build ? 1.7 : 1.3, R: c.R, cx: c.x, cz: c.z, a0: Math.atan2(p.z - c.z, p.x - c.x), x: p.x, z: p.z, dx: p.dx, dz: p.dz, len: Math.min(16, 6 + c.R * turn), halfW: 1.3 + 2.5, trail: t.id };
}
// A jump stands where there is a run at it: no tight bend in the metres before its ramp, nor where you come down. One that luck put just
// behind a hairpin moves along to where it is straight, a few metres on or back, and where the trail winds on and on nobody builds one.
// TURN: how much the trail may bend there over 12 m (rad); IN, OUT: m before and behind it; MOST: how far it may move, m
export const RUNUP = { TURN: 0.75, IN: 9, OUT: 5, MOST: 16 };
export const bendsNear = (t, s, len) => { let w = 0; for (let a = Math.max(7, s - len / 2 - RUNUP.IN); a <= Math.min(t.len - 7, s + len / 2 + RUNUP.OUT) && w <= RUNUP.TURN; a += 2) w = Math.max(w, turnAt(t.pts, a)); return w > RUNUP.TURN; };
export function roomFor(t, s, len, most) {
  if (!bendsNear(t, s, len)) return s; for (let d = 2; d <= most; d += 2) for (const q of [s + d, s - d]) if (q > 20 && q < t.len - 20 && !bendsNear(t, q, len)) return q; return null;
}
export function planFeatures(trails) {
  const out = [];
  // what's placed, by 14 m cell: a berm keeps 14 m from every other feature (a scan of the whole list per
  // corner made this quadratic, ~0.15 s at a big park on load)
  const NEAR = 14, grid = new Map(), cellOf = (x, z) => Math.floor(x / NEAR) * 73856093 ^ Math.floor(z / NEAR) * 19349663;
  const put = (f) => { const k = cellOf(f.x, f.z); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(f); out.push(f); };
  const crowded = (x, z) => {
    const cx = Math.floor(x / NEAR), cz = Math.floor(z / NEAR);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
      const a = grid.get(i * 73856093 ^ j * 19349663);
      if (a) for (const f of a) if (Math.hypot(f.x - x, f.z - z) < NEAR) return true;
    }
    return false;
  };
  for (const t of trails) {
    if (t.kind !== 'mtb' || t.len < 60) continue;
    const r = rng(hashStr(t.id));
    const gravity = t.gravity || t.diff >= 2;
    let s = 25 + r() * 30, tables = 0, rollers = 0;
    if (t.own) for (const f of ownFeatures(t)) put(f);   // (as somebody put them there, one by one: src/pieces.js)
    while (!t.own && s < t.len - 25) {
      const p = pointAt(t.pts, s);
      // skip tight corners: compare direction a few metres either side
      const p0 = pointAt(t.pts, s - 6), p1 = pointAt(t.pts, s + 6);
      const turn = Math.abs(Math.atan2(p0.dx * p1.dz - p0.dz * p1.dx, p0.dx * p1.dx + p0.dz * p1.dz));
      if (turn < 0.35) {
        const B = t.build, k = B && Math.min(1, s / t.len), table = gravity && (B ? r() >= B[4] : r() < 0.6), big = B ? (B[0] + (B[1] - B[0]) * k) * (0.92 + r() * 0.16) : 0;
        const f = B ? table ? { kind: 'table', h: big, ramp: Math.max(3.4, big * 2.75), len: 0, halfW: 1.9 } : { kind: 'roller', h: Math.min(0.8, big), len: 6 + r() * 3, halfW: 1.5 } : table
          ? { kind: 'table', h: 1.1 + r() * 0.8, ramp: 3.4 + r() * 1.2, len: 0, halfW: 1.4 }
          : { kind: 'roller', h: 0.35 + r() * 0.35, len: 5 + r() * 3, halfW: 1.1 };
        if (table) { f.len = 2 * f.ramp + (B ? 1 + big * (0.7 + r() * 0.5) : 2.5 + r() * 3); f.wood = woodKind(t.id, tables); f.gap = gapDeep(t.id, tables++, f); }
        const at = table ? roomFor(t, s, f.len, B ? Math.min(RUNUP.MOST, B[2] / 3) : RUNUP.MOST) : s, q = at === s || at == null ? p : pointAt(t.pts, at);
        Object.assign(f, { x: q.x, z: q.z, dx: q.dx, dz: q.dz, trail: t.id });
        if (!B && !table) f.step = may(t.id, rollers++, (m) => pointAt(t.pts, s + m));
        if (at != null) put(f);
        s += f.len + (B ? B[2] + (B[3] - B[2]) * k : gravity ? 35 + r() * 50 : 60 + r() * 90);
      } else s += 8;
    }
    // berms in the tighter corners of gravity trails
    if (t.lane || (t.build ? !t.gravity : !gravity)) continue;
    let k = 0; for (const [best, bt] of apexes(t)) {
      const f = bermAt(t, best, bt, r, crowded); if (!f) continue;
      if (t.own) { const size = wallAmong(t, Math.round(best)); if (size == null && inTheWay(t, best, f.len / 2)) continue; put(Object.assign(f, size == null ? null : wallFrom(t, f, best, size))); continue; }
      put(Object.assign(f, wallOf(f, k++, (w) => rng(hashStr(`${t.id}/${w}`))(), (m) => pointAt(t.pts, best + m))));   // (some are walls of planks: src/wallride.js)
    }
  }
  // hips, in the bends where neither stands (src/hips.js). Last, and by luck of their own: everything else stays where it was
  for (const t of trails) {
    if (t.kind !== 'mtb' || t.len < 60 || t.build || t.lane || !(t.gravity || t.diff >= 2)) continue;
    const free = (x, z) => { const cx = Math.floor(x / NEAR), cz = Math.floor(z / NEAR); for (let i = cx - 2; i <= cx + 2; i++) for (let j = cz - 2; j <= cz + 2; j++) for (const o of grid.get(i * 73856093 ^ j * 19349663) || []) if (Math.hypot(o.x - x, o.z - z) < HIP.ROOM) return false; return true; };
    const at = (s) => pointAt(t.pts, s); at.walk = () => walker(t.pts);
    for (const f of hipsOn(t, at, (k) => rng(hashStr(`${t.id}/${k}`))(), free)) put(f);
  }
  // (a drop needs the room round its roller for itself: src/drops.js)
  for (const f of out) if (f.step) {
    const cx = Math.floor(f.x / NEAR), cz = Math.floor(f.z / NEAR);
    for (let i = cx - 2; i <= cx + 2; i++) for (let j = cz - 2; j <= cz + 2; j++) for (const o of grid.get(i * 73856093 ^ j * 19349663) || []) if (o !== f && Math.hypot(o.x - f.x, o.z - f.z) < DROP.ROOM + o.len / 2) f.step = 0;
  }
  return out;
}

// What is built on one trail and stands in the way of another: a trail that starts on it, or crosses it where it climbs more
// than RISE m for every m along (a banked wall from behind, a jump from the side). Nobody would build there. trails: with their samples
export const WAY = { RISE: 0.3, START: 0.12, FROM: 6 };
// lines (a TrailIndex of them, if there is one): only the trails that come near something built on another are walked
export function blocking(trails, index, lines = null) {
  const bad = new Set(), of = lines && lines.passing(index.list);
  for (const t of trails) {
    if (t.kind === 'run' || (of && !of.has(t))) continue; const S = t.samples; if (!S) continue; let was = null, L = 0, qx = NaN, qz = NaN, near = null; const c = index.cell;
    for (let i = 0; i < S.length; i++) {
      const p = S[i], cx = Math.floor(p.x / c), cz = Math.floor(p.z / c); if (cx !== qx || cz !== qz) { qx = cx; qz = cz; near = index.at(p.x, p.z).filter((f) => f.trail !== t.id); }   // (nearly always none but its own)
      let now = null; if (!near.length) { was = null; continue; } if (i) L = Math.hypot(p.x - S[i - 1].x, p.z - S[i - 1].z);
      for (const f of near) {
        if (bad.has(f)) continue; const R = f.len / 2 + f.halfW + 2, dx = p.x - f.x, dz = p.z - f.z; if (f.step && dx * dx + dz * dz < (DROP.ROOM + DROP.CLEAR) ** 2) f.step = 0; if (dx * dx + dz * dz > R * R) continue;
        const h = featureHeight(f, p.x, p.z); (now ||= new Map()).set(f, h); const h0 = was ? was.get(f) ?? 0 : 0;
        if ((t.kind === 'mtb' && p.s < WAY.FROM && h > WAY.START) || (i && Math.abs(h - h0) > WAY.RISE * L)) bad.add(f);
      }
      was = now;
    }
  }
  return bad;
}

export class FeatureIndex {
  constructor(features, cell = 32) {
    this.cell = cell; this.map = new Map(); this.list = features;
    for (const f of features) {
      const R = reach(f) + f.halfW + 2;
      for (let cx = Math.floor((f.x - R) / cell); cx <= Math.floor((f.x + R) / cell); cx++)
        for (let cz = Math.floor((f.z - R) / cell); cz <= Math.floor((f.z + R) / cell); cz++) {
          const k = cx * 73856093 ^ cz * 19349663;
          let a = this.map.get(k); if (!a) this.map.set(k, (a = [])); a.push(f);
        }
    }
  }
  // the features that may reach (x, z)
  at(x, z) { const a = this.map.get(Math.floor(x / this.cell) * 73856093 ^ Math.floor(z / this.cell) * 19349663); if (!a) return []; if (this.land) for (const f of a) if (f.step) this.settle(f); return a; }
  // the ground is known (the Terrain they stand on says so): now a roller that may be a drop (src/drops.js) turns out to be one, or stays what
  // it is for good. Not before all the land it would stand on is in. land.fits(f): is nothing in its way, land.laid(f): it is one now
  settle(f) {
    const L = this.land; if (!L.whole(f.x, f.z, DROP.ROOM + 2)) return; if (!L.has(f.x, f.z)) return;
    const d = shape(f, (x, z) => L.ground(x, z)); f.step = 0; if (!d) return;
    const was = { ...f }; Object.assign(f, d); if (L.fits && !L.fits(f)) { Object.assign(f, was); delete f.run; delete f.face; return; } f.deck = null; if (L.laid) L.laid(f);
  }
  // may grass stand at (x, z)? Beside them, and on their grown sides
  // (more(x, z, base): m of what riders have set up there, src/world.js setPumps)
  grown(x, z) { if (this.more && this.more(x, z) > 0.02) return false; for (const f of this.at(x, z)) if (featureHeight(f, x, z) > 0.02 && !grownSide(f, x, z)) return false; return true; }
  height(x, z, base = null, epoch = 0) {
    const a = this.map.get(Math.floor(x / this.cell) * 73856093 ^ Math.floor(z / this.cell) * 19349663);
    let h = this.more ? this.more(x, z, base) : 0; if (!a) return h;
    for (const f of a) { if (f.step && this.land) this.settle(f); const v = featureHeight(f, x, z, base, epoch); if (v > h) h = v; }
    return h;
  }
}

// ---------- the tread: trails are built into the hillside, not painted on it ----------
// A trail on a side slope is benched: the tread is levelled across to a slight outslope (so water runs off
// and the bike doesn't slide down the fall line), raised on its downhill side with fill where the slope is
// steep, worn into a shallow rut by tyres, and blended back to the natural ground by a short shoulder.
// The raise never cuts below the natural ground across the tread, so the terrain mesh (a 5 m grid that can't
// show a 1.3 m bench) never pokes through the trail surface drawn on top.
export const TREAD = {
  OUT: 0.04,     // outslope kept across the tread (4%)
  LMAX: 0.3,     // most fill on the downhill edge (m); steeper sidehills keep a little more cross-slope
  SH: 1.1,       // shoulder from the tread edge back to natural ground (m)
  LAP: 0.7,      // where two trails meet end to end, each runs this far on over the joint, fading (m)
  RUT: { mtb: 0.07, path: 0.05, track: 0 },
  // a hairpin stands on a platform of fill, or it would drop down the slope right in the turn: the legs take the fall
  TURN: { ON: 1.7, OVER: 3.5, LEAD: 2, EASE: 11, FLAT: 0.14, LEG: 0.3, MOST: 1.1 },   // rad within OVER m either side make one; m that it goes on either side, and that it eases off over; how steep the turn and the legs by it are at the most; m of fill at the most
};
export const treadKinds = (t) => t.kind !== 'run';
const smooth = (t) => t * t * (3 - 2 * t);

// The shaped surface at lateral offset bl (signed, m) from a segment's centreline, `over` m past its nearer end
// (0 within it), given the natural ground on the centreline (g0), its cross slope (g, m per m toward +bl) and
// the natural ground at the point itself (nat). Writes out.h (built surface without the rut) and out.r (rut).
function shapeAt(half, rut, bl, over, g0, g, nat, out) {
  const ad = bl < 0 ? -bl : bl, ag = g < 0 ? -g : g;
  const aOut = Math.min(ag, Math.max(TREAD.OUT, ag - TREAD.LMAX / half));
  const gOut = g < 0 ? -aOut : aOut, lift = (ag - aOut) * half;
  let h, r = 0;
  if (ad <= half) { const u = bl / half; h = g0 + gOut * bl + lift; r = rut * (1 - u * u); }
  else { const t = smooth((ad - half) / TREAD.SH); h = (g0 + gOut * (bl < 0 ? -half : half) + lift) * (1 - t) + nat * t; }
  if (over > 0) { const t = smooth(over / TREAD.SH); h = h * (1 - t) + nat * t; r *= 1 - t; }
  out.h = h; out.r = r;
}

// One trail segment a-b (half width `half`, rut depth `rut`) acting on (x, z): writes into `out` the built
// surface without the rut (out.h: the natural ground outside its reach) and the rut depth there (out.r).
// Both are continuous: the lateral offset is measured square to the segment, and past either end the
// shaping fades back to the ground over one shoulder width, so a polyline's segments overlap seamlessly.
// ground(x, z) gives the natural height. Returns false when (x, z) is out of reach. This is the exact
// reference; TreadIndex samples the centreline every STATION m instead (within a few mm of this).
export function treadAt(ground, a, b, half, rut, x, z, out) {
  const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L, nx = -uz, nz = ux;
  const px = x - a.x, pz = z - a.z, along = px * ux + pz * uz, bl = px * nx + pz * nz;
  const R = half + TREAD.SH, over = along < 0 ? -along : along > L ? along - L : 0;
  if ((bl < 0 ? -bl : bl) >= R || over >= TREAD.SH) return false;
  const cl = along < 0 ? 0 : along > L ? L : along, cx = a.x + ux * cl, cz = a.z + uz * cl;
  const g0 = ground(cx, cz), g = (ground(cx + nx, cz + nz) - ground(cx - nx, cz - nz)) / 2;
  shapeAt(half, rut, bl, over, g0, g, ground(x, z), out);
  return true;
}
// Shaped height by one segment alone (tests and tools): natural ground outside its reach.
export function treadHeight(ground, a, b, half, rut, x, z) {
  const o = {};
  if (!treadAt(ground, a, b, half, rut, x, z, o)) return ground(x, z);
  return Math.max(o.h, ground(x, z)) - o.r;
}
// centreline sampling step of TreadIndex (m): the ground is bilinear on a ~7 m grid, so a 2 m step keeps the
// interpolated centreline within millimetres of the exact one
export const STATION = 2;

// where a line doubles back: [from, to] in m
export function hairpins(pts, S) {
  const T = TREAD.TURN, L = S[S.length - 1], out = []; if (!(L > 2 * T.OVER + 2)) return out; let j = 0; const dir = []; for (let s = 0; s <= L; s++) { while (j + 2 < pts.length && S[j + 1] < s) j++; dir.push(Math.atan2(pts[j + 1].z - pts[j].z, pts[j + 1].x - pts[j].x)); }
  const o = Math.round(T.OVER); let last = null; for (let s = o; s + o < dir.length; s++) { let w = 0; for (let k = s - o; k < s + o; k++) { const d = dir[k + 1] - dir[k]; w += Math.atan2(Math.sin(d), Math.cos(d)); } if (Math.abs(w) < T.ON) continue; if (last && s - last[1] < 4) last[1] = s; else out.push(last = [s, s]); }
  return out;
}
// the fill under a line each metre, from the ground there: it falls no faster than steep(i) from one metre to the next, where that much fill does it
export function fillUnder(g, steep, most) {
  const n = g.length, h = Float64Array.from(g); for (let i = 1; i < n; i++) h[i] = Math.max(h[i], h[i - 1] - (steep(i - 1) + steep(i)) / 2); for (let i = n - 2; i >= 0; i--) h[i] = Math.max(h[i], h[i + 1] - (steep(i + 1) + steep(i)) / 2);
  let F = h.map((v, i) => most * (1 - Math.exp(-(v - g[i]) / most))); for (let k = 0; k < 2; k++) F = F.map((v, i) => (F[Math.max(0, i - 1)] + 2 * v + F[Math.min(n - 1, i + 1)]) / 4); return F;
}

// Grid of trail segments (cell 8 m, each registered where its tread or shoulder reaches; a cell is filled the first time it is
// asked about, from squares of BLOCK of them: an area has 50 000 cells, and a ride goes through a few hundred). Per segment it
// keeps the centreline's natural ground and cross slope sampled every STATION m, filled the first time the
// segment is asked about and again whenever the terrain changes (epoch), so a height query costs one ground
// read instead of four per nearby segment: physics, ribbons and scatter all ask it constantly.
const BLOCK = 8 /* 2 ** 3 */, NONE = [], cellKey = (cx, cz) => (cx & 32767) << 15 | (cz & 32767);   // (no two cells within 260 km share one)
export class TreadIndex {
  constructor(trails, cell = 8) {
    const big = cell * BLOCK; this.cell = cell; this.map = new Map(); this.blocks = new Map(); this.last = -1; this.near = null; this.segs = []; this.of = []; this.no = []; this.o = { h: 0, r: 0 }; this.trails = trails; this.turned = new Map();   // (segs: each made when first asked for, from its trail (of) and number (no) there)
    for (let ti = 0; ti < trails.length; ti++) {
      const t = trails[ti]; if (!treadKinds(t) || !t.pts || t.pts.length < 2) continue;
      const R = t.width / 2 + TREAD.SH;
      for (let i = 1; i < t.pts.length; i++) {
        const a = t.pts[i - 1], b = t.pts[i], si = this.of.length; this.of.push(ti); this.no.push(i);
        const x0 = Math.floor((Math.min(a.x, b.x) - R) / big), x1 = Math.floor((Math.max(a.x, b.x) + R) / big);
        const z0 = Math.floor((Math.min(a.z, b.z) - R) / big), z1 = Math.floor((Math.max(a.z, b.z) + R) / big);
        for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) { const k = cellKey(cx, cz), arr = this.blocks.get(k); if (arr) arr.push(si); else this.blocks.set(k, [si]); }
      }
    }
  }
  seg(si) {
    const had = this.segs[si]; if (had) return had; const t = this.trails[this.of[si]], i = this.no[si], a = t.pts[i - 1], b = t.pts[i], half = t.width / 2;
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.sqrt(dx * dx + dz * dz) || 1, n = Math.max(1, Math.ceil(L / STATION));
    const P = this.platforms(this.of[si]); return this.segs[si] = { ax: a.x, az: a.z, L, ux: dx / L, uz: dz / L, half, rut: t.lane ? 0 : TREAD.RUT[t.kind] ?? 0, R: half + TREAD.SH, n, st: null, ep: NaN, up: P && P.on.filter((h) => h.s1 > P.S[i - 1] && h.s0 < P.S[i]), s: P ? P.S[i - 1] : 0, ti: this.of[si] };
  }
  // the hairpins of a trail that stand on fill: { S: how far along each of its points is, on: [{ s0, s1, a, b (the turn itself), F (m of fill each metre from s0), ep }] }, or null
  platforms(ti) {
    const had = this.turned.get(ti); if (had !== undefined) return had; const t = this.trails[ti]; let out = null;
    if (t.kind === 'mtb' && TREAD.TURN.MOST > 0) { const S = [0]; for (let i = 1; i < t.pts.length; i++) S.push(S[i - 1] + Math.hypot(t.pts[i].x - t.pts[i - 1].x, t.pts[i].z - t.pts[i - 1].z)); const L = S[S.length - 1], m = TREAD.TURN.LEAD + TREAD.TURN.EASE, on = hairpins(t.pts, S).map(([a, b]) => ({ a, b, s0: Math.max(0, a - m), s1: Math.min(L, b + m), F: null, ep: NaN })); if (on.length) out = { S, on, pts: t.pts }; }
    this.turned.set(ti, out); return out;
  }
  // m of fill at s along, by the ground as it is now
  raised(P, h, s, ground, epoch) {
    if (h.ep !== epoch) {
      const T = TREAD.TURN, n = Math.max(2, Math.round(h.s1 - h.s0)), d = (h.s1 - h.s0) / n, g = new Float64Array(n + 1); let j = 0; for (let i = 0; i <= n; i++) { const q = h.s0 + d * i; while (j + 2 < P.S.length && P.S[j + 1] < q) j++; const u = P.S[j + 1] > P.S[j] ? Math.min(1, (q - P.S[j]) / (P.S[j + 1] - P.S[j])) : 0, a = P.pts[j], b = P.pts[j + 1]; g[i] = ground(a.x + (b.x - a.x) * u, a.z + (b.z - a.z) * u); }
      const out = (i) => { const q = h.s0 + d * i; return Math.max(0, h.a - T.LEAD - q, q - h.b - T.LEAD); }; h.F = fillUnder(g, (i) => d * (T.FLAT + (T.LEG - T.FLAT) * Math.min(1, out(i) / 3)), T.MOST).map((v, i) => v * smooth(Math.max(0, Math.min(1, Math.min(i, n - i) * d / T.EASE)))); h.ep = epoch;
    }
    const f = Math.max(0, Math.min(1, (s - h.s0) / (h.s1 - h.s0))) * (h.F.length - 1), k = Math.min(h.F.length - 2, Math.floor(f)); return h.F[k] + (h.F[k + 1] - h.F[k]) * (f - k);
  }
  // the segments that reach one cell, those of its block looked through
  at(cx, cz) {
    const b = cellKey(cx >> 3, cz >> 3); if (b !== this.last) { this.last = b; this.near = this.blocks.get(b); }   // (one asks for much the same place again and again)
    const near = this.near; if (!near) return NONE; const k = cellKey(cx, cz), had = this.map.get(k); if (had) return had; const mx = (cx + 0.5) * this.cell, mz = (cz + 0.5) * this.cell; let out = NONE;
    for (const i of near) { const s = this.seg(i); if (segD2(mx, mz, s.ax, s.az, s.ax + s.ux * s.L, s.az + s.uz * s.L) <= (s.R + TREAD.SH + this.cell * 0.7072) ** 2) { if (out === NONE) out = []; out.push(i); } }
    this.map.set(k, out); return out;
  }
  // sample segment s's centreline: natural ground and cross slope at each station
  fill(s, ground, epoch) {
    const nx = -s.uz, nz = s.ux;
    if (!s.st) s.st = new Float64Array(2 * (s.n + 1));
    for (let k = 0; k <= s.n; k++) {
      const d = (s.L * k) / s.n, cx = s.ax + s.ux * d, cz = s.az + s.uz * d;
      s.st[2 * k] = ground(cx, cz); if (s.up && s.up.length) { let m = 0; for (const h of s.up) m = Math.max(m, this.raised(this.turned.get(s.ti), h, s.s + d, ground, epoch)); s.st[2 * k] += m; }
      s.st[2 * k + 1] = (ground(cx + nx, cz + nz) - ground(cx - nx, cz - nz)) / 2;
    }
    s.ep = epoch;
  }
  // shaped height: the highest built surface reaching (x, z) (never below the natural ground, so the terrain
  // mesh can't show through), less the deepest rut there. Highest and deepest keep it continuous where
  // trails cross or a corner's two segments overlap. epoch: bump it when the ground under the trails changes.
  height(ground, x, z, epoch = 0) {
    const arr = this.at(Math.floor(x / this.cell), Math.floor(z / this.cell));
    if (!arr.length) return ground(x, z);
    const o = this.o;
    let h = -Infinity, r = 0, nat = NaN;
    for (let i = 0; i < arr.length; i++) {
      const s = this.segs[arr[i]];
      const px = x - s.ax, pz = z - s.az, along = px * s.ux + pz * s.uz, bl = pz * s.ux - px * s.uz;
      const over = along < 0 ? -along : along > s.L ? along - s.L : 0;
      if ((bl < 0 ? -bl : bl) >= s.R || over >= TREAD.SH) continue;
      if (s.ep !== epoch) this.fill(s, ground, epoch);
      const f = ((along < 0 ? 0 : along > s.L ? s.L : along) / s.L) * s.n, k = Math.min(s.n - 1, Math.floor(f)), u = f - k, st = s.st;
      const g0 = st[2 * k] + (st[2 * k + 2] - st[2 * k]) * u, g = st[2 * k + 1] + (st[2 * k + 3] - st[2 * k + 1]) * u;
      if (nat !== nat) nat = ground(x, z);
      shapeAt(s.half, s.rut, bl, over, g0, g, nat, o);
      if (o.h > h) h = o.h; if (o.r > r) r = o.r;
    }
    if (nat !== nat) nat = ground(x, z);
    if (h === -Infinity) return nat;
    return (h > nat ? h : nat) - r;
  }
}
