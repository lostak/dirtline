// Leaves on what people have built. First what grows up a house: ivy that is green all year, and creepers that turn red in fall. It climbs from one place at the foot of a wall,
// spreads as it goes up, keeps clear of windows and doors, and thins out raggedly to its edge. Which houses have it: by their walls (stone
// and brick more than boards) and their number, so it is the same for everybody. The planning is pure (tests/climbers.accuracy.test.js);
// drawn as leaf sprays laid against the wall, round the rider only.
import * as THREE from '../vendor/three.module.min.js';
import { COAT, BAY } from './facade-paint.js';
import { lot } from './house-style.js';
import { PLAN, bayOf, landing } from './facade-plan.js';
import { HOLE, isSunk, lightAt } from './uphill.js';
import { FOL, Leaves, shared } from './foliage.js';
import { plantMaterial } from './understory.js';
import { overShade } from './castshade.js';
import { firstDeck } from './shopfront.js';
import { FALL } from './autumn.js';
import { WET } from './rain.js';
import { GARDEN, HEDGE_SECTION } from './gardens.js';

export const CLIMB = {
  SHARE: { [COAT.STONE]: 0.5, [COAT.BRICK]: 0.42, [COAT.PLASTER]: 0.24, [COAT.SIDING]: 0.07, [COAT.LOGS]: 0.05, [COAT.BOARDS]: 0.05 }, DRY: ['desert'],
  STEP: 0.31, SIZE: 0.6, OUT: 0.05,     // m from one spray to the next, how big one is, how far off the wall it lies
  WIDE: [0.8, 1.5], TALL: [2.4, 5.4],   // m: half its width half way up, and its height: this much and up to so much more
  CLEAR: 0.17, FOOT: 0.12,              // m a spray's middle stays off a window's frame; how far below the ground outside it begins
  IVY: 0.55, MOST: 240,                 // the share that is ivy; sprays to one house at most
  OLD: [0.3, 1.7, 1.35],                // the share that has grown there for ever: so much wider, so much higher
  HOLD: 0.62,                           // m from one spray to the next it hangs on to; what hangs on to nothing isn't there
};
export const CLIMBERS = { low: { R: 46, N: 420 }, medium: { R: 64, N: 900 }, high: { R: 88, N: 1600 } };   // m round the rider, and how many sprays
// the leaves of a clipped hedge (src/gardens.js builds the hedge itself): sprays lying on its sides and its top round you, a little proud of it here and there
export const TRIMMED = { STEP: 0.42, SIZE: 0.56, OUT: 0.02, PROUD: 0.07, GREEN: '#4c6130', LEVELS: { low: { R: 16, N: 420 }, medium: { R: 22, N: 900 }, high: { R: 28, N: 1700 } } };
const clamp01 = (v) => Math.min(1, Math.max(0, v));
// the windows and doors in wall i of a built house: [from, to: m along it from its first corner, from, to: height], a little generous
const FULL = [1.3, -1, 2.55];
export function holesOf(b, i) {
  const S = b.style, r = b.ring, w = b.bays(i), out = []; if (!w.n) return out; const [A, B] = [r[i], r[(i + 1) % r.length]], L = Math.hypot(B[0] - A[0], B[1] - A[1]), front = i === b.face, door = front ? Math.floor((S.seed / 251) * w.n) : -1, u = 1 / (w.k * BAY.W), v = S.floor / BAY.H;
  for (let j = 0; j < S.storeys; j++) for (let c = 0; c < w.n; c++) {
    const s = L / 2 + (c + 0.5 - w.n / 2) / w.k, what = bayOf(b.plans ? b.plans[i] : PLAN.NONE, S.seed, front ? door : 255, c, j, S.ground < BAY.GARAGE); let h = FULL, up = 0; if (isSunk(b, i, c, j)) continue; if (j === 0 && c === door) up = b.doorUp || 0;
    if (!(j === 0 && (c === door || (front && S.garage)))) { if (what === PLAN.BLANK) continue; if (what !== PLAN.FRENCH) { h = what === PLAN.STAIR ? HOLE[BAY.SMALL] : HOLE[j === 0 ? S.ground : what === PLAN.OTHER ? S.other : S.upper] || FULL; if (what === PLAN.STAIR) { up = landing(j, S.storeys) * S.floor; if (up < 0) continue; } } }
    const y = b.base + j * S.floor + up; out.push([s - h[0] * u, s + h[0] * u, h[1] < 0 ? -Infinity : y + h[1] * v, y + h[2] * v]);
  }
  for (let c = 0; c < w.n; c++) { const q = lightAt(b, i, c), s = L / 2 + (c + 0.5 - w.n / 2) / w.k, a = HOLE[BAY.SMALL][0] * u; if (q) out.push([s - a, s + a, b.base + q[0], b.base + q[1]]); }   // (a cellar's)
  return out;
}
// what climbs up a house: null, or { ivy, wall, at: [x, y, z, nx, nz, size, turn, tone] for each spray }. region: the place's name (src/house-style.js)
export function climberOf(b, region) {
  const S = b.style, r = b.ring; if (!S || !r || S.hut || b.church || CLIMB.DRY.includes(region)) return null;
  const foot = S.base ? S.base[0] : S.coat; if (lot(b.id, 121) >= (CLIMB.SHARE[foot] || 0)) return null;
  // a wall with room for it, no shop in it and no balcony on it: the front as often as another
  const n = r.length, taken = new Set((b.trades || []).map((t) => t.i)), len = (i) => Math.hypot(r[(i + 1) % n][0] - r[i][0], r[(i + 1) % n][1] - r[i][1]);
  const walls = []; for (let i = 0; i < n; i++) if (len(i) > 3.2 && !taken.has(i) && !(i === b.face && firstDeck(b))) walls.push(i); if (!walls.length) return null;
  const wall = walls.includes(b.face) && lot(b.id, 122) < 0.5 ? b.face : walls[Math.floor(lot(b.id, 123) * walls.length)], L = len(wall), A = r[wall], B = r[(wall + 1) % n], u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], N = [-u[1], u[0]];
  const G = b.low, ground = (s) => (G ? G[wall] + (G[(wall + 1) % n] - G[wall]) * s / L : b.base), E = b.ends ? b.ends[wall] : [b.top, b.top], head = (s) => E[0] + (E[1] - E[0]) * s / L - 0.3;
  const old = lot(b.id, 130) < CLIMB.OLD[0], root = lot(b.id, 124) < 0.7 ? (lot(b.id, 125) < 0.5 ? 0.5 : L - 0.5) : L * (0.25 + 0.5 * lot(b.id, 126)), wide = (CLIMB.WIDE[0] + CLIMB.WIDE[1] * lot(b.id, 127)) * (old ? CLIMB.OLD[1] : 1), tall = (CLIMB.TALL[0] + CLIMB.TALL[1] * lot(b.id, 128) ** 1.5) * (old ? CLIMB.OLD[2] : 1);
  const holes = holesOf(b, wall), g0 = ground(root), all = [], ivy = lot(b.id, 129) < CLIMB.IVY, C = CLIMB.CLEAR, T = CLIMB.STEP;
  for (let j = 0; j * T < tall + 1; j++) for (let i = Math.floor(-2 * wide / T); i <= 2 * wide / T; i++) {
    const h = (k) => lot(b.id * 31 + (i + 60) * 197 + j * 7919, k), s = root + (i + (j & 1) * 0.5 + (h(1) - 0.5) * 0.7) * T, up = (j + (h(2) - 0.5) * 0.7) * T; if (s < 0.12 || s > L - 0.12) continue;
    const y = Math.max(g0, ground(s)) - CLIMB.FOOT + up; if (y > head(s) || y < ground(s) - 0.2) continue;
    // a fan: narrow at its foot, as wide as it gets two thirds up, and its top in fingers
    const f = up / tall, half = wide * (0.28 + 1.1 * Math.sqrt(clamp01(f))) * (1 - 0.35 * clamp01((f - 0.6) / 0.5)), reach = 0.72 + 0.5 * Math.sin(s * 2.3 + b.id % 7) * Math.sin(s * 0.9 + 1.7) ** 2 - 0.1 * Math.abs(s - root) / wide, d = Math.min(1 - Math.abs(s - root) / half, (reach - f) * 2.2);
    if (h(3) > d * 4.5 + 0.2 || holes.some(([a, c, lo, hi]) => s > a - C && s < c + C && y > lo - C && y < hi + C)) continue;
    const out = CLIMB.OUT + 0.05 * h(4) + 0.08 * clamp01(d); all.push([s, A[0] + u[0] * s + N[0] * out, y, A[1] + u[1] * s + N[1] * out, N[0], N[1], CLIMB.SIZE * (0.72 + 0.5 * h(5)) * (0.8 + 0.3 * clamp01(d * 2)), (h(6) - 0.5) * 2.6, h(7)]);
  }
  // from its foot up, spray by spray: each has to hang on to one that is there already
  const at = [], held = new Uint8Array(all.length), next = []; all.forEach((o, i) => { if (o[2] < g0 + 0.5 && Math.abs(o[0] - root) < wide) { held[i] = 1; next.push(i); } });
  for (let k = 0; k < next.length && at.length < CLIMB.MOST; k++) { const o = all[next[k]]; at.push(o.slice(1)); all.forEach((p, i) => { if (!held[i] && Math.abs(p[2] - o[2]) < CLIMB.HOLD && Math.hypot(p[0] - o[0], p[2] - o[2]) < CLIMB.HOLD) { held[i] = 1; next.push(i); } }); }
  return at.length > 12 ? { ivy, wall, at } : null;
}

