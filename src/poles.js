// Wooden poles with wires along the roads of a village, and a line down to the houses they pass: in most mountain towns, and all of
// America's, they are half the picture of a street. In the middle of a town, and nearly everywhere in Germany, they lie under the ground.
// Every game puts up the same ones (they go by the road alone). planPoles, joinPoles and dropAt are pure (tested); src/street.js draws them.
import * as THREE from '../vendor/three.module.min.js';
import { sent } from './sent.js';
import { lot } from './house-style.js';
import { Shape } from './lifts.js';
import { LINE_PX } from './slender.js';

export const POLES = {
  SHARE: { west: 0.75, east: 0.9, desert: 0.75, south: 0.85, highlands: 0.6, riviera: 0.45, alps: 0.3, sauerland: 0.12, nordic: 0.45, japan: 0.95, cape: 0.7 },   // of the roads by houses
  EVERY: 41, OFF: 1.7,               // m from one to the next; from the edge of the road
  H: 8.6, ARM: 1.05, LOW: 6.3,       // its height; half its crossarm; where the telephone line hangs
  SAG: 0.021,                        // how far a wire hangs (of its length)
  CAN: 0.22,                         // the share with a transformer on them, where they have those
  DROP: [5, 24],                     // m: a house this near gets a line of its own
  R: { low: 260, medium: 480, high: 700 }, WIRES: { low: 170, medium: 330, high: 480 }, NEAR: { low: 60, medium: 90, high: 130 },   // m: drawn, their wires, and in full
  WIRE: 0.011, CLASSES: new Set(['primary', 'secondary', 'tertiary', 'minor']),
};
const AMERICA = new Set(['west', 'east', 'desert']);
// does this road have them? By its number, so all its pieces agree
export const wired = (r, region) => POLES.CLASSES.has(r.cls) && r.paved && !r.lot && !r.yard && lot(r.id | 0, 81) < (POLES.SHARE[region] || 0);
// The poles along one road (a piece as layRoads makes them) -> [{ k: its number, x, z, dx, dz: the way the road goes there, sd, can }].
// at: { yard(x, z) -> 0..2, town(x, z) -> 0..2, free(x, z, r, road, s) }
export function planPoles(r, at, region = 'west') {
  const out = [], P = r.pts; if (r.bridge || !wired(r, region)) return out;
  const S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const len = S[S.length - 1], s0 = r.s0 || 0, sd = lot(r.id | 0, 19) < 0.5 ? -1 : 1;   // (across from its lamps)
  let i = 1; for (let k = Math.ceil((s0 + 2) / POLES.EVERY); k * POLES.EVERY < s0 + len - 1; k++) {
    const s = k * POLES.EVERY - s0; while (i < P.length - 1 && S[i] < s) i++;
    const L = S[i] - S[i - 1] || 1, dx = (P[i][0] - P[i - 1][0]) / L, dz = (P[i][1] - P[i - 1][1]) / L, t = s - S[i - 1], lat = sd * (r.w / 2 + POLES.OFF), x = P[i - 1][0] + dx * t - dz * lat, z = P[i - 1][1] + dz * t + dx * lat;
    // by the houses, and in the gaps between them; not in the middle of a town
    let by = false; for (const o of [0, 25, -25]) by = by || at.yard(x + dx * o, z + dz * o) > 0; if (!by || at.town && at.town(x, z) > 1 || !at.free(x, z, 0.9, r, k * POLES.EVERY)) continue;
    out.push({ id: r.id, k, x, z, dx, dz, sd, can: AMERICA.has(region) && lot((r.id | 0) + k * 7, 82) < POLES.CAN });
  }
  return out;
}
// where the wires hang on a pole that stands at y: three on its arm and the one below
export const hooks = (p) => [[-POLES.ARM * 0.9, POLES.H - 0.42], [POLES.ARM * 0.45, POLES.H - 0.42], [POLES.ARM * 0.9, POLES.H - 0.42], [0.1, POLES.LOW]].map(([a, h]) => [p.x - p.dz * a, p.y + h, p.z + p.dx * a]);
// The next pole of this road after p, or the one after that where one is missing; none if a house stands in between. of(id, k) -> pole
export function joinPoles(p, of, inside = () => false) {
  for (const n of [1, 2]) {
    const q = of(p.id, p.k + n); if (!q) continue; if (q.sd !== p.sd || Math.hypot(q.x - p.x, q.z - p.z) < POLES.EVERY * 0.3) return null;
    for (const t of [0.15, 0.3, 0.5, 0.7, 0.85]) if (inside(p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t)) return null; return q;
  }
  return null;
}
// the wall a line to the nearest house ends at: { x, z, b: the house } or null. at(x, z) -> the house there
export function dropAt(p, at) {
  let best = null; const [near, far] = POLES.DROP, a0 = Math.atan2(p.dx * p.sd, -p.dz * p.sd);   // away from the road
  for (const o of [0, 0.4, -0.4, 0.85, -0.85]) { const cx = Math.cos(a0 + o), cz = Math.sin(a0 + o); for (let d = 2; d < (best ? best.d : far); d += 0.25) { const b = at(p.x + cx * d, p.z + cz * d); if (b) { if (d >= near) best = { x: p.x + cx * (d - 0.3), z: p.z + cz * (d - 0.3), b, d }; break; } } }
  return best;
}

