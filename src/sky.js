// The sky as it is drawn: the formula src/atmosphere.js fits to the real scattering of sunlight, as numbers for the shaders. The sky and the
// haze before the mountains read the same ones, so a far ridge always goes into exactly the sky behind it. The three clear lights come
// ready worked out (READY: nothing to wait for at the start); then the air is worked out bit by bit while you ride, and the sky goes over to the one of
// your own height above the sea and, by Live light, of where the sun stands now. Pure: no three.js, no DOM.
import { Air, AIR, SKYFIT, fitting, plainSky, skyFitAt } from './atmosphere.js';

export const AIRY = { DUST: 2.2, AT: 900, STEP: 300, TOP: 4200, SLICE: 1.2, EASE: 0.9, GLOW: [1, 0.96, 0.9] };   // how clear the air is; m: the height READY is for; heights in steps of so many; ms a frame to work it out; 1/s: how the sky goes over; the glow round a sun nobody worked out
// F (12 x rgb), then where the sun is, flat (x, z), then how much more of each colour the haze takes out than of green, then the glow round the sun
// (READY: 12 x rgb and the glow's rgb)
export const SKY_N = 15;
export const SKY_F = new Float32Array(SKY_N * 3).fill(0); SKY_F[36] = 1; SKY_F.fill(1, 39, 42); SKY_F.set(AIRY.GLOW, 42);
// a sun at compass direction dir, but el degrees up: evening colours are those of a lower sun than the light comes from
export const sunFor = (dir, el) => { const l = Math.hypot(dir[0], dir[2]) || 1, e = el * Math.PI / 180; return [dir[0] / l * Math.cos(e), Math.sin(e), dir[2] / l * Math.cos(e)]; };
export const READY = {
  day: [0.7768, 1.1475, 1.3728, -0.0172, -0.0108, -0.0206, 0.3124, 0.4339, 0.0904, -0.9621, -1.4996, -1.483, 0.1021, 0.0757, 0.0909, -0.7481, -1.0858, 0, 0.4543, 0.7224, 0.6465, -0.004, 0.0274, 0.0374, 0.5498, 0.7878, -0.0469, 0.0799, -0.2602, -0.5121, 0.0625, 0.0346, 0.0283, -0.1945, -0.3473, -0.0241, 1, 0.9388, 0.8649],
  golden: [1.0009, 1.187, 0.9658, -0.0714, 0.0516, 0.1806, 0.8357, 0.7919, -0.2823, -1.4644, -1.7834, -0.9623, 0.2496, -0.1089, -0.4536, -1.9901, -1.9102, 1.3124, 0.7103, 0.8786, 0.3636, -0.1749, 0.0736, 0.3009, 1.3899, 1.3558, -1.0407, -0.1784, -0.5931, -0.5763, 0.1755, 0.0098, -0.1847, -0.6653, -0.7573, 0.2518, 1, 0.6807, 0.3927],
  dusk: [1.0372, 1.0893, 0.7026, -0.13, 0.1691, 0.327, 0.9328, 0.6197, -0.6019, -1.5596, -1.6631, -0.5026, 0.393, -0.4254, -0.8104, -2.2838, -1.4653, 2.1968, 0.7666, 0.8261, 0.1203, -0.2707, 0.2774, 0.5135, 1.6039, 1.0461, -1.686, -0.281, -0.6484, -0.4015, 0.3016, -0.066, -0.3454, -0.8063, -0.6191, 0.5795, 1, 0.5553, 0.2611],
};

const f2 = (v) => v.toFixed(2);
// skyClear(d): the clear sky in direction d, as displayed. skyLow(d): the same at the horizon under or over it
export const SKY_GLSL = `
#ifndef SKY_F
#define SKY_F
uniform vec3 skyF[${SKY_N}];
vec3 skyRise(vec2 d, float u) {   // (d: the flat part of the direction, u: its height to the ${f2(SKYFIT.UP)}: a constant where the height is one)
  float w = 1.0 - u, q = dot(d, skyF[12].xy); w *= w; w *= w;
  return max(skyF[0] + w * skyF[9] + u * (skyF[3] + u * skyF[6]) + q * (skyF[1] + w * skyF[10] + u * (skyF[4] + u * skyF[7]) + q * (skyF[2] + w * skyF[11] + u * (skyF[5] + u * skyF[8]))), 0.0);
}
vec3 skyClear(vec3 d) { return skyRise(d.xz, pow(max(d.y, 0.0), ${f2(SKYFIT.UP)})); }
vec3 skyLow(vec3 d) { float q = dot(d.xz, skyF[12].xy) / max(length(d.xz), 0.001); return max(skyF[0] + skyF[9] + q * (skyF[1] + skyF[10] + q * (skyF[2] + skyF[11])), 0.0); }
#endif`;
// JS twin
export const skyClear = (d, F = SKY_F) => skyFitAt(F, d, [F[36], 0, F[37]]).map((v) => Math.max(0, v));
// what stands for the whole sky where one colour has to do (clouds, water, fog): at the horizon, overhead, and added half way: all round, on the whole
export function means(F) {
  const at = (u) => [0, 1, 2].map((c) => { const w = (1 - u) ** 4, r2 = 1 - Math.min(1, u ** (1 / SKYFIT.UP)) ** 2; return Math.max(0, F[c] + w * F[27 + c] + u * (F[9 + c] + u * F[18 + c]) + r2 / 2 * (F[6 + c] + w * F[33 + c] + u * (F[15 + c] + u * F[24 + c]))); });
  const hor = at(0), zen = at(1), half = at(0.5); return { hor, zen, mid: half.map((v, c) => v - (hor[c] + zen[c]) / 2) };
}
// the haze takes out blue first, red last (Rayleigh), over what dust and damp take out of all alike. fog: how thick it is (a metre, green)
export const hazeTint = (fog, k = 1) => AIR.RAY.map((b) => Math.max(0.3, 1 + k * (b - AIR.RAY[1]) / Math.max(1e-6, fog * 1.9)));

