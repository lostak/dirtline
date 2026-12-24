// What you just did in the air, in words, in points, and in five small numbers for the others riding with you
// (src/crew.js). Pure: no DOM. Only numbers go over the wire, never text, so there is nothing to moderate.
export const TRICKS = {
  AIR: 1,                                                          // s: a jump this long is worth telling without a trick in it
  POINTS: { flip: 400, spin: 250, whip: 150, scrub: 120, air: 100 },   // air: a second
  COMBO: 0.25,                                                     // each further kind of trick in one jump makes all of it worth this much more
  QUALITY: ['sketchy', 'clean', 'perfect'], WORTH: [0.5, 1, 1.5],
  GAP: 1500,                                                       // ms between two tellings
  MAX: 1e7,
};
export function describeLanding(ev) {
  const parts = [];
  if (ev.flips) parts.push(`${ev.flips > 1 ? ev.flips + 'x ' : ''}${ev.flipDir > 0 ? 'Frontflip' : 'Backflip'}`);
  if (ev.spins) parts.push(`${ev.spins * 360}`);
  if (ev.whip) parts.push('Whip');
  if (ev.scrub) parts.push('Scrub');
  return parts;
}
export const trickWords = (ev) => describeLanding(ev).join(' + ') || `${ev.airtime.toFixed(1)} s air`;
export const worthTelling = (ev) => describeLanding(ev).length > 0 || (ev.airtime >= TRICKS.AIR && ev.quality !== 'sketchy');
export function trickPoints(ev) {
  const P = TRICKS.POINTS, n = describeLanding(ev).length;
  const raw = (ev.flips || 0) * P.flip + (ev.spins || 0) * P.spin + (ev.whip ? P.whip : 0) + (ev.scrub ? P.scrub : 0) + (ev.airtime || 0) * P.air;
  return Math.round(raw * (1 + TRICKS.COMBO * Math.max(0, n - 1)) * (TRICKS.WORTH[TRICKS.QUALITY.indexOf(ev.quality)] ?? 1) / 10) * 10;
}
// [full spins, flips (front +, back -), whip 1 | scrub 2, tenths of a second in the air, how it was landed]
export const packTrick = (ev) => [ev.spins || 0, (ev.flips || 0) * (ev.flipDir > 0 ? 1 : -1) || 0, (ev.whip ? 1 : 0) | (ev.scrub ? 2 : 0), Math.round((ev.airtime || 0) * 10), Math.max(0, TRICKS.QUALITY.indexOf(ev.quality))];
// what came in, or null when it is not something a rider can do
const LIMITS = [[0, 9], [-9, 9], [0, 3], [0, 200], [0, 2]];
export function unpackTrick(k) {
  if (!Array.isArray(k) || k.length !== 5 || !k.every((v, i) => Number.isInteger(v) && v >= LIMITS[i][0] && v <= LIMITS[i][1])) return null;
  const ev = { spins: k[0], flips: Math.abs(k[1]), flipDir: Math.sign(k[1]), whip: !!(k[2] & 1), scrub: !!(k[2] & 2), airtime: k[3] / 10, quality: TRICKS.QUALITY[k[4]] };
  return worthTelling(ev) ? ev : null;
}
// The session: id -> { name, total, best: { words, points } }. add() returns the row, and whether it just took the lead from someone
export class TrickSession {
  constructor() { this.rows = new Map(); }
  add(id, name, ev, total) {
    const points = trickPoints(ev), was = this.leader(), r = this.rows.get(id) || { id, name, total: 0, best: { words: '', points: 0 } };
    this.rows.set(id, r); r.name = name;
    // the rider's own count, when they send one: a landing that got lost on the way, or from before you came, still counts
    r.total = Number.isFinite(total) && total >= points && total <= TRICKS.MAX ? Math.round(total) : r.total + points;
    if (points > r.best.points) r.best = { words: trickWords(ev), points };
    const now = this.leader(); return { row: r, points, lead: !!(was && now === r && was.id !== id), from: was };
  }
  leader() { let top = null; for (const r of this.rows.values()) if (!top || r.total > top.total) top = r; return top; }
  standings() { return [...this.rows.values()].sort((a, b) => b.total - a.total); }
  drop(id) { this.rows.delete(id); }
  clear() { this.rows.clear(); }
}
