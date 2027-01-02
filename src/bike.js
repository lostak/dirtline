// Mountain bike physics on a height field. Pure (no DOM, no three.js) so it can be unit tested.
// Frame: x east, y up, z south. yaw = three.js rotation.y; forward = (-sin yaw, 0, -cos yaw).
//
// world: { height(x,z), normal(x,z), surface(x,z) -> {grip, roll, onTrail, dir|null, dist}, treeHit(x,y,z) -> bool }
// input: { pedal 0..1, brake 0..1, steer -1..1 (right +), lean -1..1 (air: + nose down), hop bool, trick bool (ground: pump), tuck bool, sprint bool }
//
// Riding feel (Dec 18 2026):
// - Suspension: a fork (160 mm) and a shock (150 mm), each a quarter-car spring-damper driven by the ground
//   under its own wheel (the rear wheel meets every bump one wheelbase after the front), trail chatter from
//   the surface, brake dive and pedal squat from weight transfer, landings and hop preload. Bottoming out
//   emits a 'bottom' event. b.suspF / b.suspR are compressions in metres; b.susp is their mean minus sag.
// - Load: the ground's curvature along the line you ride presses you into compressions (more grip) and
//   lightens you over crests (less grip). b.load is that normal-load factor (1 on flat or even slopes).
// - Berms: a turn banked toward its inside holds far more speed than flat ground (tyre grip + the bank).
// - Pumping: hold TRICK on the ground to push the bike down; let go to let it come back up. Pushing into
//   dips and compressions (load > 1) and absorbing over crests (load < 1) turns your legs into speed, like
//   on a real pump track. On flat ground it gains nothing.
// - Which bike (b.kind, src/bikes.js): K below is what it does better or worse than the trail bike, whose numbers these are.
// - Air: spins and flips wind up and down with the rider's inertia instead of starting instantly, and a
//   trick key still held from the ground (pumping a lip) does not whip until it's pressed again. Tricks with hands and feet: src/style.js.

import { BAG, FOOT, missing, spotOn } from './airbag.js';
import { HIP, carried, carve, easy, leftOf } from './hips.js';
import { HALF, MANUAL, leaveManual, stepManual, string } from './manual.js';
import { NOSE, leaveNose, slides, stepNose } from './nose.js';
import { WALL, rideWall, turned } from './wallride.js';
import { LOGS } from './logs.js';
import { bikeOf, rollOf, gripOf } from './bikes.js';
import { BUMPS, wave } from './brakebumps.js';
import { stair } from './city.js';
import { springs, treadOn } from './setup.js';
import { MOTOR, stepMotor } from './emotor.js';
import { inLava, ashore } from './ash.js';
import { newStyle, airLeft, airStyle, landStyle, groundStyle, styled, STYLE_KEYS } from './style.js';

export const G = 9.81;
const MASS = 95;          // rider + bike, kg
const WHEELBASE = 1.18;
const HOLD = 0.6;           // of its weight, times the grip: how hard a rider holds the bike who would roll backwards
export const WHEEL_R = 0.37;
export const TUNING = { assist: 1, autoLevel: 1, hand: 1 };
// How you like your bars (Settings, Steering): how fast they come round to where you push, and how much of a small push on a pad or a stick they take.
// Held all the way they turn as far whichever you choose, so every corner can be ridden with each of them
export const HANDS = { calm: [0.6, 1.5], mid: [1, 1], quick: [1.6, 0.72] };
export const handed = (steer, kind) => { const e = (HANDS[kind] || HANDS.mid)[1]; return e === 1 ? steer : Math.sign(steer) * Math.abs(steer) ** e; };
// Out of speed on a climb, a take-off ramp say, you push the bike up it at a walk: V m/s, reached at so many m/s² per m/s short of it.
export const WALK = { V: 1.2, PUSH: 5 };
// Trail assist: how fast it turns you onto the trail's way (1/s of the angle), how soon it takes hold and lets go (1/s), and between
// how much steering of your own it gives way
export const ASSIST = { TURN: 2.2, EASE: 9, GIVE: [0.12, 0.4] };
// The weather under the tyres: wet 0 (dry) .. 1 (soaked). main.js sets it from the light preset (rain.js WET[0]); snow 0 .. 1 likewise.
export const WEATHER = { wet: 0, snow: 0 };
// What water does to a surface (s: world.surface's answer): a grip factor and a rolling-resistance factor.
// Wet packed dirt keeps ~82% of its grip, wet pavement ~90%; roots and rock slabs on a trail go slick
// (down to ~55% on a full rock garden), and mud drags (+35% rolling resistance off pavement).
// Snow: the ridden line is damp and patted, a little slicker; beside it the tyres plough: less grip and a lot more drag.
export const SNOWED = { LINE: 0.1, OFF: 0.24, PAVED: 0.14, DRAG: 0.15, PLOUGH: 1.2 };
export function wetSurface(s, wet, snow = 0) {
  if (snow > 0) {
    const w = wetSurface(s, wet), off = !s.onTrail && !s.road, loss = snow * (s.paved ? SNOWED.PAVED : off ? SNOWED.OFF : SNOWED.LINE);
    return { grip: Math.min(w.grip, 1 - loss), roll: Math.max(w.roll, 1 + snow * (s.paved ? 0 : off ? SNOWED.PLOUGH : SNOWED.DRAG)) };
  }
  if (!(wet > 0)) return { grip: 1, roll: 1 };
  const paved = !!s.paved, rocky = s.onTrail ? Math.max(0, (s.rough || 0) - 0.2) / 0.8 : 0;
  const loss = paved ? 0.1 : s.road ? 0.15 : 0.18 + 0.27 * rocky;
  return { grip: 1 - wet * loss, roll: paved ? 1 : 1 + 0.35 * wet };
}
// riding out into a lake: how hard water `deep` m deep holds a bike back at u m/s (m/s²). It stops one that comes in fast within a
// few metres, and still lets a rider push on out of it
export const wade = (deep, u) => Math.min(WADE.MOST, deep * (WADE.PUSH + WADE.DRAG * u * u));
// through a snowbank `high` m high: it takes a good part of your speed, and lets a rider push on out of it
export const shove = (high, u) => Math.min(SHOVE.MOST, high * (SHOVE.PUSH + SHOVE.DRAG * u * u));
export const SHOVE = { DRAG: 0.45, PUSH: 1.5, MOST: 13 };
export const WADE = { DRAG: 1.1, PUSH: 0.4, MOST: 22 };
// suspension: travel and sag (m), spring (1/s², ≈ 2 Hz) and damping (1/s)
export const SUSP = { travelF: 0.16, travelR: 0.15, sag: 0.3, k: 150, c: 10, cog: 1.1 };
// pumping: how far the rider's body moves between absorbed and extended (m), and how fast (m/s)
export const DRIFT_RATE = 1.1;   // rad/s of extra pivot in a full brake slide
export const PUMP = { stroke: 0.45, rate: 1.6, absorb: 0.6 };

