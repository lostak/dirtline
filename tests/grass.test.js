// Grass under the forest (src/grass.js): where the imagery shows tree canopy, tufts thin out toward UNDER of
// the open-meadow count and turn toward the needle-duff colour; open ground keeps its full meadow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Grass, UNDER } from '../src/grass.js';

const fakeWorld = (canopy) => ({
  tintAt: () => [96, 120, 60],
  terrain: { has: () => true },
  normal: () => ({ x: 0, y: 1, z: 0 }),
  index: { nearest: () => null },
  features: null,
  ground: () => 100,
  canopyAt: (x, z) => canopy(x, z),
});
const build = (canopy, n = 6) => {
  const g = new Grass({ add() {}, remove() {} });
  g.q = { R: 32, S: 0.46 };
  let tufts = 0, green = 0, red = 0;
  for (let ci = 0; ci < n; ci++) for (let cj = 0; cj < n; cj++) {
    const c = g.buildChunk(fakeWorld(canopy), ci, cj);
    tufts += c.n; for (let k = 0; k < c.n; k++) { red += c.col[3 * k]; green += c.col[3 * k + 1]; }
  }
  return { tufts, g: green / tufts, r: red / tufts };
};

test('full canopy leaves UNDER of the open-ground tufts; half canopy about halfway', () => {
  const open = build(() => 0), full = build(() => 1), half = build(() => 0.5), none = build(() => undefined);
  assert.ok(open.tufts > 5000, `open ground ${open.tufts} tufts`);
  assert.equal(none.tufts, open.tufts, 'no canopy data yet: plain meadow');
  const share = full.tufts / open.tufts, mid = half.tufts / open.tufts;
  assert.ok(Math.abs(share - UNDER) < 0.03, `full canopy keeps ${share.toFixed(3)} (UNDER ${UNDER})`);
  assert.ok(Math.abs(mid - (1 - 0.5 * (1 - UNDER))) < 0.03, `half canopy keeps ${mid.toFixed(3)}`);
});

test('tufts under canopy are darker and browner (duff), open ones keep the imagery tint', () => {
  const open = build(() => 0), full = build(() => 1);
  assert.ok(full.g < open.g * 0.6, `green ${full.g.toFixed(3)} vs ${open.g.toFixed(3)}`);
  assert.ok(full.r / full.g > open.r / open.g, 'shifted toward brown');
});

test('the canopy edge is honoured tuft by tuft', () => {
  const g = new Grass({ add() {}, remove() {} });
  g.q = { R: 32, S: 0.46 };
  const c = g.buildChunk(fakeWorld((x) => (x < 8 ? 1 : 0)), 0, 0);
  let left = 0, right = 0;
  for (let k = 0; k < c.n; k++) { if (c.mat[16 * k + 12] < 8) left++; else right++; }
  assert.ok(left < right * UNDER * 1.6 && left > 0, `forest side ${left}, meadow side ${right}`);
});

test('no tufts on water', () => {
  const g = new Grass({ add() {}, remove() {} });
  g.q = { R: 32, S: 0.46 };
  const c = g.buildChunk({ ...fakeWorld(() => 0), wet: (x) => x < 8 }, 0, 0);
  assert.ok(c.n > 300);
  for (let k = 0; k < c.n; k++) assert.ok(c.mat[16 * k + 12] >= 8, 'tuft on the lake');
});
