// Height field made of streamed terrain tiles (Terrarium, zoom 14 ≈ 7 m), plus trail features on top.
// Pure (no DOM): tiles are handed in as Float32Arrays. world.height(x, z) is what physics and rendering share.
import { lonToPx, latToPx, tileKey } from './geo.js';
import { lipOf } from './drops.js';
import { hipOff } from './hips.js';
import { wallAt } from './wallride.js';

// The mercator formula takes a sine and a logarithm, and the ground is asked for a hundred thousand times before one rides and with every
// tuft after. Within NEAR metres (north or south) of the frame's middle its Taylor row gives the same pixel, to a thousandth of a millimetre
const NEAR = 20000;
export function nearY(frame, zoom) {
  const f = frame.lat0 * Math.PI / 180, s = 1 / Math.cos(f), t = Math.tan(f), k = 256 * 2 ** zoom / (2 * Math.PI), h = Math.PI / 180 / frame.kz, s3 = s ** 3;
  // the derivatives of ln tan(45° + lat / 2); going south (z up) the latitude falls and the pixel rises
  return [latToPx(frame.lat0, zoom), k * h * s, -k * h ** 2 * s * t / 2, k * h ** 3 * (s * t * t + s3) / 6, -k * h ** 4 * (s * t ** 3 + 5 * s3 * t) / 24, k * h ** 5 * (s * t ** 4 + 18 * s3 * t * t + 5 * s ** 5) / 120];
}

export class Terrain {
  constructor(frame, z = 14) {
    this.frame = frame; this.z = z; this.tiles = new Map(); this.fast = new Map(); this.lastK = -1; this.lastT = null; this.fallback = 0; this.features = null; this.tread = null; this.detail = null; this.epoch = 0;
    this.groundFn = (x, z) => this.ground(x, z);
    // local x/z -> global pixel at zoom z: x is linear in lon; y by the mercator formula, or near the frame's middle by nearY
    this.pxPerM = 256 * 2 ** z / 360 / frame.kx; this.px0 = lonToPx(frame.lon0, z); this.near = nearY(frame, z);
  }
  // what is built along the trails; some of it is only settled once the land is in (src/trails.js FeatureIndex.settle)
  get features() { return this.built_; }
  set features(f) { this.built_ = f; if (f) f.land = this; }
  // does all within r m of (x, z) lie in one tile? (what goes by several tiles would depend on which of them came first)
  whole(x, z, r) { const px = this.px0 + x * this.pxPerM, py = this.yOf(z), d = r * this.pxPerM + 1; return Math.floor((px - d) / 256) === Math.floor((px + d) / 256) && Math.floor((py - d) / 256) === Math.floor((py + d) / 256); }
  setTile(tx, ty, heights) {
    this.tiles.set(tileKey(this.z, tx, ty), heights);
    this.fast.set(tx * 65536 + ty, heights); this.lastK = -1; this.epoch++;
    if (this.tiles.size === 1) this.fallback = heights[128 * 256 + 128];
  }
  dropTile(tx, ty) { this.tiles.delete(tileKey(this.z, tx, ty)); this.fast.delete(tx * 65536 + ty); this.lastK = -1; this.epoch++; }
  hasTile(tx, ty) { return this.tiles.has(tileKey(this.z, tx, ty)); }
  toPx(x, z) { return [this.px0 + x * this.pxPerM, this.yOf(z)]; }
  yOf(z) { if (z > -NEAR && z < NEAR) { const c = this.near; return c[0] + z * (c[1] + z * (c[2] + z * (c[3] + z * (c[4] + z * c[5])))); } return latToPx(this.frame.lat0 - z / this.frame.kz, this.z); }
  // height of global pixel centre (ix, iy); null when its tile isn't loaded
  pix(ix, iy) {
    const k = (ix >> 8) * 65536 + (iy >> 8);
    let t;
    if (k === this.lastK) t = this.lastT; else { t = this.fast.get(k) || null; this.lastK = k; this.lastT = t; }
    return t ? t[(iy & 255) * 256 + (ix & 255)] : null;
  }
  // Height at global pixel coords (px, py): the very surface the ground is drawn as. Its mesh (src/grid.js) has its corners
  // where four pixels meet, each at their mean; this is the straight run between those corners. (Between the pixels
  // themselves it used to be up to 60 cm off the drawn ground where a height map is rough: plants hung in the air, wheels sank in.)
  atPx(px, py) {
    const ix = Math.floor(px), iy = Math.floor(py), fu = px - ix, fv = py - iy, a = (1 - fu) / 2, c = fu / 2, d = (1 - fv) / 2, f = fv / 2, lx = ix & 255, ly = iy & 255;
    if (lx > 0 && lx < 255 && ly > 0 && ly < 255) {
      if (this.pix(ix, iy) === null) return null; const t = this.lastT, k = ly * 256 + lx;
      return d * (a * t[k - 257] + 0.5 * t[k - 256] + c * t[k - 255]) + 0.5 * (a * t[k - 1] + 0.5 * t[k] + c * t[k + 1]) + f * (a * t[k + 255] + 0.5 * t[k + 256] + c * t[k + 257]);
    }
    // over a tile's edge: of the pixels there are
    let sum = 0, all = 0; const X = [a, 0.5, c], Y = [d, 0.5, f];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const w = X[i] * Y[j], h = w > 0 ? this.pix(ix + i - 1, iy + j - 1) : null; if (h != null) { sum += w * h; all += w; } }
    return all > 0 ? sum / all : null;
  }
  ground(x, z) {
    const h = this.atPx(this.px0 + x * this.pxPerM, this.yOf(z));
    return h == null ? this.fallback : h;
  }
  has(x, z) { return this.pix(Math.floor(this.px0 + x * this.pxPerM), Math.floor(this.yOf(z))) !== null; }
  // other heights for some of a tile's pixels (lake beds, src/basin.js)
  setPixels(tx, ty, idx, h) { const t = this.fast.get(tx * 65536 + ty); if (!t) return; for (let i = 0; i < idx.length; i++) t[idx[i]] = h[i]; this.epoch++; }
  // natural ground with the trails' treads built into it (benched, outsloped, rutted)
  base(x, z) { return this.tread ? this.tread.height(this.groundFn, x, z, this.epoch) : this.ground(x, z); }
  // + built features (jumps, rollers, berms) + the trail's rocks and roots; bridge decks replace all that
  // (bare: as if there were none)
  height(x, z, bare = false) {
    const b = this.base(x, z);
    if (this.bridges && !bare) { const y = this.bridges.at(x, z, b); if (y != null) return y; }   // on a bridge deck or its ramps
    const h = b + this.built(x, z) + (this.detail ? this.detail.height(x, z) : 0), ice = this.ice ? this.ice(x, z) : null;
    return ice != null && ice > h ? ice : h;   // a frozen lake carries you
  }
  lip(p, dir) { return lipOf(this.features, p, dir) || (this.bags && this.bags.all.length ? this.bags.lip(p, dir) : null); }
  hip(p, v) { return hipOff(this.features, p, v); }
  wall(x, z) { return wallAt(this.features, x, z); }
  // how high the jumps, rollers and berms are there, over base
  built(x, z) { const h = this.features ? this.features.height(x, z, (this.baseFn ||= (a, b) => this.base(a, b)), this.epoch || 0) : 0; return this.bags && this.bags.all.length || this.pumps && this.pumps.all.length ? Math.max(h, setUp(this, x, z)) : h; }
  normal(x, z, e = 0.6) {
    if (this.bridges && this.bridges.tilt) { const up = this.bridges.tilt(x, z, this.base(x, z)); if (up) return up; }   // (a deck: not what lies beside it; and beside one, not the deck)
    const bare = !!this.bridges && this.bridges.at(x, z, this.base(x, z)) == null, hx = this.height(x + e, z, bare) - this.height(x - e, z, bare);
    const hz = this.height(x, z + e, bare) - this.height(x, z - e, bare);
    const nx = -hx, ny = 2 * e, nz = -hz, L = Math.hypot(nx, ny, nz);
    return { x: nx / L, y: ny / L, z: nz / L };
  }
}

