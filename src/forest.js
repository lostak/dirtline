// The forest around the rider at real density. Each terrain tile plants trees from its imagery, but thinned to
// a budget (a few thousand over ~2 km²), so a trail through a real forest rode past scattered trees over a
// photo of canopy. Here the canopy cover the imagery shows (decode.js canopyGrid) is planted at a real stand
// density in a ring around the rider, in cached 32 m chunks: two instanced draw calls, a time budget per
// frame, solid like every other tree, and growing out of the ground at the ring's edge so it never pops.
// Full-detail trees near the rider, the light versions past half the ring.
// plantChunk is pure (tested); Forest wires it to the world and three.js.
import * as THREE from '../vendor/three.module.min.js';
import { sent } from './sent.js';
import { wettenAs } from './rain.js';
import { overShade } from './castshade.js';
import { logMaterial, logLook, bed, LOG, MOSS_U } from './deadwood.js';
import { MOSSED, stoneLook, cutBelow, lie } from './rocks.js';
import { stoneColor } from './cliff.js';
import { juniperShare } from './climate.js';
import { JUNIPER, TREE_FERN } from './foliage.js';
import { leafyShare } from './woods.js';
import { TREE_FERNS, MOSS as MOSSY } from './kin.js';
import { openness, isYoung, seedling, youngSize, outgrown, fitted, letDown, uneven, roomFor, habitOf, wideAt } from './stature.js';
import { SNAG } from './snag.js';
import { inView, viewOf, TURN } from './inview.js';
import { OLIVE } from './grove-at.js';
import { FOOT, footOf, girth, setFoot, deadFoot, footing } from './treefoot.js';

export const CHUNK = 32;
// a tree fern's shadow, and the room its trunk takes, are a broadleaf tree's of this size
export const FERN_SIZE = 0.5, FERN_NEAR = 26;   // m: nearer than this a tree fern has all of its fronds
// R: ring radius (m) around the rider, S: planting grid (m; one site per S x S, jittered).
// A full-canopy cell gets one tree per site: S 3.5 m = ~800 stems/ha, a dense conifer stand.
// Where trees stand by themselves, in the open, nothing further out would show them, and one after another they would come up
// out of the ground at R. So those (LONE.OPEN: src/stature.js openness) are drawn out to L, N of them at most.
export const FOREST = { low: { R: 55, S: 4.4, L: 170, N: 320 }, medium: { R: 85, S: 3.9, L: 230, N: 600 }, high: { R: 115, S: 3.5, L: 300, N: 1000 } };
export const LONE = { OPEN: 0.25, FADE: 35 };   // m over which they grow, at L

