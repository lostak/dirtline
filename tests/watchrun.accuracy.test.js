import test from 'node:test';
import assert from 'node:assert/strict';
import { WATCH, smooth, runClip, waitFor, beside, gapAt } from '../src/watchrun.js';
import { metres, readLine, COACH } from '../src/coach.js';
import { polyLen } from '../src/trails.js';
import { camAt, Player } from '../src/replay.js';

// a trail of 300 m in bends down a 15% slope, and somebody on it: v(t) m/s, kept as the game keeps it (five times a second, tenths of a metre, hundredths of a radian)
const bend = (s) => ({ x: 9 * Math.sin(s / 14), z: -s }), pts = Array.from({ length: 301 }, (_, i) => bend(i)), route = { pts, len: polyLen(pts) }, M = metres(route);
const onIt = (s) => { const i = Math.min(M.length - 2, Math.max(0, Math.floor(s))), f = s - i, a = M[i], b = M[i + 1]; return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, yaw: Math.atan2(-a.dx, -a.dz), y: 100 - s * 0.15 }; };
const r1 = (v) => Math.round(v * 10) / 10, END = route.len - COACH.END;
function ridden(v, from = 2) { const g = [], truth = (t) => from + v * t, time = (END - from) / v; for (let t = WATCH.FIRST; t < time; t += WATCH.EVERY) { const p = onIt(truth(t)); g.push(r1(p.x), r1(p.y), r1(p.z), Math.round(p.yaw * 100) / 100); } return { g, time, truth }; }

