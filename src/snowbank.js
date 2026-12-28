// The banks a snowplough leaves: along both edges of every cleared road, a ridge of thrown-up snow, lumpy, steep and dirty towards the
// tarmac, running out softly behind; lower and narrower on a town's kerb, so that there is room to walk; open where a side street, a
// drive, a path to a door, a trail or a creek comes in. Laid out from the map alone, so everybody has the same one. Only there while snow lies.
// planBank and bankMesh are pure (tested); Snowbanks wires them to the world and three.js: all those near you are one draw call.
import * as THREE from '../vendor/three.module.min.js';
import { wettenAs, WET, WET_U } from './rain.js';
import { ROAD, roadEdges } from './roads.js';
import { lot } from './house-style.js';
import { swardTexture } from './sward.js';
import { SWARD } from './sward-paint.js';
import { PLOUGHED, SNOW_WHITE, v3 } from './winter.js';

export const BANK = {
  STEP: 1.1,                       // m between looks along the road
  HIGH: { motorway: 0.75, trunk: 0.7, primary: 0.6, secondary: 0.55, tertiary: 0.5, minor: 0.42, service: 0.28 }, VARY: [0.55, 1.2],   // m, and how much of that from place to place
  KERB: 0.62, GUTTER: 0.2,         // on a pavement: this much of it, across and up, and so far out in the road that the kerb is buried (m)
  SHAPE: [[-0.12, -0.12], [0.06, 0.5], [0.27, 1], [0.52, 0.86], [0.88, 0.36], [1.3, -0.12]],   // across it, from the tarmac: m out, share of its height
  LUMP: [0.07, 0.22],              // clods: how far a point is shifted across (m), and up or down (share)
  TAPER: 0.32,                     // how steeply it ends at an opening, m up for each m along
  LEAST: 0.1, R: { low: 100, medium: 150, high: 210 }, MOVE: 26,
};
const CLASSES = new Set(Object.keys(BANK.HIGH));
// smooth noise along a road, 0..1
const along = (s, id, k) => { const i = Math.floor(s), t = s - i, q = t * t * (3 - 2 * t); return lot((id * 7919 + i) | 0, k) * (1 - q) + lot((id * 7919 + i + 1) | 0, k) * q; };
// how high it is s m along a road on that side (0 or 1), before anything opens it
export const bankHigh = (cls, id, s, side) => { const [a, b] = BANK.VARY; return (BANK.HIGH[cls] || 0) * (a + (b - a) * (0.65 * along(s / 9, id, 91 + side) + 0.35 * along(s / 2.3, id, 93 + side))); };
// The banks of one road (a piece as layRoads makes them) -> [{ sd, at: [{ x, z: the tarmac's edge, ox, oz: away from the road, s, h: m high, k: 1 or KERB }] }].
// at: { free(x, z, road, s): nothing of the map in the way there, paved(x, z): is a pavement there }. A few metres at a time
export function* bankPlanning(r, at) {
  const out = []; if (!CLASSES.has(r.cls) || !r.paved || r.bridge || r.lot || r.yard) return out;
  const hw = r.w / 2, E = roadEdges(r), S = []; for (let i = 0; i < E.length; i++) { const b = E[i], q = { x: b.x, z: b.z, ox: (b.lx - b.x) / hw, oz: (b.lz - b.z) / hw, s: b.s }; if (i) { const a = S[S.length - 1], m = Math.max(1, Math.ceil((q.s - a.s) / BANK.STEP)); for (let j = 1; j < m; j++) { const t = j / m, o = {}; for (const k in a) o[k] = a[k] + (q[k] - a[k]) * t; S.push(o); } } S.push(q); }
  for (const sd of [1, -1]) {
    const L = []; for (let i = 0; i < S.length; i++) {
      if (at.survey) yield* at.survey(S[i].x + S[i].ox * sd * (hw + 0.6), S[i].z + S[i].oz * sd * (hw + 0.6));
      const p = S[i], ox = p.ox * sd, oz = p.oz * sd, x = p.x + ox * hw, z = p.z + oz * hw, on = at.paved(x + ox * 0.6, z + oz * 0.6), k = on ? BANK.KERB : 1, o = { x, z, ox, oz, s: p.s, k, h: 0 };
      if (at.free(x + ox * 0.35, z + oz * 0.35, r, p.s) && at.free(x + ox * 1.1 * k, z + oz * 1.1 * k, r, p.s)) o.h = bankHigh(r.cls, r.id | 0, p.s, sd > 0 ? 0 : 1) * k;
      // the inside of a bend too tight for it
      if (i) { const q = S[i - 1], X = (a, w) => a.x + a.ox * sd * w, Z = (a, w) => a.z + a.oz * sd * w, w = hw + 1.3; if ((X(p, w) - X(q, w)) * (p.x - q.x) + (Z(p, w) - Z(q, w)) * (p.z - q.z) <= 0) o.h = 0; }
      L.push(o); if (i % 8 === 7) yield;
    }
    // it comes down to nothing at an opening and where the road ends (not where the next piece of it goes on)
    let low = r.pre ? 9 : 0; for (let i = 0; i < L.length; i++) { if (i) low += (L[i].s - L[i - 1].s) * BANK.TAPER; low = L[i].h = Math.min(L[i].h, low); } low = r.post ? 9 : 0; for (let i = L.length - 1; i >= 0; i--) { if (i < L.length - 1) low += (L[i + 1].s - L[i].s) * BANK.TAPER; low = L[i].h = Math.min(L[i].h, low); }
    for (let i = 0; i < L.length;) { if (!L[i].h) { i++; continue; } const a = Math.max(0, i - 1); while (i < L.length && L[i].h) i++; const run = L.slice(a, Math.min(L.length, i + 1)); if (run.some((o) => o.h > BANK.LEAST)) out.push({ sd, id: r.id | 0, at: run }); }
  }
  return out;
}
export function planBank(r, at) { const w = bankPlanning(r, at); for (;;) { const n = w.next(); if (n.done) return n.value; } }
// how high it stands at (x, z) between two of its points, m; 0 off it
export function bankAt(p, q, x, z) {
  const dx = q.x - p.x, dz = q.z - p.z, L2 = dx * dx + dz * dz; if (L2 < 1e-6) return 0; const t = ((x - p.x) * dx + (z - p.z) * dz) / L2; if (t < 0 || t > 1) return 0;
  const m = (k) => p[k] + (q[k] - p[k]) * t, u = ((x - p.x - dx * t) * m('ox') + (z - p.z - dz * t) * m('oz') + (p.k < 1 ? BANK.GUTTER : 0)) / p.k, S = BANK.SHAPE;
  for (let c = 1; c < S.length; c++) if (u >= S[c - 1][0] && u < S[c][0]) return Math.max(0, S[c - 1][1] + (S[c][1] - S[c - 1][1]) * (u - S[c - 1][0]) / (S[c][0] - S[c - 1][0])) * m('h'); return 0;
}
export const bankGeo = () => ({ pos: [], nor: [], bk: [], ix: [] });
// a plan's ridges into g; false while some of the ground is not in. stand(x, z): m, what it lies on. bk: m over that (it grows with the snow), 0 the tarmac's side .. 1 behind, share of its height
export function bankMesh(plan, stand, g) {
  const C = BANK.SHAPE.length, all = []; for (const p of plan) {
    const V = []; for (let i = 0; i < p.at.length; i++) {
      const a = p.at[i], back = a.k < 1 ? BANK.GUTTER : 0, y0 = stand(a.x - a.ox * (0.1 + back), a.z - a.oz * (0.1 + back)), y1 = stand(a.x + a.ox * 0.6 * a.k, a.z + a.oz * 0.6 * a.k), y2 = stand(a.x + a.ox * 1.3 * a.k, a.z + a.oz * 1.3 * a.k); if (y0 == null || y1 == null || y2 == null) return false;
      for (let c = 0; c < C; c++) {
        const [u, v] = BANK.SHAPE[c], n = (p.id * 131 + Math.round(a.s * 10) * 7 + c + (p.sd > 0 ? 0 : 3)) | 0, foot = c === 0 || c === C - 1, w = (u + (foot ? 0 : (lot(n, 95) - 0.5) * 2 * BANK.LUMP[0])) * a.k * (0.45 + 0.55 * Math.min(1, a.h / (0.35 * a.k))) - back, t = w / (0.6 * a.k), y = t < 1 ? y0 + (y1 - y0) * Math.max(0, t) : y1 + (y2 - y1) * Math.min(1, (t - 1) / (0.7 / 0.6));
        V.push([a.x + a.ox * w, y, a.z + a.oz * w, foot ? v : v * a.h * (1 + (lot(n, 96) - 0.5) * 2 * BANK.LUMP[1]), c / (C - 1), Math.max(0, v)]);
      }
    }
    all.push(V);
  }
  plan.forEach((p, q) => {
    const V = all[q], n = p.at.length, o = g.pos.length / 3, P = (i, c) => { const v = V[Math.min(n - 1, Math.max(0, i)) * C + Math.min(C - 1, Math.max(0, c))]; return [v[0], v[1] + v[3], v[2]]; };
    for (let i = 0; i < n; i++) for (let c = 0; c < C; c++) {
      const v = V[i * C + c], a = P(i + 1, c), b = P(i - 1, c), d = P(i, c + 1), e = P(i, c - 1), ax = a[0] - b[0], ay = a[1] - b[1], az = a[2] - b[2], bx = d[0] - e[0], by = d[1] - e[1], bz = d[2] - e[2];
      let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const l = (Math.hypot(x, y, z) || 1) * (y < 0 ? -1 : 1); g.pos.push(v[0], v[1], v[2]); g.nor.push(x / l, y / l, z / l); g.bk.push(v[3], v[4], v[5]);
      if (i && c) { const m = o + i * C + c, k = m - C; if (p.sd < 0) g.ix.push(k - 1, m - 1, k, k, m - 1, m); else g.ix.push(k - 1, k, m - 1, m - 1, k, m); }
    }
  });
  return true;
}
export function bankMaterial() {
  const m = new THREE.MeshLambertMaterial(), f = (v) => v.toFixed(4);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.wetP = WET_U; sh.uniforms.swardMap = { value: swardTexture() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 bk; varying vec2 vBk; varying vec2 vAt; uniform vec4 wetP;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += bk.x * wetP.w; vBk = bk.yz; vAt = position.xz;');
    // clods of it, lit as the sun stands (the painted earth's own relief, src/sward-paint.js), and what tyres have thrown on the side to the road
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vBk; varying vec2 vAt; uniform sampler2D swardMap;').replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec4 e1 = texture2D(swardMap, vAt * ${f(1 / SWARD.M)}), e2 = texture2D(swardMap, vAt * ${f(0.43 / SWARD.M)} + 0.37); float clod = mix(e1.g, 0.5, 0.5 * e1.a) - 0.5, big = mix(e2.g, 0.5, 0.5 * e2.a) - 0.5;
        float road = 1.0 - smoothstep(0.1, 0.5, vBk.x), dirt = road * (1.0 - 0.75 * vBk.y) * smoothstep(-0.16, 0.1, big + 0.5 * clod);
        diffuseColor.rgb = mix(${SNOW_WHITE} * (0.9 + 0.1 * vBk.y), ${v3(PLOUGHED.GREY)}, 0.75 * dirt) * (1.0 + 0.9 * clod + 0.9 * big);
      }`);
  };
  m.customProgramCacheKey = () => 'dl-bank-1'; return wettenAs(m, 'soil', 0, 'snow');
}
export class Snowbanks {
  // o: { roads: Roads, ground(x, z) -> m or null, deck(x, z): a generator, m the pavement there stands over the ground, free(x, z, road, s) }
  constructor(root, o) { this.root = root; this.o = o; this.plans = new Map(); this.cells = new Map(); this.mesh = this.mat = this.work = this.here = null; this.wait = 0; this.setQuality('low'); }
  setQuality(name) { const q = BANK.R[name] ? name : 'low'; if (q !== this.q) { this.q = q; this.here = null; } }
  // new houses, roads or trails
  set() { this.plans = new Map(); this.cells = new Map(); this.work = this.here = null; this.wait = 0; this.off(); }
  // built: how many houses stand (a path leads to a door once there is one)
  update(x, z, built = 0) {
    if (this.mesh) this.mesh.visible = WET[3] > 0.05; if (WET[3] <= 0.05 || this.work) return;
    if (built !== this.built && performance.now() > (this.again || 0)) { this.built = built; this.again = performance.now() + 5000; this.plans = new Map(); this.cells = new Map(); this.here = null; }
    if (this.here && Math.hypot(x - this.here[0], z - this.here[1]) < BANK.MOVE && !(this.wait && performance.now() > this.wait)) return;
    this.here = [x, z]; this.wait = 0; this.work = this.make(x, z);
  }
  // how much snow a rider at (x, z) is in, m (as laid out, without its clods); 0 where no bank is planned yet
  at(x, z) {
    const I = this.o.roads.index, C = 8, i = Math.floor(x / C), j = Math.floor(z / C), k = i * 65536 + j; if (!I || !this.plans.size) return 0; let a = this.cells.get(k);
    if (!a) { a = []; let whole = true; const cx = (i + 0.5) * C, cz = (j + 0.5) * C, R = C * 0.71 + 2.5; for (const r of I.near(cx, cz, R)) { const P = this.plans.get(r); if (!P) { if (CLASSES.has(r.cls) && !r.yard) whole = false; continue; } for (const p of P) for (let n = 1; n < p.at.length; n++) if (Math.hypot(p.at[n].x - cx, p.at[n].z - cz) < R) a.push([p.at[n - 1], p.at[n]]); } if (whole) this.cells.set(k, a); }
    let most = 0; for (const [p, q] of a) most = Math.max(most, bankAt(p, q, x, z)); return most;
  }
  tick() { if (this.work && this.work.next().done) this.work = null; }
  *make(x, z) {
    const R = BANK.R[this.q], g = bankGeo(), P = this.plans, ground = this.o.ground; let t0 = performance.now(), all = true; const rest = () => performance.now() - t0 > 0.6;
    for (const r of this.o.roads.list) {
      if (!CLASSES.has(r.cls) || r.yard) continue; const m = r.pts[r.pts.length >> 1]; if (Math.hypot(m[0] - x, m[1] - z) > R + ROAD.PIECE / 2) continue;
      if (!P.has(r)) { const w = bankPlanning(r, this.o); let n; while (!(n = w.next()).done) if (rest()) { yield; t0 = performance.now(); } P.set(r, n.value); }
      // (only what is near: a piece of road is long)
      const plan = []; for (const p of P.get(r)) { let a = -1; for (let i = 0; i <= p.at.length; i++) { const on = i < p.at.length && Math.hypot(p.at[i].x - x, p.at[i].z - z) < R; if (on && a < 0) a = i; else if (!on && a >= 0) { if (i - a > 1) plan.push({ ...p, at: p.at.slice(a, i) }); a = -1; } } }
      if (plan.length && !bankMesh(plan, (u, v) => { const y = ground(u, v); return y == null ? null : y + Math.max(this.o.on(u, v), 0); }, g)) all = false; if (rest()) { yield; t0 = performance.now(); }
    }
    yield; this.off();
    if (g.ix.length) { const G = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'bk']) G.setAttribute(k, new THREE.Float32BufferAttribute(g[{ position: 'pos', normal: 'nor', bk: 'bk' }[k]], 3)); G.setIndex(g.ix); G.computeBoundingSphere(); this.mesh = new THREE.Mesh(G, this.mat ||= bankMaterial()); this.mesh.name = 'snowbanks'; this.mesh.receiveShadow = true; this.root.add(this.mesh); }
    if (!all) this.wait = performance.now() + 1500;
  }
  off() { if (this.mesh) { this.root.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; } }
  dispose() { this.set(); if (this.mat) this.mat.dispose(); }
}
