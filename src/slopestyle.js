// Slopestyle: one run down a line of big jumps, a trick off each, and judges. The course goes where the hill is open and steep enough, down
// the fall line from near where you are; it is a trail of its own (src/drawn.js, src/pieces.js), so a code of some 100 letters builds it on
// everybody's mountain. Two runs, the better one counts. What the judges look at is what they look at in the real thing: how hard the tricks
// are, how high, how different from one another, how they are landed, and whether the run flows. 100 is the most.
// A game like the others (src/jam.js): whoever called it keeps the scores and tells them whole. Pure: no DOM, no network, no three.js.
import { trickPoints } from './tricks.js';
import { decodeTrail } from './drawn.js';
import { KIND, PIECES, halfOf } from './pieces.js';

export const SHOW = {
  MAX: 8, RUNS: 2,
  LOBBY: 15000, ALONE: 1500, TIME: 420000, FREE: 1800000, OVER: 15000,   // ms: to join, to get going on your own, for two runs, the same on your own, the result stands
  LATE: 150000,                                // so much has to be left to join one that is on
  LEN: [230, 330], STEP: 6, TURN: 0.03, REACH: 1400,   // m: how long a course is; its line, in steps of so much; rad it may turn in each, after the fall line; m from you it may be (57 of the 58 mountains have one within that; Fruita is too flat)
  WIDE: 3.5,                                   // m to either side that have to be open
  SLOPE: [0.1, 0.24], BIT: [0.02, 0.36], CROSS: 0.24,   // rise over run: all of it, any 12 m of it, across it
  ROLL: 40, GAP: 17, OUT: 26,                  // m: to the first jump, between two, after the last
  NAME: 'Slopestyle',
};
const S = SHOW, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---------- the course ----------
// Is there room for one from (x, z), setting off along (dx, dz)? ground(x, z) -> m or null; open(x, z): nothing solid, no road, no water.
// { x, z, pts: [{ x, z }], len, slope }: the longest that fits, or null
export function fits(x, z, dx, dz, ground, open) {
  const pts = [{ x, z }], H = [ground(x, z)]; if (H[0] == null) return null; let X = x, Z = z, yaw = Math.atan2(dx, dz);
  for (let s = S.STEP; s <= S.LEN[1]; s += S.STEP) {
    const e = 8, gx = ground(X + e, Z), hx = ground(X - e, Z), gz = ground(X, Z + e), hz = ground(X, Z - e); if (gx == null || hx == null || gz == null || hz == null) break;
    const fall = Math.atan2(hx - gx, hz - gz), off = Math.atan2(Math.sin(fall - yaw), Math.cos(fall - yaw)); if (s > S.STEP) yaw += clamp(off * 0.3, -S.TURN, S.TURN);
    const ux = Math.sin(yaw), uz = Math.cos(yaw); X += ux * S.STEP; Z += uz * S.STEP; const y = ground(X, Z), l = ground(X - uz * S.WIDE, Z + ux * S.WIDE), r = ground(X + uz * S.WIDE, Z - ux * S.WIDE); if (y == null || l == null || r == null) break;
    if (Math.abs(l - r) / (2 * S.WIDE) > S.CROSS) break; if (H.length > 1) { const g = (H[H.length - 2] - y) / (2 * S.STEP); if (g < S.BIT[0] || g > S.BIT[1]) break; }
    if (![-1, 0, 1].every((k) => open(X + uz * S.WIDE * k, Z - ux * S.WIDE * k))) break; pts.push({ x: X, z: Z }); H.push(y);
  }
  const len = (pts.length - 1) * S.STEP; if (len < S.LEN[0]) return null; const slope = (H[0] - H[H.length - 1]) / len; if (slope < S.SLOPE[0] || slope > S.SLOPE[1]) return null;
  return { x, z, pts, len, slope };
}
// what makes one place better than another as near: too short for all the jumps, too flat or too steep
export const worse = (f) => (S.LEN[1] - f.len) * 0.9 + Math.abs(f.slope - 0.16) * 900;
// The jumps of a course so long: small ones first, the biggest last, something else between them. A short one goes without the ones LEAVE names
const LINE = [['kicker', 0], ['gap', 1], ['kicker', 1], ['drop', 1], ['kicker', 1], ['jump', 2], ['kicker', 2]], LEAVE = [3, 5, 1];
export function layout(len) {
  const use = LINE.map(([k, size], i) => ({ i, k: KIND[k], size })), long = () => S.ROLL + S.OUT + use.reduce((a, p) => a + 2 * halfOf(p), 0) + (use.length - 1) * S.GAP + 7;
  for (const i of LEAVE) if (long() > len) use.splice(use.findIndex((p) => p.i === i), 1);
  const air = S.GAP + clamp((len - long()) / (use.length - 1), 0, 9); let s = S.ROLL; return use.map(({ k, size }) => { const h = halfOf({ k, size }), q = { k, size, s: Math.round(s + h) }; s += 2 * h + air + (k === KIND.jump ? 7 : 0); return q; });   // (the last one is the highest: some more metres to gather speed for it)
}
export const isCourse = (t) => !!t && t.name === S.NAME && Array.isArray(t.pieces);

