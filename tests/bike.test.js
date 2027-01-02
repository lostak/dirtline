import test from 'node:test';
import assert from 'node:assert/strict';
import { newBike, step, placeBike, forwardOf } from '../src/bike.js';
import { TestTerrain } from '../src/terrain.js';
import { FeatureIndex } from '../src/trails.js';

const NONE = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
const run = (w, b, inp, secs, dt = 1 / 120) => { const evs = []; for (let t = 0; t < secs; t += dt) evs.push(...step(w, b, { ...NONE, ...inp }, dt)); return evs; };
const surface = () => ({ grip: 1, roll: 0.012, onTrail: false, dir: null, dist: 99 });

test('rolls downhill and speeds up', () => {
  // slope falling toward north (-z): height rises with z
  const w = new TestTerrain((x, z) => z * 0.2); w.surface = surface;
  const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0);
  run(w, b, {}, 4);
  assert.ok(b.speed > 6, `speed ${b.speed}`);
  assert.ok(b.p.z < -10, `moved north ${b.p.z}`);
  assert.ok(Math.abs(b.p.y - w.height(b.p.x, b.p.z)) < 0.05, 'stays on the ground');
});

test('pedalling on the flat settles at a realistic cruising speed', () => {
  const w = new TestTerrain(() => 0); w.surface = surface;
  const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0);
  run(w, b, { pedal: 1 }, 20);
  assert.ok(b.speed > 6 && b.speed < 14, `speed ${b.speed}`);
});

test('brakes stop the bike', () => {
  const w = new TestTerrain(() => 0); w.surface = surface;
  const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0);
  b.v = { x: 0, y: 0, z: -12 };
  run(w, b, { brake: 1 }, 3);
  assert.ok(b.speed < 0.2, `speed ${b.speed}`);
});

test('steering right turns the bike right (clockwise from above)', () => {
  const w = new TestTerrain(() => 0); w.surface = surface;
  const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0);
  b.v = { x: 0, y: 0, z: -8 };
  run(w, b, { steer: 1, pedal: 0.5 }, 0.8);
  assert.ok(b.p.x > 0.5, `went east ${b.p.x}`);
});

test('a hop leaves the ground and lands', () => {
  const w = new TestTerrain(() => 0); w.surface = surface;
  const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0);
  b.v = { x: 0, y: 0, z: -6 };
  run(w, b, { hop: true }, 0.4);
  const evs = run(w, b, {}, 0.05);
  assert.ok(evs.some((e) => e.type === 'hop'));
  assert.equal(b.grounded, false);
  const after = run(w, b, {}, 2);
  assert.ok(after.some((e) => e.type === 'land'), JSON.stringify(after));
  assert.equal(b.crashed, 0);
});

test('a tabletop launches the bike and it lands clean with auto-level', () => {
  const feats = new FeatureIndex([{ kind: 'table', h: 1.6, ramp: 4, len: 13, halfW: 1.4, x: 0, z: -30, dx: 0, dz: -1 }]);
  const w = new TestTerrain(() => 0); w.surface = surface; w.features = feats;
  const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0);
  b.v = { x: 0, y: 0, z: -11 };
  const evs = run(w, b, { pedal: 0.3 }, 4);
  const launch = evs.find((e) => e.type === 'launch');
  const land = evs.find((e) => e.type === 'land');
  assert.ok(launch, 'launched off the kicker');
  assert.ok(land, 'landed');
  assert.ok(!evs.some((e) => e.type === 'crash'), JSON.stringify(evs.filter((e) => e.type === 'crash')));
  assert.ok(land.airtime > 0.25, `airtime ${land.airtime}`);
});

test('landing nose-high crashes, then respawns at a safe spot', () => {
  const w = new TestTerrain(() => 0); w.surface = surface;
  const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0);
  b.v = { x: 0, y: 0, z: -8 };
  run(w, b, {}, 1);
  b.grounded = false; b.air = { t: 0, spin: 0, flip: 0, whip: 0, whipMax: 0, y0: 3, maxY: 3, hop: false, pitchV: 0 };
  b.p.y = 3; b.pitch = 1.4; b.v.y = 0;
  const evs = run(w, b, { lean: -1 }, 1.5);
  assert.ok(evs.some((e) => e.type === 'crash'));
  const r = run(w, b, {}, 2.5);
  assert.ok(r.some((e) => e.type === 'respawn'));
  assert.equal(b.crashed, 0);
});

test('trail assist pulls the heading along the trail', () => {
  const w = new TestTerrain(() => 0);
  w.surface = (x, z) => ({ grip: 1, roll: 0.01, onTrail: true, dir: { x: 0.5, z: -0.866 }, dist: 0.2, cx: x, cz: z });
  const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0);
  b.v = { x: 0, y: 0, z: -6 };
  run(w, b, { pedal: 0.4 }, 2);
  const f = forwardOf(b.yaw);
  assert.ok(f.x > 0.4, `heading turned toward the trail: ${f.x.toFixed(2)}`);
});

// (W pedals on the ground and tips the nose down in the air: who simply kept it down went over the bars off nearly every big jump)
test('a pedal key held over the lip does not tip the nose down; let go and pushed again it does', () => {
  // off a jump 2.5 m high; lean(t): what is pushed t s after the lip. late: pictures that still say "pedalling" after it. Returns its pitch after 0.7 s
  const fly = (lean, late = 0) => {
    const w = new TestTerrain((x, z) => z * 0.14); w.surface = surface; w.features = new FeatureIndex([{ kind: 'table', h: 2.5, ramp: 4, land: 9, len: 17, halfW: 2, x: 0, z: -40, dx: 0, dz: -1, wood: 0, gap: 0, trail: 't' }]); const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, -28, 0); b.v = { x: 0, y: -1.8, z: -13 }; let up = 0;
    for (let t = 0; t < 3; t += 1 / 120) { const air = !b.grounded; if (air && b.air.t >= 0.7) return b.pitch; step(w, b, { ...NONE, pedal: !air || up++ < late ? 1 : 0, lean: air && up > late ? lean(b.air.t) : 0 }, 1 / 120); } throw new Error('never in the air');
  };
  const never = fly(() => 0), held = fly(() => 1), again = fly((t) => (t > 0.1 && t < 0.15 ? 0 : 1)); assert.ok(Math.abs(held - never) < 0.02, `held: ${held}, never: ${never}`); assert.ok(again < never - 1, `again: ${again}, never: ${never}`);
  assert.ok(Math.abs(fly(() => 1, 3) - never) < 0.02, 'the picture it took off in still says "pedalling": that is not letting go');
  assert.ok(fly(() => -1) > never + 1, 'a backflip starts from the lip');
});
