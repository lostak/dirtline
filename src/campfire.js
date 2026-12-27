// Campfires. The fire rings of camp sites burn after dark, and any rider can light one: at a ring, or with friends about on the spot,
// beside the trail. A friend's shows as a mark on the mountain and is one tap away, so a crew has somewhere to meet. Over the wire goes
// only where it is and how long it still burns. This file is the rules, pure but for Campfires.show (tests/campfire.accuracy.test.js); what one sees is
// src/campfire-look.js, fetched when the first one burns.
import { lot } from './house-style.js';

export const FIRE = {
  BURN: 600, GROW: 2.5, DIE: 25,     // s: how long one burns, till it stands, and how long it takes to go out
  REST: 15000,                       // ms between two one rider lights
  SLOW: 1.5, RING: 5.5,              // m/s, m: how slow you must be, and how near a ring
  AHEAD: [3.2, 4.4, 5.8, 7.5], TURNS: [[-0.45, 0.45], [0, -0.25, 0.25], [-0.8, 0.8], [-1.5, 1.5, 2.3, -2.3, 3.14]],   // where one of your own goes: ahead and a little to the right, so you see it and don't stand before it, else to another side
  STEEP: [0.3, 0.55],                // no fire on a slope steeper than this; the second when there is no better place
  SAME: 3,                           // m: nearer than this it is the same fire
  SEEN: 160, N: 8,                   // m, and how many are drawn at most
  LIT: 0.45, SHARE: 0.75,            // how much light the windows must have for the camps' own to burn, and the share of rings that do
  WARM: 6.5, SIT: 6,                 // m, s: sitting round it with a friend
  SEAT: 3.3, ASIDE: 0.42,            // m from its middle to a rider who joins, and radians they look past it, to have it beside them in the picture
  PUBLIC_M: 400, MAX: 8000,          // m: among strangers only the ones close by, a crew's anywhere on the mountain
  ASK: 20,                           // s a friend's invitation stands
  LIGHT: 14, HEAR: 26,               // m: how far its light and its crackle reach
};
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// How it burns, 0..1, t s after it was lit
export const flame = (t, burn = FIRE.BURN) => (t < 0 || t >= burn ? 0 : Math.min(1, 0.15 + 0.85 * t / FIRE.GROW, (burn - t) / FIRE.DIE));
// Its light r metres off: [on the ground, on what stands there], 1: as much as under a street lamp
export function fireLight(r2) { const R = FIRE.LIGHT, e = clamp((R * R - r2) / (R * R * 0.6), 0, 1), end = e * e * (3 - 2 * e), v = end * (1 + r2 / 6) ** -1.15; return [0.5 * v, 0.55 * v]; }
// what is heard of those round (x, z), whose right is (rx, rz): { loud 0..1, pan } or null
export function crackleAt(fires, x, z, rx, rz) {
  let e = 0, side = 0; for (const f of fires) { const dx = f.x - x, dz = f.z - z, d = Math.hypot(dx, dz); if (d >= FIRE.HEAR) continue; const v = f.k * (1 - d / FIRE.HEAR) ** 2 / (1 + (d / 5) ** 2); e += v; side += v * (dx * rx + dz * rz) / (d + 3); }
  return e > 1e-3 ? { loud: Math.min(1, e), pan: clamp(side / e, -1, 1) } : null;
}
// Where the fire of a rider at { x, z, yaw } goes: ahead of you if there is room. room(x, z, steep): may one be there? -> { x, z } or null
export function firePlace(me, room) {
  for (const steep of FIRE.STEEP) for (const turns of FIRE.TURNS) for (const d of FIRE.AHEAD) for (const t of turns) { const a = me.yaw + t, x = me.x - Math.sin(a) * d, z = me.z - Math.cos(a) * d; if (room(x, z, steep)) return { x, z }; }
  return null;
}
// Where a rider who joins stops: round the fire, turned to it, where nobody is. riders: [{ x, z }] -> { x, z, yaw }
export function seatAt(f, riders, free = () => true) {
  let best = null, most = -1;
  for (let i = 0; i < 10; i++) { const a = i * 0.628, x = f.x + Math.sin(a) * FIRE.SEAT, z = f.z + Math.cos(a) * FIRE.SEAT; let room = 4 + (free(x, z) ? 100 : 0); for (const r of riders) room = Math.min(room, free(x, z) ? 100 + far(r, { x, z }) : far(r, { x, z })); if (room > most + 0.01) { most = room; best = { x, z, yaw: Math.atan2(x - f.x, z - f.z) + FIRE.ASIDE }; } }
  return best;
}
// over the wire: { lat, lon, s: the seconds it still burns }
export const packFire = ({ lat, lon, s }) => ({ lat: +lat.toFixed(6), lon: +lon.toFixed(6), s: Math.round(clamp(s, 0, FIRE.BURN)) });
export function cleanFire(m) {
  const lat = m && m.lat, lon = m && m.lon, s = m && m.s;
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180 && Number.isFinite(s) && s > 0 ? { lat, lon, s: Math.min(FIRE.BURN, s) } : null;
}
export const fireWords = (name) => `${name} lit a campfire`;

