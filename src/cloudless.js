// Clouds in the satellite photo. In some places (Livigno, Finale) the sharp photo was taken with clouds in the sky, and
// they lay on the hills as white smears with black shadows beside them. The same server's coarse picture (zoom LOW, some 50 m a
// pixel) is put together from cloudless days: where the photo is white and that is not, the ground comes from it, in the
// photo's own tones. The clouds are looked for once for a square of 4 x 4 ground tiles, on the photo's own small copy (zoom
// MAP: the first look's picture, src/firstlook.js, so it is here already), and a cloud does not end at a tile's edge. The
// coarse picture is only sent for where that has something thick and white in it. Glaciers and pale rock stay, and snow is
// src/melt.js's. Runs in the tile worker on RGBA bytes.
export const SEEN = {
  MAP: 12, LOW: 11, N: 256,  // zooms, and the cells a side of the map: pixels of the small copy, 20 m or so
  WHITE: [112, 160],         // darkest channel (sRGB) of a cloud: none .. sure
  GREY: [30, 58],            // how far its channels lie apart: a cloud's .. not a cloud's
  OVER: [22, 58],            // how much lighter than the coarse picture says: ground .. cloud
  SURE: 0.55, THIN: 0.12,    // a cloud starts from cells this sure, and reaches out over ones no less sure than that
  CORE: 190, FAT: 2, FULL: 22,   // somewhere in it so many cells of the 5 x 5 (FAT to each side) are as white as this: rock is not, and a snowed-in ski run is not as wide
  THICK: [12, 0.05],         // of its cells, so many and such a share have that round them: a web of snowed-in runs has less, and so has snow in the gullies of a summit
  RIM: [12, 3, 500, 150],    // cut off by the map's edge (over so many cells), so many are enough if it is no bigger than this; and none if smaller than that and grey
  BARE: 91, LIKE: 0.4,       // not a cloud: where the coarse picture is this light on the average, or light and dark in the same places (correlation), it is pale rock or snow
  LEAST: 8, NEAR: 34, HUE: 10,    // cells: wisps at least so big, and no further than this from such a cloud, are clouds as well, if of the same white (red less blue): not a beach, a harbour or a town
  SHADE: [0.7, 0.5], LIFT: 2.6, FALLS: 60, DARK: 40,   // a cloud's shadow: ground this much darker than it should be; how much lighter it is made at most; cells from the cloud; at least so big
  SAME: 34,                  // a tile's photo that is this much lighter or darker than the small copy, there where the clouds are, is another day's
  KEPT: 64, HELD: 16,        // maps, and small copies
  DIM: 14, ROUGH: 0.2,       // what is added to dark colours before they are compared; the light and dark put on the plain colour
  WIDE: [6, 4], TELL: 0.6,   // the photo's colours are taken over 2^this cells at least (first widely: the shadows are not known yet); how much of the coarse picture's light and dark is kept
  HEM: 5, VEIL: 9,           // cells round a cloud where it may still veil the ground, and how much lighter that is then
};
const EPS = 1e-5;   // (running sums leave crumbs)
const s01 = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;
const pale = (r, g, b) => { const m = Math.min(r, g, b); return m <= SEEN.WHITE[0] ? 0 : s01(...SEEN.WHITE, m) * (1 - s01(...SEEN.GREY, Math.max(r, g, b) - m)); };
// is there anything thick and white in it that could be a cloud?
export function looksCloudy(photo) {
  const N = SEEN.N, F = SEEN.FAT, w = new Float32Array(N * N); for (let k = 0; k < N * N; k++) { const r = photo[k * 4], g = photo[k * 4 + 1], b = photo[k * 4 + 2], m = Math.min(r, g, b); w[k] = m > SEEN.CORE && Math.max(r, g, b) - m < SEEN.GREY[1] ? 1 : 0; }
  const f = spread(w, N, F), need = SEEN.FULL / (2 * F + 1) ** 2 - 1e-3; let n = 0; for (let k = 0; k < N * N; k++) if (f[k] >= need && ++n >= SEEN.RIM[1]) return true; return false;
}
// the maps that tile [z, x, y] needs: [{ x, y, u, v, s }]: the map's tile, and where the tile lies in it (in shares of the map;
// a tile bigger than a map has it at u, v below or at 0 and s over 1). None for the coarse picture's own zooms
export function mapsOf([z, x, y]) {
  if (z < SEEN.LOW) return []; const k = 2 ** (SEEN.MAP - z), out = [];
  for (let j = 0; j < Math.max(1, k); j++) for (let i = 0; i < Math.max(1, k); i++) { const X = Math.floor(x * k) + i, Y = Math.floor(y * k) + j; out.push({ x: X, y: Y, u: x * k - X, v: y * k - Y, s: k }); }
  return out;
}
// the grid's value at (x, y) in cells, blended between the middles of the cells
const at = (g, N, x, y, step = 1, h = 0) => { const u = Math.min(N - 1.001, Math.max(0, x - 0.5)), v = Math.min(N - 1.001, Math.max(0, y - 0.5)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = (j * N + i) * step + h; return (g[k] * (1 - a) + g[k + step] * a) * (1 - b) + (g[k + N * step] * (1 - a) + g[k + N * step + step] * a) * b; };
// a grid spread out over r cells to each side
function spread(m, N, r) {
  const t = new Float32Array(N * N), o = new Float32Array(N * N), n = 2 * r + 1, e = N - 1;
  for (let j = 0; j < N; j++) { const q = j * N; let s = 0; for (let d = -r; d <= r; d++) s += m[q + Math.min(e, Math.max(0, d))]; for (let i = 0; i < N; i++) { t[q + i] = s / n; s += m[q + Math.min(e, i + r + 1)] - m[q + Math.max(0, i - r)]; } }
  for (let i = 0; i < N; i++) { let s = 0; for (let d = -r; d <= r; d++) s += t[Math.min(e, Math.max(0, d)) * N + i]; for (let j = 0; j < N; j++) { o[j * N + i] = s / n; s += t[Math.min(e, j + r + 1) * N + i] - t[Math.max(0, j - r) * N + i]; } } return o;
}
// patches of cells: from those where start(k) on over neighbours where on(k); [cells][]
function patches(N, start, on) {
  const seen = new Uint8Array(N * N), out = [];
  for (let s = 0; s < N * N; s++) { if (seen[s] || !start(s)) continue; const list = [s]; seen[s] = 1;
    for (let q = 0; q < list.length; q++) { const k = list[q], i = k % N; for (const h of [i ? k - 1 : -1, i < N - 1 ? k + 1 : -1, k - N, k + N]) if (h >= 0 && h < N * N && !seen[h] && on(h)) { seen[h] = 1; list.push(h); } } out.push(list); }
  return out;
}
// a field of c numbers known where w says, carried on over the rest as smoothly as can be: averages over ever bigger squares, and back
function carry(f, w, N, c, wide) {
  const lv = [{ n: N, f, w }];
  for (let n = N >> 1; n >= 1; n >>= 1) {
    const a = lv.at(-1), g = new Float32Array(n * n * c), v = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * n + i; let t = 0; for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { const k = (2 * j + y) * a.n + 2 * i + x, m = a.w[k]; t += m; for (let h = 0; h < c; h++) g[o * c + h] += a.f[k * c + h] * m; } if (t > 0) for (let h = 0; h < c; h++) g[o * c + h] /= t; v[o] = Math.min(1, t / 1.5); }
    lv.push({ n, f: g, w: v });
  }
  let up = lv.at(-1);
  for (let l = lv.length - 2; l >= 0; l--) {
    const { n, f: a, w: v } = lv[l], o = new Float32Array(n * n * c);
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) for (let h = 0; h < c; h++) { const u = up.n > 1 ? at(up.f, up.n, (i + 0.5) / 2, (j + 0.5) / 2, c, h) : up.f[h]; o[k * c + h] = l < wide ? u : u + (a[k * c + h] - u) * v[k]; }
    up = { n, f: o };
  }
  return up.f;
}
// photo: the small copy, N x N RGBA; low: the coarse picture, N x N RGBA; x, y: the map's tile. null where there is no cloud,
// else { cloud: how much of each cell is one, fill: the ground's colour there, lift: how much lighter
// the ground must be, a colour, where there is ink: shadow; seen: the photo's light }.
// from: cells at the edge where a cloud comes in from the next map
export function cloudMap(photo, low, x, y, from = []) {
  const N = SEEN.N, M = N * N, half = 2 ** (SEEN.MAP - SEEN.LOW), u0 = (x % half) * N / half, v0 = (y % half) * N / half, coarse = new Float32Array(M * 3), white = new Float32Array(M), L = new Float32Array(M), Lc = new Float32Array(M), fill = new Float32Array(M * 3), want = new Float32Array(M), clear = new Float32Array(M), sure = new Float32Array(M);
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) {
    for (let h = 0; h < 3; h++) coarse[k * 3 + h] = at(low, N, u0 + (i + 0.5) / half, v0 + (j + 0.5) / half, 4, h);
    const r = photo[k * 4], g = photo[k * 4 + 1], b = photo[k * 4 + 2]; L[k] = lum(r, g, b); Lc[k] = lum(coarse[k * 3], coarse[k * 3 + 1], coarse[k * 3 + 2]); white[k] = pale(r, g, b); clear[k] = white[k] > 0.05 ? 0 : 1;
  }
  let n = 0; for (let k = 0; k < M; k++) n += clear[k]; if (n < M * 0.05) return null;
  // the photo's colours round about, from where it is clear, carried on under the clouds; what is lighter or darker there the coarse picture says
  const tones = (wide) => {
    const B = SEEN.DIM, d = new Float32Array(M * 4); for (let k = 0; k < M; k++) { for (let h = 0; h < 3; h++) d[k * 4 + h] = Math.log(photo[k * 4 + h] + B); d[k * 4 + 3] = Math.log(Lc[k] + B); }
    const e = carry(d, clear, N, 4, wide);
    for (let k = 0; k < M; k++) { const g = Math.min(0.4, Math.max(-0.6, (Math.log(Lc[k] + B) - e[k * 4 + 3]) * SEEN.TELL)); for (let h = 0; h < 3; h++) fill[k * 3 + h] = Math.min(225, Math.max(2, Math.exp(e[k * 4 + h] + g) - B)); want[k] = lum(fill[k * 3], fill[k * 3 + 1], fill[k * 3 + 2]); }
  };
  tones(SEEN.WIDE[0]); for (let k = 0; k < M; k++) sure[k] = white[k] * s01(...SEEN.OVER, L[k] - want[k]);
  // clouds: thick somewhere, and out from there as far as they are to be seen; and the wisps round them
  const full = new Float32Array(M); for (let k = 0; k < M; k++) full[k] = Math.min(photo[k * 4], photo[k * 4 + 1], photo[k * 4 + 2]) > SEEN.CORE && sure[k] > SEEN.SURE ? 1 : 0;
  const fat = spread(full, N, SEEN.FAT), all = patches(N, (k) => sure[k] >= SEEN.SURE, (k) => sure[k] >= SEEN.THIN), cloud = new Float32Array(M), need = SEEN.FULL / (2 * SEEN.FAT + 1) ** 2 - 1e-3; let any = false;
  const thick = (c) => {
    const n = c.length; let m = 0, rim = 0, l = 0, q = 0, ll = 0, qq = 0, lq = 0, rb = 0;
    for (const k of c) { if (fat[k] >= need) m++; const i = k % N; if (!i || i === N - 1 || k < N || k >= M - N) rim++; l += L[k]; q += Lc[k]; rb += photo[k * 4] - photo[k * 4 + 2]; ll += L[k] * L[k]; qq += Lc[k] * Lc[k]; lq += L[k] * Lc[k]; }
    return (m >= Math.max(SEEN.THICK[0], SEEN.THICK[1] * n) || (rim >= SEEN.RIM[0] && ((m >= SEEN.RIM[1] && n < SEEN.RIM[2]) || (n < SEEN.RIM[3] && Math.abs(rb) < 8 * n)))) && q < SEEN.BARE * n && lq - l * q / n < SEEN.LIKE * Math.sqrt(Math.max(1, (ll - l * l / n) * (qq - q * q / n)));
  };
  for (const c of all) if (thick(c)) { any = true; for (const k of c) cloud[k] = 1; }
  if (from.length) { const come = new Set(from); any = true; for (const c of all) if (c.length < SEEN.RIM[2] && c.some((k) => come.has(k))) for (const k of c) cloud[k] = 1; for (const k of from) if (L[k] - want[k] > SEEN.VEIL) cloud[k] = 1; }
  if (!any) return null;
  const round = spread(cloud, N, SEEN.NEAR), mean = (c, g) => { let n = 0; for (const k of c) n += g(k); return n / c.length; }, red = (k) => photo[k * 4] - photo[k * 4 + 2];
  const hue = mean(all.filter((c) => cloud[c[0]]).flat(), red);
  for (const c of all) if (c.length >= SEEN.LEAST && round[c[0]] > EPS && !(Math.abs(mean(c, red) - hue) > SEEN.HUE) && mean(c, (k) => Lc[k]) < SEEN.BARE) for (const k of c) cloud[k] = 1;
  // again, with the tones from ground that is neither under a cloud, nor its hem, nor in its shadow
  const hem = spread(cloud, N, SEEN.HEM), by = spread(cloud, N, SEEN.FALLS), dimAt = (k) => by[k] > EPS && L[k] < want[k] * SEEN.SHADE[0];
  for (let k = 0; k < M; k++) clear[k] = hem[k] > EPS || dimAt(k) ? 0 : 1; tones(SEEN.WIDE[1]);
  // the hems: grey, and a little lighter than the ground should be
  for (const c of patches(N, (k) => cloud[k] > 0, (k) => hem[k] > EPS && L[k] - want[k] > SEEN.VEIL && Math.max(photo[k * 4], photo[k * 4 + 1], photo[k * 4 + 2]) - Math.min(photo[k * 4], photo[k * 4 + 1], photo[k * 4 + 2]) < SEEN.GREY[1])) for (const k of c) cloud[k] = 1;
  const soft = spread(cloud, N, 2); for (let k = 0; k < M; k++) soft[k] = s01(0.03, 0.4, soft[k]);
  // the shadows they throw (the sea is dark by itself: bluer than green in the coarse picture)
  const lift = new Float32Array(M * 3).fill(1), dim = spread(L.map((l, k) => (cloud[k] ? want[k] : l)), N, 2), due = spread(want, N, 2), part = (k) => (coarse[k * 3 + 2] > coarse[k * 3 + 1] ? 0 : s01(...SEEN.SHADE, dim[k] / due[k])), shade = new Float32Array(M);
  for (const c of patches(N, (k) => by[k] > EPS && part(k) > 0.8, (k) => by[k] > EPS && part(k) > 0.1)) if (c.length >= SEEN.DARK) for (const k of c) shade[k] = part(k);
  const ink = spread(shade, N, 1); for (let h = 0; h < 3; h++) { const a = spread(L.map((l, k) => (cloud[k] ? fill[k * 3 + h] : photo[k * 4 + h])), N, 3), b = spread(L.map((l, k) => fill[k * 3 + h]), N, 3); for (let k = 0; k < M; k++) lift[k * 3 + h] = 1 + (Math.min(SEEN.LIFT, Math.max(1, (b[k] + 4) / (a[k] + 4))) - 1) * ink[k]; }
  return { cloud: soft, fill: Uint8ClampedArray.from(fill), lift, ink, seen: Uint8ClampedArray.from(L) };
}

