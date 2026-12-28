// Crags: the rock that breaks out of steep mountainsides. The DEM's slopes are smooth ramps painted with rock
// texture; real faces past ~40° are broken, blocky outcrops and rock bands. Here every steep, open site on a
// jittered grid around the rider (out to several hundred metres, where these faces fill the view) gets a big,
// half-buried, slope-tilted rock, more of them the steeper it gets: two instanced draws (full and light rocks),
// built a chunk at a time within a frame budget. plantCrags is pure (tested); Crags wires it to three.js.
import * as THREE from '../vendor/three.module.min.js';
import { finer } from './finer.js';
import { sent } from './sent.js';
import { wettenAs } from './rain.js';
import { rockColor } from './cliff.js';
import { MOSSED, stoneLook, wornNormals, faceWays } from './rocks.js';
import { photoAlbedo, srgbToLinear } from './phototrue.js';
import { SOIL } from './soil.js';

export const CRAGS = {
  CHUNK: 96,          // m
  S: 9,               // m between sites
  STEEP: 0.8,         // slope (rise/run) where crags start (~39°)...
  FULL: 1.5,          // ...and where they're at their densest (~56°)
  WALL: [1.5, 2.3],   // ...and from where they thin out again to none: a sheer wall sheds its loose rock
  ODDS: 0.42,         // share of sites with a crag at FULL
  MIN: 2.2, MAX: 8,   // m: rock radius range (steeper faces carry the bigger blocks)
  NEAR: 220,          // m: full rocks inside this, light ones beyond
  CLOSE: { R: 70, MOST: 26, round: 0.6, rough: 0.035 },   // rounder and rougher ones inside this many m (looked at anew every 30), so many at most (src/finer.js)
  SINK: 0.5,          // how deep one sits in the slope (of its radius, into the face)
  RUBBLE: { N: [2, 5], SIZE: [0.12, 0.4], OUT: [0.8, 2.3], R: 330 },   // what broke off it: so many pieces, so big and so far down the slope from it (of its radius), drawn out to R m
  RED: [0.17, 0.24], HUE: 0.72, // no red block is darker than this or lighter than that, linear (lighter, and the red of it shone pink), and how far it takes the sandstone's own hue
  low: { R: 260 }, medium: { R: 450 }, high: { R: 650 },
};

const hash = (i, j, k = 0) => { let h = (i * 374761393 + j * 668265263 + k * 2246822519) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// a block's colour, linear: the wall's own (src/cliff.js), some lighter than others; where the wall is red sandstone (own.red, 0 .. 1) so is what
// broke off it, however grey its shadow looks from the air. own: sRGB bytes
export const cragColor = (own, tone) => {
  const c = photoAlbedo(rockColor(own.map((u) => srgbToLinear(u / 255)))), l = 0.95 + tone * 0.4, k = (own.red || 0) * CRAGS.HUE, L = Math.min(CRAGS.RED[1] * (own.hue && own.hue[0] < 1.75 ? 1.25 : 1), Math.max(CRAGS.RED[0], 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]));
  return c.map((v, i) => (v + (L * (own.hue || SOIL.ROCK.HUE)[i] - v) * k) * l);
};
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
// how likely a site carries a crag, by slope
export const cragOdds = (slope) => CRAGS.ODDS * smooth((slope - CRAGS.STEEP) / (CRAGS.FULL - CRAGS.STEEP)) * (1 - smooth((slope - CRAGS.WALL[0]) / (CRAGS.WALL[1] - CRAGS.WALL[0])));

