// Riders' own shadows, on phones too: your shadow runs along the trail beside you, leaves the wheels as you take off and
// slides over the ground to where you will come down, and your friends have theirs. The game's shadow map draws the whole
// neighbourhood a second time and is for the High setting only. Here each rider is drawn once more, small and in one flat
// colour, as the sun sees them (a cell of one little picture), and a patch of ground under the rider's shadow, bent to the
// trail and its jumps, is darkened where that picture has somebody in it. A few thousand pixels, whatever the screen.
//
// The patch takes away the sun's share of the light and leaves the sky's, so a shadow is blue-grey by day, long and warm at
// the golden hour, and hardly there under the trees, where little sun arrives (the same tree, mountain and cloud shade the
// ground itself has). Below the bike the sky is partly hidden too: a soft dark spot that keeps the wheels on the ground
// when there is no sun at all.
import * as THREE from '../vendor/three.module.min.js';
import { castPoint } from './treeshade.js';
import { LAMP } from './night.js';
import { PICTURE_GLSL, edgeOf } from './softshade.js';

export const CAST = {
  CELL: 128, SIDE: 2,         // px of a rider's picture, and how many there are a side: you and the three nearest
  R: 1.45, R_CRASH: 3.2,      // m round the rider the picture shows; a crash throws the rider clear of the bike
  MID: 0.92, TOP: 1.9,        // m above the wheels: the middle of the picture, and the top of the helmet
  REACH: 45,                  // m from the eye a friend's shadow is drawn to
  ALONG: 15, ACROSS: 9,       // corners of the patch, away from the sun and across
  WIDE: 1.15, PAD: 0.6,      // m: half the patch's width, and how far it goes on past the shadow's ends
  LONG: 5.5,                  // m: half the longest patch (a low sun's shadows fade out there)
  SUN: [0.07, 0.16],          // sine of the sun's height over which shadows come in: lower, the land lies in shade
  UNDER: 0.5, UNDER_H: 1.1,   // share of the sky's light the bike hides right under it, gone this high in the air
  GRAIN: 0.045, FEW: 600,      // m: detail left out of the picture (a pixel is 2.3 cm); shapes of fewer triangles stay as they are
  CURVE: 1.6,                 // the tone curve's slope at the brightness of sunlit ground (ACES, src/scene.js)
  PULL: 0.22,                 // m nearer the eye the patch counts for depth: the drawn ground is up to 5 cm off
};
// how far the light had to go past what throws the shadow here (m), for ground w along the sun's ray from the rider's middle: 0 at the wheels, the way from the helmet at its
// shadow's far end, and all of it longer in the air (up: the sine of the sun's height)
export const wayPast = (w, up) => Math.max(0, -w - CAST.MID * up) / Math.max(0.35, 1 - up * up);
const { SIDE, ALONG, ACROSS } = CAST, SLOTS = SIDE * SIDE, NV = ALONG * ACROSS;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// The sun's picture plane: right and up in it, for the unit vector toward the sun
export function sunPlane(s, right = new THREE.Vector3(), up = new THREE.Vector3()) {
  right.set(s.z, 0, -s.x); if (right.lengthSq() < 1e-6) right.set(1, 0, 0); right.normalize();
  up.crossVectors(s, right); return { right, up };
}
// Where the patch lies on the ground: { x, z } its middle, half its length, and (sx, sz) level toward the sun
export function patchOf(p, sun, ground) {
  const l = Math.hypot(sun.x, sun.z) || 1, sx = sun.x / l, sz = sun.z / l, run = Math.min(9, l / Math.max(0.05, sun.y)), g0 = ground(p.x, p.z), y = Math.max(p.y, g0);
  const a = castPoint(p.x, y, p.z, sx * run, sz * run, ground, g0), b = castPoint(p.x, y + CAST.TOP, p.z, sx * run, sz * run, ground, g0);
  // (m from under the rider, away from the sun)
  const from = Math.max(0, (p.x - a[0]) * sx + (p.z - a[1]) * sz), to = Math.max(from, (p.x - b[0]) * sx + (p.z - b[1]) * sz);
  const half = Math.min(CAST.LONG, (to - from) / 2 + CAST.PAD), mid = from - CAST.PAD + half;
  return { x: p.x - sx * mid, z: p.z - sz * mid, half, sx, sz };
}

