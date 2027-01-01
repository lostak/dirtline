// The air bag: a kicker and, right behind it, a long inflated landing, for learning what you dare not try on dirt. Whoever wants one
// puts it up on the nearest open slope; friends see it, ride it and land on it too. Nothing breaks on it: a trick that would have been
// landed counts as one, any other puts you into the air, and the game says how much was missing. Over the wire goes only where it
// stands, which way, and for how long still. This file is the rules, pure (tests/airbag.accuracy.test.js); what one sees is src/airbag-look.js,
// fetched when the first one goes up. Metres along it (s) go from the foot of the kicker downhill, across it (c) to the right.
export const BAG = {
  LAST: 1200, REST: 15000, N: 4,     // s one stands, ms between two you put up, how many stand at a time
  R: 7, END: 0.95, HALF: 1.5,       // m, rad, m: the kicker is a piece of a circle up to this angle over the hill, so wide to either side
  LEN: 29, WIDE: 5.4,                // m: the bag, and to either side
  HIGH: [2.7, 3.3, 0.5], TOP: 5,     // m over the hill: at its head, where it is highest (so far down it), at its foot
  ROUND: 0.9,                        // m over which its edges come down
  RUN: [18, 80], STEP: 2, BACK: 2,   // m: the run-up, in steps of so much; you stand so far before its start
  OUT: 14,                           // m free after it
  FAR: 16, LEAST: 9,                 // m down the bag that a run-up is made for, and below which a place is none
  SIDE: 2.2,                         // m to either side of the run-up that are free
  SLOPE: [0.07, 0.36], CROSS: 0.16,  // rise over run
  EDGE: 0.62,                        // m before the lip where the bike still looks at the ground behind it (src/drops.js)
  KEEP: 0.62, SOFT: 1.5,             // how much of your speed the bag leaves you, s you lie in it
  ROLL: 0.07, GRIP: 0.8,             // the tyres on it
  SINK: 0.85, REST_IN: 0.16,         // m: how deep a hard landing goes in, and how far a bike stands in it
  NEAR: 30, PUBLIC_M: 500, MAX: 8000,// m: where the button for another go shows; among strangers only the ones close by
  ASK: 20,                           // s a friend's invitation stands
};
export const WELL = 1.25;   // m from the middle of a dent at which a third of it is left
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const KICK = { len: BAG.R * Math.sin(BAG.END), high: BAG.R * (1 - Math.cos(BAG.END)) };
export const HEAD = KICK.len, FOOT = HEAD + BAG.LEN;   // where the bag begins and ends

const REACH2 = FOOT * FOOT + BAG.WIDE * BAG.WIDE;

// one that stands: { x, z: the foot of the kicker, yaw: the way down, run: m of run-up }
export const wayOf = (b) => [-Math.sin(b.yaw), -Math.cos(b.yaw)];
export function spotOn(b, s, c) { const [dx, dz] = b.d ||= wayOf(b); return { x: b.x + dx * s - dz * c, z: b.z + dz * s + dx * c }; }
export function whereOn(b, x, z) { const [dx, dz] = b.d ||= wayOf(b), a = x - b.x, e = z - b.z; return [a * dx + e * dz, e * dx - a * dz]; }

// m over the hill. The kicker: a circle, so the bike is turned up evenly
export const kickerAt = (s, c) => (s < 0 || s > KICK.len || Math.abs(c) > BAG.HALF ? 0 : BAG.R - Math.sqrt(BAG.R * BAG.R - s * s));
// the bag: up from its head a little, then down all the way, its edges rounded
export function bagAt(s, c) {
  const a = s - HEAD, e = Math.min(BAG.LEN - a, BAG.WIDE - Math.abs(c)); if (a <= 0 || e <= 0) return 0;   // (its head stands upright against the kicker)
  const [h0, h1, h2] = BAG.HIGH, h = a < BAG.TOP ? h0 + (h1 - h0) * smooth(a / BAG.TOP) : h1 + (h2 - h1) * Math.pow((a - BAG.TOP) / (BAG.LEN - BAG.TOP), 1.15);
  if (e >= BAG.ROUND) return h; const t = 1 - e / BAG.ROUND; return h * (0.35 + 0.65 * Math.sqrt(1 - t * t));
}
export const highAt = (s, c) => kickerAt(s, c) || bagAt(s, c);

