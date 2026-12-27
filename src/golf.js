// The golf courses in the valley, where a good many trails run between the holes: as they are on the map, hole by hole. Mown fairways with a
// first cut round them, greens, tees with their markers, flags that blow in the wind, and bunkers of raked sand with a lip, which stop a bike
// (surface below). In the game they were a smooth green smudge in the photo with sagebrush growing on it.
// Each part is laid over the ground in small squares that know how far they are from its outline, so its edge is round and grassy whatever the
// squares, and the whole course near you is one draw call, its flags a second. readCourse, Course and layPart are pure (tested).
import * as THREE from '../vendor/three.module.min.js';
import { unpackLine } from './geo.js';
import { tarTexture } from './roads.js';
import { wettenAs } from './rain.js';
import { Loose, baseMaterial } from './base.js';
import { lot } from './house-style.js';

export const FAIRWAY = 0, TEE = 1, GREEN = 2, BUNKER = 3;
export const GOLF = {
  Q: [5, 1.8, 2, 1.1], UP: [0.02, 0.045, 0.035, 0.03],   // m: a square of each, and how far over the ground it lies
  RIM: 1.5,                                              // m past its outline to which it is laid out
  CELL: 32, ROUGH: 13, NEAR: 4,                          // m: the ground round it is kept short too, with no bushes; looked up in squares of
  R: { low: 200, medium: 320, high: 460 }, MOVE: 40, FADE: 0.75,   // m: how far it is drawn (past that the photo has it), how far you go before it is laid out anew, from which part of the way it goes over to the photo
  CLEAR: 0.5,                                            // m it stops short of a trail's edge
  STRIPE: [6.5, 1.6, 1.3], POLE: 2.13, FLAG: [0.5, 0.34],
  FLAGS: ['#d8322a', '#f2c21f', '#f4f3ee', '#2b63c4'], MARKS: ['#2b63c4', '#f4f3ee', '#f2c21f', '#d8322a'],
  CART: { SHARE: 0.45, OFF: [3.5, 7], R: 1.5, H: 1.9, HUES: ['#ece8dc', '#ece8dc', '#2f5d43', '#8c2f2b', '#27405e'] },   // by a green: how many have one, m from its edge
  // what it is to ride on: soft sand holds the wheels, short grass rolls
  SAND: { grip: 0.7, roll: 0.13, rough: -0.2 }, MOWN: { grip: 0.92, roll: [0.026, 0.02, 0.018], rough: -0.42 },
};
// ---------- from the file ----------
export function readCourse(raw, frame) {
  const line = (t) => unpackLine(t).map((p) => { const q = frame.toLocal(p.lat, p.lon); return [q.x, q.z]; });
  const parts = raw.parts.map(([kind, ...L], id) => { const rings = L.map(line), box = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, z] of rings.flat()) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z); } return { id, kind, rings, box, u: wayOf(rings[0]) }; });
  return { parts, pins: line(raw.pins).map(([x, z]) => ({ x, z })) };
}
// the way the longest line through it runs, which is the way it is mown
export function wayOf(P) {
  let x = 0, z = 0; for (const p of P) { x += p[0] / P.length; z += p[1] / P.length; } let a = 0, b = 0, c = 0; for (const p of P) { const X = p[0] - x, Z = p[1] - z; a += X * X; b += X * Z; c += Z * Z; } const t = Math.atan2(2 * b, a - c) / 2; return [Math.cos(t), Math.sin(t)];
}
// how far (x, z) is inside a part (m, below 0 outside), and the way in from the nearest edge: [d, gx, gz]
export function depthIn(part, x, z, o = []) {
  let best = Infinity, bx = 0, bz = 0, on = false;
  for (const P of part.rings) for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [ax, az] = P[j], [cx, cz] = P[i], dx = cx - ax, dz = cz - az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0, X = x - ax - dx * t, Z = z - az - dz * t, d = X * X + Z * Z;
    if (d < best) { best = d; bx = X; bz = Z; } if ((az > z) !== (cz > z) && x < (cx - ax) * (z - az) / (cz - az) + ax) on = !on;
  }
  const d = Math.sqrt(best), s = on ? 1 : -1; o[0] = s * d; o[1] = d > 1e-6 ? s * bx / d : 0; o[2] = d > 1e-6 ? s * bz / d : 0; return o;
}
// ---------- one part on the ground ----------
export const golfGeo = () => ({ pos: [], at: [], way: [], idx: [] });
// ground(x, z): m or null while it is not in; room(x, z): m to the next trail's edge. false when some ground is missing
export function layPart(part, ground, room, g) {
  const Q = GOLF.Q[part.kind], up = GOLF.UP[part.kind], [x0, z0, x1, z1] = part.box, i0 = Math.floor((x0 - GOLF.RIM) / Q), i1 = Math.ceil((x1 + GOLF.RIM) / Q), j0 = Math.floor((z0 - GOLF.RIM) / Q), j1 = Math.ceil((z1 + GOLF.RIM) / Q), W = i1 - i0 + 1, H = j1 - j0 + 1;
  const D = new Float32Array(W * H * 3), num = new Int32Array(W * H).fill(-1), o = [], [ux, uz] = part.u;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { depthIn(part, (i0 + i) * Q, (j0 + j) * Q, o); D.set(o, (j * W + i) * 3); }
  const at = (i, j) => {
    const k = j * W + i; if (num[k] >= 0) return num[k]; const x = (i0 + i) * Q, z = (j0 + j) * Q, y = ground(x, z); if (y == null) return -1;
    num[k] = g.pos.length / 3; g.pos.push(x, y + up, z); g.at.push(Math.min(D[k * 3], room(x, z) - GOLF.CLEAR), part.kind, D[k * 3 + 1], D[k * 3 + 2]); g.way.push(x * ux + z * uz, z * ux - x * uz); return num[k];
  };
  const reach = Q * 0.75 + 0.3; for (let j = 0; j + 1 < H; j++) for (let i = 0; i + 1 < W; i++) {
    const k = j * W + i; if (Math.max(D[k * 3], D[k * 3 + 3], D[(k + W) * 3], D[(k + W) * 3 + 3]) < -reach * 0.35) continue;
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1); if (a < 0 || b < 0 || c < 0 || d < 0) return false; g.idx.push(a, c, b, a, d, c);
  }
  return true;
}
// ---------- the course ----------
export class Course {
  constructor({ parts, pins }) {
    this.parts = parts; this.pins = pins; this.cells = new Map(); this.zone = new Map(); const C = GOLF.CELL, M = GOLF.ROUGH + GOLF.NEAR;
    for (const p of parts) for (let i = Math.floor((p.box[0] - M) / C); i <= Math.floor((p.box[2] + M) / C); i++) for (let j = Math.floor((p.box[1] - M) / C); j <= Math.floor((p.box[3] + M) / C); j++) { const k = i * 65536 + j, a = this.cells.get(k); if (a) a.push(p); else this.cells.set(k, [p]); }
  }
  // 0: no part of it near (x, z); 1: the rough round one; 2: on one or right by it. A small square's answer is kept: thousands of blades ask
  near(x, z) {
    const N = GOLF.NEAR, i = Math.floor(x / N), j = Math.floor(z / N), k = i * 65536 + j; let v = this.zone.get(k); if (v !== undefined) return v; v = 0;
    const X = (i + 0.5) * N, Z = (j + 0.5) * N, a = this.cells.get(Math.floor(X / GOLF.CELL) * 65536 + Math.floor(Z / GOLF.CELL)); if (a) for (const p of a) { if (v > 1) break; const d = depthIn(p, X, Z, TMP)[0]; if (d > -N) v = 2; else if (d > -GOLF.ROUGH && p.kind !== BUNKER) v = 1; }
    if (this.zone.size > 60000) this.zone.clear(); this.zone.set(k, v); return v;
  }
  // what lies on top at (x, z): its kind, or -1; m past its outline still counts (room, up to 1)
  at(x, z, room = 0) {
    if (this.near(x, z) < 2) return -1; const C = GOLF.CELL, a = this.cells.get(Math.floor(x / C) * 65536 + Math.floor(z / C)); let best = -1; if (!a) return best;
    for (const p of a) if (p.kind > best && x > p.box[0] - room && x < p.box[2] + room && z > p.box[1] - room && z < p.box[3] + room && depthIn(p, x, z, TMP)[0] > -room) best = p.kind; return best;
  }
}
const TMP = [];
export function surfaceOn(kind, s) { if (kind === BUNKER) return { ...s, ...GOLF.SAND, sand: true }; const { grip, roll, rough } = GOLF.MOWN; return { ...s, grip, roll: roll[kind], rough, mown: true }; }
// a flag in its hole, a tee's two markers
function putPin(s, x, y, z, hue, turn) {
  const [L, H] = GOLF.FLAG, dx = Math.cos(turn), dz = Math.sin(turn); s.k = 0; s.tube([x, y, z], [x, y + GOLF.POLE, z], 0.016, 0.012, 4, '#f3f1e6');
  const N = 4, top = y + GOLF.POLE - 0.03, P = (i, e) => { const t = i / N; return [x + dx * L * t, top - H * (0.5 + (e - 0.5) * (1 - t * 0.35)) - t * t * 0.05, z + dz * L * t]; }; s.k = (p) => 0.1 * Math.hypot(p[0] - x, p[2] - z) / L;
  for (let i = 0; i < N; i++) s.quad(P(i, 1), P(i + 1, 1), P(i + 1, 0), P(i, 0), hue); s.k = 0;
}
// a golf cart, its nose to +z: tub, seat with its back, roof on four posts, screen, two bags behind
function putCart(s, x, y, z, dx, dz, hue) {
  const D = '#23262a', C = '#d9cfb8', M = '#c9ccce', B = ['#8c2f2b', '#27405e']; s.k = 0; s.at(x, y, z, dx, dz);
  s.box(0, 0.42, -0.05, 0.58, 0.09, 1.12, D); s.at(x + dx * 0.84, y, z + dz * 0.84, dx, dz); s.loft(0.57, 0.36, 0.15, [[0.84, 0.76, hue], [0.78, 0.92, hue], [0.6, 1, hue], [0.4, 0.97, D]]); s.at(x, y, z, dx, dz); s.box(0, 0.6, -0.62, 0.58, 0.17, 0.5, hue); s.box(0, 0.83, -0.4, 0.54, 0.07, 0.26, C); s.box(0, 1.1, -0.68, 0.54, 0.2, 0.05, C, 0.15);
  s.at(x - dx * 0.12, y, z - dz * 0.12, dx, dz); s.loft(0.64, 0.92, 0.2, [[1.9, 0.9, hue], [1.87, 0.98, hue], [1.81, 1, hue]]); s.at(x, y, z, dx, dz); for (const i of [1, -1]) { s.tube([i * 0.54, 0.75, 0.66], [i * 0.56, 1.82, 0.5], 0.018, 0.018, 4, M); s.tube([i * 0.54, 0.7, -0.8], [i * 0.56, 1.82, -0.86], 0.018, 0.018, 4, M); }
  s.tube([0.26, 0.78, 0.52], [0.26, 1.0, 0.22], 0.015, 0.015, 4, D); s.box(0.26, 1.02, 0.2, 0.16, 0.012, 0.13, D, -0.9);
  for (const i of [1, -1]) { for (const e of [0.78, -0.74]) { s.tube([i * 0.42, 0.23, e], [i * 0.6, 0.23, e], 0.23, 0.23, 10, D, true); s.tube([i * 0.595, 0.23, e], [i * 0.61, 0.23, e], 0.12, 0.1, 8, M, true); } s.tube([i * 0.24, 0.5, -1.1], [i * 0.26, 1.32, -1.24], 0.13, 0.15, 7, B[i > 0 ? 0 : 1], true); s.tube([i * 0.22, 1.3, -1.24], [i * 0.3, 1.56, -1.3], 0.02, 0.035, 4, M, true); }
  s.m = null;
}
// where a green's cart stands, or null: { x, z, dx, dz }. The green's number decides, so everybody has it there
export function cartAt(course, p, o) {
  if (p.kind !== GREEN || lot(p.id, 11) > GOLF.CART.SHARE) return null; const [a, b, c, d] = p.box, X = (a + c) / 2, Z = (b + d) / 2, [m, n] = GOLF.CART.OFF;
  for (let k = 0; k < 12; k++) {
    const t = lot(p.id * 13 + k, 17) * Math.PI * 2, u = Math.cos(t), v = Math.sin(t); let r = 0; while (r < 60 && depthIn(p, X + u * r, Z + v * r, TMP)[0] > -m - (n - m) * lot(p.id, k + 40)) r += 0.5; const x = X + u * r, z = Z + v * r;
    if (course.at(x, z, 1) >= 0 || !o.free(x, z, GOLF.CART.R)) continue; const s = lot(p.id, 23) < 0.5 ? 1 : -1; return { x, z, dx: -v * s, dz: u * s };
  } return null;
}
// ---------- drawn ----------
const f3 = (v) => v.toFixed(3);
export function golfMaterial(R) {
  const m = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tarMap = { value: tarTexture() }; sh.uniforms.golfR = R;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 at; attribute vec2 way; varying vec4 vAt; varying vec3 vWay;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = at; vWay = vec3(way, distance(position, cameraPosition));');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vAt; varying vec3 vWay; uniform sampler2D tarMap; uniform float golfR; float golfSand;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec2 p = vWay.xy; float px = max(max(fwidth(p.x), fwidth(p.y)), 1e-4), near = 1.0 - smoothstep(0.02, 0.12, px), close = 1.0 - smoothstep(0.004, 0.05, px), kind = vAt.y;
        vec4 t = texture2D(tarMap, p * vec2(1.9, 1.3)), e = texture2D(tarMap, p * 5.3), w = texture2D(tarMap, p * 0.051 + 0.3); float wear = w.b - 0.5, grain = (t.r - 0.5) * near, blade = (e.r - 0.5) * close;
        // the outline is where the mower turned: a hand's width of long and short
        float d = vAt.x + (t.g - 0.5) * 0.3 * near + wear * 0.35, edge = kind > 2.5 ? 0.05 : 0.22; vec3 c; golfSand = 0.0;
        if (kind > 2.5) {
          // raked sand, the furrows going round; its lip is cut turf
          golfSand = 1.0; float ring = vAt.x * 42.0 + wear * 6.0, rake = sin(ring) * (1.0 - smoothstep(0.5, 1.6, fwidth(ring))); c = vec3(0.56, 0.475, 0.335) * (1.0 + wear * 0.22 + grain * 0.2 + blade * 0.25 + rake * 0.07); c = mix(vec3(0.075, 0.07, 0.03) * (1.0 + grain), c, smoothstep(0.1, 0.3, d)); c *= mix(0.72, 1.0, smoothstep(0.2, 1.1, d));
        } else {
          float s = kind > 1.5 ? p.y / ${f3(GOLF.STRIPE[2])} : kind > 0.5 ? p.y / ${f3(GOLF.STRIPE[1])} : p.y / ${f3(GOLF.STRIPE[0])}, cut = sin(s * 3.14159), k = clamp(cut / max(fwidth(cut), 0.12), -1.0, 1.0);
          c = kind > 1.5 ? vec3(0.112, 0.172, 0.054) : kind > 0.5 ? vec3(0.1, 0.153, 0.046) : vec3(0.098, 0.14, 0.043); float fine = kind > 1.5 ? 0.45 : 1.0;
          c *= 1.0 + k * (kind > 1.5 ? 0.035 : 0.085); c *= 1.0 + (wear * 0.35 + grain * 0.7 + blade * 1.0) * fine; c = mix(c, c * vec3(1.4, 1.1, 0.95), clamp(wear * 1.3, 0.0, 0.5) * fine);
          // the fringe round a green and the first cut along a fairway: longer, darker
          c *= mix(kind > 1.5 ? 0.86 : 0.9, 1.0, smoothstep(0.7, 1.0, d));
        }
        diffuseColor.rgb = c; diffuseColor.a = smoothstep(0.0, edge + px, d) * (1.0 - smoothstep(golfR * ${f3(GOLF.FADE)}, golfR * 0.97, vWay.z)); if (diffuseColor.a < 0.01) discard;
      }`)
      // a bunker is a bowl: its sand leans in from the lip
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (golfSand > 0.5) normal = normalize(normal + mat3(viewMatrix) * vec3(vAt.z, 0.0, vAt.w) * 0.5 * (1.0 - smoothstep(0.2, 2.2, vAt.x)));');
  };
  m.customProgramCacheKey = () => 'dl-golf-1'; return wettenAs(m, 'soil', 0);
}
export class Golf {
  // o: { ground(x, z) -> m or null, room(x, z) -> m to the next trail's edge, free(x, z, r): room for a cart, snow() }
  constructor(root, o) { this.root = root; this.o = o; this.course = null; this.meshes = []; this.R = { value: GOLF.R.low }; this.q = 'low'; this.here = this.work = null; this.wait = 0; }
  setQuality(name) { const q = GOLF.R[name] ? name : 'low'; if (q !== this.q) { this.q = q; this.here = null; } this.R.value = GOLF.R[this.q]; }
  set(course) { if (course) this.course = course; this.here = this.work = null; this.wait = 0; }
  // nothing grows there
  on(x, z, room = 0.3) { return !!this.course && this.course.at(x, z, room) >= 0; }
  // and round it the grass is short
  rough(x, z) { return !!this.course && this.course.near(x, z) > 0; }
  surface(x, z, s) { if (!this.course || this.o.snow()) return s; const k = this.course.at(x, z, -0.25); return k < 0 ? s : surfaceOn(k, s); }
  update(x, z) { if (!this.course || this.work || this.here && Math.hypot(x - this.here[0], z - this.here[1]) < GOLF.MOVE && this.white === this.o.snow() && !(this.wait && performance.now() > this.wait)) return; this.here = [x, z]; this.wait = 0; this.work = this.make(x, z); }
  tick() { if (this.work && this.work.next().done) this.work = null; }
  *make(x, z) {
    const R = this.R.value, snow = this.white = this.o.snow(), g = golfGeo(), s = new Loose(), { ground, room } = this.o; let all = true, t0 = performance.now();
    // (one lies on the other: all fairways first, the bunkers last)
    if (!snow) for (const p of this.course.parts) {
      const [a, b, c, d] = p.box; if (Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - z, 0, z - d)) > R) continue;
      if (!p.laid) { const G = golfGeo(); if (!layPart(p, ground, room, G)) { all = false; continue; } p.laid = G; }
      const n = g.pos.length / 3; for (const k of ['pos', 'at', 'way']) for (const v of p.laid[k]) g[k].push(v); for (const i of p.laid.idx) g.idx.push(i + n);
      if (p.kind === TEE && !this.marks(p, s) || p.kind === GREEN && !this.cart(p, s)) all = false; if (performance.now() - t0 > 0.7) { yield; t0 = performance.now(); }
    }
    if (!snow) for (const p of this.course.pins) { if (Math.hypot(p.x - x, p.z - z) > R) continue; const y = ground(p.x, p.z); if (y == null) { all = false; continue; } putPin(s, p.x, y, p.z, GOLF.FLAGS[Math.floor(lot(Math.round(p.x), Math.round(p.z)) * GOLF.FLAGS.length)], 0.5); }
    yield; const old = this.meshes; this.meshes = []; const T = (this.mats ||= [golfMaterial(this.R), baseMaterial()]);
    const add = (G, mat, name) => { G.computeBoundingSphere(); const o = new THREE.Mesh(G, mat); o.name = name; o.matrixAutoUpdate = false; o.receiveShadow = true; this.root.add(o); this.meshes.push(o); return o; };
    if (g.idx.length) { const G = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', g.pos, 3], ['at', g.at, 4], ['way', g.way, 2]]) G.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); G.setIndex(g.idx); G.computeVertexNormals(); add(G, T[0], 'golf').renderOrder = 1; }
    yield; if (s.pos.length) add(s.geometry(), T[1], 'golf-flags').castShadow = true;
    for (const o of old) { this.root.remove(o); o.geometry.dispose(); } if (!all) this.wait = performance.now() + 1500;   // (ground still coming in)
  }
  // a tee's markers, a wood's length apart, on its front edge
  marks(p, s) {
    const [a, b, c, d] = p.box, x = (a + c) / 2, z = (b + d) / 2, w = Math.min(2.4, Math.min(c - a, d - b) * 0.3), hue = GOLF.MARKS[Math.floor(lot(p.id, 5) * GOLF.MARKS.length)], [ux, uz] = p.u; s.k = 0; if (depthIn(p, x, z, TMP)[0] < 0.8) return true;
    for (const k of [1, -1]) { const X = x - uz * w * k, Z = z + ux * w * k, y = this.o.ground(X, Z); if (y == null) return false; s.tube([X, y, Z], [X, y + 0.1, Z], 0.07, 0.085, 6, hue); s.tube([X, y + 0.1, Z], [X, y + 0.17, Z], 0.085, 0.03, 6, hue); } return true;
  }
  cart(p, s) {
    if (p.cart === undefined) p.cart = cartAt(this.course, p, this.o); const c = p.cart; if (!c) return true; const Y = [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.6], [0, -0.6]].map(([a, b]) => this.o.ground(c.x + c.dx * a + c.dz * b, c.z + c.dz * a - c.dx * b)); if (Y.some((y) => y == null)) return false;
    if (Math.max(...Y) - Math.min(...Y) > 0.45) { p.cart = null; return true; } putCart(s, c.x, Math.min(...Y.slice(1)) + 0.02, c.z, c.dx, c.dz, GOLF.CART.HUES[Math.floor(lot(p.id, 31) * GOLF.CART.HUES.length)]); return true;
  }
  // what a rider at (x, y, z) has run into
  hit(x, y, z) { if (!this.course || !this.meshes.length || this.course.near(x, z) < 1) return null; for (const p of this.course.parts) if (p.cart && Math.hypot(p.cart.x - x, p.cart.z - z) < 0.95) { const g = this.o.ground(x, z); if (g != null && y < g + GOLF.CART.H) return 'a golf cart'; } return null; }
  clear() { for (const o of this.meshes) { this.root.remove(o); o.geometry.dispose(); } this.meshes = []; this.here = this.work = null; }
  dispose() { this.clear(); this.course = null; for (const m of this.mats || []) m.dispose(); this.mats = null; }
}