// the sun's light as displayed, for the glow round it and the clouds it shines on: not quite as red as the disc itself, which shines through more air than they get
export const sunlit = (sun) => { const top = Math.max(...sun, 1e-6); return sun.map((v) => 0.18 + 0.82 * (v / top) ** (1 / 2.2)); };
// by a low sun the valleys lie in the shade, so the mist in them has the sky's colour and not the sunset's: its share, by the sun's height
export const inShade = (el) => { const t = Math.min(1, Math.max(0, (el - 1) / 7)); return 0.8 * (1 - t * t * (3 - 2 * t)); };
// L: a light (src/scene.js LIGHTS, or a mix of them: air = [the sun's height for its colours, degrees; how bright the sky is overhead], airK: how much of the sky is clear)
export class Skies {
  constructor() { this.want = new Float32Array(SKY_F); this.L = null; this.up = AIRY.AT; this.air = null; this.job = null; this.fit = null; this.turn = 0; this.done = ''; }
  clear(L) { return L.air ? Math.min(1, L.airK ?? 1) : 0; }
  // a new light: at once, from what is ready. hor, zen, mid: its own three colours (as displayed), for what of the sky is not clear
  set(L, hor, zen, mid) {
    this.L = L; this.plain = plainSky(hor, zen, mid); const k = this.clear(L);
    if (k > 0 && this.fit && this.done === this.key()) { this.mix(); SKY_F.set(this.want); this.turn++; return; }   // (the same sun on another side: the same sky, turned)
    this.fit = null; this.done = '';
    if (k > 0 && this.air && !this.job) { const g = this.fitJob(); while (!g.next().done) ; } else if (k > 0) { const r = ready(L); this.fit = r.slice(0, 36); this.glow = r.slice(36); } else this.glow = null;
    this.mix(); SKY_F.set(this.want); this.turn++;
  }
  mix() {
    const L = this.L, k = this.clear(L), l = Math.hypot(L.dir[0], L.dir[2]), F = this.want; for (let i = 0; i < 36; i++) F[i] = this.plain[i] * (1 - k) + (this.fit ? this.fit[i] * k : 0);
    F[36] = l > 1e-4 ? L.dir[0] / l : 1; F[37] = l > 1e-4 ? L.dir[2] / l : 0; F[38] = k * inShade(L.air ? L.air[0] : 90); F.set(hazeTint(L.fog, 1 - 0.5 * (L.night || 0)), 39); F.set(this.glow || AIRY.GLOW, 42);
  }
  *fitJob() {
    const L = this.L; if (!L.air) return;   // (the weather closed in while the air was being worked out)
    const key = this.key(), s = sunFor(L.dir, L.air[0]), r = yield* fitting(this.air, s, this.up, L.air[1]); if (this.L !== L) return;
    const sun = this.air.sun(s, this.up), top = Math.max(...sun, 1e-6); this.glow = sunlit(sun); this.fit = r.F; this.done = key; this.mix();
  }
  key() { return this.L && this.L.air ? `${this.L.air.map((v) => v.toFixed(2)).join()} ${this.up}` : ''; }
  // a frame: up: metres above the sea here; now(): ms. True when the colours moved
  tick(dt, up, now) {
    if (!this.L) return false; const at = Math.min(AIRY.TOP, Math.max(0, Math.round((up || 0) / AIRY.STEP) * AIRY.STEP));
    if (!this.job) { if (Math.abs(at - this.up) >= AIRY.STEP) this.up = at; if (this.clear(this.L) > 0 && this.done !== this.key()) this.job = this.work(); }
    if (this.job) { const t = now(); do { if (this.job.next().done) { this.job = null; break; } } while (now() - t < AIRY.SLICE); }
    let off = 0; const k = 1 - Math.exp(-dt * AIRY.EASE); for (let i = 0; i < SKY_F.length; i++) { const d = this.want[i] - SKY_F[i]; if (d) { off = Math.max(off, Math.abs(d)); SKY_F[i] = Math.abs(d) < 0.0008 ? this.want[i] : SKY_F[i] + d * k; } }
    if (off) this.turn++; return off > 0;
  }
  *work() { if (!this.air) { const a = new Air(AIRY.DUST, true); yield* a.work(); this.air = a; } yield* this.fitJob(); }
}
// the ready skies nearest to this light's sun, between two of them by its height
function ready(L) {
  const list = Object.entries(ATS).sort((a, b) => a[1] - b[1]), el = L.air[0]; let i = 0; while (i < list.length - 2 && el > list[i + 1][1]) i++;
  const [a, b] = [list[i], list[i + 1]], t = Math.min(1, Math.max(0, (el - a[1]) / (b[1] - a[1]))); return READY[a[0]].map((v, k) => v + (READY[b[0]][k] - v) * t);
}
export const ATS = { dusk: 0.8, golden: 2.8, day: 38 };   // degrees: the suns of READY
