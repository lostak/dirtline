// The gate over a timed run's start and finish line: peeled logs lashed together, a cloth banner tied under the beam that sags
// between its ties and moves in the wind, straw bales at the posts, a stretch of course tape on stakes down either side, and a
// clock on top that counts you down and then runs with you. One mesh and one painted picture, and one small one for the clock.
// Frame: x across the trail, y up, +z towards the rider coming. src/signs.js puts them up
import * as THREE from '../vendor/three.module.min.js';
import { WET_U, wettenAs } from './rain.js';
import { windowLight } from './scene.js';

export const ARCH = { HIGH: 3.15, BAND: 0.78, SIDE: 0.75, POST: 0.105, SHOW: 700, BACK: 15 };   // BACK: the finish counts that far before a trail's end (src/runs.js Run.tick)
export const GATE = {
  PX: [1024, 512], CLOTH: 360,      // the picture, and how many of its rows are the banner
  TIE: 0.85, SAG: 0.035,            // m between the banner's ties, and how far it hangs through between them
  BALE: [0.46, 0.38, 0.98],         // m
  TAPE: [2.2, 4.4], STAKE: 0.66, OFF: 0.62,   // m: the stakes, so far along the trail from the gate; how high; so far off the trail's edge
  CLOCK: [1.5, 0.375], CLOCK_PX: [256, 64],
  FLAG: { TOP: 2.35, TALL: 1.35, WIDE: 0.46 },   // m: a split's flag on its pole
  SWAY: 0.045,                      // m the banner's lower edge swings
};
const DUG = 0.45, TOP = ARCH.HIGH + ARCH.BAND;
export const archHalf = (r) => Math.max(1.5, (r.width || 1.2) / 2 + ARCH.SIDE);   // from the middle of the trail to a gate's post

// ---------- shapes ----------
// where in the picture things are, px: [x0, y0, x1, y1]
const ART = { cloth: [2, 2, 1022, 358], log: [2, 370, 640, 482], straw: [660, 370, 846, 482], rope: [868, 372, 900, 480], black: [916, 372, 948, 480], steel: [964, 372, 1014, 480], tape: [0, 493, 1024, 511] };
const UV = Object.fromEntries(Object.entries(ART).map(([k, [a, b, c, d]]) => [k, [a / GATE.PX[0], 1 - d / GATE.PX[1], c / GATE.PX[0], 1 - b / GATE.PX[1]]]));
const on = (k, u, v) => { const [a, b, c, d] = UV[k]; return [a + (c - a) * u, b + (d - b) * v]; };
const V = (a) => new THREE.Vector3(...a), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
class Stuff {
  constructor() { this.p = []; this.n = []; this.t = []; this.i = []; }
  at(p, n, t) { this.p.push(...p); this.n.push(...n); this.t.push(...t); return this.p.length / 3 - 1; }
  quad(a, b, c, d, art, n = null) { const m = n || V(cross(sub(b, a), sub(c, a))).normalize().toArray(), [i, j, k, l] = [[a, 0, 0], [b, 1, 0], [c, 1, 1], [d, 0, 1]].map(([p, u, v]) => this.at(p, m, on(art, u, v))); this.i.push(i, j, k, i, k, l); }
  // a box with its middle at c, half as big as h, turned by yaw
  box(c, h, art, yaw = 0) {
    const C = Math.cos(yaw), S = Math.sin(yaw), P = (x, y, z) => [c[0] + (x * h[0]) * C + (z * h[2]) * S, c[1] + y * h[1], c[2] - (x * h[0]) * S + (z * h[2]) * C];
    this.quad(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), art); this.quad(P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), art); this.quad(P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), art); this.quad(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), art); this.quad(P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1), art);
  }
  // round, from A to B, capped at B; the picture runs along it (len: m of it the picture shows) and there and back round it
  rod(A, B, r, r2 = r, n = 8, art = 'log', len = 3.4, cap = true) {
    const d = V(B).sub(V(A)), L = d.length(); d.divideScalar(L); const u = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(), v = d.clone().cross(u), o = this.p.length / 3, off = Math.abs(A[0] * 0.37 + A[2] * 0.71) % Math.max(1e-3, 1 - Math.min(1, L / len));
    for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2, q = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a)), w = Math.abs(k / n * 2 - 1); for (const [C, R, t] of [[A, r, 0], [B, r2, Math.min(1, L / len)]]) this.at([C[0] + q.x * R, C[1] + q.y * R, C[2] + q.z * R], q.toArray(), on(art, off + t, w)); }
    for (let k = 0; k < n; k++) { const a = o + k * 2; this.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    if (!cap) return; const c = this.at([B[0] + d.x * r2 * 0.2, B[1] + d.y * r2 * 0.2, B[2] + d.z * r2 * 0.2], d.toArray(), on(art, 0.5, 0.5)), e = this.p.length / 3;
    for (let k = 0; k <= n; k++) { const a = (o + k * 2 + 1) * 3; this.at(this.p.slice(a, a + 3), d.toArray(), on(art, 0.5 + 0.02 * Math.cos(k), 0.5 + 0.2 * Math.sin(k))); } for (let k = 0; k < n; k++) this.i.push(c, e + k, e + 1 + k);
  }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2)); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}