// ---------- the judges ----------
export const JUDGE = {
  JUMPS: 70, VARIETY: 15, FLOW: 15,            // what each is worth of the 100
  HARD: 450, PAR: 1.05, HIGH: 0.25,            // points of a trick (src/tricks.js) that get 63% of what difficulty can; s in the air that are full height; height's share
  LANDED: { perfect: 1, clean: 0.88, sketchy: 0.55 }, AGAIN: 0.4,   // how it was landed; a trick the judges have seen already in this run
  KINDS: 5,                                    // different tricks that are full marks for variety
  FALL: 7, STOP: 4, SLOW: 2,                   // points off for a fall, for a stop; m/s that are one
  NEAR: 4,                                     // m before a jump's foot and after its lip where a take-off is still off it
};
const J = JUDGE, KINDS = [['flips', (e) => (e.flipDir > 0 ? 'front' : 'back')], ['spins', () => 'spin'], ['tails', () => 'tail'], ['bars', () => 'bar'], ['sup', () => 'sup'], ['noh', () => 'noh'], ['whip', () => 'whip'], ['scrub', () => 'scrub']];
export const kindsIn = (ev) => KINDS.filter(([k]) => ev[k]).map(([, f]) => f(ev));
// what makes one trick the same as another: its parts, and how many of each
const nameOf = (ev) => KINDS.filter(([k]) => ev[k]).map(([k, f]) => f(ev) + (ev[k] === true ? 1 : ev[k])).join('+');
// one jump, 0..10: how hard, how high, how landed. again: the judges have seen that one
export function jumpMark(ev, again = false) {
  const { flips, flipDir, spins, tails, bars, sup, noh, whip, scrub } = ev, hard = trickPoints({ flips, flipDir, spins, tails, bars, sup, noh, whip, scrub, airtime: 0, quality: 'clean' });
  return 10 * (J.LANDED[ev.quality] ?? 0) * (J.HIGH * clamp((ev.airtime || 0) / J.PAR, 0, 1) + (1 - J.HIGH) * (1 - Math.exp(-hard / J.HARD)) * (again ? J.AGAIN : 1));
}
// One run as the judges see it. jumps: [{ s: m along the course of its middle, half: m it takes to either side, label }]
export class Judges {
  constructor(jumps) { this.jumps = jumps.map((j) => ({ ...j, mark: null, ev: null })); this.falls = 0; this.stops = 0; this.seen = []; this.slow = 0; this.from = null; this.on = false; }
  // which one somebody takes off from who is s m along
  at(s) { return this.jumps.find((j) => s > j.s - j.half - J.NEAR && s < j.s + j.half * 0.6 + J.NEAR) || null; }
  launch(s) { this.from = this.at(s); }
  // a landing; the jump it was off with its mark, or null. A second go at a jump (rolled back up) counts when it is better
  land(ev) {
    const j = this.from; this.from = null; if (!j || ev.bag) return null; this.on = true; const name = nameOf(ev), mark = jumpMark(ev, !!name && this.seen.includes(name)); if (j.mark !== null && mark <= j.mark) return null;
    if (name) this.seen.push(name); j.mark = mark; j.ev = ev; return j;
  }
  crash(s) { const j = this.from || this.at(s); this.from = null; this.on = true; this.falls++; if (j && j.mark === null) { j.mark = 0; j.fell = true; } }
  // as the run goes on, s: m along, v: m/s
  ride(dt, s, v, down) { if (down || s < 15) { this.slow = 0; return; } this.slow = v < J.SLOW ? this.slow + dt : 0; if (this.slow >= 0.8 && this.slow - dt < 0.8) this.stops++; }
  get ridden() { return this.jumps.filter((j) => j.mark !== null).length; }
  // { total: 0..100 in tenths, jumps, variety, flow: what each gave, falls, kinds }
  get marks() {
    const n = this.jumps.length, jumps = this.jumps.reduce((a, j) => a + (j.mark || 0), 0) / (10 * n) * J.JUMPS, kinds = new Set(this.jumps.flatMap((j) => (j.ev ? kindsIn(j.ev) : []))).size, variety = J.VARIETY * Math.min(1, kinds / J.KINDS);
    const flow = Math.max(0, J.FLOW * this.jumps.filter((j) => j.mark > 0).length / n - J.FALL * this.falls - J.STOP * this.stops), r = (v) => Math.round(v * 10) / 10; return { total: r(jumps + variety + flow), jumps: r(jumps), variety: r(variety), flow: r(flow), falls: this.falls, stops: this.stops, kinds };
  }
}
export const MEDALS = { gold: 80, silver: 62, bronze: 45 }, medalFor = (t) => (t >= MEDALS.gold ? 3 : t >= MEDALS.silver ? 2 : t >= MEDALS.bronze ? 1 : 0);
// what would have brought the most, in a line for who wants more
export function advice(j) {
  const m = j.marks, left = j.jumps.filter((q) => q.mark === null).length, bare = j.jumps.filter((q) => q.ev && !kindsIn(q.ev).length).length, rough = j.jumps.filter((q) => q.ev && q.ev.quality === 'sketchy').length, same = j.seen.length - new Set(j.seen).size;
  if (m.falls) return `${m.falls > 1 ? `${m.falls} falls` : 'The fall'} cost ${m.falls * J.FALL} points and ${m.falls > 1 ? 'those jumps' : 'that jump'}. A simpler trick, landed, is worth more.`; if (left) return `${left} jump${left > 1 ? 's' : ''} left out. Carry more speed and fly every one.`;
  if (bare) return `${bare} jump${bare > 1 ? 's' : ''} without a trick. Even a barspin (one tap on Trick) helps.`; if (same) return 'The judges have seen that one. A trick you repeat counts less than half.'; if (rough) return 'Level out sooner: a clean landing is worth half again as much as a sketchy one.';
  if (m.kinds < J.KINDS) return `${m.kinds} kinds of trick. ${J.KINDS} are full marks for variety.`; return 'Two tricks in one jump are what is left.';
}

