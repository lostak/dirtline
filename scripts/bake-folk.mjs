// Bakes the people beside the trails (src/crowd.js) from the game's own rider and bike: node scripts/bake-folk.mjs [folder]
// Each pose becomes one light mesh with two shapes, resting and cheering, that the shader goes between. Run it again when
// src/model.js, body.js or bikeparts.js change how a rider looks. Writes data/folk.bin, and data/folk-close.bin: the same people as one sees them from a
// step away, fetched only then. src/folk.js reads both.
import fs from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from '../vendor/three.module.min.js';
import { yoke, CUT } from '../src/cloth.js';
import { buildRider, poseRider, poseFallen, RIDER_LIGHTS } from '../src/model.js';
import { COATS } from '../src/onebike.js';
import { ik, ARM, THIGH, SHIN } from '../src/body.js';
import { packFolk, POSES, RIDE } from '../src/folk.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), S = [1, -1];
const FRAME = [V(0, 0.37, -0.59), V(0, 0.37, 0.59), V(0.34, 1.036, -0.45), V(-0.34, 1.036, -0.45), V(0, 0.93, 0.27)];   // axles, bar ends, saddle, as the bike stands
// a body from its hips, the top of its back, its ankles and hands: knees and elbows follow. Facing -z, its right at +x
function points({ hip, chest, feet, hands, knees = [0.25, 0.1, -1], elbows = [0.8, -0.5, 0.35], head = [0, 0.255, -0.07], bike }) {
  const H = V(...hip), C = V(...chest), up = C.clone().sub(H).normalize(), h = S.map((s) => H.clone().add(V(0.095 * s, 0, 0)).addScaledVector(up, -0.045)), sh = S.map((s) => C.clone().add(V(0.185 * s, 0, 0)));
  const ank = S.map((s, i) => V(...feet[i])), hand = S.map((s, i) => V(...hands[i])), kn = S.map((s, i) => ik(h[i], ank[i], THIGH, SHIN, V(knees[0] * s, knees[1], knees[2]).normalize()).joint), el = S.map((s, i) => { const e = Array.isArray(elbows[0]) ? elbows[i] : [elbows[0] * s, elbows[1], elbows[2]]; return ik(sh[i], hand[i], ARM, ARM, V(...e).normalize()).joint; });
  for (const [a, b, l, n] of [[h[0], ank[0], THIGH + SHIN, 'right leg'], [h[1], ank[1], THIGH + SHIN, 'left leg'], [sh[0], hand[0], 2 * ARM, 'right arm'], [sh[1], hand[1], 2 * ARM, 'left arm']]) if (a.distanceTo(b) > l + 0.005) throw new Error(`${n} too short by ${(a.distanceTo(b) - l).toFixed(3)}`);
  return [...h, ...sh, C.clone().add(V(...head)), ...el, ...hand, ...kn, ...ank, ...bike].flatMap((p) => [p.x, p.y, p.z]);
}
// the bike on its side, turned a little, at (x, z)
const lying = (x, z, turn, side = 1) => { const m = new THREE.Matrix4().makeRotationY(turn).multiply(new THREE.Matrix4().makeRotationZ(side * 1.36)); return FRAME.map((p) => p.clone().applyMatrix4(m).add(V(x, 0.17, z))); };
const feet = [[0.13, 0.125, 0.06], [-0.13, 0.125, 0.0]];
const bodies = {
  // astride the bike, a foot down on either side; one arm goes up
  astride: [{ hip: [0, 0.965, -0.02], chest: [0, 1.4, -0.2], feet: [[0.21, 0.125, 0.02], [-0.21, 0.125, 0.02]], hands: [[0.34, 1.036, -0.45], [-0.34, 1.036, -0.45]], bike: FRAME },
    { hip: [0, 0.975, 0.0], chest: [0, 1.47, -0.08], feet: [[0.21, 0.125, 0.02], [-0.21, 0.125, 0.02]], hands: [[0.38, 1.99, -0.16], [-0.32, 1.036, -0.45]], elbows: [[0.9, 0.1, -0.2], [-0.8, -0.5, 0.35]], bike: FRAME }],
  // standing with the phone up, filming; the other fist goes up
  film: [{ hip: [0, 0.985, 0.03], chest: [0, 1.5, 0.02], feet, hands: [[0.045, 1.66, -0.36], [-0.06, 1.63, -0.35]], elbows: [0.75, -0.9, -0.1], bike: lying(1.5, 0.35, 0.5) },
    { hip: [0, 0.985, 0.03], chest: [0, 1.5, 0.02], feet, hands: [[0.045, 1.66, -0.36], [-0.36, 2.04, -0.1]], elbows: [[0.75, -0.9, -0.1], [-0.9, 0.1, -0.3]], bike: lying(1.5, 0.35, 0.5) }],
  // sat on the ground, arms round the knees; both go up
  sit: [{ hip: [0, 0.15, 0.2], chest: [0, 0.61, 0.08], feet: [[0.15, 0.115, -0.38], [-0.15, 0.115, -0.33]], knees: [0.25, 1, -0.2], hands: [[0.05, 0.42, -0.36], [-0.05, 0.4, -0.37]], elbows: [0.9, -0.3, 0], bike: lying(-1.5, 0.15, -0.35, -1) },
    { hip: [0, 0.15, 0.2], chest: [0, 0.65, 0.16], feet: [[0.15, 0.115, -0.38], [-0.15, 0.115, -0.33]], knees: [0.25, 1, -0.2], hands: [[0.33, 1.2, 0.02], [-0.36, 1.18, 0.0]], elbows: [0.9, 0.1, -0.3], bike: lying(-1.5, 0.15, -0.35, -1) }],
};
const CELLS = [{ bike: 0.052, body: 0.056, head: 0.04 }, { bike: 0.09, body: 0.11, head: 0.09 }], CLOSE = { bike: 0.026, body: 0.024, head: 0.012 };   // m: near, and far off; and right beside you
const JERSEY = 1, BIKE = 2, HELMET = 3;