test('a run from the leaderboard becomes a recording of just its time that is where its rider was, to a quarter of a metre', () => {
  for (const v of [5, 9, 13]) {
    const { g, time, truth } = ridden(v), c = runClip(g, time, 'Kim'); assert.ok(Math.abs(c.duration - time) < 1e-6); assert.equal(c.label, 'Kim'); assert.equal(c.cuts.length, 1);
    let off = 0, fast = 0; for (let t = 0.5; t < time - 0.02; t += 0.05) { const f = c.sample(t), p = onIt(truth(t)); off = Math.max(off, Math.hypot(f.x - p.x, f.y - p.y, f.z - p.z)); if (t > 1 && t < time - 1) fast = Math.max(fast, Math.abs(f.speed - v * Math.hypot(1, 0.15))); }
    assert.ok(off < 0.25 + v * 0.01, `${v} m/s: ${off.toFixed(2)} m off`); assert.ok(fast < v * 0.06 + 0.15, `${v} m/s: speed ${fast.toFixed(2)} off`);
    const a = c.frame(0), b = c.frame(c.length - 1); assert.ok(Math.abs((b.wheel - a.wheel) * 0.37 - v * Math.hypot(1, 0.15) * time) < time * v * 0.04, 'the wheels turn as far as it rode');
  }
});
test('and it runs smoothly: no shake from the tenths it was kept in', () => {
  const { g, time } = ridden(8), c = runClip(g, time); let jerk = 0, raw = 0;
  for (let t = 1; t < time - 1; t += 1 / 30) { const at = (q) => c.sample(q), [a, b, d] = [at(t - 1 / 30), at(t), at(t + 1 / 30)]; jerk = Math.max(jerk, Math.hypot(a.x - 2 * b.x + d.x, a.z - 2 * b.z + d.z) * 900); }
  for (let i = 1; i < g.length / 4 - 1; i++) raw = Math.max(raw, Math.hypot(g[i * 4 - 4] - 2 * g[i * 4] + g[i * 4 + 4], g[i * 4 - 2] - 2 * g[i * 4 + 2] + g[i * 4 + 6]) / 0.2 * 30);
  assert.ok(jerk < raw * 0.35, `${jerk.toFixed(1)} m/s², and ${raw.toFixed(1)} from point to point`);
  let turn = 0; for (let t = 1; t < time - 1; t += 1 / 30) { const a = c.sample(t).yaw, b = c.sample(t + 1 / 30).yaw; turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)))); } assert.ok(turn < 0.06, `${turn} rad in a picture`);
});
test('who was set back on the trail after a fall jumps there, and is not dragged across the hill', () => {
  const { g, time } = ridden(8), k = 60, h = [...g]; for (let i = k; i < h.length / 4; i++) for (const [j, q] of [[0, 0], [1, 3], [2, 40]]) h[i * 4 + j] += q;
  const c = runClip(h, time); assert.equal(c.cuts.length, 2); let most = 0; for (let i = 0; i < c.length; i++) most = Math.max(most, c.frame(i).speed); assert.ok(most < 9, `${most} m/s`);
  const at = smooth(h), a = at(0, (k - 1) * 0.2), b = at(0, k * 0.2); assert.ok(Math.abs(b.z - a.z - 40) < 2);
});
test('what is no whole run is not shown: too few points, or a line that does not fit its time', () => {
  const { g, time } = ridden(8); assert.equal(runClip(null, 30), null); assert.equal(runClip(g.slice(0, 24), time), null); assert.equal(runClip(g, time + 5), null); assert.ok(runClip(g, time + 1));
  assert.equal(beside({ ghost: null, time: 9, who: { name: 'x' } }, null), null);
});
test('beside your own: both as long as the longer one, and who is down first brakes behind the line and waits', () => {
  const fast = ridden(10), slow = ridden(7), mine = { clip: runClip(slow.g, slow.time, 'me') }, who = { name: 'Kim' }, ground = (x, z) => 100 + z * 0.15;
  const o = beside({ ghost: fast.g, time: fast.time, who }, mine, ground); assert.equal(o.solo, false); assert.equal(o.clip, mine.clip); assert.equal(o.who, 'run');
  const P = o.company[0]; assert.ok(Math.abs(P.clip.duration - slow.time) < 1e-6); for (let t = 0; t <= slow.time; t += 0.5) assert.ok(P.at(t), `there at ${t}`);
  const down = P.at(fast.time), stand = P.at(slow.time); assert.equal(stand.speed, 0); const d = Math.hypot(stand.x - down.x, stand.z - down.z); assert.ok(d > 4 && d < WATCH.ROOM + 1, `${d} m`); assert.ok(Math.abs(stand.y - ground(stand.x, stand.z)) < 1e-4);
  for (let t = fast.time; t < fast.time + 4; t += 1 / 30) assert.ok(P.at(t + 1 / 30).speed <= P.at(t).speed + 1e-6, 'slower and slower');
  // the other way round: yours is the shorter one and waits
  const q = beside({ ghost: slow.g, time: slow.time, who }, { clip: runClip(fast.g, fast.time) }, ground); assert.ok(Math.abs(q.clip.duration - slow.time) < 1e-6); assert.equal(q.clip.sample(slow.time).speed, 0); assert.equal(new Player(q.clip).duration, q.clip.duration);
  // alone: nobody but them
  const s = beside({ ghost: fast.g, time: fast.time, who }, null); assert.equal(s.solo, true); assert.equal(s.clip, s.company[0].clip); for (const cam of ['chase', 'side', 'trailside', 'drone', 'auto']) { const k = camAt(cam, s.clip, 5, () => 0); assert.ok([k.eye.x, k.eye.y, k.eye.z, k.look.x].every(Number.isFinite), cam); }
});
test('the gap between the two is the time between them at one place, for either of them', () => {
  const a = ridden(10), b = ridden(8), A = readLine(M, a.g, WATCH.EVERY, WATCH.FIRST), B = readLine(M, b.g, WATCH.EVERY, WATCH.FIRST);
  for (const t of [5, 12, 20]) { const s = b.truth(t), came = (s - 2) / 10; const d = gapAt(A, B, t, COACH.GRID); assert.ok(Math.abs(d - (t - came)) < 0.12, `${t} s: ${d} for ${t - came}`); assert.ok(Math.abs(gapAt(B, A, t, COACH.GRID) + d) < 1e-9); }
  assert.equal(gapAt(A, B, 0, COACH.GRID), null); assert.equal(gapAt(A, B, a.time + 1, COACH.GRID), null); assert.equal(waitFor(runClip(a.g, a.time), 3).duration, runClip(a.g, a.time).duration);
});