// ---------- the game ----------
export const SHOW_PHASES = ['lobby', 'ride', 'over'];
const best = (r) => Math.max(0, ...r.filter(Boolean).map((q) => q[0])), rides = (r) => r.filter(Boolean).length;
export class Show {
  // course: the code of its trail
  constructor(id, host, now, alone, course) { this.id = id; this.host = host; this.n = 0; this.kind = 'show'; this.course = course; this.alone = alone; this.p = new Map([[host, []]]); this.win = null; this.phase('lobby', now, alone ? S.ALONE : S.LOBBY); }
  phase(ph, now, ms) { this.ph = ph; this.ends = now + ms; this.n++; }
  join(id, now) { if (this.p.has(id) || this.p.size >= S.MAX || !(this.ph === 'lobby' || (this.ph === 'ride' && this.ends - now >= S.LATE))) return false; this.p.set(id, []); this.n++; return true; }
  quit(id, now) { if (this.ph === 'over' || !this.p.delete(id)) return false; this.n++; if (this.ph === 'ride') this.full(now); return true; }
  land() { return false; }
  // somebody is down: their score in tenths (and one: 1 is a run without any), and how often they fell
  done(id, run, score, falls, now) {
    const r = this.p.get(id); if (this.ph !== 'ride' || !r || run !== rides(r) || run >= S.RUNS || !Number.isInteger(score) || score < 1 || score > 1001 || !Number.isInteger(falls) || falls < 0) return false; r[run] = [score, Math.min(99, falls)]; this.n++; this.full(now); return true;
  }
  full(now) { if (this.p.size && [...this.p.values()].every((r) => rides(r) === S.RUNS)) this.over(now); }
  over(now) { const L = [...this.p].map(([id, r]) => [id, best(r)]).sort((a, b) => b[1] - a[1]); this.win = L.length > 1 && L[0][1] > 1 && L[0][1] > L[1][1] ? L[0][0] : null; this.phase('over', now, S.OVER); }
  tick(now) { if (this.ph === 'over' || now < this.ends) return false; if (this.ph === 'lobby') this.phase('ride', now, this.alone && this.p.size === 1 ? S.FREE : S.TIME); else this.over(now); return true; }
  tell(now) { return { id: this.id, n: this.n, k: 'show', ph: this.ph, left: Math.max(0, Math.round(this.ends - now)), win: this.win, c: this.course, p: [...this.p].map(([id, r]) => [id, ...[0, 1].flatMap((i) => r[i] || [0, 0])]) }; }
}
// what came in, or null when it is not how a game can stand
export function cleanShow(s) {
  const str = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64, int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  if (!s || typeof s !== 'object' || s.k !== 'show' || !str(s.id) || !int(s.n, 0, 1e6) || !SHOW_PHASES.includes(s.ph) || !int(s.left, 0, S.FREE) || !Array.isArray(s.p) || !s.p.length || s.p.length > S.MAX || !isCourse(decodeTrail(s.c))) return null;
  const p = s.p.map((r) => (Array.isArray(r) && str(r[0]) && [1, 3].every((i) => int(r[i], 0, 1001) && int(r[i + 1], 0, 99)) && !(r[3] && !r[1]) ? r.slice(0, 5) : null)), ids = new Set(p.map((r) => r && r[0])); if (p.includes(null) || ids.size !== p.length) return null;
  return { id: s.id, n: s.n, k: 'show', ph: s.ph, left: s.left, win: s.ph === 'over' && ids.has(s.win) ? s.win : null, c: s.c, p };
}
export const canJoinShow = (s, left) => s.ph === 'lobby' || (s.ph === 'ride' && left >= S.LATE);

