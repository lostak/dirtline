// Terrain shadows: mountains cast their shadows across the valleys, as the real ones do when the sun is low
// (golden hour, dusk: the valley floor goes dark while the summits still glow). The shadow map of a game only
// reaches a few metres round the rider; this is a height-field shadow over the land itself. For every cell of a
// grid we march toward the sun and keep the lowest height that still sees it (the "lit height"); a fragment
// below that height is in the terrain's shadow. Two grids: a fine one round the rider (16 m cells, ~4 km) and a
// coarse one (160 m, ~41 km). The march runs on height grids sampled once from the terrain stores, sliced over
// frames, and is redone when the sun moves, the rider travels or new terrain arrives. Every lit material reads it
// through one shared hook beside the cloud shadows (src/cloudshade.js): it dims only the sun's direct light.
import * as THREE from '../vendor/three.module.min.js';

export const SHADE = {
  N: 256,            // cells a side, both grids
  NEAR_CELL: 16,     // m
  FAR_CELL: 160,     // m
  REACH: 30000,      // m: farthest a blocker is looked for (a 4° sun over 2 km of relief)
  GROW: 0.05,        // march step: a cell, growing by 5% of the distance travelled
  MOVE: 0.2,         // re-centre a grid once the rider is this share of its width from its centre
  BUDGET: 1.5,       // ms a frame for the march
  WAIT: 3000,        // ms between rebuilds for new terrain (tiles stream in during the first seconds)
  MIN_SUN: 0.02,     // sun this low (sin of elevation) or below: no direct light to shade
};

// A square height grid: n x n samples, sample (i, j) at (x0 + i * cell, z0 + j * cell). NaN where unknown.
export class HGrid {
  constructor(n, cell, x0, z0) { this.n = n; this.cell = cell; this.x0 = x0; this.z0 = z0; this.h = new Float32Array(n * n).fill(NaN); }
  fill(H) {
    const { n, cell, x0, z0, h } = this;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = H(x0 + i * cell, z0 + j * cell); h[j * n + i] = v == null ? NaN : v; }
    return this;
  }
  // bilinear; NaN outside or where a corner is unknown
  at(x, z) {
    const n = this.n, u = (x - this.x0) / this.cell, v = (z - this.z0) / this.cell;
    if (!(u >= 0 && v >= 0 && u < n - 1 && v < n - 1)) return NaN;
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, k = j * n + i, h = this.h;
    return (h[k] * (1 - fu) + h[k + 1] * fu) * (1 - fv) + (h[k + n] * (1 - fu) + h[k + n + 1] * fu) * fv;
  }
  max() { let m = -Infinity; for (const v of this.h) if (v > m) m = v; return m; }
}

// The lowest height at (x, z) that sees the sun: max over the march of (ground there - distance * tan(elevation)).
// sun: unit vector toward the sun. grids: finest first; outer(x, z): heights beyond them (or null). top: the
// highest ground anywhere in reach, to stop once nothing farther can rise into the sun's path. -Infinity: open sky.
export function litHeight(x, z, sun, grids, outer, top, cell, reach = SHADE.REACH) {
  const hl = Math.hypot(sun.x, sun.z);
  if (sun.y <= SHADE.MIN_SUN || hl < 1e-6) return -Infinity;
  const dx = sun.x / hl, dz = sun.z / hl, tan = sun.y / hl;
  let L = -Infinity;
  for (let s = cell; s <= reach; s += Math.max(cell, s * SHADE.GROW)) {
    if (top - s * tan <= L) break;   // nothing farther can reach above L
    const px = x + dx * s, pz = z + dz * s;
    let g = NaN;
    for (const G of grids) { g = G.at(px, pz); if (g === g) break; }
    if (g !== g && outer) { const o = outer(px, pz); g = o == null ? NaN : o; }
    if (g === g) { const v = g - s * tan; if (v > L) L = v; }
  }
  return L;
}

// Fill a field's lit heights, a row per step (a generator: the caller runs it within a time budget).
export function* shadeRows(field, sun, grids, outer, top) {
  const { n, cell, x0, z0 } = field;
  const out = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) out[j * n + i] = litHeight(x0 + i * cell, z0 + j * cell, sun, grids, outer, top, cell);
    yield j;
  }
  field.lit = out;
}

