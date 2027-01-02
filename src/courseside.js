// What makes a slopestyle course an event (src/slopestyle.js): feather flags at the foot of every jump, boards along the run-out, a stand of
// scaffolding with a roof for the judges, and people by every landing and behind the boards, who cheer like everybody beside a trail (src/crowd.js).
// Worked out from the course itself, so friends see the same. Only fetched where a course stands.
import * as THREE from '../vendor/three.module.min.js';
import { Loose, baseMaterial, feather } from './base.js';
import { TINT } from './lifts.js';
import { CROWD } from './crowd.js';
import { halfOf } from './pieces.js';
import { hashStr, rng } from './geo.js';
import { pointAt } from './trails.js';

export const SIDE = {
  FLAG: 4.3,                        // m from the middle of the course to a flag
  WATCH: [4.8, 6.6], MORE: [1, 3],  // m to who watches a landing, and how many on each side of it
  END: [18, 3], BOARD: 2.4, HIGH: 0.82, OFF: 4.6,   // m before the end: where the boards begin and end; how long and high one is, and how far from the middle
  CROWD: 5,                         // behind the boards, on each side
  STAND: 9.5, AT: [0.55, 0.46, 0.64, 0.38, 0.72], ROOM: 2.6, LEVEL: 1.1,   // m from the middle; how far down it may be, the best place first; m round it that have to be free, and what the ground may fall under it
  DECK: 2.3, W: 1.7, D: 1.15,       // m: how high the judges stand, half the deck's sizes
  SHOW: 420, DROP: 520,             // m from its middle: put up, and let go of
};
const PIPE = '#aab2b8', WOOD = '#8a6c4b', DARK = '#1d2125', CREAM = '#f0ebdf', ROOF = '#2d6fb8';
// where: m along the course, m to the right of its middle
const spot = (pts, s, b) => { const p = pointAt(pts, s); return { x: p.x - p.dz * b, z: p.z + p.dx * b, dx: p.dx, dz: p.dz }; };