// the banner's cloth at u (0 left .. 1 right), v (0 hem .. 1 beam), w m wide: how far it hangs through and out
export function clothAt(u, v, w) {
  const n = Math.max(2, Math.round(w / GATE.TIE)), between = Math.sin(((u * n) % 1) * Math.PI) ** 2, free = 1 - v, x = (u - 0.5) * w;
  return { x, y: ARCH.HIGH + ARCH.BAND * v - GATE.SAG * between * (0.35 + 0.65 * v), z: 0.13 + free * (0.03 * Math.sin(x * 2.3 + 0.7) + 0.016 * Math.sin(x * 6.1 + v * 2)) + 0.014 * between * v, ties: n };
}
// half: from the middle to a post; low: how far below the trail the ground is at the left and the right post; stakes: [left, right],
// each the feet [x, y, z] of its stakes, from the gate on; land(x, z): the ground there, for the bales
export function gateShape(half, low = [0, 0], stakes = [[], []], land = (x) => low[x < 0 ? 0 : 1]) {
  const s = new Stuff(), P = ARCH.POST, beam = TOP + 0.13, W = half * 2 - 0.3;
  [-1, 1].forEach((k, i) => {
    const y = low[i];
    s.rod([k * (half + 0.16), y - DUG, 0], [k * half, beam + 0.3, 0], P * 1.2, P, 10); s.rod([k * (half + 0.14), y - 0.2, -1.05], [k * (half + 0.03), TOP * 0.66, -0.05], P * 0.72, P * 0.6, 7);
    // lashed where they cross: turns of rope round the post, over the beam
    for (const [h, a] of [[beam - 0.1, 0.02], [beam + 0.06, -0.02]]) s.rod([k * half - a, h - 0.028, 0], [k * half + a, h + 0.05, 0], P * 1.14, P * 1.14, 8, 'rope', 0.08, true); for (const q of [-1, 1]) s.rod([k * half + q * P * 1.25 - 0.03, beam, 0.02], [k * half + q * P * 1.25 + 0.03, beam, 0.02], P * 1.05, P * 1.05, 8, 'rope', 0.08, true);
    s.rod([k * (half + 0.055), TOP * 0.66 - 0.03, -0.01], [k * (half + 0.05), TOP * 0.66 + 0.05, -0.01], P * 1.2, P * 1.2, 8, 'rope', 0.08, true);
    // straw round its foot, and a second bale askew behind
    const [bx, by, bz] = GATE.BALE; for (const [x, z, h, yaw] of [[k * (half + 0.28), 0.36, [bx / 2, by / 2, bz / 2], k * 0.1], [k * (half + 0.66), -0.24, [bz / 2, by / 2, bx / 2], k * -0.2]]) s.box([x, land(x, z) + by / 2 - 0.05, z], h, 'straw', yaw);
    // the light gate at the line: a box on the post, looking across
    s.box([k * (half - 0.02), y + 0.78, P + 0.05], [0.045, 0.07, 0.045], 'black');
    // course tape from the post to stake after stake
    let a = [k * (half + 0.12), y + GATE.STAKE - 0.04, 0]; for (const f of stakes[i] || []) {
      const b = [f[0], f[1] + GATE.STAKE - 0.04, f[2]]; s.rod([f[0], f[1] - 0.2, f[2]], [f[0], f[1] + GATE.STAKE, f[2]], 0.024, 0.02, 5);
      const n = 5, q = (t, h) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 0.07 * Math.sin(t * Math.PI) - h, a[2] + (b[2] - a[2]) * t], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, m = [(b[2] - a[2]) / L, 0.45, -(b[0] - a[0]) / L];
      for (const back of [0, 1]) for (let j = 0; j < n; j++) { const [t, u] = back ? [(j + 1) / n, j / n] : [j / n, (j + 1) / n], N = back ? m : [-m[0], 0.45, -m[2]], o = s.at(q(t, 0.075), N, on('tape', t, 0)); s.at(q(u, 0.075), N, on('tape', u, 0)); s.at(q(u, 0), N, on('tape', u, 1)); s.at(q(t, 0), N, on('tape', t, 1)); s.i.push(o, o + 1, o + 2, o, o + 2, o + 3); }
      a = b;
    }
  });
  s.rod([-half - 0.42, beam, 0.02], [half + 0.42, beam, 0.02], P * 0.98, P * 0.9, 10);
  // the banner: both ways round, so it reads from below the line too
  const nx = Math.max(16, Math.round(W * 7)), ny = 4; for (const back of [0, 1]) {
    const o = s.p.length / 3; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / ny, c = clothAt(u, v, W), e = clothAt(Math.min(1, u + 0.01), v, W), d = clothAt(Math.max(0, u - 0.01), v, W), lean = (e.z - d.z) / (e.x - d.x), k = back ? -1 : 1; s.at([c.x, c.y, c.z - back * 0.006], V([-lean * k * 1.6, 0.6, 0.8 * k]).normalize().toArray(), on('cloth', back ? 1 - u : u, v)); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = o + j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; if (back) s.i.push(a, c, b, b, c, d); else s.i.push(a, b, c, b, d, c); }
  }
  const n = clothAt(0, 1, W).ties; for (let i = 0; i <= n; i++) { const c = clothAt(i / n, 1, W); s.rod([c.x, c.y - 0.05, c.z + 0.012], [c.x, beam + P * 0.4, 0.02 + P * 0.93], 0.011, 0.011, 4, 'rope', 1, false); s.rod([c.x, beam + P * 0.4, 0.02 + P * 0.93], [c.x + 0.02, beam + P * 1.02, 0.02], 0.011, 0.011, 4, 'rope', 1, false); }
  for (const k of [-1, 1]) { const c = clothAt(k < 0 ? 0 : 1, 0, W); s.rod([c.x - k * 0.03, c.y + 0.04, c.z], [k * (half + 0.02), c.y - 0.1, P * 0.8], 0.01, 0.01, 4, 'rope', 1, false); }
  // the clock's housing on the beam, on two feet
  const [cw, ch] = GATE.CLOCK, cy = beam + P + 0.1 + ch / 2; s.box([0, cy, 0], [cw / 2 + 0.05, ch / 2 + 0.05, 0.07], 'black'); for (const k of [-1, 1]) s.box([k * cw * 0.36, beam + P + 0.03, 0], [0.03, 0.07, 0.03], 'steel');
  s.clock = [0, cy, 0.074]; return s;
}

