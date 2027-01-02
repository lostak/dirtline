// The forest on the mountainsides: from a few hundred metres out every patch of canopy the satellite photo shows stands
// up as trees, turned to face you, in the photo's own colour for that spot: a stand of several crowns where the woods are
// thick, a tree on its own where they are thin. Each is a card of two triangles with the trees painted on it
// (src/farpaint.js). The planted trees near you (src/forest.js) and the tiles' sparser ones hand over to it as they get
// small. One draw call a map tile, and since the trees are drawn before the ground, they save the ground shader the
// pixels they cover.
import { GREENEST, natureGlsl } from './cliff.js';
import { SNOW, EVER_U } from './winter.js';
import { WET_U } from './rain.js';
import { LARCH_GLSL, LARCH_U } from './larch.js';
import { FALL_GLSL, TURN_GLSL, wearFall } from './autumn.js';
import * as THREE from '../vendor/three.module.min.js';
import { lightOnce, hazeOnce } from './leaflight.js';
import { photoGlsl } from './phototrue.js';
import { FARF, spireThick } from './spires.js';
import { CARD } from './farpaint.js';

export const spireHeight = (s) => FARF.H[0] + (FARF.H[1] - FARF.H[0]) * s;
const UNIT = 80, LEAN = 40;                       // steps a unit in the byte attributes
// the card for a tree: [cell of the sheet, half width of its height]
export const cardOf = (kind, thick) => CARD[kind === 'pine' ? 'pine' : kind ? 'leafy' : 'spruce'][thick >= FARF.STAND ? 1 : 0];
// A slope is seen face on, with the ground between its trees, where flat woods close up into one roof: there the thinned trees
// stay too, the more of them the steeper it is. p: what place gives
const holds = (i, p) => ((i * 61) & 63) / 64 < (Math.hypot(p[5] || 0, p[6] || 0) - FARF.FACE[0]) / (FARF.FACE[1] - FARF.FACE[0]);
// On a steep hillside a stand is not one wide card, or it would have to be pulled askew to follow the ground (a cliff was covered in slanted green scales):
// its trees stand each on a card of its own, upright, about its middle. FROM: slope (rise by run) from which; AT: where, m; SIZE: of theirs;
// SMALL: slope from which they are stunted .. as small as TINY; LEAN: how far the foot of one may be pulled along the slope at most
export const STEEP = { FROM: 0.62, AT: [[0, 1.2], [-5.2, -2.6], [4.8, -3.4]], SIZE: [0.99, 0.84, 0.92], SMALL: [0.9, 1.7], TINY: 0.55, LEAN: 0.3, WALL: [1.15, 1.8], CLING: 0.1 };
// On a rock wall a tree here and there holds on (the photo shows its shaded cracks as dark as woods): does this one? r: its number, 0 .. 1.
// s: slope there; WALL: slope from which some are missing .. all but CLING of them are
export const clings = (s, r) => r < 1 - (1 - STEEP.CLING) * Math.min(1, Math.max(0, (s - STEEP.WALL[0]) / (STEEP.WALL[1] - STEEP.WALL[0])));
const lotOf = (i) => (Math.imul(i + 1, 2654435761) >>> 0) / 4294967296;
export function* onSteep(p, thick, i) {
  const s = Math.hypot(p[5] || 0, p[6] || 0); if (s < STEEP.FROM) { yield p; return; }
  const k = Math.min(1, Math.max(0, (s - STEEP.SMALL[0]) / (STEEP.SMALL[1] - STEEP.SMALL[0]))), small = 1 - (1 - STEEP.TINY) * k, a = i * 2.39996, c = Math.cos(a), n = Math.sin(a), many = (p[4] || 1) < 1 || thick < FARF.STAND ? 1 : 3;
  for (let q = 0; q < many; q++) { if (!clings(s, lotOf(i * 3 + q))) continue; const [u, v] = many > 1 ? STEEP.AT[q] : [0, 0], x = u * c - v * n, z = u * n + v * c; yield [p[0] + x, p[1] + x * (p[5] || 0) + z * (p[6] || 0), p[2] + z, p[3], Math.min(p[4] || 1, many > 1 ? STEEP.SIZE[q] : 0.99) * small, p[5], p[6]]; }
}
// spots: findSpires' numbers; place(u, v, i) -> [x, y, z, kind (leafy: true, spruce: false, or 'pine'), size (1), slope east, slope
// south (0)] in the world, or null where no tree may stand; o: the mesh's origin. A tree smaller than 1 stands on its own.
// block: only these, { ids, stay } of spireBlocks; the geometry's userData.stay is how many of its cards stay far off
// (placeSpires: where they stand, a few at a time -> { at, stay }, for spiring)
export function* placeSpires(spots, place, block = null) {
  const at = [], more = [], N = block ? block.ids.length : spots.length / 6;
  for (let k = 0; k < N; k++) { if (k && k % 8 === 0) yield; const i = block ? block.ids[k] : k, thin = block && k >= block.stay, p = place(spots[i * 6] / 65535, spots[i * 6 + 1] / 65535, i); if (p) for (const one of onSteep(p, spireThick(spots[i * 6 + 2]), i)) (thin && !holds(i, p) ? more : at).push([i, one, 0]); }
  const stay = at.length; for (const m of more) { m[2] = 1; at.push(m); }
  return { at, stay };
}
export function spireGeometry(spots, place, o, block = null) {
  const job = (function* () { return yield* spiring(spots, yield* placeSpires(spots, place, block), o); })(); let r; while (!(r = job.next()).done); return r.value;
}
// the same a few trees at a time, of what placeSpires gave
export function* spiring(spots, placed, o) {
  const { at, stay } = placed, box = new THREE.Box3(), v = new THREE.Vector3();
  const nv = at.length * 4, pos = new Float32Array(nv * 3), tint = new Uint8Array(nv * 4), form = new Int8Array(nv * 4), lean = new Int8Array(nv * 4), idx = new (nv > 65535 ? Uint32Array : Uint16Array)(at.length * 6);
  const byte = (x) => Math.max(-127, Math.min(127, Math.round(x)));
  for (let n = 0; n < at.length; n++) {
    if (n && n % 64 === 0) yield; const [i, p, thin] = at[n];
    box.expandByPoint(v.set(p[0] - o[0], p[1] - o[1], p[2] - o[2]));
    const size = p[4] || 1, s = spots[i * 6 + 2], [cell, half] = cardOf(p[3], size < 1 ? 0 : spireThick(s)), turned = (i + (size < 1 ? Math.round(size * 50) : 0)) % 2 ? -1 : 1, slope = Math.hypot(p[5] || 0, p[6] || 0), pull = size < 1 && slope > STEEP.LEAN ? STEEP.LEAN / slope : 1;
    for (let c = 0; c < 4; c++) {
      const q = n * 4 + c, side = c % 2 ? 1 : -1, top = c >> 1;
      pos[q * 3] = v.x; pos[q * 3 + 1] = v.y; pos[q * 3 + 2] = v.z;
      form[q * 4] = byte(side * half * size * UNIT); form[q * 4 + 1] = byte(top * size * UNIT); form[q * 4 + 2] = cell; form[q * 4 + 3] = side * turned;
      lean[q * 4] = byte((p[5] || 0) * pull * LEAN); lean[q * 4 + 1] = byte((p[6] || 0) * pull * LEAN); lean[q * 4 + 2] = thin;
      for (let k = 0; k < 3; k++) tint[q * 4 + k] = spots[i * 6 + 3 + k];
      tint[q * 4 + 3] = s & 255;
    }
    const a = n * 4, b = n * 6; idx[b] = a; idx[b + 1] = idx[b + 4] = a + 1; idx[b + 2] = idx[b + 3] = a + 2; idx[b + 5] = a + 3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('tint', new THREE.BufferAttribute(tint, 4, true));
  g.setAttribute('form', new THREE.BufferAttribute(form, 4)); g.setAttribute('lean', new THREE.BufferAttribute(lean, 4));
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.userData.stay = stay;
  g.boundingSphere = box.isEmpty() ? new THREE.Sphere() : box.expandByScalar(FARF.H[1]).getBoundingSphere(new THREE.Sphere());
  return g;
}

// The sheet of cards: clear (nothing is drawn) until the tile worker has painted it, so it never costs the ride a frame.
let cards = null, asked = false;
export function cardTexture() {
  if (cards) return cards;
  const W = CARD.PX * CARD.COLS, H = CARD.PX * CARD.ROWS; cards = new THREE.DataTexture(new Uint8Array(W * H * 4), W, H);
  cards.magFilter = THREE.LinearFilter; cards.minFilter = THREE.LinearMipmapLinearFilter; cards.generateMipmaps = true; cards.colorSpace = THREE.NoColorSpace; cards.needsUpdate = true;
  return cards;
}
export function growCards(loader) {
  if (asked) return; asked = true;
  loader.request({ kind: 'cards', urgent: true }).then((r) => { if (r.ok) { const t = cardTexture(); t.image.data = r.px; t.needsUpdate = true; } else asked = false; });
}

// the planted trees' greens (linear albedo) by column of the sheet: spruce, broadleaf, pine; and the distance by which only the photo's colour is left
// CROWN: how much lighter or darker, and how much yellower or redder where the leaves have turned, and how much warmer a green, one crown of a stand is than the next (src/farpaint.js toneOf)
export const LEAF = { CROWN: [0.34, 1.3, 0.3], BESIDE: 0.8, JUNIPER: [0.074, 0.080, 0.041], COLOR: [[0.036, 0.062, 0.027], [0.075, 0.118, 0.036], [0.054, 0.084, 0.028]], FAR: 1400, CUT: 0.4, TWIGS: [0.16, 0.75], LIT: 2.7, BLUE: 0.6 };
// a gum's leaves against another broadleaf's: blue-green (src/foliage.js GUMS)
export const GUM = [0.76, 0.88, 1.15];
export const crownTint = (woods, kin) => (woods && woods.tint ? woods.tint.map((v, i) => v * (kin === 'gum' ? GUM[i] : 1)) : null);
// near: shared { value: [NEAR, FADE] } (a typed array)
// desert: what is round there is a juniper (src/foliage.js JUNIPER), olive and dusty
// own: how the broadleaf trees of the place differ from a green tree's colour ([r, g, b], src/kin.js: a gum is grey-green), or null
export function spireMaterial(near, desert = false, own = null) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.farfNear = near; sh.uniforms.wetP = WET_U; sh.uniforms.uEver = EVER_U; wearFall(sh); sh.uniforms.uLarch = LARCH_U; sh.uniforms.cardMap = { value: cardTexture() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 tint, form, lean; uniform vec2 farfNear; uniform vec4 wetP; uniform float uEver; varying vec3 vSpire; varying float vSnow; varying vec2 vCard;
      ${photoGlsl()}${FALL_GLSL}${LARCH_GLSL}
      ${TURN_GLSL}`)
      .replace('#include <beginnormal_vertex>', `
        // the outline turns about its trunk to face the camera
        vec2 toCam = cameraPosition.xz - (modelMatrix * vec4(position, 1.0)).xz; float camDist = max(length(toCam), 1.0); toCam /= camDist;
        float side = form.x / ${UNIT.toFixed(1)}, top = form.y / ${UNIT.toFixed(1)}, up = step(1.0, form.y);
        vec3 across = vec3(toCam.y, 0.0, -toCam.x);
        float tall = mix(${FARF.H[0].toFixed(1)}, ${FARF.H[1].toFixed(1)}, tint.a) * smoothstep(farfNear.x, farfNear.x + farfNear.y, camDist) * (1.0 - lean.z * smoothstep(${FARF.THIN[0].toFixed(1)}, ${FARF.THIN[1].toFixed(1)}, camDist));
        // rounded like a tree: its sunny side is lighter than its shady one
        vec3 objectNormal = normalize(vec3(0.0, 1.0, 0.0) + across * sign(form.x) * 0.45 + vec3(toCam.x, 0.0, toCam.y) * 0.35);`)
      .replace('#include <begin_vertex>', `vec3 transformed = position + across * side * tall + vec3(0.0, top * tall - 1.0, 0.0);
        // its foot follows the hillside, or one corner of a wide stand would hang in the air
        transformed.y += dot(lean.xy / ${LEAN.toFixed(1)}, across.xz) * side * tall;
        // (not quite to the card's top edge: the feet of the trees on the next row showed there, a dash over every tree)
        // (a broadleaf stands bare in the snow)
        float cell = form.z${desert ? '' : ` + (abs(mod(form.z, ${CARD.COLS.toFixed(1)}) - 1.0) < 0.5 && wetP.w > 0.5 && uEver < 0.5 ? ${CARD.BARE.toFixed(1)} : 0.0)`};
        vCard = (vec2(mod(cell, ${CARD.COLS.toFixed(1)}), floor(cell / ${CARD.COLS.toFixed(1)})) + vec2(form.w * 0.5 + 0.5, up * ${CARD.HIGH.toFixed(4)})) / vec2(${CARD.COLS.toFixed(1)}, ${CARD.ROWS.toFixed(1)});
        // the photo's colour here, no two trees quite alike (dark between them and lighter at the tips: the card)
        // (a canopy photo is half shadow: up close the leaves' own green shows, so they match the planted trees)
        vec3 crown = photoTrue(pow(tint.rgb, vec3(2.2))); crown.b = min(crown.b, crown.g * ${LEAF.BLUE.toFixed(2)}); ${natureGlsl('crown', GREENEST.CROWN)}   // (a crown in blue shade is still a green tree)
        float kind = mod(form.z, ${CARD.COLS.toFixed(1)}); vec3 own = kind < 0.5 ? vec3(${LEAF.COLOR[0]}) : kind < 1.5 ? vec3(${desert ? LEAF.JUNIPER : LEAF.COLOR[1]}) : vec3(${LEAF.COLOR[2]});
        vec3 leaf = mix(own, crown, smoothstep(farfNear.x, ${LEAF.FAR.toFixed(1)}, camDist) * 0.55 + 0.25);
        ${own && !desert ? `if (kind > 0.5 && kind < 1.5) leaf *= vec3(${own.map((v) => v.toFixed(3)).join(', ')});` : ''}
        ${desert ? '' : `vec3 standsAt = (modelMatrix * vec4(position, 1.0)).xyz; if (kind < 0.5) { vec3 larch = larchOf(standsAt); if (larch.x > 0.0) leaf = wetP.w > 0.5 ? mix(leaf, vec3(${SNOW.TWIG.join(', ')}), 0.7) : turnLeaf(leaf, larch); } else if (kind < 1.5) leaf = turnLeaf(leaf, fallOf(standsAt.xz));`}
        vSnow = ${desert ? '0.4 * wetP.w' : `kind > 0.5 && kind < 1.5 && uEver < 0.5 ? (wetP.w > 0.5 ? -1.0 : 0.12 * wetP.w) : ${SNOW.FAR.toFixed(2)} * wetP.w; if (kind > 0.5 && kind < 1.5 && uEver < 0.5) leaf = mix(leaf, vec3(${SNOW.TWIG.join(', ')}), wetP.w)`};
        // (beside the planted trees, whose leaves shade each other, its flat card is as dark as they are)
        vSpire = leaf * (0.7 + 0.56 * fract(tint.a * 37.0)) * mix(${LEAF.BESIDE.toFixed(2)}, 1.0, smoothstep(farfNear.x, 700.0, camDist));`);
    lightOnce(sh); hazeOnce(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpire; varying vec2 vCard; varying float vSnow; uniform sampler2D cardMap;')
      .replace('#include <color_fragment>', `vec4 card = texture2D(cardMap, vCard); if (card.a < (vSnow < 0.0 ? ${LEAF.TWIGS[0].toFixed(2)} : ${LEAF.CUT.toFixed(2)})) discard;
        float own = card.g - 0.5; vec3 leafC = vSpire * (1.0 + ${LEAF.CROWN[0].toFixed(2)} * own); leafC.r *= 1.0 + ${LEAF.CROWN[2].toFixed(2)} * own; leafC.g *= 1.0 + ${LEAF.CROWN[1].toFixed(2)} * own * clamp(1.0 - leafC.g / max(leafC.r, 0.001), 0.0, 1.0);
        diffuseColor.rgb = leafC * (0.2 + ${LEAF.LIT.toFixed(2)} * card.r); if (vSnow > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${SNOW.WHITE.join(', ')}), vSnow * smoothstep(0.2, 0.62, card.r));
        else if (vSnow < 0.0) diffuseColor.rgb = mix(vec3(${SNOW.FOREST.BEHIND.join(', ')}), diffuseColor.rgb, smoothstep(${LEAF.TWIGS.map((v) => v.toFixed(2)).join(', ')}, card.a) * 0.85 + 0.15);   // (far off its twigs are finer than a dot: the snow behind them shows through)`);
  };
  m.customProgramCacheKey = () => 'dirtline-spires15' + (desert ? '-desert' : own ? '-' + own.join() : '');
  return m;
}
