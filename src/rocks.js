// Draws the trail's rocks and roots (src/detail.js) near the rider: two instanced draw calls, refilled as
// the rider moves. Each sits on the surface the tyres touch, so what you see is what the bike rides over.
import * as THREE from '../vendor/three.module.min.js';
import { wettenAs } from './rain.js';
import { ROOT_DIVE, ROOTS } from './detail.js';

// A lumpy rock: an icosahedron with its vertices pushed in and out (seeded), flat-ish base, vertex shaded
// darker underneath. One shape, varied per instance by scale and yaw.
export function rockGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const P = g.attributes.position, seen = new Map();
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
    let k = seen.get(key);
    if (k === undefined) { const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; k = 0.78 + (h - Math.floor(h)) * 0.4; seen.set(key, k); }
    P.setXYZ(i, x * k, Math.max(-0.35, y) * k, z * k);     // the buried half is flattened
  }
  g.computeVertexNormals();
  const col = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) { const v = 0.62 + 0.38 * Math.max(0, Math.min(1, (P.getY(i) + 0.35) / 1.2)); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = v; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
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

export class TrailDetailView {
  // R: draw radius around the rider (m)
  constructor(root, R) {
    this.root = root; this.R = R; this.cx = Infinity; this.cz = Infinity; this.index = null;
    const mat = nearer(wettenAs(new THREE.MeshLambertMaterial({ vertexColors: true }), 'rock'));
    this.rocks = new THREE.InstancedMesh(rockGeometry(), mat, 4000);
    this.roots = new THREE.InstancedMesh(rootGeometry(), nearer(rootMaterial()), 2500);
    this.shape = new THREE.InstancedBufferAttribute(new Float32Array(2500 * 4), 4); this.shape.setUsage(THREE.DynamicDrawUsage); this.roots.geometry.setAttribute('aRoot', this.shape);
    for (const im of [this.rocks, this.roots]) {
      im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      root.add(im);
    }
    this.rocks.setColorAt(0, new THREE.Color(1, 1, 1)); this.rocks.instanceColor.setUsage(THREE.DynamicDrawUsage);
  }
  setIndex(index) { this.index = index; this.cx = this.cz = Infinity; }
  // base(x, z): the drawn trail under the item; tint(x, z): the imagery's ground colour
  // (sRGB 0..255) or null, to tint rocks toward the local stone (red in Sedona, grey granite in Tahoe)
  update(x, z, base, tint) {
    if (!this.index || (x - this.cx) ** 2 + (z - this.cz) ** 2 < 25) return;
    this.cx = x; this.cz = z;
    const items = this.index.near(x, z, this.R);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), grey = new THREE.Color();
    let nr = 0, nt = 0;
    for (const it of items) {
      const y = base(it.x, it.z);
      if (it.kind === 'rock') {
        if (nr >= this.rocks.instanceMatrix.count) continue;
        q.setFromAxisAngle(up, it.yaw);
        // ellipsoid r x 1.6h x r, sunk so its top stands h above the surface, as the physics bump does
        s.set(it.r, it.h * 1.6, it.r * (0.8 + it.tone * 0.4)); p.set(it.x, y - it.h * 0.6, it.z);
        m.compose(p, q, s); this.rocks.setMatrixAt(nr, m);
        const v = 0.36 + it.tone * 0.2;                      // weathered stone, sRGB
        grey.setRGB(v, v * 0.97, v * 0.93, THREE.SRGBColorSpace);
        const t = tint(it.x, it.z);
        if (t) { c.setRGB(t[0] / 255, t[1] / 255, t[2] / 255, THREE.SRGBColorSpace); grey.lerp(c.multiplyScalar(0.8), 0.35); }
        this.rocks.setColorAt(nr, grey); nr++;
      } else {
        if (nt >= this.roots.instanceMatrix.count) continue;
        q.setFromAxisAngle(up, -Math.atan2(it.dz, it.dx));
        s.set(it.len, it.th, it.th); p.set(it.x, y - it.th * 0.15, it.z);
        m.compose(p, q, s); this.roots.setMatrixAt(nt, m); rootShape(it, this.shape.array, nt * 4); const v = 0.72 + it.tone * 0.5; c.setRGB(v, v, v); this.roots.setColorAt(nt, c); nt++;
      }
    }
    this.rocks.count = nr; this.roots.count = nt;
    this.rocks.instanceMatrix.needsUpdate = true; this.rocks.instanceColor.needsUpdate = true; this.roots.instanceMatrix.needsUpdate = this.shape.needsUpdate = true; if (this.roots.instanceColor) this.roots.instanceColor.needsUpdate = true;
    this.shown = nr + nt;
  }
  dispose() { for (const im of [this.rocks, this.roots]) { this.root.remove(im); im.geometry.dispose(); im.material.dispose(); im.dispose(); } }
}
