// Waves as the wind makes them: a spectrum of thousands of them, each running at the speed its length gives it, summed with a fast Fourier transform
// into one small picture of the water's slopes that repeats without a seam. Worked out here and not on the graphics chip: two transforms of 64 x 64
// a frame take a fraction of a millisecond, need no drawing passes and no floating point textures, and so run the same on every phone.
// Pure: no three.js, no DOM, nothing about the place. In: how big the patches are, the wind, the time. Out: `px`, N x N x 4 bytes:
//   R, G  the slope along x and along z of the long waves, in a patch of size[0] m     (byte / 127.5 - 1) * reach[0]
//   B, A  the same of the short ones, in a patch of size[1] m                           (byte / 127.5 - 1) * reach[1]
// The two patches hold different lengths (none is in both), so laying one over the other, turned a little, hides that either repeats.
export const WAVES = {
  N: 64, SIZE: [34, 7.9],   // m: neither divides the other
  SPLIT: 2.3,               // m: longer waves are in the first patch, shorter ones in the second
  LEAST: 0.27,              // m: the shortest there is (two texels and a bit)
  WIND: 4.5,                // m/s: what blows over a lake on a fair day
  FETCH: 8000,              // m of water the wind has had to raise them (a small lake has the short ones of these only)
  SPREAD: 2,                // how closely they keep to the wind's way (a power of the cosine), and
  BACK: 0.12,               // how much of them runs against it, all the same: from the shores
  SIGMAS: 4,                // the bytes reach this many times the mean slope
  LONG: 3,                  // steps
  G: 9.81, FILM: 7.4e-5,    // gravity; the water's skin (surface tension over density), which rules the smallest
};
// rad/s of a wave of k rad/m: on deep water, with the skin's pull
export const pace = (k) => Math.sqrt(WAVES.G * k + WAVES.FILM * k * k * k);
// how high the sea stands at each frequency under a wind of U m/s after F m of water (Hasselmann and others 1973, JONSWAP): m2 s
export function jonswap(w, U = WAVES.WIND, F = WAVES.FETCH) {
  if (!(w > 0)) return 0; const g = WAVES.G, x = g * F / (U * U), wp = 22 * (g / U) * x ** -0.33, a = 0.076 * x ** -0.22, s = w <= wp ? 0.07 : 0.09, r = Math.exp(-((w - wp) ** 2) / (2 * s * s * wp * wp));
  return a * g * g / w ** 5 * Math.exp(-1.25 * (wp / w) ** 4) * 3.3 ** r;
}
// seeded, so that everybody has the same water
const dice = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// The inverse transform of N x N complex numbers, in place (no factor before the sum). N: a power of two
export class Fft {
  constructor(N) {
    this.N = N; const bits = Math.log2(N); this.rev = new Uint16Array(N); for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b); this.rev[i] = r; }
    this.c = new Float32Array(N / 2); this.s = new Float32Array(N / 2); for (let i = 0; i < N / 2; i++) { this.c[i] = Math.cos(2 * Math.PI * i / N); this.s[i] = Math.sin(2 * Math.PI * i / N); }
  }
  // `lines` transforms at once, side by side: item i of line l is at i * hop + l * next
  run(re, im, hop, next, lines) {
    const { N, rev, c, s } = this, end = lines * next;
    for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) for (let l = 0, a = i * hop, b = j * hop; l < end; l += next) { const x = re[a + l], y = im[a + l]; re[a + l] = re[b + l]; im[a + l] = im[b + l]; re[b + l] = x; im[b + l] = y; } }
    for (let half = 1, step = N / 2; half < N; half *= 2, step /= 2) for (let k = 0; k < half; k++) {
      const wr = c[k * step], wi = s[k * step];
      for (let i = k; i < N; i += half * 2) for (let l = 0, a = i * hop, b = (i + half) * hop; l < end; l += next) {
        const br = re[b + l], bi = im[b + l], tr = br * wr - bi * wi, ti = br * wi + bi * wr, ar = re[a + l], ai = im[a + l]; re[b + l] = ar - tr; im[b + l] = ai - ti; re[a + l] = ar + tr; im[a + l] = ai + ti;
      }
    }
  }
  inverse(re, im) { this.run(re, im, 1, this.N, this.N); this.run(re, im, this.N, 1, this.N); }
}

