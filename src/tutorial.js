// First-ride tutorial: each step finishes when the rider actually does the thing. Pure logic.
const STEPS = [
  { id: 'pedal', pads: ['stick'], key: 'Hold <kbd>W</kbd> to pedal. Gravity does most of the work downhill.', touch: 'Push the pad <b>up</b> to pedal.', pad: 'Hold <b>{pad RT}</b> to pedal. Gravity does most of the work downhill.' },
  { id: 'steer', pads: ['stick'], key: 'Steer with <kbd>A</kbd> and <kbd>D</kbd>. Carve a big turn.', touch: 'Steer with the pad, <b>left and right</b>. Carve a big turn.' },
  { id: 'brake', pads: ['stick', 'brake'], key: 'Get some speed, then hold <kbd>S</kbd> to brake.', touch: 'Get some speed, then hold <b>BRAKE</b> (or pull the pad down).', pad: 'Get some speed, then hold <b>{pad LT}</b> to brake.' },
  { id: 'hop', pads: ['hop'], key: 'Hold <kbd>Space</kbd> to load the suspension, let go to hop.', touch: 'Hold <b>HOP</b> to load, let go to pop.' },
  { id: 'air', pads: ['hop'], key: 'Find a jump or roller and hop off the lip. Use <kbd>W</kbd>/<kbd>S</kbd> in the air to match the landing.', touch: 'Hop off a jump lip. In the air, push the pad up or down to match the landing.' },
  { id: 'trails', pads: [], key: 'Press <kbd>T</kbd> to pick a trail or ride a lift. Have fun.', touch: 'Tap the <b>mountain</b> button to pick a trail or ride a lift.', pad: 'Press <b>{pad MENU}</b> to pick a trail or ride a lift. The left stick goes from one to the next.' },
];

export class Tutorial {
  constructor(touch = false) { this.touch = touch; this.i = 0; this.turned = 0; this.prevYaw = null; this.done = false; this.fast = false; }
  get step() { return STEPS[this.i] || null; }
  get text() { const s = this.step; return s ? (this.touch ? s.touch : s.key) : ''; }
  get progress() { return { at: this.i, of: STEPS.length }; }
  advance() { this.i++; this.turned = 0; this.fast = false; if (this.i >= STEPS.length) this.done = true; return true; }
  tick(b, inp) {
    if (this.done || !b) return false;
    const st = this.step.id;
    if (st === 'pedal' && b.speed > 4) return this.advance();
    if (st === 'steer') {
      if (this.prevYaw != null && b.grounded && b.speed > 1.5) { let d = b.yaw - this.prevYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.turned += Math.abs(d); }
      this.prevYaw = b.yaw;
      if (this.turned > Math.PI * 0.8) return this.advance();
    } else this.prevYaw = b.yaw;
    if (st === 'brake') { if (b.speed > 5) this.fast = true; if (this.fast && inp.brake > 0.5 && b.speed < 1.5) return this.advance(); }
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