const hash = (i, j, k = 0) => { let h = (i * 374761393 + j * 668265263 + k * 2246822519) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// broadleaf trees mix in lower down (valleys), conifers own the high slopes (same rule as the tile trees)
// a stand of mostly broadleaf trees: this share fewer of them, this much bigger. Mixed woods (half or less) are as they were
export const HARDWOOD = { FEWER: 0.36, WIDER: 1.14, FROM: [0.5, 0.8] };
export const hardwood = (leafy) => Math.min(1, Math.max(0, (leafy - HARDWOOD.FROM[0]) / (HARDWOOD.FROM[1] - HARDWOOD.FROM[0])));
export const broadShare = (y) => leafyShare(y);   // (where nothing better is known: src/woods.js)

// Forest-floor debris on the same sites: fallen logs under canopy (LOG per site at full cover, lying where the
// ground is clear end to end) and boulders, scattered everywhere but piling up on steep ground (scree slopes
// and outcrops, where the slope passes STEEP).
export const DEBRIS = { LOG: 0.05, LOG_MIN_CANOPY: 0.4, BOULDER: 0.012, BOULDER_STEEP: 0.2, STEEP: 0.5, SUNK: 0.5, CLOSE: { R: 40, MOST: 48 } };   // SUNK: how much of a boulder is in the ground (of its height above and below the middle)
// ground slope (rise per metre) at (x, z)
const slopeAt = (w, x, z) => Math.hypot(w.ground(x + 1, z) - w.ground(x - 1, z), w.ground(x, z + 1) - w.ground(x, z - 1)) / 2;
// forest-floor moss on boulders (linear)
const MOSS = new THREE.Color().setRGB(0.3, 0.36, 0.19, THREE.SRGBColorSpace);
export const boulderOdds = (slope) => DEBRIS.BOULDER + DEBRIS.BOULDER_STEEP * Math.max(0, Math.min(1, (slope - DEBRIS.STEEP) / 0.5));

// Trees for chunk (ci, cj): [x, y, z, scale, kind, ...] (kind 0 conifer, 1 broadleaf, 2 juniper: y is then under the
// ground, src/foliage.js JUNIPER, 3 tree fern, 4 dead spruce or pine, 5 olive tree: src/grove.js), and whether any site
// still lacked data (canopy or ground not loaded yet: build again later).
// (y is lower than the ground for a tree with branches down to it: src/stature.js)
// w: { canopyAt(x, z) -> 0..1 | undefined, room(x, z) -> m to the nearest trail's edge (optional), pine() -> are the conifers pines, clear(x, z) -> bool (no trail / lift / jump there),
//      has(x, z) -> ground loaded, ground(x, z), dryAt(x, z) -> 0..1 (src/climate.js; optional) }
export function plantChunk(w, ci, cj, S, C = CHUNK) {
  const out = [], debris = [], lone = [];
  let incomplete = false;
  const dry = w.dryAt ? juniperShare(w.dryAt((ci + 0.5) * C, (cj + 0.5) * C)) : 0;
  const i0 = Math.ceil((ci * C) / S), i1 = Math.ceil(((ci + 1) * C) / S), j0 = Math.ceil((cj * C) / S), j1 = Math.ceil(((cj + 1) * C) / S);
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const x = (i + 0.1 + hash(i, j, 1) * 0.8) * S, z = (j + 0.1 + hash(i, j, 2) * 0.8) * S;
    const c = w.canopyAt(x, z);
    if (c === undefined || !w.has(x, z)) { incomplete = true; continue; }
    if (w.grove && w.grove(x, z)) continue;   // (no woods in an olive grove)
    debrisAt(w, i, j, x, z, c, debris, dry); if (w.fernAt) underFerns(w, i, j, S, out, lone);
    // canopy share decides how many sites carry a tree; under ~30% cover it's open ground with a few
    const empty = hash(i, j, 3) >= (c < 0.3 ? c * 0.5 : c), open = dry < 1 ? openness(w.canopyAt, x, z) : 0;
    if (empty && !seedling(open, hash(i, j, 14))) continue;
    if (!w.clear(x, z)) continue;
    const alone = (dry < 1 ? open : openness(w.canopyAt, x, z)) >= LONE.OPEN ? 1 : 0;
    const y = w.ground(x, z), h = hash(i, j, 4);
    if (empty && dry > 0) continue;
    if (hash(i, j, 12) < dry) { const s = (0.8 + h * 0.55) * JUNIPER.SIZE; out.push(x, y - JUNIPER.SINK * s, z, s, 2); lone.push(alone); continue; }
    if (w.fernAt && !empty && c >= TREE_FERNS.WOODS && hash(i, j, 17) < w.fernAt(x, z, y)) { out.push(x, y, z, 0.6 + h * 0.65, 3); lone.push(0); continue; }
    const leafy = w.leafyAt ? w.leafyAt(x, z, y) : broadShare(y), broad = hash(i, j, 5) < leafy, grown = broad && !w.slim ? hardwood(leafy) : 0;
    // hardwoods stand further apart than spruces, under wider crowns (but not aspens: slim)
    if (hash(i, j, 13) < HARDWOOD.FEWER * grown) continue;
    const young = empty || isYoung(open, hash(i, j, 15)), sort = broad ? 2 : w.pine && w.pine() ? 1 : 0, room = w.room ? roomFor(w.room(x, z), x, z) : Infinity; let s = (0.8 + h * 0.55) * (1 + (HARDWOOD.WIDER - 1) * grown) * (young ? youngSize(hash(i, j, 16)) : sort < 2 ? outgrown(h) : 1);
    if (!sort) s = fitted(open, s, room);
    // a conifer in the woods, dead on its feet: a pole with its top gone (src/snag.js)
    if (sort < 2 && !young && w.snags && c >= SNAG.WOODS && !alone && hash(i, j, 19) < w.snags) { out.push(x, y, z, 0.62 + 0.62 * hash(i, j, 20), 4); lone.push(0); continue; }
    out.push(x, y - Math.max(letDown(sort, young, open, s, room), uneven(sort, hash(i, j, 18), s, room)), z, s, broad ? 1 : 0); lone.push(alone);
  }
  // (they stand by themselves: drawn as far out as those)
  if (w.olives) w.olives(ci * C, (ci + 1) * C, cj * C, (cj + 1) * C, (x, z, s) => { if (!w.has(x, z)) { incomplete = true; return; } const y = w.ground(x, z); if (!w.clear(x, z) || w.inWall(y, slopeAt(w, x, z))) return; out.push(x, y, z, s, 5); lone.push(1); });
  return { trees: new Float32Array(out), lone: Uint8Array.from(lone), debris: new Float32Array(debris), incomplete };
}
// young and small tree ferns under the trees and along the trail, wherever the forest has a site: most of what is green at eye height there.
// Only one tall enough to ride under holds its fronds out over the trail
function underFerns(w, i, j, S, out, lone) {
  const { SHARE, FROM, SIZE } = TREE_FERNS.LOW, r = hash(i, j, 21); if (r >= TREE_FERNS.SHARE * SHARE) return;
  const x = (i + hash(i, j, 22)) * S, z = (j + hash(i, j, 23)) * S, c = w.canopyAt(x, z); if (!(c >= FROM) || !w.has(x, z)) return;
  const y = w.ground(x, z); if (r >= w.fernAt(x, z, y) * SHARE || !w.clear(x, z)) return;
  const h = hash(i, j, 24), s = SIZE[0] + (SIZE[1] - SIZE[0]) * h, room = w.room ? w.room(x, z) : Infinity; if (s < 0.85 && TREE_FERN.LEN * s * 0.85 > room) return;
  out.push(x, y, z, s, 3); lone.push(0);
}
// debris on site (i, j): pushes [x, y, z, kind (0 log, 1 boulder), size (log radius / boulder radius), yaw,
// pitch (logs: along their length; boulders: 0), length (logs; boulders 0)]
function debrisAt(w, i, j, x, z, c, out, dry = 0) {
  const r = hash(i, j, 6), h = hash(i, j, 7);
  if (c >= DEBRIS.LOG_MIN_CANOPY && r < DEBRIS.LOG * c * (1 - dry)) {
    const L = 3 + h * 7, yaw = hash(i, j, 8) * Math.PI, ux = Math.cos(yaw) * L / 2, uz = -Math.sin(yaw) * L / 2;
    // clear end to end (every 1.5 m: a trail's clear margin is wider than half of that, so none slips between)
    const n = Math.ceil(L / 1.5);
    for (let k = 0; k <= n; k++) { const f = (2 * k) / n - 1; if (!w.clear(x + ux * f, z + uz * f)) return; }
    const [y, rise] = bed((t) => w.ground(x + ux * t, z + uz * t), L);
    out.push(x, y, z, 0, 0.16 + hash(i, j, 9) * 0.18, yaw, Math.atan(rise), L);
    return;
  }
  // a separate draw keeps boulders independent of logs
  if (hash(i, j, 10) < boulderOdds(slopeAt(w, x, z))) {
    if (!w.clear(x, z)) return;
    out.push(x, w.ground(x, z), z, 1, 0.35 + h * h * 1.4, hash(i, j, 11) * 6.283, 0, 0);
  }
}

