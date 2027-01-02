// Race to a spot: somewhere on the mountain is the finish, everybody starts side by side where the caller stands, and there is no course: down the
// trail, straight through the woods, over the meadow, whoever is there first wins. The spot is the caller's own mark if they put one down
// (src/spot.js), else a place on the map that is worth riding to: where a trail ends or begins, the foot of a lift. The next one starts from there,
// so a crew can go right across the park like that. On your own there is a time to beat. Kept in step like a game of B-I-K-E (src/bikegame.js):
// whoever called it keeps the score; everybody's own game knows when they got there. Pure: no DOM, no network, no three.js.
export const DASH = {
  MAX: 8, LOBBY: 12000, AGAIN: 5000, ALONE: 1500, SET: 8000, SHOW: 16000,   // riders; ms: to join, before the next one, to get going on your own, at the start, the result stands
  LIMIT: [90000, 300000], AFTER: [25000, 0.6], LATE: 2500,   // ms a race may take; once one is there the others have this long, or this much of the winner's time; for a time on its way
  LOST: 600000,                              // ms: did not get there
  REACH: 6,                                  // m from the spot: there
  ROLL: 2.5,                                 // m: on your own your time starts when you have rolled this far
  CUT: 15,                                   // m nearer from one moment to the next: carried there, not ridden
  ROW: 1.7,                                  // m from one rider to the next at the start
  FAR: [220, 620, 1500], MARK: [60, 3500],   // m: how far off a place is at least, best, at most; and a mark of your own
  DROP: 0.1, NAME: 34,                       // how much lower than the start is best, a part of the way there; letters in a place's name
};
const D = DASH, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), cs = (ms) => Math.max(1, Math.round(ms / 10));

// ---------- where to ----------
// what the map has: trails [{ name, pts: [{ x, z }] }], lifts the same -> [{ x, z, name }], each name once
export function placesOf(trails, lifts, lower = null) {
  const out = [], had = new Set(), put = (p, name) => { if (!p || had.has(name)) return; had.add(name); out.push({ x: p.x, z: p.z, name: cut(name) }); };
  for (const t of trails) if (t.name && t.pts.length > 1) { put(t.pts[t.pts.length - 1], `the end of ${t.name}`); put(t.pts[0], `the start of ${t.name}`); }
  for (const l of lifts) if (l.name && l.pts && l.pts.length > 1) { const e = [l.pts[0], l.pts[l.pts.length - 1]]; if (lower && lower(e[1], e[0])) e.reverse(); put(e[0], `the foot of ${l.name}`); put(e[1], `the top of ${l.name}`); }
  return out;
}
const cut = (s) => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > D.NAME ? `${s.slice(0, D.NAME - 1).trim()}…` : s; };
// how good a race to there would be, less is better, or null: d m off, `drop` m lower
export function worth(d, drop) { if (!(d >= D.FAR[0] && d <= D.FAR[2])) return null; const g = drop / d; return Math.abs(Math.log(d / D.FAR[1])) + (g < 0 ? 0.6 - g * 14 : Math.abs(g - D.DROP) * 3); }
// one of the best few, so that it is not the same every time; not where one has just been. rand() -> 0 .. 1
export function pickPlace(from, places, ground, rand = Math.random, past = []) {
  const y = ground(from.x, from.z), L = []; if (y == null) return null;
  for (const p of places) { if (past.includes(p.name)) continue; const h = ground(p.x, p.z); if (h == null) continue; const w = worth(Math.hypot(p.x - from.x, p.z - from.z), y - h); if (w != null) L.push({ ...p, w }); }
  L.sort((a, b) => a.w - b.w); const best = L.filter((p, i) => i < 5 && p.w < L[0].w + 0.7); return best.length ? best[Math.min(best.length - 1, Math.floor(rand() * best.length))] : null;
}
// no such place about: somewhere downhill, m off
export function pickOpen(from, ground, ok, rand = Math.random) {
  const y = ground(from.x, from.z); let best = null, bw = Infinity; if (y == null) return null;
  for (const r of [450, 600, 800]) for (let i = 0; i < 16; i++) { const a = (i + rand()) / 16 * Math.PI * 2, x = from.x + Math.cos(a) * r, z = from.z + Math.sin(a) * r, h = ground(x, z); if (h == null || !ok(x, z)) continue; const w = worth(r, y - h) + rand() * 0.3; if (w < bw) { bw = w; best = { x, z, name: 'the flags' }; } }
  return best;
}
// s a rider needs for d m going down `drop` m by a fair line; k: 1 steady, lower is quicker
export const parTime = (d, drop, k = 1) => Math.round(clamp(4 + d * 1.22 / clamp(7 + 26 * drop / Math.max(1, d), 3.2, 12.5) * k, 10, 280) * 10) / 10;
// how hard the time to beat is for somebody who beat so many and missed so many
export const parPace = (wins, losses) => clamp(1.2 - wins * 0.04 + losses * 0.04, 0.72, 1.35);

