// A film of a replay, worked out before a picture of it is drawn (pure, tested): which stretch of the riding, how time runs through it
// (your tricks slowly), which camera when, what is written on it. src/filming.js makes the file, src/main.js draws the pictures.
import { MARKS, camAt, markAt, shotAt } from './replay.js';

export const FILM = {
  FPS: 30,
  SLOW: 0.4, EASE: 0.3,            // how fast time runs through a trick, and the s of riding it takes to get there and back
  LEAST: 0.45,                     // s: a trick shorter than this is over before one sees that it is slow
  BEFORE: 3.2, AFTER: 2,           // s round a trick
  HERE: 10, MOST: 45,              // s of riding: from here on; all of it (a longer replay: the part round where you are)
  SHOT: 1.4,                       // s: no shot is shorter, unless the riding itself breaks off
  SETTLE: 30,                      // pictures drawn and thrown away first: the grass and the leaves are laid out for where you look
  KEY: 2,                          // s between pictures that stand on their own: what skipping through a film lands on
  BITS: 0.17,                      // bits a pixel: leaves and gravel are the hardest thing there is to squeeze
  TITLE: [0.25, 3.1], FADE: 0.35,  // s: when the name of the trail is up
};
// the shapes, by what they are for, and how many pixels the short side has
export const SHAPES = { tall: [9, 16], wide: [16, 9], square: [1, 1] };
export const SHAPE_NAME = { tall: 'Tall', wide: 'Wide', square: 'Square' };
export function sizeOf(shape, short = 1080) {
  const [a, b] = SHAPES[shape] || SHAPES.tall, k = short / Math.min(a, b), even = (v) => Math.round(v / 2) * 2; return [even(a * k), even(b * k)];
}
export const bitsOf = ([w, h], fps = FILM.FPS) => Math.round(w * h * fps * FILM.BITS);

// What can be filmed. marks: the tricks of whoever is followed, on the replay's clock; t: where you are in it; dur: how long it is.
// [{ what, from, to, mark }], in the order they are offered; the trick is the one at t, else the best
export function takes(marks, t, dur) {
  const out = [], best = [...marks].sort((a, b) => b.points - a.points || a.t - b.t)[0], m = markAt({ marks }, t) || best;
  if (m) out.push({ what: 'trick', from: Math.max(0, m.t - m.secs - FILM.BEFORE), to: Math.min(dur, m.t + FILM.AFTER), mark: m });
  if (dur > FILM.HERE + 1) { const from = Math.min(Math.max(0, t), dur - FILM.HERE); out.push({ what: 'here', from, to: from + FILM.HERE, mark: null }); }
  const from = dur > FILM.MOST ? Math.min(Math.max(0, t - FILM.MOST / 2), dur - FILM.MOST) : 0; out.push({ what: 'all', from, to: Math.min(dur, from + FILM.MOST), mark: null });
  return out;
}
// the tricks in a take that are shown slowly: the one it is about; else every one of ten seconds; of a whole run only the best, or it never ends
export function slowed(take, marks) {
  const long = marks.filter((m) => m.secs >= FILM.LEAST && m.t <= take.to && m.t - m.secs >= take.from); if (take.what === 'trick') return long.filter((m) => m === take.mark);
  return take.what === 'here' ? long : [...long].sort((a, b) => b.points - a.points || a.t - b.t).slice(0, 1);
}

// how fast time runs at t: 1, and FILM.SLOW through each of the tricks, eased on both sides
const smooth = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
export function rateAt(t, slow) {
  let k = 0; for (const m of slow) { const a = m.t - m.secs, b = m.t + 0.1; k = Math.max(k, Math.min(smooth((t - a + FILM.EASE) / FILM.EASE), smooth((b + FILM.EASE - t) / FILM.EASE))); }
  return 1 - (1 - FILM.SLOW) * k;
}
// the moment of riding each picture shows, and how fast time runs there
export function timeline(from, to, slow = [], fps = FILM.FPS) {
  const at = [], rate = []; for (let t = from; t <= to + 1e-9;) { const r = rateAt(t, slow); at.push(t); rate.push(r); t += r / fps; }
  return { at: Float64Array.from(at), rate: Float32Array.from(rate) };
}

