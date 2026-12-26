// The small things on a house one sees from the saddle: boards down the corners of a clapboard house and a band where one kind of wall
// stands on another, boxes of flowers under the windows, windows in the roof and panels on its sunny side.
// Laid out from the built house alone; added to its mesh by src/house-dress.js. Pure (tests/housetrim.accuracy.test.js).
import { isSunk, aroundDoor } from './uphill.js';
import { COAT, BAY } from './facade-paint.js';
import { lot } from './house-style.js';
import { PLAN, bayOf } from './facade-plan.js';

export const TRIM = {
  LOG: { H: COAT.M / 8, OUT: 0.26, R: 0.125, PROUD: 0.03 },   // m: a log house's corners: a log's height (as src/facade-paint.js paints them), how far its end stands past the corner, half its thickness, how far it bulges out of the wall
  CORNER: [0.13, 0.025], BAND: [0.17, 0.04],      // m: a corner's boards, how wide and how far out; the band's height and how far out
  QUOIN: { H: 0.35, GAP: 0.014, LONG: 0.52, SHORT: 0.29, SHOP: 0.36, OUT: 0.018 },   // m: the dressed stones up a masonry house's corners, long and short by turns (long ones beside a shop's front); how far they stand out
  BOX: { DEEP: 0.2, HIGH: 0.17, OFF: 0.02, CLEAR: 0.5, PIECE: 0.42 },   // m: a flower box under a sill; how far its sill is above the ground outside at least; one bunch
  PANEL: { W: 1.02, H: 1.68, GAP: 0.03, UP: 0.09, ROWS: 2, MOST: 7 }, ROOFLIGHT: { W: 0.86, H: 1.2, UP: 0.07, EVERY: 4.2 },
  FLOWERS: ['#f8443c', '#f8443c', '#ff86a4', '#d9d5c8', '#c490e0', '#ffa050'], GREEN: '#5a7d3c',
  GABLE: { FROM: 0.5, BEAM: [0.2, 0.05], PURLIN: [0.08, 0.2], TIMBER: 0.065, TRUSS: 0.55, SPAN: 0.38 },   // m: eaves this wide show what carries them: purlins (half as wide, as high), and some a truss under the ridge (the share of them, half as thick, how far down the roof); the beam where the gable is of something else than the wall
  TUFT: { PER: 1.3, R: [0.03, 0.05], OUT: 0.025, FROM: 0.3 },   // of a bunch: how many heads of blossom stand out of it, m: how big, how far; how high up it they begin
};
// under which windows a box can hang: [half its width, where its top is, m over the storey's floor]
const SILL = { [BAY.SHUTTERS]: [0.52, 0.86], [BAY.CASEMENT]: [0.8, 0.75], [BAY.PAIR]: [0.98, 0.67], [BAY.SASH]: [0.6, 0.59], [BAY.PICTURE]: [1.12, 0.66], [BAY.SMALL]: [0.38, 1.19] };
// a beam from A to B [x, y, z], hw to each side of the way `side` points and high (straight up from A and B where it runs level); top: does its upper side show, ends: and which of its ends
export function beam(A, B, side, hw, high, o, facing, top = true, ends = [A, B]) {
  const d = [0, 1, 2].map((i) => B[i] - A[i]), L = Math.hypot(...d) || 1, w = side.map((v) => v * hw), q = [side[1] * d[2] - side[2] * d[1], side[2] * d[0] - side[0] * d[2], side[0] * d[1] - side[1] * d[0]].map((v) => v / L), up = q[1] < -1e-6 ? q.map((v) => -v) : q, h = up.map((v) => v * high), at = (P, i, j) => P.map((v, k) => v + w[k] * i + h[k] * j);
  for (const i of [1, -1]) facing(side.map((v) => v * i), at(A, i, 0), at(B, i, 0), at(B, i, 1), at(A, i, 1), o, L, high);
  if (top) facing(up, at(A, -1, 1), at(B, -1, 1), at(B, 1, 1), at(A, 1, 1), o, L, hw * 2); facing(up.map((v) => -v), at(A, -1, 0), at(B, -1, 0), at(B, 1, 0), at(A, 1, 0), o, L, hw * 2);
  for (const P of ends) facing(d.map((v) => v * (P === A ? -1 : 1)), at(P, -1, 0), at(P, 1, 0), at(P, 1, 1), at(P, -1, 1), o, hw * 2, high);
}
// what stands out of a gable: a beam across it where boards take over from the wall, the purlins that carry a wide roof, a truss under its ridge
export function gables(b, { facing }, thick) {
  const S = b.style, { FROM, BEAM, PURLIN, TIMBER: t, TRUSS, SPAN } = TRIM.GABLE; if (b.roof !== 'gable' || S.hut || b.church) return; const p = S.pitch, wide = S.eave > FROM && !S.hall, truss = wide && lot(b.id, 134) < TRUSS, o = { colour: S.peak && S.peak[0] === COAT.BOARDS ? S.peak[1] : S.frame < 0.5 || S.eave > 0.9 ? '#5a4231' : '#d8d4c8', coat: COAT.PLASTER };
  for (const g of b.wings) {
    const { c, u, v, hl, hw } = g, HL = hl + S.eave * 0.8, at = (a, w, y) => [c[0] + u[0] * a + v[0] * w, y, c[1] + u[1] * a + v[1] * w], U = [u[0], 0, u[1]], V = [v[0], 0, v[1]], under = (w) => g.ridge - thick - Math.abs(w) * p, out = (e, w) => b.wings.every((q) => q === g || Math.abs((c[0] + u[0] * e * HL + v[0] * w - q.c[0]) * q.u[0] + (c[1] + u[1] * e * HL + v[1] * w - q.c[1]) * q.u[1]) > q.hl + 0.1 || Math.abs((c[0] + u[0] * e * HL + v[0] * w - q.c[0]) * q.v[0] + (c[1] + u[1] * e * HL + v[1] * w - q.c[1]) * q.v[1]) > q.hw + 0.1);
    for (const e of [1, -1]) {
      if (!out(e, 0)) continue;   // (it ends in another wing's roof)
      const W = hw - (thick - 0.02) / p; if (S.peak && W > 0.5) beam(at(e * hl, -W, b.top - BEAM[0] - 0.02), at(e * hl, W, b.top - BEAM[0] - 0.02), U, BEAM[1], BEAM[0], o, facing, true, []);
      if (!wide || hw < 2.2) continue; const top = (w) => under(w) - PURLIN[0] * (w ? p : 0) - PURLIN[1];
      for (const w of [0, hw * 0.5, -hw * 0.5, hw - 0.12, 0.12 - hw]) { const A = at(e * (hl - 0.1), w, top(w)), B = at(e * (HL - (truss && !w ? 0.24 : 0.08)), w, top(w)); beam(A, B, V, PURLIN[0], PURLIN[1], o, facing, false, truss && !w ? [] : [B]); }
      if (!truss) continue; const a = e * (HL - 0.05 - t), s = hw * SPAN, y = under(s) - t * 2 * p - t * 2;
      beam(at(a, -s, y), at(a, s, y), U, t, t * 2, o, facing, true, []);                              // the tie from rafter to rafter
      const B0 = at(a, 0, y - 0.22); beam(B0, at(a, 0, under(t) - 0.02), U, t, t * 2, o, facing, false, [B0]);                    // the post down from the ridge, through it
      for (const k of [1, -1]) beam(at(a, k * t, y + t), at(a, k * s * 0.5, under(s * 0.5) - t * 1.7), U, t * 0.8, t * 1.6, o, facing, true, []);   // and two struts
    }
  }
}
// two numbers of its own for every window of every house, 0..1: when its light is on, and what hangs in it (as the shader in src/buildings.js has them)
export function windowNumber(seed, i, j) { const m = (v) => ((v % 251) + 251) % 251, a = m(seed + i * 37 + j * 101), b = m(a * a + i * 11 + j * 5 + 527); return [(b + 0.5) / 251, (m(b * b + a * 29) + 0.5) / 251]; }
export const oddOne = (seed, i, j) => windowNumber(seed, i, j)[1];
export const LIT = 0.55;   // the share of windows with a light on at dusk: those whose first number is less
// every window a box can hang under: { x, z, y: the box's top, ux, uz: along the wall, nx, nz: out of it, half }
export function sillsOf(b) {
  const S = b.style, r = b.ring, out = []; if (!r || !S || S.hut || b.church) return out; const n = r.length, G = b.low, taken = new Set((b.trades || []).map((t) => t.i));
  for (let i = 0; i < n; i++) {
    const [A, B] = [r[i], r[(i + 1) % n]], w = b.bays(i); if (!w.n) continue; const L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], front = i === b.face, door = front ? Math.floor((S.seed / 251) * w.n) : -1;
    for (let j = 0; j < S.storeys; j++) {
      if ((b.shopRows && j < b.shopRows[i]) || j === 0 && (taken.has(i) || (front && S.garage)) || (front && b.deck0 && j >= b.deck0 - 1)) continue;   // (a balcony hangs there, or right over it)
      for (let c = 0; c < w.n; c++) {
        if (j === 0 && c === door || isSunk(b, i, c, j)) continue; const what = bayOf(b.plans ? b.plans[i] : PLAN.NONE, S.seed, front ? door : 255, c, j, S.ground < BAY.GARAGE); if (what > PLAN.OTHER) continue; const kind = j === 0 ? S.ground : what === PLAN.OTHER ? S.other : S.upper, sill = SILL[kind]; if (!sill) continue;
        const s = L / 2 + (c + 0.5 - w.n / 2) / w.k, y = b.base + j * S.floor + sill[1] * S.floor / BAY.H, half = sill[0] / (w.k * BAY.W), ground = G ? G[i] + (G[(i + 1) % n] - G[i]) * s / L : b.base;
        if (y - ground < TRIM.BOX.CLEAR || y + 1 > b.top) continue; out.push({ x: A[0] + u[0] * s, z: A[1] + u[1] * s, y, ux: u[0], uz: u[1], nx: -u[1], nz: u[0], half, i, j, c });
      }
    }
  }
  return out;
}
// a trough of flowers: P(s, o): a point s along it, o out; from s0 to s1, its top at y. Bunches of leaves with their blossoms, none as high as the next
export function flowers(P, s0, s1, y, id, wood, { facing, quad }) {
  const { DEEP, HIGH, OFF, PIECE } = TRIM.BOX, F = { colour: TRIM.GREEN, coat: COAT.FLOWERS, accent: TRIM.FLOWERS[Math.floor(lot(id, 91) * TRIM.FLOWERS.length)] }, at = (s, o, h) => { const [x, z] = P(s, o); return [x, h, z]; }, far = OFF + DEEP, W = s1 - s0;
  const [x0, z0] = P(0, 0), [x1, z1] = P(0, 1), n = [x1 - x0, z1 - z0], [x2, z2] = P(1, 0), u = [x2 - x0, z2 - z0], out = [n[0], 0.35, n[1]];
  facing([n[0], 0, n[1]], at(s0, far, y - HIGH), at(s1, far, y - HIGH), at(s1, far, y), at(s0, far, y), wood, W, HIGH); facing([0, -1, 0], at(s0, 0, y - HIGH), at(s1, 0, y - HIGH), at(s1, far, y - HIGH), at(s0, far, y - HIGH), wood, W, DEEP);
  for (const [s, e] of [[s0, -1], [s1, 1]]) facing([u[0] * e, 0, u[1] * e], at(s, 0, y - HIGH), at(s, far, y - HIGH), at(s, far, y + 0.1), at(s, 0, y + 0.1), wood, DEEP, HIGH + 0.1);
  const m = Math.max(2, Math.round(W / (W > 3 ? PIECE * 0.9 : PIECE * 0.75))), up = (i) => 0.12 + 0.19 * lot(id + i * 7919, 92), low = (i) => 0.04 + 0.2 * lot(id + i * 7919, 93), o = (i) => far + 0.03 + 0.07 * lot(id + i * 7919, 94), s = (i) => s0 - 0.03 + (W + 0.06) * i / m;
  let q = 0; for (let i = 0; i < m; i++, q += W / m) {
    // up from the wall to the bunch's back, over its top, and hanging down in front
    const a = [at(s(i), o(i), y - low(i)), at(s(i + 1), o(i + 1), y - low(i + 1))], t = [at(s(i), far, y + up(i)), at(s(i + 1), far, y + up(i + 1))], k = [at(s(i), 0, y + up(i) * 0.6), at(s(i + 1), 0, y + up(i + 1) * 0.6)];
    facing(out, a[0], a[1], t[1], t[0], F, W / m, 0.4, q); facing([n[0] * 0.2, 1, n[1] * 0.2], t[0], t[1], k[1], k[0], F, W / m, 0.2, q);
  }
  // heads of blossom that stand out of it, most of them along the top: without them it was a sausage with a pattern on it. Two squares each, an
  // eighth of a turn apart: round enough
  const T = TRIM.TUFT, bud = { colour: F.accent, coat: COAT.PLASTER }, all = Math.round(m * T.PER);
  for (let i = 0; i < all; i++) {
    const h = (k) => lot(id + i * 6007 + 31, k), c = Math.min(m - 1e-3, h(41) * m), j = Math.floor(c), f = c - j, L = (g) => g(j) + (g(j + 1) - g(j)) * f, t = T.FROM + (1.04 - T.FROM) * Math.sqrt(h(42)), r = T.R[0] + (T.R[1] - T.R[0]) * h(43);
    const y0 = y - L(low) + (L(low) + L(up)) * t, o0 = L(o) + (far - L(o)) * t + T.OUT, s1 = s0 - 0.03 + (W + 0.06) * c / m;
    for (const q of [0, 1]) { const turn = h(44) * 1.57 + q * 0.785, C = Math.cos(turn) * r, N = Math.sin(turn) * r; facing(out, ...[[C, N], [-N, C], [-C, -N], [N, -C]].map(([a, b]) => at(s1 + a, o0 - b * 0.45 + q * 0.004, y0 + b * 0.9)), bud, r, r); }
  }
  for (const [e, i] of [[-1, 0], [1, m]]) facing([u[0] * e, 0.1, u[1] * e], at(s(i), 0, y), at(s(i), o(i), y - low(i)), at(s(i), far, y + up(i)), at(s(i), 0, y + up(i) * 0.6), F, 0.2, 0.3);
}

