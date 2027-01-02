// Plays a trail's tune (src/tune.js) with the sound card alone: pads of soft saws, a round bass, plucked bells, drums of noise and a falling sine.
// No files. Only loaded when music is on. What sounds is written a quarter of a second ahead from the frame loop, and the whole of it runs on a
// lease as the riding sounds do (src/sound.js): if the frames stop, it fades by itself.
import { Energy, notesAt, stepOf, tuneOf, whenOf, TUNE } from './tune.js';

export const BAND = {
  AHEAD: [0.25, 1.6], LEASE: 0.45,         // s written ahead, where the frames come fast and at most where they are slow; s after that it starts to fade if no frame comes
  LEVEL: { 1: 0.34, 2: 0.62 },            // soft, full
  OPEN: [900, 2200, 5000, 9000, 14000],   // Hz the whole lets through, by layers
  FLY: 1100,                              // Hz in the air
  CALM: 0.55,                             // how loud while a menu is open
};
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

export class Band {
  // c: an AudioContext (or an offline one); to: where it goes
  constructor(c, to) {
    this.c = c; this.e = new Energy(); this.tune = null; this.next = null; this.step = 0; this.t0 = 0;
    const g = (v) => { const n = c.createGain(); n.gain.value = v; return n; }, comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3.5; comp.attack.value = 0.006; comp.release.value = 0.18;
    this.out = g(0); this.lid = c.createBiquadFilter(); this.lid.type = 'lowpass'; this.lid.frequency.value = BAND.OPEN[0]; this.lid.Q.value = 0.4; this.lid.connect(comp).connect(this.out).connect(to);
    this.pads = g(1); this.pads.connect(this.lid); this.dry = g(1); this.dry.connect(this.lid);
    // an echo on the dotted eighth, darker each time round
    this.echo = c.createDelay(1); this.back = g(0.38); const dark = c.createBiquadFilter(); dark.type = 'lowpass'; dark.frequency.value = 2400; this.send = g(0.32); this.send.connect(this.echo).connect(dark).connect(this.back).connect(this.echo); dark.connect(this.lid);
    const n = c.sampleRate, b = (this.noise = c.createBuffer(1, n, n)), d = b.getChannelData(0); let seed = 1; for (let i = 0; i < n; i++) { seed = (seed * 16807) % 2147483647; d[i] = seed / 1073741823.5 - 1; }
  }
  // another trail: its tune comes in at the end of the phrase, or at once (from the top, when the clock starts)
  play(name, now = false) { if (now) { if (!this.tune || this.tune.name !== String(name)) this.tune = tuneOf(name); this.want = null; this.next = null; this.step = 0; return; } if (!this.tune) this.tune = tuneOf(name); else this.want = this.tune.name === String(name) ? null : name; }
  // How far ahead to write where the last frames came `slow` s apart: two and a half of them, so that it never runs dry on a slow machine
  static ahead(slow) { return Math.max(BAND.AHEAD[0], Math.min(BAND.AHEAD[1], slow * 2.5)); }
  // every frame. o: src/tune.js Energy.step; level: 1 soft, 2 full; quiet: a share of it (somebody talks, a menu)
  frame(dt, o, level, quiet = 1) {
    if (!this.tune) return; const c = this.c, t = c.currentTime, gap = this.last == null ? 0 : t - this.last, e = this.e.step(Math.max(dt, Math.min(gap, 2)), o), G = this.out.gain; this.now = e; this.last = t;   // (by the music's own clock: on a slow machine the game's runs behind it)
    this.slow = Math.max(Math.min(gap, 1), (this.slow || 0) * 0.97); const ahead = Band.ahead(this.slow);
    G.cancelScheduledValues(t); G.setTargetAtTime((BAND.LEVEL[level] || 0) * quiet * (o.calm ? BAND.CALM : 1), t, 0.15); G.setTargetAtTime(0, t + ahead + BAND.LEASE, 0.15);
    this.lid.frequency.setTargetAtTime(e.drums ? BAND.OPEN[Math.min(4, e.layers)] : BAND.FLY, t, e.drums ? 0.12 : 0.25); if (e.landed && e.layers >= 2) this.crash(t + 0.01, 0.5);
    this.write(t + ahead, e.layers, e.drums);
  }
  write(until, layers, drums = true) {
    const t = this.c.currentTime; if (this.next == null) this.start(t + 0.06); if (this.next < t - 0.02) this.start(t + 0.03, this.step);   // (the page stood still: go on from here)
    while (this.next < until) {
      const s = this.step % TUNE.STEPS, bar = Math.floor(this.step / TUNE.STEPS); if (this.want != null && s === 0 && bar % TUNE.BARS === 0) { this.tune = tuneOf(this.want); this.want = null; this.start(this.next); continue; }
      for (const n of notesAt(this.tune, bar, s, layers, drums)) this.note(n, this.next); this.step++; this.next = this.t0 + whenOf(this.tune, this.step);
    }
  }
  start(t, step = 0) { this.step = step; this.t0 = t - whenOf(this.tune, step); this.next = t; this.echo.delayTime.value = Math.min(0.95, stepOf(this.tune) * 3); }
  env(v, t, up, len, down, to = this.dry) { const g = this.c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + up); g.gain.setTargetAtTime(0, t + Math.max(up, len), down); g.connect(to); return [g, t + Math.max(up, len) + down * 6]; }
  osc(type, f, t, end, to, cents = 0) { const o = this.c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (cents) o.detune.value = cents; o.connect(to); o.start(t); o.stop(end); return o; }
  hiss(v, t, len, type, f, q, to = this.dry) { const c = this.c, s = c.createBufferSource(), b = c.createBiquadFilter(), [g, end] = this.env(v, t, 0.001, 0.001, len, to); s.buffer = this.noise; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; s.connect(b).connect(g); s.start(t, (this.step * 0.137) % 0.9); s.stop(end); }
  crash(t, v) { this.hiss(0.08 * v, t, 0.5, 'highpass', 5200, 0.3); }
  note({ p, m, v, n }, t) {
    const c = this.c, long = n * stepOf(this.tune), f = m ? hz(m) : 0;
    if (p === 'pad') { const [g, end] = this.env(0.04 * v, t, Math.min(0.5, long * 0.3), long * 0.92, 0.22, this.pads), l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = 1000 + 1500 * this.tune.shade; l.Q.value = 0.5; l.connect(g); this.osc('sawtooth', f, t, end, l, -7); this.osc('sawtooth', f, t, end, l, 7); } else if (p === 'bass') { const [g, end] = this.env(0.088 * v, t, 0.012, long * 0.8, 0.06), l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = 620; l.connect(g); this.osc('triangle', f, t, end, l); this.osc('sine', f, t, end, g); } else if (p === 'pluck' || p === 'arp') {
      const k = p === 'arp', [g, end] = this.env((k ? 0.08 : 0.14) * v, t, 0.004, 0.006, k ? 0.07 : 0.2), mod = c.createGain(); g.connect(this.send); const o = this.osc('sine', f, t, end, g); mod.gain.setValueAtTime(f * (k ? 1.1 : 1.7), t); mod.gain.setTargetAtTime(0, t, 0.05); this.osc('sine', f * (k ? 2 : 3), t, end, mod); mod.connect(o.frequency);
    } else if (p === 'kick') {
      const [g, end] = this.env(0.36 * v, t, 0.002, 0.04, 0.07), o = this.osc('sine', 130, t, end, g); o.frequency.exponentialRampToValueAtTime(46, t + 0.09); const P = this.pads.gain; P.setTargetAtTime(1 - 0.45 * v, t, 0.008); P.setTargetAtTime(1, t + 0.09, 0.1);   // (the pads give way to it)
    } else if (p === 'snare') { this.hiss(0.55 * v, t, 0.05, 'bandpass', 1900, 0.6); const [g, end] = this.env(0.12 * v, t, 0.001, 0.01, 0.035); this.osc('triangle', 196, t, end, g); } else if (p === 'hat') this.hiss(0.26 * v, t, 0.022, 'highpass', 7800, 0.5); else if (p === 'crash') this.crash(t, v);
  }
  // off: fades, and nothing more is written
  stop() { const t = this.c.currentTime; this.out.gain.cancelScheduledValues(t); this.out.gain.setTargetAtTime(0, t, 0.1); this.next = null; this.tune = null; this.want = null; this.e = new Energy(); setTimeout(() => this.out.disconnect?.(), 1500); }
}
