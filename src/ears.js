// What a recorded ride sounds like: a recording has where the bike was and how it stood, not what it sounded like (src/replay.js). From one
// moment to the next this works out the rest, as the game's sound wants it (src/sound.js update and event): on the ground or not, how
// rough it is there, legs turning, the suspension at work, and what just happened: a landing and how hard, a fall. Pure, tested.
export const EARS = { UP: 0.12, OFF: 0.3, SOFT: 0.8, JUMP: 0.25, LEGS: 3, CLEAR: 0.1 };   // UP, OFF: m over the ground that are still / already in the air; SOFT: m/s of impact one hears; JUMP: s of riding between two moments that are not one ride; LEGS: rad/s of the cranks
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const SPIN = [['bars', 'bars'], ['tail', 'tail']];
export class Ears {
  constructor() { this.forget(); }
  forget() { this.was = null; this.up = false; this.spin = null; }
  // f: the frame at t (s of riding); ground: { y, onTrail, rough } there, `rate`: how fast time runs (0.25: everything slower, and so lower).
  // { bike, pedal, events } for the sound, or null for the first moment of all
  step(t, f, ground, rate = 1) {
    const w = this.was, high = f.y - ground.y, gone = w ? t - w.t : 0, fell = f.crash > 0; this.was = { t, high, crank: f.crank, sf: f.sf, sr: f.sr, crash: fell };
    if (!w || gone < 0 || gone > EARS.JUMP || f.cut && !w.cut) { this.up = !fell && high > EARS.OFF; this.spin = null; this.was.cut = f.cut; return null; } this.was.cut = f.cut;
    if (!(gone > 0)) { this.was = w; return null; }                    // (the same moment again: nothing new to hear)
    const events = [], up = this.up; this.up = !fell && high > (up ? EARS.UP : EARS.OFF); this.fall = up ? Math.max(this.fall || 0, (w.high - high) / gone) : 0;
    if (fell && !w.crash) events.push({ type: 'crash' }); else if (up && !this.up && !fell && this.fall > EARS.SOFT) events.push({ type: 'land', impact: Math.min(14, this.fall) });
    let spin = null; for (const [k, kind] of SPIN) if (Math.abs(f[k] || 0) > EARS.CLEAR) spin = kind; if (!spin || !this.spin || this.spin.kind !== spin) this.spin = spin ? { kind: spin } : null;
    const on = !this.up && !fell, v = Math.max(0, f.speed) * rate;
    return { events, pedal: on && (f.crank - w.crank) / gone > EARS.LEGS, bike: {
      speed: v, grounded: !this.up, crashed: fell, onTrail: !!ground.onTrail, rough: clamp((ground.onTrail ? 0.15 : 0.6) + (ground.rough || 0), 0, 1), skid: f.skid || 0, brakeOn: on ? f.brk || 0 : 0,
      suspVF: Math.abs(f.sf - w.sf) / gone * rate, suspVR: Math.abs(f.sr - w.sr) / gone * rate, sty: { sup: f.sup || 0, noh: f.noh || 0, spin: this.spin } } };
  }
}

// The sound of a film (src/filming.js): while its pictures are drawn, whatever the game would play is written down with the picture it
// belongs to, and played afterwards in one go, into a file instead of the speakers.
const PLAYED = ['update', 'event', 'thud', 'flop', 'splash', 'plank', 'slap', 'friends', 'car', 'rails', 'horn', 'thunder', 'bell', 'hoot', 'brook', 'crickets', 'crackle', 'lava', 'call', 'space'];
const SET = ['planks', 'loam', 'snow', 'rainLevel'];
const copy = (a) => (Array.isArray(a) ? a.map(copy) : a && typeof a === 'object' ? { ...a } : a);
export class Tape {
  // sound: the game's (src/sound.js); from now on it writes down what it is told to play, and is silent
  constructor(sound) { this.sound = sound; this.at = 0; this.list = []; this.on = true; for (const k of PLAYED) sound[k] = (...a) => { if (this.on) this.list.push({ i: this.at, k, a: a.map(copy), s: k === 'update' ? SET.map((q) => sound[q]) : null }); return 0; }; }
  // it plays again
  stop() { for (const k of PLAYED) delete this.sound[k]; }
}
// Play a tape on a sound that is built on `paper` (below). fps: pictures a second
export function playTape(tape, sound, paper, fps) {
  for (const { i, k, a, s } of tape.list) { paper.currentTime = i / fps; if (s) { SET.forEach((q, n) => { sound[q] = s[n]; }); sound.update(1 / fps, a[1], a[2], a[3]); } else sound[k](...a); }
}
// A sound card that only writes: everything is set up ahead, each thing at the time it is for, and then worked out as fast as the machine can
export function paperFor(ctx) { const p = { currentTime: 0, sampleRate: ctx.sampleRate, destination: ctx.destination, state: 'running' }; for (const k of ['createBuffer', 'createBufferSource', 'createBiquadFilter', 'createGain', 'createOscillator', 'createStereoPanner', 'createDelay', 'createConvolver']) if (ctx[k]) p[k] = (...a) => ctx[k](...a); return p; }