// All that burn on this mountain. now: seconds, by the clock on the wall
export class Campfires {
  constructor() { this.look = null; this.asks = null; this.reset(); }
  reset() { this.all = []; this.up = []; this.asked = null; this.sat = 0; this.warmed = new Set(); this.rings = 0; if (this.look) this.look.clear(); }
  // one is lit, or heard of: s seconds left. One that burns there already burns on. -> it, and whether it is news
  light(id, x, z, now, { s = FIRE.BURN, own = false, ring = false } = {}) {
    const f = this.at(x, z, now), till = now + s; if (f) { if (till > f.till) f.till = till; return { f, news: false }; }
    const n = { id, x, z, from: till - FIRE.BURN, at: now, till, own, ring, key: ++this.rings }; this.all = this.all.filter((q) => far(q, n) >= FIRE.SAME); this.all.push(n);
    if (this.all.length > 12) this.all.sort((a, b) => b.till - a.till).length = 12; return { f: n, news: true };
  }
  at(x, z, now, r = FIRE.SAME) { return this.all.find((f) => f.till > now && far(f, { x, z }) < r) || null; }
  // yours that still burn, for one who comes later
  mine(now) { return this.all.filter((f) => f.own && f.till - now > 15).map((f) => ({ x: f.x, z: f.z, s: f.till - now })); }
  // What burns round (x, z): the nearest few, { x, z, k: how well, id, lit: by a rider }. rings: the camps' [{ x, z, id }]; dark: the windows' light; snow: nobody camps
  round(x, z, now, rings = [], dark = 0, snow = false) {
    const out = [], own = dark > FIRE.LIT && !snow ? Math.min(1, (dark - FIRE.LIT) * 6) : 0;
    for (const f of this.all) { const d = far(f, { x, z }), k = Math.min(flame(now - f.at), flame(FIRE.BURN - (f.till - now))); if (d < FIRE.SEEN) out.push({ x: f.x, z: f.z, k, id: f.key, d, lit: true }); }
    if (own) for (const r of rings) if (lot(r.id, 71) < FIRE.SHARE && !this.at(r.x, r.z, now)) { const d = far(r, { x, z }); if (d < FIRE.SEEN) out.push({ x: r.x, z: r.z, k: own, id: r.id, d, lit: false }); }
    return this.up = out.sort((a, b) => a.d - b.d).slice(0, FIRE.N);
  }
  // the ring you could light now
  ring(x, z, rings) { let best = null, bd = FIRE.RING; for (const r of rings) { const d = far(r, { x, z }); if (d < bd && !this.up.some((f) => f.k > 0.02 && far(f, r) < FIRE.SAME)) { bd = d; best = r; } } return best; }
  ask(name, f, now) { this.asked = { name, x: f.x, z: f.z, till: now + FIRE.ASK }; }
  invited(now) { if (this.asked && now > this.asked.till) this.asked = null; return this.asked; }
  // you and the riders round you, dt s on: the names of who has sat at a fire with you long enough, once each
  sit(dt, me, riders) {
    const f = me.speed < FIRE.SLOW && this.up.find((q) => q.k > 0.3 && far(q, me) < FIRE.WARM), with_ = f ? riders.filter((r) => r.speed < FIRE.SLOW && far(r, f) < FIRE.WARM) : [];
    this.sat = with_.length ? this.sat + dt : 0; if (this.sat < FIRE.SIT) return []; const news = with_.filter((r) => !this.warmed.has(r.id)); for (const r of news) this.warmed.add(r.id); return news.map((r) => r.name);
  }
}