// The same lit heights in one sweep (what the game uses): L(p) = max(H(q), L(q)) - c * tan, where q is one column
// (or row) nearer the sun, c the distance to it: the march from p is the step to q plus the march from q. So
// a column at a time from the sun's side, each cell from the column before (interpolated along it), and the
// full march only for the first column and cells whose q falls off the grid. ~100x less work than marching
// every cell; the interpolation softens shadow edges by a cell or two over long distances.
// march(x, z): the full march for a cell (litHeight with the right grids and stores).
export function* shadeSweep(field, G, sun, march) {
  const { n, cell, x0, z0 } = field, out = new Float32Array(n * n), h = G.h;
  const hl = Math.hypot(sun.x, sun.z);
  if (sun.y <= SHADE.MIN_SUN || hl < 1e-6) { out.fill(-Infinity); field.lit = out; return; }
  const dx = sun.x / hl, dz = sun.z / hl, tan = sun.y / hl, xMajor = Math.abs(dx) >= Math.abs(dz);
  // walk lines (columns if x is the major axis) from the sun's side; k: index along the line, t: across lines
  const a = xMajor ? dx : dz, b = xMajor ? dz : dx, sgn = a > 0 ? 1 : -1, slip = b / Math.abs(a), c = cell / Math.abs(a), drop = c * tan;
  const idx = xMajor ? (t, k) => k * n + t : (t, k) => t * n + k;
  const first = sgn > 0 ? n - 1 : 0;
  for (let step = 0; step < n; step++) {
    const t = first - step * sgn;
    for (let k = 0; k < n; k++) {
      const q = k + slip, k0 = Math.floor(q), f = q - k0;
      let L;
      // ground not known here (still loading): nothing drawn to shade, so no march (half a grid of them took
      // minutes of work on a slow machine)
      if (h[idx(t, k)] !== h[idx(t, k)]) { out[idx(t, k)] = -Infinity; continue; }
      let full = step === 0 || k0 < 0 || k0 + 1 > n - 1 || (f === 0 && k0 > n - 1);
      if (!full) {
        const tq = t + sgn, i0 = idx(tq, k0), i1 = idx(tq, k0 + 1);
        const hq = h[i0] * (1 - f) + h[i1] * f, lq = out[i0] * (1 - f) + out[i1] * f;
        if (hq !== hq) full = true;
        else L = (lq > hq ? lq : hq) - drop;
      }
      if (full) {
        // a full march walks up to 30 km of terrain: give the frame back after each (the first line and
        // cells beside unknown ground are all marches; a slice of whole rows ran 80 ms on a slow machine)
        L = xMajor ? march(x0 + t * cell, z0 + k * cell) : march(x0 + k * cell, z0 + t * cell);
        out[idx(t, k)] = L; yield step;
      }
      out[idx(t, k)] = L;
    }
    yield step;
  }
  field.lit = out;
}

// How lit a point is by the sun past the terrain (0 shade .. 1 sun): JS twin of the shader's terrainShade.
export function shadeAt(field, x, y, z) {
  if (!field || !field.lit) return 1;
  const g = { n: field.n, cell: field.cell, x0: field.x0, z0: field.z0, h: field.lit, at: HGrid.prototype.at };
  const L = g.at(x, z);
  if (L !== L) return 1;
  const t = Math.min(1, Math.max(0, (y - L + 2 * field.soft) / (2 * field.soft)));
  return t * t * (3 - 2 * t);
}
// soft edge (m of height): a point fades into shade over 2 x soft below the lit height (bilinear lit heights
// round off between cells; a sun disc's own penumbra is similar a few km from the ridge)
export const softFor = (cell) => 1 + cell * 0.25;

