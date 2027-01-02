// The people beside the trails, as scripts/bake-folk.mjs baked them from the game's own rider: read from data/folk.bin, one light mesh
// a pose, each with two shapes: at rest, and cheering. Pure packing and unpacking here; src/crowd.js draws them.
export const POSES = ['astride', 'film', 'sit'], RIDE = POSES.length * 2, CLOSE = RIDE + 1;   // RIDE: after those, somebody riding (upright, and crouched). CLOSE: from there on the poses again, for a step away (data/folk-close.bin)
export const STRIDE = 24, MM = 1 / 1024;   // bytes a corner; m a step of a position
// a corner: position (3 x int16), cheering position (3 x int16), normal, cheering normal (3 x int8 each), colour (3 x uint8, square root),
// what it is: tint (0 its own colour, 1 jersey, 2 bike, 3 helmet) + 4 for the head
export function packFolk(folk) {
  const size = 4 + folk.reduce((n, g) => n + 8 + g.verts.length * STRIDE + Math.ceil(g.idx.length / 2) * 4, 0), buf = new ArrayBuffer(size), d = new DataView(buf); let o = 0;
  d.setUint32(0, folk.length, true); o = 4;
  for (const g of folk) {
    if (g.verts.length > 65535) throw new Error('too many corners');
    d.setUint32(o, g.verts.length, true); d.setUint32(o + 4, g.idx.length, true); o += 8;
    for (const v of g.verts) {
      v.p.forEach((x, i) => d.setInt16(o + i * 2, Math.round(x / MM), true)); v.q.forEach((x, i) => d.setInt16(o + 6 + i * 2, Math.round(x / MM), true));
      v.n.forEach((x, i) => d.setInt8(o + 12 + i, Math.round(x * 127))); v.m.forEach((x, i) => d.setInt8(o + 15 + i, Math.round(x * 127)));
      v.c.forEach((x, i) => d.setUint8(o + 18 + i, Math.round(Math.sqrt(Math.min(4, Math.max(0, x)) / 4) * 255))); d.setUint8(o + 21, v.tint + 4 * v.head); o += STRIDE;
    }
    g.idx.forEach((k, i) => d.setUint16(o + i * 2, k, true)); o += Math.ceil(g.idx.length / 2) * 4;
  }
  return new Uint8Array(buf);
}
// only: just that one of them, the others null (the big ones are read one at a time, so no frame has to wait for all)
// -> [{ n, position, cheer, normal, cheerNormal, color, part, index }], one per pose, then the same again with fewer corners, for far off, then somebody riding
export function unpackFolk(buf, only = -1) {
  const d = new DataView(buf); let o = 4;
  return Array.from({ length: d.getUint32(0, true) }, (_, k) => {
    const n = d.getUint32(o, true), m = d.getUint32(o + 4, true); o += 8;
    if (only >= 0 && k !== only) { o += n * STRIDE + Math.ceil(m / 2) * 4; return null; }
    const g = { n, position: new Float32Array(n * 3), cheer: new Float32Array(n * 3), normal: new Int8Array(n * 4), cheerNormal: new Int8Array(n * 4), color: new Float32Array(n * 3), part: new Uint8Array(n * 4), index: new Uint16Array(m) };
    for (let i = 0; i < n; i++, o += STRIDE) {
      for (let k = 0; k < 3; k++) { g.position[i * 3 + k] = d.getInt16(o + k * 2, true) * MM; g.cheer[i * 3 + k] = d.getInt16(o + 6 + k * 2, true) * MM; g.normal[i * 4 + k] = d.getInt8(o + 12 + k); g.cheerNormal[i * 4 + k] = d.getInt8(o + 15 + k); g.color[i * 3 + k] = (d.getUint8(o + 18 + k) / 255) ** 2 * 4; }
      const w = d.getUint8(o + 21); g.part[i * 4] = w & 3; g.part[i * 4 + 1] = w >> 2;
    }
    for (let i = 0; i < m; i++) g.index[i] = d.getUint16(o + i * 2, true); o += Math.ceil(m / 2) * 4;
    if (BIKES[k]) lying(g); return g;
  });
}
// Which of those have their bike lying beside them, by their place in the two files (film, sit). The bike is every piece that hangs on nobody: its corners get a 1 as their part's third, and where
// somebody has come without one (on a wall, on a stand) the shader leaves it out
const BIKES = { 1: 1, 2: 1, [POSES.length + 1]: 1, [POSES.length + 2]: 1, [CLOSE + 1]: 1, [CLOSE + 2]: 1 }, BESIDE = 0.34;   // m: a piece whose middle lies further to the side than this
export function lying(g) {
  const P = g.position, up = new Uint32Array(g.n).map((_, i) => i), top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, at = new Map();
  for (let i = 0; i < g.n; i++) { const key = (Math.round(P[i * 3] * 500) + 2048) * 2 ** 24 + (Math.round(P[i * 3 + 1] * 500) + 2048) * 2 ** 12 + Math.round(P[i * 3 + 2] * 500) + 2048, j = at.get(key); if (j === undefined) at.set(key, i); else up[top(i)] = top(j); }
  for (let t = 0; t < g.index.length; t += 3) { const a = top(g.index[t]); up[top(g.index[t + 1])] = a; up[top(g.index[t + 2])] = a; }
  const sum = new Float64Array(g.n), many = new Uint32Array(g.n); for (let i = 0; i < g.n; i++) { const r = top(i); sum[r] += P[i * 3]; many[r]++; }
  for (let i = 0; i < g.n; i++) { const r = top(i); g.part[i * 4 + 2] = Math.abs(sum[r] / many[r]) > BESIDE ? 1 : 0; }
}
