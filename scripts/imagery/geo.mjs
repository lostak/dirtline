// Map maths for the imagery bake (scripts/bake-imagery.mjs): source picking, request URLs, chunking,
// UTM and MGRS (Sentinel-2 granules). Pure functions, unit-tested in tests/imagery.accuracy.test.js.
import { spotBox, lonOf, latOf, mercX, mercY, C, HALF } from '../../src/baked.js';
export { spotBox, lonOf, latOf, mercX, mercY };

const D = Math.PI / 180;
// WGS84
const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F), EP2 = E2 / (1 - E2);

// Transverse Mercator forward (Snyder 1987, eq. 8-9..8-10): good to millimetres within a UTM zone.
export function tmForward(lat, lon, lon0, { k0 = 0.9996, fe = 500000, fn = 0 } = {}) {
  const p = lat * D, l = (lon - lon0) * D, s = Math.sin(p), c = Math.cos(p), t = Math.tan(p);
  const N = A / Math.sqrt(1 - E2 * s * s), T = t * t, Cc = EP2 * c * c, Aa = c * l;
  const M = A * ((1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256) * p - (3 * E2 / 8 + 3 * E2 ** 2 / 32 + 45 * E2 ** 3 / 1024) * Math.sin(2 * p)
    + (15 * E2 ** 2 / 256 + 45 * E2 ** 3 / 1024) * Math.sin(4 * p) - (35 * E2 ** 3 / 3072) * Math.sin(6 * p));
  const x = fe + k0 * N * (Aa + (1 - T + Cc) * Aa ** 3 / 6 + (5 - 18 * T + T * T + 72 * Cc - 58 * EP2) * Aa ** 5 / 120);
  const y = fn + k0 * (M + N * t * (Aa * Aa / 2 + (5 - T + 9 * Cc + 4 * Cc * Cc) * Aa ** 4 / 24 + (61 - 58 * T + T * T + 600 * Cc - 330 * EP2) * Aa ** 6 / 720));
  return [x, y];
}
export const utmZone = (lon) => Math.min(60, Math.floor((lon + 180) / 6) + 1);
// UTM easting/northing of (lat, lon) in `zone` (its own zone by default); south uses the 10,000 km false northing
export function utm(lat, lon, zone = utmZone(lon), south = lat < 0) {
  return tmForward(lat, lon, zone * 6 - 183, { fn: south ? 1e7 : 0 });
}
// EPSG code of a UTM zone (WGS84): 326zz north, 327zz south
export const utmEpsg = (zone, south) => (south ? 32700 : 32600) + zone;

// MGRS 100 km square (the Sentinel-2 tile name, e.g. 10UEA) holding (lat, lon)
const COLS = ['ABCDEFGH', 'JKLMNPQR', 'STUVWXYZ'], ROWS = 'ABCDEFGHJKLMNPQRSTUV', BANDS = 'CDEFGHJKLMNPQRSTUVWX';
export function mgrsSquare(lat, lon, zone = utmZone(lon)) {
  const [e, n] = utm(lat, lon, zone);
  const band = BANDS[Math.max(0, Math.min(19, Math.floor((lat + 80) / 8)))];
  const col = COLS[(zone - 1) % 3][Math.floor(e / 1e5) - 1];
  const row = ROWS[(Math.floor(n / 1e5) + (zone % 2 === 0 ? 5 : 0)) % 20];
  return { zone, band, square: col + row, code: `${zone}${band}${col}${row}` };
}
// The Sentinel-2 granules a web-mercator box touches (sampled every `step` m and at the corners). Near a zone edge
// the neighbouring zone's granule counts too: the grid has no granule for the thin sliver at a zone's edge (11UKS
// at Sun Peaks, 0.1 deg inside zone 11, doesn't exist; zone 10's 10UGB covers it), so the bake got 25 % there.
export const ZONE_EDGE = 0.5;   // degrees
export function granulesFor(bbox, step = 20000) {
  const out = new Map();
  const nx = Math.max(1, Math.ceil((bbox[2] - bbox[0]) / step)), ny = Math.max(1, Math.ceil((bbox[3] - bbox[1]) / step));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const lat = latOf(bbox[1] + (bbox[3] - bbox[1]) * j / ny), lon = lonOf(bbox[0] + (bbox[2] - bbox[0]) * i / nx), z = utmZone(lon);
    const zones = [z];
    if (lon - (z * 6 - 186) < ZONE_EDGE && z > 1) zones.push(z - 1);
    if (z * 6 - 180 - lon < ZONE_EDGE && z < 60) zones.push(z + 1);
    for (const zz of zones) { const g = mgrsSquare(lat, lon, zz); out.set(g.code, g); }
  }
  return [...out.values()];
}
// summer months to look in (less snow and cloud, high sun): Jul-Sep north, Jan-Mar south
export const summer = (lat) => (lat >= 0 ? [7, 8, 9] : [1, 2, 3]);

// The image for one spot: its web-mercator box and pixel size. mpp is ground metres per pixel.
export function plan({ lat, lon, halfSize, mpp }) {
  const w = Math.max(1, Math.round((2 * halfSize) / mpp));
  return { bbox: spotBox(lat, lon, halfSize), w, h: w, mpp: (2 * halfSize) / w };
}

