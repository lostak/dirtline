// A game of B-I-K-E, as riders have always played it at a jump: one lands a trick, the others match it or take a letter, and
// whoever spells the word is out. Everyone tries at the same time, on any jump, as often as the clock allows, so nobody
// stands about. The rider who called it runs the game (Game below, on their device) and tells the others how it stands, whole,
// every time (cleanGame): a message lost on the way does no harm. Landings are the ones the riders send each other
// anyway (src/tricks.js). Pure: no DOM, no network.
import { packTrick, unpackTrick, trickWords, describeLanding } from './tricks.js';

export const BIKE = {
  WORD: 'BIKE', MAX: 8,                          // riders in a game
  LOBBY: 15000, SET: 45000, MATCH: 45000,        // ms: to join, to set a trick, to match it
  AIR: 0.9,                                      // a plain jump, or a manual, is matched by this much of its time
  IDLE: 2,                                       // so many times round without anyone setting a trick: nobody is playing
  TELL: 2500, LOST: 12000, SHOW: 9000,           // ms: how often it is told again; unheard for so long it is gone; how long the end stands
};
export const PHASES = ['lobby', 'set', 'match', 'over'];
export const letters = (n) => BIKE.WORD.slice(0, n);

// does this landing match the trick that was set? The same things in it, or more; how it was landed doesn't matter
export function matches(call, ev) {
  const c = unpackTrick(call); if (!c || !ev) return false; const man = ev.type === 'manual' || !!ev.manual;
  if (c.manual || man) return !!c.manual && man && (ev.time ?? ev.airtime) >= c.airtime * BIKE.AIR;
  const wall = ev.type === 'wall' || !!ev.wall, nose = ev.type === 'nose' || !!ev.nose; if (c.nose || nose) return !!c.nose && nose && ev.turned >= c.turned * BIKE.AIR; if (c.wall || wall) return !!c.wall && wall && (ev.time ?? ev.airtime) >= c.airtime * BIKE.AIR;
  if (!describeLanding(c).length) return (ev.airtime || 0) >= c.airtime * BIKE.AIR;
  return (!c.flips || ((ev.flips || 0) >= c.flips && ev.flipDir === c.flipDir)) && (ev.spins || 0) >= c.spins && (!c.whip || !!ev.whip) && (!c.scrub || !!ev.scrub) && (ev.bars || 0) >= (c.bars || 0) && (ev.tails || 0) >= (c.tails || 0) && (!c.sup || !!ev.sup) && (!c.noh || !!ev.noh);
}

export class Game {
  // now: ms, any clock that only goes forward
  constructor(id, host, now) { this.id = id; this.host = host; this.n = 0; this.p = new Map([[host, { l: 0, done: false }]]); this.idle = 0; this.turn = null; this.call = null; this.win = null; this.phase('lobby', now, BIKE.LOBBY); }
  phase(ph, now, ms) { this.ph = ph; this.ends = now + ms; this.n++; }
  alive() { return [...this.p].filter(([, r]) => r.l < BIKE.WORD.length).map(([id]) => id); }
  join(id, now) { if (this.ph !== 'lobby' || this.p.has(id) || this.p.size >= BIKE.MAX) return false; this.p.set(id, { l: 0, done: false }); this.n++; if (this.p.size === BIKE.MAX) this.ends = now; return true; }
  quit(id, now) {
    if (!this.p.has(id) || this.ph === 'over') return false;
    const next = this.after(id); this.p.delete(id); this.n++; if (this.ph === 'lobby') return true;
    if (this.alive().length < 2) this.over(now); else if (this.turn === id && this.ph === 'set') this.set(next, now); else if (this.ph === 'match') this.settle(now);
    return true;
  }
  // whose turn it is after this one: round the riders still in, in the order they joined
  after(id) { const ids = [...this.p.keys()], at = ids.indexOf(id); for (let k = 1; k <= ids.length; k++) { const o = ids[(at + k) % ids.length]; if (o !== id && this.p.get(o).l < BIKE.WORD.length) return o; } return id; }
  set(id, now) { this.turn = id; this.call = null; for (const r of this.p.values()) r.done = false; this.phase('set', now, BIKE.SET); }
  over(now) { const a = this.alive(); this.win = a.length === 1 ? a[0] : null; this.call = null; this.phase('over', now, BIKE.SHOW); }
  // a rider landed something
  land(id, ev, now) {
    const r = this.p.get(id); if (!r || r.l >= BIKE.WORD.length || !unpackTrick(packTrick(ev))) return false;
    if (this.ph === 'set' && id === this.turn && ev.quality !== 'sketchy') { this.idle = 0; this.call = packTrick(ev); r.done = true; this.phase('match', now, BIKE.MATCH); return true; }
    if (this.ph === 'match' && !r.done && matches(this.call, ev)) { r.done = true; this.n++; this.settle(now); return true; }
    return false;
  }
  settle(now) { if (this.alive().every((id) => this.p.get(id).done)) this.set(this.after(this.turn), now); }
  // the clock: true when something changed
  tick(now) {
    if (this.ph === 'over' || now < this.ends) return false;
    if (this.ph === 'lobby') { if (this.p.size < 2) this.over(now), this.win = null; else this.set(this.host, now); return true; }
    if (this.ph === 'set') { if (++this.idle >= BIKE.IDLE * this.alive().length) { this.over(now); this.win = null; } else this.set(this.after(this.turn), now); return true; }
    const next = this.after(this.turn); for (const id of this.alive()) { const r = this.p.get(id); if (!r.done) r.l++; }
    if (this.alive().length < 2) this.over(now); else this.set(this.p.get(next).l < BIKE.WORD.length ? next : this.after(this.turn), now);
    return true;
  }
  tell(now) { return { id: this.id, n: this.n, ph: this.ph, left: Math.max(0, Math.round(this.ends - now)), turn: this.turn, call: this.call, win: this.win, p: [...this.p].map(([id, r]) => [id, r.l, r.done ? 1 : 0]) }; }
}

