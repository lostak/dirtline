// A relay: one trail in legs, one baton. Who carries it rides to the flags, where the next of their team waits, and it changes hands when the two
// are right beside each other. The clock never stops, so the art is the same as on a running track: the one who waits rolls off early enough to be
// as fast as the one who comes, and not so early that they never meet. Two or three riders are one team against the trail's medals, four to eight are
// two teams against each other. Who has handed over is set down at their next leg. Kept in step like a game of B-I-K-E (src/bikegame.js): whoever
// called it keeps the score, from where everybody is (as in Foxtail, src/foxtail.js). Pure: no DOM, no network, no three.js.
export const RELAY = {
  MAX: 8, TWO: 4, LOBBY: 15000, SET: 9000, SHOW: 20000,   // riders; from so many on two teams; ms: to join, to get to the places, the result stands
  LEG: 40, LEGS: [2, 8], SHORT: 90, LEN: 200,             // s a leg takes about; legs; m a leg has at least; m a trail needs
  LIMIT: [1.9, 30000], AFTER: [25000, 0.5],               // times bronze, and ms more, until it is over; once one team is there the other has this long, or this much of their time
  REACH: 4.5, UP: 3, LEAD: 12, PAST: 80,                    // m: this near and it changes hands; of height that don't count; before the flags it may; that far past them nobody took it: you go on with it
  WIDE: 16, AHEAD: 45, BACK: 30, FIN: 4,                  // m: beside the trail that still counts; along it that one can have come since the last look; back; the line before the trail's end
  OFF: 2500, LOST: 6000000,                               // ms off the trail before one is told; did not get there
  PULL: 2.2, NOTICE: 0.4, SURE: 3, EASE: 14, ROLL: [6, 40],         // m/s^2 a rider gets going with; s until they do; m later than would be perfect, as who rolls too early is never caught; m past the flags at which you are told to ease off if they have not reached you; m before the flags to roll at, at least and at most
  NAME: 34, HOPS: 2500,                                   // letters; ms after you gave it away until you are set down at your next leg
};
const R = RELAY, M = 111320, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), cs = (ms) => Math.max(1, Math.round(ms / 10)), d7 = (v) => Math.round(v * 1e7);

// ---------- the trail ----------
// pts: [[lat, lon]]: the line in metres round its own start
export class Line {
  constructor(pts) { this.o = pts[0]; this.kx = M * Math.cos(this.o[0] * Math.PI / 180); this.p = pts.map((q) => this.to(q[0], q[1])); this.c = [0]; for (let i = 1; i < this.p.length; i++) this.c.push(this.c[i - 1] + Math.hypot(this.p[i][0] - this.p[i - 1][0], this.p[i][1] - this.p[i - 1][1])); this.len = this.c[this.c.length - 1]; }
  to(lat, lon) { return [(lon - this.o[1]) * this.kx, (lat - this.o[0]) * M]; }
  // how far along somebody is who was `from` m along a moment ago, or null: nowhere near that stretch (so a short cut from one bend to the next, or being set down further on, is not riding it)
  along(lat, lon, from) {
    const [x, z] = this.to(lat, lon), a = from - R.BACK, b = from + R.AHEAD; let best = R.WIDE, at = null;
    for (let i = 1; i < this.p.length; i++) {
      if (this.c[i] < a) continue; if (this.c[i - 1] > b) break; const [px, pz] = this.p[i - 1], dx = this.p[i][0] - px, dz = this.p[i][1] - pz, l2 = dx * dx + dz * dz; if (!l2) continue;
      const t = clamp(((x - px) * dx + (z - pz) * dz) / l2, 0, 1), d = Math.hypot(x - px - dx * t, z - pz - dz * t), s = this.c[i - 1] + t * (this.c[i] - this.c[i - 1]); if (d < best && s >= a && s <= b) { best = d; at = s; }
    }
    return at;
  }
  // [lat, lon, yaw (the game's: the way a bike looks that rides down it)] at s m
  at(s) {
    let i = 1; while (i < this.p.length - 1 && this.c[i] < s) i++; const [a, b] = [this.p[i - 1], this.p[i]], L = this.c[i] - this.c[i - 1], t = L ? clamp((s - this.c[i - 1]) / L, 0, 1) : 0, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
    return [this.o[0] + z / M, this.o[1] + x / this.kx, Math.atan2(-(b[0] - a[0]), b[1] - a[1])];
  }
}
// how many legs: ref s the trail takes, n riders in the bigger team, len m. Everybody rides, and no leg is over before it began
export const legsFor = (ref, n, len) => Math.max(2, Math.min(Math.floor(len / R.SHORT), clamp(Math.max(Math.round(ref / R.LEG), n), ...R.LEGS)));
// where the legs begin, m: 0, then equal parts, each moved to the best place near by. cost(s): how bad it is to stand and get going there, 0 and up
export function cutLegs(len, n, cost = () => 0) {
  const out = [0], part = len / n, reach = Math.min(70, part * 0.28);
  for (let i = 1; i < n; i++) { let best = part * i, w = cost(best); for (let d = 5; d <= reach; d += 5) for (const s of [part * i - d, part * i + d]) { const c = cost(s) + d * 0.006; if (c < w - 1e-9) { w = c; best = s; } } out.push(best); }
  return [...out, len - R.FIN];
}
// m before the flags at which the one who waits should get going, for somebody who comes at v m/s: then both are about as fast when they meet
export const rollAt = (v) => clamp(v * v / (2 * R.PULL) + v * R.NOTICE - R.SURE, ...R.ROLL);

