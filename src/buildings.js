// Buildings around the trails from OpenStreetMap footprints (OpenFreeMap z14 `building` layer, with its
// render_height / render_min_height): base lodges, village houses, sheds. Each stands on the lowest ground under it (its walls run a
// little into the slope), built and coloured the way houses are where the park is (src/house-style.js), with a gable or hip roof to each wing
// (flat on halls and towers), and wears painted walls, windows and doors (src/facade-paint.js). One material; one mesh a chunk.
// What it has up close (eaves, chimneys, balconies): src/house-dress.js. A lift's station is the lift's own (src/lifts.js).
// The geometry helpers are pure (tested); Buildings wires them to the world and three.js.
import * as THREE from '../vendor/three.module.min.js';
import { partOf } from './matter.js';
import { wettenAs } from './rain.js';
import { SKIN_PARS, SKIN_SHEEN, skinLights, skinNormal } from './skins.js';
import { windowLight } from './scene.js';
import { WINDOW_GLSL, softOn } from './softlight.js';
import { pxToLat, pxToLon } from './geo.js';
import { ringArea, triangulate, WaterIndex, boxOf, faceUp } from './water.js';
import { COAT, BAY, WARES, LAYERS } from './facade-paint.js';
import { GOODS, WARE } from './ware-paint.js';
import { shopLift, shopRuns, wareOf } from './shops.js';
import { BAND_GLSL } from './facade-band.js';
import { SNOW_WHITE } from './winter.js';
import { AGE_PARS, AGE_GLSL, MOSS_U } from './weathering.js';
import { AFTER_PARS, SKY_THERE_GLSL } from './skyline.js';
import { HouseDress } from './house-dress.js';
import { houseStyle, placeAt, lot, HUT, HALL } from './house-style.js';
import { offsetRing, coneOver, coneEave } from './outline.js';
export { offsetRing };
import { Boards, firstDeck, lookOf } from './shopfront.js';
import { isHotel, wearsSkirt, restyle, hotelOf, skirtOf, skinAt, stretchesOf, buildSkirt } from './hotel.js';
import { BIGBOX, isBigBox, restyleBox, staysOf, portalOf, piersOf } from './bigbox.js';
import { UPHILL, columns, doorLift, sunkBays } from './uphill.js';
import { PLAN, PLANS, planFor } from './facade-plan.js';
import { LIT } from './house-trim.js';
export { LIT };
import { streetOf, faces as towards } from './doorway.js';
import { roofsOf, roofOver, tell, TOLD, eaveLights, EAVE_VERTEX, EAVE_FRAGMENT } from './eaveshade.js';
import { REVEAL, OPENING_U, REVEAL_PARS, REVEAL_GLSL, revealNormal, revealLights } from './reveal.js';

export const BUILDING = {
  INSIDE: 80, APART: 0.12,   // %: a house this much inside another is the same one; m: else its walls stand this far off the other's
  FOOTING: 0.22,         // m: how far a house's concrete footing shows above its floor's level
  SOFFIT: 0.015,         // m: a ceiling under a roof lies this much below the walls' top
  UNDER: 0.02,           // m: a wall ends this much under its roof
  TUCK: 0.08,            // m: a gable starts this much below the wall's top, a hair behind it (no crack between the two)
  MIN_AREA: 12,          // m²: smaller footprints are sheds the imagery already shows
  UNKNOWN_H: 5,          // m: what the map tiles say where nobody has said how high it is (most of them in the mountains)
  PITCHED_MAX_AREA: 1500, // m²: footprints up to this get a pitched roof, one gable or hip to each wing
  HIP_MAX_AREA: 260,     // m²: other house-sized footprints (round, bay fronts) get a pyramid roof
  CHUNK: 1024,            // m: one mesh per chunk, culled and (re)built on its own
  FILL: 0.9,             // a footprint filling this much of its smallest rectangle is roofed as that rectangle
  DECK: 0.2,             // the share of a house under taller ones from which it has a flat roof (a church's tower takes less)
  PARAPET: 0.7,          // m flat-roof walls rise above the roof
  SINK: 0.6,             // walls start this far below the lowest ground under the footprint
  YARD: [9, 26], YARD_CELL: 5,   // m: how far a house's garden and its street reach (Buildings.yard)
  TRUNK: 2.1,                 // m from a wall that stay free of trees: a porch and its step (src/house-dress.js PORCH) fit in
  WINGS: 6, WING: 1.8,   // at most so many wings to a house, none narrower than this (m)
  BAY: [2.5, 3.9], EDGE: 0.35,   // m: how wide a window's piece of wall may be; and what is left at a wall's corners
};
const hash = (n) => { let h = (n * 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; return (h ^ (h >>> 13)) >>> 0; };
// how high a house's walls stand where the map does not know: a shed's, a cabin's, a house's of two storeys, a lodge's of three
export function guessHeight(id, area) { const r = (hash(id) >>> 9) % 10; return area < HUT ? 2.5 : area < 75 ? (r < 6 ? 2.9 : 5.4) : area < HALL ? (r < 2 ? 3.1 : r < 9 ? 5.7 : 8.4) : r < 5 ? 6.4 : 9.3; }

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
      const said = Number(f.tags.render_height) || BUILDING.UNKNOWN_H, h0 = Number(f.tags.render_min_height) || 0, colour = typeof f.tags.colour === 'string' ? f.tags.colour.toLowerCase() : null;
      if (h0 > 0) continue;                                           // bridges, overhangs: parts in the air
      const id = tx * 4096 * 4096 + ty * 4096 + Math.round(x0) * 64 + Math.round(y0), known = said !== BUILDING.UNKNOWN_H;
      out.push({ outer, holes: [], h: known ? Math.max(2.5, said) : guessHeight(id, Math.abs(ringArea(outer))), known, colour, id });
    }
  }
  return out;
}

// The houses a bike trail runs through: built since the trail was mapped, or drawn a little off, and a rider came to a wall in the middle of the
// trail (Hafjell, Finale Ligure). The trail wins: a house it only cuts a part off (a trail past the corner of a lift station) ends ROOM m beside it, where KEEP
// of it is left; else the house is left out. LEAST: m of trail inside that count; at a trail's own end END m, as it may well end at a door
export const THROUGH = { STEP: 0.5, LEAST: 1, END: 6, ROOM: 2.2, KEEP: 0.6 };
// index: the trails' (src/trails.js TrailIndex), which knows the stretches near a house, so that thousands of houses take no time.
// -> [{ b, pts }]: the house, and the trail's points in it
export function ridThrough(list, index) {
  const out = [], T = THROUGH, C = index.cell;
  for (const b of list) {
    const [x0, x1, z0, z1] = boxOf(b); let of = null;
    for (let i = Math.floor((x0 - 2) / C); i <= (x1 + 2) / C; i++) for (let j = Math.floor((z0 - 2) / C); j <= (z1 + 2) / C; j++) { const a = index.map.get(i * 73856093 ^ j * 19349663); if (a) for (let k = 0; k < a.length; k += 2) { const t = index.trails[a[k]]; if (t.kind !== 'mtb') continue; of ||= new Map(); let q = of.get(t); if (!q) of.set(t, (q = new Set())); q.add(a[k + 1]); } }
    if (!of) continue; const inside = (x, z) => x > x0 && x < x1 && z > z0 && z < z1 && within(b.outer, x, z) && !(b.holes || []).some((h) => within(h, x, z));
    for (const [t, q] of of) {
      // (a stone lane, src/city.js, is free for the whole of its width, however short the corner that stands in it)
      let pts = null, s = 0, first = 0, end = false, last = -1; const wide = t.lane ? t.width / 2 + 0.2 : 0, stop = (at, atEnd) => { if (pts && at - first >= (end || atEnd ? T.END : wide ? 0 : T.LEAST)) out.push({ b, pts }); pts = null; };
      for (const i of [...q].sort((a, c) => a - c)) {
        const a = t.pts[i - 1], c = t.pts[i], l = Math.hypot(c.x - a.x, c.z - a.z), n = Math.max(1, Math.ceil(l / T.STEP)); if (i !== last + 1) stop(s, false); last = i;
        for (let k = i === 1 ? 0 : 1; k <= n; k++) { const at = s + l * k / n, x = a.x + (c.x - a.x) * k / n, z = a.z + (c.z - a.z) * k / n; if (!inside(x, z) && !(wide && (inside(x - (c.z - a.z) / l * wide, z + (c.x - a.x) / l * wide) || inside(x + (c.z - a.z) / l * wide, z - (c.x - a.x) / l * wide)))) { stop(at, false); continue; } if (!pts) { pts = []; first = at; end = i === 1 && k === 0; } pts.push([x, z]); }
        s += l;
      }
      stop(s, last === t.pts.length - 1);
    }
  }
  return out;
}
// what is left of a house beside a trail through it: its outline on the bigger side, or null
export function cutBack(b, pts) {
  const [ax, az] = pts[0], [bx, bz] = pts[pts.length - 1], l = Math.hypot(bx - ax, bz - az), whole = Math.abs(ringArea(b.outer)); if (l < 0.5 || (b.holes && b.holes.length)) return null;
  const nx = -(bz - az) / l, nz = (bx - ax) / l, side = ([x, z]) => (x - ax) * nx + (z - az) * nz; let best = null, most = THROUGH.KEEP * whole;
  for (const k of [1, -1]) {
    const edge = Math.max(0, ...pts.map((p) => side(p) * k)) + THROUGH.ROOM, d = b.outer.map((p) => side(p) * k - edge), r = []; let cuts = 0;
    b.outer.forEach((p, i) => { const j = (i + 1) % b.outer.length, q = b.outer[j]; if (d[i] >= 0) r.push(p); if (d[i] >= 0 !== d[j] >= 0) { const f = d[i] / (d[i] - d[j]); cuts++; r.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]); } });
    if (cuts > 2 || r.length < 3) continue; const a = Math.abs(ringArea(r)); if (a >= most) { most = a; best = r; }
  }
  return best;
}
// the houses with every bike trail free
export function freeTrails(list, index) {
  let look = list; for (let n = 0; n < 3 && look.length; n++) {
    const of = new Map(); for (const { b, pts } of ridThrough(look, index)) if (!of.has(b)) { const r = n < 2 && cutBack(b, pts); of.set(b, r ? { ...b, outer: r, trades: null, wall: undefined } : null); } if (!of.size) break;   // (its walls are others now: what is sold there is found anew)
    list = list.flatMap((b) => (!of.has(b) ? [b] : of.get(b) ? [of.get(b)] : [])); look = [...of.values()].filter(Boolean);   // (only what was cut is looked at again: another trail may run through it)
  }
  return list;
}

