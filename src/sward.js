// The painted ground grain (src/sward-paint.js) as a texture.
import * as THREE from '../vendor/three.module.min.js';
import { SWARD } from './sward-paint.js';

// The texture starts plain (a half everywhere: the photo as it is) and the tile worker paints it once the ride is under
// way, so it costs the loading screen nothing.
let tex = null, asked = false;
// sharp at a glancing angle, where the graphics level can afford it (on Low this look-up is most of the ground's cost)
export function setGrain(aniso) { const t = swardTexture(); if (t.anisotropy !== aniso) { t.anisotropy = aniso; t.needsUpdate = true; } }
export function growSward(loader) {
  if (asked) return; asked = true;
  loader.request({ kind: 'sward', urgent: true }).then((r) => { if (r.ok) { const t = swardTexture(); t.image.data = r.px; t.needsUpdate = true; } else asked = false; });
}
export function swardTexture() {
  if (tex) return tex;
  const N = SWARD.SIZE, plain = new Uint8Array(N * N * 4).fill(128); for (let i = 3; i < plain.length; i += 4) plain[i] = 0;
  tex = new THREE.DataTexture(plain, N, N);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 1; tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true;
  return tex;
}
