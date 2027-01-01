// The pump track: a loop of rollers and banked turns in smooth asphalt, set up on the nearest flat open ground, for riding round and round
// without a pedal stroke. What keeps you going is the bike's own pumping (src/bike.js): push down into the hollows, let it come up
// over the rollers. It is the same track everywhere, so a lap time is worth the same on every mountain. This file is its shape, where there
// is room for one and the laps, pure (tests/pumptrack.accuracy.test.js); what one sees is src/pumptrack-look.js, fetched with the first one.
import { Stands } from './stands.js';
export const PUMP = {
  HALF: 1.5,                         // m from the middle of the asphalt to its edge
  ROLL: 0.36, WAVES: 20, LEFT: 0.6,  // m: how high the rollers are, how many in a lap, how much of them is left in a turn
  BANK: 0.26, FLAT: 0.9,             // a turn: 1/m, how steeply it goes up across; m inside the line where that begins
  TURN: [1 / 16, 1 / 8.5],           // 1/m: turns sharper than the first are banked, from the second on all the way
  EDGE: 1.6,                         // m over which earth comes down beside it
  GRIP: 1.08, ROLLS: 0.007,          // the tyres on it
  PUSH: [0.88, 1.36],               // from where to where in a wave (1: the hollow, 1.5: the crest) one pushes down; painted on it
  TILT: 0.05, FREE: 0.3, FILL: 2.8,  // rise over run it may lie at; m the ground under it is raised at least, at most
  CROWN: 4.6,                        // m beside its banks without trees
  BANKS: 1.5,                        // m out for a metre down: the sides of what was filled up
  LAST: 1200, REST: 15000, N: 3, ASK: 20, PUBLIC_M: 500, MAX: 8000, NEAR: 26,   // as with the air bag (src/airbag.js)
  START: 5,                          // m before the line where one sets off
  OFF: 1,                            // s beside it that end a lap
  MEDALS: [13.2, 15, 18],            // s a lap: gold, silver, bronze
  CATCH: 2, ARM: 0.25,               // m: as close as that is caught; how much of a lap must have lain between them, either way round
};
// the loop, as the corners of a smooth closed curve (m: a to the right, e ahead): a boomerang, five turns one way and one the other
const CORNERS = [[-17, -8.5], [-6, -11], [6, -11], [17, -8.5], [21.5, 0], [17, 8.5], [8, 7.5], [0, 2], [-8, 7.5], [-17, 8.5], [-21.5, 0]];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// ---------- the line: points 0.25 m apart, each with the way it goes and how sharply it turns (+ to the right) ----------
function laid() {
  const n = CORNERS.length, raw = [], M = 80; for (let i = 0; i < n; i++) for (let k = 0; k < M; k++) {
    const t = k / M, P = [0, 1, 2, 3].map((j) => CORNERS[(i + j) % n]), B = [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
    raw.push([0, 1].map((d) => P.reduce((s, p, j) => s + p[d] * B[j], 0)));
  }
  const far = [0]; for (let i = 1; i <= raw.length; i++) far.push(far[i - 1] + Math.hypot(raw[i % raw.length][0] - raw[i - 1][0], raw[i % raw.length][1] - raw[i - 1][1]));
  const len = far[raw.length], N = Math.round(len / 0.25), step = len / N, pts = []; let j = 0;
  for (let i = 0; i < N; i++) { const s = i * step; while (far[j + 1] < s) j++; const t = (s - far[j]) / (far[j + 1] - far[j]), a = raw[j], b = raw[(j + 1) % raw.length]; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  const at = (i) => pts[(i + N) % N], dir = pts.map((_, i) => { const a = at(i - 1), b = at(i + 1), L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; });
  const turn = pts.map((_, i) => { const a = dir[(i - 2 + N) % N], b = dir[(i + 2) % N]; return (a[1] * b[0] - a[0] * b[1]) / (4 * step); });
  return { pts, dir, turn, len, N, step };
}
export const LOOP = laid();

// how much of a turn each point is (0..1), eased along the line so that a bank comes up gently, and to which side
const BEND = (() => { const { N, turn } = LOOP, [a, b] = PUMP.TURN, raw = turn.map((t) => Math.sign(t) * smooth((Math.abs(t) - a) / (b - a))), W = 8; return raw.map((_, i) => { let s = 0, w = 0; for (let k = -W; k <= W; k++) { const q = 1 + Math.cos(k / (W + 1) * Math.PI); s += raw[(i + k + N) % N] * q; w += q; } return s / w; }); })();

// which point of the line is nearest to a place, in squares of 1 m: looked up, then sought for round it
const PAD = 8, BOX = (() => { const x = LOOP.pts.map((p) => p[0]), y = LOOP.pts.map((p) => p[1]); return [Math.min(...x) - PAD, Math.min(...y) - PAD, Math.max(...x) + PAD, Math.max(...y) + PAD]; })();
const NX = Math.ceil(BOX[2] - BOX[0]), NY = Math.ceil(BOX[3] - BOX[1]);
const NEAR = (() => { const G = new Int16Array(NX * NY); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const x = BOX[0] + i + 0.5, y = BOX[1] + j + 0.5; let b = 0, bd = 1e9; LOOP.pts.forEach((p, k) => { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; b = k; } }); G[j * NX + i] = b; } return G; })();
// where (a, e) lies by the line: s: m along it, c: m to its right, i: the piece. null: too far off to matter
export function onLoop(a, e) {
  const i0 = Math.floor(a - BOX[0]), j0 = Math.floor(e - BOX[1]); if (i0 < 0 || j0 < 0 || i0 >= NX || j0 >= NY) return null;
  const { pts, dir, N, step } = LOOP; let i = NEAR[j0 * NX + i0], t = 0;
  // the foot of the perpendicular, with the line's own way turning evenly from point to point: no corner anywhere
  for (let n = 0; n < 14; n++) {
    const p = pts[i], d = dir[i], q = pts[(i + 1) % N], g = dir[(i + 1) % N], A = (a - p[0]) * d[0] + (e - p[1]) * d[1], B = (a - q[0]) * g[0] + (e - q[1]) * g[1]; if (A < 0) { i = (i - 1 + N) % N; if (t === 1) { t = 0; break; } t = -1; continue; } if (B > 0) { i = (i + 1) % N; if (t === -1) { t = 0; break; } t = 1; continue; }
    t = A - B > 1e-9 ? A / (A - B) : 0; break;
  }
  t = clamp(t, 0, 1); const p = pts[i], q = pts[(i + 1) % N], d = dir[i], g = dir[(i + 1) % N], x = a - p[0] - (q[0] - p[0]) * t, y = e - p[1] - (q[1] - p[1]) * t, dx = d[0] + (g[0] - d[0]) * t, dy = d[1] + (g[1] - d[1]) * t;
  return { s: (i + t) * step, c: x * dy - y * dx, i, t, dx, dy };
}
const mix = (A, i, t) => A[i] + (A[(i + 1) % A.length] - A[i]) * t;
export const bendAt = (o) => mix(BEND, o.i, o.t), turnAt = (o) => mix(LOOP.turn, o.i, o.t);
// m over the flat ground: at s along it and c across
export function shapeAt(o, c = o.c) {
  const P = PUMP, k = bendAt(o), a = Math.abs(k), wave = (1 - Math.cos(o.s / LOOP.len * P.WAVES * 2 * Math.PI)) / 2 * P.ROLL * (1 - (1 - P.LEFT) * a), side = clamp(c, -P.HALF, P.HALF), out = -Math.sign(k) * side + P.FLAT;
  const h = 0.06 + wave + (out > 0 ? a * P.BANK * out * out : 0), off = Math.abs(c) - P.HALF; return off <= 0 ? h : h * (1 - smooth(off / P.EDGE));
}
export const highAt = (a, e) => { const o = onLoop(a, e); return o && Math.abs(o.c) < PUMP.HALF + PUMP.EDGE ? shapeAt(o) : 0; };

