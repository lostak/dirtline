// Somebody else riding down: now and then, when you ride alone, another rider rolls along the trail ahead of you. They brake for
// corners, lean into them, leave the lips of jumps when they are fast enough, and pull over to let you by when you have caught up.
// They ride by themselves on your phone and nothing is sent; with friends about, or against a ghost, there is nobody. Local is pure; Locals draws them.
import { pointAt, progressAlong } from './trails.js';
import { Legs, Pedalling, FootDown } from './legs.js';
import { Posture } from './posture.js';
import { Airborne } from './airpose.js';
import { StyleView, airLeft, showOff } from './style.js';
import { GESTURE, Gesture } from './gesture.js';

export const LOCALS = {
  AHEAD: [65, 130], OPEN: 105,       // m along the trail they set off in front of you: out of your sight, or else at least so far
  LEFT: 140,                         // m of trail they must have before them
  FIRST: [6, 16], AGAIN: [25, 60],   // s of riding before the first, and between one and the next
  GONE: 190, LOST: 80,               // m from you at which they are forgotten; and the same once behind you
  PACE: [7, 10.5], EASE: 0.72,      // m/s they like to go; and how much of it with somebody on their wheel
  GRIP: 5, BRAKE: 3.2, PUSH: 1.6,    // m/s²: sideways in a corner, slowing, speeding up
  SOAK: 0.76,                        // of a lip's kick they take into the air: the knees soak up the rest, so they come down on the landing
  SEE: 24,                           // m of trail ahead they look at for corners
  WHEEL: 13, PAST: 7,                // m behind them you are when they pull over; m in front when they go back to the line
  ASIDE: 1.15, OVER: 1.3,            // m to the side they go, at most this fast (m/s)
  HALF: 0.59, G: 9.81, LEAN: 0.72, NEAR: 24,   // m, half a wheelbase; the most they lean (rad); m in full detail
};
const L = LOCALS, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), angle = (a) => Math.atan2(Math.sin(a), Math.cos(a)), between = ([a, b], t) => a + (b - a) * t;

// the line itself, its mapped corners rounded off: { x, z, dx, dz } s metres along
export function lineAt(pts, s) {
  let x = 0, z = 0; for (const d of [-2, -1, 0, 1, 2]) { const p = pointAt(pts, s + d * 0.9); x += p.x / 5; z += p.z / 5; }
  const a = pointAt(pts, s - 2.2), b = pointAt(pts, s + 2.2), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; return { x, z, dx: dx / l, dz: dz / l };
}
const yawOf = (p) => Math.atan2(-p.dx, -p.dz);
// how sharply it turns there, rad a metre (right +)
export const bend = (pts, s) => -angle(yawOf(lineAt(pts, s + 2.5)) - yawOf(lineAt(pts, s - 2.5))) / 5;