// a split: on each side in `sides` (-1 left, 1 right) a pole with a tall flag held at its head and foot, its free edge away from the trail, and the
// light gate's box, looking across; low: how far below the trail the ground is on the left and on the right
export function splitShape(half, sides = [-1, 1], low = [0, 0]) {
  const s = new Stuff(), F = GATE.FLAG; for (const k of sides) {
    const y = Math.max(-1.2, low[k < 0 ? 0 : 1]), x = k * half; s.rod([x, y - DUG, 0], [x, F.TOP + 0.08, 0], 0.03, 0.022, 7); s.box([x - k * 0.03, 0.62, 0.02], [0.04, 0.075, 0.05], 'black'); s.rod([x, F.TOP, 0], [x + k * F.WIDE, F.TOP - 0.1, 0], 0.011, 0.009, 5, 'steel', 1);
    const nu = 14, nv = 5; for (const back of [0, 1]) {   // (u: up the flag, v: 1 at the pole .. 0 at its free edge)
      const o = s.p.length / 3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, out = (1 - v) * F.WIDE; s.at([x + k * (0.025 + out), F.TOP - F.TALL * (1 - u) - out / F.WIDE * (0.1 * u + 0.16 * (1 - u)), 0.05 * Math.sin(u * 5 + 0.4) * (1 - v) - back * 0.005], V([0, 0.5, back ? -0.85 : 0.85]).normalize().toArray(), on('cloth', (k > 0) === !back ? 0.5 + u / 2 : 0.5 - u / 2, v)); }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = o + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; if ((k > 0) === !back) s.i.push(a, b, c, b, d, c); else s.i.push(a, c, b, b, c, d); }
    }
  }
  return s;
}

