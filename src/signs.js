// What a bike park puts up along its trails: a carved wooden board a few metres into every named trail (difficulty symbol,
// name, length and drop), where a rider rolling in looks; and for a timed run a start gate and a finish arch on the very
// lines the clock starts and stops at. Each is one mesh with one small painted texture, made as you come near and let go
// again behind you.
import * as THREE from '../vendor/three.module.min.js';
import { pointAt } from './trails.js';
import { wettenAs } from './rain.js';
import { ARCH, GATE, archHalf, gateShape, paintGate, paintSplit, splitShape, gateMaterial, printed, Clock } from './gate.js';
import { splitPlaces } from './splits.js';
import { GATE_IN, gateIn } from './runs.js';
import { painted, pen } from './pen.js';
export { ARCH, archHalf };

export const SIGN = {
  W: 1.95, H: 0.73, UP: 1.0,        // the board (m), and how high its lower edge is
  IN: [9, 12, 6, 16],               // tries: so far into the trail (past the start gate's posts, as you see it), on the right, then on the left
  GAP: 0.35,                        // between the trail's edge and the board
  SHOW: 260, DROP: 340, NEAR: 70, MAX: 80,    // m: put up within, taken down beyond, its place looked over again within; at most so many trails
  PX: [512, 256], FACE: 0.75,       // the texture, and how much of its height the face takes (planed wood for the rest)
};
export const RATING = ['EASY', 'INTERMEDIATE', 'DIFFICULT', 'EXPERT', 'PRO LINE'];
const DUG = 0.45;   // m a post goes into the ground
const CLOCK_SEEN = 90;   // m
const EYE = 4;   // m: the camera behind the start line
// Where a trail's board stands: { x, z, yaw } (its face turned to the rider coming down), or null if every place is taken.
// clear(x, z): nothing there (another trail, a jump, a road, water, a building)
export function signSpot(r, clear) {
  const off = (r.width || 1.2) / 2 + SIGN.GAP + SIGN.W / 2;
  // from where you wait at the start line, a post of the start gate must not stand before it (if any place allows that)
  const O = pointAt(r.pts, 0), T = (x, z) => ((z - O.z) * O.dx - (x - O.x) * O.dz) / ((x - O.x) * O.dx + (z - O.z) * O.dz + EYE), gate = archHalf(r) / (GATE_IN + EYE);
  const hidden = (p, yaw) => { const [a, b] = [-1, 1].map((k) => T(p.x + Math.cos(yaw) * k * SIGN.W / 2, p.z - Math.sin(yaw) * k * SIGN.W / 2)); return [gate, -gate].some((g) => g > Math.min(a, b) - 0.025 && g < Math.max(a, b) + 0.025); };
  for (const open of [true, false]) for (const side of [1, -1]) for (const s of SIGN.IN) {
    if (r.len && s > r.len / 2) continue;
    const p = pointAt(r.pts, s), rx = -p.dz * side, rz = p.dx * side, x = p.x + rx * off, z = p.z + rz * off;
    if (![-1, 0, 1].every((k) => clear(x + rx * k * SIGN.W / 2, z + rz * k * SIGN.W / 2))) continue;
    // square to the trail, turned a little in towards it
    const spot = { x, z, yaw: Math.atan2(-p.dx - rx * 0.28, -p.dz - rz * 0.28), side, s }; if (open && hidden(spot, spot.yaw)) continue;
    return spot;
  }
  return null;
}
// a run's two lines: { x, z, dx, dz } at the start and where the clock stops
export const runLines = (r) => { const len = r.len; return { start: pointAt(r.pts, gateIn(len)), finish: pointAt(r.pts, Math.max(len * 0.7, len - ARCH.BACK)) }; };
// A name on the board: the biggest letters that fit, on two lines if one would get too small; never cut off.
// measure(text, px) -> px wide. Returns { px, lines }
export function fitName(name, wide, measure, big = 74, small = 44, least = 22) {
  const words = name.trim().split(/\s+/), fits = (lines, px) => lines.every((l) => measure(l, px) <= wide);
  for (let px = big; px >= small; px -= 2) if (fits([name], px)) return { px, lines: [name] };
  let two = null;
  if (words.length > 1) for (let i = 1; i < words.length; i++) { const l = [words.slice(0, i).join(' '), words.slice(i).join(' ')], w = Math.max(measure(l[0], 50), measure(l[1], 50)); if (!two || w < two.w) two = { l, w }; }
  if (two) for (let px = 50; px >= least; px -= 2) if (fits(two.l, px)) return { px, lines: two.l };
  let px = small; while (px > 12 && !fits([name], px)) px--; return { px, lines: [name] };
}