// What is laid on the ground to darken it, as light: the picture is multiplied by what is left of the light when `hit` of the
// sun's and 1 - `sky` of the sky's is taken away. Shared with the shadows of rocks and shrubs (src/groundshade.js).
// vert: { pars, normal, begin, after, pull (m nearer the eye) } GLSL for the corners; frag: { pars, main }, main sets hit and sky (0..1)
const LIGHT = `
  {
    vec3 cP = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz + cameraPosition, cN = normalize(transformedNormal); vec2 cT = treeShade(cP);
    vSky = ambientLightColor; vSun = vec3(0.0);
    #if NUM_HEMI_LIGHTS > 0
      for (int i = 0; i < NUM_HEMI_LIGHTS; i++) vSky += getHemisphereLightIrradiance(hemisphereLights[i], cN);
    #endif
    vSky *= cT.y;
    #if NUM_DIR_LIGHTS > 0
      for (int i = 0; i < NUM_DIR_LIGHTS; i++) vSun += directionalLights[i].color * max(dot(cN, directionalLights[i].direction), 0.0) * (cloudShade(cP) * terrainShade(cP) * cT.x);
    #endif
    // the helmet lamp fills a shadow in
    if (lampP.w > 0.0) {
      vec3 lampV = cP - lampP.xyz; float lampD2 = dot(lampV, lampV);
      float lampE = lampP.w * lampBeam(lampV, lampD2) * max(dot(cN, -normalize((viewMatrix * vec4(lampV, 0.0)).xyz)), 0.0);
      vSky += vec3(${LAMP.COLOR.map((v) => v.toFixed(5)).join(', ')}) * (lampE * lampEye(lampE));
    }
    // nearer the eye for the depth test only: it stays where it is on the screen
    vec4 cQ = projectionMatrix * vec4(mvPosition.xyz * (1.0 - PULLED / max(length(mvPosition.xyz), 1.0)), 1.0);
    gl_Position.z = cQ.z / cQ.w * gl_Position.w;
  }`;
// (one pass: drawn in two, as three does with see-through two-sided things, the side facing away would be lit from below)
export function darkMaterial(key, uniforms, vert, frag) {
  const m = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms); let v = sh.vertexShader;
    const put = (c, t) => { if (!v.includes(c)) throw new Error(`ground shadow: ${c} is not in the shader any more`); v = v.replace(c, () => t); };
    put('#include <common>', `#include <common>\n#include <lights_pars_begin>\nvarying vec3 vSky, vSun;\n${vert.pars}`);
    if (vert.normal) put('#include <beginnormal_vertex>', vert.normal); if (vert.begin) put('#include <begin_vertex>', vert.begin);
    put('#include <fog_vertex>', LIGHT.replace('PULLED', vert.pull || CAST.PULL.toFixed(2)) + (vert.after || '')); sh.vertexShader = v;
    sh.fragmentShader = `
#include <common>
varying vec3 vSky, vSun;
${frag.pars}
void main() {
  float hit = 0.0, sky = 1.0;
  ${frag.main}
  // what is taken away, out of what there is. On the rim of a patch seen nearly edge-on the smoothed edges work the numbers
  // out for a point beside it, far past the ends: the light came out below nothing there and the ground shone white, in
  // specks two dots high all over the distance. So no light is less than none, and a shadow never makes anything brighter
  vec3 skyL = max(vSky, 0.0), sunL = max(vSun, 0.0);
  vec3 left = 1.0 - (skyL * (1.0 - clamp(sky, 0.0, 1.0)) + sunL * clamp(hit, 0.0, 1.0)) / max(skyL + sunL, vec3(1e-4));
  // straight to the screen (Low) the ground has been through the tone curve, which is steeper than the screen's own; in
  // the post-processing picture light is still light
  bool screen = linearToOutputTexel(vec4(0.5)).r > 0.6;
  gl_FragColor = screen ? vec4(pow(linearToOutputTexel(vec4(left, 1.0)).rgb, vec3(${CAST.CURVE.toFixed(2)})), 1.0) : vec4(left, 1.0);
}`;
  };
  m.customProgramCacheKey = () => key;
  return m;
}
export const patchMaterial = (map) => darkMaterial('dirtline-cast3', { castMap: { value: map } },
  { pars: 'attribute vec4 castAt, underAt; attribute float edgeAt; varying vec4 vCast; varying vec4 vUnder; varying float vEdge;', after: 'vCast = castAt; vUnder = underAt; vEdge = edgeAt;' },
  { pars: `uniform sampler2D castMap; varying vec4 vCast; varying vec4 vUnder; varying float vEdge;${PICTURE_GLSL}`, main: `vec2 c = abs(vCast.xy);
  if (max(c.x, c.y) < 0.985) hit = vCast.w * softPicture(castMap, vec2(mod(vCast.z, ${SIDE.toFixed(1)}), floor(vCast.z / ${SIDE.toFixed(1)} + 0.001)), vCast.xy, vEdge, ${SIDE.toFixed(1)});
  sky = 1.0 - vUnder.z * exp(-dot(vUnder.xy, vUnder.xy)) * vUnder.w;` });

