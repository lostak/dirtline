// You are never hidden behind a parked car. In a narrow street the camera behind you comes to hang over one, or against it, and its
// roof filled half the screen. What stands between the camera and you melts away: all of it right at the lens, and further on a window
// about as big as you are. It is a fine grain of missing pixels, not real transparency, so it costs nothing to sort or blend.
// Pure (the JS twin is what the tests ask); used by src/street.js carMaterial, set from main.js once a frame.
export const SEE = {
  LENS: [1.9, 3.1],            // m from the lens: gone .. whole
  WIDE: [0.75, 1.25], TALL: 0.7,   // m round the middle of you: gone .. whole; and how much further up and down
  SHORT: [0.5, 1.1],           // m in front of you by which it is whole again: a car beside you stays a car
  UP: 0.75,                    // m above the ground: the middle of you
};
// where you are as the camera sees it (x right, y up, z how far ahead); z 0: nobody to be seen (other cameras), everything is whole
export const SEE_U = { value: new Float32Array(3) };
const sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, f = (v) => v.toFixed(3);
// how much of a point at (x, y, z) as the camera sees it is gone, 0 .. 1
export function meltAt(x, y, z, see = SEE_U.value) {
  if (!(see[2] > 0)) return 0; const k = see[2] / Math.max(z, 0.05), a = Math.hypot(x * k - see[0], (y * k - see[1]) * SEE.TALL);
  return Math.max(1 - sm(...SEE.LENS, z), (1 - sm(...SEE.WIDE, a)) * sm(...SEE.SHORT, see[2] - z));
}
// camera: three.js, its matrices up to date; p: where you are, or null
export function lookThrough(camera, p, u = SEE_U.value) {
  if (!p) { u[2] = 0; return; } const e = camera.matrixWorldInverse.elements, y = p.y + SEE.UP;
  u[0] = e[0] * p.x + e[4] * y + e[8] * p.z + e[12]; u[1] = e[1] * p.x + e[5] * y + e[9] * p.z + e[13]; u[2] = Math.max(0, -(e[2] * p.x + e[6] * y + e[10] * p.z + e[14]));
}
export const SEE_PARS = 'uniform vec3 seeU;\n';
// needs vViewPosition (from the point to the camera)
export const SEE_MAP = `
  if (seeU.z > 0.0 && vViewPosition.z < seeU.z) {
    float seeZ = max(vViewPosition.z, 0.05); vec2 seeQ = -vViewPosition.xy * (seeU.z / seeZ) - seeU.xy;
    float melt = max(1.0 - smoothstep(${f(SEE.LENS[0])}, ${f(SEE.LENS[1])}, seeZ), (1.0 - smoothstep(${f(SEE.WIDE[0])}, ${f(SEE.WIDE[1])}, length(seeQ * vec2(1.0, ${f(SEE.TALL)})))) * smoothstep(${f(SEE.SHORT[0])}, ${f(SEE.SHORT[1])}, seeU.z - seeZ));
    if (melt > 0.004 && melt >= fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))))) discard;
  }`;
