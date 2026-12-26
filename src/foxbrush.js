import * as THREE from '../vendor/three.module.min.js';
import { hipsOf } from './model.js';
// The fox's tail (a brush, properly) that the fox of a game of Foxtail (src/foxtail.js) wears on their belt: a string of points that
// hangs, swings and streams out behind, with layers of fur drawn round it. There is one in the world at most, so it is worked out here
// rather than in a shader: a few dozen corners a frame.
export const BRUSH = {
  N: 8, SEG: 0.095,                              // points along it, m between two
  R: 0.115,                                      // m from its middle to the fur's ends at the thickest
  AIR: 2.6, G: 7, CALM: 7,                       // 1/s, how much the wind takes it along; m/s^2, less than a stone's because fur floats; 1/s, how fast a swing dies down
  STIFF: [0.5, 0.05],                            // how much of the way back to its own bend each step, at the belt and at the end
  SAG: 0.2,                                      // m below the belt at most: the rear wheel is there
  JUMP: 3,                                       // m in one frame: set down elsewhere, so it starts afresh
  LAYERS: 12, SIDES: 14, WHITE: 0.7,               // tufts along it, corners round it (every other one a tip), white from here on
};
const STEP = 1 / 90;   // s at most between two looks at the string

// the string: pure numbers, x y z of each point
export class Swing {
  constructor() { this.p = new Float64Array(BRUSH.N * 3); this.was = new Float64Array(BRUSH.N * 3); this.root = null; this.t = 0; }
  // its own bend: up a little from the belt, then over and down
  rest(i, back, out) { const a = 0.85 - i * 0.2; out[0] = back[0] * Math.cos(a); out[1] = back[1] * Math.cos(a) + Math.sin(a); out[2] = back[2] * Math.cos(a); return out; }
  set(root, back) {
    const d = [0, 0, 0], p = this.p; p.set(root, 0);
    for (let i = 1; i < BRUSH.N; i++) { this.rest(i, back, d); for (let k = 0; k < 3; k++) p[i * 3 + k] = p[i * 3 - 3 + k] + d[k] * BRUSH.SEG; }
    this.was.set(p); this.root = [...root];
  }
  // root: the belt; back: unit vector backwards, both in the world
  step(dt, root, back) {
    if (!this.root || Math.hypot(root[0] - this.root[0], root[1] - this.root[1], root[2] - this.root[2]) > BRUSH.JUMP) { this.set(root, back); return; }
    const T = Math.min(dt, 0.1); if (!(T > 1e-4)) return; const n = Math.ceil(T / STEP), h = T / n, from = this.root, p = this.p, was = this.was, d = [0, 0, 0];
    const go = [0, 1, 2].map((k) => (root[k] - from[k]) / n), keep = Math.exp(-BRUSH.CALM * h), v = Math.hypot(go[0], go[2]) / h, flap = Math.min(1, v / 10) * 0.6, pull = 1 - (1 - 0.3) ** (h / STEP), last = this.h ? h / this.h : 1; this.h = h;
    for (let s = 1; s <= n; s++) {
      this.t += h; for (let k = 0; k < 3; k++) p[k] = from[k] + (root[k] - from[k]) * s / n;
      for (let i = 1; i < BRUSH.N; i++) {
        const j = i * 3, f = i / (BRUSH.N - 1), stiff = BRUSH.STIFF[0] + (BRUSH.STIFF[1] - BRUSH.STIFF[0]) * Math.sqrt(f), side = Math.sin(this.t * 13 - i * 0.8) * flap * f;
        for (let k = 0; k < 3; k++) { const old = p[j + k]; p[j + k] += go[k] * (1 - BRUSH.AIR * h) + (old - was[j + k]) * (s === 1 ? last : 1) * keep + (k === 1 ? -BRUSH.G * h * h : 0); was[j + k] = old + go[k]; }
        this.rest(i, back, d); d[0] += -back[2] * side; d[2] += back[0] * side;
        for (let k = 0; k < 3; k++) p[j + k] += (p[j - 3 + k] + d[k] * BRUSH.SEG - p[j + k]) * stiff * pull;
        p[j + 1] = Math.max(p[j + 1], p[1] - BRUSH.SAG);
        const x = p[j] - p[j - 3], y = p[j + 1] - p[j - 2], z = p[j + 2] - p[j - 1], l = BRUSH.SEG / (Math.hypot(x, y, z) || 1);   // (never longer than it is)
        p[j] = p[j - 3] + x * l; p[j + 1] = p[j - 2] + y * l; p[j + 2] = p[j - 1] + z * l;
      }
    }
    this.root = [...root];
  }
}

