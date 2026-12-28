// The names over the doors: every hotel, café and shop of the map (src/trades.js) has its board, lettered the way such a place letters
// it. The nearest ones each have a layer of one array texture, painted one a frame as you come near, and all of them are one draw call.
import * as THREE from '../vendor/three.module.min.js';
import { wettenAs } from './rain.js';
import { windowLight } from './scene.js';
import { BOARD_HALO } from './softlight.js';
import { lot } from './house-style.js';
import { windOf } from './trades.js';
import { shopLift } from './shops.js';
import { UPHILL } from './uphill.js';

export const BOARD = {
  PX: [512, 64],
  N: { low: 32, medium: 48, high: 64 }, R: { low: 120, medium: 170, high: 230 },   // how many are up, and how near (m)
  HIGH: { inn: 0.78, food: 0.58, shop: 0.58, bike: 0.6 }, THICK: 0.07,             // m
  HEAD: 2.35,                                                                      // m over the ground, at least
  AWNING: { SHARE: 0.62, DEEP: 1.25, DROP: 0.48, HEM: 0.2, STRIPE: 0.46 },
};
const f = (v) => v.toFixed(3);
const SANS = '"Barlow Condensed","Arial Narrow",Arial,sans-serif', SERIF = 'Georgia,"Noto Serif","Times New Roman",serif';
// [board, letters, trim, font, style]; the first of a kind is its commonest
export const LOOKS = {
  inn: [['#3a2819', '#f0dfb4', '#b98d45', SERIF, 'bold'], ['#f0ebdf', '#4a2a1c', '#8a6a45', SERIF, 'bold'], ['#2c3a33', '#f1e8d2', '#c9a45c', SERIF, 'italic bold'], ['#4a2520', '#f5e6c8', '#c9a45c', SANS, '700']],
  food: [['#5a1f1a', '#fbeed2', '#d9a441', SERIF, 'italic bold'], ['#22342a', '#f6ecd2', '#d9b35a', SERIF, 'bold'], ['#1f1f20', '#f4f0e6', '#d8d2c2', SANS, '700'], ['#efe6d0', '#6a2018', '#6a2018', SERIF, 'bold'], ['#2b3f55', '#fbf5e4', '#e0c98a', SANS, '700']],
  shop: [['#1f3f5c', '#ffffff', '#c8d6e0', SANS, '700'], ['#f2f1ec', '#23272b', '#8a8f94', SANS, '700'], ['#20302a', '#f4efe2', '#a9b8a4', SANS, '600'], ['#7a2a2a', '#fff6e6', '#e2c08a', SANS, '700'], ['#3a3d42', '#f7f7f4', '#a0a5aa', SANS, '600']],
  bike: [['#17191b', '#ff7a1f', '#ff7a1f', SANS, 'italic 800'], ['#ef6a1a', '#17191b', '#17191b', SANS, 'italic 800'], ['#f4f4f0', '#17191b', '#ef6a1a', SANS, 'italic 800']],
};
const pick = (a, r) => a[Math.min(a.length - 1, Math.floor(r * r * a.length))];
export const lookOf = (t) => pick(LOOKS[t.kind] || LOOKS.shop, lot(t.id, 3));
// In the evening pale letters on a dark board shine of themselves; dark ones on a pale board have small lamps over them, one every
// EVERY metres, whose light runs out down the board. (The whole pale board once shone, and nobody could read it.)
// PALE: how bright a pale letter is painted (linear), from which on it shines. HALO: how much of the letters' or the board's light is round it
export const NIGHT = { LETTER: 0.9, BACK: 0.35, PALE: [0.1, 0.45], EVERY: 1.35, POOL: 0.5, REST: 0.07, HALO: [0.6, 0.3] };
const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return 0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255); };
export const shines = (t) => { const [board, ink] = lookOf(t); return lum(ink) > lum(board); };
// how brightly the lamps light a pale board w metres long, u along and v up it (0 .. 1). JS twin of the shader's
export const lampOn = (u, v, w) => { const n = Math.max(1, Math.round(w / NIGHT.EVERY)), q = ((u * n) % 1 - 0.5) * w / n, d = 1 - v; return NIGHT.REST + NIGHT.POOL * Math.exp(-(q * q * 3 / (0.35 + d) + d * 1.3)); };