// ---------- shapes ----------
const FACE_V = 1 - SIGN.FACE;   // the wood strip is the bottom of the texture (v 0 .. FACE_V)
// a printed face takes its light as if tilted up a little: paint and cloth catch the sky, so it reads with the sun behind it too
const LIT = (k) => [0, 0.6, 0.8 * k];
class Shape {
  constructor() { this.p = []; this.n = []; this.t = []; this.i = []; }
  quad(a, b, c, d, n, uv) { const o = this.p.length / 3; for (const [v, w] of [[a, uv[0]], [b, uv[1]], [c, uv[2]], [d, uv[3]]]) { this.p.push(...v); this.n.push(...n); this.t.push(...w); } this.i.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  // a box about (x, y, z); front: the printed face on +z (and back: on -z too, the right way round), wood elsewhere
  box(x, y, z, hx, hy, hz, { front = false, back = false } = {}) {
    const P = (a, b, c) => [x + a * hx, y + b * hy, z + c * hz], F = [[0.002, FACE_V + 0.004], [0.998, FACE_V + 0.004], [0.998, 0.998], [0.002, 0.998]], W = (l, w) => { const u = Math.min(1, l / 1.8), v = Math.min(FACE_V - 0.01, w / 0.62 * FACE_V); return [[0, 0.004], [u, 0.004], [u, v], [0, v]]; };
    this.quad(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), front ? LIT(1) : [0, 0, 1], front ? F : W(hx * 2, hy * 2)); this.quad(P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), back ? LIT(-1) : [0, 0, -1], back ? F : W(hx * 2, hy * 2));
    this.quad(P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1), [0, 1, 0], W(hx * 2, hz * 2)); this.quad(P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), [0, -1, 0], W(hx * 2, hz * 2));
    this.quad(P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), [1, 0, 0], W(hz * 2, hy * 2)); this.quad(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), [-1, 0, 0], W(hz * 2, hy * 2));
  }
  // a round post from A to B, a little thinner at the top, capped there; the wood's grain runs along it
  log(A, B, r, r2 = r * 0.86, n = 8) {
    const d = new THREE.Vector3(B[0] - A[0], B[1] - A[1], B[2] - A[2]), L = d.length(); d.divideScalar(L); const u = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(), v = d.clone().cross(u), o = this.p.length / 3;
    for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2, x = u.x * Math.cos(a) + v.x * Math.sin(a), y = u.y * Math.cos(a) + v.y * Math.sin(a), z = u.z * Math.cos(a) + v.z * Math.sin(a), w = 0.004 + (FACE_V - 0.014) * Math.abs(k / n * 2 - 1);
      for (const [C, q, t] of [[A, r, 0], [B, r2, Math.min(1, L / 2.4)]]) { this.p.push(C[0] + x * q, C[1] + y * q, C[2] + z * q); this.n.push(x, y, z); this.t.push(t, w); } }
    for (let k = 0; k < n; k++) { const a = o + k * 2; this.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const c = this.p.length / 3; this.p.push(B[0] + d.x * r2 * 0.25, B[1] + d.y * r2 * 0.25, B[2] + d.z * r2 * 0.25); this.n.push(d.x, d.y, d.z); this.t.push(0.5, FACE_V * 0.5);
    for (let k = 0; k <= n; k++) { const a = (o + k * 2 + 1) * 3; this.p.push(this.p[a], this.p[a + 1], this.p[a + 2]); this.n.push(d.x, d.y, d.z); this.t.push(0.5 + 0.03 * Math.cos(k), FACE_V * (0.5 + 0.2 * Math.sin(k))); } for (let k = 0; k < n; k++) this.i.push(c, c + 1 + k, c + 2 + k);
  }
  geometry() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2)); g.setIndex(this.i); g.computeBoundingSphere(); return g;
  }
}
// a trail's board on its two posts, its foot at 0; low: how far below that the ground is under the left and the right post
export function boardShape(low = [0, 0]) {
  const s = new Shape(), y = SIGN.UP + SIGN.H / 2; s.box(0, y, 0.05, SIGN.W / 2, SIGN.H / 2, 0.028, { front: true });
  [-1, 1].forEach((k, i) => s.log([k * SIGN.W * 0.36, low[i] - DUG, -0.035], [k * SIGN.W * 0.36, SIGN.UP + SIGN.H + 0.14, -0.035], 0.062)); return s;
}

