// A bike and its rider get dirty: a dry trail lays a film of dust on them, thickest low down and on what faces up, and a
// wet one or a puddle throws mud: spots all over the frame, the shoes and shins, and up the rider's back where the rear
// wheel flings it. In the colour of the local dirt (src/soil.js). It builds up with the metres ridden, each rider's own,
// worked out on every phone for itself: nothing is sent. In winter there is no dust, a little mud off the damp line, and snow
// that sticks to you: some while it falls, a lot after a tumble, shaken off again in half a minute's riding. The sums are here (tested), and the material's part.
import { SOIL_U } from './soil.js';

export const GRIME = {
  DUST_M: 1500, MUD_M: 420,        // m ridden until two thirds of what there is to get is on: on a dry trail, on a soaked one
  POOL: 9,                         // a puddle throws as much mud as this many times its length of wet trail
  PAVED: 0.1, OFF: 0.6, LOAM: 0.5, // of that: on tarmac or planks, off the trail, dust in the woods
  WASH: 260,                       // m in the rain until two thirds of the dust has turned to mud or run off
  CRASH: 0.22,                     // of what is still clean, for a fall
  FILM: 0.55,                      // how much a full film of dust hides
  HIGH: [0.25, 1.25], LEAST: 0.16, // m above the ground: all of it below the first, down to LEAST of it from the second up
  BACK: 0.75,                      // on the rider's back
  SPOT: 36,                        // spots per metre
  TREAD: [40, 0.4, 1.2],           // a tyre's tread is full of it this many times sooner than the rest is; the dust's and the mud's brightness there
  SNOW: { DAMP: 0.35, CRASH: 0.75, FALLING: 0.34, OFF: 0.2, ON: 30, SHAKE: 14, STILL: 90, WHITE: [0.7, 0.75, 0.82] },   // how muddy a snowy trail's line is; snow on you after a fall, in falling snow, off the trail; s to gather it, to shake it off riding, and at a standstill
  DRY: [0.33, 0.205, 0.112], MUD: [0.098, 0.057, 0.031],   // linear, times the place's soil
};
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), ss = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const newGrime = (dust = 0, mud = 0) => ({ value: new Float32Array([dust, mud, 0, 0]) });   // dust, mud: 0 clean .. 1; the ground's height under the rider (m); snow 0 .. 1
// m metres further. o: as src/fx.js kick's (grounded, onTrail, paved, loam, pool); wet: how soaked the trail is, snow: how much lies there, 0 .. 1
export function getDirty(v, m, { grounded = true, onTrail = true, paved = false, loam = 0, pool = 0 } = {}, wet = 0, snow = 0) {
  wet = Math.max(wet, GRIME.SNOW.DAMP * snow);
  if (wet > 0) v[0] *= Math.exp(-m * wet / GRIME.WASH);
  if (!grounded || !(m > 0)) return v;
  const k = m * (paved ? GRIME.PAVED : onTrail ? 1 : GRIME.OFF);
  v[0] += (1 - v[0]) * (1 - Math.exp(-k * (1 - wet) * (1 - GRIME.LOAM * loam) * (1 - snow) * (pool > 0 ? 0 : 1) / GRIME.DUST_M));
  v[1] += (1 - v[1]) * (1 - Math.exp(-(k * wet * (onTrail ? 1 : 1 - snow) + (pool > 0 ? m * GRIME.POOL * pool : 0)) / GRIME.MUD_M));
  return v;
}
export function fallDirty(v, wet = 0, snow = 0) { const i = wet > 0.4 ? 1 : 0; v[i] += (1 - v[i]) * GRIME.CRASH * (1 - snow); v[3] += (1 - v[3]) * GRIME.SNOW.CRASH * snow; return v; }
// the snow on a rider, dt s later. lies: how much lies there; falling: how hard it snows, 0 .. 1
export function getSnowy(v, dt, { speed = 0, grounded = true, onTrail = true, paved = false } = {}, lies = 0, falling = 0) {
  const S = GRIME.SNOW, want = lies * (S.FALLING * Math.min(1, falling) + (grounded && !onTrail && !paved ? S.OFF * Math.min(1, speed / 6) : 0));
  v[3] += (want - v[3]) * (1 - Math.exp(-dt / (want > v[3] ? S.ON : S.STILL + (S.SHAKE - S.STILL) * Math.min(1, speed / 5)))); if (v[3] < 0.004 && !want) v[3] = 0;
  return v;
}
// how much of it lands h m above the ground (JS twin of the shader's)
export const landsAt = (h) => 1 - (1 - GRIME.LEAST) * ss(...GRIME.HIGH, h);

