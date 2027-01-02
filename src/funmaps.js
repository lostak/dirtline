// Fun maps: made-up islands to ride, beside the real mountains. Each one is worked out here instead of downloaded: the land
// as height tiles (src/heights.js asks for them), its look from above as ground photos (the tile worker), and its trails and
// lift in the same form OpenStreetMap's come in. The rest of the game can't tell them from a real place. They lie in the
// empty middle of the North Pacific, inside REGION, where the real data has nothing but sea. Pure: no DOM, no network.
import { makeFrame, pxToLat, pxToLon, metersPerPx } from './geo.js';

export const REGION = { S: 26, N: 37, W: -152, E: -141 };
export const inRegion = (lat, lon) => lat > REGION.S && lat < REGION.N && lon > REGION.W && lon < REGION.E;

// ---------- noise ----------
const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
function cell(i, j) { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
// smooth value noise, 0 .. 1, one bump about every unit
export function noise(u, v) {
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b);
  return (cell(i, j) * (1 - s) + cell(i + 1, j) * s) * (1 - t) + (cell(i, j + 1) * (1 - s) + cell(i + 1, j + 1) * s) * t;
}
const hills = (x, z, m, seed = 0) => noise(x / m + seed, z / m - seed) * 0.6 + noise(x / m * 2.1 + seed + 7, z / m * 2.1) * 0.28 + noise(x / m * 4.3, z / m * 4.3 + seed) * 0.12;

// ---------- the land ----------
// an island's outline: 1 well inside, 0 out at sea. a, b: its half width and length (m)
const isle = (x, z, a, b) => 1 - ss(0.72, 1.2, (Math.abs(x) / a) ** 2.6 + (Math.abs(z) / b) ** 2.6 + (hills(x, z, 420, 3) - 0.5) * 0.5);
const pipeAt = (z) => 95 * Math.sin(z / 165) + 26 * Math.sin(z / 71 + 1);   // where the canyon's floor runs

const CRATER = { x: 0, z: 0, r: 34, y: 294 };   // the lake of lava: its middle, how far out it reaches and its level (m)
// Heights in metres round each map's middle: x east, z south. Shapes are 20 m and more across, so the ~8 m height tiles hold them.
const LAND = {
  // one long even slope to the south from a steep roll-in, hills either side
  airtime: (x, z) => (12 + 222 * (1 - Math.min(1, Math.max(0, (z + 850) / 1720)))
    + 13 * (1 - ss(-860, -765, z)) + 125 * ss(330, 720, Math.abs(x)) * hills(x, z, 300, 11) + 5 * hills(x, z, 150, 5)) * isle(x, z, 1150, 1500),
  // a volcano with a crater in it
  cinder: (x, z) => {
    const r = Math.hypot(x, z), a = Math.atan2(z, x), out = 372 * Math.exp(-Math.max(0, r - 170) / 780), rim = r < 170 ? -78 * (1 - (r / 170) ** 2) ** 2 : 0, deep = 1 - ss(CRATER.r * 0.72, CRATER.r * 1.5, r);   // (a lake of lava lies in the bottom of it)
    if (deep >= 1) return CRATER.y - 5; const h = (out + rim + 9 * Math.sin(a * 11 + 3 * hills(x, z, 500, 2)) * ss(260, 620, r) + 7 * hills(x, z, 160, 8)) * isle(x, z, 1500, 1500); return deep > 0 ? mix(h, CRATER.y - 5, deep) : h;
  },
  // red mesas with a round-bottomed canyon winding down through them
  sidewinder: (x, z) => {
    const down = 1 - Math.min(1, Math.max(0, (z + 1000) / 2050)), w = Math.abs(x - pipeAt(z)), deep = 24 * ss(-1180, -960, z) * (1 - ss(900, 1120, z));
    const mesa = hills(x, z, 340, 21), step = 46 * ss(0.42, 0.5, mesa) + 40 * ss(0.58, 0.64, mesa);
    return (34 + 206 * down - deep * (1 - Math.min(1, w / 46) ** 2) + step * ss(330, 520, Math.abs(x)) + 3 * hills(x, z, 130, 4) * ss(46, 90, w)) * isle(x, z, 1200, 1600);
  },
  // a round green mountain
  corkscrew: (x, z) => {
    const r = Math.hypot(x, z * 0.94);
    return (330 / (1 + (r / 560) ** 2.4) + 26 * hills(x, z, 330, 31) * ss(120, 500, r) + 6 * hills(x, z, 120, 9)) * isle(x, z, 1450, 1500);
  },
};
const height = (id, x, z) => { const h = LAND[id](x, z); return h > 0.35 ? h : 0; };

