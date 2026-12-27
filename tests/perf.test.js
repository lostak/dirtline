import test from 'node:test';
import assert from 'node:assert/strict';
import { BEHIND, Behind, FrameStats } from '../src/perf.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b} (±${tol})`);

test('FrameStats: steady 60 Hz reads 60 FPS, 1% low 60, CPU is the mean', () => {
  const s = new FrameStats(240);
  for (let i = 0; i < 300; i++) s.push(1000 / 60, i % 2 ? 3 : 5);
  near(s.fps(), 60, 1e-9, 'fps'); near(s.low(), 60, 1e-9, '1% low'); near(s.cpuMs(), 4, 1e-9, 'cpu');
  assert.equal(s.count, 240);
});

test('FrameStats: the 1% low catches hitches the average hides', () => {
  const s = new FrameStats(200);
  for (let i = 0; i < 200; i++) s.push(i % 100 === 50 ? 50 : 10);    // two 50 ms hitches in 200 frames
  near(s.low(), 20, 1e-9, '99th percentile frame is a 50 ms hitch');
  // fps over the last second: the most recent frames summing to ≤ 1000 ms
  const recent = s.frames().reverse(); let t = 0, n = 0; for (const m of recent) { if (t + m > 1000 && n) break; t += m; n++; }
  near(s.fps(), (n * 1000) / t, 1e-9);
  assert.ok(s.fps() > 90 && s.fps() < 100, `${s.fps()}`);
});

test('FrameStats: stalls and junk are ignored; reset clears', () => {
  const s = new FrameStats(10);
  s.push(0); s.push(-4); s.push(NaN); s.push(5000);
  assert.equal(s.count, 0); assert.equal(s.fps(), 0); assert.equal(s.low(), 0);
  s.push(20); s.push(25); near(s.fps(), 2000 / 45, 1e-9); s.reset(); assert.equal(s.count, 0);
});

// a device that needs `cost` ms for a picture and next to nothing for a page alone, for `secs`: how many pictures, how many turns of the page
function open(cost, secs, calm = true, b = new Behind()) {
  let now = 1000, drawn = 0, turns = 0, rare = 0; const end = now + secs * 1000;
  while (now < end) { turns++; if (b.go(now, calm)) { drawn++; if (b.rare) rare++; now += Math.max(16.7, cost); } else now += 16.7; }
  return { drawn, turns, rare };
}
test('Behind: with a page open, a slow device leaves the page three quarters of its time; a quick one, and any ride, is never held back', () => {
  for (const cost of [5, 16.7, 33.4, 55]) { const o = open(cost, 10); assert.equal(o.drawn, o.turns, `${cost} ms`); assert.equal(o.rare, 0); }
  for (const cost of [80, 150, 300]) { const o = open(cost, 10), was = 10000 / cost; assert.ok(o.turns > was * 3 && o.turns > 400, `${cost} ms: ${o.turns} turns, ${was} before`); near(o.drawn, was / BEHIND.TIMES, was * 0.08 + 1); assert.ok(o.rare >= o.drawn - 2); }
  const ride = open(150, 5, false); assert.equal(ride.drawn, ride.turns); assert.equal(ride.rare, 0);
  assert.ok(open(2000, 30).drawn >= 8, 'and it never stops altogether');
});
test('Behind: closing the page brings the picture back at the next turn, and that one wait is not held against the device', () => {
  const b = new Behind(); open(150, 3, true, b); let now = 1e5; b.go(now, true); assert.equal(b.go(now += 150, true), false); assert.equal(b.go(now += 17, false), true); assert.equal(b.rare, true);
  assert.equal(b.go(now += 150, false), true); assert.equal(b.rare, false);
});
