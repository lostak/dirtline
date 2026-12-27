// "Look at that jump": a spot one rider points out and the others see marked on the mountain: a shaft of light in the colour of
// their jersey with their name and how far off it is, an arrow when it is out of view, and a diamond on both maps. Only where it is and one
// of a few words go over the wire, so there is nothing to moderate. This file is the rules (no DOM); the shaft at the end.
import * as THREE from '../vendor/three.module.min.js';

export const SPOT = {
  LAST: 120000,               // ms a mark stands
  THERE: 7,                   // m: ridden this close, it has done its work and goes for you
  EVERY: 2000,                // ms between two marks of one rider (each has one: the next takes its place)
  AHEAD: 60, WIDE: 0.6,       // how far on a jump is pointed at, and how far to a side (radians)
  PUBLIC_M: 400,              // among strangers only the marks close by; a crew's anywhere on the mountain
  MAX: 8000,                  // m from you a crew's mark may be: further is no spot on this mountain
  WORDS: ['this spot', 'this jump', 'this roller', 'this berm', 'a campfire'],
  FIRE: 4,                    // the last of them, for a fire a friend lit (src/campfire.js)
  KIND: { table: 1, gap: 1, step: 1, roller: 2, berm: 3 },
};
// what a rider at (x, z) facing yaw points at: the nearest jump or roller in front, else where they stand.
// features: [{ kind, x, z }]; -> { x, z, k }
export function pointAt({ x, z, yaw }, features) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw); let best = null, bd = SPOT.AHEAD;
  for (const f of features) {
    const k = SPOT.KIND[f.kind]; if (!k) continue;
    const dx = f.x - x, dz = f.z - z, d = Math.hypot(dx, dz); if (d >= bd || (d > 2 && Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / d))) > SPOT.WIDE)) continue;
    bd = d; best = { x: f.x, z: f.z, k };
  }
  return best || { x, z, k: 0 };
}
// a mark off the wire: { lat, lon, k } or null
export function cleanSpot(m) {
  const lat = Number(m && m.lat), lon = Number(m && m.lon), k = m && m.k;
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180 && Number.isInteger(k) && SPOT.WORDS[k] ? { lat, lon, k } : null;
}
export const spotWords = (name, k) => `${name} marked ${SPOT.WORDS[k]}`;

// The marks that stand: one a rider. put -> the mark, or null when it came too soon after their last
export class Spots {
  constructor() { this.map = new Map(); this.at = new Map(); }
  put(id, name, s, now) {
    if (now - (this.at.get(id) ?? -1e9) < SPOT.EVERY * 0.75) return null;   // (a little less than they wait: messages bunch up)
    this.at.set(id, now); const m = { id, name, ...s, till: now + SPOT.LAST }; this.map.set(id, m); return m;
  }
  // those left after `now`, for somebody at (x, z). place(m) -> { x, z }: where it is in this ride's own metres
  tick(now, x, z, place) {
    const out = [];
    for (const [id, m] of this.map) {
      if (now >= m.till) { this.map.delete(id); continue; }
      const p = place(m), d = Math.hypot(p.x - x, p.z - z);
      if (d < SPOT.THERE && !m.own && !m.goal) { this.map.delete(id); continue; }
      out.push({ ...m, x: p.x, z: p.z, d, left: m.till - now });
    }
    return out.sort((a, b) => !!b.goal - !!a.goal || a.d - b.d);
  }
  // where a race to a spot ends (src/dash.js): it stands as long as the race does; null: no more
  goal(g, now, ms) { if (!g) this.map.delete('goal'); else this.map.set('goal', { id: 'goal', goal: true, k: 0, ...g, till: now + ms }); }
  drop(id) { this.map.delete(id); }
  clear() { this.map.clear(); }
}

// the shaft: an open cylinder fading out upward. No light on it, no shadow
const SHAFT = { HIGH: 16, R: 0.32, SIDES: 10 };
let geo = null;
export function shaftGeometry() {
  if (geo) return geo;
  const pos = [], col = [], n = SHAFT.SIDES, V = (x, y, z, a) => { pos.push(x, y, z); col.push(1, 1, 1, a); };
  for (let i = 0; i < n; i++) {
    const [c0, s0, c1, s1] = [i, i + 1].flatMap((k) => [Math.cos((k / n) * 6.28318), Math.sin((k / n) * 6.28318)]), R = SHAFT.R, H = SHAFT.HIGH;
    V(c0 * R, -0.6, s0 * R, 0.62); V(c0 * R, H, s0 * R, 0); V(c1 * R, -0.6, s1 * R, 0.62); V(c1 * R, -0.6, s1 * R, 0.62); V(c0 * R, H, s0 * R, 0); V(c1 * R, H, s1 * R, 0);
  }
  geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); geo.computeBoundingSphere();
  return geo;
}
// far off it is as wide as a few pixels need, or nobody would find it
export const shaftWide = (d) => Math.max(1, d / 60);
export function makeShaft(color) {
  const look = (o) => new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, ...o });
  const m = new THREE.Mesh(shaftGeometry(), look()), through = new THREE.Mesh(m.geometry, look({ depthTest: false }));   // (faintly through the trees as well: it is there to be found)
  m.add(through); m.name = through.name = 'spot'; m.renderOrder = through.renderOrder = 4; return m;
}
export const SHOW = { FULL: 0.9, THROUGH: 0.28 };
export function tintShaft(m, color, left) { const k = Math.min(1, left / 4000); [m, m.children[0]].forEach((q, i) => { q.material.color.set(color); q.material.opacity = k * (i ? SHOW.THROUGH : SHOW.FULL); }); }
export function dropShaft(m) { m.removeFromParent(); m.material.dispose(); m.children[0].material.dispose(); }
