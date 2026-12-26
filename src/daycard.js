// The day's card as a picture (src/crewday.js has what is on it): a model of the mountain seen from below, the lines everyone took
// laid over it in their colours, and who won what. Loaded when somebody asks for it. The colours, the view and the heights are pure
// (tests/crewday.accuracy.test.js); it is all drawn by us, so there is no picture of anyone else's in it.
import { sumWords, dayLine } from './crewday.js';

export const CARD = {
  W: 1080, H: 1350, PAD: 56,
  TILT: 0.82, STEEP: 1.35,             // how far from flat you look down (rad), and how much taller than it is the land stands
  LEAST: 700,                          // m: the least of the land that is shown
  LINE: 6.5, SIDE: 8.5, DOT: 11,           // px: a rider's line, and from one to the next where they ride the same way; half the dot where one was last
  CELL: 5,                             // px between two heights looked up
  ROW: { 1: 170, 2: 170, 3: 142, 4: 122, 5: 104, 6: 90, 7: 78, 8: 69 },
};
const hex = (c) => { const n = parseInt(String(c).slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const apart = (a, b) => Math.hypot((a[0] - b[0]) * 0.8, a[1] - b[1], (a[2] - b[2]) * 0.6);
const SPARE = ['#ff8a3d', '#39c6e8', '#ffd84a', '#ff6fae', '#8fe36a', '#b58bff', '#ff5a4d', '#f5f1e8'];
// a colour for each line: their jersey, made light enough to be seen on the land, or another where it is too near to one before it
export function lineTones(jerseys) {
  const out = [];
  for (const j of jerseys) {
    let c = /^#[0-9a-f]{6}$/i.test(j || '') ? hex(j) : hex(SPARE[0]); const y = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255, k = y < 0.42 ? (0.42 - y) / (1 - y) : 0; c = c.map((v) => Math.round(v + (255 - v) * k));
    if (Math.max(...c) - Math.min(...c) < 40 && y < 0.6) c = [0, 0, 0];   // (a black or grey one cannot be told from the land)
    if (!c[0] && !c[1] && !c[2] || out.some((o) => apart(o, c) < 70)) c = SPARE.map(hex).find((q) => out.every((o) => apart(o, q) >= 70)) || SPARE.map(hex)[out.length % SPARE.length];
    out.push(c);
  }
  return out.map((c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`);
}
// How the land is looked at. lines: [[{ x, z, y }, ..] ..], what was ridden down; box: { x0, y0, x1, y1 } on the card they have to be in.
// The way down comes towards you. { a: turn, k: px per m, ox, oy, h0, at(x, z, y) -> [px, py] }
export function viewOf(lines, box) {
  let dx = 0, dz = 0, n = 0, h0 = 0; for (const l of lines) for (let i = 0; i < l.length; i++) { n++; h0 += l[i].y; if (!i) continue; const d = l[i - 1].y - l[i].y; dx += (l[i].x - l[i - 1].x) * d; dz += (l[i].z - l[i - 1].z) * d; }
  if (!n) return null; h0 /= n;
  const a = Math.hypot(dx, dz) > 1 ? Math.atan2(dx, dz) : 0, c = Math.cos(a), s = Math.sin(a), V = Math.sin(CARD.TILT), T = Math.cos(CARD.TILT) * CARD.STEEP;   // (dx, dz) turned to (0, 1): down the card
  const flat = (x, z, y) => [x * c - z * s, (x * s + z * c) * V - (y - h0) * T]; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const l of lines) for (const p of l) { const [u, v] = flat(p.x, p.z, p.y); x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
  const k = Math.min((box.x1 - box.x0) / Math.max(CARD.LEAST, x1 - x0), (box.y1 - box.y0) / Math.max(CARD.LEAST * 0.6, y1 - y0)), ox = (box.x0 + box.x1) / 2 - (x0 + x1) / 2 * k, oy = (box.y0 + box.y1) / 2 - (y0 + y1) / 2 * k;
  return { a, c, s, k, V, T, ox, oy, h0, at: (x, z, y) => { const [u, v] = flat(x, z, y); return [ox + u * k, oy + v * k]; }, deep: (x, z) => (x * s + z * c) * k };
}
// unknown heights take the nearest known one in their row, or the row before
export function fillIn(h, nx, nz) {
  let any = NaN; for (const v of h) if (v === v) { any = v; break; } if (any !== any) return h.fill(0);
  for (let j = 0; j < nz; j++) { const o = j * nx; for (let i = 1; i < nx; i++) if (h[o + i] !== h[o + i]) h[o + i] = h[o + i - 1]; for (let i = nx - 2; i >= 0; i--) if (h[o + i] !== h[o + i]) h[o + i] = h[o + i + 1]; }
  for (let j = 1; j < nz; j++) if (h[j * nx] !== h[j * nx]) h.copyWithin(j * nx, (j - 1) * nx, j * nx); for (let j = nz - 2; j >= 0; j--) if (h[j * nx] !== h[j * nx]) h.copyWithin(j * nx, (j + 1) * nx, (j + 2) * nx);
  return h;
}
// Where nobody has looked yet whether trees stand (NaN): as many as there are at that height where it is known. Then a little softer
export function guessWoods(t, h, nx, nz) {
  let lo = 1e9, hi = -1e9; for (const y of h) { lo = Math.min(lo, y); hi = Math.max(hi, y); } const N = 14, sum = new Float64Array(N), n = new Float64Array(N), bin = (y) => Math.min(N - 1, Math.floor((y - lo) / Math.max(1, hi - lo) * N));
  for (let q = 0; q < t.length; q++) if (t[q] === t[q]) { const b = bin(h[q]); sum[b] += t[q]; n[b]++; }
  const near = (b) => { for (let d = 0; d < N; d++) for (const c of [b - d, b + d]) if (n[c] > 0) return sum[c] / n[c]; return 0; }, share = Array.from({ length: N }, (_, b) => near(b)); for (let q = 0; q < t.length; q++) if (t[q] !== t[q]) t[q] = share[bin(h[q])];
  const o = t.slice(); for (let j = 1; j + 1 < nz; j++) for (let i = 1; i + 1 < nx; i++) { const q = j * nx + i; t[q] = (o[q] * 2 + o[q - 1] + o[q + 1] + o[q - nx] + o[q + nx]) / 6; } return t;
}
const lerp = (a, b, t) => a + (b - a) * t, mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
// what the land wears, at the bottom, half way and at the top, and under trees
const WEARS = { green: [[38, 66, 46], [84, 98, 62], [168, 158, 136], [34, 62, 44]], dry: [[104, 92, 58], [142, 120, 78], [176, 154, 118], [62, 78, 46]], red: [[128, 66, 42], [172, 92, 56], [206, 138, 96], [92, 84, 50]], snow: [[150, 166, 172], [186, 198, 202], [214, 220, 220], [98, 120, 118]] };
const LAKE = [34, 74, 96], ICED = [168, 188, 198];
export function wears({ dry = 0, red = 0, snow = 0 } = {}) { const T = Math.max(0, Math.min(1, (dry - 0.35) / 0.4)); return WEARS.green.map((c, i) => mix(mix(mix(c, WEARS.dry[i], T), WEARS.red[i], red), WEARS.snow[i], snow)); }
const SKY = [13, 23, 20], GLOW = [48, 62, 58];

// The model of the land into g, W by H px, and how deep it is at every dot (to know what hides a line). height(x, z) or NaN; land: { wood(x, z): how much of it is under trees, 0..1, or undefined, lake(x, z): is it one, and dry, red, snow: 0..1 }
export function paintLand(g, W, H, view, height, land = {}) {
  const { wood = null, lake = null } = land, [LOW, MID, TOP, TREE] = wears(land), POOL = mix(LAKE, ICED, land.snow || 0);
  const { c, s, k, V, T, ox, oy, h0 } = view, C = CARD.CELL, kv = k * V, kt = k * T, far = (oy + 0) / kv, up = 1.2 * H / k;
  // a grid over what may come into the picture: u to the right, v towards you, in dots
  const u0 = -ox / k, nx = Math.ceil(W / C) + 2, v0 = -far - up * 0.55, v1 = (H - oy) / kv + up * 0.75, nz = Math.ceil((v1 - v0) * k / C) + 2, m = C / k, h = new Float32Array(nx * nz);
  for (let j = 0, q = 0; j < nz; j++) { const v = v0 + j * m; for (let i = 0; i < nx; i++, q++) { const u = u0 + i * m, y = height(u * c + v * s, -u * s + v * c); h[q] = Number.isFinite(y) ? y : NaN; } }
  fillIn(h, nx, nz); let lo = 1e9, hi = -1e9; for (const y of h) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
  const light = new Float32Array(nx * nz), trees = new Float32Array(nx * nz), wet = new Float32Array(nx * nz), sun = [-0.62, 0.62, 0.48];   // (from the left, a little towards you)
  for (let j = 0, q = 0; j < nz; j++) for (let i = 0; i < nx; i++, q++) {
    const gx = (h[q + (i + 1 < nx ? 1 : 0)] - h[q - (i ? 1 : 0)]) / m / 2 * 1.5, gz = (h[q + (j + 1 < nz ? nx : 0)] - h[q - (j ? nx : 0)]) / m / 2 * 1.5; light[q] = Math.max(0, (-gx * sun[0] + sun[1] - gz * sun[2]) / Math.sqrt(gx * gx + gz * gz + 1));
    const u = u0 + i * m, v = v0 + j * m, x = u * c + v * s, z = -u * s + v * c; if (wood) trees[q] = wood(x, z) ?? NaN; if (lake && Math.abs(gx) + Math.abs(gz) < 0.05 && lake(x, z)) wet[q] = 1;
  }
  if (wood) guessWoods(trees, h, nx, nz);
  const im = g.createImageData(W, H), px = im.data, deep = new Float32Array(W * H).fill(-1e9), step = [10, 20, 25, 50, 100, 200].find((q) => q / 0.35 * k > 16) || 200, span = Math.max(60, hi - lo), dv = 0.8 / C;
  for (let y = 0, o = 0; y < H; y++) { const [r, gg, b] = mix(SKY, GLOW, Math.min(1, y / H * 1.6)); for (let x = 0; x < W; x++, o += 4) { px[o] = r; px[o + 1] = gg; px[o + 2] = b; px[o + 3] = 255; } }
  for (let x = 0; x < W; x++) {
    const fi = x / C, i = Math.min(nx - 2, Math.floor(fi)), t = fi - i; let top = H;
    for (let f = nz - 1.001; f > 0 && top > 0; f -= dv) {
      const j = Math.floor(f), w = f - j, q = j * nx + i, y0 = h[q] + (h[q + 1] - h[q]) * t, y1 = h[q + nx] + (h[q + nx + 1] - h[q + nx]) * t, y = y0 + (y1 - y0) * w, v = v0 + f * m, sy = oy + v * kv - (y - h0) * kt; if (sy >= top) continue;
      const L = lerp(lerp(light[q], light[q + 1], t), lerp(light[q + nx], light[q + nx + 1], t), w) * (land.snow ? 1 - 0.2 * land.snow : 1), e = (y - lo) / span, at = (a) => lerp(lerp(a[q], a[q + 1], t), lerp(a[q + nx], a[q + nx + 1], t), w), F = at(trees), A = at(wet);
      let col = e < 0.5 ? mix(LOW, MID, e * 2) : mix(MID, TOP, e * 2 - 1); if (F > 0) col = mix(col, TREE, F * 0.72); if (A > 0) col = mix(col, POOL, A);
      const line = Math.abs(y - Math.round(y / step) * step), slope = Math.hypot((y1 - y0) / m, (h[q + 1] - h[q]) / m), on = Math.max(0, 1 - line * k / Math.max(0.12, slope) / 1.1), strong = Math.round(y / step) % 5 === 0;
      let b = 0.36 + L * 1.12; b *= 1 + on * (strong ? 0.42 : 0.2); const haze = Math.min(1, Math.max(0, (oy * 0.42 - (oy + v * kv)) / (H * 0.8))), a = 1 - haze * 0.85;
      const s0 = Math.max(0, Math.ceil(sy)); for (let Y = s0; Y < top; Y++) { const o = (Y * W + x) * 4, G = mix(SKY, GLOW, Math.min(1, Y / H * 1.6)); px[o] = lerp(G[0], col[0] * b, a); px[o + 1] = lerp(G[1], col[1] * b, a); px[o + 2] = lerp(G[2], col[2] * b, a); deep[Y * W + x] = v * k; }
      top = s0;
    }
  }
  g.putImageData(im, 0, 0); return deep;
}

// a line on the card, `side` px beside where it was ridden: [[x, y, hidden], ..]
export function laid(pts, view, deep, W, H, side) {
  const P = pts.map((p) => [...view.at(p.x, p.z, p.y), view.deep(p.x, p.z)]);
  return P.map(([x, y, d], i) => {
    const a = P[Math.max(0, i - 2)], b = P[Math.min(P.length - 1, i + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, X = Math.round(x), Y = Math.round(y), at = X >= 0 && Y >= 0 && X < W && Y < H ? deep[Y * W + X] : -1e9;
    return [x - (b[1] - a[1]) / l * side, y + (b[0] - a[0]) / l * side, at > d + 14];
  });
}
// dots at [x, y, ..] (or null), none nearer than d to another: who comes later in the list moves along beside those already there
export function beside(dots, d) {
  const out = []; for (const q of dots) {
    if (!q) { out.push(null); continue; } let best = null;
    for (let k = 0; !best; k++) for (const x of k ? [q[0] + k * d / 4, q[0] - k * d / 4] : [q[0]]) if (!best && out.every((o) => !o || Math.hypot(o[0] - x, o[1] - q[1]) >= d - 1e-6)) best = [x, q[1]];
    out.push(best);
  }
  return out;
}
function trace(g, P, from, to) {
  g.beginPath(); g.moveTo(P[from][0], P[from][1]); for (let i = from + 1; i < to; i++) g.quadraticCurveTo(P[i][0], P[i][1], (P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2); g.lineTo(P[to][0], P[to][1]); g.stroke();
}
function fit(g, text, w) { if (g.measureText(text).width <= w) return text; while (text.length > 1 && g.measureText(`${text}…`).width > w) text = text.slice(0, -1); return `${text.trimEnd()}…`; }

// d: { rows (src/crewday.js), place, date, f: units, colour(jersey), local(lat, lon) -> { x, z }, height(x, z) or NaN, land: as above, trails: [pts], lifts: [pts], reach: m } -> a canvas
export function drawCard(d) {
  const { W, H, PAD } = CARD, n = d.rows.length, rowH = CARD.ROW[Math.min(8, n)], foot = 62, LH = H - foot - rowH * n - 18, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  const F = (w, px, cond = true) => `${w} ${px}px ${cond ? '"Barlow Condensed","Arial Narrow",' : ''}Inter,sans-serif`;
  g.fillStyle = '#0d1714'; g.fillRect(0, 0, W, H); let level = null;
  const y = (x, z) => { const v = d.height(x, z); if (Number.isFinite(v)) return (level = v); return level ?? 0; }, near = (p) => Math.hypot(p.x, p.z) < d.reach;
  const tones = lineTones(d.rows.map((r) => d.colour(r.jersey))), lines = d.rows.map((r) => r.line.pieces().map((c) => ({ lift: c.lift, pts: c.pts.map(([a, b]) => d.local(a, b)).filter(near).map((p) => ({ ...p, y: y(p.x, p.z) })) })).filter((c) => c.pts.length));   // (one point is no line yet, but it is where somebody was)
  const all = lines.flat(), ridden = all.filter((c) => !c.lift && c.pts.length > 1), view = viewOf((ridden.length ? ridden : all).map((c) => c.pts), { x0: PAD + 30, x1: W - PAD - 30, y0: 250, y1: LH - 60 });
  if (view) {
    const deep = paintLand(g, W, LH, view, d.height, d.land); g.save(); g.beginPath(); g.rect(0, 0, W, LH); g.clip(); g.lineCap = g.lineJoin = 'round';
    const thin = (pts, side = 0) => laid(pts.map((p) => ({ x: p.x, z: p.z, y: y(p.x, p.z) })), view, deep, W, LH, side), seen = (P, draw) => { for (let i = 0; i + 1 < P.length;) { const hid = P[i][2] && P[i + 1][2]; let j = i + 1; while (j + 1 < P.length && (P[j][2] && P[j + 1][2]) === hid) j++; draw(P, i, j, hid); i = j; } };
    const some = (pts) => pts.some((p) => { const [a, b] = view.at(p.x, p.z, view.h0); return a > -60 && a < W + 60 && b > -400 && b < LH + 400; });
    g.strokeStyle = 'rgba(232,214,180,.34)'; g.lineWidth = 2.4; for (const t of d.trails || []) if (some(t)) seen(thin(t), (P, i, j, hid) => { if (!hid) trace(g, P, i, j); });
    g.strokeStyle = 'rgba(210,220,226,.5)'; g.fillStyle = 'rgba(210,220,226,.7)'; g.lineWidth = 2; for (const t of d.lifts || []) if (some(t)) { const P = thin(t); seen(P, (Q, i, j, hid) => { if (!hid) { g.setLineDash([2, 9]); trace(g, Q, i, j); g.setLineDash([]); } }); for (const q of [P[0], P[P.length - 1]]) if (!q[2]) g.fillRect(q[0] - 4, q[1] - 4, 8, 8); }
    // the riders' lines: a dark edge under all of them first, and side by side
    const thick = Math.min(1, Math.max(0.62, 5 / lines.length)), P = lines.map((L, r) => L.map((c) => ({ lift: c.lift, P: laid(c.pts, view, deep, W, LH, (r - (lines.length - 1) / 2) * CARD.SIDE * thick) })));
    for (const pass of [0, 1]) P.forEach((L, r) => L.forEach((c) => seen(c.P, (Q, i, j, hid) => { g.globalAlpha = (hid ? 0.22 : 1) * (c.lift ? 0.5 : 1); g.setLineDash(c.lift ? [3, 13] : []); g.strokeStyle = pass ? tones[r] : 'rgba(6,12,10,.7)'; g.lineWidth = CARD.LINE * thick + (pass ? 0 : 4) - (c.lift ? 2.5 : 0); trace(g, Q, i, j); })));
    g.globalAlpha = 1; g.setLineDash([]);
    // where they were last: a dot for everybody, beside each other where they stopped at the same place
    const last = P.map((L) => { const c = L.filter((q) => !q.lift).pop() || L[L.length - 1]; return c ? c.P[c.P.length - 1] : null; });
    beside(last, CARD.DOT * 2 + 3).forEach((q, r) => { if (!q) return; g.fillStyle = tones[r]; g.strokeStyle = '#0c1411'; g.lineWidth = 4; g.beginPath(); g.arc(q[0], q[1], CARD.DOT, 0, 7); g.fill(); g.stroke(); });
    // which way north is
    const nx = W - PAD - 22, ny = 84; g.save(); g.translate(nx, ny); g.rotate(view.a); g.fillStyle = 'rgba(242,239,232,.85)'; g.beginPath(); g.moveTo(0, -24); g.lineTo(9, 6); g.lineTo(0, 0); g.lineTo(-9, 6); g.closePath(); g.fill(); g.restore(); g.font = F(700, 24); g.textAlign = 'center'; g.fillStyle = 'rgba(242,239,232,.7)'; g.fillText('N', nx, ny + 38); g.textAlign = 'left';
    g.restore();
  }
  const shade = g.createLinearGradient(0, 0, 0, 260); shade.addColorStop(0, 'rgba(9,16,14,.88)'); shade.addColorStop(0.6, 'rgba(9,16,14,.5)'); shade.addColorStop(1, 'rgba(9,16,14,0)'); g.fillStyle = shade; g.fillRect(0, 0, W, 260);
  const end = g.createLinearGradient(0, LH - 90, 0, LH + 1); end.addColorStop(0, 'rgba(13,23,20,0)'); end.addColorStop(1, 'rgba(13,23,20,1)'); g.fillStyle = end; g.fillRect(0, LH - 90, W, 91);
  g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = '#ff7a2f'; g.font = F(800, 30); if ('letterSpacing' in g) g.letterSpacing = '5px'; g.fillText('DIRTLINE', PAD, 76); const mark = g.measureText('DIRTLINE').width; if ('letterSpacing' in g) g.letterSpacing = '0px';
  g.fillStyle = 'rgba(242,239,232,.78)'; g.font = F(600, 30); g.fillText(d.date, PAD + mark + 16, 76);
  let size = 96; do g.font = F(800, size); while (g.measureText(d.place).width > W - 2 * PAD && (size -= 4) > 52); g.fillStyle = '#f2efe8'; g.fillText(fit(g, d.place, W - 2 * PAD), PAD, 76 + 24 + size * 0.76); g.font = F(600, 34); g.fillStyle = 'rgba(242,239,232,.86)'; g.fillText(fit(g, dayLine(d.rows, d.f), W - 2 * PAD), PAD, 76 + 24 + size * 0.76 + 46);
  // who won what
  const big = Math.min(56, rowH * 0.42), small = Math.min(34, rowH * 0.27), right = 190;
  d.rows.forEach((r, i) => {
    const top = LH + 8 + i * rowH, mid = top + rowH / 2; if (i) { g.fillStyle = 'rgba(242,239,232,.1)'; g.fillRect(PAD, top, W - 2 * PAD, 2); }
    g.fillStyle = tones[i]; g.beginPath(); g.roundRect(PAD, top + rowH * 0.18, 12, rowH * 0.64, 6); g.fill();
    const x = PAD + 34, w = W - PAD - right - x - 20, base = mid - rowH * 0.045; g.font = F(800, big); g.fillStyle = '#f2efe8'; g.fillText(fit(g, r.name, w), x, base);
    const { got, extra } = r.won, say = (a) => { const v = sumWords(a.k, a.v, d.f); return v ? `${a.name} ${v}` : a.name; }; let at = x; const line = base + small * 1.32, put = (t, c, wt) => { g.font = F(wt, small); g.fillStyle = c; t = fit(g, t, x + w - at); g.fillText(t, at, line); at += g.measureText(t).width; };
    if (got.length) { put(say(got[0]), '#ffb347', 700); for (const a of got.slice(1)) { const t = ` · ${say(a)}`; g.font = F(600, small); if (at + g.measureText(t).width > x + w) break; put(t, 'rgba(242,239,232,.72)', 600); } }
    else put(extra ? say(extra) : 'Rode along', extra ? 'rgba(255,205,150,.95)' : 'rgba(242,239,232,.6)', 600);
    if (r.sums) { g.textAlign = 'right'; g.font = F(700, big * 0.8); g.fillStyle = '#f2efe8'; g.fillText(d.f.len(r.sums.dist), W - PAD, base); g.font = F(600, small); g.fillStyle = 'rgba(242,239,232,.66)'; g.fillText(`${d.f.alt(r.sums.down)} down`, W - PAD, line); g.textAlign = 'left'; }
  });
  g.font = F(500, 20, false); g.fillStyle = 'rgba(242,239,232,.45)'; g.fillText(d.foot || '', PAD, H - 26); g.textAlign = 'right'; g.fillText('Trails © OpenStreetMap', W - PAD, H - 26); g.textAlign = 'left';
  return cv;
}
// what it says, for someone who cannot see it
export const cardAlt = (d) => `${d.place}, ${d.date}. ${dayLine(d.rows, d.f)}. ${d.rows.map((r) => `${r.name}: ${[...r.won.got, ...(r.won.extra ? [r.won.extra] : [])].map((a) => `${a.name} ${sumWords(a.k, a.v, d.f)}`.trim()).join(', ') || 'rode along'}`).join('. ')}`;
