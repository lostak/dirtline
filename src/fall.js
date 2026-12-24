// A crash. The rider is thrown from the bike as a loose body: thirteen joints held together by their bones, that fall, slide
// and roll over the ground and come up against trunks and walls. The bike goes its own way, five points held stiff. Both start
// exactly as they were in the frame before, so nothing snaps, and the same start always gives the same fall.
// Pure (no three.js): model.js jointsOf() gives the points to start from, poseFallen() draws the rider from them.
export const HIP = 0, SHOULDER = 2, HEAD = 4, ELBOW = 5, HAND = 7, KNEE = 9, ANKLE = 11;   // (each + 0 the right one, + 1 the left)
export const BIKE = { F: 13, R: 14, BAR: 15, SEAT: 17 };                                    // axles, bar ends (right, left), saddle
export const BODY = 13, POINTS = 18;
export const FALL = {
  HZ: 120, G: 9.81, ITER: 6, DRAG: 0.12,
  MU: 0.8, BIKE_MU: 0.9,                    // how hard dirt holds cloth, and metal
  CATCH: [3.5, 9],                          // 1/s: how soon tumbling wears off on the ground, the rider's and the bike's
  BARK: 0.5,                                // share of a slide past a trunk that its bark takes, each tick
  BOUNCE: 0.18, HARD: 1.2,                  // share of a knock given back, from this speed (m/s)
  THROW: 0.96, DIG: 0.62, UP: [1.1, 0.09],  // share of the speed the rider keeps, and the bike, which digs in; the rider's lift: m/s, and for each m/s
  ASIDE: [0.5, 0.05],                       // the rider goes off to one side of it, the bike to the other: m/s, and for each m/s
  OVER: [0.8, 0.16], ROLL: 2.6, MOST: 4.5,  // rad/s: forward over the bars, the bike going down on its side, and no more than this
  WHEEL: 0.34, FLAT: 0.05,                  // m: a wheel stands this high on its edge, lies this low on its side
  THUD: 2.4, REC: 30,                       // m/s: a knock worth dust and a sound; points kept for the replay, a second
  FAST: 25,
};
//                 hips        shoulders   head  elbows      hands       knees       ankles
const RADIUS = [0.12, 0.12, 0.1, 0.1, 0.15, 0.05, 0.05, 0.05, 0.05, 0.075, 0.075, 0.08, 0.08, 0, 0, 0.03, 0.03, 0.04];
// bones: always as long as they were
const BONES = [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2], [4, 2], [4, 3], [2, 5], [3, 6], [5, 7], [6, 8], [0, 9], [1, 10], [9, 11], [10, 12]];
for (let i = 13; i < 18; i++) for (let j = i + 1; j < 18; j++) BONES.push([i, j]);
// how close two joints come: no limb folds flat, no knee goes through the other or through the chest
const APART = [[0, 11, 0.36], [1, 12, 0.36], [2, 7, 0.26], [3, 8, 0.26], [9, 10, 0.18], [11, 12, 0.16], [9, 2, 0.3], [10, 3, 0.3], [9, 3, 0.32], [10, 2, 0.32], [4, 9, 0.3], [4, 10, 0.3], [7, 8, 0.12],
  [7, 0, 0.17], [8, 1, 0.17], [7, 4, 0.2], [8, 4, 0.2], [4, 0, 0.56], [4, 1, 0.56], [5, 3, 0.3], [6, 2, 0.3], [11, 1, 0.24], [12, 0, 0.24]];
// the rider and the bike come clear of each other: these distances grow from nothing over CLEAR seconds, since one sits on the other
const CLEAR = 0.45, OFF = [];
for (const i of [0, 1]) OFF.push([i, 17, 0.45], [i, 13, 0.55], [i, 14, 0.55], [i, 15, 0.4], [i, 16, 0.4], [2 + i, 17, 0.45], [2 + i, 13, 0.5], [2 + i, 14, 0.5], [9 + i, 17, 0.32], [9 + i, 13, 0.45], [9 + i, 14, 0.45], [11 + i, 13, 0.42], [11 + i, 14, 0.42], [11 + i, 17, 0.3]);
OFF.push([4, 13, 0.5], [4, 14, 0.5], [4, 17, 0.35], [4, 15, 0.3], [4, 16, 0.3]);
const fract = (v) => v - Math.floor(v);

