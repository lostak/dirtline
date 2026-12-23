// Where is my friend? When a rider you ride with is out of view, an arrow with their name and distance stands round your
// bike on the side they are on: ahead is up, behind is down. This file picks who gets one and where it goes; together.js
// draws them. Pure: no DOM, no three.js.
export const FIND = {
  CREW: 3,                      // arrows at once in a private crew, nearest first, as far out as riders are drawn
  PUBLIC: 2, PUBLIC_M: 200,     // among strangers: fewer, and only close by
  OUT: 1.02, IN: 0.94,          // out of view past this share of half the screen, back in view within that (no flicker at the edge)
  GAP: [150, 32],               // px between two arrows, or the second moves up
  SAY: 2600,                    // ms a rider's words stay on their arrow or name tag
  NEAR: 25,                     // m: a name tag closer than this needs no distance
};
// the way to something at (x, y, z) in the camera's own space (x right, z toward you): 0 ahead, a quarter turn right, half a turn behind
export const bearing = (x, z) => Math.atan2(x, -z);
// out of view? ndcX: across the screen, -1..1; depth: m in front of the camera; was: it had an arrow a frame ago
export const outOfView = (ndcX, depth, was) => depth <= 0 || Math.abs(ndcX) > (was ? FIND.IN : FIND.OUT);
// the riders that get an arrow. rs: nearest first, each { id, d, out }; crew: a private one; far: m riders are drawn to
export function lost(rs, crew, far) {
  const reach = crew ? far : Math.min(far, FIND.PUBLIC_M);
  return rs.filter((r) => r.out && r.d <= reach).slice(0, crew ? FIND.CREW : FIND.PUBLIC);
}
// where the line from the middle of the zone at angle a meets its edge. zone { l, t, r, b } px, clear of the controls
export function edgeSpot(a, { l, t, r, b }) {
  const cx = (l + r) / 2, cy = t + (b - t) * 0.35, x = Math.sin(a), y = -Math.cos(a);
  const k = Math.min(Math.abs(x) < 1e-9 ? Infinity : ((x > 0 ? r - cx : cx - l) / Math.abs(x)), Math.abs(y) < 1e-9 ? Infinity : ((y > 0 ? b - cy : cy - t) / Math.abs(y)));
  return { x: cx + x * k, y: cy + y * k };
}
// all arrows' places, none on top of another: one that would cover a nearer rider's moves up
export function layOut(angles, zone) {
  const out = [];
  for (const a of angles) {
    const p = edgeSpot(a, zone);
    for (let i = 0; i < out.length; i++) { const q = out[i]; if (Math.abs(q.x - p.x) < FIND.GAP[0] && Math.abs(q.y - p.y) < FIND.GAP[1]) { p.y = q.y - FIND.GAP[1]; i = -1; } }
    out.push(p);
  }
  return out;
}
