// People on foot in the villages, some with a dog: along the edge of the road, or on the pavement where there is one. They stroll, stop
// for a chat, turn round and stroll back. Where they walk goes by the map, and when by the clock on the wall, so friends riding
// together see the same ones and nothing is sent. Each of them only minds you: looks round, steps aside, sometimes waves.
// walksOf, strollAt, groupsOn and heed are pure (tested); Walkers draws them, in four draw calls at most.
import * as THREE from '../vendor/three.module.min.js';
import { lot } from './house-style.js';
import { roadEdges } from './roads.js';
import { windowLight } from './scene.js';
import { WET } from './rain.js';
import { shadeMaterial } from './groundshade.js';
import { inView, viewOf } from './grass.js';
import { personShape, dogShape, walkMesh, walkMaterial, sitting, GAIT, DOG, PER, WEARS } from './walkbody.js';

export const WALK = {
  low: { R: 95, MAX: 12, NEAR: 16 }, medium: { R: 130, MAX: 20, NEAR: 22 }, high: { R: 180, MAX: 34, NEAR: 32 },   // m drawn to, how many at once, m in full detail
  CLASSES: new Set(['secondary', 'tertiary', 'minor', 'service']),
  OFF: [0.62, 0.95, 1.3], STEP: 2, RUN: 26,           // m from the road's edge they walk (the first of these that is free); m between points; the shortest walk
  // groups on 100 m of one side, by how much of a town it is: houses, a town, its middle
  MANY: [0.28, 0.85, 1.7],
  GO: [1.05, 1.5], STAND: [14, 55],                   // m/s; s they stop at either end
  // who sits: the share of the seats taken by day, and after dark. Each hour others do
  SIT: { fire: [0.24, 0.62], chair: [0.42, 0.4], bench: [0.28, 0.06], porch: [0.2, 0.05], picnic: [0.42, 0.04], cafe: [0.72, 0.5], garden: [0.24, 0.05] }, TABLE: new Set(['picnic', 'cafe', 'garden']), HOUR: 3600, STAY: 20, HIGH: [0.24, 0.58],   // STAY: s out of your sight before a seat may be somebody else's; HIGH: m off the ground under it a seat may be (higher and their feet hang)
  NIGHT: 0.35, RAIN: 0.4,                             // the share still out after dark, and in the rain
  GROUP: [0.55, 0.88], CHILD: 0.7, DOG: 0.24, BESIDE: 0.62,   // one, or two, else two and a child; how big a child is; the share with a dog; m between two side by side
  LOOK: 14, TURN: 1.25, APART: 1.5, HURRY: 2.6,       // m from which they look at you; how far a head turns (rad); m they keep from a wheel; m/s they step aside
  WAVE: 0.3, WAVES: 1.6, SLOW: 7, NEAR: 9,            // the share that waves, for so many s, when you come by no faster than this (m/s), this near (m)
  BARK: [9, 3.5, 25],                                 // a dog barks when a bike comes this near (m) this fast (m/s), and not again for so many s
  ROUND: [0, 0.7, -0.7, 1.3], CLEAR: 0.55, EASE: 1.2, // m aside they go round a trunk or a post, m they keep from it, m/s they go over
  FADE: 12, PLAN: 260, MOVE: 25,                      // m over which they come up far off; roads this near are laid out; m ridden before they are gone through again
  COATS: ['#7c8894', '#2c3a4c', '#8e3b34', '#d8cfbe', '#3f5c48', '#22252a', '#c98d3b', '#4c5f80', '#8d5b74', '#ece9e2', '#4d463e', '#6b8f95'],
  LEGS: ['#2b3646', '#3d4a5e', '#23242a', '#6b6152', '#8c806c', '#4a4c50'], HAIR: ['#2a1c12', '#5a3a1e', '#8a6a3c', '#17120e', '#8d8a86', '#6e2f18'],
  FUR: [['#8a6236', '#6a4520'], ['#1c1a19', '#1c1a19'], ['#d9cfbd', '#a98a5c'], ['#6b5a4a', '#3a2f27'], ['#e4e0d8', '#2a2522']],
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), angle = (a) => Math.atan2(Math.sin(a), Math.cos(a)), mix = ([a, b], t) => a + (b - a) * t, pick = (a, t) => a[Math.min(a.length - 1, Math.floor(t * a.length))];

