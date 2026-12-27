// What stands by a lake, upside down in it: the trees and houses along the shore. A flat mirror shows what an eye as far under the water as
// yours is over it would see, whatever dot of the water you look at, so one look round from there does for all of them: for each direction ahead,
// how high the tallest thing stands, in three belts by how far off it is (a near tree covers part of a far one). A small picture (N x 3), made
// anew as you ride: no second drawing of the scene, no ray, three looks at most a dot of water, on every quality. Pure but for the texture and TreeMirror.
import * as THREE from '../vendor/three.module.min.js';
import { CROWN } from './treeshade.js';
import { habitOf } from './stature.js';
import { CONIFER } from './foliage.js';

export const MIRROR = {
  N: 768,                         // directions, over WIDE of the view
  WIDE: 150 * Math.PI / 180,      // rad: more than any screen shows
  TURN: 12 * Math.PI / 180,       // rad you may turn before the picture is laid round the new heading
  BELTS: [45, 110, 230],          // m: where each belt ends
  NEAR: 140,                      // m to the water at most
  MOVE: 18, AGAIN: 2500,          // m ridden, ms: when the trees are gathered anew
  STEP: 0.03,                     // m the eye moves before the picture is made again
  LAY: 13, LOW: 0.4,              // m between the spots at which the land's own height is taken; and lower than this over the water it is not worth it
  TOWN: 150,                      // m: houses are looked at as far as this
  LIT: 0.9, BUDGET: 0.5,          // how light sunlit ground is beside the horizon; ms a frame for the gathering
  MOST: 5000,                     // things looked at
  LEVEL: 0.8,                     // m: water this much higher or lower is another lake's
  SOFT: [0.012, 0.05],            // how soft an outline is (tangent), near and at the far end
  // colours, as shares of the light at the horizon: conifers, broadleaves, walls, the bank under them
  HUE: [[0.085, 0.125, 0.075], [0.17, 0.235, 0.09], [0.56, 0.53, 0.48], [0.2, 0.24, 0.1]],
};
const LAND = 3;   // a piece of the bank or the hill behind it, among the trees: `scale` high, LAY m to its neighbours
// a crown's outline from the side: [how far out (share of its widest), the highest it reaches there (m, at scale 1)], and its widest
const outline = (C) => { const R = Math.max(...C.disc.map((d) => d[1])), top = Math.max(...C.disc.map((d) => d[0])), T = []; for (let i = 0; i <= 8; i++) { const r = (i / 8) * R; let y = 0; for (let k = 0; k < C.disc.length; k++) { const [h, w] = C.disc[k]; if (w >= r) y = Math.max(y, h); const n = C.disc[k + 1]; if (n && (w - r) * (n[1] - r) < 0) y = Math.max(y, h + (n[0] - h) * (r - w) / (n[1] - w)); } T.push(i ? y : top); } return { R, top, T }; };
const SHAPES = CROWN.map(outline), MOUND = { R: 1, top: 1, T: [1, 1, 1, 1, 0.97, 0.9, 0.8, 0.66, 0.5] };
export const shapeOf = (kind) => (kind === LAND ? MOUND : SHAPES[kind === 0 && CONIFER.pine ? 2 : kind] || SHAPES[0]);
const beltOf = (d) => { const B = MIRROR.BELTS; for (let i = 0; i < B.length; i++) if (d < B[i]) return i; return -1; };

