// Dual slalom, as mountain bikers have raced it since the eighties: two courses of gates side by side down an open slope, two riders at a time,
// two runs with the courses swapped, and the lowest total wins; a gate you leave out costs a second. Anywhere with a slope that is open enough:
// the course is laid down the fall line where you are, so it needs no trail. With friends, or alone against one of the game's riders.
// Like a game of B-I-K-E (src/bikegame.js, whose place in the crew it takes): whoever called it keeps the score and tells it whole every
// time. Everybody's own game knows which gates they went round and when they crossed the line, and tells the caller. Pure: no DOM, no network, no three.js.
export const SLALOM = {
  MAX: 4, LOBBY: 12000, ALONE: 1500, SET: 7000, LIMIT: 45000, SEE: 6000, SHOW: 12000,   // riders; ms: to join, to get going on your own, at the start, for a run at the most, to look at the times, the result stands
  LATE: 2500,                                 // ms on top of the limit the caller waits for a time that is on its way
  RUNS: 2, MISS: 1000, LOST: 60000,           // ms: a gate left out; a run without a time
  LEN: [84, 126], GATE: 16, FIRST: 18,        // m: how long a course is, from gate to gate, to the first one
  LANE: 3, SIDE: 1.35, OUT: 4.8, TOUCH: 0.3,   // m: a course from the middle; its gates from its own line; no farther round one than this; so much of the pole may be brushed
  BACK: 2.6, ROW: 2.4, RUNOUT: 14,            // m: the front wheels behind the start line; the second row behind the first; room after the finish
  WIDE: 7,                                  // m to either side that has to be open
  SLOPE: [0.075, 0.34], BIT: [0.02, 0.45], CROSS: 0.2,   // rise over run: all of it, any 12 m of it, and across it
};
const S = SLALOM, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---------- the course ----------
// { x, z, dx, dz, len }: the middle of the start line, the way down, m to the finish. lane: 0 the left one as you ride, 1 the right one
export const rightOf = (c) => [-c.dz, c.dx];   // (x east, z south: right of somebody going north is east)
export const spotOn = (c, s, lat) => { const r = rightOf(c); return { x: c.x + c.dx * s + r[0] * lat, z: c.z + c.dz * s + r[1] * lat }; };
export const laneAt = (lane) => (lane ? S.LANE : -S.LANE);
// how far down and how far to the right of the middle somebody is
export const whereOn = (c, x, z) => { const r = rightOf(c), a = x - c.x, b = z - c.z; return { s: a * c.dx + b * c.dz, lat: a * r[0] + b * r[1] }; };
// the gates of a course, the same in both, mirrored: [{ s, lat, side }]; one goes round the outside of each: side 1 to the right of it, -1 to the left
export function gatesOf(c, lane) {
  const out = [], n = Math.floor((c.len - S.FIRST - 6) / S.GATE) + 1, L = laneAt(lane), m = lane ? 1 : -1; for (let i = 0; i < n; i++) { const side = (i % 2 ? -1 : 1) * m; out.push({ s: S.FIRST + i * S.GATE, lat: L + side * S.SIDE, side }); } return out;
}
// the line a good rider takes: from the start through every gate and out past the finish, points { x, z }
export function lineOn(c, lane, from = -S.BACK, to = c.len + S.RUNOUT) {
  const G = gatesOf(c, lane), L = laneAt(lane), at = (s) => { if (s <= 4) return L; const K = [{ s: 4, lat: L }, ...G.map((g) => ({ s: g.s, lat: g.lat + g.side * 0.55 })), { s: c.len, lat: L }, { s: 1e9, lat: L }]; let i = 1; while (K[i].s < s) i++; const a = K[i - 1], b = K[i], t = clamp((s - a.s) / (b.s - a.s), 0, 1); return a.lat + (b.lat - a.lat) * (0.5 - 0.5 * Math.cos(t * Math.PI)); };
  const out = []; for (let s = from; s < to + 1; s += 2) out.push(spotOn(c, s, at(s))); return out;
}
// where somebody stands for a run: i: their place on the list, of so many. The second time everybody is on the other course, and who stood in front stands behind
export function slotOf(i, count, run) { const k = run % 2 ? (count > 2 ? 3 - i : 1 - i) : i; return { lane: k % 2, s: -S.BACK - Math.floor(k / 2) * S.ROW }; }
// Is there room for one from (x, z) along (dx, dz)? ground(x, z) -> m or null; open(x, z): nothing solid, no road, no water. The longest that fits, or null
export function fits(x, z, dx, dz, ground, open) {
  const c = { x, z, dx, dz, len: 0 }, h = (s, lat) => { const p = spotOn(c, s, lat); return ground(p.x, p.z); }, y0 = h(-6, 0); if (y0 == null) return null; let last = y0, end = 0;
  for (let s = 6; s <= S.LEN[1] + S.RUNOUT; s += 12) {
    const y = h(s, 0), a = h(s, -S.WIDE), b = h(s, S.WIDE); if (y == null || a == null || b == null) break; const g = (last - y) / 12; if ((s <= 6 ? g < -0.05 : g < S.BIT[0]) || g > S.BIT[1] || Math.abs(a - b) / (2 * S.WIDE) > S.CROSS) break; last = y; end = s;
  }
  if (end < S.LEN[0] + S.RUNOUT) return null; let clear = end; scan: for (let s = -8; s <= end; s += 2) for (let lat = -S.WIDE; lat <= S.WIDE + 0.01; lat += S.WIDE / 4) { const p = spotOn(c, s, lat); if (!open(p.x, p.z)) { clear = s - 2; break scan; } }
  c.len = Math.floor((clear - S.RUNOUT - S.FIRST - 6) / S.GATE) * S.GATE + S.FIRST + 6; c.len = Math.min(c.len, S.LEN[1]); if (c.len < S.LEN[0]) return null;
  const all = (y0 - h(c.len, 0)) / (c.len + 6); if (all < S.SLOPE[0] || all > S.SLOPE[1]) return null; return { ...c, slope: all };
}
// Looks for one, the nearest places first, a little at a time: a generator that returns { x, z, dx, dz, len, slope } or null. reach: m from (x, z)
// (fit, cost: for something else that wants an open slope, src/airbag.js)
export function* findCourse(x, z, ground, open, reach = 220, fit = fits, cost = (f) => Math.abs(f.slope - 0.17) * 150 + (S.LEN[1] - f.len) * 0.8) {
  let best = null, bs = Infinity;
  for (let r = 0; r <= reach; r += 14) {
    const n = r ? Math.max(6, Math.round(r / 5)) : 1; for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + r, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (!open(X, Z)) continue; const e = 20, A = [ground(X + e, Z), ground(X - e, Z), ground(X, Z + e), ground(X, Z - e)]; if (A.includes(null) || A.includes(undefined)) continue;
      const gx = (A[1] - A[0]) / (2 * e), gz = (A[3] - A[2]) / (2 * e), g = Math.hypot(gx, gz); if (g < 0.05 || g > 0.5) continue;
      for (const t of [0, 0.3, -0.3]) { const c = Math.cos(t), s = Math.sin(t), f = fit(X, Z, (gx * c - gz * s) / g, (gx * s + gz * c) / g, ground, open); if (!f) continue; const score = r + cost(f); if (score < bs) { bs = score; best = f; } }
      yield;
    }
    if (best && r > bs) break;
  }
  return best;
}

