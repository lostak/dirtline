// The air, as it is: sunlight scattered by its molecules (Rayleigh: blue six times as much as red), by the dust and damp low down
// (Mie: all colours, mostly onwards) and taken out by ozone high up. Out of the sun's height, how clear the air is and how high up
// one stands come the colour of the sky in every direction, of the sun, and of the haze before a far mountain. One bounce is worked out along
// each ray, all further ones together (after S. Hillaire, "A Scalable and Production Ready Sky and Atmosphere Rendering
// Technique", 2020). That is some milliseconds, once for each light; what is drawn is a short formula fitted to it (fitSky), which the
// sky and the haze share. Pure: no three.js, no DOM (Kickline has the same file).
export const AIR = {
  R: 6360000, TOP: 6460000,                       // m: the earth, and where the air ends
  RAY: [5.802e-6, 13.558e-6, 33.1e-6], RAY_H: 8000,        // a metre, at sea level; m over which it thins to a third
  MIE: 3.996e-6, MIE_A: 0.44e-6, MIE_H: 1200, G: 0.76,     // scattered and swallowed by dust in very clear air (times `dust`); how much of it goes onwards
  OZONE: [0.65e-6, 1.881e-6, 0.085e-6], OZONE_AT: [25000, 15000],
  STEPS: 20, SUN: [1, 0.95, 0.91],                // along a ray; sunlight before it meets the air
  GROUND: 0.25,                                   // of the light that falls on the land, so much goes up again
};
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), PI = Math.PI;
// what a metre of air does at height h: [Rayleigh, Mie, ozone], as shares
const airAt = (h) => [Math.exp(-h / AIR.RAY_H), Math.exp(-h / AIR.MIE_H), Math.max(0, 1 - Math.abs(h - AIR.OZONE_AT[0]) / AIR.OZONE_AT[1])];
const toEdge = (r, mu, R) => { const d = r * r * (mu * mu - 1) + R * R; return d < 0 ? -1 : -r * mu + Math.sqrt(d); };          // m to a sphere round the earth's middle, from inside it
const toGround = (r, mu) => { const d = r * r * (mu * mu - 1) + AIR.R * AIR.R; return mu >= 0 || d < 0 ? -1 : Math.max(0, -r * mu - Math.sqrt(d)); };   // -1: it misses the ground