// things: [x, z, foot, scale, kind, tone] a tree (kind 0, 1), houses: [[ax, az, bx, bz, foot, top, tone], ...] a wall. eye: { x, y, z } and level: the water's.
// yaw: the way ahead (forward is (-sin, -cos)). out: N x 3 x [tangent of its top, of its foot, m to it, kind + tone], -9 where nothing stands
export function mirrorOf(trees, walls, eye, level, yaw, out, N = MIRROR.N) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = -fz, rz = fx, y0 = 2 * level - eye.y, half = MIRROR.WIDE / 2, per = N / MIRROR.WIDE, cut = Math.cos(half + 0.2);
  for (let i = 0; i < out.length; i += 4) { out[i] = out[i + 1] = -9; out[i + 2] = 0; out[i + 3] = 0; }
  const put = (b, i, top, foot, d, tone) => { const k = (b * N + i) * 4; if (top > out[k]) { out[k] = top; out[k + 1] = foot; out[k + 2] = d; out[k + 3] = tone; } };
  for (let q = 0; q < trees.length; q += 6) {
    const dx = trees[q] - eye.x, dz = trees[q + 1] - eye.z, d2 = dx * dx + dz * dz, a = dx * fx + dz * fz; if (a < 0 ? cut > 0 || a * a > d2 * cut * cut : cut > 0 && a * a < d2 * cut * cut) continue;
    const d = Math.sqrt(d2), b = beltOf(d); if (b < 0 || d < 1) continue; const kind = trees[q + 4], S = shapeOf(kind), s = trees[q + 3], r = kind === LAND ? trees[q + 5] : trees[q + 5] * S.R * s, foot = trees[q + 2] - y0;
    const at = (Math.atan2(dx * rx + dz * rz, a) + half) * per, w = Math.max(0.6, Math.atan2(r, d) * per), i0 = Math.max(0, Math.ceil(at - w)), i1 = Math.min(N - 1, Math.floor(at + w)), tone = kind + 0.2 + 0.6 * (((trees[q] * 7.3 + trees[q + 1] * 3.1) % 1 + 1) % 1);
    for (let i = i0; i <= i1; i++) { const e = Math.min(1, Math.abs(i - at) / w) * 8, j = Math.min(7, e | 0), h = S.T[j] + (S.T[j + 1] - S.T[j]) * (e - j); put(b, i, (foot + h * s) / d, foot / d, d, tone); }
  }
  for (const [ax, az, bx, bz, f, t, tone] of walls) {
    const side = (x, z) => [(x - eye.x) * rx + (z - eye.z) * rz, (x - eye.x) * fx + (z - eye.z) * fz], [sa, aa] = side(ax, az), [sb, ab] = side(bx, bz); if (aa < 0.5 || ab < 0.5) continue;
    let u0 = (Math.atan2(sa, aa) + half) * per, u1 = (Math.atan2(sb, ab) + half) * per; const i0 = Math.max(0, Math.ceil(Math.min(u0, u1))), i1 = Math.min(N - 1, Math.floor(Math.max(u0, u1)));
    for (let i = i0; i <= i1; i++) {   // (where the way out there crosses the wall)
      const g = i / per - half, c = Math.cos(g), s = Math.sin(g), den = s * (ab - aa) - c * (sb - sa); if (Math.abs(den) < 1e-6) continue; const d = (sa * (ab - aa) - aa * (sb - sa)) / den, b = d > 1 ? beltOf(d) : -1;
      if (b >= 0) put(b, i, (t - y0) / d, (f - y0) / d, d, 2.2 + 0.6 * tone);
    }
  }
  return out;
}
// JS twin of the shader's: what a ray from (x, z) on the water meets that goes to (dx, dy, dz): the belt's index, or -1. (Hard edges)
export function meets(out, eye, yaw, x, z, dx, dy, dz, N = MIRROR.N) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), l = Math.hypot(dx, dz) || 1e-4, u = (Math.atan2((dz * fx - dx * fz) / l, (dx * fx + dz * fz) / l) / MIRROR.WIDE + 0.5) * N, i = Math.round(u), w = Math.hypot(x - eye.x, z - eye.z); if (i < 0 || i >= N) return -1;
  for (let b = 0; b < 3; b++) { const k = (b * N + i) * 4; if (out[k] > dy / l && out[k + 2] > w) return b; } return -1;
}

