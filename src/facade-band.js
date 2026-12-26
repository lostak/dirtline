// The painted or dressed frame round a window on a plastered wall: a pale band as on the Riviera and in the Alps, the same with ears at its corners, a
// line in the shutters' colour and a little gable painted over it, or the dark stone margins of the Highlands. Worked out in the wall's shader
// (src/buildings.js) from where the openings are (src/reveal.js), so it costs neither a triangle nor a look at a picture; walls without one skip it.
// On a wall that is pale itself the band is darker than the wall, or ochre.
// The numbers and the shader text, and its JS twin (tests/facadeband.accuracy.test.js).
import { BAY } from './facade-paint.js';
export const BAND = { NONE: 0, PALE: 1, PAINTED: 2, MARGIN: 3, W: 0.13, EAR: 0.07, EARS: 0.2, LINE: [0.045, 0.075], GABLE: 0.24, FAR: [90, 140], PALE_C: [0.74, 0.69, 0.58], PALE_TO: 0.5, ON_PALE: [0.62, 0.57, 0.5], OCHRE: [0.5, 0.33, 0.15], MARGIN_C: [0.15, 0.148, 0.145], SURE: 0.9 };
// how far the woodwork reaches out over the wall round the opening (src/facade-paint.js): the band begins there
export const trimOf = (kind) => (kind === BAY.SASH || kind >= BAY.DOOR ? 0.13 : kind === BAY.CASEMENT || kind === BAY.PAIR ? 0.09 : 0);
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// x, y: metres out from the opening's edge beside it and over (or under) it, negative within it; over: is that above; w: half the opening's width,
// kind: which window. -> [how much of it is band, how much of that the coloured line], px: how wide a dot is
export function bandAt(x, y, over, w, kind, style, px = 0.001) {
  const t = trimOf(kind), e = Math.max(x, y) - t, ear = style === BAND.PAINTED && y - t > -BAND.EARS && over ? BAND.EAR : 0, on = (v) => Math.min(1, Math.max(0, v / px + 0.5));
  let k = on(BAND.W + ear - (x - t)) * on(BAND.W - (y - t)); if (!over && kind >= BAY.DOOR) k *= on(-y);
  let line = style === BAND.PAINTED ? on(e - BAND.LINE[0]) * on(BAND.LINE[1] - e) : 0;
  if (style === BAND.PAINTED && over && kind !== BAY.SMALL) { const g = BAND.GABLE * (1 - smooth(0, w + t + BAND.W + BAND.EAR, w + x)) - (y - t - BAND.W), a = on(g) * on(w + t + BAND.W + BAND.EAR - (w + x)) * on(y - t - BAND.W); line = Math.max(line * (1 - a), a * on(BAND.LINE[1] - BAND.LINE[0] - Math.abs(g - 0.06))); k = Math.max(k, a); }
  return [k, line];
}
const f = (v) => v.toFixed(3), v3 = (a) => `vec3(${a.map(f).join(', ')})`;
// in: q, cell, kind, fh, qx, qy, far, in1; wall is what the wall is painted, b the picture of the window (its shade lies on the band too)
export const BAND_GLSL = `if (vAcc.a > 3.5 && in1 > 0.5 && far < ${f(BAND.FAR[1])} && kind < ${BAY.GARAGE - 0.5}) {
          float style = floor(vAcc.a / 4.0), t = kind > ${BAY.DOOR - 0.5} || abs(kind - ${BAY.SASH}.0) < 0.5 ? 0.13 : abs(kind - ${BAY.CASEMENT}.0) < 0.5 || abs(kind - ${BAY.PAIR}.0) < 0.5 ? 0.09 : 0.0;
          vec4 O = OPENING[int(kind + 0.5)]; vec2 size = vec2(1.0 / vFac.z, fh), mid = vec2(cell.x + 0.5, cell.y + O.y); mid.x += abs(kind - ${BAY.PAIR}.0) < 0.5 && q.x < mid.x ? -O.x : O.x;
          vec2 r = (q - mid) * size, o = abs(r) - O.zw * size, px = max((abs(qx) + abs(qy)) * size, vec2(1e-4)); float e = max(o.x, o.y) - t, dot1 = max(px.x, px.y);
          #define ON(v) clamp((v) / dot1 + 0.5, 0.0, 1.0)
          bool over = r.y > 0.0, ornate = abs(style - ${BAND.PAINTED}.0) < 0.5;
          float k = ON(${f(BAND.W)} + (ornate && over && o.y - t > -${f(BAND.EARS)} ? ${f(BAND.EAR)} : 0.0) + t - o.x) * ON(${f(BAND.W)} + t - o.y), line = 0.0; if (!over && kind > ${BAY.DOOR - 0.5}) k *= ON(-o.y);
          if (ornate) {
            line = ON(e - ${f(BAND.LINE[0])}) * ON(${f(BAND.LINE[1])} - e);
            if (over && abs(kind - ${BAY.SMALL}.0) > 0.5) { float w = O.z * size.x, wide = w + t + ${f(BAND.W + BAND.EAR)}, up = o.y - t - ${f(BAND.W)}, g = ${f(BAND.GABLE)} * (1.0 - smoothstep(0.0, wide, w + o.x)) - up, a = ON(g) * ON(wide - w - o.x) * ON(up); line = max(line * (1.0 - a), a * ON(${f(BAND.LINE[1] - BAND.LINE[0])} - abs(g - 0.06))); k = max(k, a); }
          }
          vec3 on = style > ${BAND.MARGIN - 0.5} ? ${v3(BAND.MARGIN_C)} : ornate && mod(vWin.z + 0.5, 3.0) > 1.0 ? ${v3(BAND.OCHRE)} : dot(vCol.rgb, vec3(0.3, 0.59, 0.11)) > ${f(BAND.PALE_TO)} ? vCol.rgb * ${v3(BAND.ON_PALE)} : ${v3(BAND.PALE_C)}, paint = mix(on, vAcc.rgb, line * 0.8) * (0.55 + 0.9 * coat.r);
          wall = mix(wall, paint, k * ${f(BAND.SURE)} * (1.0 - smoothstep(${f(BAND.FAR[0])}, ${f(BAND.FAR[1])}, far)) * (1.0 - b.a)); }`;
