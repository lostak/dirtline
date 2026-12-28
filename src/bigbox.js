// The wide low buildings of a town: supermarkets, schools, sports halls, workshops. The map gives no more than their outline, but no house and no
// hotel is that deep: rooms need a window, so its wings are seldom over 20 m. They were drawn as homes of two storeys a hundred metres long. A store has
// panels between a low wall and a band under its roof, glass and a tall portal where you go in, and loading doors round the back; a school or
// a hall has rows of windows with closed stretches between them. Laid out from the house alone, the same for everybody. Pure (tests/bigbox.accuracy.test.js).
import { COAT, BAY } from './facade-paint.js';
import { WARE } from './ware-paint.js';
import { lot } from './house-style.js';

export const BIGBOX = {
  DEEP: 21, LEAST: 700, LOW: 9, MOST_CORNERS: 120,     // m: twice its area over its outline; m2; m: lower than this
  STORE: 0.6,                                          // the share that are stores, the rest schools and halls
  PLINTH: 0.95, BAND: [0.9, 1.3],                      // m: the low wall it stands on, the band under its roof
  PORTAL: { WIDE: [3, 5], OUT: 1.7, OVER: 1.3, POST: 0.7, HEAD: 0.35, HIGH: 2.3 },   // bays of glass; m: how far it comes out, how far over the roof's edge it goes, how thick its posts are; how high over the doors its lintel begins at least, and how high that is at most
  PIER: [0.55, 0.14, 6.5],                             // m: how wide the piers of a closed wall are, how far they stand out, one so often
  DOCKS: [2, 4], RUN: [4, 7], SHUT: [1, 2],            // loading doors on a store's back; a school's windows in a row, and the closed bays between
};
const PANELS = ['#d5d1c6', '#c6c5be', '#b3b2ab', '#cbbfa8', '#a6a49b', '#bcae94', '#8f959a'], PLINTH = [[COAT.STONE, ['#857d70', '#8c8579']], [COAT.BRICK, ['#7d4a3a', '#8a5a46', '#6f5548']], [COAT.PLASTER, ['#8b8984', '#77756f']]], BRICKS = ['#8a4f3d', '#7d4a3a', '#96604a', '#a07a5c'];
const BANDS = ['#9a3329', '#2f5a86', '#3f6b4a', '#a07a40', '#4b5358', '#6a4a38', '#5a6d78'];
const pick = (list, t) => list[Math.min(list.length - 1, Math.floor(t * list.length))];