export class Local {
  // run: a trail from its top down ({ pts, len }); s: m along it; u: 0..1, their own way of riding
  constructor(run, s, u = 0.5) {
    this.run = run; this.s = s; this.u = u; this.v = between(L.PACE, u); this.side = 0; this.want = 0; this.y = null; this.vy = 0; this.air = 0; this.lean = 0; this.pitch = 0; this.susp = 0; this.landed = 0; this.away = u < 0.5 ? 1 : -1; this.crouch = 0; this.k = 0; this.t = 0;
    this.grip = this.push = 1;   // (how much better than most they corner and get going: src/slalomrun.js)
    Object.assign(this, lineAt(run.pts, s)); this.yaw = yawOf(this); this.v = this.dares(this.v); this.k = bend(run.pts, s);
  }
  // the fastest they go here, m/s: v, or what they can still brake from for the corners ahead, and for the end of the trail
  dares(v) {
    const { pts, len } = this.run; for (let d = 0; d <= L.SEE; d += 3) { const k = Math.abs(bend(pts, this.s + d)); v = Math.min(v, Math.sqrt(L.GRIP * this.grip / Math.max(k, 1e-3) + 2 * L.BRAKE * d)); }
    return Math.min(v, Math.sqrt(2 * L.BRAKE * Math.max(0, len - 3 - this.s)));
  }
  // how far on, how fast and how far to the side: s, v, k, side
  go(dt, you) {
    const pts = this.run.pts;
    // somebody on their wheel: over to the side and off the gas, until they are well past
    const gap = you && you.s != null ? this.s - you.s : NaN;
    if (gap > 0 && gap < L.WHEEL && you.speed > 1) this.want = this.away; else if (!(gap < 1.5 && gap > -L.PAST)) this.want = 0;
    // as fast as they like, but no faster than they can take what is coming
    const v = this.dares(between(L.PACE, this.u) * (this.want ? L.EASE : 1));
    if (!this.air) this.v = Math.max(0, this.v + clamp(v - this.v, -L.BRAKE * 1.6 * dt, L.PUSH * this.push * dt));
    this.s += this.v * dt; const k0 = bend(pts, this.s); this.k += (k0 - this.k) * Math.min(1, dt * 7);
    this.side += clamp(this.want * L.ASIDE - this.side, -L.OVER * dt, L.OVER * dt) * (this.air ? 0 : 1);
  }
  // you: { x, z, speed, s: m along the same trail, or null }; height(x, z): what the tyres ride on
  step(dt, height, you = null) {
    this.t += dt; this.go(dt, you); const pts = this.run.pts, len = this.run.len;
    const p = lineAt(pts, this.s), x0 = this.x, z0 = this.z; this.x = p.x - p.dz * this.side; this.z = p.z + p.dx * this.side;
    const ran = Math.hypot(this.x - x0, this.z - z0), yaw = ran > 0.01 ? Math.atan2(-(this.x - x0), -(this.z - z0)) : this.yaw; this.yaw += angle(yaw - this.yaw) * Math.min(1, dt * 12); this.yaw = angle(this.yaw);
    // both wheels on the ground, or off a lip and down again
    const fx = -Math.sin(this.yaw) * L.HALF, fz = -Math.cos(this.yaw) * L.HALF, a = height(this.x + fx, this.z + fz), b = height(this.x - fx, this.z - fz), h = Math.max((a + b) / 2, height(this.x, this.z) - 0.06), slope = Math.atan2(a - b, 2 * L.HALF);
    if (this.y == null) { this.y = h; this.vy = 0; this.pitch = slope; }
    if (!this.air && this.vy > 1 && this.y + this.vy * dt > h + 0.012) this.vy *= L.SOAK;   // off a lip
    const vy = this.vy - L.G * dt, y = this.y + (this.vy - 0.5 * L.G * dt) * dt; this.landed = 0;
    if (y > h + (this.air ? 0 : 0.012)) { this.air += dt; this.y = y; this.vy = vy; this.pitch += clamp(Math.atan2(this.vy, Math.max(2, this.v)) * 0.75 - this.pitch, -1.6 * dt, 1.6 * dt); }
    else {
      const up = dt > 0 ? (h - this.y) / dt : 0; if (this.air > 0.15) { this.landed = Math.max(0, up - vy); this.susp = Math.min(0.09, 0.02 + this.landed * 0.015); }
      this.air = 0; this.y = h; this.vy = clamp(this.vy + clamp(up - this.vy, -40 * dt, 60 * dt), -12, 6); this.pitch += (slope - this.pitch) * Math.min(1, dt * 14);
    }
    this.susp *= Math.exp(-dt * 7); this.crouch += ((this.air ? 0.35 : clamp(this.susp * 9, 0, 0.7)) - this.crouch) * Math.min(1, dt * 9);
    this.lean += (clamp(Math.atan(this.v * this.v * this.k / L.G), -L.LEAN, L.LEAN) * (this.air ? 0.6 : 1) - this.lean) * Math.min(1, dt * 6);
    this.done = this.s >= len - 3.2 && this.v < 0.3; return this;
  }
}