export class Waves {
  // toward: the way the wind blows (x, z)
  constructor({ N = WAVES.N, size = WAVES.SIZE, wind = WAVES.WIND, fetch = WAVES.FETCH, toward = [0.8, 0.6], split = WAVES.SPLIT, least = WAVES.LEAST, seed = 7 } = {}) {
    this.N = N; this.size = size; this.px = new Uint8Array(N * N * 4).fill(128); this.fft = new Fft(N); this.re = new Float32Array(N * N); this.im = new Float32Array(N * N); this.reach = [0, 0]; this.next = 0;
    const roll = dice(seed), l = Math.hypot(...toward) || 1, ux = toward[0] / l, uz = toward[1] / l, normal = () => Math.sqrt(-2 * Math.log(1 - roll())) * Math.cos(2 * Math.PI * roll());
    this.sets = size.map((L, c) => {
      const from = c ? 2 * Math.PI / split : 0, to = 2 * Math.PI / (c ? least : split), dk = 2 * Math.PI / L, list = []; let sum = 0;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const nx = i < N / 2 ? i : i - N, nz = j < N / 2 ? j : j - N, kx = nx * dk, kz = nz * dk, k = Math.hypot(kx, kz), a = normal(), b = normal(); if (!nx && !nz || k < from || k >= to || Math.abs(nx) >= N / 2 - 1 || Math.abs(nz) >= N / 2 - 1) continue;
        const w = pace(k), along = (kx * ux + kz * uz) / k, side = Math.abs(along) ** (2 * WAVES.SPREAD) * (along > 0 ? 1 : WAVES.BACK), per = (WAVES.G + 3 * WAVES.FILM * k * k) / (2 * w);   // (dw/dk)
        const S = jonswap(w, wind, fetch) * per / k * side * SPREAD_SUM, h = Math.sqrt(S) / 2 * dk; if (!(h > 0)) continue;
        list.push(j * N + i, ((N - j) % N) * N + (N - i) % N, a * h, b * h, kx, kz, w); sum += 4 * k * k * h * h;
      }
      this.reach[c] = Math.sqrt(sum / 2) * WAVES.SIGMAS || 1;   // (the mean along one axis)
      return new Float32Array(list);
    });
  }
  // the water at time t (s). The long waves are slow: they are laid anew every LONG steps, the short ones each time
  step(t) { if (this.next-- <= 0) { this.lay(0, t); this.next = WAVES.LONG - 1; } this.lay(1, t); return this.px; }
  lay(c, t) {
    const { re, im, N, px } = this, S = this.sets[c], k = 127.5 / this.reach[c]; re.fill(0); im.fill(0);
    // each wave h e^i(kx - wt) and its mirror image, which together are real; two slopes are packed as one complex picture: x + i z
    for (let q = 0; q < S.length; q += 7) {
      const a = S[q + 6] * t, co = Math.cos(a), si = Math.sin(a), hr = S[q + 2] * co + S[q + 3] * si, hi = S[q + 3] * co - S[q + 2] * si, kx = S[q + 4], kz = S[q + 5], at = S[q], to = S[q + 1];
      re[at] -= hi * kx + hr * kz; im[at] += hr * kx - hi * kz;       // (i kx - kz) h
      re[to] += hr * kz - hi * kx; im[to] -= hr * kx + hi * kz;       // (-i kx + kz) h*
    }
    this.fft.inverse(re, im);
    for (let i = 0, o = c * 2, n = N * N; i < n; i++, o += 4) { const x = re[i] * k + 127.5, z = im[i] * k + 127.5; px[o] = x < 0 ? 0 : x > 255 ? 255 : x + 0.5; px[o + 1] = z < 0 ? 0 : z > 255 ? 255 : z + 0.5; }
  }
}
// so that the spread over all ways comes to one
const SPREAD_SUM = (() => { let s = 0; for (let i = 0; i < 720; i++) { const c = Math.cos(i * Math.PI / 360); s += Math.abs(c) ** (2 * WAVES.SPREAD) * (c > 0 ? 1 : WAVES.BACK) * Math.PI / 360; } return 1 / s; })();
