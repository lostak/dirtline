// Every trail has a tune of its own, worked out from its name: key, mode, chords, beat and a small melody that comes back. How much of it plays
// goes by how you ride: pads alone while you stand, bass and drums as you roll, everything at speed; in the air the drums let go and come
// back as you land. Pure (tests/tune.accuracy.test.js); src/band.js plays it, with nothing but oscillators and noise.
import { rng } from './geo.js';

export const TUNE = {
  STEPS: 16, BARS: 8,                       // sixteenths to a bar, bars to a phrase
  PAD: [55, 70], BASS: [33, 44], LEAD: [67, 86],   // where the parts lie (MIDI)
  SPEEDS: [0.8, 3.5, 8, 13],                // m/s from which the next layer may come in
  UP: 0.9, DOWN: 0.28,                      // layers a second it grows, and how slowly it goes again
  AIR: 0.45,                                // s in the air until the drums let go
};
// semitones over the root; which chords lead well into each other there (steps of the mode, none of them diminished); the five notes of the melody
export const MODES = {
  dorian: { at: [0, 2, 3, 5, 7, 9, 10], chords: [[0, 3, 0, 6], [0, 2, 3, 6], [0, 6, 3, 0]], five: [0, 2, 3, 4, 6] },
  aeolian: { at: [0, 2, 3, 5, 7, 8, 10], chords: [[0, 5, 2, 6], [0, 3, 5, 6], [5, 6, 0, 2]], five: [0, 2, 3, 4, 6] },
  mixolydian: { at: [0, 2, 4, 5, 7, 9, 10], chords: [[0, 6, 3, 0], [0, 3, 6, 3], [0, 4, 3, 6]], five: [0, 1, 2, 4, 5] },
  ionian: { at: [0, 2, 4, 5, 7, 9, 11], chords: [[0, 4, 5, 3], [0, 5, 3, 4], [3, 4, 5, 0]], five: [0, 1, 2, 4, 5] },
};
// kick, snare, closed hat by sixteenths (how hard), the bass's rhythm [step, length, 0 root 1 fifth 2 octave], beats a minute, and how much the odd sixteenths drag
export const BEATS = {
  broken: { kick: { 0: 1, 6: 0.55, 10: 0.9 }, snare: { 4: 0.9, 7: 0.18, 9: 0.14, 12: 1, 15: 0.2 }, hat: [0.7, 0.2, 0.5, 0.25], bass: [[0, 3, 0], [6, 2, 0], [10, 4, 1]], bpm: [84, 93], swing: 0.12 },
  four: { kick: { 0: 1, 4: 0.9, 8: 1, 12: 0.9 }, snare: { 4: 0.6, 12: 0.7 }, hat: [0.15, 0.1, 0.75, 0.2], bass: [[2, 2, 0], [6, 2, 0], [10, 2, 2], [14, 2, 1]], bpm: [106, 116], swing: 0 },
  half: { kick: { 0: 1, 3: 0.5, 11: 0.8 }, snare: { 8: 1, 14: 0.2 }, hat: [0.6, 0.3, 0.6, 0.4], bass: [[0, 6, 0], [8, 2, 1], [11, 5, 0]], bpm: [74, 84], swing: 0.16 },
};
const hash = (s) => { let h = 2166136261; for (const c of String(s).toLowerCase()) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };
const pick = (r, list) => list[Math.min(list.length - 1, Math.floor(r() * list.length))], into = (m, [a, b]) => { while (m < a) m += 12; while (m > b) m -= 12; return m; };

export function tuneOf(name) {
  const r = rng(hash(name)); for (let i = 0; i < 4; i++) r(); const mode = pick(r, Object.keys(MODES)), beat = pick(r, Object.keys(BEATS)), root = Math.floor(r() * 12), [a, b] = BEATS[beat].bpm;
  // two bars of melody: where its notes fall, and how it moves over the five notes, in small steps mostly
  const rhythm = pick(r, [[0, 3, 6, 12, 18, 22], [0, 4, 7, 10, 16, 20, 23], [2, 6, 8, 14, 18, 24], [0, 6, 12, 16, 22, 28], [0, 2, 6, 10, 16, 26], [4, 7, 12, 20, 23, 28]]); let at = Math.floor(r() * 5);
  const line = rhythm.map((s, i) => { if (i) at = Math.max(-2, Math.min(8, at + pick(r, [-2, -1, -1, 1, 1, 2, 3, -3]))); return { s, n: at, v: 0.6 + 0.4 * r() }; }), last = line.at(-1), other = line.map((o) => ({ ...o, n: Math.max(-2, Math.min(9, o.n + (o === last ? -1 : 2))) }));
  return { name: String(name), root, mode, beat, bpm: Math.round(a + (b - a) * r()), chords: pick(r, MODES[mode].chords), line, other, shade: r() };
}
// seconds of a sixteenth, and when step s of the tune comes (the odd ones a little late)
export const stepOf = (t) => 15 / t.bpm;
export const whenOf = (t, s) => (s + (s % 2 ? BEATS[t.beat].swing : 0)) * stepOf(t);
const degree = (t, d) => { const M = MODES[t.mode].at; return t.root + M[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7); };
export const chordOf = (t, bar) => t.chords[Math.floor(bar / (t.beat === 'four' ? 2 : 1)) % 4];
export const chordNotes = (t, bar) => [0, 2, 4, 6].map((k) => into(48 + degree(t, chordOf(t, bar) + k), TUNE.PAD)).sort((a, b) => a - b);
export const scaleOf = (t) => MODES[t.mode].at.map((k) => (t.root + k) % 12);

