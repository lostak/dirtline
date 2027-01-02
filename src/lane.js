// The stone lanes of a city downhill (src/city.js), as the creuze above Genoa are: a strip of red brick up the middle between beds of pale cobbles, long low steps where it is steep, and
// garden walls on both sides, in the colours of the town, wherever no house stands. The lane lies on the ground the tyres use; the steps rise and fall a hand's breadth about
// it, which the bike's springs feel (src/bike.js). Places, heights and what is solid are pure (tests/city.accuracy.test.js); Lanes wires them to the world: one draw call.
import * as THREE from '../vendor/three.module.min.js';
import { wettenAs } from './rain.js';
import { tarTexture } from './roads.js';
import { SNOW_PAVE } from './winter.js';
import { lot } from './house-style.js';
import { kindAt, WIDE, STAIR } from './city.js';
import { pointAt } from './trails.js';
import { hashStr, rng } from './geo.js';

export const LANE = {
  ...STAIR,
  LIFT: 0.05, OUT: 0.3, DOWN: 0.3,          // m over the ground; how far past the tread's half the stones go; how deep its edge reaches down
  BRICK: 0.42,                              // m, half the strip of brick
  WALL: { OFF: 0.34, THICK: 0.34, HIGH: [1.5, 2.6], RUN: [14, 34], LOOK: 2, SINK: 0.5, LEVEL: 4, HIT: 0.24 },   // m: from the tread's edge to its face; ...; one is so long and of one make; the map is asked every LOOK m; its top goes level for LEVEL m
  SIT: { FAR: 11, APART: 1.1, HIGH: 3.6, FILM: 0.2, RAMP: 5, LAST: 60, EVERY: 12, END: 4 },   // who sits on the walls: m from what they look at; m between two; how high a wall is too high; the share standing with a phone; at most so many by a ramp; the last LAST m, every EVERY m, so many
  GRIP: 1.0, ROLL: 0.011, ROUGH: [0.16, 0.5],   // of the paving; rough: flat, on steps
  CHUNK: STAIR.TREAD * 34, R: { low: 130, medium: 220, high: 340 },
};
const L = LANE, c01 = (v) => Math.max(0, Math.min(1, v));
// The walls beside one lane: [{ sd: -1 | 1, id, high, at: [{ x, z, ox, oz (away from the lane), s }] }]. free(x, z, sd): may one stand there?
export function wallsOf(t, free) {
  const W = L.WALL, out = [], half = t.width / 2 + W.OFF, key = hashStr(t.id); for (const sd of [-1, 1]) {
    let run = null, end = 0, n = 0; const done = () => { if (run && run.at.length > 2) out.push(run); run = null; };
    for (let s = 1; s < t.len - 1; s += W.LOOK) {
      const p = pointAt(t.pts, s), ox = -p.dz * sd, oz = p.dx * sd, x = p.x + ox * half, z = p.z + oz * half, ok = kindAt(t.lane, s) !== 'r' && free(x, z, sd) && free(x + ox * W.THICK, z + oz * W.THICK, sd);
      if (!ok) { done(); continue; } if (run && s > end) { const last = run.at[run.at.length - 1]; done(); run = { at: [last] }; }
      if (!run || run.id == null) { const id = (key ^ Math.imul(++n, 0x9e3779b1) ^ (sd > 0 ? 0x55555 : 0)) | 0; run = Object.assign(run || { at: [] }, { sd, id, high: W.HIGH[0] + (W.HIGH[1] - W.HIGH[0]) * lot(id, 1) }); end = s + W.RUN[0] + (W.RUN[1] - W.RUN[0]) * lot(id, 2); }
      // (on the inside of a bend two of them would stand on one spot)
      const q = run.at[run.at.length - 1]; if (q && (x - q.x) * p.dx + (z - q.z) * p.dz < 0.4) continue; run.at.push({ x, z, ox, oz, s });
    }
    done();
  }
  return out;
}
// how high a wall's top is at its i-th place: level for a few metres, then down a step with the hill, never lower than its own height over the ground beside it
export function topsOf(w, ground) { const n = Math.max(1, Math.round(L.WALL.LEVEL / L.WALL.LOOK)), g = w.at.map((a) => ground(a.x, a.z)); return w.at.slice(0, -1).map((a, i) => { const k = Math.floor(i / n) * n; let top = -Infinity; for (let j = k; j <= Math.min(w.at.length - 1, k + n); j++) if (g[j] != null) top = Math.max(top, g[j]); return top + w.high; }); }

