// Smoothness (Bradley, Dec 18 2026: "make sure the games are smooth, angles aren't jerky", "the rider shouldn't
// snap sideways"). Rides the real physics (bike.js, 120 Hz) and the real chase camera rig (camrig.js) at a 60 Hz
// frame rate through turns, bumps, a steep sidehill, jumps, a crossed-up landing, a nose-high landing, a tree in
// the way, a crash and a respawn, and measures what's on screen frame by frame:
// - the rider's drawn heading and pitch: how far they turn in one frame;
// - the camera's view direction: angular speed (rad/s) and angular acceleration (rad/s²);
// - the camera's position: how far it moves in one frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newBike, step, placeBike, respawn, drawYaw, drawPitch, LAND_W } from '../src/bike.js';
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
      for (const ev of e) { evs.push({ ...ev, f, t: f * FRAME }); if (ev.type === 'respawn') rig.reset(); if (ev.type === 'land') rig.kick(Math.min(3, ev.impact * 0.28)); }
    }
    const v = rig.update(FRAME, { p: b.p, v: b.v, yaw: drawYaw(b), grounded: b.grounded, airT: b.air ? b.air.t : 0, crashed: b.crashed > 0, yawRate: b.yawRate, lean: b.lean, H }, env);
    const dx = v.look.x - v.eye.x, dy = v.look.y - v.eye.y, dz = v.look.z - v.eye.z, L = Math.hypot(dx, dy, dz);
    out.push({ f, p: { ...b.p }, yaw: drawYaw(b), rawYaw: b.yaw, pitch: drawPitch(b), lean: b.lean, grounded: b.grounded, crashed: b.crashed > 0, eye: { ...v.eye }, dir: [dx / L, dy / L, dz / L], vel: Math.atan2(-b.v.x, -b.v.z), hs: Math.hypot(b.v.x, b.v.z) });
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

test('a crash and the respawn after it: the camera is behind the rider at once and stands still there', () => {
  const w = kickerWorld(), b = bikeAt(w, 13);
  // land sideways: a crash, two seconds down, then the respawn a little way back up the trail
  const { s, evs } = ride(w, b, 7, (bb) => ({ pedal: bb.crashed || bb.speed < 2 ? 0 : 0.4, steer: !bb.grounded ? 1 : 0 })), re = evs.find((e) => e.type === 'respawn');
  assert.ok(evs.some((e) => e.type === 'crash'), 'crashed'); assert.ok(re, 'respawned');
  const c = camStats(s.slice(0, re.f)); assert.ok(c.rate <= LIMIT.camRate && c.acc <= LIMIT.camAcc * 1.5, `up to the respawn: ${c.rate.toFixed(2)} rad/s, ${c.acc.toFixed(1)} rad/s²`);
  const at = s[re.f], q = s.slice(re.f, re.f + 60), still = camStats(q); assert.ok(Math.abs(wrap(Math.atan2(-at.dir[0], -at.dir[2]) - at.yaw)) < 0.02, 'looks the way the rider faces, in the first picture');
  assert.ok(Math.hypot(at.eye.x - at.p.x, at.eye.z - at.p.z) < 6); assert.ok(still.rate < 0.12, `turns ${still.rate.toFixed(3)} rad/s after it`); assert.ok(Math.hypot(q[59].eye.x - at.eye.x, q[59].eye.z - at.eye.z) < 1.2, 'and hardly moves in the first second');
});