// ---------- the game ----------
export const RELAY_PHASES = ['lobby', 'set', 'run', 'over'];
// who is in which team, by who came first: one up front for each, then turn about
export function teamsOf(ids) { if (ids.length < R.TWO) return [[...ids]]; const T = [[], []]; ids.forEach((id, i) => T[[0, 1, 1, 0][i % 4]].push(id)); return T; }
export class Relay {
  // c: { line: [[lat, lon]], name, medals: [gold, silver, bronze] s, ref: s, cost(s) }
  constructor(id, host, now, c) { this.id = id; this.host = host; this.n = 0; this.kind = 'relay'; this.c = c; this.line = new Line(c.line); this.p = new Map([[host, 0]]); this.T = []; this.h = []; this.win = null; this.phase('lobby', now, R.LOBBY); }
  phase(ph, now, ms) { this.ph = ph; this.ends = now + ms; this.n++; }
  join(id, now) { if (this.ph !== 'lobby' || this.p.has(id) || this.p.size >= R.MAX) return false; this.p.set(id, 0); this.n++; return true; }
  quit(id, now) {
    if (this.ph === 'over' || !this.p.has(id)) return false; this.p.delete(id); this.n++; if (this.ph === 'lobby') return true;
    for (const t of this.T) if (t.o.includes(id)) {
      const next = t.o[(t.j + 1) % t.o.length], had = t.c === id; t.o = t.o.filter((q) => q !== id); if (!t.o.length) { if (!t.t) t.t = R.LOST / 10; continue; }
      if (had) this.leg(t, t.j, t.o.includes(next) ? next : t.o[0], now, true); else this.turn(t);
    }
    if (this.p.size < 2) this.over(now); else this.full(now); return true;
  }
  // (who rides leg j + 1 comes after who rides leg j, whoever has left)
  turn(t) { const k = t.o.indexOf(t.c); if (k >= 0) { const n = t.o.length, s = ((k - t.j) % n + n) % n; t.o = t.o.map((_, i) => t.o[(i + s) % n]); } }
  leg(t, j, id, now, same = false) { if (!same) { t.l.push(cs(now - t.at)); t.at = now; } t.j = j; t.c = id; this.turn(t); this.n++; }
  land() { return false; }
  // where everyone is now. at: Map id -> { x, y, z (m), lat, lon, down, here }: see src/crew.js whereabouts. True when there is something to tell
  see(now, at) {
    const dt = this.was === undefined ? 0 : now - this.was, from = this.was; this.was = now; if (this.ph !== 'run') return false; const before = this.n;
    for (const t of this.T) {
      if (t.t) continue; const r = at.get(t.c), g0 = t.g; if (!r || !r.here) continue; const s = this.line.along(r.lat, r.lon, t.g);
      if (s == null) { t.lost = (t.lost || 0) + dt; if (t.lost > R.OFF && !t.x) { t.x = 1; this.n++; } continue; } t.lost = 0; if (t.x) { t.x = 0; this.n++; }
      if (s > t.g) t.g = s; if (dt > 0) t.v += ((t.g - g0) / dt * 1000 - t.v) * Math.min(1, dt / 500);
      const L = this.h.length - 1, end = this.h[L], flags = this.h[t.j + 1];
      if (t.j === L - 1) { if (t.g >= end) { const when = from + (now - from) * clamp((end - g0) / Math.max(0.01, t.g - g0), 0, 1); t.l.push(cs(when - t.at)); this.there(t, when, now); } continue; }
      const next = t.o[(t.j + 1) % t.o.length]; if (next === t.c) { if (t.g >= flags) this.leg(t, t.j + 1, next, now); continue; }
      const q = at.get(next), near = q && q.here && !q.down && !r.down && Math.hypot(q.x - r.x, Math.max(0, Math.abs(q.y - r.y) - R.UP), q.z - r.z) <= R.REACH;
      if (t.g >= flags - R.LEAD && near) { t.w.push(Math.round(Math.max(0, t.v) * 10)); this.leg(t, t.j + 1, next, now); } else if (t.g >= flags + R.PAST) { const c = t.c; this.leg(t, t.j + 1, c, now); t.miss++; }
    }
    return this.n !== before;
  }
  there(t, when, now) { t.t = cs(when - this.began); this.n++; if (!this.T.some((q) => q !== t && q.t && q.t < R.LOST / 10)) this.ends = Math.min(this.ends, now + Math.max(R.AFTER[0], t.t * 10 * R.AFTER[1])); this.full(now); }
  full(now) { if (this.ph === 'run' && this.T.every((t) => t.t)) this.over(now); }
  over(now) { for (const t of this.T) if (!t.t) t.t = R.LOST / 10; const L = this.T.map((t, i) => [t.t, i]).filter((r) => r[0] < R.LOST / 10).sort((a, b) => a[0] - b[0]); this.win = this.T.length > 1 && L.length && !(L[1] && L[1][0] === L[0][0]) ? L[0][1] : null; this.phase('over', now, R.SHOW); }
  tick(now) {
    if (this.ph === 'over' || now < this.ends) return false;
    if (this.ph === 'lobby') {
      if (this.p.size < 2) { this.over(now); return true; } const teams = teamsOf([...this.p.keys()]), n = legsFor(this.c.ref, Math.max(...teams.map((t) => t.length)), this.line.len); this.h = cutLegs(this.line.len, n, this.c.cost);
      this.T = teams.map((o, i) => { for (const id of o) this.p.set(id, i); return { o, c: o[0], j: 0, g: 0, v: 0, t: 0, l: [], w: [], x: 0, miss: 0, at: 0 }; }); this.phase('set', now, R.SET);
    } else if (this.ph === 'set') { this.began = this.ends; for (const t of this.T) t.at = this.began; this.phase('run', this.began, this.limit); } else this.over(now); return true;
  }
  get limit() { return Math.round(this.c.medals[2] * 1000 * R.LIMIT[0]) + R.LIMIT[1]; }
  tell(now) {
    return { id: this.id, n: this.n, k: 'relay', ph: this.ph, left: Math.max(0, Math.round(this.ends - now)), gone: this.ph === 'run' ? Math.max(0, Math.round(now - this.began)) : 0, win: this.win, w: this.c.name, b: this.c.medals.map((s) => Math.round(s * 100)),
      h: this.h.map((s) => { const [a, o, y] = this.line.at(s); return [d7(a), d7(o), Math.round(y * 1e4)]; }), T: this.T.map((t) => ({ o: [...t.o], c: t.c, j: t.j, g: Math.round(t.g), t: t.t, l: [...t.l], w: [...t.w], x: t.x })), p: [...this.p] };
  }
}
// what came in, or null when it is not how a game can stand
export function cleanRelay(s) {
  const str = (v, n = 64) => typeof v === 'string' && v.length > 0 && v.length <= n, int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b, list = (v, n, ok) => Array.isArray(v) && v.length <= n && v.every(ok), T = R.LOST / 10;
  if (!s || typeof s !== 'object' || s.k !== 'relay' || !str(s.id) || !int(s.n, 0, 1e6) || !RELAY_PHASES.includes(s.ph) || !int(s.left, 0, R.LOST * 2) || !int(s.gone, 0, R.LOST * 2) || !str(s.w, R.NAME) || !list(s.b, 3, (v) => int(v, 1, T * 2)) || s.b.length !== 3) return null;
  if (!list(s.p, R.MAX, (r) => Array.isArray(r) && str(r[0]) && int(r[1], 0, 1)) || !s.p.length) return null; const ids = new Set(s.p.map((r) => r[0])); if (ids.size !== s.p.length) return null;
  if (!list(s.h, R.LEGS[1] + 1, (q) => Array.isArray(q) && int(q[0], -9e8, 9e8) && int(q[1], -18e8, 18e8) && int(q[2], -32000, 32000))) return null; const L = s.h.length - 1, on = s.ph === 'set' || s.ph === 'run';
  if (!list(s.T, 2, (t) => t && typeof t === 'object' && list(t.o, R.MAX, (q) => str(q)) && new Set(t.o).size === t.o.length && str(t.c) && int(t.j, 0, L - 1) && int(t.g, 0, 1e5) && int(t.t, 0, T) && list(t.l, L, (v) => int(v, 1, T * 2)) && list(t.w, L, (v) => int(v, 0, 600)) && int(t.x, 0, 1))) return null;
  if (on && (!s.T.length || L < 1)) return null;
  return { id: s.id, n: s.n, k: 'relay', ph: s.ph, left: s.left, gone: s.gone, win: s.ph === 'over' && s.T.length > 1 && int(s.win, 0, 1) ? s.win : null, w: s.w, b: [...s.b], h: s.h.map((q) => q.slice(0, 3)), T: s.T.map((t) => ({ o: [...t.o], c: t.c, j: t.j, g: t.g, t: t.t, l: [...t.l], w: [...t.w], x: t.x })), p: s.p.map((r) => [r[0], r[1]]) };
}

