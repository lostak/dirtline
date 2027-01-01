// Drops: where a trail goes down a slope, the run-up is carried out level until its end stands over the hill, and there the ground falls
// away: a ledge of rock, or a deck of planks with rock under its end. Fast, you fly off it and come down on the slope below; slowly, you
// roll down its face. Nobody is made to jump. Which rollers of a trail may become one is known from its map (may); whether it does, which
// way it faces and how high it is, the land says once it is in (settle): the same land for everybody, so the same drop.
// Pure (tests/ledgedrop.accuracy.test.js); the shape is part of src/trails.js featureProfile.
import { hashStr, rng } from './geo.js';

// TRAILS: the share of trails that have any, SHARE: of the rollers on those. SLOPE: m down for each m along, at least .. at most, LANDS: the
// same of the slope you come down on. LEVEL: how much of the slope its run-up keeps. HIGH: m, RUN: m of run-up, FACE: m down for each m
// along on its face, over the slope's own. TOE, FOOT: the share of the run-up and of the face over which each bends out of the ground.
// ROOM: m to either side of its roller that it may take up; BEND: m the trail may leave a straight line there, and how much more with each metre from it; ROUGH: m the ground may
// leave an even slope under its run-up; CLEAR: m to another trail
export const DROP = { TRAILS: 0.85, SHARE: 0.8, SLOPE: [0.1, 0.42], LANDS: [0.08, 0.5], LEVEL: 0.05, HIGH: [0.7, 1.7], RUN: [4, 11], FACE: 1.05, TOE: 0.3, FOOT: 0.3, ROOM: 15, BEND: [0.35, 0.14], ROUGH: 0.6, CLEAR: 3, HALF: 1.5, WOOD: 0.45 };

const draw = (s) => rng(hashStr(s))();
// is the k-th roller of a trail one that may be a drop? 0: no, else how high it would like to be (0..1, never 0). at(m): the trail's line so
// many metres past the roller's middle, as { x, z }
export function may(trail, k, at) {
  if (draw(`${trail}/drops`) >= DROP.TRAILS || draw(`${trail}/drop${k}`) >= DROP.SHARE) return 0;
  const p = at(0), R = DROP.ROOM, a = at(-4), b = at(4), L = Math.hypot(b.x - a.x, b.z - a.z); if (!(L > 7.5)) return 0;
  const dx = (b.x - a.x) / L, dz = (b.z - a.z) / L;
  for (let s = -R; s <= R; s += 2.5) { const q = at(s), x = q.x - p.x, z = q.z - p.z; if (Math.abs(x * dz - z * dx) > DROP.BEND[0] + DROP.BEND[1] * Math.abs(s) || Math.abs(x * dx + z * dz - s) > 1.5) return 0; }
  return Math.max(0.001, draw(`${trail}/high${k}`));
}
// how far round its middle one may reach, m: what has to know before the land does (src/trails.js FeatureIndex) goes by this
export const reach = (f) => (f.step ? DROP.ROOM : f.len / 2);

// What the land makes of f, a roller that may be a drop: its new shape { kind, h, run, face, len, x, z, dx, dz, halfW, wood }, or null for the
// roller it was. ground(x, z): m. dx, dz point down it from now on
export function shape(f, ground) {
  const D = DROP, at = (s, a) => ground(f.x + f.dx * s * a, f.z + f.dz * s * a), fall = at(1, -9) - at(1, 9), s = fall >= 0 ? 1 : -1; if (Math.abs(fall) < 18 * D.SLOPE[0]) return null;
  const top = at(s, 0), up = (at(s, -D.RUN[1]) - top) / D.RUN[1], down = (at(s, 1.5) - at(s, D.ROOM - 1)) / (D.ROOM - 2.5);
  if (!(up >= D.SLOPE[0] && up <= D.SLOPE[1] && down >= D.LANDS[0] && down <= D.LANDS[1])) return null;
  // as high as it would like to be, as far as a run-up of that length lets it
  const rise = up - D.LEVEL, h = Math.min(D.HIGH[0] + (D.HIGH[1] - D.HIGH[0]) * f.step, D.RUN[1] * rise); if (h < D.HIGH[0]) return null;
  const run = Math.max(D.RUN[0], h / rise), face = h / D.FACE;
  for (let a = 1; a < run; a++) if (Math.abs(at(s, -a) - (top + up * a)) > D.ROUGH) return null;
  const mid = (face - run) / 2; return { kind: 'drop', h, run, face, len: run + face, x: f.x + f.dx * s * mid, z: f.z + f.dz * s * mid, dx: f.dx * s, dz: f.dz * s, halfW: D.HALF, wood: draw(`${f.trail}/${f.step}`) < D.WOOD ? 1 : 0 };
}

// a slope that bends out of the level over its first share k, 0 .. 1
const bent = (t, k) => (t <= 0 ? 0 : (t < k ? t * t / (2 * k) : t - k / 2) / (1 - k / 2));
// its height a m along it from its middle (down the hill: +)
export function dropProfile(f, a) { const u = a + f.len / 2; return u <= 0 || u >= f.len ? 0 : f.h * (u < f.run ? bent(u / f.run, DROP.TOE) : bent((f.len - u) / f.face, DROP.FOOT)); }
// m along it of its edge, and of the spot where its run-up is h high
export const edgeOf = (f) => f.run - f.len / 2;
export function runAt(f, h) { const q = Math.min(1, h / f.h) * (1 - DROP.TOE / 2), k = DROP.TOE, t = q < k / 2 ? Math.sqrt(2 * k * q) : q + k / 2; return t * f.run - f.len / 2; }