// The cameras, when the director chooses them (Auto): its own shots (src/replay.js), and every trick from the side from just before it
// until it is landed. What is left of a shot beside that, if it is too short to see anything in, goes to its neighbour.
// from, to and the tricks are on the clip's own clock; [{ kind, from, to }], without a gap
export function shotsOf(clip, from, to, tricks = []) {
  const ends = clip.cuts.map((i) => clip.ts[i]).filter((t) => t > from && t < to), out = [];
  for (let a = from, n = 0; a < to - 1e-6 && n < 500; n++) {            // stretch by stretch: a shot never goes on after a fall put you back
    const b = ends.find((t) => t > a + 1e-6) ?? to, side = [], part = [];
    for (const m of tricks) { const p = Math.max(a, m.t - m.secs - 0.7), q = Math.min(b, m.t + 1.1); if (q - p < 0.3) continue; const last = side[side.length - 1]; if (last && p <= last.to + FILM.SHOT) last.to = Math.max(last.to, q); else side.push({ kind: 'side', from: p, to: q }); }
    const fill = (x, y) => { for (let t = x, k = 0; t < y - 1e-6 && k < 500; k++) { const s = shotAt(clip, t + 1e-6), e = Math.min(y, Math.max(s.to, t + 0.05)); part.push({ kind: s.kind, from: t, to: e }); t = e; } };
    let t = a; for (const s of side) { fill(t, s.from); part.push(s); t = s.to; } fill(t, b);
    for (let i = 0; i < part.length;) {                                  // (too short: the one before goes on; the first of all gives way to the next)
      if (part[i].to - part[i].from >= FILM.SHOT || part.length === 1 || side.includes(part[i])) { i++; continue; }
      if (i) { part[i - 1].to = part[i].to; part.splice(i, 1); } else { part[1].from = part[0].from; part.splice(0, 1); }
    }
    for (let i = 1; i < part.length;) if (part[i].kind === part[i - 1].kind && part[i].kind !== 'trailside') { part[i - 1].to = part[i].to; part.splice(i, 1); } else i++;
    out.push(...part); a = b;
  }
  return out;
}
export const shotNow = (shots, t) => { let on = shots[0]; for (const s of shots) if (s.from <= t + 1e-9) on = s; return on || null; };
// the film's camera at t of the clip: as the replay's, but the director's shots are the film's
export const filmCam = (mode, shots, clip, t, ground, free) => (mode === 'auto' && shots.length ? camAt('auto', clip, t, ground, free, shotNow(shots, t)) : camAt(mode, clip, t, ground, free));

// What is written on picture i of n: the trail's name for the first seconds, the trick from when it is clear which, each with how strongly (0 .. 1)
const fade = (t, a, b) => Math.min(1, Math.max(0, (t - a) / FILM.FADE), Math.max(0, (b - t) / FILM.FADE));
export function wordsAt(i, n, line, marks, fps = FILM.FPS) {
  const s = i / fps, all = n / fps, t = line.at[i], m = markAt({ marks }, t); let trick = null;
  if (m) { const r = line.rate[i]; trick = { words: m.words, secs: m.secs, points: m.points, k: fade(t / r, (m.t - m.secs * MARKS.FROM) / r, (Math.min(m.t + MARKS.AFTER, line.at[n - 1] + 1)) / r) }; }
  return { title: Math.max(0, fade(s, FILM.TITLE[0], Math.min(FILM.TITLE[1], all))), trick };
}
export const filmName = (photo, ext = 'mp4') => photo.replace(/\.png$/, `.${ext}`);
export const fmtSize = (bytes) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`);