// the panels and windows on the roof's slopes: [{ kind: 'panel' | 'light', wing, sd: which slope, a, w: its middle, m along and out from the ridge, W, H (up the slope) }]
export function onSlopes(b) {
  const S = b.style, out = [], g = b.wings && b.wings[0]; if (!g || S.hut || b.church || g.hw < 2.6 || dormered(b)) return out; const p = S.pitch, k = Math.hypot(1, p), gable = b.roof === 'gable', up = g.hw * k, { PANEL: Q, ROOFLIGHT: L } = TRIM;
  // the longest piece of the ridge clear of the chimney
  const room = gable ? g.hl - 0.6 : g.hl - g.hw * 0.75; let lo = -room, hi = room; if (S.chimney) { const a = (lot(b.id, 21) - 0.5) * 1.1 * Math.max(0, gable ? g.hl : g.hl - g.hw); if (a > 0) hi = Math.min(hi, a - 0.8); else lo = Math.max(lo, a + 0.8); }
  if (hi - lo < 1.2) return out; const cross = (sd, a, w) => b.wings.some((q, j) => { if (!j) return false; const x = g.c[0] + g.u[0] * a + g.v[0] * sd * w - q.c[0], z = g.c[1] + g.u[1] * a + g.v[1] * sd * w - q.c[1]; return Math.abs(x * q.u[0] + z * q.u[1]) < q.hl + 1.5 && Math.abs(x * q.v[0] + z * q.v[1]) < q.hw + 1.5; });
  // the sunny side: south (z grows southwards), or north under the southern sky
  const sun = (S.southern ? -1 : 1) * g.v[1], bright = Math.abs(sun) > 0.35 ? Math.sign(sun) : 0;
  if (S.solar && bright) {
    const rows = Math.min(Q.ROWS, Math.floor((up - 0.9) / (Q.H + Q.GAP))), n = Math.min(Q.MOST, Math.floor((hi - lo) / (Q.W + Q.GAP))); if (rows > 0 && n > 1) {
      const a0 = lo + (hi - lo - n * (Q.W + Q.GAP)) * lot(b.id, 95), w0 = 0.45 / k; let clear = true; for (let i = 0; i <= n; i++) for (let r = 0; r <= rows; r++) if (cross(bright, a0 + i * Q.W, w0 + r * Q.H / k)) clear = false;
      if (clear) for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) out.push({ kind: 'panel', sd: bright, a: a0 + (i + 0.5) * (Q.W + Q.GAP), w: w0 + (r + 0.5) * (Q.H + Q.GAP) / k, W: Q.W, H: Q.H });
    }
  }
  if (S.rooflight && g.hw * p > 2.1) for (const sd of [1, -1]) { if (out.some((q) => q.sd === sd)) continue; const n = Math.max(1, Math.min(4, Math.floor((hi - lo) / L.EVERY))); for (let i = 0; i < n; i++) { const a = lo + (hi - lo) * (i + 0.5) / n, w = g.hw * 0.52; if (!cross(sd, a, w)) out.push({ kind: 'light', sd, a, w, W: L.W, H: L.H }); } }
  return out;
}
// has it dormers in its roof? (src/house-dress.js builds them)
export function dormered(b) { const S = b.style, g = b.wings && b.wings[0]; if (!g) return false; const gable = b.roof === 'gable'; return !S.hut && S.pitch > 0.4 && g.hw * S.pitch > 2.3 && (gable ? g.hl - 1 : g.hl - g.hw * 0.8) > 1.6 && lot(b.id, 24) < (S.hall ? 0.75 : 0.34); }

