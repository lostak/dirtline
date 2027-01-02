// Evening light: what comes out of the lit windows, the shop fronts and the street lamps lies on the road, the snow, the bushes, the walls
// across the way and whoever rides past. A village has hundreds of such lights and a phone can work out two or three, so they are added
// up once, on the processor, a slice a frame, into a texture round the rider (as the houses' shadows are: src/houseshade.js): how much
// light falls on the ground of a spot, and how much on something upright there. By day it is off and costs nothing.
import { isSunk } from './uphill.js';
import * as THREE from '../vendor/three.module.min.js';
import { GroundGrid, NMAX, TREE_TEX, TSH } from './treeshade.js';
import { BAY } from './facade-paint.js';
import { PLAN, bayOf, landing } from './facade-plan.js';
import { OPENINGS } from './reveal.js';
import { shopLift, shopRuns } from './shops.js';
import { LIT, windowNumber } from './house-trim.js';
import { FIRE, fireLight } from './campfire.js';
import { LAVA, lavaLight } from './ash.js';

export const GLOW = {
  N: 512, CELL: TSH.CELL, LAYER: 2,   // texels a side (256 m); the third layer of the trees' two textures
  MOVE: 0.14, BUDGET: 1, WAIT: 1500, LEAD: 2.5,   // as the houses' shadows: when it is made again, ms a frame, s ahead
  ON: 0.4,                // evenings and rain only: how strong the windows' light must be (in the daylight nobody sees it)
  COLOR: [1, 0.6, 0.27],  // as the windows'
  POWER: 5,               // the light under a street lamp
  STATION: 0.4,           // each of the two counted under a lift station's hood, against that
  LAMP: { H: 5.4, OUT: 1.24, REACH: 15 },   // m: how high its head hangs, how far out from its post (src/street.js), how far its light is counted
  WINDOW: { SEEN: 1.6, SHOP: 1.5, REACH: 8, OFF: 0.06, DEEP: 1.2 },   // a square metre of lit window against a street lamp; m: how far that is counted, where the light begins, softened as from a thing so deep
  UP: 0.5,                // the share of the light from all round that one side of an upright thing gets
  BODY: 1,                // m over the ground the light on upright things is worked out at
  HIGH: [2.6, 6], TOP: [1.4, 2.8],   // m over the ground: up to where it reaches, fading; on what faces up (the top of a sunshade is above the windows' light)
  SIDE: { STEP: 1, DARK: 0.3, FULL: 0.35, NEAR: [7, 11] },   // an upright thing is lit from where the light grows (looked up STEP m further on): what its far side has of the light, by how much it must grow for that, and how near one sees it (m)
  THROUGH: 0.9,           // m into a house the light may go before it is stopped (so the wall it falls on has it)
  EDGE: 0.07, FADE: 1.2,  // the share of the width at the rim, and the seconds, over which it fades (in)
};
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---- where light comes from ----
// the windows of a built house that throw light on the ground (its two lowest storeys): { x, z: the middle of the opening, y, nx, nz: out of the
// wall, area (m2), n: its number (src/house-trim.js: under it the evening's light, and its lamp is on), bright, shop }
export function windowsOf(b) {
  const S = b.style, r = b.ring, out = []; if (!r || !S || b.base === undefined || !b.bays) return out; const n = r.length;
  for (let i = 0; i < n; i++) {
    const w = b.bays(i); if (!w.n) continue; const A = r[i], B = r[(i + 1) % n], L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], front = i === b.face, at = front ? Math.floor((S.seed / 251) * w.n) : 255;
    const put = (c, j, kind, lift, shop) => {
      const o = OPENINGS[kind], num = windowNumber(S.seed, c, j); if (!o) return; const y = b.base + lift + o[1] * S.floor / BAY.H, k = shop ? 0.4 : 1; if (y > b.top) return;
      for (const sd of o[4] ? [-1, 1] : [1]) { const s = L / 2 + (c + 0.5 - w.n / 2) / w.k + sd * o[0] / (BAY.W * w.k); out.push({ x: A[0] + u[0] * s, z: A[1] + u[1] * s, y, nx: -u[1], nz: u[0], area: 4 * o[2] * o[3] / (BAY.W * w.k) * S.floor / BAY.H, n: num[0] * k, bright: 0.55 + 0.45 * num[1], shop }); }
    };
    const sold = b.trades && b.trades.some((t) => t.i === i && t.kind !== 'inn'), rows = b.shopRows ? b.shopRows[i] : 0;
    if (sold) for (const { t, c0, c1, door } of shopRuns(b.trades, i, w.n, 1 / w.k, at)) { if (t.kind === 'inn') continue; const l = shopLift(t, r, b.low, b.base, b.top, S.floor); for (let c = c0; c < c1; c++) put(c, 0, c === door ? BAY.ENTRY : BAY.SHOP, l, true); }
    for (let j = 0; j < Math.min(2, S.storeys); j++) {
      if (j < rows || (j === 0 && front && S.garage && w.n > 1)) continue;
      for (let c = 0; c < w.n; c++) {
        if (j === 0 && c === at || isSunk(b, i, c, j)) continue; const what = bayOf(b.plans ? b.plans[i] : PLAN.NONE, S.seed, at, c, j, S.ground < BAY.GARAGE); if (what === PLAN.BLANK) continue; let lift = j * S.floor;
        if (what === PLAN.STAIR) { const h = landing(j, S.storeys); if (h < 0) continue; lift += h * S.floor; }
        const kind = what === PLAN.STAIR ? BAY.SMALL : what === PLAN.FRENCH ? BAY.FRENCH : j === 0 ? S.ground : what === PLAN.OTHER ? S.other : S.upper; if (kind >= BAY.DOOR) continue; put(c, j, kind, lift, false);
      }
    }
  }
  return out;
}

