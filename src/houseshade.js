// Houses' shadows: on the street, the lawns, the house across the road, the trees and the riders in between, on every quality. The sun's
// shadow map reaches 14 m and phones have none, so a village stood in the light as if it were made of glass.
//
// Like the trees' (src/treeshade.js) they are cast once onto the ground, on the processor, a slice a frame, into a texture round the rider,
// and done again when the rider has gone a stretch or the sun has moved. A house is a few solid blocks (a wing with its roof, a tower with
// its spire); a block's shadow on the ground is the hull of its corners' shadows. That alone would do for the ground, but a wall or a
// roof lies in the shadow's column too, above the ground: so each texel also knows how high up its ray of sun leaves the last house. What
// is above that is in the sun: a house never shades its own sunny side, and the one behind it is shaded as far up as the shadow climbs.
import * as THREE from '../vendor/three.module.min.js';
import { GroundGrid, NMAX, TREE_TEX, TSH, castPoint } from './treeshade.js';
import { triangulate } from './water.js';

export const HSH = {
  N: 512, CELL: TSH.CELL,  // texels a side (256 m), all qualities: a house is seen from further than a tree's shade
  MOVE: 0.14,             // rebuilt once the rider is this share of the width from the centre
  BUDGET: 1,              // ms a frame
  WAIT: 1500,             // ms: rebuilt for houses built since, at most this often
  LEAD: 2.5,              // s: centred this far ahead along the rider's travel
  HIGH: 40,               // m: the byte's full scale for how high a shadow reaches
  WIDE: 1, SHARP: 4,      // an outline is kept as how far off it lies, over so many m to either side at least, and drawn this many times as sharp: half a metre soft, and straight at any angle to the texels (kept as sharp as it is drawn, a slanting edge went in scallops)
  SOFT: 0.12, JOIN: 0.25, // m: the softness of an edge near its house; by how much the blocks of a flat roof reach over each other, to join without a seam
  DARK: 0.97,             // the share of the sun a house stops
  CLEAR: [0.3, 0.9],      // m under the ray's way out: still in the sun .. in the shade
  EDGE: 0.07,             // share of the width at the rim over which it fades out
};
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---- a house as blocks ----
// a block: foot [[x, z] ...] convex; y: its floor; planes [[a, b, c] ...]: it ends where y > a + b x + c z; tops [[x, y, z] ...]: the corners its
// shadow is drawn round, eaves and ridge and all; wide: the same block out to its eaves, if it has any
const planeOf = (A, B, C) => { const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (Math.abs(ny) < 1e-9) return null; const b = -nx / ny, c = -nz / ny; return [A[1] - b * A[0] - c * A[2], b, c]; };
export function solidsOf(b) {
  if (b.roofY == null) return [];
  const out = [], S = b.style, y = b.base - 1, top = b.top;
  if (b.wings) for (const g of b.wings) {
    const { c, u, v, hl, hw } = g, p = S.pitch, O = S.eave, HL = hl + (b.roof === 'gable' ? O * 0.8 : O), HW = hw + O, eave = top - O * p, ridge = top + hw * p, at = (a, w) => [c[0] + u[0] * a + v[0] * w, c[1] + u[1] * a + v[1] * w], up = (a, w, h) => { const q = at(a, w); return [q[0], h, q[1]]; };
    const q = b.roof === 'gable' ? HL : Math.max(0, HL - HW), planes = [];
    for (const s of [1, -1]) { planes.push(planeOf(up(-HL, s * HW, eave), up(HL, s * HW, eave), up(0, 0, ridge))); if (b.roof === 'hip') planes.push(planeOf(up(s * HL, HW, eave), up(s * HL, -HW, eave), up(s * q, 0, ridge))); }
    const P = planes.filter(Boolean), box = (a, w) => [at(-a, -w), at(a, -w), at(a, w), at(-a, w)];
    out.push({ foot: box(hl, hw), y, planes: P, wide: { foot: box(HL, HW), planes: P }, tops: [up(-HL, -HW, eave), up(HL, -HW, eave), up(HL, HW, eave), up(-HL, HW, eave), up(q, 0, ridge), up(-q, 0, ridge)] });
  } else if (b.roof === 'pyramid') {
    const r = b.outer, n = r.length, x = r.reduce((s, q) => s + q[0], 0) / n, z = r.reduce((s, q) => s + q[1], 0) / n;
    out.push({ foot: r, y, planes: r.map((q, i) => planeOf([q[0], top, q[1]], [r[(i + 1) % n][0], top, r[(i + 1) % n][1]], [x, b.roofY, z])).filter(Boolean), tops: [...r.map((q) => [q[0], top, q[1]]), [x, b.roofY, z]] });
  } else {
    // (a flat roof over any outline: a block for each of its triangles)
    const h = b.roofY, t = triangulate({ outer: b.outer, holes: b.holes || [] });
    for (let j = 0; j + 5 < t.length; j += 6) { const foot = [[t[j], t[j + 1]], [t[j + 2], t[j + 3]], [t[j + 4], t[j + 5]]]; out.push({ foot, y, part: true, planes: [[h, 0, 0]], tops: foot.map((q) => [q[0], h, q[1]]) }); }
  }
  if (b.tower) { const { foot, y1, tip } = b.tower, n = foot.length; out.push({ foot, y, planes: foot.map((q, i) => planeOf([q[0], y1, q[1]], [foot[(i + 1) % n][0], y1, foot[(i + 1) % n][1]], tip)).filter(Boolean), tops: [...foot.map((q) => [q[0], y1, q[1]]), tip] }); }
  return out;
}

