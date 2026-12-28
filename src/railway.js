// Railways, where the map has them: the ballast on its bank, sleepers and rails, bridges and the mouths of tunnels, masts and wires where
// the trains are electric, crosses and red lights where a road goes over, and the trains themselves (src/trains.js). A line is laid as
// engineers do it: no steeper than a train can climb, so it rides over the humps and hollows of the ground instead of following them.
// The line, its height and the timetable are pure (tested); Railway draws what is near you as one mesh, the wires and the cars of a train.
import * as THREE from '../vendor/three.module.min.js';
import { partOf } from './matter.js';
import { pxToLat, pxToLon } from './geo.js';
import { RoadIndex, bendRoad, joinRoads, tarTexture } from './roads.js';
import { clipLine } from './water.js';
import { Shape } from './lifts.js';
import { Wires } from './poles.js';
import { wettenAs } from './rain.js';
import { windowLight } from './scene.js';
import { ofSoil } from './soil.js';
import { photoAlbedo, srgbToLinear } from './phototrue.js';
import { SNOW } from './winter.js';
import { sent } from './sent.js';
import { CARS, TRAINS, carShape, glowOf, railLand, trainAt } from './trains.js';

export const RAIL = {
  GAUGE: { rail: 1.435, narrow_gauge: 1 }, TIE: 0.62, TIES: { rail: 1.3, narrow_gauge: 0.85 },   // m: between the rails, from sleeper to sleeper, half a sleeper
  BED: { rail: 1.8, narrow_gauge: 1.25 }, RISE: 0.32, SLOPE: 1.5, BANK: 9, TOP: 0.15,   // m: half the ballast's top, over the ground, how flat its sides are, no wider than, a rail over the ballast
  STEP: 4, GRADE: 0.045, REACH: 14, SOFT: 6,        // m between points; the steepest a line climbs; points either way that count for its height, and that it is smoothed over
  OVER: 0.04, RAMP: 3,                              // m over the ground where a road or a trail crosses; points the bed takes to come down to that
  LEAST: 60,                                        // m: a shorter bit is none
  R: { low: 520, medium: 800, high: 1150 }, RAILS: { low: 60, medium: 95, high: 150 }, SEE: { low: 900, medium: 1300, high: 1700 }, NEAR: { low: 70, medium: 130, high: 200 },   // m: track, real rails, trains, their cars in full
  MOVE: 30, MAST: 52, ASIDE: 2.75, WIRE: 5.5, HOLD: 6.95, WIRES: { low: 150, medium: 260, high: 380 }, MASTS: { low: 260, medium: 420, high: 650 },
  TUFTS: { low: 48, medium: 64, high: 85 }, TUFT: 4, SEAM: 0.55,   // m from you that grass stands on a bank, tufts on a square metre close by, how far the meadow's own reaches up its foot
  CROSS: 9, WARN: 13,                               // m to either side that a crossing's signs are looked for a place in; s before a train the lights go on
};
const KINDS = new Set(['rail', 'narrow_gauge', 'light_rail', 'preserved']), ELECTRIC = new Set(['swiss', 'austria', 'france', 'italy']);
export const hasRail = (layers) => !!layers.transportation && layers.transportation.features.some((f) => f.type === 2 && f.tags.class === 'rail' && KINDS.has(f.tags.subclass));

// ---------- the line ----------
// One decoded tile -> [{ kind, main, on: 0 the ground, 1 a bridge, 2 a tunnel, pts: [[x, z]] }]
export function railsFromTile(layers, z, tx, ty, frame) {
  const L = layers.transportation, out = []; if (!L) return out; const E = L.extent, loc = (p) => { const l = frame.toLocal(pxToLat((ty + p[1] / E) * 256, z), pxToLon((tx + p[0] / E) * 256, z)); return [l.x, l.z]; };
  for (const f of L.features) {
    const t = f.tags; if (f.type !== 2 || t.class !== 'rail' || !KINDS.has(t.subclass)) continue;
    for (const g of f.geom) for (const run of clipLine(g, E)) out.push({ kind: t.subclass === 'narrow_gauge' ? 'narrow_gauge' : 'rail', main: !t.service, on: t.brunnel === 'bridge' ? 1 : t.brunnel === 'tunnel' ? 2 : 0, pts: run.map(loc) });
  } return out;
}
const toSeg = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t); };
// -> the lines, joined over the tiles' edges, their bridges and tunnels, a point every STEP m, the same whichever way round and in whatever order the
// map has them: [{ kind, main, key, n, len, step, x, z, dx, dz, on, x0, x1, z0, z1 }]
export function railLines(pieces) {
  const spans = pieces.filter((p) => p.on), out = [];
  for (const j of joinRoads(pieces.map((p) => ({ cls: p.kind, w: 3, paved: true, bridge: false, lined: p.main, pts: p.pts })))) {
    let P = bendRoad(j.pts); if (P.length < 2) continue; const a = P[0], b = P[P.length - 1]; if ((Math.round(a[0]) - Math.round(b[0]) || Math.round(a[1]) - Math.round(b[1])) > 0) P = P.reverse();
    const S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const len = S[S.length - 1]; if (len < RAIL.LEAST) continue;
    const n = Math.max(2, Math.round(len / RAIL.STEP) + 1), step = len / (n - 1), x = new Float32Array(n), z = new Float32Array(n), dx = new Float32Array(n), dz = new Float32Array(n), on = new Uint8Array(n), box = [Infinity, -Infinity, Infinity, -Infinity];
    for (let k = 0, i = 1; k < n; k++) { const s = k * step; while (i < P.length - 1 && S[i] < s) i++; const t = (s - S[i - 1]) / (S[i] - S[i - 1] || 1); x[k] = P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t; z[k] = P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t; box[0] = Math.min(box[0], x[k]); box[1] = Math.max(box[1], x[k]); box[2] = Math.min(box[2], z[k]); box[3] = Math.max(box[3], z[k]); }
    for (let k = 0; k < n; k++) { const u = Math.max(0, k - 1), v = Math.min(n - 1, k + 1), L = Math.hypot(x[v] - x[u], z[v] - z[u]) || 1; dx[k] = (x[v] - x[u]) / L; dz[k] = (z[v] - z[u]) / L; }
    for (const p of spans) for (let i = 1; i < p.pts.length; i++) { const A = p.pts[i - 1], B = p.pts[i]; if (Math.max(A[0], B[0]) < box[0] - 2 || Math.min(A[0], B[0]) > box[1] + 2 || Math.max(A[1], B[1]) < box[2] - 2 || Math.min(A[1], B[1]) > box[3] + 2) continue; for (let k = 0; k < n; k++) if (Math.abs(x[k] - (A[0] + B[0]) / 2) < Math.abs(A[0] - B[0]) / 2 + 2 && toSeg([x[k], z[k]], A, B) < 1.2) on[k] = Math.max(on[k], p.on); }
    const q = (v) => Math.round(v / 3); out.push({ kind: j.cls, main: j.lined, key: (q(x[0]) * 73856093 ^ q(z[0]) * 19349663 ^ q(x[n - 1]) * 83492791 ^ q(z[n - 1]) * 2971215073) | 0, n, len, step, x, z, dx, dz, on, x0: box[0], x1: box[1], z0: box[2], z1: box[3] });
  }
  return out.sort((a, b) => a.key - b.key);
}
// How high the line lies at point i, from the ground g(k) under it (the highest across it; null: not in): never under it, no steeper than GRADE,
// smooth. null while some of what counts is not in
export function levelAt(n, i, g) {
  const { REACH, SOFT, GRADE, STEP } = RAIL; let sum = 0, W = 0;
  for (let a = Math.max(0, i - SOFT); a <= Math.min(n - 1, i + SOFT); a++) { let y = -Infinity; for (let b = Math.max(0, a - REACH); b <= Math.min(n - 1, a + REACH); b++) { const h = g(b); if (h == null || h !== h) return null; y = Math.max(y, h - GRADE * STEP * Math.abs(a - b)); } const w = SOFT + 1 - Math.abs(a - i); sum += y * w; W += w; }
  return Math.max(sum / W, g(i) + 0.1 - RAIL.RISE);   // a short bump of the ground stays under the ballast
}
// { x, y, z } on a line s m from its beginning, y from Y (NaN: not known)
export function onLine(l, s, o = {}) { const u = Math.max(0, Math.min(l.n - 1, s / l.step)), i = Math.min(l.n - 2, Math.floor(u)), t = u - i; o.x = l.x[i] + (l.x[i + 1] - l.x[i]) * t; o.z = l.z[i] + (l.z[i + 1] - l.z[i]) * t; o.y = l.Y[i] + (l.Y[i + 1] - l.Y[i]) * t; o.on = l.on[t < 0.5 ? i : i + 1]; return o; }

