// Water that moves: the shallow water equations, solved on a small square of ground that goes along with the rider. What stands or runs there (a puddle, a
// creek, a lake's edge) has a depth and a current at rest; wheels, stones and drops push it, and what they push runs on: rings go out and come back from the
// banks, a wheel leaves a wake, a creek piles up before a stone and curls behind it. Worked out here on the processor (some 4,000 cells, a fraction of
// a millisecond a step) and only while there is water to move.
// Pure: no three.js, no DOM. The square's cells lie fast in the world and wrap round (cell = floor(x / CELL) mod N), so nothing is moved when the rider is,
// and a repeating texture shows them where they are. Out: `px`, N x N x 4 bytes: slope along x and z (byte / 127.5 - 1) * REACH, foam, 255 where there is water.
export const FLUID = {
  N: 64, CELL: 0.15,        // cells a side, and how wide each is (m): 9.6 m
  EDGE: [0.7, 0.96],        // share of the way out from the middle over which waves are stilled, and the picture fades
  G: 9.81, DEEP: 0.5,       // m: deeper than this it moves as if it were this deep (the waves would outrun the cells)
  DRAG: 0.9, SKIN: 0.012,   // 1/s: how soon it comes to rest, or back to its current; m2/s: how thick it is
  FOAM: [0.5, 1.1, 1.3],    // white from this much squeezing (1/s), how fast it turns white, and s until it is gone
  REACH: 0.6, MOST: 0.12,   // the steepest slope a byte tells; m: no wave is higher
  STEP: 1 / 45,             // s: the longest step
  LOOK: 72,                 // spots a frame of which the depth is asked, at most, and
  AGAIN: 6,                 // of those that are known already
  CALM: 6e-4,               // m: lower than this all over, nothing moves
};
const wrap = (i, N) => ((i % N) + N) % N;
export class Shallow {
  // rest(x, z, out): what is there at rest: out[0] its depth (m, 0: none), out[1], out[2] its current (m/s)
  constructor(rest, { N = FLUID.N, cell = FLUID.CELL } = {}) {
    this.rest = rest; this.N = N; this.cell = cell; this.size = N * cell; const n = N * N;
    for (const k of ['D', 'Ux', 'Uz', 'e', 'u', 'v', 'f', 'e2', 'u2', 'v2', 'f2']) this[k] = new Float32Array(n); this.px = new Uint8Array(n * 4); this.blank();
    // the depth is asked for on every other cell each way; which spot of the world each of those last told of
    this.M = N / 2; this.sx = new Int32Array(this.M * this.M).fill(1e9); this.sz = new Int32Array(this.M * this.M).fill(1e9); this.turn = 0; this.wetN = 0; this.runs = 0; this.high = 0; this.at = null; this.out = new Float32Array(3); this.ka = new Float32Array(N); this.kb = new Float32Array(N);
  }
  blank() { for (let i = 0; i < this.px.length; i += 4) { this.px[i] = this.px[i + 1] = 128; this.px[i + 2] = this.px[i + 3] = 0; } }
  // is there anything to see? wet: some of it is water; moving: and not still
  get wet() { return this.wetN > 0; }
  get moving() { return this.wetN > 0 && (this.runs > 0 || this.high > FLUID.CALM); }
  // the square goes to where the rider is, and asks after the ground it has come to: `most` spots a call. True once all of it is known
  move(x, z, most = FLUID.LOOK) {
    const { N, M, cell } = this, cx = Math.floor(x / cell), cz = Math.floor(z / cell); this.at = [x, z]; const i0 = Math.floor(cx / 2) - M / 2, j0 = Math.floor(cz / 2) - M / 2; let asked = 0, again = 0, i = 0; const all = !this.strange(i0, j0);
    for (; i < M * M && asked < most; i++) {
      const q = (this.turn + i) % (M * M), a = q % M, b = (q - a) / M, sx = i0 + wrap(a - i0, M), sz = j0 + wrap(b - j0, M), known = this.sx[q] === sx && this.sz[q] === sz; if (known && again >= FLUID.AGAIN) { if (all) break; continue; }
      if (known) again++; asked++; this.ask(q, a, b, sx, sz, known);
    }
    this.turn = (this.turn + i) % (M * M); return all || !this.strange(i0, j0);
  }
  // is some of the ground under it not known yet? (its rim and its middle tell)
  strange(i0, j0) { const { M } = this; for (let k = 0; k < M; k++) for (const [a, b] of [[i0, j0 + k], [i0 + M - 1, j0 + k], [i0 + k, j0], [i0 + k, j0 + M - 1], [i0 + (M >> 1), j0 + k]]) { const q = wrap(b, M) * M + wrap(a, M); if (this.sx[q] !== a || this.sz[q] !== b) return true; } return false; }
  ask(q, a, b, sx, sz, known) {
    const { N, cell, out } = this; out[0] = out[1] = out[2] = 0; this.rest((sx * 2 + 1) * cell, (sz * 2 + 1) * cell, out); this.sx[q] = sx; this.sz[q] = sz; const d = Math.min(FLUID.DEEP, Math.max(0, out[0])), run = d > 0 && (out[1] || out[2]) ? 1 : 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const k = (b * 2 + j) * N + a * 2 + i; this.wetN += (d > 0) - (this.D[k] > 0); this.runs += run - (this.Ux[k] || this.Uz[k] ? 1 : 0); this.D[k] = d; this.Ux[k] = run ? out[1] : 0; this.Uz[k] = run ? out[2] : 0;
      if (!known || !d) { this.e[k] = 0; this.u[k] = this.Ux[k]; this.v[k] = this.Uz[k]; this.f[k] = 0; }
    }
  }
  // something r m wide goes through the water from (x0, z0) to (x1, z1) in dt s and presses it down by `deep` m at most, taking along `drag` of it
  push(x0, z0, x1, z1, r, deep, dt, drag = 0.5) {
    if (!this.wetN || !this.at) return false; const { N, cell, D, e, u, v, f } = this, L = Math.hypot(x1 - x0, z1 - z0), n = Math.min(12, Math.max(1, Math.ceil(L / (r * 0.7)))), vx = (x1 - x0) / dt, vz = (z1 - z0) / dt, half = this.size / 2 - cell; let hit = false;
    for (let s = 1; s <= n; s++) {
      const x = x0 + (x1 - x0) * s / n, z = z0 + (z1 - z0) * s / n; if (Math.abs(x - this.at[0]) > half || Math.abs(z - this.at[1]) > half) continue;
      for (let j = Math.floor((z - r) / cell); j <= Math.floor((z + r) / cell); j++) for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell); i++) {
        const dx = (i + 0.5) * cell - x, dz = (j + 0.5) * cell - z, w = 1 - (dx * dx + dz * dz) / (r * r), k = wrap(j, N) * N + wrap(i, N); if (w <= 0 || !(D[k] > 0)) continue; hit = true;
        const to = -Math.min(deep, D[k] * 0.8) * w; if (e[k] > to) e[k] += (to - e[k]) * 0.7; const c = drag * w; u[k] += (Math.max(-3, Math.min(3, vx)) - u[k]) * c; v[k] += (Math.max(-3, Math.min(3, vz)) - v[k]) * c; f[k] = Math.min(1, f[k] + w * Math.min(1, L / dt / 6) * 0.8);
      }
    }
    if (hit) this.high = Math.max(this.high, 0.01); return hit;
  }
  // a drop, or a stone thrown in: it lifts the water where it falls
  drop(x, z, up = 0.012) { const { N, cell } = this, k = wrap(Math.floor(z / cell), N) * N + wrap(Math.floor(x / cell), N); if (!(this.D[k] > 0) || !this.at || Math.abs(x - this.at[0]) > this.size / 2 || Math.abs(z - this.at[1]) > this.size / 2) return false; this.e[k] += Math.min(up, this.D[k]); this.high = Math.max(this.high, up); return true; }
  // dt s on
  step(dt) {
    if (!this.moving || !(dt > 0)) return false; const n = Math.min(3, Math.ceil(dt / FLUID.STEP - 1e-6)), h = Math.min(dt / n, FLUID.STEP);
    for (let i = 0; i < n; i++) this.solve(h); this.paint(); return true;
  }
  solve(dt) {
    const { N, cell, D, Ux, Uz, ka, kb } = this, F = FLUID, r = dt / cell, g = F.G * r, drag = Math.exp(-F.DRAG * dt), thick = F.SKIN * dt / (cell * cell), gone = Math.exp(-dt / F.FOAM[2]), mask = N - 1; let { e, u, v, f, e2, u2, v2, f2 } = this;
    // how still it is held near the square's edge
    for (let i = 0; i < N; i++) for (const [K, c] of [[ka, this.at[0]], [kb, this.at[1]]]) { let d = (i + 0.5) * cell - c; d -= Math.round(d / this.size) * this.size; const t = Math.min(1, Math.max(0, (Math.abs(d) / (this.size / 2) - F.EDGE[0]) / (1 - F.EDGE[0]))); K[i] = 1 - t * t * Math.min(1, dt * 25); }
    // carried along by itself (each cell takes from where its water comes), thinned out by its own thickness, and run down its own slope
    for (let j = 0; j < N; j++) {
      const J = j * N, Jn = ((j + 1) & mask) * N, Jp = ((j - 1) & mask) * N;
      for (let i = 0; i < N; i++) {
        const k = J + i, d = D[k]; if (!(d > 0)) { u2[k] = v2[k] = f2[k] = 0; continue; }
        const R = J + ((i + 1) & mask), L = J + ((i - 1) & mask), B = Jn + i, T = Jp + i, a = u[k], b = v[k], ax = a > 0 ? a * r : -a * r, bz = b > 0 ? b * r : -b * r, X = a > 0 ? L : R, Z = b > 0 ? T : B, fx = D[X] > 0 ? ax : 0, fz = D[Z] > 0 ? bz : 0, own = 1 - fx - fz;
        let p = a * own + u[X] * fx + u[Z] * fz, q = b * own + v[X] * fx + v[Z] * fz;
        p += thick * ((D[R] > 0 ? u[R] : 0) + (D[L] > 0 ? u[L] : 0) + u[B] + u[T] - 4 * a); q += thick * (v[R] + v[L] + (D[B] > 0 ? v[B] : 0) + (D[T] > 0 ? v[T] : 0) - 4 * b);
        // (staggered: u stands between this cell and the next one along x, v between this and the next along z)
        p = Ux[k] + (p - Ux[k]) * drag; q = Uz[k] + (q - Uz[k]) * drag;
        u2[k] = D[R] > 0 ? p - g * (e[R] - e[k]) : 0; v2[k] = D[B] > 0 ? q - g * (e[B] - e[k]) : 0; f2[k] = (f[k] * own + f[X] * fx + f[Z] * fz) * gone;
      }
    }
    // what flows in and does not flow out lifts it (against what the current at rest would have done)
    let high = 0; for (let j = 0; j < N; j++) {
      const J = j * N, Jn = ((j + 1) & mask) * N, Jp = ((j - 1) & mask) * N, kz = kb[j];
      for (let i = 0; i < N; i++) {
        const k = J + i, d = D[k]; if (!(d > 0)) { e2[k] = 0; continue; }
        const R = J + ((i + 1) & mask), L = J + ((i - 1) & mask), B = Jn + i, T = Jp + i, still = ka[i] * kz, h = d + e[k];
        const over = (w, a, b) => w * (w > 0 ? a : b);
        const out = over(u2[k], h, D[R] + e[R]) - over(u2[L], D[L] + e[L], h) + over(v2[k], h, D[B] + e[B]) - over(v2[T], D[T] + e[T], h), was = (D[R] > 0 ? over(Ux[k], d, D[R]) : 0) - (D[L] > 0 ? over(Ux[L], D[L], d) : 0) + (D[B] > 0 ? over(Uz[k], d, D[B]) : 0) - (D[T] > 0 ? over(Uz[T], D[T], d) : 0);
        let y = (e[k] - r * (out - was)) * still; const most = Math.min(F.MOST, d * 0.9); y = y > most ? most : y < -most ? -most : y; e2[k] = y; high = Math.max(high, y < 0 ? -y : y);
        const squeeze = Math.abs(u2[k] - u2[L] + v2[k] - v2[T]) / cell; if (squeeze > F.FOAM[0] * 4) f2[k] = Math.min(1, f2[k] + dt * F.FOAM[1] * (squeeze - F.FOAM[0] * 4));
      }
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, s = ka[i] * kb[j]; u2[k] = Ux[k] + (u2[k] - Ux[k]) * s; v2[k] = Uz[k] + (v2[k] - Uz[k]) * s; }
    this.high = high; this.e = e2; this.e2 = e; this.u = u2; this.u2 = u; this.v = v2; this.v2 = v; this.f = f2; this.f2 = f;
  }
  paint() {
    const { N, D, e, f, px, cell } = this, mask = N - 1, k1 = 127.5 / (2 * cell * FLUID.REACH);
    for (let j = 0, o = 0; j < N; j++) for (let i = 0; i < N; i++, o += 4) {
      const k = j * N + i; if (!(D[k] > 0)) { px[o] = px[o + 1] = 128; px[o + 2] = px[o + 3] = 0; continue; }
      const R = j * N + ((i + 1) & mask), L = j * N + ((i - 1) & mask), B = ((j + 1) & mask) * N + i, T = ((j - 1) & mask) * N + i, y = e[k], x = ((D[R] > 0 ? e[R] : y) - (D[L] > 0 ? e[L] : y)) * k1 + 127.5, z = ((D[B] > 0 ? e[B] : y) - (D[T] > 0 ? e[T] : y)) * k1 + 127.5;
      px[o] = x < 0 ? 0 : x > 255 ? 255 : x + 0.5; px[o + 1] = z < 0 ? 0 : z > 255 ? 255 : z + 0.5; px[o + 2] = f[k] * 255; px[o + 3] = 255;
    }
  }
  // the water at (x, z): how far it stands over its rest (m), its speed; null where the square does not reach
  read(x, z) { const { N, cell } = this; if (!this.at || Math.abs(x - this.at[0]) > this.size / 2 || Math.abs(z - this.at[1]) > this.size / 2) return null; const k = wrap(Math.floor(z / cell), N) * N + wrap(Math.floor(x / cell), N); return { up: this.e[k], u: this.u[k], v: this.v[k], foam: this.f[k], deep: this.D[k] }; }
}
