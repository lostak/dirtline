// A race down any trail: a field of riders sets off with you at the gate, and there is a place to win. Nobody has to be online for it.
// How each of them goes is worked out before the gate drops, from the trail's own shape (src/runs.js pace) and a number both games know:
// friends in a group run race the same riders, metre for metre, without a word sent about them. Only how they get out of each other's way
// and how they fly is worked out on the spot, for the eye. Pure but for Field, which puts them in the picture (figures: src/locals.js).
import { pace } from './runs.js';
import { bend, Figure, lineAt, Local } from './locals.js';
import { pointAt, progressAlong } from './trails.js';
import { hashStr, rng } from './geo.js';

export const FIELD = {
  N: 5, WITH: 3,                     // riders in a race you ride alone; at least so many beside friends (together N + 1, you all included)
  LEN: 200,                          // m: shorter trails are over before a race is on
  GRID: [2.6, 1.9, 0.62],            // m from the gate to the last row, between rows, and to the side: you start behind them
  REACT: [0.12, 0.5], OFF: 3.4,      // s before they move; m/s² off the line
  BEST: [0.955, 0.985, 1.015, 1.06, 1.13],   // their times against your best on this trail
  REF: [1.1, 1.22, 1.35, 1.5, 1.7],  // and against the trail's reference time, when you have none (gold is 1.1, silver 1.3, bronze 1.65)
  FORM: 0.09,                        // on one stage of an enduro they do better or worse than that by up to so much (src/enduro.js)
  FLOOR: 1.02, JIT: 0.012,           // nobody is faster than this times the reference; how much a time is off its mark, either way
  STYLE: 0.07, WAVE: 70,             // how much quicker or slower than their mean they are here and there, over so many m
  LANE: 0.42, ROOM: 0.95, NEXT: 3.2, TAIL: 7, WIDE: 1.5, SLIDE: 1.7,   // m off the line they ride; m to the side they leave whoever is within so many m along, and whom they follow within so many when that is you: your camera rides there; m off it at most; m/s sideways
  END: 15,                           // m before the trail's end where the clock stops (src/runs.js Run)
  WHOLE: { low: 2, medium: 3, high: 5 }, NEAR: { low: 14, medium: 20, high: 28 },   // how many are drawn whole, within so many m
  LENS: 1.6,                         // m from the camera within which nobody is drawn: they would fill the screen
  ASLEEP: 160, TAG: 90,              // m out of the picture where only their time runs; name tags to here
  LINGER: 25,                        // s they are about after you have finished
  NAMES: ['Juno', 'Moss', 'Rocco', 'Pip', 'Sable', 'Otis', 'Wren', 'Knox', 'Tilly', 'Bruno', 'Maple', 'Fitz', 'Indie', 'Gus', 'Lark', 'Dash', 'Olive', 'Remy', 'Birdie', 'Ziggy', 'Hazel', 'Nico', 'Poppy', 'Tank'],
  // a mass start: so many ride with you (fewer beside friends, all of you N + 1), on a trail of LEN m or more. FROM: so many riders are one. GRID: as above, ABREAST
  // of them in a row; their times run wider: a few ahead of you to the end, most to be caught; LANE: m they spread over the trail
  MASS: {
    N: 29, WITH: 12, LEN: 500, FROM: 12, ABREAST: 3, GRID: [2.8, 1.75, 1.05], LANE: 0.95, REACT: [0.1, 0.11],   // (s: each in their own time, and the later the further back: nobody can go before the one in front does)
    BEST: [0.955, 0.995, 1.035, 1.08, 1.14, 1.22, 1.34], REF: [1.1, 1.2, 1.32, 1.46, 1.62, 1.8, 2.05],
    NAMES: ['Arlo', 'Bea', 'Cleo', 'Dexter', 'Elio', 'Fern', 'Gigi', 'Hugo', 'Iris', 'Jett', 'Kiki', 'Leo', 'Mina', 'Ned', 'Opal', 'Percy', 'Quinn', 'Rosa', 'Sven', 'Thea', 'Umi', 'Vera', 'Wolf', 'Yara'],
  },
};
const F = FIELD, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), between = ([a, b], t) => a + (b - a) * t;

