// Take turns: two to six riders on one device, one after the other down the same trail. Everybody gets a turn a round; from the second round on the slowest goes
// first and the leader last, so it stays open to the end. The best time counts. Each wears a jersey of their own, and the leader's line rides along as the
// one to beat. Nothing of it goes into your own bests, medals or the leaderboard: it may not be you who rides. Pure; src/turnsui.js draws it.
export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const TURNS = { MIN: 2, MAX: 6, ROUNDS: [1, 2, 3], NAME: 14, REDO: 1, KITS: [['blue', '#1f6feb'], ['red', '#c62828'], ['yellow', '#f2c230'], ['green', '#2e7d4f'], ['purple', '#6a3fd1'], ['white', '#eeeeee']] };   // REDO: fresh starts in a turn; KITS: jerseys (src/progress.js GEAR)

// names as typed -> as many as there are riders, none empty, no two alike
export function namesOf(list) {
  const seen = new Set(); return list.slice(0, TURNS.MAX).map((s, i) => { const plain = String(s || '').replace(/\s+/g, ' ').trim().slice(0, TURNS.NAME).trim() || `Rider ${i + 1}`; let n = plain, k = 2; while (seen.has(n.toLowerCase())) { const t = ` ${k++}`; n = plain.slice(0, TURNS.NAME - t.length).trim() + t; } seen.add(n.toLowerCase()); return n; });
}
export class Turns {
  constructor({ key, trail, names, rounds = 1 }) { this.key = key; this.trail = trail; this.names = namesOf(names); this.rounds = rounds; this.runs = this.names.map(() => []); this.round = 0; this.order = this.names.map((_, i) => i); this.at = 0; this.redone = 0; this.lead = null; this.last = null; }
  get over() { return this.round >= this.rounds; }
  // whose turn it is (an index), -1 when it is over
  get who() { return this.over ? -1 : this.order[this.at]; }
  get name() { return this.names[this.who] || ''; }
  best(i) { const t = this.runs[i].filter((v) => v > 0); return t.length ? Math.min(...t) : 0; }
  // another start in this turn: false when there is none left
  again() { if (this.over || this.redone >= TURNS.REDO) return false; this.redone++; return true; }
  // the turn is ridden. time: s, or 0 (came off the course, gave up); line: what was ridden, for the next ones to chase
  put(time, line = null) {
    if (this.over) return null; const i = this.who, had = this.lead, mine = this.best(i), took = time > 0 && (!had || time < had.time); this.runs[i].push(time > 0 ? time : 0);
    if (took) this.lead = { i, name: this.names[i], time, line };
    this.last = { i, name: this.names[i], time: time > 0 ? time : 0, took, gap: time > 0 && had ? time - had.time : 0, chased: had ? had.name : '', own: had ? had.i === i : false, better: mine > 0 && time > 0 && time < mine };
    this.at++; this.redone = 0; if (this.at >= this.order.length) { this.at = 0; this.round++; if (!this.over) this.order = this.table().map((r) => r.i).reverse(); }
    return this.last;
  }
  // best first; who has no time is last, in the order they were put down; equal times share a place
  table() {
    const rows = this.names.map((name, i) => ({ i, name, best: this.best(i), runs: this.runs[i] })).sort((a, b) => (a.best || Infinity) - (b.best || Infinity) || a.i - b.i);
    rows.forEach((r, k) => { r.place = k && r.best === rows[k - 1].best ? rows[k - 1].place : k + 1; r.gap = r.best && rows[0].best ? r.best - rows[0].best : 0; }); return rows;
  }
  winners() { return this.table().filter((r) => r.place === 1 && r.best > 0).map((r) => r.name); }
}
const secs = (v) => `${v.toFixed(2)} s`, and = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
// how the turn went, in words
export function wordsOf(l, fmt) {
  if (!l) return ''; if (!l.time) return `No time for ${l.name} this round.`; const t = `${l.name}: ${fmt(l.time)}. `;
  if (!l.chased) return `${t}That is the time to beat.`; if (l.took) return l.own ? `${t}${secs(-l.gap)} faster than before, and still in the lead.` : `${t}${secs(-l.gap)} faster than ${l.chased}, and into the lead!`;
  return `${t}${l.gap < 0.005 ? `Level with ${l.chased}!` : `${secs(l.gap)} behind ${l.own ? 'the best run so far' : l.chased}.`}${l.better ? ' Better than last time.' : ''}`;
}
export const wonBy = (T) => { const w = T.winners(); return !w.length ? 'Nobody got down in time' : w.length > 1 ? `${and(w)} share the win` : `${w[0]} wins`; };
export const tableHtml = (T, fmt) => `<ol class="lb">${T.table().map((r) => `<li${r.i === T.who ? ' class="me"' : ''}><span class="n">${r.best ? r.place : '–'}</span><i class="jer" style="background:${TURNS.KITS[r.i][1]}"></i><span class="who">${esc(r.name)}</span><span class="t">${r.best ? fmt(r.best) : r.runs.length ? 'no time' : 'to come'}</span></li>`).join('')}</ol>`;