// ---------- paint ----------
const FONT = '"Barlow Condensed","Arial Narrow",Arial,sans-serif', rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
function planks(g, x, y, w, h, rows, seed, [r0, g0, b0]) {
  for (let k = 0; k < rows; k++) {
    const t = y + h * k / rows, q = h / rows, tone = 0.88 + 0.24 * rnd(seed + k), c = (m) => `rgb(${[r0, g0, b0].map((v) => Math.round(Math.min(255, v * tone * m))).join()})`;
    g.fillStyle = c(1); g.fillRect(x, t, w, q);
    for (let i = 0; i < 26; i++) { const a = rnd(seed + k * 31 + i), l = w * (0.25 + 0.7 * rnd(i + seed * 3 + k)); g.fillStyle = c(rnd(i * 7 + k + seed) < 0.62 ? 0.8 : 1.14); g.globalAlpha = 0.35; g.fillRect(x + (w + l) * rnd(i * 3 + seed + k * 5) - l, t + a * q, l, 1 + rnd(i + k) * 1.6); }
    for (let i = 0; i < 2; i++) { g.globalAlpha = 0.5; g.fillStyle = c(0.55); g.beginPath(); g.ellipse(x + w * rnd(seed + i * 17 + k * 3), t + q * (0.25 + 0.5 * rnd(seed + i + k)), 7, 3.4, 0, 0, 7); g.fill(); }
    g.globalAlpha = 1; if (k) { g.fillStyle = 'rgba(20,12,6,.75)'; g.fillRect(x, t - 1.5, w, 3); }
  }
}
// carved letters: dark in the upper edge of the cut, light on the lower one, paint in it
function carve(g, text, x, y, fill) { g.fillStyle = 'rgba(18,10,5,.85)'; g.fillText(text, x - 1.5, y - 2.5); g.fillStyle = 'rgba(255,236,205,.35)'; g.fillText(text, x + 1.5, y + 2); g.fillStyle = fill; g.fillText(text, x, y); }
export function symbol(g, d, cx, cy, r) {
  g.save(); g.translate(cx, cy); g.lineWidth = r * 0.13; g.strokeStyle = '#f4efe2';
  if (d === 0) { g.fillStyle = '#2fa65a'; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.stroke(); }
  else if (d === 1) { g.fillStyle = '#2b74d8'; g.fillRect(-r * 0.88, -r * 0.88, r * 1.76, r * 1.76); g.strokeRect(-r * 0.88, -r * 0.88, r * 1.76, r * 1.76); }
  else if (d >= 2) { const n = d === 3 ? 2 : 1, q = r * (n > 1 ? 0.62 : 0.84); for (let i = 0; i < n; i++) { g.save(); g.translate((i - (n - 1) / 2) * r * 1.02, 0); g.rotate(Math.PI / 4); g.fillStyle = d === 4 ? '#f0701c' : '#101215'; g.fillRect(-q, -q, q * 2, q * 2); g.strokeRect(-q, -q, q * 2, q * 2); g.restore(); } }
  else { g.fillStyle = '#f4efe2'; g.beginPath(); g.moveTo(-r * 0.7, -r * 0.28); g.lineTo(r * 0.1, -r * 0.28); g.lineTo(r * 0.1, -r * 0.7); g.lineTo(r * 0.85, 0); g.lineTo(r * 0.1, r * 0.7); g.lineTo(r * 0.1, r * 0.28); g.lineTo(-r * 0.7, r * 0.28); g.fill(); }   // nobody rated it: an arrow down the trail
  g.restore();
}
function canvas() { const cv = document.createElement('canvas'); [cv.width, cv.height] = SIGN.PX; return cv; }
export function paintBoard(cv, r, facts = '') {
  const g = pen(cv), [W, H] = SIGN.PX, h = H * SIGN.FACE, seed = r.name.length * 7.3 + r.name.charCodeAt(0);
  planks(g, 0, 0, W, h, 3, seed, [168, 118, 78]); planks(g, 0, h, W, H - h, 1, seed + 9, [142, 102, 70]);
  g.strokeStyle = 'rgba(24,14,8,.8)'; g.lineWidth = 7; g.strokeRect(3, 3, W - 6, h - 6);
  symbol(g, r.diff, 80, h / 2, 50);
  const f = fitName(r.name, W - 178, (t, px) => { g.font = `700 ${px}px ${FONT}`; return g.measureText(t).width; });
  g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = `700 ${f.px}px ${FONT}`; const mid = h / 2 - 18, step = f.px * 0.98;
  f.lines.forEach((l, i) => carve(g, l, 156, mid + (i - (f.lines.length - 1) / 2) * step + 3, '#fffaf0'));
  const what = r.kind === 'run' ? 'SKI RUN' : RATING[r.diff] || 'TRAIL', line = facts ? `${what}  ·  ${facts}` : what; let px = 28; do g.font = `600 ${px}px ${FONT}`; while (g.measureText(line).width > W - 178 && --px > 14); carve(g, line, 156, h - 30, '#fbe3b0');
  return f;
}
const picture = (cv) => { const t = painted(cv); t.anisotropy = 4; return t; }, board = (cv) => { const m = new THREE.MeshLambertMaterial({ map: picture(cv) }); m.onBeforeCompile = (sh) => { sh.fragmentShader = printed(sh.fragmentShader, FACE_V); }; m.customProgramCacheKey = () => 'dl-board-1'; return wettenAs(m, 'wood'); };

