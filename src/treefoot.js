// The foot of a tree. Trees are let down into the ground by a different depth each (src/stature.js), so that their crowns don't all begin at
// one height, and the wide foot their trunks were given lay buried: they went into the forest floor like fence posts. The foot is a shape of
// its own here and stands on the real ground: the trunk widens into five roots that run out down the slope and dip under the soil, the uphill
// ones short and the downhill ones long. One draw call for the conifers' and one for the broadleaves', in the trees' own material, only for the trees near you.
import { PULL, pullAt } from './rocks.js';
import * as THREE from '../vendor/three.module.min.js';
import { SNAG } from './snag.js';
import { Leaves, SPRUCE, PINE, KINDS, shared, barkOf, wrapOf } from './foliage.js';

export const FOOT = {
  NEAR: { low: 20, medium: 28, high: 36 },   // m
  LEAST: 0.45,                                // a tree smaller than this (scale) is a sapling: it has none to speak of
  ROOTS: [1, 0.72, 1.2, 0.6, 0.95], AT: [0, 1.36, 2.4, 3.75, 4.95],   // how far each runs out, and which way (radians)
  // from the trunk down: [m up, how thick between the roots, and how much further out a root is (trunk radii)]. The top ring lies inside the
  // trunk, the last one just on the ground: that is drawn a little further off than it is (SINK in src/world.js), so what goes under it still shows
  ROWS: [[0.8, 0.88, 0], [0.42, 1.04, 0.12], [0.17, 1.16, 0.55], [0.07, 1.26, 1.5], [0.005, 1.34, 3.1]],
  WIDE: 0.2,                                  // radians to a root's flank, at the trunk
  CLIMB: [0.55, 0.85, 1.2],                   // how high up the trunk it reaches between two roots, at a root's flank and along its crest (of ROWS)
  SPAN: 0.6, REACH: 2.6, OVER: 0.7,           // m each way over which the slope it stands on is taken, or so many times the trunk's radius: an old maple's roots go further than
                                              // that; and where the ground bends down all round, how much of the bend it is let down by, or you would look in under its roots
  STEEP: 1.1,                                 // and the steepest it follows
  SOIL: 0.72,                                 // how much darker its ends are
};
const TAU = Math.PI * 2, R0 = 0.17;   // (m: the trunk the shape is made for)

// the ways round the shape has corners at: the crest of every root, both its flanks, and the middle of the gap to the next
export function rays() {
  const out = [], n = FOOT.AT.length;
  FOOT.AT.forEach((a, i) => {
    const next = FOOT.AT[(i + 1) % n] + (i === n - 1 ? TAU : 0);
    out.push([a - FOOT.WIDE, i, 0.42], [a, i, 1], [a + FOOT.WIDE, i, 0.42], [(a + next) / 2, i, 0]);
  });
  return out.sort((p, q) => p[0] - q[0]);
}
// the corners, row by row: [x, y, z]
export function footPoints() {
  const W = rays();
  return FOOT.ROWS.map(([y, thick, out]) => W.map(([a, i, k]) => {
    // (a root keeps its width as it runs out, so its flanks close in on its crest)
    const far = thick + out * FOOT.ROOTS[i], near = thick, b = k > 0 && k < 1 ? FOOT.AT[i] + (a - FOOT.AT[i]) * Math.min(1, 1.6 / far) : a, r = R0 * (k > 0 ? near + (far - near) * (k < 1 ? 0.7 : 1) : near);
    const up = y * FOOT.CLIMB[k === 1 ? 2 : k ? 1 : 0]; return [Math.cos(b) * r, k === 1 || !out ? up : Math.max(0, up - 0.02 * out), Math.sin(b) * r];
  }));
}
// sort: 'spruce', 'pine', or the broadleaf that grows here (src/kin.js)
export function footGeometry(sort) {
  const { id, foot, up } = barkOf(sort), L = new Leaves(id), P = footPoints(), n = P[0].length, last = P.length - 1;
  const nor = P.map((row, j) => row.map((p, k) => {
    const a = P[j][(k + 1) % n], b = P[j][(k + n - 1) % n], c = P[Math.max(0, j - 1)][k], d = P[Math.min(last, j + 1)][k];
    const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [c[0] - d[0], c[1] - d[1], c[2] - d[2]], q = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const r = Math.hypot(p[0], p[2]), s = q[0] * p[0] + q[1] * r + q[2] * p[2] < 0 ? -1 : 1; return [q[0] * s, Math.max(q[1] * s, 0), q[2] * s];   // (out and up)
  }));
  const at = (j, k) => {
    const q = k % n, t = j / last, s = 1 - (1 - FOOT.SOIL) * t; let len = 0; for (let i = 1; i <= j; i++) len += Math.hypot(...P[i][q].map((w, m) => w - P[i - 1][q][m]));
    return [P[j][q], nor[j][q], [0, 1, 2].map((m) => (up[m] + (foot[m] - up[m]) * t) * s), [(k / n) * wrapOf(R0), 1.6 - len, id]];   // (the bark runs on down the root)
  };
  for (let j = 0; j < last; j++) for (let k = 0; k < n; k++) for (const [a, b] of [[j, k], [j, k + 1], [j + 1, k], [j, k + 1], [j + 1, k + 1], [j + 1, k]]) L.v(...at(a, b));
  return shared(L.geometry());
}
// What the trees near you know of the ground they stand on travels in the last row of their matrix, which is always 0 0 0 1: that it is a foot
// (x: it isn't bent like a tree), and at what height of its own shape a tree comes out of the ground (y; 0: not known). From here on
// `instanceMatrix` is the plain matrix again
export const STANDS_GLSL = `
#ifdef USE_INSTANCING
mat4 plainMatrix; vec2 stands;
void readMatrix() { plainMatrix = instanceMatrix; stands = vec2(plainMatrix[0].w, plainMatrix[1].w); plainMatrix[0].w = 0.0; plainMatrix[1].w = 0.0; }
#define instanceMatrix plainMatrix
#endif
`;
// The shade of a bush is drawn a little nearer the eye than the ground (PULL in src/rocks.js), or the ground would hide it. So it lay over the foot of a tree
// that stands in it, a black skirt with a straight edge. The foot and the trunk over it come as much nearer, and BEFORE m more, up to MOST; after #include <project_vertex>
export const FRONT = { BEFORE: 0.02, MOST: 0.34 };
export const frontAt = (d) => Math.min(FRONT.MOST, FRONT.BEFORE + pullAt(d));
export const FRONT_GLSL = `
#ifdef USE_INSTANCING
  if (stands.x > 0.5 || stands.y > 0.0 && aFol.z < -0.5) { float fd = length(mvPosition.xyz), fp = min(${FRONT.MOST.toFixed(2)}, ${(FRONT.BEFORE + PULL[0]).toFixed(3)} + ${PULL[1].toFixed(4)} * fd * fd); gl_Position.z += projectionMatrix[3][2] * fp / max(fd - fp, 0.1); }
#endif`;
// at the start of main()
export const STANDS_READ = '\n#ifdef USE_INSTANCING\nreadMatrix();\n#endif\n';
const made = {};
export const footOf = (sort) => (made[sort] ||= footGeometry(sort));