// how far along a -> b (0..1) the light first meets one of the rings' walls; 1: nothing in its way
export function meets(ax, az, bx, bz, rings) {
  const dx = bx - ax, dz = bz - az; let t = 1;
  for (const r of rings) for (let i = 0, n = r.length; i < n; i++) {
    const p = r[i], q = r[i + 1 < n ? i + 1 : 0], ex = q[0] - p[0], ez = q[1] - p[1], d = dx * ez - dz * ex; if (d > -1e-9 && d < 1e-9) continue;
    const px = p[0] - ax, pz = p[1] - az, s = (px * ez - pz * ex) / d; if (s <= 0 || s >= t) continue; const v = (px * dz - pz * dx) / d; if (v >= 0 && v <= 1) t = s;
  }
  return t;
}
// the light of a street lamp on the ground r metres from under its head, and on something upright there
export const lampLight = (r2) => { const { H, REACH } = GLOW.LAMP, h = H - GLOW.BODY, end = 1 - sstep(REACH * REACH * 0.3, REACH * REACH, r2); return [end * (1 + r2 / (H * H)) ** -1.5, end * GLOW.UP * H * H / (h * h + r2)]; };
// the light of a window: d metres out from it, l along, its middle h over the ground; per m2 and brightness
export function windowGlow(d, l, h) {
  if (d <= 0) return [0, 0]; const { REACH, DEEP } = GLOW.WINDOW, r2 = d * d + l * l, end = 1 - sstep(REACH * REACH * 0.3, REACH * REACH, r2), a = r2 + h * h + 0.1 * DEEP, k = h - GLOW.BODY, c = r2 + k * k + DEEP;
  return [end * d * Math.max(0, h) / (a * a), end * GLOW.UP * d / (c * Math.sqrt(c))];
}

