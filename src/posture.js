// How a rider sits on the bike, out of how it is being ridden. To pedal along or up a climb the saddle comes up on its dropper post and
// the rider sits on it, chest low and forward the steeper it gets; for anything downhill, fast, rough or in the air it goes down
// out of the way and the rider stands over the pedals, further back and lower the steeper it drops and the harder the brakes bite. Nothing of
// this is sent: every rider's is worked out from how they are seen to move, yours, a friend's, a ghost's and in a replay alike. Pure; src/model.js poses it.
export const SIT = {
  UP: -0.035, DOWN: -0.07, FAST: 8.5, QUICK: 10,   // rad of slope above which one sits down to pedal .. below which one gets up; m/s likewise
  COAST: 1.6, EVEN: 0.05, ROUGH: 0.75,             // s rolling on without pedalling on even ground (rad) before one sits; how rough is too rough for it
  LEAST: 0.7, LAG: 0.45,                           // s a choice stands at least; s the slope is smoothed over (1/e)
  POST: [3.2, 2.6], HIPS: [5, 11],                 // 1/s: the post going up, down; the hips going down onto it, up from it
};
export const BACK = { FROM: 0.05, FULL: 0.5, BRAKE: 0.4, CLIMB: [0.04, 0.3], EASE: 7 };   // rad downhill from which one moves back .. as far as one can; what full braking adds; rad uphill from which forward .. all the way; 1/s
export const DROPPER = ['trail', 'electric'];      // the bikes with such a post: on a downhill bike or a dirt jumper one stands
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ramp = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export class Posture {
  constructor() { this.out = { sit: 0, post: 0, back: 0 }; this.on = false; this.held = 9; this.slope = null; this.coast = 0; this.sitV = this.backV = 0; }
  // one frame. kind: the bike; pitch: rad, up +; brake 0 .. 1; busy: hopping, pumping, sprinting, in a manual or a trick -> { sit: 0 .. 1 on the saddle, post: 0 .. 1 up, back: -1 over the bars .. 1 behind the saddle }
  step(dt, { kind = 'trail', speed = 0, pitch = 0, pedal = false, brake = 0, rough = 0, grounded = true, crashed = false, busy = false }) {
    const o = this.out; if (!(dt > 0)) return o; dt = Math.min(dt, 0.1);
    if (this.slope == null) this.slope = pitch; this.slope += (pitch - this.slope) * (1 - Math.exp(-dt / SIT.LAG));
    this.held += dt; this.coast = pedal || Math.abs(this.slope) > SIT.EVEN || speed < 1 ? 0 : this.coast + dt;
    const s = this.slope, can = DROPPER.includes(kind) && grounded && !crashed && !busy && rough < SIT.ROUGH && brake < 0.5, now = this.on;
    const want = can && (now ? s > SIT.DOWN && speed < SIT.QUICK && (speed > 0.3 || this.out.sit > 0.5) : speed > 0.8 && s > SIT.UP && speed < SIT.FAST && (pedal || this.coast > SIT.COAST));
    if (want !== now && (this.held > SIT.LEAST || !can)) { this.on = want; this.held = 0; }
    // the post is up as long as one sits, or only got up for a moment on the flat or uphill
    const up = DROPPER.includes(kind) && (this.on || (o.post > 0 && s > SIT.DOWN && grounded && speed < SIT.QUICK && !crashed)) ? 1 : 0;
    o.post = clamp(o.post + (up ? SIT.POST[0] : -SIT.POST[1]) * dt, 0, 1); if (up < 1 && o.post < 1e-3) o.post = 0;
    // (critically damped: on and off the saddle without a jerk; the post is most of the way up before one sits)
    this.ease('sit', 'sitV', this.on ? ramp(0.35, 0.95, o.post) : 0, this.on ? SIT.HIPS[0] : SIT.HIPS[1], dt); o.sit = clamp(o.sit, 0, 1);
    const roll = grounded && !crashed ? ramp(0.5, 3, speed) : 0, down = clamp((-s - BACK.FROM) / (BACK.FULL - BACK.FROM), 0, 1), fore = ramp(BACK.CLIMB[0], BACK.CLIMB[1], s);
    this.ease('back', 'backV', roll * (clamp(down + brake * BACK.BRAKE * ramp(2, 7, speed), 0, 1) - fore), BACK.EASE, dt); return o;
  }
  ease(k, v, to, w, dt) { const n = Math.max(1, Math.ceil(dt * w * 4)), h = dt / n; for (let i = 0; i < n; i++) { this[v] += (w * w * (to - this.out[k]) - 2 * w * this[v]) * h; this.out[k] += this[v] * h; } }
}