export class Fall {
  // pts: POINTS joints, x y z each, in the world; v: how fast it all moves; side: the way the bike was leaning (1 right, -1 left)
  constructor(pts, v, side = 1) {
    const o = this.o = [pts[0], pts[1], pts[2]];   // everything is kept from here: exact far from the map's middle
    this.p = Float64Array.from(pts, (q, i) => q - o[i % 3]); this.was = this.p.slice(); this.v = new Float64Array(POINTS * 3); this.n = new Float64Array(POINTS * 3); this.touch = new Uint8Array(POINTS);
    this.len = BONES.map(([a, b]) => this.dist(a, b)); this.t = 0; this.acc = 0; this.hits = []; this.quiet = 0; this.track = [Float32Array.from(this.p)];
    const p = this.p, hs = Math.min(18, Math.hypot(v.x, v.z)), seed = fract(Math.sin(pts[0] * 12.9898 + pts[2] * 78.233) * 43758.5453), odd = seed * 2 - 1;
    // right and forward, as the bike stood
    let rx = p[45] - p[48], rz = p[47] - p[50]; const L = Math.hypot(rx, rz) || 1; rx /= L; rz /= L; const fx = rz, fz = -rx;
    const spin = (from, to, w, vx, vy, vz) => {
      let cx = 0, cy = 0, cz = 0; for (let i = from; i < to; i++) { cx += p[i * 3]; cy += p[i * 3 + 1]; cz += p[i * 3 + 2]; } const n = to - from; cx /= n; cy /= n; cz /= n;
      for (let i = from; i < to; i++) { const k = i * 3, x = p[k] - cx, y = p[k + 1] - cy, z = p[k + 2] - cz; this.v[k] = vx + w[1] * z - w[2] * y; this.v[k + 1] = vy + w[2] * x - w[0] * z; this.v[k + 2] = vz + w[0] * y - w[1] * x; }
    };
    // over the bars: about the axis to the left, so the head goes forward and down; a little of it sideways, never twice the same
    const over = -Math.min(FALL.MOST, FALL.OVER[0] + FALL.OVER[1] * hs), roll = FALL.ROLL * side;
    const off = (FALL.ASIDE[0] + FALL.ASIDE[1] * hs) * (0.6 + 0.4 * Math.abs(odd)) * side;   // (it goes down on the side it leaned to; the rider over the other)
    spin(0, BODY, [rx * over + fx * odd * 1.4, odd * 1.6, rz * over + fz * odd * 1.4], v.x * FALL.THROW - rx * off, Math.max(0, v.y || 0) * 0.6 + FALL.UP[0] + FALL.UP[1] * hs, v.z * FALL.THROW - rz * off);
    spin(BODY, POINTS, [fx * roll, -odd * 1.8, fz * roll], v.x * FALL.DIG + rx * off * 0.5, Math.max(0, v.y || 0) * 0.5, v.z * FALL.DIG + rz * off * 0.5);
  }
  dist(a, b) { const p = this.p; a *= 3; b *= 3; return Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]); }
  // move two joints apart or together until they are L from each other, each by half
  hold(a, b, L, k = 1) {
    const p = this.p; a *= 3; b *= 3; const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], d = Math.hypot(x, y, z) || 1e-6, s = (0.5 * k * (d - L)) / d;
    p[a] += x * s; p[a + 1] += y * s; p[a + 2] += z * s; p[b] -= x * s; p[b + 1] -= y * s; p[b + 2] -= z * s;
  }
  // the way the back faces: across x up
  back() {
    const p = this.p, ax = p[6] - p[9] + p[0] - p[3], ay = p[7] - p[10] + p[1] - p[4], az = p[8] - p[11] + p[2] - p[5], ux = p[6] + p[9] - p[0] - p[3], uy = p[7] + p[10] - p[1] - p[4], uz = p[8] + p[11] - p[2] - p[5];
    const x = ay * uz - az * uy, y = az * ux - ax * uz, z = ax * uy - ay * ux, L = Math.hypot(x, y, z) || 1; return [x / L, y / L, z / L];
  }
  // a joint in the middle of a limb stays on its own side of it: knees bend forward (s = -1), elbows back (s = 1)
  bend(a, j, b, [x, y, z], s) {
    const p = this.p; a *= 3; j *= 3; b *= 3; const d = ((p[j] - (p[a] + p[b]) / 2) * x + (p[j + 1] - (p[a + 1] + p[b + 1]) / 2) * y + (p[j + 2] - (p[a + 2] + p[b + 2]) / 2) * z) * s; if (d >= 0.02) return;
    const m = (0.02 - d) * s * 0.4; p[j] += x * m; p[j + 1] += y * m; p[j + 2] += z * m; for (const e of [a, b]) { p[e] -= x * m * 0.5; p[e + 1] -= y * m * 0.5; p[e + 2] -= z * m * 0.5; }
  }
  // world: { height(x, z) or top(x, z), trunk(x, y, z, r) -> null or { x, z: which way out (a unit), deep } }
  step(world, dt) {
    this.acc += Math.min(dt, 0.1); const h = 1 / FALL.HZ;
    while (this.acc >= h - 1e-9) { this.acc -= h; this.tick(world, h); }
  }
  tick(world, h) {
    const high = world.top ? (x, z) => world.top(x, z) : (x, z) => world.height(x, z), { p, was, v, n, touch, o } = this, drag = 1 - FALL.DRAG * h, E = 0.12;
    for (let i = 0; i < POINTS; i++) { const k = i * 3; v[k] *= drag; v[k + 1] = v[k + 1] * drag - FALL.G * h; v[k + 2] *= drag; was[k] = p[k]; was[k + 1] = p[k + 1]; was[k + 2] = p[k + 2]; p[k] += v[k] * h; p[k + 1] += v[k + 1] * h; p[k + 2] += v[k + 2] * h; }
    // the ground under each joint, as a slope, for this tick; and how far a wheel's axle stays from it, by how it lies
    let ax = p[45] - p[48], ay = p[46] - p[49], az = p[47] - p[50]; { const L = Math.hypot(ax, ay, az) || 1; ax /= L; ay /= L; az /= L; }
    const G = this.g ||= new Float64Array(POINTS * 4);   // n.x, n.y, n.z, how high the plane is at the joint
    for (let i = 0; i < POINTS; i++) {
      const k = i * 3, q = i * 4, x = p[k] + o[0], z = p[k + 2] + o[2], y = high(x, z) - o[1]; touch[i] = 0;
      if (p[k + 1] - y > 1.2) { G[q + 3] = 1e9; continue; }
      const sx = (high(x + E, z) - o[1] - y) / E, sz = (high(x, z + E) - o[1] - y) / E, L = 1 / Math.hypot(sx, 1, sz); G[q] = -sx * L; G[q + 1] = L; G[q + 2] = -sz * L;
      const a = ax * G[q] + ay * L + az * G[q + 2], r = i === BIKE.F || i === BIKE.R ? FALL.FLAT + (FALL.WHEEL - FALL.FLAT) * Math.sqrt(Math.max(0, 1 - a * a)) : RADIUS[i];
      G[q + 3] = r + G[q] * p[k] + L * y + G[q + 2] * p[k + 2];   // plane: n . p >= this
    }
    const B = this.back(), clear = Math.min(1, this.t / CLEAR);
    // a bike on its bars and saddle stands as firmly as one in a workshop: thrown there, it goes on over
    { const up = p[51 + 1] * 2 - p[39 + 1] - p[42 + 1]; if (up < -0.7) { const s = (ay < 0 ? -1 : 1) * 7 * h * h; for (const k of [39, 42]) { p[k] += ax * s; p[k + 1] += ay * s; p[k + 2] += az * s; } } }
    for (let it = 0; it < FALL.ITER; it++) {
      for (let i = 0; i < BONES.length; i++) this.hold(BONES[i][0], BONES[i][1], this.len[i]);
      for (const [a, b, L] of APART) if (this.dist(a, b) < L) this.hold(a, b, L, 0.5);
      if (clear > 0.1) for (const [a, b, L] of OFF) if (this.dist(a, b) < L * clear) this.hold(a, b, L * clear, 0.25);
      for (const s of [0, 1]) { this.bend(HIP + s, KNEE + s, ANKLE + s, B, -1); this.bend(SHOULDER + s, ELBOW + s, HAND + s, B, 1); }
      for (let i = 0; i < POINTS; i++) { const k = i * 3, q = i * 4; if (G[q + 3] > 1e8) continue; const d = G[q + 3] - (G[q] * p[k] + G[q + 1] * p[k + 1] + G[q + 2] * p[k + 2]);
        if (d > 0) { p[k] += G[q] * d; p[k + 1] += G[q + 1] * d; p[k + 2] += G[q + 2] * d; touch[i] = 1; n[k] = G[q]; n[k + 1] = G[q + 1]; n[k + 2] = G[q + 2]; } }
    }
    // trunks and walls: out the way it came, no faster than a shove, or a bike that stops inside a trunk would be shot out of it
    if (world.trunk) for (let i = 0; i < POINTS; i++) { const k = i * 3, w = world.trunk(p[k] + o[0], p[k + 1] + o[1], p[k + 2] + o[2], i < BODY ? RADIUS[i] : 0.12, v[k], v[k + 2]); if (!w) continue;
      const out = Math.min(w.deep, 0.04), scrape = v[k + 2] * w.x - v[k] * w.z, drag = FALL.BARK * h * scrape; was[k] -= w.z * drag; was[k + 2] += w.x * drag; p[k] += w.x * out; p[k + 2] += w.z * out; const into = v[k] * w.x + v[k + 2] * w.z; was[k] += w.x * (out + into * h * (into < 0 ? 1 : 0)); was[k + 2] += w.z * (out + into * h * (into < 0 ? 1 : 0)); if (into < -FALL.THUD) this.knock(i, -into); }
    // what lies on the ground carries the rest as well: the fewer points touch, the harder each is held
    let on = 0, down = 0; for (let i = 0; i < POINTS; i++) if (touch[i]) i < BODY ? on++ : down++; const bear = Math.min(5, BODY / (on || 1)), bearB = Math.min(3, (POINTS - BODY) / (down || 1));
    let most = 0;
    for (let i = 0; i < POINTS; i++) {
      const k = i * 3; let x = (p[k] - was[k]) / h, y = (p[k + 1] - was[k + 1]) / h, z = (p[k + 2] - was[k + 2]) / h;
      if (touch[i]) {
        // how hard it came down gives the bounce, and how much the ground takes off its slide
        const came = Math.max(0, -(v[k] * n[k] + v[k + 1] * n[k + 1] + v[k + 2] * n[k + 2])), vn = x * n[k] + y * n[k + 1] + z * n[k + 2], tx = x - n[k] * vn, ty = y - n[k + 1] * vn, tz = z - n[k + 2] * vn, slide = Math.hypot(tx, ty, tz);
        const keep = slide > 1e-6 ? Math.max(0, 1 - ((i < BODY ? FALL.MU : FALL.BIKE_MU) * Math.max(came, FALL.G * h * n[k + 1] * (i < BODY ? bear : bearB))) / slide) : 0, up = came > FALL.HARD ? came * FALL.BOUNCE : Math.min(0, vn);
        x = tx * keep + n[k] * up; y = ty * keep + n[k + 1] * up; z = tz * keep + n[k + 2] * up; if (came > FALL.THUD) this.knock(i, came);
      }
      const s = Math.hypot(x, y, z), c = s > FALL.FAST ? FALL.FAST / s : 1; v[k] = x * c; v[k + 1] = y * c; v[k + 2] = z * c; if (s > most) most = s;
    }
    // tumbling wears off on the ground: bodies are soft, and a bike has pedals, bars and levers to catch on
    for (const [a, b, hold] of [[0, BODY, on], [BODY, POINTS, down]]) { if (!hold) continue; const k = FALL.CATCH[a ? 1 : 0] * h; for (let c = 0; c < 3; c++) { let m = 0; for (let i = a; i < b; i++) m += v[i * 3 + c]; m /= b - a; for (let i = a; i < b; i++) v[i * 3 + c] += (m - v[i * 3 + c]) * k; } }
    this.fastest = most; this.t += h; this.quiet = Math.max(0, this.quiet - h);
    if (this.t * FALL.REC >= this.track.length - 1e-6) this.track.push(Float32Array.from(p));
  }
  knock(i, speed) { if (this.quiet > 0) return; this.quiet = 0.14; const k = i * 3; this.hits.push({ x: this.p[k] + this.o[0], y: this.p[k + 1] + this.o[1], z: this.p[k + 2] + this.o[2], speed, bike: i >= BODY }); }
  // the knocks since this was last asked
  heard() { const h = this.hits; this.hits = []; return h; }
}
// the middle of joints a .. b (not counting b), from the points of a Fall or of its track
export function middle(p, a, b) { let x = 0, y = 0, z = 0; for (let i = a; i < b; i++) { x += p[i * 3]; y += p[i * 3 + 1]; z += p[i * 3 + 2]; } const n = b - a; return { x: x / n, y: y / n, z: z / n }; }
// what a camera should look at in a fall, in the world: more the rider than the bike
export function heart(p, o, w = 0.65) { const a = middle(p, 0, BODY), b = middle(p, BODY, POINTS); return { x: o[0] + b.x + (a.x - b.x) * w, y: o[1] + b.y + (a.y - b.y) * w, z: o[2] + b.z + (a.z - b.z) * w, apart: Math.hypot(a.x - b.x, a.z - b.z) }; }
// a kept fall t seconds in: between the two sets of points round it
const between = new Float64Array(POINTS * 3);
export function trackAt(track, t, out = between) {
  const u = Math.max(0, Math.min(track.length - 1, t * FALL.REC)), i = Math.min(track.length - 1, Math.floor(u)), a = track[i], b = track[Math.min(track.length - 1, i + 1)], k = u - i;
  for (let q = 0; q < out.length; q++) out[q] = a[q] + (b[q] - a[q]) * k; return out;
}
