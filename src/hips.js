// Hips: a tabletop built in a bend. The kicker points the way you come, the landing the way the trail goes on, and between them you turn the bike
// in the air. They stand in the bends of gravity trails that are too sharp for a straight jump and too gentle for a berm, where nothing was built
// before. To everything else such a jump is a tabletop that is bent in the middle: f.dx, f.dz is the way in, f.ex, f.ez the way out, and a spot on
// it is so many metres along that bent line and so many beside it. Pure.
export const HIP = {
  SHARE: 0.65,                 // of the bends that would do
  TURN: [0.34, 0.64],          // rad the trail turns in one: 20 to 37 degrees (at speed you would fly past the landing of a sharper one)
  AWAY: [6, 11],               // m before and after the bend between which the trail has to run straight
  BOW: 0.14,                   // rad it may bend there
  CUT: 2.4,                    // m the trail may pass inside of the corner its two straights meet in
  H: [1, 1.5], RAMP: [3.5, 4.3], DECK: [3, 4], HALF: 2.4,   // m: how high, the kicker, between the lips, and half as wide as it is ridden (wider than a straight one: nobody flies a bend to the centimetre)
  ROOM: 17,                    // m to the middle of the next thing built
  CLEAR: 9,                    // m from it to another stretch of the same trail
  LEAD: 0.45, CARVE: 0.3,      // you come off its lip carving, so you fly part of the bend: this much of it, over the first so many seconds (never at once: that would be a snap to the side)
  EASY: 0.3,                   // how much of the rest the bike turns by itself, hands off the bars
  TOLD: 0.75,                  // how much of that you have to have turned it for it to count
  PAST: 7, WIDE: 2.4,          // m past its end and beside it that the landing still takes you round
  COST: 0.5,                   // speed lost in the tyres: this much of what riding on straight would leave
};
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const unit = (x, z) => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
const turnOf = (ax, az, bx, bz) => Math.atan2(ax * bz - az * bx, ax * bx + az * bz);

// The bend at s m along a trail as a hip would take it: { x, z: where its straights meet, dx, dz, ex, ez, turn } or null. at(s): src/trails.js pointAt
export function bendFor(at, s) {
  const [n, w] = HIP.AWAY, a = at(s - w), b = at(s - n), c = at(s + n), d = at(s + w);
  const [dx, dz] = unit(b.x - a.x, b.z - a.z), [ex, ez] = unit(d.x - c.x, d.z - c.z), turn = turnOf(dx, dz, ex, ez), t = Math.abs(turn); if (t < HIP.TURN[0] || t > HIP.TURN[1]) return null;
  // straight enough on both sides
  for (const [p, q, x, z] of [[a, b, dx, dz], [c, d, ex, ez]]) { const k = at(p === a ? s - (n + w) / 2 : s + (n + w) / 2), off = Math.abs((k.x - p.x) * z - (k.z - p.z) * x); if (off > (w - n) / 2 * HIP.BOW || Math.hypot(q.x - p.x, q.z - p.z) < (w - n) * 0.97) return null; }
  const m = at(s), u = ((c.x - b.x) * ez - (c.z - b.z) * ex) / (dx * ez - dz * ex), x = b.x + dx * u, z = b.z + dz * u, v = (c.x - x) * ex + (c.z - z) * ez;
  // (the corner lies between the two, about as far from each, and the trail does not cut it by much)
  return u > n * 0.55 && v > n * 0.55 && u < n * 1.5 && v < n * 1.5 && Math.hypot(m.x - x, m.z - z) <= HIP.CUT ? { x, z, dx, dz, ex, ez, turn } : null;
}
// The hips of one trail. draw(name): its own luck, 0 .. 1; free(x, z): nothing is built within ROOM
export function hipsOn(t, at, draw, free) {
  const out = []; let k = 0;
  for (let s = 24; s < t.len - 24; s += 3) {
    let b = bendFor(at, s); if (!b) continue;
    // the middle of the bend: where the trail comes nearest to that corner
    for (let q = s + 1, near = Infinity; q <= s + 6; q++) { const c = bendFor(at, q); if (!c) break; const m = at(q), d = Math.hypot(m.x - c.x, m.z - c.z); if (d >= near) break; near = d; b = c; s = q; }
    const u = (w) => draw(`${k}/hip${w}`), take = u('') < HIP.SHARE; k++;
    if (take && free(b.x, b.z) && out.every((o) => Math.hypot(o.x - b.x, o.z - b.z) >= HIP.ROOM) && !doubles(t, at, s, b)) {
      const pick = ([lo, hi], w) => lo + (hi - lo) * u(w), h = pick(HIP.H, 'h'), ramp = pick(HIP.RAMP, 'r');
      out.push({ kind: 'table', h, ramp, len: 2 * ramp + pick(HIP.DECK, 'd'), halfW: HIP.HALF, wood: 0, gap: 0, x: b.x, z: b.z, dx: b.dx, dz: b.dz, ex: b.ex, ez: b.ez, trail: t.id });
    }
    s += 12;
  }
  return out;
}
// does the trail come back past it: the next leg of a switchback would run through its landing
function doubles(t, at, s, b) { at = at.walk ? at.walk() : at; for (let q = 4; q < t.len; q += 3) { if (Math.abs(q - s) < HIP.ROOM) continue; const p = at(q); if (Math.hypot(p.x - b.x, p.z - b.z) < HIP.CLEAR) return true; } return false; }

