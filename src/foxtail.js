// Foxtail: tag on bikes. One rider wears a fox's tail; ride up to them and it is yours. Whoever wears it longest in two minutes wins. The
// seconds only count while somebody is after you, so running off over the mountain earns nothing; a crash hands it to the nearest rider.
// Like a game of B-I-K-E (src/bikegame.js, whose place in the crew it takes): whoever called it keeps the score and tells it whole every
// time. Where everyone is comes with the riding itself, so nothing more is sent for it. Pure: no DOM, no network.
export const FOX = {
  MAX: 8, LOBBY: 12000, TIME: 120000, SHOW: 12000,   // riders; ms: to join, to ride, the result stands
  LATE: 40000,                                       // so much has to be left to join one that is on
  HEAD: 6000, SAFE: 4000,                            // ms: the first one's head start; nobody can take it back at once
  REACH: 4,                                          // m: this near and it changes hands
  NEAR: 150, GONE: 170,                              // m: a chaser this near makes the seconds count, until they are this far behind
  WAIT: 5000,                                        // ms: who was set down somewhere ("Ride to") cannot take it yet; the fox who was loses it
  UP: 3,                                             // m of height that don't count: two phones' ground is not quite the same
};
export const FOX_PHASES = ['lobby', 'fox', 'over'];
const secs = (t) => `${Math.floor(t / 10)} second${Math.floor(t / 10) === 1 ? '' : 's'}`;
const far = (a, b) => Math.hypot(a.x - b.x, Math.max(0, Math.abs(a.y - b.y) - FOX.UP), a.z - b.z);

export class Fox {
  constructor(id, host, now) { this.id = id; this.host = host; this.n = 0; this.kind = 'fox'; this.p = new Map([[host, 0]]); this.tail = this.win = null; this.runs = false; this.safe = 0; this.at = new Map(); this.phase('lobby', now, FOX.LOBBY); }
  phase(ph, now, ms) { this.ph = ph; this.ends = now + ms; this.n++; }
  // longest first; level, whoever came first
  rows() { return [...this.p].sort((a, b) => b[1] - a[1]).map(([id, ms]) => [id, Math.floor(ms / 100)]); }
  join(id, now) {
    if (this.p.has(id) || this.p.size >= FOX.MAX || !(this.ph === 'lobby' || (this.ph === 'fox' && this.ends - now >= FOX.LATE))) return false;
    this.p.set(id, 0); this.n++; return true;
  }
  quit(id, now) {
    if (this.ph === 'over' || !this.p.has(id)) return false; const from = this.at.get(id); this.p.delete(id); this.at.delete(id); this.n++;
    if (this.ph === 'fox') { if (this.p.size < 2) this.over(now); else if (this.tail === id) this.give(this.nearest(from) || [...this.p.keys()][0], now); }
    return true;
  }
  give(id, now, ms = FOX.SAFE) { this.tail = id; this.safe = now + ms; this.runs = false; this.n++; }
  // the rider nearest to a place, of those who could take the tail from there
  nearest(a, able = (r) => r.here && !r.down) { let best = null, d = Infinity; if (a) for (const [id, r] of this.at) if (id !== this.tail && this.p.has(id) && able(r)) { const v = far(a, r); if (v < d) { d = v; best = id; } } return best; }
  // Where everyone is now. at: Map id -> { x, y, z (m), down: lying on the ground, here: riding (not on a lift, not away),
  // hops: how often they were set down somewhere so far }. True when there is something to tell
  see(now, at) {
    const dt = this.was === undefined ? 0 : Math.min(1000, now - this.was), old = this.at, next = new Map(); this.was = now;
    for (const [id, r] of at) if (this.p.has(id)) { const o = old.get(id); next.set(id, { ...r, jump: o && o.hops !== r.hops ? now : o ? o.jump : undefined }); }
    this.at = next; if (this.ph !== 'fox') return false;
    const fox = next.get(this.tail), before = old.get(this.tail);
    if (!fox || !fox.here || fox.down || fox.jump === now) {   // fallen, off on a lift, gone: it stays where they were, and the nearest picks it up
      const ran = this.runs, to = this.nearest(fox && fox.jump !== now ? fox : before || fox); this.runs = false;
      if (to) this.give(to, now); else if (ran) this.n++;
      return !!to || ran;
    }
    let d = Infinity; for (const [id, r] of next) if (id !== this.tail && r.here) d = Math.min(d, far(fox, r));
    const runs = d <= (this.runs ? FOX.GONE : FOX.NEAR); let news = runs !== this.runs; this.runs = runs; if (runs) this.p.set(this.tail, this.p.get(this.tail) + dt); if (news) this.n++;
    if (now >= this.safe) { const by = this.nearest(fox, (r) => r.here && !r.down && !(now - r.jump < FOX.WAIT) && far(fox, r) <= FOX.REACH); if (by) { this.give(by, now); this.runs = runs; news = true; } }
    return news;
  }
  land() { return false; }
  over(now) { const [a, b] = this.rows(); this.win = a && b && a[1] > b[1] ? a[0] : null; this.phase('over', now, FOX.SHOW); }
  // the clock: true when something changed
  tick(now) {
    if (this.ph === 'over' || now < this.ends) return false;
    if (this.ph === 'fox' || this.p.size < 2) { this.over(now); return true; }
    this.phase('fox', now, FOX.TIME); const ids = [...this.p.keys()], h = [...this.id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7); this.give(ids[h % ids.length], now, FOX.HEAD); return true;
  }
  tell(now) { return { id: this.id, n: this.n, k: 'fox', ph: this.ph, left: Math.max(0, Math.round(this.ends - now)), win: this.win, tail: this.ph === 'fox' ? this.tail : null, safe: this.ph === 'fox' ? Math.max(0, Math.round(this.safe - now)) : 0, runs: this.ph === 'fox' && this.runs ? 1 : 0, p: this.rows() }; }
}