// ---------- one rider's race ----------
export class DashRun {
  // goal: { x, z }; wait: the clock starts when you roll off, not at the word (on your own)
  constructor(goal, wait = false) { this.g = goal; this.on = !wait; this.t = 0; this.was = null; this.from = null; this.done = false; this.d = Infinity; }
  // dt s of riding later at (x, z): 'go' (your clock starts), 'there', 'cut' (you did not ride that), or null. t: s
  step(dt, x, z) {
    if (this.done) return null; const d = Math.hypot(x - this.g.x, z - this.g.z), o = this.was; this.was = d; this.d = d; this.from ||= { x, z }; if (o == null) return null;
    if (o - d > D.CUT) { this.done = true; return 'cut'; } let news = null;
    if (!this.on) { if (Math.hypot(x - this.from.x, z - this.from.z) < D.ROLL) return null; this.on = true; news = 'go'; }
    if (d <= D.REACH) { this.t += dt * (o > d ? clamp((o - D.REACH) / (o - d), 0, 1) : 1); this.done = true; return 'there'; } this.t += dt; return news;
  }
  get ms() { return Math.min(D.LOST - 10, Math.round(this.t * 1000)); }
}
// where the i-th of n stands at the start: side by side across the way there, the first ones in the middle. at: { x, z }, yaw: which way they look
export function slotAt(at, yaw, i, n) { const k = (n % 2 ? 0 : 0.5) + (i % 2 ? -1 : 1) * Math.ceil(i / 2), o = k * D.ROW; return { x: at.x + Math.cos(yaw) * o, z: at.z - Math.sin(yaw) * o }; }

// ---------- the game ----------
export const DASH_PHASES = ['lobby', 'set', 'run', 'over'];
export class Dash {
  // c: { lat, lon: the spot, from: [lat, lon, yaw]: the start, name, par: s to beat on your own, with: who rode the last one }
  constructor(id, host, now, alone, c) { this.id = id; this.host = host; this.n = 0; this.kind = 'dash'; this.c = c; this.alone = alone; this.gone = new Set(); this.p = new Map([[host, 0], ...(c.with || []).filter((q) => q !== host).slice(0, D.MAX - 1).map((q) => [q, 0])]); this.win = null; this.phase('lobby', now, alone ? D.ALONE : this.p.size > 1 ? D.AGAIN : D.LOBBY); }
  phase(ph, now, ms) { this.ph = ph; this.ends = now + ms; this.n++; }
  join(id, now) { if (this.ph !== 'lobby' || this.p.has(id) || this.p.size >= D.MAX) return false; this.p.set(id, 0); this.n++; return true; }
  quit(id, now) { this.gone.add(id); if (this.ph === 'over' || !this.p.has(id)) return false; this.p.delete(id); this.n++; if (!this.p.size) this.over(now); else this.full(now); return true; }
  land() { return false; }
  // somebody is there (ms), or is out of it (LOST)
  done(id, run, ms, missed, now) {
    if (this.ph !== 'run' || run !== 0 || this.p.get(id) !== 0 || !Number.isInteger(ms) || ms < 1000) return false; const first = ms < D.LOST && ![...this.p.values()].some((t) => t && t < D.LOST / 10);
    this.p.set(id, cs(Math.min(ms, D.LOST))); this.n++; if (first) this.ends = Math.min(this.ends, now + Math.max(D.AFTER[0], ms * D.AFTER[1])); this.full(now); return true;
  }
  full(now) { if (this.ph === 'run' && [...this.p.values()].every((t) => t)) this.over(now); }
  over(now) { for (const [id, t] of this.p) if (!t) this.p.set(id, D.LOST / 10); const L = [...this.p].filter(([, t]) => t < D.LOST / 10).sort((a, b) => a[1] - b[1]); this.win = L.length && (this.p.size > 1 || !this.alone || L[0][1] <= this.c.par * 100) ? L[0][0] : null; this.phase('over', now, D.SHOW); }
  get limit() { return clamp(this.c.par * 2600, ...D.LIMIT); }
  tick(now) {
    if (this.ph === 'over' || now < this.ends) return false;
    if (this.ph === 'lobby') { this.alone = this.p.size < 2; this.phase('set', now, D.SET); } else if (this.ph === 'set') this.phase('run', now, this.limit + D.LATE); else this.over(now); return true;
  }
  // who is asked along for the next one
  get riders() { return [...this.p.keys()].filter((id) => !this.gone.has(id)); }
  tell(now) { const c = this.c, d7 = (v) => Math.round(v * 1e7); return { id: this.id, n: this.n, k: 'dash', ph: this.ph, left: Math.max(0, Math.round(this.ends - now)), win: this.win, g: [d7(c.lat), d7(c.lon)], f: [d7(c.from[0]), d7(c.from[1]), Math.round(c.from[2] * 1e4)], w: c.name, b: Math.round(c.par * 10), p: [...this.p] }; }
}
// what came in, or null when it is not how a game can stand
export function cleanDash(s) {
  const str = (v, n = 64) => typeof v === 'string' && v.length > 0 && v.length <= n, int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b, at = (g) => Array.isArray(g) && int(g[0], -9e8, 9e8) && int(g[1], -18e8, 18e8);
  if (!s || typeof s !== 'object' || s.k !== 'dash' || !str(s.id) || !int(s.n, 0, 1e6) || !DASH_PHASES.includes(s.ph) || !int(s.left, 0, D.LIMIT[1] + D.LATE) || !str(s.w, D.NAME) || !int(s.b, 1, 6000) || !at(s.g) || !at(s.f) || !int(s.f[2], -63000, 63000) || !Array.isArray(s.p) || !s.p.length || s.p.length > D.MAX) return null;
  const p = s.p.map((r) => (Array.isArray(r) && str(r[0]) && int(r[1], 0, D.LOST / 10) ? [r[0], r[1]] : null)), ids = new Set(p.map((r) => r && r[0])); if (p.includes(null) || ids.size !== p.length) return null;
  return { id: s.id, n: s.n, k: 'dash', ph: s.ph, left: s.left, win: s.ph === 'over' && ids.has(s.win) ? s.win : null, g: s.g.slice(0, 2), f: s.f.slice(0, 3), w: s.w, b: s.b, p };
}