const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a) => { const L = Math.hypot(a.x, a.y, a.z) || 1; return { x: a.x / L, y: a.y / L, z: a.z / L }; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// the numbers of the bike under you, with the springs you chose in it (src/setup.js)
const numbers = (b) => springs(bikeOf(b.kind), b.springs);
const sagAt = (K) => SUSP.sag / (K.stiff || 1);   // (firmer springs give way less under you)
export function newBike(x, y, z, yaw = 0, kind = 'trail', { tyres = 'all', springs: sp = 'mid' } = {}) {
  const K = springs(bikeOf(kind), sp); return {
    kind, tyres, springs: sp,
    p: { x, y, z }, v: { x: 0, y: 0, z: 0 }, yaw, grounded: true, air: null,
    pitch: 0, lean: 0, steer: 0, wheel: 0, susp: 0, charge: 0, hopHeld: false, aLong: 0, vyPrev: null,
    crashed: 0, crashSpin: 0, skid: 0, speed: 0, onTrail: false, safe: [], safeT: 0,
    // suspension (m, m/s; + = compressing), ground under each wheel, normal load, pumping stance (0 absorbed .. 1 extended)
    suspF: K.front * sagAt(K), suspR: K.rear * sagAt(K), suspVF: 0, suspVR: 0, gF: null, gR: null, vgF: 0, vgR: 0,
    tow: 0, load: 1, stance: 0.4, pumpT: 0, pumping: false, brakeOn: 0, rough: 0, roll: 0, yawRate: 0,
    motor: true, cut: MOTOR.LAW[1], cell: 1, drive: 0,   // an electric bike's: may it help, up to what speed (m/s), its battery (0 .. 1), what it gives now (N; src/emotor.js)
    boards: null, wall: null,   // the wall ride under the tyres, and the ride on it so far (src/wallride.js)
    bumps: null, nose: null, spent: false, swing: 0,   // a nose pivot, the back wheel in the air (src/nose.js)
    up: 0, upV: 0, man: null, line: 0, rolled: 0, sty: newStyle(),   // the front wheel in the air (rad) in a manual, and the line it is part of (src/manual.js)
    stats: { airtime: 0, maxSpeed: 0, dist: 0 },
  };
}

// trail chatter: small bumps along the distance ridden, deterministic (a sum of sines). Returns height and
// slope (dh/ds). amp in metres: smooth trail ~1 cm, rough ground ~3–4 cm.
export function chatter(s, amp) {
  const h = Math.sin(s * 2.1) * 0.5 + Math.sin(s * 5.3 + 1.7) * 0.3 + Math.sin(s * 11.7 + 4.1) * 0.2;
  const d = Math.cos(s * 2.1) * 1.05 + Math.cos(s * 5.3 + 1.7) * 1.59 + Math.cos(s * 11.7 + 4.1) * 2.34;
  return { h: h * amp, d: d * amp };
}

// one quarter-car: a sprung frame over a wheel that follows the ground. vg = the ground's vertical speed under
// the wheel this step, prev = last step's; eq = where the spring wants to sit (sag × load, dive/squat).
function spring(b, which, vg, prev, eq, dt, ev) {
  const K = numbers(b), T = which === 'F' ? K.front : K.rear;
  if (!T) { b['susp' + which] = 0; b['suspV' + which] = Math.abs(clamp(vg - prev, -3, 3)); return; }   // no spring at that end: what comes up through it goes into the frame
  let x = b['susp' + which], v = b['suspV' + which];
  v += clamp(vg - prev, -3, 3);                      // the ground accelerates the wheel into the frame
  v -= (SUSP.k * (K.stiff || 1) * (x - eq) + SUSP.c * v) * dt;
  x += v * dt;
  if (x > T) { if (v > 0.9 && ev) ev.push({ type: 'bottom', wheel: which === 'F' ? 'f' : 'r', speed: v }); x = T; v = Math.min(0, -v * 0.15); }
  else if (x < 0) { x = 0; v = Math.max(0, -v * 0.2); }
  b['susp' + which] = x; b['suspV' + which] = v;
}

export const forwardOf = (yaw) => ({ x: -Math.sin(yaw), y: 0, z: -Math.cos(yaw) });

// What is drawn may trail the physics for a moment after a landing: the heading and the pitch the physics set at
// once ease in on screen (b.yawOff, b.pitchOff) on a critically damped spring: no step, no overshoot, the
// fastest turn is LAND_W/e of the offset per second (6.6x: a 60° cross-up turns ≤ 7° in a 60 Hz frame), 95%
// gone in ~0.26 s.
export const LAND_W = 18;
export const drawYaw = (b) => wrap(b.yaw + (b.yawOff || 0));
export const drawPitch = (b) => b.pitch + (b.pitchOff || 0);
function easeOffsets(b, dt) {
  for (const k of ['yawOff', 'pitchOff']) {
    const x = b[k] || 0, v = b[k + 'V'] || 0;
    if (!x && !v) continue;
    const nv = v + (-LAND_W * LAND_W * x - 2 * LAND_W * v) * dt, nx = x + nv * dt;
    if (Math.abs(nx) < 1e-4 && Math.abs(nv) < 1e-3) { b[k] = 0; b[k + 'V'] = 0; } else { b[k] = nx; b[k + 'V'] = nv; }
  }
}

export function step(world, b, inp, dt) {
  const ev = []; if (world.level) world.level(b.p.y);
  easeOffsets(b, dt);
  b.sty ||= newStyle(); if (b.grounded) groundStyle(b.sty, dt);
  if (b.crashed > 0) {
    b.crashed -= dt;
    b.crashSpin += dt * 6 * Math.max(0.2, b.crashed / 2);
    // slide to a stop
    const k = Math.exp(-3 * dt);
    b.v.x *= k; b.v.z *= k;
    b.p.x += b.v.x * dt; b.p.z += b.v.z * dt;
    b.p.y = world.height(b.p.x, b.p.z);
    b.speed = Math.hypot(b.v.x, b.v.z);
    if (b.crashed <= 0) { respawn(world, b); ev.push({ type: 'respawn' }); }
    return ev;
  }
  if (b.grounded) groundStep(world, b, inp, dt, ev); else airStep(world, b, inp, dt, ev);
  suspend(world, b, inp, dt, ev);
  b.speed = Math.hypot(b.v.x, b.v.y, b.v.z);
  b.stats.maxSpeed = Math.max(b.stats.maxSpeed, b.speed);
  b.stats.dist += b.speed * dt;
  if (!b.crashed && world.treeHit) { const hit = world.treeHit(b.p.x, b.p.y, b.p.z); if (hit) crash(b, ev, hit === 'wall' ? 'Hit a wall' : hit === 'car' ? 'Hit a parked car' : hit === 'pole' ? 'Hit a pole' : hit === 'moving car' ? 'Hit a car' : hit === true ? 'Hit a tree' : `Hit ${hit}`, 0.4); }
  const wall = rideWall(b, b.grounded ? b.boards : null, dt); if (wall) ev.push(wall);
  string(b, ev, dt);
  // into the lava (src/ash.js): you are back on its shore
  if (world.lava && !b.crashed && inLava(world.lava, b.p.x, b.p.y, b.p.z)) { crash(b, ev, 'The lava got you', 3); const s = ashore(world.lava, b.p.x, b.p.z, (x, z) => world.height(x, z)); b.safe = [{ ...s, y: world.height(s.x, s.z) }]; }
  // remember safe spots to respawn at
  b.safeT += dt;
  if (b.grounded && !b.crashed && b.safeT > 0.5 && b.speed > 1) {
    b.safeT = 0;
    b.safe.push({ x: b.p.x, y: b.p.y, z: b.p.z, yaw: b.yaw });
    if (b.safe.length > 12) b.safe.shift();
  }
  return ev;
}

// how the ground lies under it; by the edge of a drop that is how the last of the run-up does (src/drops.js lipOf)
const lipAt = (world, b) => (world.lip && b.speed > 3 ? world.lip(b.p, forwardOf(b.yaw)) : null), liesAt = (world, b, q) => world.normal(q ? q.x : b.p.x, q ? q.z : b.p.z);

function groundStep(world, b, inp, dt, ev) {
  const lip = lipAt(world, b), n = liesAt(world, b, lip), K = numbers(b);
  const s = world.surface ? world.surface(b.p.x, b.p.z) : { grip: 1, roll: 0.012, onTrail: false, dir: null };
  b.onTrail = !!s.onTrail; b.boards = s.wall || null;
  b.rough = clamp((s.onTrail ? 0.15 : 0.6) + (s.rough || 0) + (n.y < 0.85 ? (0.85 - n.y) * 2 : 0), 0, 1);
  const flat = forwardOf(b.yaw);
  const f = norm({ x: flat.x - n.x * dot(flat, n), y: flat.y - n.y * dot(flat, n), z: flat.z - n.z * dot(flat, n) });
  const r = norm(cross(f, n));
  let u = dot(b.v, f), w = dot(b.v, r);
  const load = clamp(b.load, 0.25, 2.2);
  const wetS = wetSurface(s, WEATHER.wet, WEATHER.snow);
  b.bumps = s.bumps && s.dir ? { k: s.bumps.k, s: s.bumps.s, stair: !!s.bumps.stair, c: f.x * s.dir.x + f.z * s.dir.z } : null;   // braking bumps (src/brakebumps.js), and how you come at them
  const tread = treadOn(b.tyres, s, wetS, b.rough);
  const grip = s.grip * wetS.grip * tread[0] * gripOf(K, b.rough) * (b.bumps && !b.bumps.stair ? 1 - BUMPS.LOSE * b.bumps.k : 1) * clamp(n.y * 1.15, 0.3, 1);
  const u0 = u;
  if (stepManual(b, inp, u, dt, ev, TUNING.autoLevel) === 'loop') { crash(b, ev, 'Looped out', 0.4); return; }
  const swing = stepNose(b, inp, Math.abs(u), dt, ev);
  const front = Math.max(0, Math.min(1, b.up / 0.3));   // how far the front wheel is out of it

  // --- longitudinal ---
  let a = -G * f.y;                                         // gravity along the slope
  const sprint = inp.sprint ? 1 : 0;
  if (inp.pedal > 0 && u < K.top) {
    const P = (330 + 420 * sprint) * inp.pedal * K.power;
    const F = Math.min(P / Math.max(Math.abs(u), 1.8), 230 + 140 * sprint);
    a += (F / MASS) * clamp((K.top - u) / 4, 0, 1);
  }
  if (K.motor) a += stepMotor(b, inp.pedal > 0 && u < K.top ? (330 + 420 * sprint) * inp.pedal : 0, u, WHEEL_R, (MOTOR.REAR * grip * G * Math.min(load, 1.4)) * MASS - Math.max(0, a + G * f.y) * MASS, dt) / MASS * K.power;
  if (s.deep > 0) a -= Math.sign(u) * wade(s.deep, u);
  if (s.bank > 0) a -= Math.sign(u) * shove(s.bank, u);
  const CdA = (inp.tuck ? 0.36 : 0.52) * (1 - b.tow);   // (b.tow: in the slipstream of a rider in front, src/slipstream.js)
  a -= Math.sign(u) * (s.roll * wetS.roll * tread[1] * rollOf(K, b.rough) * G * n.y + (0.5 * 1.2 * CdA * u * u) / MASS);
  if (inp.pedal > 0.3 && u > -0.5 && u < WALK.V && f.y > 0.05) a = Math.max(a, (WALK.V - u) * WALK.PUSH);
  u += a * dt;
  // nobody rolls down a hill backwards: a rider who runs out of speed on a climb holds the bike on its brakes (as well as the tyres can)
  if (u < 0) u = Math.min(0, u + HOLD * G * grip * Math.min(load, 1.4) * dt);
  // pumping: the rider's body between absorbed (0) and extended (1); extending under load > 1 and absorbing
  // under load < 1 is work done on the bike (energy m·g·(load−1)·dh per step), so timing gains speed
  // pushing: extend; just let go: soak up the next crest (absorbed), then back to neutral
  if (inp.trick) b.pumpT = PUMP.absorb; else b.pumpT = Math.max(0, (b.pumpT || 0) - dt);
  const want = b.charge > 0 ? 0 : b.man ? 0.4 : inp.trick ? 1 : b.pumpT > 0 ? 0 : 0.4;
  const ds = clamp(want - b.stance, -PUMP.rate * dt / PUMP.stroke, PUMP.rate * dt / PUMP.stroke);
  b.stance += ds;
  b.pumping = !!inp.trick && !b.man;
  if (Math.abs(u) > 1 && ds !== 0 && b.charge === 0) {
    const dE = MASS * G * (load - 1) * ds * PUMP.stroke * K.pump;
    u += Math.sign(u) * dE / (MASS * Math.abs(u));
  }
  b.brakeOn = 0;
  if (inp.brake > 0) {
    b.brakeOn = Math.abs(u) > 0.3 ? inp.brake : 0;
    const dec = inp.brake * (1 - 0.5 * front) * (b.nose ? NOSE.BITE : 1) * 0.78 * K.brake * G * grip * Math.min(load, 1.4) * dt;
    u = Math.abs(u) <= dec ? 0 : u - Math.sign(u) * dec;
    if (Math.abs(u) > 4 && inp.brake > 0.8 && grip * load < 0.9) b.skid = Math.min(1, b.skid + dt * 4);
  }
  b.aLong = (u - u0) / dt + G * f.y;                       // tyre force only (not gravity): brake dive, pedal squat

  // --- steering (kinematic bicycle, limited by tyre grip) ---
  b.steer += (inp.steer - b.steer) * Math.min(1, dt * 7 * K.quick * TUNING.hand);
  const spd = Math.abs(u);
  const maxDelta = K.turn * (0.6 - 0.48 * clamp(spd / 15, 0, 1)) * (1 - (1 - MANUAL.STEER) * front);
  let yawRate = (u * Math.tan(b.steer * maxDelta)) / WHEELBASE;   // right-positive
  if (spd < 1.4) yawRate += (b.steer * 1.2 - yawRate) * Math.min(1, (1.4 - spd) / 0.8);   // walk-turn at a standstill, and ever less of it up to walking pace
  const berm = s.onTrail ? 1.12 : 1;
  const limit = grip * G * 0.95 * berm * load;
  const aLat = u * yawRate;
  // the tyres only have to supply what gravity along the bank doesn't: a berm (inside lower) helps, an
  // off-camber turn (inside higher) takes grip away
  const gLat = -G * r.y;
  const need = aLat - gLat;
  let sliding = false;
  if (Math.abs(need) > limit && Math.abs(aLat) > limit * 0.5 && spd > 2) {
    sliding = true;
    const room = Math.max(0, limit + Math.sign(aLat) * gLat);   // the most centripetal grip + bank can give
    if (Math.abs(aLat) > room) {
      yawRate *= room / Math.abs(aLat);
      w -= Math.sign(aLat) * (Math.abs(aLat) - room) * dt * 0.6;   // the rear steps out
    } else w += Math.sign(gLat) * (Math.abs(need) - limit) * dt * 0.6;   // too slow for the bank: slide down it
    b.skid = Math.min(1, b.skid + dt * 3);
  }
  // trail assist: gently hold the line when you aren't steering hard
  let help = 0; const mine = clamp((Math.abs(inp.steer) - ASSIST.GIVE[0]) / (ASSIST.GIVE[1] - ASSIST.GIVE[0]), 0, 1);
  const H = s.hold, held = H ? H.k : 0;   // (a log ride: it is narrow, so the line along its middle is held more tightly: src/logs.js)
  if (TUNING.assist > 0 && s.dir && s.dist < 5 && mine < 1 && spd > 1.5) {
    let dx = s.dir.x, dz = s.dir.z, bend = (s.bend || 0) * (1 - held); if (H) { const e = Math.sign(dx * H.dir.x + dz * H.dir.z) || 1; dx += (H.dir.x * e - dx) * held; dz += (H.dir.z * e - dz) * held; }   // (bend: how sharply the line itself turns here, 1/m: a tight loop is not held by looking along it alone)
    if (dx * flat.x + dz * flat.z < 0) { dx = -dx; dz = -dz; bend = -bend; }
    const err = Math.atan2(flat.x * dz - flat.z * dx, flat.x * dx + flat.z * dz); // + = trail bends right
    if (Math.abs(err) < 0.7) {
      help = (err * ASSIST.TURN + bend * spd) * TUNING.assist * (1 - mine);
      // and drift back toward the centre line
      // (not on a wall ride: as high as you steered up it you stay, only its top is not for riding over)
      if (s.dist > 0.6 && s.cx != null && !(s.wall && s.wall.b < s.wall.top - WALL.ROOM)) {
        const tx = s.cx - b.p.x, tz = s.cz - b.p.z, L = Math.hypot(tx, tz) || 1;
        w += ((tx * r.x + tz * r.z) / L) * Math.min(1.5, s.dist) * 0.9 * dt * TUNING.assist * (1 - mine) * (1 - held);
      }
      if (H) w += (H.dir.z * r.x - H.dir.x * r.z) * H.c * LOGS.HOLD * held * dt * TUNING.assist * (1 - mine);
    }
  }
  if (s.wall) help += turned(s.wall, b.p, flat, u) * TUNING.assist;
  b.help = (b.help || 0) + (help - (b.help || 0)) * Math.min(1, dt * ASSIST.EASE); yawRate += b.help;   // (eased: it came and went with a jerk)
  b.yaw = wrap(b.yaw - yawRate * dt);
  b.yawRate = yawRate;
  // brake slide: hard on the brakes with the bars turned locks the rear and swings it out, so the bike pivots
  // faster than it travels (up to 1.1 rad/s) and slides sideways, scrubbing speed
  const drift = inp.brake > 0.5 && Math.abs(inp.steer) > 0.4 && spd > 5 ? clamp((inp.brake - 0.5) * 2, 0, 1) * Math.min(1, (Math.abs(inp.steer) - 0.4) / 0.4) : 0;
  if (drift > 0) {
    const dpsi = Math.sign(inp.steer) * drift * DRIFT_RATE * dt;
    b.yaw = wrap(b.yaw - dpsi); w -= u * dpsi; b.yawRate += dpsi / dt;
    sliding = true; b.skid = Math.min(1, b.skid + dt * 4);
  }

  if (swing) {   // round on the front wheel: that one stays where it is
    const x = b.p.x + flat.x * HALF, z = b.p.z + flat.z * HALF; b.yaw = wrap(b.yaw - swing); b.yawRate += swing / dt; w -= u * swing * slides(spd);
    const to = forwardOf(b.yaw); b.p.x = x - to.x * HALF; b.p.z = z - to.z * HALF; b.p.y = world.height(b.p.x, b.p.z);
  }

  // lateral velocity: side slopes push, tyres resist (not while carving into a bank: the turn uses it)
  const carve = Math.sign(aLat) === Math.sign(gLat) && Math.abs(aLat) > 1 ? clamp(Math.abs(aLat) / Math.max(1e-6, Math.abs(gLat)), 0, 1) : 0;
  w += gLat * (s.onTrail ? 0.08 : 0.35) * (1 - carve) * dt;   // benched trails cancel most of the side slope
  w *= Math.exp(-(sliding ? 2.5 : 9) * grip * dt);
  if (!sliding) b.skid = Math.max(0, b.skid - dt * 2);

  // rebuild velocity in the new heading's plane
  const flat2 = forwardOf(b.yaw);
  const f2 = norm({ x: flat2.x - n.x * dot(flat2, n), y: flat2.y - n.y * dot(flat2, n), z: flat2.z - n.z * dot(flat2, n) });
  const r2 = norm(cross(f2, n));
  b.v = { x: f2.x * u + r2.x * w, y: f2.y * u + r2.y * w, z: f2.z * u + r2.z * w };

  // --- hop: hold to load the suspension, release to pop ---
  if (b.nose || b.spent) { b.charge = 0; b.hopHeld = false; }
  else if (inp.hop) { b.charge = Math.min(1, b.charge + dt * 2.4); b.hopHeld = true; }
  else if (b.hopHeld) {
    b.hopHeld = false;
    const pop = K.hop * (2.0 + 1.8 * b.charge) * (1 + (MANUAL.HOP - 1) * front);
    b.charge = 0;
    b.v.x += n.x * pop; b.v.y += n.y * pop; b.v.z += n.z * pop;
    takeoff(b, ev, true, inp, world);
    b.p.x += b.v.x * dt; b.p.y += b.v.y * dt + 0.02; b.p.z += b.v.z * dt;
    return;
  }

  // --- move, then follow the ground or leave it ---
  const x0 = b.p.x, z0 = b.p.z;
  b.p.x += b.v.x * dt; b.p.z += b.v.z * dt;
  b.p.y += b.v.y * dt;
  const h = beside(world, b, x0, z0, world.height(b.p.x, b.p.z), ev); if (b.crashed) return;
  const on = lip && lipAt(world, b), n2 = liesAt(world, b, on); if (lip && !on && b.p.y > h - 0.02) { takeoff(b, ev, false, inp, world); return; }   // (over the edge of a drop)
  const vn = dot(b.v, n2);
  // the ground falls away faster than gravity can pull us onto it: airborne
  if (vn > G * n2.y * dt * 2.2 && b.p.y > h + 0.005 && Math.abs(u) > 3) {
    takeoff(b, ev, false, inp, world);
    return;
  }
  if (b.p.y > h + LEDGE.DOWN) { takeoff(b, ev, false, inp); b.air.drop = true; return; }   // off the side of a deck: down you go, however slow
  if (n2.y < 0.42 && spd > 4 && !(world.bag && world.bag(b.p.x, b.p.z))) { crash(b, ev, 'Too steep', 0.1); return; }
  b.p.y = h;
  const sp = Math.hypot(b.v.x, b.v.y, b.v.z);
  b.v = { x: b.v.x - n2.x * vn, y: b.v.y - n2.y * vn, z: b.v.z - n2.z * vn };
  if (vn < 0) {   // compression: suspension soaks some of it
    const sp2 = Math.hypot(b.v.x, b.v.y, b.v.z) || 1, keep = Math.min(1, (sp * (1 - Math.min(0.08, -vn * 0.02))) / sp2);
    b.v.x *= keep; b.v.y *= keep; b.v.z *= keep;
  } else {
    const sp2 = Math.hypot(b.v.x, b.v.y, b.v.z) || 1, keep = sp / sp2;
    b.v.x *= keep; b.v.y *= keep; b.v.z *= keep;
  }
  // normal load: how hard the ground pushes back. The bike's acceleration across the ground (a·n) is what
  // following a curved surface takes: + in compressions, − over crests, 0 on any plane, however you turn.
  // Smoothed: terrain facets are 7 m wide and kink at their edges.
  if (b.vyPrev) {
    const aN = ((b.v.x - b.vyPrev.x) * n2.x + (b.v.y - b.vyPrev.y) * n2.y + (b.v.z - b.vyPrev.z) * n2.z) / dt;
    const raw = 1 + clamp(aN, -G, 2 * G) / (G * Math.max(0.4, n2.y));
    b.load += (raw - b.load) * Math.min(1, dt * 20);
  }
  b.vyPrev = { x: b.v.x, y: b.v.y, z: b.v.z };
  // pitch from where the two tyres actually sit: the front wheel climbs a lip (or drops off a crest) a
  // wheelbase before the rear does, so you leave a kicker already nose-up
  b.pitch = sitPitch(world, b.p, flat2);
  // lean into the turn on a critically damped spring (no flick when a laid-over scrub lands or the bars flip)
  { const LW = 12, want = clamp(Math.atan2(u * yawRate, G), -0.85, 0.85);
    b.leanV = (b.leanV || 0) + (LW * LW * (want - b.lean) - 2 * LW * (b.leanV || 0)) * dt; b.lean += b.leanV * dt; }
  b.wheel += (u * dt) / WHEEL_R;
}

// A deck of planks (src/bridges.js) has edges: UP: m its boards must stand over your tyres for its side to be a wall; HARD: m/s into it
// that throws you off, slower ones only turn you along it; DOWN: m the ground must lie below you to have ridden off one; TURN: how much of a spin your steering gives on that way
// down (you were steering, or you would still be up there: it put you down sideways)
export const LEDGE = { UP: 0.3, DOWN: 0.3, HARD: 5.5, E: 0.3, TURN: 0.15 };
// how high the ground is where the bike has got to, from (x0, z0): back beside a deck it ran into from below
function beside(world, b, x0, z0, h, ev) {
  if (!(h > b.p.y + LEDGE.UP) || !world.deck || !world.deck(b.p.x, b.p.z)) return h;
  // square to its side: from the open towards the boards
  const E = LEDGE.E, up = (x, z) => (world.deck(x, z) ? 1 : 0); let nx = 0, nz = 0; for (let k = 0; k < 8; k++) { const c = Math.cos(k * Math.PI / 4), s = Math.sin(k * Math.PI / 4), v = up(x0 + c * E, z0 + s * E); nx += c * v; nz += s * v; }
  let l = Math.hypot(nx, nz); if (l < 0.1) { nx = b.p.x - x0; nz = b.p.z - z0; l = Math.hypot(nx, nz) || 1; } nx /= l; nz /= l;
  const into = b.v.x * nx + b.v.z * nz; if (into > LEDGE.HARD && !(world.bag && world.bag(b.p.x, b.p.z))) { b.p.x = x0; b.p.z = z0; b.p.y = world.height(x0, z0); crash(b, ev, 'Hit the woodwork', 0.3); return b.p.y; }
  if (into > 0) { b.v.x -= nx * into; b.v.z -= nz * into; }
  b.p.x += x0 - b.p.x + b.v.x * 0.004 - nx * 0.01; b.p.z += z0 - b.p.z + b.v.z * 0.004 - nz * 0.01;
  if (world.deck(b.p.x, b.p.z)) { b.p.x = x0 - nx * 0.02; b.p.z = z0 - nz * 0.02; }
  return world.height(b.p.x, b.p.z);
}

// Scrub: steering hard as you leave a lip lays the bike over and keeps it low: 30% less pop, more speed down
// the trail. The first SCRUB_T seconds of that steer lay the bike down instead of spinning it.
export const SCRUB_T = 0.35;
function takeoff(b, ev, hop, inp = null, world = null) {
  b.grounded = false; leaveManual(b, forwardOf(b.yaw), ev); leaveNose(b, ev);
  const hip = (world && world.hip && world.hip(b.p, b.v)) || null;   // (off a jump built in a bend you steer to turn with it, not to stay low)
  const scrub = !hop && !hip && inp && Math.abs(inp.steer) > 0.6 && Math.hypot(b.v.x, b.v.z) > 6 && b.v.y > 0 ? Math.sign(inp.steer) : 0;
  if (scrub) b.v.y *= 0.7;
  b.air = { t: 0, spin: 0, flip: 0, whip: 0, whipMax: 0, y0: b.p.y, maxY: b.p.y, hop, pitchV: 0, spinV: 0, lock: !!b.pumping, scrub, hip, pedal: !!inp && inp.pedal > 0.2 };
  b.vyPrev = null; b.load = 1; b.pumping = false; b.brakeOn = 0;
  ev.push({ type: hop ? 'hop' : 'launch', speed: Math.hypot(b.v.x, b.v.z) });
}

function airStep(world, b, inp, dt, ev) {
  const A = b.air, K = numbers(b); b.drive = 0;
  A.t += dt;
  b.stats.airtime += dt;
  b.v.y -= G * dt;
  const sp = Math.hypot(b.v.x, b.v.y, b.v.z);
  const drag = (0.5 * 1.2 * 0.5 * (1 - b.tow) * sp) / MASS;
  b.v.x -= b.v.x * drag * dt; b.v.y -= b.v.y * drag * dt; b.v.z -= b.v.z * drag * dt;
  b.p.x += b.v.x * dt; b.p.y += b.v.y * dt; b.p.z += b.v.z * dt;
  A.maxY = Math.max(A.maxY, b.p.y);

  // (A.pedal: who still pushes forward from pedalling up the lip is not tipping the nose down; it does that once it was let go of. The rest of the picture it took off in still has the pedals of the ground in it)
  // spin (A/D), pitch (W/S, + = nose down), whip (trick), and the tricks that take the stick for themselves (src/style.js)
  if (A.hip) {
    if (Math.abs(inp.steer) > 0.2) A.hip.mine = true;
    const r = carve(A.hip, A.t - dt, dt, inp.steer); if (r) { const c = Math.cos(r), s = Math.sin(r), x = b.v.x; b.v.x = x * c + b.v.z * s; b.v.z = b.v.z * c - x * s; }
  }
  const T = airStyle(A, b.sty, inp, dt, () => airLeft(world, b.p, b.v)), tip = A.pedal && (A.pedal = inp.lean > 0.2 || inp.pedal > 0.2) ? 0 : T.lean, way = Math.atan2(-b.v.x, -b.v.z), aim = A.hip ? way + easy(A.hip, way, b.yaw) : way, self = (TUNING.autoLevel > 0 && Math.hypot(b.v.x, b.v.z) > 1.5 ? clamp(wrap(b.yaw - aim) * (A.hip ? 4 : 1.5), -1, 1) : 0), steer = A.hip && T.steer === 0 ? self : T.steer ?? self;   // (over a hip it turns part of the way with it by itself)
  // the body winds a spin up and down (≈ 0.12 s) rather than snapping to full rate
  const scrubbing = A.scrub && A.t < SCRUB_T && Math.sign(inp.steer) === A.scrub;
  A.spinV = (A.spinV || 0) + ((scrubbing ? 0 : steer * 4.6 * K.spin * (A.drop ? LEDGE.TURN : 1)) - (A.spinV || 0)) * Math.min(1, dt * 8);
  const spinRate = A.spinV;
  b.yaw = wrap(b.yaw - spinRate * dt);
  A.spin += spinRate * dt;
  const hs = Math.hypot(b.v.x, b.v.z);
  const traj = Math.atan2(b.v.y, Math.max(0.1, hs));         // nose-up angle of the flight path
  let pr = -tip * 3.4 * K.flip;
  if (Math.abs(tip) < 0.1 && TUNING.autoLevel > 0) pr = clamp(wrap(traj * 0.85 - b.pitch) * 2.2, -1.6, 1.6) * TUNING.autoLevel;
  A.pitchV += (pr - A.pitchV) * Math.min(1, dt * 8);
  b.pitch += A.pitchV * dt;
  A.flip += A.pitchV * dt;
  const wt = T.whip ? 1.15 : 0;
  // which way it lies over: the way you steer, or else the way you came off the lip leaning; it keeps to it until it is back
  if (wt && A.whip < 0.05) A.side = Math.abs(inp.steer) > 0.25 ? Math.sign(inp.steer) : Math.abs(b.lean) > 0.05 ? Math.sign(b.lean) : A.side || 1;
  A.whip += (wt - A.whip) * Math.min(1, dt * (wt ? 5 : 7));
  A.whipMax = Math.max(A.whipMax, A.whip);
  const lay = A.scrub ? A.scrub * 1.05 * Math.max(0, 1 - A.t / (SCRUB_T * 2)) : 0;   // scrub: bike laid over, then back up
  { const LW = 13; b.leanV = (b.leanV || 0) + (LW * LW * (A.whip * (A.side || 1) + lay - b.lean) - 2 * LW * (b.leanV || 0)) * dt; b.lean += b.leanV * dt; }
  b.wheel += (hs * dt) / WHEEL_R;

  let h = world.height(b.p.x, b.p.z);
  if (h > b.p.y + LEDGE.UP) { h = beside(world, b, b.p.x - b.v.x * dt, b.p.z - b.v.z * dt, h, ev); if (b.crashed) return; }
  if (b.p.y > h) return;
  land(world, b, h, ev);
}

function land(world, b, h, ev) {
  const A = b.air, { hard } = numbers(b);
  const n = world.normal(b.p.x, b.p.z);
  const flat = forwardOf(b.yaw);
  const f = norm({ x: flat.x - n.x * dot(flat, n), y: flat.y - n.y * dot(flat, n), z: flat.z - n.z * dot(flat, n) });
  const groundPitch = Math.asin(clamp(f.y, -1, 1));
  const pitchErr = Math.abs(wrap(b.pitch - groundPitch));
  const hs = Math.hypot(b.v.x, b.v.z);
  // heading vs direction of travel (a full 360 lands fine; riding away backwards does not)
  // on the landing of a hip the tyres take you round with them, as far as you have turned the bike its way (src/hips.js)
  const way = Math.atan2(-b.v.x, -b.v.z), round = A.hip && hs > 1.5 ? carried(A.hip, b.p, way, b.yaw) : null, by = round ? round.by : 0;
  const yawErr = hs > 1.5 ? Math.abs(wrap(way + by - b.yaw)) : 0;
  const impact = -dot(b.v, n);
  const spins = Math.round(Math.abs(A.spin) / (2 * Math.PI));
  const flips = Math.round(Math.abs(A.flip) / (2 * Math.PI));
  const trick = { airtime: A.t, height: A.maxY - Math.min(A.y0, h), spins, flips, flipDir: Math.sign(A.flip), whip: A.whipMax > 0.8, hop: A.hop, scrub: !!A.scrub, hip: !!round && round.share >= HIP.TOLD };
  const loose = landStyle(A, b.sty); Object.assign(trick, styled(A));
  b.p.y = h;
  b.grounded = true;
  b.air = null;
  const bag = world.bag ? world.bag(b.p.x, b.p.z) : null;   // (on an air bag no height is too high, and a fall is a soft one: src/airbag.js)
  if (bag && (pitchErr > 0.8 || yawErr > 1.05 || A.whip > 0.5 || loose)) { sunk(world, b, ev, bag, impact, missing({ pitch: wrap(b.pitch - groundPitch), flip: A.flip, yaw: hs > 1.5 ? wrap(way + by - b.yaw) : 0, spin: A.spin, whip: A.whip, loose }), trick); return; }
  if (pitchErr > 0.8 || yawErr > 1.05 || A.whip > 0.5 || loose || (impact > hard && !bag)) {
    const why = impact > hard ? 'Too hard a landing' : A.whip > 0.5 ? 'Still whipped' : loose ? loose : yawErr > 1.05 ? 'Landed sideways' : pitchErr > 0 && wrap(b.pitch - groundPitch) > 0 ? 'Looped out' : 'Went over the bars';
    crash(b, ev, why, impact);
    return;
  }
  if (by) { const c = Math.cos(by) * leftOf(by), s = Math.sin(by) * leftOf(by); b.v = { x: b.v.x * c + b.v.z * s, y: b.v.y, z: b.v.z * c - b.v.x * s }; }
  const vn = dot(b.v, n);
  b.v = { x: b.v.x - n.x * vn, y: b.v.y - n.y * vn, z: b.v.z - n.z * vn };
  const felt = bag ? 0 : impact, quality = pitchErr < 0.22 && yawErr < 0.3 && felt < 6.5 * hard / 11 ? 'perfect' : pitchErr < 0.45 && felt < 8.5 * hard / 11 ? 'clean' : 'sketchy';
  const keep = bag ? BAG.KEEP : quality === 'perfect' ? 1.0 : quality === 'clean' ? 0.94 : 0.8;
  b.v.x *= keep; b.v.y *= keep; b.v.z *= keep;
  // the heading joins the direction of travel (physics: at once; on screen: over ~0.2 s via yawOff, so the rider
  // never snaps sideways on a crossed-up landing)
  if (hs > 1.5) { const y0 = b.yaw; b.yaw = Math.atan2(-b.v.x, -b.v.z); b.yawOff = wrap((b.yawOff || 0) + wrap(y0 - b.yaw)); }
  const share = clamp(0.5 - wrap(b.pitch - groundPitch) * 1.5, 0.15, 0.85);   // nose low: the fork takes more
  const push = Math.min(impact, bag ? 3 : 11);
  b.suspVF += push * 0.3 * share * 2;
  b.suspVR += push * 0.3 * (1 - share) * 2;
  b.pitchOff = (b.pitchOff || 0) + wrap(b.pitch - groundPitch);   // the other wheel slaps down over ~0.15 s on screen
  b.pitch = groundPitch;
  ev.push({ type: 'land', quality, impact, ...trick, ...(bag ? { bag: true } : {}) });
}

// into an air bag, and not on the wheels: you lie in it for a moment and get up at its foot
function sunk(world, b, ev, bag, impact, why, trick) {
  crash(b, [], why); b.crashed = BAG.SOFT; b.v.x *= 0.5; b.v.z *= 0.5;
  const p = spotOn(bag, FOOT + 3, 0); b.safe = [{ x: p.x, y: world.height(p.x, p.z), z: p.z, yaw: bag.yaw }];
  ev.push({ type: 'sunk', why, impact, ...trick });
}

export function crash(b, ev, why, impact = 0) {
  b.crashed = 2.0; b.crashSpin = 0; b.grounded = true; b.air = null; b.charge = 0; b.hopHeld = false; b.pumping = false; b.brakeOn = 0; b.man = null; b.nose = null; b.swing = 0; b.up = b.upV = 0; b.sty = newStyle();
  ev.push({ type: 'crash', why, impact });
}

// the pitch of a bike standing at p facing flat: the slope between where its two tyres touch
function sitPitch(world, p, flat) {
  const half = WHEELBASE / 2;
  return Math.atan2(world.height(p.x + flat.x * half, p.z + flat.z * half) - world.height(p.x - flat.x * half, p.z - flat.z * half), WHEELBASE);
}

export function respawn(world, b) {
  // a safe spot from a moment before the crash
  const s = b.safe.length > 3 ? b.safe[b.safe.length - 4] : b.safe[0];
  if (world.level) world.level(s ? s.y : Infinity); if (s) { b.p = { x: s.x, y: world.height(s.x, s.z), z: s.z }; b.yaw = s.yaw; }
  b.safe = s ? [s] : [];
  // stood on the slope as it is, so the first step doesn't tip the bike (a snap on screen at 144 Hz, Dec 18)
  b.v = { x: 0, y: 0, z: 0 }; b.crashed = 0; b.pitch = sitPitch(world, b.p, forwardOf(b.yaw)); b.lean = 0; b.grounded = true; b.air = null; b.skid = 0;
  settle(b);
}
function settle(b) {
  const K = numbers(b); b.suspF = K.front * sagAt(K); b.suspR = K.rear * sagAt(K); b.suspVF = b.suspVR = 0; b.gF = b.gR = null; b.vgF = b.vgR = 0;
  b.load = 1; b.vyPrev = null; b.stance = 0.4; b.pumpT = 0; b.pumping = false; b.brakeOn = 0; b.yawRate = 0; b.yawOff = b.yawOffV = 0; b.pitchOff = b.pitchOffV = 0; b.leanV = 0;
  b.up = b.upV = 0; b.man = null; b.nose = null; b.spent = false; b.swing = 0; b.line = 0; b.rolled = 0; b.manPitch = undefined; b.sty = newStyle();
}

// Place the bike at (x, z) facing yaw, at rest.
export function placeBike(world, b, x, z, yaw) {
  if (world.level) world.level(Infinity);
  b.p = { x, y: world.height(x, z), z }; b.v = { x: 0, y: 0, z: 0 }; b.speed = 0; b.yaw = yaw;
  b.grounded = true; b.air = null; b.crashed = 0; b.pitch = sitPitch(world, b.p, forwardOf(yaw)); b.lean = 0; b.safe = [{ x, y: b.p.y, z, yaw }]; b.charge = 0; b.hopHeld = false;
  settle(b);
}

// how far each end sits in its travel with the rider on it (m)
export const sagOf = (b) => { const K = numbers(b); return [K.front * sagAt(K), K.rear * sagAt(K)]; };

// the suspension, after the bike has moved: each wheel's spring is driven by the ground under it
function suspend(world, b, inp, dt, ev) {
  const [sagF, sagR] = sagOf(b);
  if (!b.grounded || b.crashed) {
    // airborne the wheels hang and the springs top out; crashed, they settle
    b.gF = b.gR = null; b.vgF = b.vgR = 0;
    spring(b, 'F', 0, 0, b.crashed ? sagF : 0, dt, null);
    spring(b, 'R', 0, 0, b.crashed ? sagR : 0, dt, null);
  } else {
    const f = forwardOf(b.yaw), half = WHEELBASE / 2, d = b.stats.dist;
    const amp = 0.004 + 0.032 * b.rough;
    const cF = chatter(d + WHEELBASE, amp), cR = chatter(d, amp);
    const Q = b.bumps, over = (e) => (Q ? Q.stair ? stair(Q.s + Q.c * e) : BUMPS.HIGH * Q.k * (wave(Q.s + Q.c * e) - 0.5) : 0);
    const gF = world.height(b.p.x + f.x * half, b.p.z + f.z * half) + cF.h + over(half);
    const gR = world.height(b.p.x - f.x * half, b.p.z - f.z * half) + cR.h + over(-half);
    const vgF = b.gF == null ? 0 : clamp((gF - b.gF) / dt, -12, 12), vgR = b.gR == null ? 0 : clamp((gR - b.gR) / dt, -12, 12);
    // weight shifts forward under braking (dive) and back under power (squat); hop preload and pumping push both down
    const shift = clamp(-(b.aLong || 0) * SUSP.cog / (WHEELBASE * G), -0.6, 0.6);
    const push = 0.05 * b.charge + 0.03 * (b.stance - 0.4);
    if (b.up > 0.05) spring(b, 'F', 0, 0, 0, dt, null); else spring(b, 'F', vgF, b.vgF, sagF * (1 + shift * 1.6) + push, dt, ev);   // (in a manual the fork hangs)
    spring(b, 'R', vgR, b.vgR, sagR * (1 - shift * 1.6) + push, dt, ev);
    b.gF = gF; b.gR = gR; b.vgF = vgF; b.vgR = vgR;
  }
  b.susp = (b.suspF + b.suspR) / 2 - (sagF + sagR) / 2;
}

// Render interpolation: the pose to draw a fraction k (0..1) of the way from the previous physics step to the
// current one (positions and wheel spin linearly, angles the short way round). Returns false and leaves out
// alone when the two are more than `jump` metres apart (a respawn or a teleport: draw the new spot as is).
export const POSE_KEYS = ['x', 'y', 'z', 'yaw', 'pitch', 'lean', 'wheel', 'up', ...STYLE_KEYS];
export function blendPose(prev, cur, k, out, jump = 3) {
  if (!(k > 0 && k < 1) || Number.isNaN(prev.x) || Math.hypot(cur.x - prev.x, cur.y - prev.y, cur.z - prev.z) > jump) return false;
  for (const key of POSE_KEYS) {
    const from = prev[key] || 0, d = (cur[key] || 0) - from;
    out[key] = from + (key === 'yaw' || key === 'pitch' || key === 'bars' || key === 'tail' ? wrap(d) : d) * k;
  }
  return true;
}
