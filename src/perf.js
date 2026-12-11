// Dynamic resolution: lower the render scale when frames run slow, raise it back when there is
// headroom. Pure (no DOM), so it can be tested. Feed it the real frame time each frame.
export class ResScaler {
  constructor({ min = 0.5, slowMs = 24, fastMs = 18.5, downAfter = 1, upAfter = 6 } = {}) {
    Object.assign(this, { min, slowMs, fastMs, downAfter, upAfter });
    this.scale = 1;      // multiplier on the quality's pixel ratio cap
    this.ema = 16.7;
    this.slowT = 0; this.fastT = 0;
    this.strikes = 0;    // times a raise was followed by a quick drop: stop raising after 2
    this.sinceUp = 99;
  }
  // returns the new scale when it changes, else null
  sample(ms) {
    if (!(ms > 0) || ms > 250) return null;      // tab switch or a stall: ignore
    const dt = ms / 1000;
    this.ema += (ms - this.ema) * 0.08;
    this.sinceUp += dt;
    this.slowT = this.ema > this.slowMs ? this.slowT + dt : 0;
    this.fastT = this.ema < this.fastMs ? this.fastT + dt : 0;
    if (this.slowT > this.downAfter && this.scale > this.min) {
      if (this.sinceUp < 3) this.strikes++;
      this.scale = Math.max(this.min, +(this.scale * 0.85).toFixed(3));
      this.slowT = 0; this.fastT = 0; this.ema = (this.ema + this.fastMs) / 2;
      return this.scale;
    }
    if (this.fastT > this.upAfter && this.scale < 1 && this.strikes < 2) {
      this.scale = Math.min(1, +(this.scale * 1.12).toFixed(3));
      this.fastT = 0; this.sinceUp = 0;
      return this.scale;
    }
    return null;
  }
  reset() { this.scale = 1; this.slowT = this.fastT = 0; this.strikes = 0; this.ema = 16.7; this.sinceUp = 99; }
}
