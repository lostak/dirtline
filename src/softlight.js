// Glow for Low, which has no pass over the finished frame, and the sun's beams in the air, for every quality. Medium and High take their glow
// from the frame itself (src/bloom.js) and the glare round the sun too (the shafts in src/post.js); here each thing that shines wears its own halo: a lit window on the wall round it (src/buildings.js), a shop's
// board round its edge, a rider's lamps as two small discs. And the sun's beams through a wood are looked up where the haze is lit: the
// trees' shadows on the ground (src/treeshade.js) say which of the air in front of you the sun reaches. Nothing of it is drawn by day or
// under a cloud, so a clear ride at noon pays nothing.
import * as THREE from '../vendor/three.module.min.js';
import { TREE_TEX, TREE_R, TREE_G, TREE_S, TSH } from './treeshade.js';

export const SOFT = {
  WINDOW: { NEAR: 4, FAR: 6, SHARE: [0.16, 0.12], EDGE: 0.14 },   // the two sizes the picture of a window is blurred to (levels of its texture), how much of each; share of a bay's width it fades over to the next bay
  BOARD: { OUT: 0.75, GAIN: 0.34 },                              // m round a board
  LAMP: { REAR: 0.17, FRONT: 0.24, GAIN: 0.55 },                 // m: the discs' radius
  // m: from the first (what is nearer hides them) to the last look up into the haze, and how many; the cone they are drawn in (tangent); how high the crowns reach (m)
  BEAM: { FROM: 5.6, TO: 38, LOOKS: 7, NET: 36, WIDE: 0.62, TIGHT: 1.5, CROWN: [9, 17], GAIN: 0.85, DEEP: 2, OPEN: 0.16, THIN: 24, EASE: 2.5 },
};
const f = (v) => v.toFixed(4);
// 1: this frame goes straight to the screen, and what shines needs its halo
export const softOn = { value: 0 };

// ---- a window's halo: the wall in its bay, from the picture of the bay blurred by its own smaller sizes ----
export const WINDOW_GLSL = `
uniform float softOn;
float paneGlow(sampler2DArray bays, vec2 q, float kind) {
  vec2 at = fract(q); float side = min(at.x, 1.0 - at.x), k = smoothstep(0.0, ${f(SOFT.WINDOW.EDGE)}, side);
  return k * (${f(SOFT.WINDOW.SHARE[0])} * textureLod(bays, vec3(at, kind), ${SOFT.WINDOW.NEAR}.0).g + ${f(SOFT.WINDOW.SHARE[1])} * textureLod(bays, vec3(at, kind), ${SOFT.WINDOW.FAR}.0).g);
}`;

const added = (o) => new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, ...o });
// ---- a board's halo: one square a board, a little before the wall, faint round the edge ----
export const boardHalo = (x, y, w, h) => { const d = Math.hypot(Math.max(0, Math.abs(x) - w / 2), Math.max(0, Math.abs(y) - h / 2)), k = Math.max(0, 1 - d / SOFT.BOARD.OUT); return SOFT.BOARD.GAIN * k * k * k; };   // JS twin
export const BOARD_HALO = added({
  uniforms: { k: { value: 0 } },
  vertexShader: `varying vec2 vAt; flat out vec2 vHalf; flat out vec3 vTint;
    void main() { vec2 size = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz)); vHalf = size * 0.5; vAt = position.xy * (size + ${f(SOFT.BOARD.OUT * 2)}); vTint = instanceColor;
      gl_Position = projectionMatrix * modelViewMatrix * vec4((instanceMatrix * vec4(vAt / size, 0.12, 1.0)).xyz, 1.0); }`,
  fragmentShader: `varying vec2 vAt; flat in vec2 vHalf; flat in vec3 vTint; uniform float k;
    void main() { float s = max(0.0, 1.0 - length(max(abs(vAt) - vHalf, 0.0)) * ${f(1 / SOFT.BOARD.OUT)}); gl_FragColor = vec4(vTint * (${f(SOFT.BOARD.GAIN)} * k * s * s * s), 1.0); }`,
});
// ---- a rider's two lamps: discs that turn to the eye, seen from the side they shine to ----
export const LAMP_HALO = added({
  uniforms: { k: { value: 0 } },
  vertexShader: `attribute vec4 spot; varying vec2 vAt; flat out vec3 vTint;
    void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vec3 way = normalize((modelViewMatrix * vec4(0.0, 0.0, spot.w, 0.0)).xyz); float to = dot(way, normalize(-p.xyz));
      vAt = spot.xy; vTint = (spot.w > 0.0 ? vec3(1.0, 0.1, 0.05) : vec3(1.0, 0.94, 0.82)) * smoothstep(-0.1, 0.5, to); p.xy += spot.xy * spot.z * (1.0 + 0.02 * -p.z); p.xyz -= normalize(p.xyz) * 0.1; gl_Position = projectionMatrix * p; }`,
  fragmentShader: `varying vec2 vAt; flat in vec3 vTint; uniform float k; void main() { float s = max(0.0, 1.0 - length(vAt)); gl_FragColor = vec4(vTint * (${f(SOFT.LAMP.GAIN)} * k * s * s * (0.5 + s)), 1.0); }`,
});
let lampGeo = null;
export function lampHalo() {
  if (!lampGeo) {
    const p = [], s = [], ix = []; for (const [y, z, r, way] of [[0.152, -0.09, SOFT.LAMP.FRONT, -1], [0.075, 0.157, SOFT.LAMP.REAR, 1]]) { const o = p.length / 3; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.push(0, y, z); s.push(a, b, r, way); } ix.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    lampGeo = new THREE.BufferGeometry(); lampGeo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); lampGeo.setAttribute('spot', new THREE.Float32BufferAttribute(s, 4)); lampGeo.setIndex(ix); lampGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.1, 0), 0.6);
  }
  const m = new THREE.Mesh(lampGeo, LAMP_HALO); m.name = 'lamp halo'; m.renderOrder = 2.7; return m;
}
// on: Low; lit: how many windows are lit (0..1); lamp: the riders' lamps
export function setSoft(on, lit, lamp) {
  softOn.value = on && lit > 0.02 ? 1 : 0;
  BOARD_HALO.uniforms.k.value = lit; BOARD_HALO.visible = on && lit > 0.02;
  LAMP_HALO.uniforms.k.value = lamp; LAMP_HALO.visible = on && lamp > 0.02;
}
setSoft(false, 0, 0);

