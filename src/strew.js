// What lies on a forest floor: fallen sticks, last year's leaves under broadleaf trees, small green plants. The ground's own
// needles and moss are painted and fade out a few metres ahead of the wheel; from there on the floor was smooth and empty.
// Real ones keep it a forest floor as far as you can make them out: above all the low leafy carpet, which stands up at the
// flat angle the saddle sees the ground from. Two draw calls, light at the corners, on every quality. strewChunk is pure (tested).
import * as THREE from '../vendor/three.module.min.js';
import { sent } from './sent.js';
import { Understory, plantMaterial } from './understory.js';
import { sprigGeometry } from './foliage.js';
import { inView, viewOf, TURN } from './grass.js';
import { juniperShare } from './climate.js';
import { overShade } from './castshade.js';
import { lightOnce, hazeOnce } from './leaflight.js';
import { dampen, WET } from './rain.js';
import { FALL, FALL_U, fallenAt } from './autumn.js';

// R: how far the sprigs grow (m), NEAR: how far sticks and leaves lie, which are too small to make out beyond, S: planting grid (m), MAX, SPRIGS: how many are drawn at most
export const STREW = { low: { R: 24, NEAR: 17, S: 0.85, MAX: 300, SPRIGS: 600 }, medium: { R: 36, NEAR: 24, S: 0.75, MAX: 900, SPRIGS: 2000 }, high: { R: 48, NEAR: 32, S: 0.7, MAX: 1800, SPRIGS: 4200 } };
export const CHUNK = 8, FADE = 7;     // m: planted in squares of; they shrink away over the last of the way
export const STICK = 0, LEAVES = 1, SPRIG = 2;
// share of sites under full canopy. LEAVES: where every tree is broadleaf. FROM..FULL: canopy where it begins, and has it all
export const SHARE = { STICK: 0.13, LEAVES: 0.4, SPRIG: 0.85, FROM: 0.16, FULL: 0.45, STEEP: 0.6, SIDE: 0.12, LEAF_IN: 0.3 };
const AROUND = [[6, 0], [-6, 0], [0, 6], [0, -6]];   // m
const BLADES = 8;                     // every piece is eight four-cornered blades, laid out in two ways
const hash = (i, j, k = 0) => { let h = (i * 374761393 + j * 668265263 + k * 2246822519) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// what lies at a site: r 0..1 its lot, c canopy, leafy the share of broadleaf trees. -1: nothing
export function pieceAt(r, c, leafy, drift = 1, more = 1) {
  const k = clamp01((c - SHARE.FROM) / (SHARE.FULL - SHARE.FROM)); let t = SHARE.STICK * k; if (r < t) return STICK;
  t += SHARE.LEAVES * more * leafy * k; if (r < t) return LEAVES;
  return r < t + SHARE.SPRIG * (1 - 0.5 * leafy) * k * drift ? SPRIG : -1;
}
// the small plants grow in drifts a few metres across with bare floor between: 0..1 at (x, z)
export function drift(x, z) {
  const v = Math.sin(x * 0.83 + 1.9 * Math.sin(z * 0.37)) + Math.sin(z * 0.91 + 1.7 * Math.sin(x * 0.29 + 2)) + 0.6 * Math.sin((x + z) * 0.23);
  return clamp01((v + 1.1) / 1.1);
}
// their colours, linear: sticks from wet bark to weathered grey, leaves from tan to rust
export function colourOf(kind, t, o = []) {
  if (kind === STICK) { o[0] = 0.085 + 0.12 * t; o[1] = 0.062 + 0.105 * t; o[2] = 0.042 + 0.088 * t; } else { o[0] = 0.27 - 0.11 * t; o[1] = 0.18 - 0.1 * t; o[2] = 0.092 - 0.054 * t; }
  return o;
}
// One square's pieces: at [x, y, z, size], lie [normal x, normal z, yaw, kind], look [r, g, b]; and its sprigs, [x, y, z, size,
// normal x, normal z, yaw, tone]. w as in src/understory.js
// (strewing: the same, a row at a time, for update)
export function strewChunk(w, ci, cj, S, size = CHUNK) { const job = strewing(w, ci, cj, S, size); let r; while (!(r = job.next()).done); return r.value; }
export function* strewing(w, ci, cj, S, size = CHUNK) {
  const at = [], lie = [], look = [], sprigs = [], c3 = [], L = FALL_U.ON.value[0] ? FALL.LITTER : { MORE: 1, SIZE: 1, IN: SHARE.LEAF_IN }; let incomplete = false;
  // how wooded a spot is: under the crowns, or between them (a trail opens a gap in the photo, not in the woods)
  const woods = (x, z) => { let c = w.canopyAt(x, z); if (c === undefined) return c; for (const [dx, dz] of AROUND) c = Math.max(c, 0.8 * (w.canopyAt(x + dx, z + dz) || 0)); return c; };
  const i0 = Math.ceil((ci * size) / S), i1 = Math.ceil(((ci + 1) * size) / S), j0 = Math.ceil((cj * size) / S), j1 = Math.ceil(((cj + 1) * size) / S);
  for (let j = j0; j < j1; j++) { if (j > j0) yield; for (let i = i0; i < i1; i++) {
    const x = (i + hash(i, j, 61)) * S, z = (j + hash(i, j, 62)) * S, c = woods(x, z);
    if (c === undefined || !w.has(x, z)) { incomplete = true; continue; }
    const r = hash(i, j, 63); if (c < SHARE.FROM) continue;
    const y = w.ground(x, z), kind = pieceAt(r, c, w.leafyAt ? w.leafyAt(x, z, y) : 0, drift(x, z), L.MORE); if (kind < 0) continue;
    const h = hash(i, j, 64), s = kind === STICK ? 0.45 + 1.1 * h * h : kind === LEAVES ? (0.75 + 0.5 * h) * L.SIZE : 0.62 + 0.75 * h * h;
    // the tread stays clear: a stick by its whole reach; a few leaves blow in over the edge
    if (w.trailEdge(x, z) < (kind === STICK ? SHARE.SIDE + s * 0.5 : kind === LEAVES ? -L.IN : SHARE.SIDE + 0.15)) continue;
    const n = w.normal(x, z); if (n.y < SHARE.STEEP || w.blocked(x, z)) continue;
    if (kind === SPRIG) { sprigs.push(x, y, z, s, n.x, n.z, hash(i, j, 65) * 6.283, hash(i, j, 66)); continue; }
    at.push(x, y, z, s); lie.push(n.x, n.z, hash(i, j, 65) * 6.283, kind); const tone = hash(i, j, 66); look.push(...((kind === LEAVES && fallenAt(x, z, tone)) || colourOf(kind, tone, c3)));
  } }
  return { at: new Float32Array(at), lie: new Float32Array(lie), look: new Float32Array(look), n: at.length / 4, sprigs: new Float32Array(sprigs), incomplete };
}

// the two layouts of the same eight blades: a[kind] = [x, up, z] of every corner; unit size, lying along x
export function strewGeometry() {
  const P = [[], []], shade = [], idx = [];
  const quad = (k, a, b, side) => { const [w0, w1] = [side.map((v) => v), side]; P[k].push(a[0] - w0[0], a[1] - w0[1], a[2] - w0[2], a[0] + w0[0], a[1] + w0[1], a[2] + w0[2], b[0] - w1[0] * 0.7, b[1] - w1[1] * 0.7, b[2] - w1[2] * 0.7, b[0] + w1[0] * 0.7, b[1] + w1[1] * 0.7, b[2] + w1[2] * 0.7); };
  const leaf = (k, a, yaw, len, wide, rise) => { const dx = Math.cos(yaw), dz = Math.sin(yaw), m = [a[0] + dx * len * 0.55, a[1] + rise * 0.7, a[2] + dz * len * 0.55]; P[k].push(...a, m[0] - dz * wide, m[1], m[2] + dx * wide, m[0] + dz * wide, m[1], m[2] - dx * wide, a[0] + dx * len, a[1] + rise, a[2] + dz * len); };
  // a crooked stick in three lengths, each two ribbons crossing (seen from every side), and two side twigs
  const J = [[-0.5, 0.03, 0.02], [-0.16, 0.035, -0.03], [0.2, 0.05, 0.03], [0.5, 0.06, -0.05]], W = [0.017, 0.014, 0.01];
  for (let i = 0; i < 3; i++) { quad(0, J[i], J[i + 1], [0, 0, W[i]]); quad(0, J[i], J[i + 1], [0, W[i], 0]); }
  quad(0, J[1], [0.08, 0.1, -0.22], [0, 0.004, 0.008]); quad(0, J[2], [0.36, 0.12, 0.2], [0, 0.004, 0.008]);
  for (let i = 0; i < BLADES; i++) {
    const a = i * 2.4 + 0.5, r = 0.1 + 0.26 * hash(i, 1, 7), y = hash(i, 2, 7) * 6.283; leaf(1, [Math.cos(a) * r, 0.012, Math.sin(a) * r], y, 0.058 + 0.026 * hash(i, 3, 7), 0.019, 0.01 + 0.03 * hash(i, 4, 7));
  }
  for (let i = 0; i < BLADES; i++) { const v = i * 4; idx.push(v, v + 1, v + 2, v + 2, v + 1, v + 3); const l = 0.8 + 0.4 * hash(i, 9, 7); shade.push(l * 0.55, l, l * 0.85, l * 1.25); }
  const g = new THREE.InstancedBufferGeometry(); g.setIndex(idx); g.setAttribute('shade', new THREE.Float32BufferAttribute(shade, 1));
  ['position', 'leaves'].forEach((k, i) => g.setAttribute(k, new THREE.Float32BufferAttribute(P[i], 3)));
  return g;
}
export function strewMaterial(U) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.strewR = U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 at, lie; attribute vec3 look, leaves; attribute float shade; uniform float strewR; varying vec3 vStrew;`)
      .replace('#include <beginnormal_vertex>', 'vec3 up = vec3(lie.x, sqrt(max(0.0, 1.0 - dot(lie.xy, lie.xy))), lie.y), objectNormal = up;')
      .replace('#include <begin_vertex>', `
        vec3 q = lie.w < 0.5 ? position : leaves; float cy = cos(lie.z), sy = sin(lie.z);
        q = vec3(q.x * cy - q.z * sy, q.y, q.x * sy + q.z * cy);
        q.y -= (up.x * q.x + up.z * q.z) / up.y;   // laid along the slope
        float camD = distance(at.xz, cameraPosition.xz);
        vec3 transformed = at.xyz + q * at.w * clamp((strewR - camD) / ${FADE.toFixed(1)}, 0.0, 1.0);
        vStrew = look * shade;`);
    dampen(sh); lightOnce(sh, true); hazeOnce(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vStrew;').replace('#include <color_fragment>', 'diffuseColor.rgb = vStrew;');
  };
  m.customProgramCacheKey = () => 'dirtline-strew2';
  return m;
}

const MAT = new THREE.Matrix4(), TONE = new THREE.Color(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), N = new THREE.Vector3(), P0 = new THREE.Vector3(), SC = new THREE.Vector3();
// a sprig's place, leaning with the slope it grows on, spread low (LOW .. HIGH of its height) and wide, each its own way
// (WIDE), so a patch is a ragged carpet and not a row of balls; and its green: bilberry dark, clover light, some turning red
export const SPREAD = { LOW: 0.5, HIGH: 0.95, WIDE: 0.95 };
export const sprigWide = (s, t) => s * (0.9 + SPREAD.WIDE * ((t * 7.3) % 1));   // what it ducks by (understory.js), and its shadow with it
export function sprigAt(a, i, m, col) {
  const s = a[i + 3], t = a[i + 7]; N.set(a[i + 4], Math.sqrt(Math.max(0, 1 - a[i + 4] ** 2 - a[i + 5] ** 2)), a[i + 5]); Q.setFromUnitVectors(UP, N).multiply(Q2.setFromAxisAngle(UP, a[i + 6]));
  m.compose(P0.set(a[i], a[i + 1] - 0.02, a[i + 2]), Q, SC.set(sprigWide(s, t), s * (SPREAD.LOW + (SPREAD.HIGH - SPREAD.LOW) * ((t * 3.1) % 1)), s * (0.9 + SPREAD.WIDE * ((t * 13.7) % 1)))); if (t > 0.93) col.setRGB(1.35, 0.68, 0.62); else col.setRGB(0.62 + 0.4 * t, 0.64 + 0.3 * t, 0.62 + 0.2 * t);
}

export class Strew {
  constructor(scene) { this.scene = scene; this.q = null; this.U = { value: 24 }; this.near = { value: 17 }; this.mesh = this.sprigs = null; this.chunks = new Map(); this.turn = 0; this.reset(); }
  reset() { this.chunks.clear(); this.job = null; this.cx = this.cz = Infinity; this.dirty = false; this.view = null; if (this.mesh) { this.mesh.geometry.instanceCount = 0; this.mesh.visible = this.sprigs.visible = false; this.sprigs.count = 0; } }
  clear() { if (this.mesh) { this.scene.remove(this.mesh, this.sprigs); this.sprigs.geometry.dispose(); this.sprigs.material.dispose(); this.sprigs.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh = this.sprigs = null; } this.reset(); }
  setQuality(name, smooth = false) {
    const q = STREW[name] || null; if (q === this.q) return; this.clear(); this.q = q; if (!q) return; this.U.value = q.R; this.near.value = q.NEAR;
    const g = strewGeometry(); for (const [k, n] of [['at', 4], ['lie', 4], ['look', 3]]) { const a = new THREE.InstancedBufferAttribute(new Float32Array(q.MAX * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    this.mesh = new THREE.Mesh(g, strewMaterial(this.near)); this.mesh.name = 'strew'; this.mesh.frustumCulled = false; this.mesh.visible = false; g.instanceCount = 0; this.scene.add(this.mesh);
    const im = this.sprigs = new THREE.InstancedMesh(sprigGeometry(), plantMaterial(this.U, false), q.SPRIGS); im.material.alphaToCoverage = smooth; im.name = 'sprigs'; overShade(im, smooth);
    im.count = 0; im.frustumCulled = im.visible = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, new THREE.Color(1, 1, 1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); this.scene.add(im);
  }
  static view(world) { return { ...Understory.view(world), normal: (x, z) => world.normal(x, z), leafyAt: world.leafyAt ? (x, z, y) => world.leafyAt(x, z, y) : null }; }
  update(world, x, z, budgetMs = 1, camera = null) {
    if (!this.q || !world || !world.index) return;
    if (WET[3] > 0.5) { if (this.mesh.visible || this.chunks.size) this.reset(); return; }   // (under the snow)
    if (world.dryAt && juniperShare(world.dryAt(x, z)) > 0.5) { if (this.chunks.size) this.reset(); return; }
    const t0 = performance.now(), { R, NEAR, S, MAX, SPRIGS } = this.q, K = CHUNK, reach = R + K * 0.75, want = [];
    for (let cj = Math.floor((z - reach) / K); cj <= Math.floor((z + reach) / K); cj++) for (let ci = Math.floor((x - reach) / K); ci <= Math.floor((x + reach) / K); ci++) {
      const d = Math.hypot(ci * K + K / 2 - x, cj * K + K / 2 - z); if (d < reach) want.push([d, ci, cj]);
    }
    want.sort((a, b) => a[0] - b[0]); let w = null;
    const on = this.job && want.find(([, ci, cj]) => ci * 100003 + cj === this.job.key);   // what is begun is finished first
    let begun = false;
    for (const [, ci, cj] of on ? [on, ...want] : want) {
      const key = ci * 100003 + cj, ch = this.chunks.get(key); if (ch && !(ch.incomplete && t0 - ch.t > 1500)) continue;
      if (begun && performance.now() - t0 > budgetMs) break; begun = true;   // (something every frame, however slow the phone)
      if (!this.job || this.job.key !== key || this.job.world !== world) this.job = { key, world, it: strewing(w ||= Strew.view(world), ci, cj, S) };
      let r; while (!(r = this.job.it.next()).done && performance.now() - t0 <= budgetMs); if (!r.done) break;   // (the rest of it next frame)
      this.job = null; this.chunks.set(key, { ...r.value, t: performance.now() }); this.dirty = true; this.turn++;
    }
    const view = camera && viewOf(camera), was = this.view, turned = !view !== !was || (view && (view.fx * was.fx + view.fz * was.fz < Math.cos(TURN) || view.tan > was.tan * 1.02));
    if (!this.dirty && !turned && (x - this.cx) ** 2 + (z - this.cz) ** 2 < 4) return;
    this.cx = x; this.cz = z; this.dirty = false; this.view = view;
    const g = this.mesh.geometry, A = g.attributes, im = this.sprigs, at = A.at.array, lie = A.lie.array, look = A.look.array, mats = im.instanceMatrix.array, tones = im.instanceColor.array; let n = 0, k = 0;
    for (const [, ci, cj] of want) {
      const ch = this.chunks.get(ci * 100003 + cj); if (!ch || (view && !inView(ci * K + K / 2 - x, cj * K + K / 2 - z, K * 0.71 + 3, view))) continue;
      for (let i = 0; i < ch.n && n < MAX; i++) {   // (nearest squares first)
        const dx = ch.at[i * 4] - x, dz = ch.at[i * 4 + 2] - z; if (dx * dx + dz * dz > NEAR * NEAR || (view && !inView(dx, dz, 2.5, view))) continue;
        for (let c = 0, a = i * 4, b = n * 4; c < 4; c++) { at[b + c] = ch.at[a + c]; lie[b + c] = ch.lie[a + c]; } for (let c = 0; c < 3; c++) look[n * 3 + c] = ch.look[i * 3 + c]; n++;
      }
      if (!ch.stood) { const N = ch.sprigs.length / 8, m = new Float32Array(N * 16), t = new Float32Array(N * 3); for (let i = 0; i < N; i++) { sprigAt(ch.sprigs, i * 8, MAT, TONE); MAT.toArray(m, i * 16); TONE.toArray(t, i * 3); } ch.stood = [m, t]; }   // (worked out once: this is done again at each turn of the head)
      for (let i = 0; i < ch.sprigs.length && k < SPRIGS; i += 8) {
        const dx = ch.sprigs[i] - x, dz = ch.sprigs[i + 2] - z; if (dx * dx + dz * dz > R * R || (view && !inView(dx, dz, 2.5, view))) continue;
        const [m, t] = ch.stood; for (let c = 0, a = i * 2, b = k * 16; c < 16; c++) mats[b + c] = m[a + c]; for (let c = 0, a = i / 8 * 3; c < 3; c++) tones[k * 3 + c] = t[a + c]; k++;
      }
    }
    g.instanceCount = n; this.mesh.visible = n > 0; im.count = k; im.visible = k > 0; sent(k, im.instanceMatrix, im.instanceColor); sent(n, A.at, A.lie, A.look);
    if (this.chunks.size > want.length * 3) for (const key of this.chunks.keys()) { const ci = Math.round(key / 100003), cj = key - ci * 100003; if (Math.hypot(ci * K - x, cj * K - z) > reach * 2) this.chunks.delete(key); }
  }
}
