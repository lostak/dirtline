// Cars on the move along a place's roads. Where each one is goes by the map and the clock on the wall alone, so friends riding together
// see the same cars; only when somebody is in its way does a car brake, stop and wait (and hoot), and make up for it afterwards.
// A line is a road from one end to the other, through every change of its class; where it ends at another road the cars turn off into that.
// leftHand, linesOf, pathOf, place and carsAt are pure (tested); Traffic runs them and hands them to src/street.js to draw.
import * as THREE from '../vendor/three.module.min.js';
import { lot } from './house-style.js';
import { ROAD, RoadIndex } from './roads.js';
import { CARS } from './cars.js';
import { steerFor } from './carpaint.js';

export const TRAFFIC = {
  // m/s, and a car each way every so many seconds
  GO: { trunk: [20, 17], primary: [17, 22], secondary: [15, 32], tertiary: [13, 48], minor: [9, 100] },
  TOWN: 12, LEAST: 420, LEG: 420,    // m/s between houses; m: shorter lines have none; how far they follow the road they turn into
  JOIN: 1.6, TURN: 1.1,              // m and radians: two roads that go on into each other
  STEP: 4, BEND: 2.6, PICK: 1.7, BRAKE: 2.2, STOP: 7,   // m between points; m/s2: round bends, off, on the brakes, and at most
  NEAR: 700, SEE: { low: 380, medium: 480, high: 600 },   // m: lines this near are laid out; cars this near are there
  GAP: 1.8, WAIT: 9, HOOT: 2.5,      // m it stops short; s it waits for another car before it just goes; s before it hoots at you
};
// where they drive on the left
export const leftHand = (lat, lon) => lat > 49.8 && lat < 61 && lon > -11 && lon < 2 || lat < -9 && lon > 110 || lat > 24 && lat < 46 && lon > 128.5 && lon < 146 || lat < -22 && lat > -35 && lon > 16 && lon < 33;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const driven = (r) => TRAFFIC.GO[r.cls] && r.paved && !r.lot && !r.yard;

