// A rider's legs. Pedalling turns at a human cadence (gears see to the speed). As soon as the rider stops, the feet ratchet
// round to level pedals and stand there: that is how you coast, land and take off without a pedal catching the ground. In a
// corner the outside foot goes down. The same legs serve you, your friends (whose pedalling is worked out from how they
// move: it isn't sent) and the ghosts.
const G = 9.81, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const LEGS = {
  SLOW: 5, EASY: 9.4, SPRINT: 12, BY: 4,   // cadence, rad/s: from a standstill (48 rpm) .. rolling (90) .. sprinting (115), e-folding speed m/s
  SPIN_OUT: 17,                            // m/s: faster than the top gear (src/bike.js drives no faster), so you coast
  START: 0.18, LEVEL: 9, RATCHET: 10,      // s for the cadence to build; how briskly the feet find level (1/s), at most this fast (rad/s)
  DROP: [0.22, 0.6, 1.0],                  // lean (rad) at which the outside foot starts down .. is down, and how far round it goes
  WORK: [0.12, 0.34], HOLD: 0.45, LAG: 0.35, ROLL: 0.014, DRAG: 0.5 * 1.2 * 0.52 / 95,   // friends: m/s² of push that is no pedalling .. is, s a guess stands at least, smoothing (s), the bike's own losses
};
export const cadence = (speed, sprint = false) => LEGS.SLOW + ((sprint ? LEGS.SPRINT : LEGS.EASY) - LEGS.SLOW) * (1 - Math.exp(-Math.max(0, speed) / LEGS.BY));
// where coasting feet come to rest, nearest to where they are: level (crank at a quarter turn: right foot forward, three
// quarters: left), turned towards outside-foot-down by the lean (right +). At crank 0 the left foot is at the bottom.
export function rest(crank, lean = 0) {
  const level = Math.PI / 2 + Math.PI * Math.round((crank - Math.PI / 2) / Math.PI), k = LEGS.DROP[2] * smooth(LEGS.DROP[0], LEGS.DROP[1], Math.abs(lean));
  return level - Math.sign(Math.sin(level)) * Math.sign(lean) * k;
}
export class Legs {
  constructor(crank = Math.PI / 2) { this.crank = crank; this.rate = 0; this.level = null; this.turning = false; }
  // one frame; pedal: the rider is pushing. Returns the crank angle (rad, forward +)
  step(dt, { pedal = false, speed = 0, sprint = false, lean = 0, grounded = true, crashed = false, top = LEGS.SPIN_OUT }) {
    if (crashed) { this.rate = 0; this.level = null; this.turning = false; return this.crank; }
    this.turning = !!pedal && grounded && speed < top;
    if (this.turning) {
      this.level = null; this.rate = Math.max(0, this.rate) + (cadence(speed, sprint) - Math.max(0, this.rate)) * (1 - Math.exp(-dt / LEGS.START)); this.crank += this.rate * dt;
    } else {
      if (this.level == null) this.level = this.crank + this.rate * 0.06;   // chosen once, a little on in the way they were turning, so the feet don't dither between two
      const to = rest(this.level, grounded ? lean : 0), want = clamp((to - this.crank) * LEGS.LEVEL, -LEGS.RATCHET, LEGS.RATCHET);
      this.rate += (want - this.rate) * (1 - Math.exp(-dt * 22)); this.crank += this.rate * dt;
    }
    return this.crank;
  }
}
// the push (m/s²) a rider must be giving the bike to go as they do: speeding up, climbing, and what rolling and the air take
export const push = (speed, accel, pitch) => accel + G * Math.sin(pitch) + LEGS.ROLL * G + LEGS.DRAG * speed * speed;
// is someone pedalling, seen from outside: from their speed and slope, smoothed, and never flickering
export class Pedalling {
  constructor() { this.v = null; this.p = 0; this.on = false; this.held = 0; }
  see(dt, speed, pitch, grounded = true) {
    if (dt <= 0) return this.on;
    this.held += dt;
    if (this.v == null) { this.v = speed; return this.on; }
    const k = 1 - Math.exp(-dt / LEGS.LAG), was = this.v; this.v += (speed - this.v) * k;
    this.p += (push(speed, (this.v - was) / dt, pitch) - this.p) * k;
    const now = grounded && speed > 0.8 && speed < LEGS.SPIN_OUT && this.p > (this.on ? LEGS.WORK[0] : LEGS.WORK[1]);
    if (now !== this.on && (this.held > LEGS.HOLD || !grounded)) { this.on = now; this.held = 0; }
    return this.on;
  }
}
// where a rider looks, leaning through a turn: into it, further the tighter it is (as src/main.js riderPose has it for you)
export const lookIn = (speed, lean) => clamp(speed > 1 ? 0.3 * G * Math.tan(clamp(lean, -0.85, 0.85)) / speed : 0, -0.5, 0.5);
// how a recorded line (src/runs.js ghosts: x, y, z, yaw every `step` s) is being ridden at time t: speed, pitch, lean
export function ghostMotion(g, t, step = 0.1, at) {
  const w = 0.3, a = at(g, Math.max(0, t - w), step), b = at(g, t + w, step); if (!a || !b) return { speed: 0, pitch: 0, lean: 0, turn: 0 };
  const T = Math.min(t, w) + w, dx = b.x - a.x, dz = b.z - a.z, run = Math.hypot(dx, dz), speed = b.done ? 0 : Math.hypot(run, b.y - a.y) / T, dy = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)), turn = speed > 1 ? -dy / T : 0;
  return { speed, pitch: run > 0.2 ? clamp(Math.atan2(b.y - a.y, run), -0.9, 0.9) : 0, turn, lean: clamp(Math.atan(speed * turn / G), -0.75, 0.75) };
}