// The walks along one road (a piece as layRoads makes them): [{ seed, side, x, z: the way, S: m along it, len, town, free }]. at: { town(x, z) -> 0..2,
// yard(x, z) -> 0 where no house is near, free(x, z, road, s): room there, paved(x, z) }
export function walksOf(r, at) {
  const out = []; if (!WALK.CLASSES.has(r.cls) || !r.paved || r.bridge || r.lot || r.yard) return out;
  const E = roadEdges(r), hw = r.w / 2, P = []; for (let i = 0; i < E.length; i++) { const b = E[i], q = [b.x, b.z, (b.lx - b.x) / hw, (b.lz - b.z) / hw, b.s]; if (i) { const a = P[P.length - 1], m = Math.max(1, Math.ceil((q[4] - a[4]) / WALK.STEP)); for (let j = 1; j < m; j++) P.push(a.map((v, e) => v + (q[e] - v) * j / m)); } P.push(q); }
  for (const sd of [1, -1]) {
    let run = [], town = 0;
    const end = () => { const L = run; run = []; if (L.length < 3) return; for (let q = 0; q < 2; q++) for (let i = 1; i < L.length - 1; i++) L[i] = [(L[i - 1][0] + 2 * L[i][0] + L[i + 1][0]) / 4, (L[i - 1][1] + 2 * L[i][1] + L[i + 1][1]) / 4];
      const S = [0]; for (let i = 1; i < L.length; i++) S.push(S[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1])); if (S.at(-1) >= WALK.RUN) out.push({ seed: (Math.imul(r.id | 0, 92821) ^ Math.round(L[0][0]) * 73856093 ^ Math.round(L[0][1]) * 19349663 ^ (sd > 0 ? 0 : 0x5bd1e995)) | 0, side: sd, x: L.map((p) => p[0]), z: L.map((p) => p[1]), S, len: S.at(-1), town }); };
    for (const [x, z, ox, oz, s] of P) {
      const off = at.yard(x + ox * sd * (hw + 2), z + oz * sd * (hw + 2)) > 0 || at.yard(x, z) > 0 ? WALK.OFF.find((o) => at.free(x + ox * sd * (hw + o), z + oz * sd * (hw + o), r, s)) : undefined;
      if (off === undefined) { end(); town = 0; } else { run.push([x + ox * sd * (hw + off), z + oz * sd * (hw + off)]); town = Math.max(town, at.town(x, z)); }
    }
    end();
  }
  return out;
}
// Who walks there: [{ v: m/s, stand: [s, s], off: s, one: [...] }], one: each of the group { a: m ahead, b: m to the right, size, wears, skin, coat, legs, hair, wave, dog, u }
export function groupsOn(w) {
  const want = WALK.MANY[w.town] * w.len / 100, n = Math.floor(want + lot(w.seed, 1)), out = [];
  for (let g = 0; g < n; g++) {
    const s = (w.seed ^ Math.imul(g + 1, 2654435761)) | 0, u = (k) => lot(s, k), m = u(2) < WALK.GROUP[0] ? 1 : u(2) < WALK.GROUP[1] ? 2 : 3, one = [], dog = u(3) < WALK.DOG;
    for (let i = 0; i < m; i++) { const c = (k) => lot(s, 20 + i * 12 + k), child = i === 2, long = c(1) < 0.45;
      one.push({ a: child ? 0.35 : (c(2) - 0.5) * 0.2, b: m === 1 ? 0 : (i === 2 ? 0 : i ? 1 : -1) * WALK.BESIDE / 2 * (m === 3 ? 1.35 : 1), size: (child ? WALK.CHILD : 0.95 + 0.1 * c(3)) * (long && !child ? 0.96 : 1), wears: (long ? WEARS.LONG : 0) | (c(4) < (child ? 0.15 : 0.2) ? WEARS.PACK : 0) | (c(5) < 0.22 ? WEARS.CAP : 0) | (c(0) < 0.4 ? WEARS.TEE : 0) | (c(0) < 0.28 ? WEARS.SHORTS : 0), skin: c(6) ** 2 * 0.9,
        coat: Math.floor(c(7) * WALK.COATS.length), legs: Math.floor(c(8) * WALK.LEGS.length), hair: Math.floor(c(9) * WALK.HAIR.length), wave: c(10) < WALK.WAVE, dog: dog && i === 0 ? { fur: Math.floor(u(4) * WALK.FUR.length), size: 0.65 + 0.5 * u(5) } : null, u: c(11) }); }
    out.push({ v: mix(WALK.GO, u(6)) * (m === 3 ? 0.85 : 1), stand: [mix(WALK.STAND, u(7)), mix(WALK.STAND, u(8))], off: u(9), late: u(10), one });
  }
  return out;
}
// where a group is on its walk at t (s, the wall's clock): { s: m along it, way: 1 there .. -1 back, go: 0 standing .. 1 walking, m: m gone altogether }
export function strollAt(w, g, t, o = {}) {
  const T = w.len / g.v, [a, b] = g.stand, all = 2 * T + a + b, u = (((t / all + g.off) % 1) + 1) % 1 * all, ease = (q) => clamp(Math.min(q, T - q) / 0.7, 0, 1);
  if (u < T) { o.s = u * g.v; o.way = 1; o.go = ease(u); } else if (u < T + a) { o.s = w.len; o.way = u - T < a / 2 ? 1 : -1; o.go = 0; } else if (u < 2 * T + a) { const q = u - T - a; o.s = w.len - q * g.v; o.way = -1; o.go = ease(q); } else { o.s = 0; o.way = u - 2 * T - a < b / 2 ? -1 : 1; o.go = 0; }
  o.m = o.way > 0 ? o.s : -o.s; return o;
}
// the point s m along a walk, and which way it goes there
export function onWalk(w, s, o = {}) { const { S, x, z } = w; let a = 0, b = S.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (S[m] <= s) a = m; else b = m; } const L = S[b] - S[a] || 1, f = clamp((s - S[a]) / L, 0, 1); o.x = x[a] + (x[b] - x[a]) * f; o.z = z[a] + (z[b] - z[a]) * f; o.dx = (x[b] - x[a]) / L; o.dz = (z[b] - z[a]) / L; o.i = f < 0.5 ? a : b; return o; }