// The map has some houses twice, or a house and its parts one in the other: walls in the same place flicker. Of two, the smaller one is
// left out where the bigger one holds nearly all of it and is as high; else it is drawn in a hand's breadth, so no wall lies on a wall.
// Where taller ones stand on a good part of a house, that is the block's lower floors: a flat roof (deck), or its gable cuts through them
export function untangle(list) {
  const C = 40, cells = new Map(), all = list.map((b) => { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of b.outer) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return { b, x0, x1, z0, z1, a: Math.abs(ringArea(b.outer)), out: false, tuck: false, over: 0 }; });
  all.sort((p, q) => q.a - p.a || p.b.id - q.b.id);   // the biggest first, whatever order the tiles come in
  for (const s of all) {
    const seen = new Set(), i0 = Math.floor(s.x0 / C), i1 = Math.floor(s.x1 / C), j0 = Math.floor(s.z0 / C), j1 = Math.floor(s.z1 / C);
    look: for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const o of cells.get(i * 8192 + j) || []) {
      if (seen.has(o) || Math.min(s.x1, o.x1) - Math.max(s.x0, o.x0) < 0.5 || Math.min(s.z1, o.z1) - Math.max(s.z0, o.z0) < 0.5) continue; seen.add(o);
      if (!meet(s.b.outer, o)) continue; let n = 0, both = 0; for (const step of [0.2, 0.1]) { n = both = 0; for (let u = step / 2; u < 1; u += step) for (let v = step / 2; v < 1; v += step) { const x = s.x0 + (s.x1 - s.x0) * u, z = s.z0 + (s.z1 - s.z0) * v; if (!within(s.b.outer, x, z)) continue; n++; if (within(o.b.outer, x, z)) both++; } if (!both) break; }   // (a coarse look first)
      if (both * 100 > n * BUILDING.INSIDE && s.b.h <= o.b.h + 1) { s.out = true; break look; } if (both * 25 > n) s.tuck = true; if (s.b.h > o.b.h + 1) o.over += s.a * both / n;
    }
    if (s.out) continue; for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i * 8192 + j, c = cells.get(k); if (c) c.push(s); else cells.set(k, [s]); }
  }
  const how = new Map(all.map((s) => [s.b, s])); return list.filter((b) => !how.get(b).out).map((b) => { const s = how.get(b), deck = s.over > BUILDING.DECK * s.a; return s.tuck || deck ? { ...b, deck, outer: s.tuck ? offsetRing(b.outer, -BUILDING.APART) : b.outer } : b; });
}
// quick: has the outline a corner, an edge's middle or its middle in the house o (or the other way round)?
const meet = (r, o) => { let cx = 0, cz = 0; for (let i = 0; i < r.length; i++) { const [a, b] = r[i], [d, e] = r[(i + 1) % r.length], x = (a + d) / 2, z = (b + e) / 2; cx += a / r.length; cz += b / r.length; if ((a > o.x0 && a < o.x1 && b > o.z0 && b < o.z1 && within(o.b.outer, a, b)) || (x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1 && within(o.b.outer, x, z))) return true; } return within(o.b.outer, cx, cz) || o.b.outer.some(([x, z]) => within(r, x, z)); };
const within = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = r[i], [d, e] = r[j]; if ((b > z) !== (e > z) && x < (d - a) * (z - b) / (e - b) + a) c = !c; } return c; };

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

// The wings of a house whose corners are (nearly) square: the biggest rectangles its outline holds, each right through it, so an L
// has two that cross. [{ c, u, v, hl, hw }] as rectOf gives, the biggest first; null when it is no such house.
export function wingsOf(r) {
  const m = minRect(r); if (!m) return null; const P = r.map(([x, z]) => [(x - m.c[0]) * m.u[0] + (z - m.c[1]) * m.u[1], (x - m.c[0]) * m.v[0] + (z - m.c[1]) * m.v[1]]);
  let slant = 0, all = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], dx = Math.abs(b[0] - a[0]), dz = Math.abs(b[1] - a[1]), L = Math.hypot(dx, dz); all += L; if (Math.min(dx, dz) > 0.16 * L) slant += L; } if (slant > 0.1 * all) return null;
  const lines = (k) => { const o = []; for (const v of P.map((p) => p[k]).sort((a, b) => a - b)) if (!o.length || v - o[o.length - 1] > 0.5) o.push(v); return o; }, A = lines(0), B = lines(1), n = A.length - 1, k = B.length - 1; if (n < 1 || k < 1 || n > 14 || k > 14) return null;
  const inside = (x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
  const cell = Array.from({ length: k }, (_, b) => Array.from({ length: n }, (_, a) => inside((A[a] + A[a + 1]) / 2, (B[b] + B[b + 1]) / 2))), bare = cell.map((q) => q.slice()), out = [];
  while (out.length < BUILDING.WINGS) {
    let best = null; for (let b0 = 0; b0 < k; b0++) for (let a0 = 0; a0 < n; a0++) {
      let a1 = n; for (let b1 = b0; b1 < k; b1++) { let a = a0; while (a < a1 && cell[b1][a]) a++; a1 = a; if (a1 === a0) break; const w = A[a1] - A[a0], h = B[b1 + 1] - B[b0]; if (Math.min(w, h) < BUILDING.WING) continue;
        let gain = 0; for (let b = b0; b <= b1; b++) for (let q = a0; q < a1; q++) if (bare[b][q]) gain += (A[q + 1] - A[q]) * (B[b + 1] - B[b]); const score = gain + 0.02 * w * h; if (gain > 2 && (!best || score > best.score)) best = { score, a0, a1, b0, b1 }; }
    }
    if (!best) break; for (let b = best.b0; b <= best.b1; b++) for (let q = best.a0; q < best.a1; q++) bare[b][q] = false;
    const w = A[best.a1] - A[best.a0], h = B[best.b1 + 1] - B[best.b0], ca = (A[best.a0] + A[best.a1]) / 2, cb = (B[best.b0] + B[best.b1 + 1]) / 2, u = w >= h ? m.u : m.v;
    out.push({ c: [m.c[0] + m.u[0] * ca + m.v[0] * cb, m.c[1] + m.u[1] * ca + m.v[1] * cb], u, v: [-u[1], u[0]], hl: Math.max(w, h) / 2, hw: Math.min(w, h) / 2 });
  }
  return out.length ? out : null;
}

