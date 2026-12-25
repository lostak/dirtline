// How a tree has grown up where it stands. In the woods the shaded lower branches die off and leave a bare trunk; out in the open,
// and at the edge of the woods, a spruce keeps its branches down to the ground. And no wood is all of one age: young trees stand
// between the old ones, most of them where there is light. The same few shapes do for all of it: a tree that keeps its low
// branches is let down into the ground up to its crown (as a juniper is, src/foliage.js), a young one is small besides. So it
// costs nothing to draw. By a trail the low branches are cut, as everywhere. Pure: used by src/forest.js and src/world.js.

export const STATURE = {
  REACH: [6, 13], OPEN: [0.2, 0.62],            // m round a tree to look for others; the share of canopy there at which it stands in the open .. in the woods
  // how far down, at scale 1: young, and grown up in the open. Spruce, pine (it sheds its low branches anywhere), broadleaf
  LOW: [[1.75, 1.75], [3.9, 1.3], [2.9, 0.7]],
  CROWN: 2.1, CUT: [-0.1, 0.5], LEAST: 0.5,      // m, half as wide as a crown at scale 1; from how far between crown and trail its low branches are left .. all of them; how much smaller one is that has little room
  YOUNG: [0.1, 0.34], SIZE: [0.15, 0.52],       // the share of young trees, in the woods .. in the open; how big they are beside the others
  UNEVEN: 1.5,
  MORE: 0.07,                                   // at the edge of the woods: this share of the empty places has a young one as well
};
const T = STATURE, clamp01 = (v) => Math.min(1, Math.max(0, v)), smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const ROUND = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const a = i * Math.PI / 4 + 0.3, r = T.REACH[i & 1]; return [Math.cos(a) * r, Math.sin(a) * r]; });

// 0: in the woods .. 1: in the open. canopyAt(x, z): 0..1, or undefined where the photo isn't in yet (counts as woods)
export function openness(canopyAt, x, z) {
  let c = 0; for (const [dx, dz] of ROUND) { const v = canopyAt(x + dx, z + dz); c += v === undefined ? 1 : v; }
  return 1 - smooth(T.OPEN[0], T.OPEN[1], c / ROUND.length);
}
// is it a young one? h: 0..1, the tree's own number
export const isYoung = (open, h) => h < T.YOUNG[0] + (T.YOUNG[1] - T.YOUNG[0]) * open;
// does a young one stand in an empty place?
export const seedling = (open, h) => h < T.MORE * 4 * open * (1 - open);
// m, at scale 1, a tree in the woods stands lower than the next, h: 0..1: crowns that all begin at one height look like a shelf. (Not spruces: theirs reach the ground)
export const uneven = (sort, h, s, room = Infinity) => (sort ? T.UNEVEN * h * s * smooth(T.CUT[0], T.CUT[1], room - T.CROWN * s) : 0);
// how big a young tree is beside a grown one, h: 0..1; small ones are the most common
export const youngSize = (h) => T.SIZE[0] + (T.SIZE[1] - T.SIZE[0]) * Math.pow(h, 1.4);
// a spruce in the open with a trail beside it: no wider than there is room for, down to LEAST of its size s
export const fitted = (open, s, room) => s + (Math.max(T.LEAST * s, Math.min(s, (room - T.CUT[1]) / T.CROWN)) - s) * open;
// m to let a tree down. sort: 0 spruce, 1 pine, 2 broadleaf; s: its scale; room: m from its trunk to the trail's edge
export function letDown(sort, young, open, s, room = Infinity) {
  return T.LOW[sort][young ? 0 : 1] * s * (young ? 1 : open) * smooth(T.CUT[0], T.CUT[1], room - T.CROWN * s);
}
