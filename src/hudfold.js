// On a phone the column of buttons (trails, rider, camera, replay, share, settings, map) covers a good part of the view.
// Once you ride it folds away behind one button; it comes back by itself when you stop, or for a while with a tap.
export const FOLD = {
  GO: 3, AFTER: 1.2,      // m/s and seconds of riding before it folds
  STOP: 0.8, WAIT: 0.7,   // m/s and seconds of standing before it is back
  KEEP: 6,                // s a tap keeps it open while riding
  GUARD: 0.45,            // s after that tap in which the buttons don't answer: a double tap must not press what appears under it
};
export class HudFold {
  constructor() { this.folded = false; this.t = 0; this.keep = 0; this.since = 9; }
  // speed in m/s; hold: something needs the buttons (an open panel, the tutorial, watching a friend). -> folded
  tick(dt, speed, hold = false) {
    this.keep = Math.max(0, this.keep - dt); this.since += dt;
    if (hold) { this.t = 0; this.folded = false; return false; }
    const moving = this.folded ? speed > FOLD.STOP : speed > FOLD.GO;
    if (moving === this.folded || (!this.folded && this.keep > 0)) this.t = 0;
    else if ((this.t += dt) > (this.folded ? FOLD.WAIT : FOLD.AFTER)) { this.folded = !this.folded; this.t = 0; }
    return this.folded;
  }
  open() { this.folded = false; this.t = 0; this.keep = FOLD.KEEP; this.since = 0; }
  touched() { if (this.keep) this.keep = FOLD.KEEP; }   // pressed one of them: they stay a little longer
  get deaf() { return this.since < FOLD.GUARD; }
}
