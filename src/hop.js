// Tap a point on the trail map to go there (Bradley, Dec 24 2026): where you land. The nearest place to the tap where a
// bike can stand: not in a lake or a river, a building or a tree, nor on a cliff. On a trail you face down it, off a trail
// downhill, with room to roll. Pure (tests/hop.accuracy.test.js).
export const HOP = { REACH: 600, EASY: 0.6, STEEP: 0.95, CLEAR: 1.1, AHEAD: 5 };   // m from the tap it looks; grades it stands on (easy first); m of room round you, and ahead

// how steep the ground is at (x, z), over a bike's length
export function grade(world, x, z, e = 1.5) {
  return Math.hypot(world.height(x + e, z) - world.height(x - e, z), world.height(x, z + e) - world.height(x, z - e)) / (2 * e);
}
const solid = (world, x, z) => (world.buildings && world.buildings.inside(x, z)) || (world.treeHit && !!world.treeHit(x, world.height(x, z) + 0.8, z));
export function roomAt(world, x, z, steep = HOP.STEEP) {
  if (world.surface(x, z).deep > 0 || !(grade(world, x, z) <= steep) || solid(world, x, z)) return false;
  for (let i = 0; i < 8; i++) if (solid(world, x + Math.cos(i * Math.PI / 4) * HOP.CLEAR, z + Math.sin(i * Math.PI / 4) * HOP.CLEAR)) return false;
  return true;
}
const clearWay = (world, x, z, yaw) => { for (let d = 1; d <= HOP.AHEAD; d++) if (solid(world, x - Math.sin(yaw) * d, z - Math.cos(yaw) * d)) return d - 1; return HOP.AHEAD; };
// The way to face: down the trail you are on, else down the hill (on flat ground as you were), turned aside for a tree in the way.
export function facing(world, x, z, yaw = 0) {
  const s = world.surface(x, z);
  if (s.onTrail && s.dir) {
    const a = world.height(x + s.dir.x * 8, z + s.dir.z * 8), b = world.height(x - s.dir.x * 8, z - s.dir.z * 8), k = a <= b ? 1 : -1;
    return Math.atan2(-s.dir.x * k, -s.dir.z * k);
  }
  const gx = world.height(x + 3, z) - world.height(x - 3, z), gz = world.height(x, z + 3) - world.height(x, z - 3);
  const want = Math.hypot(gx, gz) / 6 > 0.03 ? Math.atan2(gx, gz) : yaw;
  let best = want, most = -1;
  for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4]) { const y = want + k * Math.PI / 8, c = clearWay(world, x, z, y); if (c > most) { most = c; best = y; } }
  return best;
}
// -> { x, z, yaw }, or null when there is nowhere to stand near (the middle of a big lake). limit: m from the middle of the map
export function landing(world, x, z, { yaw = 0, limit = Infinity, reach = HOP.REACH } = {}) {
  let hard = null;
  for (let r = 0; r <= reach; r += Math.max(1, r * 0.1)) {
    if (hard && r > hard.r + 40) break;
    const n = r ? Math.min(48, Math.max(8, Math.ceil(2 * Math.PI * r / 2))) : 1;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * 2 * Math.PI, a = x + Math.cos(t) * r, b = z + Math.sin(t) * r;
      if (Math.hypot(a, b) > limit || !roomAt(world, a, b)) continue;
      if (grade(world, a, b) <= HOP.EASY) return { x: a, z: b, yaw: facing(world, a, b, yaw) };
      hard ||= { x: a, z: b, r };
    }
  }
  return hard && { x: hard.x, z: hard.z, yaw: facing(world, hard.x, hard.z, yaw) };
}
