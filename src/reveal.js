// Windows and doors stand back in their walls: ride past one and the side of the opening comes into view, look up and it is its head, and the
// sun lays the wall's own edge over the frame and the pane. All of it is worked out in the wall's shader (src/buildings.js) from where the
// openings are in the painted bays, so a house has not one triangle more; from FAR metres on it is the flat paint it was.
// The numbers and the shader text, and its JS twin (tests/reveal.accuracy.test.js).
import * as THREE from '../vendor/three.module.min.js';
import { BAY, COAT } from './facade-paint.js';

export const REVEAL = {
  THICK: 0.17, LOGS: 0.13, THIN: 0.055,   // m: how far back in a wall of stone, brick or plaster, of logs, of boards
  FADE: 24, FAR: 38,                      // m: flatter and flatter from here to there
  EDGE: 0.006, PEN: 0.022,                // m: how soft the shade's rim is, and how much softer for each metre the light still has to go
  DIM: 0.3,                               // how much less of the sky the bottom of a corner sees
  LAMP: 0.16,                             // how much of a lit room's light lies on the sides of its window
};
// the opening in each painted bay (src/facade-paint.js BAYS): how far its middle is from the bay's, how high (m), half its width and height, whether
// there is one on either side. What is not here lies flat: a barn's door, a shop's door beside its window
export const OPENINGS = {
  [BAY.SHUTTERS]: [0, 1.545, 0.5, 0.625], [BAY.CASEMENT]: [0, 1.55, 0.75, 0.65], [BAY.FRENCH]: [0, 1.155, 0.85, 1.075], [BAY.PAIR]: [0.5, 1.545, 0.42, 0.725, true], [BAY.PICTURE]: [0, 1.495, 1.15, 0.775],
  [BAY.SASH]: [0, 1.58, 0.5, 0.8], [BAY.SMALL]: [0, 1.6, 0.375, 0.35], [BAY.DOOR]: [0, 1.06, 0.5, 1.02], [BAY.PLANK]: [0, 1.06, 0.5, 1.02], [BAY.PANEL]: [0, 1.24, 0.5, 1.2], [BAY.GLAZED]: [0, 1.06, 0.5, 1.02], [BAY.GARAGE]: [0, 1.1, 1.2, 1.08], [BAY.ENTRY]: [-0.5, 1.33, 0.82, 0.84], [BAY.SHOP]: [0, 1.33, 1.32, 0.84],
};
export const depthOf = (coat) => (Math.abs(coat - COAT.PLASTER) < 0.5 || Math.abs(coat - COAT.STONE) < 0.5 || Math.abs(coat - COAT.BRICK) < 0.5 ? REVEAL.THICK : Math.abs(coat - COAT.LOGS) < 0.5 ? REVEAL.LOGS : REVEAL.THIN);
// r: metres from the opening's middle on the wall's face [x, y]; o: half its size; d: the look, [along, up, in]. -> where it ends: [x, y], how deep,
// and on what: 0 the frame at the back, 1 a side, 2 the head or the sill
export function lookIn([x, y], [hw, hh], [dx, dy, dz], D) {
  const X = dx / dz, Y = dy / dz, tx = Math.abs(X) < 1e-6 ? 1e6 : (Math.sign(X) * hw - x) / X, ty = Math.abs(Y) < 1e-6 ? 1e6 : (Math.sign(Y) * hh - y) / Y, t = Math.min(D, tx, ty); return { x: x + X * t, y: y + Y * t, deep: t, on: t === D ? 0 : tx < ty ? 1 : 2 };
}
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// how much of the sun gets to that point; s: the way to it [along, up, out of the wall]
export function sunIn({ x, y, deep }, [hw, hh], [sx, sy, sz]) {
  if (sz <= 0) return 0; const X = x + sx / sz * deep, Y = y + sy / sz * deep, soft = REVEAL.EDGE + REVEAL.PEN * deep / sz; return sstep(-soft, soft, hw - Math.abs(X)) * sstep(-soft, soft, hh - Math.abs(Y));
}
const f = (v) => v.toFixed(4), W = BAY.W, H = BAY.H;
// (a uniform: a table written into the shader is copied for every dot by some phones)
export const OPENING_U = { value: Array.from({ length: BAY.COUNT }, (_, k) => { const o = OPENINGS[k] || [0, 0, 0, 0]; return new THREE.Vector4(o[0] / W, o[1] / H, o[2] / W, o[3] / H); }) };
export const REVEAL_PARS = `
uniform vec4 OPENING[${BAY.COUNT}];
float inSun = 1.0, inTurn = 0.0; vec3 inNormal = vec3(0.0, 0.0, 1.0);
`;
// after the bay's kind is known, before its picture is read. In: q, cell (bays and storeys), kind, far, fh, qx, qy; LOOK works out d, the look in the wall's own ways, and N, Y, T3, those ways.
// Out: at2, where the picture is to be read; k3: how much of this dot is the side of the opening and not the frame at its back; rim: the dot the opening's edge runs through
export const REVEAL_GLSL = `
      vec2 at2 = q; float k3 = 0.0, rim = 0.0, inDim = 1.0;
      if (far < ${f(REVEAL.FAR)} && vFac.z > 0.0) {
        vec4 O = OPENING[int(kind + 0.5)]; vec2 size2 = vec2(1.0 / vFac.z, fh), mid = vec2(cell.x + 0.5, cell.y + O.y); mid.x += kind > ${BAY.PAIR - 0.5} && kind < ${BAY.PAIR + 0.5} && q.x < mid.x ? -O.x : O.x;
        vec2 r = (q - mid) * size2, half2 = O.zw * size2, px2 = vec2(abs(qx.x) + abs(qy.x), abs(qx.y) + abs(qy.y)) * size2, gap = half2 - abs(r);
        // (the paint jumps where the opening begins, and a jump makes the phone read a coarse picture there: that one dot is the edge of it by rule)
        rim = O.z > 0.0 ? clamp(1.6 - abs(gap.x) / px2.x, 0.0, 1.0) * step(-px2.y, gap.y) : 0.0; rim = O.z > 0.0 ? max(rim, clamp(1.6 - abs(gap.y) / px2.y, 0.0, 1.0) * step(-px2.x, gap.x)) : 0.0;
        if (O.z > 0.0 && min(gap.x, gap.y) > 0.0) {
          LOOK float deep = (vSty.x < ${COAT.PLASTER + 0.5} || abs(vSty.x - ${COAT.STONE}.0) < 0.5 || abs(vSty.x - ${COAT.BRICK}.0) < 0.5 ? ${f(REVEAL.THICK)} : abs(vSty.x - ${COAT.LOGS}.0) < 0.5 ? ${f(REVEAL.LOGS)} : ${f(REVEAL.THIN)}) * (1.0 - smoothstep(${f(REVEAL.FADE)}, ${f(REVEAL.FAR)}, far));
          vec2 s2 = d.xy / d.z, a2 = max(abs(s2), vec2(1e-4)), way2 = vec2(s2.x < 0.0 ? -1.0 : 1.0, s2.y < 0.0 ? -1.0 : 1.0), t2 = (half2 - r * way2) / a2; float t = min(deep, min(t2.x, t2.y)); vec2 end = r + s2 * t;
          k3 = clamp((deep - t) * max(a2.x, a2.y) / max(px2.x, px2.y), 0.0, 1.0) * step(0.004, deep); at2 = mid + end / size2;
          inNormal = t2.x < t2.y ? -way2.x * T3 : -way2.y * Y; float on = clamp(min(gap.x / px2.x, gap.y / px2.y), 0.0, 1.0); inTurn = k3 * on;   // (on: a soft edge, a dot wide)
          inDim = mix(1.0 - ${f(REVEAL.DIM)} * (1.0 - smoothstep(0.0, max(deep, 0.01) * 1.6, min(half2.x - abs(end.x), half2.y - abs(end.y)))) * deep * ${f(1 / REVEAL.THICK)}, 1.0 - ${f(REVEAL.DIM)} * t * ${f(1 / REVEAL.THICK)}, k3); inDim = mix(1.0, inDim, on);
          #if NUM_DIR_LIGHTS > 0
            vec3 S = directionalLights[0].direction; float out3 = dot(S, N); vec2 e2 = half2 - abs(end + vec2(dot(S, T3), dot(S, Y)) / max(out3, 0.01) * t); float soft = ${f(REVEAL.EDGE)} + ${f(REVEAL.PEN)} * t / max(out3, 0.05) + 0.5 * max(px2.x, px2.y);
            inSun = mix(1.0, smoothstep(-soft, soft, e2.x) * smoothstep(-soft, soft, e2.y) * step(0.0, out3), smoothstep(0.0, 0.02, t) * on);
          #endif
        }
      }`;
// the way the side of the opening looks, and the sun on it
export const revealNormal = (chunk) => chunk + '\nif (inTurn > 0.0) normal = normalize(mix(normal, inNormal, inTurn));\n';
export const revealLights = (chunk) => chunk.replace(/(vec2 treeSS = treeShade\([^;]*;)/, '$1\ntreeSS.x *= inSun;\n');
