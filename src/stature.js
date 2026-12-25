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
  YOUNG: [0.15, 0.34], SIZE: [0.15, 0.52],       // the share of young trees, in the woods .. in the open; how big they are beside the others
  UNEVEN: 1.5,
  TALL: [0.82, 0.24],                           // the tallest fifth of the grown ones stand out over the woods: from which on, and by how much at most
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
// how much a grown one stands out over the others, h: 0..1, how tall it is among them
export const outgrown = (h) => 1 + T.TALL[1] * Math.max(0, (h - T.TALL[0]) / (1 - T.TALL[0]));
// how big a young tree is beside a grown one, h: 0..1; small ones are the most common
export const youngSize = (h) => T.SIZE[0] + (T.SIZE[1] - T.SIZE[0]) * Math.pow(h, 1.4);
// a spruce in the open with a trail beside it: no wider than there is room for, down to LEAST of its size s
export const fitted = (open, s, room) => s + (Math.max(T.LEAST * s, Math.min(s, (room - T.CUT[1]) / T.CROWN)) - s) * open;
// m to let a tree down. sort: 0 spruce, 1 pine, 2 broadleaf; s: its scale; room: m from its trunk to the trail's edge
export function letDown(sort, young, open, s, room = Infinity) {
  return T.LOW[sort][young ? 0 : 1] * s * (young ? 1 : open) * smooth(T.CUT[0], T.CUT[1], room - T.CROWN * s);
}

// No two trees have quite the same outline, though they share a few shapes. Each corner of a tree is moved a little, by numbers of the
// tree's own that come from where it stands: how slim it is, whether it tapers or stands like a column, how far its boughs hang, which
// side of it grew towards the light (that turns as you go up), and which way its top leans. It costs a few sums a corner in the shader.
export const HABIT = {
  H: 12.6,               // m: a conifer's top at scale 1
  WIDE: [0.76, 1.02],        // how wide beside the shape itself
  TAPER: 0.42,           // the top this much narrower and the foot wider, or the other way round (at most)
  HANG: [-0.07, 0.3],    // m down for each m out from the trunk: boughs that reach up .. that hang. LEAF: a broadleaf's, this much of it
  LEAF: 0.35,
  SIDE: 0.17, TURN: 0.55,// longer on one side and shorter on the other; how far round that side goes with each m up
  LEAN: 0.0026,          // m off for each m up, times the m up
  AT: [[0.3719, 0.6137], [0.5483, -0.2911], [0.1931, 0.8117], [0.4457, 0.3571]],
};
const frac = (v) => v - Math.floor(v), mix = (a, b, t) => a + (b - a) * t;
// a tree's own numbers, by where it stands
export function habitOf(x, z) { const q = HABIT.AT.map(([a, b]) => frac(x * a + z * b)); return { wide: mix(...HABIT.WIDE, q[0]), taper: HABIT.TAPER * (q[1] * 2 - 1), hang: mix(...HABIT.HANG, q[2]), way: q[3] * 6.2832 }; }
// how wide a tree is so many m up (scale 1) beside the shape itself
export const wideAt = (o, h) => o.wide * (1 + o.taper * (0.5 - Math.min(1, Math.max(0, h / HABIT.H))));
// the room (m) a tree at (x, z) has beside a trail, for one that spreads further than the shape itself
export const roomFor = (room, x, z) => room / Math.max(1, wideAt(habitOf(x, z), 1) * (1 + HABIT.SIDE));
// a corner [x, y, z] of a shape, for the tree standing at (tx, tz); HABIT_GLSL does the same
export function habit([x, y, z], tx, tz, leaf = false) {
  const o = habitOf(tx, tz), r = Math.hypot(x, z), a = o.way + y * HABIT.TURN, w = wideAt(o, y) * (1 + (HABIT.SIDE * (x * Math.cos(a) + z * Math.sin(a))) / Math.max(r, 0.01)), off = HABIT.LEAN * y * y;
  return [x * w + Math.cos(o.way) * off, y - o.hang * (leaf ? HABIT.LEAF : 1) * r, z * w + Math.sin(o.way) * off];
}
const g = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
// p: the corner, at: the tree's own place, leaf: 1 for a broadleaf's leaves
export const HABIT_GLSL = `
vec3 habit(vec3 p, vec2 at, float leaf) {
  vec4 q = fract(at.x * vec4(${HABIT.AT.map((v) => g(v[0])).join(', ')}) + at.y * vec4(${HABIT.AT.map((v) => g(v[1])).join(', ')}));
  float r = length(p.xz), way = q.w * 6.2832, a = way + p.y * ${g(HABIT.TURN)};
  float w = mix(${g(HABIT.WIDE[0])}, ${g(HABIT.WIDE[1])}, q.x) * (1.0 + ${g(HABIT.TAPER)} * (q.y * 2.0 - 1.0) * (0.5 - clamp(p.y / ${g(HABIT.H)}, 0.0, 1.0)))
    * (1.0 + ${g(HABIT.SIDE)} * dot(p.xz, vec2(cos(a), sin(a))) / max(r, 0.01));
  return vec3(p.xz * w + vec2(cos(way), sin(way)) * ${g(HABIT.LEAN)} * p.y * p.y, p.y - mix(${g(HABIT.HANG[0])}, ${g(HABIT.HANG[1])}, q.z) * mix(1.0, ${g(HABIT.LEAF)}, leaf) * r).xzy;
}`;
