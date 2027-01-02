// Hide and seek on bikes. One rider shuts their eyes for forty seconds while everybody else rides off into the woods; then they have four
// minutes to find them. Whoever they ride up to is found, and looks for the others with them. Every fifteen seconds a cowbell rings where
// each hidden rider is, and for the seekers that is all there is: no name tags, no arrows, nothing on the map.
// Like a game of Foxtail (src/foxtail.js): whoever called it keeps the score from where everybody is, and tells it whole every time.
// Pure: no DOM, no network.
export const HIDE = {
  MAX: 8, LOBBY: 12000, AWAY: 40000, SEEK: 240000, SHOW: 12000,   // riders; ms: to join, to hide, to look for them, the result stands
  R: 200,              // m from where it began that you can hide
  REACH: 6, UP: 3,     // m: this near and they are found; m of height that don't count (two phones' ground is not quite the same)
  OUT: 15000,          // ms too far off, on a lift or away, and you are found as well
  HOP: 30,             // m set down somewhere else while the others look for you: it is over for you (a reset beside the trail is nothing)
  LAG: 2000,           // ms into the search: word of one from just before it may still be on its way
  WAIT: 5000,          // ms: a seeker who was set down somewhere ("Ride to") finds nobody yet
  BELL: 15000, RING: 4500,   // ms from ring to ring; so long the words tell which way it came from
};
export const HIDE_PHASES = ['lobby', 'hide', 'seek', 'over'];
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), far = (a, b) => Math.hypot(a.x - b.x, Math.max(0, Math.abs(a.y - b.y) - HIDE.UP), a.z - b.z);
const mins = (t) => `${Math.floor(t / 600)}:${String(Math.floor(t / 10) % 60).padStart(2, '0')}`;

export class HideSeek {
  // p: who -> 0: hidden, -1: the one who seeks first, otherwise when they were found, ms into the search (and by whom, in by)
  constructor(id, host, now) { this.id = id; this.host = host; this.n = 0; this.kind = 'hide'; this.p = new Map([[host, 0]]); this.by = new Map(); this.win = null; this.at = new Map(); this.late = new Map(); this.home = null; this.phase('lobby', now, HIDE.LOBBY); }
  phase(ph, now, ms) { this.ph = ph; this.ends = now + ms; this.n++; }
  get seeker() { for (const [id, t] of this.p) if (t === -1) return id; return null; }
  hidden() { return [...this.p].filter((r) => r[1] === 0).map((r) => r[0]); }
  finds(id) { let n = 0; for (const b of this.by.values()) if (b === id) n++; return n; }
  join(id, now) { if (this.p.has(id) || this.p.size >= HIDE.MAX || this.ph !== 'lobby') return false; this.p.set(id, 0); this.n++; return true; }
  quit(id, now) {
    if (this.ph === 'over' || !this.p.has(id)) return false; const first = this.p.get(id) === -1; this.p.delete(id); this.by.delete(id); this.at.delete(id); this.n++; if (this.ph === 'lobby') return true;
    if (this.p.size < 2 || (first && this.ph === 'hide')) { this.over(now); return true; }
    if (this.ph === 'seek' && !this.hidden().length) this.over(now); else if (![...this.p.values()].some((t) => t !== 0)) this.over(now);   // (nobody left to look)
    return true;
  }
  find(id, by, now) { this.p.set(id, Math.max(100, Math.min(HIDE.SEEK, now - this.began))); if (by) this.by.set(id, by); this.n++; }
  // Where everyone is now (src/crew.js whereabouts). True when there is something to tell
  see(now, at) {
    const old = this.at, next = new Map();
    for (const [id, r] of at) if (this.p.has(id)) { const o = old.get(id), hop = !!o && o.hops !== r.hops; next.set(id, { ...r, jump: hop ? now : o ? o.jump : undefined, off: hop && flat(o, r) > HIDE.HOP }); }
    this.at = next; if (this.ph === 'hide' && !this.home) { const s = next.get(this.seeker); if (s) { this.home = { lat: s.lat, lon: s.lon, x: s.x, z: s.z }; this.n++; return true; } }
    if (this.ph !== 'seek') return false; let news = false; const seekers = [...next].filter(([id, r]) => this.p.get(id) !== 0 && r.here && !r.down && !(now - r.jump < HIDE.WAIT));
    for (const id of this.hidden()) {
      const r = next.get(id); if (r && r.off && now - this.began >= HIDE.LAG) { this.find(id, null, now); news = true; continue; }
      if (!r || !r.here || (this.home && flat(r, this.home) > HIDE.R)) { if (!this.late.has(id)) this.late.set(id, now); if (now - this.late.get(id) >= HIDE.OUT) { this.find(id, null, now); news = true; } if (!r || !r.here) continue; } else this.late.delete(id);
      let by = null, d = HIDE.REACH; for (const [s, q] of seekers) { const v = far(q, r); if (v <= d) { d = v; by = s; } } if (by && this.p.get(id) === 0) { this.find(id, by, now); news = true; }
    }
    if (news && !this.hidden().length) this.over(now); return news;
  }
  land() { return false; }
  over(now) { this.win = this.p.size < 2 || !this.began ? null : this.hidden().length ? 'hide' : this.seeker ? 'seek' : null; this.phase('over', now, HIDE.SHOW); }
  tick(now) {
    if (this.ph === 'over' || now < this.ends) return false; if (this.ph === 'seek' || this.p.size < 2) { this.over(now); return true; }
    if (this.ph === 'hide') { this.began = now; this.phase('seek', now, HIDE.SEEK); return true; }
    const ids = [...this.p.keys()], h = [...this.id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7); this.p.set(ids[h % ids.length], -1); this.phase('hide', now, HIDE.AWAY); return true;
  }
  tell(now) { return { id: this.id, n: this.n, k: 'hide', ph: this.ph, left: Math.max(0, Math.round(this.ends - now)), win: this.win, h: this.home ? [Math.round(this.home.lat * 1e6), Math.round(this.home.lon * 1e6)] : null, p: [...this.p].map(([id, t]) => [id, t > 0 ? Math.round(t / 100) : t, this.finds(id)]) }; }
}