// the corner of a log house: the logs of its two walls lie across one another by turns, and each one's end stands past the corner
// c: the corner, P, Q: the ways of the wall before it and the one after it, going round
export function logEnds(b, c, P, Q, foot, top, flat) {
  const { H, OUT, R, PROUD } = TRIM.LOG, S = b.style, skin = { colour: S.colour, coat: COAT.LOGS }, cut = { colour: '#c4a274', coat: COAT.PLASTER };
  for (let j = Math.ceil((foot - b.base) / H - 1e-6); b.base + (j + 1) * H <= top; j++) {
    const first = !(j & 1), d = first ? P : [-Q[0], -Q[1]], o = first ? [-P[1], P[0]] : [-Q[1], Q[0]], y = b.base + (j + 0.5) * H, out = OUT * (0.8 + 0.4 * lot(b.id + j * 13, 97));   // d: the way it sticks out, o: out of its wall
    const ring = [0, 1, 2, 3, 4, 5].map((k) => { const t = (k + 0.5) * Math.PI / 3, w = PROUD - R + Math.cos(t) * R, h = Math.sin(t) * H / 2; return [w, h]; }), at = ([w, h], s) => [c[0] + d[0] * s + o[0] * w, y + h, c[1] + d[1] * s + o[1] * w];
    const turned = d[0] * o[1] - d[1] * o[0] > 0, tri = (A, B, C, F, look) => flat(turned ? [A, C, B] : [A, B, C], turned ? [F[0], F[2], F[1]] : F, look), v = (h) => (j + 0.5) * H + h * 0.8;
    for (let k = 0; k < 6; k++) { const a = ring[k], e = ring[(k + 1) % 6], A = at(a, -0.06), B = at(e, -0.06), C = at(e, out), D = at(a, out); tri(A, B, C, [[0, v(a[1])], [0, v(e[1])], [out, v(e[1])]], skin); tri(A, C, D, [[0, v(a[1])], [out, v(e[1])], [out, v(a[1])]], skin); }
    for (let k = 1; k < 5; k++) tri(at(ring[0], out), at(ring[k], out), at(ring[k + 1], out), [ring[0], ring[k], ring[k + 1]], cut);
  }
}