// ---------- a place for one ----------
// m/s at the lip after so many metres of run-up on a hill that steep, pedalling: gravity, 300 W, the tyres and the air (the bike in small)
export function lipSpeed(run, slope, W = 300) {
  const g = 9.81, M = 90, a = Math.atan(slope); let v = 1.5, h = 0.1;
  for (let s = -run; s < 0; s += v * h) v += (g * Math.sin(a) + Math.min(W / Math.max(v, 1.8), 200) / M - g * 0.03 - 0.5 * 1.2 * 0.52 * v * v / M) * h;
  const up = KICK.high * Math.cos(a) - KICK.len * Math.sin(a), e = v * v - 2 * g * Math.max(0, up); return e > 0 ? Math.sqrt(e) : 0;
}
// how far down the bag (m from its head) one comes down who leaves the lip at v
export function flight(v, slope) {
  const a = BAG.END - Math.atan(slope), vx = v * Math.cos(a), vy = v * Math.sin(a); let t = 0, s = 0; const over = () => KICK.high + vy * t - 4.905 * t * t + slope * vx * t;
  do { t += 0.01; s = vx * t; } while (t < 6 && over() > (bagAt(KICK.len + s, 0) || (s > BAG.LEN ? 0 : -9))); return s;
}
// Is there room with the foot of the kicker at (x, z), down along (dx, dz)? ground(x, z) -> m or null; open(x, z): nothing stands there. -> { x, z, dx, dz, run, slope } or null
export function fits(x, z, dx, dz, ground, open) {
  const at = (s, c) => [x + dx * s - dz * c, z + dz * s + dx * c], g = (s, c = 0) => ground(...at(s, c)), end = FOOT + BAG.OUT, y0 = g(0), y1 = g(end); if (y0 == null || y1 == null) return null;
  const low = (y0 - y1) / end; if (low < BAG.SLOPE[0] || low > BAG.SLOPE[1]) return null;
  // the hill under it is even enough: nowhere far off the straight line, and not tilted
  for (let s = 4; s < end; s += 4) { const y = g(s), l = g(s, -BAG.WIDE), r = g(s, BAG.WIDE); if (y == null || l == null || r == null || Math.abs(y - (y0 - low * s)) > 1.1 || Math.abs(l - r) / (2 * BAG.WIDE) > BAG.CROSS) return null; }
  for (let s = 0; s <= end; s += 2.5) for (let k = -2; k <= 2; k++) if (!open(...at(s, k * (BAG.WIDE + 0.6) / 2))) return null;
  // the run-up, as short as will do
  let last = y0, best = null; for (let s = BAG.STEP; s <= BAG.RUN[1]; s += BAG.STEP) {
    const y = g(-s), l = g(-s, -BAG.SIDE), r = g(-s, BAG.SIDE); if (y == null || l == null || r == null || y < last - 0.02 || y - last > 0.5 * BAG.STEP || Math.abs(l - r) / (2 * BAG.SIDE) > 0.2 || ![-1, 0, 1].every((k) => open(...at(-s, k * BAG.SIDE)))) break; last = y;
    if (s >= BAG.RUN[0]) { const v = lipSpeed(s, (y - y0) / s); best = { run: s, v, far: flight(v, low) }; if (best.far >= BAG.FAR) break; }
  }
  return best && best.far >= BAG.LEAST ? { x, z, dx, dz, slope: low, ...best } : null;
}
// what makes one place better than another as near: less speed than one would like, too steep or too flat
export const worse = (f) => Math.max(0, BAG.FAR - f.far) * 12 + Math.abs(f.slope - 0.18) * 120;