const v3 = (c) => `vec3(${c.map((v) => v.toFixed(3)).join(', ')})`, HUE = MIRROR.HUE;
export const MIRROR_GLSL = `
uniform sampler2D mirT; uniform vec4 mirC, mirF; uniform vec3 mirG;   // mirC: the eye (x, z), the water's level, on; mirF: ahead (x, z), the highest there is in it
// what stands over there, for a ray from p to d: its colour (light: that at the horizon), and how much of it is there
vec4 standing(vec3 p, vec3 d, vec3 light, vec3 low) {
  if (mirC.w <= 0.0 || abs(p.y - mirC.z) > ${MIRROR.LEVEL.toFixed(2)}) return vec4(0.0);
  float l = max(length(d.xz), 1e-4), up = d.y / l; if (up > mirF.z) return vec4(0.0);
  float u = atan((d.z * mirF.x - d.x * mirF.y) / l, dot(d.xz, mirF.xy) / l) * ${(1 / MIRROR.WIDE).toFixed(6)} + 0.5, w = distance(p.xz, mirC.xy);
  if (u < 0.0 || u > 1.0) return vec4(0.0);
  vec4 sum = vec4(0.0); light = mix(light, vec3(dot(light, vec3(0.3, 0.59, 0.11))), 0.5);   // (land takes less of a red evening than the sky by the sun shows)
  for (int i = 0; i < 3; i++) {
    vec4 r = texture2D(mirT, vec2(u + ${(0.5 / MIRROR.N).toFixed(7)}, (float(i) + 0.5) / 3.0)); if (r.x < up - 0.06 || r.z < w) continue;
    float soft = mix(${MIRROR.SOFT.map((v) => v.toFixed(3)).join(', ')}, float(i) * 0.5), on = smoothstep(-soft, soft * 0.4, r.x - up) * (1.0 - sum.a), k = floor(r.w), t = (r.w - k - 0.2) / 0.6, h = clamp((up - r.y) / max(r.x - r.y, 0.01), 0.0, 1.0);
    vec3 c = k < 0.5 ? ${v3(HUE[0])} : k < 1.5 ? ${v3(HUE[1])} : k < 2.5 ? ${v3(HUE[2])} : mirG; c *= k > 2.5 ? 0.9 + 0.2 * t : k > 1.5 ? 0.7 + 0.5 * t : (0.65 + 0.7 * t) * (0.7 + 0.6 * h);
    c = mix(mirG, c, smoothstep(-0.03, 0.02, up - r.y));   // (the bank it stands on)
    sum += vec4(airOver(light * c, r.z, low), 1.0) * on; if (sum.a > 0.98) break;
  }
  return vec4(sum.rgb / max(sum.a, 1e-3), sum.a * mirC.w);
}`;
export const noMirror = () => ({ mirT: { value: null }, mirC: { value: new THREE.Vector4() }, mirF: { value: new THREE.Vector4(0, -1, 0, 0) }, mirG: { value: new THREE.Color(...MIRROR.HUE[3]) } });