// ---------- the maps ----------
// ash: volcanic ground (src/ash.js); soil: the colour of its dirt (linear), where the picture from above can't tell it; lava: a lake of it (src/lava.js)
// lat, lon: the pin, which is the middle of the land. trail: the one you start on. dry: 0 green .. 1 desert (src/climate.js)
export const FUN = [
  { id: 'fun-airtime', land: 'airtime', name: 'Airtime Island', look: 'Jump lines', lat: 30, lon: -148.5, trail: 'First Flight', dry: 0.1, blurb: 'One long slope and four jump lines that keep getting bigger. Take the chair back up and go again.' },
  { id: 'fun-cinder', land: 'cinder', name: 'Cinder Cone', look: 'Volcano', lat: 30, lon: -144.5, trail: 'Lava Snake', dry: 0.35, ash: 1, soil: [0.088, 0.05, 0.037], lava: CRATER, blurb: 'Drop off the crater rim of a volcano, past a lake of lava and down black ash toward the sea.' },
  { id: 'fun-sidewinder', land: 'sidewinder', name: 'Sidewinder Canyon', look: 'Natural halfpipe', lat: 33.5, lon: -148.5, trail: 'The Pipe', dry: 1, slab: { much: 0.3, hue: [1.5, 0.88, 0.54], light: 0.33, kind: 'sand' }, blurb: 'A two-kilometre red rock halfpipe. Swing from wall to wall all the way down.' },
  { id: 'fun-corkscrew', land: 'corkscrew', name: 'Corkscrew Peak', look: 'Berm mountain', lat: 33.5, lon: -144.5, trail: 'Berm Factory', dry: 0, blurb: 'Corner after corner of tall berms through the forest, off a peak you can circle.' },
].map((m) => ({ ...m, kind: 'fun', place: 'Fun map', added: '2026-12-24' }));
export const FUN_START = FUN[0];   // where a portal's new players come in (src/main.js)
export const findFun = (id) => FUN.find((m) => m.id === id) || null;
const LAT = 0.2, LON = 0.24;       // how far a map's own sea reaches round it (degrees)
export const funAt = (lat, lon) => FUN.find((m) => Math.abs(m.lat - lat) < LAT && Math.abs(m.lon - lon) < LON) || null;
const frames = new Map(), frameOf = (m) => { let f = frames.get(m.id); if (!f) frames.set(m.id, (f = makeFrame(m.lat, m.lon))); return f; };
export const funHeight = (m, x, z) => height(m.land, x, z);

// ---------- height tiles ----------
// is the middle of this tile in the region?
export const funTile = (z, tx, ty) => inRegion(pxToLat((ty + 0.5) * 256, z), pxToLon((tx + 0.5) * 256, z));
// each pixel's place in the frame of the map near this tile; null where there is only sea
function gridOf(z, tx, ty, n) {
  const la = pxToLat((ty + 0.5) * 256, z), lo = pxToLon((tx + 0.5) * 256, z), half = 180 / 2 ** z, k = 256 / n;
  const m = FUN.find((f) => Math.abs(f.lat - la) < LAT + half && Math.abs(f.lon - lo) < LON + half); if (!m) return null;
  const f = frameOf(m), xs = new Float64Array(n), zs = new Float64Array(n);
  for (let i = 0; i < n; i++) { xs[i] = (pxToLon(tx * 256 + (i + 0.5) * k, z) - f.lon0) * f.kx; zs[i] = -(pxToLat(ty * 256 + (i + 0.5) * k, z) - f.lat0) * f.kz; }
  return { m, xs, zs };
}
// the tile's heights (metres; 0: the sea)
export function funHeights(z, tx, ty, n = 256) {
  const out = new Float32Array(n * n), g = gridOf(z, tx, ty, n); if (!g) return out;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (Math.abs(g.xs[i]) < 2400 && Math.abs(g.zs[j]) < 2400) out[j * n + i] = height(g.m.land, g.xs[i], g.zs[j]);
  return out;
}