// The field: n x n texels of cell m from (x0, z0): [on the ground, on upright things], 1 under a street lamp
export class LightField {
  constructor(n, cell, x0, z0) { this.n = n; this.cell = cell; this.x0 = x0; this.z0 = z0; this.v = new Float32Array(n * n * 2); this.lights = 0; }
  // the texels within R of (x, z); at(px, pz) -> the two lights there
  add(x, z, R, houses, at) {
    const { n, cell, x0, z0, v } = this, i0 = Math.max(0, Math.floor((x - R - x0) / cell)), i1 = Math.min(n - 1, Math.ceil((x + R - x0) / cell)), j0 = Math.max(0, Math.floor((z - R - z0) / cell)), j1 = Math.min(n - 1, Math.ceil((z + R - z0) / cell)); if (i0 > i1 || j0 > j1) return false;
    const rings = []; for (const h of houses) if (h.x0 < x + R && h.x1 > x - R && h.z0 < z + R && h.z1 > z - R) rings.push(h.ring);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = x0 + (i + 0.5) * cell, pz = z0 + (j + 0.5) * cell, e = at(px, pz); if (!e || e[0] + e[1] < 1e-3) continue;
      if (rings.length) { const t = meets(x, z, px, pz, rings); if (t < 1 && (1 - t) * Math.hypot(px - x, pz - z) > GLOW.THROUGH) continue; }
      const k = (j * n + i) * 2; v[k] += e[0]; v[k + 1] += e[1];
    }
    this.lights++; return true;
  }
  // l.k: how strong it is against a street lamp
  lamp(l, houses) { const x = l.x + l.dx * GLOW.LAMP.OUT, z = l.z + l.dz * GLOW.LAMP.OUT, far = GLOW.LAMP.REACH ** 2; return this.add(x, z, GLOW.LAMP.REACH, houses, (px, pz) => { const r2 = (px - x) ** 2 + (pz - z) ** 2; if (r2 >= far) return null; const e = lampLight(r2); return l.k ? e.map((v) => v * l.k) : e; }); }
  // ground: how high it is before the window
  window(w, houses, ground) {
    const h = w.y - ground, W = GLOW.WINDOW, k = w.area * w.bright * (w.shop ? W.SHOP : W.SEEN), x = w.x + w.nx * W.OFF, z = w.z + w.nz * W.OFF;
    return this.add(x, z, W.REACH, houses, (px, pz) => { const a = px - x, c = pz - z, d = a * w.nx + c * w.nz; if (d <= 0) return null; const e = windowGlow(d, a * w.nz - c * w.nx, h); return [e[0] * k, e[1] * k]; });
  }
  // as it goes into the texture: the square root, so that the faint rims have steps enough
  *pack(px, o = 0) { const { n, v } = this; for (let j = 0; j < n; j++) { for (let i = j * n * 2, e = i + n * 2; i < e; i++) px[o + i] = v[i] > 0 ? Math.round(Math.sqrt(Math.min(1, v[i])) * 255) : 0; if (j % 32 === 31) yield; } }
  sample(x, z) {
    const { n, cell, v } = this, a = Math.max(0, Math.min(n - 1.001, (x - this.x0) / cell - 0.5)), c = Math.max(0, Math.min(n - 1.001, (z - this.z0) / cell - 0.5)), i = Math.floor(a), j = Math.floor(c), p = a - i, q = c - j, k = (j * n + i) * 2, R = (e) => Math.sqrt(Math.min(1, v[e]));
    return [0, 1].map((d) => ((R(k + d) * (1 - p) + R(k + 2 + d) * p) * (1 - q) + (R(k + 2 * n + d) * (1 - p) + R(k + 2 * n + 2 + d) * p) * q) ** 2);
  }
}
// How much of it reaches (x, y, z) on something that faces up as much as up (1: flat ground, 0: upright) and to the side as to = [x, z].
// The JS twin of the shader
export function glowAt(F, G, x, y, z, up = 1, to = null) {
  if (!F || !G) return 0; const w = F.n * F.cell, u = (x - F.x0) / w, v = (z - F.z0) / w; if (!(u > 0 && v > 0 && u < 1 && v < 1)) return 0;
  const [on, by] = F.sample(x, z), h = Math.max(0, y - G.at(x, z)), k = Math.max(0, up) ** 2, end = GLOW.HIGH.map((q, i) => q + (GLOW.TOP[i] - q) * k);
  let side = 1; if (to && k < 0.8 && by > 0) { const { STEP, DARK, FULL } = GLOW.SIDE, gx = F.sample(x + STEP, z)[1] - by, gz = F.sample(x, z + STEP)[1] - by, l = Math.hypot(gx, gz) + 1e-4, sure = clamp01(l / (by * FULL)); side = 1 + (DARK + (2 - DARK) * clamp01(0.5 + 0.5 * (gx * to[0] + gz * to[1]) / l) ** 2 - 1) * sure; }
  return (by * side + (on - by * side) * k) * (1 - sstep(...end, h)) * sstep(0, GLOW.EDGE, Math.min(u, v, 1 - u, 1 - v));
}