// A shape for a picture this small: corners within a GRAIN of each other become one and what collapses is left out. It has
// the same corners as the full shape (nothing new on the graphics card but a short list), so clothes bend as they do.
const plain = new WeakMap();
export function plainShape(geo) {
  let g = plain.get(geo); if (g !== undefined) return g || geo;
  const P = geo.attributes.position, idx = geo.index && (geo.userData.full ? geo.index.array.subarray(0, geo.userData.full) : geo.index.array), n = idx ? idx.length : P.count; g = null;
  if (idx && n >= CAST.FEW * 3) {
    const seen = new Map(), to = new Uint32Array(P.count), out = [], had = new Set(), box = new THREE.Box3().setFromBufferAttribute(P), d = box.max.clone().sub(box.min);
    const grain = Math.min(CAST.GRAIN, 0.45 * Math.min(d.x, d.y, d.z)), q = (v) => Math.round(v / grain);   // (a pedal must not vanish)
    for (let i = 0; i < P.count; i++) { const k = q(P.getX(i)) + ',' + q(P.getY(i)) + ',' + q(P.getZ(i)); let j = seen.get(k); if (j === undefined) seen.set(k, j = i); to[i] = j; }
    for (let i = 0; i < n; i += 3) {
      const a = to[idx[i]], b = to[idx[i + 1]], c = to[idx[i + 2]]; if (a === b || b === c || a === c) continue;
      const k = [a, b, c].sort((x, y) => x - y).join(); if (!had.has(k)) { had.add(k); out.push(a, b, c); }   // (seen from both sides: once is enough)
    }
    g = new THREE.BufferGeometry(); for (const k of ['position', 'skinIndex', 'skinWeight']) if (geo.attributes[k]) g.setAttribute(k, geo.attributes[k]);
    g.setIndex(out); g.boundingSphere = geo.boundingSphere;
  }
  plain.set(geo, g || false); return g || geo;
}