// what riders put up there: an air bag (src/airbag.js), a pump track (src/pumptrack.js)
const setUp = (T, x, z) => Math.max(T.bags ? T.bags.high(x, z) : 0, T.pumps && !(T.features && T.features.more) ? T.pumps.high(x, z, T.baseFn ||= (a, b) => T.base(a, b)) : 0);

// A flat-ish procedural field for tests and offline play.
export class TestTerrain {
  constructor(fn) { this.fn = fn; this.features = null; this.tread = null; this.detail = null; }
  get features() { return this.built_; }
  set features(f) { this.built_ = f; if (f) f.land = this; }
  whole() { return true; }
  lip(p, dir) { return lipOf(this.features, p, dir) || (this.bags && this.bags.all.length ? this.bags.lip(p, dir) : null); }
  hip(p, v) { return hipOff(this.features, p, v); }
  wall(x, z) { return wallAt(this.features, x, z); }
  ground(x, z) { return this.fn(x, z); }
  has() { return true; }
  base(x, z) { return this.tread ? this.tread.height(this.fn, x, z) : this.fn(x, z); }
  height(x, z, bare = false) {
    const b = this.base(x, z);
    if (this.bridges && !bare) { const y = this.bridges.at(x, z, b); if (y != null) return y; }   // on a bridge deck or its ramps
    return b + this.built(x, z) + (this.detail ? this.detail.height(x, z) : 0);
  }
  // how high the jumps, rollers and berms are there, over base
  built(x, z) { const h = this.features ? this.features.height(x, z, (this.baseFn ||= (a, b) => this.base(a, b)), this.epoch || 0) : 0; return this.bags && this.bags.all.length || this.pumps && this.pumps.all.length ? Math.max(h, setUp(this, x, z)) : h; }
  normal(x, z, e = 0.6) { return Terrain.prototype.normal.call(this, x, z, e); }
}