function bake([rest, cheer], phone, CELL) {
  const model = buildRider({ frameColor: '#ffffff', jersey: '#ffffff', helmet: '#ffffff' }), u = model.userData, two = [];
  const inBike = new Set(), inHead = new Set(u.head.children); u.bike.traverse((o) => inBike.add(o));
  poseRider(model, { crank: Math.PI / 2 });   // (feet level: this puts the cranks and pedals on)
  for (const P of [rest, cheer]) {
    poseFallen(model, points(P), [0, 0, 0], 0, 0.4); model.updateMatrixWorld(true);
    const verts = []; let o = 0;
    model.traverse((m) => {
      if (!m.isMesh || !m.visible || (m.isSkinnedMesh && u.skin.unseen.includes(m)) || m.material === RIDER_LIGHTS || !m.geometry.attributes.normal) return;   // (the glow round a lamp is no shape)
      const g = m.geometry, A = g.attributes, n = A.position.count, c0 = m.material.color, N = new THREE.Matrix3().getNormalMatrix(m.matrixWorld), one = m === u.whole, part = inHead.has(m) ? 'head' : one || inBike.has(m) ? 'bike' : 'body', coats = one && m.material.userData.coats.uCoat.value;   // one: the bike, all in one skin on its own joints (src/onebike.js)
      const tint = m.material === u.skin.meshes[0].material ? JERSEY : part === 'bike' && !m.material.vertexColors && c0.getHex() === 0xffffff ? BIKE : m === u.head.children[0] ? HELMET : 0;
      const p = V(), q = V(), b = new THREE.Matrix4(), acc = new THREE.Matrix4(), out = [];
      for (let i = 0; i < n; i++) {
        p.fromBufferAttribute(A.position, i); q.fromBufferAttribute(A.normal, i);
        if (m.isSkinnedMesh) {
          const e = acc.elements.fill(0); for (let k = 0; k < 4; k++) { const w = A.skinWeight.getComponent(i, k); if (!w) continue; const j = A.skinIndex.getComponent(i, k); b.multiplyMatrices(m.skeleton.bones[j].matrixWorld, m.skeleton.boneInverses[j]); for (let t = 0; t < 16; t++) e[t] += b.elements[t] * w; }
          if (!one) acc.premultiply(u.body.matrixWorld); p.applyMatrix4(acc); q.transformDirection(acc);
        } else { p.applyMatrix4(m.matrixWorld); q.applyMatrix3(N).normalize(); }
        const c = m.material.vertexColors ? [A.color.getX(i), A.color.getY(i), A.color.getZ(i)] : [1, 1, 1];
        // the jersey's cut (src/cloth.js) and its shaded corners (src/body.js), in the corners' own colours
        if (tint === JERSEY && c[0] <= 1) { const deep = c[2] <= 1 && yoke([A.position.getX(i), A.position.getY(i)]) > 0 ? CUT.DEEP : 1; for (let t = 0; t < 3; t++) c[t] = Math.min(1, c[t]) * deep; }
        const k = one ? A.coat.getX(i) : 0, cc = one ? coats[k] : c0;
        out.push({ p: p.toArray(), n: q.toArray(), c: [c[0] * cc.r, c[1] * cc.g, c[2] * cc.b], tint: one && k === COATS.frame ? BIKE : tint, part, id: one ? `${o} ${k} ${A.skinIndex.getX(i)}` : o, h: A.hollow ? A.hollow.getX(i) : 1 });
      }
      const ix = g.index ? g.index.array : Array.from({ length: n }, (_, i) => i); verts.push({ out, ix }); o++;
    });
    two.push(verts);
  }
  // fewer corners: all in one small cell move to the middle of them, in both shapes at once, so no crack opens; those of them that
  // also look the same way and share a colour become one
  const spots = new Map(), at = new Map(), V2 = [], idx = [], seen = new Set(), of = (g) => two[0][g].out.map((a, i) => {
    const s = CELL[a.part], key = [a.part === 'bike' ? a.id : a.part, ...a.p.map((v) => Math.floor(v / s)), ...two[1][g].out[i].p.map((v) => Math.floor(v / s / 2))].join(); let e = spots.get(key); if (!e) spots.set(key, e = { id: spots.size, k: 0, p: [0, 0, 0], q: [0, 0, 0] });
    e.k++; const b = two[1][g].out[i]; for (let t = 0; t < 3; t++) { e.p[t] += a.p[t]; e.q[t] += b.p[t]; } return e; });
  const spotOf = two[0].map((_, g) => of(g));
  const corner = (g, i) => {
    const a = two[0][g].out[i], b = two[1][g].out[i], s = spotOf[g][i], big = a.n.map(Math.abs).indexOf(Math.max(...a.n.map(Math.abs))), k = [s.id, a.tint, big, a.n[big] > 0, a.c.map((v) => Math.round(Math.sqrt(v) * 4)).join('')].join();
    let e = at.get(k); if (e === undefined) { at.set(k, e = V2.length); V2.push({ s, n: [0, 0, 0], m: [0, 0, 0], c: [0, 0, 0], k: 0, h: 0, tint: a.tint, head: a.part === 'head' ? 1 : 0 }); }
    const v = V2[e]; v.k++; v.h += a.h; for (let t = 0; t < 3; t++) { v.n[t] += a.n[t]; v.m[t] += b.n[t]; v.c[t] += a.c[t]; } return e;
  };
  two[0].forEach(({ ix }, g) => { for (let i = 0; i < ix.length; i += 3) { const S3 = [0, 1, 2].map((k) => spotOf[g][ix[i + k]].id); if (S3[0] === S3[1] || S3[1] === S3[2] || S3[0] === S3[2]) continue; const o = S3.indexOf(Math.min(...S3)), key = [S3[o], S3[(o + 1) % 3], S3[(o + 2) % 3]].join(); if (seen.has(key)) continue; seen.add(key); idx.push(...[0, 1, 2].map((k) => corner(g, ix[i + k]))); } });
  const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
  for (const v of V2) { v.p = v.s.p.map((x) => x / v.s.k); v.q = v.s.q.map((x) => x / v.s.k); v.c = v.c.map((x) => x / v.k * (0.3 + 0.7 * v.h / v.k)); v.n = norm(v.n); v.m = norm(v.m); }
  if (phone) for (const [q, nrm] of [[[[-1, -1], [1, -1], [1, 1], [-1, 1]], 1], [[[1, -1], [-1, -1], [-1, 1], [1, 1]], -1]]) { const o = V2.length, [x, y, z] = phone; for (const [a, b] of q) { const p = [x + a * 0.077, y + b * 0.037, z + nrm * 0.004]; V2.push({ p, q: p, n: [0, 0, nrm], m: [0, 0, nrm], c: nrm > 0 ? [0.35, 0.42, 0.5] : [0.02, 0.02, 0.024], tint: 0, head: 0 }); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  return { verts: V2, idx };
}
// riding: feet level on the pedals, upright and then crouched
const level = [[0.14, 0.49, 0.03], [-0.14, 0.49, 0.37]], hold = [[0.34, 1.036, -0.45], [-0.34, 1.036, -0.45]];
bodies.ride = [{ hip: [0, 0.98, 0.2], chest: [0, 1.3, -0.22], feet: level, hands: hold, elbows: [0.75, -0.2, 0.35], head: [0, 0.24, -0.115], bike: FRAME }, { hip: [0, 0.84, 0.32], chest: [0, 1.1, -0.12], feet: level, hands: hold, elbows: [0.85, 0.1, 0.3], head: [0, 0.24, -0.115], bike: FRAME }];
const all = (C) => POSES.map((k) => bake(bodies[k], k === 'film' ? [-0.005, 1.685, -0.42] : null, C));
export const bakeFolk = () => [...CELLS.flatMap(all), bake(bodies.ride, null, { bike: 0.066, body: 0.075, head: 0.055 })], bakeClose = () => all(CLOSE);
const told = (name, folk, dir) => { folk.forEach((g, i) => { let lo = Infinity; for (const v of g.verts) lo = Math.min(lo, v.p[1]); console.log(i === RIDE ? 'ride' : POSES[i % POSES.length], g.verts.length, 'corners', g.idx.length / 3, 'triangles, lowest', lo.toFixed(3)); }); const b = packFolk(folk); fs.writeFileSync(join(dir, name), b); console.log(name, b.length); };
if (process.argv[1] === fileURLToPath(import.meta.url)) { const dir = process.argv[2] || fileURLToPath(new URL('../data/', import.meta.url)); told('folk.bin', bakeFolk(), dir); told('folk-close.bin', bakeClose(), dir); }
