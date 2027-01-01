// The chase camera's rig, kept apart from the page so its smoothness can be measured (tests/smooth.accuracy).
// Everything here moves on springs or exponential easing, so the view never jumps between frames:
// - the camera sits behind the way you are moving, not the way the bike points: a skid, a whip or a 360 turns the rider in the picture, not the picture.
//   In the air that way is the one you took off in, so nothing done up there moves it. Only when you hardly move is it the way the bike faces;
// - the look-into-the-turn offset follows the turn rate slowly, not each wobble of the bars;
// - a ridge or tree in the way moves the camera quickly but smoothly (no teleport in front of it);
// - the ground under the camera lifts it on a spring, with a hard floor only right at the surface;
// - and last, the view direction may turn at most MAX_TURN rad/s, however the inputs jump.
// A cut (respawn, new trail, camera mode) is the only time the camera is placed outright: it stands still behind you from its first picture on.
// (A respawn used to glide back and swing round on the way: more to look at than to see.)

export const RIG = {
  dirRate: 5,          // 1/s: heading follow
  sideRate: 2.5,       // 1/s: look-into-turn follow
  posRate: 7, posRateY: 5, posRateYAir: 3.5, lookRate: 12,
  clearRate: 10,       // 1/s: moving out of a blocked line of sight
  clearMax: 36,        // m/s: ...and never faster than this (0.6 m a 60 Hz frame)
  floor: 0.6, hardFloor: 0.2, floorRate: 25,
  maxTurn: 3.0,        // rad/s: the view direction never turns faster
  maxAcc: 30,          // rad/s²: ...nor speeds up or slows its turn faster
  viewW: 22,           // 1/s: how tightly the view follows what it should look at
  rollRate: 4, maxRollRate: 1.5,
  relMax: 16,          // m/s: camera motion beyond the rider's own, at most
  SLOW: 1, MOVING: 3.5, // m/s: up to the first the way the bike faces counts, from the second on only the way it moves
};

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class ChaseRig {
  constructor() {
    this.pos = { x: 0, y: 0, z: 0 }; this.look = { x: 0, y: 0, z: 0 };
    this.dirAng = this.going = 0; this.side = 0; this.roll = 0; this.dip = 0; this.dipV = 0;
    this.view = null; this.spin = { x: 0, y: 0, z: 0 };   // view direction (unit) and its turn rate (rad/s vector)
    this.cut = true;
  }
  reset() { this.cut = true; }
  // landing dip: a damped spring kicked by the impact
  kick(v) { this.dipV -= v; }
  // s: { p, v, yaw, grounded, airT, crashed, yawRate, lean, P (point to frame), spread, H: {up, back, ahead, lookY} }
  // env: { height(x, z), clearSight(target, pt) -> moves pt out of a blocked line (bool), blocked(eye, pt) }
  update(dt, s, env) {
    const hs = Math.hypot(s.v.x, s.v.z), H = s.H;
    // heading: the way you move, blended in from the facing as speed builds (no switch at a threshold); in the air and in a crash it holds
    // (a friend's velocity is told by the way their bike points, so nothing but the take-off is asked of theirs either)
    if (!s.crashed) {
      if (s.grounded || this.cut) {
        const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw), w = clamp((hs - RIG.SLOW) / (RIG.MOVING - RIG.SLOW), 0, 1) * clamp(1.4 + 2 * (fx * s.v.x + fz * s.v.z) / Math.max(hs, 1e-6), 0, 1);   // (rolling backwards down a climb: the way it faces)
        let dx = fx * (1 - w), dz = fz * (1 - w);
        if (hs > 1e-6) { dx += (s.v.x / hs) * w; dz += (s.v.z / hs) * w; }
        this.going = Math.atan2(-dx, -dz);
      }
      const want = this.going;
      if (this.cut) this.dirAng = want; else this.dirAng = wrap(this.dirAng + wrap(want - this.dirAng) * ease(RIG.dirRate, dt));
    }
    const dir = { x: -Math.sin(this.dirAng), z: -Math.cos(this.dirAng) };
    const back = H.back + Math.min(2.5, hs * 0.08), up = H.up + Math.min(1.2, hs * 0.035);
    const airK = s.grounded ? 0 : Math.min(1, (s.airT || 0) * 2);
    const P = s.P || s.p, spread = s.spread || 0;
    const want = { x: P.x - dir.x * (back + airK * 1.2 + spread), y: P.y + up + airK * 0.4 + spread * 0.3, z: P.z - dir.z * (back + airK * 1.2 + spread) };
    const g = env.height(want.x, want.z) + 0.8; if (want.y < g) want.y = g; if (env.ceiling) want.y = Math.min(want.y, env.ceiling(want.x, want.z));   // (under a bridge: src/overpass.js)
    const sideWant = clamp((s.grounded && !s.crashed ? s.yawRate || 0 : 0) * 0.9, -2.5, 2.5);
    this.side = this.cut ? sideWant : this.side + (sideWant - this.side) * ease(RIG.sideRate, dt);
    const look = s.crashed && s.P ? { x: P.x, y: P.y + 0.6, z: P.z }
      : { x: s.p.x + dir.x * H.ahead - dir.z * this.side, y: s.p.y + H.lookY, z: s.p.z + dir.z * H.ahead + dir.x * this.side };
    const target = { x: s.p.x, y: s.p.y + 1.0, z: s.p.z };
    if (!s.crashed) env.clearSight(target, want);
    if (this.cut) {
      Object.assign(this.pos, want); Object.assign(this.look, look);
      this.dip = this.dipV = 0; this.roll = 0; this.view = null; this.cut = false;
    } else {
      const p0 = { ...this.pos };
      const k = ease(RIG.posRate, dt), ky = ease(s.grounded ? RIG.posRateY : RIG.posRateYAir, dt), kl = ease(RIG.lookRate, dt);
      this.pos.x += (want.x - this.pos.x) * k; this.pos.z += (want.z - this.pos.z) * k; this.pos.y += (want.y - this.pos.y) * ky;
      for (const a of ['x', 'y', 'z']) this.look[a] += (look[a] - this.look[a]) * kl;
      // a ridge or a tree between the camera and the rider: move out of it fast, but on a curve, not a jump
      if (env.blocked(target, this.pos)) {
        const c = { ...this.pos };
        if (env.clearSight(target, c)) {
          const kc = ease(RIG.clearRate, dt), mx = (c.x - this.pos.x) * kc, my = (c.y - this.pos.y) * kc, mz = (c.z - this.pos.z) * kc;
          const m = Math.hypot(mx, my, mz), cap = RIG.clearMax * dt, q = m > cap ? cap / m : 1;
          this.pos.x += mx * q; this.pos.y += my * q; this.pos.z += mz * q;
        }
      }
      // relative to the rider's own motion, the camera never swoops faster than relMax (a pull-in past a tree)
      const rx = this.pos.x - p0.x - s.v.x * dt, ry = this.pos.y - p0.y - s.v.y * dt, rz = this.pos.z - p0.z - s.v.z * dt;
      const rm = Math.hypot(rx, ry, rz), cap = RIG.relMax * dt;
      if (rm > cap) { const q = 1 - cap / rm; this.pos.x -= rx * q; this.pos.y -= ry * q; this.pos.z -= rz * q; }
    }
    // ground under the camera: a spring up to `floor`, a hard stop only right at the surface
    const gy = env.height(this.pos.x, this.pos.z);
    if (this.pos.y < gy + RIG.floor) this.pos.y += (gy + RIG.floor - this.pos.y) * ease(RIG.floorRate, dt);
    if (this.pos.y < gy + RIG.hardFloor) this.pos.y = gy + RIG.hardFloor; if (env.ceiling) this.pos.y = Math.min(this.pos.y, env.ceiling(this.pos.x, this.pos.z));
    // landing dip (≈ 1.4 Hz, settles in half a second)
    this.dipV += (-this.dip * 80 - this.dipV * 9) * dt; this.dip += this.dipV * dt;
    const eye = { x: this.pos.x, y: this.pos.y + this.dip, z: this.pos.z };
    let lk = { x: this.look.x, y: this.look.y + this.dip * 0.5, z: this.look.z };
    // the view direction follows on a critically damped spring with its turn rate capped at maxTurn and its
    // angular acceleration at maxAcc: a jump in what it should look at becomes a smooth swing
    let vx = lk.x - eye.x, vy = lk.y - eye.y, vz = lk.z - eye.z;
    const L = Math.hypot(vx, vy, vz) || 1; vx /= L; vy /= L; vz /= L;
    if (this.view && dt > 0) {
      const p = this.view, W = this.spin;
      // error as a rotation vector: axis p × d, length = angle between them
      let ex = p.y * vz - p.z * vy, ey = p.z * vx - p.x * vz, ez = p.x * vy - p.y * vx;
      const sn = Math.hypot(ex, ey, ez), ang = Math.atan2(sn, p.x * vx + p.y * vy + p.z * vz);
      if (sn > 1e-9) { ex *= ang / sn; ey *= ang / sn; ez *= ang / sn; } else { ex = ey = ez = 0; }
      const w = RIG.viewW;
      let ax = w * w * ex - 2 * w * W.x, ay = w * w * ey - 2 * w * W.y, az = w * w * ez - 2 * w * W.z;
      const am = Math.hypot(ax, ay, az); if (am > RIG.maxAcc) { ax *= RIG.maxAcc / am; ay *= RIG.maxAcc / am; az *= RIG.maxAcc / am; }
      W.x += ax * dt; W.y += ay * dt; W.z += az * dt;
      const wm = Math.hypot(W.x, W.y, W.z); if (wm > RIG.maxTurn) { W.x *= RIG.maxTurn / wm; W.y *= RIG.maxTurn / wm; W.z *= RIG.maxTurn / wm; }
      // rotate p by W·dt (Rodrigues)
      const th = Math.hypot(W.x, W.y, W.z) * dt;
      if (th > 1e-12) {
        const kx = W.x * dt / th, ky = W.y * dt / th, kz = W.z * dt / th, c = Math.cos(th), sN = Math.sin(th), kd = kx * p.x + ky * p.y + kz * p.z;
        vx = p.x * c + (ky * p.z - kz * p.y) * sN + kx * kd * (1 - c);
        vy = p.y * c + (kz * p.x - kx * p.z) * sN + ky * kd * (1 - c);
        vz = p.z * c + (kx * p.y - ky * p.x) * sN + kz * kd * (1 - c);
      } else { vx = p.x; vy = p.y; vz = p.z; }
      const n = Math.hypot(vx, vy, vz); vx /= n; vy /= n; vz /= n;
      lk = { x: eye.x + vx * L, y: eye.y + vy * L, z: eye.z + vz * L };
    } else this.spin = { x: 0, y: 0, z: 0 };
    this.view = { x: vx, y: vy, z: vz };
    // bank a touch into the turn with the rider, at a limited rate (level in the air, whatever is done up there)
    const rollWant = s.crashed || !s.grounded ? 0 : -s.lean * 0.14;
    const dr = (rollWant - this.roll) * ease(RIG.rollRate, dt);
    this.roll += clamp(dr, -RIG.maxRollRate * dt, RIG.maxRollRate * dt);
    return { eye, look: lk, roll: this.roll };
  }
}

