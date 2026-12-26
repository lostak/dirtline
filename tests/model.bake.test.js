// The rider keeps every gear colour the garage can pick, and stays within its mesh budget.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRider } from '../src/model.js';
import { LAMP_HALO } from '../src/softlight.js';

const colours = (root) => {
  const out = new Map();
  root.traverse((o) => { if (o.isMesh && o.material !== LAMP_HALO) { for (const c of o.material.userData.coats ? o.material.userData.coats.uCoat.value : [o.material.color]) { const h = '#' + c.getHexString(); out.set(h, (out.get(h) || 0) + 1); } } });
  return out;
};

test('garage colours all show: frame, jersey, helmet and rims, on the built rider', () => {
  const pick = { frameColor: '#123456', jersey: '#abcdef', helmet: '#fedcba', rims: '#ff0011' };
  const c = colours(buildRider(pick));
  for (const [k, v] of Object.entries(pick)) assert.ok(c.has(v), `${k} ${v} missing`);
});

test('a rider stays at or under 12 meshes', () => {
  let n = 0; buildRider().traverse((o) => { if (o.isMesh) n++; });
  assert.ok(n <= 12, `rider has ${n} meshes`);
});
