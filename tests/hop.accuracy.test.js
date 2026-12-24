// Where a tap on the trail map puts you (src/hop.js), and what a tap on the map means (src/trailmap.js pickAt).
import test from 'node:test';
import assert from 'node:assert/strict';
import { landing, roomAt, facing, grade, HOP } from '../src/hop.js';
import { pickAt } from '../src/trailmap.js';
import { funWorld } from './funrider.js';
import { FUN } from '../src/funmaps.js';
import { newBike, placeBike, step, forwardOf } from '../src/bike.js';

const OFF = { onTrail: false, dir: null, dist: 99 };
const made = (o = {}) => ({ height: () => 0, surface: () => OFF, treeHit: () => false, buildings: { inside: () => false }, ...o });
const far = (a, x, z) => Math.hypot(a.x - x, a.z - z);

test('open ground: exactly where you tapped, facing down the hill, or as you were on the flat', () => {
  assert.deepEqual(landing(made(), 12, -30, { yaw: 1.2 }), { x: 12, z: -30, yaw: 1.2 });
  for (const [sx, sz] of [[0.2, 0], [-0.2, 0], [0, 0.2], [0.1, -0.15]]) {
    const w = made({ height: (x, z) => x * sx + z * sz }), a = landing(w, 5, 5), f = forwardOf(a.yaw), L = Math.hypot(sx, sz);
    assert.ok(f.x * -sx / L + f.z * -sz / L > 0.999, `down a ${sx}, ${sz} slope`);
  }
});
test('a lake: its shore. A house: beside it. A tree: clear of it. A cliff: off it. Only water: nowhere', () => {
  const lake = made({ surface: (x, z) => (Math.hypot(x, z) < 200 ? { ...OFF, deep: 2 } : OFF) }), a = landing(lake, 150, 0); assert.ok(far(a, 0, 0) >= 200 && far(a, 150, 0) < 60, JSON.stringify(a));
  assert.ok(landing(lake, 0, 0), 'even from the middle');
  const house = made({ buildings: { inside: (x, z) => Math.abs(x) < 8 && Math.abs(z) < 8 } }), h = landing(house, 6, 0); assert.ok(h.x > 9 && h.x < 13, JSON.stringify(h));
  const wood = made({ treeHit: (x, y, z) => Math.hypot(((x % 6) + 6) % 6 - 3, ((z % 6) + 6) % 6 - 3) < 0.6 }), t = landing(wood, 3, 3); assert.ok(Math.hypot(t.x - 3, t.z - 3) >= 1.5 && far(t, 3, 3) < 5);
  for (let d = 1; d <= 3; d++) assert.ok(!wood.treeHit(t.x - Math.sin(t.yaw) * d, 1, t.z - Math.cos(t.yaw) * d), 'no trunk right in front');
  const cliff = made({ height: (x) => (Math.abs(x) < 20 ? x * 3 : Math.sign(x) * 60) }), c = landing(cliff, 5, 0); assert.ok(Math.abs(c.x) > 19 && grade(cliff, c.x, c.z) <= HOP.STEEP);
  assert.equal(landing(made({ surface: () => ({ ...OFF, deep: 3 }) }), 0, 0), null);
});
test('never past the edge of the riding area', () => {
  const w = made({ surface: (x) => (x > 80 ? OFF : { ...OFF, deep: 1 }) }), a = landing(w, 70, 0, { limit: 100 }); assert.ok(Math.hypot(a.x, a.z) <= 100 && a.x > 80);
  assert.equal(landing(w, 70, 0, { limit: 80 }), null);
});
test('anywhere on every fun map: close by, on ground you can stand on; on a trail you face down it and roll', () => {
  for (const m of FUN) {
    const w = funWorld(m); w.buildings = null; let n = 0;
    for (const t of w.trails) for (const k of [0.2, 0.5, 0.8]) {
      const i = Math.floor(t.pts.length * k), p = t.pts[i], a = landing(w, p.x, p.z); n++;
      assert.ok(a && far(a, p.x, p.z) < 15, `${m.name} ${t.name} ${k}: ${a && far(a, p.x, p.z).toFixed(1)} m off`); assert.ok(roomAt(w, a.x, a.z));
      const s = w.surface(a.x, a.z); if (!s.onTrail) continue;
      const f = forwardOf(a.yaw); assert.ok(Math.abs(f.x * s.dir.x + f.z * s.dir.z) > 0.999, 'along the trail'); assert.ok(w.height(a.x + f.x * 8, a.z + f.z * 8) <= w.height(a.x - f.x * 8, a.z - f.z * 8), 'down it');
      const b = newBike(0, 0, 0, 0), no = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false }; placeBike(w, b, a.x, a.z, a.yaw);
      for (let q = 0; q < 60; q++) step(w, b, no, 1 / 120); assert.equal(b.crashed, 0, `${m.name} ${t.name}: half a second on, still riding`);
    }
    assert.ok(n >= 3);
  }
});
test('faces the way you were on flat ground, turned aside for a wall in front', () => {
  const w = made({ buildings: { inside: (x, z) => z < -2 } }); assert.equal(facing(w, 0, 20, 0), 0); const y = facing(w, 0, 0, 0); assert.ok(-Math.cos(y) * 5 > -2, `turned to ${y}`);
});
test('a tap on a trail knows where on it you tapped', () => {
  const t = { id: 't', kind: 'mtb', pts: [{ x: 0, z: 0 }, { x: 100, z: 0 }, { x: 100, z: 100 }] }, p = pickAt([t], [], 40, 9, 16);
  assert.equal(p.item, t); assert.ok(Math.abs(p.x - 40) < 1e-9 && Math.abs(p.z) < 1e-9); assert.equal(pickAt([t], [], 40, 30, 16), null);
});
