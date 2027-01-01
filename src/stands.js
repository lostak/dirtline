// What riders put up on the mountain for everybody, and what goes again by itself after a while: an air bag (src/airbag.js), a pump
// track (src/pumptrack.js). Who has one where, one a rider; an invitation to a friend's; its look, fetched with the first one. Pure.
export class Stands {
  // K: { LAST: s one stands, N: how many at a time, ASK: s an invitation stands }; apart: m two of them keep between them
  constructor(K, apart) { this.K = K; this.apart = apart; this.look = null; this.all = []; this.turn = 0; this.asked = null; }
  reset() { this.all = []; this.turn++; this.asked = null; if (this.look) this.look.clear(); }
  // One goes up, or is heard of. One rider has one: a new one takes the old one's place. now: s by the clock on the wall; more: what else it has. -> it, and whether it is news
  put(id, x, z, yaw, more, now, s = this.K.LAST) {
    const was = this.all.find((b) => b.id === id); if (was && Math.hypot(was.x - x, was.z - z) < 2) { was.till = Math.max(was.till, now + s); return { b: was, news: false }; }
    const near = this.all.find((b) => b.id !== id && Math.hypot(b.x - x, b.z - z) < this.apart); if (near) return { b: near, news: false };   // (never one in another's way)
    const b = { id, x, z, yaw, ...more, till: now + s, key: ++this.turn, d: [-Math.sin(yaw), -Math.cos(yaw)] }; this.all = this.all.filter((q) => q.id !== id); this.all.push(b); if (this.all.length > this.K.N) this.all.shift(); return { b, news: true };
  }
  take(id) { const n = this.all.length; this.all = this.all.filter((b) => b.id !== id); if (this.all.length !== n) this.turn++; return this.all.length !== n; }
  // those whose time is up go; not while somebody is at it (busy(b))
  step(now, busy) { const n = this.all.length; this.all = this.all.filter((b) => now < b.till || busy(b)); if (this.all.length !== n) this.turn++; if (this.asked && (now > this.asked.till || !this.all.includes(this.asked.b))) this.asked = null; }
  ask(name, b, now) { this.asked = { name, b, till: now + this.K.ASK }; }
  invited(now) { const a = this.asked; return a && now <= a.till ? a : null; }
  mine(id, now) { const b = this.all.find((q) => q.id === id); return b && b.till > now ? b : null; }
}