// ---------- paint ----------
const FONT = '"Barlow Condensed","Arial Narrow",Arial,sans-serif', rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const tint = ([r, g, b], k) => `rgb(${[r, g, b].map((v) => Math.round(Math.min(255, v * k))).join()})`;
// peeled spruce: pale and dark streaks along it, knots, drying cracks, grey where the weather gets at it
function peeled(g, [x0, y0, x1, y1]) {
  const w = x1 - x0, h = y1 - y0; g.save(); g.beginPath(); g.rect(x0 - 2, y0 - 2, w + 4, h + 4); g.clip(); g.fillStyle = '#a27f58'; g.fillRect(x0 - 2, y0 - 2, w + 4, h + 4);
  for (let i = 0; i < 260; i++) { const l = w * (0.08 + 0.4 * rnd(i * 3.1)), k = rnd(i * 1.7); g.globalAlpha = 0.16 + 0.2 * rnd(i * 5.3); g.fillStyle = k < 0.4 ? '#6d4b2e' : k < 0.62 ? '#8f877b' : k < 0.85 ? '#c9a272' : '#7d5a3a'; g.fillRect(x0 + (w + l) * rnd(i * 7.7) - l, y0 + h * rnd(i * 2.3), l, 1 + 3.5 * rnd(i * 9.1)); }
  for (let i = 0; i < 13; i++) { const x = x0 + w * rnd(i * 13.7 + 2), y = y0 + h * (0.12 + 0.76 * rnd(i * 4.9)), r = 3 + 4 * rnd(i * 8.3); g.globalAlpha = 0.5; g.fillStyle = '#8a623d'; g.beginPath(); g.ellipse(x, y, r * 2.1, r * 1.25, 0, 0, 7); g.fill(); g.globalAlpha = 0.85; g.fillStyle = '#41291a'; g.beginPath(); g.ellipse(x, y, r, r * 0.62, 0, 0, 7); g.fill(); }
  g.fillStyle = '#2b1b11'; for (let i = 0; i < 16; i++) { let x = x0 + w * rnd(i * 6.1 + 40), y = y0 + h * rnd(i * 3.3 + 40); const n = 6 + 10 * rnd(i + 90); for (let k = 0; k < n; k++) { g.globalAlpha = 0.75 * Math.sin((k + 0.5) / n * Math.PI); g.fillRect(x, y, 9, 1 + 1.4 * Math.sin((k + 0.5) / n * Math.PI)); x += 8; y += (rnd(i * 9 + k) - 0.5) * 1.4; } }
  g.restore(); g.globalAlpha = 1;
}
function straw(g, [x0, y0, x1, y1]) {
  const w = x1 - x0, h = y1 - y0; g.save(); g.beginPath(); g.rect(x0 - 2, y0 - 2, w + 4, h + 4); g.clip(); g.fillStyle = '#8d6f35'; g.fillRect(x0 - 2, y0 - 2, w + 4, h + 4);
  for (let i = 0; i < 620; i++) { const x = x0 + w * rnd(i * 1.31), y = y0 + h * rnd(i * 2.17), a = (rnd(i * 3.7) - 0.5) * 1.5, l = 5 + 13 * rnd(i * 5.9); g.strokeStyle = tint([206, 170, 96], 0.55 + 0.65 * rnd(i * 7.3)); g.lineWidth = 1.2 + 0.9 * rnd(i * 1.9); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  for (const k of [0.3, 0.7]) { g.fillStyle = 'rgba(48,34,12,.6)'; g.fillRect(x0 + w * k - 3, y0, 7, h); g.fillStyle = '#d9642a'; g.fillRect(x0 + w * k - 1, y0, 2.4, h); } g.restore();
}
// heights of the land drawn as a map does: rings round a few tops, as lines across the banner
function contours(g, W, H, seed, ink) {
  const f = (x, y) => { let s = 0; for (let k = 0; k < 5; k++) { const cx = W * rnd(seed + k * 3.1), cy = H * (rnd(seed + k * 5.7) * 1.6 - 0.3), r = H * (0.5 + rnd(seed + k * 1.9)); s += Math.exp(-((x - cx) ** 2 + ((y - cy) * 1.5) ** 2) / (r * r)); } return s * 7; }, q = 10, nx = Math.ceil(W / q) + 1, F = new Float32Array(nx * (Math.ceil(H / q) + 1)).map((_, i) => f((i % nx) * q, Math.floor(i / nx) * q));
  g.strokeStyle = ink; g.lineWidth = 2.2; g.beginPath();
  for (let y = 0; y < H; y += q) for (let x = 0; x < W; x += q) { const o = y / q * nx + x / q, a = F[o], b = F[o + 1], c = F[o + nx + 1], d = F[o + nx]; for (let l = Math.ceil(Math.min(a, b, c, d)); l <= Math.max(a, b, c, d); l++) { const e = []; for (const [p, r, x0, y0, x1, y1] of [[a, b, x, y, x + q, y], [b, c, x + q, y, x + q, y + q], [d, c, x, y + q, x + q, y + q], [a, d, x, y, x, y + q]]) if ((p < l) !== (r < l)) { const t = (l - p) / (r - p); e.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]); } if (e.length > 1) { g.moveTo(...e[0]); g.lineTo(...e[1]); } } }
  g.stroke();
}
// the picture's lower part: wood, straw, rope and tape, the same for every gate, painted once
let timber = null;
function paintTimber(cv) {
  const [W, H] = GATE.PX, h = GATE.CLOTH; cv.width = W; cv.height = H - h; const g = cv.getContext('2d'); g.translate(0, -h); g.fillStyle = '#5b4630'; g.fillRect(0, h, W, H - h);
  peeled(g, ART.log); straw(g, ART.straw);
  const [rx, ry, rX, rY] = ART.rope; g.fillStyle = '#b49a6a'; g.fillRect(rx - 2, ry - 2, rX - rx + 4, rY - ry + 4); g.strokeStyle = 'rgba(70,50,24,.8)'; g.lineWidth = 2.5; for (let x = rx - 2; x < rX + 2; x += 8) { g.beginPath(); g.moveTo(x, ry - 2); g.lineTo(x + 3, rY + 2); g.stroke(); }
  for (const [k, c] of [['black', '#15181a'], ['steel', '#8b9297']]) { const [a, b, c1, d] = ART[k]; g.fillStyle = c; g.fillRect(a - 2, b - 2, c1 - a + 4, d - b + 4); }
  const [, ty, , tY] = ART.tape; g.fillStyle = '#f4f1ea'; g.fillRect(0, ty - 1, W, tY - ty + 2); g.fillStyle = '#e4590f'; for (let x = -16; x < W; x += 64) { g.beginPath(); g.moveTo(x + 10, ty - 1); g.lineTo(x + 42, ty - 1); g.lineTo(x + 32, tY + 1); g.lineTo(x, tY + 1); g.fill(); }
  return cv;
}
// symbol(g, diff, x, y, r): the trail's rating
export function paintGate(cv, word, r, symbol) {
  const g = cv.getContext('2d'), [W] = GATE.PX, h = GATE.CLOTH, end = word === 'FINISH', dark = '#161c1f', band = 92, seed = (r.name || '').length * 3.7 + (r.name || 'x').charCodeAt(0);
  const back = g.createLinearGradient(0, 0, W, h); for (const [t, c] of end ? [[0, '#f1ede3'], [1, '#dcd6c8']] : [[0, '#f27a1f'], [0.55, '#e4590f'], [1, '#c8440a']]) back.addColorStop(t, c); g.fillStyle = back; g.fillRect(0, 0, W, h);
  contours(g, W, h - band, seed, end ? 'rgba(40,46,48,.16)' : 'rgba(110,28,0,.3)');
  if (end) { const q = 32; for (let y = 0; y < Math.ceil((h - band) / q); y++) for (let x = 0; x < 5; x++) for (const s of [0, 1]) { g.fillStyle = (x + y) & 1 ? dark : '#f4f1ea'; const X = x * q + (h - band - y * q) * 0.16 - 40; g.fillRect(s ? W - X - q : X, y * q, q + 1, q + 1); } }
  else for (const s of [1, -1]) for (let k = 0; k < 3; k++) { g.save(); g.translate(s > 0 ? 40 + k * 46 : W - 40 - k * 46, (h - band) / 2); g.fillStyle = `rgba(22,28,31,${0.85 - k * 0.25})`; g.beginPath(); g.moveTo(-s * 20, -92); g.lineTo(s * 8, -92); g.lineTo(s * 44, 0); g.lineTo(s * 8, 92); g.lineTo(-s * 20, 92); g.lineTo(s * 16, 0); g.fill(); g.restore(); }
  g.fillStyle = dark; g.fillRect(0, h - band, W, band); g.fillStyle = end ? '#e4590f' : '#f4f1ea'; g.fillRect(0, h - band, W, 5);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `italic 800 ${end ? 218 : 232}px ${FONT}`; const y = (h - band) / 2 + 12; g.fillStyle = end ? 'rgba(255,255,255,.7)' : 'rgba(90,22,0,.55)'; g.fillText(word, W / 2 + 6, y + 7); g.fillStyle = end ? dark : '#fffaf0'; g.fillText(word, W / 2, y);
  let px = 66; do g.font = `700 ${px}px ${FONT}`; while (g.measureText(r.name || '').width > W - 230 && --px > 22); const nw = Math.min(W - 230, g.measureText(r.name || '').width), my = h - band / 2 + 4; g.fillStyle = '#fffaf0'; g.fillText(r.name || '', W / 2 + 36, my); if (symbol) symbol(g, r.diff, W / 2 + 36 - nw / 2 - 52, my - 1, 26);
  // hems, sewn, and the eyelets
  g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(0, 0, W, 3); g.fillRect(0, h - 3, W, 3); g.setLineDash?.([7, 5]); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.5; g.strokeRect(9, 9, W - 18, h - 18); g.setLineDash?.([]);
  timber ||= paintTimber(document.createElement('canvas')); g.drawImage(timber, 0, h);
}
// a split's flag, twice, foot to foot and lying on its side: the right half for where it flies to the right as you look at it, the left half for the
// other way; so each reads the right way round, and the pole's edge is on top in both
export function paintSplit(cv, n) {
  const g = cv.getContext('2d'), [W] = GATE.PX, h = GATE.CLOTH; g.save(); g.scale(cv.width / W, cv.height / GATE.PX[1]);
  const back = g.createLinearGradient(0, 0, W, 0); for (const [t, c] of [[0, '#f27a1f'], [0.5, '#c8440a'], [1, '#f27a1f']]) back.addColorStop(t, c); g.fillStyle = back; g.fillRect(0, 0, W, h); contours(g, W, h, 4.7 + n * 3.1, 'rgba(110,28,0,.3)');
  g.fillStyle = '#f4f1ea'; g.fillRect(W / 2 - 158, 0, 316, h); g.fillStyle = '#161c1f'; g.fillRect(W / 2 - 150, 0, 300, h);
  g.textAlign = 'center'; g.textBaseline = 'middle'; const wide = h / GATE.FLAG.WIDE / (W / 2 / GATE.FLAG.TALL), put = (text, px, up, fill, shade) => { for (const s of [1, -1]) { g.save(); g.translate(W / 2 + s * up * W / 2, h / 2); g.rotate(Math.PI / 2 * s); g.scale(wide, 1); g.font = `italic 800 ${px}px ${FONT}`; if (shade) { g.fillStyle = shade; g.fillText(text, 4, 6); } g.fillStyle = fill; g.fillText(text, 0, 0); g.restore(); } };
  put(String(n), 300, 0.62, '#fffaf0', 'rgba(90,22,0,.55)'); put('SPLIT', 74, 0.15, '#f4f1ea');
  timber ||= paintTimber(document.createElement('canvas')); g.drawImage(timber, 0, h); g.restore();
}
// a clock of lit bars. Digits, ':', '.', 'G', 'O' and '-'
export const SEVEN = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', G: 'afedc', O: 'abcdef', '-': 'g' };
const BARS = { a: [0.18, 0, 0.64, 0.13], b: [0.84, 0.1, 0.16, 0.36], c: [0.84, 0.54, 0.16, 0.36], d: [0.18, 0.87, 0.64, 0.13], e: [0, 0.54, 0.16, 0.36], f: [0, 0.1, 0.16, 0.36], g: [0.18, 0.435, 0.64, 0.13] };
export function paintClock(cv, text) {
  const g = cv.getContext('2d'), [W, H] = GATE.CLOCK_PX, w = 27, h = 44, gap = 9, wide = (c) => (c === ':' || c === '.' ? 9 : w), all = [...text].reduce((a, c) => a + wide(c) + gap, -gap); let x = (W - all) / 2; const y = (H - h) / 2;
  g.fillStyle = '#070808'; g.fillRect(0, 0, W, H);
  for (const c of text) { if (c === ':' || c === '.') { g.fillStyle = '#ff5a1a'; for (const q of c === ':' ? [0.25, 0.65] : [0.86]) g.fillRect(x + 1, y + h * q, 7, 7); } else for (const b in BARS) { const [bx, by, bw, bh] = BARS[b]; g.fillStyle = (SEVEN[c] || '').includes(b) ? '#ff5a1a' : '#1d100b'; g.fillRect(x + bx * w, y + by * h, bw * w, bh * h); } x += wide(c) + gap; }
}
// what it shows: whole tenths, 9:59.9 and then on as 10:00
export const clockText = (t) => { const d = Math.max(0, Math.floor(t * 10 + 1e-6)), m = Math.floor(d / 600), s = Math.floor(d / 10) % 60; return m < 10 ? `${m}:${String(s).padStart(2, '0')}.${d % 10}` : `${m}:${String(s).padStart(2, '0')}`; };

