// Which jersey a friend is drawn in (src/kits.js): nobody looks like you or like each other while there are colours left.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Kits } from '../src/kits.js';
import { GEAR } from '../src/progress.js';

const FREE = GEAR.jersey.filter((g) => g.free).map((g) => g.id), R = (id, jersey = 'blue') => ({ id, jersey });
const show = (k, rs) => rs.map((r) => k.of(r));

test('a friend in your jersey gets another one; a friend in their own keeps it', () => {
  const k = new Kits(FREE), rs = [R('a'), R('b', 'red')]; k.deal('blue', rs);
  assert.ok(!['blue', 'red'].includes(k.of(rs[0])) && FREE.includes(k.of(rs[0]))); assert.equal(k.of(rs[1]), 'red');
});

test('up to five friends all differ from you and each other; past that they wear their own', () => {
  for (let n = 1; n <= FREE.length + 3; n++) { const k = new Kits(FREE), rs = Array.from({ length: n }, (_, i) => R('x' + i)); k.deal('blue', rs); const s = show(k, rs), want = Math.min(n, FREE.length - 1); assert.equal(new Set(s.filter((j) => j !== 'blue')).size, want); assert.equal(s.filter((j) => j === 'blue').length, n - want); }
});

test('a jersey that was earned is never swapped', () => {
  const k = new Kits(FREE), rs = [R('a', 'gold'), R('b', 'gold')]; k.deal('gold', rs); assert.deepEqual(show(k, rs), ['gold', 'gold']);
});

test('colours hold still as others come and go, and go back once the clash is over', () => {
  const k = new Kits(FREE), a = R('m'); k.deal('blue', [a]); const was = k.of(a);
  for (const others of [['a'], ['a', 'z'], ['z'], []]) { k.deal('blue', [a, ...others.map((o) => R(o))]); assert.equal(k.of(a), was); }
  k.deal('blue', [a, R('b', was)]); assert.notEqual(k.of(a), was); k.deal('black', [a]); assert.equal(k.of(a), 'blue');
});