// layRoads' pieces -> the lines: [{ key, len, x0, x1, z0, z1, parts: [{ r: the road, rev, pts }], ends: [leg or null, leg or null] }], the same whatever
// order the map came in. leg: { r, pts from the junction on }
export function linesOf(pieces, index = null) {
  const roads = new Map(); for (const p of pieces) if (driven(p)) { let r = roads.get(p.id); if (!r) roads.set(p.id, (r = { ps: [] })); r.ps.push(p); }
  const all = [...roads.values()]; for (const r of all) { r.ps.sort((a, b) => a.s0 - b.s0); r.of = r.ps[0]; r.pts = r.ps.flatMap((p, i) => (i ? p.pts.slice(1) : p.pts)); r.S = [0]; for (let i = 1; i < r.pts.length; i++) r.S.push(r.S[i - 1] + dist(r.pts[i], r.pts[i - 1])); r.len = r.S.at(-1); r.next = [null, null]; }
  // which end goes on into which other: each the other's straightest way on
  const G = 4, grid = new Map(), k = (i, j) => i * 73856093 ^ j * 19349663, E = all.flatMap((r) => [0, 1].map((e) => { const p = e ? r.pts.at(-1) : r.pts[0], S = r.S, back = Math.min(8, r.len), q = along(r, e ? r.len - back : back), L = dist(p, q) || 1; return { r, e, p, out: [(p[0] - q[0]) / L, (p[1] - q[1]) / L] }; }));
  for (const x of E) { const c = k(Math.floor(x.p[0] / G), Math.floor(x.p[1] / G)); let a = grid.get(c); if (!a) grid.set(c, (a = [])); a.push(x); }
  const best = (x) => { let b = null, t = TRAFFIC.TURN; const i = Math.floor(x.p[0] / G), j = Math.floor(x.p[1] / G); for (let a = i - 1; a <= i + 1; a++) for (let c = j - 1; c <= j + 1; c++) for (const y of grid.get(k(a, c)) || []) { if (y.r === x.r || dist(x.p, y.p) > TRAFFIC.JOIN) continue; const v = Math.acos(Math.max(-1, Math.min(1, -(x.out[0] * y.out[0] + x.out[1] * y.out[1])))) + Math.abs(x.r.of.w - y.r.of.w) * 0.06; if (v < t) { t = v; b = y; } } return b; };
  for (const x of E) { const y = best(x); if (y && best(y) === x) x.r.next[x.e] = y; }
  const ix = index || new RoadIndex(pieces.filter(driven)), out = [], done = new Set();
  for (const r0 of all) {
    if (done.has(r0)) continue; let x = { r: r0, e: 0 }, n = 0; while (x.r.next[x.e] && n++ < 200) { const y = x.r.next[x.e]; x = { r: y.r, e: 1 - y.e }; if (x.r === r0) break; }   // back to where it begins
    const parts = []; for (let at = x.r, e = x.e; at && !done.has(at);) { done.add(at); parts.push({ r: at.of, rev: e === 1, pts: e === 1 ? at.pts.slice().reverse() : at.pts }); const y = at.next[1 - e]; at = y && y.r; e = y && y.e; }
    const p0 = parts[0].pts[0], p1 = parts.at(-1).pts.at(-1); if ((Math.round(p0[0]) - Math.round(p1[0]) || Math.round(p0[1]) - Math.round(p1[1])) > 0) { /* whichever way round the map has it */ parts.reverse(); for (const p of parts) { p.rev = !p.rev; p.pts = p.pts.slice().reverse(); } }
    let len = 0; const b = [Infinity, -Infinity, Infinity, -Infinity]; for (const p of parts) p.pts.forEach((q, i) => { if (i) len += dist(q, p.pts[i - 1]); b[0] = Math.min(b[0], q[0]); b[1] = Math.max(b[1], q[0]); b[2] = Math.min(b[2], q[1]); b[3] = Math.max(b[3], q[1]); }); if (len < TRAFFIC.LEAST) continue;
    const a = parts[0].pts[0], z = parts.at(-1).pts.at(-1), ids = new Set(parts.map((p) => p.r.id)), leg = (p) => {
      for (const o of ix.near(p[0], p[1], 0.5)) { if (ids.has(o.id) || !driven(o)) continue; const q = roads.get(o.id); let s = 0, d = Infinity; for (let i = 1; i < q.pts.length; i++) { const [ax, az] = q.pts[i - 1], dx = q.pts[i][0] - ax, dz = q.pts[i][1] - az, t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz || 1))), v = Math.hypot(p[0] - ax - dx * t, p[1] - az - dz * t); if (v < d) { d = v; s = q.S[i - 1] + t * (q.S[i] - q.S[i - 1]); } }
        const up = q.len - s >= s, to = up ? Math.min(q.len, s + TRAFFIC.LEG) : Math.max(0, s - TRAFFIC.LEG); if (Math.abs(to - s) < 40) continue; const pts = [along(q, s)]; if (up) { q.S.forEach((v, i) => { if (v > s + 0.5 && v < to) pts.push(q.pts[i]); }); } else for (let i = q.S.length - 1; i >= 0; i--) if (q.S[i] < s - 0.5 && q.S[i] > to) pts.push(q.pts[i]); pts.push(along(q, to)); return { r: q.of, pts }; }
      return null;
    };
    out.push({ key: (Math.round(a[0] / 3) * 73856093 ^ Math.round(a[1] / 3) * 19349663 ^ Math.round(z[0] / 3) * 83492791 ^ Math.round(z[1] / 3) * 2971215073) | 0, len, x0: b[0], x1: b[1], z0: b[2], z1: b[3], parts, ends: [leg(a), leg(z)] });
  }
  return out;
}
// is a line shut to cars: does a city downhill run down it for a way? shut(x, z, dx, dz): is the street given over to one there (src/world.js streetShut)
export function shutFor(l, shut) { let n = 0; for (const p of l.parts) for (let i = 1; i < p.pts.length; i++) { const [ax, az] = p.pts[i - 1], dx = p.pts[i][0] - ax, dz = p.pts[i][1] - az, L = Math.hypot(dx, dz); for (let s = 2; s < L; s += 4) if (shut(ax + dx * s / L, az + dz * s / L, dx / L, dz / L) && ++n >= 6) return true; } return false; }
// the point s m along a road { pts, S }
function along(r, s) { let i = 1; while (i < r.S.length - 1 && r.S[i] < s) i++; const L = r.S[i] - r.S[i - 1] || 1, t = Math.max(0, Math.min(1, (s - r.S[i - 1]) / L)); return [r.pts[i - 1][0] + (r.pts[i][0] - r.pts[i - 1][0]) * t, r.pts[i - 1][1] + (r.pts[i][1] - r.pts[i - 1][1]) * t]; }

