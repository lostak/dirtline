// The low ledges on the red desert's slopes (src/ledges.js): level beds, a dark lip under a pale top, none on flats, at the rider's feet or far away
import test from 'node:test';
import assert from 'node:assert/strict';
import { LEDGE, LEDGE_MAP, bedsUp, ledgeAt } from '../src/ledges.js';
import { MESA } from '../src/cliff.js';

test('a bed, going up it: soil, a dark lip, a pale top, and soil again where the next begins', () => {
  const at = (fr) => ledgeAt(fr, 1); assert.equal(at(0.3).rock, 0); const lip = at((LEDGE.FACE[0] + LEDGE.FACE[1]) / 2), top = at(LEDGE.FACE[1] + 0.06);
  assert.equal(lip.rock, 1); assert.ok(lip.light < 0.6 && top.light > 1.3 && top.rock > 0.9); assert.ok(at(0.999).rock < 0.9, 'it thins out uphill'); assert.equal(ledgeAt(LEDGE.FACE[1] + 0.06, 0).rock, 0, 'nothing where the bed is under the soil');
  let stone = 0; for (let i = 0; i < 1000; i++) stone += at(i / 1000).rock / 1000; assert.ok(stone > 0.25 && stone < 0.5, `${stone}: most of a slope stays soil`);
});
test('low ledges, many to one of the cliffs\' layers, with lips a rider would step up rather than climb', () => {
  const lip = LEDGE.STEP * (LEDGE.FACE[1] - LEDGE.FACE[0]); assert.ok(lip > 0.4 && lip < 1.2, `${lip} m`); assert.ok(MESA.LAYER / LEDGE.STEP > 8);
});
test('it costs one comparison outside red rock country, and no picture channel more', () => {
  assert.match(LEDGE_MAP.trim(), /^if \(mesa > 0\.05\) \{/); assert.doesNotMatch(LEDGE_MAP, /uniform|varying|discard|Map(?<!detailMap)\b/); assert.match(LEDGE_MAP, /\(1\.0 - steep\)/, 'cliffs keep their own rock');
});
test('no two ledges are as far apart, but one is always above the other, and the shader counts them the same way', () => {
  const at = []; let was = bedsUp(1000), last = 1000; for (let y = 1000; y < 1400; y += 0.05) { const b = bedsUp(y); assert.ok(b >= was - 1e-9, `${y}: it goes down again`); if (Math.floor(b) !== Math.floor(was)) { at.push(y - last); last = y; } was = b; }
  at.shift(); assert.ok(Math.min(...at) < LEDGE.STEP * 0.75 && Math.max(...at) > LEDGE.STEP * 1.5, `${Math.min(...at)} .. ${Math.max(...at)}`); assert.ok(Math.abs(at.reduce((a, b) => a + b, 0) / at.length - LEDGE.STEP) < 0.4, 'as many as before');
  for (const u of LEDGE.UNEVEN) assert.ok(LEDGE_MAP.includes(u.toFixed(4)));
});
