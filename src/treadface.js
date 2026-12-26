// What a trail is made of where you are: dark loam with needles lying on it in the woods, sand blown over hardpack in dry
// country, stones where nobody has raked them out. Every ribbon vertex carries `way` = (how deep in the woods 0..1, how
// stony 0..1); the trail shader (src/world.js trailMaterial) does the rest with the painted earth it reads anyway
// (src/sward-paint.js: its blades lie about like needles, and its stones have a mask of their own to fade by). A jump is
// dug out of the same dirt: the last number of its `ride` is its woods. Dust (src/fx.js) and tyre noise (src/sound.js) go by it too.
export const WAY = {
  R: 5, WOODS: [0.16, 0.55],       // tree cover round the trail (mean over a ring this wide, m): from open .. in the woods
  // how stony by difficulty (src/trails.js DIFF): an easy trail is groomed, a pro line is shaped by machine, a hard one is left as it is
  STONY: { '-1': 0.8, 0: 0.4, 1: 0.65, 2: 1, 3: 1, 4: 0.5 }, TRACK: 1,
  // the woods' dirt against the open one, how many stones it swallows, and how much more its crumbs stand out: there is no sun
  // on it to draw them, and without them shaded dirt is a dark smear under the wheels
  LOAM: { TINT: [0.92, 0.87, 0.84], STONES: 0.5, CRUMB: 0.9, LINE: 0.5 },
  NEEDLES: { LAY: [0.42, 0.72], K: 0.62, HUE: [1.95, 1.4, 0.82], EDGE: 0.42, LINE: 0.5 },   // where they lie: more at the edge, swept off the line
  // out in the sun a trail dries to pale dust, palest where wheels pack it; under trees it stays damp, and rain makes it dark again:
  // how much lighter all of it and the ridden line get, how far it goes to the hue of dust, the same on the line. Dust is the dirt itself (DIRT: src/soil.js REF over its brightness, tinted as it is there), only so much of it PURE and the rest grey
  DUST: { ALL: 0.42, LINE: 0.5, K: 0.55, KLINE: 0.25, PURE: 0.74, DIRT: [1.492, 0.853, 0.462] },
  SAND: { LAY: [0.46, 0.64], K: 0.85, LIGHT: 0.2, RIPPLE: 0.05 },
};
const clamp = (v) => Math.min(1, Math.max(0, v)), smooth = ([a, b], v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const RING = [0, 1, 2, 3, 4, 5].map((i) => [Math.cos(i * Math.PI / 3) * WAY.R, Math.sin(i * Math.PI / 3) * WAY.R]);
// how deep in the woods a spot on a trail is. The trail itself is a gap in the trees: it goes by what stands round it.
// canopyAt(x, z) -> 0..1, undefined where the photo isn't in yet (undefined if it is in nowhere round here)
export function woodsRound(canopyAt, x, z) {
  let s = 0, n = 0;
  for (const [dx, dz] of RING) { const c = canopyAt(x + dx, z + dz); if (c !== undefined) { s += c; n++; } }
  return n ? smooth(WAY.WOODS, s / n) : undefined;
}
export const stony = (tr) => (tr.kind === 'track' ? WAY.TRACK : WAY.STONY[tr.diff] ?? WAY.STONY[-1]);

const f = (v) => v.toFixed(3), v3 = (a) => `vec3(${a.map(f).join(', ')})`;
// (needs wetP) how dry it lies here: 1 out in the open on a dry day
export const WAY_OPEN = (woodsy) => `(1.0 - ${woodsy}) * (1.0 - wetP.x) * (1.0 - wetP.w)`;
export const WAY_DUST = (open, line) => `{ float dK = ${open}, dL = ${line}; diffuseColor.rgb *= 1.0 + dK * (${f(WAY.DUST.ALL)} + ${f(WAY.DUST.LINE)} * dL); diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * mix(vec3(1.0), soilK * ${v3(WAY.DUST.DIRT)} / max(dot(soilK * ${v3(WAY.DUST.DIRT)}, vec3(0.3, 0.59, 0.11)), 0.05), ${f(WAY.DUST.PURE)}), dK * (${f(WAY.DUST.K)} + ${f(WAY.DUST.KLINE)} * dL)); }`;
// JS twin: dirt c (linear rgb) lying this open (0..1), this much on the line (0..1)
// soil: the ground's own tint (src/soil.js); red ground dries to red dust
export const dusted = (c, open, line, soil = [1, 1, 1]) => { const D = WAY.DUST, own = D.DIRT.map((v, i) => v * soil[i]), lh = Math.max(0.05, 0.3 * own[0] + 0.59 * own[1] + 0.11 * own[2]), hue = own.map((v) => 1 + (v / lh - 1) * D.PURE), k = 1 + open * (D.ALL + D.LINE * line), q = c.map((v) => v * k), l = 0.3 * q[0] + 0.59 * q[1] + 0.11 * q[2], m = open * (D.K + D.KLINE * line); return q.map((v, i) => v + (l * hue[i] - v) * m); };
// before the grain is laid on: needs edge, line, near, turfy, e1, e2 and the three noises the trail has anyway (`wander`: 9 m along
// it, `blotch`: a metre or so, `ragged`: half that). Noise is what costs here, so this adds none. Sets `left` (stones), `ndl`, `sand`, `crumb` (how much stronger the grain is)
export const WAY_LAY = `
          float woodsy = vWay.x;
          float left = clamp(vWay.y * (1.0 - ${f(WAY.LOAM.STONES)} * woodsy) * (0.25 + 1.1 * smoothstep(0.25, 0.75, wander)), 0.0, 1.0);
          float drift = blotch * 0.65 + ragged * 0.35;
          float sand = (1.0 - turfy) * (1.0 - 0.75 * line) * smoothstep(${f(WAY.SAND.LAY[0])}, ${f(WAY.SAND.LAY[1])}, drift) * ${f(WAY.SAND.K)};
          float ndl = woodsy * smoothstep(${f(WAY.NEEDLES.LAY[0])}, ${f(WAY.NEEDLES.LAY[1])}, drift + ${f(WAY.NEEDLES.EDGE)} * smoothstep(0.3, 1.0, edge) - ${f(WAY.NEEDLES.LINE)} * line);
          left *= 1.0 - sand;
          e1.g = mix(e1.g, 0.5, e1.a * (1.0 - left)); e2.g = mix(e2.g, 0.5, e2.a * (1.0 - left)); e1.a *= left; e2.a *= left;
          e1.g = mix(e1.g, 0.5, 0.7 * sand); e2.g = mix(e2.g, 0.5, 0.7 * sand);
          diffuseColor.rgb *= mix(vec3(1.0), ${v3(WAY.LOAM.TINT)}, woodsy);
          float crumb = 1.0 + ${f(WAY.LOAM.CRUMB)} * woodsy * near * (1.0 - ${f(WAY.LOAM.LINE)} * line);`;
// after it: the needles on top, the sand's own light and its ripples
export const WAY_TOP = `
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dl) * ${v3(WAY.NEEDLES.HUE)} * mix(1.0, 0.45 + 1.1 * e1.r, near), ndl * mix(0.45, smoothstep(0.38, 0.62, e1.r), near) * ${f(WAY.NEEDLES.K)});
          shade *= 1.0 + sand * (${f(WAY.SAND.LIGHT)} + ${f(WAY.SAND.RIPPLE)} * near * sin(dot(vTg, vec2(21.0, 34.0)) + 5.0 * blotch));`;
// a jump's dirt (src/world.js jumpMaterial): needs `woodsy`, sets how much of its stones is left
export const WAY_JUMP = `
          float left = 1.0 - ${f(WAY.LOAM.STONES)} * woodsy;
          e1.g = mix(e1.g, 0.5, e1.a * (1.0 - left)); e2.g = mix(e2.g, 0.5, e2.a * (1.0 - left)); e1.a *= left; e2.a *= left;
          diffuseColor.rgb *= mix(vec3(1.0), ${v3(WAY.LOAM.TINT)}, woodsy);`;