// how far a shop is lifted to its street (the house is built)
export const liftOf = (b, t, r = windOf(b)) => shopLift(t, r, b.low, b.base, b.top, b.style.floor);
// the lowest storey with a balcony over the door, or 0: half the shops have none right over their windows (src/house-dress.js builds them)
export function firstDeck(b) {
  const S = b.style, r = windOf(b), i = b.wall; if (!S.balcony || b.roof === 'pyramid' || !b.front) return 0; const [A, B] = b.front; if (Math.hypot(B[0] - A[0], B[1] - A[1]) <= 4.5) return 0;
  let k = b.trades && lot(b.id, 31) < 0.55 && b.trades.some((t) => t.i === i && t.kind !== 'inn') ? 2 : 1, up = b.trades && b.low ? Math.max(0, ...b.trades.map((t) => (t.i === i ? liftOf(b, t, r) : 0))) : 0; up = Math.max(up, b.doorUp > UPHILL.DECK ? b.doorUp : 0); if (up) k = Math.max(2, Math.ceil(1 + (up + 0.45) / S.floor)); return k < S.storeys && b.base + k * S.floor + 1.8 <= b.top + (b.wings ? 1 : 0) ? k : 0;
}
// a balcony hangs right over the ground floor of wall i: how far it reaches out (m), or 0
export const balconyOver = (b, i, deep = 1.25) => (i === b.wall && firstDeck(b) === 1 ? Math.min(deep, Math.max(0.9, b.style.eave + 0.25)) : 0);
// is this wall the end of a wing, with a gable over it? How far up there is wall over the eaves for a board w metres long at (x, z), or -1
const gableOver = (b, x, z, nx, nz, long) => { let up = -1; if (b.roof === 'gable') for (const { c, u, v, hl, hw } of b.wings) { const a = (x - c[0]) * u[0] + (z - c[1]) * u[1], w = (x - c[0]) * v[0] + (z - c[1]) * v[1]; if (Math.abs(nx * u[0] + nz * u[1]) > 0.9 && Math.abs(Math.abs(a) - hl) < 0.4 && Math.abs(w) < hw) up = Math.max(up, (hw - Math.abs(w) - long / 2) * b.style.pitch - 0.25); } return up; };
// how far the roof's edge stands out over a point of the wall (x, z) that looks to (nx, nz)
const eaveOver = (b, x, z, nx, nz) => { let far = b.style.eave; for (const { c, u, v, hl, hw } of b.wings || []) { const a = (x - c[0]) * u[0] + (z - c[1]) * u[1], w = (x - c[0]) * v[0] + (z - c[1]) * v[1]; if (Math.abs(a) > hl + 0.5 || Math.abs(w) > hw + 0.5) continue; const du = Math.abs(nx * u[0] + nz * u[1]), dv = Math.abs(nx * v[0] + nz * v[1]); if (dv < 0.9) { if (b.roof === 'hip' && du > 0.9) far = Math.max(far, hl - a * Math.sign(nx * u[0] + nz * u[1]) + b.style.eave); } else far = Math.max(far, hw - w * Math.sign(nx * v[0] + nz * v[1]) + b.style.eave); } return Math.min(far, 3); };
// where the board of trade t on the built house b hangs: its middle, the way it looks, its size. On a balcony's rail, or between the
// shop's windows and those upstairs, or, on a low house, along the edge of its roof; over your head where the ground comes up the wall
export function boardSpot(b, t) {
  const r = windOf(b), A = r[t.i], B = r[(t.i + 1) % r.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], out = [-u[1], u[0]], h = BOARD.HIGH[t.kind], D = balconyOver(b, t.i), S = b.style, on = (q) => b.low[t.i] + (b.low[(t.i + 1) % r.length] - b.low[t.i]) * Math.max(0, Math.min(1, 0.5 + q / L)), g = b.low ? Math.max(on(t.s - t.w / 2), on(t.s + t.w / 2)) : b.base, up0 = liftOf(b, t, r);
  const s = L / 2 + t.s, up = !D && b.wings ? gableOver(b, A[0] + u[0] * s, A[1] + u[1] * s, ...out, t.w) : -1, most = b.roof === 'flat' ? b.top + (b.hotel && b.hotel.skirt ? -0.9 : 0.65) - h / 2 : b.top - h / 2 + Math.max(up, -S.eave * S.pitch);
  // (on the rail of the lowest balcony that clears the ground, not across the windows between two of them)
  let k = 1; if (D) while (b.base + k * S.floor + 0.5 < g + BOARD.HEAD + h / 2 - 0.25 && k + 1 < Math.min(S.storeys, 6) && b.base + (k + 1) * S.floor + 1.8 <= b.top + (b.wings ? 1 : 0)) k++;
  let y = D && k > 1 ? b.base + k * S.floor + 0.5 : Math.max(D ? b.base + S.floor + 0.5 : up0 ? b.base + up0 + S.floor + 0.02 : b.base + S.floor * Math.max(1, Math.ceil((g + BOARD.HEAD + h / 2 - b.base) / S.floor - 0.4)) + 0.02, g + BOARD.HEAD + h / 2), over = D; if (y > most && !D) { if (b.roof === 'flat') y = most; else { over = eaveOver(b, A[0] + u[0] * s, A[1] + u[1] * s, ...out); y = b.top - S.eave * S.pitch + h / 2 - 0.06; } }
  const o = (over ? over + 0.05 : 0) + BOARD.THICK / 2 + 0.01;
  return { x: A[0] + u[0] * s + out[0] * o, y, z: A[1] + u[1] * s + out[1] * o, nx: out[0], nz: out[1], ux: u[0], uz: u[1], w: t.w, h, rail: over > 0, low: g };
}
// cloth over a shop's window: { half: m to each side, y, colour } or null. Not under a balcony, nor for an inn
export function awningOf(b, t, spot = boardSpot(b, t)) {
  if (spot.rail || t.kind === 'inn' || lot(t.id, 5) > BOARD.AWNING.SHARE) return null; const y = spot.y - spot.h / 2 - 0.04; if (y - BOARD.AWNING.DROP - BOARD.AWNING.HEM < spot.low + 1.75) return null;
  return { half: Math.max(0.9, Math.min(3.4, (t.room - 0.5) / 2, t.w / 2 + 0.5)), y, colour: pick(['#a8322a', '#2f6a4a', '#27507a', '#c98a2b', '#5a5d60'], Math.sqrt(lot(t.id, 6))) };
}