// ---------- a place for one ----------
// { x, z: the middle, yaw: the way its a = 0 looks }; (s, c): m ahead and m to the right of the middle
export const wayOf = (b) => [-Math.sin(b.yaw), -Math.cos(b.yaw)];
export const whereOn = (b, x, z) => { const [dx, dz] = b.d ||= wayOf(b), p = x - b.x, q = z - b.z; return [q * dx - p * dz, p * dx + q * dz]; };   // -> a, e
export const spotOn = (b, a, e) => { const [dx, dz] = b.d ||= wayOf(b); return { x: b.x + dx * e - dz * a, z: b.z + dz * e + dx * a }; };
const RIM = PUMP.HALF + PUMP.EDGE, REACH = Math.max(...LOOP.pts.map((p) => Math.hypot(...p))) + RIM + PUMP.FILL * PUMP.BANKS + 0.5;
// the ground it takes up, as places 2 m apart
const FLOOR = (() => { const P = []; for (let a = BOX[0]; a <= BOX[2]; a += 2) for (let e = BOX[1]; e <= BOX[3]; e += 2) { const o = onLoop(a, e); if (o && o.c < RIM) P.push([a, e]); } return P; })();   // (it turns left: inside is to the left of the line)
// The flat piece it is built on: as near to the ground as it can be, never under it. ground(x, z) -> m or null. -> { y, ga, ge, fill } or null where that is not known yet
export function bedOf(b, ground) {
  let n = 0, A = 0, E = 0, Y = 0; const G = []; for (const [a, e] of FLOOR) { const p = spotOn(b, a, e), y = ground(p.x, p.z); if (y == null) return null; G.push(y); n++; A += a; E += e; Y += y; }
  A /= n; E /= n; Y /= n; let aa = 0, ee = 0, ae = 0, ay = 0, ey = 0; FLOOR.forEach(([a, e], i) => { a -= A; e -= E; const y = G[i] - Y; aa += a * a; ee += e * e; ae += a * e; ay += a * y; ey += e * y; });
  const D = aa * ee - ae * ae; let ga = (ay * ee - ey * ae) / D, ge = (ey * aa - ay * ae) / D; const g = Math.hypot(ga, ge), k = g > PUMP.TILT ? PUMP.TILT / g : 1; ga *= k; ge *= k;
  let up = -1e9, low = 1e9; FLOOR.forEach(([a, e], i) => { const d = G[i] - ga * a - ge * e; up = Math.max(up, d); low = Math.min(low, d); }); return { y: up + PUMP.FREE, ga, ge, fill: up + PUMP.FREE - low };
}
// Is there room for one here? open(x, z): nothing stands there
export function fits(x, z, yaw, ground, open) {
  const b = { x, z, yaw }; for (const [a, e] of [[0, 0], [BOX[0] + 6, BOX[1] + 6], [BOX[2] - 6, BOX[1] + 6], [BOX[0] + 6, BOX[3] - 6], [BOX[2] - 6, BOX[3] - 6]]) { const p = spotOn(b, a, e); if (!open(p.x, p.z)) return null; }
  const bed = bedOf(b, ground); if (!bed || bed.fill > PUMP.FILL) return null; for (const [a, e] of FLOOR) { const p = spotOn(b, a, e); if (!open(p.x, p.z)) return null; } return { x, z, yaw, fill: bed.fill };
}
// Looks for the nearest good place, a little at a time: a generator that returns { x, z, yaw, fill } or null. Less earth to move is worth a walk, and
// so are fewer trees to fell. wooded(x, z): 0 in the open .. 1 under trees
export function* findFlat(x, z, ground, open, reach = 700, wooded = null) {
  let best = null, bs = Infinity;
  for (let r = 24; r <= reach; r += 16) {
    const n = Math.max(6, Math.round(r / 6)); for (let i = 0; i < n; i++) {
      const w = i / n * Math.PI * 2 + r, X = x + Math.cos(w) * r, Z = z + Math.sin(w) * r, e = 12, A = [ground(X + e, Z), ground(X - e, Z), ground(X, Z + e), ground(X, Z - e)]; if (A.some((v) => v == null)) continue;
      const gx = (A[0] - A[1]) / (2 * e), gz = (A[2] - A[3]) / (2 * e); if (Math.hypot(gx, gz) > 0.16 || !open(X, Z)) continue; const along = Math.atan2(-gx, -gz);   // (its long side across the hill)
      for (const t of [0, Math.PI, Math.PI / 4, -Math.PI / 4]) { const f = fits(X, Z, wrap(along + t), ground, open); if (!f) continue; let wood = 0; if (wooded) { FLOOR.forEach(([a, e], i) => { if (i % 3) return; const p = spotOn(f, a, e); wood += wooded(p.x, p.z); }); wood /= FLOOR.length / 3; } const score = r + f.fill * 70 + wood * 400; if (score < bs) { bs = score; best = f; } }
      yield;
    }
    if (best && r > bs) break;
  }
  return best;
}