// what came in, or null when it is not how a game can stand
export function cleanHide(s) {
  const str = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64, int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  if (!s || typeof s !== 'object' || s.k !== 'hide' || !str(s.id) || !int(s.n, 0, 1e6) || !HIDE_PHASES.includes(s.ph) || !int(s.left, 0, HIDE.SEEK) || !Array.isArray(s.p) || !s.p.length || s.p.length > HIDE.MAX) return null;
  if (s.h != null && !(Array.isArray(s.h) && int(s.h[0], -9e7, 9e7) && int(s.h[1], -18e7, 18e7))) return null;
  const p = s.p.map((r) => (Array.isArray(r) && str(r[0]) && int(r[1], -1, HIDE.SEEK / 100) && int(r[2], 0, HIDE.MAX) ? [r[0], r[1], r[2]] : null));
  if (p.includes(null) || new Set(p.map((r) => r[0])).size !== p.length || p.filter((r) => r[1] === -1).length > 1) return null;
  return { id: s.id, n: s.n, k: 'hide', ph: s.ph, left: s.left, win: s.ph === 'over' && (s.win === 'hide' || s.win === 'seek') ? s.win : null, h: s.h ? [s.h[0], s.h[1]] : null, p };
}
const rowOf = (s, id) => s.p.find((r) => r[0] === id);
export const isHidden = (s, id) => { const r = rowOf(s, id); return !!r && r[1] === 0 && (s.ph === 'hide' || s.ph === 'seek'); };
// what `me` may know of rider `id`: 'gone' (your eyes are shut, or they have yet to be told from the trees), 'secret' (there to be seen, but
// no tag, arrow or dot gives them away), or null. Who hides knows where everybody is
export function secretOf(s, me, id) { return !s || s.k !== 'hide' || id === me || !isHidden(s, id) || isHidden(s, me) ? null : s.ph === 'hide' && rowOf(s, me) ? 'gone' : 'secret'; }
export const shutEyes = (s, me) => !!s && s.k === 'hide' && s.ph === 'hide' && (rowOf(s, me) || [])[1] === -1;
// how many times the bells have rung by now: left: ms of the search that are left
export const rung = (left) => Math.max(0, Math.floor((HIDE.SEEK - left) / HIDE.BELL));
// where a ring came from, in words. way: radians, 0 ahead, to the right is more; d: m
export function bellWords(way, d) { const a = Math.atan2(Math.sin(way), Math.cos(way)), k = Math.abs(a); return `A bell ${k < 0.6 ? 'ahead' : k > 2.5 ? 'behind you' : a > 0 ? 'to your right' : 'to your left'}, ${d < 35 ? 'very near' : d < 90 ? 'quite near' : 'farther off'}`; }
// rows for the box: who is hidden longest first, then the last one found; whoever seeks first stands at the top
export const hideRows = (s, me) => [...s.p].sort((a, b) => (b[1] === -1) - (a[1] === -1) || (b[1] === 0) - (a[1] === 0) || b[1] - a[1]).map(([id, t, n]) => [id, t === -1 ? (n ? `found ${n}` : id === me ? 'seek' : 'seeks') : t === 0 ? (s.ph === 'over' ? 'not found' : 'hidden') : mins(t), t]);