export function hullOf(P) {
  const Q = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (L) => { const o = []; for (const p of L) { while (o.length > 1 && (o[o.length - 1][0] - o[o.length - 2][0]) * (p[1] - o[o.length - 2][1]) - (o[o.length - 1][1] - o[o.length - 2][1]) * (p[0] - o[o.length - 2][0]) <= 1e-9) o.pop(); o.push(p); } o.pop(); return o; };
  return [...half(Q), ...half(Q.reverse())];   // counter-clockwise in (x, z)
}
// how far up the ray of sun from the ground at (x, y, z) leaves the block: m above that ground; 0 where it misses. (dx, dz): m on per m up
export function wayOut(s, x, y, z, dx, dz) {
  let a = 0, b = Infinity;
  const F = s.foot, n = F.length, turn = s.turn ||= Math.sign(F.reduce((q, p, i) => q + p[0] * F[(i + 1) % n][1] - F[(i + 1) % n][0] * p[1], 0)) || 1;
  const cut = (k, r) => { if (Math.abs(r) < 1e-9) { if (k > 0) b = -1; } else if (r > 0) b = Math.min(b, -k / r); else a = Math.max(a, -k / r); };   // inside while k + r t <= 0
  for (let i = 0; i < n; i++) { const p = F[i], q = F[(i + 1) % n], ex = (q[0] - p[0]) * turn, ez = (q[1] - p[1]) * turn; cut(ez * (x - p[0]) - ex * (z - p[1]), ez * dx - ex * dz); }
  for (const [h, kx, kz] of s.planes) cut(y - h - kx * x - kz * z, 1 - kx * dx - kz * dz);
  return b > a ? b : 0;
}