// One of them (p: { x, z: where they would be, yaw, px, pz: how far they stepped aside, look, waving, seen, wave }) minds the riders [{ x, z, speed }], dt on
export function heed(p, riders, dt) {
  let near = null, d = Infinity; for (const r of riders) { const q = Math.hypot(r.x - p.x - p.px, r.z - p.z - p.pz); if (q < d) { d = q; near = r; } }
  const want = near && d < WALK.LOOK ? clamp(angle(Math.atan2(p.x + p.px - near.x, p.z + p.pz - near.z) - p.yaw), -WALK.TURN, WALK.TURN) : 0; p.look += (want - p.look) * Math.min(1, dt * 5);
  if (near && d < WALK.APART) { const k = Math.min(WALK.APART - d, WALK.HURRY * dt * (1 + near.speed / 3)) / Math.max(d, 0.05); p.px += (p.x + p.px - near.x) * k; p.pz += (p.z + p.pz - near.z) * k; }
  else if (p.px || p.pz) { if (!near || Math.hypot(near.x - p.x, near.z - p.z) > WALK.APART + 0.6) { const L = Math.hypot(p.px, p.pz), k = Math.max(0, 1 - 0.8 * dt / Math.max(L, 1e-6)); p.px *= k; p.pz *= k; if (L < 0.01) { p.px = 0; p.pz = 0; } } }
  if (!near || d > WALK.LOOK * 2) p.seen = false; else if (!p.seen && d < WALK.NEAR && near.speed < WALK.SLOW) { p.seen = true; if (p.wave) p.waving = WALK.WAVES; }
  if (p.waving > 0) p.waving = Math.max(0, p.waving - dt); return p;
}

// does its dog bark at somebody? riders as for heed; p.hush: s it has yet to keep quiet
export function barks(p, riders, dt) {
  p.hush = Math.max(0, (p.hush || 0) - dt); if (!p.dog || p.hush > 0 || !riders.some((r) => r.speed > WALK.BARK[1] && Math.hypot(r.x - p.x, r.z - p.z) < WALK.BARK[0])) return false; p.hush = WALK.BARK[2] * (0.8 + 0.5 * p.u); return true;
}
// how far aside to go at each point of a walk (m, to the right of the way it is laid out) so as not to walk through a trunk or a post: shut(x, z)
export function roundThem(w, shut) {
  const n = w.x.length, o = new Float32Array(n), q = {}; for (let i = 0; i < n; i++) { onWalk(w, w.S[i], q); o[i] = WALK.ROUND.find((d) => !shut(w.x[i] - q.dz * d, w.z[i] + q.dx * d)) || 0; }
  const wide = o.slice(); for (let i = 0; i < n; i++) for (const j of [i - 1, i + 1]) if (o[i] && j >= 0 && j < n && !o[j]) wide[j] = o[i] / 2; return wide;
}

