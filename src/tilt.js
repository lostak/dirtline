// Steering by turning the phone like a pair of handlebars, for those who like it better than the pad (Settings: off at first). Which way is
// down comes from the phone's own sense of it, so it works however far it is leant back and whichever way round it is held. The pad keeps
// pedalling and braking, and steers on top. Pure but for the few lines in TiltSteer that listen.
export const TILT = {
  DEAD: 2, FULL: { 1: 32, 2: 20 },   // degrees from level that do nothing; that turn the bars all the way (easy, quick)
  CURVE: 0.45,                        // of the way from a straight line to a square: fine near the middle
  EASE: 22,                           // 1/s: a hand trembles
  AIR: 0.5,                           // in the air it spins the bike: half as much
  STALE: 4000, WAIT: 1500,            // ms without news after which the bars are straight (a phone lying dead still has none either); to wait for the first
};
const RAD = Math.PI / 180;
// how far the right edge of the picture is lower than the left, degrees. beta, gamma: DeviceOrientationEvent; angle: screen.orientation.angle
export function rollOf(beta, gamma, angle = 0) {
  if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return 0;
  const x = Math.cos(beta * RAD) * Math.sin(gamma * RAD), y = -Math.sin(beta * RAD), a = angle * RAD;   // down, along the phone's own right and top
  return Math.asin(Math.min(1, Math.max(-1, x * Math.cos(a) - y * Math.sin(a)))) / RAD;
}
// -1 (left) .. 1 (right). kind: '1' easy, '2' quick
export function steerOf(roll, kind) {
  const full = TILT.FULL[kind]; if (!full) return 0; const t = Math.min(1, Math.max(0, Math.abs(roll) - TILT.DEAD) / (full - TILT.DEAD)); return Math.sign(roll) * (t + (t * t - t) * TILT.CURVE);
}
export class TiltSteer {
  constructor(win = globalThis) { this.win = win; this.kind = '0'; this.to = 0; this.at = 0; this.heard = -Infinity; this.last = 0; this.hear = (e) => { const o = win.screen && win.screen.orientation; this.to = steerOf(rollOf(e.beta, e.gamma, o ? o.angle : win.orientation || 0), this.kind); if (e.beta != null) this.heard = win.performance.now(); }; }
  get can() { return typeof this.win.DeviceOrientationEvent === 'function'; }
  // iPhones ask their owner first, and only on a tap: ask: it is one. (Some Chromes answer 'prompt' and tell all the same.) -> true when it may listen
  async set(kind, ask = false) {
    const turn = this.turn = (this.turn || 0) + 1, on = kind in TILT.FULL, D = this.win.DeviceOrientationEvent; if (!on || !this.can) { this.kind = '0'; this.to = this.at = 0; this.win.removeEventListener('deviceorientation', this.hear); return false; }
    if (typeof D.requestPermission === 'function' && !this.allowed) { if (!ask) return false; try { this.allowed = (await D.requestPermission()) !== 'denied'; } catch { this.allowed = false; } if (!this.allowed || turn !== this.turn) return false; }   // (switched off again before the phone answered: then it stays off)
    this.kind = kind; this.win.addEventListener('deviceorientation', this.hear); return true;
  }
  // the bars now, eased
  read(air = false) {
    if (this.kind === '0') return 0; const now = this.win.performance.now(), dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000)); this.last = now;
    this.at += ((now - this.heard > TILT.STALE ? 0 : this.to) - this.at) * (1 - Math.exp(-TILT.EASE * dt)); return Math.abs(this.at) < 0.004 ? 0 : this.at * (air ? TILT.AIR : 1);
  }
}
