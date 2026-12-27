// Valley mist: on cool, damp or low-sun days a layer of mist pools in the lowest valleys (cold air drains
// downhill and its moisture condenses there), so from a ridge the valley floors fade into soft white while
// the hills rise out of it. It is a layer in the haze (scene.js fog_fragment): the mist's density is DENSE at
// the floor and thins with height over a thickness H (density · e^-(y - floor)/H above the floor, DENSE below),
// and each fragment takes the exact optical depth of the straight sight line from the eye. The floor ripples
// with a slow drifting noise so the top of the layer is wisps, not a flat sheet.
//
// MIST_P is one Float32Array shared by reference with every built-in material (like the haze's own uniform).

// floor: how the valley floor is found (the lowest ground round the rider). The mist's floor sits LIFT over it.
export const MIST = {
  GRID: 21, R: 9000,          // ground samples (GRID x GRID) over ±R m round the rider
  PCT: 0.08,                  // the floor = this low percentile of the known ground (not the single lowest pit)
  MIN: 40,                    // samples needed before there's a floor
  LIFT: 60,                   // m: the layer's floor over the valley floor
  RIPPLE: 1.2,                // the floor rises and falls by this many thicknesses (wisps)
  SCALE: 700,                 // m: size of the wisps
  DRIFT: [0.004, 0.002],      // noise units a second: the mist drifts
  EASE: 6,                    // s: a new floor eases in (no jump when the far view loads)
  GLOW: 1.12,                 // mist is brighter than the haze round it (droplets scatter strongly)
  GREY: 0.97,                 // but not than a sky that is itself all cloud: mountains stood white before it in the rain
};
// [floor height (m), density at the floor (1/m; 0 = no mist), thickness H (m), time (s)]
export const MIST_P = new Float32Array([0, 0, 100, 0]);
const want = [0, 100];
// the light's mist (scene.js setLight): density at the floor (1/m) and thickness (m)
export function setMist(density = 0, H = 100) { want[0] = density; want[1] = H; MIST_P[2] = H; }
export function setMistFloor(y) { MIST_P[0] = y; }
// each frame: drift, and ease the density toward the light's (or to none while the floor isn't known)
export function tickMist(dt, known = true) {
  MIST_P[3] = (MIST_P[3] + dt) % 3000;
  const target = known ? want[0] : 0;
  MIST_P[1] += (target - MIST_P[1]) * (1 - Math.exp(-dt / MIST.EASE));
  if (Math.abs(MIST_P[1] - target) < 1e-6) MIST_P[1] = target;   // settled (density is ~1e-3)
}

// ---------- the numbers (pure; JS twins of the shader, tested) ----------
// mean density (as a share of DENSE) along a straight line between heights a and b, in thicknesses over the floor
export function mistAvg(a, b) {
  const k = b - a;
  if (Math.abs(k) < 1e-3) return Math.exp(-Math.max(a, 0));
  const up = Math.abs(Math.exp(-Math.max(a, 0)) - Math.exp(-Math.max(b, 0)));   // the part above the floor
  const below = Math.abs(Math.min(a, 0) - Math.min(b, 0));                      // the part under it (full density)
  return (up + below) / Math.abs(k);
}
// optical depth of the mist from an eye at height eyeY to a point dist metres away at height y
export const mistDepth = (eyeY, y, dist, floor, dense, H) => (dense > 0 ? dense * dist * mistAvg((eyeY - floor) / H, (y - floor) / H) : 0);
// the share of the view the mist covers
export const mistShare = (od) => 1 - Math.exp(-od);
// the floor: a low percentile of the ground round (cx, cz); ground(x, z) -> height or null. null if too few known
export function valleyFloor(ground, cx, cz, g = MIST.GRID, R = MIST.R) {
  const h = [];
  for (let i = 0; i < g; i++) for (let j = 0; j < g; j++) {
    const y = ground(cx - R + (2 * R * i) / (g - 1), cz - R + (2 * R * j) / (g - 1));
    if (y != null && Number.isFinite(y)) h.push(y);
  }
  if (h.length < MIST.MIN) return null;
  h.sort((a, b) => a - b);
  return h[Math.floor(MIST.PCT * (h.length - 1))] + MIST.LIFT;
}
// ease the floor toward a new value (exponential, EASE seconds)
export const easeFloor = (cur, want, dt) => (cur == null ? want : want == null ? cur : cur + (want - cur) * (1 - Math.exp(-dt / MIST.EASE)));

// ---------- GLSL (inside #ifdef USE_FOG; needs vFogV = the fragment's offset from the eye in world axes) ----------
export const MIST_GLSL = `
uniform vec4 mistP;
float mistH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float mistN(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mistH(i), mistH(i + vec2(1.0, 0.0)), f.x), mix(mistH(i + vec2(0.0, 1.0)), mistH(i + vec2(1.0, 1.0)), f.x), f.y);
}
float mistAvg(float a, float b) {
  float k = b - a;
  if (abs(k) < 1e-3) return exp(-max(a, 0.0));
  return (abs(exp(-max(a, 0.0)) - exp(-max(b, 0.0))) + abs(min(a, 0.0) - min(b, 0.0))) / abs(k);
}
float mistDepth(vec3 eye, vec3 v) {
  if (mistP.y <= 0.0) return 0.0;
  vec3 p = eye + v;
  float fl = mistP.x + (mistN(p.xz / ${MIST.SCALE.toFixed(1)} + mistP.w * vec2(${MIST.DRIFT[0]}, ${MIST.DRIFT[1]})) - 0.5) * mistP.z * ${MIST.RIPPLE.toFixed(2)};
  return mistP.y * length(v) * mistAvg((eye.y - fl) / mistP.z, (p.y - fl) / mistP.z);
}
`;
