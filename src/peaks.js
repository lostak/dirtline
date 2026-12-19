// Named summits on the horizon. OpenFreeMap's mountain_peak layer (z10, one tile is ~25-40 km across) gives every
// named peak around the park with its height; each one gets a small label on the skyline, with its height and how
// far away it is, shown only while the summit itself is in sight (the ridge in front hides it) and never on top of
// another label. Everything that decides where and whether a label shows is pure and tested; PeakLabels draws it.
import * as THREE from '../vendor/three.module.min.js';
import { pxToLat, pxToLon, latToPx, lonToPx } from './geo.js';

export const PEAKS = {
  Z: 10,            // tile zoom the peaks come from
  RADIUS: 24000,    // m: peaks loaded this far out
  NEAR: 350,        // m: closer than this you're on it, no label
  FAR: 12000,       // m: farther than this the haze has the mountain (scene.js HAZE_EDGE 14 km is fully washed out)
  FADE: 8000,       // m: labels fade from here out to FAR, as the summit itself does
  REACH_MAX: 40000, // m: with the far view, summits are named out to here (RADIUS_FAR loads them)
  RADIUS_FAR: 42000,
  PLACE_FAR: 9000,  // m: towns and lakes sit on the valley floor, under the thickest haze: they go sooner
  MAX: 9,           // labels on screen at once (phones: 5)
  MAX_PHONE: 5,
  LIFT: 6,          // m: the label's foot sits this far above the summit
  STEPS: 48,        // terrain samples along a sight line (squared spacing: 4 m apart at the eye, ~250 m at 6 km)
  CLEAR: 0.5,       // m: terrain must stay this far below the sight line to hide nothing...
  CLEAR_ANG: 0.0017, // ...plus this much per metre out (0.1 degree: a summit peeking over a ridge by less isn't really in sight)
  CHECKS: 3,        // sight lines tested per frame (each peak is re-checked every few frames)
  NEAR_BLOCK: 140,  // m: trees and walls this close to the eye are tested along the sight line too
  BLOCK_STEP: 1,    // m between those tests near the eye (4% of the distance farther out)
  MERGE: 250,       // m: two entries this close with the same name are one peak
};

const KEEP = new Set(['peak', 'volcano']);

// Which z10 tiles to fetch for a radius around a point.
export function peakTiles(lat, lon, radius = PEAKS.RADIUS, z = PEAKS.Z) {
  const mpp = (2 * Math.PI * 6378137 * Math.cos((lat * Math.PI) / 180)) / (256 * 2 ** z), r = radius / mpp;
  const px = lonToPx(lon, z), py = latToPx(lat, z), out = [];
  for (let ty = Math.floor((py - r) / 256); ty <= Math.floor((py + r) / 256); ty++)
    for (let tx = Math.floor((px - r) / 256); tx <= Math.floor((px + r) / 256); tx++) out.push({ z, x: tx, y: ty });
  return out;
}

// Towns, villages and lakes label the valleys the same way (the place and water_name layers of the same tiles).
const PLACES = new Set(['city', 'town', 'village', 'hamlet']);
export function placesFromTile(layers, z, tx, ty, frame) {
  const out = [];
  for (const [layer, kind] of [['place', 'place'], ['water_name', 'lake']]) {
    const L = layers[layer];
    if (!L) continue;
    const E = L.extent || 4096;
    for (const f of L.features) {
      const t = f.tags || {}, p = f.geom && f.geom[0] && f.geom[0][0];
      const name = String(t['name:latin'] || t.name || t.name_en || t.name_int || '').trim();
      if (!p || !name || f.type !== 1) continue;
      if (kind === 'place' ? !PLACES.has(t.class) : t.class !== 'lake') continue;
      const l = frame.toLocal(pxToLat((ty + p[1] / E) * 256, z), pxToLon((tx + p[0] / E) * 256, z));
      out.push({ name, ele: null, x: l.x, z: l.z, rank: Number(t.rank) || 9, kind, cls: t.class || kind });
    }
  }
  return out;
}