// Who sits on seat s (Shape.seat) at t (s, the wall's clock); dark: after sunset. Somebody as in groupsOn, or null. A table is taken or it is not
export function sitter(s, t, dark) {
  const K = WALK.SIT[s.kind]; if (!K) return null; const own = (Math.imul((s.id | 0) + 1, 2654435761) ^ Math.imul(Math.floor(t / WALK.HOUR + lot(s.id | 0, 77)), 40503)) | 0, c = (k) => lot(own, 100 + s.k * 16 + k), p = K[dark ? 1 : 0];
  if (WALK.TABLE.has(s.kind) ? lot(own, 9) >= p || c(0) >= 0.7 : c(0) >= p) return null; const long = c(1) < 0.45;
  return { size: 0.95 + 0.1 * c(3), wears: (long ? WEARS.LONG : 0) | (c(5) < 0.26 ? WEARS.CAP : 0) | (c(4) < 0.4 ? WEARS.TEE : 0) | (c(4) < 0.28 ? WEARS.SHORTS : 0), skin: c(6) ** 2 * 0.9, coat: Math.floor(c(7) * WALK.COATS.length), legs: Math.floor(c(8) * WALK.LEGS.length), hair: Math.floor(c(9) * WALK.HAIR.length),
    wave: c(10) < WALK.WAVE * 1.6, dog: null, u: c(11), x: s.x, z: s.z, yaw: Math.atan2(-s.fx, -s.fz), px: 0, pz: 0, look: 0, waving: 0, seen: false };
}

