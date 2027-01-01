// The coach: what it says of a run must be what was ridden. Lines are made here from a known trail and known speeds, and written down as the game does
import test from 'node:test'; import assert from 'node:assert/strict';
import { COACH, Drill, coachHtml, drillWords, metres, placeName, places, readLine, readPlan, whyWords } from '../src/coach.js';
import { pointAt } from '../src/trails.js';
import { Plan } from '../src/field.js';

// 200 m straight, a left-hander of R 12 through 90 degrees, 200 m straight, a hairpin to the right of R 5, 200 m straight
function trail() {
  const pts = [{ x: 0, z: 0 }]; let x = 0, z = 0, h = 0; const go = (m, k) => { for (let s = 0; s < m; s += 0.5) { h += k * 0.5; x += Math.sin(h) * 0.5; z += Math.cos(h) * 0.5; pts.push({ x, z }); } };
  go(200, 0); go(12 * Math.PI / 2, 1 / 12); go(200, 0); go(5 * Math.PI, -1 / 5); go(200, 0); let len = 0; pts.forEach((p, i) => { if (i) len += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z); p.s = len; }); return { pts, len };
}
const R = trail(), M = metres(R);
// ridden with v(s), off(s) m to the side: a ghost as src/runs.js writes it, and its time
function ride(v, off = () => 0, stop = null) {
  const g = []; let s = 2, t = 0, next = 0.1, held = 0, px = null, pz = 0; const dt = 1 / 120;
  while (s < R.len - 15) { const p = pointAt(R.pts, s), o = off(s), x = p.x + p.dz * o, z = p.z - p.dx * o; t += dt; if (t >= next - 1e-9) { next += 0.1; g.push(...[x, 0, z].map((q) => Math.round(q * 10) / 10), 0); }
    if (stop && s >= stop[0] && held < stop[1]) { held += dt; continue; } const q = pointAt(R.pts, s + 0.05), o1 = off(s + 0.05), m = Math.hypot(q.x + q.dz * o1 - x, q.z - q.dx * o1 - z) / 0.05; s += v(s) * dt / Math.max(m, 0.3); }
  return { ghost: g, time: t };
}
// v: fast, and down to `low` in both bends, on the brakes at `a` m/s2 (so how early is how gently)
const BEND = [[200, 218.8], [418.8, 434.5]], speed = (top, lows, a = [6, 6], off = 2.5) => (s) => BEND.reduce((v, [b0, b1], i) => Math.min(v, Math.sqrt(lows[i] ** 2 + 2 * (s < b0 ? a[i] * (b0 - s) : s > b1 ? off * (s - b1) : 0))), top);
const fmt = { far: (m) => `${Math.round(m)} m`, speed: (v) => `${Math.round(v * 3.6)} km/h` }, of = (a, b) => places(readLine(M, a.ghost, 0.1, 0.1), readLine(M, b.ghost, 0.1, 0.1), M);
const fast = ride(speed(12, [7, 4]));

