// Where the moving water of src/fluid.js is, and how it is seen: a square round the rider in which puddles, creeks and the edges of lakes move as water does.
// The materials that draw water (the trail's and the road's puddles, src/creek.js, src/water.js) ask fluidAt() for its slope and its foam on top of their own.
import * as THREE from '../vendor/three.module.min.js';
import { Shallow, FLUID } from './fluid.js';

export const STIR = {
  WHEEL: [0.62, -0.62], WIDE: 0.21, DEEP: 0.055, DRAG: 0.45,   // m ahead of the middle of the bike, either wheel; how wide and deep it presses, how much water it takes along
  FALL: 0.3,                // m: a wheel higher than this over the water is not in it
  FAR: 3,                   // m: more than this in a frame, and it was put there
  LOOK: 0.25,               // s between two looks whether there is water about
  SHOW: 1.7,                // a slope looks this much steeper than it is: the low waves of shallow water are hard to see from a bike
  SLOW: 0.12,               // s: a step is never longer
};
const SIZE = FLUID.N * FLUID.CELL;
export const FLUID_U = { fluidT: { value: null }, fluidC: { value: new THREE.Vector4(0, 0, SIZE / 2, 0) } };   // C: its middle (x, z), half its width, how much of it shows
export const FLUID_PARS = `
#ifndef FLUID
#define FLUID
uniform sampler2D fluidT; uniform vec4 fluidC;
// at p (the world's x, z): the slope along x and z, and how white it is
vec3 fluidAt(vec2 p) {
  vec2 d = abs(p - fluidC.xy); float k = fluidC.w * (1.0 - smoothstep(${FLUID.EDGE.map((v) => v.toFixed(2)).join(', ')}, max(d.x, d.y) / fluidC.z)); if (k <= 0.0) return vec3(0.0);
  vec4 t = texture2D(fluidT, p * ${(1 / SIZE).toFixed(6)}); return vec3((t.rg * 2.0 - 1.0) * ${(FLUID.REACH * STIR.SHOW).toFixed(3)}, t.b) * k;
}
#endif`;
// ... and where the fragment is, for a material that has no such thing yet
export const FLUID_HERE = '((vec4(-vViewPosition, 0.0) * viewMatrix).xz + cameraPosition.xz)';

export class Stir {
  // rest(x, z, out): src/fluid.js Shallow's; about(x, z, r): may there be water within r m?
  constructor(rest, about) { this.sim = new Shallow(rest); this.about = about; this.tex = null; this.was = new Map(); this.on = 0; this.near = false; this.asked = 0; this.pushed = false; this.T = 0; }
  // one bike's wheels, at (x, z) facing yaw, `up` m over the ground
  wheels(id, x, z, yaw, up, dt) {
    if (!this.near || !(dt > 0)) return false; const q = this.was.get(id), fx = -Math.sin(yaw), fz = -Math.cos(yaw), now = STIR.WHEEL.flatMap((d) => [x + fx * d, z + fz * d]); this.was.set(id, now); now.t = this.T;
    if (!q || up > STIR.FALL || q.t < this.T - 1 || Math.hypot(now[0] - q[0], now[1] - q[1]) > STIR.FAR) return false; let hit = false;
    for (let k = 0; k < 4; k += 2) if (this.sim.push(q[k], q[k + 1], now[k], now[k + 1], STIR.WIDE, STIR.DEEP, dt, Math.hypot(now[k] - q[k], now[k + 1] - q[k + 1]) > 0.004 ? STIR.DRAG : 0.05)) hit = true;
    return hit;
  }
  update(dt, x, z) {
    this.T++; if ((this.asked -= dt) <= 0) { this.asked = STIR.LOOK; this.near = this.about(x, z, SIZE * 0.75); if (!this.near) this.was.clear(); }
    if (!this.near) { this.on = Math.max(0, this.on - dt * 4); FLUID_U.fluidC.value.w = this.on; return false; }
    const s = this.sim; s.move(x, z); FLUID_U.fluidC.value.set(x, z, SIZE / 2, this.on = Math.min(1, this.on + dt * 4)); if (!s.wet) { FLUID_U.fluidC.value.w = 0; return false; }
    // (still water that nothing has stirred yet has no picture: read as one it would be a steep slope all over, a flat bright sheet round the rider)
    if (!s.step(Math.min(STIR.SLOW, dt))) { if (!this.tex) FLUID_U.fluidC.value.w = 0; return false; }
    if (!this.tex) { const t = this.tex = new THREE.DataTexture(s.px, s.N, s.N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.colorSpace = THREE.NoColorSpace; FLUID_U.fluidT.value = t; }
    this.tex.needsUpdate = true; return true;
  }
  dispose() { if (this.tex) this.tex.dispose(); this.tex = null; FLUID_U.fluidT.value = null; FLUID_U.fluidC.value.w = 0; this.was.clear(); }
}