test('a 360, a 720 and a tail out: the camera keeps looking the way the bike moves', () => {
  // turns: how far the bike went round in the air; off: how far the view strayed from the way it moves, at most (rad)
  const strayed = (s) => { let off = 0, turned = 0, before = null; for (const q of s) { if (q.hs < 4) continue; off = Math.max(off, Math.abs(wrap(Math.atan2(-q.dir[0], -q.dir[2]) - q.vel))); if (!q.grounded && before != null) turned += wrap(q.rawYaw - before); before = q.grounded ? null : q.rawYaw; } return { off, turned: Math.abs(turned) }; };
  for (const [speed, round, way] of [[17, 1, 1], [17, 1, -1], [27, 2, 1]]) {
    const w = kickerWorld((x, z) => (z < -36 ? 0.62 * (z + 36) : 0)), b = bikeAt(w, speed);   // (off a table onto a steep hill: time enough)
    const { s, evs } = ride(w, b, 4.5, (bb) => ({ pedal: 0.3, steer: bb.air && bb.air.t > 0.02 && Math.abs(bb.air.spin) < round * 2 * Math.PI - 0.6 ? way : 0 })), r = strayed(s), c = camStats(s);
    if (process.env.SMOOTH_ROWS) console.log(speed, r, c, evs.map((e) => e.type + (e.why || '')).join());
    assert.ok(r.turned > round * 5, `went round (${r.turned.toFixed(1)} rad)`); assert.ok(r.off < 0.06, `the view strays ${r.off.toFixed(3)} rad from the way it moves`); assert.ok(c.rate < 0.8, `and turns ${c.rate.toFixed(2)} rad/s at most (up and down with the jump)`);
  }
  // by hand: a bike at 10 m/s that points anywhere on the ground, and one that hops round on the spot
  const env = { height: () => 0, blocked: () => false, clearSight: () => false }, rig = new ChaseRig(); let off = 0, x = 0;
  for (let f = 0; f < 240; f++) { x += 10 * FRAME; const v = rig.update(FRAME, { p: { x, y: 0, z: 0 }, v: { x: 10, y: 0, z: 0 }, yaw: -Math.PI / 2 + 1.2 * Math.sin(f * 0.1), grounded: true, airT: 0, crashed: false, yawRate: 0, lean: 0, H }, env); off = Math.max(off, Math.abs(wrap(Math.atan2(-(v.look.x - v.eye.x), -(v.look.z - v.eye.z)) + Math.PI / 2))); }
  assert.ok(off < 0.02, `a skid turns the view ${off.toFixed(3)} rad`);
  const hop = new ChaseRig(); let first = null; for (let f = 0; f < 90; f++) { const v = hop.update(FRAME, { p: { x: 0, y: f ? 0.4 : 0, z: 0 }, v: { x: 0, y: 0, z: 0 }, yaw: f * 0.07, grounded: f === 0, airT: f * FRAME, crashed: false, yawRate: 0, lean: f && 0.8, H }, env), a = Math.atan2(-(v.look.x - v.eye.x), -(v.look.z - v.eye.z)); first ??= a; assert.ok(Math.abs(wrap(a - first)) < 1e-6 && Math.abs(v.roll) < 1e-6, 'a hop round on the spot leaves the view where it was, level'); }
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

// Any frame rate (idea from Kickline's smooth harness, Dec 18): a 30 Hz phone, 60 Hz and a 144 Hz monitor. Physics
// stays 120 Hz on an accumulator and what's drawn is blended between the last two physics states, as main.js
// does (blendPose), so at 144 Hz some frames step no physics at all. Limits as rates: the 60 Hz frame limits
// above, per second.
function rideAt(fps, world, b, secs, input) {
  const FR = 1 / fps, env = { height: (x, z) => world.height(x, z), blocked: () => false, clearSight: () => false };
  const rig = new ChaseRig(), out = [], snap = () => ({ x: b.p.x, y: b.p.y, z: b.p.z, yaw: drawYaw(b), pitch: drawPitch(b), lean: b.lean });
  let acc = 0, t = 0, prev = snap(), cur = prev;
  for (let f = 0; f < secs * fps; f++) {
    acc += FR;
    while (acc >= DT) {
      acc -= DT; t += DT; prev = cur;
      const e = step(world, b, { ...NONE, ...input(b, t) }, DT);
      for (const ev of e) if (ev.type === 'land') rig.kick(Math.min(3, ev.impact * 0.28));
      cur = snap();
    }
    const k = acc / DT, d = {};
    for (const key of ['x', 'y', 'z', 'yaw', 'pitch', 'lean']) d[key] = prev[key] + (key === 'yaw' || key === 'pitch' ? wrap(cur[key] - prev[key]) : cur[key] - prev[key]) * k;
    const v = rig.update(FR, { p: { x: d.x, y: d.y, z: d.z }, v: b.v, yaw: d.yaw, grounded: b.grounded, airT: b.air ? b.air.t : 0, crashed: b.crashed > 0, yawRate: b.yawRate, lean: d.lean, H }, env);
    const dx = v.look.x - v.eye.x, dy = v.look.y - v.eye.y, dz = v.look.z - v.eye.z, L = Math.hypot(dx, dy, dz);
    out.push({ ...d, grounded: b.grounded, eye: { ...v.eye }, dir: [dx / L, dy / L, dz / L] });
  }
  // worst rates over the ride (rad/s, rad/s², m/s)
  const r = { yaw: 0, pitch: 0, lean: 0, cam: 0, camAcc: 0, eye: 0 };
  for (let i = 2; i < out.length; i++) {
    const a = out[i], z = out[i - 1], y = out[i - 2];
    if (a.grounded && z.grounded) { r.yaw = Math.max(r.yaw, Math.abs(wrap(a.yaw - z.yaw)) / FR); r.pitch = Math.max(r.pitch, Math.abs(wrap(a.pitch - z.pitch)) / FR); }
    r.lean = Math.max(r.lean, Math.abs(a.lean - z.lean) / FR);
    const w1 = angle(z.dir, a.dir) / FR, w0 = angle(y.dir, z.dir) / FR;
    r.cam = Math.max(r.cam, w1); if (i > fps * 0.5) r.camAcc = Math.max(r.camAcc, Math.abs(w1 - w0) / FR);
    r.eye = Math.max(r.eye, Math.hypot(a.eye.x - z.eye.x, a.eye.y - z.eye.y, a.eye.z - z.eye.z) / FR);
  }
  return r;
}

test('smooth at 30, 60 and 144 fps: S-turns on the bumpy sidehill and a jump, every rate inside its limit', () => {
  const RATE = { yaw: LIMIT.yawFrame * 60, pitch: LIMIT.pitchFrame * 60, lean: LIMIT.leanFrame * 60, cam: LIMIT.camRate, camAcc: LIMIT.camAcc, eye: LIMIT.camMove * 60 };
  const rows = {};
  for (const fps of [30, 60, 144]) {
    const hill = new TestTerrain((x, z) => -0.35 * x + 0.04 * z + 0.25 * Math.sin(z * 0.9) * Math.cos(x * 0.7)); hill.surface = surf;
    const turns = rideAt(fps, hill, bikeAt(hill, 9), 10, (bb, t) => ({ pedal: bb.speed < 12 ? 1 : 0, steer: Math.sin(t * 1.6) > 0.2 ? 1 : Math.sin(t * 1.6) < -0.2 ? -1 : 0 }));
    const kw = kickerWorld();
    const jump = rideAt(fps, kw, bikeAt(kw, 11), 4, () => ({ pedal: 0.3 }));
    for (const [name, r] of [['turns', turns], ['jump', jump]]) {
      rows[`${fps} ${name}`] = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, +v.toFixed(2)]));
      for (const k of Object.keys(RATE)) assert.ok(r[k] <= RATE[k] * 1.02 + 1e-6, `${fps} fps ${name}: ${k} ${r[k].toFixed(2)} (limit ${RATE[k].toFixed(2)})`);
    }
    assert.ok(turns.cam > 0.3, `${fps} fps: the camera did follow the turns`);
  }
  if (process.env.SMOOTH_ROWS) console.table(rows);
});

test('placed or respawned on a slope, the bike already stands at the slope\'s pitch (no tip on the first step)', () => {
  const w = new TestTerrain((x, z) => 0.3 * z); w.surface = surf;   // 30% downhill to -z
  const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0);
  const want = Math.atan2(-0.3, 1);
  assert.ok(Math.abs(b.pitch - want) < 1e-9, `placed: ${b.pitch.toFixed(3)} vs ${want.toFixed(3)}`);
  const before = drawPitch(b);
  step(w, b, NONE, DT);
  assert.ok(Math.abs(drawPitch(b) - before) < 0.01, `first step tips ${(drawPitch(b) - before).toFixed(3)} rad`);
  b.yaw = Math.PI; b.safe = [{ x: 3, z: 4, yaw: Math.PI }]; respawn(w, b);   // facing uphill
  assert.ok(Math.abs(b.pitch + want) < 1e-9, `respawned uphill: ${b.pitch.toFixed(3)}`);
});
