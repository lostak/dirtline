// Baked imagery: a few georeferenced photos per spot (scripts/bake-imagery.mjs), cut into ground tiles here.
// Used by portal builds, where the imagery must be cleanly licensed and shipped with the game instead of
// streamed from a tile server. Each photo has a sidecar (shared with Kickline):
//   { v: 1, id, source, licence, attribution, crs: 'EPSG:3857', bbox: [xmin, ymin, xmax, ymax] (metres), w, h, mpp, date }
// mpp is ground metres per pixel at the centre latitude; the bbox is in web-mercator metres.
export const R = 6378137, C = 2 * Math.PI * R, HALF = C / 2;
const D = Math.PI / 180;
export const mercX = (lon) => lon * D * R;
export const mercY = (lat) => R * Math.log(Math.tan(Math.PI / 4 + lat * D / 2));
export const lonOf = (x) => x / R / D;
export const latOf = (y) => (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) / D;

// web-mercator box of XYZ tile (z, x, y): [xmin, ymin, xmax, ymax]
export function tileBox(z, x, y) {
  const s = C / 2 ** z;
  return [x * s - HALF, HALF - (y + 1) * s, (x + 1) * s - HALF, HALF - y * s];
}
// a square `half` ground metres each way round (lat, lon), in web-mercator metres
export function spotBox(lat, lon, half) {
  const h = half / Math.cos(lat * D), cx = mercX(lon), cy = mercY(lat);
  return [cx - h, cy - h, cx + h, cy + h];
}

// The part of image `im` ({ bbox, w, h }) inside box `b`, as drawImage source/destination rects onto an
// N x N canvas covering `b`, and the share of `b` it covers; null when they don't overlap.
export function cutRect(im, b, N) {
  const [x0, y0, x1, y1] = im.bbox;
  const ix0 = Math.max(b[0], x0), ix1 = Math.min(b[2], x1), iy0 = Math.max(b[1], y0), iy1 = Math.min(b[3], y1);
  if (!(ix1 > ix0 && iy1 > iy0)) return null;
  const iw = x1 - x0, ih = y1 - y0, tw = b[2] - b[0], th = b[3] - b[1];
  return {
    sx: (ix0 - x0) / iw * im.w, sy: (y1 - iy1) / ih * im.h, sw: (ix1 - ix0) / iw * im.w, sh: (iy1 - iy0) / ih * im.h,
    dx: (ix0 - b[0]) / tw * N, dy: (b[3] - iy1) / th * N, dw: (ix1 - ix0) / tw * N, dh: (iy1 - iy0) / th * N,
    cover: ((ix1 - ix0) * (iy1 - iy0)) / (tw * th),
  };
}

// What to draw for box `b` on an N x N canvas: the images that overlap it, finest last (drawn on top).
// Coarser images under one that already covers the whole box are left out. cover = share of the box that
// gets imagery (the photos of a spot are nested squares, so the widest overlap is the union).
export function cutsFor(list, b, N) {
  const hits = [];
  for (const im of list || []) { const r = cutRect(im, b, N); if (r) hits.push({ im, r }); }
  hits.sort((a, c) => a.im.mpp - c.im.mpp);
  const out = [];
  let cover = 0;
  for (const h of hits) {
    out.push(h); cover = Math.max(cover, h.r.cover);
    if (h.r.cover > 0.9999) break;
  }
  out.reverse();
  return { cuts: out.map(({ im, r }) => ({ url: im.url, ...r })), cover };
}

// the attributions of the photos that reach within `reach` m of (lat, lon), each once
export function creditsAt(list, lat, lon, reach = 0) {
  const b = spotBox(lat, lon, reach), seen = new Set();
  for (const im of list || []) if (cutRect(im, b, 1) || inBox(im.bbox, mercX(lon), mercY(lat))) for (const a of String(im.attribution || '').split('; ')) if (a) seen.add(a);
  return [...seen];
}
const inBox = (bb, x, y) => x >= bb[0] && x <= bb[2] && y >= bb[1] && y <= bb[3];

// the photo list from an index ({ v, images: [sidecar + file] }), with URLs resolved against `base`
export function bakedList(index, base) {
  if (!index || index.v !== 1 || !Array.isArray(index.images)) return [];
  return index.images.filter((m) => m && m.crs === 'EPSG:3857' && Array.isArray(m.bbox) && m.bbox.length === 4 && m.w > 0 && m.h > 0 && m.file)
    .map((m) => ({ ...m, url: new URL(m.file, base).href }));
}