// Named peaks in a decoded tile, in local metres: { name, ele, x, z, rank, kind: 'peak' }.
export function peaksFromTile(layers, z, tx, ty, frame) {
  const L = layers.mountain_peak, out = [];
  if (!L) return out;
  const E = L.extent || 4096;
  for (const f of L.features) {
    const t = f.tags || {}, p = f.geom && f.geom[0] && f.geom[0][0];
    const name = String(t['name:latin'] || t.name || t.name_en || t.name_int || '').trim();
    if (!p || !name || (t.class && !KEEP.has(t.class))) continue;
    const l = frame.toLocal(pxToLat((ty + p[1] / E) * 256, z), pxToLon((tx + p[0] / E) * 256, z));
    const ele = Number(t.ele);
    out.push({ name, ele: Number.isFinite(ele) && ele > -500 && ele < 9000 ? ele : null, x: l.x, z: l.z, rank: Number(t.rank) || 9, kind: 'peak' });
  }
  return out;
}

// The same peak comes in from neighbouring tiles: keep one, with a height if either has it.
export function mergePeaks(list, gap = PEAKS.MERGE) {
  const out = [];
  for (const p of list) {
    const q = out.find((o) => o.name === p.name && (o.kind || 'peak') === (p.kind || 'peak') && Math.hypot(o.x - p.x, o.z - p.z) < gap);
    if (!q) { out.push({ ...p }); continue; }
    if (q.ele == null && p.ele != null) q.ele = p.ele;
    q.rank = Math.min(q.rank, p.rank);
  }
  return out;
}

// Can the eye see the summit? Samples the ground along the line, densely near the eye (a knoll 60 m away hides
// as much sky as a ridge 6 km away) and sparser farther out; null heights (no data yet) hide nothing.
// The last few percent are skipped: that's the summit's own slope.
export function inSight(h, ex, ey, ez, px, py, pz, steps = PEAKS.STEPS, clear = PEAKS.CLEAR, ang = PEAKS.CLEAR_ANG) {
  const L = Math.hypot(px - ex, pz - ez);
  for (let i = 1; i <= steps; i++) {
    const t = (i / steps) ** 2 * 0.96;
    const g = h(ex + (px - ex) * t, ez + (pz - ez) * t);
    if (g != null && g > ey + (py - ey) * t - clear - ang * t * L) return false;
  }
  return true;
}

// Trees and buildings near the eye: the first stretch of the sight line, every few metres.
export function nearClear(block, ex, ey, ez, px, py, pz, reach = PEAKS.NEAR_BLOCK, step = PEAKS.BLOCK_STEP) {
  const L = Math.hypot(px - ex, py - ey, pz - ez);
  if (!block || !(L > 0)) return true;
  // 1 m apart at the eye, widening farther out: a line that only grazes a crown still finds it
  const end = Math.min(reach, L * 0.9);
  for (let d = step; d <= end; d += Math.max(step, d * 0.04)) { const t = d / L; if (block(ex + (px - ex) * t, ey + (py - ey) * t, ez + (pz - ez) * t)) return false; }
  return true;
}

// Does a label box (x centre, y foot) touch any of the rects (HUD panels)?
export function overlapsAny(b, rects, pad = 6) {
  for (const r of rects) if (b.x + b.w / 2 + pad > r.left && b.x - b.w / 2 - pad < r.right && b.y + pad > r.top && b.y - b.h - pad < r.bottom) return true;
  return false;
}

// How strongly a label shows at distance d: full near, fading with the haze to 0.45 at FAR.
export const peakFade = (d, far = PEAKS.FAR) => { d *= PEAKS.FAR / far; const t = Math.min(1, Math.max(0, (d - PEAKS.FADE) / (PEAKS.FAR - PEAKS.FADE))); return 1 - 0.55 * t * t * (3 - 2 * t); };

