// Pavements: where a road runs between the houses of a town, a kerb and a strip to walk on beside it, slabs in the New World, small
// paving stones in the old one; in the middle of a town all the way to the houses' fronts. Laid out from the map alone (src/roads.js, src/buildings.js, src/trades.js), so everybody has the same;
// lowered where a drive or a side street comes in, left out where a house, a trail or water is in the way.
// planPavement is pure (tested); Pavements wires it to the world and three.js: all those near you are one draw call.
import * as THREE from '../vendor/three.module.min.js';
import { wettenAs } from './rain.js';
import { ROAD, roadEdges, tarTexture } from './roads.js';
import { SNOW_PAVE } from './winter.js';
import { lot } from './house-style.js';

export const PAVE = {
  WIDE: [1.7, 1.15], KERB: 0.11, EDGE: 0.16,    // m: how wide (the second where there is less room), how high over the road, the kerbstone's own width
  GUTTER: 0.27, FRONT: 7.5, COL: 1.8,            // the gutter stones at the kerb's foot; how far off a house's front may be to be paved up to; a wide one follows the ground every so many m
  STEP: 2.5, RUN: 16, GAP: 9, RAMP: 1.4,        // m between looks, the shortest one laid, a hole that is closed, how long it takes to go down
  TOWN: { CELL: 40, HOUSES: 11, TRADES: 2, BOTH: 3 },   // a square and the eight round it: this many houses or shops make a town; with so many shops both sides have one
  CLASSES: new Set(['primary', 'secondary', 'tertiary', 'minor']),
  R: { low: 200, medium: 300, high: 420 }, MOVE: 40, CELL: 8,
};
// how much of a town it is there. houses: { outer, trades }
export function townOf(houses) {
  const C = PAVE.TOWN.CELL, m = new Map(), key = (i, j) => i * 8192 + j; for (const b of houses) { const k = key(Math.floor(b.outer[0][0] / C), Math.floor(b.outer[0][1] / C)); let c = m.get(k); if (!c) m.set(k, (c = [0, 0])); c[0]++; c[1] += b.trades ? b.trades.length : 0; }
  return (x, z) => { const i = Math.floor(x / C), j = Math.floor(z / C); let n = 0, t = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const c = m.get(key(i + a, j + b)); if (c) { n += c[0]; t += c[1]; } } return t >= PAVE.TOWN.BOTH ? 2 : n >= PAVE.TOWN.HOUSES || t >= PAVE.TOWN.TRADES ? 1 : 0; };
}
// The pavements of one road (a piece as layRoads makes them) -> [{ sd: side, at: [{ x, z: the kerb's face, ox, oz: away from the road, s: m along, w: how wide, k: 0 level with the road .. 1 }] }].
// at: { town(x, z) -> 0..2, yard(x, z) -> 0..2 (Buildings.yard), free(x, z, road): nothing of the map or the trails there, house(x, z) }
export function planPavement(r, at) { const w = planning(r, at); for (;;) { const n = w.next(); if (n.done) return n.value; } }
// ... a few metres at a time
export function* planning(r, at) {
  const out = []; if (!PAVE.CLASSES.has(r.cls) || !r.paved || r.bridge || r.lot || r.yard) return out; const hw = r.w / 2, E = roadEdges(r), S = [];
  for (let i = 0; i < E.length; i++) { const b = E[i], q = { x: b.x, z: b.z, ox: (b.lx - b.x) / hw, oz: (b.lz - b.z) / hw, s: b.s }; if (i) { const a = S[S.length - 1], m = Math.max(1, Math.ceil((q.s - a.s) / PAVE.STEP)); for (let j = 1; j < m; j++) { const t = j / m, o = {}; for (const k in a) o[k] = a[k] + (q[k] - a[k]) * t; S.push(o); } } S.push(q); }
  const one = lot(r.id | 0, 71) < 0.5 ? 1 : -1;
  for (const sd of [1, -1]) {
    const L = [], look = (p, i) => {
      const ox = p.ox * sd, oz = p.oz * sd, o = { x: p.x + ox * hw, z: p.z + oz * hw, ox, oz, s: p.s, w: 0, k: 1, blocked: false }, X = (d) => p.x + ox * (hw + d), Z = (d) => p.z + oz * (hw + d), town = at.town(o.x, o.z), W = PAVE.WIDE[0];
      // the inside of a bend too tight for it
      if (i) { const q = S[i - 1], ax = p.x + ox * (hw + W) - q.x - q.ox * sd * (hw + W), az = p.z + oz * (hw + W) - q.z - q.oz * sd * (hw + W); if (ax * (p.x - q.x) + az * (p.z - q.z) <= 0) { o.blocked = true; return o; } }
      if (!at.free(X(0.12), Z(0.12), r, p.s)) { o.blocked = true; return o; } for (const w of PAVE.WIDE) if (at.free(X(w), Z(w), r, p.s) && at.free(X(w * 0.55), Z(w * 0.55), r, p.s)) { o.fit = w; break; } if (!o.fit) { o.blocked = true; return o; }
      if (town && (town > 1 || r.cls !== 'minor' || sd === one) && at.yard(X(1), Z(1)) > (r.cls === 'minor' && town < 2 ? 1 : 0)) o.w = o.fit;
      // in the middle of the town: up to the wall of the house, where nothing else is in between
      if (o.w && town > 1 && at.house) for (let d = W; d <= PAVE.FRONT; d += 0.5) { if (at.house(X(d), Z(d))) { o.front = d + 0.1; break; } if (!at.free(X(d), Z(d), r, p.s)) break; o.open = d; }
      return o;
    };
    for (let i = 0; i < S.length; i++) { L.push(look(S[i], i)); if (i % 6 === 5) yield; }
    // between two fronts as deep as the nearer one; no wider than the bend lets it
    for (let i = 0; i < L.length; i++) if (L[i].w && !L[i].front && i && L[i - 1].front) { let j = i; while (j < L.length && L[j].w && !L[j].front) j++; if (j < L.length && L[j].front && L[j].s - L[i - 1].s < PAVE.GAP * 2) { const d = Math.min(L[i - 1].front, L[j].front); if (L.slice(i, j).every((o) => o.open >= d - 0.6)) for (let k = i; k < j; k++) L[k].front = d; } }
    for (const o of L) if (o.front && o.w) o.w = o.front;
    for (let i = 1; i < L.length; i++) { const a = L[i - 1], b = L[i], turn = a.ox * b.oz - a.oz * b.ox, D = Math.hypot(b.x - a.x, b.z - a.z), out = (b.ox - a.ox) * (b.x - a.x) + (b.oz - a.oz) * (b.z - a.z); if (out < 0 && Math.abs(turn) > 1e-4) { const most = 0.8 * D * D / -out; for (const o of [a, b]) if (o.w > most) o.w = Math.max(Math.min(o.w, PAVE.WIDE[1]), most); } }
    // short holes between two houses are closed, short bits are left out
    for (let i = 0; i < L.length; i++) if (!L[i].w && i && L[i - 1].w) { let j = i; while (j < L.length && !L[j].w && !L[j].blocked) j++; if (j < L.length && !L[j].blocked && L[j].s - L[i - 1].s < PAVE.GAP * 2) for (let k = i; k < j; k++) L[k].w = L[k].fit; }
    for (let i = 0; i < L.length;) {
      if (!L[i].w) { i++; continue; } let j = i; while (j + 1 < L.length && L[j + 1].w) j++; const from = i === 0 && r.pre, to = j === L.length - 1 && r.post, run = L.slice(i, j + 1); i = j + 1; if (run.length < 2 || run[run.length - 1].s - run[0].s < (from || to ? 4 : PAVE.RUN)) continue;
      const end = (e) => { const [a, b] = e ? [run[run.length - 1], run[run.length - 2]] : [run[0], run[1]], D = Math.abs(b.s - a.s), t = Math.min(0.9, PAVE.RAMP / D), m = {}; for (const k of ['x', 'z', 'ox', 'oz', 's', 'w']) m[k] = a[k] + (b[k] - a[k]) * t; m.k = 1; a.k = 0; run.splice(e ? run.length - 1 : 1, 0, m); }; if (!from) end(0); if (!to) end(1);
      // where it goes from narrow to deep it does so at once
      for (let k = run.length - 1; k > 0; k--) { const a = run[k - 1], b = run[k]; if (Math.abs(a.w - b.w) < 1.2 || b.s - a.s < 0.2) continue; const mid = (t, w) => { const m = {}; for (const q of ['x', 'z', 'ox', 'oz', 's', 'k']) m[q] = a[q] + (b[q] - a[q]) * t; m.w = w; return m; }; run.splice(k, 0, mid(0.49, a.w), mid(0.51, b.w)); }
      out.push({ sd, up: r.rank || 0, at: run.map(({ x, z, ox, oz, s, w, k }) => ({ x, z, ox, oz, s, w, k })) });
    }
  }
  return out;
}
// the top of the pavement u m from the kerb's face, m; null while the ground there is not in
export function deck(a, u, ground, lift = ROAD.LIFT) {
  const y0 = ground(a.x, a.z), y = u ? ground(a.x + a.ox * u, a.z + a.oz * u) : y0; if (y0 == null || y == null) return null; const h = lift + 0.045 + PAVE.KERB * a.k; return u ? Math.max(y + Math.max(0.04, h * (1 - 0.3 * u)), y0 + h - 0.2 * u) : y0 + h;   // (down to the lawn behind; and it doesn't go down a bank)
}
// how high the pavement between two of its points stands at (x, z), m, or null off it
export function deckAt(a, b, x, z, ground) {
  const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz; if (L2 < 1e-6) return null; const t = ((x - a.x) * dx + (z - a.z) * dz) / L2; if (t < -0.02 || t > 1.02) return null;
  const u = (x - a.x - dx * t) * (a.ox + (b.ox - a.ox) * t) + (z - a.z - dz * t) * (a.oz + (b.oz - a.oz) * t); if (u < 0 || u > a.w + (b.w - a.w) * t) return null; const p = deck(a, Math.min(u, a.w), ground), q = deck(b, Math.min(u, b.w), ground); return p == null || q == null ? null : p + (q - p) * t;
}
export const paveGeo = () => ({ pos: [], nor: [], pv: [], ix: [] });
// a plan's strips into g; false while some of the ground is not in. pv: m along, m from the kerb's face, how wide, the road's number
export function paveMesh(plan, ground, g, lift = ROAD.LIFT) {
  const P = [], N = [], V = [], I = []; for (const p of plan) {
    const o = P.length / 3, C = Math.max(1, Math.ceil((Math.max(...p.at.map((a) => a.w)) - 0.6) / PAVE.COL)), row = C + 9; for (let i = 0; i < p.at.length; i++) {
      const a = p.at[i], end = !a.k && (i === 0 || i === p.at.length - 1), f = [-a.ox, 0.25, -a.oz], b = [a.ox, 0.4, a.oz], y0 = ground(a.x, a.z), g0 = ground(a.x - a.ox * PAVE.GUTTER, a.z - a.oz * PAVE.GUTTER), H = []; if (y0 == null || g0 == null) return false;
      for (let c = 0; c <= C; c++) { let y = deck(a, a.w * c / C, ground, lift); if (y == null) return false; if (end && c) y -= lift * 0.7; H.push(y); }
      const put = (u, y, n) => { const l = Math.hypot(...n); P.push(a.x + a.ox * u, y, a.z + a.oz * u); N.push(n[0] / l, n[1] / l, n[2] / l); V.push(a.s, u, a.w); }, G = PAVE.GUTTER, gut = lift + p.up + 0.02;
      // the gutter, the kerb's face, the strip, and down into the ground behind
      put(-G, g0 + gut - 0.05, f); put(-G, g0 + gut, [0, 1, 0]); put(-G, g0 + gut, [0, 1, 0]); put(0, y0 + gut - 0.02, [0, 1, 0]); put(0, y0 + gut - 0.02, f); put(0, H[0], f);
      for (let c = 0; c <= C; c++) { const q = Math.max(0, c - 1), t = (H[Math.min(C, q + 1)] - H[q]) / (a.w / C); put(a.w * c / C, H[c], [-a.ox * t, 1, -a.oz * t]); }
      put(a.w, H[C], b); put(a.w + 0.12, Math.min(H[C] - 0.2, ground(a.x + a.ox * a.w, a.z + a.oz * a.w) - 0.15), b);
      if (i) for (let c = 0; c < row - 1; c++) { if (c === 1 || c === 3 || c === 5 || c === 6 + C) continue; const m = o + i * row + c, q = m - row; if (p.sd < 0) I.push(q, m, q + 1, q + 1, m, m + 1); else I.push(q, q + 1, m, m, q + 1, m + 1); }
    }
  }
  const o = g.pos.length / 3; for (const v of P) g.pos.push(v); for (const v of N) g.nor.push(v); for (const v of V) g.pv.push(v); for (const v of I) g.ix.push(o + v); return true;
}
export const PAVE_U = { slabs: { value: 0 } };   // 1: big concrete slabs, 0: small stones
export function paveMaterial() {
  const m = new THREE.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), f = (v) => v.toFixed(3);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tarMap = { value: tarTexture() }; sh.uniforms.slabs = PAVE_U.slabs;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 pv; varying vec3 vPv; varying float vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPv = pv; vUp = position.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPv; varying float vUp; uniform sampler2D tarMap; uniform float slabs;\nfloat joint(float x, float w, float px) { return (1.0 - smoothstep(w, w + px, abs(fract(x) - 0.5) < 0.5 ? 0.5 - abs(fract(x) - 0.5) : 0.0)) * clamp(w * 2.0 / px, 0.0, 1.0); }')
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec4 t = texture2D(tarMap, (vPv.xy + vec2(0.0, vUp)) * 0.31), w = texture2D(tarMap, vPv.xy * 0.043); float chip = t.r - 0.5, wear = w.b - 0.5;
        vec2 px = max(fwidth(vPv.xy), vec2(1e-4)); float kerb = 1.0 - smoothstep(${f(PAVE.EDGE)}, ${f(PAVE.EDGE)} + px.y, vPv.y);
        // stones laid in courses, every other one half a stone on; or one slab as long as it is wide
        vec2 size = mix(vec2(0.2, 0.1), vec2(1.5, 3.0), slabs), q = (vPv.xy - vec2(0.0, ${f(PAVE.EDGE)})) / size; float row = floor(q.y); q.x += 0.5 * mod(row, 2.0) * (1.0 - slabs);
        float gap = max(joint(q.x, 0.035 * mix(1.0, 0.25, slabs), px.x / size.x), joint(q.y, 0.07 * (1.0 - slabs) + 0.0001, px.y / size.y));
        float n = floor(q.x) + row * 57.0; vec3 h = fract(vec3(n, n * 0.37, n) * 0.1031); h += dot(h, h.yzx + 33.33); float each = fract((h.x + h.y) * h.z) - 0.5, near = 1.0 - smoothstep(0.3, 1.2, px.x / size.x);
        vec3 c = mix(vec3(0.26, 0.245, 0.225), vec3(0.345, 0.335, 0.31), slabs) * (1.0 + each * mix(0.4, 0.14, slabs) * near + chip * 0.5 + wear * 0.55); c *= 1.0 - gap * 0.55;
        // the kerbstones: paler, a metre each; dirt lies against their foot
        vec3 k = vec3(0.4, 0.39, 0.37) * (1.0 + chip * 0.6 + wear * 0.3) * (1.0 - 0.6 * joint(vPv.x, 0.008, px.x)); c = mix(c, k, kerb); c *= mix(1.0, 0.8, kerb * smoothstep(${f(PAVE.EDGE - 0.04)}, ${f(PAVE.EDGE)}, vPv.y));
        // the gutter: three courses of setts, no two of one grey, or a pan of concrete; the kerb's foot is dirty
        vec2 s = vec2(vPv.x / 0.13, -vPv.y / ${f(PAVE.GUTTER / 3)}); s.x += 0.5 * mod(floor(s.y), 2.0); n = floor(s.x) + floor(s.y) * 57.0 + 7.0; h = fract(vec3(n, n * 0.37, n) * 0.1031); h += dot(h, h.yzx + 33.33); each = (fract((h.x + h.y) * h.z) - 0.5) * (1.0 - smoothstep(0.3, 1.2, px.x / 0.13));
        float gut = smoothstep(px.y, 0.0, vPv.y + 0.001) * step(vPv.y, -0.001); vec3 gc = mix(vec3(0.33, 0.325, 0.315) * (1.0 + 0.45 * each) * (1.0 - 0.6 * max(joint(s.x, 0.05, px.x / 0.13), joint(s.y, 0.07, px.y / ${f(PAVE.GUTTER / 3)}))), vec3(0.3, 0.295, 0.28) * (1.0 - 0.4 * joint(vPv.x / 3.0, 0.003, px.x / 3.0)), slabs) * (1.0 + chip * 0.7 + wear * 0.6);
        c = mix(c, gc * mix(0.62, 1.0, smoothstep(-0.02, -0.1, vPv.y)), gut);
        if (vPv.z < 2.5) c = mix(c, vec3(0.13, 0.12, 0.08), smoothstep(vPv.z - 0.25, vPv.z + 0.05, vPv.y + wear * 0.3 + chip * 0.2) * 0.75);   // moss and earth at the back
        // its back, where the land falls away from it: a wall of rough stones in courses, damp and mossy at its foot
        if (vPv.y > vPv.z + 0.004) {
          vec2 b = vec2(vPv.x / 0.42, vUp / 0.19), e = max(fwidth(b), vec2(1e-4)); float r = floor(b.y); b.x += 0.37 * r + 0.3 * sin(r * 2.4); float i = floor(b.x) + r * 31.0; vec3 g = fract(vec3(i, i * 0.37, i) * 0.1031); g += dot(g, g.yzx + 33.33);
          float one = fract((g.x + g.y) * g.z), far = smoothstep(0.35, 1.0, max(e.x, e.y)), mortar = max(joint(b.x, 0.03 + chip * 0.03, e.x), joint(b.y, 0.06 + chip * 0.05, e.y));
          c = mix(vec3(0.25, 0.235, 0.21), vec3(0.36, 0.345, 0.315), mix(one, 0.5, far)) * (1.0 + chip * 0.7 + wear * 0.7) * (1.0 - 0.5 * mix(mortar, 0.2, far)); c = mix(c, vec3(0.12, 0.13, 0.075), clamp(wear * 1.6 + 0.12, 0.0, 0.6));
        }
        diffuseColor.rgb = c;
      }`).replace('#include <alphamap_fragment>', `#include <alphamap_fragment>${SNOW_PAVE}`);
  };
  m.customProgramCacheKey = () => 'dl-pave-6'; return wettenAs(m, 'asphalt', 0);
}
export class Pavements {
  // o: { roads: Roads, ground(x, z) -> m or null, yard(x, z), free(x, z, road), house(x, z) }
  constructor(root, o) { this.root = root; this.o = o; this.plans = new Map(); this.cells = new Map(); this.town = () => 0; this.mesh = this.mat = this.work = this.here = null; this.setQuality('low'); }
  setQuality(name) { const q = PAVE.R[name] ? name : 'low'; if (q !== this.q) { this.q = q; this.here = null; } }
  // new houses, roads or trails
  set(houses) { this.drop(); this.town = townOf(houses); }
  plan(r) { let p = this.plans.get(r); if (!p) this.plans.set(r, (p = planPavement(r, { town: this.town, yard: this.o.yard, free: this.o.free, house: this.o.house }))); return p; }
  // is there a town close enough for its pavements to reach (x, z)? They run on past its edge: over a hole that is closed (GAP), and as wide as they are
  towny(x, z) { const D = PAVE.GAP + PAVE.FRONT + PAVE.CELL * 0.71; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (this.town(x + a * D, z + b * D)) return true; return false; }
  // the bits of pavement near a spot, by squares of CELL m
  near(x, z) {
    const C = PAVE.CELL, i = Math.floor(x / C), j = Math.floor(z / C), k = i * 65536 + j; let a = this.cells.get(k); if (a) return a; const I = this.o.roads.index, cx = (i + 0.5) * C, cz = (j + 0.5) * C, R = C * 0.71; a = [];
    if (I && this.towny(cx, cz)) for (const r of I.near(cx, cz, R + PAVE.FRONT + 0.5)) if (PAVE.CLASSES.has(r.cls) && !r.yard) for (const p of this.plan(r)) for (let n = 1; n < p.at.length; n++) { const u = p.at[n - 1], v = p.at[n]; if (Math.hypot((u.x + v.x) / 2 - cx, (u.z + v.z) / 2 - cz) < R + PAVE.STEP + Math.max(u.w, v.w)) a.push([u, v]); }
    this.cells.set(k, a); return a;
  }
  *planned(r) { if (!this.plans.has(r)) { const P = this.plans, p = yield* planning(r, { town: this.town, yard: this.o.yard, free: this.o.free, house: this.o.house }); if (P === this.plans) P.set(r, p); } return this.plans.get(r) || []; }
  // before at(x, z) is asked: every pavement planned that may reach it, a little at a time
  *surveyed(x, z) {
    const C = PAVE.CELL, i = Math.floor(x / C), j = Math.floor(z / C), I = this.o.roads.index, cx = (i + 0.5) * C, cz = (j + 0.5) * C; if (this.cells.has(i * 65536 + j) || !I || !this.towny(cx, cz)) return;
    for (const r of I.near(cx, cz, C * 0.71 + PAVE.FRONT + 0.5)) if (PAVE.CLASSES.has(r.cls) && !r.yard) yield* this.planned(r);
  }
  // m over the ground that the pavement at (x, z) is drawn, or 0
  at(x, z) { for (const [a, b] of this.near(x, z)) { const y = deckAt(a, b, x, z, this.o.ground); if (y != null) return Math.max(0.03, y - this.o.ground(x, z)); } return 0; }
  update(x, z) {
    if (this.work || this.here && Math.hypot(x - this.here[0], z - this.here[1]) < PAVE.MOVE && !this.wait) return; if (this.wait && this.here && performance.now() < this.wait) return;
    this.here = [x, z]; this.wait = 0; this.work = this.make(x, z);
  }
  tick() { if (this.work && this.work.next().done) this.work = null; }
  *make(x, z) {
    const R = PAVE.R[this.q], g = paveGeo(); let t0 = performance.now(), all = true; const rest = () => performance.now() - t0 > 0.7;
    for (const r of this.o.roads.list) { if (!PAVE.CLASSES.has(r.cls) || r.yard) continue; const m = r.pts[r.pts.length >> 1]; if (Math.hypot(m[0] - x, m[1] - z) > R + ROAD.PIECE / 2) continue; const w = this.planned(r); let n; while (!(n = w.next()).done) if (rest()) { yield; t0 = performance.now(); } const p = n.value; if (p.length && !paveMesh(p, this.o.ground, g)) all = false; if (rest()) { yield; t0 = performance.now(); } }
    yield; const old = this.mesh; this.mesh = null;
    if (g.ix.length) { const G = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', g.pos, 3], ['normal', g.nor, 3], ['pv', g.pv, 3]]) G.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); G.setIndex(g.ix); G.computeBoundingSphere(); this.mesh = new THREE.Mesh(G, this.mat ||= paveMaterial()); this.mesh.name = 'pavement'; this.mesh.receiveShadow = true; this.root.add(this.mesh); }
    if (old) { this.root.remove(old); old.geometry.dispose(); } if (!all) this.wait = performance.now() + 1500;   // (ground still coming in)
  }
  drop() { this.plans = new Map(); this.cells = new Map(); this.work = this.here = null; this.wait = 0; if (this.mesh) { this.root.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; } }
  dispose() { this.drop(); if (this.mat) this.mat.dispose(); }
}
