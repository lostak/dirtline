// Buildings around the trails from OpenStreetMap footprints (OpenFreeMap z14 `building` layer, with its
// render_height / render_min_height): base lodges, lift stations, maintenance sheds, village houses. Each is
// an extruded footprint sitting on the lowest ground under it (walls run a little into the slope), with a hip
// roof on small, house-sized buildings and a flat roof on big or tall ones. One draw call, vertex colours.
// The geometry helpers are pure (tested); Buildings wires them to the world and three.js.
import * as THREE from '../vendor/three.module.min.js';
import { wettenAs } from './rain.js';
import { windowLight } from './scene.js';
import { pxToLat, pxToLon } from './geo.js';
import { ringArea, triangulate, WaterIndex, faceUp } from './water.js';

export const BUILDING = {
  MIN_AREA: 12,          // m²: smaller footprints are sheds the imagery already shows
  DEFAULT_H: 6,          // m: footprints without a height (most of them in the mountains): two storeys
  PITCHED_MAX_AREA: 600, // m²: rectangular footprints up to this get a gable or hip roof
  PITCHED_MAX_H: 14,
  HIP_MAX_AREA: 260,     // m²: other house-sized footprints get a pyramid roof
  HIP_MAX_H: 10,
  PITCH: 0.55,           // roof rise per metre of the footprint's half-width (hip, pyramid)
  CHUNK: 2048,           // m: one mesh per chunk, culled and (re)built on its own
  FILL: 0.85,            // a footprint filling this much of its smallest rectangle is roofed as that rectangle
  GABLE_PITCH: 0.7,      // chalets: steeper, sheds snow
  EAVE: 0.6,             // m the roof reaches past the walls
  PARAPET: 0.7,          // m flat-roof walls rise above the roof
  SINK: 0.4,             // walls start this far below the lowest ground under the footprint
};
const WALLS = ['#d8cfc0', '#c4ae94', '#a88a6d', '#b9b4ab', '#e2dbcd', '#8f6f55', '#c8ccd0', '#cfc4b2', '#9a7b61', '#b0a89c'];
const ROOFS = ['#4a4a4f', '#5a3f33', '#3f4a52', '#6b5a4c', '#545a5e'];
const hash = (n) => { let h = (n * 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; return (h ^ (h >>> 13)) >>> 0; };

// One decoded tile -> [{ outer: [[x, z]...], holes: [], h, h0, id }] in the local frame. A building drawn in two
// tiles' buffers is kept by the tile holding its first vertex only.
export function buildingsFromTile(layers, z, tx, ty, frame) {
  const L = layers.building, out = [];
  if (!L) return out;
  const E = L.extent, loc = (p) => { const l = frame.toLocal(pxToLat((ty + p[1] / E) * 256, z), pxToLon((tx + p[0] / E) * 256, z)); return [l.x, l.z]; };
  for (const f of L.features) {
    if (f.type !== 3) continue;
    for (const ring of f.geom) {
      if (ringArea(ring) <= 0) continue;                              // holes (courtyards): roofed over
      const [x0, y0] = ring[0];
      if (x0 < 0 || y0 < 0 || x0 >= E || y0 >= E) continue;
      const r = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : ring;
      const outer = r.map(loc);
      if (Math.abs(ringArea(outer)) < BUILDING.MIN_AREA) continue;
      const h = Number(f.tags.render_height) || BUILDING.DEFAULT_H, h0 = Number(f.tags.render_min_height) || 0, colour = typeof f.tags.colour === 'string' ? f.tags.colour.toLowerCase() : null;
      if (h0 > 0) continue;                                           // bridges, overhangs: parts in the air
      out.push({ outer, holes: [], h: Math.max(2.5, h), colour, id: tx * 4096 * 4096 + ty * 4096 + Math.round(x0) * 64 + Math.round(y0) });
    }
  }
  return out;
}

// Is the ring (4 corners) close to a rectangle? -> { c, u, v, hl, hw } with u along the long side, else null.
export function rectOf(r) {
  if (r.length !== 4) return null;
  for (let i = 0; i < 4; i++) {
    const [ax, az] = r[i], [bx, bz] = r[(i + 1) % 4], [cx, cz] = r[(i + 2) % 4];
    const ux = bx - ax, uz = bz - az, vx = cx - bx, vz = cz - bz;
    if (Math.abs(ux * vx + uz * vz) > 0.12 * Math.hypot(ux, uz) * Math.hypot(vx, vz)) return null;   // corner off 90° by > ~7°
  }
  const [a, b, c] = r, l0 = Math.hypot(b[0] - a[0], b[1] - a[1]), l1 = Math.hypot(c[0] - b[0], c[1] - b[1]);
  const along = l0 >= l1 ? [b[0] - a[0], b[1] - a[1], l0] : [c[0] - b[0], c[1] - b[1], l1];
  const u = [along[0] / along[2], along[1] / along[2]], v = [-u[1], u[0]];
  let cx = 0, cz = 0; for (const [x, z] of r) { cx += x / 4; cz += z / 4; }
  return { c: [cx, cz], u, v, hl: Math.max(l0, l1) / 2, hw: Math.min(l0, l1) / 2 };
}

// Smallest rectangle around the ring (one side along an edge of it), as rectOf gives: roofs for footprints
// with small jogs and notches.
export function minRect(r) {
  let best = null;
  for (let i = 0; i < r.length; i++) {
    const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length], L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-6) continue;
    const ux = (bx - ax) / L, uz = (bz - az) / L;
    let a0 = Infinity, a1 = -Infinity, w0 = Infinity, w1 = -Infinity;
    for (const [x, z] of r) { const a = x * ux + z * uz, w = -x * uz + z * ux; a0 = Math.min(a0, a); a1 = Math.max(a1, a); w0 = Math.min(w0, w); w1 = Math.max(w1, w); }
    const area = (a1 - a0) * (w1 - w0);
    if (!best || area < best.area - 1e-9) {
      const ac = (a0 + a1) / 2, wc = (w0 + w1) / 2, long = a1 - a0 >= w1 - w0;
      const u = long ? [ux, uz] : [-uz, ux];
      best = { area, c: [ac * ux - wc * uz, ac * uz + wc * ux], u, v: [-u[1], u[0]], hl: Math.max(a1 - a0, w1 - w0) / 2, hw: Math.min(a1 - a0, w1 - w0) / 2 };
    }
  }
  return best;
}