// how thick a trunk is (m, at scale 1) so many m up its own shape. sort: 'spruce', 'pine', 'snag' (a dead one: src/snag.js) or a broadleaf
export function girth(sort, y) {
  const [r0, h, r1] = sort === 'snag' ? [SNAG.TRUNK * 1.08, 3.2, SNAG.TRUNK * 0.86] : sort === 'spruce' ? [SPRUCE.TRUNK, 4, 0.13] : sort === 'pine' ? [PINE.TRUNK, 8.2, 0.13] : [KINDS[sort].FORK.R[0], KINDS[sort].FORK.Y, KINDS[sort].FORK.R[1]];
  return r0 + (r1 - r0) * Math.min(1, Math.max(0, y / h));
}
// what turns the colour of a living tree's foot into a dead one's: its bark is as grey as the trunk over it
export function deadFoot(sort) { const { foot, up } = barkOf(sort), c = new THREE.Color(SNAG.BARK), d = [c.r, c.g, c.b]; return d.map((v, k) => v / ((foot[k] + up[k]) / 2)); }
// how the ground lies for a foot whose trunk is r thick: [height, how much it rises with each m of x, and of z]. ground(x, z): m
export function footing(ground, x, z, r) {
  const d = Math.max(FOOT.SPAN, r * FOOT.REACH), y = ground(x, z), a = ground(x + d, z), b = ground(x - d, z), c = ground(x, z + d), e = ground(x, z - d);
  return [y - Math.min(r, FOOT.OVER * Math.max(0, y - (a + b + c + e) / 4)), (a - b) / (2 * d), (c - e) / (2 * d)];
}
// where the foot of a tree goes: 16 numbers (a matrix, column by column) into `out` at `o`. (x, z): the tree; y: the ground there; sx, sz: how much
// it rises with each m; r: m, the trunk's radius where it comes out of the ground; turn: radians; h: how high beside the shape
export function setFoot(out, o, x, y, z, sx, sz, r, turn, h) {
  const steep = Math.hypot(sx, sz), f = steep > FOOT.STEEP ? FOOT.STEEP / steep : 1; sx *= f; sz *= f;
  const k = r / R0, c = Math.cos(turn) * k, s = Math.sin(turn) * k;
  out[o] = c; out[o + 1] = sx * c - sz * s; out[o + 2] = -s; out[o + 3] = 1;   // (1: a foot)
  out[o + 4] = 0; out[o + 5] = h; out[o + 6] = 0; out[o + 7] = 0;
  out[o + 8] = s; out[o + 9] = sx * s + sz * c; out[o + 10] = c; out[o + 11] = 0;
  out[o + 12] = x; out[o + 13] = y; out[o + 14] = z; out[o + 15] = 1;
}
