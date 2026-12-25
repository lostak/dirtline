// Tricks with the hands and the feet, over a jump: a barspin and a tailwhip (a tap of the trick key), a no-hander and a superman
// (the key held with the stick back or forward), next to the whip that holding it alone has always been (src/bike.js). A spin takes the
// time it takes, so one that would not be round before the ground comes never starts; what is held has to be let go of
// before landing, like a whip. Pure: src/model.js poses the rider from the four numbers here:
//   bars, tail: rad the bars, or the bike under the rider, have gone round (+ clockwise from above); sup, noh: 0..1 stretched out behind, hands off
export const STYLE = {
  TAP: 0.22,                        // s: the key let go sooner than this is a tap
  BARS: 0.44, TAIL: 0.62,           // s a barspin and a tailwhip take
  WINDOW: 0.12,                     // s of one that may be left when the wheels touch: it finishes on the ground
  IN: 5, OUT: 7,                    // a second: how fast the rider gets into a held one, and out of it (a whip's own speeds)
  HELD: 0.8, OFF: 0.5,              // held far enough to count; not back far enough to land
  STICK: 0.5, FLIP: 0.8,            // of the stick: forward or back is meant; rad into a flip (or a spin) the stick goes on turning the bike
  MOST: 3,                          // spins of a kind in one jump that count
};
const S = STYLE, TAU = Math.PI * 2, SPINS = { bars: S.BARS, tail: S.TAIL };
export const WHY = { bars: 'Bars still turning', tail: 'Bike still going round', sup: 'Still off the bike', noh: 'No hands on the bars' };
// s until the ground comes, along the line it flies (air resistance is little; it looks two seconds ahead at most)
export function airLeft(world, p, v, G = 9.81) {
  for (let t = 0.05; t < 2; t += 0.05) if (p.y + v.y * t - 0.5 * G * t * t <= world.height(p.x + v.x * t, p.z + v.z * t)) return t;
  return 2;
}
export const STYLE_KEYS = ['bars', 'tail', 'sup', 'noh'];
export const newStyle = () => ({ bars: 0, tail: 0, sup: 0, noh: 0, spin: null });      // spin: { kind, t, side } while something goes round

// how far round a spin is, 0..1, a fraction p of its time in: thrown, and caught
export const turned = (p) => { const q = Math.min(1, Math.max(0, p)); return q - 0.6 * Math.sin(TAU * q) / TAU; };
// how far the hands (a barspin) or the feet (a tailwhip) are off meanwhile
export const off = (angle) => { const q = Math.abs(angle) / TAU % 1, e = Math.min(1, q / 0.12, (1 - q) / 0.14); return e * e * (3 - 2 * e); };
const run = (y, dt) => {
  const o = y.spin; if (!o) return null; o.t += dt; const p = o.t / SPINS[o.kind]; if (p < 1) { y[o.kind] = o.side * TAU * turned(p); return null; }
  y[o.kind] = 0; y.spin = null; return o.kind;
};
const ease = (y, key, on, dt) => { y[key] += ((on ? 1.15 : 0) - y[key]) * Math.min(1, dt * (on ? S.IN : S.OUT)); if (!on && y[key] < 0.002) y[key] = 0; };

