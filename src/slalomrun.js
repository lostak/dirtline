// A dual slalom out on the hill (src/slalom.js has the rules): its gates, start and finish as one mesh, the arrow over the gate you are to go
// round next, your own run through them, and the game's rider in the other course when nobody else is there. Only fetched once somebody calls one.
import * as THREE from '../vendor/three.module.min.js';
import { Shape } from './lifts.js';
import { wettenAs } from './rain.js';
import { Figure, Local } from './locals.js';
import { FIELD } from './field.js';
import { rng } from './geo.js';
import { GAME_RIDER, GateRun, SLALOM, courseOf, gatesOf, laneAt, lineOn, rightOf, rivalSkill, slalomNews, slotOf, spotOn, yawOf } from './slalom.js';

const RED = '#d3222a', BLUE = '#1d5fd6', WHITE = '#f4f4f0', BLACK = '#17181a', GREY = '#9aa0a4', TINTS = [RED, BLUE], S = SLALOM;
export const rivalName = (seed) => FIELD.NAMES[seed % FIELD.NAMES.length];

// everything that stands and is painted on the ground, into one shape. ground(x, z) -> m
export function buildCourse(c, ground) {
  const M = new Shape(), r = rightOf(c), at = (s, lat, up = 0) => { const p = spotOn(c, s, lat); return [p.x, ground(p.x, p.z) + up, p.z]; }, put = (s, lat, y = null) => { const p = at(s, lat); return M.at(p[0], y ?? p[1], p[2], -c.dx, -c.dz); };   // (+x to the right of who rides down, +z towards who is coming)
  // a line on the ground, m wide, cut into short pieces so that it lies on it: chalk, or two rows of squares
  const line = (s, a, b, w, squares) => { const n = Math.ceil((b - a) / 0.5), d = squares ? 2 : 1; M.m = null; for (let i = 0; i < n; i++) for (let k = 0; k < d; k++) { const x0 = a + (b - a) * i / n, x1 = a + (b - a) * (i + 1) / n, s0 = s + w * k / d, s1 = s + w * (k + 1) / d; M.quad(at(s0, x0, 0.05), at(s0, x1, 0.05), at(s1, x1, 0.05), at(s1, x0, 0.05), squares && (i + k) % 2 ? BLACK : WHITE); } };
  for (const lane of [0, 1]) {
    const L = laneAt(lane), C = TINTS[lane]; line(0, L - 1.3, L + 1.3, 0.16);
    // the start: a frame one rolls out of, in the colour of the course
    for (const k of [-1, 1]) { put(-0.2, L + k * 1.3).box(0, 0.95, 0, 0.05, 1.25, 0.05, C); put(-0.2, L + k * 1.3).box(0, 0.35, 0.9, 0.035, 0.5, 0.035, WHITE); } const y = (at(-0.2, L - 1.3)[1] + at(-0.2, L + 1.3)[1]) / 2; put(-0.2, L, y).box(0, 2.24, 0, 1.38, 0.17, 0.045, C).box(0, 2.24, 0.048, 1.2, 0.03, 0.004, WHITE);
    // a gate: a bendy pole and a panel cut to a point on the side one goes round
    for (const g of gatesOf(c, lane)) {
      put(g.s, g.lat); M.tube([0, -0.25, 0], [0, 1.75, 0], 0.032, 0.024, 7, C, true).tube([0, 0.02, 0], [0, 0.1, 0], 0.085, 0.05, 8, BLACK, true); const k = g.side, a = 0.03 * k, b = 0.5 * k, e = 0.78 * k; for (const z of [0.012, -0.012]) { const f = (z > 0) === (k > 0), q = (...P) => { const T = f ? P : [...P].reverse(); for (const p of T) M.v(p, C); }; q([a, 1.15, z], [b, 1.15, z], [b, 1.68, z]); q([a, 1.15, z], [b, 1.68, z], [a, 1.68, z]); q([b, 1.02, z], [e, 1.415, z], [b, 1.81, z]);
        const t = z * 1.4, w = (...P) => { const T = f ? P : [...P].reverse(); for (const p of T) M.v(p, WHITE); }; w([0.12 * k, 1.36, t], [0.5 * k, 1.36, t], [0.5 * k, 1.47, t]); w([0.12 * k, 1.36, t], [0.5 * k, 1.47, t], [0.12 * k, 1.47, t]); w([0.46 * k, 1.27, t], [0.66 * k, 1.415, t], [0.46 * k, 1.56, t]); }
    }
  }
  // the finish: squares on the ground and a banner over all of it
  const W = S.WIDE - 0.4, A = at(c.len + 0.3, -W), B = at(c.len + 0.3, W), top = Math.max(A[1], B[1], at(c.len + 0.3, 0)[1]) + 3.5; line(c.len, -W, W, 0.7, true);
  for (const [P, k] of [[A, -1], [B, 1]]) { M.at(...P, -c.dx, -c.dz).tube([0, -0.4, 0], [0, top - P[1] + 0.75, 0], 0.075, 0.06, 8, GREY, true).tube([k * 0.9, -0.3, -0.5], [0, top - P[1] - 0.3, 0], 0.03, 0.03, 5, GREY); }
  put(c.len + 0.3, 0, top); const n = 28, h = 0.62; for (const z of [0.03, -0.03]) for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) { const x0 = -W + 2 * W * i / n, x1 = -W + 2 * W * (i + 1) / n, y0 = h * k / 2, y1 = h * (k + 1) / 2, C = (i + k) % 2 ? BLACK : WHITE; if (z > 0) M.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], C); else M.quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], C); }
  return M;
}
function arrow() { const M = new Shape(); for (const z of [0.05, -0.05]) { const q = (P) => { for (const p of z > 0 ? P : [...P].reverse()) M.v([p[0], p[1], z], '#ffffff'); }; q([[0, 0], [0.34, 0.4], [-0.34, 0.4]]); q([[-0.13, 0.4], [0.13, 0.4], [0.13, 0.85]]); q([[-0.13, 0.4], [0.13, 0.85], [-0.13, 0.85]]); } return M; }