// which trails can be raced on
export const canRace = (route) => !!route && route.kind === 'mtb' && route.len >= F.LEN && route.pts.length > 2;
// how many ride there: with `riders` of you (1: alone), and whether you asked for a mass start
export const howMany = (route, riders = 1, mass = false) => { const M = mass && route.len >= F.MASS.LEN ? F.MASS : F; return riders > 1 ? Math.max(M.WITH, M.N + 1 - riders) : M.N; };
const isMass = (n) => n >= F.MASS.FROM;
// where the i-th of n stands before the gate drops: m along, and to the side; and how long after it they move, when that is not their own affair. The quickest at the front, you behind them all
export function gridOf(i, n) {
  const big = isMass(n), [last, row, side] = big ? F.MASS.GRID : F.GRID, w = big ? F.MASS.ABREAST : 2, rows = Math.ceil(n / w), at = i % w;
  return { s: last + (rows - 1 - Math.floor(i / w)) * row + (big && at === 1 ? 0.45 : 0), lag: big ? 0.1 + F.MASS.REACT[1] * Math.floor(i / w) : null, side: w === 2 ? (at ? 1 : -1) * side : (at - 1) * side };
}

// Who rides, and what time each is to do: [{ id, name, kit, time, seed }], the fastest first. ref: the trail's reference time; best: yours,
// or 0; kits: how many colours there are; stage: which one of an enduro, where the same riders have better and worse days. The same seed,
// count, ref and stage give the same field
export function drawField({ seed, n = F.N, ref, best = 0, kits = 10, stage = null }) {
  const big = isMass(n), B = big ? F.MASS : F, r = rng(hashStr(String(seed))), names = big ? [...F.NAMES, ...F.MASS.NAMES] : [...F.NAMES], base = best > 0 ? B.BEST : B.REF, of = best > 0 ? best : ref, out = [];
  for (let i = 0; i < n; i++) {
    const q = n > 1 ? i / (n - 1) * (base.length - 1) : 1, a = Math.floor(q), k = base[a] + ((base[a + 1] ?? base[a]) - base[a]) * (q - a);
    out.push({ id: `field:${i}`, name: names.splice(Math.floor(r() * names.length), 1)[0], kit: [0, 0, 0].map(() => Math.floor(r() * kits)), time: Math.max(ref * F.FLOOR * (1 + 0.01 * i), of * k * (1 + (r() * 2 - 1) * F.JIT)), seed: Math.floor(r() * 1e9) });
  }
  if (stage != null) { const day = rng(hashStr(`${seed}/${stage}`)); out.forEach((w, i) => { w.time = Math.max(ref * F.FLOOR * (1 + 0.01 * i), w.time * (1 + (day() * 2 - 1) * F.FORM)); w.seed = Math.floor(day() * 1e9); }); }
  return out.sort((x, y) => x.time - y.time);
}

