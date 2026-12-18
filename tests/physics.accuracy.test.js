// Bike physics accuracy at a fixed 1/120 s step, against hand-worked numbers from the model in bike.js:
// mass 95 kg, g 9.81, rolling 0.012·g, drag ½·1.2·CdA·v² (CdA 0.52), pedal power 330 W (force cap 230 N),
// brakes 0.78·g·grip, hop pop 2.0 + 1.8·charge m/s.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newBike, step, placeBike, crash, G, TUNING } from '../src/bike.js';
import { TestTerrain } from '../src/terrain.js';

const NONE = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
const DT = 1 / 120;
const surface = () => ({ grip: 1, roll: 0.012, onTrail: false, dir: null, dist: 99 });
const flat = () => { const w = new TestTerrain(() => 0); w.surface = surface; return w; };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b} (±${tol})`);
const runN = (w, b, n, inp) => { const evs = []; for (let i = 0; i < n; i++) evs.push(...step(w, b, { ...NONE, ...(typeof inp === 'function' ? inp(i) : inp) }, DT)); return evs; };

test('gravity constant', () => assert.equal(G, 9.81));

test('pedalling on the flat settles where 330 W balances rolling + drag (≈ 9.02 m/s)', () => {
  // 330/u = 0.012·9.81·95 + ½·1.2·0.52·u²  → solve by bisection
  let lo = 1, hi = 17;
  for (let i = 0; i < 60; i++) { const u = (lo + hi) / 2; if (330 / u > 0.012 * 9.81 * 95 + 0.312 * u * u) lo = u; else hi = u; }
  const w = flat(), b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0);
  runN(w, b, 120 * 60, { pedal: 1 });
  near(b.speed, lo, 0.02, 'cruising speed');
  near(lo, 9.022, 0.001);
  near(b.p.x, 0, 1e-9, 'rides dead straight');
});

test('braking from 12 m/s stops in the closed-form time (≈ 1.514 s)', () => {
  // dv/dt = −(a + k·v²), a = 0.78·g + 0.012·g, k = 0.312/95 → t = atan(v0·√(k/a)) / √(a·k)
  const a = 0.78 * 9.81 + 0.012 * 9.81, k = 0.312 / 95;
  const t = Math.atan(12 * Math.sqrt(k / a)) / Math.sqrt(a * k);
  const w = flat(), b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0);
  b.v = { x: 0, y: 0, z: -12 };
  let n = 0; while (Math.hypot(b.v.x, b.v.z) > 0 && n < 1000) { step(w, b, { ...NONE, brake: 1 }, DT); n++; }
  near(n * DT, t, 2 * DT, 'stopping time');
  // stopping distance ≈ ∫v dt: a little under v0²/(2·7.77) = 9.27 m
  assert.ok(-b.p.z > 8.8 && -b.p.z < 9.3, `stopped after ${-b.p.z} m`);
});

test('rolling down a 20% grade accelerates at g·sinθ − roll·g·cosθ (1.8085 m/s²)', () => {
  const w = new TestTerrain((x, z) => z * 0.2); w.surface = surface;
  const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0);
  runN(w, b, 60, {});
  const c = 1 / Math.sqrt(1.04), s = 0.2 * c;
  near(b.speed, (9.81 * s - 0.012 * 9.81 * c) * 0.5, 0.002, 'speed after 0.5 s');
  assert.ok(b.p.z < 0, 'went downhill (north)');
});

test('a full hop from standstill: 3.8 m/s pop, ≈ 0.77 m up, ≈ 0.78 s of air, perfect landing', () => {
  const w = flat(), b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0);
  const evs = runN(w, b, 300, (i) => ({ hop: i < 60 }));       // 0.5 s of load at 2.4/s → charge 1
  assert.deepEqual(evs.map((e) => e.type), ['hop', 'land']);
  const land = evs[1];
  // takeoff step lifts 0.02 m + 3.8·dt, then the Euler apex v²/2g − v·dt/2: total v²/2g + v·dt/2 + 0.02 ≈ 0.772 m
  near(land.height, 3.8 ** 2 / (2 * 9.81) + 3.8 * DT / 2 + 0.02, 0.003, 'height');
  near(land.airtime, 2 * 3.8 / 9.81 + 0.0086, 0.01, 'airtime');
  assert.equal(land.quality, 'perfect');
  assert.equal(land.spins, 0);
  assert.equal(land.flips, 0);
  assert.equal(b.crashed, 0);
});

test('landing quality bands: perfect / clean / sketchy / crash by impact', () => {
  // auto-level off so the bike stays level and only the impact decides
  const was = TUNING.autoLevel; TUNING.autoLevel = 0;
  try { qualityBands(); } finally { TUNING.autoLevel = was; }
});
function qualityBands() {
  const drop = (y, vz = -6) => {
    const w = flat(), b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0);
    b.v = { x: 0, y: 0, z: vz }; b.grounded = false; b.p.y = y;
    b.air = { t: 0, spin: 0, flip: 0, whip: 0, whipMax: 0, y0: y, maxY: y, hop: false, pitchV: 0 };
    return runN(w, b, 400, {}).find((e) => e.type === 'land' || e.type === 'crash');
  };
  // impact ≈ √(2·g·y): 1.5 m → 5.4 (perfect, < 6.5); 3 m → 7.7 (clean, < 8.5); 4.5 m → 9.4 (sketchy); 7 m → 11.7 (crash, > 11)
  assert.equal(drop(1.5).quality, 'perfect');
  assert.equal(drop(3).quality, 'clean');
  assert.equal(drop(4.5).quality, 'sketchy');
  const c = drop(7);
  assert.equal(c.type, 'crash');
  assert.equal(c.why, 'Too hard a landing');
  near(drop(3).impact, Math.sqrt(2 * 9.81 * 3), 0.1, 'impact ≈ √(2gh)');
}

test('a crash lasts 2 s, then respawns at a safe spot from before it, at rest', () => {
  const w = flat(), b = newBike(0, 0, 0, 0); placeBike(w, b, 5, 7, 0);
  b.v = { x: 0, y: 0, z: -8 };
  runN(w, b, 240, {});                       // 2 s of riding: a safe spot every 0.5 s
  const safe = b.safe.map((p) => p.z);
  const ev = []; crash(b, ev, 'test', 0);
  assert.deepEqual(ev, [{ type: 'crash', why: 'test', impact: 0 }]);
  let n = 0, out = [];
  while (!out.some((e) => e.type === 'respawn') && n < 1000) { out = step(w, b, NONE, DT); n++; }
  near(n * DT, 2, DT + 1e-9, 'crash time');
  assert.equal(b.crashed, 0);
  assert.deepEqual(b.v, { x: 0, y: 0, z: 0 });
  assert.equal(b.p.z, safe[safe.length - 4], 'four safe spots back (about 2 s before the crash)');
});

test('determinism: the same inputs give bit-identical state and events', () => {
  const script = (i) => ({ pedal: i < 400 ? 1 : 0, steer: i > 200 && i < 260 ? 0.6 : 0, hop: i > 420 && i < 470, brake: i > 700 ? 0.5 : 0 });
  const go = () => {
    const w = new TestTerrain((x, z) => z * 0.05 + Math.sin(x / 7) * 0.3); w.surface = surface;
    const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0);
    const evs = runN(w, b, 900, script);
    return JSON.stringify({ b, evs });
  };
  assert.equal(go(), go());
});

test('golden run on a rolling hillside: pinned end state', () => {
  // Pinned from the current tuning. If you retune bike physics on purpose, update these numbers in the same PR.
  const w = new TestTerrain((x, z) => z * 0.05 + Math.sin(x / 7) * 0.3); w.surface = surface;
  const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0);
  const evs = runN(w, b, 900, (i) => ({ pedal: i < 400 ? 1 : 0, steer: i > 200 && i < 260 ? 0.6 : 0, hop: i > 420 && i < 470, brake: i > 700 ? 0.5 : 0 }));
  assert.deepEqual(evs.map((e) => e.type), GOLDEN.events);
  near(b.p.x, GOLDEN.x, 1e-6, 'x'); near(b.p.z, GOLDEN.z, 1e-6, 'z'); near(b.speed, GOLDEN.speed, 1e-6, 'speed');
  near(b.stats.dist, GOLDEN.dist, 1e-6, 'distance');
});
const GOLDEN = { events: ['hop', 'land'], x: 9.035705576366434, z: -24.926709861372828, speed: 0.010889710817071362, dist: 27.173988989603284 };