export class Walkers {
  constructor(scene, sun) { this.scene = scene; this.on = true; this.q = null; this.U = { gSun: sun, gFar: { value: new THREE.Vector2(1, 1) }, uSee: { value: new THREE.Vector4() } }; const c = (a) => a.map((v) => new THREE.Color(v).toArray()); this.C = { coat: c(WALK.COATS), legs: c(WALK.LEGS), hair: c(WALK.HAIR), fur: WALK.FUR.map(c) }; this.reset(); }
  reset() { this.world = this.of = null; this.count = 0; this.plans = new Map(); this.near = []; this.todo = []; this.calls = []; this.turn = 0; this.cx = Infinity; for (const m of [this.people, this.far, this.dogs, this.shade]) if (m) m.visible = false; }
  setQuality(name) { const q = WALK[name] && WALK[name].R ? WALK[name] : null; if (q === this.q) return; this.q = q; for (const k of ['people', 'far', 'dogs', 'shade']) if (this[k]) { this.scene.remove(this[k]); this[k].geometry.dispose(); if (k !== 'far') this[k].material.dispose(); this[k] = null; } if (q) this.U.gFar.value.set(q.R, WALK.FADE); }
  build() {
    const n = this.q.MAX; this.people = walkMesh(personShape(), n, 'walkers', walkMaterial(GAIT.SINK)); this.far = walkMesh(personShape(true), n, 'walkers far', this.people.material); this.dogs = walkMesh(dogShape(), n, 'dogs', walkMaterial(GAIT.DOG.SINK, 0)); this.scene.add(this.people, this.far, this.dogs);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(4).fill([0, 1, 0]).flat(), 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
    for (const k of ['spot', 'tilt']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 8), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    const m = this.shade = new THREE.Mesh(g, shadeMaterial(this.U)); m.name = 'walkers shade'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 1.9; this.scene.add(m);
  }
  // t: s on the wall's clock; at: who is followed; riders: [{ x, z, speed }]; camera: only who may show in its view is drawn
  update(dt, t, world, at, riders, camera = null) {
    this.calls.length = 0; if (!this.q || !this.on || !world || !world.pave || !world.roads.index) return; const L = world.roads.list;
    if (this.world !== world || this.of !== L || this.long !== L.length) { this.reset(); this.world = world; this.of = L; this.long = L.length; const p = world.pave; this.at = { town: p.town, yard: p.o.yard, free: (x, z, r, s) => p.o.free(x, z, r, s) && !world.gardens?.on(x, z, 0.35) }; }
    if (!((at.x - this.cx) ** 2 + (at.z - this.cz) ** 2 < WALK.MOVE ** 2)) {
      this.cx = at.x; this.cz = at.z; const F = WALK.PLAN; this.near = []; this.todo = [];
      for (const r of L) { if (!WALK.CLASSES.has(r.cls)) continue; let d = Infinity; for (const p of r.pts) d = Math.min(d, Math.hypot(p[0] - at.x, p[1] - at.z)); if (d < F) { const w = this.plans.get(r); if (w) this.near.push(...w); else this.todo.push([d, r]); } } this.todo.sort((a, b) => b[0] - a[0]);
    }
    if (this.todo.length && world.buildings.yards) { const [, r] = this.todo.pop(), W = walksOf(r, this.at); for (const w of W) w.groups = groupsOn(w).map((g) => ({ ...g, one: g.one.map((o) => ({ ...o, px: 0, pz: 0, look: 0, waving: 0, seen: false, yaw: null, turn: 0 })) })); this.plans.set(r, W); this.near.push(...W); }
    // what stands in the way of one walk every few frames: trees and posts come in, and go, as you ride
    if (this.near.length && ++this.turn % 5 === 0) { const w = this.near[this.turn / 5 % this.near.length], m = w.x.length >> 1; if (Math.hypot(w.x[m] - at.x, w.z[m] - at.z) < 70 + w.len / 2 && w.groups.length) w.round = roundThem(w, (x, z) => world.trunkNear(x, z, WALK.CLEAR) || !!world.street?.post(x, (world.terrain.has(x, z) ? world.ground(x, z) : 0) + 0.5, z, WALK.CLEAR)); }
    const { R, MAX, NEAR } = this.q, view = camera && viewOf(camera), ex = camera ? camera.position.x : at.x, ez = camera ? camera.position.z : at.z, out = (windowLight.value > 0.02 ? WALK.NIGHT : 1) * (WET[1] > 0.1 ? WALK.RAIN : 1), put = [], A = {}, B = {};
    for (const w of this.near) { const mid = w.x.length >> 1; if (w.groups.length && Math.hypot(w.x[mid] - ex, w.z[mid] - ez) < R + 6 + w.len / 2) for (const g of w.groups) {
      if (g.late > out) continue; strollAt(w, g, t, A); onWalk(w, A.s, B); if (Math.hypot(B.x - ex, B.z - ez) > R + 4) { for (const p of g.one) p.yaw = null; continue; }
      const dx = B.dx * A.way, dz = B.dz * A.way, yaw = Math.atan2(-dx, -dz), want = w.round ? w.round[B.i] : 0, aside = g.aside = g.aside === undefined || dt > 0.2 ? want : g.aside + clamp(want - g.aside, -WALK.EASE * dt, WALK.EASE * dt), away = Math.hypot(B.x - at.x, B.z - at.z) < 40;
      for (const p of g.one) {
        // side by side on the road's far side of the line; standing, they turn to each other
        p.x = B.x + dx * p.a - dz * p.b * 0.9 - B.dz * aside; p.z = B.z + dz * p.a + dx * p.b * 0.9 + B.dx * aside; const to = A.go > 0 || g.one.length < 2 ? yaw : yaw - Math.sign(p.b || 0.01) * -1.2; p.yaw = p.yaw === null ? to : p.yaw + clamp(angle(to - p.yaw), -3 * dt, 3 * dt); if (p.yaw > 7 || p.yaw < -7) p.yaw = angle(p.yaw);
        if (away) { heed(p, riders, Math.min(dt, 0.1)); if (barks(p, riders, dt)) this.calls.push({ kind: 'bark', x: p.x, y: world.ground(p.x, p.z) + 0.6, z: p.z, n: Math.round((p.dog.size - 0.65) * 8) }); } else p.look += ((A.go > 0 ? 0 : 0.5 * Math.sin(t * 0.4 + p.u * 9)) - p.look) * Math.min(1, dt * 2);
        const x = p.x + p.px, z = p.z + p.pz, d = Math.hypot(x - ex, z - ez); if (d >= R || (view && !inView(x - ex, z - ez, 1.6, view))) continue; put.push([d, p, x, z, A.m, A.go]);
      }
    } }
    // and those who sit at the camps, the picnic tables and the viewpoints: nobody in the rain or the snow
    if (WET[1] < 0.1 && WET[3] < 0.5 && world.seats) for (const s of world.seats(at.x, at.z, R)) {
      const d = Math.hypot(s.x - ex, s.z - ez); if (d >= R || (view && !inView(s.x - ex, s.z - ez, 1.2, view))) continue; if (!(t - s.at < WALK.STAY)) s.who = undefined; s.at = t; if (s.who === undefined) s.who = sitter(s, t, windowLight.value > 0.3); const p = s.who; if (!p) continue;
      if (d < 40) { heed(p, riders, Math.min(dt, 0.1)); p.px = p.pz = 0; } put.push([d, p, s.x, s.z, 0, 0, s]);
    }
    if (put.length > MAX) { put.sort((a, b) => a[0] - b[0]); put.length = MAX; }
    this.count = put.length; if (!put.length && !this.people) return; if (!this.people) this.build(); let n0 = 0, n1 = 0, k = 0, s = 0;
    const G0 = this.people.geometry.attributes, G1 = this.far.geometry.attributes, D = this.dogs.geometry.attributes, S = this.shade.geometry.attributes, high = (x, z) => { const y = world.drawnGround(x, z) ?? (world.terrain.has(x, z) ? world.ground(x, z) : null); return y == null ? null : y + world.pave.at(x, z); };
    for (const [d, p, x, z, m, go, seat] of put) {
      const y = high(x, z); if (y == null || seat && !(seat.y - y > WALK.HIGH[0] && seat.y - y < WALK.HIGH[1])) continue; const G = d < NEAR ? G0 : G1, n = d < NEAR ? n0++ : n1++, size = p.size * clamp((R - d) / WALK.FADE, 0, 1), si = Math.sin(p.yaw), co = Math.cos(p.yaw), step = p.px || p.pz ? 1 : go;
      if (seat) { const [up, a, b] = sitting(seat.y - y, p.size); G.at.setXYZW(n, x, seat.y + up * size / p.size, z, size); G.pose.setXYZW(n, si, co, a, b); } else { G.at.setXYZW(n, x, y, z, size); G.pose.setXYZW(n, si, co, ((m + p.u * 3) / (GAIT.STRIDE * p.size) * 6.2832) % 6283.2, step); } G.more.setXYZW(n, p.look, Math.min(1, p.waving, (WALK.WAVES - p.waving) * 3 + 0.001) * (p.waving > 0 ? 1 : 0), p.wears, p.skin); G.kitA.setXYZ(n, ...this.C.coat[p.coat]); G.kitB.setXYZ(n, ...this.C.legs[p.legs]); G.kitC.setXYZ(n, ...this.C.hair[p.hair]);
      S.spot.setXYZW(s, x, y, z, 0.2 * size); S.tilt.setXYZW(s, 0, 0, (seat ? 1.25 : 1.68) * size, 0); s++;
      if (p.dog) { const [a, b] = DOG.AT, qx = x + (a * co - b * si) * size, qz = z + (-a * si - b * co) * size, qy = high(qx, qz); if (qy == null) continue; const z1 = p.dog.size * size;
        D.at.setXYZW(k, qx, qy, qz, z1); D.pose.setXYZW(k, si, co, (m / (GAIT.DOG.STRIDE * p.dog.size) * 6.2832) % 6283.2, step); D.more.setXYZW(k, 0.5 * Math.sin(t * 0.7 + p.u * 20), 0, 0, 0); const f = this.C.fur[p.dog.fur]; D.kitA.setXYZ(k, ...f[0]); D.kitB.setXYZ(k, ...f[1]); D.kitC.setXYZ(k, ...f[1]); k++; S.spot.setXYZW(s, qx, qy, qz, 0.24 * z1); S.tilt.setXYZW(s, 0, 0, 0.55 * z1, 0); s++; }
    }
    const send = (mesh, names, c) => { mesh.visible = c > 0; const g = mesh.geometry; g.instanceCount = c; if (c) for (const a of names) { const Q = g.attributes[a]; Q.clearUpdateRanges(); Q.addUpdateRange(0, c * Q.itemSize); Q.needsUpdate = true; } };
    send(this.people, Object.keys(PER), n0); send(this.far, Object.keys(PER), n1); send(this.dogs, Object.keys(PER), k); send(this.shade, ['spot', 'tilt'], s);
  }
}