// tree i of a mesh: at (x, y, z), sc big, turned and shaded its own way. sort: as in plantChunk; gum: the local broadleaves' tint
const _look = [0, 0, 0], _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
// red: the share of the conifers that are dying, their needles gone the colour of rust
// how far a living one goes to yellow or to blue; a dying one's tint, by how red it is known (r over b), and what is left of its bark's light
export const HUE = { WARM: 0.07, RUST: [1.9, 0.62, 0.5], KNOWN: 2.6, BARK: 0.82 };
function put(im, i, x, y, z, sc, sort, gum, red = 0) {
  const h = Math.abs((x * 12.9898 + z * 78.233) % 1), v = 0.82 + h * 0.26, fern = sort === 3, snag = sort === 4;
  _q.setFromAxisAngle(_up, (x * 2.399 + z * 1.13) % 6.283); _s.set(sc, sc * (0.9 + h * 0.25), sc); _p.set(x, y - (fern ? 0.05 : snag ? 0 : 0.3), z);
  if (sort === 5) { _s.x *= OLIVE.WIDE; _s.z *= OLIVE.WIDE; _s.y *= OLIVE.HIGH; _p.y -= OLIVE.SUNK * sc; }
  _m.compose(_p, _q, _s).toArray(im.full.mat, i * 16);
  _c.setRGB(v, v * 0.98, v * (sort && !fern && !snag ? 0.9 : 1)); if (sort === 2) _c.setRGB(v * JUNIPER.TINT[0], v * JUNIPER.TINT[1], v * JUNIPER.TINT[2]); else if (sort === 5) _c.setRGB(v * OLIVE.TINT[0], v * OLIVE.TINT[1], v * OLIVE.TINT[2]); else if (sort === 1 && gum) _c.setRGB(_c.r * gum[0], _c.g * gum[1], _c.b * gum[2]);
  if (sort < 2) {   // no two of them the same green
    const t = Math.abs((x * 7.137 + z * 3.931) % 1), k = (t - 0.5) * 2 * HUE.WARM * (sort ? 0.7 : 1);
    if (!sort && t < red) { _c.r *= HUE.RUST[0]; _c.g *= HUE.RUST[1]; _c.b *= HUE.RUST[2]; } else { _c.r *= 1 + k; _c.b *= 1 - k; }
  }
  _c.toArray(im.full.col, i * 3);
}
// Everything laid out round the rider is kept in `full`; the mesh itself gets the part of it that is in view (Forest.look)
const REACH = 7, STEP = 3;   // m: the widest half of a crown (or a log); how far the camera goes before what is in view is picked again
const keepFull = (im) => { const n = im.instanceMatrix.count; im.full = { mat: new Float32Array(n * 16), col: new Float32Array(n * 3), n: 0 }; return im; };
// The nearest first: what a crown hides is then never painted, a tenth of a frame's work in the woods. order: which of the n (their matrices
// one after the other in mat) are in view, from the nearest to the farthest by the metre; -> how many. Without a view: all of them
const ROW = { M: 256, at: new Uint32Array(257), near: new Uint8Array(0), order: new Uint32Array(0) };
export function nearFirst(mat, n, x, z, view, order = null) {
  if (ROW.near.length < n) { ROW.near = new Uint8Array(n * 2); ROW.order = new Uint32Array(n * 2); } const { at, near } = ROW, O = order || ROW.order; at.fill(0);
  for (let i = 0; i < n; i++) { const dx = mat[i * 16 + 12] - x, dz = mat[i * 16 + 14] - z; if (view && !inView(dx, dz, REACH + STEP, view)) { near[i] = 255; continue; } at[(near[i] = Math.min(254, Math.sqrt(dx * dx + dz * dz) | 0)) + 1]++; }
  for (let b = 1; b < ROW.M; b++) at[b] += at[b - 1]; const k = at[255]; for (let i = 0; i < n; i++) if (near[i] < 255) O[at[near[i]]++] = i; return k;
}
function pick(im, x, z, view) {
  const { mat, col, n } = im.full, M = im.instanceMatrix, K = im.instanceColor; let k = 0;
  if (!view) { M.array.set(mat.subarray(0, n * 16)); K.array.set(col.subarray(0, n * 3)); k = n; }
  else for (const N = nearFirst(mat, n, x, z, view); k < N; k++) {
    const i = ROW.order[k], a = i * 16;
    for (let j = 0, b = k * 16; j < 16; j++) M.array[b + j] = mat[a + j];
    K.array[k * 3] = col[i * 3]; K.array[k * 3 + 1] = col[i * 3 + 1]; K.array[k * 3 + 2] = col[i * 3 + 2];
  }
  im.count = k; if (!k) return;
  sent(k, M, K);
}