// ---- the shader's side ----
export const GLOW_R = new Float32Array(4), GLOW_G = new Float32Array(4);
const f = (v) => v.toFixed(3);
export const GLOW_GLSL = `
uniform vec4 glowR;     // x0, z0, 1 / width, how strong (0: off)
uniform vec4 glowG;     // ground: x0, z0, 1 / width, base
// up: how much the surface faces up; n: its normal as the eye has it
vec3 eveningLight(vec3 wp, float up, vec3 n) {
  vec2 u = (wp.xz - glowR.xy) * glowR.z; float rim = min(min(u.x, u.y), min(1.0 - u.x, 1.0 - u.y)); if (rim <= 0.0) return vec3(0.0);
  vec2 e = texture(tTreeOcc, vec3(u, ${GLOW.LAYER}.0)).rg; if (e.x + e.y < 0.01) return vec3(0.0); e *= e;
  float h = wp.y - (tsGround > -9e4 ? tsGround : texture(tTreeGround, vec3((wp.xz - glowG.xy) * glowG.z, ${GLOW.LAYER}.0)).r + glowG.w), k = max(up, 0.0), ed = dot(wp - cameraPosition, wp - cameraPosition); k *= k;
  if (k < 0.8 && ed < ${f(GLOW.SIDE.NEAR[1] ** 2)}) {   // (which side of it the light is on: two looks more, for what stands up near by only)
    vec2 g = vec2(texture(tTreeOcc, vec3(u + vec2(${f(GLOW.SIDE.STEP)} * glowR.z, 0.0), ${GLOW.LAYER}.0)).g, texture(tTreeOcc, vec3(u + vec2(0.0, ${f(GLOW.SIDE.STEP)} * glowR.z), ${GLOW.LAYER}.0)).g); g = g * g - e.y;
    float l = length(g) + 1e-4, s = clamp(0.5 + 0.5 * dot(g, vec2(dot(viewMatrix[0].xyz, n), dot(viewMatrix[2].xyz, n))) / l, 0.0, 1.0); e.y *= mix(1.0, ${f(GLOW.SIDE.DARK)} + ${f(2 - GLOW.SIDE.DARK)} * s * s, min(l / (e.y * ${f(GLOW.SIDE.FULL)} + 1e-6), 1.0) * (1.0 - smoothstep(${f(GLOW.SIDE.NEAR[0] ** 2)}, ${f(GLOW.SIDE.NEAR[1] ** 2)}, ed)));
  }
  return vec3(${GLOW.COLOR.map(f).join(', ')}) * (glowR.w * mix(e.y, e.x, k) * (1.0 - smoothstep(mix(${f(GLOW.HIGH[0])}, ${f(GLOW.TOP[0])}, k), mix(${f(GLOW.HIGH[1])}, ${f(GLOW.TOP[1])}, k), h)) * smoothstep(0.0, ${f(GLOW.EDGE)}, rim));
}
`;
export function installLightField(T = THREE) {
  const C = T.ShaderChunk; if (C.lights_pars_begin.includes('eveningLight(')) return false; const at = 'irradiance *= treeSS.y;';
  if (!C.lights_fragment_begin.includes(at) || !C.lights_pars_begin.includes('float tsGround')) throw new Error('the evening\'s light goes in after the trees\' shade: install that first');
  C.lights_pars_begin += GLOW_GLSL;
  C.lights_fragment_begin = C.lights_fragment_begin.replace(at, `${at}\n\tif ( glowR.w > 0.0 ) irradiance += eveningLight( treeWP, dot( viewMatrix[ 1 ].xyz, geometryNormal ), geometryNormal );`);
  for (const k of ['lambert', 'phong', 'standard', 'physical', 'toon']) { const u = T.ShaderLib[k] && T.ShaderLib[k].uniforms; if (u) { u.glowR = { value: GLOW_R }; u.glowG = { value: GLOW_G }; } }
  return true;
}

