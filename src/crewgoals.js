// Something to do together: three goals a day for whoever you ride with, the same for everybody. Two count what the crew does between them, one asks
// something of each rider. They are measured on the sums of the crew's day (src/crewday.js), which every game tells the others anyway, so
// nothing more goes over the wire. A goal reached is reached for that day, whoever joins or leaves later. Pure (tests/crewgoals.accuracy.test.js)
import { hashStr } from './geo.js';
import { dayKey } from './daily.js';

// k: which sum (whole numbers, as SUMS has them); per: that much for each rider, up to MOST riders; each: what everyone has to do.
// Round numbers in miles and feet, near enough in kilometres
export const CREW = { MOST: 6, LOOK: 2000, KEY: 'dirtline:goals' };   // LOOK: ms between two looks at how far they are
export const GOALS = [
  { id: 'dist', k: 'dist', per: 3218.688, words: (v, f) => `Ride ${f.len(v)} together` },
  { id: 'down', k: 'down', per: 243.84, words: (v, f) => `Ride ${f.alt(v)} down together` },
  { id: 'pts', k: 'pts', per: 1500, words: (v) => `Score ${v.toLocaleString('en-US')} points together` },
  { id: 'gaps', k: 'gaps', per: 2, words: (v) => `Clear ${v} gaps together` },
  { id: 'fly', k: 'fly', each: 76, words: (v, f) => `Everyone flies ${f.near(v / 10).replace('.0 ', ' ')}` },
  { id: 'top', k: 'top', each: 110, words: (v, f) => `Everyone reaches ${f.speed(v / 10)}` },
  { id: 'man', k: 'man', each: 150, words: (v) => `Everyone holds a manual for ${v / 100} s` },
];
// the three of a day, by the day alone
export function goalsOf(day) {
  const sums = GOALS.filter((g) => g.per), each = GOALS.filter((g) => g.each), a = hashStr('crew:' + day) % sums.length, b = (a + 1 + hashStr('crew2:' + day) % (sums.length - 1)) % sums.length;
  return [sums[a], sums[b], each[hashStr('crew3:' + day) % each.length]];
}
// how far the riders are with goal g. rows: as CrewDay.rows has them, here: false for one who has left (what they did still counts between you, but
// nobody waits for them) -> { goal, at, share 0..1, done, of: riders asked }.
// base: Map id -> sums, what they had done before these goals were set
export function standing(g, rows, base = null) {
  const told = rows.filter((r) => r.sums), n = Math.max(2, rows.length);
  if (g.per) { const goal = g.per * Math.min(CREW.MOST, n), at = told.reduce((s, r) => s + Math.max(0, r.sums[g.k] - (base && base.has(r.id) ? base.get(r.id)[g.k] : 0)), 0); return { goal, at, of: n, share: Math.min(1, at / goal), done: rows.length > 1 && at >= goal }; }
  const here = rows.filter((r) => r.here !== false), of = Math.max(2, here.length), at = here.filter((r) => r.sums && r.sums[g.k] >= g.each).length; return { goal: g.each, at, of, share: at / of, done: at === of };
}
// the line under a goal
export const farWords = (g, s, f) => (g.each ? `${s.at} of ${s.of} riders` : g.k === 'dist' ? `${f.len(s.at)} of ${f.len(s.goal)}` : g.k === 'down' ? `${f.alt(s.at)} of ${f.alt(s.goal)}` : `${s.at.toLocaleString('en-US')} of ${s.goal.toLocaleString('en-US')}`);

export class CrewGoals {
  constructor({ store = null, now = () => new Date() } = {}) { this.store = store; this.now = now; this.day = ''; this.done = new Map(); this.base = null; this.turn(); }
  // a new day has new goals; the ones reached today are known again after a reload
  turn(rows = null) {
    // (midnight UTC is an evening ride in Colorado: what the crew has done by then was for the goals before)
    const day = dayKey(this.now()); if (day === this.day) return; this.base = this.day && rows ? new Map(rows.filter((r) => r.sums).map((r) => [r.id, { ...r.sums }])) : null; this.day = day; this.goals = goalsOf(day); this.done = new Map();
    try { const o = JSON.parse((this.store && this.store.getItem(CREW.KEY)) || 'null'); if (o && o.day === day && o.done) for (const g of this.goals) if (Number.isFinite(o.done[g.id])) this.done.set(g.id, o.done[g.id]); } catch { /* not ours */ }
  }
  // rows, or null while nobody rides with you -> [{ g, goal, at, share, done, of }]. One that is reached keeps the size it had then
  list(rows) { this.turn(rows); return this.goals.map((g) => { const s = standing(g, rows || [], this.base), size = this.done.get(g.id); return size !== undefined ? { g, ...s, goal: size, at: g.each ? s.of : Math.max(size, s.at), share: 1, done: true } : { g, ...s, done: false }; }); }
  // the goals reached since the last look
  look(rows) {
    this.turn(rows); const got = []; if (!rows) return got;
    for (const g of this.goals) { if (this.done.has(g.id)) continue; const s = standing(g, rows, this.base); if (s.done) { this.done.set(g.id, s.goal); got.push({ g, ...s }); } }
    if (got.length) try { this.store && this.store.setItem(CREW.KEY, JSON.stringify({ day: this.day, done: Object.fromEntries(this.done) })); } catch { /* full, or not allowed */ }
    return got;
  }
  get all() { return this.done.size === this.goals.length; }
}
