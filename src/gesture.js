// What riders tell each other with a hand off the bar: a wave, a hand up for a high five, a shaka, a fist, 'follow me', 'wait
// up'. They go with the words and signs that are sent anyway (src/crew.js SAYINGS and REACTIONS), so nothing more goes over the wire, and the
// riders you meet on the trail greet you too (src/locals.js). Two hands up side by side meet: a high five. Pure; src/model.js puts the hand there.
export const GESTURE = {
  IN: 0.2, OUT: 0.3,            // s for the hand to come off the bar, and back to it
  REACH: 0.585,                 // m: as far as an arm goes from its shoulder
  HALF: 0.185, LEAN: 0.22,      // m from the middle of a rider to a shoulder; how far they lean over to reach a hand
  LAST: { hi: 1.1, wave: 1.7, five: 4, slap: 0.75, shaka: 1.8, fist: 1.5, point: 1.7, stop: 2, throw: 0.7 },   // s
  NEAR: 2.2, REST: 5,           // m between two riders whose hands meet; s before the same two do it again
  HAIL: 40,                     // m: you can wave to somebody met on the trail from so far
  HELLO: 15,                    // m: somebody on the trail greets you so near
};
const G = GESTURE, smooth = (t) => { const q = Math.min(1, Math.max(0, t)); return q * q * (3 - 2 * q); };
// by what was said, or the sign that was sent
export const SAID = { 0: 'point', 1: 'stop', 3: 'fist' };              // Follow me, Wait up, Nice line!
export const SENT = { '👋': 'wave', '🙌': 'five', '🤙': 'shaka', '🔥': 'fist', '👏': 'fist' };
// where the hand is, from its shoulder: m out to that side, up, and ahead; t: s since it began
const AT = {
  hi: () => [0.3, 0.2, 0.26],
  wave: (t) => [0.24 + 0.16 * Math.sin(t * 11), 0.46, 0.1],
  five: (t) => [0.2, 0.5 + 0.015 * Math.sin(t * 5), 0.12],
  slap: (t, o) => { const q = smooth((t - 0.22) / 0.4); return [o * (1 - 0.35 * q), 0.26 + 0.12 * q, 0.1]; },
  shaka: (t) => [0.34, 0.32 + 0.02 * Math.sin(t * 9), 0.2],
  fist: (t) => [0.2, 0.3 + 0.16 * Math.abs(Math.sin(t * 6)), 0.16],
  point: (t) => [0.1, 0.22 + 0.24 * Math.max(0, Math.cos(t * 5.2)), 0.42],
  stop: () => [0.22, 0.5, 0.02],
  throw: (t) => { const q = smooth((t - 0.12) / 0.34); return [0.27 - 0.1 * q, 0.38 - 0.1 * q, -0.22 + 0.62 * q]; },   // (a snowball: src/snowball.js)
};
const OPEN = { hi: 0.8, wave: 1, five: 1, slap: 1, shaka: 0.35, point: 0.9, stop: 1 }, TURN = { slap: 1.35, five: 0.5 };   // how open the hand is; rad the palm turns from ahead to the side
const LOOKS = new Set(['wave', 'five', 'slap']);   // (they look at whoever it is for)
export const KINDS = Object.keys(AT);
export class Gesture {
  constructor() { this.kind = null; this.t = 0; this.hand = -1; this.k = 0; this.reach = 0.5; this.lean = 0; this.rise = 0; }
  // hand: the left one (-1) or the right (1)
  // gap: m between the two bikes, rise: m the other one stands higher, for hands that meet half way
  start(kind, hand = -1, gap = 1.4, rise = 0) { this.rise = kind === 'slap' ? Math.max(-0.16, Math.min(0.12, rise / 2)) : 0; const half = gap / 2 - G.HALF; this.lean = kind === 'slap' ? Math.min(G.LEAN, Math.max(0, half - 0.48)) : 0; this.reach = Math.min(0.52, Math.max(0.12, half - this.lean)); if (!AT[kind]) return false; if (!this.kind || this.hand !== hand) this.k = 0; this.kind = kind; this.t = 0; this.hand = hand < 0 ? -1 : 1; return true; }
  stop() { this.kind = null; this.k = 0; }
  // busy: both hands are needed (a crash, a trick in the air, a manual)
  step(dt, busy = false) {
    if (!this.kind) return this; this.t += dt; const out = busy || this.t > G.LAST[this.kind];
    this.k = Math.max(0, Math.min(1, this.k + (out ? -dt / G.OUT : dt / G.IN))); if (out && this.k <= 0) this.kind = null; return this;
  }
  // { hand, k: 0 on the bar .. 1 there, at: [right, up, back] m from the shoulder, look: rad to the right, open: fingers, turn: rad of the palm, lean: m }, or null
  get pose() {
    if (!this.kind || this.k <= 0) return null; const [o, y, f] = AT[this.kind](this.t, this.reach), u = y + this.rise, l = Math.hypot(o, u, f), c = Math.min(1, G.REACH / l);
    return { hand: this.hand, k: smooth(this.k), at: [o * c * this.hand, u * c, -f * c], look: LOOKS.has(this.kind) ? this.hand * 0.5 : 0, open: OPEN[this.kind] || 0, turn: TURN[this.kind] || 0, lean: this.lean };
  }
}
// do these two meet? a, b: { gesture, x, z, yaw, speed }. Returns the hand each has towards the other ([a's, b's]), or null
const UP = (g) => !!g && (g.kind === 'five' || g.kind === 'wave') && g.t > 0.15;
export function meet(a, b) {
  if (!UP(a.gesture) || !UP(b.gesture) || (a.gesture.kind !== 'five' && b.gesture.kind !== 'five') || Math.hypot(a.x - b.x, a.z - b.z) > G.NEAR || Math.abs((a.speed || 0) - (b.speed || 0)) > 3) return null;
  const side = (p, q) => ((q.x - p.x) * Math.cos(p.yaw) - (q.z - p.z) * Math.sin(p.yaw) >= 0 ? 1 : -1); return [side(a, b), side(b, a)];
}
