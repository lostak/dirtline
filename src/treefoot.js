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
  BEND: [0.4, -0.5, 0.35, 0.55, -0.4],        // and how far it has turned aside by its end (radians): no root runs out straight
  // from the trunk down: [m up, how thick between the roots, how much further out a root is, and half its width (trunk radii)]. The top ring lies inside
  // the trunk, whose sides are flat, the last one just on the ground: that is drawn a little further off than it is (SINK in src/world.js), so what goes under it still shows
  ROWS: [[0.72, 0.8, 0, 0.22], [0.4, 1.02, 0.08, 0.34], [0.17, 1.14, 0.5, 0.38], [0.075, 1.24, 1.25, 0.32], [0.005, 1.34, 2.3, 0.27]],
  BLUNT: 0.24,                                // how far a root's flanks end before its crest (trunk radii): a round end, no spike
  CLIMB: [0.75, 0.9, 1.1],                    // how high up the trunk it reaches between two roots, at a root's flank and along its crest (of ROWS)
  LOST: [0.1, 0.24, 0.28],                   // soil, needles or snow lie over a root's end, more and more: m (of the shape's own) over the ground it starts from, and from how far out, over how far
  SPAN: 0.6, REACH: 2.6, OVER: 0.7,           // m each way over which the slope it stands on is taken, or so many times the trunk's radius: an old maple's roots go further than
                                              // that; and where the ground bends down all round, how much of the bend it is let down by, or you would look in under its roots
  INSIDE: 0.12,                               // m over the ground, on its lowest side, that the trunk itself ends: inside the foot, for what goes under the ground would show
  STEEP: 1.1,                                 // and the steepest it follows
  SOIL: 0.72,                                 // how much darker its ends are
};
const TAU = Math.PI * 2, R0 = 0.17, HIGH = 1;   // (m: the trunk the shape is made for, and how far up its bark is where the shape leaves it)

// the corners round the shape: [which root, where on it: -1, 1 its flanks, 0 its crest, null the middle of the gap to the next]
export const rays = () => FOOT.AT.flatMap((_, i) => [[i, -1], [i, 0], [i, 1], [i, null]]);
// the corners, row by row: [x, y, z]
export function footPoints() {
  const W = rays(), n = FOOT.AT.length, most = FOOT.ROWS.at(-1)[2];
  return FOOT.ROWS.map(([y, thick, out, half]) => W.map(([i, side]) => {
    if (side === null) { const a = (FOOT.AT[i] + FOOT.AT[(i + 1) % n] + (i === n - 1 ? TAU : 0)) / 2; return [Math.cos(a) * thick * R0, Math.max(0, y * FOOT.CLIMB[0] - 0.02 * out), Math.sin(a) * thick * R0]; }
    // (a root keeps its width as it runs out, and its end is round)
    const far = thick + out * FOOT.ROOTS[i], a = FOOT.AT[i] + FOOT.BEND[i] * (out / most) ** 2, r = side ? Math.sqrt(far * far - half * half) - FOOT.BLUNT * out / most : far, w = side * half;
    return [(Math.cos(a) * r - Math.sin(a) * w) * R0, side ? Math.max(0, y * FOOT.CLIMB[1] - 0.02 * out) : y * FOOT.CLIMB[2], (Math.sin(a) * r + Math.cos(a) * w) * R0];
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
    const q = k % n, t = j / last, s = 1 - (1 - FOOT.SOIL) * t, p = P[j][q], len = FOOT.ROWS[0][0] - p[1] + Math.max(0, Math.hypot(p[0], p[2]) - 1.1 * R0);
    return [P[j][q], nor[j][q], [0, 1, 2].map((m) => (up[m] + (foot[m] - up[m]) * t) * s), [(k / n) * wrapOf(R0), HIGH - len, id]];   // (the bark runs on down the root, as high up as the trunk's is there)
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
// that stands in it, a black skirt with a straight edge. The foot and the trunk over it come as much nearer, and BEFORE m more, up to MOST; after #include <project_vertex>. (Not in winter: what is under the snow is not to be seen)
export const FRONT = { BEFORE: 0.02, MOST: 0.34 };
export const frontAt = (d) => Math.min(FRONT.MOST, FRONT.BEFORE + pullAt(d));
export const FRONT_GLSL = `
#ifdef USE_INSTANCING
  if (stands.x > 0.5 || stands.y > 0.0 && aFol.z < -0.5) { float fd = length(mvPosition.xyz), fp = (1.0 - wetP.w) * min(${FRONT.MOST.toFixed(2)}, ${(FRONT.BEFORE + PULL[0]).toFixed(3)} + ${PULL[1].toFixed(4)} * fd * fd); gl_Position.z += projectionMatrix[3][2] * fp / max(fd - fp, 0.1); }
#endif`;
// the soil, the needles or the snow a root runs out under: vFall.z (src/foliage.js) is how far it has gone, 0 .. 1
// In winter the snow lies over them: the foot of the trunk stands out, and from FROM to TO (of the shape's own) out the roots are a low swelling of the snow,
// white, lit as the snow is, sunk by DEEP and gone between the two ENDS (of the shape's own) out
export const BURIED = { FROM: 0.16, TO: 0.25, DEEP: 0.14, ENDS: [0.22, 0.36] };
export const buriedAt = (out, snow = 1) => { const t = Math.min(1, Math.max(0, (out - BURIED.FROM) / (BURIED.TO - BURIED.FROM))); return snow * t * t * (3 - 2 * t); };
export const BURIED_GLSL = `float buried = stands.x > 0.5 && wetP.w > 0.0 ? wetP.w * smoothstep(${BURIED.FROM.toFixed(2)}, ${BURIED.TO.toFixed(2)}, length(position.xz)) : 0.0; transformed.y -= ${BURIED.DEEP.toFixed(2)} * buried;`;
// (Goes in after src/foliage.js has set vFall and vSnow: put before that, as it was until 2 January 2027, it did nothing)
export const FOOT_GLSL = `
        #ifdef USE_INSTANCING
        if (stands.x > 0.5) vFall.z = wetP.w > 0.0 ? wetP.w * smoothstep(${BURIED.ENDS.map((v) => v.toFixed(2)).join(', ')}, length(position.xz)) : clamp(1.0 - position.y / ${FOOT.LOST[0].toFixed(2)}, 0.0, 1.0) * clamp((length(position.xz) - ${FOOT.LOST[1].toFixed(2)}) / ${FOOT.LOST[2].toFixed(2)}, 0.0, 1.0);
        #endif
        `;
export const LAID_GLSL = `
      #ifdef USE_INSTANCING
        if (buried > 0.0) { vSnow = max(vSnow, 1.8 * buried); vNormal = normalize(mix(vNormal, mat3(viewMatrix) * vec3(0.0, 1.0, 0.0), buried)); }
      #endif
      `;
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
