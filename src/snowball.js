// Snowballs. Where snow lies you can throw one at whoever rides near: a friend, a stranger on the mountain, or the rider you met
// on the trail. It leaves your hand with your bike's own speed and is aimed at where they will be, so it hits who rides on
// straight and misses who hops, brakes or swerves in time. Whoever threw it says whether it hit (what you see is what you get);
// the others see it fly, and the snow on whom it met. It never knocks anybody off.
import * as THREE from '../vendor/three.module.min.js';

export const BALL = {
  SPEED: 18, G: 9.8,              // m/s from the hand, on top of the bike's own; what pulls it down
  HAND: [0.3, 1.45, 0.25],        // m right of the wheels, over them and ahead: where it leaves the hand
  WIND: 0.3, LIFE: 4,            // s from the press to it leaving the hand; s until it is gone whatever happens
  REACH: 32, SIDE: 14,            // m: how far off somebody is worth a throw; so many more m they seem to be off right behind you
  REST: 1200,                     // ms between two of yours
  R: 0.42, BODY: [0.35, 1.6],     // m: this near to a rider it hits; from where to where over their wheels a rider is
  WILD: 0.02,                     // rad: how unsteady a hand is on a moving bike: sure from near by, a matter of luck from far
  LAG: 0.25,                      // s: others are seen this far behind, so theirs fly at where you were: led on by it
  SNOW: 0.5,                      // so much snow has to lie to make one
  SIZE: 0.085, MAX: 10, FAR: 9,  // m; how many in the air; m off from where they are drawn bigger, or nobody saw one
  POWDER: 0.45,                   // how much of the clean rest of a rider it covers
};
const B = BALL, num = (v, m) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= m;

// who to throw at: the nearest, and rather one ahead. me: { x, z, yaw }; riders: [{ x, z, ... }]. Null when nobody is near enough
export function pickTarget(me, riders) {
  let best = null, least = Infinity; const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
  for (const r of riders) { const dx = r.x - me.x, dz = r.z - me.z, d = Math.hypot(dx, dz); if (!(d > 0.6) || d > B.REACH) continue; const c = d + B.SIDE * (1 - (dx * fx + dz * fz) / d) / 2; if (c < least) { least = c; best = r; } }
  return best;
}
// where it leaves the hand
export function handAt(me) { const s = Math.sin(me.yaw), c = Math.cos(me.yaw), [r, u, f] = B.HAND; return { x: me.x + c * r - s * f, y: me.y + u, z: me.z - s * r - c * f }; }
const velOf = (r) => (r.vx !== undefined ? [r.vx, r.vy || 0, r.vz] : [-Math.sin(r.yaw) * r.speed, 0, -Math.cos(r.yaw) * r.speed]);
// the speed it starts with, m/s in the world: at the target's chest where that will be when it gets there; without one, ahead and up
export function aim(me, target, wild = [0, 0]) {
  const from = handAt(me), own = velOf(me);
  if (!target) { const v = B.SPEED * 0.94; return [own[0] - Math.sin(me.yaw) * v, own[1] + B.SPEED * 0.33, own[2] - Math.cos(me.yaw) * v]; }
  const tv = velOf(target), d = [target.x - from.x, target.y + 1.05 - from.y, target.z - from.z], w = [tv[0] - own[0], tv[1] - own[1], tv[2] - own[2]];
  let t = Math.hypot(...d) / B.SPEED, u = d;
  for (let i = 0; i < 12; i++) { u = [d[0] + w[0] * t, d[1] + w[1] * t + 0.5 * B.G * t * t, d[2] + w[2] * t]; t = Math.min(B.LIFE, (t + Math.hypot(...u) / B.SPEED) / 2); }
  u = [d[0] / t + w[0], d[1] / t + w[1] + 0.5 * B.G * t, d[2] / t + w[2]];
  const a = wild[0] * B.WILD, h = Math.hypot(u[0], u[2]); return [own[0] + u[0] * Math.cos(a) - u[2] * Math.sin(a), own[1] + u[1] + wild[1] * B.WILD * h, own[2] + u[2] * Math.cos(a) + u[0] * Math.sin(a)];
}
// does it meet a rider on its way from a to b (their wheels at p)? The nearest the way comes to their upright body, m
export function missBy(a, b, p) {
  let least = Infinity;
  for (let i = 0; i <= 8; i++) { const k = i / 8, x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, z = a.z + (b.z - a.z) * k, up = Math.max(p.y + B.BODY[0], Math.min(p.y + B.BODY[1], y)); least = Math.min(least, Math.hypot(x - p.x, y - up, z - p.z)); }
  return least;
}
// over the wire: the place it leaves, m over the ground there, its speed in cm/s, which of theirs it is, and who it is for
export const packBall = ({ lat, lon, h, v, i, g }) => ({ lat: +lat.toFixed(6), lon: +lon.toFixed(6), h: Math.round(h * 100), v: v.map((q) => Math.round(q * 100)), i, ...(g ? { g } : {}) });
export function cleanBall(m) {
  if (!m || !num(m.lat, 90) || !num(m.lon, 180) || !num(m.h, 6000) || !Array.isArray(m.v) || m.v.length !== 3 || !m.v.every((q) => num(q, 6000)) || !Number.isInteger(m.i) || m.i < 0 || m.i > 9999) return null;
  return { lat: m.lat, lon: m.lon, h: m.h / 100, v: m.v.map((q) => q / 100), i: m.i, g: typeof m.g === 'string' ? m.g.slice(0, 40) : null };
}
export const cleanHit = (m) => (m && Number.isInteger(m.i) && m.i >= 0 && m.i <= 9999 && typeof m.w === 'string' && m.w ? { i: m.i, w: m.w.slice(0, 40) } : null);
// the snow of one on a rider's kit (v: src/grime.js)
export const splat = (v) => { v[3] += (1 - v[3]) * B.POWDER; return v; };