// ---------- over the wire ----------
export const packPump = ({ lat, lon, yaw, s }) => ({ lat: +lat.toFixed(6), lon: +lon.toFixed(6), yaw: +wrap(yaw).toFixed(3), s: Math.round(clamp(s, 0, PUMP.LAST)) });
export function cleanPump(m) {
  const { lat, lon, yaw, s } = m || {}; if (![lat, lon, yaw, s].every(Number.isFinite) || Math.abs(lat) > 85 || Math.abs(lon) > 180 || Math.abs(yaw) > 3.2 || !(s > 0)) return null; return { lat, lon, yaw, s: Math.min(PUMP.LAST, s) };
}
// no lap is quicker than that, nor worth telling when it took so long
export const cleanLap = (t) => (Number.isFinite(t) && t >= 8 && t <= 99 ? Math.round(t * 100) / 100 : null);
export const pumpWords = (name) => `${name} set up a pump track`;
export const medalOf = (t) => ['gold', 'silver', 'bronze'][PUMP.MEDALS.findIndex((m) => t <= m)] || null;
// best laps are kept as a speed, so that the better one is the greater one wherever two saves are put together
export const paceOf = (t) => Math.round(LOOP.len / t * 1e4) / 1e4, lapOf = (v) => (v > 0 ? LOOP.len / v : null);

