// What stands between a balcony's posts: wrought iron with a row of rings, wooden balusters, steel cables or a sheet of glass. A bar is a
// centimetre or two wide, less than a dot of the screen from the road, so none is drawn as a shape: a side of a balcony is one quad and
// its paint works out how much of each dot the bars cover, exactly (the area under them, not a sample), so they neither crawl nor drop
// out as you ride. It writes no depth and throws no dot away. Pure but for the material and the geometry (tests/railing.accuracy.test.js).
import * as THREE from '../vendor/three.module.min.js';
import { COAT } from './facade-paint.js';
import { lot } from './house-style.js';

export const RAILING = {
  IRON: 0, WOOD: 1, CABLE: 2, GLASS: 3,
  H: 0.91,                          // m: as high as they stand, to the handrail's underside
  BAR: [0.115, 0.016], RING: 0.05, RINGS: 0.79, STROKE: 0.011,   // m: from one iron bar to the next, its width; the rings' radius, how high their middles are, how thick
  STAVE: [0.13, 0.046], WIRE: [0.09, 0.008],
  PANE: 0.2,                        // of what is behind it a clean sheet of glass hides
  SEEN: 1.5,                        // drawn this many times as far as a house's other small things
};
const IRONS = ['#1d2123', '#23282a', '#1f2b26', '#2c2622'];
// what a house's balconies are fenced with: { kind, colour } or null (a chalet's are of solid boards)
export function railingOf(b, wood) {
  const S = b.style, r = lot(b.id, 101), masonry = S.coat === COAT.PLASTER || S.coat === COAT.STONE || S.coat === COAT.BRICK; if (S.eave > 0.9 && !S.hall) return null;
  if (S.hall && r < 0.45) return { kind: RAILING.GLASS, colour: '#a9b0b2' };
  if (masonry) return { kind: RAILING.IRON, colour: IRONS[Math.floor(lot(b.id, 102) * IRONS.length)] };
  if (S.frame < 0.5 && r > 0.5) return { kind: RAILING.CABLE, colour: '#8d9294' };
  return { kind: RAILING.WOOD, colour: wood };
}
// how much of the stretch w wide round x is covered by bars b wide, one every p, the first in the middle of the first p
export function covered(x, w, p, b) { const F = (x) => { const i = Math.floor(x / p); return i * b + Math.min(b, Math.max(0, x - i * p - (p - b) / 2)); }; return (F(x + w / 2) - F(x - w / 2)) / w; }

export const fences = () => ({ pos: [], nor: [], col: [], at: [], ix: [] });
const T = new THREE.Color(), tone = (c) => { T.set(c); return [T.r, T.g, T.b]; };
// one side of a balcony from A to B [x, z], its foot at y, looking along n [x, z]
export function fence(G, A, B, y, n, { kind, colour }) {
  const o = G.pos.length / 3, L = Math.hypot(B[0] - A[0], B[1] - A[1]), c = tone(colour); if (L < 0.05) return;
  for (const [P, a, h] of [[A, 0, 0], [B, L, 0], [B, L, RAILING.H], [A, 0, RAILING.H]]) { G.pos.push(P[0], y + h, P[1]); G.nor.push(n[0], 0, n[1]); G.col.push(...c); G.at.push(a, h, kind); }
  G.ix.push(o, o + 1, o + 2, o, o + 2, o + 3);
}
export function railingGeometry(G) {
  const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', G.pos], ['normal', G.nor], ['color', G.col], ['at', G.at]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); g.setIndex(G.ix); g.computeBoundingSphere(); return g;
}
export function railingMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }), f = (v) => v.toFixed(4), R = RAILING;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 at; varying vec2 vAt; flat out float vKind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = at.xy; vKind = at.z;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vAt; flat in float vKind;
      float under(float x, float p, float b) { float i = floor(x / p); return i * b + clamp(x - i * p - 0.5 * (p - b), 0.0, b); }
      float bars(float x, float w, float p, float b) { return (under(x + 0.5 * w, p, b) - under(x - 0.5 * w, p, b)) / w; }
      float beam(float y, float w, float at, float b) { return clamp((min(y + 0.5 * w, at + 0.5 * b) - max(y - 0.5 * w, at - 0.5 * b)) / w, 0.0, 1.0); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec2 px = max(fwidth(vAt), vec2(0.002)); float hide = 0.0;
      if (vKind < 0.5) {
        hide = max(bars(vAt.x, px.x, ${f(R.BAR[0])}, ${f(R.BAR[1])}), max(beam(vAt.y, px.y, 0.09, 0.022), beam(vAt.y, px.y, ${f(R.RINGS - R.RING - 0.01)}, 0.018)));
        // rings between the bars' heads; from afar as much of a grey as they come to
        vec2 q = vec2((fract(vAt.x / ${f(R.BAR[0])}) - step(0.5, fract(vAt.x / ${f(R.BAR[0])}))) * ${f(R.BAR[0])}, vAt.y - ${f(R.RINGS)}); float w = max(px.x, px.y), ring = clamp(0.5 + (${f(R.STROKE / 2)} - abs(length(q) - ${f(R.RING)})) / w, 0.0, 1.0) * min(1.0, ${f(R.STROKE)} / w);
        hide = max(hide, mix(ring, ${f(2 * Math.PI * R.RING * R.STROKE / (R.BAR[0] * 2 * R.RING))} * beam(vAt.y, px.y, ${f(R.RINGS)}, ${f(2 * R.RING)}), smoothstep(0.02, 0.05, w)));
      } else if (vKind < 1.5) hide = max(bars(vAt.x, px.x, ${f(R.STAVE[0])}, ${f(R.STAVE[1])}), beam(vAt.y, px.y, 0.1, 0.06));
      else if (vKind < 2.5) hide = bars(vAt.y, px.y, ${f(R.WIRE[0])}, ${f(R.WIRE[1])});
      else hide = mix(${f(R.PANE)}, 0.75, max(beam(vAt.y, px.y, 0.03, 0.05), beam(vAt.y, px.y, ${f(R.H - 0.01)}, 0.02)));
      diffuseColor.a = hide;`);
    // the sky in a pane, more of it the more aslant you look
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      if (vKind > 2.5) { float k = 1.0 - abs(dot(normalize(vViewPosition), normalize(vNormal))); k = k * k * k;
      #ifdef USE_FOG
        outgoingLight = mix(outgoingLight, fogColor * 1.1, 0.5 + 0.5 * k);
      #endif
        diffuseColor.a = max(diffuseColor.a, 0.75 * k); }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'dl-railing-1'; return m;
}
