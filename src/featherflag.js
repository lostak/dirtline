// A tall flag cut like a feather, on a pole that bends over at its top: by the lip of an air bag (src/airbag-look.js) and at the line of a
// pump track (src/pumptrack-look.js). Into a Shape (src/lifts.js).
export const FLAG = { ORANGE: '#ff6a1f', NAVY: '#123a5c', BAND: '#e9ecec', STEEL: '#8d959b' };
// F: its foot, [x, y, z]; way: [x, z], the cloth hangs against it; hot: orange, else navy
export function featherFlag(M, F, way, hot) {
  const HIGH = 4.3, W = 0.8, B = 0.66, n = 18, at = (up, back) => [F[0] - way[0] * back, F[1] + up, F[2] - way[1] * back];
  const line = (t) => { const e = Math.max(0, t - B) / (1 - B); return [HIGH * (Math.min(t, B) + (1 - B) * 0.7 * Math.sin(e * Math.PI / 2)), W * e * e]; }, edge = (t) => { const q = line(t), low = Math.max(0, (t - 0.2) / 0.13); return [q[0] - 0.12 * W, Math.max(q[1], W * Math.min(1, low))]; };
  let p = at(-0.3, 0); for (let i = 1; i <= n; i++) { const q = at(...line(i / n)); M.tube(p, q, 0.026 - i * 0.0009, 0.0251 - i * 0.0009, 5, FLAG.STEEL); p = q; }
  for (let i = 4; i < n; i++) { const t0 = Math.max(0.2, i / n), t1 = (i + 1) / n, col = i === 7 || i === 8 ? FLAG.BAND : hot ? FLAG.ORANGE : FLAG.NAVY, Q = [line(t0), line(t1), edge(t1), edge(t0)].map((q) => at(...q)); M.quad(...Q, col).quad(...Q.reverse(), col); }
  return M;
}
