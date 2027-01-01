// The coach: after a timed run, the two or three places where the time went, and why (you braked earlier, came in too fast, rode the longer
// line), against the line you raced: a friend's, your own best's, or that of somebody who rides it in just the time for gold. One tap takes you
// back to just before such a place, rolling as fast as they were, with their ghost beside you and their line on the ground, and the clock reads
// that place alone. That is how racers practise: not the whole trail again, only the corner. Pure (tests/coach.accuracy.test.js); src/main.js shows it.
import { pointAt } from './trails.js';

export const COACH = {
  GRID: 2,                 // m of trail between two readings
  FROM: 10, END: 15,       // m: the start from a standstill is no place to learn from, and the finish is taken END before the trail's end
  LEAST: 0.25, MOST: 3,    // s a place has to cost to be told of, and how many are
  LONG: [14, 90],          // m: how short and how long a place may be
  APART: 12,               // m between two of them
  EDGE: 0.04,              // the ends of a place that hold less than this share of its loss are cut off it
  EVEN: 0.4,               // s either side over which a speed is read: the lines are written down to 10 cm
  WIDE: 20, BACK: 6,       // m to the side at which a line has left the trail; how far ahead it is looked for besides what was ridden
  STOP: 1.2,               // m/s: standing about
  BRAKES: [1.5, 5],        // m/s one has to lose for it to be braking, m earlier that are worth a word
  SLOW: 0.8, LONGER: 1.5, ASTRAY: 15,  // m/s slower; m more to ride, that are worth a word, and that are no line any more
  BEFORE: 60,              // m back at most to where the speed was lost that was missing on the way in
  LEAD: 2.6, OUT: 8,       // s before the place a try begins, m after it its clock stops
  LOST: 3, SLACK: 3.5,     // s off the trail, and how many times their time, until a try is given up
  OFFER: 16,               // s the button for the next try stands
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// A trail as points one metre apart: [{ x, z, dx, dz }], for finding where on it somebody is
export const metres = (route) => Array.from({ length: Math.floor(route.len) + 1 }, (_, s) => pointAt(route.pts, s));
// where on it (x, z) is, looked for from s on, reach m ahead and a little back: { s, d: m to the side }
export function whereOn(M, x, z, s, reach) {
  let best = Infinity, at = s; const a = Math.max(0, Math.floor(s) - 2), b = Math.min(M.length - 1, Math.ceil(s + reach)), off = (i) => Math.hypot(M[i].x - x, M[i].z - z);
  for (let i = a; i <= b; i++) { const d = off(i); if (d < best) { best = d; at = i; } }
  const p = M[at], on = (x - p.x) * p.dx + (z - p.z) * p.dz; return { s: clamp(at + clamp(on, -0.5, 0.5), 0, M.length - 1), d: best };
}

// A recorded line (src/runs.js ghosts: [x, y, z, yaw] * n, one every `every` s) read along the trail: t[i]: when it came by i * GRID m, v[i]: how fast
// it was, w[i]: m it had ridden by then. null if it leaves the trail or doesn't get to its end
export function readLine(M, g, every = 0.1, first = every) {
  const n = g ? Math.floor(g.length / 4) : 0, G = COACH.GRID, end = M.length - 1 - COACH.END, N = Math.floor(end / G); if (n < 10 || N < 10) return null;
  const S = new Float32Array(n), W = new Float32Array(n); let s = 0, lost = 0;
  for (let i = 0; i < n; i++) {
    const x = g[i * 4], z = g[i * 4 + 2], step = i ? Math.hypot(x - g[i * 4 - 4], z - g[i * 4 - 2]) : 0; let q = whereOn(M, x, z, s, step * 1.5 + COACH.BACK + lost * 2); if (q.d > COACH.WIDE) { if ((lost += every) > 8) return null; } else { lost = 0; s = Math.max(s, q.s); }
    S[i] = s; W[i] = (i ? W[i - 1] : 0) + step;
  }
  // (the last of the line is written up to a tenth before the finish: it is taken on to there as fast as it was)
  if (S[n - 1] < end - 6) return null; const h = Math.max(1, Math.round(COACH.EVEN / every)), t = new Float32Array(N + 1), v = new Float32Array(N + 1), w = new Float32Array(N + 1); let k = 0;
  const speed = (i) => { const a = Math.max(0, i - h), b = Math.min(n - 1, i + h); return (W[b] - W[a]) / ((b - a) * every); };
  for (let i = 0; i <= N; i++) {
    const m = i * G; while (k < n - 1 && S[k + 1] < m) k++; const j = Math.min(n - 1, k + 1), f = S[j] > S[k] ? clamp((m - S[k]) / (S[j] - S[k]), 0, 1) : 0, past = Math.max(0, m - S[n - 1]), vv = Math.max(0.1, speed(k) + (speed(j) - speed(k)) * f);
    t[i] = m <= S[0] ? first * m / Math.max(S[0], 1e-3) : first + (k + f) * every + past / vv; v[i] = vv; w[i] = W[k] + (W[j] - W[k]) * f + past;
  }
  return { t, v, w };
}
// The same of somebody who is only a plan (src/field.js Plan): on the middle of the trail. by(s): when they come by
export function readPlan(len, by) {
  const G = COACH.GRID, N = Math.floor((Math.floor(len) - COACH.END) / G), t = new Float32Array(N + 1), v = new Float32Array(N + 1), w = new Float32Array(N + 1); if (N < 10) return null;
  for (let i = 0; i <= N; i++) { const q = by(i * G); t[i] = q == null ? t[i - 1] + G / 5 : q; w[i] = i * G; }
  for (let i = 0; i <= N; i++) { const a = Math.max(0, i - 2), b = Math.min(N, i + 2); v[i] = (b - a) * G / Math.max(1e-3, t[b] - t[a]); } return { t, v, w };
}

// Where a rider got onto the brakes for the slowest point within [a, b]: back from there to where the speed had last stopped falling. -> { at, lost: m/s } or null
function brakes(v, a, b) {
  let low = a; for (let i = a; i <= b; i++) if (v[i] < v[low]) low = i; let top = low, i = low; const from = Math.max(0, low - Math.round(70 / COACH.GRID));
  while (i > from) { i--; if (v[i] > v[top]) top = i; else if (v[i] < v[top] - 0.4) break; }
  // (on the level before it one rolls a little faster here and slower there: the brakes came on where the last tenth of it went)
  const lost = v[top] - v[low]; while (top < low && v[top + 1] > v[low] + lost * 0.93) top++; return lost >= COACH.BRAKES[0] ? { at: top, low, lost } : null;
}
// why: { k, d } (d: m, m/s or nothing)
export function reason(mine, other, a, b) {
  const C = COACH, O = other, least = (L, p = a, q = b) => { let m = Infinity; for (let i = p; i <= q; i++) m = Math.min(m, L.v[i]); return m; }, lm = least(mine), lo = least(O), vin = mine.v[a] - O.v[a], out = mine.v[b] - O.v[b], more = (mine.w[b] - mine.w[a]) - (O.w[b] - O.w[a]);
  // (a stop between two readings shows in the time between them)
  const slowest = (L) => { let m = 0; for (let i = Math.max(1, a); i <= b; i++) m = Math.max(m, L.t[i] - L.t[i - 1]); return C.GRID / Math.max(m, 1e-3); };
  if (slowest(mine) < C.STOP && slowest(O) > C.STOP * 1.6) return { k: 'stop', d: 0 };
  const bm = brakes(mine.v, a, b), bo = brakes(O.v, a, b); if (bm && bo && Math.abs(bm.low - bo.low) * C.GRID < 30 && (bo.at - bm.at) * C.GRID >= C.BRAKES[1] && vin > -2.5) return { k: 'early', d: (bo.at - bm.at) * C.GRID };
  if (bm && !bo && bm.lost > 2 && lm < lo - C.SLOW) return { k: 'braked', d: 0 };
  if (vin > C.SLOW && lm < lo - C.SLOW / 2) return { k: 'hot', d: vin };
  if (vin < -C.SLOW) return { k: 'in', d: -vin };
  if (!O.plan && more > C.LONGER && more / ((b - a) * C.GRID) > 0.03) return { k: more > C.ASTRAY ? 'astray' : 'wide', d: more };
  if (lm < lo - C.SLOW) return { k: 'mid', d: lo - lm };
  return out < -C.SLOW / 2 ? { k: 'out', d: -out } : { k: 'bit', d: 0 };
}

// what kind of place it is, by how the trail turns in it. things: what is built on it, [{ s, kind }]
export function placeName(M, from, to, things = []) {
  let l = 0, r = 0; const a = Math.round(from), b = Math.min(M.length - 1, Math.round(to)); for (let s = a; s < b; s++) { const d = turn(Math.atan2(M[s + 1].dx, M[s + 1].dz) - Math.atan2(M[s].dx, M[s].dz)); if (d > 0) l += d; else r -= d; }
  const on = (k) => things.some((t) => t.kind === k && t.s >= a - 2 && t.s <= b + 2), big = Math.max(l, r), small = Math.min(l, r), side = l > r ? 'left' : 'right';
  if (big > 2.3 && small < big * 0.45) return `Hairpin to the ${side}`; if (big > 0.6 && small > big * 0.55) return 'Bends one after the other'; if (big > 0.6) return `${side === 'left' ? 'Left' : 'Right'}-hand ${on('berm') ? 'berm' : 'bend'}`;
  return on('table') ? 'The jump' : on('drop') ? 'The drop' : on('roller') ? 'The rollers' : 'The straight';
}

// The places that cost the most: [{ a, b: m along, loss: s, why, name }], the dearest first
// falls: where the rider fell, m along
export function places(mine, other, M, things = [], falls = []) {
  const C = COACH, G = C.GRID, n = Math.min(mine.t.length, other.t.length), L = new Float32Array(n), used = new Uint8Array(n), out = [], built = (a, b) => (typeof things === 'function' ? things(a, b) : things), lo = Math.round(C.LONG[0] / G), hi = Math.round(C.LONG[1] / G);
  for (let i = 0; i < n; i++) { L[i] = mine.t[i] - other.t[i]; if (i * G < C.FROM) used[i] = 1; }
  while (out.length < C.MOST) {
    let best = 0, A = 0, B = 0; for (let b = lo; b < n; b++) { if (used[b]) continue; for (let a = b - 1; a >= Math.max(0, b - hi) && !used[a]; a--) { const d = L[b] - L[a]; if (d > best + 1e-4) { best = d; A = a; B = b; } } }
    if (best < C.LEAST) break; const e = best * C.EDGE; let a = A, b = B;
    while (b - a > lo && L[a + 1] - L[A] < e) a++; while (b - a > lo && L[B] - L[b - 1] < e) b--;
    while (b - a < lo && a > 0 && !used[a - 1]) a--;   // (a crash happens on the spot: some trail to either side belongs to it)
    for (let i = Math.max(0, A - Math.round(C.APART / G)); i <= Math.min(n - 1, B + Math.round(C.APART / G)); i++) used[i] = 1;
    // (slower on the way in: what matters is where that began, if it was not long before)
    let from = a; while (a - from < C.BEFORE / G && from * G > C.FROM && mine.v[from] < other.v[from] - 0.5) from--; const why = falls.some((s) => s >= a * G - 6 && s <= b * G + 2) ? { k: 'fell', d: 0 } : reason(mine, other, from, b);
    out.push({ a: a * G, b: b * G, from: from * G, loss: L[B] - L[A], why, name: placeName(M, a * G, b * G, built(a * G, b * G)) });
  }
  return out;
}

// in words. who: 'Mia', 'your best', 'gold'; fmt: { far(m), speed(m/s) }
export function whyWords({ k, d }, who, fmt) {
  const own = who === 'your best', they = own ? 'on your best run' : who === 'gold' ? 'than a gold run' : `than ${who}`, than = own ? 'than on your best' : they, it = own ? 'your best run' : who === 'gold' ? 'a gold run' : who;
  return k === 'fell' ? 'You fell here' : k === 'astray' ? 'You left the trail here' : k === 'stop' ? 'You came to a stop here' : k === 'early' ? `You braked ${fmt.far(d)} earlier ${than}` : k === 'braked' ? `You braked, ${own ? 'on your best run you did not' : `${it} did not`}` : k === 'hot' ? 'You came in too fast and lost it on the way out'
    : k === 'in' ? `You came in ${fmt.speed(d)} slower ${than}` : k === 'wide' ? `Your line was ${fmt.far(d)} longer` : k === 'mid' ? `You were ${fmt.speed(d)} slower through it ${than}` : k === 'out' ? `You came out ${fmt.speed(d)} slower ${than}` : `A little slower all the way ${than}`;
}
export function coachHtml(list, who, fmt, esc = (s) => s) {
  if (!list.length) return ''; const all = list.reduce((a, p) => a + p.loss, 0);
  return `<div class="coach"><small>${list.length > 1 ? `${all.toFixed(1)} s to find in ${list.length} places` : `${all.toFixed(1)} s to find in one place`}</small>${list.map((p, i) => `<button data-coach="${i}"><b>${p.loss.toFixed(1)} s</b><span>${p.name}, ${fmt.far(p.a)} in<small>${esc(whyWords(p.why, who, fmt))}</small></span><em>Practise</em></button>`).join('')}</div>`;
}

// One place, ridden again and again. line: theirs, { ghost, every } or null (a plan has none); other: as read above
export class Drill {
  constructor(part, M, other, line, who) {
    const G = COACH.GRID, T = other.t, last = T.length - 1; let i = Math.round(part.from / G); const t0 = T[i]; while (i > 0 && t0 - T[i] < COACH.LEAD) i--; if (i * G < COACH.FROM) i = Math.min(Math.round(part.from / G), Math.ceil(COACH.FROM / G));
    this.part = part; this.M = M; this.line = line; this.who = who; this.s0 = i * G; this.s1 = Math.min(last, Math.round((part.b + COACH.OUT) / G)) * G; this.v = clamp(other.v[i], 2.5, 20);
    this.T0 = T[i]; this.goal = T[this.s1 / G] - T[i]; this.n = 0; this.best = 0; this.won = false; this.ready();
  }
  ready() { this.s = this.s0; this.t = -1; this.lost = 0; this.out = null; this.till = 0; }
  // where a try begins: on their line, if there is one
  get from() {
    const p = this.M[this.s0], g = this.line && this.line.ghost; let x = p.x, z = p.z, yaw = Math.atan2(-p.dx, -p.dz);
    if (g) { const e = this.line.every, k = clamp(Math.round((this.T0 - (this.line.first ?? e)) / e), 0, g.length / 4 - 3), a = k * 4, b = a + 8, dx = g[b] - g[a], dz = g[b + 2] - g[a + 2]; if (Math.hypot(g[a] - p.x, g[a + 2] - p.z) < 6) { x = g[a]; z = g[a + 2]; if (Math.hypot(dx, dz) > 0.5) yaw = Math.atan2(-dx, -dz); } }
    return { x, z, yaw, v: this.v };
  }
  // what the ghost's clock reads now, or null
  get theirs() { return this.on ? this.T0 + Math.max(0, this.t) : null; }
  get on() { return !this.out; }
  // each step of a try, the bike at (x, z). -> what came of it, once: { k: 'done', t, d: s behind (less than 0: ahead), n, best }, { k: 'lost' }, or null
  step(dt, x, z, fell = false) {
    if (this.out) { this.till -= dt; return null; } const q = whereOn(this.M, x, z, this.s, 8), was = this.s; if (q.d < COACH.WIDE) { this.s = Math.max(this.s, q.s); this.lost = 0; } else this.lost += dt;
    if (this.t < 0) this.t = 0; else this.t += dt;
    if (this.s >= this.s1) { const t = this.t - (this.s > was ? dt * (this.s - this.s1) / (this.s - was) : 0), d = t - this.goal, best = this.n > 0 && !!this.best && t < this.best; this.n++; this.best = this.best ? Math.min(this.best, t) : t; this.won ||= d <= 0; return this.end({ k: 'done', t, d, n: this.n, best }); }
    return fell || this.lost > COACH.LOST || this.t > this.goal * COACH.SLACK + 5 ? (this.n++, this.end({ k: 'lost', n: this.n, fell })) : null;
  }
  end(o) { this.out = o; this.till = COACH.OFFER; return o; }
  get offer() { return !!this.out && this.till > 0; }
}
export const drillWords = (o, who) => o.k === 'lost' ? `Try ${o.n}` : `${Math.abs(o.d).toFixed(2)} s ${o.d <= 0 ? 'quicker than' : 'behind'} ${who === 'gold' ? 'gold' : who}`;
