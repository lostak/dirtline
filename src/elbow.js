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
