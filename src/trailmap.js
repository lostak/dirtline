// Full-screen trail map: every mapped trail coloured by difficulty, lifts, and you.
// Drag to pan, wheel or pinch to zoom, tap to go there (a trail or a lift is picked first, with where on it you tapped).
import { DIFF } from './trails.js';
import { mapPeaks } from './peaks.js';
import { closestOnSeg, tileRect, lonToPx, latToPx } from './geo.js';
import { latOf, lonOf } from './baked.js';
import { RELIEF, contours, fallLines, heightsOf, shades, stepAt } from './relief.js';
import { pen } from './pen.js';
import { scaleBar } from './measure.js';

export const trailColor = (t) => (t.kind === 'mtb'
  ? (t.diff >= 0 ? (t.diff >= 2 ? (t.diff === 4 ? '#ff7a2f' : '#f2efe8') : DIFF[t.diff].color) : '#d9b38c')
  : t.kind === 'run' ? 'rgba(255,255,255,.28)' : t.kind === 'track' ? 'rgba(200,200,200,.45)' : 'rgba(214,190,160,.6)');

// Nearest route or lift to a point (metres), within maxD.
export function pickAt(routes, lifts, x, z, maxD) {
  let best = null, bd = maxD * maxD;
  const test = (item, pts, kind) => {
    for (let i = 1; i < pts.length; i++) {
      const c = closestOnSeg(x, z, pts[i - 1].x, pts[i - 1].z, pts[i].x, pts[i].z);
      // bike trails win ties against paths and runs
      const d2 = c.d2 * (kind === 'mtb' ? 0.6 : 1);
      if (d2 < bd) { bd = d2; best = { item, kind, x: c.x, z: c.z }; }
    }
  };
  for (const r of routes) test(r, r.pts, r.kind === 'lift' ? 'lift' : r.kind);
  for (const l of lifts) if (l.rideable) test(l, l.pts, 'lift');
  return best;
}

const HOLD = 550;
// a railway as maps have it: a line with a tick across every TICK px. l: one of src/railway.js's, px: m a pixel
export const TICK = 9;
export function railTicks(l, view, px, every = TICK * px, half = 3 * px) {
  const out = []; let on = 0;
  for (let i = 1; i < l.n; i++) {
    const ax = l.x[i - 1], az = l.z[i - 1], dx = l.x[i] - ax, dz = l.z[i] - az, L = Math.hypot(dx, dz); if (!L) continue;
    for (; on < L; on += every) { const x = ax + dx * on / L, z = az + dz * on / L; if (x > view.x0 && x < view.x1 && z > view.z0 && z < view.z1) out.push([x - dz / L * half, z + dx / L * half, x + dz / L * half, z - dx / L * half]); }
    on -= L;
  }
  return out;
}
function railway(g, l, view, px) {
  g.setLineDash([]); g.lineCap = 'butt'; g.strokeStyle = '#a9b3ba'; g.lineWidth = 1.5 * px; g.beginPath(); for (let i = 0; i < l.n; i++) { if (i) g.lineTo(l.x[i], l.z[i]); else g.moveTo(l.x[i], l.z[i]); }
  for (const [a, b, c, d] of railTicks(l, view, px)) { g.moveTo(a, b); g.lineTo(c, d); } g.stroke(); g.lineCap = 'round';
}
// the drops (src/drops.js) once you look closely: a small triangle that points down the hill, its base on the edge
export const DROPS_FROM = 0.16;   // px a metre
export const dropMark = (f, px) => { const w = 5 * px, n = 8 * px, a = f.run - f.len / 2, x = f.x + f.dx * a, z = f.z + f.dz * a; return [[x - f.dz * w, z + f.dx * w], [x + f.dz * w, z - f.dx * w], [x + f.dx * n, z + f.dz * n]]; };

