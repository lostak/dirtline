// What an air bag looks like (src/airbag.js has its rules): the kicker of birch boards on its frame, the bag behind it, quilted, bulging at the
// sides and pressed in where somebody lies or rolls, the fan that keeps it up, and flags along the run-up. Fetched when the first one goes up.
import * as THREE from '../vendor/three.module.min.js';
import { BAG, WELL, FOOT, HEAD, KICK, bagAt, kickerAt, spotOn } from './airbag.js';
import { Shape } from './lifts.js';
import { wettenAs } from './rain.js';
import { grained } from './woodgrain.js';

export const DENTS = 6;   // how many are pressed in at once
const PLY = '#d2b283', RAIL = '#b08a58', STEEL = '#8d959b', ORANGE = '#ff6a1f', NAVY = '#123a5c', DARK = '#1b1d20', f = (v) => v.toFixed(3);
// m the cloth stands over its shape: pillows between the seams, which run across every SEAM m and twice along it
const SEAM = 1.45, tuft = (s, c) => 0.085 * Math.sqrt(Math.abs(Math.sin(Math.PI * s / SEAM))) * (0.75 + 0.25 * Math.sqrt(Math.abs(Math.cos(Math.PI * c / BAG.WIDE * 1.5))));

// the cloth. Vertices by (s, c, side), y over the sea; spot: m along and across, and how far down its side
export function bagGeometry(b, ground, fine = true) {
  const S = [], C = [], pos = [], spot = [], idx = [], ds = fine ? SEAM / 6 : SEAM / 2, e = [0, 0.06, 0.18, 0.36, 0.6, 0.9];
  for (let s = 0; s < BAG.LEN - 0.95; s += ds) S.push(s); for (const q of [...e].reverse()) S.push(BAG.LEN - q);
  for (const q of e) C.push(-BAG.WIDE + q); const n = fine ? 16 : 7; for (let i = 1; i < n; i++) C.push((-BAG.WIDE + 0.9) + (2 * BAG.WIDE - 1.8) * i / n); for (const q of [...e].reverse()) C.push(BAG.WIDE - q);
  const top = (s, c) => { const p = spotOn(b, HEAD + s, c), k = Math.max(0.002, Math.min(s + 0.3, BAG.LEN - s, BAG.WIDE - Math.abs(c))); return [p.x - b.x, ground(p.x, p.z) + (bagAt(HEAD + Math.max(s, 0.001), c) || bagAt(HEAD + Math.min(Math.max(s, 0.01), BAG.LEN - 0.01), c * 0.998)) + tuft(s, c) * Math.min(1, k / 0.8), p.z - b.z]; };
  const put = (P, s, c, d) => { pos.push(...P); spot.push(s, c, d); return pos.length / 3 - 1; }, grid = S.map((s) => C.map((c) => put(top(s, c), s, c, 0)));
  const face = (a, b2, c, d) => idx.push(a, b2, c, a, c, d);
  for (let i = 0; i + 1 < S.length; i++) for (let j = 0; j + 1 < C.length; j++) face(grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]);
  // round it: from the edge out and down to the ground, like a cushion
  const rim = [...C.map((c) => [0, c, -1, 0]), ...S.slice(1).map((s) => [s, BAG.WIDE, 0, 1]), ...C.slice(0, -1).reverse().map((c) => [BAG.LEN, c, 1, 0]), ...S.slice(1, -1).reverse().map((s) => [s, -BAG.WIDE, 0, -1])], K = fine ? 7 : 3; let last = null, first = null;
  for (const [s, c, os, oc] of [...rim, rim[0]]) {
    const T = top(s, c), low = spotOn(b, HEAD + s, c), y1 = ground(low.x, low.z) - 0.15, col = []; for (let k = 0; k <= K; k++) { const t = k / K, out = (os < 0 ? 0 : 0.3 + 0.04 * Math.sin(Math.PI * (s + c) / SEAM) ** 2) * Math.sin(Math.PI * Math.min(1, t * 1.02)) ** 0.7, p = spotOn(b, HEAD + s + os * out, c + oc * out); col.push(put([p.x - b.x, T[1] + (y1 - T[1]) * t, p.z - b.z], s, c, t * Math.max(0.4, T[1] - y1) + 0.01)); }
    if (last) for (let k = 0; k < K; k++) face(last[k], last[k + 1], col[k + 1], col[k]); last = col; first ||= col;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('spot', new THREE.Float32BufferAttribute(spot, 3)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); g.boundingSphere.radius += 1; return g;
}
export function bagMaterial(U) {
  const m = new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.dents = U; sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 spot; varying vec3 vSpot; uniform vec4 dents[${DENTS}];
      vec3 pressed(vec2 p) { vec3 o = vec3(0.0); for (int i = 0; i < ${DENTS}; i++) { vec2 d = p - dents[i].xy; float e = dents[i].z * exp(-dot(d, d) * ${f(1 / (WELL * WELL))}); o += vec3(e, d * e * ${f(2 / (WELL * WELL))}); } return o; }`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 press = pressed((modelMatrix * vec4(position, 1.0)).xz); { float up = max(objectNormal.y, 0.0); objectNormal = normalize(objectNormal - vec3(press.y, 0.0, press.z) * up); }')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = spot; transformed.y -= press.x * smoothstep(1.2, 0.0, spot.z);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSpot;
      float over(float e, float v) { float w = fwidth(v) + 1e-4; return smoothstep(e - w, e + w, v); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        float s = vSpot.x, c = vSpot.y, d = vSpot.z, a = abs(c);
        vec3 navy = vec3(0.012, 0.055, 0.125), blue = vec3(0.03, 0.17, 0.34), orange = vec3(0.95, 0.16, 0.014), pale = vec3(0.72, 0.76, 0.78);
        // down the middle: broad arrows the way you ride, ever closer to the foot
        float q = (s - a * 0.55 - 1.0) / 4.35, w = fwidth(q) + 1e-4, k = fract(q), bar = smoothstep(0.0, w, k) * (1.0 - smoothstep(0.42 - w, 0.42, k));
        vec3 cloth = mix(navy, blue, bar * (1.0 - over(3.3, a)));
        // where a good jump comes down: a ring and a dot
        float r = length(vec2((s - 9.0) * 0.62, c)); cloth = mix(cloth, pale, over(1.55, r) * (1.0 - over(1.95, r))); cloth = mix(cloth, orange, 1.0 - over(0.55, r));
        cloth = mix(cloth, pale, over(3.62, a) * (1.0 - over(3.78, a))); cloth = mix(cloth, orange, over(3.95, a)); cloth = mix(cloth, orange, over(${f(BAG.LEN - 1.3)}, s));
        // its sides: orange over, a pale band, navy down to the ground
        if (d > 0.0) { cloth = mix(orange, pale, over(0.32, d)); cloth = mix(cloth, navy, over(0.48, d)); }
        // seams: sewn down, with a shade beside them
        float e = abs(fract(s / ${f(SEAM)} + 0.5) - 0.5) * ${f(SEAM)}; cloth *= 0.62 + 0.38 * smoothstep(0.0, 0.05 + fwidth(s), e);
        diffuseColor.rgb = cloth * (0.94 + 0.06 * sin(s * 37.0) * sin(c * 41.0));
      }`);
  };
  m.customProgramCacheKey = () => 'dirtline-airbag'; return wettenAs(m, 'roof', 0);
}
// the kicker, the fan with its hose, and the flags: one shape. (+z is the way down)
export function kickerShape(b, ground) {
  const M = new Shape(true), [dx, dz] = b.d, H = BAG.HALF, y = (s, c) => { const p = spotOn(b, s, c); return ground(p.x, p.z); }, y0 = y(0, 0), P = (s, c, up = 0) => [-c, y(s, c) - y0 + up, s];   // (its right is -x for who looks along +z)
  const at = () => M.at(0, 0, 0, dx, dz); at();
  // boards across, each as the circle has it there, a little gap between them; their grain runs across
  const N = 26; for (let i = 0; i < N; i++) { const s0 = KICK.len * i / N + 0.008, s1 = KICK.len * (i + 1) / N - 0.008, h0 = kickerAt(s0, 0), h1 = kickerAt(s1, 0), from = M.pos.length / 3, A = P(s0, -H, h0), B = P(s0, H, h0), C = P(s1, H, h1), D = P(s1, -H, h1), low = ([x, h, z]) => [x, h - 0.045, z], id = M.piece(0, i * 0.37, s0); M.quad(D, C, B, A, PLY).quad(low(A), low(B), low(C), low(D), RAIL).quad(D, low(D), low(C), C, PLY).quad(A, low(A), low(D), D, RAIL).quad(C, low(C), low(B), B, RAIL);
    [[H, 0.25], [-H, 0.25], [-H, 0.05], [H, 0.25], [-H, 0.05], [H, 0.05]].forEach(([u, v], k) => M.gra.push(from + k, u + i * 3.1, v, id, 1)); }
  M.quad(P(KICK.len - 0.16, H, kickerAt(KICK.len - 0.16, 0) + 0.006), P(KICK.len - 0.16, -H, kickerAt(KICK.len - 0.16, 0) + 0.006), P(KICK.len - 0.01, -H, kickerAt(KICK.len - 0.01, 0) + 0.006), P(KICK.len - 0.01, H, kickerAt(KICK.len - 0.01, 0) + 0.006), ORANGE);
  // its frame: posts, a rail under the boards, braces crosswise, and a panel in the crew's colours on either side
  for (const k of [-1, 1]) {
    const c = k * (H - 0.06); let was = null; for (const s of [1.3, 2.3, 3.3, 4.3, KICK.len - 0.1]) { const h = kickerAt(s, 0) - 0.05, a = P(s, c, -0.1), t = P(s, c, h); M.tube(a, t, 0.035, 0.035, 6, STEEL); if (was) { M.tube(was[1], t, 0.03, 0.03, 5, STEEL).tube(was[0], t, 0.018, 0.018, 4, STEEL); if (h > 1) M.tube(was[1], a, 0.018, 0.018, 4, STEEL); } was = [a, t]; }
    const c1 = k * (H + 0.02), n = 9, s0 = 2.1; for (let i = 0; i < n; i++) { const a = s0 + (KICK.len - 0.03 - s0) * i / n, e = s0 + (KICK.len - 0.03 - s0) * (i + 1) / n, h = (s) => kickerAt(s, 0) - 0.02, lo = (s) => Math.max(0.05, h(s) - 0.62); const Q = [P(a, c1, h(a)), P(e, c1, h(e)), P(e, c1, lo(e)), P(a, c1, lo(a))]; M.quad(...Q, NAVY).quad(...Q.reverse(), NAVY); const R = [P(a, c1 + k * 0.004, h(a) - 0.02), P(e, c1 + k * 0.004, h(e) - 0.02), P(e, c1 + k * 0.004, h(e) - 0.13), P(a, c1 + k * 0.004, h(a) - 0.13)]; M.quad(...R, ORANGE).quad(...R.reverse(), ORANGE); }
  }
  for (const s of [3.3, KICK.len - 0.1]) { const h = kickerAt(s, 0) - 0.1; M.tube(P(s, -H + 0.06, 0.1), P(s, H - 0.06, h), 0.018, 0.018, 4, STEEL).tube(P(s, H - 0.06, 0.1), P(s, -H + 0.06, h), 0.018, 0.018, 4, STEEL); }
  // a tall flag on either side of the take-off, cut like a feather
  for (const k of [-1, 1]) {
    const F = P(KICK.len - 0.8, k * (H + 1.1)), HIGH = 4.3, W = 0.8, B = 0.66, n = 18, line = (t) => { const e = Math.max(0, t - B) / (1 - B); return [F[0], F[1] + HIGH * (Math.min(t, B) + (1 - B) * 0.7 * Math.sin(e * Math.PI / 2)), F[2] - W * e * e]; }, edge = (t) => { const q = line(t), low = Math.max(0, (t - 0.2) / 0.13); return [q[0], q[1] - 0.12 * W, F[2] - Math.max(F[2] - q[2], W * Math.min(1, low))]; };
    let p = [F[0], F[1] - 0.3, F[2]]; for (let i = 1; i <= n; i++) { const q = line(i / n); M.tube(p, q, 0.026 - i * 0.0009, 0.0251 - i * 0.0009, 5, STEEL); p = q; }
    for (let i = 4; i < n; i++) { const t0 = Math.max(0.2, i / n), t1 = (i + 1) / n, col = i === 7 || i === 8 ? '#e9ecec' : k > 0 ? ORANGE : NAVY, Q = [line(t0), line(t1), edge(t1), edge(t0)]; M.quad(...Q, col).quad(...Q.reverse(), col); }
  }
  // along the run-up: short stakes with a pennant, orange on the right, navy on the left
  for (let s = -6; s >= -b.run; s -= 8) for (const k of [-1, 1]) { const F = P(s, k * 1.75), col = k > 0 ? ORANGE : NAVY; M.tube([F[0], F[1] - 0.2, F[2]], [F[0], F[1] + 0.85, F[2]], 0.014, 0.012, 5, '#e9ecec', true); const T = [[F[0], F[1] + 0.83, F[2]], [F[0], F[1] + 0.58, F[2]], [F[0], F[1] + 0.705, F[2] - 0.34]]; for (const v of T) M.v(v, col); for (const v of [...T].reverse()) M.v(v, col); }
  // the fan: a drum in a cage, its hose into the side of the bag
  { const s = HEAD + 6, c = -BAG.WIDE - 1.5, F = P(s, c), A = [F[0], F[1] + 0.42, F[2]], T = P(s, -BAG.WIDE - 0.1, 0.4); M.box(F[0], F[1] + 0.42, F[2], 0.34, 0.4, 0.34, DARK).tube([A[0] + 0.3, A[1], A[2]], [A[0] + 0.36, A[1], A[2]], 0.3, 0.3, 16, STEEL, true); let p = [A[0] - 0.3, A[1], A[2]]; for (let i = 1; i <= 6; i++) { const t = i / 6, q = [A[0] - 0.3 + (T[0] - A[0] + 0.3) * t, A[1] + (T[1] - A[1]) * t - 0.1 * Math.sin(Math.PI * t), A[2]]; M.tube(p, q, 0.2 - 0.012 * (i % 2), 0.2 - 0.012 * ((i + 1) % 2), 10, '#e3b21f'); p = q; } }
  return M;
}