// The fields hold the ground height too, so other effects can trace rays over the land (water reflects the
// hills round it: terrainRay). JS twin of the shader's march; fields = TerrainShade.fields, top = highest ground.
// Returns { t, lit } of the first hit (lit 0 shade .. 1 sun), { t: -1 } when the ray rises clear of everything
// (sky), { t: -2 } when it leaves the fields first (unknown).
export const RAY = { STEPS: 40, FIRST: 6, GROW: 1.17, BANK: 4, HILL: 12, LOW: 0.4, LIT_SOFT: 20 };   // m: ground this much above the start begins to count, and counts in full (between the two a ray passes as if it had cleared it, by LOW at first: no edge where a bank gets high enough)
export function fieldAt(fields, x, z) {
  for (const [f, e] of [[fields.near, 0.01], [fields.far, 0]]) {
    if (!f || !f.ground) continue;
    const w = f.n * f.cell, u = (x - f.x0 + f.cell / 2) / w, v = (z - f.z0 + f.cell / 2) / w;
    if (!(u > e && v > e && u < 1 - e && v < 1 - e)) continue;
    const g = { n: f.n, cell: f.cell, x0: f.x0, z0: f.z0, at: HGrid.prototype.at };
    // clamp to the outer samples like the texture's edge texels
    const cx = Math.min(f.x0 + (f.n - 1.001) * f.cell, Math.max(f.x0, x)), cz = Math.min(f.z0 + (f.n - 1.001) * f.cell, Math.max(f.z0, z));
    const G = g.at.call({ ...g, h: f.ground }, cx, cz), L = g.at.call({ ...g, h: f.lit }, cx, cz);
    return [G === G ? G : -1e5, L > -1e30 ? L : -1e5];
  }
  return null;
}
export function terrainRay(fields, top, o, d) {
  if (!fields || !fields.far) return { t: -2 };
  let t = 0, st = RAY.FIRST, pg = 0, pt = 0, by = 9;
  for (let i = 0; i < RAY.STEPS; i++) {
    t += st; st *= RAY.GROW;
    const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t;
    if (d.y > 0 && py > top) return { t: -1, by };
    const g = fieldAt(fields, px, pz);
    if (!g || g[0] < -5e4) return { t: -2 };
    // ground only a little above the start (a lake bed in the DEM, ripples of the shore) is not a bank
    const gap = py - g[0];
    const u = Math.min(1, Math.max(0, (g[0] - o.y - RAY.BANK) / (RAY.HILL - RAY.BANK))), full = u * u * (3 - 2 * u);
    if (gap < 0 && full >= 1) {
      // distance: where the ray crossed the ground between the samples; light: at the sample inside the hill
      // (the crossing can land on the flat in front of a steep face)
      const th = i === 0 ? t : pt + ((t - pt) * pg) / (pg - gap);
      const e = Math.min(1, Math.max(0, (g[0] - g[1] + RAY.LIT_SOFT) / RAY.LIT_SOFT));
      return { t: th, lit: e * e * (3 - 2 * e) };
    }
    if (full > 0) by = Math.min(by, Math.max(gap, 0) / t + (1 - full) * RAY.LOW);
    pg = Math.max(0, gap); pt = t;
  }
  return { t: -1, by };
}

