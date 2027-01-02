// The manual: hold PUMP and pull back, and the front wheel comes up; then you ride on the rear one for as long as you can keep
// it there. It is a real balance, a stick stood on end: short of the balance point the front falls, past it the bike goes
// over backwards, and you play it with your weight (pull back, push forward). Down with the front when you let go of PUMP. A
// touch of the rear brake drops it, as it does on a real bike. What you do in one go, manuals and jumps, is a line, and each
// further thing in it is worth more (src/tricks.js). Pure: src/bike.js steps it, src/model.js draws it.
export const MANUAL = {
  PULL: 0.3, SLOW: 2.2,             // how far back you pull (0..1) to start one; m/s below which nobody holds one
  AT: 0.62, LEVEL: 0.35,            // rad: where it balances on the flat; how much of the slope under you shifts that
  TIP: 5, BODY: 7, IDLE: -1.2, DRAG: 2.2,   // 1/s²: how quickly it falls to either side; rad/s²: what your weight does, all of it; hands off; 1/s
  HELP: 0.55, CALM: [0.45, 1.6], CATCH: [0.2, 7],   // auto-level: what it takes off that, off your weight, what it adds to the drag; and from so far past the balance it feathers the brake
  WOBBLE: 1.5, TIRE: 7,             // rad/s²: and it sways about, the more the longer you are at it (all of it after so many s)
  BRAKE: 9, OVER: 1.08,             // rad/s² of the brake; rad: over backwards (auto-level: the brake catches it for good, and the front comes down)
  DOWN: 2.6,                        // rad/s: how fast the front is set down
  STEER: 0.5, HOP: 1.12,            // how much less the bars steer; how much higher a hop goes from it
  COUNT: 0.8,                       // s: shorter ones are only a lifted wheel
};
// things done one after another without rolling along in between
export const LINE = { GAP: 1.1, MOST: 8, AIR: 0.45 };   // s of rolling that end one; how many of them count; s in the air that make a jump one of them
const M = MANUAL, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const HALF = 0.59;           // m from the middle of the bike to the rear hub: what it turns about
// the way it sways, by the time you are at it: slow, and never the same twice in a row
export const sway = (t) => (Math.sin(t * 1.9 + 0.4) * 0.6 + Math.sin(t * 3.1 + 2) * 0.4) * Math.min(1, t / M.TIRE);
// does the rider ask for one? inp.lean: + = weight forward
export const pulls = (inp) => !!inp.trick && inp.lean < -M.PULL;
const over = (b, why, ev) => { const m = b.man; b.man = null; if (m && m.t >= M.COUNT && ev) ev.push({ type: 'manual', time: m.t, dist: m.d, why }); };

// One step on the ground, before anything else moves. speed: m/s along; help: auto-level (0..1). Returns 'loop' when they went over backwards
export function stepManual(b, inp, speed, dt, ev, help = 1) {
  const slope = b.pitch - (b.manPitch ?? b.pitch); b.manPitch = b.pitch;
  if (!b.man) {
    if (b.nose) return null; if (b.up > 0) { b.up = Math.max(0, b.up - M.DOWN * dt); b.upV = 0; }   // the front on its way down
    if (!(pulls(inp) && speed > M.SLOW && !inp.hop && !(b.charge > 0))) return null;
    b.man = { t: 0, d: 0, saved: false }; b.upV = 1.2;
  }
  const m = b.man; m.t += dt; m.d += speed * dt;
  if (!inp.trick || speed < M.SLOW * 0.6 || m.saved) { over(b, m.saved ? 'saved' : speed < M.SLOW * 0.6 ? 'slow' : 'down', ev); return null; }
  const at = M.AT - clamp(b.pitch * M.LEVEL, -0.2, 0.2), body = Math.abs(inp.lean) > 0.08 ? -inp.lean * M.BODY * (1 - M.CALM[0] * help) : M.IDLE, far = Math.max(0, b.up - at - M.CATCH[0]);
  const a = M.TIP * (1 - M.HELP * help) * (b.up - at) + body + M.WOBBLE * sway(m.t) - M.BRAKE * (inp.brake || 0) - (M.DRAG + M.CALM[1] * help) * b.upV - M.CATCH[1] * far * help;
  b.upV = clamp(b.upV + a * dt, -3.5, 3.5);
  b.up += b.upV * dt - clamp(slope, -0.05, 0.05) * 0.4;                    // (the bike keeps its own way as the ground turns under it)
  if (b.up > M.OVER) { b.up = M.OVER; if (help > 0) { m.saved = true; b.upV = 0; } else { b.man = null; return 'loop'; } }
  if (b.up <= 0 && m.t > 0.15) { b.up = 0; b.upV = 0; over(b, 'down', ev); }
  b.up = Math.max(0, b.up);
  return null;
}
// off the ground with the front up: the bike has that much more nose, and its middle is that much higher and further back
export function leaveManual(b, fwd, ev) {
  if (!b.up) { b.man = null; return; } const e = Math.sign(b.up);   // (below zero: the back wheel, src/nose.js)
  b.pitch += b.up; b.p.y += Math.sin(Math.abs(b.up)) * HALF; b.p.x -= e * fwd.x * HALF * (1 - Math.cos(b.up)); b.p.z -= e * fwd.z * HALF * (1 - Math.cos(b.up));
  b.up = b.upV = 0; over(b, 'air', ev);
}
// The line you are on: each thing in it gets how many came before it (ev.link)
export function string(b, events, dt) {
  if (b.grounded && !b.man) { b.rolled = (b.rolled || 0) + dt; if (b.rolled > LINE.GAP) b.line = 0; } else b.rolled = 0;
  for (const ev of events) {
    if (ev.type === 'crash') b.line = 0;
    else if (ev.type === 'manual' || ev.type === 'wall' || ev.type === 'nose' || (ev.type === 'land' && ev.quality !== 'sketchy' && ev.airtime >= LINE.AIR)) { ev.link = b.line || 0; b.line = Math.min(LINE.MOST, (b.line || 0) + 1); b.rolled = 0; }
  }
}
