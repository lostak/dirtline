// Procedural sound: wind, tyre roar, freewheel ticks, skids and landings (WebAudio, no files).
//
// Never let the game's noise outlive the game:
// - The looping beds (wind, tyre, skid) run on a lease. Every time update() sets one, the audio
//   thread is also told to fade it to silence LEASE seconds later. update() runs every frame, so if
//   frames stop (tab hidden, page frozen or hung, browser closing) the loops fade out by themselves
//   without needing the page's code to run again.
// - bindPage() suspends the AudioContext when the page is hidden, loses focus or is frozen, and
//   closes it when the page is unloaded.
export const LEASE = 0.35;
const LOOPS = ['wind', 'tyre', 'skid'];

export class Sound {
  constructor() { this.ctx = null; this.on = true; this.asleep = false; this.tick = 0; }
  wake(on = this.on) {
    this.on = on;
    if (typeof document !== 'undefined' && document.hidden) return;
    this.asleep = false;
    if (!on) { if (this.master) this.master.gain.value = 0; this.idle(); this.suspend(); return; }
    if (this.ctx) { this.resumeCtx(); this.master.gain.value = 0.9; return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = (this.ctx = new AC());
    this.master = c.createGain(); this.master.gain.value = 0.9; this.master.connect(c.destination);
    const noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = noise.getChannelData(0);
    let b = 0; for (let i = 0; i < d.length; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = b * 6 + (Math.random() * 2 - 1) * 0.15; }
    const src = (filterType, f, q) => { const s = c.createBufferSource(); s.buffer = noise; s.loop = true; const fl = c.createBiquadFilter(); fl.type = filterType; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(this.master); s.start(); return { fl, g }; };
    this.wind = src('bandpass', 500, 0.6);
    this.tyre = src('lowpass', 220, 0.8);
    this.skid = src('bandpass', 1800, 3);
    this.noiseBuf = noise;
  }
  live() { return !!this.ctx && this.on && !this.asleep && this.ctx.state === 'running'; }
  // Set a loop's level and renew its lease: it fades to silence unless set again within LEASE seconds.
  hold(p, val) {
    const t = this.ctx.currentTime;
    p.cancelScheduledValues(t);
    p.setTargetAtTime(val, t, 0.08);
    p.setTargetAtTime(0, t + LEASE, 0.06);               // dead man's switch, run by the audio thread
  }
  idle() { if (!this.ctx) return; for (const k of LOOPS) this.hold(this[k].g.gain, 0); }

  // ---- page lifecycle ----
  suspend() { const c = this.ctx; if (c && c.state === 'running' && c.suspend) c.suspend().catch(() => {}); }
  resumeCtx() { const c = this.ctx; if (c && this.on && !this.asleep && c.state === 'suspended' && c.resume) c.resume().catch(() => {}); }
  sleep() { this.asleep = true; this.idle(); this.suspend(); }
  rouse() { this.asleep = false; this.resumeCtx(); }
  shut() {
    this.asleep = true; this.idle();
    const c = this.ctx; this.ctx = null; this.master = null;
    if (c && c.state !== 'closed' && c.close) c.close().catch(() => {});
  }
  bindPage(win = window, doc = win.document) {
    const visible = () => !doc.hidden && (!doc.hasFocus || doc.hasFocus());
    doc.addEventListener('visibilitychange', () => { if (doc.hidden) this.sleep(); else if (visible()) this.rouse(); });
    win.addEventListener('blur', () => this.sleep());
    win.addEventListener('focus', () => { if (!doc.hidden) this.rouse(); });
    doc.addEventListener('freeze', () => this.sleep());
    win.addEventListener('pagehide', (e) => { if (e && e.persisted) this.sleep(); else this.shut(); });
    win.addEventListener('beforeunload', () => this.sleep());
    win.addEventListener('pageshow', (e) => { if (e && e.persisted && visible()) this.rouse(); });
    if (doc.hidden) this.asleep = true;
    return this;
  }
  update(dt, b, pedal) {
    if (!this.live()) return;
    const t = this.ctx.currentTime, v = b.speed || 0, ground = b.grounded && !b.crashed;
    const set = (p, val) => p.setTargetAtTime(val, t, 0.08);
    this.hold(this.wind.g.gain, Math.min(0.5, v * v * 0.0009));
    set(this.wind.fl.frequency, 300 + v * 40);
    this.hold(this.tyre.g.gain, ground ? Math.min(0.55, v * 0.045) * (b.onTrail ? 0.7 : 1.1) : 0);
    set(this.tyre.fl.frequency, b.onTrail ? 160 + v * 10 : 300 + v * 22);
    this.hold(this.skid.g.gain, ground ? b.skid * Math.min(1, v / 6) * 0.35 : 0);
    // freewheel ticks while coasting
    if (!pedal && v > 1.2 && !b.crashed) {
      this.tick += dt * v * 4.5;
      if (this.tick > 1) { this.tick = 0; this.click(0.05); }
    }
  }
  click(vol) {
    if (!this.live()) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'square'; o.frequency.value = 3200; g.gain.value = vol;
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.015);
    o.connect(g).connect(this.master); o.start(); o.stop(c.currentTime + 0.02);
  }
  thud(power = 1) {
    if (!this.live()) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(110, c.currentTime); o.frequency.exponentialRampToValueAtTime(40, c.currentTime + 0.18);
    g.gain.setValueAtTime(Math.min(0.9, 0.25 + power * 0.08), c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.25);
    o.connect(g).connect(this.master); o.start(); o.stop(c.currentTime + 0.3);
  }
  chime(good = true) {
    if (!this.live()) return;
    const c = this.ctx;
    (good ? [660, 880, 1320] : [300, 220]).forEach((f, i) => {
      const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * 0.09;
      o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.4);
    });
  }
}
