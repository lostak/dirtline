// A line that only says where somebody was, not how high (a GPS track, a pace worked out): it goes over the trail as it is built. Along the ground, up the
// take-offs and off their lips as fast as it came, down again with gravity. Worked out a stretch at a time, shortly before it is seen, when the ground there
// is loaded. Pure (tests/overground.accuracy.test.js); used by src/main.js for your real ride, in the replay and in the race.
import { FIELDS } from './replay.js';
import { G } from './bike.js';
export const OVER = { DT: 1 / 60, WARM: 2.5, SEC: 1, AHEAD: 3, SOFT: 0.045, UP: 0.75, LOW: 0.05, POSE: 0.07, W: 0.12 };   // s: a step, how long before a stretch it begins, a stretch, worked out so far ahead; s the climb is evened out over; no take-off is steeper than this; m that are no jump; s a rider takes to hang in the air, and to land; s either side for how it points

// at(t) -> { x, z } or null where it jumps to; high(x, z): the trail with all that is on it. -> { y, air, pitch } for the times T (rising)
export function over(at, high, T, from = 0) {
  const n = T.length, out = { y: new Float64Array(n), air: new Float64Array(n), pitch: new Float64Array(n) }, t0 = Math.max(from, T[0] - OVER.WARM), steps = Math.ceil((T[n - 1] + OVER.W - t0) / OVER.DT) + 1, Y = new Float64Array(steps), D = new Float64Array(steps), A = new Float64Array(steps);
  let y = 0, vy = 0, up = false, was = null, h0 = 0, d = 0, fresh = true, k = 0; for (let i = 0; i < steps; i++) {
    const p = at(t0 + i * OVER.DT), h = high(p.x, p.z), gone = was ? Math.hypot(p.x - was.x, p.z - was.z) : 0; d += gone;
    if (!was || gone > 3) { y = h; up = false; fresh = true; k = 0; } else {
      const fly = vy - G * OVER.DT, air = y + (vy + fly) / 2 * OVER.DT; if (!fresh && air > h + 1e-6) { y = air; vy = fly; up = true; }
      else { const climb = Math.max(-OVER.UP, Math.min(OVER.UP, (h - h0) / Math.max(gone, 1e-3))) * gone / OVER.DT; vy = up || fresh ? climb : vy + (climb - vy) * Math.min(1, OVER.DT / OVER.SOFT); y = h; up = fresh = false; }
    }
    was = p; h0 = h; k += ((y - h > OVER.LOW ? 1 : 0) - k) * Math.min(1, OVER.DT / OVER.POSE); A[i] = k < 0.02 ? 0 : k; Y[i] = y; D[i] = d;
  }
  const w = Math.round(OVER.W / OVER.DT); for (let k = 0; k < n; k++) { const f = Math.max(0, (T[k] - t0) / OVER.DT), i = Math.min(steps - 2, Math.floor(f)), u = Math.min(1, f - i), a = Math.max(0, i - w), b = Math.min(steps - 1, i + w), run = D[b] - D[a]; out.y[k] = Y[i] + (Y[i + 1] - Y[i]) * u; out.air[k] = A[i]; out.pitch[k] = run > 0.1 ? Math.max(-0.9, Math.min(0.9, Math.atan2(Y[b] - Y[a], run))) : 0; } return out;
}

// a line kept as points, put on the ground stretch by stretch. line: { n, time(i), at(t), put(i, y, pitch, air) }; w: { high(x, z), here(x, z): is the ground there loaded }
export class Overground {
  constructor(line, w) { this.l = line; this.w = w; this.done = new Set(); this.end = line.time(line.n - 1); }
  // before t is shown. How many stretches it settled; at most `most` a picture
  near(t, most = 2) {
    let n = 0; const a = Math.max(0, Math.floor((t - 0.5) / OVER.SEC)), b = Math.floor(Math.min(this.end, t + OVER.AHEAD) / OVER.SEC); for (let k = a; k <= b && n < most; k++) { if (this.done.has(k)) continue; if (!this.ready(k)) return n; this.settle(k); n++; } return n;
  }
  ready(k) { for (let t = Math.max(0, k * OVER.SEC - OVER.WARM); t <= Math.min(this.end, (k + 1) * OVER.SEC + OVER.W); t += 0.5) { const p = this.l.at(t); if (!this.w.here(p.x, p.z)) return false; } return true; }
  settle(k) {
    this.done.add(k); const I = [], T = []; for (let i = this.first(k * OVER.SEC); i < this.l.n && this.l.time(i) < (k + 1) * OVER.SEC; i++) { I.push(i); T.push(this.l.time(i)); } if (!I.length) return;
    const o = over(this.l.at, this.w.high, T); I.forEach((i, j) => this.l.put(i, o.y[j], o.pitch[j], o.air[j]));
  }
  first(t) { let lo = 0, hi = this.l.n; while (lo < hi) { const m = (lo + hi) >> 1; if (this.l.time(m) < t) lo = m + 1; else hi = m; } return lo; }
}
const N = FIELDS.length, K = Object.fromEntries(FIELDS.map((f, i) => [f, i]));
// a recording of the replay as such a line
export function ofClip(c) { const d = c.d; return { n: c.length, time: (i) => c.ts[i], at: (t) => { const i = c.indexAt(t), j = Math.min(c.length - 1, i + 1), s = c.ts[j] - c.ts[i], k = s > 0 && !d[j * N + K.cut] ? Math.max(0, Math.min(1, (t - c.ts[i]) / s)) : 0, o = i * N, q = j * N; return { x: d[o + K.x] + (d[q + K.x] - d[o + K.x]) * k, z: d[o + K.z] + (d[q + K.z] - d[o + K.z]) * k }; }, put: (i, y, pitch, air) => { d[i * N + K.y] = y; d[i * N + K.pitch] = pitch; d[i * N + K.air] = air; } }; }
// a line to race (x, y, z, yaw, every so many s: src/runs.js ghostAt)
export function ofGhost(g, every) { const n = Math.floor(g.length / 4); return { n, time: (i) => i * every, at: (t) => { const f = Math.max(0, Math.min(n - 1, t / every)), i = Math.min(n - 1, Math.floor(f)), j = Math.min(n - 1, i + 1), k = f - i; return { x: g[i * 4] + (g[j * 4] - g[i * 4]) * k, z: g[i * 4 + 2] + (g[j * 4 + 2] - g[i * 4 + 2]) * k }; }, put: (i, y) => { g[i * 4 + 1] = y; } }; }
