// The low grass itself. A tuft's drawn blades (src/grass.js) are a triangle each: enough for the ones that stand out, never
// enough to cover the ground between them, which stayed a smooth mat beside the wheel. So every tuft near you also has a few
// low cards crossing in it, with a dense sward painted on them: forty blades for two triangles. Painted once, a few
// milliseconds; the same draw call as the blades. paintSod is pure (tested).
export const SOD = {
  W: 256, H: 64,                    // px of the painted strip, which repeats sideways
  BLADES: 230,                      // on the strip
  CARDS: 3, WIDE: 0.82, HIGH: 0.2, // a tuft's cards, m across and high
  SPAN: 0.62,                       // how much of the strip one card shows
  FOOT: 0.72, TIP: 1.56,             // light at a blade's foot and tip, times the ground's own colour
  CUT: 0.45,
};
const hash = (i, k) => { let h = (Math.imul(i, 374761393) + Math.imul(k, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// RGBA rows from the foot up. Red: light (255 = twice the ground's own); alpha: a blade or nothing
export function paintSod() {
  const { W, H, BLADES, FOOT, TIP } = SOD, px = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = 110;      // (what bleeds into an edge)
  for (let b = 0; b < BLADES; b++) {
    // the ones behind are painted first: taller and darker; those in front are short and light
    const back = 1 - b / BLADES, x0 = hash(b, 1) * W, h = H * (0.3 + 0.36 * back + 0.32 * hash(b, 2) ** 2), lean = (hash(b, 3) - 0.5) * 1.1 * h, bow = (hash(b, 4) - 0.5) * 0.5 * h, w0 = 1.5 + 1.1 * hash(b, 5), tone = (0.76 + 0.46 * hash(b, 6)) * (1.06 - 0.22 * back);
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
// a tuft's cards: pos [x, y, z] and at [u, v, 1] of every corner, two triangles each
export function sodCards() {
  const pos = [], at = [];
  for (let c = 0; c < SOD.CARDS; c++) {
    const a = c * Math.PI / SOD.CARDS + 0.4, dx = Math.cos(a) * SOD.WIDE / 2, dz = Math.sin(a) * SOD.WIDE / 2, ox = -Math.sin(a) * 0.13 * (c - 1), oz = Math.cos(a) * 0.13 * (c - 1), u0 = c * 0.37, h = SOD.HIGH * (0.74 + 0.13 * c), lx = -Math.sin(a) * h * 0.5 * (c - 1), lz = Math.cos(a) * h * 0.5 * (c - 1);
    const V = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([s, t]) => [[ox + dx * s + lx * t, h * t, oz + dz * s + lz * t], [u0 + (s + 1) / 2 * SOD.SPAN, t, 1]]);
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...V[k][0]); at.push(...V[k][1]); }
  }
  return { pos, at, tint: [0.96, 1.05, 0.76] };   // (tint: as the drawn blades', src/grass.js)
}