export class SlalomRun {
  // h: { scene, figure: what Figure needs, me() -> id, world(), bike(), toLocal(lat, lon), put(x, z, yaw, ms): onto the start and hold until the gate drops in ms,
  //      down(id, run, ms, missed): tell the game, pace(): how good the game's rider is, pass(ok): a gate was gone round or left out, seen(x, y, z), eye(): the camera's place }
  constructor(h) { this.h = h; this.c = null; this.s = null; this.run = null; this.t = 0; this.rival = null; this.mesh = this.tip = null; }
  // how the game stands now (null: it is over with); ends: ms until this part of it ends
  news(was, s, ends) {
    if (!s || s.k !== 'slalom') return this.clear(); const id = this.h.me(), mine = s.p.findIndex((r) => r[0] === id); this.s = s; if (!this.c || this.id !== s.id) { this.clear(); this.s = s; this.id = s.id; this.c = courseOf(s, this.h.toLocal); }
    const n = slalomNews(was, s, id); if (n !== 'set' && n !== 'go') { if (s.ph === 'over') this.run = null; return; } if (n === 'go' && this.run && this.run.r === s.r) return;
    const o = slotOf(mine, s.p.length, s.r), p = spotOn(this.c, o.s, laneAt(o.lane)); this.run = Object.assign(new GateRun(this.c, o.lane), { r: s.r, lane: o.lane }); this.t = 0; this.told = false;
    if (n === 'set') this.h.put(p.x, p.z, yawOf(this.c), ends); this.meet(s);
  }
  // the game's rider, waiting in the other course (only the caller has one, who rides alone)
  meet(s) {
    const at = s.p.findIndex((r) => r[0] === GAME_RIDER); this.away(); if (at < 0) return; const o = slotOf(at, s.p.length, s.r), pts = lineOn(this.c, o.lane), len = this.c.len + S.RUNOUT + S.BACK, r = rng(s.v + s.r * 17);
    this.rival = new Local({ pts, len }, 0.01, 0.5); Object.assign(this.rival, rivalSkill(this.h.pace() * (0.94 + 0.12 * r())), { v: 0 }); this.wait = 0.12 + 0.25 * r(); this.fig = new Figure(this.h.figure, [s.v % 7, (s.v >> 3) % 7, (s.v >> 6) % 7], 'slalom'); this.down = false; this.since = null;
  }
  // A device that draws a few pictures a second rides in slow motion, but the time a run may take goes by the clock: the game's rider is
  // ridden on to the line at once when that is nearly up, and gets the time they were going to have
  bringHome() { const o = this.rival; let t = this.t; while (o.s < this.c.len + S.BACK && t < this.t + 60) { o.go(0.05, null); t += 0.05; } this.down = true; this.h.down(GAME_RIDER, this.run.r, Math.round(t * 1000), 0); }
  away() { if (this.fig) this.fig.drop(); this.fig = this.rival = null; }
  // a frame of riding: dt s of the game's own time; go: the gate has dropped
  step(dt, go) {
    const R = this.run, b = this.h.bike(); if (!R || !this.c || !go) return; this.t += dt; const news = R.step(this.t, b.p.x, b.p.z);
    if (news === 'round' || news === 'missed') this.h.pass(news === 'round'); if (news === 'done') { this.told = true; this.h.down(this.h.me(), R.r, R.total, R.missed); }
    if (this.rival && !this.down && this.rival.s >= this.c.len + S.BACK) { this.down = true; this.h.down(GAME_RIDER, R.r, Math.round(this.t * 1000), 0); }
  }
  // what of it is drawn, every frame. rolls: the game's rider is off
  draw(dt, now, go) {
    const w = this.h.world(), c = this.c; if (!c || !w) return; if (!this.mesh && w.terrain.has(c.x, c.z) && w.terrain.has(c.x + c.dx * c.len, c.z + c.dz * c.len)) this.build(w);
    const R = this.run, g = R && !R.time && R.next(); if (this.tip) { this.tip.visible = !!g; if (g) { const p = spotOn(c, g.s, g.lat + g.side * 0.36); this.tip.position.set(p.x, w.ground(p.x, p.z) + 1.98 + 0.09 * Math.sin(now / 180), p.z); this.tip.updateMatrix(); } }
    const o = this.rival; if (!o || !this.fig) return; if (go && this.t > this.wait && dt > 0) o.step(Math.min(dt, 0.05), (x, z) => w.height(x, z), null); else if (o.y == null) { o.v = 0; o.step(1e-4, (x, z) => w.height(x, z), null); o.v = 0; }
    if (go && this.run && !this.down) { this.since ??= now; if (now - this.since > S.LIMIT - 5000) this.bringHome(); }
    const e = this.h.eye(), d = Math.hypot(o.x - e.x, o.z - e.z); this.fig.draw(o, w, dt, this.h.seen(o.x, o.y + 1, o.z), true, d);
  }
  build(w) {
    const M = buildCourse(this.c, (x, z) => w.ground(x, z)), m = this.mesh = new THREE.Mesh(M.geometry('#ffffff'), this.mat ||= wettenAs(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'roof', 0)); m.name = 'slalom'; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; this.h.scene.add(m);
    const t = this.tip = new THREE.Mesh(arrow().geometry('#ffffff'), this.tipMat ||= new THREE.MeshBasicMaterial({ color: 0xffe14a, side: THREE.DoubleSide })); t.name = 'slalom-next'; t.matrixAutoUpdate = false; t.visible = false; t.rotation.y = yawOf(this.c); this.h.scene.add(t);
  }
  clear() { this.away(); for (const m of [this.mesh, this.tip]) if (m) { this.h.scene.remove(m); m.geometry.dispose(); } this.mesh = this.tip = this.run = this.c = this.s = null; this.id = null; }
}
