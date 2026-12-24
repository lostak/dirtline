// The picture's resolution follows the device (src/perf.js ResScaler): sharper than the quality asks for where frames
// keep to the screen's beat, back within a few frames where they don't, softer only where that helps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ResScaler, SHARP, ceilOf } from '../src/perf.js';
import { QUALITY } from '../src/world.js';

// a device: base ms a frame plus px ms at scale 1 for its pixels, shown on the screen's next beat
const run = (s, { base, px, beat = 1000 / 60, load = () => 1 }, secs) => {
  const log = { late: 0, frames: 0, most: 0, moves: [] };
  for (let t = 0; t < secs * 1000;) {
    const work = (base + px * s.scale * s.scale) * load(t / 1000), ms = Math.max(1, Math.ceil(work / beat - 1e-6)) * beat;
    t += ms; log.frames++; if (ms > beat * 1.5) log.late++;
    if (s.sample(ms)) log.moves.push([t / 1000, s.scale]); log.most = Math.max(log.most, s.scale);
  }
  return log;
};

test('a quick phone draws finer, step by step, up to the most it may, without a late frame', () => {
  const s = new ResScaler({ min: 0.55, max: 1.65 }), log = run(s, { base: 2, px: 4 }, 40);
  assert.ok(s.scale > 1.64); assert.equal(log.late, 0); assert.equal(log.moves.length, 3);
  for (let k = 0; k < log.moves.length; k++) assert.ok(log.moves[k][0] > SHARP.EASY * (k + 1), 'each only after a calm stretch');
  assert.ok(log.moves.at(-1)[0] < 25, `there after ${log.moves.at(-1)[0].toFixed(0)} s`);
});

test('a phone that can take one step only: the next is given up within a tenth of a second or so, and after two tries for good', () => {
  const s = new ResScaler({ min: 0.55, max: 1.65 }), noted = []; s.onCeil = (c) => noted.push(c);
  const log = run(s, { base: 3, px: 9 }, 300);   // 15.5 ms at 1.18, 20.4 ms at 1.39
  assert.equal(s.scale, 1.18); assert.ok(log.late <= 10, `${log.late} late frames in five minutes`); assert.deepEqual(noted, [1.392]);
  // the next ride knows, and never tries it
  s.reset(noted[0]); const again = run(s, { base: 3, px: 9 }, 60); assert.equal(s.scale, 1.18); assert.equal(again.late, 0);
});

test('a heavy view costs the extra sharpness at once, not the frame rate', () => {
  const s = new ResScaler({ min: 0.55, max: 1.65 }); run(s, { base: 2, px: 4 }, 30); assert.ok(s.scale > 1.64);
  const log = run(s, { base: 2, px: 4, load: () => 1.6 }, 4); assert.ok(log.late < 18 && s.scale < 1.5 && s.scale >= 1, `${log.late} late, at ${s.scale}`);
});

test('a 120 Hz screen keeps its 120 frames: no step that would halve them stays', () => {
  const s = new ResScaler({ min: 0.55, max: 1.65 }), log = run(s, { base: 2, px: 5, beat: 1000 / 120 }, 60);
  assert.equal(s.scale, 1); assert.ok(log.late <= 5, `${log.late} late`);
  const q = new ResScaler({ min: 0.55, max: 1.65 }); run(q, { base: 1, px: 2, beat: 1000 / 120 }, 60); assert.ok(q.scale > 1.64);
});

test('a slow phone goes softer until it keeps up, and never tries to be sharper', () => {
  const s = new ResScaler({ min: 0.55, max: 1.65 }), log = run(s, { base: 5, px: 24 }, 60);
  assert.ok(s.scale < 0.75 && s.scale >= 0.55); assert.ok(log.most <= 1); const end = run(s, { base: 5, px: 24 }, 20); assert.equal(end.late, 0);
});

test('a screen held at 30 frames a second is not a slow phone: its picture goes back to full and stays there', () => {
  const s = new ResScaler({ min: 0.55, max: 1.65 }), cap = { base: 3, px: 4, beat: 1000 / 30 }; const log = run(s, cap, 30);
  assert.equal(s.scale, 1); assert.ok(s.futile); assert.ok(log.moves.at(-1)[0] < 12, `full again after ${log.moves.at(-1)[0].toFixed(0)} s`);
  assert.equal(run(s, cap, 200).moves.length, 0, 'and is left alone from then on');
  run(s, { base: 3, px: 4 }, 10); assert.ok(!s.futile, 'until the screen runs freely again');
});

test('without a higher limit nothing changes: full resolution is the most', () => {
  const s = new ResScaler({ min: 0.55 }), log = run(s, { base: 1, px: 1 }, 60); assert.equal(log.moves.length, 0); assert.equal(s.scale, 1);
});

test('what a device found too much is remembered for its quality and a week', () => {
  const n = { q: 'low', ceil: 1.392, day: 100 };
  assert.equal(ceilOf(n, 'low', 103), 1.392); assert.equal(ceilOf(n, 'medium', 103), Infinity); assert.equal(ceilOf(n, 'low', 100 + SHARP.DAYS), Infinity); assert.equal(ceilOf(undefined, 'low', 1), Infinity); assert.equal(ceilOf(n, 'low', 99), Infinity);
  for (const q of ['low', 'medium']) assert.ok(QUALITY[q].sharp > QUALITY[q].dpr && QUALITY[q].sharp <= 2.2); assert.equal(QUALITY.high.sharp, undefined);
});
