// Smoothness (Bradley, Dec 18 2026: "make sure the games are smooth, angles aren't jerky", "the rider shouldn't
// snap sideways"). Rides the real physics (bike.js, 120 Hz) and the real chase camera rig (camrig.js) at a 60 Hz
// frame rate through turns, bumps, a steep sidehill, jumps, a crossed-up landing, a nose-high landing, a tree in
// the way, a crash and a respawn, and measures what's on screen frame by frame:
// - the rider's drawn heading and pitch: how far they turn in one frame;
// - the camera's view direction: angular speed (rad/s) and angular acceleration (rad/s²);
// - the camera's position: how far it moves in one frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newBike, step, placeBike, drawYaw, drawPitch, LAND_W } from '../src/bike.js';
import { ChaseRig, RIG, lineOfSight } from '../src/camrig.js';
import { TestTerrain } from '../src/terrain.js';
import { FeatureIndex } from '../src/trails.js';

const NONE = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
const DT = 1 / 120, FRAME = 1 / 60;
const H = { up: 2.7, back: 5.0, ahead: 8, lookY: 0.4 };   // main.js CAM_HEIGHT.mid
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const surf = () => ({ grip: 1, roll: 0.012, onTrail: true, dir: null, dist: 99 });

// ride for `secs` at 60 Hz (two physics steps a frame), the camera following; returns per-frame samples
function ride(world, b, secs, input, trees = []) {
  const sight = lineOfSight({ height: (x, z) => world.height(x, z), treeBlock: (x, y, z) => trees.some((t) => Math.hypot(x - t.x, z - t.z) < t.r && y < world.height(t.x, t.z) + t.h) });
  const env = { height: (x, z) => world.height(x, z), ...sight };
  const rig = new ChaseRig(), out = [], evs = [];
  for (let f = 0; f < secs * 60; f++) {
    for (let k = 0; k < 2; k++) {
      const e = step(world, b, { ...NONE, ...input(b, f * FRAME) }, DT);
      for (const ev of e) { evs.push({ ...ev, f, cut: ev.type === 'respawn' ? rig.respawn(b.p) : undefined }); if (ev.type === 'land') rig.kick(Math.min(3, ev.impact * 0.28)); }
    }
    const v = rig.update(FRAME, { p: b.p, v: b.v, yaw: drawYaw(b), grounded: b.grounded, airT: b.air ? b.air.t : 0, crashed: b.crashed > 0, yawRate: b.yawRate, lean: b.lean, H }, env);
    const dx = v.look.x - v.eye.x, dy = v.look.y - v.eye.y, dz = v.look.z - v.eye.z, L = Math.hypot(dx, dy, dz);
    out.push({ f, yaw: drawYaw(b), rawYaw: b.yaw, pitch: drawPitch(b), lean: b.lean, grounded: b.grounded, crashed: b.crashed > 0, eye: { ...v.eye }, dir: [dx / L, dy / L, dz / L], vel: Math.atan2(-b.v.x, -b.v.z), hs: Math.hypot(b.v.x, b.v.z) });
  }
  return { s: out, evs };
}
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
// camera: worst angular speed (rad/s) and angular acceleration (rad/s²) of the view direction, worst eye step (m)
function camStats(s, from = 1) {
  let rate = 0, acc = 0, move = 0;
  for (let i = Math.max(2, from); i < s.length; i++) {
    const w1 = angle(s[i - 1].dir, s[i].dir) / FRAME, w0 = angle(s[i - 2].dir, s[i - 1].dir) / FRAME;
    rate = Math.max(rate, w1); acc = Math.max(acc, Math.abs(w1 - w0) / FRAME);
    move = Math.max(move, Math.hypot(s[i].eye.x - s[i - 1].eye.x, s[i].eye.y - s[i - 1].eye.y, s[i].eye.z - s[i - 1].eye.z));
  }
  return { rate, acc, move };
}
const maxStep = (s, key, filter = () => true) => { let m = 0; for (let i = 1; i < s.length; i++) if (filter(s[i], s[i - 1])) m = Math.max(m, Math.abs(wrap(s[i][key] - s[i - 1][key]))); return m; };

// the limits on screen, per 60 Hz frame
// (lean: a full-lock flick from one turn to the other peaks just under 6° a frame)
const LIMIT = { yawFrame: 0.12, pitchFrame: 0.12, leanFrame: 0.1, camRate: RIG.maxTurn + 1e-6, camAcc: 40, camMove: 0.75 };

function kickerWorld(base = () => 0) {
  const w = new TestTerrain(base); w.surface = surf;
  w.features = new FeatureIndex([{ kind: 'table', h: 1.6, ramp: 4, len: 13, halfW: 1.4, x: 0, z: -30, dx: 0, dz: -1 }]);
  return w;
}
const bikeAt = (w, vz, x = 0, yaw = 0) => { const b = newBike(0, 0, 0, 0); placeBike(w, b, x, 0, yaw); b.v = { x: 0, y: 0, z: -vz }; return b; };