// The field: how much of the sun is stopped on the ground, and up to how high over it. n x n texels of cell m from (x0, z0).
export class HouseField {
  constructor(n, cell, x0, z0) { this.n = n; this.cell = cell; this.x0 = x0; this.z0 = z0; this.px = new Uint8Array(n * n * 2); this.houses = 0; }
  // one block's shadow; (dx, dz): m of ground toward the sun per m up. A generator: big shadows are done in pieces
  *stamp(s, dx, dz, G) {
    const { n, cell, x0, z0, px } = this, P = [], run = Math.hypot(dx, dz);
    let far = 0; for (const [x, y, z] of s.tops) { const g = G.at(x, z), c = castPoint(x, y, z, dx, dz, (a, b) => G.at(a, b), g); P.push([c[0], c[1]]); far = Math.max(far, c[2]); }
    for (const [x, z] of s.foot) P.push([x, z]);
    const H = hullOf(P), m = H.length; if (m < 3) return;
    const w = Math.max(HSH.WIDE, (HSH.SOFT + TSH.PEN * far * Math.hypot(1, run)) * HSH.SHARP / 2), E = H.map((p, i) => { const q = H[(i + 1) % m], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / L, -(q[0] - p[0]) / L, p[0], p[1]]; });
    let xa = Infinity, xb = -Infinity, za = Infinity, zb = -Infinity; for (const [x, z] of H) { xa = Math.min(xa, x); xb = Math.max(xb, x); za = Math.min(za, z); zb = Math.max(zb, z); }
    const i0 = Math.max(0, Math.floor((xa - w - x0) / cell)), i1 = Math.min(n - 1, Math.ceil((xb + w - x0) / cell)), j0 = Math.max(0, Math.floor((za - w - z0) / cell)), j1 = Math.min(n - 1, Math.ceil((zb + w - z0) / cell));
    if (i0 > i1 || j0 > j1) return;
    this.houses++; let work = 0; const grow = s.part ? HSH.JOIN * w : 0;
    for (let j = j0; j <= j1; j++) {
      const z = z0 + (j + 0.5) * cell;
      for (let i = i0; i <= i1; i++) {
        const x = x0 + (i + 0.5) * cell; let d = -Infinity, o = E[0]; for (let e = 0; e < m; e++) { const v = (x - E[e][2]) * E[e][0] + (z - E[e][3]) * E[e][1]; if (v > d) { d = v; o = E[e]; if (d >= w) break; } }
        if (d >= w) continue;
        const k = (j * n + i) * 2, c = Math.round(Math.min(1, 0.5 - (d - grow) / (2 * w)) * 255), g = G.at(x, z); if (c <= 0) continue;
        // (on the soft rim: as just inside it)
        const back = Math.max(0, d + 0.02), ax = x - o[0] * back, az = z - o[1] * back, out = Math.min(255, Math.round((wayOut(s, ax, g, az, dx, dz) || (s.wide ? wayOut(s.wide, ax, g, az, dx, dz) : 0)) / HSH.HIGH * 255));
        if (c > px[k]) { px[k + 1] = px[k] > 127 ? Math.max(px[k + 1], out) : out; px[k] = c; } else if (c > 127) px[k + 1] = Math.max(px[k + 1], out);
        work++;
      }
      if (work > 1500) { work = 0; yield; }
    }
  }
  // [share of the sun stopped, m up to where], as the texture answers
  sample(x, z) {
    const { n, cell, px } = this, u = Math.max(0, Math.min(n - 1.001, (x - this.x0) / cell - 0.5)), v = Math.max(0, Math.min(n - 1.001, (z - this.z0) / cell - 0.5)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = (j * n + i) * 2;
    const t = [0, 1].map((q) => ((px[k + q] * (1 - a) + px[k + 2 + q] * a) * (1 - b) + (px[k + 2 * n + q] * (1 - a) + px[k + 2 * n + 2 + q] * a) * b) / 255);
    return [clamp01((t[0] - 0.5) * HSH.SHARP + 0.5), t[1] * HSH.HIGH];
  }
}
// How much sun reaches (x, y, z) past the houses, 0..1: the JS twin of the shader
export function houseShadeAt(F, G, x, y, z, dx, dz) {
  if (!F) return 1;
  const w = F.n * F.cell, u = (x - F.x0) / w, v = (z - F.z0) / w; if (!(u > 0 && v > 0 && u < 1 && v < 1)) return 1;
  let h = Math.max(0, y - G.at(x, z)), gx = x - h * dx, gz = z - h * dz;
  if (h > 0.8) { h = Math.max(0, y - G.at(gx, gz)); gx = x - h * dx; gz = z - h * dz; }
  const [stop, top] = F.sample(gx, gz);
  return 1 - stop * sstep(...HSH.CLEAR, top - h) * sstep(0, HSH.EDGE, Math.min(u, v, 1 - u, 1 - v)) * HSH.DARK;
}

