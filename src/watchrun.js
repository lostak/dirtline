// Watch a run on the leaderboard: the line its rider left there (src/runs.js ghosts: x, y, z, yaw, five times a second, to a tenth of a metre) made into a
// recording like the game's own (src/replay.js), so that all its cameras, slow motion, photos and film work on it, and your own run of that trail, if you
// have just ridden it, goes along beside it on the same clock. Pure (tests/watchrun.accuracy.test.js); src/main.js opens it.
import { Recorder, Clip } from './replay.js';
import { WHEEL_R } from './bike.js';
import { Past } from './company.js';
import { Legs, Pedalling, ghostMotion } from './legs.js';

export const WATCH = { HZ: 30, EVERY: 0.2, FIRST: 0.1, STOP: 5, ROOM: 14, LEAP: 60, LOOK: 0.3, CUT: 3, WAIT: 12000 };   // STOP: m/s² a rider brakes with behind the line, in ROOM m at most; LEAP: m/s nobody rides: set back on the trail there; CUT: s that may be missing of a line; WAIT: ms for the ground to load
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Where somebody is at t, smoothly: the points evened out a little (a tenth of a metre is a shake at this rate) and joined by a curve through them all
export function smooth(g, every = WATCH.EVERY) {
  const n = Math.floor(g.length / 4), P = [new Float64Array(n), new Float64Array(n), new Float64Array(n), new Float64Array(n)], from = new Int32Array(n);   // (from: where the stretch a point is in began)
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) P[k][i] = g[i * 4 + k];
    P[3][i] = i ? P[3][i - 1] + wrap(g[i * 4 + 3] - P[3][i - 1]) : g[3];
    from[i] = i && Math.hypot(g[i * 4] - g[i * 4 - 4], g[i * 4 + 2] - g[i * 4 - 2]) > WATCH.LEAP * every ? i : i ? from[i - 1] : 0;
  }
  const same = (i, j) => i >= 0 && j < n && from[i] === from[j], E = P.map((A) => A.map((v, i) => (same(i - 1, i) && same(i, i + 1) ? (A[i - 1] + 2 * v + A[i + 1]) / 4 : v)));
  return (_, t) => {
    const u = Math.max(0, Math.min(n - 1, t / every)), i = Math.min(n - 2, Math.floor(u)), f = u - i; if (!same(i, i + 1)) { const j = f < 0.5 ? i : i + 1; return { x: E[0][j], y: E[1][j], z: E[2][j], yaw: wrap(E[3][j]), done: u >= n - 1, leg: from[j] }; }
    const c = (A) => { const b = A[i], d = A[i + 1], a = same(i - 1, i) ? A[i - 1] : 2 * b - d, e = same(i, i + 2) && i + 2 < n ? A[i + 2] : 2 * d - b; return b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a))); };
    return { x: c(E[0]), y: c(E[1]), z: c(E[2]), yaw: wrap(c(E[3])), done: u >= n - 1, leg: from[i] };
  };
}

// That line as a recording: on the clock of the run, from the gate to the finish at `time`
export function runClip(ghost, time, label = '') {
  const n = ghost ? Math.floor(ghost.length / 4) : 0, { HZ, EVERY, FIRST } = WATCH; if (n < 10 || !(time > 1) || Math.abs(FIRST + (n - 1) * EVERY - time) > WATCH.CUT) return null;
  const at = smooth(ghost), last = (n - 1) * EVERY, legs = new Legs(), eye = new Pedalling(), R = new Recorder({ hz: HZ, keep: time + 2 }), N = Math.ceil(time * HZ); let wheel = 0, leg = 0, was = 0;
  // (the last point kept lies up to two tenths before the line: on as fast as they were)
  const end = at(0, last), early = at(0, last - 0.4), go = ['x', 'y', 'z'].map((k) => (early.leg === end.leg ? (end[k] - early[k]) / 0.4 : 0)), path = (t) => { const p = at(0, Math.min(t, last)), o = Math.max(0, t - last); return { x: p.x + go[0] * o, y: p.y + go[1] * o, z: p.z + go[2] * o, yaw: p.yaw, leg: p.leg, done: false }; };
  for (let i = 0; i <= N; i++) {
    const t = Math.min(time, i / HZ), dt = t - was, u = Math.max(0, t - FIRST), p = path(u), m = ghostMotion(ghost, u, EVERY, (_, s) => { const q = path(s); return q.leg === p.leg ? q : p; }); was = t;
    if (p.leg !== leg) { leg = p.leg; R.cut(); } wheel += m.speed / WHEEL_R * dt;
    const crank = legs.step(dt, { pedal: eye.see(dt, m.speed, m.pitch), speed: m.speed, lean: m.lean });
    R.t = t; R.push({ ...p, pitch: m.pitch, lean: m.lean, wheel, crank, speed: m.speed, look: Math.max(-0.5, Math.min(0.5, m.turn * WATCH.LOOK)) });
  }
  const c = R.clip(0, time, label); return c.length > 1 ? c : null;
}

