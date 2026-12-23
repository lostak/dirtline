// Draws the trail's rocks and roots (src/detail.js) near the rider: two instanced draw calls, refilled as
// the rider moves. Each sits on the surface the tyres touch, so what you see is what the bike rides over.
import * as THREE from '../vendor/three.module.min.js';
import { wettenAs } from './rain.js';
import { ROOT_DIVE, ROOTS } from './detail.js';
import { SOIL, SOIL_U } from './soil.js';
import { stoneColor } from './cliff.js';

// Facets softened: every corner's normal leans from its own face's (hard 1) to the mean of the faces that meet there, so
// a stone has worn edges instead of a cut gem's.
export function wornNormals(g, hard) {
  g.computeVertexNormals();
  const P = g.attributes.position, N = g.attributes.normal, sum = new Map(), at = (i) => `${P.getX(i).toFixed(3)},${P.getY(i).toFixed(3)},${P.getZ(i).toFixed(3)}`;
  for (let i = 0; i < P.count; i++) { const k = at(i), s = sum.get(k) || [0, 0, 0]; s[0] += N.getX(i); s[1] += N.getY(i); s[2] += N.getZ(i); sum.set(k, s); }
  for (let i = 0; i < P.count; i++) {
    const s = sum.get(at(i)), l = Math.hypot(...s) || 1, n = [N.getX(i), N.getY(i), N.getZ(i)].map((v, k) => v * hard + s[k] / l * (1 - hard)), m = Math.hypot(...n) || 1;
    N.setXYZ(i, n[0] / m, n[1] / m, n[2] / m);
  }
  return g;
}
// A rock: a ball with flat faces split off it (seeded), a little uneven, whole underneath too
// (on a steep slope its lower side comes out of the ground), darker there.
// Its top is at 1, so a trail stone stands exactly as high as the bump the tyres feel. One shape, varied per instance by
// scale and yaw.
const CUTS = [[0.25, 1, 0.1, 0.72], [0.95, 0.35, 0.2, 0.74], [-0.7, 0.45, 0.6, 0.7], [-0.35, 0.5, -0.85, 0.66], [0.6, 0.3, -0.75, 0.82], [0.3, 0.25, 0.95, 0.8], [-1, 0.1, -0.15, 0.86], [-0.35, 0.9, 0.3, 0.8]];
export function rockGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 2), P = g.attributes.position; let top = 0;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
    let k = 1; for (const [a, b, c, d] of CUTS) { const l = Math.hypot(a, b, c), t = (x * a + y * b + z * c) / l; if (t > 0.05) k = Math.min(k, d / t); }
    k *= 0.97 + 0.06 * (h - Math.floor(h)); P.setXYZ(i, x * k * 1.12, y * k, z * k * 1.12); top = Math.max(top, y * k);
  }
  for (let i = 0; i < P.count; i++) if (P.getY(i) > 0) P.setY(i, P.getY(i) / top);
  wornNormals(g, 0.4);
  const col = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) { const v = 0.62 + 0.38 * Math.max(0, Math.min(1, (P.getY(i) + 0.35) / 1.2)); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = v; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
// The face of a stone: mineral grain, blotches of pale lichen, a crack or two, and the local dirt dusted up its foot.
// Two looks at the ground's own grain (src/world.js puts it here), slanted so that no side of a stone smears it.
export const STONE_MAP = { value: null };
export const STONE_LOOK = { FINE: 1.3, COARSE: 0.21, GRAIN: 0.8, BLOTCH: 0.7, LICHEN: [0.58, 0.68, 0.22], CRACK: [0.014, 0.45], DIRT: [0.42, 0.75] };
// size: how many times bigger all of it is, for bigger rocks (the biggest have no drawn cracks)
export function stoneLook(m, size = 1) {
  const was = m.onBeforeCompile, K = STONE_LOOK, f = (v) => v.toFixed(3);
  m.onBeforeCompile = (sh, r) => {
    was.call(m, sh, r); sh.uniforms.stoneMap = STONE_MAP; sh.uniforms.soilK = SOIL_U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vStone;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vStone = vec4((modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz, position.y);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vStone;\nuniform sampler2D stoneMap;\nuniform vec3 soilK;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  { vec2 sp = vec2(vStone.x + vStone.y * 0.62, vStone.z - vStone.y * 0.78);
    float fine = texture2D(stoneMap, sp * ${f(K.FINE / size)}).r - 0.5, blot = texture2D(stoneMap, sp * ${f(K.COARSE / size)} + 0.31).r;
    diffuseColor.rgb *= 1.0 + ${f(K.GRAIN)} * fine + ${f(K.BLOTCH)} * (blot - 0.5);
    float lich = smoothstep(${f(K.LICHEN[0])}, ${f(K.LICHEN[1])}, blot + fine * 0.35) * ${f(K.LICHEN[2])};
    diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * vec3(1.42, 1.46, 1.24), lich);
    ${size > 4 ? '' : `diffuseColor.rgb *= 1.0 - ${f(K.CRACK[1])} * (1.0 - smoothstep(0.0, ${f(K.CRACK[0])}, abs(blot - 0.47))) * smoothstep(-0.12, 0.1, fine);`}
    float foot = 1.0 - smoothstep(-0.05, ${f(K.DIRT[0])}, vStone.w - fine * 0.9);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${SOIL.REF.map((v) => v.toFixed(4)).join(', ')}) * soilK, foot * ${f(K.DIRT[1])}); }`);
  };
  const key = m.customProgramCacheKey; m.customProgramCacheKey = () => key.call(m) + '-stone' + size;
  return m;
}
// A root: a tube along x (thick end at -x), scaled to its length and thickness; the shader bends it, thins it and takes
// its ends down into the soil exactly as the bump the tyres feel does (src/detail.js itemHeight). Worn pale on top, where
// tyres polish it; bark and dirt lower down.
export function rootGeometry() {
  const g = new THREE.CylinderGeometry(1, 1, 1, 6, 14, true).rotateZ(Math.PI / 2), P = g.attributes.position, col = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), h = Math.sin(Math.round(x * 14) * 12.9898 + Math.round(Math.atan2(y, z) * 2) * 78.233) * 43758.5453, n = h - Math.floor(h), k = 0.9 + n * 0.22;
    P.setY(i, y * k); P.setZ(i, z * k);
    const v = 0.5 + 0.75 * Math.max(0, y) + (n - 0.5) * 0.25; col[i * 3] = v; col[i * 3 + 1] = v * 0.97; col[i * 3 + 2] = v * 0.92;
  }
  g.computeVertexNormals(); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
// aRoot: bow and wave against the thickness, thinning, the diving ends' share of the length
export const rootShape = (it, o, k) => { o[k] = (it.bow || 0) / it.th; o[k + 1] = (it.wave || 0) / it.th; o[k + 2] = it.thin || 0; o[k + 3] = ROOT_DIVE / it.len; };
export const ROOT_GLSL = `
  { float t = position.x, in_ = min(min(1.0, (0.5 - abs(t)) / aRoot.w), max(0.0, ${ROOTS.OUT.toFixed(3)} + ${ROOTS.SWING.toFixed(3)} * sin(t * ${(ROOT_DIVE * 6.2832 / ROOTS.WAVE).toFixed(4)} / aRoot.w + aRoot.x + aRoot.y)));
    transformed.yz *= (1.0 - aRoot.z * t) * (0.4 + 0.6 * in_);
    transformed.y -= (1.0 - in_) * 0.75;
    transformed.z += aRoot.x * 4.0 * t * t + aRoot.y * sin(t * 6.2832); }`;
function rootMaterial() {
  const m = wettenAs(new THREE.MeshLambertMaterial({ color: '#75624e', vertexColors: true }), 'wood'), was = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => { was.call(m, sh, r); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aRoot;').replace('#include <begin_vertex>', '#include <begin_vertex>' + ROOT_GLSL); };
  m.customProgramCacheKey = () => key.call(m) + '-root';
  return m;
}

// The trail's surface is drawn a little nearer than it is (polygonOffset, src/world.js trailMaterial), more the lower the
// look along it: a root 5 cm high crossing the trail was hidden by it, but not from the wheels. So rocks and roots are
// tested as if nearer too: PULL[0] m + PULL[1] m a metre squared away, PULL[2] m at most.
export const PULL = [0.06, 0.003, 1.5];
export const pullAt = (d) => Math.min(PULL[2], PULL[0] + PULL[1] * d * d);
const nearer = (m) => {
  const was = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => { was.call(m, sh, r); sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  { float pd = length(mvPosition.xyz), pg = min(${PULL[2].toFixed(2)}, ${PULL[0].toFixed(3)} + ${PULL[1].toFixed(4)} * pd * pd); gl_Position.z += projectionMatrix[3][2] * pg / max(pd - pg, 0.1); }`); };
  m.customProgramCacheKey = () => key.call(m) + '-near';
  return m;
};

