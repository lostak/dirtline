import test from 'node:test';
import assert from 'node:assert/strict';
import { FrameStats } from '../src/perf.js';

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