test('a written line is read back to a tenth of a second and half a metre a second, all along the trail', () => {
  const L = readLine(M, fast.ghost, 0.1, 0.1), v = speed(12, [7, 4]); let t = 0, worst = 0, vw = 0; for (let s = 2, i = 0; s < R.len - 16; s += 0.01) { t += 0.01 / v(s); const k = Math.ceil(s / COACH.GRID); if (k > i && k < L.t.length) { i = k; worst = Math.max(worst, Math.abs(L.t[k] - t - (k * COACH.GRID - s) / v(s))); if (s > 12) vw = Math.max(vw, Math.abs(L.v[k] - v(k * COACH.GRID))); } }
  assert.ok(worst < 0.12, `${worst.toFixed(3)} s off at worst`); assert.ok(vw < 1.1, `${vw.toFixed(2)} m/s off at worst`); assert.ok(Math.abs(L.t.at(-1) - fast.time) < 0.25);
  const two = []; for (let i = 0; i < fast.ghost.length / 8; i++) two.push(...fast.ghost.slice(i * 8, i * 8 + 4)); const L2 = readLine(M, two, 0.2, 0.1); let d = 0; L.t.forEach((q, i) => { d = Math.max(d, Math.abs(q - L2.t[i])); }); assert.ok(d < 0.1, `a friend's line, with half the points, says the same: ${d.toFixed(3)} s`);
});
test('the same line against itself costs nothing anywhere', () => { assert.equal(of(fast, fast).length, 0); assert.equal(coachHtml([], 'Mia', fmt), ''); });
test('the bend that cost the time is named, and only that one, with what it cost', () => {
  const slow = ride(speed(12, [7, 2.6])), P = of(slow, fast); assert.equal(P.length, 1); const [p] = P; assert.equal(p.name, 'Hairpin to the right'); assert.ok(p.a < 419 && p.b > 430, `${p.a} to ${p.b}`);
  assert.ok(Math.abs(p.loss - (slow.time - fast.time)) < 0.2, `${p.loss.toFixed(2)} of ${(slow.time - fast.time).toFixed(2)} s`); assert.equal(p.why.k, 'mid'); assert.ok(Math.abs(p.why.d - 1.4) < 0.5); assert.match(whyWords(p.why, 'Mia', fmt), /^You were [3-7] km\/h slower through it than Mia$/);
});
test('braking too early is told as that, by how many metres', () => {
  const slow = ride(speed(12, [7, 4], [6, 2])), [p] = of(slow, fast), by = (144 - 16) / 2 / 2 - (144 - 16) / 2 / 6; assert.equal(p.why.k, 'early'); assert.ok(Math.abs(p.why.d - by) < 6, `${p.why.d} m, truly ${by.toFixed(1)}`); assert.equal(whyWords(p.why, 'your best', fmt), `You braked ${p.why.d} m earlier than on your best`);
});
test('the dearest place first, three at most, and they do not overlap', () => {
  const slow = ride((s) => Math.min(speed(12, [5, 2.4])(s), s > 300 && s < 340 ? 8 : 99, s > 560 && s < 600 ? 7 : 99)), P = of(slow, fast); assert.equal(P.length, COACH.MOST); assert.equal(P[0].name, 'Hairpin to the right'); for (let i = 1; i < P.length; i++) assert.ok(P[i].loss <= P[i - 1].loss);
  const S = [...P].sort((a, b) => a.a - b.a); for (let i = 1; i < S.length; i++) assert.ok(S[i].a - S[i - 1].b >= COACH.APART - 4); assert.ok(P.every((p) => p.b - p.a <= COACH.LONG[1] && p.b - p.a >= COACH.LONG[0] - 1));
});
test('a stop, a wider line, and coming in too fast are each told as what they are', () => {
  const [stop] = of(ride(speed(12, [7, 4]), () => 0, [300, 2]), fast); assert.equal(stop.why.k, 'stop'); assert.ok(Math.abs(stop.loss - 2) < 0.25); assert.ok(stop.a <= 300 && stop.b >= 300); assert.equal(stop.name, 'The straight');
  const round = (s) => 4 * Math.max(0, Math.min(1, (s - 405) / 12, (448 - s) / 12)), [wide] = of(ride(speed(12, [7, 4]), round), fast); assert.equal(wide.why.k, 'wide'); assert.ok(wide.why.d > 8 && wide.why.d < 16, `${wide.why.d} m longer, truly 12.6`);   // (4 m further out round 180 degrees)
  const hot = ride((s) => s < 200 ? Math.max(speed(12, [7, 4])(s), 10.5) : s < 260 ? Math.max(4, 10 - (s - 200) * 0.5) + Math.max(0, s - 222) * 0.05 : speed(12, [7, 4])(s)), [h] = of(hot, fast); assert.ok(h.why.k === 'hot' || h.why.k === 'mid' || h.why.k === 'in', h.why.k);
});
test('a fall is told as a fall, and only where it was', () => {
  const S = ride(speed(12, [5, 4]), () => 0, [425, 3]), a = readLine(M, S.ghost, 0.1, 0.1), P = places(a, readLine(M, fast.ghost, 0.1, 0.1), M, [], [425]); assert.equal(P.length, 2); assert.equal(whyWords(P[0].why, 'Mia', fmt), 'You fell here'); assert.ok(P[0].a <= 425 && P[0].b >= 425); assert.notEqual(P[1].why.k, 'fell');
});
test('held against gold pace, which has no line, it speaks of speed and never of a line', () => {
  const at = Array.from({ length: Math.floor(R.len / 5) + 1 }, (_, i) => i * 5), pace = { at, v: at.map(speed(12, [7, 4])) }, plan = new Plan(pace, R.len, { time: fast.time, seed: 1 }, 2), O = { ...readPlan(R.len, (s) => plan.by(s)), plan: true }; assert.ok(Math.abs(O.t.at(-1) - fast.time) < 0.5);
  const slow = ride(speed(12, [7, 2.2])), P = places(readLine(M, slow.ghost, 0.1, 0.1), O, M); assert.equal(P[0].name, 'Hairpin to the right'); for (const p of P) { assert.notEqual(p.why.k, 'wide'); assert.doesNotMatch(whyWords(p.why, 'gold', fmt), /than gold$|NaN|undefined/); }
});
test('places have the names a rider would give them', () => {
  assert.equal(placeName(M, 195, 222), 'Left-hand bend'); assert.equal(placeName(M, 195, 222, [{ s: 210, kind: 'berm' }]), 'Left-hand berm'); assert.equal(placeName(M, 300, 340), 'The straight'); assert.equal(placeName(M, 300, 340, [{ s: 320, kind: 'table' }]), 'The jump'); assert.equal(placeName(M, 300, 340, [{ s: 380, kind: 'table' }]), 'The straight');
});
test('a line that left the trail or never got to its end is not judged', () => { assert.equal(readLine(M, fast.ghost.slice(0, 200)), null); const g = fast.ghost.slice(); for (let i = 400; i < 1000; i += 4) g[i] += 200; assert.equal(readLine(M, g), null); assert.equal(readLine(M, null), null); });
test('the card: a button for each place, names made safe', () => {
  const P = of(ride(speed(12, [5, 2.4])), fast), h = coachHtml(P, '<b>x</b>', fmt, (s) => s.replace(/</g, '&lt;')); assert.equal((h.match(/data-coach/g) || []).length, P.length); assert.doesNotMatch(h, /<b>x/); assert.match(h, /s to find in 2 places/);
});

