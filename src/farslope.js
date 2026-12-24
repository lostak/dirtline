// The mountains across the valley. From half a kilometre on, the photo of a slope has fewer pixels than the screen: it was a
// smooth painting of a mountain. What the eye looks for there is how water has cut it: gullies that meet on the way down,
// dark and green, with pale stony ribs between them. They are painted once (src/ribs-paint.js) and laid on from the side the
// slope faces, one look-up nearly everywhere; level land has none, and woods little (they have their own trees:
// src/farforest.js). It begins where the painted growth of src/hillside.js ends. Pure: no three.js.
import { RIBSHEET } from './ribs-paint.js';

export const RIBS = {
  FROM: [420, 1000],       // m: comes in as the growth on the hillsides goes
  TO: [8000, 16000],       // m: and goes in the haze, where a rib is a pixel or two
  STEEP: [0.12, 0.42],     // the slope (sine) from which there are any .. as many as there get
  K: 0.85,                 // of the painted light and dark
  HOLLOW: [0.8, 1.08, 0.72], RIB: [1.14, 1.0, 0.92], HUE: 0.6,   // how much greener the hollows are, and paler the stones on the ribs
  WOODS: [1.15, 1.5, 0.65],         // green over red (linear) from open .. to woods, and how much less these have
  LEAN: 0.5,               // metres of height to a metre of slope: the sheet is as long as a slope of 30 degrees makes it
  SHARP: -0.7,             // (mip levels back: seen at a slant it would blur both ways)
};
const f = (v) => v.toFixed(3), v3 = (a) => `vec3(${a.map(f).join(', ')})`;
// sheets to a metre, east, up and south; the sheet's first row is its top
const RATE = `vec3(${(1 / RIBSHEET.WIDE).toFixed(6)}, ${(-1 / (RIBSHEET.HIGH * RIBS.LEAN)).toFixed(6)}, ${(1 / RIBSHEET.WIDE).toFixed(6)})`;
export const RIBS_MAP = `
  float ribK = clamp((camD - ${f(RIBS.FROM[0])}) / ${f(RIBS.FROM[1] - RIBS.FROM[0])}, 0.0, 1.0) * clamp((${f(RIBS.TO[1])} - camD) / ${f(RIBS.TO[1] - RIBS.TO[0])}, 0.0, 1.0);
  if (ribK > 0.0) ribK *= smoothstep(${f(RIBS.STEEP[0])}, ${f(RIBS.STEEP[1])}, length(wn.xz));
  if (ribK > 0.0) {
    // the sheet runs down as the land does (LEAN: metres of height to a metre of slope)
    float east = smoothstep(0.42, 0.58, abs(wn.x) / (abs(wn.x) + abs(wn.z) + 1e-4)); vec3 rib = vec3(0.0); vec3 rp = vWorldP * ${RATE};
    if (east < 1.0) rib += texture2D(ribsMap, rp.xy, ${f(RIBS.SHARP)}).rgb * (1.0 - east);
    if (east > 0.0) rib += texture2D(ribsMap, rp.zy, ${f(RIBS.SHARP)}).rgb * east;
    vec3 pc = diffuseColor.rgb; ribK *= 1.0 - ${f(RIBS.WOODS[2])} * smoothstep(${f(RIBS.WOODS[0])}, ${f(RIBS.WOODS[1])}, pc.g / max(pc.r, 1e-4));
    float wet = rib.y * 2.0 - 1.0;
    diffuseColor.rgb = pc * (1.0 + 2.0 * ${f(RIBS.K)} * ribK * (rib.x - 0.5)) * mix(vec3(1.0), wet > 0.0 ? ${v3(RIBS.HOLLOW)} : ${v3(RIBS.RIB)}, ribK * ${f(RIBS.HUE)} * abs(wet));
  }
`;
