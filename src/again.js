// "Again": the jump you just rode (or the corner you just crashed in), once more, from a few seconds before it and with the speed you had
// there. That is how riders learn a jump, so it is one tap and nothing to set up. While you stay at it the game counts your tries, and your
// private crew hears of it and can drop in behind you. Everything here is pure (tests/again.accuracy.test.js); src/main.js shows the button.
export const AGAIN = {
  EVERY: 0.25, KEEP: 80,     // s between two places remembered on the ground, and how many
  BACK: 3.5,                 // s before the take-off you are put back to
  LEAST: 2,                  // m/s: slower than this is standing about, no run-up
  LEAP: 25,                  // m between two of them: you were taken somewhere else, what was before doesn't count
  AIR: 0.7,                  // s in the air that make a jump worth another go
  CRASH: 6,                  // s after a take-off in which a crash belongs to that jump
  SAME: 14,                  // m between two take-offs that are the same jump
  SHOW: 8, ASK: 14,          // s the button stands, and a friend's invitation
  TELL: 2,                   // from this try on your crew hears of it
  MS: 4000,                  // between two of one rider's that are heard
  FAST: 25,                  // m/s off the wire at most
};
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Again {
  constructor() { this.reset(); }
  reset() { this.t = 0; this.next = 0; this.way = []; this.up = null; this.at = null; this.offer = null; this.asked = null; this.last = null; }
  // each frame, as the bike is: { p, v, yaw, speed, grounded, crashed }
  note(dt, b) {
    this.t += dt; if (this.offer && this.t > this.offer.till) this.offer = null; if (this.asked && this.t > this.asked.till) this.asked = null;
    if (this.t < this.next || !b.grounded || b.crashed > 0) return; this.next = this.t + AGAIN.EVERY;
    const last = this.way.at(-1); if (last && far(last, b.p) > AGAIN.LEAP + b.speed) this.way.length = 0;
    if (b.speed < AGAIN.LEAST) return;
    this.way.push({ t: this.t, x: b.p.x, z: b.p.z, yaw: b.yaw, v: b.speed }); if (this.way.length > AGAIN.KEEP) this.way.shift();
  }
  // where you were BACK seconds before t (or as far back as is known); null: nowhere yet
  before(t) { let r = this.way[0]; if (!r || r.t >= t) return null; for (const w of this.way) if (w.t <= t - AGAIN.BACK) r = w; else break; return { x: r.x, z: r.z, yaw: r.yaw, v: r.v }; }
  launch(b) { this.up = { t: this.t, x: b.p.x, z: b.p.z }; if (this.at && this.at.x === null) { this.at.x = b.p.x; this.at.z = b.p.z; } }   // (joined a friend: the first take-off there is the jump)
  mine(o) { return !!this.at && this.at.x !== null && far(this.at, o) < AGAIN.SAME; }
  // You came down. d: how far, m (0: not off a mapped jump). -> this try, while you are at it: { n, best: further than every one before }, or null
  land(airtime, d = 0) {
    const u = this.up; this.up = null; if (!u) return null; const on = this.mine(u); if (!on && airtime < AGAIN.AIR) return null;
    this.put(u, d); if (!on) return null;
    const a = this.at, best = d > 0 && a.best > 0 && d > a.best + 0.05; a.best = Math.max(a.best, d); return { n: a.n, best };
  }
  // You fell, at p: in the air or just after it, it was the jump; else it is this very place
  crash(p) { const u = [this.up, this.last].find((q) => q && this.t - q.t < AGAIN.CRASH) || { t: this.t, x: p.x, z: p.z }; this.up = null; this.put(u, 0, true); }
  put(u, d, fell = false) { this.last = u; const from = this.mine(u) ? this.at.from : this.before(u.t); this.offer = from ? { from, x: u.x, z: u.z, d, fell, till: this.t + AGAIN.SHOW } : null; }
  // the button: where to go, { x, z, yaw, v }, or null when nothing is on offer. The same place every time, so one try is like the next
  take() {
    const o = this.offer; if (!o) return null; this.offer = this.up = this.last = null;
    if (this.mine(o)) this.at.n++; else this.at = { from: o.from, x: o.x, z: o.z, n: 2, best: o.d, told: false };   // (the ride that brought you here was the first)
    this.way.length = 0; return this.at.from;
  }
  // what your crew should hear now, once for a jump: { x, z, yaw, v } or null
  news() { const a = this.at; return a && a.n >= AGAIN.TELL && !a.told ? a.from : null; }
  told() { if (this.at) this.at.told = true; }
  ask(name, from) { this.asked = { name, from, till: this.t + AGAIN.ASK }; }
  // you drop in with them: their run-up is yours
  join() { const q = this.asked; if (!q) return null; this.asked = this.offer = this.up = this.last = null; this.way.length = 0; this.at = { from: q.from, x: null, z: null, n: 1, best: 0, told: true }; return q.from; }
}
// a bike standing at its place rolls on with v m/s the way it faces
export function rollOn(b, v) { b.v.x = -Math.sin(b.yaw) * v; b.v.z = -Math.cos(b.yaw) * v; b.speed = v; }

// over the wire: { lat, lon, y: heading in hundredths of a radian, v: speed in tenths of a m/s }
export const packAgain = ({ lat, lon, yaw, v }) => ({ lat: +lat.toFixed(6), lon: +lon.toFixed(6), y: Math.round(Math.atan2(Math.sin(yaw), Math.cos(yaw)) * 100), v: Math.round(Math.min(AGAIN.FAST, Math.max(0, v)) * 10) });
export function cleanAgain(m) {
  const lat = Number(m && m.lat), lon = Number(m && m.lon), y = m && m.y, v = m && m.v;
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180 && Number.isInteger(y) && Math.abs(y) <= 315 && Number.isInteger(v) && v >= 0 && v <= AGAIN.FAST * 10 ? { lat, lon, yaw: y / 100, v: v / 10 } : null;
}