// Real riders in it: their own runs from the trail's leaderboard (src/online.js), ridden again as they rode them, each in the place of the one the game
// made up whose time is nearest. rows: the board's [{ id, rider, secs }]; near: your best there, or what you might do. MOST: in a race, in a mass start;
// OFF: m from the trail they may be on the whole, or it is another line; and a line that much longer or shorter than its time is broken (s); WAIT: ms a group run's call waits for the board
export const REAL = { MOST: [4, 10], OFF: 5, SECS: 2.5, SPAN: 1.6, ASK: 50, WAIT: 900 };
// whose runs to ask for: the fastest of all, and those nearest to you
export function whoReal(rows, near, n) {
  const ok = rows.filter((r) => r && r.secs > 5 && (!(near > 0) || r.secs < near * REAL.SPAN)).sort((a, b) => a.secs - b.secs); if (ok.length <= n) return ok;
  return [ok[0], ...ok.slice(1).sort((a, b) => Math.abs(a.secs - near) - Math.abs(b.secs - near) || a.secs - b.secs).slice(0, n - 1)].sort((a, b) => a.secs - b.secs);
}
// who: drawField's; runs: [{ id, name, time, line: Line, kit, look }]. One whose line hasn't come (a group run, on a slow phone) is down in the same time, as the game's own riders go
export function withReal(who, runs) {
  const out = [...who], left = new Set(out.keys());
  for (const r of runs) { let at = -1, d = Infinity; for (const i of left) { const e = Math.abs(who[i].time - r.time); if (e < d) { d = e; at = i; } } if (at < 0) break; left.delete(at); out[at] = { ...who[at], id: `real:${r.id}`, name: r.name, time: r.time, kit: r.kit || who[at].kit, line: r.line, real: true }; }
  return out.sort((x, y) => x.time - y.time);
}
// A recorded run as a plan: where along the trail they were at any moment, and how far to the side. ghost: x, y, z, yaw every 0.2 s (src/runs.js
// decodeGhost); null where it is not a run down this trail
export function lineOn(route, ghost, time, every = 0.2) {
  const n = ghost ? Math.floor(ghost.length / 4) : 0, end = route.len - F.END; if (n < 10 || Math.abs(n * every - time) > REAL.SECS) return null;
  const S = [], W = []; let s = 0, off = 0;
  for (let i = 0; i < n; i++) {
    const x = ghost[i * 4], z = ghost[i * 4 + 2]; let best = Infinity, at = s; for (let a = Math.max(0, s - 2); a <= Math.min(route.len, s + 9); a += 0.5) { const q = pointAt(route.pts, a), d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < best) { best = d; at = a; } }
    s = Math.max(s, at); const q = lineAt(route.pts, s); off += Math.sqrt(best); S.push(s); W.push((x - q.x) * -q.dz + (z - q.z) * q.dx);
  }
  if (off / n > REAL.OFF || S[n - 1] < end - 30) return null;
  // (kept to a tenth of a metre and half a metre along: evened out, or they would shake)
  const even = (A, r) => A.map((_, i) => { const w = Math.min(r, i, n - 1 - i); let v = 0; for (let j = i - w; j <= i + w; j++) v += A[j]; return v / (2 * w + 1); }); let E = even(even(S, 3), 2); const W2 = even(W, 3);
  // over the line in just their time: the last one kept lies a little before it
  const last = (n - 1) * every, beat = time > last && time < last + 0.45 ? every : time / n, T = Array.from({ length: n + 1 }, (_, i) => (i < n ? i * beat : time)), v = (E[n - 1] - E[n - 6]) / (5 * every), k = (end - v * (time - T[n - 1]) - E[0]) / ((E[n - 1] - E[0]) || 1); if (!(k > 0.85 && k < 1.15)) return null;
  E = E.map((s) => E[0] + (s - E[0]) * k); E.push(end); for (let i = 1; i <= n; i++) E[i] = Math.min(end, Math.max(E[i], E[i - 1]));
  return { T, S: E, W: [...W2, W2[n - 1]] };
}

