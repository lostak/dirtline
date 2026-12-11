// Mountain bike physics on a height field. Pure (no DOM, no three.js) so it can be unit tested.
// Frame: x east, y up, z south. yaw = three.js rotation.y; forward = (-sin yaw, 0, -cos yaw).
//
// world: { height(x,z), normal(x,z), surface(x,z) -> {grip, roll, onTrail, dir|null, dist}, treeHit(x,y,z) -> bool }
// input: { pedal 0..1, brake 0..1, steer -1..1 (right +), lean -1..1 (air: + nose down), hop bool, trick bool, tuck bool, sprint bool }

export const G = 9.81;
const MASS = 95;          // rider + bike, kg
const WHEELBASE = 1.18;
const WHEEL_R = 0.37;
export const TUNING = { assist: 1, autoLevel: 1 };

const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a) => { const L = Math.hypot(a.x, a.y, a.z) || 1; return { x: a.x / L, y: a.y / L, z: a.z / L }; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function newBike(x, y, z, yaw = 0) {
  return {
    p: { x, y, z }, v: { x: 0, y: 0, z: 0 }, yaw, grounded: true, air: null,
    pitch: 0, lean: 0, steer: 0, wheel: 0, susp: 0, suspV: 0, charge: 0, hopHeld: false,
    crashed: 0, crashSpin: 0, skid: 0, speed: 0, onTrail: false, safe: [], safeT: 0,
    stats: { airtime: 0, maxSpeed: 0, dist: 0 },
  };
}

export const forwardOf = (yaw) => ({ x: -Math.sin(yaw), y: 0, z: -Math.cos(yaw) });

export function step(world, b, inp, dt) {
  const ev = [];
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
  // suspension (visual): spring-damper toward 0
  b.suspV += (-b.susp * 140 - b.suspV * 14) * dt;
  b.susp = clamp(b.susp + b.suspV * dt, -0.05, 0.16);
  b.speed = Math.hypot(b.v.x, b.v.y, b.v.z);
  b.stats.maxSpeed = Math.max(b.stats.maxSpeed, b.speed);
  b.stats.dist += b.speed * dt;
  if (!b.crashed && world.treeHit && world.treeHit(b.p.x, b.p.y, b.p.z)) crash(b, ev, 'Hit a tree', 0.4);
  // remember safe spots to respawn at
  b.safeT += dt;
  if (b.grounded && !b.crashed && b.safeT > 0.5 && b.speed > 1) {
    b.safeT = 0;
    b.safe.push({ x: b.p.x, y: b.p.y, z: b.p.z, yaw: b.yaw });
    if (b.safe.length > 12) b.safe.shift();
  }
  return ev;
}

function groundStep(world, b, inp, dt, ev) {
  const n = world.normal(b.p.x, b.p.z);
  const s = world.surface ? world.surface(b.p.x, b.p.z) : { grip: 1, roll: 0.012, onTrail: false, dir: null };
  b.onTrail = !!s.onTrail;
  const flat = forwardOf(b.yaw);
  const f = norm({ x: flat.x - n.x * dot(flat, n), y: flat.y - n.y * dot(flat, n), z: flat.z - n.z * dot(flat, n) });
  const r = norm(cross(f, n));
  let u = dot(b.v, f), w = dot(b.v, r);
  const grip = s.grip * clamp(n.y * 1.15, 0.3, 1);

  // --- longitudinal ---
  let a = -G * f.y;                                         // gravity along the slope
  const sprint = inp.sprint ? 1 : 0;
  if (inp.pedal > 0 && u < 17) {
    const P = (330 + 420 * sprint) * inp.pedal;
    const F = Math.min(P / Math.max(Math.abs(u), 1.8), 230 + 140 * sprint);
    a += (F / MASS) * clamp((17 - u) / 4, 0, 1);
  }
  const CdA = inp.tuck ? 0.36 : 0.52;
  a -= Math.sign(u) * (s.roll * G * n.y + (0.5 * 1.2 * CdA * u * u) / MASS);
  u += a * dt;
  if (inp.brake > 0) {
    const dec = inp.brake * 0.78 * G * grip * dt;
    u = Math.abs(u) <= dec ? 0 : u - Math.sign(u) * dec;
    if (Math.abs(u) > 4 && inp.brake > 0.8 && grip < 0.9) b.skid = Math.min(1, b.skid + dt * 4);
  }

  // --- steering (kinematic bicycle, limited by tyre grip) ---
  b.steer += (inp.steer - b.steer) * Math.min(1, dt * 7);
  const spd = Math.abs(u);
  const maxDelta = 0.6 - 0.48 * clamp(spd / 15, 0, 1);
  let yawRate = (u * Math.tan(b.steer * maxDelta)) / WHEELBASE;   // right-positive
  if (spd < 0.6) yawRate = b.steer * 1.2;                        // walk-turn at a standstill
  const berm = s.onTrail ? 1.12 : 1;
  const limit = grip * G * 0.95 * berm;
  const aLat = u * yawRate;
  let sliding = false;
  if (Math.abs(aLat) > limit && spd > 2) {
    sliding = true;
    const excess = Math.abs(aLat) - limit;
    yawRate *= limit / Math.abs(aLat);
    w -= Math.sign(aLat) * excess * dt * 0.6;              // the rear steps out
    b.skid = Math.min(1, b.skid + dt * 3);
  }
  // trail assist: gently hold the line when you aren't steering hard
  if (TUNING.assist > 0 && s.dir && s.dist < 5 && Math.abs(inp.steer) < 0.35 && spd > 1.5) {
    let dx = s.dir.x, dz = s.dir.z;
    if (dx * flat.x + dz * flat.z < 0) { dx = -dx; dz = -dz; }
    const err = Math.atan2(flat.x * dz - flat.z * dx, flat.x * dx + flat.z * dz); // + = trail bends right
    if (Math.abs(err) < 0.7) {
      yawRate += err * 2.2 * TUNING.assist;
      // and drift back toward the centre line
      if (s.dist > 0.6 && s.cx != null) {
        const tx = s.cx - b.p.x, tz = s.cz - b.p.z, L = Math.hypot(tx, tz) || 1;
        w += ((tx * r.x + tz * r.z) / L) * Math.min(1.5, s.dist) * 0.9 * dt * TUNING.assist;
      }
    }
  }
  b.yaw = wrap(b.yaw - yawRate * dt);

  // lateral velocity: side slopes push, tyres resist
  w += -G * r.y * (s.onTrail ? 0.08 : 0.35) * dt;   // benched trails cancel most of the side slope
  w *= Math.exp(-(sliding ? 2.5 : 9) * grip * dt);
  if (!sliding) b.skid = Math.max(0, b.skid - dt * 2);

  // rebuild velocity in the new heading's plane
  const flat2 = forwardOf(b.yaw);
  const f2 = norm({ x: flat2.x - n.x * dot(flat2, n), y: flat2.y - n.y * dot(flat2, n), z: flat2.z - n.z * dot(flat2, n) });
  const r2 = norm(cross(f2, n));
  b.v = { x: f2.x * u + r2.x * w, y: f2.y * u + r2.y * w, z: f2.z * u + r2.z * w };

  // --- hop: hold to load the suspension, release to pop ---
  if (inp.hop) { b.charge = Math.min(1, b.charge + dt * 2.4); b.susp = Math.max(b.susp, 0.06 * b.charge); b.hopHeld = true; }
  else if (b.hopHeld) {
    b.hopHeld = false;
    const pop = 2.0 + 1.8 * b.charge;
    b.charge = 0;
    b.v.x += n.x * pop; b.v.y += n.y * pop; b.v.z += n.z * pop;
    takeoff(b, ev, true);
    b.p.x += b.v.x * dt; b.p.y += b.v.y * dt + 0.02; b.p.z += b.v.z * dt;
    return;
  }

  // --- move, then follow the ground or leave it ---
  b.p.x += b.v.x * dt; b.p.z += b.v.z * dt;
  b.p.y += b.v.y * dt;
  const h = world.height(b.p.x, b.p.z);
  const n2 = world.normal(b.p.x, b.p.z);
  const vn = dot(b.v, n2);
  // the ground falls away faster than gravity can pull us onto it: airborne
  if (vn > G * n2.y * dt * 2.2 && b.p.y > h + 0.005 && Math.abs(u) > 3) {
    takeoff(b, ev, false);
    return;
  }
  if (n2.y < 0.42 && spd > 4) { crash(b, ev, 'Too steep', 0.1); return; }
  b.p.y = h;
  const sp = Math.hypot(b.v.x, b.v.y, b.v.z);
  b.v = { x: b.v.x - n2.x * vn, y: b.v.y - n2.y * vn, z: b.v.z - n2.z * vn };
  if (vn < 0) {   // compression: suspension soaks some of it
    b.suspV += -vn * 2.5;
    const sp2 = Math.hypot(b.v.x, b.v.y, b.v.z) || 1, keep = Math.min(1, (sp * (1 - Math.min(0.08, -vn * 0.02))) / sp2);
    b.v.x *= keep; b.v.y *= keep; b.v.z *= keep;
  } else {
    const sp2 = Math.hypot(b.v.x, b.v.y, b.v.z) || 1, keep = sp / sp2;
    b.v.x *= keep; b.v.y *= keep; b.v.z *= keep;
  }
  // visuals: pitch to the slope, lean into the turn
  b.pitch = Math.asin(clamp(f2.y, -1, 1));
  b.lean += (clamp(Math.atan2(u * yawRate, G), -0.85, 0.85) - b.lean) * Math.min(1, dt * 10);
  b.wheel += (u * dt) / WHEEL_R;
}

function takeoff(b, ev, hop) {
  b.grounded = false;
  b.air = { t: 0, spin: 0, flip: 0, whip: 0, whipMax: 0, y0: b.p.y, maxY: b.p.y, hop, pitchV: 0 };
  ev.push({ type: hop ? 'hop' : 'launch', speed: Math.hypot(b.v.x, b.v.z) });
}

function airStep(world, b, inp, dt, ev) {
  const A = b.air;
  A.t += dt;
  b.stats.airtime += dt;
  b.v.y -= G * dt;
  const sp = Math.hypot(b.v.x, b.v.y, b.v.z);
  const drag = (0.5 * 1.2 * 0.5 * sp) / MASS;
  b.v.x -= b.v.x * drag * dt; b.v.y -= b.v.y * drag * dt; b.v.z -= b.v.z * drag * dt;
  b.p.x += b.v.x * dt; b.p.y += b.v.y * dt; b.p.z += b.v.z * dt;
  A.maxY = Math.max(A.maxY, b.p.y);

  // spin (A/D), pitch (W/S, + = nose down), whip (trick)
  const spinRate = inp.steer * 4.6;
  b.yaw = wrap(b.yaw - spinRate * dt);
  A.spin += spinRate * dt;
  const hs = Math.hypot(b.v.x, b.v.z);
  const traj = Math.atan2(b.v.y, Math.max(0.1, hs));         // nose-up angle of the flight path
  let pr = -inp.lean * 3.4;
  if (Math.abs(inp.lean) < 0.1 && TUNING.autoLevel > 0) pr = clamp(wrap(traj * 0.85 - b.pitch) * 2.2, -1.6, 1.6) * TUNING.autoLevel;
  A.pitchV += (pr - A.pitchV) * Math.min(1, dt * 8);
  b.pitch += A.pitchV * dt;
  A.flip += A.pitchV * dt;
  const wt = inp.trick ? 1.15 : 0;
  A.whip += (wt - A.whip) * Math.min(1, dt * (inp.trick ? 5 : 7));
  A.whipMax = Math.max(A.whipMax, A.whip);
  b.lean += (A.whip - b.lean) * Math.min(1, dt * 8);
  b.wheel += (hs * dt) / WHEEL_R;

  const h = world.height(b.p.x, b.p.z);
  if (b.p.y > h) return;
  land(world, b, h, ev);
}

function land(world, b, h, ev) {
  const A = b.air;
  const n = world.normal(b.p.x, b.p.z);
  const flat = forwardOf(b.yaw);
  const f = norm({ x: flat.x - n.x * dot(flat, n), y: flat.y - n.y * dot(flat, n), z: flat.z - n.z * dot(flat, n) });
  const groundPitch = Math.asin(clamp(f.y, -1, 1));
  const pitchErr = Math.abs(wrap(b.pitch - groundPitch));
  const hs = Math.hypot(b.v.x, b.v.z);
  // heading vs direction of travel (a full 360 lands fine; riding away backwards does not)
  const yawErr = hs > 1.5 ? Math.abs(wrap(Math.atan2(-b.v.x, -b.v.z) - b.yaw)) : 0;
  const impact = -dot(b.v, n);
  const spins = Math.round(Math.abs(A.spin) / (2 * Math.PI));
  const flips = Math.round(Math.abs(A.flip) / (2 * Math.PI));
  const trick = { airtime: A.t, height: A.maxY - Math.min(A.y0, h), spins, flips, flipDir: Math.sign(A.flip), whip: A.whipMax > 0.8, hop: A.hop };
  b.p.y = h;
  b.grounded = true;
  b.air = null;
  if (pitchErr > 0.8 || yawErr > 1.05 || A.whip > 0.5 || impact > 11) {
    const why = impact > 11 ? 'Too hard a landing' : A.whip > 0.5 ? 'Still whipped' : yawErr > 1.05 ? 'Landed sideways' : pitchErr > 0 && wrap(b.pitch - groundPitch) > 0 ? 'Looped out' : 'Went over the bars';
    crash(b, ev, why, impact);
    return;
  }
  const vn = dot(b.v, n);
  b.v = { x: b.v.x - n.x * vn, y: b.v.y - n.y * vn, z: b.v.z - n.z * vn };
  const quality = pitchErr < 0.22 && yawErr < 0.3 && impact < 6.5 ? 'perfect' : pitchErr < 0.45 && impact < 8.5 ? 'clean' : 'sketchy';
  const keep = quality === 'perfect' ? 1.0 : quality === 'clean' ? 0.94 : 0.8;
  b.v.x *= keep; b.v.y *= keep; b.v.z *= keep;
  // snap heading to the direction of travel
  if (hs > 1.5) b.yaw = Math.atan2(-b.v.x, -b.v.z);
  b.suspV -= Math.min(impact, 9) * 0.35;
  b.pitch = groundPitch;
  ev.push({ type: 'land', quality, impact, ...trick });
}

export function crash(b, ev, why, impact = 0) {
  b.crashed = 2.0; b.crashSpin = 0; b.grounded = true; b.air = null; b.charge = 0; b.hopHeld = false;
  ev.push({ type: 'crash', why, impact });
}

export function respawn(world, b) {
  // a safe spot from a moment before the crash
  const s = b.safe.length > 3 ? b.safe[b.safe.length - 4] : b.safe[0];
  if (s) { b.p = { x: s.x, y: world.height(s.x, s.z), z: s.z }; b.yaw = s.yaw; }
  b.safe = s ? [s] : [];
  b.v = { x: 0, y: 0, z: 0 }; b.crashed = 0; b.pitch = 0; b.lean = 0; b.grounded = true; b.air = null; b.skid = 0;
}

// Place the bike at (x, z) facing yaw, at rest.
export function placeBike(world, b, x, z, yaw) {
  b.p = { x, y: world.height(x, z), z }; b.v = { x: 0, y: 0, z: 0 }; b.yaw = yaw;
  b.grounded = true; b.air = null; b.crashed = 0; b.pitch = 0; b.lean = 0; b.safe = [{ x, y: b.p.y, z, yaw }]; b.charge = 0; b.hopHeld = false;
}
