// Wood that looks it, for everything built of plain boxes and poles (src/lifts.js Shape): signposts, gates, benches, picnic tables, huts, the yard at a lift
// and the logs round a campfire. A box knows which way it is long and a pole which way it goes, so the grain runs along each piece, with its own knots
// and cracks, year rings show where it is cut, and a log keeps its bark. Worked out dot by dot from whole numbers (no picture to load, the same on every
// device), and only near you: farther off a grain is finer than a dot, and there it is its own mean.
export const GRAIN = { NONE: 0, WOOD: 1, END: 2, BARK: 3, STONE: 4 };
export const WOODS = { FINE: 90, LONG: 1.6, K: 0.62, CRACK: 0.45, RING: 0.011, KNOT: 0.6, BARK: [0.085, 0.34], FAR: [9, 26] };   // FINE: streaks to a metre across, LONG: to a metre along; K: how strong; RING: m between two year rings; BARK: m from furrow to furrow, and along one until it has crossed to the next; FAR: m, from .. where it is gone
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** Is this the colour of wood (and not of steel, stone, paint or a lamp)? */
export function isWood(c) { if (typeof c !== 'string' || c.length !== 7) return false; const [r, g, b] = hex(c), s = (r - b) / (r || 1); return r > 40 && r < 205 && r > g && g > b && s > 0.16 && s < 0.68 && (r - g) / (r - b) > 0.25 && (r - g) / (r - b) < 0.75; }
const f = (v) => v.toFixed(4);
export const WOOD_GLSL = `
varying vec4 vGrain;
float wgH(ivec2 p) { uint n = uint(p.x & 4095) * 1597u + uint(p.y & 4095) * 51749u; n = (n << 13u) ^ n; n = n * (n * n * 15731u + 789221u) + 1376312589u; return float((n >> 8u) & 65535u) / 65535.0; }
float wgN(vec2 p) { vec2 i = floor(p), q = p - i; q = q * q * (3.0 - 2.0 * q); ivec2 k = ivec2(i); return mix(mix(wgH(k), wgH(k + ivec2(1, 0)), q.x), mix(wgH(k + ivec2(0, 1)), wgH(k + ivec2(1, 1)), q.x), q.y); }
// what the wood's colour is multiplied by at g: m along, m across, which piece, what of it is seen (GRAIN; a stone has speckles instead)
float woodTone(vec4 g, float near) {
  float piece = floor(g.z * 997.0), kind = floor(g.w + 0.5), own = 0.88 + 0.24 * wgH(ivec2(int(piece), 7));
  if (kind > 3.5) { float n = wgN(g.xy * 21.0 + piece) * 0.5 + wgN(g.xy * 63.0 - piece) * 0.3 + wgN(g.xy * 190.0) * 0.2; return mix(1.0, 0.45 + 1.1 * n, near) * (0.75 + 0.5 * wgH(ivec2(int(piece), 7))); }
  if (kind > 2.5) {
    // furrows that lean to either side and run into each other, long ridges between them, rough along their backs
    vec2 q = vec2(g.x * 3.3 + piece, g.y * 9.0); float w1 = wgN(q) + 0.5 * wgN(q * 2.7 + 5.0), w2 = wgN(q + 41.0) + 0.5 * wgN(q * 2.7 + 23.0), u = g.y / ${f(WOODS.BARK[0])}, v = g.x / ${f(WOODS.BARK[1])};
    float a = abs(fract(u + v + w1 * 1.7) - 0.5) * 2.0, b = abs(fract(u - v + w2 * 1.7 + 0.4) - 0.5) * 2.0, deep = max(smoothstep(0.5, 0.95, a), smoothstep(0.6, 1.0, b) * 0.85);
    return mix(1.0, (1.18 - 0.8 * deep) * (0.72 + 0.56 * wgN(vec2(g.x * 17.0, g.y * 85.0 + piece))), near) * own;
  }
  if (kind > 1.5) {
    float r = length(g.xy) / ${f(WOODS.RING)} + (wgN(g.xy * 26.0 + piece) - 0.5) * 2.4, ring = 0.5 + 0.5 * cos(6.2832 * r), sun = atan(g.y, g.x) + piece, crack = smoothstep(0.05, 0.0, abs(sin(sun * 1.5)) * length(g.xy) * 9.0);
    return mix(1.12, (0.92 + 0.34 * ring) * (1.0 - 0.5 * crack), near) * own;
  }
  float knot = 0.0, at = g.x * 1.1 + wgH(ivec2(int(piece), 3)) * 9.0, c = floor(at); vec2 k = vec2(at - c - 0.5, (g.y - (wgH(ivec2(int(c), int(piece))) - 0.5) * 0.09) * 9.0); float d = length(k * vec2(1.0, 2.2)); if (wgH(ivec2(int(c), int(piece) + 11)) < ${f(WOODS.KNOT)}) knot = smoothstep(0.075, 0.03, d);
  float y = g.y + 0.012 * sin(g.x * 1.7 + piece) + 0.02 * k.y * exp(-d * d * 40.0), fine = wgN(vec2(g.x * ${f(WOODS.LONG)} + piece, y * ${f(WOODS.FINE)})), finer = wgN(vec2(g.x * 5.0 - piece, y * ${f(WOODS.FINE * 2.7)}));
  float crack = smoothstep(0.86, 0.95, wgN(vec2(g.x * 0.9 + 31.0 + piece, y * 34.0)));
  return mix(1.0, (1.0 + ${f(WOODS.K)} * (0.62 * fine + 0.38 * finer - 0.5)) * (1.0 - ${f(WOODS.CRACK)} * crack) * (1.0 - 0.45 * knot), near) * own;
}
`;
/** A material (vertexColors) whose geometry has `grain` (Shape.geometry with grains on) shows its wood */
export function grained(m) {
  const was = m.onBeforeCompile, key = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : () => '';
  m.onBeforeCompile = (sh, r) => {
    was.call(m, sh, r); if (!sh.vertexShader.includes('#include <begin_vertex>') || !sh.fragmentShader.includes('#include <color_fragment>')) throw new Error('grained: the shader has no place for it');
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 grain; varying vec4 vGrain;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrain = grain;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>${WOOD_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nif (vGrain.w > 0.5) { float gd = length(vViewPosition); if (gd < ${f(WOODS.FAR[1])}) diffuseColor.rgb *= woodTone(vGrain, 1.0 - smoothstep(${f(WOODS.FAR[0])}, ${f(WOODS.FAR[1])}, gd)); }`);
  };
  m.customProgramCacheKey = () => `${key()}|grain-3`; return m;
}