// Where the helmet camera sits: a wide lens, set back (m) from the middle of the head and tipped down (rad) far enough
// that your own arms, gloves and bars are in the picture, turning as you steer
export const HELM = { BACK: 0.36, UP: 0.05, DOWN: 0.3, WIDE: 18, MAX: 92, TALL: { BACK: 0.62, UP: 0.12, DOWN: 0.18, WIDE: 24 }, FROM: 0.95, TO: 0.56 };
// The lens for a screen of this shape (width / height), base: the chase camera's angle on it. A phone held upright is so
// narrow that the bars filled it from edge to edge with nobody holding them: there the lens steps back (all of it by TO)
// until both gloves are in.
export function helmLens(aspect, base) {
  const t = Math.min(1, Math.max(0, (HELM.FROM - aspect) / (HELM.FROM - HELM.TO))), k = t * t * (3 - 2 * t), m = (n) => HELM[n] + (HELM.TALL[n] - HELM[n]) * k;
  return { back: m('BACK'), up: m('UP'), down: m('DOWN'), fov: Math.min(HELM.MAX, base + m('WIDE')) };
}
// Helmet camera: the head's own angles, filtered (a landing or a root no longer flicks the view).
export class HelmetRig {
  constructor() { this.pitch = 0; this.roll = 0; this.cut = true; }
  reset() { this.cut = true; }
  update(dt, pitchWant, rollWant) {
    if (this.cut) { this.pitch = pitchWant; this.roll = rollWant; this.cut = false; }
    this.pitch += (pitchWant - this.pitch) * ease(10, dt);
    this.roll += (rollWant - this.roll) * ease(8, dt);
    return { pitch: this.pitch, roll: this.roll };
  }
}