export function isBigBox(S, r, area, h, { church, deck } = {}) {
  if (!S.hall || S.hut || church || deck || area < BIGBOX.LEAST || h >= BIGBOX.LOW + 0.5 || r.length > BIGBOX.MOST_CORNERS) return false;
  let round = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; round += Math.hypot(q[0] - p[0], q[1] - p[1]); } return 2 * area / round > BIGBOX.DEEP;
}
// its style, made over: { store, ware: what is in its windows, panel, other (a second panel), plinth, band: each { colour, coat }, high: the band's height }
export function restyleBox(S, id) {
  const store = lot(id, 220) < BIGBOX.STORE, base = pick(PLINTH, lot(id, 221)), brick = !store && lot(id, 222) < 0.6, panel = brick ? { colour: pick(BRICKS, lot(id, 223)), coat: COAT.BRICK } : { colour: pick(PANELS, lot(id, 223)), coat: store && lot(id, 224) < 0.55 ? COAT.SEAM : COAT.PLASTER };
  const other = { colour: pick(PANELS, (lot(id, 223) + 0.37) % 1), coat: brick ? COAT.PLASTER : panel.coat }, band = { colour: pick(BANDS, lot(id, 225)), coat: COAT.PLASTER };
  Object.assign(S, { coat: panel.coat, colour: panel.colour, base: null, quoins: null, band: 0, flowers: false, balcony: false, garage: false, wood: false, solar: false, flat: true, frame: store ? 0.3 : S.frame, accent: band.colour, upper: BAY.PICTURE, other: BAY.PICTURE, ground: BAY.PICTURE, door: BAY.ENTRY });
  return { store, ware: pick([WARE.GROCER, WARE.GROCER, WARE.BOTTLES, WARE.WEAR, WARE.GIFTS], lot(id, 228)), panel, other, plinth: { colour: pick(base[1], lot(id, 226)), coat: base[0] }, band, high: BIGBOX.BAND[0] + (BIGBOX.BAND[1] - BIGBOX.BAND[0]) * lot(id, 227) };
}
// wall i of it, n bays: [first bay, the one after the last, what: 'shut', 'glass', 'dock' or 'rows', is it of the other panel?] ... door: the bay of its door, or 255; back: is it the wall for loading
export function staysOf(box, id, i, n, door, back) {
  if (n < 1) return []; const at = (k) => lot(id * 7 + i, 230 + k), out = [], put = (a, b, what) => { if (b > a) out.push([a, b, what, false]); };
  if (box.store) {
    if (door < 255) { const [lo, hi] = BIGBOX.PORTAL.WIDE, w = Math.min(n, lo + Math.floor(at(0) * (hi - lo + 1))), a = Math.max(0, Math.min(n - w, door - (w >> 1))); put(0, a, 'shut'); put(a, a + w, 'glass'); put(a + w, n, 'shut'); }
    else if (back && n > 7) { const w = BIGBOX.DOCKS[0] + Math.floor(at(1) * (BIGBOX.DOCKS[1] - BIGBOX.DOCKS[0] + 1)), a = 1 + Math.floor(at(2) * (n - w - 2)); put(0, a, 'shut'); put(a, a + w, 'dock'); put(a + w, n, 'shut'); }
    else put(0, n, 'shut');
  } else {
    let c = n > 5 ? Math.floor(at(3) * 2) : 0, k = 4; put(0, c, 'shut'); while (c < n) { const [lo, hi] = BIGBOX.RUN, [s0, s1] = BIGBOX.SHUT, run = Math.min(n - c, lo + Math.floor(at(k++) * (hi - lo + 1))); put(c, c + run, 'rows'); c += run; const shut = Math.min(n - c, s0 + Math.floor(at(k++) * (s1 - s0 + 1))); put(c, c + shut, 'shut'); c += shut; }
    // (its door is among windows: not in a closed stretch)
    if (door < 255) for (const q of out) if (door >= q[0] && door < q[1]) q[2] = 'rows';
  }
  // long closed walls change their panel now and then
  const cut = []; for (const q of out) { if (q[2] !== 'shut' || q[1] - q[0] < 9) { cut.push(q); continue; } for (let c = q[0]; c < q[1];) { let e = Math.min(q[1], c + 5 + Math.floor(at(20 + c) * 4)); if (q[1] - e < 3) e = q[1]; cut.push([c, e, 'shut', cut.length % 2 === 1]); c = e; } } return cut;
}
// the portal round a store's doors: its three blocks { s0, s1: m from the wall's middle, o0, o1: out of it, y0, y1: over the floor }; w: the wall's bays, foot: how far down its posts go
export function portalOf(box, stays, w, floor, h, foot) {
  const g = box.store && stays.find((q) => q[2] === 'glass'); if (!g) return []; const { OUT, OVER, POST, HEAD, HIGH } = BIGBOX.PORTAL, s0 = (g[0] - w.n / 2) / w.k - POST / 2, s1 = (g[1] - w.n / 2) / w.k + POST / 2, y = Math.max(Math.min(floor + HEAD, h - 0.6), h + OVER - HIGH);
  return [{ s0: s0 - POST / 2, s1: s0 + POST / 2, o0: 0, o1: OUT, y0: foot, y1: y, post: true }, { s0: s1 - POST / 2, s1: s1 + POST / 2, o0: 0, o1: OUT, y0: foot, y1: y, post: true }, { s0: s0 - POST / 2, s1: s1 + POST / 2, o0: -0.6, o1: OUT, y0: y, y1: h + OVER }];
}
// the piers a long closed wall is divided by, as portalOf gives its blocks; hl: half the wall, y: they end under the band
export function piersOf(box, stays, w, hl, y, foot) {
  const [W, O, EVERY] = BIGBOX.PIER, out = [], s = (c) => (c <= 0 ? -hl : c >= w.n ? hl : (c - w.n / 2) / w.k), skin = { colour: box.other.colour, coat: box.other.coat === COAT.SEAM ? COAT.PLASTER : box.other.coat };
  for (const [a, b, what] of stays) { if (what !== 'shut') continue; const A = s(a) + W / 2, B = s(b) - W / 2, n = Math.round((B - A) / EVERY); if (n < 1) continue; for (let k = 0; k <= n; k++) { const m = A + (B - A) * k / n; out.push({ s0: m - W / 2, s1: m + W / 2, o0: 0, o1: O, y0: foot, y1: y, post: true, skin }); } } return out;
}