// Crags for chunk (ci, cj): [x, y, z, radius, yaw, nx, nz, tone, ...] (n: the slope's downhill normal's
// horizontal part, to tilt the rock into the face) and whether any site lacked ground yet.
// w: { has(x, z), ground(x, z), clear(x, z) -> no trail / lift / jump there, open(x, z) -> not forest, not water,
//      colorAt(x, z) -> the photo's colour there, sRGB bytes, or undefined (optional) }
export function plantCrags(w, ci, cj, C = CRAGS.CHUNK, S = CRAGS.S) {
  const out = [], bits = [];
  let incomplete = false;
  const i0 = Math.ceil((ci * C) / S), i1 = Math.ceil(((ci + 1) * C) / S), j0 = Math.ceil((cj * C) / S), j1 = Math.ceil(((cj + 1) * C) / S);
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const x = (i + 0.15 + hash(i, j, 21) * 0.7) * S, z = (j + 0.15 + hash(i, j, 22) * 0.7) * S;
    if (!w.has(x, z)) { incomplete = true; continue; }
    const gx = (w.ground(x + 2, z) - w.ground(x - 2, z)) / 4, gz = (w.ground(x, z + 2) - w.ground(x, z - 2)) / 4, slope = Math.hypot(gx, gz);
    if (hash(i, j, 23) >= cragOdds(slope)) continue;
    if (!w.clear(x, z) || !w.open(x, z)) continue;
    const t = smooth((slope - CRAGS.STEEP) / (CRAGS.FULL - CRAGS.STEEP)), h = hash(i, j, 24);
    const r = CRAGS.MIN + (CRAGS.MAX - CRAGS.MIN) * Math.min(1, h * h * (0.45 + 0.55 * t) + 0.1 * t);
    const dx = -gx / slope, dz = -gz / slope, tone = hash(i, j, 26); out.push(x, w.ground(x, z), z, r, hash(i, j, 25) * 6.283, dx, dz, tone);
    // what broke off it lies below it, the small pieces further down
    const B = CRAGS.RUBBLE; for (let q = 0, n = B.N[0] + Math.floor(hash(i, j, 27) * (B.N[1] - B.N[0] + 1)); q < n; q++) {
      const a = hash(i, j, 30 + q * 4), down = r * (B.OUT[0] + (B.OUT[1] - B.OUT[0]) * a), side = r * (hash(i, j, 31 + q * 4) - 0.5) * 2.4, X = x + dx * down - dz * side, Z = z + dz * down + dx * side; if (!w.has(X, Z)) { incomplete = true; continue; } if (!w.clear(X, Z)) continue;
      bits.push(X, w.ground(X, Z), Z, r * (B.SIZE[1] - (B.SIZE[1] - B.SIZE[0]) * a) * (0.7 + 0.6 * hash(i, j, 32 + q * 4)), hash(i, j, 33 + q * 4) * 6.283, dx, dz, tone);
    }
  }
  return { rocks: new Float32Array(out), rubble: new Float32Array(bits), incomplete };
}

// a blocky, faceted rock: an icosahedron pushed into flat-topped, layered shapes (detail 1 near, 0 far)
export function cragGeometry(detail = 1, fine = 1) {
  let g = new THREE.IcosahedronGeometry(1, detail), P = g.attributes.position; const seen = new Map();
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
    let k = seen.get(key);
    if (k === undefined) { const a = Math.sin(x * 17.31 + y * 41.7 + z * 9.13) * 43758.5453; k = 0.8 + (a - Math.floor(a)) * 0.35; seen.set(key, k); }
    // terraced: heights snap toward bands (bedding planes), the top flattens, the base spreads
    const yb = Math.round(y * 2.2) / 2.2, yy = y * 0.45 + yb * 0.55;
    P.setXYZ(i, x * k * (y < 0 ? 1.15 : 1), Math.min(0.62, yy) * k, z * k * (y < 0 ? 1.15 : 1));
  }
  // (close to you, up to 8 m of it: broken edges with a curve to them, src/finer.js)
  if (fine > 1) { for (const n of ['normal', 'uv']) g.deleteAttribute(n); g = finer(faceWays(g), fine, CRAGS.CLOSE); P = g.attributes.position; }
  wornNormals(g, fine > 1 ? 0.3 : 0.55);
  const col = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) { const v = 0.45 + 0.55 * smooth((P.getY(i) + 0.35) / 0.75);   // (dark where it goes into the ground)
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = v; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return fine > 1 ? g : faceWays(g);
}

