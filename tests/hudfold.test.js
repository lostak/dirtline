// The phone's buttons fold away while you ride and are back when you stop (src/hudfold.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HudFold, FOLD } from '../src/hudfold.js';

const DT = 1 / 15;
const run = (f, s, speed, hold) => { for (let t = 0; t < s; t += DT) f.tick(DT, speed, hold); return f.folded; };
const when = (f, want, speed) => { let t = 0; while (f.folded !== want && t < 30) { f.tick(DT, speed); t += DT; } return t; };

test('folds a moment after you set off, comes back a moment after you stop', () => {
  const f = new HudFold(); assert.equal(run(f, 5, 0), false); assert.equal(run(f, 5, FOLD.GO - 0.5), false, 'not at walking pace');
  const a = when(f, true, 8); assert.ok(a > FOLD.AFTER && a < FOLD.AFTER + 0.3, `${a}`);
  assert.equal(run(f, 5, 1.5), true, 'slow through a corner: still folded');
  const b = when(f, false, 0); assert.ok(b > FOLD.WAIT && b < FOLD.WAIT + 0.3, `${b}`);
});

test('a short stop or a short burst changes nothing, and it never flickers round a threshold', () => {
  const f = new HudFold(); run(f, FOLD.AFTER * 0.7, 9); run(f, 0.3, 0); assert.equal(run(f, FOLD.AFTER * 0.7, 9), false);
  run(f, 3, 9); let n = 0, was = f.folded; for (let i = 0; i < 600; i++) { f.tick(DT, i % 4 < 2 ? 0.5 : 4); if (f.folded !== was) { n++; was = f.folded; } } assert.equal(n, 0);
});

test('a tap brings them back for a while, longer if you use them; a double tap presses nothing', () => {
  const f = new HudFold(); run(f, 3, 9); f.open(); assert.equal(f.folded, false); assert.equal(f.deaf, true); run(f, FOLD.GUARD + 0.1, 9); assert.equal(f.deaf, false);
  assert.equal(run(f, FOLD.KEEP - 1.5, 9), false); f.touched(); assert.equal(run(f, FOLD.KEEP - 0.5, 9), false);
  const t = when(f, true, 9); assert.ok(t < FOLD.AFTER + 1.2, `${t}`);
  f.touched(); assert.equal(f.folded, true, 'nothing to keep once folded');
});

test('an open panel, the tutorial or watching a friend keeps them', () => {
  const f = new HudFold(); run(f, 3, 9); assert.equal(f.folded, true); assert.equal(f.tick(DT, 9, true), false); assert.equal(run(f, 20, 9, true), false); assert.equal(run(f, 3, 9), true);
});