// Where on the trail you ride somebody might come out ahead of you: m along it, or null. s: where you are on it; hidden(x, z): out of your sight
export function comesOut(run, s, hidden, r = 0.5) {
  for (let i = 0; i < 10; i++) { const d = between(L.AHEAD, (r + i * 0.618) % 1), at = s + d; if (at > run.len - L.LEFT) continue; const p = lineAt(run.pts, at); if (d >= L.OPEN || hidden(p.x, p.z)) return at; }
  return null;
}

// One of them as you see them: up close as whole as you are, further off one light shape does (src/crowd.js draws it)
export class Figure {
  // h: as for Locals. kit: three numbers of CROWD.KITS. id: whose tyre tracks they are
  constructor(h, kit, id = 'local') { this.h = h; this.kit = kit; this.id = id; this.model = null; this.spin = { wheel: 0, legs: new Legs(), eye: new Pedalling(), fly: new Airborne(), foot: new FootDown(), sign: new Gesture(), style: new StyleView(), show: null, jumps: 0 }; }
  drop() { if (this.model) { this.h.drop(this.model); this.model = null; } if (this.h.unmark) this.h.unmark(this.id); }
  // o: a Local after its step; shows: in the picture; whole: near enough for the whole of them; d: m from you. What src/crowd.js is to draw, or null
  draw(o, world, dt, shows, whole, d) {
    const S = this.spin, y = o.y + (world.sit ? world.sit(S, o.x, o.z, dt) : 0) /* (no yaw: their height is that of their two tyres already) */, crank = S.legs.step(dt, { pedal: S.eye.see(dt, o.v, o.pitch, !o.air), speed: o.v, lean: o.lean, grounded: !o.air }), fly = S.fly.step(dt, o.air > 0.05, o.pitch, o.lean); S.wheel += o.v / 0.36 * dt; this.y = y;
    if (!whole) { if (this.model) this.model.visible = false; } else {
      if (!this.model) { this.model = this.h.build(this.kit); this.h.scene.add(this.model); }
      const m = this.model; m.visible = shows; m.position.set(o.x, y, o.z); m.rotation.set(o.pitch, o.yaw, -o.lean, 'YXZ');
      S.foot.step(dt, { speed: o.v, pedal: false, grounded: !o.air }, { x: o.x, y, z: o.z, yaw: o.yaw }, (x, z) => (world.top ? world.top(x, z) : world.height(x, z)));
      // off a lip: a trick, now and then (src/style.js)
      if (!(o.air > 0.02)) S.show = null; else if (S.show === null) { const r = Math.abs(Math.sin(++S.jumps * 12.9898 + this.kit[0] * 7.1 + this.kit[1] * 3.3)) * 91.7 % 1; S.show = showOff(airLeft(world, { x: o.x, y: o.y, z: o.z }, { x: -Math.sin(o.yaw) * o.v, y: o.vy, z: -Math.cos(o.yaw) * o.v }, L.G), r) || false; }
      const style = S.style.step(dt, S.show ? S.show(o.air) : 0);
      const sits = (S.posture ||= new Posture()).step(dt, { kind: m.userData && m.userData.kind, speed: o.v, pitch: o.air ? 0 : o.pitch, pedal: S.legs.turning, grounded: !(o.air > 0), busy: o.crouch > 0.3 });
      if (shows) this.h.pose(m, { ...sits, style, foot: S.foot, wheel: S.wheel, crank, crouch: o.crouch, steer: clamp(o.k * 4, -1, 1), susp: o.susp, lean: o.lean, look: clamp(o.k * o.v * 0.35, -0.5, 0.5), wind: o.v, air: fly.k, airRef: fly.ref, airRoll: fly.roll, sign: S.sign.step(dt, o.air > 0.05).pose }); if (shows && this.h.breath) this.h.breath(m, o.yaw, o.v, dt);
    }
    const f = { x: -Math.sin(o.yaw), z: -Math.cos(o.yaw) };
    if (d < 90) { this.h.kick(o.x, o.y, o.z, f.x, f.z, { speed: o.v, grounded: !o.air }, dt); if (o.landed > 2) this.h.dust(o.x, o.y, o.z, Math.min(8, Math.round(o.landed * 2)), 1, 0.5); if (!o.air && o.v > 1.5) this.h.mark(this.id, o.x, o.z, o.yaw, 0); else this.h.unmark(this.id); }
    return !whole && shows ? { pose: 'ride', x: o.x, y, z: o.z, yaw: o.yaw, right: 0, back: -Math.tan(o.pitch), lean: Math.tan(o.lean), look: 0, cheer: clamp(o.crouch * 1.4, 0, 1), kit: this.kit, u: 0.5 } : null;
  }
}