// out: how far you have to come back to be where you may hide ('40 m'), or ''; bell: what bellWords said a moment ago, or ''
export function hideWords(s, me, name, out = '', bell = '') {
  const mine = rowOf(s, me), first = s.p.find((r) => r[1] === -1), hid = s.p.filter((r) => r[1] === 0).length, all = s.p.length - (first ? 1 : 0);
  if (s.ph === 'lobby') return !mine ? `${name(s.p[0][0])} calls hide and seek` : s.p.length === 1 ? 'Hide and seek: waiting for riders' : `Hide and seek: ${s.p.length} riders are in`;
  if (s.ph === 'over') return !s.win ? (s.p.length < 2 ? 'Hide and seek: nobody to ride with' : 'Hide and seek: called off') : mine && mine[1] === 0 && s.win === 'hide' ? 'They never found you: you win!' : s.win === 'seek' ? (mine && mine[1] === -1 ? 'You found them all: you win!' : `${first ? name(first[0]) : 'The seeker'} wins: all found`) : hid === 1 ? `${name(s.p.find((r) => r[1] === 0)[0])} was never found` : `${hid} riders were never found`;
  const who = first ? name(first[0]) : 'Someone'; if (!mine) return s.ph === 'hide' ? `${who} shuts their eyes` : `${hid} still hidden`;
  if (s.ph === 'hide') return mine[1] === -1 ? 'Eyes shut: you seek' : out ? `Too far off: ${out} back` : `Hide! ${who} seeks`;
  return mine[1] === 0 ? (out ? `Too far off: ${out} back` : 'Stay hidden. A bell gives you away') : bell || (hid === 1 && all > 1 ? 'One is still hidden' : hid === 1 ? 'Find them!' : `${hid} are still hidden`);
}
// what changed for you between two standings: 'call', 'shut' (you seek), 'go' (ride off), 'look' (open your eyes), 'hunt' (they come for you),
// 'found' (you were), 'got' (you found one), 'other', 'win', 'end', or null
export function hideNews(was, s, me) {
  const mine = rowOf(s, me), same = was && was.id === s.id, old = same ? rowOf(was, me) : null; if (!mine) return !same && s.ph === 'lobby' ? 'call' : null;
  if (s.ph === 'over') return same && was.ph !== 'over' ? (s.win && (s.win === 'hide' ? mine[1] === 0 : mine[1] === -1) ? 'win' : 'end') : null;
  if (s.ph === 'hide') return !same || was.ph === 'lobby' ? (mine[1] === -1 ? 'shut' : 'go') : null; if (s.ph !== 'seek') return null;
  if (!same || was.ph !== 'seek') return mine[1] === 0 ? 'hunt' : 'look'; if (old && old[1] === 0 && mine[1] > 0) return 'found'; if (old && mine[2] > old[2]) return 'got';
  return s.p.some((r) => r[1] > 0 && (rowOf(was, r[0]) || [])[1] === 0) ? 'other' : null;
}