export class BagLook {
  constructor(scene) { this.scene = scene; this.at = new Map(); this.U = { value: Array.from({ length: DENTS }, () => new THREE.Vector4(0, 0, 0, 0)) }; this.cloth = this.wood = null; }
  // bags: those that stand; has(b): is the ground there yet; ground(x, z) -> m. How it is built goes by the ground, so once more when that came in finer (epoch)
  show(bags, ground, has) {
    for (const [key, o] of this.at) if (!bags.some((b) => b.key === key)) this.off(key, o);
    for (const b of bags) {
      const mid = spotOn(b, FOOT, 0), y = has(b) ? ground(b.x, b.z) + ground(mid.x, mid.z) * 3 : null, was = this.at.get(b.key); if (y == null || was && Math.abs(was.y - y) < 0.02) continue; if (was) this.off(b.key, was);
      const rel = new THREE.Vector3(b.x, 0, b.z), y0 = ground(b.x, b.z), cloth = new THREE.Mesh(bagGeometry(b, ground), this.cloth ||= bagMaterial(this.U)), wood = new THREE.Mesh(kickerShape(b, ground).geometry('#ffffff'), this.wood ||= wettenAs(grained(new THREE.MeshLambertMaterial({ vertexColors: true })), 'roof', 0, 'wood'));
      cloth.name = 'air bag'; wood.name = 'kicker'; cloth.position.copy(rel); wood.position.copy(rel).setY(y0); for (const m of [cloth, wood]) { m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); this.scene.add(m); } this.at.set(b.key, { y, cloth, wood });
    }
  }
  // dents: [{ x, z, d }] m deep
  press(dents) { this.U.value.forEach((v, i) => { const q = dents[i]; if (q) v.set(q.x, q.z, q.d, 0); else v.set(0, 0, 0, 0); }); }
  off(key, o) { for (const m of [o.cloth, o.wood]) { this.scene.remove(m); m.geometry.dispose(); } this.at.delete(key); }
  clear() { for (const [k, o] of this.at) this.off(k, o); this.press([]); }
}