// The way of the cars along a line, one direction (back: from its far end): { n, x, z: the middle of their lane, r: the road there, S: m, T: s since
// they set off, V: m/s, every, seed }. left: they drive on the left. yard(x, z) > 0: between houses
export function pathOf(line, back, left = false, yard = () => 0) {
  const { STEP, GO } = TRAFFIC, run = [], add = (r, pts, leg) => { for (const p of pts) { const q = run.at(-1); if (!q || dist(q.p, p) >= 0.05) run.push({ r, p, leg }); } };
  if (line.ends[0]) add(line.ends[0].r, line.ends[0].pts.slice().reverse(), true); const j0 = line.ends[0] ? run.length - 1 : -1; for (const p of line.parts) add(p.r, p.pts, false); const j1 = line.ends[1] ? run.length - 1 : -1; if (line.ends[1]) add(line.ends[1].r, line.ends[1].pts, true);
  const joints = [j0, j1].filter((j) => j > 0 && j < run.length - 1).map((j) => run[j].p); if (back) run.reverse();
  // points a step apart down the middle of the road, then over into their lane
  const S = [0]; for (let i = 1; i < run.length; i++) S.push(S[i - 1] + dist(run[i].p, run[i - 1].p)); const len = S.at(-1), n = Math.max(3, Math.round(len / STEP) + 1), C = []; for (let k = 0, i = 1; k < n; k++) { const s = len * k / (n - 1); while (i < run.length - 1 && S[i] < s) i++; const t = (s - S[i - 1]) / (S[i] - S[i - 1] || 1), a = run[i - 1].p, b = run[i].p; C.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, back ? run[i - 1].r : run[i].r]); }
  const W = C.map((c) => c[2].w); for (let q = 0; q < 6; q++) for (let k = 1; k < n - 1; k++) W[k] = (W[k - 1] + 2 * W[k] + W[k + 1]) / 4;   // (a road that gets wider: over a few cars' lengths)
  let P = C.map((c, k) => { const a = C[Math.max(0, k - 1)], b = C[Math.min(n - 1, k + 1)], L = dist(a, b) || 1, off = (left ? -1 : 1) * W[k] / 4; return [c[0] - (b[1] - a[1]) / L * off, c[1] + (b[0] - a[0]) / L * off]; });
  // round the corner where they turn off
  const soft = C.map((c) => joints.some((j) => dist(j, c) < 13)); for (let q = 0; q < 5; q++) P = P.map((p, k) => (soft[k] && k && k < n - 1 ? [(P[k - 1][0] + 2 * p[0] + P[k + 1][0]) / 4, (P[k - 1][1] + 2 * p[1] + P[k + 1][1]) / 4] : p));
  const x = new Float32Array(n), z = new Float32Array(n), D = new Float32Array(n), T = new Float32Array(n), V = new Float32Array(n); P.forEach((p, k) => { x[k] = p[0]; z[k] = p[1]; if (k) D[k] = D[k - 1] + dist(p, P[k - 1]); });
  // as fast as the road, the houses and the bend allow, and no faster than they can brake for the next
  for (let k = 0; k < n; k++) {
    let v = GO[C[k][2].cls][0]; if (yard(x[k], z[k]) > 0) v = Math.min(v, TRAFFIC.TOWN); if (k > 1 && k < n - 2) { const a = P[k - 2], b = P[k], c = P[k + 2], A = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])), R = dist(a, b) * dist(b, c) * dist(a, c) / (2 * A + 1e-6); v = Math.min(v, Math.sqrt(TRAFFIC.BEND * R)); } V[k] = Math.max(2.5, v);
  }
  for (let k = 1; k < n; k++) V[k] = Math.min(V[k], Math.sqrt(V[k - 1] ** 2 + 2 * TRAFFIC.PICK * (D[k] - D[k - 1]))); for (let k = n - 2; k >= 0; k--) V[k] = Math.min(V[k], Math.sqrt(V[k + 1] ** 2 + 2 * TRAFFIC.BRAKE * (D[k + 1] - D[k])));
  for (let k = 1; k < n; k++) T[k] = T[k - 1] + 2 * (D[k] - D[k - 1]) / (V[k] + V[k - 1]);
  const main = line.parts.reduce((a, p) => (p.pts.length > 1 && GO[p.r.cls][1] > GO[a.cls][1] ? p.r : a), line.parts[0].r);   // (as quiet as its quietest road: whoever is there came along all of it)
  return { n, x, z, r: C.map((c) => c[2]), S: D, T, V, every: GO[main.cls][1], seed: (line.key ^ (back ? 0x5bd1e995 : 0)) | 0 };
}
// where one is that set off t s ago: { x, z, v, i, s } into o; null before and after
export function place(p, t, o = {}) {
  const { T, S, V, n } = p; if (t < 0 || t >= T[n - 1]) return null; let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (T[m] <= t) a = m; else b = m; }
  const q = t - T[a], L = S[b] - S[a] || 1e-6, d = T[b] - T[a] || 1e-6, acc = (V[b] - V[a]) / d, s = Math.min(L, V[a] * q + acc * q * q / 2), f = s / L; o.x = p.x[a] + (p.x[b] - p.x[a]) * f; o.z = p.z[a] + (p.z[b] - p.z[a]) * f; o.v = V[a] + acc * q; o.i = f < 0.5 ? a : b; o.s = S[a] + s; return o;
}
// the point s m along it
export function onPath(p, s, o = {}) { const { S, n } = p; let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (S[m] <= s) a = m; else b = m; } const f = (s - S[a]) / (S[b] - S[a] || 1); o.x = p.x[a] + (p.x[b] - p.x[a]) * f; o.z = p.z[a] + (p.z[b] - p.z[a]) * f; o.dx = p.x[b] - p.x[a]; o.dz = p.z[b] - p.z[a]; const L = Math.hypot(o.dx, o.dz) || 1; o.dx /= L; o.dz /= L; return o; }
// which cars are under way on it at t (s, the wall's clock): [{ k: its number, t: s since it set off }]. Not one like the other, and some gaps
export function carsAt(p, t) {
  const H = p.every, off = lot(p.seed, 1) * H, out = [], end = p.T[p.n - 1]; for (let k = Math.floor((t - off - end) / H) - 1; k * H + off <= t; k++) { if (lot(p.seed ^ (k | 0), 2) < 0.18) continue; const u = since(p, k, t); if (u >= 0 && u < end) out.push({ k, t: u }); }
  return out;
}
const since = (p, k, t) => t - (lot(p.seed, 1) + k + (lot(p.seed ^ (k | 0), 2) - 0.18) * 0.7) * p.every;
export const LIGHTS = (() => {   // two lamps in front, two behind, and what the front ones light up on the road; x to the side, z along, scaled to the car. kind: 0 white, 1 red, 2 the road
  const at = []; for (const s of [-1, 1]) at.push([s * 0.68, 0.72, 2.36, 0.62, 0], [s * 0.76, 0.86, -2.36, 0.4, 1]); at.push([0, 0.06, 8.2, 0, 2]); return at;
})();
export function lightsGeometry() {
  const pos = [], uv = [], idx = []; for (const [x, y, z, r, k] of LIGHTS) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { if (a === -1 && b === -1) { const o = pos.length / 3; idx.push(o, o + 1, o + 2, o, o + 2, o + 3); } pos.push(x, y, z); uv.push(a, b, r, k); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('spot', new THREE.Float32BufferAttribute(uv, 4)); g.setIndex(idx); return g;
}
export function lightsMaterial(uLit) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uLit }, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
    vertexShader: `attribute vec4 spot; varying vec2 vP; varying float vK; varying float vI; void main() { vP = spot.xy; vK = spot.w; vec4 at = vec4(position, 1.0); if (spot.w > 1.5) at.xz += spot.xy * vec2(2.3, 6.2); vec4 p = modelViewMatrix * instanceMatrix * at; vec3 f = normalize((modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, spot.w > 0.5 ? -1.0 : 1.0, 0.0)).xyz);
      float to = dot(f, normalize(-p.xyz)); vI = spot.w > 1.5 ? 1.0 - smoothstep(70.0, 130.0, -p.z) : smoothstep(-0.05, 0.35, to) * (0.35 + 0.65 * to * to); if (spot.w < 1.5) { p.xy += spot.xy * spot.z * (1.0 + 0.012 * -p.z) * (0.6 + 0.5 * max(to, 0.0)); p.xyz -= normalize(p.xyz) * 0.12; } gl_Position = projectionMatrix * p; }`,
    fragmentShader: 'varying vec2 vP; varying float vK; varying float vI; uniform float uLit; void main() { float k = max(0.0, 1.0 - length(vP)); vec3 c = vK > 1.5 ? vec3(0.5, 0.45, 0.34) * k * k * (1.4 - 0.5 * vP.y) : (vK > 0.5 ? vec3(1.0, 0.05, 0.02) : vec3(1.0, 0.93, 0.78)) * (0.28 * k * k + 1.5 * smoothstep(0.74, 0.9, k)); gl_FragColor = vec4(c * vI * uLit, 1.0); }' });
}