export class Air {
  // dust: 1 very clear .. 4 a hazy valley
  // step by step, when a phone is riding meanwhile: const air = new Air(dust, true); yield* air.work()
  constructor(dust = 2.2, later = false) { this.dust = dust; this.nT = [32, 72]; this.nM = [6, 18]; if (!later) for (const _ of this.work()) ; }
  *work() { this.T = new Float32Array(this.nT[0] * this.nT[1] * 3); yield* this.through(this.T); this.M = new Float32Array(this.nM[0] * this.nM[1] * 3); yield* this.many(this.M); }
  // light left after the way out of the air from height h, the way up being mu: worked out once in a table, finer near the horizon
  *through(out) {
    const [H, U] = this.nT;
    for (let i = 0; i < H; i++, yield) for (let j = 0; j < U; j++) {
      const r = AIR.R + 1 + (AIR.TOP - AIR.R - 2) * (i / (H - 1)) ** 2, x = j / (U - 1) * 2 - 1, mu = Math.sign(x) * x * x, L = toEdge(r, mu, AIR.TOP), n = 28, d = [0, 0, 0];
      if (toGround(r, mu) >= 0) continue;
      for (let k = 0; k < n; k++) { const a = L * (k / n) ** 2, b = L * ((k + 1) / n) ** 2, s = (a + b) / 2, p = airAt(Math.sqrt(r * r + s * s + 2 * r * mu * s) - AIR.R); for (let c = 0; c < 3; c++) d[c] += p[c] * (b - a); }
      for (let c = 0; c < 3; c++) out[(i * U + j) * 3 + c] = Math.exp(-(AIR.RAY[c] * d[0] + (AIR.MIE + AIR.MIE_A) * this.dust * d[1] + AIR.OZONE[c] * d[2]));
    }
  }
  // (from the tables: between its four neighbours)
  read(A, [H, U], h, mu, out) {
    const y = Math.sqrt(clamp(h / (AIR.TOP - AIR.R), 0, 1)) * (H - 1), x = (Math.sign(mu) * Math.sqrt(Math.abs(clamp(mu, -1, 1))) + 1) / 2 * (U - 1), i = Math.min(H - 2, Math.floor(y)), j = Math.min(U - 2, Math.floor(x)), f = y - i, g = x - j;
    for (let c = 0; c < 3; c++) out[c] = (A[(i * U + j) * 3 + c] * (1 - g) + A[(i * U + j + 1) * 3 + c] * g) * (1 - f) + (A[((i + 1) * U + j) * 3 + c] * (1 - g) + A[((i + 1) * U + j + 1) * 3 + c] * g) * f;
    return out;
  }
  sunAt(h, mu, out = [0, 0, 0]) { return this.read(this.T, this.nT, h, mu, out); }
  // along a ray from height h, up by mu, with the sun muS up and nu between the two: what is scattered this way. M: with every further bounce
  along(h, mu, muS, nu, M, steps = AIR.STEPS, one = null) {
    const r = AIR.R + h, hit = toGround(r, mu), L = hit >= 0 ? hit : toEdge(r, mu, AIR.TOP), out = [0, 0, 0], T = [1, 1, 1], sun = [0, 0, 0], all = [0, 0, 0], full = [0, 0, 0], g = AIR.G;
    const pR = one ? 1 / (4 * PI) : 3 / (16 * PI) * (1 + nu * nu), pM = one ? 1 / (4 * PI) : 3 / (8 * PI) * (1 - g * g) * (1 + nu * nu) / ((2 + g * g) * (1 + g * g - 2 * g * nu) ** 1.5);
    for (let k = 0; k < steps; k++) {
      const a = L * (k / steps) ** 2, b = L * ((k + 1) / steps) ** 2, s = (a + b) / 2, q = Math.sqrt(r * r + s * s + 2 * r * mu * s), y = q - AIR.R, p = airAt(y), up = clamp((r * muS + s * nu) / q, -1, 1);
      this.sunAt(y, up, sun); if (M) this.read(this.M, this.nM, y, up, all);
      for (let c = 0; c < 3; c++) {
        const ray = AIR.RAY[c] * p[0], mie = AIR.MIE * this.dust * p[1], ext = ray + mie + AIR.MIE_A * this.dust * p[1] + AIR.OZONE[c] * p[2], t = Math.exp(-ext * (b - a)), held = ext > 0 ? T[c] * (1 - t) / ext : 0;
        out[c] += held * (sun[c] * (ray * pR + mie * pM) + (M ? all[c] * (ray + mie) : 0)); full[c] += held * (ray + mie); T[c] *= t;
      }
    }
    if (hit >= 0) { const q = AIR.R, up = clamp((r * muS + L * nu) / q, -1, 1); this.sunAt(1, up, sun); for (let c = 0; c < 3; c++) out[c] += T[c] * sun[c] * Math.max(0, up) * AIR.GROUND / PI; }
    return one ? [out, full] : out;
  }
  // light that has bounced twice and more, from all round, for heights and heights of the sun
  *many(out) {
    const [H, U] = this.nM, n = 6;
    for (let i = 0; i < H; i++) for (let j = 0; j < U; j++, yield) {
      const h = Math.max(10, (AIR.TOP - AIR.R) * (i / (H - 1)) ** 2 - 10), x = j / (U - 1) * 2 - 1, muS = Math.sign(x) * x * x, sS = Math.sqrt(1 - muS * muS), L = [0, 0, 0], F = [0, 0, 0];
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { const mu = 1 - 2 * (a + 0.5) / n, s = Math.sqrt(1 - mu * mu), nu = clamp(mu * muS + s * sS * Math.cos((b + 0.5) / n * PI), -1, 1), [o, f] = this.along(h, mu, muS, nu, false, 12, true); for (let c = 0; c < 3; c++) { L[c] += o[c] / (n * n); F[c] += f[c] / (n * n); } }
      for (let c = 0; c < 3; c++) out[(i * U + j) * 3 + c] = L[c] / (1 - Math.min(0.95, F[c]));
    }
  }
  // the sky in direction d with the sun at s (unit [x, y, z]), from h metres up: linear light, sunlight before the air being 1
  sky(d, s, h = 500) { return this.along(Math.max(1, h), d[1], s[1], clamp(d[0] * s[0] + d[1] * s[1] + d[2] * s[2], -1, 1), true).map((v, c) => v * AIR.SUN[c]); }
  // the sun itself, through the air
  sun(s, h = 500) { return this.sunAt(Math.max(1, h), s[1]).map((v, c) => v * AIR.SUN[c]); }
}

