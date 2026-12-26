// The painted ground grain (src/sward-paint.js) as a texture.
import * as THREE from '../vendor/three.module.min.js';
import { SWARD, NOON } from './sward-paint.js';
import { ROCK } from './rock-paint.js';
import { SLICK } from './slick-paint.js';
import { RIBSHEET } from './ribs-paint.js';
import { FLOOR } from './floor-paint.js';
import { DETAIL_N } from './detail-paint.js';

// The texture starts plain (a half everywhere: the photo as it is) and the tile worker paints it once the ride is under
// way, so it costs the loading screen nothing.
let tex = null, busy = false, lit = null, want = NOON;
// sharp at a glancing angle, where the graphics level can afford it (on Low this look-up is most of the ground's cost)
export function setGrain(aniso) { for (const t of [swardTexture(), floorTexture()]) if (t.anisotropy !== aniso) { t.anisotropy = aniso; t.needsUpdate = true; } }
// ... and again when the sun has moved TURN (radians) or its shadows have gone sharp or soft: its light is in the paint
export const TURN = 0.14;
export const relit = (a, b) => !a || Math.abs(a[3] - b[3]) > 0.1 || a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < Math.cos(TURN);
export function lightSward(sun, sharp, loader) { want = [sun.x, sun.y, sun.z, sharp]; if (lit) growSward(loader); }
export function growSward(loader) {
  if (busy || !relit(lit, want)) return; busy = true; const light = want;
  loader.request({ kind: 'sward', urgent: true, light }).then((r) => { busy = false; if (r.ok) { const t = swardTexture(); t.image.data = r.px; t.needsUpdate = true; lit = light; } });
}
// The rock's face (src/rock-paint.js), the same way; there is no light in it, so once is enough.
let rock = null, asked = false;
export function growRock(loader) {
  if (asked) return; asked = true;
  loader.request({ kind: 'rock', urgent: true }).then((r) => { if (r.ok) { const t = rockTexture(); t.image.data = r.px; t.needsUpdate = true; } else asked = false; });
}
// ... and slickrock (src/slick-paint.js), only where there is some
let slick = null, slickAsked = false;
export function growSlick(loader) {
  if (slickAsked) return; slickAsked = true;
  loader.request({ kind: 'slick', urgent: true }).then((r) => { if (r.ok) { const t = slickTexture(); t.image.data = r.px; t.needsUpdate = true; } else slickAsked = false; });
}
// ... and the ribs and gullies of the mountains across the valley (src/ribs-paint.js)
let ribs = null, ribsAsked = false;
export function growRibs(loader) {
  if (ribsAsked) return; ribsAsked = true;
  loader.request({ kind: 'ribs', urgent: true }).then((r) => { if (r.ok) { const t = ribsTexture(); t.image.data = r.px; t.needsUpdate = true; } else ribsAsked = false; });
}
// ... and the needles and leaves on the floor of the woods (src/floor-paint.js)
let floor = null, floorAsked = false;
export function growFloor(loader) {
  if (floorAsked) return; floorAsked = true;
  loader.request({ kind: 'floor', urgent: true }).then((r) => { if (r.ok) { const t = floorTexture(); t.image.data = r.px; t.needsUpdate = true; } else floorAsked = false; });
}
// ... and the noise in it and the growth on open hillsides (src/detail-paint.js)
let detail = null, detailAsked = false;
export function growDetail(loader) {
  if (detailAsked) return; detailAsked = true;
  loader.request({ kind: 'detail', urgent: true }).then((r) => { if (r.ok) { const t = detailTexture(); t.image.data = r.px; t.needsUpdate = true; } else detailAsked = false; });
}
function plain(N, alpha, green, blue = 128, red = 128) {
  const px = new Uint8Array(N * N * 4).fill(red); for (let i = 0; i < px.length; i += 4) { px[i + 1] = green; px[i + 2] = blue; px[i + 3] = alpha; }
  const t = new THREE.DataTexture(px, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 1; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
  return t;
}
export const detailTexture = () => (detail ||= plain(DETAIL_N, 255, 128, 39, 133));   // (what the painted one comes to: the ground keeps its colour when that arrives)
export const floorTexture = () => (floor ||= plain(FLOOR.SIZE, 0, 128));
export const ribsTexture = () => (ribs ||= plain(RIBSHEET.N, 255, 128));
export const slickTexture = () => (slick ||= plain(SLICK.SIZE, 128, 0, 128, 128));   // (a half, no holes, level)
export const rockTexture = () => (rock ||= plain(ROCK.SIZE, 255, 0));
export const swardTexture = () => (tex ||= plain(SWARD.SIZE, 0, 128));