// t: { id, pts, len, pieces: [{ k, size, s }] }; free(x, z, r), ground(x, z) -> m or null: for the judges' stand; bare(x, z, r): no trunk there, for flags and boards. null while its ground is not in yet
export function planSide(t, ground, free, bare = () => true) {
  const r = rng(hashStr(`${t.id}/side`)), K = CROWD.KITS.length, flags = [], boards = [], folk = [], kit = () => [0, 1, 2].map(() => Math.floor(r() * K)), face = (p, q) => Math.atan2(p.x - q.x, p.z - q.z), mid = pointAt(t.pts, t.len / 2);
  for (const p of t.pieces) {
    const h = halfOf(p), foot = p.s - h - 0.6, lip = spot(t.pts, p.s - h * 0.35, 0); for (const b of [-1, 1]) for (const d of [0, 1.2, 2.4]) { const q = spot(t.pts, foot - d, b * (SIDE.FLAG + d * 0.2)); if (bare(q.x, q.z, 0.5)) { flags.push(q); break; } }   // (a step back from a trunk)
    for (const b of [-1, 1]) { const n = Math.round(SIDE.MORE[0] + r() * (SIDE.MORE[1] - SIDE.MORE[0])); for (let i = 0; i < n; i++) { const q = spot(t.pts, p.s + h * (0.1 + 0.5 * r()) + (i - 1) * 1.7, b * (SIDE.WATCH[0] + r() * (SIDE.WATCH[1] - SIDE.WATCH[0]))); folk.push({ x: q.x, z: q.z, yaw: face(q, lip), pose: r() < 0.55 ? 'film' : 'sit', by: t.id, u: r(), kit: kit() }); } }
  }
  const [a, z] = [t.len - SIDE.END[0], t.len - SIDE.END[1]]; for (const b of [-1, 1]) for (let s = a, i = 0; s + SIDE.BOARD <= z + 1e-6; s += SIDE.BOARD, i++) if ([0.1, 0.5, 0.9].every((u) => { const q = spot(t.pts, s + u * SIDE.BOARD, b * SIDE.OFF); return bare(q.x, q.z, 0.45); })) boards.push({ a: spot(t.pts, s + 0.06, b * SIDE.OFF), b: spot(t.pts, s + SIDE.BOARD - 0.06, b * SIDE.OFF), i, side: b });
  for (const b of [-1, 1]) for (let i = 0; i < SIDE.CROWD; i++) { const s = a + (i + 0.3 + 0.5 * r()) * (z - a) / SIDE.CROWD, q = spot(t.pts, s, b * (SIDE.OFF + 1.1 + r() * 0.9)), up = spot(t.pts, s - 12, 0); folk.push({ x: q.x, z: q.z, yaw: face(q, up), pose: 'film', by: t.id, u: r(), kit: kit() }); }
  let stand = null; for (const f of SIDE.AT) { for (const b of r() < 0.5 ? [1, -1] : [-1, 1]) { const q = spot(t.pts, t.len * f, b * SIDE.STAND), g = [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].map(([x, y]) => ground(q.x + x, q.z + y)); if (g.some((v) => v == null)) return null; if (Math.max(...g) - Math.min(...g) > SIDE.LEVEL || !free(q.x, q.z, SIDE.ROOM)) continue; stand = { x: q.x, z: q.z, y: Math.max(...g), low: Math.min(...g), fx: b * q.dz, fz: -b * q.dx }; break; } if (stand) break; }
  if (stand) for (const [i, pose] of ['film', 'film', 'film'].entries()) { const o = (i - 1) * 1.05, x = stand.x + stand.fz * o + stand.fx * 0.1, zz = stand.z - stand.fx * o + stand.fz * 0.1; folk.push({ x, z: zz, yaw: Math.atan2(-stand.fx, -stand.fz) + (i - 1) * 0.25, pose, by: t.id, u: r(), kit: kit(), base: true, top: stand.y + SIDE.DECK }); }
  return { id: t.id, x: mid.x, z: mid.z, flags, boards, folk, stand };
}
// one thing after the other, a few a step, in metres from the middle of the course and from y there
export function* sideShape(P, y, ground) {
  const S = new Loose(), at = (x, z, dx, dz, h = ground(x, z)) => S.at(x - P.x, h - y, z - P.z, dx, dz);
  for (const f of P.flags) { at(f.x, f.z, f.dx, f.dz); S.k = 0; feather(S); S.k = 0; yield; }
  for (const b of P.boards) {
    const A = [b.a.x - P.x, ground(b.a.x, b.a.z) - y, b.a.z - P.z], B = [b.b.x - P.x, ground(b.b.x, b.b.z) - y, b.b.z - P.z], on = (u, h) => [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u + 0.1 + h * SIDE.HIGH, A[2] + (B[2] - A[2]) * u], c = b.i % 3; S.m = null;
    // cloth on a frame: a slanted stripe over its middle
    const [back, stripe] = [[TINT, CREAM], [DARK, TINT], [CREAM, DARK]][c], e = (h) => 0.3 + 0.16 * h, f = (h) => 0.56 + 0.16 * h; S.quad(on(0, 0), on(e(0), 0), on(e(1), 1), on(0, 1), back).quad(on(e(0), 0), on(f(0), 0), on(f(1), 1), on(e(1), 1), stripe).quad(on(f(0), 0), on(1, 0), on(1, 1), on(f(1), 1), back);
    for (const q of [A, B]) S.tube([q[0], q[1] - 0.1, q[2]], [q[0], q[1] + 0.14 + SIDE.HIGH, q[2]], 0.02, 0.02, 5, PIPE); S.tube(on(0, 1), on(1, 1), 0.016, 0.016, 5, PIPE); yield;
  }
  if (P.stand) {
    const T = P.stand, { W, D, DECK } = SIDE, top = DECK + 2.25, low = T.low - T.y - 0.25; at(T.x, T.z, T.fx, T.fz, T.y); S.k = 0;
    for (const x of [-W, W]) for (const z of [-D, D]) S.tube([x, low, z], [x, top - (z < 0 ? 0.3 : 0), z], 0.03, 0.03, 6, PIPE, true); yield;
    for (const h of [0.35, DECK - 0.12]) { for (const z of [-D, D]) S.tube([-W, h, z], [W, h, z], 0.024, 0.024, 5, PIPE); for (const x of [-W, W]) S.tube([x, h, -D], [x, h, D], 0.024, 0.024, 5, PIPE); }
    for (const z of [-D, D]) S.tube([-W, 0.35, z], [W, DECK - 0.12, z], 0.02, 0.02, 5, PIPE).tube([W, 0.35, z], [-W, DECK - 0.12, z], 0.02, 0.02, 5, PIPE); for (const x of [-W, W]) S.tube([x, 0.35, -D], [x, DECK - 0.12, D], 0.02, 0.02, 5, PIPE); yield;
    for (let i = 0; i < 8; i++) S.box(0, DECK - 0.03, -D + (i + 0.5) * 2 * D / 8, W + 0.1, 0.025, D / 8 - 0.008, WOOD); yield;
    // rails at the back and the sides, cloth in front, a desk behind it, a ladder up the back
    for (const h of [DECK + 0.5, DECK + 1]) { S.tube([-W, h, -D], [W * 0.45, h, -D], 0.02, 0.02, 5, PIPE); for (const x of [-W, W]) S.tube([x, h, -D], [x, h, D], 0.02, 0.02, 5, PIPE); } S.tube([W * 0.45, DECK, -D], [W * 0.45, DECK + 1, -D], 0.02, 0.02, 5, PIPE);
    for (const [u, v, c] of [[-1, -0.36, TINT], [-0.36, 0.36, CREAM], [0.36, 1, TINT]]) S.quad([u * W, DECK - 0.35, D + 0.035], [v * W, DECK - 0.35, D + 0.035], [v * W, DECK + 0.95, D + 0.035], [u * W, DECK + 0.95, D + 0.035], c); S.box(0, DECK + 0.82, D - 0.28, W - 0.12, 0.02, 0.2, WOOD); yield;
    for (const x of [W * 0.55, W * 0.9]) S.tube([x, low, -D - 0.5], [x, DECK + 1, -D - 0.05], 0.02, 0.02, 5, PIPE); for (let i = 1; i < 8; i++) { const k = i / 9, h = low + (DECK + 1 - low) * k, z = -D - 0.5 + 0.45 * k; S.tube([W * 0.55, h, z], [W * 0.9, h, z], 0.014, 0.014, 5, PIPE); } yield;
    // the roof: cloth over a ridge, a valance that moves a little
    S.k = (p) => 0.012 * Math.max(0, top - p[1]) * 4; const X = W + 0.22, Z = D + 0.3; for (const [u, v, c] of [[-1, -0.34, ROOF], [-0.34, 0.34, CREAM], [0.34, 1, ROOF]]) { S.quad([u * X, top - 0.38, -Z], [v * X, top - 0.38, -Z], [v * X, top + 0.34, 0], [u * X, top + 0.34, 0], c).quad([u * X, top + 0.34, 0], [v * X, top + 0.34, 0], [v * X, top, Z], [u * X, top, Z], c).quad([u * X, top - 0.24, Z], [v * X, top - 0.24, Z], [v * X, top, Z], [u * X, top, Z], c); } S.k = 0; yield;
  }
  S.m = null; return S;
}

