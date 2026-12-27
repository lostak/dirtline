// Eyes adjusting to the shade (src/eye.js): how bright, how fast, and never pumping.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EYE, Eye, eyeWant } from '../src/eye.js';

test('exposure: 1 in the open, up in the shade, part of the loss only, capped', () => {
  assert.equal(eyeWant(1, 1), 1);
  assert.equal(eyeWant(0, 0), EYE.MAX);
  for (let s = 0; s < 1; s += 0.1) {
    const v = EYE.SUN * s + EYE.SKY * s, k = eyeWant(s, s);
    assert.ok(k >= eyeWant(s + 0.1, s + 0.1) && k <= EYE.MAX);
    if (v > 0) assert.ok(k * v < 1, `shade stays darker than the open (${(k * v).toFixed(2)} at ${s.toFixed(1)})`);
  }
});

test('timing: 63% of the way in UP seconds, faster back out, the same at 30, 60 and 144 frames a second', () => {
  const shade = () => [0.1, 0.4], open = () => [1, 1], W = eyeWant(0.1, 0.4);
  for (const fps of [30, 60, 144]) {
    const e = new Eye(); e.update(1 / fps, open, 0, 0, 1, 0); assert.equal(e.k, 1);
    for (let i = 0; i < Math.round(EYE.UP * fps); i++) e.update(1 / fps, shade, 0, 0, 1, 0);
    assert.ok(Math.abs((e.k - 1) / (W - 1) - (1 - Math.exp(-1))) < 0.02, `${fps} fps: ${e.k}`);
    const from = e.k; for (let i = 0; i < Math.round(EYE.DOWN * fps); i++) e.update(1 / fps, open, 0, 0, 1, 0);
    assert.ok(Math.abs((from - e.k) / (from - 1) - (1 - Math.exp(-1))) < 0.03);
  }
  assert.ok(EYE.DOWN < EYE.UP);
});

test('stripes of shade across the trail at speed: the picture stays steady (under 1.5% a frame, no pumping)', () => {
  const e = new Eye(), at = (x) => (Math.floor(x / 4) % 2 ? [0.1, 0.5] : [1, 0.9]);
  let last = e.update(1 / 60, at, 0, 0, 1, 0), lo = 9, hi = 0;
  for (let i = 1; i < 900; i++) {
    const k = e.update(1 / 60, at, i * 12 / 60, 0, 1, 0);
    assert.ok(Math.abs(k - last) / last < 0.015, `frame ${i}`); last = k;
    if (i > 300) { lo = Math.min(lo, k); hi = Math.max(hi, k); }
  }
  assert.ok(hi / lo < 1.12, `steady within ${((hi / lo - 1) * 100).toFixed(1)}%`);
});

test('a new ride starts adjusted; at night the lamp decides', () => {
  const e = new Eye(), shade = () => [0.1, 0.4];
  assert.equal(e.update(1 / 60, shade, 0, 0, 1, 0), eyeWant(0.1, 0.4));
  e.reset(); assert.equal(e.update(1 / 60, () => [1, 1], 0, 0, 1, 0), 1);
  e.reset(); assert.equal(e.update(1 / 60, shade, 0, 0, 1, 0, false), 1);
  // at dusk, with the lamp half on, half of it: no jump as Live's evening goes from one to the other
  let last = eyeWant(0.1, 0.4); for (let lamp = 0; lamp <= 1.001; lamp += 0.05) { e.reset(); const k = e.update(1 / 60, shade, 0, 0, 1, 0, 1 - lamp); assert.ok(k <= last + 1e-9 && last - k < 0.05, `lamp ${lamp.toFixed(2)}: ${k.toFixed(3)}`); last = k; } assert.ok(Math.abs(last - 1) < 1e-6);
});

test('a house ahead ends the look ahead: the sunny street in front of it is not taken for deep shade', () => {
  const inHouse = (x) => (x > 7 ? [0, 0.1] : [1, 1]), wall = (x) => (x > 7 ? null : [1, 1]), e = new Eye(), was = new Eye();
  assert.equal(e.update(0.1, wall, 0, 0, 1, 0), 1); assert.ok(was.update(0.1, inHouse, 0, 0, 1, 0) > 1.3, 'as it was');
  // in the shade of the house itself the picture still brightens, by what is before the wall only
  const shade = new Eye(); assert.ok(Math.abs(shade.update(0.1, (x) => (x > 7 ? null : [0, 0.7]), 0, 0, 1, 0) - eyeWant(0, 0.7)) < 1e-9);
  // and right inside one nothing is known: it stays as it is
  for (let i = 0; i < 50; i++) e.update(0.1, () => null, 0, 0, 1, 0); assert.equal(e.k, 1);
});
