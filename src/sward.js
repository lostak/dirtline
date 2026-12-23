// The painted ground grain (src/sward-paint.js) as a texture.
import * as THREE from '../vendor/three.module.min.js';
import { SWARD, NOON } from './sward-paint.js';

// The texture starts plain (a half everywhere: the photo as it is) and the tile worker paints it once the ride is under
// way, so it costs the loading screen nothing.
let tex = null, busy = false, lit = null, want = NOON;
// sharp at a glancing angle, where the graphics level can afford it (on Low this look-up is most of the ground's cost)
export function setGrain(aniso) { const t = swardTexture(); if (t.anisotropy !== aniso) { t.anisotropy = aniso; t.needsUpdate = true; } }
// ... and again when the sun has moved TURN (radians) or its shadows have gone sharp or soft: its light is in the paint
export const TURN = 0.14;
export const relit = (a, b) => !a || Math.abs(a[3] - b[3]) > 0.1 || a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < Math.cos(TURN);
export function lightSward(sun, sharp, loader) { want = [sun.x, sun.y, sun.z, sharp]; if (lit) growSward(loader); }
export function growSward(loader) {
  if (busy || !relit(lit, want)) return; busy = true; const light = want;
  loader.request({ kind: 'sward', urgent: true, light }).then((r) => { busy = false; if (r.ok) { const t = swardTexture(); t.image.data = r.px; t.needsUpdate = true; lit = light; } });
}
export function swardTexture() {
  if (tex) return tex;
  const N = SWARD.SIZE, plain = new Uint8Array(N * N * 4).fill(128); for (let i = 3; i < plain.length; i += 4) plain[i] = 0;
  tex = new THREE.DataTexture(plain, N, N);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 1; tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true;
  return tex;
}