// ---------- in words ----------   (with friends the place's name is not among them: the light over it says it, and a phone has room for two lines)
export const dashTime = (c) => (c >= 6000 ? `${Math.floor(c / 6000)}:${((c % 6000) / 100).toFixed(1).padStart(4, '0')}` : `${(c / 100).toFixed(1)} s`);
const lost = (r) => r[1] >= D.LOST / 10, there = (r) => r[1] > 0 && !lost(r);
// the table: [[id, 1/100 s or 0, m still to go or null]]: who is there first, then who is nearest, then who is out. left(id) -> m or null
export function dashRows(s, left = () => null) {
  const k = (r) => (there(r) ? 0 : lost(r) ? 2 : 1); return s.p.map((r) => [r[0], r[1], there(r) || lost(r) ? null : left(r[0])]).sort((a, b) => k(a) - k(b) || (k(a) === 0 ? a[1] - b[1] : k(a) === 1 ? (a[2] ?? 1e9) - (b[2] ?? 1e9) : 0));
}
export function dashWords(s, me, name) {
  const mine = s.p.find((r) => r[0] === me), T = dashRows(s).filter(there), alone = s.p.length === 1;
  if (s.ph === 'lobby') return !mine ? `${name(s.p[0][0])} calls a race to a spot` : alone ? `Race to ${s.w}` : `${s.p.length} riders are in the race`;
  if (s.ph === 'over') {
    if (alone && mine && !(s.win === me && mine[1] > s.b * 10)) return !there(mine) ? 'Not there this time' : s.win === me ? `${dashTime(mine[1])}: ${((s.b * 10 - mine[1]) / 100).toFixed(1)} s to spare` : `${dashTime(mine[1])}. The time to beat was ${dashTime(s.b * 10)}`;
    return !s.win ? 'Nobody got there' : s.win === me ? `You were there first${T.length > 1 ? ` by ${((T[1][1] - T[0][1]) / 100).toFixed(1)} s` : ''}!` : `${name(s.win)} was there first`;
  }
  if (!mine) return `${s.p.length === 1 ? '1 rider races' : `${s.p.length} riders race`} to a spot`; const any = 'Any line: first there wins'; if (s.ph === 'set') return alone ? `To ${s.w}: any line` : any;
  if (lost(mine)) return 'You are out: only riding counts'; if (there(mine)) return `You are there: ${dashTime(mine[1])}`;
  return T.length ? `${name(T[0][0])} is there. Keep going!` : alone ? `To ${s.w} in ${dashTime(s.b * 10)}` : any;
}
// what changed for you: 'call' (somebody else calls one), 'set' (to the start), 'go', 'other' (somebody is there before you), 'there', 'win', 'end', or null
export function dashNews(was, s, me) {
  const same = was && was.id === s.id, of = (q) => q.p.find((r) => r[0] === me), mine = of(s); if (!mine) return !same && s.ph === 'lobby' ? 'call' : null;
  if (!same || was.ph !== s.ph) return s.ph === 'over' ? (!same ? null : s.win === me ? 'win' : 'end') : s.ph === 'set' ? 'set' : s.ph === 'run' ? 'go' : !same && s.p[0][0] !== me ? 'call' : null;
  const old = of(was); if (s.ph !== 'run' || !old) return null; if (!old[1] && there(mine)) return 'there'; return !mine[1] && s.p.some(there) && !was.p.some(there) ? 'other' : null;
}