// the sprays on a hedge: g a garden's plan (src/gardens.js planGarden), ground(x, z) -> m or null
export function hedgeOf(g, id, ground) {
  const P = HEDGE_SECTION(g.H, g.W), at = [], T = TRIMMED.STEP, from = []; let round = 0; for (let k = 1; k < P.length; k++) { from.push(round); round += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); }
  g.runs.forEach((run, q) => { const Y = run.map((p) => ground(p[0], p[1])); let s0 = 0; for (let i = 1; i < run.length; i++) {
    const [a, b] = [run[i - 1], run[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dy = Y[i] - Y[i - 1]; if (Y[i] == null || Y[i - 1] == null || Math.abs(dy) >= GARDEN.STEEP * L + 0.05) { s0 += L; continue; }
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, nx = uz, nz = -ux;   // (across: to the section's right, as it is built)
    for (let c = Math.ceil(s0 / T); c * T < s0 + L; c++) for (let j = 0; j * T < round; j++) {
      const h = (k) => lot(id * 31 + q * 7001 + c * 197 + j * 7919, k), w = (j + 0.25 + 0.5 * h(141) + (c & 1) * 0.5) * T; if (w > round - 0.2 || w < 0.24) continue;
      let k = from.length - 1; while (from[k] > w) k--; const [e, f] = [P[k], P[k + 1]], l = Math.hypot(f[0] - e[0], f[1] - e[1]), t = (w - from[k]) / l, no = [-(f[1] - e[1]) / l, (f[0] - e[0]) / l], o = TRIMMED.OUT + TRIMMED.PROUD * h(142) ** 2, across = e[0] + (f[0] - e[0]) * t + no[0] * o, up = e[1] + (f[1] - e[1]) * t + no[1] * o, s = Math.min(L, Math.max(0, (c + 0.5 * (h(143) - 0.5)) * T - s0));
      at.push([a[0] + ux * s + nx * across, Y[i - 1] + dy * s / L + up, a[1] + uz * s + nz * across, nx * no[0], nz * no[0], TRIMMED.SIZE * (0.75 + 0.5 * h(144)), h(145) * 6.283, h(146), no[1]]);
    }
    s0 += L;
  } });
  const c = new THREE.Color(g.colour), own = new THREE.Color(TRIMMED.GREEN); return at.length ? { ivy: true, tint: [c.r / own.r, c.g / own.g], at } : null;
}

// ---------- drawing ----------
// a spray lying against the wall behind it: its middle at the origin, the wall's way out is +z; its leaves look out and up, dark at the back
export function climberGeometry() {
  const L = new Leaves(), lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; }, deep = lin('#22301a'), lit = lin('#5f784a');
  L.card([0, 0, 0.03], [0, 0.16, 0.987], 1, 0, FOL.LEAF, [0, -0.25, -0.75], (p) => { const t = clamp01(0.45 + p[1] * 0.9); return deep.map((v, k) => v + (lit[k] - v) * t); });
  return shared(L.geometry());
}
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q1 = new THREE.Quaternion(), P = new THREE.Vector3(), S1 = new THREE.Vector3(), NO = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
// a climber's sprays as matrices and tints, once
export function pressed(c) {
  const n = c.at.length, mat = new Float32Array(n * 16), col = new Float32Array(n * 3);
  c.at.forEach(([x, y, z, nx, nz, size, turn, tone, ny], i) => {
    if (ny !== undefined) Q.setFromUnitVectors(Z, NO.set(nx + (tone - 0.5) * 0.4, ny, nz + ((tone * 7.3) % 1 - 0.5) * 0.4).normalize()).multiply(Q1.setFromAxisAngle(Z, turn));
    else Q.setFromAxisAngle(UP, Math.atan2(nx, nz) + (tone - 0.5) * 0.7).multiply(Q1.setFromAxisAngle(X, -0.12 - 0.3 * ((tone * 7.3) % 1))).multiply(Q1.setFromAxisAngle(Z, turn));
    M.compose(P.set(x, y, z), Q, S1.set(size, size * (c.ivy ? FALL.UPRIGHT * 1.03 : 1), size)).toArray(mat, i * 16);
    // (as long as that it keeps its leaves in fall and under the snow, src/foliage.js; so blue it has no flowers, src/understory.js)
    col.set(c.tint ? [c.tint[0] * (0.9 + 0.35 * tone), c.tint[1] * (1.05 + 0.3 * tone), 1.07] : c.ivy ? [0.5 + 0.22 * tone, 0.66 + 0.2 * tone, 1.08] : [0.86 + 0.34 * tone, 0.92 + 0.22 * tone, 0.7], i * 3);
  });
  return { mat, col, n, ivy: c.ivy };
}
// what may be drawn this way: LEVELS as CLIMBERS, plan(b, region) -> null, { ivy, at } or undefined (can't be told yet); loose: long things, taken spray by spray
export const ON_WALLS = { name: 'climbers', LEVELS: CLIMBERS, plan: climberOf };
export const onHedges = (gardens) => ({ name: 'hedges', LEVELS: TRIMMED.LEVELS, loose: true, plan: (b) => { const G = gardens(); if (!G || !G.o.up(b) || !b.rect) return undefined; const g = G.plan(b); return g && g.kind === 'hedge' ? hedgeOf(g, b.id, G.o.ground) : null; } });
export class Climbers {
  constructor(scene, what = ON_WALLS) { this.scene = scene; this.what = what; this.sets = new WeakMap(); this.q = null; this.radius = { value: 40 }; this.mesh = null; this.reset(); }
  setQuality(name, smooth = false) {
    const q = this.what.LEVELS[name] || null; if (q === this.q) return; this.clear(); this.q = q; if (!q) return; this.radius.value = q.R;
    const mat = plantMaterial(this.radius, false); mat.alphaToCoverage = smooth;
    const im = this.mesh = new THREE.InstancedMesh(climberGeometry(), mat, q.N); im.name = this.what.name; overShade(im, smooth); im.count = 0; im.visible = im.frustumCulled = im.castShadow = im.receiveShadow = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, new THREE.Color(1, 1, 1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); this.scene.add(im);
  }
  clear() { const im = this.mesh; if (im) { this.scene.remove(im); im.geometry.dispose(); im.material.dispose(); im.dispose(); } this.mesh = null; this.reset(); }
  reset() { this.x = this.z = Infinity; this.due = false; this.wait = 0; this.snow = null; if (this.mesh) { this.mesh.count = 0; this.mesh.visible = false; } }
  // call every frame; goes over the houses when the rider has moved on, or twice a second while some of them are still to be built or planned
  update(list, region, x, z, dt = 0.016, budgetMs = 0.8) {
    if (!this.q || !list) return; this.wait -= dt;
    const snow = WET[3] > 0.5, moved = snow !== this.snow || (x - this.x) ** 2 + (z - this.z) ** 2 > 64; this.snow = snow; if (!moved && !(this.due && this.wait <= 0)) return; this.wait = 0.4;
    const t0 = performance.now(), { R, N } = this.q, { plan, loose } = this.what, reach = (R + 8) ** 2, near = []; this.x = x; this.z = z; this.due = false;
    for (const b of list) { const o = b.outer && b.outer[0]; if (!o) continue; const d = Math.hypot(o[0] - x, o[1] - z); if (d < R + 30) near.push([d, b]); }
    near.sort((a, b) => a[0] - b[0]); let news = moved;
    for (const [, b] of near) {
      if (!b.style || b.base === undefined) { this.due = true; continue; }
      const key = b.base + b.top, had = this.sets.get(b); if (had && had.key === key) continue; if (performance.now() - t0 > budgetMs) { this.due = true; break; }
      const c = plan(b, region); if (c === undefined) { this.due = true; continue; } this.sets.set(b, { key, set: c && pressed(c) }); news = true;
    }
    if (!news) return; const im = this.mesh; let n = 0;
    for (const [, b] of near) {
      const had = this.sets.get(b); if (!had) continue; const s = had.set; if (!s || (snow && !s.ivy)) continue;
      if (loose) { const { mat, col } = s, M = im.instanceMatrix.array, C = im.instanceColor.array; for (let i = 0; i < s.n && n < N; i++) { const k = i * 16; if ((mat[k + 12] - x) ** 2 + (mat[k + 14] - z) ** 2 > reach) continue; for (let e = 0; e < 16; e++) M[n * 16 + e] = mat[k + e]; for (let e = 0; e < 3; e++) C[n * 3 + e] = col[i * 3 + e]; n++; } if (n === N) break; continue; }
      const m = Math.min(s.n, N - n); if (m <= 0) break;
      im.instanceMatrix.array.set(m < s.n ? s.mat.subarray(0, m * 16) : s.mat, n * 16); im.instanceColor.array.set(m < s.n ? s.col.subarray(0, m * 3) : s.col, n * 3); n += m;
    }
    im.count = n; im.visible = n > 0; if (n) for (const [a, k] of [[im.instanceMatrix, 16], [im.instanceColor, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * k); a.needsUpdate = true; }
  }
}