// what came in, or null when it is not how a game can stand
export function cleanGame(s) {
  const str = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64, int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  if (!s || typeof s !== 'object' || !str(s.id) || !int(s.n, 0, 1e6) || !PHASES.includes(s.ph) || !int(s.left, 0, 60000) || !Array.isArray(s.p) || !s.p.length || s.p.length > BIKE.MAX) return null;
  const p = s.p.map((r) => (Array.isArray(r) && str(r[0]) && int(r[1], 0, BIKE.WORD.length) ? [r[0], r[1], r[2] ? 1 : 0] : null)), ids = new Set(p.map((r) => r && r[0])); if (p.includes(null) || ids.size !== p.length) return null;
  const playing = s.ph === 'set' || s.ph === 'match'; if (playing && !ids.has(s.turn)) return null;
  const call = s.ph === 'match' ? unpackTrick(s.call) && s.call.slice() : null; if (s.ph === 'match' && !call) return null;
  return { id: s.id, n: s.n, ph: s.ph, left: s.left, turn: playing ? s.turn : null, call, win: s.ph === 'over' && ids.has(s.win) ? s.win : null, p };
}

// How it stands, in words, for one rider. name(id) -> their name
export function gameWords(g, me, name) {
  const mine = g.p.find((r) => r[0] === me), out = !!mine && mine[1] >= BIKE.WORD.length, trick = g.call ? trickWords(unpackTrick(g.call)) : '';
  if (g.ph === 'lobby') return mine ? (g.p.length > 1 ? `${g.p.length} riders are in` : 'Waiting for riders to join') : `${name(g.p[0][0])} calls a game of B-I-K-E`;
  if (g.ph === 'over') return g.win ? (g.win === me ? 'You win!' : `${name(g.win)} wins`) : 'Game over';
  if (g.ph === 'set') return g.turn === me ? 'Your turn: land any trick' : `${name(g.turn)} sets the next trick`;
  if (g.turn === me) return `They have to match your ${trick}`;
  return !mine || out ? `To match: ${trick}` : mine[2] ? 'Matched! Waiting for the others' : `Match it: ${trick}`;
}
// what changed for you between two standings: 'turn', 'call' (a trick to match), 'matched', 'letter', 'win', 'out', or null
export function gameNews(was, g, me) {
  const of = (s) => s && s.id === g.id && s.p.find((r) => r[0] === me), a = of(was), b = of(g); if (!b) return null;
  if (g.ph === 'over' && (!was || was.ph !== 'over')) return g.win === me ? 'win' : a && a[1] < BIKE.WORD.length && b[1] >= BIKE.WORD.length ? 'out' : null;
  if (a && b[1] > a[1]) return b[1] >= BIKE.WORD.length ? 'out' : 'letter';
  if (g.ph === 'match' && g.turn !== me && b[1] < BIKE.WORD.length) { if (b[2]) return a && !a[2] ? 'matched' : null; if (!was || was.ph !== 'match') return 'call'; }
  return g.ph === 'set' && g.turn === me && !(was && was.ph === 'set' && was.turn === me) ? 'turn' : null;
}