// The formula it is drawn with. For a direction d and the sun s: up = d.y ^ UP, q = how far d leans to the sun's side (its flat part along the
// sun's), and twelve colours, one for each of 1, up, up2, (1 - up)^4 times each of 1, q, q2. In display colour (linear ^ 1 / 2.2), as the sky is mixed.
export const SKYFIT = { UP: 0.55, N: 12, DIRS: [13, 14], NEAR_SUN: 0.86, TOP: 1.3 };
const powers = (h, q, out) => { const u = h ** SKYFIT.UP, w = (1 - u) ** 4, A = [1, u, u * u, w]; for (let i = 0; i < 4; i++) { out[i * 3] = A[i]; out[i * 3 + 1] = A[i] * q; out[i * 3 + 2] = A[i] * q * q; } return out; };
const flat = (s) => { const l = Math.hypot(s[0], s[2]); return l > 1e-4 ? [s[0] / l, s[2] / l] : [1, 0]; };
// F: 12 x [r, g, b]
export function skyFitAt(F, d, s) { const f = flat(s), p = powers(Math.max(0, d[1]), d[0] * f[0] + d[2] * f[1], []), c = [0, 0, 0]; for (let i = 0; i < SKYFIT.N; i++) for (let k = 0; k < 3; k++) c[k] += p[i] * F[i * 3 + k]; return c; }
// A x = b
function solve(A, b, n) {
  for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    for (let r = i + 1; r < n; r++) { const f = A[r][i] / A[i][i]; if (f) { for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; } } }
  const x = new Array(n); for (let i = n - 1; i >= 0; i--) { let v = b[i]; for (let c = i + 1; c < n; c++) v -= A[i][c] * x[c]; x[i] = v / A[i][i]; } return x;
}
// brightness past TOP / 2 is pressed together instead of cut off, all three colours alike: a sky toward the evening sun stays gold instead of going white
const press = (v) => { const a = SKYFIT.TOP / 2; return v < a ? v : a + a * (1 - Math.exp(-(v - a) / a)); };
// the sky's formula for the sun at s from h metres up; light: how bright (display colour's green, straight up). The sun's own glare is left out (NEAR_SUN: closer
// to it than this, as a cosine): that is drawn round it. Returns { F: 36 numbers, k: what linear light is multiplied by }
export function fitSky(air, s, h, light) { const g = fitting(air, s, h, light); let r; while (!(r = g.next()).done) ; return r.value; }
export function* fitting(air, s, h, light) {
  const f = flat(s), k = light ** 2.2 / air.sky([0, 1, 0], s, h)[1], n = SKYFIT.N, As = [0, 1, 2].map(() => Array.from({ length: n }, () => new Array(n).fill(0))), Bs = [0, 1, 2].map(() => new Array(n).fill(0)), [E, Z] = SKYFIT.DIRS;
  for (let i = 0; i < E; i++, yield) for (let j = 0; j < Z; j++) {
    const y = (i / (E - 1)) ** 2 * 0.998 + 0.002, a = (j + 0.5) / Z * PI, r = Math.sqrt(Math.max(0, 1 - y * y)), q = r * Math.cos(a), side = r * Math.sin(a), d = [f[0] * q - f[1] * side, y, f[1] * q + f[0] * side], nu = d[0] * s[0] + d[1] * s[1] + d[2] * s[2];
    let c; if (nu > SKYFIT.NEAR_SUN) c = air.along(Math.max(1, h), y, s[1], SKYFIT.NEAR_SUN, true).map((v, m) => v * AIR.SUN[m]); else c = air.sky(d, s, h);
    // (a step off counts for more where the colour is dark: there one sees it)
    const p = powers(y, q, []), v0 = c.map((x) => (x * k) ** (1 / 2.2)), top = Math.max(...v0, 1e-6), hold = press(top) / top, v = v0.map((x) => x * hold);
    for (let m = 0; m < 3; m++) { const w = 1 / (v[m] + 0.12) ** 2; for (let r1 = 0; r1 < n; r1++) { for (let c1 = 0; c1 < n; c1++) As[m][r1][c1] += w * p[r1] * p[c1]; Bs[m][r1] += w * p[r1] * v[m]; } }
  }
  const X = As.map((A, m) => { for (let i = 0; i < n; i++) A[i][i] += 1e-5; return solve(A, Bs[m], n); });
  return { F: Array.from({ length: n * 3 }, (_, i) => X[i % 3][Math.floor(i / 3)]), k };
}
// a plain sky from three colours (horizon, zenith, added half way) in the same form
export const plainSky = (hor, zen, mid = [0, 0, 0]) => { const F = new Array(36).fill(0); for (let c = 0; c < 3; c++) { F[c] = hor[c]; F[9 + c] = zen[c] - hor[c] + 4 * mid[c]; F[18 + c] = -4 * mid[c]; } return F; };
