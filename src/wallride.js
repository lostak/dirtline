// Wall rides: in some of the bends where a berm would stand there is a wall of planks instead, higher and steeper than dirt holds, with the soil
// thrown up behind it. Its foot is as low as a berm's, so you can roll round the bend under it; carry speed up onto the planks and they hold
// you as long as the bend lasts. To everything else it is a berm with f.wall set: f.low is how far inside the trail's line it begins, f.w how far
// outside its top is. Pure; its timber is put together in src/woodjump.js.
export const WALL = {
  TRAILS: 0.75, SHARE: 0.34,   // of the trails with berms, and of the berms there that would do
  R: [7, 20], LEN: 10.5,       // m: the bend's radius; how long the berm is at least
  H: [2, 2.6],                 // m high
  LOW: 1.05, TOP: 2,           // m from the trail's line to where it begins, and to its top
  FOOT: 0.475,                 // m out from the line where the planks begin (the middle of its rows: src/lod.js featureGrid)
  BOW: 0.5,                    // m the trail may leave the bend's circle along the planks
  ENDS: 0.76,                  // the share of its length that is planked: the rest runs out in soil
  GRIP: 1.08, ROLL: 0.013,     // dry planks
  HOLD: 0.6,                     // m up it from where it turns you all the way round with it
  BACK: 6, OUT: 0.12,          // rad/s of that for each rad you head out over the top, past the first so many
  ROOM: 0.35,                  // m under its top where the trail's help keeps you from riding over it
  TOLD: [0.5, 1.2],             // s on the planks, and m up them, that make it a wall ride
  GONE: 0.25,                  // s off the planks that end one
};
// A berm as a wall, or null: it stays one. draw(name): its own luck, 0 .. 1; k: the how manieth of its trail; at(m): the trail so many metres past the berm's middle
export function wallOf(f, k, draw, at) {
  if (f.R < WALL.R[0] || f.R > WALL.R[1] || f.len < WALL.LEN || draw('walls') >= WALL.TRAILS || draw(`${k}/wall`) >= WALL.SHARE) return null;
  for (let m = -8; m <= 8; m += 2) if (Math.abs(m) < WALL.ENDS * f.len / 2 + 1) { const p = at(m); if (Math.abs(onBend(f, p.x, p.z)[1]) > WALL.BOW) return null; }
  return { wall: 1, h: WALL.H[0] + (WALL.H[1] - WALL.H[0]) * draw(`${k}/wallh`), low: WALL.LOW, w: WALL.TOP };
}
// a spot on a bend: [m along it from its middle, m outside of the trail's line]
export function onBend(f, x, z) {
  const X = x - f.cx, Z = z - f.cz; let a = Math.atan2(Z, X) - f.a0; a = Math.atan2(Math.sin(a), Math.cos(a)); return [a * f.R, Math.hypot(X, Z) - f.R];
}
// is a spot of it planked?
export const planks = (f, a, b) => !!f.wall && b >= WALL.FOOT - 1e-6 && b <= f.w + 1e-6 && Math.abs(a) <= WALL.ENDS * f.len / 2 + 1e-6;
// the wall whose planks are at (x, z): { f, b: m out from the trail's line, top: and its top, up: m up it }, or null
export function wallAt(index, x, z) {
  if (!index) return null;
  for (const f of index.at(x, z)) { if (!f.wall) continue; const [a, b] = onBend(f, x, z); if (planks(f, a, b)) return { f, b, top: f.w, up: index.height(x, z) }; }
  return null;
}
// The bike on one: call it each step with what wallAt says under its tyres; gives the ride when it is over, { type: 'wall', time, up }, or null
export function rideWall(b, wall, dt) {
  if (b.crashed > 0) { b.wall = null; return null; }
  const w = b.wall; if (wall) { const r = w || (b.wall = { time: 0, up: 0, off: 0 }); r.time += dt; r.off = 0; r.up = Math.max(r.up, wall.up); return null; }
  if (!w || (w.off += dt) < WALL.GONE) return null;
  b.wall = null; return w.time >= WALL.TOLD[0] && w.up >= WALL.TOLD[1] ? { type: 'wall', time: w.time, up: w.up, quality: 'clean' } : null;
}
// How fast it turns the bike with it, rad/s (right: +): a wheel that rolls straight on across a steep wall comes round by itself. All of the bend from
// HOLD m up on, and BACK for each rad you head out over its top past OUT, for the steep part of it lies across your way. d: the way the bike points (x, z), u: its speed
export function turned(wall, p, d, u) {
  const x = wall.f.cx - p.x, z = wall.f.cz - p.z, L = Math.hypot(x, z) || 1, to = (x * -d.z + z * d.x) / L, out = Math.max(0, -(x * d.x + z * d.z) / L - WALL.OUT);
  return Math.min(1, wall.up / WALL.HOLD) * Math.sign(to) * (u / (wall.f.R + wall.b) + WALL.BACK * out);
}
// the wall you are riding at, NEAR .. FAR m on: { f, right: which side it stands on } or null
export function wallAhead(index, p, dir, [NEAR, FAR]) {
  if (!index) return null;
  for (const k of [16, 26]) for (const f of index.at(p.x + dir.x * k, p.z + dir.z * k)) {
    if (!f.wall) continue; const x = f.x - p.x, z = f.z - p.z, d = Math.hypot(x, z) - f.len / 2; if (d < NEAR || d > FAR || (x * dir.x + z * dir.z) < 0.75 * Math.hypot(x, z)) continue;
    return { f, right: dir.x * (f.z - f.cz) - dir.z * (f.x - f.cx) > 0 };
  }
  return null;
}