// ---------- in the world ----------
export class Signs {
  // at: { ground(x, z), has(x, z), trail(x, z) -> the surface you ride there, clear(x, z, route) }
  constructor(root, at) { this.root = root; this.at = at; this.list = []; this.gates = []; this.facts = this.packed = null; }
  set(routes, facts = null) {
    for (const s of this.list) this.down(s);
    this.facts = facts; this.list = routes.filter((r) => r.name && (r.kind === 'mtb' || r.kind === 'run')).slice(0, SIGN.MAX).map((r) => ({ r, mesh: null, none: false }));
  }
  // their rating or drop was measured only now: painted again next time round
  refresh(routes) { const set = new Set(routes); for (const s of this.list) if (set.has(s.r)) { this.down(s); s.none = false; } }
  down(s) { if (!s.mesh) return; if (s.clock) { s.clock.dispose(); s.clock = null; } this.root.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.material.map.dispose(); s.mesh.material.dispose(); s.mesh = null; }
  put(shape, mat, x, z, yaw, y, name) { const m = new THREE.Mesh(shape.geometry(), mat); m.name = name; m.castShadow = true; m.position.set(x, y, z); m.rotation.y = yaw; this.root.add(m); return m; }
  // how far the ground is under a point `k` m along a thing's own x axis from the height y
  low(x, z, yaw, y, ks) { return ks.map((k) => Math.min(0, this.at.ground(x + Math.cos(yaw) * k, z - Math.sin(yaw) * k) - y)); }
  // now and then: put up the nearest one missing, take down those left behind. At most one is painted a call
  update(x, z) {
    let best = null, bd = SIGN.SHOW;
    for (const s of this.list) {
      const a = s.r.pts[0], d = Math.hypot(a.x - x, a.z - z);
      if (d > SIGN.DROP) { this.down(s); s.none = s.sure = false; continue; }
      if (d < SIGN.NEAR && !s.sure) this.check(s);
      if (!s.mesh && !s.none && s.r !== this.packed && d < bd && this.at.has(a.x, a.z)) { bd = d; best = s; }
    }
    if (best) this.raise(best);
    const g = this.gates.find((g) => !g.mesh && !g.none && this.at.has(g.p.x, g.p.z)); if (g) typeof g.word === 'number' ? this.split(g) : this.gate(g);
  }
  // near enough that the trees and jumps round it are there too: does it still stand well?
  check(s) {
    s.sure = true; s.none = false; if (!s.mesh) return;
    const p = signSpot(s.r, (x, z) => this.at.has(x, z) && this.at.clear(x, z, s.r)); if (!p || Math.hypot(p.x - s.mesh.position.x, p.z - s.mesh.position.z) > 0.1) this.down(s);
  }
  raise(s) {
    const p = signSpot(s.r, (x, z) => this.at.has(x, z) && this.at.clear(x, z, s.r)); if (!p) { s.none = true; return; }
    const cv = canvas(); paintBoard(cv, s.r, this.facts ? this.facts(s.r) : ''); const y = this.at.ground(p.x, p.z);
    s.mesh = this.put(boardShape(this.low(p.x, p.z, p.yaw, y, [-SIGN.W * 0.36, SIGN.W * 0.36])), board(cv), p.x, p.z, p.yaw, y, 'sign');
  }
  // a mass start: thirty riders abreast of one another have no room for that trail's board, nor for the tape past the gate. null: as ever
  pack(r) {
    if (r === this.packed) return; this.packed = r; for (const s of this.list) if (s.r === r) this.down(s);
    const g = this.gates[0]; if (g && g.mesh) { this.down(g); g.none = false; this.gate(g); }
  }
  // the gates of a timed run; null: none
  run(r) {
    for (const g of this.gates) this.down(g); this.gates = [];
    if (!r) return; const L = runLines(r); this.gates = [['START', L.start], ['FINISH', L.finish], ...splitPlaces(r.len).map((s, i) => [i + 1, pointAt(r.pts, s)])].map(([word, p]) => ({ word, p, r, mesh: null, none: false }));
    const g = this.gates[0]; if (this.at.has(g.p.x, g.p.z)) this.gate(g);   // (the finish a moment later: update())
  }
  gate(g) {
    const { p, r } = g, half = archHalf(r), yaw = Math.atan2(-p.dx, -p.dz), y = this.at.trail(p.x, p.z), cv = document.createElement('canvas'); [cv.width, cv.height] = GATE.PX; paintGate(cv, g.word, r, symbol);
    const shape = gateShape(half, this.low(p.x, p.z, yaw, y, [-half, half]), this.stakes(g, yaw, y), (a, b) => this.at.trail(p.x + a * Math.cos(yaw) + b * Math.sin(yaw), p.z - a * Math.sin(yaw) + b * Math.cos(yaw)) - y); g.mesh = this.put(shape, gateMaterial(picture(cv)), p.x, p.z, yaw, y, 'gate');
    g.clock = new Clock(); g.clock.mesh.position.set(...shape.clock); g.mesh.add(g.clock.mesh);
  }
  // where a split is taken: a flag on its pole on either side, if there is room for it
  split(g) {
    const { p, r } = g, half = (r.width || 1.2) / 2 + GATE.OFF, yaw = Math.atan2(-p.dx, -p.dz), y = this.at.trail(p.x, p.z), foot = (k) => [p.x + Math.cos(yaw) * half * k, p.z - Math.sin(yaw) * half * k], sides = [-1, 1].filter((k) => { const [x, z] = foot(k); return this.at.has(x, z) && this.at.clear(x, z, r); });
    if (!sides.length) { g.none = true; return; } const cv = document.createElement('canvas'); [cv.width, cv.height] = GATE.PX.map((v) => v / 2); paintSplit(cv, g.word);
    g.mesh = this.put(splitShape(half, sides, this.low(p.x, p.z, yaw, y, [-half, half])), gateMaterial(picture(cv)), p.x, p.z, yaw, y, 'split');
  }
  // the feet of the course tape's stakes in the gate's own frame: on past the start, up to the finish, as the trail bends; none past
  // the first place that is taken
  stakes(g, yaw, y) {
    const { p, r } = g, out = [[], []]; if (r === this.packed && g.word === 'START') return out; const way = g.word === 'FINISH' ? -1 : 1, s0 = g.word === 'FINISH' ? Math.max(r.len * 0.7, r.len - ARCH.BACK) : Math.min(GATE_IN, r.len * 0.1), c = Math.cos(yaw), n = Math.sin(yaw), b = signSpot(r, (x, z) => this.at.has(x, z) && this.at.clear(x, z, r));
    [-1, 1].forEach((k, i) => { for (const d of GATE.TAPE) {
      const s = s0 + way * d; if (s < 0 || s > r.len) return; const q = pointAt(r.pts, s), off = k * ((r.width || 1.2) / 2 + GATE.OFF), x = q.x - q.dz * off, z = q.z + q.dx * off;
      if (!this.at.has(x, z) || !this.at.clear(x, z, r) || (b && Math.hypot(b.x - x, b.z - z) < SIGN.W / 2 + 0.3)) return; const h = this.at.trail(x, z) - y; if (Math.abs(h) > 1.2) return;
      const dx = x - p.x, dz = z - p.z; out[i].push([dx * c - dz * n, h, dx * n + dz * c]);
    } }); return out;
  }
  // the gates' clocks. text: what they show; only near enough to be read
  time(text, x, z) { for (const g of this.gates) if (g.clock && Math.hypot(g.p.x - x, g.p.z - z) < CLOCK_SEEN) g.clock.show(text); }
  dispose() { for (const s of this.list) this.down(s); this.run(null); this.list = []; }
}
