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

// Frame statistics for the performance overlay (F3) and the perf tests: frames per second over the last
// second, the 1% low (the FPS of the slowest 1% of frames in the window, averaged), and the game's own CPU time per
// frame (update + render submit, measured by the caller). Pure: feed it frame times in milliseconds.
export class FrameStats {
  constructor(window = 240) { this.n = window; this.ms = new Float64Array(window); this.cpu = new Float64Array(window); this.i = 0; this.count = 0; }
  push(frameMs, cpuMs = 0) {
    if (!(frameMs > 0) || frameMs > 1000) return;           // a stall or a hidden tab: not a frame
    this.ms[this.i] = frameMs; this.cpu[this.i] = cpuMs; this.i = (this.i + 1) % this.n; this.count = Math.min(this.n, this.count + 1);
  }
  frames() { const out = []; for (let k = 0; k < this.count; k++) out.push(this.ms[(this.i - this.count + k + this.n) % this.n]); return out; }
  // average FPS over the most recent `secs` seconds of frames
  fps(secs = 1) {
    let t = 0, n = 0;
    for (let k = 1; k <= this.count; k++) { const m = this.ms[(this.i - k + this.n) % this.n]; if (t + m > secs * 1000 && n) break; t += m; n++; }
    return t > 0 ? (n * 1000) / t : 0;
  }
  // 1% low: the FPS of the slowest 1% of frames in the window (at least one frame), averaged
  low(pct = 0.01) {
    if (!this.count) return 0;
    const f = this.frames().sort((a, b) => b - a), k = Math.max(1, Math.ceil(f.length * pct));
    let t = 0; for (let j = 0; j < k; j++) t += f[j];
    return (1000 * k) / t;
  }
  cpuMs() { let s = 0; for (let k = 0; k < this.count; k++) s += this.cpu[k]; return this.count ? s / this.count : 0; }
  reset() { this.i = 0; this.count = 0; }
}