// the turn that lays a stone on a slope: how far the ground falls over d metres along x and along z (45 degrees at most)
const LIE_UP = new THREE.Vector3(0, 1, 0), LIE_N = new THREE.Vector3();
export function lie(q, fx, fz, d) { const k = Math.min(1, d / Math.max(1e-9, Math.hypot(fx, fz))); return q.setFromUnitVectors(LIE_UP, LIE_N.set(fx * k, d, fz * k).normalize()); }

export class TrailDetailView {
  // R: draw radius around the rider (m)
  constructor(root, R) {
    this.root = root; this.R = R; this.cx = Infinity; this.cz = Infinity; this.index = null;
    const mat = nearer(stoneLook(wettenAs(new THREE.MeshLambertMaterial({ vertexColors: true }), 'rock')));
    this.rocks = new THREE.InstancedMesh(rockGeometry(), mat, 4000);
    this.roots = new THREE.InstancedMesh(rootGeometry(), nearer(rootMaterial()), 2500);
    this.shape = new THREE.InstancedBufferAttribute(new Float32Array(2500 * 4), 4); this.shape.setUsage(THREE.DynamicDrawUsage); this.roots.geometry.setAttribute('aRoot', this.shape);
    for (const im of [this.rocks, this.roots]) {
      im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      root.add(im);
    }
    this.rocks.setColorAt(0, new THREE.Color(1, 1, 1)); this.rocks.instanceColor.setUsage(THREE.DynamicDrawUsage);
  }
  turn = 0; lying = [];   // where the stones lie, and how the ground falls there: their shadows (src/groundshade.js)
  setIndex(index) { this.index = index; this.cx = this.cz = Infinity; }
  // known(x, z), when given: is it known yet whether trees grow there? A desert trail must not start out full of roots
  known = null;
  // base(x, z): the drawn trail under the item; tint(x, z): the imagery's ground colour
  // (sRGB 0..255) or null: rocks are the local stone (red in Sedona, grey granite in Tahoe; src/cliff.js stoneColor)
  update(x, z, base, tint) {
    if (!this.index || (x - this.cx) ** 2 + (z - this.cz) ** 2 < 25) return;
    this.cx = x; this.cz = z;
    const items = this.index.near(x, z, this.R);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), tip = new THREE.Quaternion();
    let nr = 0, nt = 0; const lying = [];
    for (const it of items) {
      if (it.kind === 'root' && this.known && !this.known(it.x, it.z)) continue;
      const y = base(it.x, it.z);
      if (it.kind === 'rock') {
        if (nr >= this.rocks.instanceMatrix.count) continue;
        // lying on the slope, not standing up from it
        q.setFromAxisAngle(up, it.yaw); const fx = y - base(it.x + 0.4, it.z), fz = y - base(it.x, it.z + 0.4); q.premultiply(lie(tip, fx, fz, 0.4)); if (it.h > 0.04) lying.push({ x: it.x, y, z: it.z, r: it.r, h: it.h, fx: fx / 0.4, fz: fz / 0.4 });
        // ellipsoid r x 1.6h x r, sunk so its top stands h above the surface, as the physics bump does
        s.set(it.r, it.h * 1.6, it.r * (0.8 + it.tone * 0.4)); p.set(it.x, y - it.h * 0.6, it.z);
        m.compose(p, q, s); this.rocks.setMatrixAt(nr, m);
        c.setRGB(...stoneColor(tint(it.x, it.z), it.tone)); this.rocks.setColorAt(nr, c); nr++;
      } else {
        if (nt >= this.roots.instanceMatrix.count) continue;
        q.setFromAxisAngle(up, -Math.atan2(it.dz, it.dx));
        s.set(it.len, it.th, it.th); p.set(it.x, y - it.th * 0.15, it.z);
        m.compose(p, q, s); this.roots.setMatrixAt(nt, m); rootShape(it, this.shape.array, nt * 4); const v = 0.72 + it.tone * 0.5; c.setRGB(v, v, v); this.roots.setColorAt(nt, c); nt++;
      }
    }
    this.rocks.count = nr; this.roots.count = nt;
    this.rocks.instanceMatrix.needsUpdate = true; this.rocks.instanceColor.needsUpdate = true; this.roots.instanceMatrix.needsUpdate = this.shape.needsUpdate = true; if (this.roots.instanceColor) this.roots.instanceColor.needsUpdate = true;
    this.shown = nr + nt; this.lying = lying; this.turn++;
  }
  dispose() { for (const im of [this.rocks, this.roots]) { this.root.remove(im); im.geometry.dispose(); im.material.dispose(); im.dispose(); } }
}