// ---------- one rider's run ----------
// Which gates they went round and when they were over the line, from where they are, frame by frame; t: s of riding since the start
export class GateRun {
  constructor(c, lane) { this.c = c; this.gates = gatesOf(c, lane).map((g) => ({ ...g, ok: null })); this.was = null; this.time = 0; }
  // 'round', 'missed', 'done', or null. A gate one has gone past may be taken again: rolling back up and going round it counts
  step(t, x, z) {
    const at = whereOn(this.c, x, z), o = this.was; this.was = { ...at, t }; if (!o || this.time || at.s <= o.s || at.s - o.s > 6) return null; let news = null;
    for (const g of this.gates) if (o.s < g.s && at.s >= g.s && !g.ok) { const lat = o.lat + (at.lat - o.lat) * (g.s - o.s) / (at.s - o.s), out = g.side * (lat - g.lat); g.ok = out > -S.TOUCH && out < S.OUT; news = g.ok ? 'round' : 'missed'; }
    if (o.s < this.c.len && at.s >= this.c.len) { this.time = o.t + (t - o.t) * (this.c.len - o.s) / (at.s - o.s); news = 'done'; } return news;
  }
  // the one to go round next, or null: the finish
  next() { const s = this.was ? this.was.s : -1e9; return this.gates.find((g) => g.s > s && !g.ok) || null; }
  get missed() { return this.gates.filter((g) => !g.ok).length; }
  // ms, the gates left out and all
  get total() { return Math.min(S.LOST, Math.round(this.time * 1000) + this.missed * S.MISS); }
}

