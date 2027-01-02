// First-ride tutorial: each step finishes when the rider actually does the thing. It goes along with a first run down a trail: nothing in
// it asks you to leave the trail (it had wanted a big turn on a straight one) or to come to a stop with the clock running. Pure logic.
export const LEARN = { STEER: 0.3, TURN: 2.5, SLOWER: 0.7, FAST: 5 };   // s the bars are turned to each side, or rad turned in all; share of its speed a bike has left that has braked, and m/s it must have had
const STEPS = [
  { id: 'pedal', pads: ['stick'], key: 'Hold <kbd>W</kbd> to pedal. Gravity does most of the work downhill.', touch: 'Push the pad <b>up</b> to pedal.', pad: 'Hold <b>{pad RT}</b> to pedal. Gravity does most of the work downhill.' },
  { id: 'steer', pads: ['stick'], key: 'Steer with <kbd>A</kbd> and <kbd>D</kbd>, and follow the trail.', touch: 'Steer with the pad, <b>left and right</b>, and follow the trail.' },
  { id: 'hop', pads: ['hop'], key: 'Hold <kbd>Space</kbd> to load the suspension, let go to hop.', touch: 'Hold <b>HOP</b> to load, let go to pop.' },
  { id: 'air', pads: ['hop'], key: 'Hold <kbd>Space</kbd> up a jump, let go at its lip. In the air, <kbd>W</kbd> and <kbd>S</kbd> match the landing.', touch: 'Hold <b>HOP</b> up a jump, let go at its lip. In the air, push the pad up or down to match the landing.' },
  { id: 'brake', pads: ['stick', 'brake'], key: 'Too fast for a bend? Hold <kbd>S</kbd> to brake.', touch: 'Too fast for a bend? Hold <b>BRAKE</b> (or pull the pad down).', pad: 'Too fast for a bend? Hold <b>{pad LT}</b> to brake.' },
  { id: 'trails', pads: [], key: 'Press <kbd>T</kbd> to pick a trail or ride a lift. Have fun.', touch: 'Tap the <b>mountain</b> button to pick a trail or ride a lift.', pad: 'Press <b>{pad MENU}</b> to pick a trail or ride a lift. The left stick goes from one to the next.' },
];

export class Tutorial {
  constructor(touch = false) { this.touch = touch; this.i = 0; this.turned = 0; this.prevYaw = null; this.done = false; this.most = 0; this.sides = [0, 0]; }
  get step() { return STEPS[this.i] || null; }
  get text() { const s = this.step; return s ? (this.touch ? s.touch : s.key) : ''; }
  get progress() { return { at: this.i, of: STEPS.length }; }
  advance() { this.i++; this.turned = 0; this.most = 0; if (this.i >= STEPS.length) this.done = true; return true; }
  tick(b, inp, dt = 1 / 60) {
    if (this.done || !b) return false;
    const st = this.step.id;
    if (st === 'pedal' && b.speed > 4) return this.advance();
    if (st === 'steer') {
      if (this.prevYaw != null && b.grounded && b.speed > 1.5) { let d = b.yaw - this.prevYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.turned += Math.abs(d); }
      this.prevYaw = b.yaw; if (b.speed > 1.5 && Math.abs(inp.steer) > 0.25) this.sides[inp.steer > 0 ? 1 : 0] += dt;
      if (Math.min(...this.sides) > LEARN.STEER || this.turned > LEARN.TURN) return this.advance();
    } else this.prevYaw = b.yaw;
    if (st === 'brake') { this.most = inp.brake > 0.5 ? this.most : b.speed; if (this.most > LEARN.FAST && inp.brake > 0.5 && b.speed < this.most * LEARN.SLOWER) return this.advance(); }
    return false;
  }
  event(ev) {
    if (this.done) return false;
    const st = this.step.id;
    if (st === 'hop' && ev.type === 'hop') return this.advance();
    if (st === 'air' && ev.type === 'land' && ev.airtime > 0.35) return this.advance();
    if (st === 'trails' && ev.type === 'trails') return this.advance();
    return false;
  }
}