// one board, w by h metres, painted to fill cv
export function paintBoard(g, t, w, h, [W, H] = BOARD.PX) {
  const [board, ink, trim, font, style] = lookOf(t), X = H * w / h, k = W / X;   // drawn X wide, squeezed to W
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = board; g.fillRect(0, 0, W, H);
  // the boards' grain, or a sheen from above
  g.globalAlpha = 0.1; if (font === SERIF) for (let i = 0; i < 9; i++) { g.fillStyle = i & 1 ? '#000' : '#fff'; g.fillRect(0, Math.floor(lot(t.id, 50 + i) * H), W, 1 + (i % 3)); } else { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H * 0.34); } g.globalAlpha = 1;
  g.setTransform(k, 0, 0, 1, 0, 0); g.strokeStyle = trim; g.lineWidth = 2.5; g.strokeRect(4.5, 4.5, X - 9, H - 9);
  let px = Math.round(H * 0.68), room = X - 34, x = X / 2; if (t.kind === 'bike') { room -= 44; x += 20; }
  g.textAlign = 'center'; g.textBaseline = 'middle'; const said = font === SANS && style !== '600' ? t.name.toUpperCase() : t.name; do g.font = `${style} ${px}px ${font}`; while (g.measureText(said).width > room && --px > 16); g.fillStyle = ink; const wide = Math.min(room, g.measureText(said).width); g.fillText(said, x, H * 0.53, room);
  if (t.kind === 'bike') { const cx = x - wide / 2 - 26, cy = H / 2; g.strokeStyle = trim; g.lineWidth = 3.5; g.beginPath(); g.arc(cx, cy, 15, 0, Math.PI * 2); g.stroke(); g.lineWidth = 1.2; g.beginPath(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4; g.moveTo(cx - Math.cos(a) * 14, cy - Math.sin(a) * 14); g.lineTo(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14); } g.stroke(); }
}

