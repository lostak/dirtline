// Draws the trail's rocks and roots (src/detail.js) near the rider: two instanced draw calls, refilled as
// the rider moves. Each sits on the surface the tyres touch, so what you see is what the bike rides over.
import * as THREE from '../vendor/three.module.min.js';
import { wettenAs } from './rain.js';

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
// A root: a thin cylinder lying along x, tapering at both ends
function rootGeometry() {
  const g = new THREE.CylinderGeometry(1, 1, 1, 6, 4, false).rotateZ(Math.PI / 2);
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { const t = 1 - Math.abs(P.getX(i)) * 2; const k = 0.35 + 0.65 * Math.sqrt(Math.max(0, t)); P.setY(i, P.getY(i) * k); P.setZ(i, P.getZ(i) * k); }
  g.computeVertexNormals();
  return g;
}

export class TrailDetailView {
  // R: draw radius around the rider (m)
  constructor(root, R) {
    this.root = root; this.R = R; this.cx = Infinity; this.cz = Infinity; this.index = null;
    const mat = wettenAs(new THREE.MeshLambertMaterial({ vertexColors: true }), 'rock');
    const rootMat = wettenAs(new THREE.MeshLambertMaterial({ color: '#4a3524' }), 'wood');
    this.rocks = new THREE.InstancedMesh(rockGeometry(), mat, 4000);
    this.roots = new THREE.InstancedMesh(rootGeometry(), rootMat, 2500);
    for (const im of [this.rocks, this.roots]) {
      im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      root.add(im);
    }
    this.rocks.setColorAt(0, new THREE.Color(1, 1, 1)); this.rocks.instanceColor.setUsage(THREE.DynamicDrawUsage);
  }
  setIndex(index) { this.index = index; this.cx = this.cz = Infinity; }
  // base(x, z): the surface under the item without the item itself; tint(x, z): the imagery's ground colour
  // (sRGB 0..255) or null, to tint rocks toward the local stone (red in Sedona, grey granite in Tahoe)
  update(x, z, base, tint, lift = 0) {
    if (!this.index || (x - this.cx) ** 2 + (z - this.cz) ** 2 < 25) return;
    this.cx = x; this.cz = z;
    const items = this.index.near(x, z, this.R);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), grey = new THREE.Color();
    let nr = 0, nt = 0;
    for (const it of items) {
      const y = base(it.x, it.z) + lift;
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
        m.compose(p, q, s); this.roots.setMatrixAt(nt, m); nt++;
      }
    }
    this.rocks.count = nr; this.roots.count = nt;
    this.rocks.instanceMatrix.needsUpdate = true; this.rocks.instanceColor.needsUpdate = true; this.roots.instanceMatrix.needsUpdate = true;
    this.shown = nr + nt;
  }
  dispose() { for (const im of [this.rocks, this.roots]) { this.root.remove(im); im.geometry.dispose(); im.material.dispose(); im.dispose(); } }
}