export class Crags {
  constructor(root, w, quality) {
    this.root = root; this.w = w; this.q = quality; this.chunks = new Map(); this.dirty = false; this.cx = Infinity; this.cz = Infinity;
    const mat = stoneLook(wettenAs(new THREE.MeshLambertMaterial({ vertexColors: true }), 'rock', undefined, 'rock', MOSSED), 9);
    const sites = Math.ceil((Math.PI * (quality.R + CRAGS.CHUNK) ** 2) / (CRAGS.S * CRAGS.S));
    // steep faces are a minority of any view: room for a fifth of all sites at full odds
    const cap = Math.ceil(sites * CRAGS.ODDS * 0.2) + 32;
    this.meshes = [cragGeometry(1), cragGeometry(0)].map((g, k) => {
      const im = new THREE.InstancedMesh(g, mat, k ? cap * 3 : Math.ceil(cap * Math.min(1, (CRAGS.NEAR / quality.R) ** 2) * 1.5) + 16);
      im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.setColorAt(0, new THREE.Color(1, 1, 1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      root.add(im);
      return im;
    });
    this.close = null; if (quality.fine > 1) { const im = this.close = new THREE.InstancedMesh(cragGeometry(1, quality.fine), mat, CRAGS.CLOSE.MOST); im.count = 0; im.frustumCulled = im.castShadow = im.receiveShadow = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, new THREE.Color(1, 1, 1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); root.add(im); }
    this.all = this.close ? [...this.meshes, this.close] : this.meshes;
    this.count = 0;
  }
  update(x, z, budgetMs = 1) {
    const t0 = performance.now(), C = CRAGS.CHUNK, reach = this.q.R + C * 0.75;
    const ci0 = Math.floor((x - reach) / C), ci1 = Math.floor((x + reach) / C), cj0 = Math.floor((z - reach) / C), cj1 = Math.floor((z + reach) / C);
    const want = [];
    for (let cj = cj0; cj <= cj1; cj++) for (let ci = ci0; ci <= ci1; ci++) {
      const d = Math.hypot(ci * C + C / 2 - x, cj * C + C / 2 - z);
      if (d < reach) want.push([d, ci, cj]);
    }
    want.sort((a, b) => a[0] - b[0]);
    let begun = false;
    for (const [, ci, cj] of want) {
      const key = ci * 100003 + cj, ch = this.chunks.get(key);
      if (ch && !(ch.incomplete && t0 - ch.at > 2000)) continue;
      if (begun && performance.now() - t0 > budgetMs) break; begun = true;   // (something every frame, however slow the phone)
      this.chunks.set(key, { ...plantCrags(this.w, ci, cj), at: performance.now() }); this.dirty = true;
    }
    if (!this.dirty && (x - this.cx) ** 2 + (z - this.cz) ** 2 < 900) return;
    this.cx = x; this.cz = z; this.dirty = false;
    this.rebuild(want);
    if (this.chunks.size > want.length * 3) for (const [key] of this.chunks) {
      const ci = Math.round(key / 100003), cj = key - ci * 100003;
      if (Math.hypot(ci * C - x, cj * C - z) > reach * 2) this.chunks.delete(key);
    }
  }
  rebuild(want) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0), axis = new THREE.Vector3(), n = [0, 0, 0], C2 = this.close ? CRAGS.CLOSE.R ** 2 : -1, R2 = this.q.R * this.q.R, N2 = CRAGS.NEAR * CRAGS.NEAR;
    for (const [, ci, cj] of want) {
      const ch = this.chunks.get(ci * 100003 + cj); if (!ch) continue;
      for (const a of [ch.rocks, ch.rubble]) for (let k = 0; k < a.length; k += 8) {
        const x = a[k], y = a[k + 1], z = a[k + 2], r = a[k + 3], d2 = (x - this.cx) ** 2 + (z - this.cz) ** 2;
        const bit = a === ch.rubble; if (d2 > (bit ? CRAGS.RUBBLE.R ** 2 : R2)) continue;
        const lod = !bit && d2 < C2 && n[2] < CRAGS.CLOSE.MOST ? 2 : bit || d2 > N2 ? 1 : 0, im = this.all[lod];
        if (n[lod] >= im.instanceMatrix.count) continue;
        // lean into the face: tip the rock's up axis most of the way toward the slope (about the contour line)
        q.setFromAxisAngle(up, a[k + 4]);
        axis.set(a[k + 6], 0, -a[k + 5]); q2.setFromAxisAngle(axis, 0.7);
        q.premultiply(q2);
        const t = a[k + 7];
        s.set(r * (1.1 + t * 0.5), r * (0.55 + t * 0.3), r * (0.8 + (1 - t) * 0.4)); p.set(x - a[k + 5] * r * CRAGS.SINK * 0.6, y - r * CRAGS.SINK * 0.8, z - a[k + 6] * r * CRAGS.SINK * 0.6);
        m.compose(p, q, s); im.setMatrixAt(n[lod], m);
        // the wall's own stone (src/cliff.js), some blocks lighter than others; plain greys until the photo is in
        const own = this.w.colorAt && this.w.colorAt(x, z);
        const v = 0.36 + t * 0.2, warm = ((x * 0.013 + z * 0.007) % 1 + 1) % 1;
        col.setRGB(v * (0.97 + warm * 0.08), v * (0.96 + warm * 0.02), v * (0.95 - warm * 0.06), THREE.SRGBColorSpace);
        if (own) col.setRGB(...cragColor(own, t));
        im.setColorAt(n[lod], col); n[lod]++;
      }
    }
    this.all.forEach((im, k) => { im.count = n[k]; sent(n[k], im.instanceMatrix, im.instanceColor); });
    this.count = n[0] + n[1] + n[2];
  }
  reset() { this.chunks.clear(); this.cx = this.cz = Infinity; for (const im of this.all) im.count = 0; this.count = 0; }
  dispose() {
    for (const im of this.all) { this.root.remove(im); im.geometry.dispose(); im.dispose(); }
    this.meshes[0].material.dispose();
    this.reset();
  }
}