// What a chunk's mesh is made of, filled by buildingMesh. pos: [x, y, z]; and for every corner
//   col  the coat's colour (its square root: dark ones keep their steps in a byte), and how many storeys the wall has (and 128, where a gable is over it and no eaves)
//   acc  the second colour (shutters, doors), and how light the frames are
//   fac  metres along the wall from its middle, metres up from the house's floor, windows a metre, a storey's height (negative: a gable's top)
//   sty  coat (and 32 times how the windows are framed on the plaster: BAND in src/facade-band.js); windows upstairs, the odd ones among them, and downstairs
//   win  which bay is the door (255: none), its kind and 16 times the wall's plan (src/facade-plan.js), the house's lot, how many bays there are (0: a roof, a blank wall)
//   roof the roof over it and where under it it lies (src/eaveshade.js); roofs: those of the house being built
export const mesh = () => ({ pos: [], col: [], acc: [], fac: [], sty: [], win: [], roof: [], roofs: null });
const TONE = new Map(), C0 = new THREE.Color();
const tone = (hex) => { let t = TONE.get(hex); if (!t) { C0.set(hex[0] === '~' ? hex.slice(1) : hex); const l = C0.r * 0.3 + C0.g * 0.59 + C0.b * 0.11, k = hex[0] === '#' ? 1 : 0.34; t = [C0.r, C0.g, C0.b].map((v) => Math.round(Math.sqrt(Math.max(0.012, Math.min(0.75, l + (v - l) * k) * (k < 1 ? 0.8 : 1))) * 255)); TONE.set(hex, t); } return t; };   // (~: a colour from the map; "red" is no paint)
// one flat piece: P [[x, y, z] ...] in triangles, F [along, up] for each corner; look: { colour, coat, k, floor, storeys, door, garage, n, row }
export function piece(M, S, P, F, { colour, coat, accent = S.accent, k = 0, floor = 2.8, storeys = 0, door = 255, kind = S.door, n = 0, upper = S.upper, other = S.other, ground = S.ground, plan = PLAN.NONE, open = false }) {
  const c = tone(colour), a = tone(accent), f = Math.round(S.frame * 255), over = M.roof && roofOver(M.roofs, P);
  for (let i = 0; i < P.length; i++) { M.pos.push(P[i][0], P[i][1], P[i][2]); M.col.push(c[0], c[1], c[2], storeys + (open ? 128 : 0)); M.acc.push(a[0], a[1], a[2], f); M.fac.push(F[i][0], F[i][1], k, floor); M.sty.push(coat + (storeys && coat === COAT.PLASTER ? 32 * (S.band || 0) : 0), upper, other, ground); M.win.push(door, kind + 16 * plan, S.seed, n); if (M.roof) tell(over, P[i], M.roof); }
}
// does the outline r leave some of a wing's box free? (looked at a hand inside the box's edge)
export function stepsBack(r, { c, u, v, hl, hw }) {
  const inside = (x, z) => { let k = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) k = !k; return k; };
  for (let q = 0; q <= 8; q++) for (const s of [1, -1]) for (const [a, w] of [[(q / 4 - 1) * (hl - 0.3), s * (hw - 0.3)], [s * (hl - 0.3), (q / 4 - 1) * (hw - 0.3)]]) if (!inside(c[0] + u[0] * a + v[0] * w, c[1] + u[1] * a + v[1] * w)) return true;
  return false;
}
// does the wall from a to b stand at the end of a wing? With a gable over it there are no eaves there to shade it
export const underGable = (wings, a, b) => wings.some(({ c, u, v, hl, hw }) => { const x = (a[0] + b[0]) / 2 - c[0], z = (a[1] + b[1]) / 2 - c[1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return Math.abs(Math.abs(x * u[0] + z * u[1]) - hl) < 0.6 && Math.abs(x * v[0] + z * v[1]) < hw && Math.abs((b[0] - a[0]) * u[0] + (b[1] - a[1]) * u[1]) < 0.3 * L; });
// how a wall L metres long is shared out among its windows: { n, k (of them a metre) }
export function baysOf(L, hut = false) { const [lo, hi] = BUILDING.BAY, w = L - 2 * BUILDING.EDGE; if (w < 1.7) return { n: 0, k: 0 }; const n = hut ? 1 : Math.max(1, Math.round(w / 3.1)); return { n, k: 1 / Math.max(lo, Math.min(hi, w / n)) }; }

// where a built house's door is: { x, z, on the wall, nx, nz: the way it looks } or null
export function doorOf(b) { if (!b.front || !b.style) return null; const [A, B] = b.front, L = Math.hypot(B[0] - A[0], B[1] - A[1]), w = baysOf(L, b.style.hut); if (!w.n) return null; const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], s = L / 2 + (Math.floor((b.style.seed / 251) * w.n) + 0.5 - w.n / 2) / w.k; return { x: A[0] + u[0] * s, z: A[1] + u[1] * s, nx: -u[1], nz: u[0] }; }
// One building into M: walls from (base - SINK) up to the eaves, then the roof. place: how people build there (src/house-style.js); low: for each
// corner of its outline how high the ground is there (the door goes where the wall is free of it). Returns the roof kind: 'gable' or 'hip' (one to each wing), 'pyramid' or 'flat'.
export function buildingMesh(b, base, M, place = placeAt(50, -120), low = null, ground = null) {
  // walls wind counter-clockwise seen from outside: ring clockwise in (x, z) (negative shoelace here)
  const turn = ringArea(b.outer) > 0, r = turn ? [...b.outer].reverse() : b.outer, n = r.length, area = Math.abs(ringArea(r)), G = low && (turn ? [...low].reverse() : low);
  const rect = rectOf(r) || ((m) => (m && area / m.area >= BUILDING.FILL ? m : null))(minRect(r)), wings = rect ? [rect] : n <= 40 ? wingsOf(r) : null;
  // on a slope the uphill side still stands a storey out of the ground. A height from the map is that of the whole house, roof and all
  const clear = G ? Math.max(...G) - base + 2.3 : 0, first = styleOf(place, b, area, b.h), pitched = !first.flat && !b.deck && area <= BUILDING.PITCHED_MAX_AREA && b.h <= place.tall, rise = pitched && wings ? Math.max(...wings.map((w) => w.hw)) * first.pitch : 0;
  const h = Math.max(b.known ? Math.max(b.h - rise * 0.8, b.h * 0.6, 2.4) : b.h, clear), S = styleOf(place, b, area, h), top = base + h, bot = base - BUILDING.SINK;
  const kind = pitched && wings ? (S.gable ? 'gable' : 'hip') : pitched && area <= BUILDING.HIP_MAX_AREA && convex(r) ? 'pyramid' : 'flat';
  const big = b.big = kind === 'flat' && isBigBox(S, r, area, h, b) ? restyleBox(S, b.id) : null;   // (a store, a school: src/bigbox.js)
  const second = !big && kind === 'flat' && isHotel(S, r, area, { place, church: b.church }) ? restyle(S, b.id, place) : null, W = r.map((p, i) => baysOf(Math.hypot(r[(i + 1) % n][0] - p[0], r[(i + 1) % n][1] - p[1]), S.hut));   // (a hotel: src/hotel.js)
  // (in the mountains a house too crooked or too tall for a gable has the same skirt of roof, and nothing else of a hotel's)
  const crooked = kind === 'flat' && !second && !big && wearsSkirt(S, place, area, b), skirted = (second || crooked) && skirtOf(r, S, b.id, top, place, b.deck, crooked ? 1 : undefined), wtop = kind === 'flat' && !skirted ? top + (S.hut ? 0.1 : BUILDING.PARAPET) : top;
  // a wall ends under the roof: where the outline stands out a little past the box its roof is laid over, the slope is already below
  // the walls' top there, and they came through it as a dark slit along the tiles
  const open = new Set(), under = (x, z) => { if (kind !== 'gable' && kind !== 'hip') return wtop - base; let y = -Infinity; for (const g of wings) { const X = x - g.c[0], Z = z - g.c[1], a = g.hl - Math.abs(X * g.u[0] + Z * g.u[1]), w = g.hw - Math.abs(X * g.v[0] + Z * g.v[1]), d = kind === 'hip' ? Math.min(a, w) : w; if (w > -S.eave && a > (kind === 'gable' ? 0.02 - S.eave * 0.8 : -S.eave)) y = Math.max(y, d * S.pitch); } open.add(y === -Infinity ? x + ',' + z : ''); return y > -0.001 || y === -Infinity ? h : h + y - BUILDING.UNDER; };
  const ends = (ax, az, bx, bz) => { const p = under(ax, az), q = under(bx, bz); let d = 0; for (let k = 1; k < 8; k++) d = Math.max(d, p + (q - p) * k / 8 - under(ax + (bx - ax) * k / 8, az + (bz - az) * k / 8)); return [p - d, q - d]; };   // (where two wings meet the roof can dip between the corners)
  // the door: in a wall wide enough, the freest of the ground, towards the house's road, then the longest
  const len = r.map((p, i) => Math.hypot(r[(i + 1) % n][0] - p[0], r[(i + 1) % n][1] - p[1])); let front = -1, best = Infinity; for (let i = 0; i < n; i++) { if (len[i] < 2.4) continue; const up = G ? (G[i] + G[(i + 1) % n]) / 2 - base : 0, v = up * 3 - Math.min(len[i], big ? 30 : 12) * 0.25 - towards(b.street, r[i], r[(i + 1) % n], up); if (v < best) { best = v; front = i; } }
  if (b.trades) front = b.wall;   // (its guests come in where its name is)
  // on a slope: how high the ground is before each wall, the door as high as it is there, and no windows under it (src/uphill.js)
  const before = (i) => { const A = r[i], B = r[(i + 1) % n], L = len[i] || 1, ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L; return (s) => { const y = ground ? ground(A[0] + ux * s - uz * UPHILL.OUT, A[1] + uz * s + ux * UPHILL.OUT) : null; return (y ?? (G ? G[i] + (G[(i + 1) % n] - G[i]) * Math.min(1, Math.max(0, s / L)) : base)) - base; }; };
  const sold = (i) => !!b.trades && b.trades.some((t) => t.i === i && t.kind !== 'inn'), doorAt = front < 0 || sold(front) ? null : baysOf(len[front], S.hut); const doorS = doorAt && len[front] / 2 + (Math.floor((S.seed / 251) * doorAt.n) + 0.5 - doorAt.n / 2) / doorAt.k;
  // (an inn keeps its name on the balcony over its door, so that one stays where it is)
  const fixed = !!b.trades && S.balcony; b.doorUp = G && doorAt && doorAt.n && !fixed ? doorLift(before(front), doorS, h, S.base ? S.base[0] : S.coat) : 0; const lost = G && doorAt && doorAt.n && fixed && before(front)(doorS) > UPHILL.LOST;
  if (b.doorUp) S.garage = false;
  b.box = kind === 'pyramid' ? minRect(r) : null;   // (for the shade under its eaves: src/eaveshade.js)
  const shape = { id: b.id, box: b.box, big, doorUp: b.doorUp, doorS, outer: b.outer, trades: b.trades, wall: b.wall, base, top, low: G, style: S, roof: kind, wings: kind === 'gable' || kind === 'hip' ? wings : null, front: front < 0 ? null : [r[front], r[(front + 1) % n]] }, first1 = front >= 0 ? firstDeck(shape) : 0, deck = first1 === 1;
  const hotel = b.hotel = crooked ? (skirted ? { plan: 0, second: null, runs: r.map(() => null), skirt: skirted, gables: [], n } : null) : second && hotelOf(r, S, b.id, { skirt: skirted, top, holes: b.holes, second, bays: (i) => W[i], door: (i) => (i === front && W[i].n ? Math.floor((S.seed / 251) * W[i].n) : 255), free: (i) => W[i].n > 2 });
  b.plans = r.map((_, i) => (hotel && hotel.runs[i] ? hotel.plan : S.hut || b.church || big ? PLAN.NONE : planFor(S.seed, i, baysOf(len[i]).n, i === front, deck && i === front)));
  b.sunk = G && !b.church && !(big && big.store) ? r.map((_, i) => { const w = baysOf(len[i], S.hut); return sold(i) || !w.n ? null : sunkBays(S, b.plans[i], len[i], w, i === front ? Math.floor((S.seed / 251) * w.n) : 255, before(i), i === front ? b.doorUp : 0, lost && i === front, { H: Math.min(...ends(...r[i], ...r[(i + 1) % n])), deck: i === front ? first1 : 0 }); }) : null; if (b.sunk && !b.sunk.some(Boolean)) b.sunk = null;
  M.roofs = roofsOf(shape, first1);
  const loading = big ? len.reduce((best, l, i) => (i !== front && !sold(i) && l > (best < 0 ? 0 : len[best]) ? i : best), -1) : -1;   // (the longest other wall)
  b.shopRows = null;   // [wall: so many storeys of it have no windows of the house's own]
  for (let i = 0; i < n; i++) {
    const [ax, az] = r[i], [bx, bz] = r[(i + 1) % n], L = len[i], hl = L / 2; if (L < 0.01) continue; const w = baysOf(L, S.hut), at = i === front && w.n ? Math.floor((S.seed / 251) * w.n) : 255;
    const look = { k: w.k, n: w.n, floor: S.floor, storeys: S.storeys, door: at, plan: b.plans[i], open: kind === 'gable' && underGable(wings, r[i], r[(i + 1) % n]) }, tops = ends(ax, az, bx, bz), wall = (y0, y1, o) => { const [p, q] = tops.map((y) => Math.min(y, y1 ?? y)); piece(M, S, [[ax, base + y0, az], [bx, base + y0, bz], [bx, base + q, bz], [ax, base + y0, az], [bx, base + q, bz], [ax, base + p, az]], [[-hl, y0], [hl, y0], [hl, q], [-hl, y0], [hl, q], [-hl, p]], { ...look, ...o }); };
    const skin = { colour: S.colour, coat: S.coat }, foot = S.base ? { colour: S.base[1], coat: S.base[0] } : skin;
    // a piece of it, s0 .. s1 m from its middle and y0 .. y1 over the floor; from: where its own storeys begin; bare: no windows in it
    const X = (s) => ax + (bx - ax) * (s + hl) / L, Z = (s) => az + (bz - az) * (s + hl) / L, part = (s0, s1, y0, y1, o, from = 0) => {
      const up = (s) => Math.min(y1 ?? Infinity, tops[0] + (tops[1] - tops[0]) * (s + hl) / L), p = Math.max(y0, up(s0)), q = Math.max(y0, up(s1)); if (Math.max(p, q) - y0 < 0.02) return;
      piece(M, S, [[X(s0), base + y0, Z(s0)], [X(s1), base + y0, Z(s1)], [X(s1), base + q, Z(s1)], [X(s0), base + y0, Z(s0)], [X(s1), base + q, Z(s1)], [X(s0), base + p, Z(s0)]], [[s0, y0 - from], [s1, y0 - from], [s1, q - from], [s0, y0 - from], [s1, q - from], [s0, p - from]], { ...look, ...o });
    }, bare = { n: 0, door: 255 };
    // the wall over its foot, y0 .. y1: a hotel's in its two skins
    const over = (s0, s1, y0, y1) => { if (big) { const y = wtop - base - big.high; part(s0, s1, y0, Math.min(y1 ?? y, y), big.panel); if (y1 === undefined) part(s0, s1, y, undefined, { ...big.band, ...bare }); } else if (!hotel || !hotel.runs[i]) part(s0, s1, y0, y1, skin); else for (const [a, c, on] of stretchesOf(hotel.runs[i], hl)) if (Math.min(s1, c) - Math.max(s0, a) > 1e-4) part(Math.max(s0, a), Math.min(s1, c), y0, y1, on ? hotel.second : skin); };
    if (big && (!sold(i) || !w.n)) {
      // panels between a low wall and a band under the roof; glass, windows and loading doors in their stretches of it
      const { PLINTH } = BIGBOX, H = wtop - base, y1 = H - big.high, back = i === loading, stays = w.n ? staysOf(big, b.id, i, w.n, at, back) : [[0, 1, 'shut', false]], s = (c) => (c <= 0 ? -hl : c >= w.n ? hl : (c - w.n / 2) / w.k), F = S.floor;
      for (const [c0, c1, what, two] of stays) {
        const [s0, s1] = w.n ? [s(c0), s(c1)] : [-hl, hl], skin = two ? big.other : big.panel, open = what === 'glass' || what === 'dock';
        if (what === 'rows') { part(s0, s1, -BUILDING.SINK, PLINTH, big.plinth); part(s0, s1, PLINTH, y1, skin); } else if (open) { part(s0, s1, -BUILDING.SINK, F, { ...skin, ground: what === 'dock' ? BAY.GARAGE : BAY.SHOP + big.ware, kind: BAY.ENTRY }); part(s0, s1, F, y1, what === 'glass' && y1 > 1.7 * F ? skin : { ...skin, ...bare }); } else { part(s0, s1, -BUILDING.SINK, PLINTH, { ...big.plinth, ...bare }); part(s0, s1, PLINTH, y1, { ...skin, ...bare }); }
      }
      part(-hl, hl, y1, undefined, { ...big.band, ...bare });
      if (w.n) for (const q of [...portalOf(big, stays, w, F, H, -BUILDING.SINK - 0.6), ...piersOf(big, stays, w, hl, y1, -BUILDING.SINK)]) {
        const o = [-(bz - az) / L, (bx - ax) / L], c = (s, d, y) => [X(s) + o[0] * d, base + y, Z(s) + o[1] * d], { s0, s1, o0, o1, y0, y1: t } = q, f = (A, B, C, D, a, b1) => piece(M, S, [A, B, C, A, C, D], [[0, 0], [a, 0], [a, b1], [0, 0], [a, b1], [0, b1]], { ...look, ...(q.skin || (q.post ? big.plinth : big.band)), ...bare });
        f(c(s0, o1, y0), c(s1, o1, y0), c(s1, o1, t), c(s0, o1, t), s1 - s0, t - y0); f(c(s1, o1, y0), c(s1, o0, y0), c(s1, o0, t), c(s1, o1, t), o1 - o0, t - y0); f(c(s0, o0, y0), c(s0, o1, y0), c(s0, o1, t), c(s0, o0, t), o1 - o0, t - y0);
        if (!q.post) { f(c(s1, o0, y0), c(s0, o0, y0), c(s0, o0, t), c(s1, o0, t), s1 - s0, t - y0); f(c(s0, o1, t), c(s1, o1, t), c(s1, o0, t), c(s0, o0, t), s1 - s0, o1 - o0); f(c(s0, 0, y0), c(s1, 0, y0), c(s1, o1, y0), c(s0, o1, y0), s1 - s0, o1); }
      }
      continue;
    }
    if (sold(i) && w.n) {
      // a wall with shops: each has its own windows, a door and its sign's colour, as high as the street is before it
      for (const { t, c0, c1, door } of shopRuns(b.trades, i, w.n, 1 / w.k, at)) {
        const s0 = c0 ? (c0 - w.n / 2) / w.k : -hl, s1 = c1 < w.n ? (c1 - w.n / 2) / w.k : hl, l = shopLift(t, r, G, base, top, S.floor), own = t.kind === 'inn' ? foot : { ...foot, ground: BAY.SHOP + wareOf(t), kind: BAY.ENTRY, door, accent: lookOf(t)[0] };
        if (t.kind !== 'inn') { b.shopRows ||= r.map(() => 0); b.shopRows[i] = Math.max(b.shopRows[i], Math.ceil((l + S.floor) / S.floor - 0.02)); }
        if (!l) { part(s0, s1, -BUILDING.SINK, S.floor, own); over(s0, s1, S.floor); continue; }
        const y = l + S.floor, next = Math.ceil(y / S.floor - 0.02) * S.floor; part(s0, s1, -BUILDING.SINK, l, { ...foot, ...bare }); part(s0, s1, l, y, { ...own, storeys: 1 + Math.max(0, Math.floor((h - y) / S.floor)) }, l); part(s0, s1, y, next, mezzanine(S, skin, next - y, h - next) || { ...skin, ...bare }, y); over(s0, s1, next);
      }
      continue;
    }
    // a garage beside the door, where the wall has room for one
    if (at < 255 && S.garage && w.n > 1) wall(-BUILDING.SINK, S.floor, { colour: S.base ? S.base[1] : S.colour, coat: S.base ? S.base[0] : S.coat, ground: BAY.GARAGE });
    else wall(-BUILDING.SINK, S.base ? S.floor : undefined, { colour: S.base ? S.base[1] : S.colour, coat: S.base ? S.base[0] : S.coat });
    if (hotel && S.base) over(-hl, hl, S.floor);
    else if (S.floor < wtop - base - 0.1 && (S.base || (at < 255 && S.garage && w.n > 1))) wall(S.floor, undefined, { colour: S.colour, coat: S.coat });
  }
  const R = { colour: S.roofColour, coat: S.roof }, roof = (T, F) => { const p = T.flat(); if (faces(p) < 0) { T = [T[0], T[2], T[1]]; F = [F[0], F[2], F[1]]; } piece(M, S, T, F, R); }, quad = (A, B, C, D, a, b1, c, d) => { roof([A, B, C], [a, b1, c]); roof([A, C, D], [a, c, d]); };
  let high = wtop;
  if (kind === 'gable' || kind === 'hip') {
    for (const g of wings) {
      const { c: [cx, cz], u, v, hl, hw } = g, p = S.pitch, O = S.eave, eave = top - O * p, ridge = top + hw * p, HL = hl + (kind === 'gable' ? O * 0.8 : O), HW = hw + O, up = Math.hypot(1, p) * HW, at = (a, w, y) => [cx + u[0] * a + v[0] * w, y, cz + u[1] * a + v[1] * w]; high = Math.max(high, ridge); g.ridge = ridge;
      if (kind === 'gable') {
        const w = hw * p > 2 && hw > 1.9 && !S.hut ? { n: 1, k: 1 / 3 } : { n: 0, k: 0 }, gap = h - Math.min(...r.map(([x, z]) => under(x, z))), face = { colour: S.peak ? S.peak[1] : S.colour, coat: S.peak ? S.peak[0] : S.coat, ...w, floor: -2.5, storeys: 1, ground: hw * p > 2.9 ? S.upper : BAY.SMALL };
        // (where the walls end lower, the gable goes down behind them)
        if (gap > 0.01) for (const e of [1, -1]) { const y = top - gap - BUILDING.TUCK, q = top - BUILDING.TUCK, A = at(e * (hl - 0.02), e * hw, y), B = at(e * (hl - 0.02), -e * hw, y), C = at(e * (hl - 0.02), -e * hw, q), D = at(e * (hl - 0.02), e * hw, q), f = (w0, v0) => [w0, v0 - top]; piece(M, S, [A, B, C, A, C, D], [f(-hw, y), f(hw, y), f(hw, q), f(-hw, y), f(hw, q), f(-hw, q)], face); }
        for (const e of [1, -1]) piece(M, S, [at(e * (hl - 0.02), e * hw, top - BUILDING.TUCK), at(e * (hl - 0.02), -e * hw, top - BUILDING.TUCK), at(e * (hl - 0.02), 0, ridge)], [[-hw, -BUILDING.TUCK], [hw, -BUILDING.TUCK], [0, hw * p]], face);
        for (const sd of [1, -1]) quad(at(-HL, sd * HW, eave), at(HL, sd * HW, eave), at(HL, 0, ridge), at(-HL, 0, ridge), [-HL, 0], [HL, 0], [HL, up], [-HL, up]);
      } else {
        const q = Math.max(0, HL - HW); for (const sd of [1, -1]) quad(at(-HL, sd * HW, eave), at(HL, sd * HW, eave), at(q, 0, ridge), at(-q, 0, ridge), [-HL, 0], [HL, 0], [q, up], [-q, up]);
        for (const e of [1, -1]) roof([at(e * HL, HW, eave), at(e * HL, -HW, eave), at(e * q, 0, ridge)], [[-HW, 0], [HW, 0], [0, up]]);
      }
    }
    // where the outline steps back under its roof, the wall there ends at the eaves and the slope is high over it: a boarded ceiling closes the gap
    for (const g of wings) {
      const { c: [cx, cz], u, v, hl, hw } = g, y = top - BUILDING.SOFFIT, at = (a, w) => [cx + u[0] * a + v[0] * w, y, cz + u[1] * a + v[1] * w]; if (!stepsBack(r, g)) continue;
      const [A, B, C, D] = [at(-hl, -hw), at(hl, -hw), at(hl, hw), at(-hl, hw)], f = [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]], dn = faces([...A, ...B, ...C]) > 0; piece(M, S, dn ? [A, C, B, A, D, C] : [A, B, C, A, C, D], (dn ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map((k) => f[k]), { colour: S.colour, coat: S.wood ? S.coat : COAT.SIDING });
    }
  } else if (kind === 'pyramid') {
    // every eave edge rises to a point over the centroid
    const k = coneOver(r, S.eave), { ring: e, c: [cx, cz], half } = k, up = Math.max(1.2, half * S.pitch); high = top + up; const eave = coneEave(k, top, high);
    for (let i = 0; i < n; i++) { const [ax, az] = e[i], [bx, bz] = e[(i + 1) % n], L = Math.hypot(bx - ax, bz - az) / 2; roof([[ax, eave, az], [bx, eave, bz], [cx, high, cz]], [[-L, 0], [L, 0], [0, Math.hypot(up, half)]]); }
  }
  if (hotel && hotel.skirt) {
    const p = S.peak ? { colour: S.peak[1], coat: S.peak[0] } : hotel.second; buildSkirt(hotel, top, { roof, look: { colour: '#6e6b66', coat: COAT.GRAVEL }, put: (P, F, o) => piece(M, S, P, F, o), face: (g) => ({ ...p, n: 1, k: 1 / 3, floor: -2.5, storeys: 1, ground: g.half * g.p > 2.9 ? S.upper : BAY.SMALL }) }); high = hotel.skirt.crest;
  }
  b.tip = b.tower = null; if (b.church) steeple(b, wings, base, top, (P, F, o) => piece(M, S, P, F, o), S, place);
  // a flat roof; and under several wings' roofs a ceiling, so no gap between them looks into the house
  if (kind === 'flat' || (wings && wings.length > 1)) { const t = triangulate({ outer: b.outer, holes: b.holes || [] }), flat = kind === 'flat' ? top : top - 0.05; for (let j = 0; j < t.length; j += 6) { const T = [0, 2, 4].map((q) => [t[j + q], flat, t[j + q + 1]]), F = T.map((q) => [q[0], q[2]]), was = [R.coat, R.colour]; if (kind === 'flat') { R.coat = COAT.GRAVEL; R.colour = S.hut ? S.roofColour : '#6e6b66'; } roof(T, F); [R.coat, R.colour] = was; } }
  b.base = base; b.top = top; b.rim = wtop; b.low = G; b.roofY = high; b.style = S; b.wings = kind === 'gable' || kind === 'hip' ? wings : null; b.roof = kind; b.front = front < 0 ? null : [r[front], r[(front + 1) % n]]; b.ring = r; b.face = front; b.bare = r.map(([x, z]) => open.has(x + ',' + z));   // (bare: no wing's roof reaches that corner)
   b.ends = r.map((p, i) => ends(...p, ...r[(i + 1) % n]).map((y) => base + y)); b.bays = (i) => baysOf(len[i], S.hut); const side = front < 0 ? -1 : len.findIndex((l, i) => i !== front && l > 4.6 && (!G || G[i] + G[(i + 1) % n] - 2 * base < 1.6)); b.side = side < 0 ? null : [r[side], r[(side + 1) % n]];   // kept on the building for the camera, the bike and what is built on it up close
  return kind;
}
// the wall between a shop that stands higher than its house's floor (the street climbs past it) and the next storey of the house: high enough, it has a row
// of windows of its own, as high as there is room for (a chalet with a street of shops under it had metres of blank boards there). null: too low
export const MEZZANINE = { LEAST: 0.95, FULL: 1.9 };   // m: small windows from the first, the storey's own from the second
export function mezzanine(S, skin, high, over = 0) {   // over: m of wall over it (its paint and the rain's marks go by the whole wall)
  if (high < MEZZANINE.LEAST) return null;
  return { ...skin, door: 255, plan: PLAN.NONE, storeys: 1 + Math.max(0, Math.round(over / high)), floor: high, ground: high < MEZZANINE.FULL ? BAY.SMALL : S.upper === BAY.FRENCH ? BAY.CASEMENT : S.upper };
}
// a house's style, and what its trade makes of it: a shop has no garage and no firewood; a church has tall windows and nothing else
export function styleOf(place, b, area, h) {
  const S = houseStyle(place, b.id, area, h, b.colour); if (b.trades) return Object.assign(S, { garage: false, wood: false, hut: false, ground: S.ground === BAY.SMALL ? BAY.CASEMENT : S.ground }); if (!b.church) return S;
  const stone = place.name === 'highlands' || place.name === 'desert' || lot(b.id, 31) < 0.2, boards = place.name === 'east' || place.name === 'west' || place.name === 'south';
  return Object.assign(S, { flat: false, gable: true, hut: false, hall: false, garage: false, wood: false, balcony: false, chimney: false, base: null, storeys: 1, floor: h, pitch: Math.max(0.85, S.pitch), eave: Math.min(0.5, S.eave), coat: stone ? COAT.STONE : boards ? COAT.SIDING : COAT.PLASTER, colour: stone ? '#8f897e' : '#ebe6da', upper: BAY.SASH, other: BAY.SASH, ground: BAY.SASH, door: BAY.FRENCH, accent: '#4a3020', frame: 0.2 });
}
// a church's tower at one end of its nave, a chapel's little one astride the ridge. Inside the outline, so it stands in nobody's way
function steeple(b, wings, base, top, put, S, place) {
  if (!wings) return; const g = wings[0], { c, u, v, hl, hw } = g, small = hl * hw * 4 < 80, e = lot(b.id, 32) < 0.5 ? 1 : -1, half = small ? Math.min(0.6, hw * 0.4) : Math.min(2.6, hw * 0.55), a = e * (hl - half - (small ? 0.4 : 0.05)), x = c[0] + u[0] * a, z = c[1] + u[1] * a, ridge = g.ridge ?? top;
  const y0 = small ? ridge - half * S.pitch - 0.3 : base - BUILDING.SINK, y1 = small ? ridge + 1.3 : ridge + 1.5 + half * 1.6, bell = small ? 1.3 : half * 1.7, P = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([p, q]) => [x + (u[0] * p + v[0] * q) * half, z + (u[1] * p + v[1] * q) * half]), tall = half * (small ? 2.6 : place.name === 'riviera' ? 1.2 : 3.6), tip = y1 + tall, o = 1.12, wall = { colour: S.colour, coat: S.coat };
  const Q = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([p, q]) => [x + (u[0] * p + v[0] * q) * half * o, z + (u[1] * p + v[1] * q) * half * o]), copper = lot(b.id, 33) < 0.35, roof = { colour: copper ? '#6f9282' : S.roofColour, coat: copper ? COAT.SEAM : COAT.SLATE };
  for (let i = 0; i < 4; i++) {
    const A = P[i], B = P[(i + 1) % 4], side = (lo, hi, w) => put([[A[0], lo, A[1]], [B[0], lo, B[1]], [B[0], hi, B[1]], [A[0], lo, A[1]], [B[0], hi, B[1]], [A[0], hi, A[1]]], [[-half, 0], [half, 0], [half, hi - lo], [-half, 0], [half, hi - lo], [-half, hi - lo]], { ...wall, ...w });
    side(y0, y1 - bell, {}); side(y1 - bell, y1, { k: 0.5 / half, n: 1, storeys: 1, floor: -bell, ground: BAY.BARN });
    const C = Q[i], D = Q[(i + 1) % 4]; put([[C[0], y1 - 0.05, C[1]], [D[0], y1 - 0.05, D[1]], [x, tip, z]], [[-half, 0], [half, 0], [0, tall]], roof);
  }
  b.tip = [x, tip, z]; b.tower = { foot: P, y1, tip: b.tip, u, v };
}
const faces = (p) => (p[5] - p[2]) * (p[6] - p[0]) - (p[3] - p[0]) * (p[8] - p[2]);   // y of (B - A) x (C - A): does it look at the sky?