// ---------- riding it ----------
// Your laps: where you are on the line, frame by frame. A lap counts from line to line, all the way round, without a turn of the pedals
export class Laps {
  constructor() { this.reset(); }
  reset() { this.s = null; this.far = 0; this.from = null; this.n = 0; this.last = null; this.best = null; this.off = 0; this.pedalled = false; }
  // t: s of riding; o: onLoop(...) or null; on: on the asphalt, or in the air over it; pedal: do they pedal.
  // -> { kind: 'start' | 'lap' | 'off', time, clean } or null
  step(t, o, on, pedal) {
    const L = LOOP.len; if (!o || !on) { if (this.s == null) return null; this.off += this.at == null ? 0 : t - this.at; this.at = t; if (this.off < PUMP.OFF) return null; const was = this.from != null; this.reset(); return was ? { kind: 'off' } : null; }
    const s0 = this.s, t0 = this.at ?? t; this.s = o.s; this.at = t; this.off = 0; if (s0 == null) return null; let d = o.s - s0; d -= L * Math.round(d / L); const was = this.far; this.far += d; if (pedal) this.pedalled = true;
    if (d <= 0 || o.s >= s0) return null;   // over the line: where its count of metres begins anew
    const when = t0 + (t - t0) * clamp(1 - o.s / d, 0, 1), over = was + d - o.s; if (this.from == null) { this.from = when; this.mark = over; this.pedalled = !!pedal; return { kind: 'start' }; }
    if (over - this.mark < L - 3) return null; const time = when - this.from, clean = !this.pedalled; this.from = when; this.mark = over; this.pedalled = !!pedal; this.n++; this.last = { time, clean }; if (clean && (this.best == null || time < this.best)) this.best = time; return { kind: 'lap', time, clean };
  }
  now(t) { return this.from == null ? null : t - this.from; }
}
// Who catches whom: m the others are ahead of you round the loop (0 .. a lap), frame by frame. -> [{ id, mine: you caught them }]
export class Chase {
  constructor() { this.who = new Map(); }
  step(s, others) {
    const L = LOOP.len, out = [], seen = new Set(); if (s == null) { this.who.clear(); return out; }
    for (const r of others) { seen.add(r.id); const gap = ((r.s - s) % L + L) % L, w = this.who.get(r.id) || { ready: false }; w.gap = gap; this.who.set(r.id, w); const near = gap < PUMP.CATCH || gap > L - PUMP.CATCH; if (near && w.ready) { w.ready = false; out.push({ id: r.id, mine: w.was < L / 2 }); } else if (gap > L * PUMP.ARM && gap < L * (1 - PUMP.ARM)) w.ready = true; if (!near) w.was = gap; }
    for (const id of this.who.keys()) if (!seen.has(id)) this.who.delete(id); return out;
  }
  // the next one ahead of you: { id, gap } or null
  next() { let b = null; for (const [id, w] of this.who) if (!b || w.gap < b.gap) b = { id, gap: w.gap }; return b; }
}