// ---- the driver ----
// lit: how strong the windows' light is (src/scene.js windowLight). world: ground(x, z), buildings: { list, built }, street: { plans: a map of roads to { lamps } }, liftLines: { lines, lamps() }
const GRID = Math.ceil((GLOW.N * GLOW.CELL) / TSH.GCELL) + 1;
export class EveningLight {
  constructor(renderer) { this.r = renderer; this.job = null; this.field = null; this.grid = null; this.on = true; this.builds = 0; this.ms = 0; this.up = 0; }
  // fires: the campfires that burn (src/campfire.js)
  update(world, x, z, lit, now = performance.now(), fires = []) {
    const dt = this.lt === undefined ? 0 : Math.max(0, Math.min(0.5, (now - this.lt) / 1000));
    if (!this.on || !world || !world.buildings || lit < GLOW.ON) { if (this.field || this.job) this.off(); this.lt = now; return; }
    if (dt > 0 && this.lx !== undefined) { const k = Math.min(1, dt / 0.5), a = (x - this.lx) / dt, b = (z - this.lz) / dt; if (Math.hypot(a, b) < 60) { this.vx += (a - this.vx) * k; this.vz += (b - this.vz) * k; } else this.vx = this.vz = 0; } else this.vx = this.vz = 0;
    this.lx = x; this.lz = z; this.lt = now;
    if (!this.job) {
      const w = GLOW.N * GLOW.CELL, F = this.field, news = `${world.buildings.built || 0},${world.street ? world.street.plans.size : 0},${world.liftLines ? world.liftLines.lines.size : 0},${Math.round(lit * 16)}${fires.map((f) => (f.k > 0.3 ? `,${f.id}` : '')).join('')}`;
      if (this.world !== world || !F || Math.max(Math.abs(x - F.cx), Math.abs(z - F.cz)) > w * GLOW.MOVE || (news !== this.news && now - this.doneAt > GLOW.WAIT)) { if (this.world !== world) { this.off(); this.world = world; } this.news = news; this.job = this.make(world, x + this.vx * GLOW.LEAD, z + this.vz * GLOW.LEAD, lit, fires.filter((f) => f.k > 0.3)); }
    }
    if (this.job) { const t0 = performance.now(); while (performance.now() - t0 < GLOW.BUDGET) if (this.job.next().done) { this.job = null; this.doneAt = now; this.builds++; break; } this.ms += performance.now() - t0; }
    const some = this.field && this.field.lights; this.up = some ? Math.min(1, this.up + dt / GLOW.FADE) : 0; GLOW_R[3] = some ? GLOW.POWER * lit * sstep(0, 1, this.up) : 0;
  }
  *make(world, x, z, lit, burn = []) {
    const n = GLOW.N, cell = GLOW.CELL, w = n * cell, C = TSH.GCELL, x0 = Math.round((x - w / 2) / C) * C, z0 = Math.round((z - w / 2) / C) * C, R = GLOW.LAMP.REACH, done = { cx: x, cz: z };
    const near = [], lamps = []; let k = 0; const inside = (a, b, r) => a > x0 - r && a < x0 + w + r && b > z0 - r && b < z0 + w + r;
    for (const b of world.buildings.list) { if ((++k & 511) === 0) yield; if (!b.ring || !b.style || !inside(b.ring[0][0], b.ring[0][1], 60)) continue; const h = { b, ring: b.ring, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }; for (const [a, c] of b.ring) { h.x0 = Math.min(h.x0, a); h.x1 = Math.max(h.x1, a); h.z0 = Math.min(h.z0, c); h.z1 = Math.max(h.z1, c); } near.push(h); }
    if (world.street) for (const p of world.street.plans.values()) if (p) { if ((++k & 511) === 0) yield; for (const l of p.lamps) if (l.y != null && inside(l.x, l.z, R)) lamps.push(l); }
    if (world.liftLines && world.liftLines.lamps) for (const l of world.liftLines.lamps()) if (inside(l.x, l.z, R)) lamps.push({ ...l, dx: 0, dz: 0, k: GLOW.STATION });   // (under a lift station's hood)
    const fires = burn.filter((f) => inside(f.x, f.z, FIRE.LIGHT)); const hot = world.lava && inside(world.lava.x, world.lava.z, world.lava.r + LAVA.FAR) ? world.lava : null; if (!near.length && !lamps.length && !fires.length && !hot) { this.field = Object.assign(new LightField(1, cell, x0, z0), done); this.grid = null; return; }
    const G = new GroundGrid(GRID, C, x0, z0); let sum = 0, m = 0; for (let j = 0; j < GRID; j++) { for (let i = 0; i < GRID; i++) { const v = world.ground(x0 + i * C, z0 + j * C); if (v != null) { G.h[j * GRID + i] = v; sum += v; m++; } } yield; }
    const base = m ? Math.round(sum / m) : 0; for (let q = 0; q < G.h.length; q++) if (!(G.h[q] === G.h[q])) G.h[q] = base; yield;
    const F = new LightField(n, cell, x0, z0); yield;
    for (const l of lamps) { F.lamp(l, near); yield; }
    if (hot) { F.add(hot.x, hot.z, hot.r + LAVA.FAR, near, (px, pz) => lavaLight(hot, px, pz)); yield; }
    for (const q of fires) { F.add(q.x, q.z, FIRE.LIGHT, near, (px, pz) => { const r2 = (px - q.x) ** 2 + (pz - q.z) ** 2; return r2 < FIRE.LIGHT ** 2 ? fireLight(r2) : null; }); yield; }
    for (const { b } of near) {
      const at = `${b.base},${b.top}`; if (b.glowsAt !== at) { b.glows = windowsOf(b); b.glowsAt = at; yield; }
      for (const o of b.glows) { if (o.n >= LIT * lit || !inside(o.x, o.z, GLOW.WINDOW.REACH)) continue; if (F.window(o, near, G.at(Math.max(x0, Math.min(x0 + w, o.x + o.nx)), Math.max(z0, Math.min(z0 + w, o.z + o.nz))))) yield; }
    }
    const px = new Uint8Array(NMAX * NMAX * 2); yield* F.pack(px);
    const gh = new Uint16Array(GRID * GRID * 2); for (let j = 0; j < GRID; j++) { for (let i = 0; i < GRID; i++) gh[2 * (j * GRID + i)] = THREE.DataUtils.toHalfFloat(G.h[j * GRID + i] - base); if ((j & 31) === 31) yield; }
    TREE_TEX.occ.image.data.set(px, NMAX * NMAX * 2 * GLOW.LAYER); TREE_TEX.ground.image.data.set(gh, GRID * GRID * 2 * GLOW.LAYER);
    for (const t of [TREE_TEX.occ, TREE_TEX.ground]) { t.addLayerUpdate(GLOW.LAYER); t.needsUpdate = true; if (this.r) this.r.initTexture(t); }
    GLOW_R.set([x0, z0, 1 / w]); GLOW_G.set([x0 - C / 2, z0 - C / 2, 1 / (GRID * C), base]); this.field = Object.assign(F, done); this.grid = G;
  }
  // how much light there is at a point, as a share of that under a street lamp
  at(x, y, z, up = 1, to = null) { return this.field && this.grid ? glowAt(this.field, this.grid, x, y, z, up, to) : 0; }
  off() { this.job = null; this.field = null; this.grid = null; this.world = null; this.up = 0; GLOW_R[3] = 0; }
}