// ---------- in words ----------
export const markText = (v) => (v ? ((v - 1) / 10).toFixed(1) : '–');
// the table: [[id, best so far (as it is sent), runs ridden]], the best first
export const showRows = (s) => s.p.map((r) => [r[0], Math.max(r[1], r[3]), (r[1] ? 1 : 0) + (r[3] ? 1 : 0)]).sort((a, b) => b[1] - a[1] || b[2] - a[2]);
// live: { of: jumps, at: ridden, total } of the run that is on, or null
export function showWords(s, me, name, live = null, was = 0) {
  const mine = s.p.find((r) => r[0] === me), T = showRows(s), runs = mine ? (mine[1] ? 1 : 0) + (mine[3] ? 1 : 0) : 0, top = mine ? Math.max(mine[1], mine[3]) : 0;
  if (s.ph === 'lobby') return !mine ? `${name(s.p[0][0])} calls a slopestyle contest` : s.p.length === 1 ? 'Slopestyle: building the course' : `Slopestyle: ${s.p.length} riders are in`;
  if (s.ph === 'over') return !mine || s.p.length > 1 ? (s.win === me ? `You win with ${markText(T[0][1])}!` : s.win ? `${name(s.win)} wins with ${markText(T[0][1])}` : 'Slopestyle over') : top - 1 > Math.round(was * 10) ? `${markText(top)}: your best yet` : `${markText(top)}. Your best: ${was.toFixed(1)}`;
  if (!mine) return `Slopestyle: ${name(T[0][0])} ${T[0][1] ? `leads with ${markText(T[0][1])}` : 'is riding'}`;
  if (live && live.at) return `Run ${Math.min(S.RUNS, runs + 1)}: ${live.at} of ${live.of} jumps, ${live.total.toFixed(1)}`; if (!runs) return 'Run 1 of 2: a trick off every jump';
  if (runs === 1) return `${markText(mine[1])}. Run 2 of 2: the better one counts`; const at = T.findIndex((r) => r[0] === me); return at === 0 ? `${markText(top)}: you lead` : `${((T[0][1] - top) / 10).toFixed(1)} behind ${name(T[0][0])}`;
}
// what changed for you between two standings: 'go', 'lead', 'win', 'end', 'call' (somebody else calls one), or null
export function showNews(was, s, me) {
  const same = was && was.id === s.id, mine = s.p.find((r) => r[0] === me); if (!mine) return !same && s.ph === 'lobby' ? 'call' : null;
  if (s.ph === 'over') return same && was.ph !== 'over' ? (s.win === me ? 'win' : 'end') : null; if (s.ph !== 'ride') return null; if (!same || was.ph !== 'ride' || !was.p.some((r) => r[0] === me)) return 'go';
  return s.p.length > 1 && showRows(s)[0][0] === me && showRows(s)[0][1] && showRows(was)[0][0] !== me ? 'lead' : null;
}
