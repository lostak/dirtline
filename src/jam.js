// A trick jam: a minute and a half, on any jump, and your best three tricks count. Trying something big costs nothing, and doing
// one easy thing over and over gets you nowhere. With friends the most points win; on your own you ride against your best.
// Like a game of B-I-K-E (src/bikegame.js, whose place in the crew it takes): whoever called it keeps the score and tells it
// whole every time. Pure: no DOM, no network.
import { trickPoints, unpackTrick, packTrick } from './tricks.js';

export const JAM = {
  MAX: 8,                                    // riders in it
  LOBBY: 12000, ALONE: 4000, TIME: 90000,    // ms: to join, to get going on your own, to ride
  LATE: 30000,                               // so much has to be left to join one that is on
  AIR: 2500,                                 // a trick that was in the air when time ran out still counts
  BEST: 3, SHOW: 12000, TOP: 1e6,            // what counts; how long the result stands; more than anyone can score
};
export const JAM_PHASES = ['lobby', 'jam', 'over'];

export class Jam {
  constructor(id, host, now, alone = false) { this.id = id; this.host = host; this.n = 0; this.kind = 'jam'; this.p = new Map([[host, []]]); this.win = null; this.phase('lobby', now, alone ? JAM.ALONE : JAM.LOBBY); }
  phase(ph, now, ms) { this.ph = ph; this.ends = now + ms; this.n++; }
  score(id) { return (this.p.get(id) || []).reduce((a, b) => a + b, 0); }
  // most points first; level, whoever got there first stays ahead
  rows() { return [...this.p.keys()].map((id) => [id, this.score(id), this.p.get(id).length]).sort((a, b) => b[1] - a[1] || (this.at?.get(a[0]) ?? 0) - (this.at?.get(b[0]) ?? 0)); }
  join(id, now) {
    if (this.p.has(id) || this.p.size >= JAM.MAX || !(this.ph === 'lobby' || (this.ph === 'jam' && this.ends - now >= JAM.LATE))) return false;
    this.p.set(id, []); this.n++; return true;
  }
  quit(id) { if (this.ph === 'over' || !this.p.delete(id)) return false; this.n++; return true; }
  land(id, ev, now) {
    const got = this.p.get(id), clean = got && this.ph === 'jam' && now <= this.ends + JAM.AIR && unpackTrick(packTrick(ev), ev.link); if (!clean) return false;
    const points = trickPoints(clean), least = got.length < JAM.BEST ? 0 : got[got.length - 1]; if (points <= least) return false;
    got.push(points); got.sort((a, b) => b - a); got.length = Math.min(got.length, JAM.BEST); (this.at ||= new Map()).set(id, now); this.n++; return true;
  }
  over(now) { const [a, b] = this.rows(); this.win = a && a[1] > 0 && b ? a[0] : null; this.phase('over', now, JAM.SHOW); }
  // the clock: true when something changed
  tick(now) {
    if (this.ph === 'lobby' && now >= this.ends) { this.phase('jam', now, JAM.TIME); return true; }
    if (this.ph === 'jam' && now >= this.ends + JAM.AIR) { this.over(now); return true; }
    return false;
  }
  tell(now) { return { id: this.id, n: this.n, k: 'jam', ph: this.ph, left: Math.max(0, Math.round(this.ends - now)), win: this.win, p: this.rows() }; }
}

// what came in, or null when it is not how a jam can stand
export function cleanJam(s) {
  const str = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64, int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  if (!s || typeof s !== 'object' || s.k !== 'jam' || !str(s.id) || !int(s.n, 0, 1e6) || !JAM_PHASES.includes(s.ph) || !int(s.left, 0, JAM.TIME) || !Array.isArray(s.p) || !s.p.length || s.p.length > JAM.MAX) return null;
  const p = s.p.map((r) => (Array.isArray(r) && str(r[0]) && int(r[1], 0, JAM.TOP) && int(r[2], 0, JAM.BEST) ? [r[0], r[1], r[2]] : null)), ids = new Set(p.map((r) => r && r[0]));
  if (p.includes(null) || ids.size !== p.length || p.some((r, i) => i && r[1] > p[i - 1][1])) return null;
  return { id: s.id, n: s.n, k: 'jam', ph: s.ph, left: s.left, win: s.ph === 'over' && ids.has(s.win) ? s.win : null, p };
}
export const canJoinJam = (s, left) => s.ph === 'lobby' || (s.ph === 'jam' && left >= JAM.LATE);

const pts = (n) => `${n.toLocaleString('en-US')} points`;
// How it stands, in words, for one rider. left: ms on the clock. best: your best before this one
export function jamWords(s, me, name, left = s.left, best = 0) {
  const at = s.p.findIndex((r) => r[0] === me), mine = s.p[at], alone = s.p.length === 1;
  if (s.ph === 'lobby') return !mine ? `${name(s.p[0][0])} calls a trick jam` : alone ? 'Trick jam: get ready' : `Trick jam: ${s.p.length} riders are in`;
  if (s.ph === 'over') {
    if (!mine) return s.win ? `${name(s.win)} wins the jam` : 'Jam over';
    if (alone) return mine[1] > best ? (best ? `New best: ${pts(mine[1])}` : `Jam over: ${pts(mine[1])}`) : `${pts(mine[1])}. Your best: ${best.toLocaleString('en-US')}`;
    return s.win === me ? `You win with ${pts(mine[1])}!` : s.win ? `${name(s.win)} wins with ${pts(s.p[0][1])}` : 'Jam over';
  }
  if (left <= 0) return 'Time! In the air still counts';
  if (!mine) return `${name(s.p[0][0])} leads the trick jam`;
  if (!mine[1] && !s.p[0][1]) return 'Go! Your best 3 tricks count';
  if (alone) return best > mine[1] ? `${(best - mine[1]).toLocaleString('en-US')} to beat your best` : best ? 'Ahead of your best!' : 'Your best 3 tricks count';
  return at === 0 ? 'You lead!' : `${(s.p[0][1] - mine[1]).toLocaleString('en-US')} behind ${name(s.p[0][0])}`;
}
// what changed for you between two standings: 'go', 'better' (one of your three), 'lead', 'win', 'end', or null
export function jamNews(was, s, me) {
  const same = was && was.id === s.id, mine = s.p.find((r) => r[0] === me); if (!mine) return null;
  if (s.ph === 'over') return same && was.ph !== 'over' ? (s.win === me ? 'win' : 'end') : null;
  if (s.ph !== 'jam') return null; if (!same || was.ph !== 'jam') return 'go';
  const old = was.p.find((r) => r[0] === me); if (s.p.length > 1 && mine[1] > 0 && s.p[0][0] === me && was.p[0][0] !== me) return 'lead';
  return old && mine[1] > old[1] ? 'better' : null;
}