const hash = (i, j) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };
// take the clouds out of a tile's photo (n x n RGBA, changed in place) by one of its maps; where: of mapsOf. How many pixels changed.
// Not where the tile's photo is of another day than the small copy
export function clearClouds(px, n, map, where) {
  if (!map) return 0; const N = SEEN.N, { u, v, s } = where, S = SEEN.ROUGH; let done = 0, d = 0, m = 0;
  for (let y = 4; y < n; y += 8) for (let x = 4; x < n; x += 8) { const U = (u + (x + 0.5) / n * s) * N, V = (v + (y + 0.5) / n * s) * N; if (U < 0 || U >= N || V < 0 || V >= N || at(map.cloud, N, U, V) < 0.9) continue; const q = (y * n + x) * 4; m++; d += lum(px[q], px[q + 1], px[q + 2]) - at(map.seen, N, U, V); }
  if (m && Math.abs(d / m) > SEEN.SAME) return 0;
  for (let y = 0; y < n; y++) {
    const V = (v + (y + 0.5) / n * s) * N; if (V < 0 || V >= N) continue;
    for (let x = 0; x < n; x++) {
      const U = (u + (x + 0.5) / n * s) * N; if (U < 0 || U >= N) continue;
      const w = at(map.cloud, N, U, V), l = at(map.ink, N, U, V), q = (y * n + x) * 4; if (w < 0.01 && l < 0.01) continue; done++;
      // (in cells of the map all over the world, so it runs on from tile to tile)
      const X = (where.x % 64) * N + U, Y = (where.y % 64) * N + V, rough = w < 0.01 ? 1 : 1 + 2 * S * (noise(X / 2.6, Y / 2.6) * 0.5 + noise(X / 0.8, Y / 0.8) * 0.5 - 0.5) + S * (hash(Math.floor(X * 4), Math.floor(Y * 4)) - 0.5);
      for (let h = 0; h < 3; h++) { const c = Math.min(255, px[q + h] * at(map.lift, N, U, V, 3, h)); px[q + h] = c + (w < 0.01 ? 0 : (Math.min(255, at(map.fill, N, U, V, 3, h) * rough) - c) * w); }
    }
  }
  return done;
}