// Is the ring convex? (a roof fanned from its middle, pushed out into eaves, can't fold)
export function convex(r) {
  let sg = 0;
  for (let i = 0; i < r.length; i++) {
    const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length], [cx, cz] = r[(i + 2) % r.length];
    const cr = (bx - ax) * (cz - bz) - (bz - az) * (cx - bx);
    if (Math.abs(cr) < 1e-9) continue;
    if (sg && Math.sign(cr) !== sg) return false;
    sg = Math.sign(cr);
  }
  return true;
}

// Does the ring's centroid see every edge (so a roof fanned from it never folds)? False for L shapes and the like.
export function seesAll(r) {
  const n = r.length, s = Math.sign(ringArea(r));
  let cx = 0, cz = 0; for (const [x, z] of r) { cx += x / n; cz += z / n; }
  for (let i = 0; i < n; i++) {
    const [ax, az] = r[i], [bx, bz] = r[(i + 1) % n];
    if (s * ((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) <= 1e-6) return false;
  }
  return true;
}

// The ring pushed out by d metres (mitred corners, capped on sharp ones): roof eaves.
export function offsetRing(r, d) {
  const s = ringArea(r) > 0 ? 1 : -1, n = r.length, out = [];
  const nrm = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [s * (b[1] - a[1]) / L, -s * (b[0] - a[0]) / L]; };
  for (let i = 0; i < n; i++) {
    const p = r[(i + n - 1) % n], q = r[i], nx = r[(i + 1) % n], n1 = nrm(p, q), n2 = nrm(q, nx);
    const k = Math.min(2, 1 / Math.max(0.5, (1 + n1[0] * n2[0] + n1[1] * n2[1]) / 2));
    out.push([q[0] + (n1[0] + n2[0]) / 2 * d * k, q[1] + (n1[1] + n2[1]) / 2 * d * k]);
  }
  return out;
}