// ---------- the game ----------
export const SLALOM_PHASES = ['lobby', 'set', 'run', 'see', 'over'], GAME_RIDER = 'game:rider';
const sum = (r) => r.reduce((a, q) => a + (q ? q[0] : 0), 0), cs = (ms) => Math.round(ms / 10);
export class Slalom {
  // course: { lat, lon: the middle of the start line, yaw: rad, len }; alone: nobody there to join; seed: the game's rider, if one is needed
  constructor(id, host, now, alone, course, seed = 1) { this.id = id; this.host = host; this.n = 0; this.kind = 'slalom'; this.course = course; this.seed = seed; this.p = new Map([[host, []]]); this.r = 0; this.win = null; this.phase('lobby', now, alone ? S.ALONE : S.LOBBY); }
  phase(ph, now, ms) { this.ph = ph; this.ends = now + ms; this.n++; }
  join(id, now) { if (this.ph !== 'lobby' || this.p.has(id) || this.p.size >= S.MAX) return false; this.p.set(id, []); this.n++; return true; }
  quit(id, now) { if (this.ph === 'over' || !this.p.has(id)) return false; this.p.delete(id); this.n++; if (this.ph !== 'lobby' && this.p.size < 2) this.over(now); else this.full(now); return true; }
  land() { return false; }
  // somebody is down: their time in ms (with what the gates cost) and how many they left out
  done(id, run, ms, missed, now) {
    const r = this.p.get(id); if (this.ph !== 'run' || run !== this.r || !r || r[run] || !Number.isInteger(ms) || ms < 2000 || !Number.isInteger(missed) || missed < 0) return false;
    r[run] = [Math.min(ms, S.LOST), missed]; this.n++; this.full(now); return true;
  }
  full(now) { if (this.ph === 'run' && [...this.p.values()].every((r) => r[this.r])) { if (this.r + 1 < S.RUNS) this.phase('see', now, S.SEE); else this.over(now); } }
  over(now) { const L = [...this.p].filter(([, r]) => r.length === S.RUNS && r.some((q) => q[0] < S.LOST)).sort((a, b) => sum(a[1]) - sum(b[1])); this.win = L.length && !(L[1] && cs(sum(L[1][1])) === cs(sum(L[0][1]))) ? L[0][0] : null; this.phase('over', now, S.SHOW); }
  tick(now) {
    if (this.ph === 'over' || now < this.ends) return false;
    if (this.ph === 'lobby') { if (this.p.size < 2) this.p.set(GAME_RIDER, []); this.phase('set', now, S.SET); }
    else if (this.ph === 'set') this.phase('run', now, S.LIMIT + S.LATE);
    else if (this.ph === 'run') { for (const r of this.p.values()) r[this.r] ||= [S.LOST, 0]; this.full(now); }
    else { this.r++; this.phase('set', now, S.SET); }
    return true;
  }
  tell(now) { const c = this.course; return { id: this.id, n: this.n, k: 'slalom', ph: this.ph, left: Math.max(0, Math.round(this.ends - now)), win: this.win, r: this.r, g: [Math.round(c.lat * 1e7), Math.round(c.lon * 1e7), Math.round(c.yaw * 1e4), c.len], v: this.seed, p: [...this.p].map(([id, r]) => [id, ...[0, 1].flatMap((i) => (r[i] ? [cs(r[i][0]), r[i][1]] : [0, 0]))]) }; }
}
// what came in, or null when it is not how a game can stand
export function cleanSlalom(s) {
  const str = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64, int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  if (!s || typeof s !== 'object' || s.k !== 'slalom' || !str(s.id) || !int(s.n, 0, 1e6) || !SLALOM_PHASES.includes(s.ph) || !int(s.left, 0, S.LIMIT + S.LATE) || !int(s.r, 0, S.RUNS - 1) || !int(s.v, 0, 1e9) || !Array.isArray(s.p) || !s.p.length || s.p.length > S.MAX) return null;
  if (!Array.isArray(s.g) || !int(s.g[0], -9e8, 9e8) || !int(s.g[1], -18e8, 18e8) || !int(s.g[2], -63000, 63000) || !int(s.g[3], S.LEN[0], S.LEN[1])) return null;
  const p = s.p.map((r) => (Array.isArray(r) && str(r[0]) && [1, 3].every((i) => int(r[i], 0, S.LOST / 10) && int(r[i + 1], 0, 20)) ? r.slice(0, 5) : null)), ids = new Set(p.map((r) => r && r[0])); if (p.includes(null) || ids.size !== p.length) return null;
  return { id: s.id, n: s.n, k: 'slalom', ph: s.ph, left: s.left, win: s.ph === 'over' && ids.has(s.win) ? s.win : null, r: s.r, g: s.g.slice(0, 4), v: s.v, p };
}
// the course as it lies in this game's own metres. toLocal(lat, lon) -> { x, z }
export function courseOf(s, toLocal) { const o = toLocal(s.g[0] / 1e7, s.g[1] / 1e7), a = s.g[2] / 1e4; return { x: o.x, z: o.z, dx: -Math.sin(a), dz: -Math.cos(a), len: s.g[3] }; }
export const yawOf = (c) => Math.atan2(-c.dx, -c.dz);