// the cells along a side of the map (0 west, 1 east, 2 north, 3 south), in order: cell i there meets cell i of the next map's other side
const SIDES = [[-1, 0], [1, 0], [0, -1], [0, 1]], along = (side, i, N) => (side === 0 ? i * N : side === 1 ? i * N + N - 1 : side === 2 ? i : (N - 1) * N + i);
// where a cloud of the next map comes in over the edge, and this map (null: no clouds) shows nothing yet
export function comesIn(map, next, side) {
  const N = SEEN.N, out = []; if (next) for (let i = 0; i < N; i++) { const k = along(side, i, N); if (next.cloud[along(side ^ 1, i, N)] > 0.5 && !(map && map.cloud[k] > 0.5)) out.push(k); } return out;
}
// the maps, each made once: picture(zoom, x, y) -> Promise of its N x N RGBA; pause(): a break before the work
const maps = new Map(), copies = new Map(), lows = new Map();
const kept = (m, key, n, make) => { let p = m.get(key); if (!p) { p = make().catch((e) => { m.delete(key); throw e; }); m.set(key, p); if (m.size > n) m.delete(m.keys().next().value); } return p; };
export function mapAt({ x, y }, picture, pause = async () => {}) {
  const k = 2 ** (SEEN.MAP - SEEN.LOW), N = SEEN.N, low = (X, Y) => { const a = Math.floor(X / k), b = Math.floor(Y / k); return kept(lows, `${a}/${b}`, SEEN.HELD / 2, () => picture(SEEN.LOW, a, b)); };
  const alone = (X, Y) => kept(copies, `${X}/${Y}`, SEEN.HELD, async () => { const photo = await picture(SEEN.MAP, X, Y); if (!looksCloudy(photo)) return { photo, map: null }; const l = await low(X, Y); await pause(); return { photo, map: cloudMap(photo, l, X, Y) }; });
  return kept(maps, `${x}/${y}`, SEEN.KEPT, async () => {
    const { photo, map } = await alone(x, y), from = [];
    // something white at the edge: does it go on beyond, as a cloud?
    await Promise.all(SIDES.map(async ([i, j], side) => {
      let n = 0; for (let h = 0; h < N; h++) { const q = along(side, h, N) * 4; if (pale(photo[q], photo[q + 1], photo[q + 2]) > 0.05) n++; }
      if (n >= 2) from.push(...comesIn(map, (await alone(x + i, y + j).catch(() => ({ map: null }))).map, side));
    }));
    if (!from.length) return map; const l = await low(x, y); await pause(); return cloudMap(photo, l, x, y, from);
  }).catch(() => null);
}
export const forgetMaps = () => { maps.clear(); copies.clear(); lows.clear(); };