// ---------- for one rider ----------
export const relayTeam = (s, id) => { const i = s.T.findIndex((t) => t.o.includes(id)); return i < 0 ? null : s.T[i]; };
// the next leg this rider has to ride after the one that is on, or null
export function legAfter(s, id) { const t = relayTeam(s, id); if (!t) return null; for (let j = t.j + 1; j < s.h.length - 1; j++) if (t.o[j % t.o.length] === id) return j; return null; }
export const relayTime = (c) => `${Math.floor(c / 6000)}:${((c % 6000) / 100).toFixed(1).padStart(4, '0')}`;
const lost = (t) => t.t >= R.LOST / 10, there = (t) => t.t > 0 && !lost(t);
// 3 gold .. 0
export const relayMedal = (s, t) => (there(t) ? [2, 1, 0].reduce((m, i) => (t.t <= s.b[i] ? 3 - i : m), 0) : 0);
// the teams, the best first: [{ i, t }]
export const relayRows = (s) => s.T.map((t, i) => ({ i, t })).sort((a, b) => { const k = (r) => (there(r.t) ? 0 : lost(r.t) ? 2 : 1); return k(a) - k(b) || (k(a) === 0 ? a.t.t - b.t.t : b.t.g - a.t.g); });
// The fastest leg and the fastest handover of a team: { leg: 1/100 s, by: which leg, hand: m/s }
export function relayBest(t) { const k = t.l.indexOf(Math.min(...t.l)); return { leg: t.l[k] || 0, by: k, hand: t.w.length ? Math.max(...t.w) / 10 : 0 }; }
// near: m the baton still has to the next flags (to you, if you wait there), how fast it goes, m/s, and how far past the flags you are: { d, v, past } or null; fmt: m -> words
export function relayWords(s, me, name, near = null, fmt = (d) => `${Math.round(d)} m`) {
  const mine = s.p.some((r) => r[0] === me), t = relayTeam(s, me);
  if (s.ph === 'lobby') return !mine ? `${name(s.p[0][0])} calls a relay` : s.p.length === 1 ? 'Relay: waiting for riders' : `${s.p.length} riders are in the relay`;
  if (s.ph === 'over') {
    if (!s.T.length) return 'Relay: nobody to ride with'; const [a, b] = relayRows(s), m = a.t;
    if (s.T.length === 1) { const g = relayMedal(s, m); return !there(m) ? 'The baton did not get there' : `${g ? `${['', 'Bronze', 'Silver', 'Gold'][g]} for ${t ? 'you' : 'them'} all` : 'The baton is home'}: ${relayTime(m.t)}`; }
    if (s.win === null) return there(m) ? 'The relay is a draw' : 'Neither baton got there'; const by = there(b.t) ? ` by ${((b.t.t - m.t) / 100).toFixed(1)} s` : ''; return t ? (s.T[s.win] === t ? `Your team wins${by}!` : `The other team wins${by}`) : `${m.o.map(name).join(' and ')} win${by}`;
  }
  if (!t) return `${s.p.length} riders ride a relay`; const L = s.h.length - 1, next = t.o[(t.j + 1) % t.o.length], has = t.c === me, mineNext = legAfter(s, me);
  if (s.ph === 'set') return has ? `You start. ${L > 1 ? `${name(next)} waits at the flags` : ''}` : `You ride leg ${mineNext + 1}: wait at the flags`;
  if (there(t)) return s.T.length > 1 ? `Your baton is home: ${relayTime(t.t)}` : 'Home!'; if (lost(t)) return 'The baton is lost';
  if (has) return t.x ? 'Back to the trail!' : t.j === L - 1 ? 'The last leg is yours: to the finish!' : next === me ? 'This leg is yours too' : near && near.d <= R.LEAD + 6 ? `Up close to ${name(next)}!` : `Bring it to ${name(next)} at the flags`;
  if (mineNext === null) return `${name(t.c)} brings it home`; if (mineNext !== t.j + 1 || !near) return `${name(t.c)} rides leg ${t.j + 1}. You ride leg ${mineNext + 1}`;
  if (near.past > R.EASE && near.d > R.REACH) return `Ease off: ${name(t.c)} can't reach you`;
  return near.d <= rollAt(near.v) ? `Roll! ${name(t.c)} is right behind you` : `${name(t.c)} brings it: ${fmt(near.d)} to you`;
}
// what changed for you: 'call', 'set' (to your place), 'go', 'yours' (the baton is), 'gave' (you handed it on), 'moved' (it changed hands in your team), 'win', 'end', or null
export function relayNews(was, s, me) {
  const same = was && was.id === s.id, mine = s.p.some((r) => r[0] === me); if (!mine) return !same && s.ph === 'lobby' ? 'call' : null;
  if (!same || was.ph !== s.ph) { if (s.ph === 'over') return !same || !s.T.length ? null : s.T.length > 1 && s.win !== null && s.T[s.win] === relayTeam(s, me) ? 'win' : 'end'; return s.ph === 'set' ? 'set' : s.ph === 'run' ? 'go' : null; }
  if (s.ph !== 'run') return null; const a = relayTeam(was, me), b = relayTeam(s, me); if (!a || !b || a.j === b.j && a.c === b.c) return null; return b.c === me ? (a.c === me ? null : 'yours') : a.c === me ? 'gave' : 'moved';
}
