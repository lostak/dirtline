// After a run down a trail: which one next? One you have not ridden yet, about as hard as this one went for you, and not on the far side of
// the mountain; with all of them ridden, the one with the most medal left to win; with nothing left on a made-up map, the next map.
// (A new player had the choice of riding the same trail again or closing the card, and the three others on the map to find out about.)
// Pure (tested); the button is in src/main.js.
export const ONWARD = {
  LEAST: 250,              // m: shorter ones are links between trails
  HARDER: 1.1, EASIER: 0.7,// what a grade harder than what suits you costs, and a grade easier
  FAR: 1500, LONG: 0.35,   // m from the foot or the top of this trail that cost as much as a grade; what twice or half its length costs
  PLAIN: 0.8, UNSURE: 0.3, // one without jumps or berms after one that has them; one whose grade is a guess
};
const at = (r, end) => r.pts[end ? r.pts.length - 1 : 0], far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
// how hard the next one may be: a grade up after a silver or better without a crash, a grade down after crashes and no medal
export const suits = (diff, medal, falls) => Math.max(0, Math.min(4, (diff < 0 ? 1 : diff) + (medal >= 2 && !falls ? 1 : medal === 0 && falls > 1 ? -1 : 0)));
// r: the trail just ridden; all: the trails there are; ridden(t), medalOf(t) 0 .. 3, same(a, b): are two pieces one trail. -> { route, why: 'new' | 'medal' } or null
export function nextTrail(r, all, { medal = 0, falls = 0, ridden, medalOf, same = (a, b) => a.name === b.name }) {
  const O = ONWARD, want = suits(r.diff, medal, falls), list = all.filter((t) => t.kind === 'mtb' && t.name && t.len >= O.LEAST && !same(t, r)); let best = null, cost = Infinity;
  const near = (t) => Math.min(far(at(t), at(r)), far(at(t), at(r, true)));
  for (const t of list) { if (ridden(t)) continue; const d = (t.diff < 0 ? 1 : t.diff) - want, c = (d > 0 ? d * O.HARDER : -d * O.EASIER) + (t.diff < 0 || t.diffEst ? O.UNSURE : 0) + near(t) / O.FAR + Math.abs(Math.log2(t.len / r.len)) * O.LONG + (r.gravity && !t.gravity ? O.PLAIN : 0); if (c < cost) { cost = c; best = t; } }
  if (best) return { route: best, why: 'new' };
  for (const t of list) { const m = medalOf(t); if (m >= 3) continue; const c = m + near(t) / O.FAR / 4; if (c < cost) { cost = c; best = t; } }
  return best && { route: best, why: 'medal' };
}
// the map after this one: the first you have not finished, going round from here; null when there is none. done(map): all of it is ridden
export function nextMap(maps, id, done) { const i = maps.findIndex((m) => m.id === id); if (i < 0) return null; for (let k = 1; k < maps.length; k++) { const m = maps[(i + k) % maps.length]; if (!done(m)) return m; } return null; }