// ---------- the ground from above ----------
// colours (sRGB): open ground, bare ground where it is steep, forest. woods: the share of forest. line: m above which nothing grows
const LOOK = {
  airtime: { open: [126, 141, 72], bare: [150, 126, 92], woods: 0.42, wood: [40, 60, 30], clear: 265 },
  cinder: { open: [47, 45, 47], bare: [80, 47, 38], woods: 0.5, wood: [42, 62, 32], line: 46 },
  sidewinder: { open: [186, 112, 74], bare: [160, 78, 48], woods: 0 },
  corkscrew: { open: [112, 134, 66], bare: [132, 116, 88], woods: 0.72, wood: [36, 56, 28] },
};
const SAND = [212, 197, 158], DEEP = [24, 66, 86], SHOAL = [62, 146, 146];
// paint the tile's ground into px (n x n RGBA). STEP: what changes slowly is worked out every few pixels and drawn out between
export function paintFun(px, n, [z, tx, ty]) {
  const STEP = Math.max(1, n >> 8), c = n / STEP, g = gridOf(z, tx, ty, c), mpp = metersPerPx(pxToLat((ty + 0.5) * 256, z), z) * 256 / n;
  if (!g) { for (let k = 0; k < px.length; k += 4) { px[k] = DEEP[0]; px[k + 1] = DEEP[1]; px[k + 2] = DEEP[2]; px[k + 3] = 255; } return; }
  const { m, xs, zs } = g, L = LOOK[m.land], C = 4, F = new Float32Array(c * c * C);   // r, g, b, forest
  for (let j = 0, o = 0; j < c; j++) for (let i = 0; i < c; i++, o += C) {
    const x = xs[i], y = zs[j], h = height(m.land, x, y);
    let col, wood = 0;
    if (h <= 0) { const s = isle(x, y, 1900, 2100); col = [0, 1, 2].map((q) => mix(DEEP[q], SHOAL[q], s * 0.8)); }
    else {
      const e = 5, slope = Math.hypot(height(m.land, x + e, y) - height(m.land, x - e, y), height(m.land, x, y + e) - height(m.land, x, y - e)) / (2 * e);
      const beach = 1 - ss(3, 8, h), bare = ss(0.42, 0.75, slope + (noise(x / 30, y / 30) - 0.5) * 0.25);
      const band = m.land === 'sidewinder' ? 0.86 + 0.28 * noise(h / 5, 3) : m.land === 'cinder' ? 0.85 + 0.35 * noise(x / 90, y / 90) : 0.9 + 0.2 * noise(x / 70, y / 70);
      col = [0, 1, 2].map((q) => mix(mix(L.open[q], L.bare[q], bare) * band, SAND[q], beach));
      if (m.land === 'cinder') {
        // rust-red cinder in drifts, most of it high up; old flows of black lava down the sides, with ragged edges; sulphur at the crater; and green only at the foot
        const r = Math.hypot(x, y), a = Math.atan2(y, x), ragged = (noise(x / 26, y / 26) - 0.5) * 0.5 + (noise(x / 9, y / 9) - 0.5) * 0.22;
        const red = ss(0.5, 0.64, hills(x, y, 210, 41) + ragged * 0.35 + 0.1 * ss(120, 330, h)) * 0.85, flow = ss(0.6, 0.68, 0.5 + 0.5 * Math.sin(a * 7 + 1.3 * hills(x, y, 380, 5) * 4) + ragged) * ss(185, 260, r), yellow = ss(0.55, 0.72, noise(x / 17 + 5, y / 17) + ragged * 0.5) * ss(CRATER.r * 1.1, CRATER.r * 1.4, r) * (1 - ss(70, 120, r));
        col = col.map((v, q) => mix(mix(mix(v, [88, 51, 42][q], red * (1 - beach)), [31, 30, 33][q], flow * (1 - beach)), [132, 118, 70][q], yellow * 0.6));
        const green = 1 - ss(22, 58, h + 26 * (noise(x / 120, y / 120) - 0.5)); col = col.map((v, q) => mix(v, mix([104, 124, 66][q], SAND[q], beach), green * (1 - bare)));
      }
      wood = L.woods ? ss(1 - L.woods - 0.06, 1 - L.woods + 0.06, 0.5 + (hills(x, y, 170, 17) - 0.5) * 1.9) * (1 - beach) * (1 - bare) : 0;
      if (L.line) wood *= 1 - ss(L.line, L.line + 40, h);
      if (L.clear) wood *= ss(L.clear, L.clear + 60, Math.abs(x + 20));
    }
    F[o] = col[0]; F[o + 1] = col[1]; F[o + 2] = col[2]; F[o + 3] = wood;
  }
  const W = L.wood || L.open, crown = 1 / Math.max(7, mpp * 2.2), fine = 1 / Math.max(2.2, mpp * 2.2), x0 = xs[0], z0 = zs[0], dx = (xs[c - 1] - x0) / (c - 1) / STEP, dz = (zs[c - 1] - z0) / (c - 1) / STEP;
  for (let j = 0, k = 0; j < n; j++) {
    const v = Math.min(c - 1.001, Math.max(0, (j + 0.5) / STEP - 0.5)), jv = Math.floor(v), fv = v - jv, y = z0 + dz * (j - (STEP - 1) / 2);
    for (let i = 0; i < n; i++, k += 4) {
      const u = Math.min(c - 1.001, Math.max(0, (i + 0.5) / STEP - 0.5)), iu = Math.floor(u), fu = u - iu, x = x0 + dx * (i - (STEP - 1) / 2);
      const a = (jv * c + iu) * C, w0 = (1 - fu) * (1 - fv), w1 = fu * (1 - fv), w2 = (1 - fu) * fv, w3 = fu * fv, at = (q) => F[a + q] * w0 + F[a + C + q] * w1 + F[a + c * C + q] * w2 + F[a + (c + 1) * C + q] * w3;
      const f = noise(x * fine, y * fine), wood = at(3);
      if (wood > 0.02 && noise(x * crown + 90, y * crown) * 0.75 + f * 0.25 < wood * 1.15 - 0.08) { const s = 0.62 + 0.76 * noise(x * crown + 40, y * crown + 13); px[k] = W[0] * s; px[k + 1] = W[1] * s; px[k + 2] = W[2] * s; }
      else { const s = 0.93 + 0.14 * f; px[k] = Math.min(255, at(0) * s); px[k + 1] = Math.min(255, at(1) * s); px[k + 2] = Math.min(255, at(2) * s); }
      px[k + 3] = 255;
    }
  }
}