// When somebody is where: the reference rider's pace, theirs in how it goes up and down, so that they cross the line in just their time.
// P: src/runs.js pace; from: m along where they stand at the start; len: the trail's length
export class Plan {
  constructor(P, len, who, from, lag = null) {
    const r = rng(who.seed), a = r() * 6.28, b = r() * 6.28, end = len - F.END; this.wait = lag == null ? between(F.REACT, r()) : lag + F.MASS.REACT[0] * r(); this.from = from; this.end = end; this.time = who.time;
    // (the pace's points lie 5 m apart: no row of the grid may stand just at the limit from one, or a rounding error decides whether it counts,
    // and the same rider sets off half a metre apart on two phones)
    const at = [from], v = []; for (const s of P.at) if (s > from + 0.25 && s < end - 0.5) at.push(s); at.push(end);
    let j = 0; for (const s of at) { while (j + 2 < P.at.length && P.at[j + 1] < s) j++; const t = clamp((s - P.at[j]) / ((P.at[j + 1] - P.at[j]) || 1), 0, 1); v.push(Math.max(1.5, P.v[j] + (P.v[j + 1] - P.v[j]) * t) * (1 + F.STYLE * (0.6 * Math.sin(s / F.WAVE * 6.28 + a) + 0.4 * Math.sin(s / F.WAVE * 2.3 + b)))); }
    // off the line as hard as they can, and all the rest scaled until the time is right
    const run = (k) => { const T = [0], V = at.map((s, i) => Math.min(v[i] * k, Math.sqrt(2 * F.OFF * (s - from) + 0.04))); for (let i = 1; i < at.length; i++) T.push(T[i - 1] + 2 * (at[i] - at[i - 1]) / (V[i] + V[i - 1])); return [T, V]; };
    let lo = 0.2, hi = 5; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (run(m)[0][at.length - 1] > who.time - this.wait) lo = m; else hi = m; }
    this.at = at; [this.t, this.v] = run(hi); this.i = 0;
    // over the line and on the brakes before the trail is out
    const v1 = this.v[at.length - 1]; this.brake = Math.max(4, v1 * v1 / (2 * (F.END - 3)));
  }
  // where they are t seconds after the gate: { s: m along, v: m/s }
  when(t) {
    t -= this.wait; const T = this.t, n = T.length; if (t <= 0) return { s: this.from, v: 0 };
    if (t >= T[n - 1]) { const v = this.v[n - 1], d = Math.min(t - T[n - 1], v / this.brake); return { s: this.end + v * d - this.brake * d * d / 2, v: v - this.brake * d }; }
    let i = this.i; if (!(T[i] <= t)) i = 0; while (T[i + 1] <= t) i++; this.i = i;
    const d = t - T[i], a = (this.v[i + 1] - this.v[i]) / (T[i + 1] - T[i]); return { s: this.at[i] + this.v[i] * d + a * d * d / 2, v: this.v[i] + a * d };
  }
  // s after the gate when they come by there; null: past the line
  by(s) {
    const A = this.at, n = A.length; if (s <= this.from) return 0; if (s > this.end) return null;
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A[m] <= s) lo = m; else hi = m; }
    const v = this.v[lo], a = (this.v[hi] ** 2 - v * v) / (2 * (A[hi] - A[lo])), d = s - A[lo]; return this.wait + this.t[lo] + 2 * d / (v + Math.sqrt(Math.max(0, v * v + 2 * a * d)));
  }
}

// The same of a real rider's run. They stand on the grid like the others, and what they had to ride less for it is made up over the first stretch
export class Replan {
  constructor(line, len, who, from) {
    const { T, S } = line, n = T.length, over = Math.max(70, from * 5); this.line = line; this.from = from; this.end = len - F.END; this.time = who.time; this.i = 0; this.T = T;
    this.s = S.map((s) => Math.max(from, s + from * Math.max(0, 1 - s / over))); for (let i = 1; i < n; i++) this.s[i] = Math.max(this.s[i], this.s[i - 1]);
    const V = this.v = this.s.map((_, i) => { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); return (this.s[b] - this.s[a]) / (T[b] - T[a]); }); V[0] = 0; this.brake = Math.max(4, V[n - 1] ** 2 / (2 * (F.END - 3)));
    let w = 0; while (w < n - 1 && this.s[w + 1] <= from + 0.02) w++; this.wait = T[w];
  }
  find(t) { const T = this.T, n = T.length; let i = this.i; if (!(T[i] <= t)) i = 0; while (i < n - 2 && T[i + 1] <= t) i++; return (this.i = i); }
  when(t) {
    const { T, s, v } = this, n = T.length; if (t <= this.wait) return { s: this.from, v: 0 };
    if (t >= T[n - 1]) { const u = v[n - 1], d = Math.min(t - T[n - 1], u / this.brake); return { s: this.end + u * d - this.brake * d * d / 2, v: u - this.brake * d }; }
    const i = this.find(t), h = T[i + 1] - T[i], k = (t - T[i]) / h; return { s: s[i] + (s[i + 1] - s[i]) * k, v: v[i] + (v[i + 1] - v[i]) * k };
  }
  // m to the side they rode there
  side(t) { const i = this.find(t), W = this.line.W, k = clamp((t - this.T[i]) / (this.T[i + 1] - this.T[i]), 0, 1); return W[i] + (W[i + 1] - W[i]) * k; }
  by(at) {
    const { s, T } = this, n = s.length; if (at <= this.from) return 0; if (at > this.end) return null;
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m] <= at) lo = m; else hi = m; } return T[lo] + (T[hi] - T[lo]) * (s[hi] > s[lo] ? (at - s[lo]) / (s[hi] - s[lo]) : 1);
  }
}