// Triangles for one building: walls from (base - SINK) up to the roofline, then the roof. Pushes into pos/col
// (flat [x, y, z] / [r, g, b]) and, when given, fac (per vertex: metres along the wall from its middle, metres
// above the base, wall height, half the wall's length; 0 in the last for roofs) for the facade shader.
// Rectangular houses get a gable (chalet) or ridged hip roof with eaves; other small ones a pyramid roof;
// big or tall ones a flat roof behind a parapet. Returns the roof kind.
export function buildingMesh(b, base, pos, col, c = new THREE.Color(), fac = null) {
  // walls wind counter-clockwise seen from outside: ring clockwise in (x, z) (negative shoelace here)
  const r = ringArea(b.outer) > 0 ? [...b.outer].reverse() : b.outer, n = r.length, area = Math.abs(ringArea(r)), top = base + b.h, bot = base - BUILDING.SINK;
  const k = hash(b.id), wall = c.set(b.colour && THREE.Color.NAMES[b.colour] != null ? b.colour : WALLS[k % WALLS.length]).clone(), roof = new THREE.Color(ROOFS[(k >>> 8) % ROOFS.length]);
  // rectangles, and footprints that fill most of their smallest rectangle (jogs, notches), get a pitched roof
  let rect = rectOf(r); if (!rect && n <= 16) { const m = minRect(r); if (m && area / m.area >= BUILDING.FILL) rect = m; }
  const O = BUILDING.EAVE;
  const kind = rect && area <= BUILDING.PITCHED_MAX_AREA && b.h <= BUILDING.PITCHED_MAX_H ? ((k >>> 16) % 5 < 3 ? 'gable' : 'hip')
    : area <= BUILDING.HIP_MAX_AREA && b.h <= BUILDING.HIP_MAX_H && convex(r) ? 'pyramid' : 'flat';
  const wtop = kind === 'flat' ? top + BUILDING.PARAPET : top;
  const F = (...v) => { if (fac) for (let j = 0; j < v.length; j += 4) fac.push(v[j], v[j + 1], v[j + 2], v[j + 3]); };
  const paint = (cc, s, m) => { for (let j = 0; j < m; j++) col.push(cc.r * s, cc.g * s, cc.b * s); };
  // walls lit a little by which way they face (the sun is high in the south-west)
  const lit = (dx, dz, L) => 0.82 + 0.18 * ((-dz) / L * 0.6 + dx / L * 0.4 + 1) / 2;
  for (let i = 0; i < n; i++) {
    const [ax, az] = r[i], [bx, bz] = r[(i + 1) % n], L = Math.hypot(bx - ax, bz - az) || 1, hl = L / 2;
    pos.push(ax, bot, az, bx, bot, bz, bx, wtop, bz, ax, bot, az, bx, wtop, bz, ax, wtop, az);
    paint(wall, lit(bx - ax, bz - az, L), 6);
    const yb = bot - base, yt = wtop - base;
    F(-hl, yb, b.h, hl, hl, yb, b.h, hl, hl, yt, b.h, hl, -hl, yb, b.h, hl, hl, yt, b.h, hl, -hl, yt, b.h, hl);
  }
  const rp = [], roofF = (m) => { for (let j = 0; j < m; j++) F(0, b.h, b.h, 0); };
  const P = (x, z) => [x, z];
  if (kind === 'gable' || kind === 'hip') {
    const { c: [cx, cz], u, v, hl, hw } = rect, pitch = kind === 'gable' ? BUILDING.GABLE_PITCH : BUILDING.PITCH;
    const at = (a, w) => P(cx + u[0] * a + v[0] * w, cz + u[1] * a + v[1] * w);
    const eave = top - O * pitch, ridge = top + hw * pitch, HL = hl + O, HW = hw + O;
    const q = (A, B, C, D) => { rp.push(A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2], A[0], A[1], A[2], C[0], C[1], C[2], D[0], D[1], D[2]); };
    const V = (p, y) => [p[0], y, p[1]];
    if (kind === 'gable') {
      // gable ends: wall triangles up to the ridge line
      for (const e of [1, -1]) {
        const A = at(e * hl, hw), B = at(e * hl, -hw), C = at(e * hl, 0);
        const t = [A[0], top, A[1], B[0], top, B[1], C[0], ridge, C[1]];
        // (B - A) x (C - A) must point out of this end (along e * u)
        const ax = B[0] - A[0], ay = 0, az = B[1] - A[1], bx = C[0] - A[0], by = ridge - top, bz = C[1] - A[1];
        const nx = ay * bz - az * by, nz = ax * by - ay * bx;
        if (nx * u[0] * e + nz * u[1] * e < 0) t.splice(0, 6, B[0], top, B[1], A[0], top, A[1]);
        for (const vv of t) pos.push(vv);
        paint(wall, lit(B[0] - A[0], B[1] - A[1], 2 * hw), 3);
        F(-hw, b.h, b.h, hw, hw, b.h, b.h, hw, 0, b.h + hw * pitch, b.h, hw);
      }
      // (roof after the gable walls: colours and facade data follow the vertex order)
      for (const sd of [1, -1]) q(V(at(-HL, sd * HW), eave), V(at(HL, sd * HW), eave), V(at(HL, 0), ridge), V(at(-HL, 0), ridge));
      paint(roof, 1, 6); paint(roof, 0.86, 6); roofF(12);
    } else {
      const R = Math.max(0, HL - HW), Ra = at(-R, 0), Rb = at(R, 0);
      for (const sd of [1, -1]) q(V(at(-HL, sd * HW), eave), V(at(HL, sd * HW), eave), V(Rb, ridge), V(Ra, ridge));
      for (const e of [1, -1]) { const A = at(e * HL, HW), B = at(e * HL, -HW), C = e > 0 ? Rb : Ra; rp.push(A[0], eave, A[1], B[0], eave, B[1], C[0], ridge, C[1]); }
      paint(roof, 1, 6); paint(roof, 0.9, 6); paint(roof, 0.8, 6); roofF(18);
    }
  } else if (kind === 'pyramid') {
    // every eave edge rises to a point over the centroid
    let cx = 0, cz = 0; for (const [x, z] of r) { cx += x; cz += z; } cx /= n; cz /= n;
    let half = Infinity; for (const [x, z] of r) half = Math.min(half, Math.hypot(x - cx, z - cz));
    const e = offsetRing(r, O), rise = Math.max(1.2, half * BUILDING.PITCH), apex = top + rise, eave = top - O * rise / half;
    for (let i = 0; i < n; i++) {
      const [ax, az] = e[i], [bx, bz] = e[(i + 1) % n];
      rp.push(ax, eave, az, bx, eave, bz, cx, apex, cz);
      paint(roof, 0.85 + 0.15 * (i % 2), 3); roofF(3);
    }
  } else {
    const t = triangulate({ outer: b.outer, holes: b.holes || [] });
    for (let j = 0; j < t.length; j += 2) { rp.push(t[j], top, t[j + 1]); paint(roof, 1.08, 1); roofF(1); }
  }
  b.base = base; b.top = top;                   // kept on the building for the camera and the bike
  let ry = wtop; for (let j = 1; j < rp.length; j += 3) ry = Math.max(ry, rp[j]); b.roofY = ry;
  faceUp(rp);                                   // roof faces look at the sky (the material is two-sided: eaves from below)
  for (const v of rp) pos.push(v);
  return kind;
}