// a board one metre by one, its back to the wall at z = -1: the front has the picture, the edges its rim's colour
export function boardShape() {
  const p = [], n = [], uv = [], ix = [], q = (P, N, U) => { const o = p.length / 3; P.forEach((v) => p.push(...v)); for (let i = 0; i < 4; i++) { n.push(...N); uv.push(...U[i]); } ix.push(o, o + 1, o + 2, o, o + 2, o + 3); }, a = 0.5, e = 0.004;
  q([[-a, -a, 0], [a, -a, 0], [a, a, 0], [-a, a, 0]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]); q([[-a, a, 0], [a, a, 0], [a, a, -1], [-a, a, -1]], [0, 1, 0], [[0, 1 - e], [1, 1 - e], [1, 1], [0, 1]]); q([[a, -a, 0], [-a, -a, 0], [-a, -a, -1], [a, -a, -1]], [0, -1, 0], [[1, 0], [0, 0], [0, e], [1, e]]);
  for (const s of [1, -1]) q([[s * a, -a * s, 0], [s * a, -a * s, -1], [s * a, a * s, -1], [s * a, a * s, 0]], [s, 0, 0], [[s > 0 ? 1 : 0, 0], [s > 0 ? 1 - e : e, 0], [s > 0 ? 1 - e : e, 1], [s > 0 ? 1 : 0, 1]]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return g;
}
export function boardMaterial(map) {
  const m = new THREE.MeshLambertMaterial(); m.onBeforeCompile = (sh) => {
    sh.uniforms.boards = { value: map }; sh.uniforms.uLit = windowLight;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float layer; varying vec2 vB; flat out float vLayer; flat out float vWide;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = uv; vLayer = layer; vWide = 1.0;\n#ifdef USE_INSTANCING\nvWide = length(instanceMatrix[0].xyz);\n#endif');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vB; flat in float vLayer; flat in float vWide; uniform float uLit; uniform mediump sampler2DArray boards;').replace('#include <color_fragment>', '#include <color_fragment>\nvec3 painted = texture(boards, vec3(vB, floor(vLayer))).rgb; painted *= painted * (0.3 * painted + 0.7); diffuseColor.rgb = painted;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n      if (uLit > 0.0) {   // (NIGHT; layer and a half: the letters shine)
        if (fract(vLayer) > 0.25) totalEmissiveRadiance += painted * uLit * mix(${f(NIGHT.BACK)}, ${f(NIGHT.LETTER)}, smoothstep(${f(NIGHT.PALE[0])}, ${f(NIGHT.PALE[1])}, max(painted.r, painted.g)));
        else { float n = max(1.0, floor(vWide / ${f(NIGHT.EVERY)} + 0.5)), q = (fract(vB.x * n) - 0.5) * vWide / n, d = 1.0 - vB.y; totalEmissiveRadiance += painted * vec3(1.0, 0.86, 0.66) * uLit * (${f(NIGHT.REST)} + ${f(NIGHT.POOL)} * exp(-(q * q * 3.0 / (0.35 + d) + d * 1.3))); }
      }`);
  };
  m.customProgramCacheKey = () => 'dl-board-2'; return wettenAs(m, 'wall');
}
export class Boards {
  constructor(root) { this.root = root; this.at = []; this.up = new Map(); this.free = []; this.im = null; this.want = []; this.setQuality('low'); }
  setQuality(name) { const q = BOARD.N[name] ? name : 'low'; if (q === this.q) return; this.q = q; this.drop(); }
  // the houses (src/trades.js has been over them)
  set(list) { this.drop(); this.at = []; for (const b of list) if (b.trades) for (const t of b.trades) this.at.push({ b, t, x: b.outer[0][0], z: b.outer[0][1], spot: null, was: null }); }
  make() {
    const n = BOARD.N[this.q], [W, H] = BOARD.PX, m = this.map = new THREE.DataArrayTexture(new Uint8Array(W * H * 4 * n), W, H, n); m.format = THREE.RGBAFormat; m.magFilter = THREE.LinearFilter; m.minFilter = THREE.LinearMipmapLinearFilter; m.generateMipmaps = true; m.anisotropy = 4; m.needsUpdate = true;
    this.cv = document.createElement('canvas'); this.cv.width = W; this.cv.height = H; this.g = this.cv.getContext('2d', { willReadFrequently: true });
    const g = boardShape(); this.layer = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); g.setAttribute('layer', this.layer); this.im = new THREE.InstancedMesh(g, boardMaterial(m), n); this.im.name = 'boards'; this.im.frustumCulled = false; this.im.count = 0; this.root.add(this.im);
    const h = new THREE.PlaneGeometry(1, 1); this.halo = new THREE.InstancedMesh(h, BOARD_HALO, n); this.halo.instanceMatrix = this.im.instanceMatrix; this.halo.setColorAt(0, new THREE.Color()); this.halo.name = 'board halos'; this.halo.frustumCulled = false; this.halo.renderOrder = 2.6; this.halo.count = 0; this.root.add(this.halo);
    this.free = Array.from({ length: n }, (_, i) => n - 1 - i);
  }
  // the rider is at (x, z): which boards should be up (now and then)
  update(x, z) {
    if (!this.at.length) return; const R = BOARD.R[this.q], l = [];
    for (const o of this.at) { const d = Math.hypot(o.x - x, o.z - z); if (d > R + 30 || !o.b.style || o.b.base === undefined) continue; if (o.was !== o.b.top) { o.was = o.b.top; o.spot = boardSpot(o.b, o.t); if (this.up.has(o)) this.moved = true; } const e = Math.hypot(o.spot.x - x, o.spot.z - z); if (e < R) l.push([e, o]); }
    l.sort((a, b) => a[0] - b[0]); const near = new Set(l.slice(0, BOARD.N[this.q]).map((q) => q[1])); let gone = this.moved; this.moved = false;
    for (const [o, i] of this.up) if (!near.has(o)) { this.up.delete(o); this.free.push(i); gone = true; } this.want = [...near].filter((o) => !this.up.has(o)); if (gone) this.lay();
  }
  // one more is painted (every frame)
  tick() {
    if (!this.want.length) return; if (!this.im) { this.make(); return; } const o = this.want.shift(), i = this.free.pop(); if (i === undefined) return; const [W, H] = BOARD.PX; paintBoard(this.g, o.t, o.spot.w, o.spot.h);
    const px = this.g.getImageData(0, 0, W, H).data, to = this.map.image.data, row = W * 4; for (let y = 0; y < H; y++) to.set(px.subarray((H - 1 - y) * row, (H - y) * row), i * H * row + y * row); this.map.addLayerUpdate(i); this.map.needsUpdate = true; this.up.set(o, i); this.lay();
  }
  lay() {
    if (!this.im) return; const m = new THREE.Matrix4(), tint = new THREE.Color(), T = BOARD.THICK; let n = 0;
    for (const [o, i] of this.up) { const s = o.spot; m.set(s.ux * s.w, 0, s.nx * T, s.x + s.nx * T / 2, 0, s.h, 0, s.y, s.uz * s.w, 0, s.nz * T, s.z + s.nz * T / 2, 0, 0, 0, 1); m.toArray(this.im.instanceMatrix.array, n * 16); this.layer.array[n] = i + (shines(o.t) ? 0.5 : 0); tint.set(lookOf(o.t)[+shines(o.t)]).multiplyScalar(NIGHT.HALO[shines(o.t) ? 0 : 1]).toArray(this.halo.instanceColor.array, n++ * 3); }
    this.im.count = this.halo.count = n; this.halo.instanceColor.needsUpdate = true; this.im.instanceMatrix.needsUpdate = this.layer.needsUpdate = true;
  }
  drop() { this.up.clear(); this.want = []; if (this.im) { this.root.remove(this.im); this.im.geometry.dispose(); this.im.material.dispose(); this.im.dispose(); this.map.dispose(); this.root.remove(this.halo); this.halo.geometry.dispose(); this.im = this.halo = null; } }
  clear() { this.drop(); this.at = []; }
}
