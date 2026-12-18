// Riding feel (Dec 18 2026): suspension, normal load, berms, pumping and air inertia, checked against
// hand-worked numbers from the model in bike.js at the game's fixed 1/120 s step.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newBike, step, placeBike, chatter, SUSP, PUMP, G } from '../src/bike.js';
import { TestTerrain } from '../src/terrain.js';
import { FeatureIndex } from '../src/trails.js';

const NONE = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
const DT = 1 / 120;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b} (±${tol})`);
const runN = (w, b, n, inp, each) => { const evs = []; for (let i = 0; i < n; i++) { evs.push(...step(w, b, { ...NONE, ...(typeof inp === 'function' ? inp(b, i) : inp) }, DT)); if (each) each(b, i); } return evs; };
const surf = (onTrail = true, roll = 0.012) => () => ({ grip: 1, roll, onTrail, dir: null, dist: 99 });
const world = (fn, s = surf()) => { const w = new TestTerrain(fn); w.surface = s; return w; };
const bikeAt = (w, vz = 0) => { const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0); b.v = { x: 0, y: 0, z: -vz }; return b; };

test('at rest on flat ground both springs sit exactly at sag (30% of 160 / 150 mm), load 1', () => {
  const w = world(() => 0), b = bikeAt(w);
  runN(w, b, 240, {});
  near(b.suspF, 0.16 * 0.3, 1e-9, 'fork'); near(b.suspR, 0.15 * 0.3, 1e-9, 'shock');
  near(b.susp, 0, 1e-9, 'mean minus sag'); assert.equal(b.load, 1);
});

test('braking dives the fork and unloads the shock to the weight-transfer equilibrium', () => {
  // decel ≥ 0.78·g → shift = a·1.1/(1.18·g) clamps at 0.6 → fork 0.048·(1 + 0.96), shock 0.045·(1 − 0.96)
  const w = world(() => 0), b = bikeAt(w, 12);
  runN(w, b, 90, { brake: 1 });
  near(b.suspF, 0.048 * 1.96, 0.004, 'fork dive');
  near(b.suspR, 0.045 * 0.04, 0.004, 'shock extends');
  assert.ok(b.brakeOn === 1, 'brakeOn reports the lever while moving');
});

test('the rear wheel meets a bump one wheelbase (1.18 m) after the front', () => {
  const w = world((x, z) => 0.12 * Math.exp(-(((z + 12) / 0.5) ** 2)), surf(true, 0));
  const b = bikeAt(w, 8);
  let tf = 0, tr = 0, mf = 0, mr = 0;
  runN(w, b, 300, (bb) => ({ pedal: bb.speed < 8 ? 1 : 0 }), (bb, i) => {
    if (bb.suspVF > mf) { mf = bb.suspVF; tf = i; }
    if (bb.suspVR > mr) { mr = bb.suspVR; tr = i; }
  });
  near((tr - tf) * DT, 1.18 / 8, 3 * DT, 'delay ≈ wheelbase / speed');
  assert.ok(mf > 0.3 && mr > 0.3, `both wheels kicked: ${mf}, ${mr}`);
});

test('drops: compression grows with height, never leaves the travel, and a 3 m drop to flat bottoms out', () => {
  const drop = (y) => {
    const w = world(() => 0), b = bikeAt(w, 6);
    b.grounded = false; b.p.y = y; b.air = { t: 0, spin: 0, flip: 0, whip: 0, whipMax: 0, y0: y, maxY: y, hop: false, pitchV: 0 };
    let maxF = 0, minF = 1;
    const evs = runN(w, b, 360, {}, (bb) => { maxF = Math.max(maxF, bb.suspF, bb.suspR); minF = Math.min(minF, bb.suspF, bb.suspR); });
    return { maxF, minF, bottom: evs.filter((e) => e.type === 'bottom') };
  };
  const a = drop(0.4), c = drop(1.2), d = drop(3);
  assert.ok(a.maxF < c.maxF && c.maxF <= d.maxF, `${a.maxF} < ${c.maxF} ≤ ${d.maxF}`);
  assert.equal(a.bottom.length, 0, 'a small drop stays in the travel');
  assert.ok(d.bottom.length >= 1 && d.bottom[0].speed > 0.9, 'big drop to flat bottoms out');
  for (const r of [a, c, d]) assert.ok(r.maxF <= SUSP.travelF + 1e-12 && r.minF >= 0, 'within the travel');
  // in the air the wheels hang: springs top out toward 0
});

test('berms: a 31° bank toward the inside holds (μ·g + g·sinφ)/v of yaw rate, off-camber (μ·g − g·sinφ)/v', () => {
  // full lock at 12 m/s: the steering asks for more than grip can give, so the yaw rate sits at the grip limit.
  // grip = min(1, n.y·1.15) on the bank, ×0.95 tyre, ×1.12 benched trail; the bank adds g·sinφ (φ = atan 0.6)
  const yaw = (bank) => {
    const w = world((x) => -bank * x * 0.6), b = bikeAt(w, 12);
    let yr = 0; runN(w, b, 48, { steer: 1 }, (bb, i) => { if (i === 47) yr = bb.yawRate; });
    return { yr, u: b.speed };
  };
  const ny = 1 / Math.sqrt(1.36), sinp = 0.6 / Math.sqrt(1.36), lim = (k) => G * 0.95 * 1.12 * Math.min(1, k * 1.15);
  const flat = yaw(0), berm = yaw(1), off = yaw(-1);
  near(flat.yr, lim(1) / flat.u, 0.03, 'flat');
  near(berm.yr, (lim(ny) + G * sinp) / berm.u, 0.04, 'berm');
  near(off.yr, (lim(ny) - G * sinp) / off.u, 0.04, 'off-camber');
  assert.ok(berm.yr > flat.yr * 1.35, `a berm carves ≥ 35% tighter: ${berm.yr} vs ${flat.yr}`);
});

test('load is 1 on any plane however you turn, > 1 in a compression and < 1 over a crest', () => {
  const w = world((x, z) => 0.3 * x + 0.2 * z), b = bikeAt(w, 8);
  let lo = 9, hi = -9; runN(w, b, 240, { steer: 0.7 }, (bb, i) => { if (i > 5) { lo = Math.min(lo, bb.load); hi = Math.max(hi, bb.load); } });
  near(lo, 1, 1e-6, 'plane min'); near(hi, 1, 1e-6, 'plane max');
  // a dip of radius R at speed v: load → 1 + v²/(g·R). Parabola h = z²/(2R), R = 40 m, through the bottom at ~8 m/s
  const R = 40, dip = world((x, z) => ((z + 20) ** 2) / (2 * R), surf(true, 0)), d = bikeAt(dip, 0);
  placeBike(dip, d, 0, 0, 0); d.v = { x: 0, y: 0, z: -6 };
  let atBottom = null; runN(dip, d, 600, {}, (bb) => { if (!atBottom && bb.p.z < -20) atBottom = { load: bb.load, v: bb.speed }; });
  near(atBottom.load, 1 + atBottom.v ** 2 / (G * R), 0.06, 'compression load');
});

test('pumping rollers: pushing in the compressions gains speed, pushing over the crests loses it, flat gains nothing', () => {
  const rollers = (policy) => {
    const w = world((x, z) => 0.4 * Math.cos((2 * Math.PI * z) / 8), surf(true, 0)), b = bikeAt(w, 7);
    runN(w, b, 480, (bb) => ({ trick: policy(bb) }));
    return 0.5 * b.speed ** 2 + G * b.p.y;            // energy per kg
  };
  const coast = rollers(() => false), right = rollers((b) => b.load > 1.05), wrong = rollers((b) => b.load < 0.95);
  assert.ok(right - coast > 5, `well-timed pumping adds > 5 J/kg in 4 s: ${right - coast}`);
  assert.ok(wrong < coast - 2, `badly timed pumping costs energy: ${wrong - coast}`);
  // the stroke's ceiling: per cycle ≤ g·stroke·(load swing)
  assert.ok(right - coast < 4 * G * PUMP.stroke * 2.5, 'bounded by the stroke');
  const flat = (p) => { const w = world(() => 0), b = bikeAt(w, 7); runN(w, b, 480, (bb, i) => ({ trick: p(i) })); return b.speed; };
  assert.equal(flat((i) => i % 60 < 30), flat(() => false), 'flat: bit-identical speed');
});

test('air: spins wind up over ~0.12 s; a trick key held from the ground does not whip until pressed again', () => {
  const w = world(() => 0), b = bikeAt(w, 6);
  b.grounded = false; b.p.y = 6; b.v.y = 4; b.air = { t: 0, spin: 0, flip: 0, whip: 0, whipMax: 0, y0: 6, maxY: 6, hop: false, pitchV: 0, spinV: 0, lock: true };
  runN(w, b, 1, { steer: 1, trick: true });
  near(b.air.spinV, 4.6 * (8 * DT), 1e-9, 'first step: 1/15 of full rate');
  runN(w, b, 30, { steer: 1, trick: true });
  assert.ok(b.air.spinV > 4.6 * 0.86, `after 0.25 s near full rate: ${b.air.spinV}`);
  assert.equal(b.air.whipMax, 0, 'held from the ground: no whip');
  runN(w, b, 2, { trick: false });
  runN(w, b, 40, { trick: true });
  assert.ok(b.air.whipMax > 0.8, 'pressed again: whips');
});

test('trail chatter: rougher ground shakes the suspension harder; chatter() slope is the derivative of its height', () => {
  for (const s of [0.3, 2.2, 7.9]) { const e = 1e-5; near(chatter(s, 0.03).d, (chatter(s + e, 0.03).h - chatter(s - e, 0.03).h) / (2 * e), 1e-6, `d at ${s}`); }
  const shake = (onTrail) => {
    const w = world(() => 0, surf(onTrail)), b = bikeAt(w, 8);
    let ss = 0, n = 0; runN(w, b, 360, (bb) => ({ pedal: bb.speed < 8 ? 1 : 0 }), (bb, i) => { if (i > 60) { ss += bb.suspVF ** 2; n++; } });
    return { rms: Math.sqrt(ss / n), rough: b.rough };
  };
  const on = shake(true), off = shake(false);
  assert.equal(on.rough, 0.15); assert.equal(off.rough, 0.6);
  assert.ok(off.rms > on.rms * 2.5, `off-trail shakes harder: ${off.rms} vs ${on.rms}`);
});

test('brake slide: full brake + full lock pivots the bike 1.1 rad/s faster than its path turns, and it slides sideways', () => {
  const go = (brake) => {
    const w = world(() => 0), b = bikeAt(w, 10);
    let yaw = 0; runN(w, b, 48, { steer: 1, brake }, (bb) => { yaw = bb.yaw; });
    const vh = Math.atan2(-b.v.x, -b.v.z);                    // heading of travel
    return { turned: -yaw, slip: Math.abs(Math.atan2(Math.sin(b.yaw - vh), Math.cos(b.yaw - vh))), speed: b.speed, skid: b.skid };
  };
  const steer = go(0), slide = go(1);
  assert.ok(slide.turned - steer.turned > 0.25, `pivots further: ${slide.turned} vs ${steer.turned}`);
  assert.ok(slide.slip > 0.15, `bike points across its path: ${slide.slip}`);
  assert.ok(slide.speed < steer.speed - 2, 'scrubs speed');
  assert.equal(slide.skid, 1);
  // a light brake (≤ 0.5) never slides
  const light = go(0.5); assert.ok(light.slip < 0.12, `light brake: ${light.slip}`);
});

import { blendPose } from '../src/bike.js';
test('render interpolation: halfway between steps, angles the short way round, never across a teleport', () => {
  const prev = { x: 0, y: 10, z: 0, yaw: 3.1, pitch: 0.1, lean: 0.2, wheel: 4 }, cur = { x: 0.1, y: 9.9, z: -0.2, yaw: -3.1, pitch: 0.2, lean: 0.4, wheel: 4.5 };
  const out = {};
  assert.equal(blendPose(prev, cur, 0.5, out), true);
  near(out.x, 0.05, 1e-12); near(out.y, 9.95, 1e-12); near(out.z, -0.1, 1e-12);
  near(Math.abs(Math.atan2(Math.sin(out.yaw), Math.cos(out.yaw))), Math.PI, 1e-9, 'yaw through ±π, not through 0');
  near(out.lean, 0.3, 1e-12); near(out.wheel, 4.25, 1e-12); near(out.pitch, 0.15, 1e-12);
  assert.equal(blendPose(prev, { ...cur, x: 50 }, 0.5, {}), false, 'teleport');
  assert.equal(blendPose(prev, cur, 0, {}), false); assert.equal(blendPose({ x: NaN }, cur, 0.5, {}), false);
});

test('scrub: steering hard off a kicker keeps the bike 30% lower and lays it over without spinning it', () => {
  const jump = (steer) => {
    const feats = new FeatureIndex([{ kind: 'table', h: 1.6, ramp: 4, len: 13, halfW: 1.4, x: 0, z: -30, dx: 0, dz: -1 }]);
    const w = world(() => 0); w.features = feats;
    const b = bikeAt(w, 11);
    let launchVy = null, maxLean = 0;
    const evs = runN(w, b, 480, (bb) => ({ pedal: 0.3, steer: (bb.grounded && bb.p.z < -27.2) || (!bb.grounded && bb.air.t < 0.3) ? steer : 0 }), (bb) => {
      if (!bb.grounded && launchVy == null) launchVy = bb.v.y;
      if (!bb.grounded && bb.air.t < 0.4) maxLean = Math.max(maxLean, Math.abs(bb.lean));
    });
    return { launchVy, maxLean, land: evs.find((e) => e.type === 'land'), crash: evs.find((e) => e.type === 'crash') };
  };
  const straight = jump(0), scrub = jump(1);
  assert.ok(straight.land && !straight.land.scrub, 'plain jump');
  assert.ok(scrub.land && scrub.land.scrub, 'scrub reported on landing');
  near(scrub.launchVy / straight.launchVy, 0.7, 0.08, 'pop');
  assert.ok(scrub.land.height < straight.land.height * 0.75, `lower: ${scrub.land.height} vs ${straight.land.height}`);
  assert.ok(scrub.maxLean > 0.6, `laid over: ${scrub.maxLean}`);
});