// ---------- trails ----------
// A trail that finds its own way down at a steady grade: across the slope at the angle which gives that grade, turning back
// every `swing` m (0: never), no tighter than radius R. side: which way it sets off, 1 or -1.
export function trace(land, [x, z], { grade, swing = 0, len, side = 1, R = 9, step = 3, stop = 9 }) {
  const e = 9, H = (a, b) => LAND[land](a, b), pts = [[x, z]]; let dir = null, since = 0, s = side;
  for (let d = 0; d < len; d += step) {
    const gx = (H(x + e, z) - H(x - e, z)) / (2 * e), gz = (H(x, z + e) - H(x, z - e)) / (2 * e), g = Math.hypot(gx, gz) || 1e-6;
    if (H(x, z) < stop) break;
    if (swing && since > swing * (0.8 + 0.4 * noise(d / 40, s + 5))) { s = -s; since = 0; }
    const down = Math.atan2(-gz, -gx), want = down + s * Math.acos(Math.min(1, grade / g));
    let turn = dir === null ? 0 : want - dir;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    if (dir === null) dir = want;
    else {
      // round a switchback by way of straight down, never up the hill
      if (since < 40 && Math.abs(turn) > 2) turn = Math.sign(Math.atan2(Math.sin(down - dir), Math.cos(down - dir))) * Math.abs(turn);
      dir += Math.max(-step / R, Math.min(step / R, turn));
    }
    x += Math.cos(dir) * step; z += Math.sin(dir) * step; since += step; pts.push([x, z]);
  }
  return pts;
}
const run = (z0, z1, at, step = 4) => { const o = []; for (let z = z0; z <= z1; z += step) o.push([at(z), z]); return o; };

