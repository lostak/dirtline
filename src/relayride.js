// A relay out on the trail (src/relay.js has the rules): flags and a chalk line where the baton changes hands and at the finish, the baton itself in
// the pack of whoever has it, with a ribbon streaming behind, and your own part: to your place, to the next one, when to roll. Only fetched once
// somebody calls one.
import * as THREE from '../vendor/three.module.min.js';
import { Loose, baseMaterial, feather } from './base.js';
import { Swing, BRUSH } from './foxbrush.js';
import { backOf } from './model.js';
import { RELAY, legAfter, relayNews, relayTeam, rollAt } from './relay.js';

export const TEAM = ['#ff8a2b', '#35c4f0'];   // the two teams' colours
export const BATON = { LONG: 0.36, R: 0.026, RIBBON: 1.9, WIDE: 0.085, FLY: 0.32 };   // m: how long, how thick; times the string's length, m: the ribbon; s from hand to hand
const DARK = '#17181a', CHALK = '#f4f4f0', N = BRUSH.N, FINE = 3, K = (N - 1) * FINE + 1;
// u points along a string p of N points (x y z each), as a smooth curve through them: where (out), and which way it goes there (way)
export function bendAt(p, u, out, way) {
  const i = Math.min(N - 2, Math.floor(u)), t = u - i, at = (q, k) => p[Math.min(N - 1, Math.max(0, q)) * 3 + k], v = [0, 1, 2].map((k) => { const a = at(i - 1, k), b = at(i, k), c = at(i + 1, k), d = at(i + 2, k); return [b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))), 0.5 * (c - a + t * (2 * (2 * a - 5 * b + 4 * c - d) + t * 3 * (3 * (b - c) + d - a)))]; });
  out.set(v[0][0], v[1][0], v[2][0]); way.set(v[0][1], v[1][1], v[2][1]); return out;
}
// the place at (x, z) of a trail going yaw's way, in metres from there and from the ground's height there. last: the finish. ground(x, z) -> m
export function flagsShape(x, z, yaw, ground, last) {
  const S = new Loose(), y = ground(x, z), dx = -Math.sin(yaw), dz = -Math.cos(yaw), P = (a, b, up = 0.12) => { const X = dx * a - dz * b, Z = dz * a + dx * b; return [X, ground(x + X, z + Z) - y + up, Z]; };
  for (let i = -8; i < 8; i++) for (const k of last ? [0, 1] : [0]) { const a = k * 0.25 - 0.12, b = i * 0.25; S.quad(P(a, b), P(a, b + 0.25), P(a + 0.25, b + 0.25), P(a + 0.25, b), last ? ((i + k) & 1 ? DARK : CHALK) : CHALK); S.quad(P(a + 0.25, b), P(a + 0.25, b + 0.25), P(a, b + 0.25), P(a, b), last ? ((i + k) & 1 ? DARK : CHALK) : CHALK); }
  for (const s of [-1, 1]) { const p = P(0, s * 2.4, 0); S.at(p[0], p[1] - 0.05, p[2], dx, dz); feather(S); } S.m = null; return S;
}