// ---------- materials ----------
// a printed face (the picture's rows from `from` up) takes its light as if it leaned back; it does not lean, so no snow lies on it
export const printed = (frag, from) => frag.replace('#include <map_fragment>', '#include <map_fragment>\n  vec3 plainFace = diffuseColor.rgb;').replace('#include <alphamap_fragment>', `#include <alphamap_fragment>\n  if (vMapUv.y >= ${from.toFixed(4)}) diffuseColor.rgb = plainFace * (1.0 - 0.12 * wetP.x);`);
export function gateMaterial(map) {
  const m = new THREE.MeshLambertMaterial({ map });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.gateWind = WET_U; sh.uniforms.gateLit = windowLight; const lo = UV.cloth[1].toFixed(4), hi = (UV.cloth[3] - UV.cloth[1]).toFixed(4);
    // the banner swings from the beam, its side ties hold it; the light runs over it as it does
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 gateWind;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      float gFree = uv.y >= ${lo} ? 1.0 - (uv.y - ${lo}) / ${hi} : 0.0, gX = position.x * 1.7 - gateWind.z * 2.1, gHold = gFree * sin(clamp(uv.x, 0.0, 1.0) * 3.1416);
      objectNormal = normalize(objectNormal - vec3(cos(gX) * 0.32 * gHold * sign(objectNormal.z), 0.0, 0.0));`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.z += (sin(gX) + 0.5 * sin(gX * 2.3 + gateWind.z)) * ${GATE.SWAY.toFixed(3)} * gHold;`);
    // two lamps on the beam light it when the windows are lit
    sh.fragmentShader = printed(sh.fragmentShader, UV.cloth[1]).replace('#include <common>', '#include <common>\nuniform float gateLit;').replace('#include <opaque_fragment>', `if (vMapUv.y >= ${lo}) outgoingLight += diffuseColor.rgb * vec3(1.0, 0.86, 0.66) * gateLit * (0.25 + 0.45 * (vMapUv.y - ${lo}) / ${hi}) * (0.55 + 0.45 * cos((vMapUv.x - 0.5) * 12.566));\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'dl-gate-1'; return wettenAs(m, 'wood');
}
export class Clock {
  constructor() {
    this.cv = document.createElement('canvas'); [this.cv.width, this.cv.height] = GATE.CLOCK_PX; this.map = new THREE.CanvasTexture(this.cv); this.map.colorSpace = THREE.SRGBColorSpace; this.map.generateMipmaps = false; this.map.minFilter = THREE.LinearFilter; this.text = null;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(...GATE.CLOCK), new THREE.MeshBasicMaterial({ map: this.map })); this.show('0:00.0');
  }
  show(text) { if (text === this.text) return false; this.text = text; paintClock(this.cv, text); this.map.needsUpdate = true; return true; }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.map.dispose(); }
}