// Line of sight from the rider to the camera: blocked(eye, pt) if ground or a tree crown sits on the line;
// clearSight(eye, pt) moves pt so the line is clear (rising over a hump of ground first, pulling in only if
// that's not enough) and says whether it had to. world: { height(x, z), treeBlock(x, y, z) }.
export function lineOfSight(world) {
  const hit = (x, y, z) => world.height(x, z) > y - 0.25 || world.treeBlock(x, y, z);
  const blocked = (eye, pt) => {
    for (let i = 1; i <= 10; i++) {
      const t = i / 10;
      if (hit(eye.x + (pt.x - eye.x) * t, eye.y + (pt.y - eye.y) * t, eye.z + (pt.z - eye.z) * t)) return true;
    }
    return false;
  };
  const clearSight = (eye, pt) => {
    if (!blocked(eye, pt)) return false;
    const y0 = pt.y;
    for (const lift of [0.8, 1.6, 2.6]) { pt.y = y0 + lift; if (!blocked(eye, pt)) return true; }
    pt.y = y0;
    for (let i = 1; i <= 10; i++) {
      const t = i / 10;
      if (hit(eye.x + (pt.x - eye.x) * t, eye.y + (pt.y - eye.y) * t, eye.z + (pt.z - eye.z) * t)) {
        const k = Math.max(0.18, t - 0.12);
        pt.x = eye.x + (pt.x - eye.x) * k; pt.z = eye.z + (pt.z - eye.z) * k;
        pt.y = Math.max(eye.y + (pt.y - eye.y) * k, world.height(pt.x, pt.z) + 0.5) + 0.35;
        return true;
      }
    }
    return false;
  };
  return { blocked, clearSight };
}
