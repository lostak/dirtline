// The far land's meshes: one patch of a grid, drawn once for every square of the clipmaps a tile has a part in (src/clipmap.js).
import * as THREE from '../vendor/three.module.min.js';
import { CLIP, hidden, middles, patches } from './clipmap.js';

let patch = null;
function patchGeometry() {
  if (patch) return patch; const n = CLIP.N + 1, pos = new Float32Array(n * n * 3), idx = new Uint16Array(CLIP.N * CLIP.N * 6); let q = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { pos[(j * n + i) * 3] = i; pos[(j * n + i) * 3 + 2] = j; }
  // (its diagonals run to the points that stay, so a patch that has slid all the way is the coarser grid's triangles too)
  for (let j = 0; j < CLIP.N; j++) for (let i = 0; i < CLIP.N; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; for (const v of (i + j) & 1 ? [a, c, b, b, c, d] : [a, c, d, a, d, b]) idx[q++] = v; }
  return (patch = { pos: new THREE.BufferAttribute(pos, 3), idx: new THREE.BufferAttribute(idx, 1) });
}
// one tile of the far land. fit: tileFit; pic: clipPicture; material(U): the ground's, reading U
export class ClipTile {
  constructor(tx, ty, fit, pic, material) {
    this.tx = tx; this.ty = ty; const P = patchGeometry(), g = this.geometry = new THREE.InstancedBufferGeometry(); g.setAttribute('position', P.pos); g.setAttribute('normal', P.pos); g.setIndex(P.idx);   // (three asks for normals before it shades with any: the real ones come from the picture)
   
    this.most = 384; this.at = new THREE.InstancedBufferAttribute(new Float32Array(this.most * 4), 4); this.mid = new THREE.InstancedBufferAttribute(new Float32Array(this.most * 4), 4); g.setAttribute('aAt', this.at); g.setAttribute('aMid', this.mid); g.instanceCount = 0;
    this.U = { clipMap: { value: null }, clipX: { value: new THREE.Vector2(...fit.X) }, clipZ: { value: new THREE.Vector4(...fit.Z) } }; this.fit = fit; this.set(pic);
    this.mesh = new THREE.Mesh(g, material(this.U)); this.mesh.matrixAutoUpdate = false;
  }
  // the highest point of a patch
  top([x, y, c]) { let t = -Infinity; const a = (x - this.tx * 256) >> 4, b = (y - this.ty * 256) >> 4; for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) t = Math.max(t, this.tops[(b + j) * 16 + a + i]); return t; }
  set(pic) {
    this.tops = pic.tops;     if (this.U.clipMap.value) this.U.clipMap.value.dispose(); const t = this.U.clipMap.value = new THREE.DataTexture(pic.px, CLIP.GRID, CLIP.GRID, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
    const { X, Z } = this.fit, z = (p) => Z[0] + p * (Z[1] + p * (Z[2] + p * Z[3])), b = new THREE.Box3(new THREE.Vector3(X[0], pic.lo, z(0)), new THREE.Vector3(X[0] + X[1] * 256, pic.hi, z(256))); this.geometry.boundingBox = b; this.geometry.boundingSphere = b.getBoundingSphere(new THREE.Sphere());
  }
  // x, y: the rider's global pixel; hole: in global pixels; view: what the camera sees (src/clipmap.js wedge);
  // sky: { line, eye, x, y: from which pixel, mpp }: what nearer mountains hide
  lay(x, y, hole, view = null, sky = null) {
    const M = middles(x, y), L = patches(x, y, this.tx, this.ty, hole, view).filter((p) => !sky || !hidden(sky.line, sky.eye, p[0] + p[2] * 8 - sky.x, p[1] + p[2] * 8 - sky.y, p[2] * 8 * 1.4143, sky.mpp, this.top(p))), A = this.at.array, B = this.mid.array, X = this.tx * 256, Y = this.ty * 256, n = Math.min(L.length, this.most);
    for (let i = 0; i < n; i++) { const [px, py, c, l] = L[i], m = M[l], o = i * 4; A[o] = px - X; A[o + 1] = py - Y; A[o + 2] = c; B[o] = m[0] - X; B[o + 1] = m[1] - Y; B[o + 2] = m[2]; }
    this.at.needsUpdate = this.mid.needsUpdate = true; this.geometry.instanceCount = n; this.mesh.visible = n > 0; return n;
  }
  dispose() { this.U.clipMap.value.dispose(); this.geometry.dispose(); }
}