// Who sits on the walls to see you come down: by every ramp and along the last stretch. walls: wallsOf's, each with its t; at: [{ id, x, z, most }]. As src/crowd.js has its people, from the
// names alone; top: how high they sit
export function sittersOf(walls, at, ground) {
  const S = L.SIT, out = []; for (const f of at) {
    const r = rng(hashStr(`${f.id}/walls`)), all = []; for (const w of walls) { if (w.t && f.trail && w.t.id !== f.trail) continue; let T = null; w.at.slice(0, -1).forEach((a, i) => { const b = w.at[i + 1], x = (a.x + b.x) / 2 + a.ox * L.WALL.THICK / 2, z = (a.z + b.z) / 2 + a.oz * L.WALL.THICK / 2, d = Math.hypot(x - f.x, z - f.z); if (d > S.FAR) return; T ||= topsOf(w, ground); const g = ground(x, z); if (g == null || !(T[i] - g < S.HIGH)) return; all.push({ x, z, top: T[i] + 0.01, ox: a.ox, oz: a.oz, key: r() }); }); }
    all.sort((a, b) => a.key - b.key); let n = Math.round(f.most * (0.6 + 0.4 * r())); for (const q of all) { if (!n) break; if (out.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < S.APART)) continue; n--; const K = () => Math.floor(r() * 10); out.push({ x: q.x, z: q.z, top: q.top, yaw: Math.atan2(q.ox, q.oz) + (r() - 0.5) * 0.7, pose: r() < S.FILM ? 'film' : 'sit', by: f.id, base: true, wall: true, u: r(), kit: [K(), K(), K()] }); }
  } return out;
}

