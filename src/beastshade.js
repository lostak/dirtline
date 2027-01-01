// The shadows of the animals, in their true shape: a deep body on four legs, the head down or up as it is that moment. Each animal is taken for a
// handful of rounded rods (its trunk, its neck, its head, its legs) put where its own skeleton has them (posed, src/beasts.js) and looked at from
// the sun, where a rod's shadow is the rod itself seen flat. So a dot of the ground only has to ask how far it is from seven lines, and there is
// no picture to draw, at any distance. One draw call for all the animals, two triangles each. It was two soft ovals a beast, cut off square.
import * as THREE from '../vendor/three.module.min.js';
import { darkMaterial } from './castshade.js';
import { BEASTS, BODY, NECK, LEG, STEP, posed } from './beasts.js';

export const RODS = 7;
// SOFT: m the edge is blurred over, half to each side; LEAST: how steep the sun's rays meet the ground at least (sine): flatter ones would reach over the whole slope; FAR: m from its feet over which a long shadow fades out
// SKY: share of the sky's light an animal hides right under it, over how much of its width and length
export const BSHADE = { SOFT: 0.05, LEAST: 0.16, FAR: [5, 9], SKY: 0.42, UNDER: [1.5, 0.62] };
const f = (v, n = 4) => v.toFixed(n);

