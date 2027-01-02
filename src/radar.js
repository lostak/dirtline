// Speed traps: beside the fastest straight of every named bike trail stands a radar sign, as on a road, that shows what whoever comes down is
// doing. Yours are remembered, friends who ride with you hear of them, and the sign keeps the best of you all under the big figures.
// trapPlace, Gun and words() are pure (tests/radar.accuracy.test.js); Traps puts the signs up; the book is src/farflag.js's, in metres a second.
import * as THREE from '../vendor/three.module.min.js';
import { wettenAs } from './rain.js';
import { BARS, SEVEN } from './gate.js';
import { painted, pen, repainted } from './pen.js';
import { pointAt } from './trails.js';
import { pace } from './runs.js';

export const TRAP = {
  LONG: 260, FROM: 70, END: 40,     // m: trails from this length on; not sooner after the start, nor nearer to the end
  LEAST: 9.5, MOST: 45,               // m/s: a slower trail has none; no bike has done more
  BEFORE: 14, AFTER: 9, TURN: 0.2,  // m before and after the line that run straight, and how far they may turn (rad)
  RUNUP: 22,                        // m whose speed counts when the place is chosen
  APART: 30,                        // m between two signs
  SHOW: 230, DROP: 300, NEAR: 420,  // m: put up within, taken down beyond; a trail's place is worked out from here on
  WIDE: 3.2, SEES: 55,              // m beside the line that count; from how far off it reads you
  HOLD: 5, BLINK: 0.28,             // s your speed stays up, and a new best blinks by
  W: 0.96, H: 1.02, UP: 1.22, GAP: 0.45, PX: [192, 148],
};
export const BOOK = { KEY: 'dirtline:traps', LEAST: 3, MOST: TRAP.MOST, SAME: 9, KEEP: 400, MORE: 0.05 };   // (its rule for src/farflag.js FarBook: m/s where that has metres)
const turned = (a, b) => Math.abs(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz));

// Where a trail's trap is: { s, v, x, z, dx, dz }, v: m/s a good rider does there, or null. ground(x, z): the land. The first of the fastest
// straights, by half a metre a second, so that everybody's stands in the same place
export function trapPlace(r, ground) {
  if (!(r.len >= TRAP.LONG)) return null; const P = pace(r.pts, ground, { vmax: 24, power: 120 }); let best = null;
  for (let i = 0; i < P.at.length; i++) {
    const s = P.at[i]; if (s < TRAP.FROM || s > r.len - TRAP.END) continue; let sum = 0, n = 0; for (let k = i; k >= 0 && P.at[k] >= s - TRAP.RUNUP; k--) { sum += P.v[k]; n++; }
    const v = Math.round(sum / n * 2) / 2; if (!(v >= TRAP.LEAST) || (best && v <= best.v)) continue;
    const p = pointAt(r.pts, s), q = [-TRAP.BEFORE, -TRAP.BEFORE / 2, TRAP.AFTER / 2, TRAP.AFTER].map((d) => pointAt(r.pts, s + d)); if (q.every((o) => turned(p, o) <= TRAP.TURN)) best = { s, v, x: p.x, z: p.z, dx: p.dx, dz: p.dz };
  }
  return best;
}

// The line across the trail. along(p): m past it (less than 0: still to come), or null off to its side
export class Gun {
  constructor(t) { this.t = t; this.was = null; }
  along(x, z, wide = TRAP.WIDE) { const t = this.t, a = (x - t.x) * t.dx + (z - t.z) * t.dz; return Math.abs((z - t.z) * t.dx - (x - t.x) * t.dz) <= wide ? a : null; }
  // where you are now and how fast: the speed you crossed the line with, going down, else 0. A leap (put somewhere else) is no crossing
  step(x, z, v) {
    const a = this.along(x, z), w = this.was; this.was = a == null ? null : { a, v }; if (a == null || !w || !(w.a < 0 && a >= 0) || a - w.a > 4 || !(v > 1)) return 0;
    return Math.min(TRAP.MOST, w.v + (v - w.v) * (-w.a / (a - w.a)));
  }
}
// what it says when you have come through. got: src/farflag.js FarBook.land; fmt(m/s): with its unit
export function words(got, fmt) {
  const gain = got.by > 0 && fmt(got.d) !== fmt(got.d - got.by); if (got.past) return `Speed trap. Past ${got.past.name}'s ${fmt(got.past.d)}`;
  if (got.first) return 'Speed trap. Your first time here'; if (got.best) return gain ? `Speed trap. Your best was ${fmt(got.d - got.by)}` : 'Speed trap. As fast as your best'; return `Speed trap. Your best is ${fmt(got.row.me)}`;
}