// ---------- riding it ----------
// Where (x, z) lies between the start of the run-up and the lip, for the bike that holds the line: { dir, dist, cx, cz } or null
export function lineAt(b, x, z) {
  const [s, c] = whereOn(b, x, z); if (s < -b.run - 4 || s > KICK.len || Math.abs(c) > 3) return null; const [dx, dz] = b.d, p = spotOn(b, s, 0); return { dir: { x: dx, z: dz }, dist: Math.abs(c), cx: p.x, cz: p.z };
}
// What came of a landing that was none: in words, and how far off. rad: pitch: the nose over how the bag lies, flip: turned in the air so far, nose up;
// yaw: still to turn to the left to be straight, spin: turned to the right
export function missing({ pitch = 0, flip = 0, yaw = 0, spin = 0, whip = 0, loose = '' }) {
  const deg = (r) => `${Math.max(5, Math.round(Math.abs(r) * 180 / Math.PI / 5) * 5)}°`, turned = (what, left) => `${what} ${deg(left)} ${left > 0 ? 'short' : 'too far'}`;
  if (Math.abs(pitch) > 0.8) return Math.abs(flip) > 1.5 ? turned(flip > 0 ? 'Backflip' : 'Front flip', -pitch * Math.sign(flip)) : `Nose ${deg(pitch)} too ${pitch > 0 ? 'high' : 'low'}`;
  if (Math.abs(yaw) > 1.05) return Math.abs(spin) > 1.2 ? turned('Spin', -yaw * Math.sign(spin)) : `${deg(yaw)} off straight`;
  return whip > 0.5 ? 'Bring the bike back sooner' : loose || 'Soft landing';
}
// how far in the rider's place on it is pressed, t s after a landing that came down at v m/s: in at once, out slowly, and a little over
export function sinkAt(t, v) {
  const d = BAG.SINK * clamp(v / 9, 0.25, 1); if (t < 0.14) return d * Math.sin(Math.max(0, t) / 0.14 * Math.PI / 2); return BAG.REST_IN + Math.max(-0.1, (d - BAG.REST_IN) * Math.exp(-(t - 0.14) * 3.4) * Math.cos((t - 0.14) * 5.2));
}

// over the wire: { lat, lon, yaw, run, s: seconds it still stands }
export const packBag = ({ lat, lon, yaw, run, s }) => ({ lat: +lat.toFixed(6), lon: +lon.toFixed(6), yaw: +wrap(yaw).toFixed(3), run: Math.round(run), s: Math.round(clamp(s, 0, BAG.LAST)) });
export function cleanBag(m) {
  const { lat, lon, yaw, run, s } = m || {}; if (![lat, lon, yaw, run, s].every(Number.isFinite) || Math.abs(lat) > 85 || Math.abs(lon) > 180 || Math.abs(yaw) > 3.2 || !(s > 0)) return null;
  return { lat, lon, yaw, run: clamp(Math.round(run), ...BAG.RUN), s: Math.min(BAG.LAST, s) };
}
export const bagWords = (name) => `${name} put up an air bag`;