// ---- the sun's beams ----
// the looks along a line of sight: [m from the eye, share] (the haze behind counts for less: what is before it dims it)
export const looks = () => { const { FROM, TO, LOOKS, THIN } = SOFT.BEAM, L = Array.from({ length: LOOKS }, (_, i) => FROM * (TO / FROM) ** ((i + 0.5) / LOOKS)), w = L.map((t) => t * Math.exp(-t / THIN)), s = w.reduce((a, b) => a + b, 0); return L.map((t, i) => [t, w[i] / s]); };
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// how much of the air along d (unit) from (x, y, z) the sun reaches, 0..1 (JS twin). F, G: the trees' field and its ground
export function beamAt(F, G, x, y, z, d, run) {
  let sum = 0; const w = F.n * F.cell;
  for (const [t, share] of looks()) {
    const px = x + d[0] * t, py = y + d[1] * t, pz = z + d[2] * t, h = py - G.at(px, pz), gx = px - h * run[0], gz = pz - h * run[1]; if (h < 0) continue;
    const u = (gx - F.x0) / w, v = (gz - F.z0) / w, stop = u > 0 && v > 0 && u < 1 && v < 1 ? F.sample(F.sun, gx, gz) : 0; sum += share * (1 - stop * (1 - sstep(...SOFT.BEAM.CROWN, h)));
  }
  return sum;
}
// how much of the sun stands over the mountains as seen from c (0..1): its face is half a degree wide
export function overLand(c, sun, high) {
  const l = Math.hypot(sun.x, sun.z); let gap = Infinity; if (l < 1e-3) return 1;
  for (let i = 0, d = 40; i < 16; i++, d *= 1.42) { const y = high(c.x + sun.x / l * d, c.z + sun.z / l * d); if (y != null && y === y) gap = Math.min(gap, sun.y / l - (y - c.y) / d); }
  return Math.min(1, Math.max(0, 0.5 + gap / 0.02));
}
// the net: a square of B.NET cells a side without those outside the round
export function beamNet(n = SOFT.BEAM.NET) {
  const g = new THREE.PlaneGeometry(2, 2, n, n), p = g.attributes.position, ix = [], I = g.index; for (let i = 0; i < I.count; i += 6) { const c = [0, 1, 2, 3, 4, 5].map((k) => I.getX(i + k)); if (c.some((v) => Math.hypot(p.getX(v), p.getY(v)) < 1)) ix.push(...c); }
  g.setIndex(ix); return g;
}
export class Beams {
  constructor(scene) {
    const B = SOFT.BEAM, g = beamNet(); this.k = this.wood = this.open = this.want = this.t = 0;
    this.mat = added({
      uniforms: { sun: { value: new THREE.Vector3(0, 1, 0) }, tint: { value: new THREE.Color() }, tTreeOcc: { value: TREE_TEX.occ }, tTreeGround: { value: TREE_TEX.ground }, treeR: { value: TREE_R }, treeG: { value: TREE_G }, treeS: { value: TREE_S } },
      // worked out at the corners of a net over the cone, finer there than the shadows' own texels, not for every dot: a wood's beams are soft,
      // and a phone at sunset has half its picture under them
      vertexShader: `uniform highp sampler2DArray tTreeOcc; uniform highp sampler2DArray tTreeGround; uniform vec4 treeR, treeG, treeS; uniform vec3 sun; varying float vLit;
        float over(vec3 p) { return p.y - treeG.w - textureLod(tTreeGround, vec3((p.xz - treeG.xy) * treeG.z, 0.0), 0.0).r; }   // m over the ground
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * w; vec3 d = normalize(w.xyz - cameraPosition), p; vec2 g; float h, sum = 0.0;
          ${looks().map(([t, share]) => `p = cameraPosition + d * ${f(t)}; h = over(p); g = (p.xz - h * treeS.xy - treeR.xy) * treeR.z;
          sum += h <= 0.0 ? 0.0 : ${f(share)} * (1.0 - textureLod(tTreeOcc, vec3(g, 0.0), 0.0).r * step(max(g.x, g.y), treeS.w) * step(0.0, min(g.x, g.y)) * (1.0 - smoothstep(${B.CROWN.map(f).join(', ')}, h)));`).join('\n          ')}
          // (where it is cut off by the ground there is none of it left to cut)
          vLit = sum * smoothstep(0.0, 1.6, over(cameraPosition + d * ${f(B.FROM)})) * pow(max(0.0, 1.0 - length(position.xy)), ${f(B.TIGHT)});
        }`,
      fragmentShader: 'uniform vec3 tint; varying float vLit; void main() { gl_FragColor = vec4(tint * vLit, 1.0); }',
    });
    const m = this.mesh = new THREE.Mesh(g, this.mat); m.name = 'sun beams'; m.frustumCulled = false; m.renderOrder = 2.8; m.visible = false; scene.add(m); this.r = new THREE.Vector3(); this.u = new THREE.Vector3(); this.f = new THREE.Vector3();
  }
  // rays: how strong the light's beams are (0: none); shade: the trees' (src/treeshade.js); high(x, z): the land's height, mountains and all
  // deep: the picture goes through the pass after the scene, which works in linear light and adds the glare of the sun itself (src/post.js)
  update(dt, on, camera, sun, rays, colour, shade, high, deep = false) {
    const B = SOFT.BEAM, m = this.mesh; camera.getWorldDirection(this.f); const F = shade && shade.field, c = camera.position;
    if ((this.t -= dt) <= 0) { this.t = 0.25; let s = 0; if (F) for (const [a, b] of [[6, 0], [14, 6], [14, -6], [26, 0]]) { const x = c.x + sun.x * a - sun.z * b, z = c.z + sun.z * a + sun.x * b; s += F.sample(F.sun, x, z) / 4; } this.want = F ? sstep(0.04, 0.35, s) : 0; this.open = on && rays > 0 && F ? overLand(c, sun, high) : 0; }
    this.wood += (this.want - this.wood) * Math.min(1, dt * B.EASE);
    // turned away from it there is nothing to draw: the cone's rim against the picture's corner
    const half = Math.tan(camera.fov * Math.PI / 360), rim = Math.atan(half * Math.hypot(1, camera.aspect)) + Math.atan(B.WIDE), seen = Math.acos(Math.max(-1, Math.min(1, this.f.dot(sun)))) < rim;
    const k = on && F && sun.y > TSH.MIN_SUN ? rays * this.open * (B.OPEN + (1 - B.OPEN) * this.wood) : 0; this.k += (k - this.k) * Math.min(1, dt * B.EASE); m.visible = on && seen && this.k > 0.01; if (!m.visible) return;
    this.mat.uniforms.sun.value.copy(sun); const t = this.mat.uniforms.tint.value.copy(colour); if (deep) t.setRGB(t.r ** 2.2, t.g ** 2.2, t.b ** 2.2); t.multiplyScalar(this.k * (deep ? B.DEEP : B.GAIN));
    this.r.set(-sun.z, 0, sun.x).normalize(); this.u.crossVectors(this.r, sun).normalize(); m.matrixAutoUpdate = false;
    m.matrix.makeBasis(this.r, this.u, sun).scale(this.f.set(B.WIDE * B.FROM, B.WIDE * B.FROM, 1)).setPosition(c.x + sun.x * B.FROM, c.y + sun.y * B.FROM, c.z + sun.z * B.FROM); m.matrixWorldNeedsUpdate = true;
  }
}
