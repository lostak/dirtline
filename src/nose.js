// The nose pivot: how one gets round a hairpin no bike can steer through. Slow, on the front brake, bars turned, and HOP: the back wheel comes up
// and the bike swings round on its front one for as long as HOP is held. What is turned in one go is a trick like any other (src/tricks.js).
// b.up below zero: so far the back wheel is up (rad; above zero it is the front one, in a manual: src/manual.js). Pure: src/bike.js steps it.
export const NOSE = {
  SLOW: 0.5, FAST: 6,           // m/s: between these one can start one
  BRAKE: 0.35, STEER: 0.3,      // how hard on the brake, how far the bars are turned
  EARLY: 0.3,                   // HOP loaded less than this when the other two come still counts
  UP: 0.5, RISE: 4.5, FALL: 3.2,   // rad the back wheel comes up; rad/s it goes up and is set down
  TURN: 3.4, EASE: 13, MOST: 1.4,   // rad/s it swings round with the wheel up, how soon it does and stops doing so (1/s); s it can be held
  BITE: 0.25,                   // of the brake's stopping power: the wheel rolls on a little, or one would stand there
  HOLD: [2.5, 7],               // m/s between which the bike runs on the way it went instead of round with the turn
  TOLD: 0.75,                   // rad (43 degrees) turned that are worth telling
};
const N = NOSE, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const over = (b, ev) => { const n = b.nose; b.nose = null; if (n && ev && Math.abs(n.turned) >= N.TOLD) ev.push({ type: 'nose', turned: Math.abs(n.turned), time: n.t }); };
export const asks = (inp) => !!inp.hop && inp.brake > N.BRAKE && Math.abs(inp.steer) > N.STEER;

// One step on the ground. speed: m/s along. -> how far it swings round this step (rad, right-positive); 0: none
export function stepNose(b, inp, speed, dt, ev) {
  if (!inp.hop) b.spent = false;   // (after one that ran out HOP has to be let go before it does anything)
  const round = (want) => { const v = b.swing = (b.swing || 0) + (want - (b.swing || 0)) * Math.min(1, dt * N.EASE); return Math.abs(v) < 0.02 ? (b.swing = 0) : v * dt; };
  if (!b.nose) {
    if (b.up < 0) b.up = Math.min(0, b.up + N.FALL * dt); const rest = b.up < 0 || b.swing ? round(0) : 0;   // (it comes to rest as the wheel comes down)
    if (b.man || b.up > 0 || b.spent || !asks(inp) || b.charge > N.EARLY || speed < N.SLOW || speed > N.FAST) return rest;
    b.nose = { t: 0, turned: 0 }; b.charge = 0; b.hopHeld = false;
  }
  const n = b.nose; n.t += dt;
  if (!inp.hop || inp.brake < N.BRAKE * 0.5 || n.t > N.MOST) { b.spent = !!inp.hop; over(b, ev); return round(0); }
  b.up = Math.max(-N.UP, b.up - N.RISE * dt); const d = round(clamp(inp.steer, -1, 1) * N.TURN * Math.min(1, -b.up / N.UP)); n.turned += d; return d;
}
// how much of the turn the bike's way does not follow at that speed
export const slides = (speed) => clamp((speed - N.HOLD[0]) / (N.HOLD[1] - N.HOLD[0]), 0, 1);
// off the ground, or off the bike: it is over
export function leaveNose(b, ev = null) { over(b, ev); b.swing = 0; }