// ---------- the bed ----------
// g: { pos, rd, idx }; rd: [m to the right of the middle, m along, half a sleeper (0: a rail, less than 0: wood), 0 on top .. 1 at the foot of the bank]
// foot: where its bank ends on the left and on the right, [m from the middle, how high]
export function bedRow(g, l, i, top, foot, wood) {
  const B = RAIL.BED[l.kind], rx = -l.dz[i], rz = l.dx[i], s = (i * l.step) % (RAIL.TIE * 4000), t = RAIL.TIES[l.kind] * (wood ? -1 : 1), away = (f) => Math.max(B + 0.02, f[0]);
  for (const [lat, y, e] of [[-away(foot[0]), foot[0][1] - 0.12, 1], [-B, top, 0], [B, top, 0], [away(foot[1]), foot[1][1] - 0.12, 1]]) { g.pos.push(l.x[i] + rx * lat, y, l.z[i] + rz * lat); g.rd.push(lat, s, t, e); }
}
export const stitch = (g, a, b, n) => { for (let k = 0; k < n - 1; k++) g.idx.push(a + k, a + k + 1, b + k, a + k + 1, b + k + 1, b + k); };
// the rails: a head and its two sides each
export function railRow(g, l, i, top) {
  const G = RAIL.GAUGE[l.kind] / 2 + 0.036, rx = -l.dz[i], rz = l.dx[i], s = (i * l.step) % (RAIL.TIE * 4000);
  for (const e of [-1, 1]) for (const [lat, y] of [[-0.036, -0.02], [-0.036, RAIL.TOP], [0.036, RAIL.TOP], [0.036, -0.02]]) { const q = e * G + lat; g.pos.push(l.x[i] + rx * q, top + y, l.z[i] + rz * q); g.rd.push(lat, s, 0, y > 0 ? 0 : 1); }
}
export function bedMaterial() {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tarMap = { value: tarTexture() }; sh.uniforms.soilK = m.soilU;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 wetP; attribute vec4 rd; attribute vec3 land; varying vec4 vRd; varying vec3 vLand;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvRd = rd; vLand = land; if (rd.w > 1.5) transformed.y -= 3.0 * wetP.w * step(${SNOW.GRASS.KEEP}, rd.z);`)   // (most of it lies under the snow)
   ;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vRd; varying vec3 vLand; uniform sampler2D tarMap; uniform vec3 soilK;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (vRd.w > 1.5) normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);').replace('#include <color_fragment>', `#include <color_fragment>
      float clear = 0.0; vec3 bare;   // what lies clear of the snow: the rails, swept by every train, and some of the sleepers
      {
        float lat = vRd.x, s = vRd.y, half_ = abs(vRd.z), fw = max(fwidth(lat), 1e-3), fs = max(fwidth(s), 1e-3);
        vec3 sward = mix(vLand, dot(vLand, vec3(0.33)) * vec3(0.92, 1.18, 0.42), 0.7);   // (the photo of a railway is grey: what grows beside it is not)
        if (vRd.w > 1.5) { clear = 1.0; diffuseColor.rgb = mix(sward * 0.45, mix(sward * 1.25, dot(vLand, vec3(0.33)) * vec3(1.75, 1.45, 0.75), max(vRd.x, wetP.w)), vRd.y); }   // a blade: dark at its foot, its tip in the light, some dry
        else if (half_ < 0.01) { clear = 1.0; matWorn = 1.0 - smoothstep(0.0, 0.25, vRd.w); diffuseColor.rgb = mix(vec3(0.42, 0.43, 0.44), vec3(0.17, 0.105, 0.07), smoothstep(0.0, 0.25, vRd.w)); }   // the head is worn bright, its sides rust
        else {
          vec4 a = texture2D(tarMap, vRd.xy * 0.9), b = texture2D(tarMap, vRd.xy * vec2(0.23, 0.06) + 0.4); float chip = a.r - 0.5, near = 1.0 - smoothstep(0.02, 0.2, fs);
          vec3 stone = mix(vec3(0.27, 0.255, 0.235), vec3(0.2, 0.155, 0.125), smoothstep(0.35, 0.75, b.b) * 0.7) * (1.0 + chip * 1.9 * near);   // grey stones, brown with the dust of the brakes
          float t = abs(fract(s * ${(1 / RAIL.TIE).toFixed(5)}) - 0.5) * ${RAIL.TIE.toFixed(3)}, tie = mix(0.21, 1.0 - smoothstep(0.125 - fs * 0.5, 0.125 + fs * 0.5, t), 1.0 - smoothstep(0.25, 0.6, fs)) * (1.0 - smoothstep(half_ - fw, half_ + 0.02, abs(lat))) * (0.88 + 0.6 * chip * near);
          vec3 wood = vRd.z < 0.0 ? vec3(0.115, 0.085, 0.066) : vec3(0.36, 0.35, 0.325); stone *= 1.0 - 0.4 * near * smoothstep(0.2, 0.13, t) * (1.0 - tie) * step(abs(lat), half_);   // (it lies in its own shade)
          vec3 c = mix(stone, wood * (1.0 + chip * 0.7), clamp(tie, 0.0, 1.0));
          float g = half_ > 1.0 ? 0.7535 : 0.536, r = abs(abs(lat) - g), rail = (1.0 - smoothstep(max(0.036, fw * 0.5) - fw * 0.5, max(0.036, fw * 0.5) + fw * 0.5, r)) * min(1.0, 0.072 / fw); c = mix(c, vec3(0.3, 0.29, 0.28), rail); matWorn = rail;
          float foot = smoothstep(0.12, 0.6, vRd.w + (b.b - 0.5) * 0.7 + chip * 0.25); vec4 e = texture2D(tarMap, vRd.xy * 0.041 + 0.7); float blades = texture2D(tarMap, vRd.xy * vec2(1.1, 2.7)).r - 0.5;
          vec3 bank = mix(vec3(0.088, 0.118, 0.036), vec3(0.19, 0.18, 0.08), smoothstep(0.35, 0.68, e.b + chip * 0.15)); bank = mix(bank, sward * (0.55 + 0.6 * e.b), 0.55 + 0.4 * smoothstep(0.45, 0.95, vRd.w)); bank = mix(bank, ${ofSoil(0.16, 0.7)}, smoothstep(0.62, 0.8, b.b + chip * 0.3) * 0.6) * (0.9 + 0.25 * (e.r - 0.5) + blades * 0.9 * near + chip * 0.3); diffuseColor.rgb = mix(c, bank, foot);
          clear = max(rail, (1.0 - smoothstep(half_ + 0.1, half_ + 0.35, abs(lat) + chip * 0.3 * near)) * mix(0.35, smoothstep(0.38, 0.5, b.b + chip * 0.35 + (tie - 0.5) * 0.12), near));   // what grows on a bank: grass, dry in places, bare in a few
        }
        bare = diffuseColor.rgb;
      }`).replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n  diffuseColor.rgb = mix(diffuseColor.rgb, bare, clear);');
  };
  m.customProgramCacheKey = () => 'dl-rail-5'; return wettenAs(m, 'asphalt', 0.98, 'soil', partOf('steel', 'matWorn'));
}

// the grass on a bank, between point i and the next, on the side s; foot, foot2: where it ends there; top, top2: how high the bed lies. n tufts to a square metre
const dice = (k, i, q) => { let h = Math.imul(k ^ Math.imul(i + 1, 73856093) ^ Math.imul(q + 1, 19349663), 0x5bd1e995); h ^= h >>> 15; h = Math.imul(h, 0x27d4eb2d); return ((h ^ h >>> 13) >>> 0) / 4294967296; };
export function tufts(g, l, i, s, foot, foot2, top, top2, n) {
  const B = RAIL.BED[l.kind] + 0.35, wide = (foot[0] + foot2[0]) / 2 - B; if (wide < 0.3) return 0; const all = Math.min(130, Math.round(wide * l.step * RAIL.TUFT)), key = l.key * 2 + (s > 0 ? 1 : 0); let put = 0;
  for (let q = 0; q < all; q++) {
    if (dice(key, i, q * 8) > n) continue; put++; const u = dice(key, i, q * 8 + 1), v = Math.sqrt(dice(key, i, q * 8 + 2)), f = foot[0] + (foot2[0] - foot[0]) * u, e = foot[1] + (foot2[1] - foot[1]) * u - 0.12, b = B - 0.35, m = B + (f - B) * v, y = top + (top2 - top) * u + (e - top - (top2 - top) * u) * (m - b) / Math.max(0.05, f - b);
    const rx = -l.dz[i] * s, rz = l.dx[i] * s, x = l.x[i] + (l.x[i + 1] - l.x[i]) * u + rx * m, z = l.z[i] + (l.z[i + 1] - l.z[i]) * u + rz * m, tall = (0.2 + 0.3 * dice(key, i, q * 8 + 3)) * (0.5 + 0.5 * v), dry = dice(key, i, q * 8 + 4) ** 2 * 0.8, a0 = dice(key, i, q * 8 + 5) * 6.283, few = dice(key, i, q * 8 + 6);
    for (let k = 0; k < 7; k++) { const a = a0 + k * 2.4, cx = Math.cos(a), cz = Math.sin(a), r = 0.02 + 0.02 * k, h = tall * (1 - 0.09 * k), w = 0.011 + 0.006 * tall, o = g.pos.length / 3; g.pos.push(x + cx * r - cz * w, y - 0.04, z + cz * r + cx * w, x + cx * r + cz * w, y - 0.04, z + cz * r - cx * w, x + cx * (r + h * 0.6), y + h, z + cz * (r + h * 0.6)); g.rd.push(dry, 0, few, 2, dry, 0, few, 2, dry, 1, few, 2); g.idx.push(o, o + 1, o + 2); }
  }
  return put;
}

// ---------- what stands along it ----------
const CON = '#8f8c84', IRON = '#454a48', RUSTY = '#5a4236', STONE = '#7f7a70', STONE2 = '#6f6a61', WHITE = '#e9e9e4', RED = '#b3241c', BLACK = '#17181a', GALV = '#8a9296';
// a mast and the arm that holds the wires, over the middle of the track, which lies ASIDE to its -x
export function mastShape(S) {
  const A = RAIL.ASIDE; S.box(0, -0.35, 0, 0.32, 0.5, 0.32, CON).box(0, 3.7, 0, 0.09, 3.75, 0.13, GALV); S.tube([0, 6.95, 0], [-A, RAIL.HOLD, 0], 0.035, 0.035, 5, GALV).tube([0, 5.75, 0], [-A * 0.75, RAIL.HOLD, 0], 0.03, 0.03, 5, GALV).tube([-0.3, 5.95, 0], [-A - 0.25, 5.75, 0], 0.025, 0.025, 5, GALV).tube([-A - 0.25, 5.75, 0], [-A, RAIL.WIRE + 0.02, 0], 0.015, 0.015, 4, GALV);
  for (const y of [6.95, 5.8]) S.tube([-0.12, y, 0], [-0.36, y, 0], 0.07, 0.06, 6, '#5b3a2a'); return S;
}
// a level crossing's sign, its lamps beside each other: over: a cross in white with red ends, America's with a round of red
export function signShape(S, west) {
  S.tube([0, -0.3, 0], [0, 3.1, 0], 0.05, 0.05, 7, GALV); for (const s of [-1, 1]) { const c = Math.cos(0.75), t = Math.sin(0.75) * s, n = west ? 1 : 3; for (let i = 0; i < n; i++) { const a = -0.62 + 1.24 * i / n, b = a + 1.24 / n, p = (u, v) => [u * c - v * t, 2.85 + u * t + v * c, 0.08 + (s > 0 ? 0.004 : 0)]; S.quad(p(a, -0.09), p(b, -0.09), p(b, 0.09), p(a, 0.09), n > 1 && i !== 1 ? RED : WHITE); } }
  S.box(0, 2.12, 0.05, 0.42, 0.04, 0.03, BLACK); for (const s of [-1, 1]) S.tube([s * 0.33, 2.12, 0.02], [s * 0.33, 2.12, 0.1], 0.2, 0.2, 12, BLACK, true); S.box(0, 0.45, -0.25, 0.22, 0.6, 0.18, GALV); return S;
}
// a deck of plate girders on piers from point a to point b of a line, all the way over what lies under it
export function bridgeShape(S, l, a, b, ground, stone) {
  const B = RAIL.BED[l.kind] + 0.35, c = stone ? STONE : RUSTY, d = stone ? STONE2 : IRON; let last = -99;
  for (let i = a; i < b; i++) {
    const j = i + 1, X = (l.x[i] + l.x[j]) / 2, Z = (l.z[i] + l.z[j]) / 2, y = (l.Y[i] + l.Y[j]) / 2 + RAIL.RISE, L = Math.hypot(l.x[j] - l.x[i], l.z[j] - l.z[i]), dx = (l.x[j] - l.x[i]) / (L || 1), dz = (l.z[j] - l.z[i]) / (L || 1); S.at(X, y, Z, dx, dz); S.box(0, -0.28, 0, B, 0.24, L / 2 + 0.03, d); for (const s of [-1, 1]) { S.box(s * B, stone ? -0.35 : -0.55, 0, stone ? 0.22 : 0.08, stone ? 0.8 : 1.05, L / 2 + 0.03, c); if (!stone) S.box(s * (B + 0.1), -0.55, 0, 0.05, 1, 0.06, c); }
    if ((i - a) * l.step - last >= 16 && i > a + 1 && i < b - 2) { const g = ground(X, Z); if (g != null && y - g > 3) { last = (i - a) * l.step; const h = (y - 1.1 - g + 1) / 2; S.box(0, -1.1 - h, 0, B * 0.75, h, 0.75, stone ? STONE : CON, 0).box(0, -1.2, 0, B * 0.95, 0.25, 0.95, stone ? STONE2 : CON); } }
  }
  for (const i of [a, b]) { const s = i === a ? 1 : -1; S.at(l.x[i], l.Y[i] + RAIL.RISE, l.z[i], l.dx[i] * s, l.dz[i] * s); S.box(0, -2.1, -0.5, B + 0.35, 1.85, 0.8, stone ? STONE : CON); } S.m = null; return S;
}
// where a line goes into the mountain: a wall round an arch, black behind; +z looks out of it
export function portalShape(S) {
  const W = 2.75, R = 2.6, K = 9, arc = []; for (let k = 0; k <= K; k++) { const a = Math.PI * k / K; arc.push([-Math.cos(a) * W, 3.3 + Math.sin(a) * R]); } const T = 7.2, O = 4.9, M = [[-O - 0.2, T - 0.2, -0.35], [O + 0.2, T - 0.2, -0.35], [O + 8, -1.5, -0.35], [O + 5, -1.5, -26], [-O - 5, -1.5, -26], [-O - 8, -1.5, -0.35], [-2, T - 0.6, -9], [2, T - 0.6, -9]], hill = (c, ...k) => { for (let q = 1; q < k.length - 1; q++) for (const p of [k[0], k[q], k[q + 1]]) S.v(M[p], c); };
  hill('#56613a', 0, 1, 7, 6); hill('#4e5934', 1, 2, 3, 7); hill('#525d37', 0, 6, 4, 5); hill('#59643d', 6, 7, 3, 4); hill('#5d5a3c', 0, 5, 2, 1);   // the mountain over it, where the map's own is too smooth to have one
  S.quad([-W, -0.6, -0.3], [W, -0.6, -0.3], [W, 3.3, -0.3], [-W, 3.3, -0.3], BLACK); for (let k = 1; k <= K; k++) { const [a, b] = [arc[k - 1], arc[k]]; for (const p of [[0, 3.3, -0.3], [b[0], b[1], -0.3], [a[0], a[1], -0.3]]) S.v(p, BLACK); S.quad([a[0], a[1], 0], [b[0], b[1], 0], [b[0], T, 0], [a[0], T, 0], k % 2 ? STONE : STONE2); S.quad([a[0], a[1], 0], [a[0], a[1], -0.6], [b[0], b[1], -0.6], [b[0], b[1], 0], STONE2); S.quad([a[0] * 1.14, 3.3 + (a[1] - 3.3) * 1.14, 0.08], [a[0], a[1], 0.08], [b[0], b[1], 0.08], [b[0] * 1.14, 3.3 + (b[1] - 3.3) * 1.14, 0.08], k % 2 ? '#8f8a80' : '#99948a'); }
  for (const s of [-1, 1]) { const a = s > 0 ? W : -O, b = s > 0 ? O : -W; S.quad([a, -1.5, 0], [b, -1.5, 0], [b, T, 0], [a, T, 0], STONE); S.quad([s * W, -0.6, 0], [s * W, 3.3, 0], [s * W, 3.3, -0.6], [s * W, -0.6, -0.6], STONE2); } S.box(0, T + 0.1, 0.05, O + 0.2, 0.25, 0.35, '#8f8a80'); return S;
}
const vertexMaterial = () => wettenAs(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'roof');
// the paint of a car, its windows lit after dark, its lamps always
function carMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => { sh.uniforms.uLit = windowLight; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float tinted; attribute float glow; varying float vGlow;').replace('#include <color_vertex>', 'vColor = vec4(mix(color, instanceColor.rgb, tinted), 1.0); vGlow = glow;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow; uniform float uLit;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow > 1.5 ? vColor.rgb * (0.9 + 1.6 * uLit) : vec3(1.0, 0.72, 0.42) * 0.55 * uLit * step(0.5, vGlow);'); };
  m.customProgramCacheKey = () => 'dl-traincar-1'; return wettenAs(m, 'roof');
}
const A = {}, B = {};
export class Railway {
  // o: { land, ground(x, z) -> m or null: as you ride on it, far(x, z) -> m or null: as it is drawn beyond, road(x, z) -> is there a road, trail(x, z) -> is there a trail, left: they drive on the left, soil: the uniform of src/soil.js }
  constructor(root, o) { this.root = root; this.o = o; this.lines = []; this.q = 'low'; this.sets = new Map(); this.cars = []; this.here = null; this.work = null; this.wait = 0; this.meshes = []; this.crossings = []; this.trains = []; this.wires = null; }
  setQuality(name) { const q = RAIL.R[name] ? name : 'low'; if (q !== this.q) { this.q = q; this.here = null; } }
  set(pieces) {
    if (pieces) { this.lines = railLines(pieces); for (const l of this.lines) { l.G = new Float32Array(l.n).fill(NaN); l.has = new Uint8Array(l.n); l.Y = new Float32Array(l.n).fill(NaN); l.C = new Uint8Array(l.n); l.done = new Uint8Array(l.n); } this.index = new RoadIndex(this.lines.flatMap((l, id) => { const out = []; let cur = null; for (let i = 0; i < l.n; i++) { if (l.on[i] === 2) { cur = null; continue; } if (!cur) out.push(cur = { id, w: RAIL.BED[l.kind] * 2 + 1.4, s0: 0, pts: [] }); cur.pts.push([l.x[i], l.z[i]]); } return out.filter((r) => r.pts.length > 1); })); this.land = railLand(this.o.land); this.electric = ELECTRIC.has(this.o.land); }
    else for (const l of this.lines) { l.done.fill(0); }   // (the trails changed: other crossings)
    this.here = null; this.work = null;
  }
  // nothing grows there: on the ballast and its bank
  on(x, z, room = 0) {
    if (!this.index) return false; const r = this.index.at(x, z, room); if (r) return true; const w = this.index.near(x, z, RAIL.BANK + room); if (!w.length) return false;
    for (const id of new Set(w.map((r) => r.id))) { const l = this.lines[id]; let i = 0, b = Infinity; for (let k = 0; k < l.n; k += 6) { const d = Math.abs(l.x[k] - x) + Math.abs(l.z[k] - z); if (d < b) { b = d; i = k; } } for (let k = Math.max(0, i - 6), a = Math.min(l.n - 1, i + 6), e = Infinity; k <= a; k++) { const d = Math.hypot(l.x[k] - x, l.z[k] - z); if (d < e) { e = d; b = d; i = k; } } if (l.on[i]) continue; const y = this.level(l, i); if (y == null) continue; const side = (x - l.x[i]) * -l.dz[i] + (z - l.z[i]) * l.dx[i] > 0 ? 1 : -1; if (b < this.foot(l, i, side, y + RAIL.RISE)[0] - RAIL.SEAM + room) return true; } return false;
  }
  level(l, i) { if (l.done[i] === 2) return l.Y[i]; const y = levelAt(l.n, i, (k) => this.under(l, k)); return y; }
  // where the bank meets the ground on that side (s: -1 left, 1 right) under a bed that lies at top: [m from the middle, how high]
  foot(l, i, s, top) {
    const b = RAIL.BED[l.kind], rx = -l.dz[i] * s, rz = l.dx[i] * s; let was = top, last = top; for (let m = 0.4; m <= RAIL.BANK; m += 0.7) { const h = this.o.ground(l.x[i] + rx * (b + m), l.z[i] + rz * (b + m)) ?? this.o.far(l.x[i] + rx * (b + m), l.z[i] + rz * (b + m)), y = top - m / RAIL.SLOPE; if (h == null) break; last = h; if (h >= y) return [b + m, Math.max(h, was - 0.6)]; was = y; }
    return [b + RAIL.BANK, last];
  }
  // the land's own colour there, as light; what a bank is where nobody knows it
  tint(x, z) { const c = this.o.tint && this.o.tint(x, z); if (!c && this.o.tint) this.pale = true; return c ? photoAlbedo(c.map((v) => srgbToLinear(v / 255))) : [0.2, 0.23, 0.1]; }
  // ---- how high it lies ----
  // the ground under point i, the highest across it; over a bridge straight from one end to the other
  under(l, i) {
    if (l.has[i] === 2) return l.G[i]; if (l.has[i] === 1 && this.turn === l.seen) return l.G[i];
    if (l.on[i]) { let a = i, b = i; while (a > 0 && l.on[a]) a--; while (b < l.n - 1 && l.on[b]) b++; const p = l.on[a] ? null : this.under(l, a), q = l.on[b] ? null : this.under(l, b); if (p == null && q == null) return null; const y = p == null ? q : q == null ? p : p + (q - p) * (i - a) / (b - a); l.G[i] = y; l.has[i] = Math.min(l.on[a] ? 2 : l.has[a], l.on[b] ? 2 : l.has[b]); return y; }
    const rx = -l.dz[i] * 1.5, rz = l.dx[i] * 1.5; let y = -Infinity, near = true; for (const k of [0, -1, 1]) { const X = l.x[i] + rx * k, Z = l.z[i] + rz * k; let h = this.o.ground(X, Z); if (h == null) { near = false; h = this.o.far(X, Z); if (h == null) return null; } y = Math.max(y, h); }
    l.G[i] = y; l.has[i] = near ? 2 : 1; return y;
  }
  // ---- what is drawn ----
  update(x, z) { if (!this.lines.length || this.work || this.here && Math.hypot(x - this.here[0], z - this.here[1]) < RAIL.MOVE && !(this.wait && performance.now() > this.wait)) return; this.here = [x, z]; this.wait = 0; this.work = this.make(x, z); }
  tick(ms = 0.6) { if (!this.work) return; this.until = performance.now() + ms; if (this.work.next().done) this.work = null; }
  *make(x, z) {
    const R = RAIL.R[this.q], see = RAIL.SEE[this.q], railsTo = RAIL.RAILS[this.q], g = { pos: [], rd: [], idx: [], land: [] }, green = RAIL.TUFTS[this.q], S = new Shape(), wires = [], crossings = [], late = () => performance.now() > this.until; let all = true; this.turn = (this.turn || 0) + 1; this.pale = false;   // (pale: the photo of some of it is not in yet)
   
    for (const l of this.lines) {
      if (x < l.x0 - see || x > l.x1 + see || z < l.z0 - see || z > l.z1 + see) continue; l.seen = this.turn; const d = (i) => Math.hypot(l.x[i] - x, l.z[i] - z);
      for (let i = 0; i < l.n; i++) if (l.done[i] < 2 && d(i) < see) {   // its height, for good once the ground you ride on is there
        const y = levelAt(l.n, i, (k) => this.under(l, k)); if (y == null) { all = false; continue; } let sure = true; for (let k = Math.max(0, i - RAIL.REACH - RAIL.SOFT); k <= Math.min(l.n - 1, i + RAIL.REACH + RAIL.SOFT); k++) if (l.has[k] < 2) sure = false;
        l.Y[i] = y; l.done[i] = sure ? 2 : 1; if (!sure && d(i) < R) all = false; const cross = l.on[i] ? 0 : this.o.road(l.x[i], l.z[i]) ? 1 : this.o.trail(l.x[i], l.z[i]) ? 2 : 0; l.C[i] = cross && y - l.G[i] < 0.8 ? cross : 0; if (late()) { yield; }
      }
      const top = (i) => { let c = 0; for (let k = Math.max(0, i - RAIL.RAMP - 1); k <= Math.min(l.n - 1, i + RAIL.RAMP + 1); k++) if (l.C[k]) c = Math.max(c, Math.min(1, 1.25 - Math.abs(k - i) / (RAIL.RAMP + 1))); return l.Y[i] + RAIL.RISE + (c ? (l.G[i] + RAIL.OVER - l.Y[i] - RAIL.RISE) * Math.min(1, c) : 0); };
      l.top ||= new Float32Array(l.n).fill(NaN); let prev = -1, was = -1, was2 = false, ft = null, it = -9; const wood = this.land === 'far west' || l.kind === 'narrow_gauge' || !l.main;
      for (let i = 0; i < l.n; i++) {
        if (l.Y[i] !== l.Y[i]) { prev = was = -1; continue; } if (d(i) < see) l.top[i] = top(i); if (l.on[i] === 2 || d(i) > R) { prev = was = -1; continue; }
        const t = l.top[i], b = RAIL.BED[l.kind], rx = -l.dz[i], rz = l.dx[i], deck = l.on[i] === 1, feet = () => [-1, 1].map((q) => this.foot(l, i, q, t)), flat = [[b + 0.02, t - 0.05], [b + 0.02, t - 0.05]], put = (f) => { const row = g.pos.length / 3; bedRow(g, l, i, t, f, wood); return row; }, face = () => { const f = feet(), P = [[-f[0][0], f[0][1] - 1], [-f[0][0], f[0][1]], [-b, t - 0.02], [b, t - 0.02], [f[1][0], f[1][1]], [f[1][0], f[1][1] - 1]].map(([m, y]) => [l.x[i] + rx * m, y, l.z[i] + rz * m]); for (let k = 1; k < 5; k++) for (const p of [P[0], P[k], P[k + 1]]) S.v(p, k & 1 ? STONE : STONE2); };
        if (prev >= 0 && was2 !== deck) { if (deck) { stitch(g, prev, put(feet()), 4); face(); prev = put(flat); } else { stitch(g, prev, put(flat), 4); face(); prev = put(feet()); } }   // (the bank ends at a bridge, in a face of its own)
        else { const f = deck ? flat : feet(), row = put(f); if (prev >= 0) stitch(g, prev, row, 4); prev = row;
          if (!deck && ft && it === i - 1 && d(i) < green && !l.C[i] && !l.C[i - 1]) for (const q of [0, 1]) tufts(g, l, i - 1, q ? 1 : -1, ft[q], f[q], l.top[i - 1], t, Math.min(1, 1.6 * (1 - d(i) / green))); ft = deck ? null : f; it = i; } was2 = deck;
        if (d(i) < railsTo) { const r = g.pos.length / 3; railRow(g, l, i, t); if (was >= 0) for (const o of [0, 4]) stitch(g, was + o, r + o, 4); was = r; } else was = -1;
        if (g.land.length < g.pos.length) { const c = this.tint(l.x[i], l.z[i]); while (g.land.length < g.pos.length) g.land.push(c[0], c[1], c[2]); } if (late()) yield;
      }
      // bridges, tunnels' mouths, masts, crossings
      const known = (i) => l.Y[i] === l.Y[i] && d(i) < R; for (let i = 0; i < l.n;) { if (!l.on[i]) { i++; continue; } let j = i; while (j < l.n - 1 && l.on[j + 1] === l.on[i]) j++; if (l.on[i] === 1) { const a = Math.max(0, i - 1), b = Math.min(l.n - 1, j + 1); if (known(a) && known(b) && [...Array(b - a + 1)].every((_, k) => l.Y[a + k] === l.Y[a + k])) bridgeShape(S, l, a, b, this.o.ground, this.land === 'alps' || this.land === 'britain'); } else for (const [k, s] of [[i, -1], [j, 1]]) if (k > 0 && k < l.n - 1 && known(k + s)) { S.at(l.x[k], l.top[k + s] === l.top[k + s] ? l.top[k + s] : l.Y[k + s], l.z[k], l.dx[k] * s, l.dz[k] * s); portalShape(S); S.m = null; } i = j + 1; }
      if (this.electric && l.kind === 'rail') { let last = null; const far = RAIL.MASTS[this.q], by = Math.round(RAIL.MAST / l.step); for (let i = by >> 1; i < l.n; i += by) {
        let m = null; if (l.on[i] !== 2 && known(i) && d(i) < far) { for (const s of [1, -1]) { const X = l.x[i] - l.dz[i] * s * RAIL.ASIDE, Z = l.z[i] + l.dx[i] * s * RAIL.ASIDE; if (m || this.o.road(X, Z) || this.lines.some((o) => o !== l && X > o.x0 - 3 && X < o.x1 + 3 && Z > o.z0 - 3 && Z < o.z1 + 3 && nearTo(o, X, Z) < 1.75)) continue; m = { X, Z, s }; } const y = l.top[i]; if (m) { S.at(m.X, y, m.Z, l.dx[i] * m.s, l.dz[i] * m.s); mastShape(S); S.m = null; } m = l.on[i] !== 2 && { x: l.x[i], y, z: l.z[i], i }; }
        if (m && last && d(i) < RAIL.WIRES[this.q]) { for (const [h, sag] of [[RAIL.WIRE, 0.06], [RAIL.HOLD, 0.9]]) wires.push([[last.x, last.y + h, last.z], [m.x, m.y + h, m.z], sag]); } last = m || null; if (late()) yield;
      } }
      for (let i = 1; i < l.n - 1; i++) if (l.C[i] === 1 && l.C[i - 1] !== 1) { let j = i; while (l.C[j + 1] === 1) j++; const k = (i + j) >> 1; if (d(k) > 330) continue; const near1 = crossings.find((c) => Math.hypot(c.x - l.x[k], c.z - l.z[k]) < 14); if (near1) { near1.of.push([l, k]); near1.half = Math.max(near1.half, Math.abs((l.x[k] - near1.x) * near1.dz - (l.z[k] - near1.z) * near1.dx)); continue; } crossings.push({ x: (l.x[i] + l.x[j]) / 2, z: (l.z[i] + l.z[j]) / 2, y: l.top[k], dx: l.dx[k], dz: l.dz[k], of: [[l, k]], w: (j - i + 1) * l.step / 2, half: 0 }); }
    }
    // a cross on each side of a crossing, on the side one drives on, clear of the road and of every track
    const lamps = []; for (const c of crossings) for (const s of [-1, 1]) for (let m = 3.6; m < RAIL.CROSS + c.half; m += 0.9) { let put = false; for (let a = c.w * 0.5; a < c.w + 5 && !put; a += 0.7) { const e = a * (this.o.left ? s : -s), X = c.x - c.dz * m * s + c.dx * e, Z = c.z + c.dx * m * s + c.dz * e; if (this.o.road(X, Z) || this.index.at(X, Z, 0.2)) continue; const y = this.o.ground(X, Z); if (y == null) break; S.at(X, y, Z, -c.dz * s, c.dx * s); signShape(S, this.land === 'far west'); S.m = null; lamps.push({ c, x: X, y: y + 2.12, z: Z, dx: -c.dz * s, dz: c.dx * s }); put = true; } if (put) break; }
    yield; const old = this.meshes; this.meshes = []; const add = (geo, mat, name) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.matrixAutoUpdate = false; m.receiveShadow = true; this.root.add(m); this.meshes.push(m); return m; };
    if (g.idx.length) { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3)); b.setAttribute('rd', new THREE.Float32BufferAttribute(g.rd, 4)); b.setAttribute('land', new THREE.Float32BufferAttribute(g.land, 3)); b.setIndex(g.idx); b.computeVertexNormals(); if (!this.bed) { this.bed = bedMaterial(); this.bed.soilU = this.o.soil; } add(b, this.bed, 'rails'); }
    if (S.pos.length) add(S.geometry('#ffffff'), this.mat ||= vertexMaterial(), 'railside').castShadow = true;
    for (const m of old) { this.root.remove(m); m.geometry.dispose(); } this.crossings = crossings; this.lamps = lamps;
    if (wires.length || this.wires) { this.wires ||= new Wires(this.root); this.wires.begin(); for (const [a, b, sag] of wires) { this.wires.put(a, b); this.wires.mesh.geometry.attributes.wb.array[(this.wires.n - 1) * 4 + 3] = sag; } this.wires.end(); }
    if (!all || this.pale) this.wait = performance.now() + 1500;
  }
  // ---- the trains ----
  // t: s on the wall's clock. this.cars: { x, y, z, fx, fy, fz: the way it looks, kind, tint, v }; this.trains: { cars, front, v, goods }
  run(t, x, z) {
    this.cars.length = 0; this.trains.length = 0; const see = RAIL.SEE[this.q]; this.t = t;
    for (const l of this.lines) {
      if (!l.main || l.kind !== 'rail' || l.len < TRAINS.LEAST || x < l.x0 - see || x > l.x1 + see || z < l.z0 - see || z > l.z1 + see) continue; const T = trainAt(l, t, this.land); if (!T) continue; const tr = { line: l, front: T.s, back: T.back, v: T.v, goods: T.goods, len: T.len, first: this.cars.length, n: 0 };
      for (const c of T.cars) {
        const C = CARS[c.kind], s = T.s - c.off; if (s - C.L / 2 < 0 || s + C.L / 2 > l.len) continue; const at = (u) => (T.back ? l.len - u : u), p = onLine(l, at(s + C.axles), A), q = onLine(l, at(s - C.axles), B); if (p.on === 2 && q.on === 2 || p.y !== p.y || q.y !== q.y) continue;
        const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2; if (Math.hypot(mx - x, mz - z) > see) continue; const y0 = this.topAt(l, at(s + C.axles)), y1 = this.topAt(l, at(s - C.axles)), k = c.turned ? -1 : 1, fx = p.x - q.x, fy = y0 - y1, fz = p.z - q.z, L = Math.hypot(fx, fy, fz) || 1; this.cars.push({ x: mx, y: (y0 + y1) / 2 + RAIL.TOP, z: mz, fx: fx / L * k, fy: fy / L * k, fz: fz / L * k, kind: c.kind, tint: c.tint, v: T.v }); tr.n++;
      }
      this.trains.push(tr);
    }
    return this.cars;
  }
  topAt(l, s) { const u = Math.max(0, Math.min(l.n - 1, s / l.step)), i = Math.min(l.n - 2, Math.floor(u)), a = l.top ? l.top[i] : NaN, b = l.top ? l.top[i + 1] : NaN, y = a + (b - a) * (u - i); return y === y ? y : l.Y[i] + (l.Y[i + 1] - l.Y[i]) * (u - i) + RAIL.RISE; }
  // s until a train is at a crossing (0: it is on it), or Infinity
  soon(c, t = this.t) { let best = Infinity; for (const [l, k] of c.of) for (const T of this.trains) { if (T.line !== l) continue; const s = T.back ? l.len - k * l.step : k * l.step, d = s - T.front; if (d > 0) best = Math.min(best, d / T.v); else if (-d < T.len + 6) best = 0; } return best; }
  carSet(name) {
    let s = this.sets.get(name); if (s) return s; const [kind, far] = name.split(':'), S = carShape(kind, !!far), geo = S.geometry(), glow = new Float32Array(S.col.length); S.col.forEach((c, i) => { glow[i] = glowOf(c); }); geo.setAttribute('glow', new THREE.BufferAttribute(glow, 1));
    const im = new THREE.InstancedMesh(geo, this.carMat ||= carMaterial(), 32); im.name = 'train'; im.frustumCulled = false; im.count = 0; im.visible = false; im.castShadow = !far; im.receiveShadow = true; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(96), 3); im.instanceColor.setUsage(THREE.DynamicDrawUsage); this.root.add(im); this.sets.set(name, s = { im, geo }); return s;
  }
  drive(t, x, z) {
    if (!this.lines.length) return; this.run(t, x, z); for (const s of this.sets.values()) s.n = 0; const near = RAIL.NEAR[this.q], C = this.paint ||= new Map();
    for (const c of this.cars) {
      const s = this.carSet(Math.hypot(c.x - x, c.z - z) < near ? c.kind : c.kind + ':far'), i = s.n || 0; if (i >= 32) continue; s.n = i + 1; let col = C.get(c.tint); if (!col) C.set(c.tint, (col = new THREE.Color(c.tint))); const a = s.im.instanceMatrix.array, k = i * 16, h = Math.hypot(c.fx, c.fz) || 1, sx = c.fz / h, sz = -c.fx / h;   // side, up, forward
      a[k] = sx; a[k + 1] = 0; a[k + 2] = sz; a[k + 3] = 0; a[k + 4] = -c.fy * c.fx / h; a[k + 5] = h; a[k + 6] = -c.fy * c.fz / h; a[k + 7] = 0; a[k + 8] = c.fx; a[k + 9] = c.fy; a[k + 10] = c.fz; a[k + 11] = 0; a[k + 12] = c.x; a[k + 13] = c.y; a[k + 14] = c.z; a[k + 15] = 1; s.im.instanceColor.setXYZ(i, col.r, col.g, col.b);
    }
    for (const s of this.sets.values()) { s.im.count = s.n; s.im.visible = s.n > 0; sent(s.n, s.im.instanceMatrix, s.im.instanceColor); }
    this.flash(t);
  }
  // the red lamps of the crossings a train is coming to: one, then the other
  flash(t) {
    const L = this.lamps || []; let n = 0; if (!this.blink) { if (!L.length) return; const m = this.blink = new THREE.InstancedMesh(new THREE.CircleGeometry(0.155, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.16, 0.1), side: THREE.DoubleSide }), 48); m.name = 'crossing lamps'; m.frustumCulled = false; m.count = 0; m.visible = false; this.root.add(m); }
    const side = Math.floor(t * 1.6) % 2 ? 1 : -1; for (const p of L) { if (n >= 48 || this.soon(p.c, t) > RAIL.WARN) continue; const a = this.blink.instanceMatrix.array, k = n++ * 16, X = p.x + p.dz * 0.33 * side + p.dx * 0.11, Z = p.z - p.dx * 0.33 * side + p.dz * 0.11; a.set([p.dz, 0, -p.dx, 0, 0, 1, 0, 0, p.dx, 0, p.dz, 0, X, p.y, Z, 1], k); }
    this.blink.count = n; this.blink.visible = n > 0; sent(n, this.blink.instanceMatrix);
  }
  // where the cars have to wait: a line across the road on either side of a crossing a train is coming to (src/traffic.js)
  stops() { const out = []; for (const c of this.crossings) if (this.soon(c) < RAIL.WARN - 3) for (const s of [-1, 1]) { const m = 3.3 + c.half, to = [c.dz * s, -c.dx * s]; out.push({ x: c.x - to[0] * m, z: c.z - to[1] * m, to, r: c.w + 3 }); } return out; }
  // does a rider at (x, y, z) run into a train or a mast's foot?
  hit(x, y, z) { for (const c of this.cars) { const dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz > 144) continue; const C = CARS[c.kind], h = Math.hypot(c.fx, c.fz) || 1; if (Math.abs((dx * c.fx + dz * c.fz) / h) < C.L / 2 && Math.abs((dx * c.fz - dz * c.fx) / h) < C.W / 2 + 0.2 && y > c.y - 1 && y < c.y + C.H) return 'a train'; } return null; }
  // what one hears: the nearest car { x, z, d, v, goods }, or null
  heard(x, z) { let b = null, d = Infinity; for (const c of this.cars) { const e = Math.hypot(c.x - x, c.z - z); if (e < d) { d = e; b = c; } } return b && { x: b.x, z: b.z, d, v: b.v }; }
  clear() { for (const m of this.meshes) { this.root.remove(m); m.geometry.dispose(); } this.meshes = []; }
  dispose() { this.clear(); this.work = null; this.lines = []; if (this.wires) this.wires.dispose(); for (const s of this.sets.values()) { this.root.remove(s.im); s.im.dispose(); s.geo.dispose(); } this.sets.clear(); if (this.blink) { this.root.remove(this.blink); this.blink.geometry.dispose(); this.blink.material.dispose(); } for (const m of [this.bed, this.mat, this.carMat]) if (m) m.dispose(); }
}
const nearTo = (l, x, z) => { let b = Infinity; for (let i = 0; i < l.n; i++) { const d = Math.hypot(l.x[i] - x, l.z[i] - z); if (d < b) b = d; } return b; };