export class CourseSide {
  // crowd: src/crowd.js, told who stands there
  constructor(scene, crowd) { this.scene = scene; this.crowd = crowd; this.list = []; this.mat = null; }
  // the courses there are now: [{ id, pts, len, pieces }]
  meet(courses) {
    const was = this.list; this.list = courses.map((t) => { const sig = `${t.id} ${t.len.toFixed(1)} ${t.pieces.length}`, o = was.find((q) => q.sig === sig); return o || { sig, t, plan: null, mesh: null, work: null }; });
    for (const o of was) if (!this.list.includes(o)) this.down(o); this.tell();
  }
  tell() { this.crowd.also(this.list.flatMap((o) => (o.plan ? o.plan.folk : []))); }
  down(o) { if (o.mesh) { this.scene.remove(o.mesh); o.mesh.geometry.dispose(); o.mesh = null; } o.work = null; }
  // a piece of the work a frame. at: who rides { x, z }
  update(world, at) {
    for (const o of this.list) {
      const m = o.t.pts[o.t.pts.length >> 1], d = Math.hypot(m.x - at.x, m.z - at.z); if (d > SIDE.DROP) { if (o.mesh || o.work) this.down(o); continue; } if (d > SIDE.SHOW || o.mesh) continue;
      if (!o.plan) { const on = (x, z) => (world.terrain.has(x, z) ? world.terrain.ground(x, z) : null); if (!o.t.pts.every((p) => world.terrain.has(p.x, p.z)) || !world.readyAround(m.x, m.z, 0)) continue; o.plan = planSide(o.t, on, (x, z, r) => !world.trunkNear(x, z, r) && !world.index.nearest(x, z, r + 1.5, (q) => q.id !== o.t.id) && !world.roads.at(x, z) && !world.wet(x, z), (x, z, r) => !world.trunkNear(x, z, r)); if (o.plan) this.tell(); return; }
      if (!o.work) { o.y = world.height(o.plan.x, o.plan.z); o.work = sideShape(o.plan, o.y, (x, z) => world.height(x, z)); return; }
      const n = o.work.next(); if (!n.done) return; o.work = null; const g = n.value.geometry('#ff7a2f'); g.computeBoundingSphere(); const mesh = o.mesh = new THREE.Mesh(g, this.mat ||= baseMaterial()); mesh.name = 'course side'; mesh.position.set(o.plan.x, o.y, o.plan.z); mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.updateMatrix(); this.scene.add(mesh); return;
    }
  }
  reset() { for (const o of this.list) this.down(o); this.list = []; this.crowd.also([]); }
}