// Which labels go first: high, important and near beats low and far; towns rank like a mid-size summit, then
// villages and lakes, hamlets only when close.
const PLACE_SCORE = { city: 1300, town: 1150, village: 950, hamlet: 700, lake: 900 };
export const peakScore = (p, d) => (p.kind && p.kind !== 'peak' ? PLACE_SCORE[p.cls] || 800 : (p.ele || 0) * 0.5 - p.rank * 40) - d * 0.04;

// How far out a label can show: summits stand out of the haze, valley towns and lakes sink into it.
// reach: how far labels go at all (PEAKS.FAR; farther with the far view, src/farview.js, which pushes the haze out).
export const labelFar = (p, reach = PEAKS.FAR) => (p.kind && p.kind !== 'peak' ? Math.min(PEAKS.PLACE_FAR, reach) : reach);
// label reach for a haze edge: a summit needs to stand clear of the haze to be worth naming
export const labelReach = (edge) => Math.max(PEAKS.FAR, Math.min(PEAKS.REACH_MAX, edge * 0.6));

// Greedy placement: best first, each label kept only if it overlaps none already kept. Boxes are { x, y, w, h }
// with x at the label's centre and y at its foot; returns the kept indices.
export function declutter(boxes, max, pad = 4) {
  const order = boxes.map((b, i) => i).sort((a, b) => boxes[b].score - boxes[a].score), kept = [];
  for (const i of order) {
    if (kept.length >= max) break;
    const a = boxes[i];
    const hit = kept.some((k) => { const b = boxes[k]; return Math.abs(a.x - b.x) * 2 < a.w + b.w + pad * 2 && Math.abs((a.y - a.h / 2) - (b.y - b.h / 2)) * 2 < a.h + b.h + pad * 2; });
    if (!hit) kept.push(i);
  }
  return kept;
}

// Summits, towns and lakes for the trail map: those on screen, best first, none on top of another.
// toScreen(x, z) -> [sx, sy]. avoid: the map's own panels (header, key) as { left, right, top, bottom }.
export function mapPeaks(peaks, toScreen, W, H, max = 24, avoid = []) {
  const boxes = [], who = [];
  for (const p of peaks) {
    const [sx, sy] = toScreen(p.x, p.z);
    if (sx < 0 || sy < 0 || sx > W || sy > H - 34) continue;   // its name and height hang below the mark
    // the box runs from just above the mark (sy - 8) to under the height line (sy + 34)
    const box = { x: sx, y: sy + 34, w: 16 + p.name.length * 6.6, h: 42, score: peakScore(p, 0) };
    if (sx - box.w / 2 < 2 || sx + box.w / 2 > W - 2 || (avoid.length && overlapsAny(box, avoid, 2))) continue;   // no name cut by the edge
    boxes.push(box); who.push({ p, sx, sy });
  }
  return declutter(boxes, max, 2).map((i) => who[i]);
}

export async function loadPeaks(lat, lon, frame, { template, fetch: get, decode, radius = PEAKS.RADIUS }) {
  const tpl = await template(), all = [];
  await Promise.all(peakTiles(lat, lon, radius).map(async (t) => {
    try {
      const r = await get(tpl.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y));
      if (!r.ok) return;
      const layers = decode(new Uint8Array(await r.arrayBuffer()), new Set(['mountain_peak', 'place', 'water_name']));
      all.push(...peaksFromTile(layers, t.z, t.x, t.y, frame), ...placesFromTile(layers, t.z, t.x, t.y, frame));
    } catch { /* one tile missing: the rest still label */ }
  }));
  // hamlets only near the park: there are hundreds in a busy valley
  return mergePeaks(all).filter((p) => Math.hypot(p.x, p.z) < (p.cls === 'hamlet' ? radius / 3 : radius));
}