const geo = () => ({ pos: [], nor: [], uv: [], kd: [], ix: [] });
function quad(g, P, n, uv, kd) { const o = g.pos.length / 3; for (let i = 0; i < 4; i++) { g.pos.push(...P[i]); g.nor.push(...n); g.uv.push(...uv[i]); g.kd.push(...kd); } g.ix.push(o, o + 1, o + 2, o, o + 2, o + 3); }
// The stones from a to b m along a lane. ground: what the tyres stand on; road(x, z, over): is there a road to be seen; over: one that the lane runs across; fall(s) > 0 downhill. kd: [what it is: 0 top, 1 a step's face, 2 a wall, 3 a wall's top, its colour or make]
export function* paving(g, t, a, b, ground, road = null) {
  const half = t.width / 2 + L.OUT, W = [-half, -t.width / 2, 0, t.width / 2, half]; let last = null, up = L.LIFT + L.RISE / 2; const nrm = [0, 1, 0];
  const row = (s, off) => { const p = pointAt(t.pts, s), R = []; for (const w of W) { const x = p.x - p.dz * w, z = p.z + p.dx * w, h = ground(x, z); if (h == null) return null; R.push([x, h + up + off, z]); } return { s, R, off, p }; };
  const join = (A, B, kd, n) => { for (let i = 0; i < W.length - 1; i++) quad(g, [A.R[i], A.R[i + 1], B.R[i + 1], B.R[i]], n || nrm, [[W[i], A.s], [W[i + 1], A.s], [W[i + 1], B.s], [W[i], B.s]], kd); };
  const sides = (A, B) => { for (const [i, sd] of [[0, -1], [W.length - 1, 1]]) { const P = A.R[i], Q = B.R[i], D = L.DOWN + L.RISE, n = [-A.p.dz * sd, 0, A.p.dx * sd], V = [P, [P[0], P[1] - D, P[2]], [Q[0], Q[1] - D, Q[2]], Q]; quad(g, sd > 0 ? V : [V[3], V[2], V[1], V[0]], n, sd > 0 ? [[0, A.s], [D, A.s], [D, B.s], [0, B.s]] : [[0, B.s], [D, B.s], [D, A.s], [0, A.s]], [1, 0]); } };
  // one tread, from s to e: its two rows
  const tread = (s, e) => { const i = Math.floor(s / L.TREAD + 1e-6), h0 = row(s, 0), h1 = row(e - 0.005, 0); if (!h0 || !h1) return null; const dir = h0.R[2][1] >= h1.R[2][1] ? 1 : -1, c = Math.min(1, Math.abs(h0.R[2][1] - h1.R[2][1]) / (L.RISE * 1.3)), off = (x) => dir * c * L.RISE * (c01(x / L.TREAD - i) - 0.5); return [row(s, off(s)), row(e - 0.005, off(e - 0.005))]; };   // (where the hill is flatter than its steps they are lower)
  if (a > L.TREAD && kindAt(t.lane, a - 0.05) === 's') { const q = tread(a - L.TREAD, a); last = q && q[1]; }   // (the step down from the stretch before this one)
  for (let s = a; s < b - 0.01;) {
    let k = kindAt(t.lane, s + 0.05); if (road) { const q = pointAt(t.pts, Math.min(b, s + 0.5)), on = road(q.x, q.z, k !== 'r'); if (k === 'r' ? !on : on) k = k === 'r' ? 'p' : 'r'; } if (k === 'r') { last = null; s = Math.min(b, s + 1); continue; }
    if (k === 's') {
      const e = Math.min(b, (Math.floor(s / L.TREAD + 1e-6) + 1) * L.TREAD), q = tread(s, e); if (!q) { last = null; s = e; continue; } const [A, B] = q; if (last && (last.s < A.s - 0.001 || Math.abs(last.R[2][1] - A.R[2][1]) > 0.004)) join(last, A, [1, 1], [(last.R[2][1] > A.R[2][1] ? 1 : -1) * A.p.dx, 0, (last.R[2][1] > A.R[2][1] ? 1 : -1) * A.p.dz]); join(A, B, [0, 1]); sides(A, B); last = B; s = e;
    } else { const e = Math.min(b, s + 1.5), A = row(s, 0), B = row(e, 0); if (!A || !B) { last = null; s = e; continue; } if (last && (last.s < A.s - 0.001 || Math.abs(last.R[2][1] - A.R[2][1]) > 0.004)) join(last, A, [1, 1], [(last.R[2][1] > A.R[2][1] ? 1 : -1) * A.p.dx, 0, (last.R[2][1] > A.R[2][1] ? 1 : -1) * A.p.dz]); join(A, B, [0, 0]); sides(A, B); last = B; s = e; }
    yield;
  }
}
export function walling(g, w, ground) {
  const T = topsOf(w, ground), th = L.WALL.THICK, make = [2, lot(w.id, 3)], cap = [3, lot(w.id, 3)];
  for (let i = 0; i + 1 < w.at.length; i++) {
    const a = w.at[i], b = w.at[i + 1], ga = ground(a.x, a.z), gb = ground(b.x, b.z), y = T[i]; if (ga == null || gb == null || !(y > -1e5)) continue; const A = (o, h) => [a.x + a.ox * o, h, a.z + a.oz * o], B = (o, h) => [b.x + b.ox * o, h, b.z + b.oz * o], lo = -L.WALL.SINK;
    const fwd = w.sd > 0, face = (o, sg) => { const P = [A(o, ga + lo), B(o, gb + lo), B(o, y), A(o, y)], U = [[a.s, ga + lo], [b.s, gb + lo], [b.s, y], [a.s, y]], V = [lo, lo, y - gb, y - ga], n = [a.ox * sg, 0, a.oz * sg], turn = fwd === sg > 0; quad(g, turn ? P : [P[3], P[2], P[1], P[0]], n, (turn ? [0, 1, 2, 3] : [3, 2, 1, 0]).map((k) => [U[k][0], V[k]]), make); };
    face(0, -1); face(th, 1); const o = 0.05, C = [A(-o, y), A(th + o, y), B(th + o, y), B(-o, y)]; quad(g, fwd ? C : [C[3], C[2], C[1], C[0]], [0, 1, 0], [[a.s, 0], [a.s, 1], [b.s, 1], [b.s, 0]], cap);
    for (const [Q, sg] of [[(P, h) => P(-o, h), -1], [(P, h) => P(th + o, h), 1]]) { const P = [Q(A, y - 0.07), Q(B, y - 0.07), Q(B, y), Q(A, y)], turn = fwd === sg > 0; quad(g, turn ? P : [P[3], P[2], P[1], P[0]], [a.ox * sg, 0, a.oz * sg], [[a.s, 0], [b.s, 0], [b.s, 1], [a.s, 1]], cap); }
    // its ends, and where its top steps down
    for (const [p, h, at, sg] of [[a, i ? T[i - 1] : ga + lo, A, -1], [b, i + 2 < w.at.length ? T[i + 1] : gb + lo, B, 1]]) if (h < y - 0.01) { const dx = (b.x - a.x), dz = (b.z - a.z), D = Math.hypot(dx, dz) || 1, P = [at(0, h), at(th, h), at(th, y), at(0, y)], V = [[0, h - ga], [th, h - ga], [th, y - ga], [0, y - ga]], turn = fwd === sg > 0; quad(g, turn ? [P[3], P[2], P[1], P[0]] : P, [dx / D * sg, 0, dz / D * sg], turn ? [V[3], V[2], V[1], V[0]] : V, make); }
  }
}