export class Locals {
  // h: { scene, build(look), pose(model, ...), drop(model), kits: how many colours there are (src/crowd.js KITS), dust, kick, mark, unmark }
  constructor(h) { this.h = h; this.one = null; this.on = true; this.reset(); }
  reset() { this.clear(); this.wait = between(L.FIRST, Math.random()); this.run = null; this.look = 0; }
  clear() { if (this.fig) this.fig.drop(); this.fig = this.one = null; }
  get model() { return this.fig ? this.fig.model : null; }
  get kit() { return this.fig ? this.fig.kit : null; }
  // runs: the trails there are; you: { x, z, speed, lift }; alone: nobody else to ride with, nor a ghost; seen(x, y, z): would it show in the picture?
  update(dt, world, runs, you, alone, seen, eye) {
    if (!this.on || !world || !runs) return null;
    if (!this.one) {
      if (!alone || you.lift || you.speed < 2) return null;
      this.wait -= dt; if (this.wait > 0) return null; this.wait = 1.5;   // (look again a little later if there is no place now)
      const near = world.index.nearest(you.x, you.z, 4, (t) => t.kind === 'mtb'), run = near && runs.find((r) => r.kind === 'mtb' && r.len > L.LEFT + L.AHEAD[0] && r.pts && r.name === near.trail.name && progressAlong(r, you.x, you.z).dist < 1.5); if (!run) return null;
      const s = comesOut(run, progressAlong(run, you.x, you.z).at, (x, z) => !seen(x, world.ground(x, z) + 1, z), Math.random()); if (s == null) return null;
      this.one = new Local({ pts: run.pts, len: run.len }, s, Math.random()); this.fig = new Figure(this.h, [0, 0, 0].map(() => Math.floor(Math.random() * this.h.kits)));
    }
    const o = this.one, q = progressAlong(o.run, you.x, you.z), d = Math.hypot(o.x - you.x, o.z - you.z); you.s = q.dist < 4 ? q.at : null;
    if (world.level) world.level(o.y ?? Infinity); o.step(Math.min(dt, 0.05), (x, z) => world.height(x, z), you);
    const shows = seen(o.x, o.y + 1, o.z);
    // they greet you when you come by, once, and answer a wave of yours
    if (d < (you.waves ? GESTURE.HAIL : GESTURE.HELLO) && shows && !o.air && (!o.hello || (you.waves && this.fig.spin.sign.kind !== 'slap' && o.back !== you.waves))) { o.back = you.waves; o.hello = true; this.fig.spin.sign.start(you.waves || 'hi', (you.x - o.x) * Math.cos(o.yaw) - (you.z - o.z) * Math.sin(o.yaw) >= 0 ? 1 : -1); }
    if (!alone || d > L.GONE || (!shows && (o.done || d > L.LOST && (you.s == null || you.s > o.s)))) { this.clear(); this.wait = between(L.AGAIN, Math.random()); return null; }
    const near = Math.hypot(o.x - eye.x, o.z - eye.z) <= L.NEAR + (this.model && this.model.visible ? 2 : -2), far = this.fig.draw(o, world, dt, shows, near, d);
    return { x: o.x, y: o.y, z: o.z, d, speed: o.v, yaw: o.yaw, air: o.air, seat: this.fig.spin.seat, sign: this.fig.spin.sign, id: 'local', model: near ? this.model : null, far };
  }
}