const along = (f, p) => { const x = p.x - f.x, z = p.z - f.z; return [x * f.dx + z * f.dz, z * f.dx - x * f.dz]; };
// The drop flown by a jump from p to q, or null: off its edge (SLIP: m before or past it that still count) and down beyond its face
export const SLIP = 1.3;
export function flown(index, p, q) {
  for (const f of index.at(p.x, p.z)) { if (f.kind !== 'drop') continue; const [a, b] = along(f, p), [c] = along(f, q); if (Math.abs(a - edgeOf(f)) <= SLIP && Math.abs(b) <= f.halfW + 0.3 && c >= f.len / 2 - 0.1) return f; }
  return null;
}
// Where to look at the ground's lie for a bike at p that rides dir (x, z): null: where it is; or, the last EDGE m before the edge of a drop, so
// far back that the look (E m to either side, src/terrain.js normal) doesn't reach over it. Else the bike bent down with the face before it got
// there and never flew
export const EDGE = 0.62;
export function lipOf(index, p, dir) {
  if (index) for (const f of index.at(p.x, p.z)) { if (f.kind !== 'drop' || dir.x * f.dx + dir.z * f.dz < 0.3) continue; const [a, b] = along(f, p), on = edgeOf(f) - a; if (on < 0 || on >= EDGE || Math.abs(b) > f.halfW) continue; const s = EDGE - on; return { x: p.x - f.dx * s, z: p.z - f.dz * s }; }
  return null;
}
// m to the edge of the drop f from p on the way dir, or null when that isn't the way off it
export function before(f, p, dir) { if (f.kind !== 'drop' || dir.x * f.dx + dir.z * f.dz < 0.9) return null; const [a, b] = along(f, p); return Math.abs(b) < 2 ? edgeOf(f) - a : null; }

// Its face is a ledge of the hill's own rock (its woods, vRide.w, else 0 .. 1, say FACED): beds that lie nearly level, each of its own tone, broken by upright
// cracks that start anew in every bed, moss where it stays damp, earth washed over its foot. Goes by the height and by the metres across, so
// nothing is drawn out down the face. Needs SLAB_PARS, rockMap, photoTrue, a, rag and e2 (src/world.js jumpMaterial)
export const FACED = 3;
export const LEDGE_JUMP = `
          vec3 ledgeC = vec3(0.0); float ledgeK = 0.0;   // (its rock, and how much of it snow slides off)
          if (vRide.w > 1.2) {
            float across = vRide.x * ${DROP.HALF.toFixed(2)}, on = smoothstep(1.2, 2.2, vRide.w), up = vDirt.y + across * 0.09 + 0.5 * (iceN(vec2(across * 0.55, vDirt.y * 0.4) + vDirt.zx * 0.05) - 0.5);
            float bed = up * 2.6 + 0.35 * sin(up * 4.1), id = floor(bed), in1 = bed - id, soft = clamp(fwidth(bed) * 1.4, 0.03, 1.0), h1 = fract(sin(id * 12.9898) * 43758.5453), h2 = fract(h1 * 17.31 + 0.37);
            vec4 f1 = texture2D(rockMap, vec2(across, up) * 0.42), f2 = texture2D(rockMap, vec2(up, across) * 1.15 + 0.4);
            float crack = (across + 0.3 * vRide.y) * (0.35 + 0.7 * h1) + h2 * 7.0 + 0.9 * (f2.r - 0.5), ci = floor(crack), cf = abs(fract(crack) - 0.5) * 2.0, wide = clamp(fwidth(crack) * 2.0, 0.05, 1.0), h3 = fract(sin(ci * 78.233 + id * 37.719) * 43758.5453);
            float joint = smoothstep(soft + 0.1, 0.0, in1) * (1.0 - 0.7 * soft), split = smoothstep(1.0 - wide - 0.05, 1.0, cf) * (1.0 - 0.75 * wide), top = smoothstep(0.62, 0.98, in1) * (1.0 - soft);
            vec3 rock = slabK.w * slabHue * vec3(1.06, 1.0, 0.9) * (0.3 + 0.2 * h1 + 0.16 * h3) * (0.3 + 1.4 * f1.r) * (0.5 + f2.r);
            rock *= (1.0 - 0.62 * joint) * (1.0 - 0.55 * split) * (1.0 + 0.3 * top);
            float damp = smoothstep(0.44, 0.66, 0.5 * rag + 0.25 * e2.r + 0.16 * top + 0.1 * abs(vRide.x)) * step(slabHue.r, 1.2); rock = mix(rock, vec3(0.045, 0.06, 0.02) * (0.6 + e2.g), damp * 0.75);
            float foot = smoothstep(0.1, 0.34, vDirt.w + 0.3 * (rag - 0.5)); diffuseColor.rgb = mix(diffuseColor.rgb, photoTrue(rock), on * foot); matRock = max(matRock, on * foot);
            ledgeC = photoTrue(rock); ledgeK = on * foot * smoothstep(0.0, 0.12, vLip) * (1.0 - 0.9 * smoothstep(0.5, 0.68, 0.55 * rag + 0.22 * top + 0.14 * abs(vRide.x)));
          }`;
// after the snow (src/winter.js SNOW_JUMP): too steep for it, but for the shelves of its beds
export const LEDGE_SNOW = `
          if (wetP.w > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, ledgeC, ledgeK);`;