// What the slope changes about a house's walls, for whoever comes near (src/house-dress.js; from farther off nobody could tell, and a village has
// thousands of them): a skin a finger's breadth before the wall, bare where its windows would open into the earth, and the door on the ground before it.
export function uphillSkin(b, M) {
  if (!b.sunk && !b.doorUp || !b.ring) return 0; const { ring: r, style: S, base } = b, F = S.floor, H = b.top - base, n = r.length, foot = S.base ? { colour: S.base[1], coat: S.base[0] } : { colour: S.colour, coat: S.coat }, skin = { colour: S.colour, coat: S.coat }, bare = { n: 0, door: 255 }; let made = 0; M.roofs = roofsOf(b, firstDeck(b));
  for (let i = 0; i < n; i++) {
    const A = r[i], B = r[(i + 1) % n], L = Math.hypot(B[0] - A[0], B[1] - A[1]), w = L < 0.01 ? { n: 0 } : baysOf(L, S.hut), lift = i === b.face ? b.doorUp : 0, sunk = b.sunk && b.sunk[i]; if (!w.n || !sunk && !lift) continue;
    const hl = L / 2, at = i === b.face ? Math.floor((S.seed / 251) * w.n) : 255, ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L, tops = b.ends[i].map((y) => y - base), look = { k: w.k, n: w.n, floor: F, storeys: S.storeys, door: at, plan: b.plans[i], open: b.roof === 'gable' && underGable(b.wings, A, B) };
    const X = (s) => A[0] + ux * (s + hl) - uz * UPHILL.SKIN, Z = (s) => A[1] + uz * (s + hl) + ux * UPHILL.SKIN;
    // a piece of it, s0 .. s1 m from its middle and y0 .. y1 over the floor; from: where its own storeys begin
    const part = (s0, s1, y0, y1, o, from = 0) => {
      if (S.base && y0 < F && y1 > F) { part(s0, s1, y0, F, o, from); part(s0, s1, F, y1, o, from); return; }
      const up = (s) => Math.min(y1, tops[0] + (tops[1] - tops[0]) * (s + hl) / L), p = Math.max(y0, up(s0)), q = Math.max(y0, up(s1)); if (Math.max(p, q) - y0 < 0.02) return; made++;
      piece(M, S, [[X(s0), base + y0, Z(s0)], [X(s1), base + y0, Z(s1)], [X(s1), base + q, Z(s1)], [X(s0), base + y0, Z(s0)], [X(s1), base + q, Z(s1)], [X(s0), base + p, Z(s0)]], [[s0, y0 - from], [s1, y0 - from], [s1, q - from], [s0, y0 - from], [s1, q - from], [s0, p - from]], { ...look, ...(y0 < F ? foot : skinAt(b.hotel, i, (s0 + s1) / 2, skin)), ...o });
    }, { mid, half, stretches } = columns(w, hl, at, lift, sunk);
    // a piece of bare wall from y0 up to y1, with the small windows in it (UPHILL.OVER)
    const lights = [...(sunk && sunk.lights || [])], v = F / BAY.H, wide = UPHILL.STRIP / (w.k * BAY.W), bay = (c) => (c + 0.5 - w.n / 2) / w.k, small = { storeys: 1, ground: BAY.SMALL, plan: PLAN.NONE, door: 255 };
    const wall = (s0, s1, y0, y1) => {
      let s = s0; for (const [c, from] of lights) { const m = bay(c); if (m < s0 || m > s1) continue; const a = from + 0.98 * v, z = from + 2.26 * v; if (a < y0) continue; part(s, m - wide, y0, y1, bare); part(m - wide, m + wide, y0, a, bare); part(m - wide, m + wide, a, z, small, from); if (z < y1) part(m - wide, m + wide, z, y1, bare); s = m + wide; }
      if (s1 - s > 1e-4) part(s, s1, y0, y1, bare);
    };
    const skins = b.hotel && b.hotel.runs[i] ? stretchesOf(b.hotel.runs[i], hl) : [[-hl, hl]];
    for (const [s0, s1, k] of stretches) for (const [a, c] of skins) if (Math.min(s1, c) - Math.max(s0, a) > 1e-4) wall(Math.max(s0, a), Math.min(s1, c), -BUILDING.SINK, k * F);
    if (lift) {   // a cellar's wall, the door over it, and wall up to the next whole storey
      const over = sunk && sunk.over, up = Math.min(lift + F, over || Infinity), next = over || Math.ceil(up / F - 0.02) * F; part(mid - half, mid + half, -BUILDING.SINK, lift + UPHILL.SHOE, bare); part(mid - half, mid + half, lift + UPHILL.SHOE, Math.min(up, next), { storeys: 1 + Math.max(0, Math.floor((H - up) / F)) }, lift); if (next > up + 0.02) wall(mid - half, mid + half, up, next);
    }
  }
  return made;
}

