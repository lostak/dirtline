// Replays and photos: the game keeps a recording of your riding (the bike's position and pose, 30 times a
// second, the last 10 minutes), so you can watch the last 30 seconds again at any time, or your whole run
// from the result card, in slow motion, from cinematic cameras, and take a photo of any moment.
// Pure (no DOM, no three.js): main.js poses the rider and places the camera from what this returns.

// One frame of the recording. `cut` = 1 on the first frame after a jump in the recording (a respawn, a
// teleport to a trail, the top of a lift): playback never slides the rider between the two sides of a cut.
// sf/sr: fork/shock travel vs sag, da: front wheel steering angle, stance: pumping body, look: head turn, stand: out of the saddle,
// air/ref/roll: turning about its middle in the air (src/airpose.js),
// up: the front wheel in the air in a manual (src/manual.js), fall/ft: in a crash, which one it is (0: none) and how many seconds in (the falls themselves are kept by main.js),
// bars/tail/sup/noh: tricks with the hands and feet (src/style.js)
export const FIELDS = ['x', 'y', 'z', 'yaw', 'pitch', 'lean', 'steer', 'susp', 'crouch', 'wheel', 'crank', 'crash', 'spin', 'speed', 'fwd', 'sf', 'sr', 'da', 'stance', 'look', 'stand', 'air', 'ref', 'roll', 'fall', 'ft', 'up', 'bars', 'tail', 'sup', 'noh', 'skid', 'brk', 'cut'];
const N = FIELDS.length;
const I = Object.fromEntries(FIELDS.map((f, i) => [f, i]));
const ANGLES = new Set([I.yaw, I.pitch, I.lean, I.bars, I.tail]);   // wrap the short way round
const STEP = new Set([I.crash, I.cut, I.fall]);             // flags: no blending
const JUMP = 15;                                      // metres between two frames that can't be riding (1/30 s)

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// A ring buffer of frames on the riding clock: the clock only runs while you ride (not on a lift, not while
// the game waits for the ground, not during a replay), so a replay never shows the game standing still.
export class Recorder {
  // start: frames to make room for at first (it grows as it fills, for riders who may be gone in a minute); all of them if not given
  constructor({ hz = 30, keep = 600, start = Infinity } = {}) {
    this.step = 1 / hz;
    this.most = Math.ceil(keep * hz) + 2; this.cap = Math.min(this.most, start);
    this.ts = new Float64Array(this.cap);
    this.d = new Float32Array(this.cap * N);
    this.n = 0; this.head = 0;        // frames held, next slot
    this.t = 0; this.acc = 0;
    this.pendingCut = 1;              // the first frame ever starts a segment
    this.hardAt = 0;                  // the last hard cut: instant replays start after it
    this.marks = [];                  // what you landed: { t, secs, words, points }, in order (note)
  }
  // a new place: forget everything (positions are in that place's own frame)
  reset() { this.marks = []; this.n = 0; this.head = 0; this.acc = 0; this.pendingCut = 1; this.hardAt = this.t; }
  get start() { return this.n ? this.ts[(this.head - this.n + this.cap) % this.cap] : this.t; }
  get end() { return this.n ? this.ts[(this.head - 1 + this.cap) % this.cap] : this.t; }
  // dt seconds of riding have passed; s = the bike's state after them. Keeps one frame every 1/hz s.
  tick(dt, s) {
    if (!(dt > 0)) return;
    this.t += dt; this.acc += dt;
    if (this.acc + 1e-9 >= this.step) { this.acc %= this.step; this.push(s); }
  }
  // a frame right now (the start and the end of a timed run, so its replay is exactly as long as its time)
  mark(s) { if (!this.n || this.end < this.t) this.push(s); }
  // the next frame is a jump: hard = you went somewhere else (a teleport, a lift); soft = a respawn
  cut(hard = false) { this.pendingCut = 1; if (hard) this.hardAt = this.t + 1e-6; }
  // something worth finding again has just happened: a landing, secs after it began
  note(secs, words, points) { while (this.marks.length && this.marks[0].t < this.start) this.marks.shift(); this.marks.push({ t: this.t, secs, words, points }); }
  grow() {
    const cap = Math.min(this.most, this.cap * 2), ts = new Float64Array(cap), d = new Float32Array(cap * N), h = this.head, back = this.cap - h;   // full: the oldest is the next to go
    ts.set(this.ts.subarray(h)); ts.set(this.ts.subarray(0, h), back); d.set(this.d.subarray(h * N)); d.set(this.d.subarray(0, h * N), back * N);
    this.ts = ts; this.d = d; this.head = this.cap; this.cap = cap;
  }
  push(s) {
    if (this.n === this.cap && this.cap < this.most) this.grow();
    const o = this.head * N, d = this.d;
    for (let k = 0; k < N - 1; k++) d[o + k] = +s[FIELDS[k]] || 0;
    // a big jump between frames is a cut even if nobody said so
    if (this.n && !this.pendingCut) {
      const p = ((this.head - 1 + this.cap) % this.cap) * N;
      if (Math.hypot(d[o] - d[p], d[o + 2] - d[p + 2]) > JUMP) this.pendingCut = 1;
    }
    d[o + I.cut] = this.pendingCut; this.pendingCut = 0;
    this.ts[this.head] = this.t;
    this.head = (this.head + 1) % this.cap;
    this.n = Math.min(this.n + 1, this.cap);
  }
  // the frames from time `from` to `to` (riding clock) as a clip that starts at 0
  clip(from = -Infinity, to = Infinity, label = '') {
    const idx = [];
    for (let j = 0; j < this.n; j++) {
      const i = (this.head - this.n + j + this.cap) % this.cap, t = this.ts[i];
      if (t >= from - 1e-9 && t <= to + 1e-9) idx.push(i);
    }
    const ts = new Float64Array(idx.length), d = new Float32Array(idx.length * N);
    const t0 = idx.length ? this.ts[idx[0]] : 0;
    idx.forEach((i, j) => { ts[j] = this.ts[i] - t0; d.set(this.d.subarray(i * N, i * N + N), j * N); });
    if (idx.length) d[I.cut] = 1;
    const end = idx.length ? this.ts[idx[idx.length - 1]] : 0, c = new Clip(ts, d, label, this.marks.filter((m) => m.t - m.secs >= t0 - 0.1 && m.t <= end + 0.1).map((m) => ({ ...m, t: Math.min(m.t, end) - t0 })));
    c.from = t0; return c;   // (when it began, on the riding clock)
  }
  // the last `secs` seconds since you last went somewhere else
  recent(secs = 30, label = '') { return this.clip(Math.max(this.t - secs, this.hardAt), this.t, label); }
}