const f = (v) => v.toFixed(3);
export function laneMaterial() {
  const m = new THREE.MeshLambertMaterial();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tarMap = { value: tarTexture() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 kd; varying vec2 vLn; varying vec2 vKd;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLn = uv; vKd = kd;').replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vLn; varying vec2 vKd; uniform sampler2D tarMap;
      #define vPv vec3(vLn.y, vLn.x + ${f(WIDE / 2 + L.OUT)}, ${f(WIDE + L.OUT * 2)})
      float lnJoint(float x, float w, float px) { float d = 0.5 - abs(fract(x) - 0.5); return (1.0 - smoothstep(w, w + px, d)) * clamp(w * 2.0 / px, 0.0, 1.0); }
      float lnLot(vec2 i) { vec3 h = fract(vec3(i.x, i.y, i.x + i.y * 0.37) * vec3(0.1031, 0.1030, 0.0973)); h += dot(h, h.yzx + 33.33); return fract((h.x + h.y) * h.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec2 px = max(fwidth(vLn), vec2(1e-4)); vec4 t = texture2D(tarMap, vLn * 0.31), w = texture2D(tarMap, vLn * 0.043); float chip = t.r - 0.5, wear = w.b - 0.5; vec3 c;
        if (vKd.x < 1.5) {
          float al = vLn.x, mid = (1.0 - smoothstep(${f(L.BRICK)}, ${f(L.BRICK)} + px.x, abs(al))) * step(vKd.x, 0.5);
          // bricks on edge, across the lane; round cobbles beside them, no two alike; a course of long stones holds the bricks
          vec2 b = vLn / vec2(0.21, 0.066); b.x += 0.5 * mod(floor(b.y), 2.0); float nb = 1.0 - smoothstep(0.35, 1.1, px.y / 0.066), eb = mix(0.5, lnLot(floor(b)), nb), jb = max(lnJoint(b.x, 0.03, px.x / 0.21), lnJoint(b.y, 0.09, px.y / 0.066));
          vec3 brick = mix(vec3(0.27, 0.115, 0.075), vec3(0.42, 0.2, 0.125), eb) * (1.0 - 0.45 * jb);
          vec2 k = vLn / 0.115; k.x += 0.5 * mod(floor(k.y), 2.0); vec2 ki = floor(k); float nk = 1.0 - smoothstep(0.3, 1.0, max(px.x, px.y) / 0.115), ek = mix(0.5, lnLot(ki + 7.0), nk); vec2 kq = fract(k) - 0.5 - (vec2(lnLot(ki + 3.0), lnLot(ki + 5.0)) - 0.5) * 0.24; float rd = length(kq) * (1.0 + 0.3 * (ek - 0.5)), stone = mix(0.72, 1.0 - smoothstep(0.34, 0.5, rd), nk);
          vec3 cob = mix(vec3(0.2, 0.185, 0.155), mix(vec3(0.29, 0.285, 0.27), vec3(0.47, 0.455, 0.42), ek) * (1.1 - 0.5 * rd * nk), stone);
          c = mix(cob, brick, mid); float rim = smoothstep(px.x, 0.0, abs(abs(al) - ${f(L.BRICK + 0.06)}) - 0.06) * step(vKd.x, 0.5); c = mix(c, vec3(0.43, 0.42, 0.39) * (1.0 - 0.5 * lnJoint(vLn.y / 0.5, 0.012, px.y / 0.5)), rim);
          // the front of a step: one long stone, worn pale at its edge
          float q = fract(vLn.y / ${f(L.TREAD)}) * ${f(L.TREAD)}, nose = vKd.y * (1.0 - vKd.x) * smoothstep(${f(L.TREAD - 0.2)} - px.y, ${f(L.TREAD - 0.2)}, q); c = mix(c, vec3(0.42, 0.405, 0.37) * (1.0 - 0.45 * lnJoint(al / 0.9, 0.006, px.x / 0.9)), nose); if (vKd.x > 0.5) c = vec3(0.34, 0.325, 0.3);
          c *= 1.0 + chip * 0.5 + wear * 0.6; c = mix(c, vec3(0.13, 0.14, 0.075), smoothstep(${f(WIDE / 2 - 0.25)}, ${f(WIDE / 2 + L.OUT)}, abs(al) + wear * 0.5) * 0.6 * step(vKd.x, 0.5));   // moss along the walls
        } else {
          // rubble, or plaster in one of the town's colours that has come off in places
          float make = vKd.y, h = vLn.y; vec2 b = vec2(vLn.x / 0.44, h / 0.2), e = max(fwidth(b), vec2(1e-4)); float r = floor(b.y); b.x *= 0.8 + 0.5 * fract(r * 0.61803); b.x += 0.37 * r + 0.3 * sin(r * 2.4); b.x += 0.22 * sin(b.x * 2.1 + r); float one = lnLot(vec2(floor(b.x), r)), far = smoothstep(0.35, 1.0, max(e.x, e.y)), mortar = max(lnJoint(b.x, 0.03 + chip * 0.03, e.x), lnJoint(b.y, 0.06 + chip * 0.05, e.y));
          vec3 rough = mix(vec3(0.23, 0.205, 0.17), vec3(0.45, 0.415, 0.345), mix(one, 0.5, far)) * (1.0 - 0.45 * mix(mortar, 0.2, far));
          vec3 coat = make < 0.3 ? vec3(0.56, 0.42, 0.25) : make < 0.48 ? vec3(0.55, 0.35, 0.27) : make < 0.66 ? vec3(0.6, 0.54, 0.41) : make < 0.74 ? vec3(0.46, 0.25, 0.19) : rough;
          float off = smoothstep(0.1, 0.16, w.g - 0.5 + chip * 0.25 + 0.2 * (1.0 - smoothstep(0.0, 0.7, h)) - 0.06); c = make < 0.74 ? mix(coat * (1.0 + wear * 0.35), rough, off) : rough; c *= 1.0 + chip * 0.35;
          c = mix(c, vec3(0.16, 0.16, 0.1), clamp((1.0 - smoothstep(0.0, 0.5, h + wear)) * 0.55, 0.0, 0.6)); if (vKd.x > 2.5) c = vec3(0.4, 0.385, 0.35) * (1.0 + chip * 0.5 + wear * 0.8) * (1.0 - 0.4 * lnJoint(vLn.x / 0.6, 0.012, px.x / 0.6));
        }
        diffuseColor.rgb = c;
      }`).replace('#include <alphamap_fragment>', `#include <alphamap_fragment>${SNOW_PAVE}`);
  };
  m.customProgramCacheKey = () => 'dl-lane-1'; return wettenAs(m, 'asphalt', 0);
}

export class Lanes {
  // o: { ground(x, z) -> m or null (as it is ridden, but for the jumps on it), free(x, z): may a wall stand there, shadows }
  constructor(root, o) { this.root = root; this.o = o; this.list = []; this.parts = []; this.q = 'high'; this.grid = new Map(); }
  setQuality(q) { this.q = L.R[q] ? q : 'high'; }
  set(trails) { const own = trails.filter((t) => t.lane); if (own.length === this.list.length && own.every((t, i) => t === this.list[i])) return; this.dispose(); this.list = own; this.walls = null; this.parts = own.flatMap((t) => { const out = []; for (let a = 0; a < t.len; a += L.CHUNK) { const b = Math.min(t.len, a + L.CHUNK), p = pointAt(t.pts, (a + b) / 2); out.push({ t, a, b, x: p.x, z: p.z, mesh: null }); } return out; }); }
  // the houses and roads are known now, or others than before: the walls go where they leave room
  stand() {
    if (!this.list.length) return; this.walls = this.list.flatMap((t) => wallsOf(t, this.o.free).map((w) => ({ ...w, t }))); this.grid = new Map(); for (const w of this.walls) for (let i = 0; i + 1 < w.at.length; i++) { const a = w.at[i], k = `${Math.floor(a.x / 8)},${Math.floor(a.z / 8)}`; if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push([w, i]); } for (const p of this.parts) p.old = true; this.folk = null; this.seats = this.seatsOf();
  }
  // the people on the walls, once the land under them is in
  seatsOf() { return this.list.flatMap((t) => { const e = []; for (let s = t.len - L.SIT.LAST; s < t.len - 4; s += L.SIT.EVERY) { const p = pointAt(t.pts, s); e.push({ id: `${t.id}/end${Math.round(s)}`, trail: t.id, x: p.x, z: p.z, most: L.SIT.END }); } return [...(t.own || []).map((q) => { const p = pointAt(t.pts, q.s); return { id: `${t.id}/${q.s}`, trail: t.id, x: p.x, z: p.z, most: L.SIT.RAMP }; }), ...e]; }); }
  seat(x, z) { const i = this.seats.findIndex((f) => Math.hypot(f.x - x, f.z - z) < 300 && [[40, 0], [-40, 0], [0, 40], [0, -40]].every(([a, b]) => this.o.ground(f.x + a, f.z + b) != null)); if (i < 0) return false; const [f] = this.seats.splice(i, 1), got = sittersOf(this.walls, [f], this.o.ground); if (got.length) this.folk = [...(this.folk || []), ...got]; return true; }
  // the ground changed (a finer tile, a jump): what lies there is laid again
  touch() { for (const p of this.parts) p.old = true; }
  update(x, z) {
    if (!this.parts.length || this.job) return; if (this.seats && this.seats.length && this.seat(x, z)) return; const R = L.R[this.q]; let best = null, d = R; for (const p of this.parts) { const e = Math.hypot(p.x - x, p.z - z); if (p.mesh) p.mesh.visible = e < R + L.CHUNK; if (e > R * 1.6 && p.mesh) this.drop(p); if ((!p.mesh || p.old) && !(p.wait > performance.now()) && e < d) { d = e; best = p; } } if (best) this.job = this.lay(best);
  }
  tick(ms = 1) { if (!this.job) return; const t0 = performance.now(); let s; do s = this.job.next(); while (!s.done && performance.now() - t0 < ms); if (s.done) this.job = null; }
  *lay(p) {
    const g = geo(), G = this.o.ground, p0 = pointAt(p.t.pts, p.a), p1 = pointAt(p.t.pts, p.b); if (G(p0.x, p0.z) == null || G(p1.x, p1.z) == null) { p.wait = performance.now() + 1500; return; } p.old = false;
    yield* paving(g, p.t, p.a, p.b, G, this.o.road); for (const w of this.walls || []) if (w.t === p.t && w.at[0].s >= p.a && w.at[0].s < p.b) { walling(g, w, G); yield; }
    const old = p.mesh; p.mesh = null; if (g.ix.length) { const B = new THREE.BufferGeometry(); B.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3)); B.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3)); B.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2)); B.setAttribute('kd', new THREE.Float32BufferAttribute(g.kd, 2)); B.setIndex(g.ix); B.computeBoundingSphere(); const m = p.mesh = new THREE.Mesh(B, this.mat ||= laneMaterial()); m.name = 'lane'; m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = true; this.root.add(m); }
    if (old) { this.root.remove(old); old.geometry.dispose(); }
  }
  drop(p) { this.root.remove(p.mesh); p.mesh.geometry.dispose(); p.mesh = null; }
  hit(x, y, z) {
    if (!this.grid.size) return null; const i = Math.floor(x / 8), j = Math.floor(z / 8), T = L.WALL.THICK / 2; for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) for (const [w, k] of this.grid.get(`${u},${v}`) || []) { const a = w.at[k], b = w.at[k + 1], ax = a.x + a.ox * T, az = a.z + a.oz * T, dx = b.x + b.ox * T - ax, dz = b.z + b.oz * T - az, q = c01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)); if (Math.hypot(x - ax - dx * q, z - az - dz * q) < T + L.WALL.HIT) { const g = this.o.ground(a.x, a.z); if (g != null && y < g + w.high + 0.2) return 'a garden wall'; } } return null;
  }
  dispose() { for (const p of this.parts) if (p.mesh) this.drop(p); this.parts = []; this.list = []; this.job = null; this.grid = new Map(); this.walls = null; }
}