// white on white: its edge is in blue shade, or nobody saw it against the snow
export function ballMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: 0xf6f9ff });
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(1.0), vec3(0.26, 0.36, 0.55), smoothstep(0.25, 0.75, 1.0 - abs(normalize(vNormal).z)));'); };
  m.customProgramCacheKey = () => 'dirtline-snowball1'; return m;
}
export class Snowballs {
  // h: { splash(x, y, z), hit(id, ball) }: it bursts; one of yours met a rider
  constructor(h) { this.h = h; this.all = []; this.count = 0; this.last = -Infinity; this.tally = new Map(); this.mesh = null; this.v = new THREE.Vector3(); this.m = new THREE.Matrix4(); }
  reset() { this.all.length = 0; if (this.mesh) { this.mesh.count = 0; this.mesh.visible = false; } }
  ready(now) { return now - this.last >= B.REST; }
  // yours. me: { x, y, z, yaw, speed }; target: a rider or null. Returns the ball, or null when your hands are still full
  throw(me, target, now, wild = [Math.random() + Math.random() - 1, Math.random() + Math.random() - 1]) {
    if (!this.ready(now)) return null; this.last = now; this.count = (this.count + 1) % 10000;
    const v0 = velOf(me), at = { ...me, x: me.x + v0[0] * B.WIND, z: me.z + v0[2] * B.WIND }, tv = target && velOf(target), t = target && { ...target, x: target.x + tv[0] * B.WIND, z: target.z + tv[2] * B.WIND };
    return this.add({ mine: true, i: this.count, g: target ? target.id : null, p: handAt(at), v: aim(at, t, wild) });
  }
  // somebody else's, as it was heard. led: the speed of whom it is for, as they are seen here ([x, z] m/s), or null
  heard(by, c, p, led = null) { return this.add({ mine: false, by, i: c.i, g: c.g, p, v: c.v.slice(), led }); }
  add(b) { b.t = -B.WIND; if (this.all.length >= B.MAX) this.all.shift(); this.all.push(b); return b; }
  // one of somebody else's met a rider, they say: it is gone from the air
  gone(by, i) { const k = this.all.findIndex((b) => b.by === by && b.i === i); if (k >= 0) this.all.splice(k, 1); return k >= 0; }
  // riders: [{ id, x, y, z, out }]; ground(x, z): how high it is there
  step(dt, riders, ground) {
    for (let k = this.all.length - 1; k >= 0; k--) {
      const b = this.all[k], t0 = b.t; b.t += dt; if (b.t <= 0) continue; const s = Math.min(dt, b.t - Math.max(0, t0)), a = { ...b.p };
      b.p.x += b.v[0] * s; b.p.y += b.v[1] * s - 0.5 * B.G * s * s; b.p.z += b.v[2] * s; b.v[1] -= B.G * s;
      if (b.led) { const q = Math.min(s, Math.max(0, B.LAG - (b.ledT || 0))); b.ledT = (b.ledT || 0) + s; b.p.x += b.led[0] * q; b.p.z += b.led[1] * q; }
      let met = null; if (b.mine) for (const r of riders) if (!r.out && Math.hypot(r.x - b.p.x, r.z - b.p.z) < 4 && missBy(a, b.p, r) < B.R) met = r;
      if (met) { this.all.splice(k, 1); this.tally.set(met.id, (this.tally.get(met.id) || 0) + 1); this.h.splash(b.p.x, b.p.y, b.p.z); this.h.hit(met.id, b); continue; }
      const g = ground(b.p.x, b.p.z); if (b.p.y <= g + 0.03) { this.all.splice(k, 1); this.h.splash(b.p.x, g, b.p.z); continue; }
      if (b.t > B.LIFE) this.all.splice(k, 1);
    }
  }
  // (there from the start, unseen: its program is built in good time, src/ready.js; a ball is gone in a second or two)
  build(scene) { const m = this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(B.SIZE, 2), ballMaterial(), B.MAX); m.name = 'snowballs'; m.frustumCulled = false; m.count = 0; m.visible = false; scene.add(m); return this; }
  draw(eye) {
    const shown = this.all.filter((b) => b.t > 0); if (!shown.length) { this.mesh.visible = false; return; }
    shown.forEach((b, i) => { const s = Math.max(1, Math.hypot(b.p.x - eye.x, b.p.y - eye.y, b.p.z - eye.z) / B.FAR); this.m.makeScale(s, s, s).setPosition(b.p.x, b.p.y, b.p.z); this.mesh.setMatrixAt(i, this.m); });
    this.mesh.count = shown.length; this.mesh.visible = true; this.mesh.instanceMatrix.needsUpdate = true;
  }
}