const hips = new THREE.Vector3(), neck = new THREE.Vector3(), out = new THREE.Vector3(), up = new THREE.Vector3(), at = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _p = new THREE.Vector3();
export class Baton {
  constructor(scene, color) {
    this.scene = scene; this.swing = new Swing(); this.on = null; this.fly = 0; const g = new THREE.CylinderGeometry(BATON.R, BATON.R, BATON.LONG, 12, 6), c = new THREE.Color(color), w = new THREE.Color('#f6f4ee'), y = g.attributes.position, col = [];
    for (let i = 0; i < y.count; i++) (Math.abs(y.getY(i)) < BATON.LONG * 0.2 ? w : c).toArray(col, i * 3); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.stick = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0, emissive: c, emissiveIntensity: 0.25 }));
    const r = new THREE.BufferGeometry(), idx = []; r.setAttribute('position', new THREE.BufferAttribute(new Float32Array(K * 6), 3).setUsage(THREE.DynamicDrawUsage)); r.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(K * 6), 3).setUsage(THREE.DynamicDrawUsage)); for (let i = 0; i < K - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); r.setIndex(idx); r.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
    this.ribbon = new THREE.Mesh(r, new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, side: THREE.DoubleSide, emissive: c, emissiveIntensity: 0.18 })); this.group = new THREE.Group(); this.group.name = 'baton'; this.group.add(this.stick, this.ribbon); this.group.visible = false; this.group.traverse((m) => { m.castShadow = !!m.isMesh; }); scene.add(this.group);
  }
  // model: who has it (src/model.js), or null. It goes from one pack to the other in FLY s
  update(dt, model) {
    const show = !!model && model.visible; this.group.visible = show; if (!show) { this.on = null; return; }
    backOf(model, hips, neck, out); up.subVectors(neck, hips).normalize(); at.copy(hips).lerp(neck, 0.78).addScaledVector(out, 0.2);
    if (this.on !== model) { this.fly = this.on && this.from && this.from.distanceTo(at) < 8 ? 1 : 0; this.start = (this.start || new THREE.Vector3()).copy(this.from || at); this.on = model; if (!this.fly) this.swing.root = null; }
    if (this.fly > 0) { this.fly = Math.max(0, this.fly - dt / BATON.FLY); const k = this.fly * this.fly * (3 - 2 * this.fly); at.lerp(this.start, k); at.y += Math.sin(this.fly * Math.PI) * 0.35; } (this.from ||= new THREE.Vector3()).copy(at);
    this.stick.position.copy(at).addScaledVector(up, BATON.LONG * 0.3); this.stick.quaternion.setFromUnitVectors(Y, up); at.copy(this.stick.position).addScaledVector(up, BATON.LONG * 0.46); _a.set(out.x, 0, out.z).normalize();
    this.swing.step(dt, [at.x, at.y, at.z], [_a.x, _a.y, _a.z]); this.draw();
  }
  draw() {
    const p = this.swing.p, P = this.ribbon.geometry.attributes.position, Q = this.ribbon.geometry.attributes.normal, k = BATON.RIBBON; this.ribbon.position.set(p[0], p[1], p[2]);
    for (let i = 0; i < K; i++) {
      bendAt(p, i / FINE, _p, _a); _a.normalize(); _b.crossVectors(_a, Y); if (_b.lengthSq() < 1e-4) _b.set(1, 0, 0); _b.normalize(); _c.crossVectors(_b, _a); const w = BATON.WIDE * (i > K - 3 ? 0.5 - (i - K + 3) * 0.17 : 0.5), x = (_p.x - p[0]) * k, y = (_p.y - p[1]) * k, z = (_p.z - p[2]) * k;
      P.setXYZ(i * 2, x + _c.x * w, y + _c.y * w, z + _c.z * w); P.setXYZ(i * 2 + 1, x - _c.x * w, y - _c.y * w, z - _c.z * w); Q.setXYZ(i * 2, _b.x, _b.y, _b.z); Q.setXYZ(i * 2 + 1, _b.x, _b.y, _b.z);
    }
    P.needsUpdate = Q.needsUpdate = true;
  }
  dispose() { this.scene.remove(this.group); for (const m of [this.stick, this.ribbon]) { m.geometry.dispose(); m.material.dispose(); } }
}