// Lambert with a procedural facade: rows of windows per storey (2.8 m on houses, 3.4 m on bigger buildings),
// centred on each wall and kept off its corners, horizontal siding, grime near the ground. Windows reflect a
// little sky. The pattern fades to its average where it would shimmer (under a pixel per window).
// Two-sided so eaves show from below and walls never vanish when the camera clips in.
export function facadeMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLit = windowLight;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 fac;\nvarying vec4 vFac;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFac = fac;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vFac;\nuniform float uLit;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      float bWin = 0.0, lamp = 0.0;
      if (vFac.w > 0.0) {
        float big = step(10.5, vFac.z), fh = mix(2.8, 3.4, big), sp = mix(3.0, 3.6, big);
        vec2 q = vec2(vFac.x / sp + 0.5, vFac.y / fh);
        vec2 f = fract(q), w = fwidth(q);
        float aa = clamp(1.5 - 2.0 * max(w.x, w.y), 0.0, 1.0);
        float wx = smoothstep(0.24 - w.x, 0.24 + w.x, f.x) * (1.0 - smoothstep(0.76 - w.x, 0.76 + w.x, f.x));
        float wy = smoothstep(0.28 - w.y, 0.28 + w.y, f.y) * (1.0 - smoothstep(0.82 - w.y, 0.82 + w.y, f.y));
        float inside = step(abs(vFac.x) + 0.9, vFac.w) * step(0.6, vFac.y) * step(vFac.y + 0.5, vFac.z);
        bWin = wx * wy * inside;
        // evenings: some rooms have their lights on, each window its own (warm or cool, brighter or dimmer)
        // a window, told apart from the same window on another wall; whole numbers only (interpolated values
        // wobble across a face) and a sin-free hash (big arguments to sin() turn to noise on GPUs)
        vec2 cell = floor(q) + floor(vec2(vFac.z, vFac.w) * vec2(1.73, 3.11) + 0.5);
        vec3 h3 = fract(vec3(cell.xyx) * 0.1031); h3 += dot(h3, h3.yzx + 33.33);
        float rnd = fract((h3.x + h3.y) * h3.z);
        lamp = (1.0 - step(0.55 * uLit, rnd)) * (0.55 + 0.45 * fract(rnd * 17.0));   // rnd < share: none at all by day
        float frame = (1.0 - wx * wy) * smoothstep(0.17, 0.2, f.x) * (1.0 - smoothstep(0.8, 0.83, f.x)) * smoothstep(0.22, 0.25, f.y) * (1.0 - smoothstep(0.85, 0.88, f.y)) * inside;
        vec3 glass = mix(vec3(0.05, 0.06, 0.07), vec3(0.16, 0.2, 0.25), f.y);
        vec3 near = mix(diffuseColor.rgb * (1.0 - 0.07 * (1.0 - smoothstep(0.0, 0.12, fract(vFac.y / 0.32)))), vec3(0.92, 0.9, 0.86), frame * 0.7);
        near = mix(near, glass, bWin);
        float avgWin = 0.25 * step(0.6, vFac.y) * step(vFac.y + 0.5, vFac.z) * step(abs(vFac.x) + 0.9, vFac.w);
        vec3 far = mix(diffuseColor.rgb, glass, avgWin);
        diffuseColor.rgb = mix(far, near, aa);
        // far off a wall's lit windows blend into a glow of the same strength on average
        lamp = mix(avgWin * 0.55 * uLit * 0.8, lamp * wx * wy * inside * (0.7 + 0.3 * smoothstep(0.3, 0.8, f.y)), aa);   // lamp light pools up under the ceiling
        bWin *= aa;
        diffuseColor.rgb *= mix(0.72, 1.0, smoothstep(-0.4, 0.9, vFac.y));
      }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.1, 0.13, 0.17) * bWin * (0.4 + 0.6 * fract(vFac.y / 2.8)) * (1.0 - lamp) + vec3(1.0, 0.56, 0.22) * lamp * 0.75;');
  };
  m.customProgramCacheKey = () => 'dl-facade-2';
  return wettenAs(m, 'roof');   // rain: darker walls, roofs shine
}