// ---------- the paint (src/facade-paint.js), asked for once there is a house to wear it ----------
const layers = (N, n, format, px) => { const t = new THREE.DataArrayTexture(px, N, N, n); t.format = format; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.colorSpace = THREE.NoColorSpace; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
export const FACADE_U = { coats: { value: layers(1, COAT.COUNT, THREE.RGBAFormat, new Uint8Array(COAT.COUNT * 4).map((_, i) => (i % 4 === 1 ? 0 : 128))) }, bays: { value: layers(1, LAYERS, THREE.RGBAFormat, new Uint8Array(LAYERS * 4).map((_, i) => (i & 3 || i >> 2 >= BAY.COUNT ? 0 : 128))) } };
// where a wall has its openings (src/reveal.js); none until the paint is here, or a house would stand there with frames round nothing
export const OPEN_U = { value: OPENING_U.value.map(() => new THREE.Vector4(-9, -9, 0, 0)) };
let asked = false;
// up(fn): when to hand a texture over (one a frame: src/world.js)
export function growFacades(loader, up = (fn) => fn()) {
  if (asked) return; asked = true;
  loader.request({ kind: 'facades', urgent: true }).then((r) => {
    if (!r.ok) { asked = false; return; } const put = (u, t, then) => up(() => { u.value.dispose(); u.value = t; if (then) then(); });
    put(FACADE_U.coats, layers(COAT.N, COAT.COUNT, THREE.RGBAFormat, r.coats)); put(FACADE_U.bays, layers(BAY.N, LAYERS, THREE.RGBAFormat, r.bays), () => { OPEN_U.value = OPENING_U.value; });
  });
}

// Lambert wearing that paint: a wall looks up its coat, and the window or door of the bay it is in; which one, the wall says (sty, win).
// what the skins are of (src/matter.js), where no window is: planks, stone, brick, slate, clay. A metal roof has its sheen from src/skins.js and glass its own
// below, so those take none here; frames and doors are painted
const HOUSE = `{ float c = vSty.x;
  if (c > 0.5 && c < 2.5 || abs(c - 4.0) < 0.5 || c > 13.5) ${partOf('wood', '1.0')} else if (abs(c - 3.0) < 0.5 || abs(c - 6.0) < 0.5) ${partOf('rock', '1.0')} else if (abs(c - 7.0) < 0.5) ${partOf('tile', '1.0')} else if (c > 10.5 && c < 13.5) ${partOf('leaf', '1.0')}
  if (c > 7.5 && c < 9.5) matK = matF = 0.0; ${partOf('paint', '1.0 - skinBare')} matF *= 1.0 - bGlass; matK *= 1.0 - bGlass; }`;
// Glass mirrors the sky. One-sided: every piece is wound to look outwards (tested), and a house's far walls cost nothing.
// Behind the glass, up to FAR metres away (fading out from FADE on), a room about DEEP metres deep; a pane hangs up to TILT / 2 off true, and
// flashes (FLASH times the sun's light) where it mirrors the sun this nearly (SUN, as cosines).
export const ROOM = { DEEP: 2.8, FADE: 26, FAR: 40, TILT: 0.05, FLASH: 2.2, SUN: [0.9965, 0.9995], ACROSS: 22 };
// What a pane shows of the way it looks (r), from a point `along` its wall and `up` it: trees and roofs ACROSS metres off, which slide by as
// you do, the sky over them, pale low down, with clouds in it. Zigzags instead of noise: no sin() of big numbers.
const MIRROR_GLSL = SKY_THERE_GLSL + `
#ifdef USE_FOG
float zig(float x) { return abs(fract(x) - 0.5) * 2.0; }
vec3 mirrored(vec3 r, float along, float up) {
  float flat1 = max(length(r.xz), 0.05), s = along + ${ROOM.ACROSS.toFixed(1)} * (r.x + r.z) / flat1, h = up + ${ROOM.ACROSS.toFixed(1)} * r.y / flat1;
  float top = 4.0 + 5.0 * zig(s * 0.043) * zig(s * 0.017 + 0.3) + 2.2 * zig(s * 0.19) + 0.7 * zig(s * 0.83);
  vec2 c = r.xz / (max(r.y, 0.0) + 0.35); float cloud = smoothstep(0.45, 0.8, zig(c.x * 0.7 + 0.35 * zig(c.y * 0.9)) * 0.6 + zig(c.y * 0.8 + 0.3 * zig(c.x * 1.3)) * 0.4);
  // (the sky as it is there, at sunset too; clouds as bright as the air)
  if (h < top - 0.4) return fogColor * vec3(0.1, 0.12, 0.09); vec3 sky = mix(skyThere(r, fogColor * vec3(0.78, 0.86, 0.96), fogColor * vec3(0.42, 0.58, 0.92)), fogColor * vec3(1.0, 0.99, 0.97), cloud * 0.55);
  return mix(fogColor * vec3(0.1, 0.12, 0.09), sky, smoothstep(top - 0.4, top + 0.4, h));
}
#endif
`;
export function facadeMaterial() {
  const m = new THREE.MeshLambertMaterial({ side: THREE.FrontSide, shadowSide: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLit = windowLight; sh.uniforms.softOn = softOn; sh.uniforms.coatMap = FACADE_U.coats; sh.uniforms.bayMap = FACADE_U.bays; sh.uniforms.uMoss = MOSS_U; sh.uniforms.OPENING = OPEN_U;
    const V = (way) => `${way} vec4 vFac; flat ${way} vec4 vCol, vAcc, vSty, vWin;`;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 fac, col, acc, sty, win;\n${V('out')}\n${EAVE_VERTEX[0]}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFac = fac; vCol = vec4(col.rgb * col.rgb, mod(col.a * 255.0 + 0.5, 128.0) - 0.5); vAcc = vec4(acc.rgb * acc.rgb, acc.a + (col.a > 0.5 ? 2.0 : 0.0) + 4.0 * floor(sty.x / 32.0)); vSty = vec4(mod(sty.x, 32.0), sty.yzw); vWin = win; ' + EAVE_VERTEX[1]);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${V('in')}\nuniform float uLit; uniform mediump sampler2DArray coatMap, bayMap; ${WINDOW_GLSL} vec3 halo = vec3(0.0); float bGlass = 0.0, lamp = 0.0; vec2 bOdd = vec2(0.0); vec3 bLamp = vec3(1.0);\n${AGE_PARS}${SKIN_PARS}`).replace(AFTER_PARS, AFTER_PARS + MIRROR_GLSL + EAVE_FRAGMENT + REVEAL_PARS).replace('#include <normal_fragment_begin>', skinNormal(revealNormal('#include <normal_fragment_begin>'))).replace('#include <lights_fragment_begin>', skinLights(revealLights(eaveLights(THREE.ShaderChunk.lights_fragment_begin))))
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec4 coat = texture(coatMap, vec3(vFac.xy * ${(1 / COAT.M).toFixed(3)}, vSty.x));   // (tone, how much of it is something else, and its slopes: src/skins.js)
      vec3 wall = mix(vCol.rgb, vSty.x > ${COAT.FLOWERS - 0.5} ? mix(vAcc.rgb, vCol.rgb, wetP.w) : vec3(0.34, 0.32, 0.28) * (0.4 + dot(vCol.rgb, vec3(0.7))), coat.g) * coat.r * 2.0;   // (no blossom under snow)
      if (vSty.x > ${COAT.FLOWERS - 0.5}) wall = mix(wall, vec3(0.62, 0.66, 0.72), wetP.w * smoothstep(0.3, 0.55, coat.r + 0.12));   // (it lies on the leaves instead)
      ${AGE_GLSL}
      // a house of wood or plaster stands on a footing of concrete: it keeps the walls off the wet ground, and where the ground falls away more of it shows
      if (vCol.a > 0.5 && vFac.w > 0.0 && vFac.y < ${BUILDING.FOOTING} && (vSty.x < ${COAT.STONE - 0.5} || abs(vSty.x - ${COAT.LOGS}.0) < 0.5)) { skinBare = 1.0 - smoothstep(${BUILDING.FOOTING}, ${BUILDING.FOOTING} - max(0.015, fwidth(vFac.y)), vFac.y); wall = mix(wall, vec3(0.3, 0.29, 0.27) * (0.72 + 0.56 * coat.r), 1.0 - skinBare); }
      if (vWin.w > 0.5 || vCol.a > 0.5) {
        float fh = abs(vFac.w); vec2 qx = dFdx(vFac.xy) * vec2(vFac.z, 1.0 / fh), qy = dFdy(vFac.xy) * vec2(vFac.z, 1.0 / fh), q = vec2(vFac.x * vFac.z + vWin.w * 0.5, vFac.y / fh), cell = floor(q);
        // which window: the wall's plan says (src/facade-plan.js bayOf)
        float plan = floor(vWin.y / 16.0), role = 0.0, on = cell.y, c0 = cell.x - (vWin.x > 254.0 ? 0.0 : vWin.x), own = 1.0 - step(0.5, abs(cell.x - vWin.x));
        if (plan < ${PLANS.length}.0 && cell.y > -0.5 && (cell.y > 0.5 || vSty.w < ${BAY.GARAGE}.0)) {
          float x = mod((mod(vWin.z + 0.5, 2.0) > 1.0 ? -c0 : c0) + ${PLAN.DOOR}.5, ${PLAN.W}.0), y = cell.y < ${PLAN.DECKS + 0.5} ? cell.y : 1.0 + floor(mod(cell.y - 0.5, ${PLAN.DECKS}.0));
          role = floor(texelFetch(bayMap, ivec3(int(x), int(plan * ${PLAN.H}.0 + y + 0.01), ${BAY.COUNT}), 0).r * 255.0 + 0.5);
          if (role == ${PLAN.STAIR}.0 && !(cell.y < 0.5 && own > 0.5) && vCol.a > 1.5) { q.y -= ${PLAN.HALF}; cell.y = floor(q.y); if (cell.y > vCol.a - 1.5 || cell.y < on - 0.5) role = ${PLAN.BLANK}.0; }   // (on the landing: src/facade-plan.js landing; under it there is wall, not the head of the door below)
        }
        // a window, told apart from the same one on another house, the same on every phone: whole numbers all the way (as src/house-trim.js windowNumber has it)
        #define M251(v) floor(mod((v) + 0.5, 251.0))
        float h1 = M251(vWin.z + cell.x * 37.0 + cell.y * 101.0 + 2510.0), h2 = M251(h1 * h1 + cell.x * 11.0 + cell.y * 5.0 + 527.0), rnd = (h2 + 0.5) / 251.0, odd = (M251(h2 * h2 + h1 * 29.0) + 0.5) / 251.0;
        float down = 1.0 - step(0.5, cell.y), door = down * (1.0 - step(0.5, abs(cell.x - vWin.x))) * (1.0 - step(0.5, on)), kind = role == ${PLAN.STAIR}.0 ? ${BAY.SMALL}.0 : role == ${PLAN.FRENCH}.0 ? ${BAY.FRENCH}.0 : down > 0.5 ? vSty.w : role == ${PLAN.OTHER}.0 ? vSty.z : vSty.y; kind = mix(kind, mod(vWin.y, 16.0), door);
        kind = min(kind, ${BAY.SHOP}.0); float far = length(vViewPosition); vec3 N, T3, Y = viewMatrix[1].xyz, d = vec3(0.0);
        #define LOOK if (d.z == 0.0) { vec3 look = -vViewPosition / far; N = normalize(vNormal); T3 = cross(Y, N); d = vec3(dot(look, T3), dot(look, Y), max(-dot(look, N), 0.02)); }${REVEAL_GLSL}
        vec4 b = texture(bayMap, vec3(at2, floor(kind + 0.5)));
        // every picture ends in plain wall; beside a stairwell, whose windows sit half a storey up, the height jumps and with it the size of picture the phone picks: a pale hair. So the last dot is plain by rule
        if (abs(q.x - cell.x - 0.5) > 0.5 - min(abs(qx.x) + abs(qy.x), 0.1)) b = vec4(0.5, 0.0, 0.0, 0.0);
        if (q.y - cell.y > 1.0 - clamp(fwidth(q.y), 0.006, 0.3)) b = vec4(0.5, 0.0, 0.0, 0.0);   // (no sill of the next one up: the picture repeats)
        float in1 = step(0.0, q.x) * step(q.x, vWin.w) * step(0.0, q.y) * step(q.y, vCol.a) * (role == ${PLAN.BLANK}.0 && door < 0.5 ? 0.0 : 1.0); b = mix(vec4(0.5, 0.0, 0.0, 0.0), b, in1);
        // the side of the opening: of what the wall is of, or of the frame's boards in a wall of wood
        if (in1 < 0.5) { k3 = 0.0; inTurn = 0.0; inSun = 1.0; } else { vec4 side = vec4(0.5, 0.0, 0.0, vSty.x < ${COAT.PLASTER + 0.5} || abs(vSty.x - ${COAT.STONE}.0) < 0.5 || abs(vSty.x - ${COAT.BRICK}.0) < 0.5 ? 0.0 : 1.0); b = mix(b, side, max(k3, rim)); }
        vec3 frame = mix(vec3(0.055, 0.035, 0.022), vec3(0.78, 0.76, 0.71), mod(vAcc.a, 1.99)), pane = vec3(0.1, 0.115, 0.13); bGlass = b.g * b.a; bOdd = vec2(rnd, odd) - 0.5;
        float lit = 0.0, shop = in1 * step(${BAY.ENTRY - 0.5}, kind);
        if (bGlass > 0.02 && far < ${ROOM.FAR.toFixed(1)}) {
          // a room behind the glass: which of its walls the look through this dot of the pane ends on
          LOOK vec3 size = vec3(1.0 / vFac.z, fh, ${ROOM.DEEP.toFixed(1)} + odd), at = vec3((at2 - cell) * size.xy, 0.0);
          vec3 t3 = (step(0.0, d) * size - at) / (d + vec3(equal(d, vec3(0.0))) * 1e-4); float t = min(t3.x, min(t3.y, t3.z)); vec3 h = (at + d * t) / size;
          vec3 paper = mix(vec3(0.2, 0.19, 0.17), mix(vec3(0.2, 0.15, 0.11), vec3(0.12, 0.16, 0.17), rnd), odd), room = t == t3.y ? (d.y > 0.0 ? vec3(0.23) : vec3(0.1, 0.065, 0.04)) : paper;
          // on the wall at the back a picture or a doorway, and something standing along the walls
          if (t == t3.z) { vec2 a = abs(h.xy - vec2(0.3 + 0.4 * rnd, odd < 0.5 ? 0.62 : 0.38)); room *= 1.0 - 0.6 * step(a.x, odd < 0.5 ? 0.13 : 0.16) * step(a.y, odd < 0.5 ? 0.11 : 0.38); }
          if (t != t3.y) room = mix(room, vec3(0.055, 0.045, 0.04), step(h.y, 0.2 + 0.22 * fract(rnd * 7.0)) * step(0.3, fract(h.x * 1.4 + h.z * 1.7 + rnd * 5.0)));
          float gone = smoothstep(${ROOM.FADE.toFixed(1)}, ${ROOM.FAR.toFixed(1)}, far), day = 2.1 - 1.5 * h.z; lit = 1.0 - gone;
          pane = mix(mix(room * day, pane, gone), pane, smoothstep(0.38, 0.52, b.r));   // (a curtain hangs in front of it)
          if (shop > 0.5) {
            // a shop: its wares stand a little way behind the glass (not behind the door), and again along the back wall; each window begins elsewhere in
            // the picture, every other one is turned round, and clothes and such in other colours
            float ware = floor(vSty.w - ${BAY.SHOP - 0.5}), way = mod(cell.x + vWin.z + 0.5, 2.0) > 1.0 ? -1.0 : 1.0, dye = ware == ${WARE.WEAR}.0 || ware == ${WARE.GIFTS}.0 ? floor(rnd * 3.0) : 0.0;
            vec2 p = at2 - cell + d.xy / d.z * ${GOODS.IN} / size.xy; vec4 front = textureGrad(bayMap, vec3(way * p.x + odd, clamp(p.y, 0.004, 0.99), ware + ${WARES}.0), qx * way, qy); front.a *= step(0.0, p.y) * step(p.y, 1.0) * (kind < ${BAY.SHOP - 0.5} && at2.x - cell.x > 0.62 ? 0.0 : 1.0);
            room = t == t3.y ? (d.y > 0.0 ? vec3(0.5, 0.47, 0.42) : vec3(0.2, 0.14, 0.09)) : mix(vec3(0.42, 0.37, 0.3), vec3(0.36, 0.38, 0.37), odd);
            if (t == t3.z) { vec4 back = textureGrad(bayMap, vec3(0.37 - way * h.x, h.y, ware + ${WARES}.0), qx * way, qy); room = mix(room, back.rgb * back.rgb * ${GOODS.BACK}, back.a); }
            front.rgb *= front.rgb; if (dye > 1.5) front.rgb = front.gbr; else if (dye > 0.5) front.rgb = front.brg;
            pane = mix(vec3(0.1, 0.115, 0.13), mix(room * (1.15 - 0.6 * h.z), front.rgb, front.a) * (0.6 + 0.4 * smoothstep(0.0, 0.14, 0.78 - (q.y - cell.y))) * 0.5 / max(b.r, 0.12), lit);
          }
        }
        ${BAND_GLSL}
        vec3 part = mix(mix(frame, vAcc.rgb, b.b), pane, b.g);
        skinBare *= 1.0 - max(b.a, inTurn); wall = mix(wall, part, b.a) * b.r * 2.0 * (1.0 - (1.0 - inDim) * in1); bLamp = mix(vec3(1.0), min(part * vec3(3.1, 3.7, 5.0) * (1.0 - 0.74 * shop), 0.85), lit * smoothstep(0.05, 0.3, b.g));   // (a lamp lights the things in the room, each in its own colour)
        rnd *= 1.0 - 0.6 * shop;   // shops leave theirs on
        lamp = (1.0 - step(${LIT.toFixed(2)} * uLit, rnd)) * (0.55 + 0.45 * odd) * bGlass * (0.35 + 1.6 * b.r) + 0.05 * shop * bGlass;   // evenings: some rooms have their lights on (none at all by day)
        if (inTurn > 0.0 || inDim < 1.0) halo += vec3(1.0, 0.6, 0.27) * ((1.0 - step(${LIT.toFixed(2)} * uLit, rnd)) * ${REVEAL.LAMP} * uLit * (0.55 + 0.45 * odd) * k3 * (1.0 - shop));   // (it lies on the sides of the window)
        // on Low its light spreads over the wall round it here (the others have the frame's own bloom)
        if (softOn > 0.5 && in1 > 0.5 && shop < 0.5 && rnd <= ${LIT.toFixed(2)} * uLit) halo += vec3(1.0, 0.6, 0.27) * (paneGlow(bayMap, q, floor(kind + 0.5)) * uLit * (0.55 + 0.45 * odd));
        // shade under the eaves, and the damp and dirt at a wall's foot
        if (vFac.w > 0.0) wall *= (1.0 - (mod(vAcc.a, 4.0) > 1.5 ? 0.0 : 0.42) * exp(-max(vCol.a * fh - vFac.y, 0.0) * 1.7)) * mix(0.68, 1.0, smoothstep(-0.3, 0.8, vFac.y));
      }
      // snow lies on whatever looks up: the tops of garden walls, sills, steps, benches, graves. On slabs and cobbles it is trodden through, a gravel path is swept
      if (wetP.w > 0.0 && abs(vSty.x - ${COAT.GRAVEL}.0) > 0.5) { float lies = wetP.w * smoothstep(0.55, 0.8, dot(normalize(vNormal), viewMatrix[1].xyz)); if (lies > 0.0) wall = mix(wall, ${SNOW_WHITE} * (0.86 + 0.24 * coat.r), lies * (abs(vSty.x - ${COAT.STONE}.0) < 0.5 ? smoothstep(0.42, 0.56, coat.r + 0.06) * 0.85 : 1.0)); }
      diffuseColor.rgb = wall;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.56, 0.22) * lamp * 0.95 * bLamp + halo;')
      // splashed and grimy just above the ground outside, wherever the house's floor is (the tree shade has read how high that ground lies)
      .replace('#include <opaque_fragment>', `${SKIN_SHEEN}if (tsGround > -9e4 && vFac.w > 0.0) outgoingLight *= 1.0 - vec3(0.3, 0.33, 0.37) * exp(-2.6 * max((vec4(-vViewPosition - viewMatrix[3].xyz, 0.0) * viewMatrix).y - tsGround, 0.0));
      if (bGlass > 0.02) {
        // the pane: what it mirrors. No two hang quite alike, so each shows its own piece of the sky and of what stands across the way
        vec3 toEye = normalize(vViewPosition), T = cross(viewMatrix[1].xyz, normal), rv = reflect(-toEye, normalize(normal + T * bOdd.x * ${ROOM.TILT} + viewMatrix[1].xyz * bOdd.y * ${ROOM.TILT})), rw = (vec4(rv, 0.0) * viewMatrix).xyz;
        float fr = 0.12 + 0.74 * pow(1.0 - abs(dot(normal, toEye)), 3.0);
        #ifdef USE_FOG
          outgoingLight += bGlass * fr * mirrored(rw, dot((vec4(-vViewPosition - viewMatrix[3].xyz, 0.0) * viewMatrix).xyz, (vec4(T, 0.0) * viewMatrix).xyz), vFac.y);
        #endif
        #if NUM_DIR_LIGHTS > 0
          outgoingLight += directionalLights[0].color * treeSS.x * bGlass * ${ROOM.FLASH} * smoothstep(${ROOM.SUN[0]}, ${ROOM.SUN[1]}, dot(rv, directionalLights[0].direction));
        #endif
      }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'dl-facade-21';
  return wettenAs(m, 'roof', undefined, 'wall', HOUSE);   // rain: darker walls, roofs shine
}
// M as a geometry: small numbers in bytes, and a wall's or a roof's two triangles share the two corners they have in common. (A village
// is 100 000 triangles in one view: that is a third less to work out in every frame, and to keep.)
export function facadeGeometry(M) { const job = facading(M); let s; while (!(s = job.next()).done); return s.value; }
// the same a few hundred corners at a time (building a village must not hold up a frame)
export function* facading(M) {
  const P = M.pos, F = M.fac, O = M.roof && M.roof.length ? M.roof : null, n = P.length / 3, keep = new Uint32Array(n), nor = new Int8Array(n * 4), idx = n > 65535 ? new Uint32Array(n) : new Uint16Array(n); let m = 0, last = -1;   // (last: where the triangle before this one began, if its corners are still free to share)
  const same = (a, b) => { for (let k = 0; k < 3; k++) if (P[a * 3 + k] !== P[b * 3 + k]) return false; for (let k = 0; k < 4; k++) if (F[a * 4 + k] !== F[b * 4 + k] || M.col[a * 4 + k] !== M.col[b * 4 + k] || M.sty[a * 4 + k] !== M.sty[b * 4 + k] || M.win[a * 4 + k] !== M.win[b * 4 + k] || M.acc[a * 4 + k] !== M.acc[b * 4 + k]) return false; if (O) for (let k = 0; k < TOLD; k++) if (O[a * TOLD + k] !== O[b * TOLD + k]) return false; return true; };
  for (let i = 0; i < n; i += 3) {
    if (i % 1536 === 1533) yield;
    const o = i * 3, ax = P[o + 3] - P[o], ay = P[o + 4] - P[o + 1], az = P[o + 5] - P[o + 2], bx = P[o + 6] - P[o], by = P[o + 7] - P[o + 1], bz = P[o + 8] - P[o + 2]; let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
    const l = 127 / (Math.hypot(x, y, z) || 1); x = Math.round(x * l); y = Math.round(y * l); z = Math.round(z * l); const put = (v) => { keep[m] = v; nor[m * 4] = x; nor[m * 4 + 1] = y; nor[m * 4 + 2] = z; return m++; };
    // [A, B, C], [A, C, D] lying in one plane
    if (last >= 0 && same(i, last) && same(i + 1, last + 2)) { const q = idx[last] * 4; if (Math.abs(nor[q] - x) < 2 && Math.abs(nor[q + 1] - y) < 2 && Math.abs(nor[q + 2] - z) < 2) { idx[i] = idx[last]; idx[i + 1] = idx[last + 2]; idx[i + 2] = put(i + 2); last = -1; continue; } }
    for (let k = 0; k < 3; k++) idx[i + k] = put(i + k); last = i;
  }
  const g = new THREE.BufferGeometry(), take = function* (from, w, A) { for (let i = 0; i < m; i++) { if ((i & 4095) === 4095) yield; for (let k = 0, o = keep[i] * w; k < w; k++) A[i * w + k] = from[o + k]; } return A; };
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.setAttribute('position', new THREE.BufferAttribute(yield* take(P, 3, new Float32Array(m * 3)), 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor.slice(0, m * 4), 4, true)); g.setAttribute('fac', new THREE.BufferAttribute(yield* take(F, 4, new Float32Array(m * 4)), 4));
  for (const [k, norm] of [['col', true], ['acc', true], ['sty', false], ['win', false]]) g.setAttribute(k, new THREE.BufferAttribute(yield* take(M[k], 4, new Uint8Array(m * 4)), 4, norm));
  if (O) { const B = new THREE.InterleavedBuffer(yield* take(O, TOLD, new Int16Array(m * TOLD)), TOLD); for (const [k, w, o] of [['roofAt', 4, 0], ['roofIs', 4, 4], ['roofLo', 4, 8], ['roofUp', 2, 12]]) g.setAttribute(k, new THREE.InterleavedBufferAttribute(B, w, o)); }
  g.computeBoundingSphere(); return g;
}

// the land about the houses on a coarse grid: 2 where one stands within YARD[0] m, 1 within YARD[1]
export function yardsOf(list) {
  if (!list.length) return null; const c = BUILDING.YARD_CELL, [r2, r1] = BUILDING.YARD; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  const B = list.map((b) => { let a = Infinity, e = -Infinity, f = Infinity, g = -Infinity; for (const [x, z] of b.outer) { a = Math.min(a, x); e = Math.max(e, x); f = Math.min(f, z); g = Math.max(g, z); } x0 = Math.min(x0, a); x1 = Math.max(x1, e); z0 = Math.min(z0, f); z1 = Math.max(z1, g); return [a, e, f, g]; });
  const w = Math.ceil((x1 - x0 + 2 * r1) / c) + 1, h = Math.ceil((z1 - z0 + 2 * r1) / c) + 1, a = new Uint8Array(w * h), ox = x0 - r1, oz = z0 - r1;
  for (const [v, r] of [[1, r1], [2, r2]]) for (const b of B) { const i0 = Math.floor((b[0] - r - ox) / c), i1 = Math.floor((b[1] + r - ox) / c), j0 = Math.floor((b[2] - r - oz) / c), j1 = Math.floor((b[3] + r - oz) / c); for (let j = Math.max(0, j0); j <= j1 && j < h; j++) a.fill(v, j * w + Math.max(0, i0), j * w + Math.min(w, i1 + 1)); }
  return { x: ox, z: oz, c, w, h, a };
}
export const inBoxes = (boxes, x, z) => boxes.some((b) => x > b[0] && x < b[1] && z > b[2] && z < b[3]);
// Builds and holds the buildings of an area in 2 km chunks (one mesh each, culled on their own). A chunk is
// redone when more ground comes in while some of its buildings still wait for theirs (touch()); building runs
// a few milliseconds per frame at most, resuming where it stopped, so a big village never stalls a frame.
export class Buildings {
  constructor(root, place = null) {
    this.root = root; this.place = place || undefined; this.list = []; this.chunks = new Map(); this.queue = []; this.count = 0; this.pending = 0; this.built = 0; this.index = null;
    this.mat = facadeMaterial(); this.dress = new HouseDress(root, this.mat, { make: facading, piece, mesh, skin: uphillSkin }); this.boards = new Boards(root);   // (what they wear up close)
  }
  set(list) {
    const seen = new Set();
    this.clear();
    this.list = list.filter((b) => !seen.has(b.id) && seen.add(b.id));
    this.index = new WaterIndex(this.list, 16); this.dress.set(this.list);
    for (const b of this.list) {
      const k = Math.floor(b.outer[0][0] / BUILDING.CHUNK) + ',' + Math.floor(b.outer[0][1] / BUILDING.CHUNK);
      let c = this.chunks.get(k); if (!c) this.chunks.set(k, (c = { bs: [], mesh: null, built: 0, pending: 0, queued: false, box: [Infinity, -Infinity, Infinity, -Infinity] }));
      c.bs.push(b); const B = c.box, [x, z] = b.outer[0]; if (x < B[0]) B[0] = x; if (x > B[1]) B[1] = x; if (z < B[2]) B[2] = z; if (z > B[3]) B[3] = z;
    }
    for (const c of this.chunks.values()) this.enqueue(c);
    this.tally(); this.yards = yardsOf(this.list); this.boards.set(this.list);
  }
  // how close to a house: 2 within YARD[0] m, 1 within YARD[1], else 0
  yard(x, z) { const y = this.yards; if (!y) return 0; const i = Math.floor((x - y.x) / y.c), j = Math.floor((z - y.z) / y.c); return i < 0 || j < 0 || i >= y.w || j >= y.h ? 0 : y.a[j * y.w + i]; }
  get dirty() { return this.queue.length > 0 || this.pending > 0; }
  enqueue(c) { if (!c.queued) { c.queued = true; this.queue.push(c); } }
  // more ground came in: redo the chunks still waiting for some
  touch() { for (const c of this.chunks.values()) if (c.pending > 0 || !c.mesh && c.bs.length) this.enqueue(c); }
  // the ground in these boxes [x0, x1, z0, z1] has changed: their chunks are built anew
  redo(boxes) { for (const c of this.chunks.values()) { const B = c.box, by = boxes.filter((o) => o[0] <= B[1] && o[1] >= B[0] && o[2] <= B[3] && o[3] >= B[2]); if (by.length && c.bs.some((b) => inBoxes(by, b.outer[0][0], b.outer[0][1]))) { c.work = null; this.enqueue(c); } } }
  tally() { let n = 0, p = 0; for (const c of this.chunks.values()) { n += c.built; p += c.pending; } this.count = n; this.pending = p + this.queue.reduce((a, c) => a + (c.built + c.pending ? 0 : c.bs.length), 0); }
  // is (x, z) inside a building's footprint? Trees and grass stay out.
  inside(x, z) { return !!this.index && this.index.wet(x, z); }
  // ... or within TRUNK m of its wall? No tree stands there: one grew out of a porch's roof, its trunk before the door. By the map alone, so that friends see the same trees
  walled(x, z) { if (!this.index || this.yard(x, z) < 2) return false; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; if (this.index.wet(x + Math.cos(a) * BUILDING.TRUNK, z + Math.sin(a) * BUILDING.TRUNK)) return true; } return this.index.wet(x, z); }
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
      const w = c.work ||= { i: 0, M: mesh(), pending: 0, built: 0 };
      while (w.i < c.bs.length) {
        const b = c.bs[w.i++], near = this.roads && this.roads(); if (near) b.street = streetOf(b, near);
        let base = Infinity; const low = [];
        for (const [x, z] of b.outer) { const h = ground(x, z); if (h == null) { base = null; break; } low.push(h); if (h < base) base = h; }
        if (base == null) { w.pending++; b.roofY = b.top = b.base = undefined; }
        else { buildingMesh(b, base, w.M, this.place, low, ground); w.built++; }
        if ((w.i & 1) === 0 && performance.now() - t0 > budget) { this.tally(); return; }
      }
      // (the old mesh stands until the new one is whole)
      if (w.M.pos.length && !w.geo) { w.job ||= facading(w.M); let s; do s = w.job.next(); while (!s.done && performance.now() - t0 < budget); if (!s.done) { this.tally(); return; } w.geo = s.value; }
      this.queue.shift(); c.queued = false; c.work = null;
      if (c.mesh) { this.root.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh = null; }
      if (w.geo) {
        c.mesh = new THREE.Mesh(w.geo, this.mat); c.mesh.name = 'buildings'; c.mesh.castShadow = true; c.mesh.receiveShadow = true;
        this.root.add(c.mesh);
      }
      c.built = w.built; c.pending = w.pending; this.built++; this.dress.renew(c.bs);
      if (performance.now() - t0 > budget) break;
    }
    this.tally();
  }
  get meshes() { const m = []; for (const c of this.chunks.values()) if (c.mesh) m.push(c.mesh); return m; }
  get mesh() { return this.meshes[0] || null; }
  clear() {
    for (const c of this.chunks.values()) if (c.mesh) { this.root.remove(c.mesh); c.mesh.geometry.dispose(); }
    this.chunks = new Map(); this.queue = []; this.yards = null; this.dress.clear(); this.boards.clear();
  }
  dispose() { this.clear(); this.mat.dispose(); }
}