// does a source's region list ([[w, s, e, n], ...] in degrees; none = the world) reach the box?
export function reaches(src, bbox) {
  if (!src.regions) return true;
  const w = lonOf(bbox[0]), e = lonOf(bbox[2]), s = latOf(bbox[1]), n = latOf(bbox[3]);
  return src.regions.some(([a, b, c, d]) => w < c && e > a && s < d && n > b);
}
// the sources to try for a box, in registry order (national photos first, the worldwide fallback last)
export const sourcesFor = (sources, bbox) => sources.filter((s) => reaches(s, bbox));

// split a w x h image into chunks of at most `max` px a side, each with its exact box
export function chunks(bbox, w, h, max) {
  const out = [], nx = Math.ceil(w / max), ny = Math.ceil(h / max);
  const fx = (bbox[2] - bbox[0]) / w, fy = (bbox[3] - bbox[1]) / h;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const px = Math.round((i * w) / nx), py = Math.round((j * h) / ny), px2 = Math.round(((i + 1) * w) / nx), py2 = Math.round(((j + 1) * h) / ny);
    out.push({ px, py, w: px2 - px, h: py2 - py, bbox: [bbox[0] + px * fx, bbox[3] - py2 * fy, bbox[0] + px2 * fx, bbox[3] - py * fy] });
  }
  return out;
}

const fmt = (v) => Number(v.toFixed(3));
// the request URL for one chunk from an export-style source (ArcGIS ImageServer/MapServer or WMS)
export function exportUrl(src, bbox, w, h) {
  const bb = bbox.map(fmt).join(',');
  if (src.type === 'arcgis-image') return `${src.url}/exportImage?bbox=${bb}&bboxSR=3857&imageSR=3857&size=${w},${h}&format=png32&interpolation=RSP_BilinearInterpolation${src.bands ? `&bandIds=${src.bands}` : ''}&f=image`;
  if (src.type === 'arcgis-map') return `${src.url}/export?bbox=${bb}&bboxSR=3857&imageSR=3857&size=${w},${h}&format=png32&transparent=true&f=image`;
  if (src.type === 'wms') return src.url.replace('{bbox}', bb).replace('{w}', w).replace('{h}', h);
  throw new Error(`no export URL for ${src.type}`);
}
// XYZ sources: the zoom whose pixels are at least as fine as the image's, and the tiles covering the box
export function xyzPlan(src, bbox, w) {
  const want = (bbox[2] - bbox[0]) / w;   // mercator metres per pixel
  let z = Math.ceil(Math.log2(C / (256 * want)));
  z = Math.max(0, Math.min(src.maxZoom ?? 19, z));
  const s = C / 2 ** z;
  const x0 = Math.floor((bbox[0] + HALF) / s), x1 = Math.floor((bbox[2] + HALF - 1e-6) / s);
  const y0 = Math.floor((HALF - bbox[3]) / s), y1 = Math.floor((HALF - bbox[1] - 1e-6) / s);
  return { z, x0, y0, x1, y1, box: [x0 * s - HALF, HALF - (y1 + 1) * s, (x1 + 1) * s - HALF, HALF - y0 * s] };
}
export const xyzUrl = (src, z, x, y) => src.url.replace('{z}', z).replace('{x}', x).replace('{y}', y);

// the attribution/licence/source strings of the sources an image used, joined (sidecar fields)
export function credit(used) {
  const j = (k) => [...new Set(used.map((s) => s[k]))].join('; ');
  return { source: j('id'), licence: j('licence'), attribution: j('attribution') };
}

// Dirtline's photos per spot: near (the riding), mid (the resort and valley), far (the far view ring)
export const DIRTLINE_LEVELS = [
  { tag: 'far', halfSize: 64000, px: 2048 },
  { tag: 'mid', halfSize: 6000, px: 2048 },
  { tag: 'near', halfSize: 1500, px: 2048 },
];
export function dirtlineJobs(spots, levels = DIRTLINE_LEVELS) {
  const out = [];
  for (const s of spots) for (const l of levels) out.push({ id: `${s.id}-${l.tag}`, group: s.id, lat: s.lat, lon: s.lon, halfSize: l.halfSize, mpp: (2 * l.halfSize) / l.px });
  return out;
}
// the pixel size worth keeping once the sources that actually filled the photo are known (no finer than the
// finest of them: an upsampled 10 m Sentinel photo at 1.5 m is only bigger)
export const keepMpp = (mpp, used) => (used.length ? Math.max(mpp, Math.min(...used.map((s) => s.best || 0.3))) : mpp);
// a job is redundant when an image already made for its group contains it at the same or finer pixels
export function redundant(job, made) {
  return made.some((m) => m.group === job.group && m.bbox[0] <= job.bbox[0] && m.bbox[1] <= job.bbox[1] && m.bbox[2] >= job.bbox[2] && m.bbox[3] >= job.bbox[3] && m.mpp <= job.mpp * 1.01);
}