export const inBoxes = (boxes, x, z) => boxes.some((b) => x > b[0] && x < b[1] && z > b[2] && z < b[3]);
// Builds and holds the buildings of an area in 2 km chunks (one mesh each, culled on their own). A chunk is
// redone when more ground comes in while some of its buildings still wait for theirs (touch()); building runs
// a few milliseconds per frame at most, resuming where it stopped, so a big village never stalls a frame.
export class Buildings {
  constructor(root) {
    this.root = root; this.list = []; this.chunks = new Map(); this.queue = []; this.count = 0; this.pending = 0; this.index = null;
    this.mat = facadeMaterial();
  }
  set(list) {
    const seen = new Set();
    this.clear();
    this.list = list.filter((b) => !seen.has(b.id) && seen.add(b.id));
    this.index = new WaterIndex(this.list, 16);
    for (const b of this.list) {
      const k = Math.floor(b.outer[0][0] / BUILDING.CHUNK) + ',' + Math.floor(b.outer[0][1] / BUILDING.CHUNK);
      let c = this.chunks.get(k); if (!c) this.chunks.set(k, (c = { bs: [], mesh: null, built: 0, pending: 0, queued: false }));
      c.bs.push(b);
    }
    for (const c of this.chunks.values()) this.enqueue(c);
    this.tally();
  }
  get dirty() { return this.queue.length > 0 || this.pending > 0; }
  enqueue(c) { if (!c.queued) { c.queued = true; this.queue.push(c); } }
  // more ground came in: redo the chunks still waiting for some
  touch() { for (const c of this.chunks.values()) if (c.pending > 0 || !c.mesh && c.bs.length) this.enqueue(c); }
  // the ground in these boxes [x0, x1, z0, z1] has changed: their chunks are built anew
  redo(boxes) { for (const c of this.chunks.values()) if (c.bs.some((b) => inBoxes(boxes, b.outer[0][0], b.outer[0][1]))) { c.work = null; this.enqueue(c); } }
  tally() { let n = 0, p = 0; for (const c of this.chunks.values()) { n += c.built; p += c.pending; } this.count = n; this.pending = p + this.queue.reduce((a, c) => a + (c.built + c.pending ? 0 : c.bs.length), 0); }
  // is (x, z) inside a building's footprint? Trees and grass stay out.
  inside(x, z) { return !!this.index && this.index.wet(x, z); }
  // is (x, y, z) inside a built building, walls or roof? (camera line of sight)
  block(x, y, z) { const b = this.index && this.index.at(x, z); return !!b && b.roofY != null && y > b.base - 1 && y < b.roofY + 0.3; }
  // does a rider at (x, y, z) run into a wall? (below the roofline: riding over a roof from the hill is fine)
  hit(x, y, z) { const b = this.index && this.index.at(x, z); return !!b && b.top != null && y < b.top && y > b.base - 1; }
  // ground(x, z) -> height or null when not loaded yet; budget: ms to spend this call. Work resumes where it
  // stopped, building by building, so even a whole village in one chunk never holds up a frame.
  build(ground, budget = Infinity) {
    const t0 = performance.now();
    while (this.queue.length) {
      const c = this.queue[0];
      const w = c.work ||= { i: 0, pos: [], col: [], fac: [], pending: 0, built: 0, color: new THREE.Color() };
      while (w.i < c.bs.length) {
        const b = c.bs[w.i++];
        let base = Infinity;
        for (const [x, z] of b.outer) { const h = ground(x, z); if (h == null) { base = null; break; } if (h < base) base = h; }
        if (base == null) { w.pending++; b.roofY = b.top = b.base = undefined; }
        else { buildingMesh(b, base, w.pos, w.col, w.color, w.fac); w.built++; }
        if ((w.i & 15) === 0 && performance.now() - t0 > budget) { this.tally(); return; }
      }
      this.queue.shift(); c.queued = false; c.work = null;
      if (c.mesh) { this.root.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh = null; }
      if (w.pos.length) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(w.pos, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(w.col, 3));
        geo.setAttribute('fac', new THREE.Float32BufferAttribute(w.fac, 4));
        geo.computeVertexNormals(); geo.computeBoundingSphere();
        c.mesh = new THREE.Mesh(geo, this.mat); c.mesh.name = 'buildings'; c.mesh.castShadow = true; c.mesh.receiveShadow = true;
        this.root.add(c.mesh);
      }
      c.built = w.built; c.pending = w.pending;
      if (performance.now() - t0 > budget) break;
    }
    this.tally();
  }
  get meshes() { const m = []; for (const c of this.chunks.values()) if (c.mesh) m.push(c.mesh); return m; }
  get mesh() { return this.meshes[0] || null; }
  clear() {
    for (const c of this.chunks.values()) if (c.mesh) { this.root.remove(c.mesh); c.mesh.geometry.dispose(); }
    this.chunks = new Map(); this.queue = [];
  }
  dispose() { this.clear(); this.mat.dispose(); }
}