// All that stand on this mountain. now: s by the clock on the wall
export class Bags {
  constructor() { this.look = null; this.all = []; this.turn = 0; this.asked = null; this.dents = []; this.on = new Map(); }
  reset() { this.all = []; this.dents = []; this.on.clear(); this.turn++; this.asked = null; if (this.look) this.look.clear(); }
  // one goes up, or is heard of. One rider has one: a new one takes the old one's place. -> it, and whether it is news
  put(id, x, z, yaw, run, now, s = BAG.LAST) {
    const was = this.all.find((b) => b.id === id); if (was && Math.hypot(was.x - x, was.z - z) < 2) { was.till = Math.max(was.till, now + s); return { b: was, news: false }; }
    const near = this.all.find((b) => b.id !== id && Math.hypot(b.x - x, b.z - z) < FOOT + BAG.RUN[1]); if (near) return { b: near, news: false };   // (never one in another's way)
    const b = { id, x, z, yaw, run, till: now + s, key: ++this.turn }; b.d = wayOf(b); this.all = this.all.filter((q) => q.id !== id); this.all.push(b); if (this.all.length > BAG.N) this.all.shift(); return { b, news: true };
  }
  take(id) { const n = this.all.length; this.all = this.all.filter((b) => b.id !== id); if (this.all.length !== n) this.turn++; return this.all.length !== n; }
  // those whose time is up go; not while somebody is at it (busy(b))
  step(now, busy) { const n = this.all.length; this.all = this.all.filter((b) => now < b.till || busy(b)); if (this.all.length !== n) this.turn++; if (this.asked && (now > this.asked.till || !this.all.includes(this.asked.b))) this.asked = null; }
  ask(name, b, now) { this.asked = { name, b, till: now + BAG.ASK }; }
  invited(now) { const a = this.asked; return a && now <= a.till ? a : null; }
  mine(id, now) { const b = this.all.find((q) => q.id === id); return b && b.till > now ? b : null; }
  // the one whose place (x, z) is in: run-up, kicker, bag and a little round them
  at(x, z, more = 0) { for (const b of this.all) { const [s, c] = whereOn(b, x, z); if (s > -b.run - 4 - more && s < FOOT + 2 + more && Math.abs(c) < BAG.WIDE + 1 + more) return b; } return null; }
  // for the ground (src/terrain.js): m it stands over the hill
  high(x, z) { for (const b of this.all) { const a = x - b.x, e = z - b.z; if (a * a + e * e > REACH2) continue; const s = a * b.d[0] + e * b.d[1]; if (s < 0 || s > FOOT) continue; const h = highAt(s, e * b.d[0] - a * b.d[1]); if (h) return h; } return 0; }
  // the bag itself at (x, z), or null
  bag(x, z) { for (const b of this.all) { const [s, c] = whereOn(b, x, z); if (s > HEAD && s < FOOT && Math.abs(c) < BAG.WIDE) return b; } return null; }
  // by the lip: where the bike looks at the ground instead (src/drops.js lipOf)
  lip(p, dir) { for (const b of this.all) { if (dir.x * b.d[0] + dir.z * b.d[1] < 0.3) continue; const [s, c] = whereOn(b, p.x, p.z), on = KICK.len - s; if (on < 0 || on >= BAG.EDGE || Math.abs(c) > BAG.HALF) continue; const k = BAG.EDGE - on; return { x: p.x - b.d[0] * k, z: p.z - b.d[1] * k }; } return null; }
  // who presses it in, each frame: [{ id, x, z, air, fell, v: m/s down }], all riders near one; now: s
  press(riders, now) {
    const D = []; for (const r of riders) {
      const o = this.on.get(r.id), in_ = this.bag(r.x, r.z); if (!in_ || r.air) { this.on.set(r.id, { air: !!r.air, v: r.v, t: null }); continue; }
      const q = o && o.t != null ? o : { t: o && o.air ? now : now - 9, v: o && o.air ? o.v : 0, air: false }; q.air = false; this.on.set(r.id, q); const [s, c] = whereOn(in_, r.x, r.z); D.push({ x: r.x, z: r.z, d: Math.min(sinkAt(now - q.t, q.v) + (r.fell ? 0.1 : 0), bagAt(s, c) * 0.7) });
    }
    if (this.on.size > riders.length + 8) this.on.clear(); return (this.dents = D);
  }
  // m it is pressed in at (x, z): what the riders are drawn lower by
  sag(x, z) { let d = 0; for (const q of this.dents) { const a = x - q.x, e = z - q.z; d += q.d * Math.exp(-(a * a + e * e) / (WELL * WELL)); } return d && this.bag(x, z) ? d : 0; }
  // what the tyres have under them: the bag, the kicker's boards, or on the run-up what lies there anyway (ground()), with the line to hold. null: none of it
  surface(x, z, ground) {
    for (const b of this.all) {
      const [s, c] = whereOn(b, x, z); if (s > HEAD && s < FOOT && Math.abs(c) < BAG.WIDE) return { onTrail: true, grip: BAG.GRIP, roll: BAG.ROLL, rough: 0, dir: null, dist: 99, bag: true };
      const l = lineAt(b, x, z); if (!l) continue; return s > 0 && Math.abs(c) <= BAG.HALF ? { onTrail: true, grip: 1, roll: 0.012, rough: 0.05, ...l } : { ...ground(), ...l };
    }
    return null;
  }
}
