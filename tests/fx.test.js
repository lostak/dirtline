import test from 'node:test';
import assert from 'node:assert/strict';
import { Tracks } from '../src/fx.js';

const scene = { add() {} };
const flat = () => 100;

test('tyre tracks lay quads behind the wheel, skip teleports, and fade out', () => {
  const t = new Tracks(scene, 8, 10);
  t.lay(0, 0, flat, 0);                 // first point only anchors
  for (let z = 0.4; z <= 2.0; z += 0.4) t.lay(0, z, flat, 1);
  const laid = [...t.born].filter((b) => b > -1e8).length;
  assert.equal(laid, 5);
  assert.ok(Math.abs(t.pos[1] - 100.13) < 1e-4, 'marks sit just above the ground');
  t.lay(50, 50, flat, 1);               // a respawn: no 50 m streak across the map
  assert.equal([...t.born].filter((b) => b > -1e8).length, 5);
  t.update(0.3);
  assert.ok(t.col[3] > 0.5, 'a fresh skid mark is dark');
  t.update(11);
  assert.equal(t.col[3], 0, 'old marks are gone');
  for (let z = 0; z < 20; z += 0.4) t.lay(1, z, flat, 0);   // ring buffer wraps without growing
  assert.equal(t.born.length, 8);
});