// One of them on the trail: where the plan says, giving others room to the side
export class Racer extends Local {
  constructor(run, plan, who, i, n = F.N) {
    super(run, plan.from, 0.5); this.plan = plan; this.who = who; this.lane = (i % 2 ? 1 : -1) * (isMass(n) ? F.MASS.LANE : F.LANE) * (0.5 + 0.5 * ((who.seed >> 3) % 100) / 100); this.side = this.grid = gridOf(i, n).side; this.pack = isMass(n); this.v = 0; this.clock = 0; this.others = []; this.wide = Math.max(0.7, Math.min(F.WIDE, (run.width || 1.4) / 2 + 0.7));
  }
  // in a pack it isn't one rider to get past but several at once: the side where the least of them is in the way, and near to where you are
  gap(s) {
    const by = []; for (const o of this.others) { const g = Math.abs(o.s - s) * (o.you && o.s > s ? F.NEXT / F.TAIL : 1); if (g < F.NEXT) by.push([o.side, 1.2 - g / F.NEXT]); } if (!by.length) return this.lane;
    let best = this.side, least = Infinity; for (let i = 0; i <= 12; i++) { const c = this.wide * (i / 6 - 1); let bad = 0.16 * Math.abs(c - this.side) + 0.05 * Math.abs(c - this.lane); for (const [o, near] of by) { const room = F.ROOM - Math.abs(c - o); if (room > 0) bad += room * near; if ((o - this.side) * (o - c) < 0) bad += 0.3 * near; } if (bad < least) { least = bad; best = c; } }
    return best;
  }
  // others: [{ s, side, v }] whoever rides near, you among them
  go(dt) {
    const p = this.plan.when(this.clock), pts = this.run.pts; if (this.plan.side) this.lane = clamp(this.plan.side(this.clock), -this.wide, this.wide); this.s = p.s; this.v = p.v; const k0 = bend(pts, p.s); this.k += (k0 - this.k) * Math.min(1, dt * 7);
    let want = this.clock <= this.plan.wait ? this.grid : this.lane, near = F.NEXT;
    for (const o of this.others) {   // past the nearest of them, on the side they are on already
      const g = Math.abs(o.s - p.s) * (o.you && o.s > p.s ? F.NEXT / F.TAIL : 1); if (g >= near || Math.abs(this.side - o.side) >= F.ROOM && Math.abs(want - o.side) >= F.ROOM) continue;
      near = g; const to = this.side === o.side ? (this.lane > 0 ? 1 : -1) : Math.sign(this.side - o.side); want = o.side + to * F.ROOM; if (Math.abs(want) > this.wide) want = o.side - to * F.ROOM;
    }
    if (this.pack && this.clock > this.plan.wait) want = this.gap(p.s);
    want = clamp(want, -this.wide, this.wide); const most = F.SLIDE * Math.min(1, p.v / 2.5) * dt; if (!this.air) this.side += clamp(want - this.side, -most, most);
  }
}

