// A rider's bike drawn in one go. Its parts still turn, slide and steer each on its own (src/model.js poses them), but they used to be some
// twenty meshes, drawn once for the picture and once more for the shadow: a quarter of all a frame's draw calls, and as many again
// for each friend near by. Here they are one skin, every part hanging from a joint of its own, in one material that knows which
// corner is paint, rim or black parts. From further off, and for the shadow, a list of fewer triangles over the same corners is drawn.
import * as THREE from '../vendor/three.module.min.js';
import { mergeGeometries } from './bikeparts.js';

export const LESS = { GRAIN: 0.016, FINE: 0.028, FROM: 22 };   // m: what is smaller than this is left out (FINE: of the finer shape, src/bikeparts.js); seen from this far on (under a pixel there)
export const COATS = { parts: 0, frame: 1, rim: 2 };

// The same corners, fewer triangles: those within a grain of each other that belong together (same key, 0 .. 255) become one. idx: triangles -> a new list
export function fewer(pos, idx, grain, key = () => 0) {
  const n = pos.length / 3, first = new Map(), to = new Uint32Array(n), out = [], had = new Set(), used = new Uint8Array(n); for (const i of idx) used[i] = 1;
  for (let i = 0; i < n; i++) { if (!used[i]) continue; const k = (((Math.round(pos[i * 3] / grain) + 2048) * 4096 + Math.round(pos[i * 3 + 1] / grain) + 2048) * 4096 + Math.round(pos[i * 3 + 2] / grain) + 2048) * 256 + key(i); let j = first.get(k); if (j === undefined) first.set(k, j = i); to[i] = j; }
  for (let i = 0; i < idx.length; i += 3) { const a = to[idx[i]], b = to[idx[i + 1]], c = to[idx[i + 2]]; if (a === b || b === c || a === c) continue; const s = a < b && a < c ? [a, b, c] : b < c ? [b, c, a] : [c, a, b], k = (s[0] * n + s[1]) * n + s[2]; if (!had.has(k)) { had.add(k); out.push(...s); } }
  return out;
}
// puts that shorter list behind a shape's own; userData.full, .less: how long each is
export function withLess(g, grain, key) {
  const own = g.index.array, less = fewer(g.attributes.position.array, own, grain, key), n = g.attributes.position.count, all = n > 65535 ? new Uint32Array(own.length + less.length) : new Uint16Array(own.length + less.length); all.set(own); all.set(less, own.length);
  g.setIndex(new THREE.BufferAttribute(all, 1)); g.userData.full = own.length; g.userData.less = less.length; g.setDrawRange(0, own.length); return g;
}
const _p = new THREE.Vector3(), _c = new THREE.Vector3();
// a mesh of such a shape picks its list each time it is drawn
export function pickLess(m) {
  const set = (geo, less) => { if (geo.userData.full) geo.setDrawRange(less ? geo.userData.full : 0, less ? geo.userData.less : geo.userData.full); };
  m.onBeforeRender = (r, scene, cam, geo) => { if (geo.userData.full) set(geo, _p.setFromMatrixPosition(m.matrixWorld).distanceTo(_c.setFromMatrixPosition(cam.matrixWorld)) * cam.projectionMatrix.elements[5] ** -1 > LESS.FROM / 1.6); };
  m.onBeforeShadow = (r, o, cam, sun, geo) => set(geo, true); m.onAfterShadow = (r, o, cam, sun, geo) => set(geo, false); return m;
}

// pieces: [{ geo, coat, joint }] -> one shape for all riders
export function joinPieces(pieces, grain = LESS.GRAIN) {
  const gs = pieces.map(({ geo, coat, joint }) => {
    const g = geo.clone(), n = g.attributes.position.count, own = g.attributes.color; g.setAttribute('color', own || new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3)); if (!g.attributes.tread) g.setAttribute('tread', new THREE.BufferAttribute(new Float32Array(n), 1));
    return { g, n, coat: COATS[coat], joint };
  }), out = mergeGeometries(gs.map((q) => q.g)), n = out.attributes.position.count, at = new Uint8Array(n * 4), w = new Uint8Array(n * 4), coat = new Float32Array(n); let v = 0;
  for (const q of gs) { for (let i = 0; i < q.n; i++, v++) { at[v * 4] = q.joint; w[v * 4] = 255; coat[v] = q.coat; } q.g.dispose(); }
  out.setAttribute('skinIndex', new THREE.BufferAttribute(at, 4)); out.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4, true)); out.setAttribute('coat', new THREE.BufferAttribute(coat, 1)); out.deleteAttribute('uv');
  const way = (i) => at[i * 4] * 3 + coat[i];
  return withLess(out, grain, way);
}
// One material for all of it. coats: { parts, frame, rim: { color, roughness, metalness } }
export function coatMaterial(coats, extra = {}) {
  const list = Object.keys(COATS).map((k) => coats[k]), m = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 1, metalness: 1, ...extra });
  m.userData.coats = { uCoat: { value: list.map((c) => new THREE.Color(c.color)) }, uShine: { value: list.map((c) => new THREE.Vector2(c.roughness, c.metalness)) } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, m.userData.coats); const put = (s, c, t) => { if (!s.includes(c)) throw new Error(`bike: ${c} is not in the shader any more`); return s.replace(c, t); };
    sh.vertexShader = put(put(sh.vertexShader, '#include <common>', '#include <common>\nattribute float coat; uniform vec3 uCoat[3]; uniform vec2 uShine[3]; varying vec3 vCoat; varying vec2 vShine;'), '#include <begin_vertex>', '#include <begin_vertex>\n\tint coatI = int(coat + 0.5); vCoat = uCoat[coatI]; vShine = uShine[coatI];');
    sh.fragmentShader = put(put(put(put(sh.fragmentShader, '#include <common>', '#include <common>\nvarying vec3 vCoat; varying vec2 vShine;'), '#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vCoat;'), '#include <roughnessmap_fragment>', 'float roughnessFactor = vShine.x;'), '#include <metalnessmap_fragment>', 'float metalnessFactor = vShine.y;');
  };
  m.customProgramCacheKey = () => 'dl-bike-1'; return m;
}
const _inv = new THREE.Matrix4(), _m = new THREE.Matrix4();
// the joints are the posed parts themselves, wherever they hang; their matrices are taken as seen from the mesh, so nothing is lost far from the map's middle
class Joints extends THREE.Skeleton {
  constructor(nodes, mesh) { super(nodes, nodes.map(() => new THREE.Matrix4())); this.mesh = mesh; }
  update() { if (!this.mesh) return; _inv.copy(this.mesh.matrixWorld).invert(); this.bones.forEach((b, i) => _m.multiplyMatrices(_inv, b.matrixWorld).toArray(this.boneMatrices, i * 16)); if (this.boneTexture) this.boneTexture.needsUpdate = true; }
}
// geo: joinPieces', nodes: a joint for each number in it. The ball round it (mesh.boundingSphere) moves with the bike: the caller sets its centre
export function oneBike(geo, mat, nodes) {
  const m = new THREE.SkinnedMesh(geo, mat); m.name = 'bike'; m.bindMode = THREE.DetachedBindMode; m.bind(new Joints(nodes, m), new THREE.Matrix4()); m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.35); m.castShadow = true; return pickLess(m);
}
