// Geographic helpers: web-mercator tiles, a local metric frame, small vector math. Pure module (no DOM).

export const R_EARTH = 6378137;
const D2R = Math.PI / 180;

// Global pixel coordinates at zoom z (256 px tiles).
export function lonToPx(lon, z) { return ((lon + 180) / 360) * 256 * 2 ** z; }
export function latToPx(lat, z) {
  const s = Math.sin(lat * D2R);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * 2 ** z;
}
export function pxToLon(px, z) { return (px / (256 * 2 ** z)) * 360 - 180; }
export function pxToLat(py, z) {
  const n = Math.PI - (2 * Math.PI * py) / (256 * 2 ** z);
  return (180 / Math.PI) * Math.atan(Math.sinh(n));
}
export function metersPerPx(lat, z) { return (2 * Math.PI * R_EARTH * Math.cos(lat * D2R)) / (256 * 2 ** z); }

// Terrarium-encoded elevation from RGB (AWS Open Data terrain tiles).
export const terrarium = (r, g, b) => r * 256 + g + b / 256 - 32768;

// Local frame: x = east, z = south (metres), y = up. Equirectangular around (lat0, lon0):
// exact enough over the ~10 km a ride covers, and linear, so tiles stay rectangles.
export function makeFrame(lat0, lon0) {
  const kx = 111320 * Math.cos(lat0 * D2R), kz = 110540;
  return {
    lat0, lon0, kx, kz,
    toLocal(lat, lon) { return { x: (lon - lon0) * kx, z: -(lat - lat0) * kz }; },
    toGeo(x, z) { return { lat: lat0 - z / kz, lon: lon0 + x / kx }; },
  };
}

// Tile (z, tx, ty) as a rectangle in the local frame.
export function tileRect(frame, z, tx, ty) {
  const nw = frame.toLocal(pxToLat(ty * 256, z), pxToLon(tx * 256, z));
  const se = frame.toLocal(pxToLat((ty + 1) * 256, z), pxToLon((tx + 1) * 256, z));
  return { x0: nw.x, z0: nw.z, x1: se.x, z1: se.z };
}

// Which tile holds local point (x, z) at zoom z.
export function tileAt(frame, z, x, zz) {
  const g = frame.toGeo(x, zz);
  return { tx: Math.floor(lonToPx(g.lon, z) / 256), ty: Math.floor(latToPx(g.lat, z) / 256) };
}

// Tiles in a square ring pattern around (cx, cy) out to radius r, nearest first.
export function tilesAround(cx, cy, r) {
  const out = [];
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) out.push({ tx: cx + dx, ty: cy + dy, ring: Math.max(Math.abs(dx), Math.abs(dy)), d: dx * dx + dy * dy });
  return out.sort((a, b) => a.d - b.d);
}

export const tileKey = (z, x, y) => `${z}/${x}/${y}`;

// How much of a red rock and cactus desert it is at lat, lon, y m up: 0 .. 1. BOX: south, north, west, east; TOP, m: less from the first height, none over the second
export const SOUTHWEST = { BOX: [27, 41.5, -119, -102.5], TOP: [2100, 2500] };
export function southwest(lat, lon, y) {
  const [s, n, w, e] = SOUTHWEST.BOX, [a, b] = SOUTHWEST.TOP, k = (y - a) / (b - a); return lat > s && lat < n && lon > w && lon < e ? 1 - (k < 0 ? 0 : k > 1 ? 1 : k) : 0;
}

// A line of points as a short text: the steps from point to point in millionths of a degree (0.1 m), five bits a letter, the
// sign in the lowest one. A park's trails (data/trails/<id>.json) are half as long to download that way as written out, and
// a phone reads them in a third of the time.
export function packLine(points) {
  let out = '', la = 0, lo = 0;
  for (const p of points) {
    const a = Math.round(p.lat * 1e6), b = Math.round(p.lon * 1e6);
    for (let v of [a - la, b - lo]) { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32) { out += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } out += String.fromCharCode(v + 63); }
    la = a; lo = b;
  }
  return out;
}
export function unpackLine(text) {
  const out = []; let i = 0, la = 0, lo = 0;
  const step = () => { let v = 0, s = 0, c; do { c = text.charCodeAt(i++) - 63; v |= (c & 31) << s; s += 5; } while (c >= 32); return v & 1 ? ~(v >> 1) : v >> 1; };
  while (i < text.length) { la += step(); lo += step(); out.push({ lat: la / 1e6, lon: lo / 1e6 }); }
  return out;
}
// the same for a whole park: every way's and every member's `geometry` becomes `line`, and back
const swapped = (o, from, to, f) => { if (!o[from]) return o; const { [from]: g, ...rest } = o; return { ...rest, [to]: f(g) }; };
const parkWith = (park, from, to, f) => ({ ...park, elements: park.elements.map((el) => { const e = swapped(el, from, to, f); return e.members ? { ...e, members: e.members.map((m) => swapped(m, from, to, f)) } : e; }) });
export const packPark = (park) => parkWith(park, 'geometry', 'line', packLine);
export const unpackPark = (park) => parkWith(park, 'line', 'geometry', unpackLine);

// Deterministic 32-bit hash of a string and a small seeded PRNG.
export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Great-circle distance in metres.
export function haversine(lat1, lon1, lat2, lon2) {
  const dLat = (lat2 - lat1) * D2R, dLon = (lon2 - lon1) * D2R;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * D2R) * Math.cos(lat2 * D2R) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(a));
}

// Closest point on segment ab to p (2D, x/z). Returns t in [0,1], the point and squared distance.
export function closestOnSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
  let t = L > 0 ? ((px - ax) * dx + (pz - az) * dz) / L : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = ax + dx * t, z = az + dz * t;
  return { t, x, z, d2: (px - x) ** 2 + (pz - z) ** 2 };
}

// squared distance from p to segment ab (closestOnSeg's d2, without building an object: hot loops at load)
export function segD2(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
  let t = L > 0 ? ((px - ax) * dx + (pz - az) * dz) / L : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = px - (ax + dx * t), ez = pz - (az + dz * t);
  return ex * ex + ez * ez;
}
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