test('a crossed-up landing: physics turns the heading at once, the rider on screen turns ≤ 0.12 rad a frame and lines up in 0.3 s', () => {
  const w = kickerWorld(), b = bikeAt(w, 11);
  // spin the bars in the air until the bike is ~0.5 rad across its line, then hold it there
  const { s, evs } = ride(w, b, 4, (bb) => ({ pedal: 0.3, steer: !bb.grounded && bb.air && Math.abs(wrap(bb.yaw - Math.atan2(-bb.v.x, -bb.v.z))) < 0.5 ? 1 : 0 }));
  const land = evs.find((e) => e.type === 'land');
  assert.ok(land && !evs.some((e) => e.type === 'crash'), 'landed it');
  const i = land.f, before = s[i - 1];
  const across = Math.abs(wrap(before.rawYaw - before.vel));
  assert.ok(across > 0.35, `meaningful cross-up: ${across.toFixed(2)} rad`);
  assert.ok(Math.abs(wrap(s[i].rawYaw - before.rawYaw)) > 0.3, 'the physics heading jumps (what used to be drawn)');
  const drawn = maxStep(s.slice(i - 5, i + 40), 'yaw');
  assert.ok(drawn <= LIMIT.yawFrame, `drawn heading turns ${drawn.toFixed(3)} rad in a frame`);
  // lined up with the direction of travel ~0.3 s after touchdown (95%)
  const later = s[i + 18];
  assert.ok(Math.abs(wrap(later.yaw - later.rawYaw)) < across * 0.06, `still ${wrap(later.yaw - later.rawYaw).toFixed(3)} rad off at +0.3 s`);
  // and never overshoots (critically damped): the offset keeps its sign all the way in
  const sign = Math.sign(wrap(s[i].yaw - s[i].rawYaw));
  for (let k = i; k < i + 40; k++) assert.ok(Math.sign(wrap(s[k].yaw - s[k].rawYaw)) !== -sign || Math.abs(wrap(s[k].yaw - s[k].rawYaw)) < 1e-3, 'no overshoot');
  const c = camStats(s);
  assert.ok(c.rate <= LIMIT.camRate, `camera turns ${c.rate.toFixed(2)} rad/s`);
  assert.ok(c.acc <= LIMIT.camAcc, `camera angular acceleration ${c.acc.toFixed(1)} rad/s²`);
  assert.ok(c.move <= LIMIT.camMove, `camera moves ${c.move.toFixed(2)} m in a frame`);
});

test('a nose-high landing: the front wheel comes down on screen over ~0.25 s, ≤ 0.12 rad a frame', () => {
  const w = kickerWorld(), b = bikeAt(w, 11);
  const { s, evs } = ride(w, b, 4, (bb) => ({ pedal: 0.3, lean: !bb.grounded && bb.air && bb.air.t > 0.25 ? -1 : 0 }));
  const land = evs.find((e) => e.type === 'land');
  assert.ok(land && !evs.some((e) => e.type === 'crash'), 'landed it');
  const p = maxStep(s, 'pitch', (a, z) => a.grounded && z.grounded || a.f === land.f);
  assert.ok(p <= LIMIT.pitchFrame, `drawn pitch changes ${p.toFixed(3)} rad in a frame`);
  assert.ok(LAND_W >= 12 && LAND_W <= 30, 'ease fast enough to read as a slap-down, slow enough not to snap');
});

test('S-turns at speed over bumps and a steep sidehill: rider heading and camera stay smooth', () => {
  // a 35% sidehill with bumps every few metres
  const w = new TestTerrain((x, z) => -0.35 * x + 0.04 * z + 0.25 * Math.sin(z * 0.9) * Math.cos(x * 0.7)); w.surface = surf;
  const b = bikeAt(w, 9);
  const { s } = ride(w, b, 12, (bb, t) => ({ pedal: bb.speed < 12 ? 1 : 0, steer: Math.sin(t * 1.6) > 0.2 ? 1 : Math.sin(t * 1.6) < -0.2 ? -1 : 0 }));
  const y = maxStep(s, 'yaw', (a, z) => a.grounded && z.grounded);
  assert.ok(y <= LIMIT.yawFrame, `rider heading turns ${y.toFixed(3)} rad in a frame`);
  const l = maxStep(s, 'lean');
  assert.ok(l <= LIMIT.leanFrame, `rider lean changes ${l.toFixed(3)} rad in a frame`);
  const c = camStats(s);
  assert.ok(c.rate <= LIMIT.camRate, `camera turns ${c.rate.toFixed(2)} rad/s`);
  assert.ok(c.acc <= LIMIT.camAcc, `camera angular acceleration ${c.acc.toFixed(1)} rad/s²`);
  assert.ok(c.move <= LIMIT.camMove, `camera moves ${c.move.toFixed(2)} m in a frame`);
});

