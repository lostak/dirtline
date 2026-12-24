// The low grass itself. A tuft's drawn blades (src/grass.js) are a triangle each: enough for the ones that stand out, never
// enough to cover the ground between them, which stayed a smooth mat beside the wheel. So every tuft near you also has a few
// low cards in it, with a dense sward painted on them: forty blades for two triangles. They fall outwards all round from the
// middle, as a tuft does: upright ones crossing there were a star of green sticks to a rider who looks down on them, wherever tufts stand alone. Painted once, a few
// milliseconds; the same draw call as the blades. paintSod is pure (tested).
export const SOD = {
  W: 256, H: 64,                    // px of the painted strip, which repeats sideways
  BLADES: 300,                      // on the strip
  FANS: 17, FAN: 1.5,                // it grows in little fans, so many on the strip: blades from one root spread FAN of their way out from it, so gaps open between fans
  CARDS: 3, WIDE: 0.82, HIGH: 0.2, // a tuft's cards, m across at the top and high
  FOOT_WIDE: 0.62, BACK: 0.06, OUT: 0.27,   // how wide they are at the foot, of that; m from the tuft's middle: the foot (behind it), and how far out the top lies over
  END: 0.24, ROUND: 0.8,            // at its ends a card's grass is this high, of its height in the middle; from the ends in to ROUND of the way it grows to that
  SPAN: 0.66, KEEN: 1,              // how much of the strip one card shows; and how many softer copies of it are passed over (a phone sees a blade a dot wide: averaged with its neighbours the grass was one flat green)
  FOOT: 0.55, TIP: 1.7,             // light at a blade's foot and tip, times the ground's own colour
  CUT: 0.45,
};
const hash = (i, k) => { let h = (Math.imul(i, 374761393) + Math.imul(k, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// RGBA rows from the foot up. Red: light (255 = twice the ground's own); alpha: a blade or nothing
export function paintSod() {
  const { W, H, BLADES, FANS, FAN, FOOT, TIP } = SOD, px = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = 110;      // (what bleeds into an edge)
  for (let b = 0; b < BLADES; b++) {
    // the ones behind are painted first: taller and darker; those in front are short and light
    const back = 1 - b / BLADES, fan = Math.floor(hash(b, 8) * FANS), off = hash(b, 1) - 0.5, x0 = (fan + 0.5 + 0.5 * (hash(fan, 9) - 0.5) + off) * W / FANS, h = H * (0.2 + (0.22 * back + 0.58 * hash(b, 2) ** 1.8) * (1.15 - 1.2 * Math.abs(off)) * (0.5 + 0.5 * hash(fan, 10))), lean = (off * FAN + (hash(b, 3) - 0.5) * 0.7) * h, bow = (hash(b, 4) - 0.5) * 0.5 * h, w0 = 0.7 + 0.9 * hash(b, 5), tone = (0.66 + 0.4 * hash(b, 6) + 0.34 * hash(fan, 11)) * (1.06 - 0.22 * back);
    for (let y = Math.floor(hash(b, 7) * 9); y < h; y++) {   // (each from its own depth in the sward: a card has no straight lower edge)
      const t = y / h, x = x0 + lean * t * t + bow * t * (1 - t), w = w0 * (1 - t ** 1.6) + 0.35, l = (FOOT + (TIP - FOOT) * t - 0.36 * 4 * t * (1 - t) * (1 - t)) * tone;   // (the ground's own light at the foot, shade above it, the tip in the sun)
      for (let q = Math.floor(x - w); q <= Math.ceil(x + w); q++) {
        const a = Math.min(1, Math.max(0, w + 0.5 - Math.abs(q - x))); if (a <= 0.3) continue; const k = (y * W + ((q % W) + W) % W) * 4;
        px[k] = px[k + 1] = px[k + 2] = Math.min(255, Math.round(l * (q > x ? 1.08 : 0.92) * 127.5)); px[k + 3] = Math.max(px[k + 3], Math.round(a * 255));
      }
    }
  }
  return px;
}
// how high the grass stands on a card, 0..1 of its height: s from -1 (one end) to 1 (the other). The shader's own sum is SOD_GLSL
export const sodTop = (s) => { const t = Math.min(1, Math.max(0, (1 - Math.abs(s)) / SOD.ROUND)); return SOD.END + (1 - SOD.END) * t * (2 - t); };
// in the fragment shader: vSod is a corner's `at`, sw the painted sward there (its blades shorter towards the ends of the card)
export const SOD_GLSL = `float st = clamp( ( 1.0 - abs( vSod.z - 2.0 ) ) / ${SOD.ROUND.toFixed(2)}, 0.0, 1.0 ), sv = vSod.y / ( ${SOD.END.toFixed(2)} + ${(1 - SOD.END).toFixed(2)} * st * ( 2.0 - st ) );
	if ( sv > 0.99 ) discard; vec4 sw = texture2D( sodMap, vec2( vSod.x, sv ), -${SOD.KEEN.toFixed(1)} );`;
// a tuft's cards: pos [x, y, z] and at [u, v, 2 + s] of every corner (s: -1 .. 1 from end to end), two triangles each
export function sodCards() {
  const pos = [], at = [];
  for (let c = 0; c < SOD.CARDS; c++) {
    const a = c * 2 * Math.PI / SOD.CARDS + 0.4, ox = Math.cos(a), oz = Math.sin(a), u0 = c * 0.37, h = SOD.HIGH * (0.8 + 0.13 * c);
    const V = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([s, t]) => { const out = t ? SOD.OUT * (0.85 + 0.15 * c) : -SOD.BACK, w = SOD.WIDE / 2 * (t ? 1 : SOD.FOOT_WIDE) * s; return [[ox * out - oz * w, h * t, oz * out + ox * w], [u0 + (s + 1) / 2 * SOD.SPAN, t, 2 + s]]; });
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...V[k][0]); at.push(...V[k][1]); }
  }
  return { pos, at, tint: [0.96, 1.05, 0.76] };   // (tint: as the drawn blades', src/grass.js)
}