// ---- drawing: DOM labels over the canvas (crisp text, no draw calls) ----
export class PeakLabels {
  constructor(el) {
    this.el = el; this.v = new THREE.Vector3(); this.peaks = []; this.i = 0; this.on = true; this.reach = PEAKS.FAR;
  }
  set(peaks) {
    this.clear();
    this.peaks = peaks.map((p) => ({ ...p, y: null, seen: false, checked: false, tag: null, shown: false }));
  }
  clear() { for (const p of this.peaks) if (p.tag) p.tag.remove(); this.peaks = []; }
  hideAll() { for (const p of this.peaks) if (p.tag && p.shown) { p.tag.classList.remove('on'); p.shown = false; } }
  // ground(x, z): far ground height or null; fmt(ele, dist): the label's second line;
  // block(x, y, z): a tree crown or wall there (near the eye only); avoid: screen rects labels stay off (HUD)
  update(cam, ground, W, H, fmt, phone, block = null, avoid = []) {
    if (!this.on || !this.peaks.length) { this.hideAll(); return; }
    const ex = cam.position.x, ey = cam.position.y, ez = cam.position.z;
    // a few sight lines per frame, round robin over the peaks that could show (in range, not behind the camera):
    // the rest are ruled out for free, so a summit in view is re-checked every few frames, not every few dozen
    cam.getWorldDirection(this.v);
    const fx = this.v.x, fz = this.v.z, fl = Math.hypot(fx, fz) || 1;
    for (let k = 0, tried = 0; k < PEAKS.CHECKS && tried < this.peaks.length; tried++) {
      const p = this.peaks[this.i++ % this.peaks.length];
      const dx = p.x - ex, dz = p.z - ez, d = Math.hypot(dx, dz);
      if (d <= PEAKS.NEAR || d >= labelFar(p, this.reach) || (dx * fx + dz * fz) / (fl * d) < -0.2) { p.seen = false; continue; }
      const g = ground(p.x, p.z);
      if (g == null) { p.seen = false; continue; }
      p.y = g; k++;
      p.seen = inSight(ground, ex, ey, ez, p.x, g + 2, p.z) && nearClear(block, ex, ey, ez, p.x, g + PEAKS.LIFT, p.z);
      p.checked = true;
    }
    const boxes = [], who = [];
    for (const p of this.peaks) {
      if (!p.seen) continue;
      this.v.set(p.x, p.y + PEAKS.LIFT, p.z).project(cam);
      if (this.v.z >= 1 || Math.abs(this.v.x) > 1 || this.v.y > 0.97 || this.v.y < -0.2) continue;
      const d = Math.hypot(p.x - ex, p.z - ez);
      const w = (phone ? 8 + p.name.length * 6.4 : 12 + p.name.length * 7.2) * (p.kind === 'place' ? 1.18 : 1);   // towns: spaced capitals
      const box = { x: (this.v.x * 0.5 + 0.5) * W, y: (-this.v.y * 0.5 + 0.5) * H, w, h: phone ? 34 : 40, score: peakScore(p, d), d };
      if (avoid.length && overlapsAny(box, avoid)) continue;
      boxes.push(box); who.push(p);
    }
    const keep = new Set(declutter(boxes, phone ? PEAKS.MAX_PHONE : PEAKS.MAX).map((i) => who[i]));
    for (let i = 0; i < who.length; i++) {
      const p = who[i], b = boxes[i];
      if (!keep.has(p)) continue;
      if (!p.tag) {
        p.tag = document.createElement('div'); p.tag.className = p.kind && p.kind !== 'peak' ? `ptag ${p.kind}` : 'ptag';
        p.tag.innerHTML = '<b></b><span></span><i></i>'; p.tag.firstChild.textContent = p.name;
        this.el.appendChild(p.tag);
      }
      const line = fmt(p.ele, b.d, p);
      if (p.tag.dataset.l !== line) { p.tag.dataset.l = line; p.tag.children[1].textContent = line; }
      p.tag.style.transform = `translate(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px) translate(-50%, -100%)`;
      const f = peakFade(b.d, labelFar(p, this.reach)).toFixed(2);
      if (p.tag.dataset.f !== f) { p.tag.dataset.f = f; p.tag.style.setProperty('--f', f); }
      if (!p.shown) { p.tag.classList.add('on'); p.shown = true; }
    }
    for (const p of this.peaks) if (p.shown && !keep.has(p)) { p.tag.classList.remove('on'); p.shown = false; }
  }
}
