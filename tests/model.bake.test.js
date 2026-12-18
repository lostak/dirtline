// The baked rider keeps every gear colour the garage can pick, and stays within its mesh budget.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRider } from '../src/model.js';

const colours = (root) => {
  const out = new Map();
  root.traverse((o) => { if (o.isMesh) { const h = '#' + o.material.color.getHexString(); out.set(h, (out.get(h) || 0) + 1); } });
  return out;
};

test('garage colours survive bake(): frame, jersey, helmet and rims all show on the built rider', () => {
  const pick = { frameColor: '#123456', jersey: '#abcdef', helmet: '#fedcba', rims: '#ff0011' };
  const c = colours(buildRider(pick));
  for (const [k, v] of Object.entries(pick)) assert.ok(c.has(v), `${k} ${v} missing after bake`);
  // both wheels carry the rim colour (one merged mesh each, at least)
  assert.ok(c.get('#ff0011') >= 2, 'rim colour on both wheels');
});

test('baked rider stays at or under 46 meshes', () => {
  let n = 0; buildRider().traverse((o) => { if (o.isMesh) n++; });
  assert.ok(n <= 46, `rider has ${n} meshes`);
});