// waiting at the flags: m from your place and m/s up to which the brakes are on by themselves
export const WAIT = { NEAR: 6, SPEED: 2.5 };
export class RelayRide {
  // h: { scene, me() -> id, world(), bike(), toLocal(lat, lon), model(id) -> the rider as drawn or null, rider(id) -> { d: m from you, toGo(lat, lon): m, v: m/s } or null,
  //      put(x, z, yaw, ms, hold): there, and held until the word in ms, goal({ lat, lon, name } | null, ms), told(news): 'yours' | 'gave' | 'moved' | 'roll' }
  constructor(h) { this.h = h; this.s = this.id = null; this.marks = []; this.batons = []; this.left = null; this.at = null; this.rolled = -1; }
  place(j) { const [a, o, y] = this.s.h[j], p = this.h.toLocal(a / 1e7, o / 1e7), yaw = y / 1e4, k = this.s.T.length > 1 ? (relayTeam(this.s, this.h.me()) === this.s.T[0] ? -0.7 : 0.7) : 0; return { x: p.x + Math.cos(yaw) * k, z: p.z - Math.sin(yaw) * k, yaw }; }
  // to your place at the start of leg j
  go(j, ms, hold) { const q = this.place(j); this.at = j; this.h.put(q.x, q.z, q.yaw, ms, hold); }
  // how the game stands now (null: it is over with); ends: ms until this part of it ends
  news(was, s, ends) {
    if (!s || s.k !== 'relay') return this.clear(); const me = this.h.me(); if (this.id !== s.id) { this.clear(); this.id = s.id; } this.s = s;
    const n = relayNews(was, s, me), t = relayTeam(s, me); if (!t) return; if (s.ph === 'over') { this.h.goal(null, 0); this.left = null; return; }
    if (n === 'set') this.go(t.c === me ? 0 : legAfter(s, me) ?? 0, ends, t.c === me); if (s.ph !== 'run') return;
    if (n === 'yours' || n === 'gave' || n === 'moved') this.h.told(n);
    const mine = legAfter(s, me); if (t.c === me) { this.left = null; const q = s.h[t.j + 1]; this.h.goal({ lat: q[0] / 1e7, lon: q[1] / 1e7, name: t.j + 2 === s.h.length ? 'the finish' : 'the flags' }, 6e5); } else { this.h.goal(null, 0); if (mine !== null && mine !== this.at && this.left === null) this.left = n === 'gave' ? RELAY.HOPS / 1000 : 0.01; }
  }
  // the baton and you: { d: m, v: m/s }: to the next flags if you have it, to you if you are the next
  near() {
    const s = this.s, me = this.h.me(), t = s && s.ph === 'run' && relayTeam(s, me); if (!t || t.t) return null; const q = s.h[t.j + 1];
    if (t.c === me) { const b = this.h.bike(), p = this.h.toLocal(q[0] / 1e7, q[1] / 1e7); return { d: Math.hypot(b.p.x - p.x, b.p.z - p.z), v: b.speed }; }
    if (legAfter(s, me) !== t.j + 1) return null; const r = this.h.rider(t.c); if (!r) return null; const b = this.h.bike(), p = this.h.toLocal(q[0] / 1e7, q[1] / 1e7), yaw = q[2] / 1e4; return { d: r.d, v: r.v, past: -(b.p.x - p.x) * Math.sin(yaw) - (b.p.z - p.z) * Math.cos(yaw) };
  }
  // are you standing at your flags, a foot down and the brakes on? Until you pedal, hop or are told to roll: on a slope you would be away before the baton
  // comes (on a steep trail 39 m past the flags, Jan 1). inp: what the rider does
  waits(inp) {
    const s = this.s, t = s && s.ph === 'run' && relayTeam(s, this.h.me()); if (!t || t.t || t.c === this.h.me() || this.at === null || this.left !== null || inp.pedal > 0 || inp.hop) return false;
    if (legAfter(s, this.h.me()) !== this.at || (this.rolled === t.j && this.at === t.j + 1)) return false; const b = this.h.bike(), q = this.place(this.at); return b.speed < WAIT.SPEED && Math.hypot(b.p.x - q.x, b.p.z - q.z) < WAIT.NEAR;
  }
  // a frame: dt s. still: a picture stands (a replay)
  step(dt) {
    const s = this.s; if (!s) return; const me = this.h.me(), t = relayTeam(s, me);
    if (this.left !== null && (this.left -= dt) <= 0) { this.left = null; const j = legAfter(s, me); if (j !== null && s.ph === 'run') this.go(j, 0, false); }
    if (s.ph === 'run' && t && t.c !== me && legAfter(s, me) === t.j + 1 && this.rolled !== t.j && this.at === t.j + 1) { const n = this.near(); if (n && n.v > 1 && n.d <= rollAt(n.v)) { this.rolled = t.j; this.h.told('roll'); } }
  }
  draw(dt) {
    const s = this.s, w = this.h.world(); if (!s) return;
    if (w) for (let i = 1; i < s.h.length; i++) if (!this.marks[i]) { const p = this.h.toLocal(s.h[i][0] / 1e7, s.h[i][1] / 1e7); if (w.terrain.has(p.x, p.z) && w.readyAround(p.x, p.z, 0)) this.build(w, i, p); }
    s.T.forEach((t, i) => { const on = (s.ph === 'set' || s.ph === 'run') && !t.t; if (on || this.batons[i]) (this.batons[i] ||= new Baton(this.h.scene, TEAM[i])).update(dt, on ? this.h.model(t.c) : null); });
  }
  build(w, i, p) {
    const on = (x, z) => w.height(x, z), last = i === this.s.h.length - 1, m = this.marks[i] = new THREE.Mesh(flagsShape(p.x, p.z, this.s.h[i][2] / 1e4, on, last).geometry(last ? '#ffc931' : '#ff8a2b'), this.mat ||= baseMaterial()); m.name = 'relay flags'; m.position.set(p.x, on(p.x, p.z), p.z);
    m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); this.h.scene.add(m);
  }
  clear() { if (this.id) this.h.goal(null, 0); for (const m of this.marks) if (m) { this.h.scene.remove(m); m.geometry.dispose(); } for (const b of this.batons) if (b) b.dispose(); this.marks = []; this.batons = []; this.s = this.id = this.left = this.at = null; this.rolled = -1; }
}
