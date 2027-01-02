// What the land itself sounds like: water you hear before you see it, and crickets after dark. Pure (tested); src/sound.js
// plays it, on the same lease as every other loop.
import { CREEK, foamShare } from './creek.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export const BROOK = {
  REACH: 75,             // m: past this none is heard
  EVERY: 0.25,           // s between two looks at where the water is
  CALM: 0.3,             // of the noise of white water, that water without a drop makes
  WIDE: 3,               // m: a creek this wide has the full noise
  GAIN: 0.4, NEAR: 16,  // the loudest it gets, and how the noise of a piece of it eases off close by (m squared)
};
// What is heard at (x, z) of the creeks in `list` (Creeks.around: { x, z, w, g: its grade }), one piece of STEP m each:
// { loud 0..1, rush 0..1 (a murmur .. white water), x, z: where it seems to come from }, or null
export function brookAt(list, x, z) {
  let e = 0, r = 0, sx = 0, sz = 0;
  for (const p of list) {
    const d2 = (p.x - x) ** 2 + (p.z - z) ** 2, d = Math.sqrt(d2); if (d >= BROOK.REACH) continue;
    const foam = foamShare(Math.abs(p.g)), v = Math.min(1.6, p.w / BROOK.WIDE) * (BROOK.CALM + (1 - BROOK.CALM) * foam) * CREEK.STEP / (d2 + BROOK.NEAR) * (1 - d / BROOK.REACH) ** 2;
    e += v; r += v * foam; sx += v * p.x; sz += v * p.z;
  }
  return e > 1e-5 ? { loud: Math.min(1, Math.sqrt(e)), rush: r / e, x: sx / e, z: sz / e } : null;
}
export const brookGain = (loud) => BROOK.GAIN * clamp(loud, 0, 1);
// left (-1) or right (1) of the camera, whose right is (rx, rz): all round you when you stand in it
export function brookPan(b, x, z, rx, rz) { const dx = b.x - x, dz = b.z - z, d = Math.hypot(dx, dz); return clamp((dx * rx + dz * rz) / (d + 6) / (Math.hypot(rx, rz) || 1), -1, 1); }

// Crickets: seconds of them in one loop, each with its own note, pace and distance. A chirp is three or four quick pulses.
export const CRICKETS = { SECS: 6, GAIN: 0.085, N: 7, NOTE: [3900, 4900], CHIRPS: [9, 17], PULSE: 0.016, GAP: 0.03 };
// level: how dark it is (the helmet lamp's strength, 0..1); wet: rain hushes them
export const cricketGain = (level, rain) => CRICKETS.GAIN * clamp(level, 0, 1) * (1 - clamp(rain * 1.5, 0, 1));
export function cricketLoop(rate, C = CRICKETS) {
  const n = Math.round(rate * C.SECS), out = new Float32Array(n), h = (i, k) => { const v = Math.sin(i * 12.9898 + k * 78.233 + 4.1) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < C.N; i++) {
    const note = C.NOTE[0] + (C.NOTE[1] - C.NOTE[0]) * h(i, 1), chirps = Math.round(C.CHIRPS[0] + (C.CHIRPS[1] - C.CHIRPS[0]) * h(i, 2)), vol = 0.16 + 0.5 * h(i, 3) ** 2, pulses = 3 + (h(i, 4) > 0.5 ? 1 : 0), len = Math.round(C.PULSE * rate);
    for (let c = 0; c < chirps; c++) {
      if (h(i * 31 + c, 5) < 0.12) continue;   // it stops to listen
      const at = ((c + h(i, 6) + 0.1 * h(i * 31 + c, 7)) / chirps) * n;
      for (let p = 0; p < pulses; p++) for (let k = 0, s = Math.round(at + p * C.GAP * rate); k < len; k++) out[(s + k) % n] += vol * Math.sin(Math.PI * k / len) ** 2 * Math.sin(2 * Math.PI * note * k / rate);
    }
  }
  let most = 1e-6; for (const v of out) most = Math.max(most, Math.abs(v)); for (let k = 0; k < n; k++) out[k] /= most; return out;
}

// A campfire near by: a low flutter under it and, over that, twigs that snap, in bursts and never in step
export const CRACKLE = { SECS: 7, GAIN: 0.34, SNAPS: 95 };
export const lavaGain = (loud) => 1.4 * clamp(loud, 0, 1);   // (a lake of lava: most of it is under what a small speaker plays)
export const crackleGain = (loud) => CRACKLE.GAIN * clamp(loud, 0, 1);
export function crackleLoop(rate, C = CRACKLE) {
  const n = Math.round(rate * C.SECS), out = new Float32Array(n), h = (i, k) => { const v = Math.sin(i * 12.9898 + k * 78.233 + 9.7) * 43758.5453; return v - Math.floor(v); };
  let low = 0, seed = 7; const next = () => { seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9 | 0; return (seed >>> 0) / 4294967296 * 2 - 1; };
  for (let k = 0; k < n; k++) { const t = k / n * Math.PI * 2; low += (next() - low) * 0.035; out[k] = low * (0.5 + 0.2 * Math.sin(t * 23) + 0.16 * Math.sin(t * 41 + 1) + 0.1 * Math.sin(t * 67 + 2)); }
  const m = Math.round(rate * 0.02); for (let k = 0; k < m; k++) out[k] = out[k] * (k / m) + low * 0.5 * (1 - k / m);   // (its end runs into its beginning)
  let at = 0; for (let i = 0; i < C.SNAPS; i++) {
    at = h(i, 1) < 0.55 ? at + 0.012 + 0.07 * h(i, 2) : h(i, 3) * C.SECS; const vol = 0.12 + 0.88 * h(i, 4) ** 5, len = Math.round(rate * (0.0015 + 0.006 * h(i, 5))), s0 = Math.round(at * rate); for (let k = 0; k < len * 5; k++) out[(s0 + k) % n] += vol * next() * Math.exp(-k / len);
  }
  let most = 1e-6; for (const v of out) most = Math.max(most, Math.abs(v)); for (let k = 0; k < n; k++) out[k] /= most; return out;
}