// ---------- shapes and paint ----------
// one shape: a steel post in the ground, the housing, a hood over the figures, and a solar panel on top; the front's print is a second one
export function signShape(low = 0) {
  const pos = [], nor = [], col = [], idx = [], C = new THREE.Color(), add = (g, hex, M) => { g.applyMatrix4(M); const o = pos.length / 3, p = g.attributes.position, n = g.attributes.normal; C.set(hex); for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(C.r, C.g, C.b); } for (const i of g.index.array) idx.push(o + i); g.dispose(); };
  const at = (x, y, z, rx = 0) => new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z), top = TRAP.UP + TRAP.H, tall = top + 0.34 - low + 0.45;
  add(new THREE.CylinderGeometry(0.035, 0.035, tall, 10), '#8b9297', at(0, top + 0.34 - tall / 2, -0.1)); add(new THREE.BoxGeometry(TRAP.W, TRAP.H, 0.12), '#23282b', at(0, TRAP.UP + TRAP.H / 2, 0));
  for (const y of [0.25, 0.75]) add(new THREE.BoxGeometry(0.14, 0.05, 0.1), '#8b9297', at(0, TRAP.UP + TRAP.H * y, -0.09)); add(new THREE.BoxGeometry(TRAP.W, 0.02, 0.1), '#1b2022', at(0, TRAP.UP + TRAP.H * 0.79, 0.1));
  add(new THREE.BoxGeometry(0.62, 0.025, 0.42), '#9aa1a5', at(0, top + 0.34, -0.1, 0.6)); add(new THREE.BoxGeometry(0.58, 0.008, 0.38), '#14233f', at(0, top + 0.34 + 0.0135 * Math.cos(0.6), -0.1 + 0.0135 * Math.sin(0.6), 0.6));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeBoundingSphere(); return g;
}
const FONT = '"Barlow Condensed","Arial Narrow",Arial,sans-serif', LED = '#ffb02e', OFF = '#1c150a';
function paintHead(cv) { const g = pen(cv), [W, H] = [cv.width, cv.height]; g.fillStyle = '#e4590f'; g.fillRect(0, 0, W, H); g.fillStyle = '#f4f1ea'; g.fillRect(0, H - 6, W, 6); g.fillStyle = '#fffaf0'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `italic 800 ${Math.round(H * 0.72)}px ${FONT}`; g.fillText('SPEED TRAP', W / 2, H / 2); return cv; }
// what: { n: the figures or null (dark), best: the line under them }
export function paintLed(cv, { n, best }) {
  const g = pen(cv), [W, H] = TRAP.PX, text = n == null ? '' : String(Math.min(199, Math.round(n))), three = text.length > 2, w = three ? 40 : 56, h = 92, gap = three ? 13 : 20, all = three ? 3 : 2, x0 = (W - all * w - (all - 1) * gap) / 2;
  g.fillStyle = '#070808'; g.fillRect(0, 0, W, H);
  for (let k = 0; k < all; k++) { const c = text[k - (all - text.length)], on = (c != null && SEVEN[c]) || ''; for (const b in BARS) { const [bx, by, bw, bh] = BARS[b]; g.fillStyle = on.includes(b) ? LED : OFF; g.fillRect(x0 + k * (w + gap) + bx * w, 10 + by * h, bw * w, bh * h); } }
  g.fillStyle = LED; g.textAlign = 'center'; g.textBaseline = 'middle'; let px = 26; do g.font = `700 ${px}px ${FONT}`; while (g.measureText(best).width > W - 14 && --px > 10); g.fillText(best, W / 2, H - 19);
}

