// Graphics on Auto: pick the quality from what the device's GPU can do, not just "it's a phone". A phone used to
// get Low whatever it was (a 2026 flagship included): blurry (1x pixels) and without the far view, ground detail
// or the post pass. Now a current high-end phone GPU gets Medium; the resolution scaler (src/perf.js) trims pixels
// when it's busy, and if even that can't keep it smooth, Auto steps down to Low for the next ride and remembers.
// Pure (tested): the game hands in the WebGL renderer string and the device's numbers.

// The GPU family and generation from a WebGL renderer string (WEBGL_debug_renderer_info): 'medium' for one that
// runs Medium smoothly on a phone, 'low' for an older or unknown phone GPU.
export function phoneGpuTier(renderer) {
  const r = String(renderer || '');
  let m;
  if ((m = /Adreno[^0-9]*(\d{3})/i.exec(r))) return +m[1] >= 660 ? 'medium' : 'low';           // 660: Snapdragon 888; 7xx/8xx: 8 Gen 1 and later
  if (/Immortalis/i.test(r)) return 'medium';                                                       // Arm's flagship (Dimensity 9x00)
  if ((m = /Mali-G(\d+)/i.exec(r))) { const n = +m[1]; return (n >= 100 ? n >= 710 : n >= 78) ? 'medium' : 'low'; }   // G78 (Pixel 6) .. G715 / G720 / G925
  if (/PowerVR\s*D-Series|DXT-/i.test(r)) return 'medium';                                         // Pixel 10 (Tensor G5)
  if (/Xclipse/i.test(r)) return 'medium';                                                          // Samsung's RDNA (Exynos 2200+)
  if (/Apple/i.test(r)) return 'medium';                                                            // iPhone / iPad (A14 and later run it fine)
  return 'low';
}

// The quality Auto picks. dev: { touch, renderer, memory (GB, navigator.deviceMemory), cores, screenMin (css px) }.
// cap: a tier Auto stepped down to earlier on this device (AutoGuard), never exceeded.
const ORDER = ['low', 'medium', 'high'];
export function autoQuality(dev, cap = null) {
  let q;
  if (dev.touch) {
    q = phoneGpuTier(dev.renderer);
    if ((dev.memory || 4) < 4) q = 'low';                                 // little memory: the streamed world won't fit Medium
    if (q === 'low' && (dev.memory || 4) >= 6 && (dev.screenMin || 0) >= 600) q = 'medium';   // tablets (the old rule)
  } else q = (dev.cores || 4) >= 8 ? 'high' : 'medium';
  if (cap && ORDER.includes(cap) && ORDER.indexOf(q) > ORDER.indexOf(cap)) q = cap;
  return q;
}
// the quality in force: a chosen one, or Auto's pick
export const effectiveQuality = (setting, dev, cap) => (ORDER.includes(setting) ? setting : autoQuality(dev, cap));

// Auto's safety net: while riding on Auto above Low, if frames stay slow (ema over SLOW ms) for HOLD seconds even
// with the resolution scaler at its floor, the device can't keep up: step down (applies to the next ride).
export const GUARD = { SLOW: 30, HOLD: 10, WARM: 20 };   // WARM: s of a ride not judged (the world is still streaming in)
export class AutoGuard {
  constructor() { this.reset(); }
  // ms: this frame's length; atFloor: the scaler can't trim more pixels. Returns true once when it's time to step down.
  sample(ms, atFloor) {
    if (this.fired || !(ms > 0) || ms > 250) return false;   // a stall or a hidden tab: not a frame
    this.age += ms / 1000;
    this.ema += (ms - this.ema) * 0.05;
    if (this.age < GUARD.WARM) return false;
    this.t = atFloor && this.ema > GUARD.SLOW ? this.t + ms / 1000 : 0;
    if (this.t >= GUARD.HOLD) { this.fired = true; return true; }
    return false;
  }
  reset() { this.ema = 16.7; this.t = 0; this.age = 0; this.fired = false; }
}
// one step down from q
export const stepDown = (q) => ORDER[Math.max(0, ORDER.indexOf(q) - 1)];
// Settings saved before Auto existed hold the old automatic pick as if chosen. Once: a stored quality equal to
// what the old rule gave this device becomes Auto (the old rule: touch -> low unless a 6 GB+ tablet).
export function migrateQuality(stored, dev) {
  if (!stored || stored.qv >= 2) return stored;
  const old = dev.touch ? ((dev.memory || 4) >= 6 && (dev.screenMin || 0) >= 600 ? 'medium' : 'low') : (dev.cores || 4) >= 8 ? 'high' : 'medium';
  const out = { ...stored, qv: 2 };
  if (!stored.quality || stored.quality === old) out.quality = 'auto';
  return out;
}