const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _c = new THREE.Vector3(), _m = new THREE.Matrix4(), _k = new THREE.Color();
export class CastShade {
  constructor(renderer, scene) {
    this.r = renderer; this.on = true; this.tick = 0; this.next = 0; this.cells = []; this.turn = 1;
    const n = CAST.CELL * SIDE;
    this.rt = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false, generateMipmaps: false });
    // the riders as they are, all in one flat colour (nothing leaves the main scene: they are only listed here too)
    this.set = new THREE.Scene(); this.set.matrixWorldAutoUpdate = false; this.set.overrideMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide, fog: false, toneMapped: false, depthTest: false, depthWrite: false });
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.cam.matrixAutoUpdate = this.cam.matrixWorldAutoUpdate = false;
    const g = new THREE.BufferGeometry(), idx = []; this.attr = {};
    for (const [k, s] of [['position', 3], ['normal', 3], ['castAt', 4], ['underAt', 4], ['edgeAt', 1]]) { const a = this.attr[k] = new THREE.BufferAttribute(new Float32Array(SLOTS * NV * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    for (let s = 0; s < SLOTS; s++) for (let j = 0; j < ALONG - 1; j++) for (let i = 0; i < ACROSS - 1; i++) { const k = s * NV + j * ACROSS + i; idx.push(k, k + ACROSS, k + 1, k + 1, k + ACROSS, k + ACROSS + 1); }
    g.setIndex(idx); g.setDrawRange(0, 0);
    const m = this.mesh = new THREE.Mesh(g, patchMaterial(this.rt.texture)); m.name = 'rider shadows'; m.userData.soon = true; m.frustumCulled = false; m.renderOrder = 2.1; m.matrixAutoUpdate = false; m.visible = false;   // (after the tyre tracks: they lie in it too)
    scene.add(m);
  }
  // the plain shapes, ahead of the first ride (some 10 ms, once: every rider shares them)
  warm(model) { model.traverse((o) => { if (o.isMesh) plainShape(o.geometry); }); }
  // the graphics card lost the pictures: each is drawn anew
  lost() { this.cells.length = 0; }
  // The same programs as the shadow pictures need, for src/ready.js to build before the first of them is drawn: [scene, camera, target]. The
  // rider's pieces as that picture has them: in its one flat colour, plain shapes (drawn for the first time, it held up the ride for them)
  pass(model) {
    const mat = this.set.overrideMaterial, L = []; model.traverse((o) => { if (o.isMesh) L.push(Object.create(o, { material: { value: mat }, geometry: { value: plainShape(o.geometry) } })); });
    return [Object.create(this.set, { traverse: { value: (f) => L.forEach(f) } }), this.cam, this.rt];
  }
  // riders: [{ model, crashed }], yours first, then the others nearest first. sun: unit, toward it. sharp: 0..1, how clear
  // the sun's disc is. ground(x, z): what the wheels stand on. sunToo: false where the shadow map draws the sun's shadow
  update(riders, eye, sun, sharp, ground, sunToo = true) {
    const L = []; for (const q of riders) if (L.length < SLOTS && q.model && q.model.visible && q.model.position.distanceTo(eye) < CAST.REACH) L.push(q);
    this.mesh.visible = this.on && L.length > 0; if (!this.mesh.visible) { this.cells.length = 0; return; }
    const low = sstep(CAST.SUN[0], CAST.SUN[1], sun.y) * (sunToo ? sharp : 0); sunPlane(sun, _r, _u);
    for (let s = 0; s < L.length; s++) this.lay(s, L[s], sun, low, ground);
    this.mesh.geometry.setDrawRange(0, L.length * (ALONG - 1) * (ACROSS - 1) * 6);
    for (const k in this.attr) this.attr[k].needsUpdate = true;
    if (low <= 0) return;
    // your picture every other frame, one friend's in between (a cell somebody else had is drawn at once)
    const due = []; L.forEach((q, s) => { if (this.cells[s] !== q.model) due.push(s); });
    if (!due.length) { if (this.tick++ % 2 === 0) due.push(0); else if (L.length > 1) { this.turn = this.turn % (L.length - 1) + 1; due.push(this.turn); } }
    this.cells.length = L.length; if (due.length) this.picture(due, L, sun);
  }
  // seat: m the ground is drawn over what the wheels ride on there (src/world.js seat): one figure for the patch, not one a corner
  lay(s, { model, crashed, seat = 0 }, sun, low, land) {
    const ground = seat ? (x, z) => land(x, z) + seat : land, p = model.position, P = patchOf(p, sun, ground), R = crashed ? CAST.R_CRASH : CAST.R, wide = CAST.WIDE + R - CAST.R, half = Math.min(P.half + R - CAST.R, CAST.LONG + 1), { position, normal, castAt, underAt, edgeAt } = this.attr;
    const yaw = model.rotation.y, fx = -Math.sin(yaw), fz = -Math.cos(yaw), air = 1 - sstep(0.05, CAST.UNDER_H, p.y - ground(p.x, p.z)), dl = 2 * half / (ALONG - 1), dw = 2 * wide / (ACROSS - 1), base = s * NV;
    _c.set(p.x, p.y + CAST.MID, p.z);
    for (let j = 0; j < ALONG; j++) for (let i = 0; i < ACROSS; i++) {
      const a = half - j * dl, b = -wide + i * dw, x = P.x + P.sx * a - P.sz * b, z = P.z + P.sz * a + P.sx * b, y = ground(x, z), k = base + j * ACROSS + i, rx = x - _c.x, ry = y - _c.y, rz = z - _c.z;
      position.setXYZ(k, x, y, z);
      // toward the sun past the rider the same ray goes on upward: no shadow on a bank up there. Faint at a long shadow's end
      const w = rx * sun.x + ry * sun.y + rz * sun.z, on = w > R ? 0 : j > ALONG - 4 && half >= CAST.LONG ? (ALONG - 1 - j) / 3 : 1;
      edgeAt.setX(k, edgeOf(wayPast(w, sun.y)) / R);
      castAt.setXYZW(k, (rx * _r.x + rz * _r.z) / R, (rx * _u.x + ry * _u.y + rz * _u.z) / R, s, low * on);
      const fwd = rx * fx + rz * fz, side = rx * -fz + rz * fx;
      underAt.setXYZW(k, side / 0.3, fwd / 0.75, CAST.UNDER * air, i === 0 || j === 0 || i === ACROSS - 1 || j === ALONG - 1 ? 0 : 1);
    }
    // the ground's tilt, from the corners themselves
    for (let j = 0; j < ALONG; j++) for (let i = 0; i < ACROSS; i++) {
      const at = (q, r) => position.getY(base + q * ACROSS + r), j0 = Math.max(0, j - 1), j1 = Math.min(ALONG - 1, j + 1), i0 = Math.max(0, i - 1), i1 = Math.min(ACROSS - 1, i + 1);
      const ga = -(at(j1, i) - at(j0, i)) / ((j1 - j0) * dl), gb = (at(j, i1) - at(j, i0)) / ((i1 - i0) * dw), nx = -(P.sx * ga - P.sz * gb), nz = -(P.sz * ga + P.sx * gb), l = Math.hypot(nx, 1, nz);
      normal.setXYZ(base + j * ACROSS + i, nx / l, 1 / l, nz / l);
    }
  }
  picture(due, L, sun) {
    const r = this.r, was = r.getRenderTarget(), auto = r.autoClear, a0 = r.getClearAlpha(); r.getClearColor(_k);
    r.autoClear = false; r.setClearColor(0x000000, 1);
    for (const s of due) {
      const q = L[s], R = q.crashed ? CAST.R_CRASH : CAST.R, c = this.cam, p = q.model.position; q.model.updateMatrixWorld();
      c.left = c.bottom = -R; c.right = c.top = R; c.near = 0; c.far = 12; c.updateProjectionMatrix();
      _c.set(p.x, p.y + CAST.MID, p.z).addScaledVector(sun, 6); _m.makeBasis(_r, _u, sun).setPosition(_c); c.matrixWorld.copy(_m); c.matrixWorldInverse.copy(_m).invert();
      const n = CAST.CELL, x = (s % SIDE) * n, y = Math.floor(s / SIDE) * n;
      this.rt.viewport.set(x, y, n, n); this.rt.scissor.set(x, y, n, n); this.rt.scissorTest = true;
      const parts = []; q.model.traverseVisible((o) => { if (o.isMesh) { parts.push(o, o.geometry); o.geometry = plainShape(o.geometry); } });
      this.set.children = [q.model]; r.setRenderTarget(this.rt); r.clear(true, false, false); r.render(this.set, c); this.cells[s] = q.model;
      for (let i = 0; i < parts.length; i += 2) parts[i].geometry = parts[i + 1];
    }
    this.set.children = []; r.setRenderTarget(was); r.autoClear = auto; r.setClearColor(_k, a0);
  }
}

// What throws a shadow on the ground, plant or stone, is drawn just after those shadows (src/groundshade.js, 1.9) and as
// solid as ever: drawn before them, whatever of it is low lay under its own shadow, and bushes were black round the foot.
// smooth: the frame has MSAA, where the alpha of a leaf's edge is its coverage; without it an edge must not leave a hole in the canvas
export function overShade(mesh, smooth = false) {
  const m = mesh.material; mesh.renderOrder = 1.95; m.transparent = true; m.blending = THREE.NoBlending; m.forceSinglePass = true;
  const d = { ...m.defines }; if (smooth) delete d.OPAQUE; else d.OPAQUE = ''; m.defines = d; return mesh;
}
