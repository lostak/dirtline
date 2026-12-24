// In fall the air in a leafy wood is never empty: a few leaves are always on their way down, rocking from side to side. One
// draw call of small folded leaves; the vertex shader moves them, so nothing is done per leaf per frame here. They keep to a
// cube placed ahead of the camera, as the rain does (src/rain.js), and there are as many as the trees round you would drop.
import * as THREE from '../vendor/three.module.min.js';
import { FALL_U } from './autumn.js';
import { lightOnce, hazeOnce } from './leaflight.js';

export const LEAFFALL = {
  N: { low: 110, medium: 180, high: 300 }, CUBE: { low: 16, medium: 20, high: 26 }, AHEAD: 0.36,
  FALL: 0.95, WIND: [0.55, 0.3],      // m/s
  ROCK: 0.45, SWING: [1.5, 2.6],      // m to either side, and how fast (rad/s)
  SIZE: 0.075, PIXELS: 1.6,           // half its length (m), and the least it is drawn (pixels)
  NEAR: [1.6, 3],                   // m: none in the lens
  LOOK: 0.5, AROUND: [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]],   // s between counts of the trees round you, and where
};
const f = (v) => v.toFixed(3);
// how many come down where the camera is, 0 .. 1: what share of the ground round it lies under broadleaf crowns
export function dropping(x, z, canopy, leafy) {
  let s = 0; for (const [dx, dz] of LEAFFALL.AROUND) { const c = canopy(x + dx, z + dz); if (c > 0.15) s += Math.min(1, c * 2) * leafy(x + dx, z + dz); }
  return Math.min(1, s / LEAFFALL.AROUND.length * 1.6);
}
// (JS twin of the shader's path) where a leaf is after t seconds, before the cube wraps it. seed: four draws 0 .. 1
export function leafPath(seed, t, box) {
  const k = 0.7 + 0.6 * seed[3], w = LEAFFALL.SWING[0] + (LEAFFALL.SWING[1] - LEAFFALL.SWING[0]) * seed[1], s = Math.sin(t * w + seed[0] * 6.283);
  return [seed[0] * box + LEAFFALL.WIND[0] * t + LEAFFALL.ROCK * s * Math.cos(seed[2] * 6.283), seed[1] * box - LEAFFALL.FALL * k * t - 0.12 * s * s, seed[2] * box + LEAFFALL.WIND[1] * t + LEAFFALL.ROCK * s * Math.sin(seed[2] * 6.283)];
}
export class LeafFall {
  constructor(scene, n = LEAFFALL.N.high) {
    const g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(n * 4); let s = 4711; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < seed.length; i++) seed[i] = rnd();
    // two halves folded along the rib: its ends, and its sides a little raised
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 0.1, 0.22, 0.55, 0.1, 0.22, -0.55], 3)); g.setIndex([0, 2, 1, 0, 1, 3]);
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = 0; this.n = n;
    const U = this.U = { lfT: { value: 0 }, lfMany: { value: 0 }, lfBox: { value: 16 }, lfCam: { value: new THREE.Vector3() }, lfHigh: { value: 720 }, uFall: FALL_U.TREES };
    this.mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    this.mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 seed; uniform float lfT, lfMany, lfBox, lfHigh; uniform vec3 lfCam; uniform vec4 uFall[4]; varying vec3 vLeaf;`)
        .replace('#include <beginnormal_vertex>', `
          float lfW = mix(${f(LEAFFALL.SWING[0])}, ${f(LEAFFALL.SWING[1])}, seed.y), lfS = sin(lfT * lfW + seed.x * 6.283), lfC = cos(lfT * lfW + seed.x * 6.283), lfA = seed.z * 6.283;
          // it leans the way it swings, and turns slowly as it comes down
          float lfTilt = lfC * 1.1, lfYaw = lfA + lfT * (seed.w - 0.5) * 2.0; vec2 lfD = vec2(cos(lfA), sin(lfA));
          vec3 lfX = vec3(lfD.x * cos(lfTilt), sin(lfTilt), lfD.y * cos(lfTilt)), lfZ = vec3(-lfD.y, 0.0, lfD.x), lfY = cross(lfZ, lfX);
          vec2 lfR = vec2(cos(lfYaw), sin(lfYaw)); vec3 lfL = lfX * lfR.x + lfZ * lfR.y, lfB = lfZ * lfR.x - lfX * lfR.y;
          vec3 objectNormal = lfY.y < 0.0 ? -lfY : lfY;`)
        .replace('#include <begin_vertex>', `
          vec3 lfP = seed.xyz * lfBox + vec3(${f(LEAFFALL.WIND[0])}, ${f(-LEAFFALL.FALL)} * (0.7 + 0.6 * seed.w), ${f(LEAFFALL.WIND[1])}) * lfT + vec3(lfD.x * lfS * ${f(LEAFFALL.ROCK)}, -0.12 * lfS * lfS, lfD.y * lfS * ${f(LEAFFALL.ROCK)});
          lfP = lfCam + mod(lfP - lfCam + lfBox * 0.5, lfBox) - lfBox * 0.5;
          float lfDist = distance(lfP, cameraPosition), lfOwn = ${f(LEAFFALL.SIZE)} * (0.75 + 0.5 * seed.z), lfOn = step(seed.w, lfMany) * smoothstep(${f(LEAFFALL.NEAR[0])}, ${f(LEAFFALL.NEAR[1])}, lfDist);
          float lfBig = max(lfOwn, lfDist * ${f(LEAFFALL.PIXELS)} / (projectionMatrix[1][1] * lfHigh * 0.5)) * lfOn;
          vec3 transformed = lfP + (lfL * position.x + lfY * position.y + lfB * position.z) * lfBig;
          // the colours of the trees they come from
          float lfH = fract(seed.x * 7.31 + seed.y * 3.17) * uFall[3].a; vLeaf = (lfH < uFall[0].a ? uFall[0].rgb : lfH < uFall[1].a ? uFall[1].rgb : lfH < uFall[2].a ? uFall[2].rgb : uFall[3].rgb) * (0.85 + 0.4 * seed.y);`);
      lightOnce(sh, true); hazeOnce(sh);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLeaf;').replace('#include <color_fragment>', 'diffuseColor.rgb = vLeaf;');
    };
    this.mat.customProgramCacheKey = () => 'dirtline-leaffall1';
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.name = 'leaffall'; this.many = 0; this.want = 0; this.wait = 0;
    const size = new THREE.Vector2(); this.mesh.onBeforeRender = (r) => { const t = r.getRenderTarget(); U.lfHigh.value = t ? t.height : r.getDrawingBufferSize(size).y; };
    scene.add(this.mesh);
  }
  // p, look: the camera; world: canopyAt, leafyAt and ground (src/world.js); name: the quality; dt: s, 0 while time stands still
  update(dt, p, look, world, name = 'low') {
    if (!FALL_U.ON.value[0] || !world) { this.mesh.visible = false; this.many = this.want = this.wait = 0; return; }
    if ((this.wait -= dt) <= 0) { this.wait = LEAFFALL.LOOK; this.want = dropping(p.x, p.z, (x, z) => world.canopyAt(x, z) || 0, (x, z) => world.leafyAt(x, z, world.ground(x, z)) || 0); }
    this.many += (this.want - this.many) * (1 - Math.exp(-dt * 0.8)); this.mesh.visible = this.many > 0.02; if (!this.mesh.visible) return;
    const box = LEAFFALL.CUBE[name] || LEAFFALL.CUBE.low; this.mesh.geometry.instanceCount = Math.min(this.n, LEAFFALL.N[name] || LEAFFALL.N.low);
    this.U.lfT.value += dt; this.U.lfMany.value = this.many; this.U.lfBox.value = box; this.U.lfCam.value.copy(p).addScaledVector(look, box * LEAFFALL.AHEAD);
  }
}
