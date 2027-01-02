// One way to say a measure, in the rider's own units; the trophies' texts too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measure, scaleBar, wordsIn } from '../src/measure.js';
import { ACH } from '../src/progress.js';
import { SAYS } from '../src/drawn.js';
import { FEATURED } from '../src/spots.js';
test('numbers, both ways', () => {
  for (const [v, f, m, i] of [[1000, 'm', '1,000 m', '3,281 ft'], [25000, 'km', '25 km', '16 mi'], [1500, 'km', '1.5 km', '0.9 mi'], [50 / 3.6, 'kmh', '50 km/h', '31 mph'], [2.55, 's', '2.5 s', '2.5 s'], [60, 's', '60 s', '60 s'], [600, 's', '10 min', '10 min'], [1234.9, undefined, '1,234', '1,234']]) { assert.equal(measure(v, f), m); assert.equal(measure(v, f, true), i); }
});
test('a text keeps its other numbers and words', () => {
  assert.equal(wordsIn('Descend 1,000 m', true), 'Descend 3,281 ft'); assert.equal(wordsIn('Hit 50 km/h', true), 'Hit 31 mph'); assert.equal(wordsIn('Ride 25 km', true), 'Ride 16 mi'); assert.equal(wordsIn('Spend 10 minutes, 3 more', true), 'Spend 10 minutes, 3 more'); assert.equal(wordsIn('Descend 1,000 m', false), 'Descend 1,000 m');
});
test('no trophy speaks of metres to a rider in feet, and its text says the number its bar counts to', () => {
  let n = 0; for (const a of ACH) { const t = wordsIn(a.desc, true); assert.ok(!/\d (m|km|km\/h)\b/.test(t), t); if (t === a.desc) continue; n++; if (['m', 'km', 'kmh'].includes(a.fmt)) assert.ok(t.includes(measure(a.goal, a.fmt, true)), `${t} / ${measure(a.goal, a.fmt, true)}`); }
  assert.ok(n >= 5, `${n} have a measure`);
});
test('nor what the drawing board and the cards of the mountains say', () => {
  for (const t of [...Object.values(SAYS), ...FEATURED.map((s) => s.blurb)]) assert.ok(!/\d (m|km|km\/h)\b/.test(wordsIn(t, true)), t);
  assert.equal(wordsIn(SAYS.short, true), 'A little longer: a trail starts at 492 ft.'); assert.equal(wordsIn(SAYS.long, true), 'That is over 2.5 mi. Make it a little shorter.');
});
test('the scale bar of the trail map is as long as it says, and wide enough to read', () => {
  const M = (t) => { const [n, u] = t.replace(',', '').replace('½', '0.5').split(' '); return Number(n) * { m: 1, km: 1000, ft: 0.3048, mi: 1609.344 }[u]; };
  for (const us of [false, true]) for (let s = 0.04; s < 3; s *= 1.2) { const b = scaleBar(s, us); assert.ok(Math.abs(M(b.text) - b.m) < 1e-6, b.text); assert.equal(/ft|mi/.test(b.text), us); const w = b.m * s; assert.ok(w > 70 && w < 230 || b.m === (us ? 200 * 0.3048 : 50) || b.text.startsWith('2 '), `${b.text} ${w} px`); }
});
