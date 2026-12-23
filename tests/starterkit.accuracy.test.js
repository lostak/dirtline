// A new rider's first kit (src/progress.js starterKit)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GEAR, starterKit } from '../src/progress.js';

test('a starter kit is free gear only, never a jersey in the frame\'s colour, and two friends seldom match', () => {
  const seen = new Map(); let a = 1; const rnd = () => (a = (a * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 6000; i++) { const k = starterKit(rnd); for (const kind of ['frame', 'jersey', 'helmet']) assert.ok(GEAR[kind].find((g) => g.id === k[kind]).free, `${kind} ${k[kind]}`); assert.notEqual(k.frame, k.jersey); const s = Object.values(k).join(); seen.set(s, (seen.get(s) || 0) + 1); }
  assert.ok(seen.size > 50, `${seen.size} kits`); assert.ok(Math.max(...seen.values()) / 6000 < 0.04, 'no kit is common');
  for (const edge of [0, 0.999999999, 1]) assert.ok(starterKit(() => edge).jersey);
});

test('only a device with no settings gets one: riders who have ridden before keep their look', () => {
  const m = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'), i = m.indexOf('JSON.stringify(starterKit())');
  assert.ok(m.slice(0, i).endsWith("if (!localStorage.getItem('dirtline:settings')) localStorage.setItem('dirtline:settings', ")); assert.ok(i < m.indexOf('const settings = Object.assign(')); assert.equal(m.split('starterKit(').length, 2);
});