// What is played on step s (0 .. 15) of bar `bar`, at so much of it: layers 0 .. 4. [{ p: part, m: MIDI or 0, v: how hard, n: sixteenths long }]
export function notesAt(t, bar, s, layers, drums = true) {
  const out = [], B = BEATS[t.beat], k = bar % TUNE.BARS, d = chordOf(t, bar), chord = chordNotes(t, bar), fill = k === TUNE.BARS - 1 && s >= 12 && layers >= 2, add = (p, m, v, n) => out.push({ p, m, v, n });
  if (s === 0) for (const m of chord) add('pad', m, 0.75, TUNE.STEPS);
  if (layers >= 1) for (const [at, n, how] of B.bass) if (at === s) add('bass', into(36 + degree(t, d + (how === 1 ? 4 : 0)) + (how === 2 ? 12 : 0), how === 2 ? [TUNE.BASS[0] + 12, TUNE.BASS[1] + 12] : TUNE.BASS), at ? 0.8 : 1, n);
  if (drums) {
    if (layers >= 1 && B.kick[s] && !fill && (layers >= 2 || B.kick[s] > 0.6)) add('kick', 0, B.kick[s], 1);
    if (layers >= 2 && B.snare[s] && !fill) add('snare', 0, B.snare[s], 1); if (fill) add('snare', 0, 0.35 + (s - 12) * 0.2, 1);
    if (layers >= 2 && (layers >= 3 || s % 2 === 0)) add('hat', 0, B.hat[s % 4], 1);
  }
  // the melody: twice, answered, and once more; while you stand only the first notes of every other time
  const two = Math.floor(k / 2), line = two === 2 ? t.other : t.line, S = (k % 2) * TUNE.STEPS + s, hit = line.findIndex((o) => o.s === S);
  if (hit >= 0 && (layers >= 2 || (hit < 3 && two % 2 === 0))) {
    const o = line[hit], five = MODES[t.mode].five, j = ((o.n % 5) + 5) % 5; let m = 60 + degree(t, five[j]) + 12 * Math.floor(o.n / 5); m = into(m, TUNE.LEAD);
    if (s % 8 === 0) { const C = [0, 2, 4].map((q) => (degree(t, d + q) % 12 + 12) % 12); let best = m, bd = 99; for (let q = -6; q <= 6; q++) if (C.includes((m + q) % 12) && Math.abs(q) < bd) { bd = Math.abs(q); best = m + q; } m = best; }   // (on the beat it lands on the chord)
    add('pluck', m, o.v * (layers >= 2 ? 1 : 0.7), 3);
  }
  if (layers >= 3 && s % 2 === (t.beat === 'four' ? 1 : 0)) add('arp', 12 + chord[(s / 2 + bar | 0) % chord.length], 0.35 + 0.15 * ((s >> 1) % 2), 1);
  if (layers >= 4 && s === 0 && k % 4 === 0) add('crash', 0, 0.6, 8);
  return out;
}

// How much of it plays, from how you ride
export class Energy {
  constructor() { this.now = 0; this.air = 0; }
  // o: { speed, air: off the ground, calm: a menu is open or you are on a lift, race: the clock runs }; -> { layers, drums, landed: the drums come back now }
  step(dt, o) {
    let want = TUNE.SPEEDS.filter((v) => o.speed >= v).length; if (o.race) want = Math.max(want, 2); if (o.calm) want = Math.min(want, 1); const was = this.air >= TUNE.AIR;
    if (o.air) this.air += dt; else this.air = 0; const d = want - this.now; if (!o.air) this.now += d > 0 ? Math.min(d, dt * TUNE.UP) : Math.max(d, -dt * TUNE.DOWN);
    return { layers: Math.floor(this.now + 1e-6), drums: this.air < TUNE.AIR, landed: was && !o.air };
  }
}