// how thick it is at u (0 the belt .. 1 the end), a share of R
export const thick = (u) => Math.max(0, Math.min(1, 0.22 + 2.1 * u) * Math.sqrt(Math.max(0, 1 - Math.max(0, (u - 0.62) / 0.38) ** 2)));
const { N, LAYERS: K, SIDES: S } = BRUSH;
function build() {
  const g = new THREE.BufferGeometry(), n = K * S * 2, index = [], color = new Float32Array(n * 3), red = new THREE.Color('#d9601a'), dark = new THREE.Color('#8a3710'), white = new THREE.Color('#f4efe6'), c = new THREE.Color();
  for (let l = 0; l < K; l++) for (let s = 0; s < S; s++) {
    const a = l * S * 2 + s, b = a + S, a1 = l * S * 2 + (s + 1) % S, b1 = a1 + S; index.push(a, b, a1, a1, b, b1);
    const u = l / K; c.copy(u >= BRUSH.WHITE - 1e-6 ? white : red); c.lerp(dark, u < 0.12 ? 0.55 : 0); c.toArray(color, b * 3); c.multiplyScalar(0.62).toArray(color, a * 3);   // (darker down in the fur)
  }
  for (const [name, a] of [['position', new Float32Array(n * 3)], ['normal', new Float32Array(n * 3)], ['color', color]]) g.setAttribute(name, new THREE.BufferAttribute(a, 3).setUsage(name === 'color' ? THREE.StaticDrawUsage : THREE.DynamicDrawUsage));
  g.setIndex(index); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), N * BRUSH.SEG + 0.2); return g;
}
const _t = new THREE.Vector3(), _s = new THREE.Vector3(), _u = new THREE.Vector3(), _o = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), hip = new THREE.Vector3(), back = new THREE.Vector3();
export class FoxBrush {
  constructor(scene) {
    this.scene = scene; this.swing = new Swing(); this.on = null;
    this.mesh = new THREE.Mesh(build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide })); this.mesh.visible = false; this.mesh.name = 'fox tail'; scene.add(this.mesh);
  }
  // model: who wears it (src/model.js), or null
  update(dt, model) {
    const show = !!model && model.visible; this.mesh.visible = show; if (!show) { this.on = null; return; }
    hipsOf(model, hip, back); if (this.on !== model) { this.on = model; this.swing.root = null; }
    this.swing.step(dt, [hip.x, hip.y, hip.z], [back.x, back.y, back.z]); this.draw();
  }
  draw() {
    const p = this.swing.p, g = this.mesh.geometry, P = g.attributes.position, Q = g.attributes.normal, X = p[0], Y = p[1], Z = p[2]; this.mesh.position.set(X, Y, Z);
    const at = (u) => { const f = Math.min(N - 1, Math.max(0, u) * (N - 1)), i = Math.min(N - 2, Math.floor(f)) * 3, k = f - i / 3; _o.set(p[i] + (p[i + 3] - p[i]) * k - X, p[i + 1] + (p[i + 4] - p[i + 1]) * k - Y, p[i + 2] + (p[i + 5] - p[i + 2]) * k - Z); _t.set(p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]).normalize(); _s.crossVectors(UP, _t); if (_s.lengthSq() < 1e-6) _s.set(1, 0, 0); _s.normalize(); _u.crossVectors(_t, _s); };
    for (let l = 0; l < K; l++) for (const end of [0, 1]) {
      const u = (l + end * 1.55) / (K + 0.55); at(u); const r = BRUSH.R * (end ? Math.max(l === K - 1 ? 0 : 0.25, thick(Math.min(1, u))) : 0.62 * thick(l / K));
      for (let s = 0; s < S; s++) {
        const a = (s + (l % 2) * 0.5) / S * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), long = end ? (s % 2 ? 0.035 : -0.022) : 0, rr = r * (end && s % 2 ? 1.12 : 1), i = l * S * 2 + end * S + s;
        P.setXYZ(i, _o.x + (_s.x * x + _u.x * y) * rr + _t.x * long, _o.y + (_s.y * x + _u.y * y) * rr + _t.y * long, _o.z + (_s.z * x + _u.z * y) * rr + _t.z * long);
        Q.setXYZ(i, (_s.x * x + _u.x * y) * 0.94 + _t.x * 0.34, (_s.y * x + _u.y * y) * 0.94 + _t.y * 0.34, (_s.z * x + _u.z * y) * 0.94 + _t.z * 0.34);
      }
    }
    P.needsUpdate = Q.needsUpdate = true;
  }
  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
