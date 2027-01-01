// A thunderstorm: lightning over the mountains and the thunder after it, as long after as sound takes to come from there. It comes with the Storm
// light, and with Live light when it storms at the real place. When and where it strikes is worked out from the clock and the place, so a crew
// sees the same lightning; each hears its thunder where they are. Pure: src/storm-look.js draws it, src/sound.js makes the noise.
//
// Nobody is to be harmed by it: a strike is one flash and at most one weaker one after it, never two strikes within GAP seconds, it comes up
// over several frames, and for who asks their device for less motion it is a faint glow.
import { hashStr, rng } from './geo.js';

export const STORM = {
  SLOT: 13, SHARE: 0.8, GAP: 4,           // s: there is one in so many of these slots; s at least between two
  NEAR: 700, FAR: 9000,                   // m from the middle of the park it strikes
  RISE: 0.05, FALL: 0.17, AGAIN: [0.38, 0.5], LESS: 0.55, LASTS: 1.3,   // s: how a flash comes and goes; when a second one comes down the same way, and how bright
  SOUND: 343,                             // m/s
  TOP: 1500, STEPS: 26, WILD: 0.17, TWIGS: 4,      // m the cloud is over the ground; the bolt's pieces; how far it strays, a share of its length; its branches
  LOOK: { zen: '#47525d', hor: '#8a939b', si: 0.24, hi: 1.38, hs: '#bcc6cf', fog: 0.00027, exp: 1.02, storm: 1 },   // over Rain (src/scene.js LIGHTS)
  CALM: 0.25,                             // of the flash that is left with less motion
};
const S = STORM;
// WMO weather codes: a thunderstorm, and one with hail
export const thundery = (code) => code >= 95 && code <= 99;
// a light with the storm in it: the rain's, darker
export const stormy = (L) => ({ ...L, ...S.LOOK });
export const placeKey = (lat, lon) => `${lat.toFixed(2)},${lon.toFixed(2)}`;

// the strike in slot n at this place, or null: { at (s, of the clock), x, z (m from the middle of the park), d, again (s after it, or 0), seed }
export function strikeIn(key, n) {
  const r = rng(hashStr(`storm/${key}/${n}`)); if (r() >= S.SHARE) return null;
  const at = (n + r() * (1 - S.GAP / S.SLOT)) * S.SLOT, a = r() * Math.PI * 2, d = S.NEAR + (S.FAR - S.NEAR) * r() ** 1.2;
  return { at, x: Math.sin(a) * d, z: -Math.cos(a) * d, d, again: r() < 0.55 ? S.AGAIN[0] + (S.AGAIN[1] - S.AGAIN[0]) * r() : 0, seed: Math.floor(r() * 1e9), n };
}
// those of the last `back` s and the slot that runs, oldest first
export function strikesAt(key, t, back = 40) { const out = []; for (let n = Math.floor((t - back) / S.SLOT); n <= Math.floor(t / S.SLOT); n++) { const s = strikeIn(key, n); if (s && s.at <= t && s.at > t - back) out.push(s); } return out; }

// how bright it is t s after it struck, 0 .. 1
const one = (t) => (t <= 0 ? 0 : t < S.RISE ? t / S.RISE : Math.exp(-(t - S.RISE) / S.FALL));
export const flashOf = (s, t) => (t >= 0 && t < S.LASTS ? Math.min(1, Math.max(one(t), s.again ? S.LESS * one(t - s.again) : 0)) * Math.min(1, (S.LASTS - t) / 0.3) : 0);
// how much of it lights the land round who is d m off
export const lightAt = (d) => 0.22 + 0.78 / (1 + (d / 2600) ** 2);
// when its thunder is heard d m off (s after the flash), how loud (0 .. 1), how long it rolls, and how sharp it is: near by it cracks, far off it only rumbles
export const thunderOf = (d) => ({ after: d / S.SOUND, loud: Math.min(1, (1300 / Math.max(700, d)) ** 0.75), long: 2.6 + Math.min(4.5, d / 1500), crack: Math.max(0, 1 - d / 2200) });
// what Live light and the hint say of it: how far it is, from the seconds
export const milesOff = (d, imperial) => (imperial ? `${(d / 1609).toFixed(1)} mi` : `${(d / 1000).toFixed(1)} km`);

// The way a bolt takes, from the cloud to the ground: [{ pts: [[across, up], ...], w }], the channel first, then its branches. Metres, up from
// where it strikes; across: to the side as it is seen. h: how high the cloud is
export function boltWay(seed, h = S.TOP) {
  const r = rng(seed), line = (x, y, x1, y1, n, wild) => {
    // halved again and again, each middle a little out of line
    let P = [[x, y], [x1, y1]], out = Math.hypot(x1 - x, y1 - y) * wild; while (P.length <= n) { const Q = [P[0]]; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], k = (r() - 0.5) * out, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; Q.push([(a[0] + b[0]) / 2 + k * (a[1] - b[1]) / l, (a[1] + b[1]) / 2 + k * (b[0] - a[0]) / l * 0.5], b); } P = Q; out *= 0.55; } return P;
  };
  const top = (r() - 0.5) * h * 0.7, main = line(top, h, 0, 0, S.STEPS, S.WILD), out = [{ pts: main, w: 1 }];
  for (let i = 0; i < S.TWIGS; i++) { const k = Math.floor(main.length * (0.15 + 0.55 * r())), a = main[k], side = r() < 0.5 ? -1 : 1, l = h * (0.12 + 0.22 * r()); out.push({ pts: line(a[0], a[1], a[0] + side * l * (0.5 + 0.5 * r()), Math.max(h * 0.05, a[1] - l), 8, S.WILD * 1.3), w: 0.4 }); }
  return out;
}

// The storm as the ride goes by. tick(key, t, x, z): t the clock (s), x, z where you are -> { light (0 .. 1), strike (the one that is seen), age, heard: [those whose thunder comes now] }
export class Storm {
  constructor() { this.key = null; this.last = 0; this.calm = 1; }
  stop() { this.key = null; return { light: 0, strike: null, age: 0, heard: [] }; }
  tick(key, t, x, z) {
    if (key !== this.key || t < this.last || t - this.last > 5) { this.key = key; this.last = t; }   // (just come, or the page slept: nothing of before)
    const out = { light: 0, strike: null, age: 0, heard: [] };
    for (const s of strikesAt(key, t)) {
      const d = Math.hypot(s.x - x, s.z - z), age = t - s.at, k = flashOf(s, age) * lightAt(d) * this.calm, when = s.at + thunderOf(d).after;
      if (age < S.LASTS) { out.light = Math.max(out.light, k); out.strike = s; out.age = age; }
      if (when > this.last && when <= t) out.heard.push({ s, d, x: s.x, z: s.z });
    }
    this.last = t; return out;
  }
}