// ---- the GLSL side: two half-float RG textures of (lit height - base, ground - base), shared by every material ----
export const TERRAIN_GLSL = `
#define TERRAIN_RAY 1
uniform sampler2D tShadeN; uniform sampler2D tShadeF;
uniform vec4 shadeN; uniform vec4 shadeF;   // x0, z0, 1 / width, soft; F.w <= 0: off
uniform vec4 shadeH;   // base (heights are stored relative to it), top (highest ground), -, -
#define shadeBase shadeH.x
#define shadeTop shadeH.y
float shadeOne(sampler2D t, vec4 r, vec3 wp, float edge) {
  vec2 u = (wp.xz - r.xy) * r.z;
  if (u.x < edge || u.y < edge || u.x > 1.0 - edge || u.y > 1.0 - edge) return -1.0;
  float L = texture2D(t, u).r + shadeBase;
  return smoothstep(-2.0 * r.w, 0.0, wp.y - L);   // at or above the lit height: full sun; 2 soft below: shade
}
float terrainShade(vec3 wp) {
  if (shadeF.w <= 0.0) return 1.0;
  float s = shadeN.w > 0.0 ? shadeOne(tShadeN, shadeN, wp, 0.01) : -1.0;
  if (s < 0.0) s = shadeOne(tShadeF, shadeF, wp, 0.0);
  return s < 0.0 ? 1.0 : s;
}
// (ground, lit height) at a point, absolute m; x < -5e4: no field there
vec2 shadeField(vec2 xz) {
  vec2 u = (xz - shadeN.xy) * shadeN.z;
  if (shadeN.w > 0.0 && u.x > 0.01 && u.y > 0.01 && u.x < 0.99 && u.y < 0.99) return texture2D(tShadeN, u).gr + shadeBase;
  u = (xz - shadeF.xy) * shadeF.z;
  if (u.x > 0.0 && u.y > 0.0 && u.x < 1.0 && u.y < 1.0) return texture2D(tShadeF, u).gr + shadeBase;
  return vec2(-1e5);
}
// first terrain hit along o + d t: (t, sunlit); t = -1: rose clear (sky; then the second is by how much it cleared the nearest hill, m a m), -2: left the fields (unknown)
vec2 terrainRay(vec3 o, vec3 d) {
  if (shadeF.w <= 0.0) return vec2(-2.0, 0.0);
  float t = 0.0, st = ${RAY.FIRST.toFixed(1)}, pg = 0.0, pt = 0.0, by = 9.0;
  for (int i = 0; i < ${RAY.STEPS}; i++) {
    t += st; st *= ${RAY.GROW.toFixed(3)};
    vec3 p = o + d * t;
    if (d.y > 0.0 && p.y > shadeTop) return vec2(-1.0, by);
    vec2 g = shadeField(p.xz);
    if (g.x < -5e4) return vec2(-2.0, 0.0);
    float gap = p.y - g.x;
    float full = smoothstep(${RAY.BANK.toFixed(1)}, ${RAY.HILL.toFixed(1)}, g.x - o.y);
    if (gap < 0.0 && full >= 1.0) {
      float th = i == 0 ? t : pt + (t - pt) * pg / (pg - gap);
      return vec2(th, smoothstep(-${RAY.LIT_SOFT.toFixed(1)}, 0.0, g.x - g.y));
    }
    if (full > 0.0) by = min(by, max(gap, 0.0) / t + (1.0 - full) * ${RAY.LOW.toFixed(2)});
    pg = max(gap, 0.0); pt = t;
  }
  return vec2(-1.0, by);
}
`;
const N = SHADE.N;
function makeTex() {
  const t = new THREE.DataTexture(new Uint16Array(N * N * 2).fill(THREE.DataUtils.toHalfFloat(-60000)), N, N, THREE.RGFormat, THREE.HalfFloatType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return t;
}
export const SHADE_TEX = { near: makeTex(), far: makeTex() };
// work done (ms of main thread, all slices), builds finished, and the last build's total: for the F3 overlay/tests
export const SHADE_STATS = { ms: 0, builds: 0, lastMs: 0, maxFrame: 0 };   // maxFrame: the longest single frame's work (ms)
// rect uniforms: Float32Arrays so every material's (cloned) uniforms hold the same array
export const SHADE_N = new Float32Array([0, 0, 0, 0]), SHADE_F = new Float32Array([0, 0, 0, 0]);
// base + top: a Float32Array too. A plain { value: number } uniform is COPIED into each material when it
// compiles, so materials built before the first field (the water, at boot) kept base 0 / top -1e5 for good
export const SHADE_H = new Float32Array([0, -1e5, 0, 0]);

export function installTerrainShade(T = THREE) {
  if (T.ShaderChunk.lights_pars_begin.includes('terrainShade(')) return false;
  const hook = /directLight\.color \*= cloudShade\(([^;]*)\);/;
  if (!hook.test(T.ShaderChunk.lights_fragment_begin)) throw new Error('cloud shadow hook missing: install src/cloudshade.js first');
  T.ShaderChunk.lights_pars_begin += TERRAIN_GLSL;
  T.ShaderChunk.lights_fragment_begin = T.ShaderChunk.lights_fragment_begin.replace(hook, (m, wp) => `${m}\n\t\tdirectLight.color *= terrainShade(${wp});`);
  for (const k of ['lambert', 'phong', 'standard', 'physical', 'toon']) {
    const u = T.ShaderLib[k] && T.ShaderLib[k].uniforms;
    if (!u) continue;
    // textures are cloned into each material, but a clone shares its image (source) and so its GPU texture:
    // uploading the original (TerrainShade.push) updates them all
    u.tShadeN = { value: SHADE_TEX.near }; u.tShadeF = { value: SHADE_TEX.far };
    u.shadeN = { value: SHADE_N }; u.shadeF = { value: SHADE_F }; u.shadeH = { value: SHADE_H };
  }
  return true;
}

// ---- the driver: keeps both fields current round the rider, a slice per frame ----
export class TerrainShade {
  constructor(renderer) { this.r = renderer; this.job = null; this.fields = { near: null, far: null }; this.sun = null; this.on = true; }
  // world: heights via world.shadeHeight(x, z); sun: Vector3 toward the sun. Call once a frame.
  update(world, x, z, sun, now = performance.now()) {
    if (!this.on || !world) { if (this.world) this.off(); return; }
    this.now = now;
    const moved = (f) => !f || Math.max(Math.abs(x - f.cx), Math.abs(z - f.cz)) > f.n * f.cell * SHADE.MOVE;
    const sunKey = `${sun.x.toFixed(3)},${sun.y.toFixed(3)},${sun.z.toFixed(3)}`;
    const epoch = world.shadeEpoch ? world.shadeEpoch() : 0;
    if (!this.job) {
      const stale = this.sunKey !== sunKey || this.world !== world;
      const fresh = epoch !== this.epoch && now - (this.doneAt || 0) > SHADE.WAIT;
      if (stale || fresh || moved(this.fields.near) || moved(this.fields.far)) this.start(world, x, z, sun, sunKey, epoch);
    }
    if (this.job) {
      const t0 = performance.now();
      while (performance.now() - t0 < SHADE.BUDGET) { if (this.job.it.next().done) { this.finish(); break; } }
      const ms = performance.now() - t0;
      SHADE_STATS.ms += ms; if (ms > SHADE_STATS.maxFrame) SHADE_STATS.maxFrame = ms;
      if (!this.job) SHADE_STATS.lastMs = SHADE_STATS.ms - this.msAtStart;
    }
  }
  start(world, x, z, sun, sunKey, epoch) {
    if (this.world !== world) { this.fields = { near: null, far: null }; SHADE_N[3] = 0; SHADE_F[3] = 0; }
    this.world = world; this.sunKey = sunKey; this.epoch = epoch; this.msAtStart = SHADE_STATS.ms;
    const H = (px, pz) => world.shadeHeight(px, pz), s = { x: sun.x, y: sun.y, z: sun.z };
    const mk = (cell) => { const w = (N - 1) * cell, x0 = Math.round((x - w / 2) / cell) * cell, z0 = Math.round((z - w / 2) / cell) * cell; return new HGrid(N, cell, x0, z0); };
    const near = mk(SHADE.NEAR_CELL), far = mk(SHADE.FAR_CELL);
    const self = this;
    const it = (function* () {
      // sample the heights a few rows at a time too (each sample walks the terrain stores)
      for (const G of [far, near]) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const v = H(G.x0 + i * G.cell, G.z0 + j * G.cell); G.h[j * N + i] = v == null ? NaN : v; if (i % 64 === 63) yield; }
      const top = Math.max(far.max(), near.max(), world.shadeTop ? world.shadeTop() : -Infinity);
      if (!(top > -Infinity)) return;
      const fields = [];
      for (const [G, grids] of [[near, [near, far]], [far, [far]]]) {
        const f = { n: N, cell: G.cell, x0: G.x0, z0: G.z0, cx: x, cz: z, soft: softFor(G.cell), ground: G.h };
        yield* shadeSweep(f, G, s, (px, pz) => litHeight(px, pz, s, grids, H, top, G.cell));
        fields.push(f);
      }
      let sum = 0, k = 0; for (const v of near.h) if (v === v) { sum += v; k++; }
      // base: heights stored relative to the ground round the rider (half floats are exact to ~0.5 m within ±1 km).
      // Packed here, a slice at a time (two channels of two fields: ~3 ms in one go)
      const base = k ? Math.round(sum / k) : 0, packed = [];
      const half = (v) => THREE.DataUtils.toHalfFloat(v > -1e30 ? Math.max(-60000, Math.min(60000, v - base)) : -60000);   // NaN fails v > -1e30
      for (const f of fields) {
        const d = new Uint16Array(N * N * 2);
        for (let j = 0; j < N; j++) { for (let q = j * N, e = q + N; q < e; q++) { d[2 * q] = half(f.lit[q]); d[2 * q + 1] = half(f.ground[q]); } if (j % 8 === 7) yield; }
        packed.push(d);
      }
      self.pending = { near: fields[0], far: fields[1], base, top, packed };
    })();
    this.job = { it };
  }
  finish() {
    this.job = null; this.doneAt = this.now ?? performance.now(); SHADE_STATS.builds++;
    const p = this.pending; this.pending = null;
    if (!p) { SHADE_F[3] = 0; return; }
    this.fields = p; this.top = p.top; SHADE_H[0] = p.base; SHADE_H[1] = p.top;
    for (const [k, f, U, d] of [['near', p.near, SHADE_N, p.packed[0]], ['far', p.far, SHADE_F, p.packed[1]]]) {
      const tex = SHADE_TEX[k];
      tex.image.data.set(d); tex.needsUpdate = true;
      if (this.r) this.r.initTexture(tex);
      // texel centres sit on the grid samples: the texture spans half a cell beyond the outer samples
      const w = N * f.cell;
      U[0] = f.x0 - f.cell / 2; U[1] = f.z0 - f.cell / 2; U[2] = 1 / w; U[3] = f.soft;
    }
    p.packed = null;   // uploaded
  }
  // off (Low quality): nothing shaded, nothing computed
  off() { this.job = null; this.fields = { near: null, far: null }; this.world = null; SHADE_F[3] = 0; SHADE_N[3] = 0; }
}
