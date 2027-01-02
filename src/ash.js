// Volcanic ground: black ash, rust-red cinder and lava rock, for a map that says it has some (src/funmaps.js `ash`). Nothing of the grass, earth and
// forest floor the ground shader reads out of a photo is right there: a photo this dark would be the shade of a wood. So wherever the picture shows no
// green, the ground is ash: fine grit with clinkers on it, some of them rusty, in drifts of red and black. Nothing grows on it but a plant here and there
// (barren). A lake of lava (src/lava.js) lights the ground round it from dusk on. Pure but for the shared values; the shader's twin is ashShare.
import { SWARD } from './sward-paint.js';

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, f = (v) => v.toFixed(3), v3 = (a) => `vec3(${a.map(f).join(', ')})`;
// GREEN: green over the greater of red and blue (linear) from which on something grows there; SAND: this bright it is a beach. RUST: the red cinder, over its
// brightness; LEFT: the share of the plants that stand on it all the same; DEEP: how dark it is against the photo; GLOW: the lava's light on the ground, NEAR: m from its middle where it has fallen to half
export const ASH = { GREEN: [0.95, 1.03], SAND: [0.3, 0.45], DEEP: 0.62, RUST: [1.7, 0.78, 0.56], LEFT: 0.03, GLOW: [1, 0.25, 0.045], NEAR: 48 };
export const ASH_U = { value: 0 }, LAVA_U = { value: new Float32Array([0, 0, 0, 0]) };   // how much of it there is (0 or 1); the lava's middle (x, y, z) and how strongly it shines
// how much of the ground is ash where the photo has this colour (linear), 0 .. 1
export const ashShare = ([r, g, b]) => (1 - sm(...ASH.GREEN, g / Math.max(r, b, 1e-4))) * (1 - sm(...ASH.SAND, r * 0.3 + g * 0.59 + b * 0.11));
// nothing grows there. lot: 0 .. 1, this plant's own
export const barren = (share, lot) => share > 0.5 && lot > ASH.LEFT;
// how much the lava shines on the ground: dark 0 by day .. 1 by night
export const lavaShine = (dark) => 0.2 + 0.5 * sm(0.05, 0.9, dark);

export const ASH_PARS = 'uniform float ashK; uniform vec4 lavaP;';
// before the forest floor is worked out, which leaves ash alone
export const ASH_ON = `vec3 ashP = diffuseColor.rgb; float ashOn = 0.0;
        if (ashK > 0.0) ashOn = ashK * (1.0 - smoothstep(${ASH.GREEN.map(f).join(', ')}, ashP.g / max(max(ashP.r, ashP.b), 1e-4))) * (1.0 - smoothstep(${ASH.SAND.map(f).join(', ')}, dot(ashP, vec3(0.3, 0.59, 0.11))));`;
export const ASH_OFF = 'duffK *= 1.0 - ashOn;';
// over all the other ground covers
export const ASH_MAP = `
  if (ashOn > 0.0) {
    vec4 s2 = vec4(0.5, 0.5, 0.5, 0.0); if (swf > 0.0) s2 = mix(s2, texture2D(swardMap, vWorldP.xz * ${(2.3 / SWARD.M).toFixed(4)} + 0.37, keen), swf);
    float grit = sw.g * 0.6 + s2.g * 0.4, clink = max(sw.a, s2.a * 0.8), drift = texture2D(detailMap, vWorldP.xz * 0.013).r * 0.65 + dn * 0.35, lumA = dot(ashP, vec3(0.3, 0.59, 0.11));
    vec3 cin = mix(ashP, lumA * ${v3(ASH.RUST)}, 0.55 * smoothstep(0.5, 0.68, drift)) * (0.5 + grit);
    cin = mix(cin, mix(vec3(lumA * 1.5 + 0.012), lumA * ${v3(ASH.RUST)} * 1.5, smoothstep(0.35, 0.65, s2.b)) * (0.7 + 0.6 * grit), clink * 0.75);
    diffuseColor.rgb = mix(diffuseColor.rgb, cin * ${f(ASH.DEEP)}, ashOn);
    #ifdef GROUND_COVER
    gcH = mix(gcH, (grit * 0.012 + clink * 0.034) * swf, ashOn);
    #endif
  }
`;
// after photoTrue: the glow of the lava
export const LAVA_LIGHT = `
  if (lavaP.w > 0.0) { vec3 toL = lavaP.xyz + vec3(0.0, 9.0, 0.0) - vWorldP; float d2 = dot(toL, toL); totalEmissiveRadiance += diffuseColor.rgb * ${v3(ASH.GLOW)} * lavaP.w * max(0.0, dot(wn, toL) * inversesqrt(d2)) * ${f(ASH.NEAR ** 2 * 2)} / (${f(ASH.NEAR ** 2)} + d2); }
`;

// ---------- the lava, for the bike ----------
export const LAVA = { OVER: 1.35, LOW: 0.25, BACK: 7 };   // the disc is this much wider than the lake (the land cuts it off); m under its level your wheels are in it from; m from the shore you are put back
// what it throws on the riders, the rocks and the bushes round it after dark (src/lightfield.js: on the ground, on something upright), against a street lamp; FAR: m from the shore it is gone
LAVA.FAR = 62;
export function lavaLight(L, x, z) { const d = Math.max(0, Math.hypot(x - L.x, z - L.z) - L.r), e = Math.max(0, 1 - d / LAVA.FAR); return e > 0 ? [0.22 * e * e, 0.5 * e * e] : null; }
// how loud it is from (x, y, z), 0 .. 1, and from which side; rx, rz: to the right of who listens. null: too far off. HEAR: m from its shore
LAVA.HEAR = 130;
export function lavaHeard(L, x, y, z, rx, rz) {
  if (!L) return null; const dx = L.x - x, dz = L.z - z, flat = Math.hypot(dx, dz), d = Math.hypot(Math.max(0, flat - L.r), y - L.y); if (d > LAVA.HEAR) return null;
  return { loud: (1 - d / LAVA.HEAR) ** 1.6, pan: Math.max(-1, Math.min(1, (dx * rx + dz * rz) / (flat + L.r) / (Math.hypot(rx, rz) || 1))) };
}
// are wheels at (x, y, z) in the lava? L: { x, z, r, y }
export const inLava = (L, x, y, z) => !!L && Math.hypot(x - L.x, z - L.z) < L.r * LAVA.OVER && y < L.y - LAVA.LOW;
// where you stand again: on the shore you came from, looking away from it. g(x, z): the ground
export function ashore(L, x, z, g) {
  let dx = x - L.x, dz = z - L.z; const d = Math.hypot(dx, dz); if (d < 0.5) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
  let r = L.r * 0.7; while (r < L.r * 3 && g(L.x + dx * r, L.z + dz * r) < L.y + 0.3) r += 0.5; r += LAVA.BACK;
  return { x: L.x + dx * r, z: L.z + dz * r, yaw: Math.atan2(-dx, -dz) };
}