// ---- the shader's side: the second layers of the trees' two textures ----
export const HOUSE_R = new Float32Array(4), HOUSE_G = new Float32Array(4), HOUSE_S = new Float32Array(2);
export const HOUSE_GLSL = `
uniform vec4 houseR;    // x0, z0, 1 / width, on (0 / 1)
uniform vec4 houseG;    // ground: x0, z0, 1 / width, base
uniform vec2 houseS;    // m of ground toward the sun per m of height
float houseShade(vec3 wp) {
  vec2 u = (wp.xz - houseR.xy) * houseR.z; float rim = min(min(u.x, u.y), min(1.0 - u.x, 1.0 - u.y));
  if (rim <= 0.0) return 1.0;
  float h = max(wp.y - (tsGround > -9e4 ? tsGround : texture(tTreeGround, vec3((wp.xz - houseG.xy) * houseG.z, 1.0)).r + houseG.w), 0.0); vec2 g = wp.xz - h * houseS;
  if (h > 0.8) { h = max(wp.y - texture(tTreeGround, vec3((g - houseG.xy) * houseG.z, 1.0)).r - houseG.w, 0.0); g = wp.xz - h * houseS; }   // (the ground where the ray lands, not here)
  vec2 o = texture(tTreeOcc, vec3((g - houseR.xy) * houseR.z, 1.0)).rg;
  return 1.0 - clamp(o.r * ${HSH.SHARP.toFixed(1)} - ${((HSH.SHARP - 1) / 2).toFixed(1)}, 0.0, 1.0) * smoothstep(${HSH.CLEAR.map((v) => v.toFixed(2)).join(', ')}, o.g * ${HSH.HIGH.toFixed(1)} - h) * smoothstep(0.0, ${HSH.EDGE.toFixed(3)}, rim) * ${HSH.DARK.toFixed(2)};
}
`;
// into treeShade(), which every lit material asks (src/treeshade.js installs that first)
export function installHouseShade(T = THREE) {
  const L = T.ShaderChunk.lights_pars_begin, head = 'vec2 treeShade(vec3 wp) {';
  if (L.includes('houseShade(')) return false;
  if (!L.includes(head)) throw new Error('houses\' shadows go into treeShade(): install the trees\' first');
  T.ShaderChunk.lights_pars_begin = L.replace(head, `${HOUSE_GLSL}vec2 crownShade(vec3 wp) {`) + `
vec2 treeShade(vec3 wp) { vec2 s = crownShade(wp); if (houseR.w > 0.0) s.x *= houseShade(wp); return s; }
`;
  for (const k of ['lambert', 'phong', 'standard', 'physical', 'toon']) { const u = T.ShaderLib[k] && T.ShaderLib[k].uniforms; if (u) { u.houseR = { value: HOUSE_R }; u.houseG = { value: HOUSE_G }; u.houseS = { value: HOUSE_S }; } }
  return true;
}