test('a tree between the rider and the camera: the camera moves out of the way on a curve, not a jump', () => {
  const w = new TestTerrain(() => 0); w.surface = surf;
  const b = bikeAt(w, 8);
  // the rider turns hard left past a row of trees: the chase camera swings behind them
  const trees = [{ x: 3, z: -14, r: 2.2, h: 9 }, { x: 4, z: -19, r: 2.2, h: 9 }, { x: 2, z: -24, r: 2.2, h: 9 }];
  const { s } = ride(w, b, 6, (bb, t) => ({ pedal: bb.speed < 9 ? 1 : 0, steer: t > 1.2 && t < 2.6 ? 1 : 0 }), trees);
  const c = camStats(s);
  assert.ok(c.rate <= LIMIT.camRate, `camera turns ${c.rate.toFixed(2)} rad/s`);
  assert.ok(c.acc <= LIMIT.camAcc, `camera angular acceleration ${c.acc.toFixed(1)} rad/s²`);
  assert.ok(c.move <= LIMIT.camMove, `camera moves ${c.move.toFixed(2)} m in a frame`);
});

test('a crash and the respawn after it: no snap in the camera, which glides back to the rider', () => {
  const w = kickerWorld(), b = bikeAt(w, 13);
  // land sideways: a crash, two seconds down, then the respawn a little way back up the trail
  const { s, evs } = ride(w, b, 7, (bb) => ({ pedal: bb.crashed ? 0 : 0.4, steer: !bb.grounded ? 1 : 0 }));
  assert.ok(evs.some((e) => e.type === 'crash'), 'crashed');
  const re = evs.find((e) => e.type === 'respawn');
  assert.ok(re, 'respawned');
  assert.equal(re.cut, false, 'close by: a glide, not a cut');
  const c = camStats(s);
  assert.ok(c.rate <= LIMIT.camRate, `camera turns ${c.rate.toFixed(2)} rad/s`);
  assert.ok(c.acc <= LIMIT.camAcc * 1.5, `camera angular acceleration ${c.acc.toFixed(1)} rad/s²`);
  // the glide back: the camera covers the gap in steps no bigger than a fast ride would make
  let glide = 0; for (let i = re.f; i < Math.min(s.length, re.f + 60); i++) glide = Math.max(glide, Math.hypot(s[i].eye.x - s[i - 1].eye.x, s[i].eye.z - s[i - 1].eye.z));
  assert.ok(glide < 1.5, `respawn glide step ${glide.toFixed(2)} m`);
  const back = s[s.length - 1], bp = b.p;
  assert.ok(Math.hypot(back.eye.x - bp.x, back.eye.z - bp.z) < 9, 'back behind the rider');
});

test('the view-turn and turn-acceleration caps hold whatever the inputs do (the rider teleporting sideways mid-ride)', () => {
  const w = new TestTerrain(() => 0); w.surface = surf;
  const env = { height: () => 0, blocked: () => false, clearSight: () => false };
  const rig = new ChaseRig(); let prev = null, worst = 0, w0 = 0, acc = 0;
  for (let f = 0; f < 120; f++) {
    const x = f === 60 ? 0 : f > 60 ? 25 : 0;   // a jump of 25 m sideways at frame 61
    const v = rig.update(FRAME, { p: { x, y: 0, z: -f * 0.2 }, v: { x: 0, y: 0, z: -12 }, yaw: 0, grounded: true, airT: 0, crashed: false, yawRate: 0, lean: 0, H }, env);
    const d = [v.look.x - v.eye.x, v.look.y - v.eye.y, v.look.z - v.eye.z], L = Math.hypot(...d), dir = d.map((q) => q / L);
    if (prev) { const w1 = angle(prev, dir) / FRAME; worst = Math.max(worst, w1); acc = Math.max(acc, Math.abs(w1 - w0) / FRAME); w0 = w1; }
    prev = dir;
  }
  assert.ok(worst <= RIG.maxTurn + 1e-6, `${worst.toFixed(2)} rad/s`);
  assert.ok(acc <= RIG.maxAcc * 1.05 + 1e-6, `angular acceleration ${acc.toFixed(1)} rad/s²`);
  assert.ok(worst > 1, `it did swing round (${worst.toFixed(2)} rad/s)`);
});

test('a scrub: laid over off the lip and stood back up on landing without a flick (lean ≤ 0.1 rad a frame)', () => {
  for (const dir of [1, -1]) {
    const w = kickerWorld(), b = bikeAt(w, 11);
    const { s, evs } = ride(w, b, 4, (bb) => ({ pedal: 0.3, steer: (bb.grounded && bb.p.z < -27.2) || (!bb.grounded && bb.air.t < 0.3) ? dir : 0 }));
    assert.ok(evs.some((e) => e.type === 'land' && e.scrub), 'scrubbed and landed');
    assert.ok(Math.max(...s.map((q) => Math.abs(q.lean))) > 0.6, 'laid right over');
    const l = maxStep(s, 'lean');
    assert.ok(l <= LIMIT.leanFrame, `lean changes ${l.toFixed(3)} rad in a frame`);
    const c = camStats(s);
    assert.ok(c.rate <= LIMIT.camRate && c.acc <= LIMIT.camAcc, `camera ${c.rate.toFixed(2)} rad/s, ${c.acc.toFixed(1)} rad/s²`);
  }
});
