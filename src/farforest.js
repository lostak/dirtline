// The forest on the mountainsides: from a few hundred metres out every patch of canopy the satellite photo shows stands
// up as trees, one to four triangles each, turned to face you, in the photo's own colour for that spot. The planted trees
// near you (src/forest.js) and the tiles' sparser ones hand over to it as they get small. One draw call a map tile, and
// since the trees are drawn before the ground, they save the ground shader the pixels they cover.
import * as THREE from '../vendor/three.module.min.js';
import { leafLight } from './leaflight.js';
import { photoGlsl } from './phototrue.js';
import { FARF } from './spires.js';

export const spireHeight = (s) => FARF.H[0] + (FARF.H[1] - FARF.H[0]) * s;
// Outlines, as triangles of (across, up): a spruce is one tall triangle; a leafy tree a lopsided round crown of four,
// a pine one lopsided triangle clear of the ground (a second one made Northstar 6% slower on a phone's graphics)
const CROWN = [[-0.7, 0.1], [0.8, 0.13], [1.5, 0.45], [0.85, 0.8], [-0.45, 0.88], [-1.4, 0.55]];
export const SHAPES = { spruce: [[-1, 0], [1, 0], [0, 1]], leafy: [[0, 1, 2], [0, 2, 5], [5, 2, 3], [5, 3, 4]].flat().map((k) => CROWN[k]),
  pine: [[-1.1, 0.26], [1.05, 0.42], [0.08, 1]] };
const shapeOf = (kind) => (kind === 'pine' ? SHAPES.pine : kind ? SHAPES.leafy : SHAPES.spruce);
// spots: findSpires' numbers; place(u, v, i) -> [x, y, z, kind (leafy: true, spruce: false, or 'pine'), size (1)] in the world, or null where no tree may stand; o: the
// mesh's origin
export function spireGeometry(spots, place, o) {
  const at = [], box = new THREE.Box3(), v = new THREE.Vector3(); let nv = 0;
  for (let i = 0; i * 6 < spots.length; i++) { const p = place(spots[i * 6] / 65535, spots[i * 6 + 1] / 65535, i); if (p) { at.push([i, p]); nv += shapeOf(p[3]).length; } }
  const pos = new Float32Array(nv * 3), tint = new Uint8Array(nv * 4), form = new Int8Array(nv * 2); let q = 0;
  for (const [i, p] of at) {
    box.expandByPoint(v.set(p[0] - o[0], p[1] - o[1], p[2] - o[2]));
    for (const c of shapeOf(p[3])) {
      pos[q * 3] = v.x; pos[q * 3 + 1] = v.y; pos[q * 3 + 2] = v.z; form[q * 2] = Math.round(c[0] * 80 * (p[4] || 1)); form[q * 2 + 1] = Math.round(c[1] * 80 * (p[4] || 1));
      for (let k = 0; k < 3; k++) tint[q * 4 + k] = spots[i * 6 + 3 + k];
      tint[q * 4 + 3] = spots[i * 6 + 2]; q++;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('tint', new THREE.BufferAttribute(tint, 4, true));
  g.setAttribute('form', new THREE.BufferAttribute(form, 2));
  g.boundingSphere = box.isEmpty() ? new THREE.Sphere() : box.expandByScalar(FARF.H[1]).getBoundingSphere(new THREE.Sphere());
  return g;
}

// the planted trees' green (linear albedo), and the distance by which only the photo's colour is left
export const LEAF = { COLOR: [0.075, 0.125, 0.035], FAR: 1400 };
// near: shared { value: [NEAR, FADE] } (a typed array)
export function spireMaterial(near) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.farfNear = near;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 tint; attribute vec2 form; uniform vec2 farfNear; varying vec3 vSpire;
      ${photoGlsl()}`)
      .replace('#include <beginnormal_vertex>', `
        // the outline turns about its trunk to face the camera
        vec2 toCam = cameraPosition.xz - (modelMatrix * vec4(position, 1.0)).xz; float camDist = max(length(toCam), 1.0); toCam /= camDist;
        float side = form.x / 80.0, top = form.y / 80.0;
        vec3 across = vec3(toCam.y, 0.0, -toCam.x);
        float tall = mix(${FARF.H[0].toFixed(1)}, ${FARF.H[1].toFixed(1)}, tint.a) * smoothstep(farfNear.x, farfNear.x + farfNear.y, camDist);
        // rounded like a tree: its sunny side is lighter than its shady one
        vec3 objectNormal = normalize(vec3(0.0, 1.0, 0.0) + across * side * 0.9 + vec3(toCam.x, 0.0, toCam.y) * 0.35);`)
      .replace('#include <begin_vertex>', `vec3 transformed = position + across * side * tall * ${FARF.W.toFixed(3)} + vec3(0.0, top * tall - 1.0, 0.0);
        // the photo's colour here, dark between the trees and lighter at the tips, no two trees quite alike
        // (a canopy photo is half shadow: up close the leaves' own green shows, so they match the planted trees)
        vec3 leaf = mix(vec3(${LEAF.COLOR}), photoTrue(pow(tint.rgb, vec3(2.2))), smoothstep(farfNear.x, ${LEAF.FAR.toFixed(1)}, camDist) * 0.6 + 0.4);
        vSpire = leaf * mix(0.6, 1.85, top) * (0.75 + 0.5 * fract(tint.a * 37.0));`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpire;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vSpire;')
      // both faces take the light of the one normal above
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
    leafLight(sh, { trees: false });   // (past the reach of the trees' own shade)
  };
  m.customProgramCacheKey = () => 'dirtline-spires2';
  return m;
}