// ---------- in words ----------
export const COURSES = ['red', 'blue'], timeText = (c) => (c >= S.LOST / 10 ? 'no time' : (c / 100).toFixed(2));
const totalOf = (r) => r[1] + r[3], runsOf = (r) => (r[1] ? 1 : 0) + (r[3] ? 1 : 0);
// the table: [[id, 1/100 s so far, runs in it, gates left out]], who has more runs first, then the lowest time
export const slalomRows = (s) => s.p.map((r) => [r[0], totalOf(r), runsOf(r), r[2] + r[4]]).sort((a, b) => b[2] - a[2] || a[1] - b[1]);
export const laneOf = (s, me) => slotOf(s.p.findIndex((r) => r[0] === me), s.p.length, s.r).lane;
export function slalomWords(s, me, name) {
  const mine = s.p.find((r) => r[0] === me), T = slalomRows(s), n = `Run ${s.r + 1} of ${S.RUNS}`, won = (r) => (T.length > 1 && T[1][2] === T[0][2] && T[1][1] < S.LOST / 10 ? ` by ${((T[1][1] - T[0][1]) / 100).toFixed(2)} s` : '');
  if (s.ph === 'lobby') return !mine ? `${name(s.p[0][0])} calls a dual slalom` : s.p.length === 1 ? 'Dual slalom: here we go' : `Dual slalom: ${s.p.length} riders are in`;
  if (s.ph === 'over') return !s.win ? 'Dual slalom: a draw' : s.win === me ? `You win${won()}!` : `${name(s.win)} wins${won()}`;
  if (!mine) return `${n}: ${s.p.map((r) => name(r[0])).join(' against ')}`;
  if (s.ph === 'see') { if (mine[1 + s.r * 2] >= S.LOST / 10) return 'No time on that one'; const at = T.findIndex((r) => r[0] === me); return at ? `${((T[at][1] - T[0][1]) / 100).toFixed(2)} s behind ${name(T[0][0])}` : `You lead${won()}`; }
  const lane = COURSES[laneOf(s, me)]; if (s.ph === 'set') return `${n}: you have the ${lane} gates`;
  const q = mine[1 + s.r * 2], miss = mine[2 + s.r * 2]; return !q ? `Round the outside of every ${lane} gate` : q >= S.LOST / 10 ? 'No time on that one' : `${timeText(q)}${miss ? `, ${miss} gate${miss > 1 ? 's' : ''} missed` : ', every gate'}`;
}
// what changed for you between two standings: 'set' (to the start), 'go', 'see', 'win', 'end', 'call' (somebody else calls one), or null
export function slalomNews(was, s, me) {
  const same = was && was.id === s.id, mine = s.p.some((r) => r[0] === me); if (!mine) return !same && s.ph === 'lobby' ? 'call' : null; if (same && was.ph === s.ph && was.r === s.r) return null;
  return s.ph === 'over' ? (!same ? null : s.win === me ? 'win' : 'end') : s.ph === 'set' ? 'set' : s.ph === 'run' ? 'go' : s.ph === 'see' ? 'see' : null;
}
// how good the game's rider is, 0 .. 2.2 (src/locals.js: how fast they like to go): a little better each time you win
export const rivalPace = (wins, losses) => clamp(0.2 + wins * 0.16 - losses * 0.1, 0, 2.2);
// and how that shows: { u: how fast they like to go, grip: in the corners, push: off the line } (src/locals.js Local)
export const rivalSkill = (k) => ({ u: k, grip: 1 + 0.55 * k, push: 1.5 + 0.4 * k });