export const isHip = (f) => f.ex !== undefined;
// A spot as [m along it, m beside it]. Its two halves each go by their own straight; they meet on the line that halves the angle, where both say the same
// (but for the sign of the first, and a tabletop is as high on either side of its middle)
export function along(f, x, z) {
  const X = x - f.x, Z = z - f.z; if (f.ex !== undefined && X * (f.dx + f.ex) + Z * (f.dz + f.ez) > 0) return [X * f.ex + Z * f.ez, Z * f.ex - X * f.ez];
  return [X * f.dx + Z * f.dz, Z * f.dx - X * f.dz];
}
// and back. On its deck, toward the corner, the rows across it swing round, so that a mesh laid on them never folds over itself (DECK is long enough
// for that), and its lips lie where they are ridden
export function spotOn(f, a, b) {
  if (f.ex === undefined) return [f.x + f.dx * a - f.dz * b, f.z + f.dz * a + f.dx * b];
  const half = turnOf(f.dx, f.dz, f.ex, f.ez) / 2, A = f.len / 2 - f.ramp, out = a > 0, x = out ? f.ex : f.dx, z = out ? f.ez : f.dz, swing = b * Math.tan(half) * Math.max(0, 1 - Math.abs(a) / A) * (out ? 1 : -1), s = a + swing;
  return [f.x + x * s - z * b, f.z + z * s + x * b];
}

// You leave the ground at p with speed v: off a hip's lip, the way through it: { way: the heading (yaw) its landing runs, f, s: 1 the way it was built, lead: rad it will carve }, or null
export function hipOff(index, p, v) {
  if (!index) return null;
  for (const f of index.at(p.x, p.z)) {
    if (f.ex === undefined) continue; const [a, b] = along(f, p.x, p.z), lip = f.len / 2 - f.ramp; if (Math.abs(Math.abs(a) - lip) > 1.4 || Math.abs(b) > f.halfW + 0.3) continue;
    const s = a < 0 ? 1 : -1, x = s > 0 ? f.dx : -f.ex, z = s > 0 ? f.dz : -f.ez, l = Math.hypot(v.x, v.z); if (!(x * v.x + z * v.z > 0.8 * l)) continue;
    const way = s > 0 ? Math.atan2(-f.ex, -f.ez) : Math.atan2(f.dx, f.dz); return { f, s, way, lead: HIP.LEAD * wrap(way - Math.atan2(-v.x, -v.z)) };
  }
  return null;
}
// The carve off its lip: how far the flight turns in the next dt s, t s after the lip, rad. steer: the stick (1 right); none of it when that is held the other way
export const carve = (hip, t, dt, steer = 0) => (t < HIP.CARVE && !(steer * hip.lead > 0.2 * Math.abs(hip.lead)) ? hip.lead * dt / HIP.CARVE : 0);
// Down at p, flying the heading way0 with the bike turned to yaw: how far its tyres on that landing take you round with them, rad (as far as you
// turned the bike, and no further than the trail does), and the share of the whole turn that is
export function carried(hip, p, way0, yaw) {
  const [a, b] = along(hip.f, p.x, p.z), on = a * hip.s; if (on <= 0 || on > hip.f.len / 2 + HIP.PAST || Math.abs(b) > hip.f.halfW + HIP.WIDE) return { by: 0, share: 0 };
  const turn = wrap(hip.way - way0); if (Math.abs(turn) < 0.05) return { by: 0, share: 0 };
  const share = Math.min(1, Math.max(0, wrap(yaw - way0) / turn)); return { by: turn * share, share };
}
// How far from the heading way0 it turns with nobody steering: EASY of it, or as far as you have turned it yourself (hip.mine), and never too far
export function easy(hip, way0, yaw) { const turn = wrap(hip.way - way0); return turn && turn * (hip.mine ? Math.min(1, Math.max(HIP.EASY, wrap(yaw - way0) / turn)) : HIP.EASY); }
// the speed left after being taken round by so much
export const leftOf = (by) => 1 - HIP.COST * (1 - Math.cos(by));
// the hip you are riding at, its first lip NEAR .. FAR m on, and which way it goes: { f, right } or null
export function hipAhead(index, p, dir, [NEAR, FAR]) {
  for (const k of [16, 26]) for (const f of index.at(p.x + dir.x * k, p.z + dir.z * k)) {
    if (f.ex === undefined) continue;
    for (const s of [1, -1]) {
      const x = s > 0 ? f.dx : -f.ex, z = s > 0 ? f.dz : -f.ez; if (x * dir.x + z * dir.z < 0.9) continue; const X = f.x - p.x, Z = f.z - p.z, d = X * x + Z * z - (f.len / 2 - f.ramp); if (d < NEAR || d > FAR || Math.abs(X * z - Z * x) > 2.5) continue;
      return { f, right: turnOf(f.dx, f.dz, f.ex, f.ez) * s > 0 };
    }
  }
  return null;
}