// what came in, or null when it is not how a game can stand
export function cleanFox(s) {
  const str = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64, int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  if (!s || typeof s !== 'object' || s.k !== 'fox' || !str(s.id) || !int(s.n, 0, 1e6) || !FOX_PHASES.includes(s.ph) || !int(s.left, 0, FOX.TIME) || !int(s.safe, 0, FOX.HEAD) || !int(s.runs, 0, 1) || !Array.isArray(s.p) || !s.p.length || s.p.length > FOX.MAX) return null;
  const p = s.p.map((r) => (Array.isArray(r) && str(r[0]) && int(r[1], 0, FOX.TIME / 100 + 20) ? [r[0], r[1]] : null)), ids = new Set(p.map((r) => r && r[0]));
  if (p.includes(null) || ids.size !== p.length || (s.ph === 'fox') !== ids.has(s.tail)) return null;
  return { id: s.id, n: s.n, k: 'fox', ph: s.ph, left: s.left, win: s.ph === 'over' && ids.has(s.win) ? s.win : null, tail: s.ph === 'fox' ? s.tail : null, safe: s.safe, runs: s.runs, p };
}
export const canJoinFox = (s, left) => s.ph === 'lobby' || (s.ph === 'fox' && left >= FOX.LATE);
// everyone's seconds as they stand `gone` ms after it was told: the fox's go on
export const foxRows = (s, gone) => s.p.map(([id, t]) => [id, t + (s.runs && id === s.tail ? Math.max(0, Math.min(30, gone / 100)) : 0)]).sort((a, b) => b[1] - a[1]).map(([id, t]) => [id, Math.floor(t / 10)]);

// How it stands, in words, for one rider. gone: ms since it was told. (How far off the fox is stands on their arrow or name tag)
export function foxWords(s, me, name, gone = 0) {
  const mine = s.p.some((r) => r[0] === me), head = s.safe - gone > 0;
  if (s.ph === 'lobby') return !mine ? `${name(s.p[0][0])} calls a game of Foxtail` : s.p.length === 1 ? 'Foxtail: waiting for riders' : `Foxtail: ${s.p.length} riders are in`;
  if (s.ph === 'over') return s.win === me ? `You win with ${secs(s.p[0][1])}!` : s.win ? `${name(s.win)} wins with ${secs(s.p[0][1])}` : s.p.length < 2 ? 'Foxtail: nobody to ride with' : 'Foxtail: a draw';
  if (!mine) return `${name(s.tail)} has the tail`;
  if (s.tail === me) return head ? 'You have the tail. Get away!' : s.runs ? 'Keep the tail!' : 'Nobody near: your clock stopped';
  return head ? `${name(s.tail)} has the tail and a head start` : `Catch ${name(s.tail)}!`;
}
// what changed for you between two standings: 'got' (the tail is yours), 'lost', 'moved' (it changed hands), 'win', 'end', or null
export function foxNews(was, s, me) {
  if (!s.p.some((r) => r[0] === me)) return null; const same = was && was.id === s.id;
  if (s.ph === 'over') return same && was.ph !== 'over' ? (s.win === me ? 'win' : 'end') : null;
  if (s.ph !== 'fox') return null; const from = same && was.ph === 'fox' ? was.tail : null; if (from === s.tail) return null;
  return s.tail === me ? 'got' : from === me ? 'lost' : 'moved';
}
