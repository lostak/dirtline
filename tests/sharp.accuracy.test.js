// The picture's resolution follows the device (src/perf.js ResScaler): sharper than the quality asks for where frames
// keep to the screen's beat, back within a few frames where they don't, softer only where that helps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ResScaler, SHARP, START, ceilOf, keptScale, startScale } from '../src/perf.js';
import { ROUND, UPSCALE, cubicWeights } from '../src/post.js';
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

test('a ride on High begins at a picture the device can draw, and climbs to the full one where it can', () => {
  // phones and screens as they are: CSS size, pixel ratio on High (dpr 2 at most)
  const phone = startScale(412, 915, 2, true), small = startScale(360, 640, 2, true), pc = startScale(1920, 1080, 1, false), retina = startScale(1512, 982, 2, false), big = startScale(3840, 2160, 1, false);
  assert.ok(Math.abs(412 * 915 * 4 * phone ** 2 - START.TOUCH * 1e6) < 1); assert.equal(small, 1); assert.equal(pc, 1); assert.ok(retina < 0.6 + 0.01 && retina >= START.LEAST); assert.equal(big, START.LEAST);
  const s = new ResScaler({ min: 0.5 }); s.reset(Infinity, phone); assert.equal(s.scale, phone);
  const log = run(s, { base: 4, px: 8 }, 40); assert.equal(s.scale, 1); assert.equal(log.late, 0);
});

test('a phone that takes 45 ms for High at full size keeps 60 frames a second within three seconds, and stays there', () => {
  const s = new ResScaler({ min: 0.5 }); s.reset(Infinity, startScale(412, 915, 2, true));
  run(s, { base: 4, px: 41 }, 3); const settled = s.scale, log = run(s, { base: 4, px: 41 }, 120);
  assert.ok(settled < 0.6 && settled >= 0.5, `at ${settled}`); assert.ok(log.late / log.frames < 0.02, `${log.late} late of ${log.frames}`);
});

test('an ordinary computer with one pixel to the CSS pixel can go softer too, and half-late frames are slow frames', () => {
  const s = new ResScaler({ min: 0.5 }); let k = 0; for (let i = 0; i < 400 && s.scale === 1; i++) s.sample(k++ % 3 ? 1000 / 60 : 2000 / 60);   // every third frame late: 22 ms on average
  assert.ok(s.scale < 1, 'steps down'); assert.ok(k < 200, `after ${k} frames`);
});

test('where a ride settled is where the next begins, for a week and that quality, never at the very floor', () => {
  const n = { q: 'high', scale: 0.72, day: 50 };
  assert.equal(keptScale(n, 'high', 52), 0.72); assert.equal(keptScale(n, 'medium', 52), 0); assert.equal(keptScale(n, 'high', 57), 0); assert.equal(keptScale(undefined, 'high', 52), 0); assert.equal(keptScale({ ...n, scale: 0.5 }, 'high', 50), START.LEAST);
  // held at 30 by the phone and begun softer: found out all the same, and full again
  const s = new ResScaler({ min: 0.5 }); s.reset(Infinity, START.LEAST); run(s, { base: 3, px: 4, beat: 1000 / 30 }, 30); assert.equal(s.scale, 1); assert.ok(s.futile);
});

test('the sharpened upscale: weights add up, a pixel on a pixel is that pixel, a slope stays a slope, and the shader has the same numbers', async () => {
  for (let f = 0; f < 1; f += 0.05) {
    const w = cubicWeights(f); assert.ok(Math.abs(w[0] + w[1] + w[2] + w[3] - 1) < 1e-12);
    const back = cubicWeights(1 - f); for (let k = 0; k < 4; k++) assert.ok(Math.abs(w[k] - back[3 - k]) < 1e-12, 'the same from either side');
  }
  assert.deepEqual(cubicWeights(0).map((x) => +x.toFixed(9) + 0), [0, 1, 0, 0]);
  assert.ok(cubicWeights(0.5)[1] > cubicWeights(0.5, 0.5)[1] && cubicWeights(0.5)[0] < 0, 'crisper than Catmull-Rom');
  // the shader's factored forms
  const a = UPSCALE.TENSION; for (const f of [0.1, 0.37, 0.8]) [f * (-a + f * (2 * a - a * f)), 1 + f * f * (a - 3 + (2 - a) * f), f * (a + f * (3 - 2 * a + (a - 2) * f)), f * f * a * (f - 1)].forEach((x, k) => assert.ok(Math.abs(x - cubicWeights(f)[k]) < 1e-12));
});

test('what the small picture format cuts off is given back: no colour drifts, blue no more than red', () => {
  // (one half step over the mean of 1/v for v spread evenly over 1..2, which is where a float's fraction lies)
  const cut = (v, bits) => { const e = 2 ** Math.floor(Math.log2(v)); return Math.floor(v / e * 2 ** bits) / 2 ** bits * e; };
  [6, 6, 5].forEach((bits, k) => { let was = 0, now = 0, n = 0; for (let v = 0.0301; v < 4; v *= 1.00137) { was += cut(v, bits) / v - 1; now += cut(v, bits) * ROUND[k] / v - 1; n++; } assert.ok(was / n < -0.004); assert.ok(Math.abs(now / n) < 0.0008, `${bits} bits: ${(now / n).toFixed(5)}`); });
});
