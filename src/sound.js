// Procedural sound: wind, tyre roar, freewheel ticks, skids and landings (WebAudio, no files).
export class Sound {
  constructor() { this.ctx = null; this.on = true; this.tick = 0; }
  wake(on = this.on) {
    this.on = on;
    if (!on) { if (this.master) this.master.gain.value = 0; return; }
    if (this.ctx) { this.ctx.resume && this.ctx.resume(); this.master.gain.value = 0.9; return; }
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
  update(dt, b, pedal) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime, v = b.speed || 0, ground = b.grounded && !b.crashed;
    const set = (p, val) => p.setTargetAtTime(val, t, 0.08);
    set(this.wind.g.gain, Math.min(0.5, v * v * 0.0009));
    set(this.wind.fl.frequency, 300 + v * 40);
    set(this.tyre.g.gain, ground ? Math.min(0.55, v * 0.045) * (b.onTrail ? 0.7 : 1.1) : 0);
    set(this.tyre.fl.frequency, b.onTrail ? 160 + v * 10 : 300 + v * 22);
    set(this.skid.g.gain, ground ? b.skid * Math.min(1, v / 6) * 0.35 : 0);
    // freewheel ticks while coasting
    if (!pedal && v > 1.2 && !b.crashed) {
      this.tick += dt * v * 4.5;
      if (this.tick > 1) { this.tick = 0; this.click(0.05); }
    }
  }
  click(vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'square'; o.frequency.value = 3200; g.gain.value = vol;
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.015);
    o.connect(g).connect(this.master); o.start(); o.stop(c.currentTime + 0.02);
  }
  thud(power = 1) {
    if (!this.ctx || !this.on) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(110, c.currentTime); o.frequency.exponentialRampToValueAtTime(40, c.currentTime + 0.18);
    g.gain.setValueAtTime(Math.min(0.9, 0.25 + power * 0.08), c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.25);
    o.connect(g).connect(this.master); o.start(); o.stop(c.currentTime + 0.3);
  }
  chime(good = true) {
    if (!this.ctx || !this.on) return;
    const c = this.ctx;
    (good ? [660, 880, 1320] : [300, 220]).forEach((f, i) => {
      const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * 0.09;
      o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.4);
    });
  }
}