// your log of where you were lags up to 2 m behind you: between its last entry and now, as straight as can be
const sinceLog = ({ hist, at, t }, s) => { const h = hist && hist[hist.length - 1]; return h && at > h[0] ? h[1] + (t - h[1]) * (s - h[0]) / (at - h[0]) : null; };

// How it stands. me: { name?, at: m along, t: run clock, hist: [[m, s] ...] (src/crew.js raceLog), done, time }; plans: [{ id, name, plan }]; clock: s since the gate.
// Rows as src/crew.js race() gives them, without places
export function fieldRows(racers, clock, me, timeAt) {
  return racers.map(({ who, plan }) => {
    const row = { id: who.id, name: who.name, bot: true, ...(who.real && { real: true }) }; if (clock >= who.time) return { ...row, done: true, time: who.time, gap: null };
    const at = plan.when(clock).s, by = at >= me.at ? plan.by(me.at) : null, mine = at >= me.at ? null : timeAt(me.hist, at) ?? sinceLog(me, at);
    return { ...row, at, t: clock, gap: at >= me.at ? (by == null ? null : -(me.t - by)) : mine == null ? null : clock - mine };
  });
}
// everybody in order: those at the bottom by time, then who is furthest down; each with a place
export function inOrder(rows) {
  return [...rows].sort((a, b) => (a.done && b.done ? a.time - b.time : a.done ? -1 : b.done ? 1 : b.at - a.at)).map((r, i) => ({ ...r, place: i + 1 }));
}
export const nth = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;

// A long order, cut to what one reads: the first three, every friend, you and the two either side; -1 where some are left out
export function shortList(rows, all = 12) {
  if (rows.length <= all) return rows.map((_, i) => i); const me = rows.findIndex((r) => r.you), out = [];
  rows.forEach((r, i) => { if (i < 3 || !r.bot || Math.abs(i - me) <= 2) { if (out.length && out[out.length - 1] !== i - 1) out.push(-1); out.push(i); } });
  return out[out.length - 1] === rows.length - 1 ? out : [...out, -1];
}
// what is over it: in a mass start, how many of them you have passed (you set off behind them all)
export function packWords(rows) {
  const bots = rows.filter((r) => r.bot).length; if (!isMass(bots)) return 'Race'; const n = rows.slice(rows.findIndex((r) => r.you) + 1).filter((r) => r.bot).length;
  return `Mass start · ${n ? `you passed ${n === bots ? 'all ' : ''}${n} rider${n === 1 ? '' : 's'}` : 'nobody passed yet'}`;
}

