// Wet riding (Dec 19 2026, the Rain preset): the real physics on flat test ground, dry vs soaked. Wet packed dirt
// keeps ~82% of its grip, so braking from speed takes ~1/0.82 as far and the fastest a fixed corner holds drops by
// sqrt(0.82); roots and rock slabs lose the most; mud drags; dry riding is exactly what it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newBike, step, placeBike, WEATHER, wetSurface } from '../src/bike.js';
import { TestTerrain } from '../src/terrain.js';

const NONE = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
const DT = 1 / 120;
const flat = (surface) => { const w = new TestTerrain(() => 0); w.surface = surface; return w; };
const trail = (rough = 0.06) => () => ({ grip: 1.05, roll: 0.014, onTrail: true, rough, dir: null, dist: 0 });
function withWet(wet, fn) { const old = WEATHER.wet; WEATHER.wet = wet; try { return fn(); } finally { WEATHER.wet = old; } }

// distance to stop from v m/s, full brakes, straight
function stopDist(w, v) {
  const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0); b.v = { x: 0, y: 0, z: -v };
  for (let i = 0; i < 120 * 20 && Math.hypot(b.v.x, b.v.z) > 0.3; i++) step(w, b, { ...NONE, brake: 1 }, DT);
  return Math.hypot(b.p.x, b.p.z);
}
// coasting: speed lost over 4 s from 6 m/s (rolling resistance + air)
function coastLoss(w) {
  const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0); b.v = { x: 0, y: 0, z: -6 };
  for (let i = 0; i < 480; i++) step(w, b, NONE, DT);
  return 6 - Math.hypot(b.v.x, b.v.z);
}
// full lock at a steady speed: the sideways acceleration the tyres actually hold (m/s²)
function cornerGrip(w, v) {
  const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0); b.v = { x: 0, y: 0, z: -v };
  let worst = Infinity;
  for (let i = 0; i < 240; i++) {
    const sp = Math.hypot(b.v.x, b.v.z);
    step(w, b, { ...NONE, steer: 1, pedal: sp < v ? 1 : 0 }, DT);
    if (i > 120) worst = Math.min(worst, Math.abs(b.yawRate) * Math.hypot(b.v.x, b.v.z));
  }
  return worst;
}

test('dry riding is unchanged by the weather code (wet 0)', () => {
  assert.deepEqual(wetSurface({ grip: 1, onTrail: true }, 0), { grip: 1, roll: 1 });
  const w = flat(trail());
  const a = withWet(0, () => stopDist(w, 10)), b = withWet(0, () => stopDist(w, 10));
  assert.equal(a, b);
});

test('braking on a wet trail takes ~1/0.82 as far as dry', () => {
  const w = flat(trail());
  const dry = withWet(0, () => stopDist(w, 12)), wet = withWet(1, () => stopDist(w, 12));
  const k = wet / dry;
  assert.ok(k > 1.15 && k < 1.3, `wet ${wet.toFixed(1)} m vs dry ${dry.toFixed(1)} m (x${k.toFixed(2)})`);
  const half = withWet(0.5, () => stopDist(w, 12));
  assert.ok(half > dry && half < wet, 'damp is in between');
});

test('a wet corner holds less: the tyres give ~82% of the sideways grip', () => {
  const w = flat(trail());
  const dry = withWet(0, () => cornerGrip(w, 11)), wet = withWet(1, () => cornerGrip(w, 11));
  assert.ok(wet < dry * 0.9 && wet > dry * 0.7, `wet ${wet.toFixed(2)} vs dry ${dry.toFixed(2)} m/s²`);
});

test('wet roots and rock slabs are the slickest; pavement loses least; mud drags', () => {
  const smooth = wetSurface({ onTrail: true, rough: 0.06 }, 1), rocks = wetSurface({ onTrail: true, rough: 1 }, 1);
  const paved = wetSurface({ road: 'residential', paved: true }, 1), gravel = wetSurface({ road: 'track', paved: false }, 1);
  assert.ok(Math.abs(smooth.grip - 0.82) < 1e-9, `smooth trail ${smooth.grip}`);
  assert.ok(Math.abs(rocks.grip - 0.55) < 1e-9, `rock garden ${rocks.grip}`);
  assert.ok(Math.abs(paved.grip - 0.9) < 1e-9 && paved.roll === 1, 'pavement: a little less grip, no mud');
  assert.ok(gravel.grip > rocks.grip && gravel.grip < paved.grip);
  // braking on wet rock: longer still than on the wet smooth trail
  const rk = withWet(1, () => stopDist(flat(trail(1)), 12)), sm = withWet(1, () => stopDist(flat(trail(0.06)), 12));
  assert.ok(rk > sm * 1.25, `wet rock ${rk.toFixed(1)} m vs wet dirt ${sm.toFixed(1)} m`);
  // mud: coasting loses more speed
  const w = flat(trail());
  const dry = withWet(0, () => coastLoss(w)), wet = withWet(1, () => coastLoss(w));
  assert.ok(wet > dry * 1.1, `coasting 4 s loses ${wet.toFixed(2)} m/s wet vs ${dry.toFixed(2)} dry`);
});
