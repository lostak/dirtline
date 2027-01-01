// Elbow room: everybody starts a trail at the same spot, so a friend who joined stood inside your rider. Two riders at a
// standstill on one spot: the one with the later id rolls aside, so both games agree on who moves without a word.
export const ELBOW = { NEAR: 0.9, STILL: 0.6, SIDE: 1.3, STEP: 0.7, PACE: 3, TRIES: 3 };   // m apart that is too close, m/s that counts as standing, m aside, m of height a spot may differ, how briskly (a share a second), goes at it before leaving you be

// me and others: { id, x, z, speed }, me.yaw: the way the bike faces. height(x, z): the ground. The spot to roll to, or null.
export function aside(me, others, height) {
  const still = others.filter((o) => o.speed < ELBOW.STILL), gap = (x, z) => Math.min(Infinity, ...still.map((o) => Math.hypot(o.x - x, o.z - z)));
  if (!(me.speed < ELBOW.STILL) || !still.some((o) => o.id < me.id && Math.hypot(o.x - me.x, o.z - me.z) < ELBOW.NEAR)) return null;
  const rx = Math.cos(me.yaw), rz = -Math.sin(me.yaw), y = height(me.x, me.z);
  for (const ring of [1, 2, 3]) {
    let best = null;   // of the two sides, the leveller: a bike at rest on a slope would creep off
    for (const k of [ring, -ring]) {
      const x = me.x + rx * ELBOW.SIDE * k, z = me.z + rz * ELBOW.SIDE * k, h = height(x, z);
      if (Math.abs(h - y) >= ELBOW.STEP * ring || gap(x, z) <= ELBOW.NEAR) continue;
      const tilt = Math.hypot(height(x + 0.5, z) - height(x - 0.5, z), height(x, z + 0.5) - height(x, z - 0.5));
      if (!best || tilt < best.tilt - 0.02) best = { x, z, tilt };
    }
    if (best) return { x: best.x, z: best.z };
  }
  return null;
}

// One step of the way there: moves p, and says whether there is more to go. Somewhere else by now (a lift, "Ride to", a
// restart): it is called off, or it would haul you back.
export function rollTo(p, to, dt) {
  const d = Math.hypot(to.x - p.x, to.z - p.z); if (d > ELBOW.SIDE * 3 + 1) return false;
  const k = 1 - Math.exp(-ELBOW.PACE * dt); p.x += (to.x - p.x) * k; p.z += (to.z - p.z) * k;
  return d * (1 - k) > 0.05;
}

// Shoulder to shoulder: two riders at speed on one spot used to ride through each other. They brush and are eased apart, never hard enough to throw
// anybody off the line: each game moves its own rider, half of the way. me, others: { id, x, y, z, yaw, speed, air, out }
export const RUB = { WIDE: 0.78, LONG: 1.55, HEIGHT: 1, SPEED: 1.5, WITH: 0.5, PUSH: 1.5, MOST: 0.8, EASE: 7, FELT: 0.25 };   // m between two riders side by side, and one behind the other, who don't touch; m of height; m/s; the same way (cosine); 1/s; m/s; 1/s; m/s from which it is heard
// m/s to my right that they push me (to the left: below 0)
export function rub(me, others) {
  if (me.out || me.air || !(me.speed > RUB.SPEED)) return 0; const rx = Math.cos(me.yaw), rz = -Math.sin(me.yaw); let v = 0;
  for (const o of others) {
    if (o.out || o.air || !(o.speed > RUB.SPEED) || Math.abs(o.y - me.y) > RUB.HEIGHT || Math.cos(o.yaw - me.yaw) < RUB.WITH) continue;
    const dx = me.x - o.x, dz = me.z - o.z, side = dx * rx + dz * rz, along = Math.abs(dx * rz - dz * rx); if (along >= RUB.LONG || Math.abs(side) >= RUB.WIDE) continue;
    const way = Math.abs(side) > 0.04 ? Math.sign(side) : String(me.id) > String(o.id) ? 1 : -1, near = Math.min(1, (RUB.LONG - along) / 0.5);   // (in one line: both games agree who goes which way)
    v += way * (RUB.WIDE - Math.abs(side)) * RUB.PUSH * near;
  }
  return Math.max(-RUB.MOST, Math.min(RUB.MOST, v));
}
// as it reaches me: it swells and fades
export const rubbed = (was, to, dt) => { const v = was + (to - was) * (1 - Math.exp(-RUB.EASE * dt)); return Math.abs(v) < 1e-3 && !to ? 0 : v; };
