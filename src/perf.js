// Dynamic resolution: fewer pixels when frames run slow, back when there is headroom, and, on a device that holds its
// full frame rate with ease, more than the quality asks for, a step at a time: a phone at the quality's own resolution
// shows two or three of its pixels for every one drawn. Pure (no DOM), so it can be tested. Feed it each frame's real length.
export const SHARP = {
  STEP: 1.18,                  // how much finer each step above 1 is
  EASY: 5,                     // s at the full frame rate, hardly a frame late, before a step up is tried
  TRIAL: 4,                    // s a new step is on trial
  LATE: 1.5,                   // a frame is late when it takes this many times the screen's own beat
  FAIL: 0.15, DROP: 0.3,       // share of late frames (over the last 20 or so) that ends a trial at once, or, later on, takes a step back
  WAIT: 60,                    // s before the step that was too much is tried again; after TRIES it never is
  TRIES: 2,
  DAYS: 7,                     // how long the device remembers it
};
// Where a ride begins: so many million pixels at most, on a phone and on a computer; from there it climbs if the device is quick. A device's
// own number, once it has found it, is used instead for as many days.
export const START = { TOUCH: 1.0, DESK: 2.1, LEAST: 0.6 };
export const startScale = (w, h, ratio, touch) => Math.max(START.LEAST, Math.min(1, Math.sqrt((touch ? START.TOUCH : START.DESK) * 1e6 / Math.max(1, w * h * ratio * ratio))));
export const keptScale = (note, q, day) => (note && note.q === q && note.scale > 0 && note.scale <= 1 && day - note.day >= 0 && day - note.day < SHARP.DAYS ? Math.max(START.LEAST, note.scale) : 0);
export class ResScaler {
  // max: how far above the quality's own resolution it may go (sharper)
  constructor({ min = 0.5, max = 1, slowMs = 20.5, fastMs = 18.5, downAfter = 1, upAfter = 6 } = {}) {
    Object.assign(this, { min, max, slowMs, fastMs, downAfter, upAfter });
    this.beat = 16.7;          // the screen's own frame length: 16.7, or 8.3 on a 120 Hz screen
    this.reset();
  }
  // returns the new scale when it changes, else null
  sample(ms) {
    if (!(ms > 0) || ms > 250) return null;      // tab switch or a stall: ignore
    const dt = ms / 1000;
    this.ema += (ms - this.ema) * 0.08;
    this.beat = Math.min(16.7, Math.max(6, this.ema < this.beat ? this.ema : this.beat + (this.ema - this.beat) * 0.004));
    this.late += ((ms > this.beat * SHARP.LATE ? 1 : 0) - this.late) * 0.05;
    this.sinceUp += dt; this.wait = Math.max(0, this.wait - dt); this.held = Math.max(0, this.held - dt);
    if (this.futile && !this.held && Math.abs(this.ema / this.futileAt - 1) < 0.1) this.held = 5;   // still just as it was when fewer pixels didn't help
    this.slowT = this.ema > this.slowMs ? this.slowT + dt : 0;
    this.fastT = this.ema < this.fastMs ? this.fastT + dt : 0;
    this.easyT = this.ema < this.beat * 1.06 && this.late < 0.04 ? this.easyT + dt : 0;
    if (this.scale > 1) {
      // the extra sharpness is a luxury: it goes at the first sign that the frames pay for it
      if (this.late > (this.sinceUp < SHARP.TRIAL ? SHARP.FAIL : SHARP.DROP)) return this.back();
    }
    if (this.slowT > this.downAfter && this.scale > this.min && !this.held) {
      if (this.sinceUp < 3) this.strikes++;
      if (!this.slowAt) this.slowAt = this.ema;
      // as far as the frames ask for (their time goes with the number of pixels), 15 to 30% at a time
      this.set(Math.max(this.min, this.scale * Math.max(0.7, Math.min(0.85, Math.sqrt(this.fastMs / this.ema))))); this.ema = (this.ema + this.fastMs) / 2;
      return this.scale;
    }
    // At the floor, and not a bit faster than before: it isn't the pixels. The screen is held at 30 frames a second (a
    // phone saving power) or the processor is the slow one, and a blurred picture helps with neither.
    if (this.slowAt && this.scale <= this.min && this.slowT > 2.5) {
      if (this.ema > this.slowAt * 0.94) { this.held = 5; this.futile = true; this.futileAt = this.ema; this.slowAt = 0; this.set(1); return this.scale; }
      this.slowAt = 0;
    }
    if (this.fastT > 2) { this.slowAt = 0; this.futile = false; }
    if (this.fastT > this.upAfter && this.scale < 1 && this.strikes < 2) {
      this.set(Math.min(1, this.scale * 1.12)); this.sinceUp = 0;
      return this.scale;
    }
    const next = Math.min(this.max, +(this.scale * SHARP.STEP).toFixed(3));
    if (this.scale >= 1 && next > this.scale * 1.03 && this.easyT > SHARP.EASY && !this.wait && !this.strikes && next < this.ceil) {
      this.set(next); this.sinceUp = 0;
      return this.scale;
    }
    return null;
  }
  set(v) { this.scale = +v.toFixed(3); this.slowT = this.fastT = this.easyT = 0; }
  // one step back from a resolution that was too much
  back() {
    this.tries = this.failed === this.scale ? this.tries + 1 : 1; this.failed = this.scale; this.wait = SHARP.WAIT;
    if (this.tries >= SHARP.TRIES) { this.ceil = this.scale; if (this.onCeil) this.onCeil(this.ceil); }
    this.set(Math.max(1, this.scale / SHARP.STEP)); this.late = 0; this.ema = this.beat; this.sinceUp = 99;
    return this.scale;
  }
  // ceil: the scale that is known to be too much for this device
  // from: where to begin
  reset(ceil = Infinity, from = 1) {
    this.scale = Math.max(this.min, Math.min(1, from)); this.slowT = this.fastT = this.easyT = 0; this.strikes = 0; this.ema = 16.7; this.sinceUp = 99;
    this.late = this.wait = this.held = this.slowAt = this.tries = this.failed = this.futileAt = 0; this.futile = false; this.ceil = ceil;
  }
}
// What the device remembers of it: too much at quality q, found on a day (days since 1970). For ceil: none, or not this one's
export const ceilOf = (note, q, day) => (note && note.q === q && note.ceil > 1 && day - note.day >= 0 && day - note.day < SHARP.DAYS ? note.ceil : Infinity);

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

// Behind an open page the ride stands still. A device that takes long over a picture then draws it less often, so that the page itself scrolls and answers at
// once. The longest wait since the last picture says what a picture costs here; a quick device never notices.
export const BEHIND = { LATE: 60, TIMES: 4, MOST: 1500 };
export class Behind {
  constructor() { this.at = this.drawn = this.most = 0; this.rare = this.skipped = false; }
  // is it time for a picture? calm: a page is open over the ride. rare: this picture comes late on purpose, so its wait says nothing about the device
  go(now, calm) {
    if (this.at) this.most = Math.max(this.most, now - this.at); this.at = now;
    if (calm && this.most > BEHIND.LATE && now - this.drawn < Math.min(BEHIND.MOST, this.most * BEHIND.TIMES)) { this.skipped = true; return false; }
    this.rare = this.skipped; this.skipped = false; this.drawn = now; this.most = 0; return true;
  }
}
