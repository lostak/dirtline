// Taps the browser loses (src/taps.js): every tap on a button presses it exactly once, whoever makes the click.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Taps, TAP } from '../src/taps.js';

function rig() {
  let t = 0; const q = [], b = (name) => ({ name, n: 0, click() { this.n++; } });
  const taps = new Taps((f, ms) => q.push({ f, at: t + ms }), () => t);
  const run = (ms) => { const end = t + ms; for (;;) { q.sort((a, c) => a.at - c.at); if (!q.length || q[0].at > end) break; const j = q.shift(); t = j.at; j.f(); } t = end; };
  return { taps, run, b, native: (el) => { if (taps.click(el)) el.n++; }, tap: (el, id = 1, ms = 60) => { taps.press(id, el, 10, 10, t); run(ms); return taps.lift(id, el, 11, 12, t); } };
}

test('the browser clicks: one press, whether at once or just before we would have', () => {
  for (const ms of [0, TAP.WAIT - 5]) { const r = rig(), a = r.b('a'); r.tap(a); r.run(ms); r.native(a); r.run(5000); assert.equal(a.n, 1); }
});

test('the browser makes no click: we do, once, within a tenth of a second', () => {
  const r = rig(), a = r.b('a'); r.tap(a); r.run(TAP.WAIT - 1); assert.equal(a.n, 0); r.run(2); assert.equal(a.n, 1); r.run(5000); assert.equal(a.n, 1);
  assert.ok(TAP.WAIT <= 100);
});

test("a slow frame: the browser's click turns up after ours and is dropped, but the next tap counts", () => {
  const r = rig(), a = r.b('a'); r.tap(a); r.run(700); r.native(a); assert.equal(a.n, 1);
  r.tap(a); r.native(a); r.run(1000); assert.equal(a.n, 2);
  r.tap(a); r.run(300); r.tap(a); r.native(a); r.run(1000); assert.equal(a.n, 4, 'two quick taps, the second by the browser');
});

test('a second finger taps while the first stays on the stick', () => {
  const r = rig(), a = r.b('a'); r.taps.press(1, null, 50, 300, 0); r.tap(a, 2); r.run(500); assert.equal(a.n, 1);
  assert.equal(r.taps.lift(1, null, 60, 250, 900), false);
});

test('no tap: a drag, a long press, a scroll, or a finger that came from or went somewhere else', () => {
  const r = rig(), a = r.b('a'), c = r.b('c');
  r.taps.press(1, a, 0, 0, 0); assert.equal(r.taps.lift(1, a, TAP.SLOP + 1, 0, 50), false);
  r.taps.press(1, a, 0, 0, 0); assert.equal(r.taps.lift(1, a, 0, 0, TAP.LONG + 1), false);
  r.taps.press(1, a, 0, 0, 0); r.taps.cancel(1); assert.equal(r.taps.lift(1, a, 0, 0, 50), false);
  r.taps.press(1, a, 0, 0, 0); assert.equal(r.taps.lift(1, c, 2, 0, 50), false);
  r.taps.press(1, null, 0, 0, 0); assert.equal(r.taps.lift(1, a, 0, 0, 50), false);
  r.run(3000); assert.equal(a.n + c.n, 0);
});

test('a button that is gone by then is not pressed', () => { const r = rig(), a = r.b('a'); r.tap(a); a.isConnected = false; r.run(1000); assert.equal(a.n, 0); });