const WOOD = '#7d6f60', ARMC = '#6f6256', IRON = '#7d8588', GLASS = '#c9d4d0', CANC = '#8f979b';
export function poleShape(can = false, far = false) {
  const S = new Shape(true), { H, ARM } = POLES, n = far ? 4 : 10;
  S.tube([0, -1, 0], [0, H, 0], 0.155, 0.1, n, WOOD); S.box(0, H - 0.6, 0.12, ARM, 0.055, 0.045, ARMC); if (far) return S;
  S.tube([0, H, 0], [0, H + 0.05, 0], 0.1, 0.02, n, WOOD); for (const s of [1, -1]) S.tube([s * 0.55, H - 0.62, 0.14], [0, H - 1.15, 0.1], 0.016, 0.016, 4, IRON);
  for (const a of [-0.9, 0.45, 0.9]) S.tube([a * ARM, H - 0.55, 0.12], [a * ARM, H - 0.4, 0.12], 0.045, 0.03, 6, GLASS);
  S.box(0.1, POLES.LOW, 0.06, 0.05, 0.07, 0.09, IRON); if (can) { S.tube([0.02, H - 2.35, -0.36], [0.02, H - 1.45, -0.36], 0.23, 0.23, 10, CANC, true).tube([0.02, H - 1.45, -0.36], [0.02, H - 1.3, -0.36], 0.05, 0.04, 6, GLASS); S.box(0, H - 1.9, -0.13, 0.05, 0.3, 0.06, IRON); }
  return S;
}

// All the wires near you in one draw call: a strip a span, bent by its sag, facing you, fading where it is thinner than a pixel
const SEG = 8;
export function wireGeometry(cap = 256) {
  const pos = [], idx = []; for (let i = 0; i <= SEG; i++) { pos.push(i / SEG, -1, 0, i / SEG, 1, 0); if (i) { const o = i * 2; idx.push(o - 2, o - 1, o, o - 1, o + 1, o); } }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  for (const [n, s] of [['wa', 3], ['wb', 4]]) { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); } g.instanceCount = 0; return g;
}
// how high a wire from height ya to yb hangs at t of its length L (the shader's own sum)
export const wireY = (ya, yb, L, t) => ya + (yb - ya) * t - 4 * t * (1 - t) * L * POLES.SAG;
export function wireMaterial() {
  const m = new THREE.MeshBasicMaterial({ color: '#23262a', side: THREE.DoubleSide, transparent: true, depthWrite: false });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.linePx = LINE_PX;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 wa; attribute vec4 wb; uniform float linePx; varying float vThin; varying vec2 vEdge;')
      .replace('#include <begin_vertex>', 'vec3 wd = wb.xyz - wa, transformed = wa + wd * position.x; transformed.y -= 4.0 * position.x * (1.0 - position.x) * wb.w; vec3 wdir = wd; wdir.y -= 4.0 * (1.0 - 2.0 * position.x) * wb.w;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec3 rd = (modelViewMatrix * vec4(wdir, 0.0)).xyz, ax = normalize(cross(rd, mvPosition.xyz) + vec3(0.0, 1e-5, 0.0));
        float px = max(-mvPosition.z, 0.1) * 2.0 / (projectionMatrix[1][1] * linePx), wide = max(${POLES.WIRE.toFixed(3)}, 0.5 * px), all = wide + 0.5 * px; vEdge = vec2(position.y, 1.0) * all / px;
        vThin = ${POLES.WIRE.toFixed(3)} / wide; mvPosition.xyz += ax * position.y * all; gl_Position = projectionMatrix * mvPosition;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vThin; varying vec2 vEdge;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= clamp(1.35 * sqrt(vThin), 0.0, 0.92) * clamp(vEdge.y - abs(vEdge.x), 0.0, 1.0);   // (its edge half covers a pixel: no steps, also where nothing smooths them)');
  };
  m.customProgramCacheKey = () => 'dl-wire-1'; return m;
}
export class Wires {
  constructor(root) { this.root = root; this.mat = wireMaterial(); this.n = 0; this.cap = 0; this.grow(256); }
  grow(cap) {
    const old = this.mesh, g = wireGeometry(cap), m = this.mesh = new THREE.Mesh(g, this.mat); m.name = 'wires'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 1.5; m.visible = false; this.cap = cap;
    if (old) { for (const k of ['wa', 'wb']) g.attributes[k].array.set(old.geometry.attributes[k].array); this.root.remove(old); old.geometry.dispose(); } this.root.add(m);
  }
  begin() { this.n = 0; }
  put(a, b) {
    if (this.n >= this.cap) this.grow(this.cap * 2); const { wa, wb } = this.mesh.geometry.attributes, i = this.n++; wa.array.set(a, i * 3); wb.array.set(b, i * 4); wb.array[i * 4 + 3] = Math.hypot(b[0] - a[0], b[2] - a[2]) * POLES.SAG;
  }
  end() { const m = this.mesh, g = m.geometry; g.instanceCount = this.n; m.visible = this.n > 0; sent(this.n, g.attributes.wa, g.attributes.wb); }
  dispose() { this.root.remove(this.mesh); this.mesh.geometry.dispose(); this.mat.dispose(); }
}