// The material's part, over whatever else it does. back: the piece is the rider's jersey (its own z runs backwards); tyres: it has
// tyres on it (an attribute, tread: src/bikeparts.js)
export function wearGrime(m, grime, back = false, tyres = false) {
  const own = m.onBeforeCompile, key = m.customProgramCacheKey(), f = (v) => v.toFixed(3), v3 = (a) => `vec3(${a.map((v) => v.toFixed(4)).join(', ')})`;
  m.onBeforeCompile = (sh, r) => {
    own.call(m, sh, r); sh.uniforms.uGrime = grime; sh.uniforms.uSoil = SOIL_U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform vec4 uGrime;\nvarying vec4 vGrime;${tyres ? '\nattribute float tread; varying float vTread;' : ''}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\n\tvGrime = vec4(position, (modelMatrix * vec4(transformed, 1.0)).y - uGrime.z);' + (tyres ? '\n\tvTread = tread;' : ''));
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec4 uGrime; uniform vec3 uSoil; varying vec4 vGrime; ${tyres ? 'varying float vTread;' : ''}
      float grH(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float grN(vec3 p) { vec3 i = floor(p), q = fract(p); q = q * q * (3.0 - 2.0 * q);
        return mix(mix(mix(grH(i), grH(i + vec3(1, 0, 0)), q.x), mix(grH(i + vec3(0, 1, 0)), grH(i + vec3(1, 1, 0)), q.x), q.y),
          mix(mix(grH(i + vec3(0, 0, 1)), grH(i + vec3(1, 0, 1)), q.x), mix(grH(i + vec3(0, 1, 1)), grH(i + vec3(1, 1, 1)), q.x), q.y), q.z); }`)
      .replace('#include <lights_physical_fragment>', `
      if (uGrime.x + uGrime.y > 0.01) {
        float land = mix(1.0, ${f(GRIME.LEAST)}, smoothstep(${GRIME.HIGH.map(f).join(', ')}, vGrime.w));
        ${back ? `land = max(land, ${f(GRIME.BACK)} * smoothstep(0.02, 0.12, vGrime.z) * (1.0 - smoothstep(0.05, 0.17, abs(vGrime.x))));` : ''}
        vec3 upV = viewMatrix[1].xyz; float up = dot(normal, upV) * 0.5 + 0.5;
        float a = grN(vGrime.xyz * ${f(GRIME.SPOT * 0.35)}), film = ${f(GRIME.FILM)} * uGrime.x * land * (0.55 + 0.45 * up) * (0.65 + 0.7 * a);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${v3(GRIME.DRY)} * uSoil, min(film, 0.85));
        if (uGrime.y > 0.01) {
          // spots, run together where there is most (as wide as a pixel at least: from far off a plain coat)
          vec3 gw = fwidth(vGrime.xyz); float px = max(gw.x, max(gw.y, gw.z)) * ${f(GRIME.SPOT)}, b = grN(vGrime.xyz * ${f(GRIME.SPOT)} + 7.0), most = uGrime.y * land;
          float mud = smoothstep(-0.05 - px * 0.5, 0.05 + px * 0.5, b * 0.7 + a * 0.3 - (0.86 - 0.62 * most)) * min(1.0, most * 6.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, ${v3(GRIME.MUD)} * uSoil * (0.8 + 0.5 * a), 0.94 * mud); film = max(film, mud);
        }
        ${tyres ? `if (vTread > 0.0) {   // the tread is the colour of the trail before long
          float t = vTread * min(1.0, (uGrime.x + uGrime.y) * ${f(GRIME.TREAD[0])}) * (0.7 + 0.6 * a), wetK = uGrime.y / (uGrime.x + uGrime.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(${v3(GRIME.DRY)} * ${f(GRIME.TREAD[1])}, ${v3(GRIME.MUD)} * ${f(GRIME.TREAD[2])}, wetK) * uSoil, min(0.82, t)); film = max(film, t);
        }` : ''}
        roughnessFactor = mix(roughnessFactor, 0.92, min(1.0, film * 1.2)); metalnessFactor *= 1.0 - min(1.0, film * 1.1);
      }
      // snow: first on what faces up, then in clumps all over
      if (uGrime.w > 0.01) {
        float up = dot(normal, viewMatrix[1].xyz), clump = grN(vGrime.xyz * 11.0 + 3.0) * 0.62 + grN(vGrime.xyz * 37.0) * 0.38;
        float snowK = smoothstep(-0.07, 0.07, clump + 0.26 * up - (0.98 - 0.56 * uGrime.w));
        diffuseColor.rgb = mix(diffuseColor.rgb, ${v3(GRIME.SNOW.WHITE)}, 0.95 * snowK); roughnessFactor = mix(roughnessFactor, 0.95, snowK); metalnessFactor *= 1.0 - snowK;
      }
      #include <lights_physical_fragment>`);
  };
  m.customProgramCacheKey = () => key + '-grime3' + (back ? 'b' : '') + (tyres ? 't' : '');
  return m;
}