// jumps: [smallest and biggest height, smallest and biggest gap between two of them, the share that are rollers] (src/trails.js)
const TRAILS = {
  airtime: () => [
    { name: 'First Flight', diff: 1, jumps: [1.0, 1.7, 40, 60, 0.25], pts: run(-840, 800, (z) => -95 + 30 * Math.sin(z / 170)) },
    { name: 'Big Send', diff: 3, jumps: [1.7, 2.9, 62, 84, 0], pts: run(-845, 800, (z) => 45 + 10 * Math.sin(z / 260)) },
    { name: 'Rolling Thunder', diff: 0, jumps: [0.4, 0.8, 16, 26, 1], pts: run(-835, 790, (z) => -225 + 45 * Math.sin(z / 150)) },
    { name: 'Hip Hop', diff: 2, jumps: [1.3, 2.2, 46, 66, 0.1], pts: run(-840, 790, (z) => 235 + 42 * Math.sin(z / 62)) },
    { lift: 'Airtime Express', pts: [[140, 815], [140, -870]] },
  ],
  cinder: () => [
    { name: 'Lava Snake', diff: 1, jumps: [1.0, 1.7, 50, 80, 0.3], pts: trace('cinder', [30, 182], { grade: 0.13, swing: 125, len: 2600, R: 11, stop: 60 }) },
    { name: 'Ash Chute', diff: 3, jumps: [1.4, 2.2, 90, 130, 0], pts: trace('cinder', [-180, -40], { grade: 0.26, swing: 60, len: 1500, R: 12 }) },
    { name: 'Cinder Spiral', diff: 0, jumps: [0.4, 0.8, 30, 60, 1], pts: trace('cinder', [150, -105], { grade: 0.085, len: 3800, side: -1 }) },
    { lift: 'Crater Chair', pts: [[1130, 20], [186, 20]] },
    { name: 'Devil\'s Bowl', diff: 2, jumps: [0.9, 1.6, 42, 64, 0.2], pts: trace('cinder', [-128, 74], { grade: 0.145, len: 900, side: 1, R: 12, stop: CRATER.y + 10 }) },   // down the inside of the crater, round the lava
  ],
  sidewinder: () => [
    { name: 'The Pipe', diff: 1, jumps: [0.8, 1.4, 60, 100, 0.5], pts: run(-960, 960, (z) => pipeAt(z) + 17 * Math.sin(z / 27)) },
    { name: 'Rim Rider', diff: 2, jumps: [1.2, 2.1, 50, 75, 0.1], pts: run(-960, 960, (z) => 205 + 30 * Math.sin(z / 95)) },
    { name: 'Rattler', diff: 3, jumps: [1.6, 2.6, 60, 86, 0], pts: run(-960, 960, (z) => -215 + 24 * Math.sin(z / 120)) },
    { lift: 'Mesa Gondola', type: 'gondola', pts: [[275, 1000], [275, -985]] },
  ],
  corkscrew: () => [
    { name: 'Berm Factory', diff: 1, jumps: [0.9, 1.5, 70, 110, 0.4], pts: trace('corkscrew', [20, 70], { grade: 0.115, swing: 58, len: 2300 }) },
    { name: 'The Corkscrew', diff: 0, jumps: [0.4, 0.8, 40, 80, 1], pts: trace('corkscrew', [-60, -70], { grade: 0.08, len: 3400, side: 1 }) },
    { name: 'Screwdriver', diff: 3, jumps: [1.5, 2.3, 70, 100, 0], pts: trace('corkscrew', [-90, 40], { grade: 0.2, swing: 46, len: 1500 }) },
    { lift: 'Summit Chair', pts: [[1020, -60], [70, -10]] },
  ],
};
// where the ground steams (src/steam.js): round the lava, on the crater's wall and here and there on the way down. [{ id, kind, x, z, r }]
export function funVents(m) {
  if (!m.lava) return []; const L = m.lava;
  return Array.from({ length: 26 }, (_, i) => { const a = i * 2.39996, r = i < 9 ? L.r * (1.5 + 0.5 * cell(i, 7)) : i < 17 ? 110 + 75 * cell(i, 8) : 230 + 420 * cell(i, 9); return { id: 7001 + i * 977, kind: 0, x: L.x + Math.cos(a) * r, z: L.z + Math.sin(a) * r, r: 0.4 + 0.5 * cell(i, 3) }; });
}
// the map's trails and lift as Overpass elements (src/trails.js parseArea reads them like any others)
const areas = new Map();
export function funArea(m) {
  let a = areas.get(m.id); if (a) return a;
  const f = frameOf(m), base = 9e9 + FUN.indexOf(m) * 100;
  const elements = TRAILS[m.land]().map((t, i) => ({
    type: 'way', id: base + i, geometry: t.pts.map(([x, z]) => f.toGeo(x, z)),
    tags: t.lift ? { aerialway: t.type || 'chair_lift', name: t.lift } : { highway: 'path', name: t.name, 'mtb:scale:dh': String(t.diff), 'mtb:type': 'downhill', oneway: 'yes', 'dirtline:jumps': t.jumps.join(' ') },
  }));
  areas.set(m.id, (a = { source: 'fun', elements })); return a;
}