// the stones up a masonry corner. c: the corner, P, Q: the ways of the wall before it and the one after it, going round
const shade = (hex, k) => '#' + [1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('');
export function quoins(b, c, P, Q, foot, top, colour, { facing }) {
  const { H, GAP, SHORT, OUT: O } = TRIM.QUOIN, LONG = b.trades && b.trades.length || b.style.ground === BAY.SHOP ? TRIM.QUOIN.SHOP : TRIM.QUOIN.LONG, tones = [0.92, 1, 1.07].map((k) => ({ colour: shade(colour, k), coat: COAT.PLASTER })), p = [P[1], -P[0]].map((v) => -v), q = [Q[1], -Q[0]].map((v) => -v), way = (o) => [o[0], 0, o[1]];   // p, q: out of the two walls
  const X = [c[0] + (P[0] - Q[0]) * O, c[1] + (P[1] - Q[1]) * O], n = Math.floor((top - foot) / H);
  for (let j = 0; j < n; j++) {
    const y0 = top - (j + 1) * H + GAP, y1 = top - j * H, a = j & 1 ? SHORT : LONG, d = j & 1 ? LONG : SHORT, look = tones[Math.floor(lot(b.id + j * 131, 132) * 3)], A = [c[0] - P[0] * a, c[1] - P[1] * a], D = [c[0] + Q[0] * d, c[1] + Q[1] * d], out = (e, o) => [e[0] + o[0] * O, e[1] + o[1] * O], A1 = out(A, p), D1 = out(D, q);
    const side = (w, s, e) => facing(way(w), [s[0], y0, s[1]], [e[0], y0, e[1]], [e[0], y1, e[1]], [s[0], y1, s[1]], look, Math.hypot(e[0] - s[0], e[1] - s[1]), H, j * 0.7);
    side(p, A1, X); side(q, X, D1); side([-P[0], -P[1]], A, A1); side(Q, D, D1);
  }
}

// near: into another mesh, drawn only from close by, go what is too small to see from the next street
export function trim(b, T, near) {
  const { flat, quad, facing, wood } = near, S = b.style, r = b.ring; if (!r || S.hut) return; const n = r.length, light = S.frame > 0.5;
  const board = { colour: light ? '#dcd8cc' : '#3a2d22', coat: COAT.PLASTER };
  // a strip along wall i, its top at y, H high and O out
  const band = (i, y, H, O, B) => {
    const [A, C] = [r[i], r[(i + 1) % n]], L = Math.hypot(C[0] - A[0], C[1] - A[1]); if (L < 0.3) return; const u = [(C[0] - A[0]) / L, (C[1] - A[1]) / L], o = [-u[1], u[0]], at = (s, d, h) => [A[0] + u[0] * s + o[0] * d, h, A[1] + u[1] * s + o[1] * d];
    for (const [a, c] of aroundDoor(b, A, L, y - H, y)) {
      const p = a ? a : -O, q = c < L ? c : L + O;   // (round the house's corners, square beside a door)
      facing([o[0], 0, o[1]], at(p, O, y - H), at(q, O, y - H), at(q, O, y), at(p, O, y), B, c - a, H); facing([0, 1, 0], at(p, O, y), at(q, O, y), at(c, 0, y + 0.02), at(a, 0, y + 0.02), B, c - a, O); facing([0, -1, 0], at(p, O, y - H), at(q, O, y - H), at(c, 0, y - H), at(a, 0, y - H), B, c - a, O);
    }
  };
  const way = r.map((p, i) => { const q = r[(i + 1) % n], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[0] - p[0]) / L, (q[1] - p[1]) / L, L]; }), hewn = (c) => c === COAT.STONE || c === COAT.PLASTER || c === COAT.BRICK;
  if (S.quoins && hewn(S.base ? S.base[0] : S.coat)) for (let i = 0; i < n; i++) {
    const P = way[(i + n - 1) % n], Q = way[i], turn = P[0] * Q[1] - P[1] * Q[0]; if (turn > -0.7 || P[2] < 1.4 || Q[2] < 1.4) continue; const foot = Math.min(b.base, b.low ? b.low[i] : b.base) - 0.3, top = (S.base ? b.base + S.floor - TRIM.BAND[0] : b.ends ? b.ends[i][0] : b.rim) - 0.02; if (top - foot > 1.5) quoins(b, r[i], P, Q, foot, top, S.quoins, near);
  }
  if ((S.coat === COAT.SIDING || S.coat === COAT.LOGS) && !b.church) {
    const [W, O] = TRIM.CORNER, foot = S.base ? b.base + S.floor : b.base - 1;
    for (let i = 0; i < n; i++) {
      const h = (i + n - 1) % n, P = way[h], Q = way[i], turn = P[0] * Q[1] - P[1] * Q[0]; if (turn > -0.7 || P[2] < 0.6 || Q[2] < 0.6) continue;   // (an outer corner, near enough square)
      const top = (b.ends ? b.ends[i][0] : b.rim) - 0.01; if (top - foot < 1.5) continue; if (S.coat === COAT.LOGS) { logEnds(b, r[i], P, Q, foot, top - 0.25, flat); continue; } const c = r[i], cut = (e, s) => [c[0] + e[0] * s, c[1] + e[1] * s], X = [c[0] + (P[0] - Q[0]) * O, c[1] + (P[1] - Q[1]) * O];
      const a = cut(P, -W), d = cut(Q, W), A = [a[0] - Q[0] * O, a[1] - Q[1] * O], D = [d[0] + P[0] * O, d[1] + P[1] * O]; for (const [s, e] of [[A, X], [X, D]]) quad([s[0], foot, s[1]], [e[0], foot, e[1]], [e[0], top, e[1]], [s[0], top, s[1]], board, W, top - foot);
    }
  }
  // walls no wing's roof reaches: a flat roof's edge along their top
  if (b.wings && b.bare.some(Boolean)) for (let i = 0; i < n; i++) if (b.bare[i] || b.bare[(i + 1) % n]) band(i, Math.min(...b.ends[i]) + 0.06, 0.26, 0.1, wood);
  // a band where boards stand on stone or plaster
  if (S.base && S.storeys > 1 && !(b.trades && b.trades.length)) {
    const [H, O] = TRIM.BAND, y = b.base + S.floor, B = { colour: S.coat === COAT.SIDING ? board.colour : wood.colour, coat: COAT.PLASTER };
    for (let i = 0; i < n; i++) band(i, y, H, O, B);
  }
  if (S.flowers) for (const s of sillsOf(b)) if (lot(b.id + s.i * 97 + s.j * 13 + s.c, 96) < 0.85) flowers((p, o) => [s.x + s.ux * p + s.nx * o, s.z + s.uz * p + s.nz * o], -s.half, s.half, s.y, b.id + s.i * 31 + s.j * 7 + s.c, wood, near);
  const g = b.wings && b.wings[0]; if (!g) return; const p = S.pitch, k = Math.hypot(1, p);
  for (const q of onSlopes(b)) { const { flat, facing } = T;
    const { PANEL: Q, ROOFLIGHT: L } = TRIM, lift = q.kind === 'panel' ? Q.UP : L.UP, at = (a, h, up) => { const w = q.w + h / k, y = g.ridge - w * p; return [g.c[0] + g.u[0] * a + g.v[0] * q.sd * (w + up * p / k), y + up / k, g.c[1] + g.u[1] * a + g.v[1] * q.sd * (w + up * p / k)]; }, out = [g.v[0] * q.sd * p / k, 1 / k, g.v[1] * q.sd * p / k], x = q.W / 2, h = q.H / 2;
    const slab = (dx, dh, up, o) => facing(out, at(q.a - x + dx, h - dh, up), at(q.a + x - dx, h - dh, up), at(q.a + x - dx, dh - h, up), at(q.a - x + dx, dh - h, up), o, q.W, q.H), side = (up, o) => { for (const [A, B, d] of [[[-x, h], [x, h], [g.v[0] * q.sd, -p, g.v[1] * q.sd]], [[-x, -h], [-x, h], [-g.u[0], 0, -g.u[1]]], [[x, h], [x, -h], [g.u[0], 0, g.u[1]]]]) facing(d, at(q.a + A[0], A[1], -0.03), at(q.a + B[0], B[1], -0.03), at(q.a + B[0], B[1], up), at(q.a + A[0], A[1], up), o, 1, 0.1); };
    if (q.kind === 'panel') { const alu = { colour: '#8d9398', coat: COAT.PLASTER }; side(lift, { colour: '#3a3d40', coat: COAT.PLASTER }); slab(0, 0, lift, alu); slab(0.025, 0.025, lift + 0.006, { colour: '#10151f', coat: COAT.PLASTER }); slab(0.025, q.H / 2 - 0.006, lift + 0.011, { colour: '#4a505c', coat: COAT.PLASTER }); }
    else {
      const f = { colour: '#4d4a46', coat: COAT.PLASTER }; side(lift, f); slab(0, 0, lift, f); const e = 0.09, pt = [at(q.a - x + e, h - e, lift + 0.012), at(q.a + x - e, h - e, lift + 0.012), at(q.a + x - e, e - h, lift + 0.012), at(q.a - x + e, e - h, lift + 0.012)], F = [[-0.45, 1], [0.45, 1], [0.45, 1.95], [-0.45, 1.95]];
      // its pane is a window's, room, lamp, sky in it and all
      const o = q.sd > 0 ? [0, 1, 2, 3] : [1, 0, 3, 2]; flat([o[0], o[1], o[2], o[0], o[2], o[3]].map((i) => pt[i]), [F[0], F[1], F[2], F[0], F[2], F[3]], { colour: S.roofColour, coat: S.roof, k: 1 / 3, n: 1, floor: BAY.H, storeys: 1, ground: BAY.PICTURE });
    }
  }
}