// A recorded stretch of riding, from t = 0 to duration.
export class Clip {
  constructor(ts, d, label = '', marks = []) {
    this.ts = ts; this.d = d; this.label = label; this.marks = marks;
    this.cuts = [];   // frame indices that start a stretch
    for (let i = 0; i < ts.length; i++) if (i === 0 || d[i * N + I.cut]) this.cuts.push(i);
  }
  get length() { return this.ts.length; }
  get duration() { return this.ts.length ? this.ts[this.ts.length - 1] : 0; }
  frame(i) { const o = i * N, f = {}; for (let k = 0; k < N; k++) f[FIELDS[k]] = this.d[o + k]; f.t = this.ts[i]; return f; }
  // the last frame at or before t
  indexAt(t) {
    let lo = 0, hi = this.ts.length - 1;
    if (hi < 0) return -1;
    if (t <= this.ts[0]) return 0;
    if (t >= this.ts[hi]) return hi;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.ts[m] <= t) lo = m; else hi = m; }
    return lo;
  }
  // the rider at time t, blended between the two frames around it (never across a cut)
  sample(t) {
    const n = this.ts.length; if (!n) return null;
    t = Math.max(0, Math.min(this.duration, t));
    const i = this.indexAt(t), j = Math.min(n - 1, i + 1);
    const a = i * N, b = j * N, d = this.d;
    const span = this.ts[j] - this.ts[i];
    const k = j === i || d[b + I.cut] || span <= 0 ? 0 : (t - this.ts[i]) / span;
    const f = { t };
    for (let q = 0; q < N; q++) {
      const va = d[a + q], vb = d[b + q];
      f[FIELDS[q]] = STEP.has(q) ? (k < 1 ? va : vb) : ANGLES.has(q) ? va + wrap(vb - va) * k : va + (vb - va) * k;
    }
    f.cut = d[a + I.cut];
    return f;
  }
  // when the stretch of riding that t is in began (the last cut at or before t)
  seg(t) {
    const i = this.indexAt(t), c = this.cuts;
    let lo = 0, hi = c.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (c[m] <= i) lo = m; else hi = m - 1; }
    return lo;
  }
  segStart(t) { return this.ts.length ? this.ts[this.cuts[this.seg(t)]] : 0; }
  segEnd(t) { const k = this.seg(t) + 1; return k < this.cuts.length ? this.ts[this.cuts[k] - 1] : this.duration; }
  // direction of travel around t (smoothed over half a second, inside one stretch), as a unit {x, z}
  heading(t, span = 0.5) {
    const s0 = this.segStart(t), s1 = this.segEnd(t);
    const a = this.sample(Math.max(s0, t - span)), b = this.sample(Math.min(s1, t + span * 0.2));
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
    if (L > 0.4) return { x: dx / L, z: dz / L };
    const f = this.sample(t);
    return { x: -Math.sin(f.yaw), z: -Math.cos(f.yaw) };
  }
}