// Two runs side by side are as long as the longer one: who is down first brakes behind the line and waits there. ground: (x, z) -> m
export function waitFor(clip, secs, ground = null) {
  const n = clip.length, had = clip.duration; if (!n || secs <= had + 1e-6) return clip; const f = clip.frame(n - 1), h = clip.heading(had), v = f.speed, a = Math.max(WATCH.STOP, v * v / (2 * WATCH.ROOM)), W = clip.d.length / n, more = Math.ceil((secs - had) * WATCH.HZ);
  const ts = new Float64Array(n + more), d = new Float32Array((n + more) * W); ts.set(clip.ts); d.set(clip.d); const R = new Recorder({ hz: WATCH.HZ, keep: 1 });
  for (let i = 1; i <= more; i++) {
    const t = Math.min(secs - had, i / WATCH.HZ), on = Math.min(t, v / a), s = v * on - a * on * on / 2, x = f.x + h.x * s, z = f.z + h.z * s, k = Math.max(0, 1 - 2 * t);
    R.reset(); R.pendingCut = 0; R.push({ ...f, x, z, y: ground ? ground(x, z) : f.y, speed: v - a * on, wheel: f.wheel + s / WHEEL_R, lean: f.lean * k, steer: f.steer * k, look: f.look * k, skid: 0, crash: 0, fall: 0 }); d.set(R.d.subarray(0, W), (n + i - 1) * W); ts[n + i - 1] = had + t;
  }
  return new Clip(ts, d, clip.label, clip.marks);
}

// What the replay opens with. theirs: { ghost, time, who } and mine: { clip } of the run just ridden, or null -> { clip: the one the clock and your own bike go by,
// company: [Past], who: whom it follows, solo: nobody is here but them }
export function beside(theirs, mine, ground) {
  let t = runClip(theirs.ghost, theirs.time, theirs.who.name); if (!t) return null; if (!mine) return { clip: t, company: [new Past('run', theirs.who, t, 0)], who: 'run', solo: true };
  const secs = Math.max(t.duration, mine.clip.duration), c = waitFor(mine.clip, secs, ground); t = waitFor(t, secs, ground); return { clip: c, company: [new Past('run', theirs.who, t, 0)], who: 'run', solo: false };
}

// How far apart the two are at t: s the one who is followed is ahead (+) of the other (-: behind), measured where the one behind is now. A, B: what src/coach.js
// readLine made of each ({ t: when they came by, every `grid` m }), A of the one followed. null before the first metres and once either is down
export function gapAt(A, B, t, grid) {
  const where = (T) => { let lo = 0, hi = T.length - 1; if (t < T[1] || t >= T[hi]) return null; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; } return lo + (t - T[lo]) / Math.max(1e-6, T[hi] - T[lo]); };
  const a = where(A.t), b = where(B.t); if (a == null || b == null) return null; const back = a < b ? a : b, T = a < b ? B.t : A.t, i = Math.min(T.length - 2, Math.floor(back)), came = T[i] + (T[i + 1] - T[i]) * (back - i); return (a < b ? -1 : 1) * (t - came);
}