// One step in the air. A: the jump (src/bike.js b.air), y: the rider's newStyle(), inp: what is pressed; room: () => s until the ground comes.
// Returns { lean, steer, whip }: what is left of the stick for turning the bike (steer null: nothing, it straightens up), and whether this is a whip.
export function airStyle(A, y, inp, dt, room) {
  if (A.lock && !inp.trick) A.lock = false;              // a key held from pumping the lip: press again
  const down = !!inp.trick && !A.lock, done = run(y, dt); if (done) A[done] = (A[done] || 0) + 1;
  if (down && !A.key) {
    const l = inp.lean, s = inp.steer, along = Math.abs(l) > S.STICK && Math.abs(l) >= Math.abs(s);
    A.key = { t: 0, hold: along ? (l > 0 ? 'sup' : 'noh') : 'whip', tap: Math.abs(s) > S.STICK && !along ? 'tail' : 'bars', side: Math.sign(s) || 1, flip: Math.abs(A.flip) > S.FLIP, spin: Math.abs(A.spin) > S.FLIP };
  }
  const K = A.key; if (K && down) K.t += dt;
  if (K && !down) {
    // a tap: something goes round, if there is the time for it (and for what is going round already)
    if (K.t < S.TAP) { const left = y.spin ? SPINS[y.spin.kind] - y.spin.t : 0; if (left < 0.25 && !A.next && room() > left + SPINS[K.tap] + 0.05) A.next = K; }
    A.key = null;
  }
  if (A.next && !y.spin) { y.spin = { kind: A.next.tap, t: 0, side: A.next.side, flip: A.next.flip, turn: A.next.spin }; A.next = null; }
  const hold = K && down ? K.hold : null, o = y.spin;
  for (const k of ['sup', 'noh']) { ease(y, k, hold === k, dt); if (y[k] > S.HELD) A[k] = true; }
  // the stick that says which trick doesn't turn the bike as well, unless it was turning already; after a tailwhip not before it has been let go of
  if (o && o.kind === 'tail' && !o.turn) A.kept = true; else if (Math.abs(inp.steer) < 0.2 || (K && K.hold === 'whip' && K.t > S.TAP)) A.kept = false;
  return { lean: (hold === 'sup' || hold === 'noh') && !K.flip ? 0 : inp.lean, steer: A.kept ? null : inp.steer, whip: hold === 'whip' };
}
// the wheels touch: what is wrong, or null. A spin that is as good as round counts
export function landStyle(A, y) {
  for (const k of ['sup', 'noh']) if (y[k] > S.OFF) return WHY[k];
  const o = y.spin; if (o) { if (SPINS[o.kind] - o.t > S.WINDOW) return WHY[o.kind]; A[o.kind] = (A[o.kind] || 0) + 1; }
  return null;
}
// on the ground everything goes back to where it belongs
export function groundStyle(y, dt) { run(y, dt); ease(y, 'sup', false, dt); ease(y, 'noh', false, dt); }
export const styled = (A) => ({ bars: Math.min(S.MOST, A.bars || 0), tails: Math.min(S.MOST, A.tail || 0), sup: !!A.sup, noh: !!A.noh });

// ---- what friends see ----
// One number goes along with where you are: 1 a barspin, 2 a tailwhip (to the left: 3 and 4), 5 superman, 6 no-hander, and how far into it (0 .. 0.99)
export function packStyle(y) {
  const o = y && y.spin; if (o) return (o.kind === 'tail' ? 2 : 1) + (o.side < 0 ? 2 : 0) + Math.min(0.99, Math.max(0, o.t / SPINS[o.kind]));
  return !y ? 0 : y.sup > 0.1 && y.sup >= y.noh ? 5 + Math.min(0.99, y.sup * 0.8) : y.noh > 0.1 ? 6 + Math.min(0.99, y.noh * 0.8) : 0;
}
// played again at the other end: a few numbers a second say what it is, and it runs its own length between them
export class StyleView {
  constructor() { this.y = newStyle(); this.last = null; }
  step(dt, code = 0) {
    const y = this.y, n = Math.floor(code || 0), p = (code || 0) - n; run(y, dt);
    if (n >= 1 && n <= 4) {
      const kind = n % 2 ? 'bars' : 'tail', side = n > 2 ? -1 : 1, L = this.last, fresh = !L || L.n !== n || p < L.p - 0.3;    // (the same one again starts from the beginning)
      if (fresh && !(y.spin && y.spin.kind === kind && L && L.n === n && y.spin.t / SPINS[kind] < 0.5)) { y.bars = y.tail = 0; y.spin = { kind, t: p * SPINS[kind], side }; }
      this.last = { n, p };
    } else this.last = null;
    ease(y, 'sup', n === 5, dt); ease(y, 'noh', n === 6, dt); return y;
  }
}

// ---- the riders you meet and race ----
// What one of them does over a jump of `left` seconds (r: 0..1 their own number for this jump): how far into which trick they
// are t seconds in, as packStyle would say it, or null when they just jump it
export const SHOW = { SHARE: 0.55, FROM: 0.1, HOLD: 0.36 };
export function showOff(left, r) {
  const share = SHOW.SHARE * Math.min(1, left); if (r >= share) return null; const q = r / share, side = q * 997 % 1 < 0.5 ? 0 : 2;
  const spin = (n, len) => (t) => (t < SHOW.FROM ? 0 : n + side + Math.min(0.99, (t - SHOW.FROM) / len)), hold = (n) => (t) => (t > SHOW.FROM && t < left - SHOW.HOLD ? n : 0);
  const can = []; if (left > SHOW.FROM + S.BARS + 0.1) can.push(spin(1, S.BARS)); if (left > SHOW.FROM + S.TAIL + 0.1) can.push(spin(2, S.TAIL)); if (left > 0.85) can.push(hold(6)); if (left > 1) can.push(hold(5));
  return can.length ? can[Math.floor(q * can.length)] : null;
}