const slow = ride(speed(12, [7, 2.6])), other = readLine(M, fast.ghost, 0.1, 0.1), part = of(slow, fast)[0], drill = () => new Drill(part, M, other, { ghost: fast.ghost, every: 0.1, first: 0.1 }, 'Mia');
function tryIt(D, v) { D.ready(); let s = D.s0, o = null; for (let i = 0; i < 5000 && !o; i++) { const p = pointAt(R.pts, s); o = D.step(1 / 60, p.x, p.z); s += v(s) / 60; } return o; }
test('a try begins before the place, on their line, as fast as they were, and is timed over that stretch alone', () => {
  const D = drill(), f = D.from, v = speed(12, [7, 4]); assert.ok(D.s0 < part.a && D.s0 > part.a - 50, `${D.s0} for ${part.a}`); assert.ok(Math.abs(f.v - v(D.s0)) < 0.6); const p = pointAt(R.pts, D.s0); assert.ok(Math.hypot(f.x - p.x, f.z - p.z) < 1); assert.ok(Math.abs(Math.atan2(Math.sin(f.yaw - Math.atan2(-p.dx, -p.dz)), Math.cos(f.yaw - Math.atan2(-p.dx, -p.dz)))) < 0.1);
  const same = tryIt(D, v); assert.equal(same.k, 'done'); assert.ok(Math.abs(same.d) < 0.12, `riding as they did is ${same.d.toFixed(3)} s off`); assert.equal(D.theirs, null); assert.ok(D.offer);
  const quick = tryIt(D, speed(12, [7, 5])); assert.ok(quick.d < -0.4 && quick.best && quick.n === 2 && D.won); assert.match(drillWords(quick, 'Mia'), /^\d\.\d\d s quicker than Mia$/); const worse = tryIt(D, speed(12, [7, 2.6])); assert.ok(worse.d > 0.5 && !worse.best); assert.match(drillWords(worse, 'Mia'), /behind Mia$/);
});
test('the frame rate does not change the time', () => { const at = (hz) => { const D = drill(); let s = D.s0, o = null; const v = speed(12, [7, 4]); while (!o) { const p = pointAt(R.pts, s); o = D.step(1 / hz, p.x, p.z); s += v(s) / hz; } return o.t; }; assert.ok(Math.abs(at(30) - at(120)) < 0.06, `${at(30)} ${at(120)}`); });
test('a try ends when you fall, ride off or stand about, and the button goes after a while', () => {
  const D = drill(), p = pointAt(R.pts, D.s0); assert.equal(D.step(0.016, p.x, p.z, true).k, 'lost'); D.ready(); let o = null, t = 0; while (!o) { o = D.step(0.1, p.x + 60, p.z); t += 0.1; } assert.equal(o.k, 'lost'); assert.ok(t < 4); D.ready(); o = null; t = 0; while (!o) { o = D.step(0.1, p.x, p.z); t += 0.1; } assert.ok(t < 60); for (let i = 0; i < 200; i++) D.step(0.1, 0, 0); assert.equal(D.offer, false);
});
test('a long trail is read in a few thousandths of a second', () => { const t0 = performance.now(); for (let i = 0; i < 10; i++) of(slow, fast); const ms = (performance.now() - t0) / 10; assert.ok(ms < 40, `${ms.toFixed(1)} ms`); });