// Sliding round a flat bend, the inside foot comes off its pedal and skims along ahead of it, ready to catch the bike, with the weight over the other one.
export const DAB = {
  SKID: [0.45, 0.12], LEAN: [0.1, 0.05], V: [2.5, 15],   // how much it slides, and leans (rad), from which a foot goes out .. below which it is back; m/s
  HOLD: 0.3, W: 11,                        // s it stays out at least; 1/s, how fast it goes (critically damped)
  OUT: 0.34, AT: -0.3, OVER: 0.07,         // m from the bike: to the side, ahead of the pedals' axle; over the ground there
  HIP: 0.05,                               // m the hips go the other way
};
export class Dab {
  constructor() { this.k = 0; this.v = 0; this.side = 1; this.on = false; this.t = 0; this.y = 0; }
  // one frame. lean: rad, right +; free: nothing else to do with the feet. Returns itself: k 0 (on the pedal) .. 1 (out), side (1 right), y: m over the wheels' ground, in the leaning bike's own frame
  step(dt, { speed = 0, lean = 0, skid = 0, grounded = true, crashed = false, free = true }) {
    if (crashed) { this.k = this.v = 0; this.on = false; return this; } const i = this.on ? 1 : 0, side = Math.sign(lean) || 1; this.t += dt;
    const can = grounded && free && speed > DAB.V[0] && speed < DAB.V[1] && Math.abs(lean) > DAB.LEAN[i] && skid > DAB.SKID[i] && (side === this.side || this.k < 0.02);
    if (can !== this.on && (can || this.t > DAB.HOLD || !grounded || side !== this.side)) { this.on = can; this.t = 0; if (can) this.side = side; }
    const n = Math.max(1, Math.ceil(dt * DAB.W * 4)), h = dt / n; for (let q = 0; q < n; q++) { this.v += (DAB.W * DAB.W * ((this.on ? 1 : 0) - this.k) - 2 * DAB.W * this.v) * h; this.k += this.v * h; } this.k = clamp(this.k, 0, 1); if (!this.on && this.k < 1e-3) this.k = this.v = 0;
    if (this.k > 0) this.y = DAB.OVER + DAB.OUT * Math.tan(clamp(this.side * lean, 0, 0.8)); return this;   // (the bike leans over to it: the ground comes up on that side)
  }
}

// Standing still. Nobody balances on two pedals at the top of a trail: a foot goes down, on the higher side of the slope, the
// bike leans over to it and the rider stands over the bar. With the first push it is back on its pedal.
export const FOOT = {
  STILL: 0.45, GO: 0.9, WAIT: 0.25,       // m/s: slower than this for WAIT s and it goes down; faster and it comes up
  DOWN: 0.45, UP: 0.28,                    // s it takes
  OUT: 0.27, AT: 0.04, REACH: [-0.08, 0.2],   // m from the bike: to the side and back; how much lower or higher the ground may be there
  TILT: 0.13,                              // rad the bike leans over to it
};
export class FootDown {
  constructor() { this.t = 0; this.w = 0; this.k = 0; this.side = -1; this.y = 0; }
  // one frame. at: { x, y, z, yaw } of the bike, height(x, z): the ground. Returns itself: k 0 (riding) .. 1 (standing), side (1 right), y (the ground there, over the wheels')
  step(dt, { speed = 0, pedal = false, grounded = true, crashed = false }, at, height) {
    if (crashed || !grounded) { this.t = this.k = this.w = 0; return this; }
    const still = !pedal && speed < (this.k > 0 ? FOOT.GO : FOOT.STILL); this.t = still ? this.t + dt : 0;
    if (still && this.t < FOOT.WAIT && !this.w) return this;
    const cx = Math.cos(at.yaw), cz = -Math.sin(at.yaw), h = (side) => { const x = side * FOOT.OUT; return height(at.x + cx * x + Math.sin(at.yaw) * FOOT.AT, at.z + cz * x + Math.cos(at.yaw) * FOOT.AT) - at.y; };
    if (still && !this.w) { const l = h(-1), r = h(1); this.side = r > l + 0.03 ? 1 : -1; this.y = clamp(this.side > 0 ? r : l, ...FOOT.REACH); }
    this.w = clamp((this.w || 0) + (still ? dt / FOOT.DOWN : -dt / FOOT.UP), 0, 1); this.k = smooth(0, 1, this.w);
    if (still) this.y += (clamp(h(this.side), ...FOOT.REACH) - this.y) * (1 - Math.exp(-dt * 10));
    return this;
  }
}