export class Field {
  // h: as for src/locals.js Locals, and tags: where the name tags go (or null)
  constructor(h) { this.h = h; this.list = []; this.out = []; this.route = this.said = null; this.clock = 0; }
  get on() { return this.list.length > 0; }
  get who() { return this.said; }
  // A race down this trail. who: drawField's; height(x, z, s): how high it is there, s m along (src/runs.js fallsAs: the same on every phone)
  meet(route, who, height) {
    this.clear(); const P = pace(route.pts, height), run = { pts: route.pts, len: route.len, width: route.width }, n = who.length; this.route = route; this.said = who; this.clock = 0;
    this.list = who.map((w, i) => { const at = gridOf(i, n), plan = w.line ? new Replan(w.line, route.len, w, at.s) : new Plan(P, route.len, w, at.s, at.lag), fig = new Figure(this.h, w.kit, w.id); return { who: w, plan, fig, o: new Racer(run, plan, w, i, n), me: { s: plan.from, side: 0, v: 0 }, tag: null }; });
    for (const r of this.list) r.by = this.list.filter((x) => x !== r).map((x) => x.me);   // (the same few notes all the way down, not new ones each picture)
  }
  clear() { for (const r of this.list) { r.fig.drop(); if (r.tag) r.tag.remove(); } this.list = []; this.out = []; this.route = this.said = null; }
  // out of the picture for now
  hide() { this.out = []; for (const r of this.list) { if (r.fig.model) r.fig.model.visible = false; if (r.tag) r.tag.style.display = 'none'; r.o.y = null; } }
  // clock: s since the gate (0 before it); you: { x, z, speed }; quality: low, medium, high; seen(x, y, z): would it show in the picture?
  update(dt, world, clock, you, quality, seen, camera) {
    if (!this.on || !world) return this.out = []; const eye = camera.position, L = this.list, back = clock < this.clock - 0.5; this.clock = clock;
    const q = progressAlong(this.route, you.x, you.z), p = lineAt(this.route.pts, q.at), me = q.dist < 6 ? { s: q.at, side: (you.x - p.x) * -p.dz + (you.z - p.z) * p.dx, v: you.speed, you: true } : null;
    for (const r of L) { const w = r.plan.when(clock); r.s = r.me.s = w.s; r.me.side = r.o.side; r.me.v = r.o.v; }
    const out = [];
    for (const r of L) {
      const o = r.o, a = lineAt(this.route.pts, r.s), d = Math.hypot(a.x - you.x, a.z - you.z), h = o.y ?? world.height(a.x, a.z), shows = seen(a.x, h + 1, a.z) && Math.hypot(a.x - eye.x, a.z - eye.z) > F.LENS; r.d = d; r.eye = Math.hypot(a.x - eye.x, a.z - eye.z);
      if (back || (d > F.ASLEEP && !shows)) { o.y = null; o.air = 0; if (r.fig.model) r.fig.model.visible = false; o.s = r.s; if (!back) { r.shows = false; continue; } }
      o.clock = clock; o.others = me ? [...r.by, me] : r.by;
      if (world.level) world.level(o.y ?? Infinity); o.step(Math.min(dt, 0.05), (x, z) => world.height(x, z)); r.me.side = o.side; r.me.v = o.v; r.shows = shows; out.push(r);
    }
    // the nearest few in the picture are whole; the others the light shape
    const whole = new Set(out.filter((r) => r.shows && r.eye < (F.NEAR[quality] || F.NEAR.low) + (r.fig.model && r.fig.model.visible ? 2 : -2)).sort((a, b) => a.eye - b.eye).slice(0, F.WHOLE[quality] || F.WHOLE.low));
    this.out = out.map((r) => { if (world.level) world.level(r.o.y ?? Infinity); const far = r.fig.draw(r.o, world, dt, r.shows, whole.has(r), r.d), o = r.o; return { id: r.who.id, x: o.x, y: r.fig.y, z: o.z, d: r.d, yaw: o.yaw, speed: o.v, air: o.air, seat: r.fig.spin.seat, model: whole.has(r) ? r.fig.model : null, far, r }; });
    return this.out;
  }
  // over their heads: place and name. places: Map id → place; put(tag, x, y, z, d): sets it in the picture (or hides it)
  tags(places, put) {
    const up = new Map(this.out.map((o) => [o.id, o]));
    for (const r of [...this.list].sort((a, b) => a.d - b.d)) {
      const o = up.get(r.who.id), on = !!o && r.shows && o.d < F.TAG; if (!on) { if (r.tag) r.tag.style.display = 'none'; continue; }
      if (!r.tag) { r.tag = document.createElement('div'); r.tag.className = r.who.real ? 'rtag bot real' : 'rtag bot'; r.tag.innerHTML = '<b><small></small></b>'; r.tag.firstChild.append(r.who.name); this.h.tags.appendChild(r.tag); }
      const n = String(places.get(r.who.id) || ''), sm = r.tag.querySelector('small'); if (sm.textContent !== n) sm.textContent = n; put(r.tag, o.x, o.y + 2.2, o.z, o.d);
    }
  }
  dots() { return this.list.map((r) => { const p = lineAt(this.route.pts, r.s ?? r.plan.from); return { x: p.x, z: p.z }; }); }
}