/** The rods of one kind, at rest: [{ a, b: [x, y, z], joint and bend of each end as the mesh has them, r, r1: half its thickness at a and at b }] */
export function rodsOf(kind) {
  const K = BEASTS[kind], B = K.body, N = K.neck, H = K.head, base = [N[0][0], N[0][1]], poll = [N[N.length - 1][0], N[N.length - 1][1]], none = [0, 0, 0, 0], free = [BODY, 0, 0, 0], on = [NECK, ...base, 1], hd = [1, ...poll, 0];
  // the trunk: as thick as it is in the middle, and as long as it is less that
  const mid = B.slice(1, -1), of = (L, k = 2) => L.reduce((s, c) => s + (c[k] + c[k + 1]) / 2, 0) / L.length, r = of(mid.slice(0, mid.length >> 1)), r1 = of(mid.slice(-(mid.length >> 1))), y = mid.reduce((s, c) => s + c[0], 0) / mid.length, z0 = B[0][1] + r * 0.85, z1 = B[B.length - 1][1] - r1 * 0.85;
  const out = [{ a: [0, y, z0], b: [0, y, z1], r, r1, ja: [free, none], jb: [free, none] }, { a: [0, N[0][0], N[0][1]], b: [0, ...poll], r: of([N[0], N[1]]), r1: of([N[N.length - 1]]), ja: [[NECK, ...base, 0], none], jb: [on, none] }];
  const h0 = H[1], h1 = H[H.length - 2]; out.push({ a: [0, h0[0], h0[1]], b: [0, h1[0], h1[1]], r: of([h0]), r1: of([h1]), ja: [on, hd], jb: [on, hd] });
  let leg = 0; for (const F of [K.front, K.back]) for (const s of [1, -1]) { const [w, g] = STEP[leg++], [hip, , knee] = F.at, foot = F.at[3], j = [LEG, hip[0], hip[1], w]; out.push({ a: [F.x * s, hip[0], hip[1]], b: [F.x * s, 0.04, foot[1]], r: of([F.at[0]]) * 0.9, r1: of([foot]) * 0.8, ja: [j, [0, knee[0], knee[1], g]], jb: [j, [1, knee[0], knee[1], g]] }); }
  return out;
}
const rods = {}, _r = new THREE.Vector3(), _u = new THREE.Vector3(), _s = new THREE.Vector3();
/** The way to the sun and the plane looked at from it. gSun: src/groundshade.js */
export function sunFrame(g) { const l = Math.hypot(1, g.z); _s.set(g.x * g.z / l, 1 / l, g.y * g.z / l); _r.set(g.y, 0, -g.x); _u.crossVectors(_s, _r); return { s: _s, r: _r, u: _u }; }
/** One animal as the sun sees it. b: as src/wildlife.js has it, size: how large; out: the rods' ends in the sun's plane (x right, y up; m from its feet), R: their thickness, box: what all of it lies in */
export function seenBySun(kind, b, size, F, out) {
  const L = rods[kind] ||= rodsOf(kind), sn = Math.sin(b.h), cs = Math.cos(b.h), along = b.sx * sn + b.sz * cs, across = b.sx * cs - b.sz * sn, K = BEASTS[kind], st = { neck: b.neck, look: b.look, pace: b.pace, phase: b.phase };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const put = (x, y, z, r) => { const X = (x * cs + z * sn) * size, Z = (z * cs - x * sn) * size, Y = y * size, a = X * F.r.x + Z * F.r.z, c = X * F.u.x + Y * F.u.y + Z * F.u.z; if (a - r < x0) x0 = a - r; if (a + r > x1) x1 = a + r; if (c - r < y0) y0 = c - r; if (c + r > y1) y1 = c + r; return [a, c]; };
  L.forEach((rod, i) => { for (const [e, p, j, thick] of [[0, rod.a, rod.ja, rod.r], [2, rod.b, rod.jb, rod.r1]]) { const r = thick * size + BSHADE.SOFT, q = posed(kind, p, j[0], j[1], st), lift = along * q[2] + across * q[0] * (1 - Math.min(1, Math.max(0, q[1] / (K.shoulder * 0.6)))), v = put(q[0], q[1] + lift, q[2], r); out[i * 4 + e] = v[0]; out[i * 4 + e + 1] = v[1]; } });
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x * BSHADE.UNDER[0] * L[0].r * 1.6, Z = z * BSHADE.UNDER[1] * K.shoulder * 1.7; put(X, along * Z + across * X, Z, 0); }
  return [x0, y0, x1, y1];
}
/** GLSL's own test, for the tests: how much of the sun is hidden at (x, y) of the sun's plane, 0..1 */
export function hidden(kind, size, ends, x, y) {
  const L = rods[kind] ||= rodsOf(kind); let most = 0; for (let i = 0; i < RODS; i++) { const [ax, ay, bx, by] = ends.slice(i * 4, i * 4 + 4), dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / Math.max(1e-6, dx * dx + dy * dy))), d = Math.hypot(x - ax - dx * t, y - ay - dy * t) - (L[i].r + (L[i].r1 - L[i].r) * t) * size, k = Math.min(1, Math.max(0, 0.5 - d / (2 * BSHADE.SOFT))); most = Math.max(most, k * k * (3 - 2 * k)); } return most;
}
const KINDS = Object.keys(BEASTS), num = Array.from({ length: RODS }, (_, i) => i);
const material = (U) => darkMaterial('dirtline-beastshade1', U, {
  // foot: where it stands and its size; lean: how the ground falls along x and z, its kind, how far it has come up; box: what its shadow lies in, in the sun's plane; turn: which way it faces
  pars: `attribute vec4 foot, lean, box, ${num.map((i) => `rod${i}`).join(', ')}; attribute vec2 turn; uniform vec4 gSun; varying vec2 vQ; varying vec4 vOn; ${num.map((i) => `flat varying vec4 vRod${i};`).join(' ')} flat varying vec4 vThick, vEnd, vLeg;
    ${['r', 'r1'].map((e) => `const vec4 THICK_${e.toUpperCase()}[${KINDS.length}] = vec4[](${KINDS.map((k) => `vec4(${rodsOf(k).slice(0, 4).map((q) => f(q[e])).join(', ')})`).join(', ')});`).join(' ')}`,   // (all four legs are about as thick)
  pull: 'min(1.5, 0.15 + 0.004 * dot(mvPosition.xyz, mvPosition.xyz))',
  normal: 'vec3 objectNormal = normalize(vec3(-lean.x, 1.0, -lean.y));',
  begin: `
    float runL = length(vec2(1.0, gSun.z)); vec3 gS = vec3(gSun.x * gSun.z, 1.0, gSun.y * gSun.z) / runL, gR = vec3(gSun.y, 0.0, -gSun.x), gU = cross(gS, gR);
    // the corner of its shadow as the sun sees it, and along the sun's ray down to the slope it stands on
    vec2 q = mix(box.xy, box.zw, position.xy); vec3 p = gR * q.x + gU * q.y; p -= gS * (dot(objectNormal, p) / max(dot(objectNormal, gS), ${f(BSHADE.LEAST)}));
    vec3 transformed = foot.xyz + p; vQ = q; vec2 hereB = vec2(p.x * turn.y - p.z * turn.x, p.x * turn.x + p.z * turn.y) / foot.w;
    vThick = THICK_R[int(lean.z + 0.5)] * foot.w; vEnd = THICK_R1[int(lean.z + 0.5)] * foot.w; vLeg = vec4(${f(BSHADE.UNDER[0])} * THICK_R[int(lean.z + 0.5)].x, ${f(BSHADE.UNDER[1])} * THICK_R[int(lean.z + 0.5)].x * 2.6, gSun.w * lean.w * smoothstep(${f(BSHADE.LEAST * 0.5)}, ${f(BSHADE.LEAST)}, dot(objectNormal, gS)), lean.w);
    vOn = vec4(hereB, length(p), 0.0); ${num.map((i) => `vRod${i} = rod${i};`).join(' ')}`,
}, {
  pars: `varying vec2 vQ; varying vec4 vOn; ${num.map((i) => `flat varying vec4 vRod${i};`).join(' ')} flat varying vec4 vThick, vEnd, vLeg;
    float rodAt(vec4 e, float r, float r1) { vec2 d = e.zw - e.xy; float t = clamp(dot(vQ - e.xy, d) / max(dot(d, d), 1e-6), 0.0, 1.0); return length(vQ - e.xy - d * t) - mix(r, r1, t); }`,
  main: `
    float d = rodAt(vRod0, vThick.x, vEnd.x); d = min(d, rodAt(vRod1, vThick.y, vEnd.y)); d = min(d, rodAt(vRod2, vThick.z, vEnd.z)); ${num.slice(3).map((i) => `d = min(d, rodAt(vRod${i}, vThick.w, vEnd.w));`).join(' ')}
    hit = vLeg.z * (1.0 - smoothstep(${f(-BSHADE.SOFT)}, ${f(BSHADE.SOFT)}, d)) * (1.0 - smoothstep(${BSHADE.FAR.map((v) => f(v)).join(', ')}, vOn.z));
    vec2 un = vOn.xy / vLeg.xy; sky = 1.0 - ${f(BSHADE.SKY)} * vLeg.w * exp(-dot(un, un));`,
});
const PARTS = { foot: 4, lean: 4, box: 4, turn: 2, ...Object.fromEntries(num.map((i) => [`rod${i}`, 4])) };
export class BeastShade {
  // U.gSun: the ground shade's own light (src/groundshade.js)
  constructor(scene, U, max) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(4).fill([0, 1, 0]).flat(), 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
    for (const k in PARTS) { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * PARTS[k]), PARTS[k]); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    g.instanceCount = 0; const m = this.mesh = new THREE.Mesh(g, material(U)); m.name = 'wildlife shade'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.renderOrder = 1.9; this.scene = scene; this.U = U; this.n = 0; this.ends = new Float32Array(RODS * 4); scene.add(m);
  }
  begin() { this.n = 0; this.F = sunFrame(this.U.gSun.value); }
  // up: 0..1, how far it has come up at the far end of what is drawn
  put(kind, b, size, up) {
    const A = this.mesh.geometry.attributes, i = this.n++, E = this.ends, B = seenBySun(kind, b, size, this.F, E);
    A.foot.setXYZW(i, b.x, b.y, b.z, size); A.lean.setXYZW(i, b.sx, b.sz, KINDS.indexOf(kind), up); A.box.setXYZW(i, ...B); A.turn.setXY(i, Math.sin(b.h), Math.cos(b.h)); for (let k = 0; k < RODS; k++) A[`rod${k}`].setXYZW(i, E[k * 4], E[k * 4 + 1], E[k * 4 + 2], E[k * 4 + 3]);
  }
  end() { const g = this.mesh.geometry, n = this.n; g.instanceCount = n; this.mesh.visible = n > 0; if (n) for (const k in PARTS) { const A = g.attributes[k]; A.clearUpdateRanges(); A.addUpdateRange(0, n * A.itemSize); A.needsUpdate = true; } }
  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