// The tricks to put in front of whoever watches: the best MARKS.MOST of them, in the order they came, the best one of all starred.
// at: where to look from (a moment before it began). now: the one being done, or just landed, at t
export const MARKS = { MOST: 12, BEFORE: 0.6, FROM: 0.8, AFTER: 1.6 };   // FROM: the share of the flight before the landing in which it is named: a quick trick is over half way
export function marksOf(clip) {
  const best = [...clip.marks].sort((a, b) => b.points - a.points || a.t - b.t).slice(0, MARKS.MOST);
  return best.map((m) => ({ ...m, best: m === best[0], at: Math.max(0, m.t - m.secs - MARKS.BEFORE) })).sort((a, b) => a.t - b.t);
}
export const markAt = (clip, t) => { let on = null; for (const m of clip.marks) if (t >= m.t - m.secs * MARKS.FROM && t <= m.t + MARKS.AFTER) on = m; return on; };

// Playback: play / pause, slow motion, seek. Stops (paused) at the end; play from the end starts over.
export const SPEEDS = [0.25, 0.5, 1, 2];
export class Player {
  constructor(clip) { this.clip = clip; this.t = 0; this.speed = 1; this.playing = true; }
  get duration() { return this.clip.duration; }
  get ended() { return this.t >= this.duration - 1e-9; }
  tick(dt) {
    if (!this.playing) return this.t;
    this.t = Math.min(this.duration, this.t + dt * this.speed);
    if (this.ended) { this.t = this.duration; this.playing = false; }   // exactly the end, not 1e-15 short
    return this.t;
  }
  seek(t) { this.t = Math.max(0, Math.min(this.duration, Number(t) || 0)); return this.t; }
  nudge(dt) { return this.seek(this.t + dt); }
  toggle() { if (this.playing) this.playing = false; else { if (this.ended) this.t = 0; this.playing = true; } return this.playing; }
  setSpeed(v) { if (SPEEDS.includes(+v)) this.speed = +v; return this.speed; }
}

// ---------- cameras ----------
export const CAMS = ['auto', 'chase', 'side', 'trailside', 'drone', 'free'];
export const CAM_NAME = { auto: 'Auto', chase: 'Chase', side: 'Side', trailside: 'Trailside', drone: 'Drone', free: 'Free' };
// Auto: the director cuts between shots every few seconds, the same shot for the same moment every time
// (so scrubbing back shows what you saw). A stretch shorter than a shot keeps the shot it started with.
export const SHOT_LEN = 4;
const SHOTS = ['chase', 'trailside', 'side', 'trailside', 'drone'];
export function shotAt(clip, t) {
  const s0 = clip.segStart(t), k = Math.floor((t - s0) / SHOT_LEN);
  // vary the order between stretches so every respawn doesn't open on the same shot
  const seg = Math.round(s0 * 10);
  return { kind: SHOTS[(k + seg) % SHOTS.length], from: s0 + k * SHOT_LEN, to: Math.min(s0 + (k + 1) * SHOT_LEN, clip.segEnd(t)) };
}