// How far off a tree is as a share of how near it has to be to get its full shape (a small one's detail is lost sooner): below 1 it does
export const nearness = (d, sc, near) => d / (near * Math.min(1, 0.3 + sc)), SPARE = 1.05;
// list: [nearness, kind], the nearest first; room: how many more of each kind fit. How many of them get in, and up to which nearness
// (half way to the next one: the graphics chip works it out for itself, a hair differently)
export function roomed(list, room) {
  const left = [...room]; let k = 0; while (k < list.length && list[k][0] < 1 && left[list[k][1]] > 0) left[list[k++][1]]--;
  const next = k < list.length ? list[k][0] : SPARE; return { count: k, reach: k ? (list[k - 1][0] + next) / 2 : Math.min(1, next) * 0.5 };
}
const ALIVE = [1, 1, 1], greyed = {};
export class Forest {
  // w: as plantChunk, plus treeGeos { conifer, broad, coniferLo, broadLo } and an edge-fading tree material maker
  constructor(root, w, quality, geos, makeMaterial) {
    this.root = root; this.w = w; this.q = quality;
    this.chunks = new Map(); this.grid = new Map(); this.dirty = false; this.cx = Infinity; this.cz = Infinity;
    this.edge = { value: new THREE.Vector2(quality.R, 14), center: { value: new THREE.Vector2() } };
    this.edgeL = { value: new THREE.Vector2(quality.L, LONE.FADE), center: this.edge.center };
    this.inner = Math.max(quality.R * 0.5, quality.R - 14 - 8);   // m: nearer than this a lone tree is one of the ring's (before those shrink, 8 m of riding later)
    const mat = makeMaterial(this.edge), matL = makeMaterial(this.edgeL);
    const max = Math.ceil((Math.PI * (quality.R + CHUNK) ** 2) / (quality.S * quality.S));
    // full-detail trees within NEAR of the rider, the light versions (a third of the triangles) beyond
    this.near = quality.R * 0.5;
    this.meshes = [geos.coniferHero, geos.broadHero, geos.conifer, geos.broad].map((g, k) => {
      const kind = k & 1, near = k < 2, share = (near ? 0.3 : 0.8) * (kind && !w.leafyAt ? 0.55 : 1);
      const im = new THREE.InstancedMesh(g, mat, Math.ceil(max * share));
      im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.setColorAt(0, new THREE.Color(1, 1, 1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      im.renderOrder = -0.9 + k * 0.01;   // first of all, the nearest ones ahead (src/world.js DRAW)
      root.add(im);
      return im;
    });
    this.lone = [geos.conifer, geos.broad].map((g, k) => {
      const im = new THREE.InstancedMesh(g, matL, quality.N);
      im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.setColorAt(0, new THREE.Color(1, 1, 1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      im.renderOrder = -0.86 + k * 0.01; root.add(im);
      return im;
    });
    // tree ferns, where they grow
    if (w.fernAt) for (const g of [geos.treeFern, geos.treeFernFar || geos.treeFern]) { const im = new THREE.InstancedMesh(g, mat, Math.ceil((g === geos.treeFern ? Math.min(max, (2 * (FERN_NEAR + CHUNK) / quality.S) ** 2) : max) * TREE_FERNS.SHARE * (1 + TREE_FERNS.LOW.SHARE) * 0.8)); im.count = 0; im.frustumCulled = im.castShadow = im.receiveShadow = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, new THREE.Color(1, 1, 1)); im.renderOrder = -0.86; root.add(im); this.meshes.push(im); }
    this.snags = geos.snag ? new THREE.InstancedMesh(geos.snag, mat, Math.ceil(max * (w.snags || 0) * 1.6) + 16) : null;
    if (this.snags) { const im = this.snags; im.count = 0; im.frustumCulled = im.castShadow = im.receiveShadow = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, new THREE.Color(1, 1, 1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); im.renderOrder = -0.87; root.add(im); }
    // forest-floor debris: logs (src/deadwood.js) and boulders (the trail rocks' shape, grey)
    const dmat = stoneLook(wettenAs(new THREE.MeshLambertMaterial({ vertexColors: true }), 'rock', undefined, 'rock', MOSSED), 3, !!geos.boulder.attributes.alt, DEBRIS.SUNK - 0.04), stone = cutBelow(geos.boulder, DEBRIS.SUNK - 0.04); stone.setAttribute('aMoss', new THREE.BufferAttribute(new Float32Array(stone.attributes.position.count).fill(1), 1));   // (nothing of it under the ground: that still shows, see SINK in src/world.js)
    const sites = max;
    this.debris = [[geos.log, logMaterial(), Math.ceil(sites * DEBRIS.LOG * 0.6) + 16], [stone, dmat, Math.ceil(sites * (DEBRIS.BOULDER + DEBRIS.BOULDER_STEEP) * 0.5) + 16]].map(([g, m, cap]) => {
      const im = new THREE.InstancedMesh(g, m, cap);
      im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.setColorAt(0, new THREE.Color(1, 1, 1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      root.add(im); return overShade(im);   // (their shadows on the ground: src/groundshade.js)
    });
    // the boulders inside CLOSE.R m of you, so many at most: their edges rounded (src/finer.js), in the same look
    this.close = geos.boulderClose ? (() => {
      const g = cutBelow(geos.boulderClose, DEBRIS.SUNK - 0.04), im = new THREE.InstancedMesh(g, dmat, DEBRIS.CLOSE.MOST); g.setAttribute('aMoss', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1));
      im.count = 0; im.frustumCulled = im.castShadow = im.receiveShadow = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, new THREE.Color(1, 1, 1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); root.add(im); return overShade(im);
    })() : null;
    // the roots at the foot of those near you (src/treefoot.js)
    this.feetR = geos.feet ? FOOT.NEAR[quality.R > 100 ? 'high' : quality.R > 60 ? 'medium' : 'low'] : 0; this.feet = (geos.feet || []).map((sort, k) => {
      const im = new THREE.InstancedMesh(footOf(sort || 'maple'), mat, Math.ceil(Math.PI * (this.feetR / quality.S) ** 2) + 8); im.sort = sort; im.visible = !!sort; im.count = 0; im.frustumCulled = im.castShadow = im.receiveShadow = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, new THREE.Color(1, 1, 1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); im.renderOrder = -0.895 + k * 0.001; root.add(im); return im;
    });
    for (const im of this.layers()) keepFull(im);
    this.count = 0; this.logs = 0; this.boulders = 0; this.lying = []; this.turn = 0; this.view = null; this.eye = [0, 0]; this.fresh = false;
  }
  layers() { return [...this.meshes, ...this.lone, ...this.debris, ...(this.close ? [this.close] : []), ...(this.snags ? [this.snags] : []), ...this.feet]; }
  // other trees grow here after all: their feet too
  sorts(conifer, broad) { [conifer, broad].forEach((sort, k) => { const im = this.feet[k]; if (!im) return; im.sort = sort; im.visible = !!sort; if (sort) im.geometry = footOf(sort); }); }
  // tree i of a chunk, the n-th of its kind that is drawn (put): how the ground lies there is worked out once
  // (low: how far it was let down into the ground)
  foot(ch, i, x, y, z, sc, k, from, n, sort = this.feet[k] && this.feet[k].sort, low = 0.3) {
    const im = this.feet[k]; if (!im || !im.sort || sc < FOOT.LEAST || im.full.n >= im.instanceMatrix.count || (x - this.cx) ** 2 + (z - this.cz) ** 2 > this.feetR ** 2) return;
    const g = ch.stands ||= new Float32Array((ch.trees ? ch.trees.length / 5 : ch.odd.length) * 3).fill(NaN), j = i * 3;
    const at = im.full.n++, high = from.full.mat[n * 16 + 5];
    if (g[j] !== g[j]) g.set(footing(this.w.ground, x, z, girth(sort, 0) * sc), j);
    const up = (g[j] - y + low) / high, turn = (x * 5.31 + z * 2.17) % 6.283, r = girth(sort, up) * wideAt(habitOf(x, z), up) * sc;
    setFoot(im.full.mat, at * 16, x, g[j], z, g[j + 1], g[j + 2], r, turn, 0.75 + 0.35 * Math.min(1.4, sc));
    from.full.mat[n * 16 + 7] = Math.max(0.001, up - r * (0.3 + 1.2 * Math.min(FOOT.STEEP, Math.hypot(g[j + 1], g[j + 2]))) / high);   // (its trunk ends there, on the side where the ground is lowest: STANDS_GLSL)
    const c = from.full.col, f = sort === 'snag' ? (greyed[im.sort] ||= deadFoot(im.sort)) : ALIVE; for (let m = 0; m < 3; m++) im.full.col[at * 3 + m] = c[n * 3 + m] * f[m];
  }
  // Call every frame once the camera stands: of all that stands round the rider only what it can see is drawn. A crown is worth
  // hundreds of corners, and two thirds of them are behind you. Without a camera: everything.
  look(camera) {
    const view = camera ? viewOf(camera) : null, was = this.view, [x, z] = camera ? [camera.position.x, camera.position.z] : this.eye;
    const turned = !view !== !was || (view && (view.fx * was.fx + view.fz * was.fz < Math.cos(TURN) || view.tan > was.tan * 1.02));
    if (!this.fresh && !turned && (!view || (x - this.eye[0]) ** 2 + (z - this.eye[1]) ** 2 < STEP * STEP)) return;
    this.fresh = false; this.view = view; this.eye = [x, z];
    for (const im of this.layers()) pick(im, x, z, view);
  }
  // Call every frame with the rider's position. Builds a few chunks within budgetMs.
  update(x, z, budgetMs = 2) {
    const t0 = performance.now(), { R, S, L } = this.q, reach = R + CHUNK * 0.75, reachL = L + CHUNK * 0.75;
    this.edge.center.value.set(x, z);
    const ci0 = Math.floor((x - reachL) / CHUNK), ci1 = Math.floor((x + reachL) / CHUNK), cj0 = Math.floor((z - reachL) / CHUNK), cj1 = Math.floor((z + reachL) / CHUNK);
    const all = [];
    for (let cj = cj0; cj <= cj1; cj++) for (let ci = ci0; ci <= ci1; ci++) {
      const d = Math.hypot(ci * CHUNK + CHUNK / 2 - x, cj * CHUNK + CHUNK / 2 - z);
      if (d < reachL) all.push([d, ci, cj]);
    }
    all.sort((a, b) => a[0] - b[0]);
    let begun = false;
    for (const [d, ci, cj] of all) {
      const key = ci * 100003 + cj, ch = this.chunks.get(key);
      if (ch && !(ch.incomplete && t0 - ch.at > 1500)) continue;
      if (begun && performance.now() - t0 > budgetMs) break; begun = true;   // (something every frame, however slow the phone)
      const p = plantChunk(this.w, ci, cj, S);
      this.chunks.set(key, { ...p, at: performance.now() }); if (d < reach) this.dirty = true; else if (p.lone.includes(1)) this.dirtyL = true;
    }
    const still = !this.dirty && (x - this.cx) ** 2 + (z - this.cz) ** 2 < 64;
    if (still && !(this.dirtyL && t0 - this.atL > 250)) return;
    if (!still) { this.cx = x; this.cz = z; this.dirty = false; this.rebuild(all.filter((c) => c[0] < reach)); }
    this.dirtyL = false; this.atL = t0; this.rebuildLone(all); this.fresh = true; if (!this.view) this.look(null);
    if (this.chunks.size > all.length * 2) for (const [key] of this.chunks) {
      const ci = Math.round(key / 100003), cj = key - ci * 100003;
      if (Math.hypot(ci * CHUNK - x, cj * CHUNK - z) > reachL * 1.5) this.chunks.delete(key);
    }
  }
  rebuild(want) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
    const n = [0, 0, 0, 0, 0, 0], drawn = [], bare = this.w.dryAt ? juniperShare(this.w.dryAt(this.cx, this.cz)) : 0, mossy = (this.w.mossy ?? MOSSY.REST) * (1 - bare);
    MOSS_U.value = mossy; this.lying = []; this.turn++;
    this.grid.clear(); let dead = 0; for (const im of this.feet) im.full.n = 0;
    for (const [, ci, cj] of want) {
      const ch = this.chunks.get(ci * 100003 + cj); if (!ch) continue;
      const a = ch.trees;
      for (let k = 0; k < a.length; k += 5) {
        const x = a[k], y = a[k + 1], z = a[k + 2], sc = a[k + 3];
        if (ch.lone[k / 5] && (x - this.cx) ** 2 + (z - this.cz) ** 2 > this.inner ** 2) { this.solid(x, z, y, sc); continue; }   // (drawn by rebuildLone)
        if (a[k + 4] === 4) { this.solid(x, z, y, sc); if (this.snags && dead < this.snags.instanceMatrix.count) { put(this.snags, dead++, x, y, z, sc, 4); this.foot(ch, k / 5, x, y, z, sc, 0, this.snags, dead - 1, 'snag', 0); } continue; }   // (it gives no shade to speak of)
        const jun = a[k + 4] === 2, fern = a[k + 4] === 3, sort = a[k + 4] ? 1 : 0;
        const near = this.near * Math.min(1, 0.3 + sc), kind = fern ? ((x - this.cx) ** 2 + (z - this.cz) ** 2 > (FERN_NEAR * Math.min(1, 0.4 + sc)) ** 2 ? 5 : 4) : sort + ((x - this.cx) ** 2 + (z - this.cz) ** 2 > near * near ? 2 : 0)   /* (a small tree's detail is lost sooner) */, im = this.meshes[kind];
        if (n[kind] >= im.instanceMatrix.count) continue;
        put(im, n[kind]++, x, y, z, sc, a[k + 4], this.w.tint, (this.w.snags || 0) * SNAG.DYING); if (a[k + 4] < 2) this.foot(ch, k / 5, x, y, z, sc, sort, im, n[kind] - 1);
        const size = fern ? sc * FERN_SIZE : sc; drawn.push(x, y, z, size, sort); this.solid(x, z, y, size);
      }
    }
    this.count = n[0] + n[1] + n[2] + n[3]; this.nearCount = n[0] + n[1]; this.takeIn(n);
    this.meshes.forEach((im, kind) => { im.full.n = n[kind]; }); if (this.snags) this.snags.full.n = dead;
    this.drawn = new Float32Array(drawn);
    // debris: logs half sunk along their slope, boulders sunk by SUNK; both fade out by the ring's edge
    const e = new THREE.Euler(0, 0, 0, 'YXZ'), tip = new THREE.Quaternion(), nd = [0, 0], R2 = this.q.R * this.q.R; let by1 = 0;
    for (const [, ci, cj] of want) {
      const ch = this.chunks.get(ci * 100003 + cj); if (!ch || !ch.debris) continue;
      const a = ch.debris;
      for (let k = 0; k < a.length; k += 8) {
        const x = a[k], y = a[k + 1], z = a[k + 2], kind = a[k + 3], size = a[k + 4], d2 = (x - this.cx) ** 2 + (z - this.cz) ** 2, by = kind && this.close && by1 < DEBRIS.CLOSE.MOST && d2 < DEBRIS.CLOSE.R ** 2, im = by ? this.close : this.debris[kind];
        if (d2 > R2 || (!by && nd[kind] >= im.instanceMatrix.count)) continue;
        const tone = (x * 3.71 + z * 1.93) % 1, t = tone < 0 ? -tone : tone;
        // where it lies, and how the ground falls there: its shadow
        const lies = ch.lies ||= new Float32Array(a.length / 4).fill(NaN), j = k / 4;
        if (lies[j] !== lies[j]) { const g = this.w.ground(x, z); lies[j] = g - this.w.ground(x + 1, z); lies[j + 1] = g - this.w.ground(x, z + 1); }
        this.lying.push(kind ? { x, y, z, r: size * 0.8, h: size * 0.5, fx: lies[j], fz: lies[j + 1] } : { x, y, z, r: size * 0.85, h: size * 1.2, fx: lies[j], fz: lies[j + 1], long: a[k + 7], yaw: a[k + 5] });
        if (kind === 0) {
          e.set(0, a[k + 5], a[k + 6]); q.setFromEuler(e);
          s.set(a[k + 7], size, size); p.set(x, y + size * (1 - LOG.SINK), z);
          // it was one of the trees round here (settled once, like how it lies)
          const was = ch.was ||= new Int8Array(a.length / 8).fill(-1); if (was[k / 8] < 0) { const l = this.w.leafyAt ? this.w.leafyAt(x, z, y) : broadShare(y); was[k / 8] = t < (l || 0) ? 1 : 0; }
          const own = this.feet[was[k / 8]]; logLook((own && own.sort) || (was[k / 8] ? 'maple' : 'spruce'), (t * 7) % 1, _look, 0); col.setRGB(..._look, THREE.LinearSRGBColorSpace);
        } else {
          e.set(0, a[k + 5], 0); q.setFromEuler(e); q.premultiply(lie(tip, y - this.w.ground(x + size * 0.7, z), y - this.w.ground(x, z + size * 0.7), size * 0.7));
          s.set(size * 1.1, size * (0.55 + t * 0.35), size * (0.65 + t * 0.4)); p.set(x, y - s.y * DEBRIS.SUNK, z);
          // the local stone like the trail rocks, some of it mossy on the forest floor
          col.setRGB(...stoneColor(this.w.stone ? this.w.stone(x, z) : null, t));
          const moss = ((x * 7.13 + z * 3.31) % 1 + 1) % 1; if (moss < 0.55 * mossy) col.lerp(MOSS, 0.45 * (1 - moss / 0.55));   // none in dry country
        }
        const at = by ? by1++ : nd[kind]++; m.compose(p, q, s).toArray(im.full.mat, at * 16); col.toArray(im.full.col, at * 3);
      }
    }
    this.debris.forEach((im, kind) => { im.full.n = nd[kind]; }); if (this.close) this.close.full.n = by1;
    this.logs = nd[0]; this.boulders = nd[1] + by1;
  }
  // The trees a tile has from its photograph are plain ones, made to be seen from afar. Those near you are drawn here, in the shape
  // that has every bough and with roots at their foot; the tile's own material leaves them out (w.taken: middle and reach).
  // n: how many of each kind there are already
  takeIn(n) {
    const T = this.w.taken && this.w.taken.value; if (!T) return; const near = this.near, all = []; this.guests = 0;
    this.w.planted(this.cx, this.cz, near * SPARE, (im) => {
      const A = im.instanceMatrix.array;
      for (let i = 0, a = 0; i < im.count; i++, a += 16) { const q = nearness(Math.hypot(A[a + 12] - this.cx, A[a + 14] - this.cz), Math.hypot(A[a], A[a + 1], A[a + 2]), near); if (q < SPARE) all.push([q, im, i]); }
    });
    all.sort((a, b) => a[0] - b[0]);
    const { count, reach } = roomed(all.map((a) => [a[0], a[1].userData.kind]), [0, 1].map((k) => this.meshes[k].instanceMatrix.count - n[k]));
    for (let j = 0; j < count; j++) {
      const [, im, i] = all[j], u = im.userData, k = u.kind, to = this.meshes[k], at = n[k]++, A = im.instanceMatrix.array, a = i * 16;
      to.full.mat.set(A.subarray(a, a + 16), at * 16); to.full.col.set(im.instanceColor.array.subarray(i * 3, i * 3 + 3), at * 3);
      if (!u.odd[i]) this.foot(u, i, A[a + 12], A[a + 13] + 0.3, A[a + 14], Math.hypot(A[a], A[a + 1], A[a + 2]), k, to, at);
    }
    this.guests = count; T.set(this.cx, this.cz, near * reach);
  }
  // whoever stands alone further out than the ring reaches, the nearest first
  rebuildLone(all) {
    const n = [0, 0], drawn = [], L2 = (this.q.L + 8) ** 2; let out = Infinity;
    for (const [d, ci, cj] of all) {
      const ch = this.chunks.get(ci * 100003 + cj); if (!ch) continue;
      for (let k = 0, i = 0; k < ch.trees.length; k += 5, i++) {
        if (!ch.lone[i]) continue;
        const a = ch.trees, x = a[k], z = a[k + 2], d2 = (x - this.cx) ** 2 + (z - this.cz) ** 2; if (d2 <= this.inner ** 2 || d2 > L2) continue;
        const sort = a[k + 4] ? 1 : 0, im = this.lone[sort]; if (n[sort] >= im.instanceMatrix.count) { out = Math.min(out, d - CHUNK); continue; }
        put(im, n[sort]++, x, a[k + 1], z, a[k + 3], a[k + 4], this.w.tint); drawn.push(x, a[k + 1], z, a[k + 3], sort);
      }
    }
    this.edgeL.value.x = Math.max(this.q.R, Math.min(this.q.L, out));   // (more of them than there is room for: they end nearer, just as softly)
    this.lone.forEach((im, k) => { im.full.n = n[k]; });
    this.loneDrawn = new Float32Array(drawn);
  }
  // a tree you can ride into (its 8 m cell)
  solid(x, z, y, size) {
    const gk = Math.floor(x / 8) * 73856093 ^ Math.floor(z / 8) * 19349663;
    let arr = this.grid.get(gk); if (!arr) this.grid.set(gk, (arr = [])); arr.push(x, z, y, size);
  }
  // every drawn tree in the box: fn(x, y, z, scale, kind) (for the tree shadows)
  eachTree(x0, x1, z0, z1, fn) {
    // (of the ring's, those that show: they shrink away at R, and a shadow out there would lie on its own)
    const c = this.edge.center.value, R2 = (this.q.R - 3) ** 2;
    for (const a of [this.drawn, this.loneDrawn]) if (a) for (let k = 0; k < a.length; k += 5) { const x = a[k], z = a[k + 2]; if (x >= x0 && x <= x1 && z >= z0 && z <= z1 && (a !== this.drawn || (x - c.x) ** 2 + (z - c.y) ** 2 < R2)) fn(x, a[k + 1], z, a[k + 3], a[k + 4]); }
  }
  // trees in the 8 m cell holding (x, z): [x, z, y, scale, ...] or undefined (same layout as World.treeGrid)
  cell(cx, cz) { return this.grid.get(cx * 73856093 ^ cz * 19349663); }
  reset() { if (this.w.taken) this.w.taken.value.z = 0; this.chunks.clear(); this.grid.clear(); this.drawn = this.loneDrawn = null; this.cx = this.cz = Infinity; for (const im of this.layers()) im.count = im.full.n = 0; this.count = this.logs = this.boulders = 0; }
  dispose() {
    for (const im of this.layers()) { this.root.remove(im); im.dispose(); }
    this.meshes[0].material.dispose(); this.lone[0].material.dispose(); for (const im of this.debris) im.material.dispose();
    this.reset();
  }
}