// ---------- in the world ----------
export class Traps {
  // at: { ground(x, z), has(x, z), clear(x, z) }; best(t): the line under the figures of one; inUnits(m/s): as a number
  constructor(root, at) { this.root = root; this.at = at; this.list = []; this.up = []; this.best = () => ''; this.inUnits = (v) => v * 3.6; this.head = null; }
  set(routes) { for (const t of this.up) this.down(t); this.up = []; this.list = routes.filter((r) => r.name && r.kind === 'mtb' && r.len >= TRAP.LONG).map((r) => ({ r, p: undefined, mesh: null })); }
  down(t) { if (!t.mesh) return; this.root.remove(t.mesh); t.mesh.geometry.dispose(); t.led.geometry.dispose(); t.led.material.dispose(); t.map.dispose(); t.mesh = t.led = t.map = null; }
  // now and then: one trail's place worked out, one sign put up, those left behind taken down
  update(x, z) {
    const close = (r) => { const P = r.pts, k = Math.max(1, Math.floor(P.length / 24)); for (let i = 0; i < P.length; i += k) if (Math.hypot(P[i].x - x, P[i].z - z) < TRAP.NEAR) return true; return false; };
    const next = this.list.find((t) => t.p === undefined && t.r.statsOk && close(t.r)); if (next) { const p = trapPlace(next.r, this.at.ground); next.p = p && !this.list.some((o) => o.p && Math.hypot(o.p.x - p.x, o.p.z - p.z) < TRAP.APART) ? p : null; if (next.p) next.gun = new Gun(next.p); }
    let best = null, bd = TRAP.SHOW; for (const t of this.list) { if (!t.p) continue; const d = Math.hypot(t.p.x - x, t.p.z - z); if (d > TRAP.DROP) { this.down(t); t.none = false; } else if (!t.mesh && !t.none && d < bd && this.at.has(t.p.x, t.p.z)) { bd = d; best = t; } }
    if (best) this.raise(best); this.up = this.list.filter((t) => t.mesh);
  }
  // beside the line, on the right if there is room, else on the left, else a little further on
  spot(t) {
    const half = (t.r.width || 1.2) / 2 + TRAP.GAP + TRAP.W / 2; for (const on of [0, 2.5, 5, 7.5]) for (const k of [1, -1]) {
      const p = pointAt(t.r.pts, t.p.s + on), rx = -p.dz * k, rz = p.dx * k, x = p.x + rx * half, z = p.z + rz * half; if ([-0.5, 0, 0.5].every((u) => this.at.has(x + rx * u * TRAP.W, z + rz * u * TRAP.W) && this.at.clear(x + rx * u * TRAP.W, z + rz * u * TRAP.W))) return { x, z, yaw: Math.atan2(-p.dx - rx * 0.22, -p.dz - rz * 0.22) };
    }
    return null;
  }
  raise(t) {
    const q = this.spot(t); if (!q) { t.none = true; return; } const y = this.at.ground(q.x, q.z);
    if (!this.mat) { this.mat = wettenAs(new THREE.MeshLambertMaterial({ vertexColors: true }), 'roof'); const cv = document.createElement('canvas'); [cv.width, cv.height] = [256, 52]; this.head = new THREE.MeshLambertMaterial({ map: painted(paintHead(cv)) }); this.headGeo = new THREE.PlaneGeometry(TRAP.W - 0.03, TRAP.H * 0.19); }
    const m = (t.mesh = new THREE.Mesh(signShape(Math.min(0, this.at.ground(q.x - Math.sin(q.yaw) * 0.1, q.z - Math.cos(q.yaw) * 0.1) - y)), this.mat)), head = new THREE.Mesh(this.headGeo, this.head), cv = document.createElement('canvas'); [cv.width, cv.height] = TRAP.PX;
    t.cv = cv; t.says = null; t.map = painted(cv); t.map.generateMipmaps = false; t.map.minFilter = THREE.LinearFilter; t.led = new THREE.Mesh(new THREE.PlaneGeometry(TRAP.W - 0.05, TRAP.H * 0.76), new THREE.MeshBasicMaterial({ map: t.map }));
    head.position.set(0, TRAP.UP + TRAP.H * 0.895, 0.0615); t.led.position.set(0, TRAP.UP + TRAP.H * 0.395, 0.0615); m.add(head, t.led); m.name = 'speed trap'; m.castShadow = true; m.position.set(q.x, y, q.z); m.rotation.y = q.yaw; this.root.add(m); this.show(t, null);
  }
  show(t, n) { const best = this.best(t), says = `${n}|${best}`; if (says === t.says) return; t.says = says; paintLed(t.cv, { n, best }); repainted(t.map, t.cv); }
  // every frame. riders: [{ x, z, speed }] near here, me: { x, z, v } or null (nobody rides); -> { t, v } when I have come through one, else null
  step(dt, riders, me) {
    let got = null; for (const t of this.up) {
      if (me) { const v = t.gun.step(me.x, me.z, me.v); if (v) { got = { t, v }; t.hold = TRAP.HOLD; t.kept = v; t.blink = false; } } else t.gun.was = null;
      if (t.hold > 0) { t.hold -= dt; const dark = t.blink && Math.floor(t.hold / TRAP.BLINK) % 2 === 0 && t.hold > 1.5; this.show(t, dark ? null : Math.round(this.inUnits(t.kept))); continue; }
      let near = null, bd = -TRAP.SEES; for (const r of riders) { if (!(r.speed > 1)) continue; const a = t.gun.along(r.x, r.z, 7); if (a != null && a < 1 && a > bd) { bd = a; near = r; } }
      t.wait = (t.wait || 0) - dt; if (t.wait <= 0 || !!near !== !!t.live) { t.wait = near ? 0.2 : 1; t.live = !!near; this.show(t, near ? Math.round(this.inUnits(near.speed)) : null); }
    }
    return got;
  }
  dispose() { this.set([]); if (this.mat) { this.mat.dispose(); this.head.map.dispose(); this.head.dispose(); this.headGeo.dispose(); this.mat = null; } }
}
