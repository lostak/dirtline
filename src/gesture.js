// What riders tell each other with a hand off the bar: a wave, a hand up for a high five, a shaka, a fist, 'follow me', 'wait
// up'. They go with the words and signs that are sent anyway (src/crew.js SAYINGS and REACTIONS), so nothing more goes over the wire, and the
// riders you meet on the trail greet you too (src/locals.js). Two hands up side by side meet: a high five. Pure; src/model.js puts the hand there.
export const GESTURE = {
  IN: 0.2, OUT: 0.3,            // s for the hand to come off the bar, and back to it
  REACH: 0.585,                 // m: as far as an arm goes from its shoulder
  LAST: { wave: 1.7, five: 4, slap: 0.75, shaka: 1.8, fist: 1.5, point: 1.7, stop: 2 },   // s
  NEAR: 3.2, REST: 5,           // m between two riders whose hands meet; s before the same two do it again
  HELLO: 15,                    // m: somebody on the trail greets you so near
};
const G = GESTURE, smooth = (t) => { const q = Math.min(1, Math.max(0, t)); return q * q * (3 - 2 * q); };
// by what was said, or the sign that was sent
export const SAID = { 0: 'point', 1: 'stop', 3: 'fist' };              // Follow me, Wait up, Nice line!
export const SENT = { '👋': 'wave', '🙌': 'five', '🤙': 'shaka', '🔥': 'fist', '👏': 'fist' };
// where the hand is, from its shoulder: m out to that side, up, and ahead; t: s since it began
const AT = {
  wave: (t) => [0.24 + 0.16 * Math.sin(t * 11), 0.46, 0.1],
  five: (t) => [0.2, 0.5 + 0.015 * Math.sin(t * 5), 0.12],
  slap: (t) => [0.5 - 0.22 * smooth((t - 0.3) / 0.3), 0.3, 0.12],
  shaka: (t) => [0.34, 0.32 + 0.02 * Math.sin(t * 9), 0.2],
  fist: (t) => [0.2, 0.3 + 0.16 * Math.abs(Math.sin(t * 6)), 0.16],
  point: (t) => [0.1, 0.22 + 0.24 * Math.max(0, Math.cos(t * 5.2)), 0.42],
  stop: () => [0.22, 0.5, 0.02],
};
export const KINDS = Object.keys(AT);
export class Gesture {
  constructor() { this.kind = null; this.t = 0; this.hand = -1; this.k = 0; }
  // hand: the left one (-1) or the right (1)
  start(kind, hand = -1) { if (!AT[kind]) return false; if (!this.kind || this.hand !== hand) this.k = 0; this.kind = kind; this.t = 0; this.hand = hand < 0 ? -1 : 1; return true; }
  stop() { this.kind = null; this.k = 0; }
  // busy: both hands are needed (a crash, a trick in the air, a manual)
  step(dt, busy = false) {
    if (!this.kind) return this; this.t += dt; const out = busy || this.t > G.LAST[this.kind];
    this.k = Math.max(0, Math.min(1, this.k + (out ? -dt / G.OUT : dt / G.IN))); if (out && this.k <= 0) this.kind = null; return this;
  }
  // { hand, k: 0 on the bar .. 1 there, at: [right, up, back] m from the shoulder }, or null
  get pose() {
    if (!this.kind || this.k <= 0) return null; const [o, u, f] = AT[this.kind](this.t), l = Math.hypot(o, u, f), c = Math.min(1, G.REACH / l);
    return { hand: this.hand, k: smooth(this.k), at: [o * c * this.hand, u * c, -f * c] };
  }
}
// do these two meet? a, b: { gesture, x, z, yaw, speed }. Returns the hand each has towards the other ([a's, b's]), or null
const UP = (g) => !!g && (g.kind === 'five' || g.kind === 'wave') && g.t > 0.15;
export function meet(a, b) {
  if (!UP(a.gesture) || !UP(b.gesture) || (a.gesture.kind !== 'five' && b.gesture.kind !== 'five') || Math.hypot(a.x - b.x, a.z - b.z) > G.NEAR || Math.abs((a.speed || 0) - (b.speed || 0)) > 3) return null;
  const side = (p, q) => ((q.x - p.x) * Math.cos(p.yaw) - (q.z - p.z) * Math.sin(p.yaw) >= 0 ? 1 : -1); return [side(a, b), side(b, a)];
}