// Keeps the picture in step with the eye. world: eachTree, treeCount(), buildings.list
export class TreeMirror {
  constructor() {
    const N = MIRROR.N; this.out = new Float32Array(N * 12); this.half = new Uint16Array(N * 12);
    const t = this.tex = new THREE.DataTexture(this.half, N, 3, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
    this.uniforms = noMirror(); this.uniforms.mirT.value = t; this.trees = []; this.walls = []; this.at = this.job = null; this.made = null; this.turn = 0;
  }
  // the lake by the eye, wide enough to see anything in: the nearest
  lake(polys, x, z, skip) { let best = null, d = MIRROR.NEAR; for (const p of polys) { if (!p.flat || p.level == null || p.cls === 'ocean' || skip(p)) continue; const b = p.box, m = Math.hypot(Math.max(0, b[0] - x, x - b[1]), Math.max(0, b[2] - z, z - b[3])); if (m < d) { d = m; best = p; } } return best; }
  // (generator) everything round (x, z) that may show in it: trees, houses, and the land itself, with the colour the photo has of it
  *gather(world, x, z, level) {
    const R = MIRROR.BELTS[2], T = [], W = [], S = MIRROR.LAY, n = Math.floor(R / S), i0 = Math.round(x / S), j0 = Math.round(z / S), strips = 24; let sum = [0, 0, 0], k = 0;
    for (let q = 0; q < strips; q++) { const a = z - R + 2 * R * q / strips; world.eachTree(x - R, x + R, a, a + 2 * R / strips - 1e-6, (tx, ty, tz, s, kind) => { if (T.length < MIRROR.MOST * 6 && (tx - x) ** 2 + (tz - z) ** 2 < R * R) T.push(tx, tz, ty, s, kind ? 1 : 0, habitOf(tx, tz).wide); }); yield; }
    if (world.terrain) for (let j = -n; j <= n; j++) {
      for (let i = -n; i <= n; i++) {
        const px = (i0 + i) * S, pz = (j0 + j) * S; if ((px - x) ** 2 + (pz - z) ** 2 > R * R || !world.terrain.has(px, pz)) continue; const h = world.terrain.ground(px, pz) - level; if (h <= MIRROR.LOW) continue; T.push(px, pz, level, h, LAND, S * 0.75);
        if ((i + j * 3) % 5 === 0 && world.coverAt) { const c = world.coverAt(px, pz) || world.tintAt(px, pz); if (c) { for (let q = 0; q < 3; q++) sum[q] += (c[q] / 255) ** 2.2; k++; } }
      } yield;
    }
    let seen = 0; if (world.buildings) for (const b of world.buildings.list) {
      if (++seen % 200 === 0) yield; if (b.roofY == null) continue; const r = b.outer[0], o = r[0]; if ((o[0] - x) ** 2 + (o[1] - z) ** 2 > MIRROR.TOWN ** 2) continue;
      const tone = ((o[0] * 1.7 + o[1] * 2.9) % 1 + 1) % 1, P = r.filter((p, i) => { const q = r[(i + r.length - 1) % r.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1; }); if (P.length > 2) for (let i = 0; i < P.length; i++) { const a = P[i], c = P[(i + 1) % P.length]; W.push([a[0], a[1], c[0], c[1], b.base, (b.top + b.roofY) / 2, tone]); }
    }
    this.trees = T; this.walls = W; if (k) this.uniforms.mirG.value.setRGB(...sum.map((v) => v / k * MIRROR.LIT));
  }
  // once a frame, with the camera as it is drawn. on: how much of it shows (none under ice)
  update(world, polys, eye, yaw, on = 1, skip = () => false, now = performance.now()) {
    const C = this.uniforms.mirC.value, L = on > 0 && polys.length ? this.lake(polys, eye.x, eye.z, skip) : null; if (!L || eye.y <= L.level + 0.1) { C.w = 0; return false; }
    const n = world.treeCount() + (world.buildings ? world.buildings.built || 0 : 0); let g = this.at; if (g && g.world !== world) { g = this.at = this.job = null; this.trees = []; this.walls = []; }
    if (!this.job && (!g || Math.hypot(eye.x - g.x, eye.z - g.z) > MIRROR.MOVE || (n !== g.n && now - g.t > MIRROR.AGAIN))) { this.at = { world, x: eye.x, z: eye.z, n, t: now }; this.job = this.gather(world, eye.x, eye.z, L.level); }
    if (this.job) { const t0 = performance.now(); do if (this.job.next().done) { this.job = null; this.made = null; } while (this.job && performance.now() - t0 < MIRROR.BUDGET); }
    const m = this.made, off = m ? Math.abs(Math.atan2(Math.sin(yaw - m.yaw), Math.cos(yaw - m.yaw))) : 9; C.w = on;
    if (m && m.L === L && off < MIRROR.TURN && (Math.hypot(eye.x - m.x, eye.y - m.y, eye.z - m.z) < MIRROR.STEP || ++this.turn % 2)) return false;
    mirrorOf(this.trees, this.walls, eye, L.level, yaw, this.out); const { out, half } = this, f = THREE.DataUtils.toHalfFloat; let most = -9; for (let i = 0; i < out.length; i++) { half[i] = f(out[i]); if (i % 4 === 0 && out[i] > most) most = out[i]; } this.tex.needsUpdate = true;
    this.made = { x: eye.x, y: eye.y, z: eye.z, yaw, L }; C.set(eye.x, eye.z, L.level, on); this.uniforms.mirF.value.set(-Math.sin(yaw), -Math.cos(yaw), most + 0.05, 0); return true;
  }
  dispose() { this.tex.dispose(); }
}