// All that stand on this mountain
export const WIDEST = REACH;
export class Pumps extends Stands {
  constructor() { super(PUMP, 2 * REACH); }
  // Is the ground there yet, and how high does each lie? ground(x, z) -> m or null; again when better heights came in (epoch)
  lay(ground, epoch = 0) { for (const b of this.all) if (!b.bed || b.epoch !== epoch) { const q = bedOf(b, ground); if (q) { b.bed = q; b.epoch = epoch; } } }
  // the one whose ground (x, z) is on, and a little round it
  at(x, z, more = 0) { for (const b of this.all) if (Math.hypot(x - b.x, z - b.z) < REACH + more) { if (more) return b; const o = onLoop(...whereOn(b, x, z)); if (o && o.c < RIM + 0.5) return b; } return null; }
  // m it stands over the land (base(x, z))
  high(x, z, base) {
    for (const b of this.all) { const h = b.bed && Math.hypot(x - b.x, z - b.z) < REACH ? topOf(b, ...whereOn(b, x, z)) : null; if (h != null) return Math.max(0, h - base(x, z)); } return 0;
  }
  // no tree within a crown's reach of it
  clears(x, z) { for (const b of this.all) if (b.bed && Math.hypot(x - b.x, z - b.z) < REACH + 3) { const o = onLoop(...whereOn(b, x, z)); if (o && o.c < RIM + PUMP.CROWN) return true; } return false; }
  // where by the line: { b, ...onLoop } while on its asphalt, more: m beside it that still count
  on(x, z, more = 0) { for (const b of this.all) if (b.bed && Math.hypot(x - b.x, z - b.z) < REACH) { const o = onLoop(...whereOn(b, x, z)); if (o && Math.abs(o.c) <= PUMP.HALF + more) return { b, ...o }; } return null; }
  surface(x, z) {
    const o = this.on(x, z, 0.1); if (!o) { const b = this.at(x, z); return b && b.bed ? { onTrail: false, grip: 0.85, roll: 0.035, rough: 0.15, dir: null, dist: 99, turf: true } : null; }
    const [dx, dz] = o.b.d, [a, e] = whereOn(o.b, x, z), p = spotOn(o.b, a - o.c * o.dy, e + o.c * o.dx); return { onTrail: true, paved: true, pump: true, grip: PUMP.GRIP, roll: PUMP.ROLLS, rough: 0, dir: { x: dx * o.dy - dz * o.dx, z: dz * o.dy + dx * o.dx }, dist: Math.abs(o.c), cx: p.x, cz: p.z, bend: turnAt(o) };
  }
}
// m over the sea at (a, e) of one that lies; null: out of its reach
export function topOf(b, a, e) { const o = onLoop(a, e); if (!o) return null; const flat = b.bed.y + b.bed.ga * a + b.bed.ge * e, d = o.c - RIM; return d > 0 ? flat - d / PUMP.BANKS : flat + (Math.abs(o.c) < RIM ? shapeAt(o) : 0); }
// Where one sets off: before the line; with others on it in the middle of the widest gap between them, so with one other half a lap from them: then
// it is a chase from the start. others: m along it where they are
export function startAt(others = []) {
  const L = LOOP.len, S = others.map((s) => ((s % L) + L) % L).sort((a, b) => a - b); if (!S.length) return L - PUMP.START; let best = 0, at = 0; S.forEach((s, i) => { const gap = i + 1 < S.length ? S[i + 1] - s : S[0] + L - s; if (gap > best) { best = gap; at = s + gap / 2; } }); return at % L;
}
// that place, c m to the right of the middle, looking down the line
export function startOf(b, c = 0, s = startAt()) { const i = Math.round(s / LOOP.step) % LOOP.N, p = LOOP.pts[i], d = LOOP.dir[i], q = spotOn(b, p[0] + d[1] * c, p[1] - d[0] * c), [dx, dz] = b.d, x = dx * d[1] - dz * d[0], z = dz * d[1] + dx * d[0]; return { ...q, yaw: Math.atan2(-x, -z) }; }