// an eye, s wide to each side, filled or only its outline, where the pen stands
export function eyeMark(g, s, full) {
  g.lineJoin = 'round'; const lid = () => { g.beginPath(); g.moveTo(-s, 0); g.quadraticCurveTo(0, -s * 1.25, s, 0); g.quadraticCurveTo(0, s * 1.25, -s, 0); g.closePath(); };
  lid(); g.lineWidth = s * 0.55; g.strokeStyle = 'rgba(8,14,12,.9)'; g.stroke(); g.fillStyle = full ? '#8fe0ff' : 'rgba(8,14,12,.9)'; g.fill(); g.lineWidth = s * 0.2; g.strokeStyle = '#8fe0ff'; g.stroke();
  g.beginPath(); g.arc(0, 0, s * 0.3, 0, 7); g.fillStyle = full ? '#0c1411' : '#8fe0ff'; g.fill();
}
export class TrailMap {
  constructor(root, canvas, { onPick, onHold } = {}) {
    this.root = root; this.cv = canvas; this.g = canvas.getContext('2d'); canvas.addEventListener('contextrestored', () => { this.land = null; if (this.isOpen) this.draw(); });   // (emptied when the graphics crashed)
    this.onPick = onPick; this.onHold = onHold; this.holdT = 0; this.held = false;   // (HOLD ms on one spot, without moving: not a tap)
    this.cx = 0; this.cz = 0; this.scale = 0.25; this.ptrs = new Map(); this.sel = null; this.imgs = new Map();
    canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); if (!this.ptrs.size) this.pinched = false; this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }); if (this.ptrs.size > 1) this.pinched = true; clearTimeout(this.holdT); this.held = false;
      if (this.pen) { if (this.ptrs.size === 1 && e.button === 0) { this.penDown = e.pointerId; this.pen.start(...this.toWorld(e.clientX, e.clientY)); } else if (this.penDown != null) this.lift(); return; }
      if (this.onHold && this.ptrs.size === 1) this.holdT = setTimeout(() => { this.held = true; const [x, z] = this.toWorld(e.clientX, e.clientY); this.onHold({ x, z }); }, HOLD); });
    canvas.addEventListener('pointermove', (e) => {
      const p = this.ptrs.get(e.pointerId); if (!p) return; if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) >= 8) clearTimeout(this.holdT);
      if (this.pen && this.penDown === e.pointerId) { for (const q of e.getCoalescedEvents?.() || [e]) this.pen.move(...this.toWorld(q.clientX, q.clientY)); p.x = e.clientX; p.y = e.clientY; this.draw(); return; }
      if (this.ptrs.size === 1) { this.cx -= (e.clientX - p.x) / this.scale; this.cz -= (e.clientY - p.y) / this.scale; }
      else if (this.ptrs.size === 2) {
        const [a, b] = [...this.ptrs.values()], other = a === p ? b : a;
        this.cx -= (e.clientX - p.x) / 2 / this.scale; this.cz -= (e.clientY - p.y) / 2 / this.scale;   // (two fingers move it too)
        const d0 = Math.hypot(p.x - other.x, p.y - other.y), d1 = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        if (d0 > 10) this.zoomAt((e.clientX + other.x) / 2, (e.clientY + other.y) / 2, d1 / d0);
      }
      p.x = e.clientX; p.y = e.clientY; this.draw();
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    const up = (e) => {
      const p = this.ptrs.get(e.pointerId); this.ptrs.delete(e.pointerId); clearTimeout(this.holdT); if (this.pen) { if (this.penDown === e.pointerId) { this.penDown = null; this.pen.end(); this.draw(); } return; }
      if (p && !this.held && this.ptrs.size === 0 && !this.pinched && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 8) this.tap(e.clientX, e.clientY);
    };
    canvas.addEventListener('pointerup', up);   // (the last finger of a pinch is no tap)
    canvas.addEventListener('pointercancel', (e) => { clearTimeout(this.holdT); this.ptrs.delete(e.pointerId); if (this.pen && this.penDown === e.pointerId) { this.penDown = null; this.pen.drop(); } });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); this.draw(); }, { passive: false });
    addEventListener('resize', () => { if (this.isOpen) this.draw(); });
  }
  get isOpen() { return !this.root.classList.contains('hide'); }
  open({ routes, lifts, trails, bike, run, frame, imagery, baked = null, ridden = null, others = [], peaks = [], fmtAlt = (m) => `${Math.round(m)} m`, imperial = false, limit = 0, height = null, rails = [], drops = [], views = [] }) {
    Object.assign(this, { routes, lifts, trails, bike, run, frame, imagery, baked, ridden, others, peaks, fmtAlt, imperial, limit, height, rails, drops, views }); this.land = null; this.pen = null; this.penDown = null;
    this.cx = bike.p.x; this.cz = bike.p.z; this.sel = null;
    this.root.classList.remove('hide');
    this.draw();
  }
  close() { this.root.classList.add('hide'); this.sel = null; if (this.onClose) this.onClose(); }
  // the pen a trail is drawn with (src/maker.js), or null: start(x, z), move(x, z), end(), drop() (that stroke was none), line: what is drawn, tone(i): its colour from point i on.
  // One finger draws then, two move the map; with a mouse the right button moves it
  // a second finger comes down: the first drew nothing yet (two fingers never land at once), or its stroke ends here
  lift() { const p = this.ptrs.get(this.penDown); this.penDown = null; if (p && Math.hypot(p.x - p.x0, p.y - p.y0) < 24) this.pen.drop(); else this.pen.end(); this.draw(); }
  hold(pen) { this.pen = pen; this.penDown = null; this.sel = null; this.draw(); }
  toScreen(x, z) { const r = this.cv.getBoundingClientRect(); return [r.width / 2 + (x - this.cx) * this.scale, r.height / 2 + (z - this.cz) * this.scale]; }
  toWorld(sx, sy) { const r = this.cv.getBoundingClientRect(); return [this.cx + (sx - r.left - r.width / 2) / this.scale, this.cz + (sy - r.top - r.height / 2) / this.scale]; }
  zoomAt(sx, sy, k) {
    const [wx, wz] = this.toWorld(sx, sy);
    this.scale = Math.min(4, Math.max(0.04, this.scale * k));
    const [wx2, wz2] = this.toWorld(sx, sy);
    this.cx += wx - wx2; this.cz += wz - wz2;
  }
  tap(sx, sy) {
    const [x, z] = this.toWorld(sx, sy);
    this.sel = pickAt(this.routes, this.lifts, x, z, 16 / this.scale);
    this.draw();
    const s = this.sel, at = s && s.kind !== 'lift' ? { x: s.x, z: s.z } : { x, z };   // on a trail: on its line
    if (this.onPick) this.onPick(s, at);
  }
  // baked spot photos (portal imagery): drawn whole, coarse first, each over its own rectangle
  bakedUnderlay(g) {
    const f = this.frame;
    for (const im of [...this.baked].sort((a, b) => b.mpp - a.mpp)) {
      let el = this.imgs.get(im.url);
      if (!el) {
        el = new Image(); el.src = im.url; this.imgs.set(im.url, el);
        el.onload = () => { if (this.isOpen && !this.redraw) this.redraw = requestAnimationFrame(() => { this.redraw = 0; this.draw(); }); };
      }
      if (!el.complete || !el.naturalWidth) continue;
      const r = bakedRect(f, im);
      g.drawImage(el, r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0);
    }
  }
  underlay(g, view) {
    if (this.baked) { this.bakedUnderlay(g); g.fillStyle = 'rgba(10,18,15,.55)'; g.fillRect(view.x0, view.z0, view.x1 - view.x0, view.z1 - view.z0); return; }
    const f = this.frame, lat = f.lat0;
    const z = Math.max(10, Math.min(this.imagery.max || 17, Math.floor(Math.log2((40075016 * Math.cos(lat * Math.PI / 180) * this.scale) / 300))));
    const nw = f.toGeo(view.x0, view.z0), se = f.toGeo(view.x1, view.z1);
    const tx0 = Math.floor(lonToPx(nw.lon, z) / 256), tx1 = Math.floor(lonToPx(se.lon, z) / 256);
    const ty0 = Math.floor(latToPx(nw.lat, z) / 256), ty1 = Math.floor(latToPx(se.lat, z) / 256);
    if ((tx1 - tx0 + 1) * (ty1 - ty0 + 1) > 80) return;
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const url = this.imagery.url.replace('{z}', z).replace('{x}', tx).replace('{y}', ty);
      let im = this.imgs.get(url);
      if (!im) {
        if (this.imgs.size > 400) this.imgs.clear();
        im = new Image(); im.crossOrigin = 'anonymous'; im.src = url; this.imgs.set(url, im);
        im.onload = () => { if (this.isOpen && !this.redraw) this.redraw = requestAnimationFrame(() => { this.redraw = 0; this.draw(); }); };
      }
      if (!im.complete || !im.naturalWidth) continue;
      const r = tileRect(f, z, tx, ty);
      g.drawImage(im, r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0);
    }
    g.fillStyle = 'rgba(10,18,15,.55)'; g.fillRect(view.x0, view.z0, view.x1 - view.x0, view.z1 - view.z0);
  }
  // slopes and height lines (src/relief.js), kept until the view has left what they were worked out for
  relief(g, view) {
    if (!this.height) return; const w = view.x1 - view.x0, d = view.z1 - view.z0, R = this.land, M = RELIEF.MARGIN;
    if (!R || R.of !== this.height || this.scale / R.scale > 1.35 || R.scale / this.scale > 1.2 || view.x0 < R.x0 || view.z0 < R.z0 || view.x1 > R.x1 || view.z1 > R.z1) {
      const cell = RELIEF.CELL / this.scale, x0 = view.x0 - w * M, z0 = view.z0 - d * M, nx = Math.ceil(w * (1 + 2 * M) / cell) + 1, nz = Math.ceil(d * (1 + 2 * M) / cell) + 1, h = heightsOf(this.height, x0, z0, cell, nx, nz), step = stepAt(this.scale), thin = new Path2D(), bold = new Path2D();
      contours(h, nx, nz, x0, z0, cell, step, (a, b, c, e, strong) => { const p = strong ? bold : thin; p.moveTo(a, b); p.lineTo(c, e); });
      const cv = document.createElement('canvas'); cv.width = nx; cv.height = nz; const q = pen(cv), im = q.createImageData(nx, nz); shades(h, nx, nz, cell, im.data); q.putImageData(im, 0, 0);
      this.land = { of: this.height, scale: this.scale, x0, z0, x1: x0 + (nx - 1) * cell, z1: z0 + (nz - 1) * cell, cell, nx, nz, cv, thin, bold, step, h };
    }
    const L = this.land, px = 1 / this.scale; g.imageSmoothingEnabled = true; g.drawImage(L.cv, L.x0 - L.cell / 2, L.z0 - L.cell / 2, L.nx * L.cell, L.nz * L.cell);
    g.lineWidth = 0.8 * px; g.strokeStyle = 'rgba(240,225,195,.2)'; g.stroke(L.thin); g.lineWidth = 1.2 * px; g.strokeStyle = 'rgba(240,225,195,.36)'; g.stroke(L.bold);
    if (!this.pen) return; const s = 7 * px;   // small arrows down the hill, longer where it is steep
    if (!L.arrows) { const p = L.arrows = new Path2D(); fallLines(L.h, L.nx, L.nz, L.x0, L.z0, L.cell, 6, (x, z, a, b, k) => { const n = s * (0.7 + Math.min(1, k * 1.6)), u = x + a * n, v = z + b * n, w = s * 0.55; p.moveTo(x - a * n, z - b * n); p.lineTo(u, v); p.moveTo(u - a * w - b * w, v - b * w + a * w); p.lineTo(u, v); p.lineTo(u - a * w + b * w, v - b * w - a * w); }); }
    g.lineWidth = 1.6 * px; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = 'rgba(255,255,255,.42)'; g.stroke(L.arrows);
  }
  // the trail being drawn: its colours say how steep it is, and where it climbs
  // a piece that is put on a line (src/pieces.js)
  mark(g, px, m) {
    const near = Math.max(0.42, Math.min(1, this.scale * 1.3)), k = px * (m.held ? 1.45 : near), I = (this.icons ||= new Map()); let p = I.get(m.icon); if (!p) I.set(m.icon, p = new Path2D(m.icon)); g.save(); g.translate(m.x, m.z); g.scale(k, k); g.fillStyle = m.held ? '#ff7a2f' : '#f4f1e6'; g.strokeStyle = '#0c1411'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 12, 0, 7); g.fill(); g.stroke(); if (near > 0.6 || m.held) { g.scale(0.72, 0.72); g.translate(-12, -12.5); g.lineWidth = 2.6; g.stroke(p); } g.restore();
  }
  // what a friend is drawing just now (src/planning.js): in their colour, with what is on it, and who it is
  planned(g, px, p) {
    const P = p.pts, a = P[0], e = P[P.length - 1]; g.save(); g.globalAlpha = this.pen && this.pen.line.length ? 0.55 : 1; g.lineCap = g.lineJoin = 'round'; for (const [w, c] of [[9, 'rgba(8,14,12,.9)'], [5, p.color]]) { g.strokeStyle = c; g.lineWidth = w * px; g.beginPath(); P.forEach((q, i) => (i ? g.lineTo(q.x, q.z) : g.moveTo(q.x, q.z))); g.stroke(); }
    for (const [q, r, c] of [[a, 6, '#fff'], [e, 6, p.color]]) { g.fillStyle = c; g.strokeStyle = '#0c1411'; g.lineWidth = 2.5 * px; g.beginPath(); g.arc(q.x, q.z, r * px, 0, 7); g.fill(); g.stroke(); }
    for (const m of p.marks) this.mark(g, px, m);
    g.font = `600 ${12 * px}px Inter, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3 * px; g.strokeStyle = 'rgba(8,14,12,.85)'; g.fillStyle = '#fff'; g.strokeText(p.name, a.x, a.z - 16 * px); g.fillText(p.name, a.x, a.z - 16 * px); g.restore();
  }
  penned(g, px) {
    const P = this.pen.line; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = 'rgba(8,14,12,.9)'; g.lineWidth = 9 * px; g.beginPath(); P.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z))); g.stroke(); g.lineWidth = 5 * px;
    for (let i = 0; i + 1 < P.length;) { const c = this.pen.tone(i); g.strokeStyle = c; g.beginPath(); g.moveTo(P[i].x, P[i].z); do { i++; g.lineTo(P[i].x, P[i].z); } while (i + 1 < P.length && this.pen.tone(i) === c); g.stroke(); }
    const e = P[P.length - 1]; for (const [p, r, c] of [[P[0], 7, '#fff'], [e, 7, '#ff7a2f']]) { g.fillStyle = c; g.strokeStyle = '#0c1411'; g.lineWidth = 2.5 * px; g.beginPath(); g.arc(p.x, p.z, r * px, 0, 7); g.fill(); g.stroke(); }
    for (const m of this.pen.marks ? this.pen.marks() : []) this.mark(g, px, m);
    const w = this.pen.where; if (w) { g.strokeStyle = '#ff4d4d'; g.lineWidth = 3 * px; g.beginPath(); g.arc(w.x, w.z, 16 * px, 0, 7); g.stroke(); }   // what is in the way
  }
  draw() {
    const cv = this.cv, g = this.g, dpr = Math.min(2, devicePixelRatio || 1), r = cv.getBoundingClientRect();
    if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#0d1713'; g.fillRect(0, 0, r.width, r.height);
    g.save();
    g.translate(r.width / 2, r.height / 2); g.scale(this.scale, this.scale); g.translate(-this.cx, -this.cz);
    const px = 1 / this.scale, view = { x0: this.cx - r.width / 2 * px, x1: this.cx + r.width / 2 * px, z0: this.cz - r.height / 2 * px, z1: this.cz + r.height / 2 * px };
    // satellite underlay, dimmed so the trails read
    if (this.frame && this.imagery) this.underlay(g, view);
    // as far as you can ride
    if (this.limit) { g.strokeStyle = 'rgba(242,239,232,.35)'; g.lineWidth = 1.5 * px; g.setLineDash([10 * px, 8 * px]); g.beginPath(); g.arc(0, 0, this.limit, 0, 7); g.stroke(); g.setLineDash([]); }
    this.relief(g, view);
    // 1 km grid
    g.strokeStyle = 'rgba(255,255,255,.05)'; g.lineWidth = px;
    for (let x = Math.floor(view.x0 / 1000) * 1000; x < view.x1; x += 1000) { g.beginPath(); g.moveTo(x, view.z0); g.lineTo(x, view.z1); g.stroke(); }
    for (let z = Math.floor(view.z0 / 1000) * 1000; z < view.z1; z += 1000) { g.beginPath(); g.moveTo(view.x0, z); g.lineTo(view.x1, z); g.stroke(); }
    const line = (pts) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z))); g.stroke(); };
    const order = { run: 0, track: 1, path: 2, mtb: 3 };
    const ts = (this.trails || []).slice().sort((a, b) => order[a.kind] - order[b.kind]);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const stroke = (t) => {
      g.strokeStyle = trailColor(t);
      g.lineWidth = (t.kind === 'mtb' ? 3 : t.kind === 'run' ? 7 : 1.6) * px;
      g.setLineDash(t.kind === 'mtb' && t.diff >= 2 && t.diff < 4 ? [8 * px, 5 * px] : []);
      line(t.pts);
    };
    for (const l of this.rails || []) railway(g, l, view, px);
    for (const t of ts) stroke(t);
    // named bike routes on top, in their (possibly slope-estimated) rating colours
    for (const rt of this.routes || []) if (rt.kind === 'mtb') stroke(rt);
    g.setLineDash([]);
    g.strokeStyle = '#cfd6dd'; g.lineWidth = 1.6 * px;
    for (const l of this.lifts || []) { line(l.pts); for (const p of [l.pts[0], l.pts[l.pts.length - 1]]) { g.fillStyle = '#cfd6dd'; g.fillRect(p.x - 3 * px, p.z - 3 * px, 6 * px, 6 * px); } }
    if (this.run) { g.strokeStyle = 'rgba(255,179,71,.8)'; g.lineWidth = 6 * px; line(this.run.route.pts); }
    if (this.sel) { g.strokeStyle = '#ff7a2f'; g.lineWidth = 7 * px; line(this.sel.item.pts); g.fillStyle = '#ff7a2f'; const s = this.sel.item.pts[0]; g.beginPath(); g.arc(s.x, s.z, 6 * px, 0, 7); g.fill(); }
    for (const p of this.plans ? this.plans() : []) this.planned(g, px, p);
    if (this.pen && this.pen.line.length) this.penned(g, px);
    if (this.scale > DROPS_FROM) for (const f of this.drops || []) if (f.x > view.x0 && f.x < view.x1 && f.z > view.z0 && f.z < view.z1) { const t = dropMark(f, px); g.beginPath(); t.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.closePath(); g.lineWidth = 2.5 * px; g.strokeStyle = 'rgba(8,14,12,.9)'; g.stroke(); g.fillStyle = '#ffb347'; g.fill(); }
    g.restore();
    // named summits: a small peak mark, the name and its height
    const placed = [];
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const avoid = [...this.root.querySelectorAll('.tmhead, .tmkey')].map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0)
      .map((b) => ({ left: b.left - r.left, right: b.right - r.left, top: b.top - r.top, bottom: b.bottom - r.top }));
    for (const { p, sx, sy } of mapPeaks(this.peaks || [], (x, z) => this.toScreen(x, z), r.width, r.height, 24, avoid)) {
      placed.push([sx, sy - 6], [sx, sy + 14]);
      g.fillStyle = '#f2efe8'; g.strokeStyle = 'rgba(8,14,12,.85)'; g.lineWidth = 2;
      if (p.kind === 'lake') {   // lakes: the name alone, in water blue
        g.font = 'italic 600 12px Inter, sans-serif'; g.lineWidth = 3; g.fillStyle = '#bfe3ff'; g.strokeText(p.name, sx, sy); g.fillText(p.name, sx, sy);
        continue;
      }
      if (p.kind === 'place') {   // towns and villages: a dot and the name in capitals
        g.beginPath(); g.arc(sx, sy, 3.5, 0, 7); g.stroke(); g.fill();
        g.font = '700 11px Inter, sans-serif'; g.lineWidth = 3; const t = p.name.toUpperCase(); g.strokeText(t, sx, sy + 13); g.fillText(t, sx, sy + 13);
        continue;
      }
      g.beginPath(); g.moveTo(sx, sy - 6); g.lineTo(sx + 6, sy + 4); g.lineTo(sx - 6, sy + 4); g.closePath(); g.stroke(); g.fill();
      g.font = '650 11.5px Inter, sans-serif'; g.lineWidth = 3; g.strokeText(p.name, sx, sy + 15); g.fillText(p.name, sx, sy + 15);
      if (p.ele != null) { const e = this.fmtAlt(p.ele); g.font = '500 10px Inter, sans-serif'; g.fillStyle = 'rgba(242,239,232,.75)'; g.strokeText(e, sx, sy + 28); g.fillText(e, sx, sy + 28); }
    }
    // labels for bike trails when zoomed in enough to read them
    if (this.scale > 0.18) {
      g.font = '600 12px Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const q of this.pen && this.pen.marks ? this.pen.marks() : []) { const [x, y] = this.toScreen(q.x, q.z); placed.push([x, y + 10]); }   // (no name over a piece you put there)
      for (const rt of this.routes || []) {
        if (rt.kind !== 'mtb' || !rt.name) continue;
        const m = rt.pts[Math.floor(rt.pts.length / 2)], [sx, sy] = this.toScreen(m.x, m.z);
        if (sx < 0 || sy < 0 || sx > r.width || sy > r.height || placed.some(([a, b]) => Math.abs(a - sx) < 90 && Math.abs(b - sy) < 18)) continue;
        placed.push([sx, sy]);
        const done = this.ridden && this.ridden(rt), label = done ? `✓ ${rt.name}` : rt.name;
        g.lineWidth = 3; g.strokeStyle = 'rgba(8,14,12,.85)'; g.strokeText(label, sx, sy - 10);
        g.fillStyle = done ? '#9be38c' : '#f2efe8'; g.fillText(label, sx, sy - 10);
      }
    }
    // the viewpoints: an eye, filled once you have been there
    for (const o of this.views || []) { const [x, y] = this.toScreen(o.x, o.z); if (x < -20 || y < -20 || x > r.width + 20 || y > r.height + 20) continue; g.save(); g.translate(x, y); eyeMark(g, 10, o.found); g.restore(); }
    // other riders
    g.font = '600 11px Inter, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
    for (const o of this.others || []) {
      const [ox, oy] = this.toScreen(o.x, o.z);
      if (ox < -20 || oy < -20 || ox > r.width + 20 || oy > r.height + 20) continue;
      g.fillStyle = o.color; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); if (o.mark) { g.moveTo(ox, oy - 9); g.lineTo(ox + 9, oy); g.lineTo(ox, oy + 9); g.lineTo(ox - 9, oy); g.closePath(); } else g.arc(ox, oy, 6, 0, 7); g.fill(); g.stroke();
      g.lineWidth = 3; g.strokeStyle = 'rgba(8,14,12,.85)'; g.strokeText(o.name, ox + 10, oy); g.fillStyle = '#fff'; g.fillText(o.name, ox + 10, oy);
    }
    // you
    const b = this.bike, [bx, by] = this.toScreen(b.p.x, b.p.z);
    g.save(); g.translate(bx, by); g.rotate(-b.yaw + Math.PI);
    g.fillStyle = '#ff7a2f'; g.strokeStyle = '#0c1411'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath(); g.stroke(); g.fill();
    g.restore();
    // scale bar
    const { m, text } = scaleBar(this.scale, this.imperial);
    g.fillStyle = '#f2efe8'; g.fillRect(16, r.height - 22, m * this.scale, 3);
    g.font = '600 11px Inter, sans-serif'; g.textAlign = 'left'; g.fillText(text, 16, r.height - 30);
  }
}

// where a baked photo ({ bbox } in web-mercator metres) lies in the local frame
export function bakedRect(f, im) {
  const nw = f.toLocal(latOf(im.bbox[3]), lonOf(im.bbox[0])), se = f.toLocal(latOf(im.bbox[1]), lonOf(im.bbox[2]));
  return { x0: nw.x, z0: nw.z, x1: se.x, z1: se.z };
}