// ---- the driver ----
// houses: { list (of what src/buildings.js built), built (how many times something was) }
export class HouseShade {
  constructor(renderer) { this.r = renderer; this.job = null; this.field = null; this.grid = null; this.on = true; this.builds = 0; this.ms = 0; }
  update(world, x, z, sun, now = performance.now()) {
    const B = world && world.buildings;
    if (!this.on || !B || !B.list.length || sun.y <= TSH.MIN_SUN) { if (this.field || this.job) this.off(); return; }
    if (this.lx !== undefined && now > this.lt) { const dt = (now - this.lt) / 1000, k = Math.min(1, dt / 0.5), a = (x - this.lx) / dt, b = (z - this.lz) / dt; if (Math.hypot(a, b) < 60) { this.vx += (a - this.vx) * k; this.vz += (b - this.vz) * k; } else this.vx = this.vz = 0; } else this.vx = this.vz = 0;
    this.lx = x; this.lz = z; this.lt = now;
    if (!this.job) {
      const w = HSH.N * HSH.CELL, f = this.field, key = `${sun.x.toFixed(3)},${sun.y.toFixed(3)},${sun.z.toFixed(3)}`;
      if (this.world !== world || !f || key !== this.key || Math.max(Math.abs(x - f.cx), Math.abs(z - f.cz)) > w * HSH.MOVE || (B.built !== this.turn && now - this.doneAt > HSH.WAIT)) {
        if (this.world !== world) { this.off(); this.world = world; }
        this.key = key; this.turn = B.built; this.job = this.make(world, x + this.vx * HSH.LEAD, z + this.vz * HSH.LEAD, sun);
      }
    }
    if (!this.job) return;
    const t0 = performance.now(); while (performance.now() - t0 < HSH.BUDGET) if (this.job.next().done) { this.job = null; this.doneAt = now; this.builds++; break; }
    this.ms += performance.now() - t0;
  }
  *make(world, x, z, { x: sx, y: sy, z: sz }) {
    const n = HSH.N, cell = HSH.CELL, w = n * cell, C = TSH.GCELL, x0 = Math.round((x - w / 2) / C) * C, z0 = Math.round((z - w / 2) / C) * C, gn = GRID, hl = Math.hypot(sx, sz) || 1, run = Math.min(TSH.MAX_RUN, hl / sy), dx = sx / hl * run, dz = sz / hl * run;
    // whose shadow can reach the field: it lies away from the sun
    const near = []; let k = 0; for (const b of world.buildings.list) { if ((++k & 511) === 0) yield; if (b.roofY == null) continue; const [bx, bz] = b.outer[0], R = 60, r = Math.max(0, b.roofY - b.base + 12) * run, ax = bx - dx / (run || 1) * r, az = bz - dz / (run || 1) * r; if (Math.max(bx, ax) > x0 - R && Math.min(bx, ax) < x0 + w + R && Math.max(bz, az) > z0 - R && Math.min(bz, az) < z0 + w + R) near.push(b); }
    const done = { cx: x, cz: z, n, cell, x0, z0 }; if (!near.length) { this.field = Object.assign(new HouseField(1, cell, x0, z0), { cx: x, cz: z }); this.grid = null; HOUSE_R[3] = 0; return; }
    const G = new GroundGrid(gn, C, x0, z0); let sum = 0, m = 0;
    for (let j = 0; j < gn; j++) { for (let i = 0; i < gn; i++) { const v = world.ground(x0 + i * C, z0 + j * C); if (v != null) { G.h[j * gn + i] = v; sum += v; m++; } } yield; }
    const base = m ? Math.round(sum / m) : 0; for (let q = 0; q < G.h.length; q++) if (!(G.h[q] === G.h[q])) G.h[q] = base; yield;
    const F = new HouseField(n, cell, x0, z0); yield;
    for (const b of near) { const at = `${b.base},${b.top}`; if (b.blocksAt !== at) { b.blocks = solidsOf(b); b.blocksAt = at; } for (const s of b.blocks) { yield* F.stamp(s, dx, dz, G); yield; } }
    const gh = new Uint16Array(gn * gn * 2); for (let j = 0; j < gn; j++) { for (let i = 0; i < gn; i++) gh[2 * (j * gn + i)] = THREE.DataUtils.toHalfFloat(G.h[j * gn + i] - base); if ((j & 31) === 31) yield; }
    // all at once: the textures' second layers and where they lie
    TREE_TEX.occ.image.data.set(F.px, NMAX * NMAX * 2); TREE_TEX.ground.image.data.set(gh, gn * gn * 2);
    for (const t of [TREE_TEX.occ, TREE_TEX.ground]) { t.addLayerUpdate(1); t.needsUpdate = true; if (this.r) this.r.initTexture(t); }
    HOUSE_R.set([x0, z0, 1 / w, F.houses ? 1 : 0]); HOUSE_G.set([x0 - C / 2, z0 - C / 2, 1 / (gn * C), base]); HOUSE_S.set([dx, dz]);
    this.field = Object.assign(F, done); this.grid = G; this.run = [dx, dz];
  }
  // the sun's share at a point
  at(x, y, z) { return this.field && this.grid ? houseShadeAt(this.field, this.grid, x, y, z, ...this.run) : 1; }
  off() { this.job = null; this.field = null; this.grid = null; this.world = null; HOUSE_R[3] = 0; }
}
const GRID = Math.ceil((HSH.N * HSH.CELL) / TSH.GCELL) + 1;