// how far over a bridge, 0..1, and whether it is on it at all
const share = (r, x, z) => { const a = r.pts[0], b = r.pts.at(-1), dx = b[0] - a[0], dz = b[1] - a[1]; return ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1); }, onDeck = (r, x, z) => { const t = share(r, x, z); return t >= 0 && t <= 1; };
const F = new THREE.Vector3(), X = new THREE.Vector3(), U = new THREE.Vector3(), Q = {}, A = {}, B = {};
export class Traffic {
  // o: { roads: Roads, ground(x, z) -> m or null, yard, left, look(key) -> { kind, tint, bikes }, parked(x, z, r) -> a parked car near there or null }
  constructor(o) { this.o = o; this.reset(); }
  reset() { this.lines = null; this.of = null; this.near = null; this.paths = new Map(); this.state = new Map(); this.cars = []; this.clock = null; this.hoot = null; }
  // the lines that come near you, laid out one a frame
  lay(x, z) {
    const L = this.o.roads.list; if (this.of !== L || this.count !== L.length) { const yards = this.of === L; this.count = L.length; if (!yards) { this.reset(); this.of = L; this.count = L.length; } if (yards && this.lines) return; this.lines = linesOf(L, this.o.roads.index); if (this.o.shut) this.lines = this.lines.filter((l) => !shutFor(l, this.o.shut)); this.near = null; return; }
    if (!this.near || Math.hypot(this.near.x - x, this.near.z - z) > 60) { const N = TRAFFIC.NEAR; this.near = { x, z, a: this.lines.filter((l) => x > l.x0 - N && x < l.x1 + N && z > l.z0 - N && z < l.z1 + N) }; }
    for (const l of this.near.a) if (!this.paths.has(l)) { this.paths.set(l, [false, true].map((b) => pathOf(l, b, this.o.left, this.o.yard))); return; }
  }
  // t: s on the wall's clock; riders: [{ x, z, vx, vz, me }]; q: the graphics. Returns the cars: { x, y, z, yaw, m, v, kind, tint, bikes, key }
  update(dt, t, x, z, riders, q = 'low') {
    this.hoot = null; if (!this.o.roads.list.length) { this.cars.length = 0; return this.cars; } this.lay(x, z); if (!this.near) return this.cars;
    this.clock = this.clock == null || Math.abs(this.clock + dt - t) > 0.5 ? t : this.clock + dt + (t - this.clock - dt) * 0.02;   // (evenly, not in the steps of the wall's clock)
    const see = TRAFFIC.SEE[q] || TRAFFIC.SEE.low, now = [], seen = new Set();
    for (const l of this.near.a) { const P = this.paths.get(l); if (P) for (const p of P) { const C = carsAt(p, this.clock); for (const s of this.state.values()) if (s.p === p && s.lag > 0 && !C.some((c) => c.k === s.k)) C.push({ k: s.k, t: since(p, s.k, this.clock) }); /* (held up for longer than its way takes) */ for (const c of C) {
      const key = `${p.seed}:${c.k}`, was = this.state.get(key), at = place(p, c.t - (was ? was.lag : 0), Q); if (!at || Math.hypot(at.x - x, at.z - z) > see + (was ? 30 : 0)) continue; let s = was;
      if (!s) { s = { key, p, k: c.k, lag: 0, rate: 1, side: 0, wait: 0, held: 0, order: lot(p.seed ^ (c.k | 0), 3), ...this.o.look(p.seed ^ Math.imul(c.k | 0, 2654435761)) }; this.state.set(key, s); } s.t = c.t; s.x = at.x; s.z = at.z; s.s = at.s; s.v0 = at.v; s.i = at.i; seen.add(key); now.push(s);
    } } }
    for (const k of this.state.keys()) if (!seen.has(k)) this.state.delete(k);
    for (const s of now) { onPath(s.p, s.s, A); s.dx = A.dx; s.dz = A.dz; s.x += -A.dz * s.side; s.z += A.dx * s.side; }
    if (dt > 0) for (const s of now) this.drive(s, now, riders, Math.min(dt, 0.1));
    const cars = []; for (const s of now) if (this.stand(s)) cars.push(s); return this.cars = cars;
  }
  // how fast it may go on with what is in front of it. a rider with `to`: a line across the road that only holds up who comes along `to` and is not over it yet (a railway's lights)
  drive(s, cars, riders, dt) {
    const L = CARS[s.kind].L / 2, v = s.v0 * s.rate, D = v * v / (2 * 4) + 5 + TRAFFIC.GAP; let gap = Infinity, by = null, side = 0;
    const near = cars.filter((c) => { if (c === s) return false; const dx = c.x - s.x, dz = c.z - s.z; if (Math.hypot(dx, dz) > D + L + 6) return false; const on = c.dx * s.dx + c.dz * s.dz; if (on < -0.4) return false; const ahead = dx * s.dx + dz * s.dz > 0; if (on <= 0.6 && s.held > 0) return false; return on > 0.6 ? ahead && (dx * c.dx + dz * c.dz > 0 || c.order < s.order) : c.order < s.order; });
    const nose = onPath(s.p, Math.min(s.p.S[s.p.n - 1], s.s + L), A), lines = riders.filter((r) => r.to && r.to[0] * s.dx + r.to[1] * s.dz > 0.3 && (nose.x - r.x) * r.to[0] + (nose.z - r.z) * r.to[1] < 0.2);
    for (let d = 0; d < D + 3; d += 3) {
      onPath(s.p, Math.min(s.p.S[s.p.n - 1], s.s + L + d), B); const bx = B.x - B.dz * s.side, bz = B.z + B.dx * s.side, soon = Math.min(1.2, d / Math.max(v, 2));
      for (const r of lines) { const over = (bx - r.x) * r.to[0] + (bz - r.z) * r.to[1]; if (d < gap && over > 0 && Math.abs((bz - r.z) * r.to[0] - (bx - r.x) * r.to[1]) < r.r) { gap = Math.max(0, d - over); by = r; } }
      for (const r of riders) if (!r.to) for (const k of [0, soon]) if (d < gap && Math.hypot(r.x + (r.vx || 0) * k - bx, r.z + (r.vz || 0) * k - bz) < 1.75) { gap = d; by = r; }
      for (const c of near) { const l = CARS[c.kind].L / 2 - 0.8; for (const e of [-l, 0, l]) if (d < gap && Math.hypot(c.x + c.dx * e - bx, c.z + c.dz * e - bz) < 1.9) { gap = d; by = c; } }
    }
    // round the ones that are parked at the kerb
    if (this.o.parked) { const sg = this.o.left ? 1 : -1; for (const d of [-1, 0, 1, 2, 3, 4]) { onPath(s.p, Math.max(0, Math.min(s.p.S[s.p.n - 1], s.s + d * 3.5)), B); const c = this.o.parked(B.x, B.z, 2.6); if (c) { const off = (c.x - B.x) * -B.dz + (c.z - B.z) * B.dx, need = 0.95 + CARS[c.kind].W / 2 + 0.3; if (off * -sg > -0.6) side = sg > 0 ? Math.max(side, off + need) : Math.min(side, off - need); } } }
    s.side += Math.max(-1.6 * dt, Math.min(1.6 * dt, Math.max(-2.2, Math.min(2.2, side)) - s.side)) * Math.min(1, v / 4 + 0.05);
    const want = Math.min(gap < Infinity ? Math.sqrt(Math.max(0, 2 * 3.2 * (gap - TRAFFIC.GAP))) : Infinity, s.v0 * (s.lag > 0.05 ? 1.12 : 1)), u = Math.max(v - TRAFFIC.STOP * dt, Math.min(v + 2.4 * dt, want)); s.braking = u < v - 0.5 * dt; s.rate = Math.max(0, Math.min(1.12, u / s.v0)); if (gap === Infinity && s.lag <= 0.05 && s.rate > 1) s.rate = 1;
    s.lag = Math.max(0, s.lag + dt * (1 - s.rate)); s.v = s.v0 * s.rate; if (s.held > 0) s.held -= dt; if (s.v < 0.3 && by) { s.wait += dt; if (by.kind && by.dx * s.dx + by.dz * s.dz <= 0.6 && s.wait > TRAFFIC.WAIT) { s.held = 3; s.wait = 0; } if (by.me && s.wait > TRAFFIC.HOOT) { this.hoot = s; s.wait = -5; } } else if (s.v > 2) s.wait = 0;
  }
  // on its wheels: how high and how it leans there. false while the ground isn't in
  stand(s) {
    const G = this.o.ground, C = CARS[s.kind], h = C.L * 0.3, r = s.p.r[s.i], lift = ROAD.LIFT + (r.rank || 0), last = s.p.n - 1, up = (d, o) => { onPath(s.p, Math.max(0, Math.min(s.p.S[s.p.n - 1], s.s + d)), o); o.x -= o.dz * s.side; o.z += o.dx * s.side; const k = (s.s + d) / s.p.S[last] * last, on = [Math.floor(k) - 1, Math.floor(k), Math.ceil(k), Math.ceil(k) + 1].map((i) => s.p.r[Math.max(0, Math.min(last, i))]).find((q) => q.bridge && onDeck(q, o.x, o.z)); if (on) wood = true; return o.y = on ? this.deck(on, o.x, o.z) : G(o.x, o.z); };
    let wood = false; const f = up(h, A), b = up(-h, B), to = steerFor(s.kind, Math.atan2(A.dx, A.dz) - Math.atan2(B.dx, B.dz), 2 * h); if (f == null || b == null) return false; const l = Math.hypot(A.x - B.x, A.z - B.z) || 1; F.set((A.x - B.x) / l, (f - b) / l, (A.z - B.z) / l); s.yaw = Math.atan2(F.x, F.z); s.x = (A.x + B.x) / 2; s.z = (A.z + B.z) / 2;
    let t = 0; if (!wood) { const p = G(s.x + F.z * 0.8, s.z - F.x * 0.8), q = G(s.x - F.z * 0.8, s.z + F.x * 0.8); if (p == null || q == null) return false; t = Math.max(-0.25, Math.min(0.25, (p - q) / 1.6)); } s.roll = s.roll == null ? t : s.roll + (t - s.roll) * 0.2; X.set(F.z, s.roll, -F.x); F.normalize(); U.crossVectors(F, X).normalize(); X.crossVectors(U, F);
    const T = s.turn ||= [0, to, 0]; T[0] = (s.s / C.wheel) % (Math.PI * 2); T[1] += (to - T[1]) * 0.15; T[2] += ((s.braking || s.v < 0.3 ? 1 : 0) - T[2]) * 0.3;
    s.y = (f + b) / 2 + lift; s.m = (s.m || new THREE.Matrix4()).makeBasis(X, U, F).setPosition(s.x, s.y, s.z); return true;
  }
  // a road's bridge is straight between its ends (roadMesh)
  deck(r, x, z) { const P = r.pts, a = P[0], b = P.at(-1), G = this.o.ground, ya = G(a[0], a[1]), yb = G(b[0], b[1]); if (ya == null || yb == null) return null; return ya + (yb - ya) * share(r, x, z) + 0.3; }
  hit(x, y, z, tall = 0.8) { for (const c of this.cars) { const dx = x - c.x, dz = z - c.z, C = CARS[c.kind]; if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue; const s = Math.sin(c.yaw), k = Math.cos(c.yaw); if (Math.abs(dx * s + dz * k) < C.L / 2 && Math.abs(dx * k - dz * s) < C.W / 2 && y > c.y - 0.5 && y < c.y + C.H * tall) return c; } return null; }
}
