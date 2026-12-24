// Height field made of streamed terrain tiles (Terrarium, zoom 14 ≈ 7 m), plus trail features on top.
// Pure (no DOM): tiles are handed in as Float32Arrays. world.height(x, z) is what physics and rendering share.
import { lonToPx, latToPx, tileKey } from './geo.js';

export class Terrain {
  constructor(frame, z = 14) {
    this.frame = frame; this.z = z; this.tiles = new Map(); this.fast = new Map(); this.lastK = -1; this.lastT = null; this.fallback = 0; this.features = null; this.tread = null; this.detail = null; this.epoch = 0;
    this.groundFn = (x, z) => this.ground(x, z);
    // local x/z -> global pixel at zoom z: x is linear in lon; y needs the mercator formula (cheap enough)
    this.pxPerM = 256 * 2 ** z / 360 / frame.kx;
  }
  setTile(tx, ty, heights) {
    this.tiles.set(tileKey(this.z, tx, ty), heights);
    this.fast.set(tx * 65536 + ty, heights); this.lastK = -1; this.epoch++;
    if (this.tiles.size === 1) this.fallback = heights[128 * 256 + 128];
  }
  dropTile(tx, ty) { this.tiles.delete(tileKey(this.z, tx, ty)); this.fast.delete(tx * 65536 + ty); this.lastK = -1; this.epoch++; }
  hasTile(tx, ty) { return this.tiles.has(tileKey(this.z, tx, ty)); }
  toPx(x, z) {
    const f = this.frame;
    return [lonToPx(f.lon0 + x / f.kx, this.z), latToPx(f.lat0 - z / f.kz, this.z)];
  }
  // height of global pixel centre (ix, iy); null when its tile isn't loaded
  pix(ix, iy) {
    const k = (ix >> 8) * 65536 + (iy >> 8);
    let t;
    if (k === this.lastK) t = this.lastT; else { t = this.fast.get(k) || null; this.lastK = k; this.lastT = t; }
    return t ? t[(iy & 255) * 256 + (ix & 255)] : null;
  }
  // bilinear height at global pixel coords (px, py)
  atPx(px, py) {
    const u = px - 0.5, v = py - 0.5;
    const ix = Math.floor(u), iy = Math.floor(v), fu = u - ix, fv = v - iy;
    const a = this.pix(ix, iy), b = this.pix(ix + 1, iy), c = this.pix(ix, iy + 1), d = this.pix(ix + 1, iy + 1);
    if (a == null || b == null || c == null || d == null) {
      const k = [a, b, c, d].find((q) => q != null);
      return k ?? null;
    }
    return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv;
  }
  ground(x, z) {
    const f = this.frame, h = this.atPx(lonToPx(f.lon0 + x / f.kx, this.z), latToPx(f.lat0 - z / f.kz, this.z));
    return h == null ? this.fallback : h;
  }
  has(x, z) { const [px, py] = this.toPx(x, z); return this.tiles.has(tileKey(this.z, Math.floor(px / 256), Math.floor(py / 256))); }
  // natural ground with the trails' treads built into it (benched, outsloped, rutted)
  base(x, z) { return this.tread ? this.tread.height(this.groundFn, x, z, this.epoch) : this.ground(x, z); }
  // + built features (jumps, rollers, berms) + the trail's rocks and roots; bridge decks replace all that
  height(x, z) {
    const b = this.base(x, z);
    if (this.bridges) { const y = this.bridges.at(x, z, b); if (y != null) return y; }   // on a bridge deck or its ramps
    return b + this.built(x, z) + (this.detail ? this.detail.height(x, z) : 0);
  }
  // how high the jumps, rollers and berms are there, over base
  built(x, z) { return this.features ? this.features.height(x, z, (this.baseFn ||= (a, b) => this.base(a, b)), this.epoch || 0) : 0; }
  normal(x, z, e = 0.6) {
    const hx = this.height(x + e, z) - this.height(x - e, z);
    const hz = this.height(x, z + e) - this.height(x, z - e);
    const nx = -hx, ny = 2 * e, nz = -hz, L = Math.hypot(nx, ny, nz);
    return { x: nx / L, y: ny / L, z: nz / L };
  }
}

// A flat-ish procedural field for tests and offline play.
export class TestTerrain {
  constructor(fn) { this.fn = fn; this.features = null; this.tread = null; this.detail = null; }
  ground(x, z) { return this.fn(x, z); }
  has() { return true; }
  base(x, z) { return this.tread ? this.tread.height(this.fn, x, z) : this.fn(x, z); }
  height(x, z) {
    const b = this.base(x, z);
    if (this.bridges) { const y = this.bridges.at(x, z, b); if (y != null) return y; }   // on a bridge deck or its ramps
    return b + this.built(x, z) + (this.detail ? this.detail.height(x, z) : 0);
  }
  // how high the jumps, rollers and berms are there, over base
  built(x, z) { return this.features ? this.features.height(x, z, (this.baseFn ||= (a, b) => this.base(a, b)), this.epoch || 0) : 0; }
  normal(x, z, e = 0.6) { return Terrain.prototype.normal.call(this, x, z, e); }
}