// Where the camera is (eye) and what it looks at, for a camera mode at time t. ground(x, z) = terrain height.
// free = { yaw, pitch, dist } for the free camera (orbits the rider). shot: the director's, if a film has its own (src/film.js).
export function camAt(mode, clip, t, ground, free = { yaw: 0, pitch: 0.35, dist: 6 }, shot = null) {
  const f = clip.sample(t);
  if (!f) return null;
  const look = { x: f.x, y: f.y + 1.0, z: f.z };
  const h = clip.heading(t);
  const side = { x: -h.z, z: h.x };   // to the rider's right
  let eye, kind = mode;
  if (mode === 'auto') {
    const s = shot || shotAt(clip, t); kind = s.kind;
    if (kind === 'trailside') {
      // a fixed spot by the trail, about where the rider will be two thirds of the way through the shot
      const at = s.from + (s.to - s.from) * 0.65, p = clip.sample(at), hh = clip.heading(at), sd = { x: -hh.z, z: hh.x };
      const sgn = Math.floor(s.from / SHOT_LEN) % 2 ? 1 : -1;
      eye = { x: p.x + sd.x * 6 * sgn + hh.x * 3, y: 0, z: p.z + sd.z * 6 * sgn + hh.z * 3 };
      eye.y = ground(eye.x, eye.z) + 1.5;
      return clampEye({ eye, look, kind }, ground);
    }
  }
  if (kind === 'chase' || kind === 'auto') {
    kind = 'chase';
    eye = { x: f.x - h.x * 5.2, y: f.y + 2.3, z: f.z - h.z * 5.2 };
    look.x += h.x * 4; look.z += h.z * 4; look.y -= 0.4;
  } else if (kind === 'side') {
    eye = { x: f.x + side.x * 6.5 - h.x * 1.5, y: f.y + 1.4, z: f.z + side.z * 6.5 - h.z * 1.5 };
  } else if (kind === 'trailside') {
    // a fixed spot ahead by the trail, moved on each time the rider passes it (like the riding camera)
    const s0 = clip.segStart(t), k = Math.floor((t - s0) / 3), at = Math.min(clip.segEnd(t), s0 + k * 3 + 2.2);
    const p = clip.sample(at), hh = clip.heading(at), sd = { x: -hh.z, z: hh.x };
    eye = { x: p.x + sd.x * 5 + hh.x * 2, y: 0, z: p.z + sd.z * 5 + hh.z * 2 };
    eye.y = ground(eye.x, eye.z) + 1.5;
  } else if (kind === 'drone') {
    // high and slowly circling
    const a = Math.atan2(-h.x, -h.z) + Math.sin(t * 0.18) * 0.9;
    eye = { x: f.x + Math.sin(a) * 11, y: f.y + 7.5, z: f.z + Math.cos(a) * 11 };
  } else {
    kind = 'free';
    const pitch = Math.max(-0.15, Math.min(1.45, free.pitch)), dist = Math.max(1.5, Math.min(40, free.dist));
    eye = { x: look.x + Math.sin(free.yaw) * Math.cos(pitch) * dist, y: look.y + Math.sin(pitch) * dist, z: look.z + Math.cos(free.yaw) * Math.cos(pitch) * dist };
  }
  return clampEye({ eye, look, kind }, ground);
}
const clampEye = (c, ground) => { const g = ground(c.eye.x, c.eye.z) + 0.6; if (c.eye.y < g) c.eye.y = g; return c; };

// ---------- photos ----------
// Photos render at least twice the screen's pixels (sharper on a desktop monitor), at most 3840 px wide.
export function photoScale(w, h, dpr = 1, max = 3840) { return Math.max(0.5, Math.min(Math.max(dpr || 1, 2), max / Math.max(w, h, 1))); }
const slug = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const p2 = (n) => String(n).padStart(2, '0');
export function photoName(place, trail, date = new Date()) {
  const parts = ['dirtline', slug(place), slug(trail)].filter(Boolean);
  return `${parts.join('-')}-${date.getFullYear()}${p2(date.getMonth() + 1)}${p2(date.getDate())}-${p2(date.getHours())}${p2(date.getMinutes())}${p2(date.getSeconds())}.png`;
}
// The caption on a photo: the trail (or the place) big, then the place, the speed and the run clock.
// rider: whose picture it is when it isn't you; company: who else is in it (src/company.js withWords)
export function photoCaption({ trail = '', place = '', speed = 0, imperial = false, clock = '', trick = '', rider = '', company = '' } = {}) {
  const v = Math.round(speed * (imperial ? 2.23694 : 3.6));
  const line = [rider, trick, trail ? place : '', speed == null ? '' : `${v} ${imperial ? 'mph' : 'km/h'}`, clock, company].filter(Boolean).join(' · ');
  return { title: trail || place || 'Dirtline', line };
}
// How far up a picture of H pixels goes so that its middle is that of the free part between the bars (top, bottom: where that begins and
// ends): not at all where that is little, a fifth of it at most
export function liftOf(H, top, bottom) { const up = Math.round(H / 2 - (top + bottom) / 2); return up < H * 0.02 ? 0 : Math.min(Math.round(H * 0.2), up); }
// replay clock: 0:07.4
export function fmtClock(s) {
  const ds = Math.max(0, Math.floor((Number(s) || 0) * 10 + 1e-6)), m = Math.floor(ds / 600), r = ds - m * 600;
  return `${m}:${r < 100 ? '0' : ''}${(r / 10).toFixed(1)}`;
}
