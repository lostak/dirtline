// Riding as a train: riders close behind one another down a trail. Whoever is in one builds up a score with every metre, more the longer the train,
// and for each jump they take together. Pure (tested): every phone works it out for its own rider from where the others are, so nothing is sent.
export const TRAIN = {
  GAP: [9, 26], SEC: 1.5, SPEED: 3.5, HEIGHT: 9,       // m between two riders at the most: SEC of riding, within these; m/s at least; m up or down
  WITH: 0.35,                                           // how much the same way they must look (cosine)
  JOIN: 1.5, GRACE: 2.5,                                // s close together before it is one; s it holds without
  JUMP: { AIR: 0.35, S: 3, M: 7, POINTS: 50 },          // s in the air that make a jump; s and m between two take-offs that are one jump; points for each rider after the first
  LEAST: 60, HOP: 25,                                   // m of a train worth a word; m in one step that are no riding
};
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), clamp = (v, [a, b]) => Math.min(b, Math.max(a, v));
// do these two ride together? r: { x, y, z, yaw, speed, air, out (fallen, on a lift, away) }
export function linked(a, b) {
  if (a.out || b.out || a.speed < TRAIN.SPEED || b.speed < TRAIN.SPEED || Math.abs(a.y - b.y) > TRAIN.HEIGHT) return false;
  return far(a, b) <= clamp(Math.max(a.speed, b.speed) * TRAIN.SEC, TRAIN.GAP) && Math.cos(a.yaw - b.yaw) >= TRAIN.WITH;
}
// everybody who hangs together with me, one after the other
export function trainOf(me, riders) {
  const on = [], left = [...riders], ask = [me]; while (ask.length) { const a = ask.pop(); for (let i = left.length - 1; i >= 0; i--) if (linked(a, left[i])) { on.push(left[i]); ask.push(left[i]); left.splice(i, 1); } } return on;
}
export class Train {
  constructor() { this.clear(); }
  clear() { this.t = 0; this.on = null; this.near = 0; this.up = new Map(); this.at = null; }
  // me and riders as in linked(), each with an id, riders with a name; trail: am I on one? -> null or { kind: 'on' | 'jump' | 'grow' | 'off', train }
  step(dt, me, riders, trail) {
    this.t += dt; const hop = this.at && Math.hypot(me.x - this.at.x, me.z - this.at.z) > TRAIN.HOP; this.at = { x: me.x, z: me.z };
    const jumped = this.airs(dt, me, riders); if (me.out || hop) return this.end();
    const with_ = trail || me.air ? trainOf(me, riders) : [], n = with_.length + 1, T = this.on;
    if (!T) {
      this.near = n > 1 ? this.near + dt : 0; if (this.near < TRAIN.JOIN) return null;
      this.on = { n, most: n, m: 0, points: 0, jumps: 0, lost: 0, ids: new Set(with_.map((r) => r.id)), names: new Map(with_.map((r) => [r.id, r.name])) }; return { kind: 'on', train: this.on };
    }
    if (n < 2) { T.lost += dt; T.n = 1; T.ids.clear(); if (T.lost > TRAIN.GRACE) return this.end(); return null; }
    T.lost = 0; T.n = n; T.ids = new Set(with_.map((r) => r.id)); for (const r of with_) T.names.set(r.id, r.name); const d = me.speed * dt; T.m += d; T.points += d * (n - 1);
    if (jumped) { const k = this.together(me, with_); if (k) { T.points += k.more * TRAIN.JUMP.POINTS; if (k.first) T.jumps++; return { kind: 'jump', riders: k.riders, train: T }; } }
    if (n > T.most) { T.most = n; return { kind: 'grow', train: T }; }
    return null;
  }
  // who has just been in the air long enough: where and when they left the ground
  airs(dt, me, riders) {
    let news = false; const seen = new Set(); for (const r of [me, ...riders]) {
      seen.add(r.id); let u = this.up.get(r.id); if (!u) this.up.set(r.id, (u = { air: 0, off: null, jump: null })); if (!r.air || r.out) { u.air = 0; continue; }
      if (!u.air) u.off = { x: r.x, z: r.z, t: this.t }; const was = u.air; u.air += dt; if (was < TRAIN.JUMP.AIR && u.air >= TRAIN.JUMP.AIR) { u.jump = u.off; news = true; }
    }
    for (const id of this.up.keys()) if (!seen.has(id)) this.up.delete(id); return news;
  }
  // my last jump: who else of these took it
  together(me, others) {
    const J = TRAIN.JUMP, mine = this.up.get(me.id), j = mine && mine.jump; if (!j || this.t - j.t > J.S * 2) return null; let more = 0; const had = (j.with ||= new Set()), first = !had.size;
    for (const r of others) { const o = this.up.get(r.id), k = o && o.jump; if (k && !had.has(r.id) && Math.abs(k.t - j.t) <= J.S && Math.hypot(k.x - j.x, k.z - j.z) <= J.M) { had.add(r.id); more++; } } return more ? { more, first, riders: had.size + 1 } : null;
  }
  end() { const T = this.on; this.on = null; this.near = 0; if (!T) return null; T.points = Math.round(T.points); return T.m >= TRAIN.LEAST ? { kind: 'off', train: T } : null; }
}
const num = (v) => Math.round(v).toLocaleString('en-US'), list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
// what the little sign says while it runs; fmt(m): a distance in the rider's units
export const trainLine = (T, fmt) => [T.n > 1 ? `Train of ${T.n}` : 'Close the gap', `${fmt(T.m)} · ${num(T.points)}`];
// and what is said when it is over; best: your longest so far
export function trainOver(T, fmt, best) {
  const who = [...T.names.values()].filter(Boolean), with_ = who.length ? ` with ${list(who.length > 3 ? [...who.slice(0, 2), `${who.length - 2} more`] : who)}` : '', J = T.jumps ? `, ${T.jumps} jump${T.jumps > 1 ? 's' : ''} together` : '';
  return `${best ? 'Your longest train' : 'Train'}: ${fmt(T.m)}${with_}${J}. ${num(T.points)} points`;
}
