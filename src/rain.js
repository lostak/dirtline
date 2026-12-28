// Rain: falling rain around the camera, wet ground and trails, puddles in the ruts, rings on puddles and lakes,
// mud instead of dust. The weather comes with the light preset (LIGHTS.rain in scene.js sets WET).
//
// WET is one Float32Array shared by reference with every material that reads it (a ShaderLib-style
// { value: number } would be copied into each material when it compiles and never change again).
import { setSnowLight } from './subsurface.js';
import { FLUID_HERE } from './stir.js';
import * as THREE from '../vendor/three.module.min.js';
import { BY_WET, matterAs } from './matter.js';
import { SNOW, SNOW_ON, SNOW_WHITE } from './winter.js';

export const RAIN = {
  BOX: 34,              // m: the cube of rain kept round the camera
  CUBE: { low: 15, medium: 21, high: 28 },      // ... by quality: fewer drops fill a smaller one as thickly
  AHEAD: 0.32,          // of the cube: how far before the camera its middle is (nobody sees the rain behind it)
  N: { low: 1400, medium: 3200, high: 6000 },   // drops in the cube by quality (one draw call)
  FALL: 8.5,            // m/s: a ~2 mm raindrop's terminal speed
  SHUTTER: 0.045,       // s: streak length = how far a drop falls in this time (≈ 0.4 m, what a camera sees)
  WIDTH: 0.0028,        // m: half-width of a streak (a drop is some 2 mm; wider, the near ones were white sticks)
  PIXEL: 0.62,          // and at least so many pixels (half): on a phone's small picture the thinner ones fell between the pixels
  FAINT: 0.45,          // a streak drawn wider than it is grows fainter for it, down to this
  MOVE: 16,             // m/s: riding into it the rain comes at you, up to this speed
  WIND: [1.4, 0.5],     // m/s drift (x, z): rain slants a little
  NEAR: [0.9, 3],     // m: drops closer than this fade (they'd fill the screen)
  ALPHA: 0.34,
  DARK: 0.6,            // wet soil and rock reflect ~60% of the light dry ground does
  SHEEN: 0.14,          // the water film's sky reflection on flat wet ground, at most (Schlick, F0 0.02)
  // standing water in the ruts: SHORE: how high the hollow must stand to hold any (half of the shore's width either side),
  // RIM: from where the dirt round it is soaked, and how much darker; BOWL: how fast a rut shallows to its sides;
  // BEND: how far its outline strays from an oval (a height, like the dirt's bumps; this one shows from far off too);
  // LEVEL: world normal.y from where the trail is too steep to where it is level enough, and how much steepness drains
  PUDDLE: { SHORE: 0.57, HALF: 0.03, RIM: 0.17, SOAK: 0.34, BOWL: 0.36, LEVEL: [0.965, 0.996], DRAIN: 0.4, BEND: 0.1 },
  // the sky as wet things mirror it, against the haze's colour: no brighter than the sky itself is drawn (roads lay white in the rain)
  SKY: 0.5,
  // what a puddle mirrors: that sky (K of it), and before it the hills and trees, up
  // to this sine of the angle above the horizon, in the open and in the woods [their feet, their tops], TREES to a radian
  MIRROR: { K: 0.8, DARK: [0.09, 0.12, 0.08], OPEN: [0.04, 0.24], WOODS: [0.2, 0.55], TREES: 7 },
  // snow: how fast a flake sinks and how far it sways (m), half its width (m, and in pixels at least), how solid it looks
  FLAKE: { FALL: 1.25, SWAY: 0.35, SIZE: 0.016, PIXEL: 1.5, ALPHA: 0.85 },
  RINGS: 1.6,           // raindrop rings per second per cell
};

export const WET = new Float32Array([0, 0, 0, 0]);      // [wetness 0..1, rain 0..1, time (s), snow on the ground 0..1]
export const WET_U = { value: WET };
const asked = [0, 0];
// (where snow lies what falls is snow: nothing gets wet)
export function setWeather(wet = 0, rain = 0) { asked[0] = wet; asked[1] = rain; WET[0] = wet * (1 - WET[3]); WET[1] = rain; }
export function setSnow(k = 0) { WET[3] = k; setSnowLight(k); setWeather(...asked); }
export const snowing = () => WET[1] > 0 && WET[3] > 0.5;
export function tickWeather(dt) { WET[2] = (WET[2] + dt) % 600; }   // kept small: float precision in the shaders

// ---------- the numbers (pure; JS twins of the shaders, tested) ----------
// wet albedo: a darker, richer soil
export const wetAlbedo = (c, w) => c * (1 - (1 - RAIN.DARK) * w);
// Schlick fresnel of a water film (F0 0.02) times the sheen: grazing views mirror the sky
export const wetSheen = (ndv, w, flat = 1) => w * flat * RAIN.SHEEN * (0.02 + 0.98 * Math.pow(1 - Math.min(1, Math.max(0, ndv)), 5));
// a drop's position at time t: it falls (and drifts) from its seed spot, and wraps inside the cube round the camera
export function dropAt(seed, t, cam, box = RAIN.BOX) {
  const k = 0.85 + (seed[3] || 0) * 0.3, v = [RAIN.WIND[0] * k, -RAIN.FALL * k, RAIN.WIND[1] * k];
  const wrap = (s, vel, c) => { const p = s * box + vel * t; return c + ((((p - c + box / 2) % box) + box) % box) - box / 2; };
  return [wrap(seed[0], v[0], cam[0]), wrap(seed[1], v[1], cam[1]), wrap(seed[2], v[2], cam[2])];
}
// the share of drops drawn for a rain level (drops whose seed.w is under it), so light rain is sparser
export const dropsShown = (rain) => Math.min(1, Math.max(0, rain));
// dust becomes mud: darker, heavier (falls fast), shorter-lived
export const MUD = { color: '#43362a', grav: 7, life: 1.6, up: 2.2, clod: true };
export const DUST = { color: '#b59873', grav: 0.6, life: 0.9, up: 1 };
// and out of a puddle comes water: pale, thrown wide and up, gone at once
export const WATER = { color: '#a3adb1', grav: 10, life: 1.6, up: 2.2, sheet: true };
// and off a snowy trail a puff of powder
export const POWDER = { color: '#e6ecf4', grav: 2.2, life: 1.1, up: 1.3, pure: true };
export const kickup = (wet, snow = 0) => (snow > 0.5 ? POWDER : wet > 0.5 ? MUD : DUST);

// ---------- GLSL ----------
// how deep the rut is al metres along a trail, 0..1: sines, not the shaders' usual noise, for that comes out differently on a
// graphics card and here, and the wheels must know where the water is
export const puddleDeep = (al) => 0.45 + 0.29 * Math.sin(al * 0.43 + 1.7 * Math.sin(al * 0.13)) + 0.15 * Math.sin(al * 1.13 + 1.3 * Math.sin(al * 0.31));
// how far to the side of its rut a spot is (1 at the brim): lat metres from the middle of a trail hw to each side; a wide one has two ruts
export const rutSide = (lat, hw) => (hw >= 1.2 ? Math.abs(Math.abs(lat) - hw * 0.45) / (hw * 0.45) : Math.abs(lat) / (hw * 0.8));
// how high the water would stand at a spot of the trail: deep: how deep the rut is there (noise, 0..1), off: how far to its side
// (1 at its brim), rough: the dirt's own bumps (-.5 .. .5), ny: the trail's world normal.y. Water where it is over SHORE.
export const puddleLevel = (deep, off, rough = 0, ny = 1) => { const P = RAIN.PUDDLE, t = Math.min(1, Math.max(0, (ny - P.LEVEL[0]) / (P.LEVEL[1] - P.LEVEL[0]))); return deep - off * off * P.BOWL + rough - (1 - t * t * (3 - 2 * t)) * P.DRAIN; };
// how far a puddle's outline strays from an oval at (lat across, al along the trail): a height, about -BEND to BEND
export const puddleBend = (lat, al) => RAIN.PUDDLE.BEND * (Math.sin(lat * 2.3 + al * 1.1) * Math.sin(al * 2.7 - lat * 1.3) + 0.6 * Math.sin(lat * 5.3 - al * 3.1) * Math.sin(al * 4.7 + lat * 2.1));
// how high the trees stand in the mirror at a heading (rad): pointed crowns side by side, no two the same height
const wh = (x, y) => { const v = Math.sin(x * 41.3 + y * 289.1) * 43758.5453; return v - Math.floor(v); };
export function mirrorTop(az, woods) {
  const M = RAIN.MIRROR, u = az * M.TREES, i = Math.floor(u), f = u - i, lo = M.OPEN[0] + (M.WOODS[0] - M.OPEN[0]) * woods, hi = M.OPEN[1] + (M.WOODS[1] - M.OPEN[1]) * woods;
  return lo + (hi - lo) * wh(i, 5) * (1 - Math.abs(2 * f - 1));
}
// Water standing on a road: in the wheels' two worn bands of each lane, along its edge, and where the tarmac has sunk (its wear, -.5 .. .5,
// src/tarpaint.js); none where it runs off. SHORE, HALF: from what height there is any, and half its edge's width; RIM: how far round it is soaked
export const ROAD_POOL = { WEAR: 2.1, CHIP: 0.12, BAND: 0.14, EDGE: 0.2, SHORE: 0.4, HALF: 0.035, RIM: 0.16, LEVEL: [0.975, 0.9985], DRAIN: 0.5, FILM: [0.05, 3] };   // FILM: what it mirrors looking straight down, and how that grows towards a flat look (gentler than a real 5: the sky is far brighter than its picture)
export const roadPool = (wear, chip, a, hw, ny = 1) => {
  const P = ROAD_POOL, st = (x, y, v) => { const t = Math.min(1, Math.max(0, (v - x) / (y - x))); return t * t * (3 - 2 * t); }, lane = hw > 2.4 ? Math.abs(a - hw * 0.5) : a;
  return wear * P.WEAR + chip * P.CHIP + P.BAND * (1 - st(0.25, 0.7, Math.abs(lane - 0.75))) + P.EDGE * st(hw - 1, hw - 0.25, a) - P.DRAIN * (1 - st(P.LEVEL[0], P.LEVEL[1], ny));
};
const f3 = (v) => v.toFixed(3), mx = (a, b) => `mix(${f3(a)}, ${f3(b)}, woods)`;
export const PUDDLE_PARS = `
float puddleDeep(float al) { return 0.45 + 0.29 * sin(al * 0.43 + 1.7 * sin(al * 0.13)) + 0.15 * sin(al * 1.13 + 1.3 * sin(al * 0.31)); }
float puddleLevel(float deep, float off, float rough, float ny) { return deep - off * off * ${f3(RAIN.PUDDLE.BOWL)} + rough - (1.0 - smoothstep(${RAIN.PUDDLE.LEVEL.map(f3).join(', ')}, ny)) * ${f3(RAIN.PUDDLE.DRAIN)}; }
float puddleBend(vec2 q) { return ${f3(RAIN.PUDDLE.BEND)} * (sin(q.x * 2.3 + q.y * 1.1) * sin(q.y * 2.7 - q.x * 1.3) + 0.6 * sin(q.x * 5.3 - q.y * 3.1) * sin(q.y * 4.7 + q.x * 2.1)); }
float mirrorTop(float az, float woods) {
  float u = az * ${f3(RAIN.MIRROR.TREES)}, i = floor(u), f = u - i, lo = ${mx(RAIN.MIRROR.OPEN[0], RAIN.MIRROR.WOODS[0])}, hi = ${mx(RAIN.MIRROR.OPEN[1], RAIN.MIRROR.WOODS[1])};
  return lo + (hi - lo) * wetHash(vec2(i, 5.0)) * (1.0 - abs(2.0 * f - 1.0));
}
// what still water shows towards r (world, unit)
vec3 mirrored(vec3 r, float woods, vec3 sky) {
  float top = mirrorTop(atan(r.z, r.x), woods);
  return mix(sky * vec3(${RAIN.MIRROR.DARK.map(f3).join(', ')}), sky * ${f3(RAIN.MIRROR.K)}, smoothstep(top - 0.02, top + 0.03, r.y));
}`;
// in a road's own colour code (src/roads.js): a, hw, wear, chip as there, fl under 2 on tarmac. Sets tPud
export const ROAD_POOL_GLSL = `
        if (wetP.x > 0.0 && gravel < 0.5) {
          float laneP = hw > 2.4 ? abs(a - hw * 0.5) : a, pool = wear * ${f3(ROAD_POOL.WEAR)} + chip * ${f3(ROAD_POOL.CHIP)} + ${f3(ROAD_POOL.BAND)} * (1.0 - smoothstep(0.25, 0.7, abs(laneP - 0.75))) + ${f3(ROAD_POOL.EDGE)} * smoothstep(hw - 1.0, hw - 0.25, a) - ${f3(ROAD_POOL.DRAIN)} * (1.0 - smoothstep(${ROAD_POOL.LEVEL.map((v) => v.toFixed(4)).join(', ')}, (vec4(normalize(vNormal), 0.0) * viewMatrix).y));
          float shoreW = ${f3(ROAD_POOL.HALF)} + fwidth(pool); tPud = wetP.x * smoothstep(${f3(ROAD_POOL.SHORE)} - shoreW, ${f3(ROAD_POOL.SHORE)} + shoreW, pool) * (1.0 - verge);
          diffuseColor.rgb *= 1.0 - wetP.x * 0.35 * smoothstep(${f3(ROAD_POOL.SHORE - ROAD_POOL.RIM)}, ${f3(ROAD_POOL.SHORE)}, pool);
        }`;
// standing water is flat, rippled by the drops: q: metres on it; and what it mirrors, laid over the lit colour
export const POOL_NORMAL = (q, stirred = false) => `
        if (tPud > 0.01) { vec2 rg = wetRings(${q}) * 0.22${stirred ? ` + fluidAt(${FLUID_HERE}).xy` : ''}; normal = normalize(mix(normal, normalize((viewMatrix * vec4(-rg.x, 1.0, -rg.y, 0.0)).xyz), smoothstep(0.0, 0.5, tPud))); }`;
export const POOL_MIRROR = (woods) => `
        if (tPud > 0.01) {
          #ifdef USE_FOG
          vec3 poolSky = fogColor * ${RAIN.SKY.toFixed(2)};
          #else
          vec3 poolSky = vec3(0.55, 0.6, 0.65) * ${RAIN.SKY.toFixed(2)};
          #endif
          vec3 toEye = normalize(vViewPosition), mr = (vec4(reflect(-toEye, normal), 0.0) * viewMatrix).xyz;
          outgoingLight = mix(outgoingLight, mix(outgoingLight * 0.6, mirrored(normalize(vec3(mr.x, max(mr.y, 0.0), mr.z)), ${woods}, poolSky), ${f3(ROAD_POOL.FILM[0])} + ${f3(1 - ROAD_POOL.FILM[0])} * pow(1.0 - clamp(dot(normal, toEye), 0.0, 1.0), ${f3(ROAD_POOL.FILM[1])})), smoothstep(0.0, 0.5, tPud));
        }`;
// declarations for a material that reads the weather; fresnel(ndv) and rings(p) helpers
export const WET_PARS = `
uniform vec4 wetP;
float wetFres(float ndv) { return 0.02 + 0.98 * pow(1.0 - clamp(ndv, 0.0, 1.0), 5.0); }
float wetHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
// raindrop rings on standing water: one ring at a time per 0.45 m cell, expanding and fading; returns slope
vec2 wetRings(vec2 p) {
  vec2 g = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    vec2 q = p * (k == 0 ? 2.2 : 3.1) + float(k) * 17.0, c = floor(q), f = fract(q) - 0.5;
    float h = wetHash(c), r = fract(wetP.z * ${RAIN.RINGS.toFixed(2)} + h);
    vec2 o = (vec2(wetHash(c + 3.7), wetHash(c + 9.1)) - 0.5) * 0.5;
    vec2 d = f - o; float L = length(d), ring = r * 0.45;
    float w = smoothstep(0.06, 0.0, abs(L - ring)) * (1.0 - r);
    g += d / max(L, 1e-3) * w * sin((L - ring) * 60.0);
  }
  return g * wetP.y;
}
`;
// after the lit colour: darken by wetness is done on the albedo; this adds the water film's sky sheen.
// needs: normal (view space), vViewPosition, flat (0..1), sky (linear colour)
export const WET_SHEEN = `
  if (wetP.x > 0.0) {
    float ndvW = dot(normal, normalize(vViewPosition));
    outgoingLight = mix(outgoingLight, wetSky, wetP.x * wetFlat * ${RAIN.SHEEN.toFixed(2)} * wetFres(ndvW));
  }
`;
export const WET_SKY = `
  #ifdef USE_FOG
  vec3 wetSky = fogColor * ${RAIN.SKY.toFixed(2)};
  #else
  vec3 wetSky = vec3(0.55, 0.6, 0.65) * ${RAIN.SKY.toFixed(2)};
  #endif
`;

// Make any lit material get wet: darker albedo (k: wet/dry albedo, 1 = no change) and a water film that mirrors
// the sky on its flatter faces (sheen: strength; smooth asphalt and roofs shine more than soil). Chains onto
// the material's own onBeforeCompile and keeps its program key apart.
export function wetten(m, k = RAIN.DARK, sheen = RAIN.SHEEN, snow = 0) {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  const base = prevKey && prevKey !== THREE.Material.prototype.customProgramCacheKey ? prevKey.call(m) : prev ? prev.toString() : '';
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r);
    (sh.uniforms = sh.uniforms || {}).wetP = WET_U;
    // darkened after the material's own colour code (which may set diffuseColor outright after color_fragment)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + WET_PARS)
      .replace('#include <alphamap_fragment>', `diffuseColor.rgb *= 1.0 - ${(1 - k).toFixed(2)} * wetP.x;${snow ? SNOW_ON(snow) : ''}\n  #include <alphamap_fragment>`)
      .replace('#include <opaque_fragment>', WET_SKY + `
  if (wetP.x > 0.0) {
    float wetFlatG = smoothstep(0.7, 0.95, (vec4(normal, 0.0) * viewMatrix).y);
    outgoingLight = mix(outgoingLight, wetSky, wetP.x * wetFlatG * ${sheen.toFixed(2)} * wetFres(dot(normal, normalize(vViewPosition))));
  }
  #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `${base}|wet${k}/${sheen}/${snow}`;
  m.userData.wet = { k, sheen };
  return m;
}
// how wet things look, by surface (wet/dry albedo, sheen)
export const WET_LOOK = { soil: [RAIN.DARK, RAIN.SHEEN], rock: [0.68, 0.2], wood: [0.62, 0.1], asphalt: [0.55, 0.45], roof: [0.75, 0.35], wall: [0.85, 0.05] };
// of: what it is made of (src/matter.js), if not what is usual for that; null: chalk, or it says so itself
export const wettenAs = (m, kind, snow = SNOW.COVER[kind], of = BY_WET[kind], more = '') => { wetten(m, ...WET_LOOK[kind], snow); return of ? matterAs(m, of, more) : m; };
// what grows by the trail is darker in the rain as the ground under it is (left dry it glowed there), a little less so: water
// runs off a blade. No mirror: blades lie every way. For a material's own onBeforeCompile.
export const DAMP = 0.7;
// snow: how white it is where snow lies
export function dampen(sh, snow = 0) {
  sh.uniforms.wetP = WET_U;
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 wetP;').replace('#include <alphamap_fragment>', `diffuseColor.rgb *= 1.0 - ${(1 - DAMP).toFixed(2)} * wetP.x;${snow ? `\ndiffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_WHITE}, wetP.w * ${snow.toFixed(2)});` : ''}\n#include <alphamap_fragment>`);
}

// ---------- three.js: the rain itself ----------
// One instanced quad per drop. The vertex shader moves each drop (time, wind), wraps it into the cube round the
// camera and turns it into a thin streak facing the camera, so the CPU does nothing per drop per frame.
// a streak as the eye sees it from a moving bike: the way the drop falls past you in SHUTTER seconds (move: the camera's m/s)
export const streakOf = (move = [0, 0, 0]) => { const m = Math.hypot(...move), k = m > RAIN.MOVE ? RAIN.MOVE / m : 1; return [RAIN.WIND[0], -RAIN.FALL, RAIN.WIND[1]].map((v, i) => (v - move[i] * k) * RAIN.SHUTTER); };
export class Rain {
  constructor(scene, n = RAIN.N.medium) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    const seed = new Float32Array(n * 4);
    let s = 12345; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n * 4; i++) seed[i] = rnd();
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = n; this.n = n;
    this.cam = new THREE.Vector3(); this.move = new THREE.Vector3(); this.was = new THREE.Vector3(NaN); this.box = { value: RAIN.BOX };
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,   // a streak faces either way
      uniforms: { wetP: WET_U, camP: { value: this.cam }, move: { value: this.move }, box: this.box, high: { value: 720 }, color: { value: new THREE.Color(0.75, 0.78, 0.82) } },
      vertexShader: `
        uniform vec4 wetP; uniform vec3 camP, move; uniform float box, high; attribute vec4 seed; varying float vA; varying vec2 vFl;
        void main() {
          vec3 vel = vec3(${RAIN.WIND[0].toFixed(2)}, ${(-RAIN.FALL).toFixed(2)}, ${RAIN.WIND[1].toFixed(2)}) * (0.85 + seed.w * 0.3);
          vec3 p = seed.xyz * box + vel * wetP.z;
          p = camP + mod(p - camP + box * 0.5, box) - box * 0.5;
          vFl = vec2(-1.0);
          if (wetP.w > 0.5) {   // a snowflake: round, sinking and swaying
            vec3 fl = seed.xyz * box + vec3(${(RAIN.WIND[0] * 0.5).toFixed(2)}, ${(-RAIN.FLAKE.FALL).toFixed(2)}, ${(RAIN.WIND[1] * 0.5).toFixed(2)}) * (0.75 + 0.5 * seed.w) * wetP.z + ${RAIN.FLAKE.SWAY.toFixed(2)} * vec3(sin(wetP.z * 1.3 + seed.w * 40.0), 0.0, cos(wetP.z * 1.1 + seed.w * 60.0));
            fl = camP + mod(fl - camP + box * 0.5, box) - box * 0.5; float fd = distance(fl, cameraPosition), fs = max(${RAIN.FLAKE.SIZE.toFixed(4)} * (0.7 + 0.6 * seed.x), fd * ${(2 * RAIN.FLAKE.PIXEL).toFixed(2)} / (projectionMatrix[1][1] * high));
            vA = ${RAIN.FLAKE.ALPHA.toFixed(2)} * step(seed.w, wetP.y) * smoothstep(${RAIN.NEAR[0].toFixed(1)}, ${RAIN.NEAR[1].toFixed(1)}, fd) * (1.0 - smoothstep(box * 0.5, box * 0.8, fd)); vFl = vec2(position.x, position.y * 2.0 - 1.0);
            vec4 fv = viewMatrix * vec4(fl, 1.0); fv.xy += vFl * fs * 1.25; vFl *= 1.25; gl_Position = vA > 0.0 ? projectionMatrix * fv : vec4(2.0, 2.0, 2.0, 1.0); return;
          }
          vec3 toCam = cameraPosition - p; float d = length(toCam);
          // (past a moving camera a drop falls slantwise: towards it)
          vec3 seen = vel - move; float own = ${RAIN.WIDTH.toFixed(4)} * (1.0 + d * 0.02), wide = max(own, d * ${(2 * RAIN.PIXEL).toFixed(3)} / (projectionMatrix[1][1] * high));
          vec3 side = normalize(cross(normalize(seen), toCam / max(d, 1e-3))) * wide;
          vec3 wp = p - seen * ${RAIN.SHUTTER.toFixed(3)} * position.y + side * position.x;
          vA = ${RAIN.ALPHA.toFixed(2)} * step(seed.w, wetP.y) * smoothstep(${RAIN.NEAR[0].toFixed(1)}, ${RAIN.NEAR[1].toFixed(1)}, d)
            * max(own / wide, ${RAIN.FAINT.toFixed(2)}) * (1.0 - smoothstep(box * 0.5, box * 0.8, d)) * (0.4 + 0.6 * position.y);
          gl_Position = vA > 0.0 ? projectionMatrix * viewMatrix * vec4(wp, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: 'uniform vec3 color; uniform vec4 wetP; varying float vA; varying vec2 vFl; void main() { gl_FragColor = wetP.w > 0.5 ? vec4(mix(color, vec3(1.0), 0.45), vA * (1.0 - smoothstep(0.55, 1.2, length(vFl)))) : vec4(color, vA);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.visible = false; this.mesh.name = 'rain';
    const size = new THREE.Vector2(); this.mesh.onBeforeRender = (r) => { const t = r.getRenderTarget(); this.mat.uniforms.high.value = t ? t.height : r.getDrawingBufferSize(size).y; };
    scene.add(this.mesh);
  }
  // p: camera position; sky: the horizon colour (rain is lit by the sky, a little brighter); n: drops for the quality
  // box: the cube's size for it; look: which way the camera looks; dt: s since the last frame
  update(p, sky, n = RAIN.N.medium, box = RAIN.BOX, look = null, dt = 0) {
    this.mesh.visible = WET[1] > 0; this.box.value = box;
    // how fast the camera goes, eased; a jump to somewhere else is no speed
    if (dt > 0) { const s = _m.subVectors(p, this.was).divideScalar(dt), v = s.length(); if (!(v < 60)) s.set(0, 0, 0); else if (v > RAIN.MOVE) s.multiplyScalar(RAIN.MOVE / v); this.move.lerp(s, 1 - Math.exp(-dt * 6)); } this.was.copy(p);
    this.mesh.geometry.instanceCount = Math.min(n, this.n);
    if (!this.mesh.visible) return;
    this.cam.copy(p); if (look) this.cam.addScaledVector(look, box * RAIN.AHEAD);
    if (sky) this.mat.uniforms.color.value.copy(sky).multiplyScalar(1.15);
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mat.dispose(); }
}
const _m = new THREE.Vector3();

// Where drops hit the ground before you: a tiny crown that spreads and is gone in a fifth of a second
export const DRIPS = { N: { low: 70, medium: 130, high: 220 }, LIFE: 0.2, NEAR: 1.6, FAR: 15, WIDE: 0.62, SIZE: 0.05, ALPHA: 0.42 };
// where the k-th of them lands: [m ahead, m to the right], more of them close by; u, v: draws 0 .. 1
export const dripAt = (u, v) => { const d = DRIPS.NEAR + (DRIPS.FAR - DRIPS.NEAR) * u ** 1.5; return [d, (v * 2 - 1) * d * DRIPS.WIDE]; };
export class Drips {
  constructor(scene, n = DRIPS.N.high) {
    this.n = n; this.age = new Float32Array(n).map((_, i) => ((i * 0.618) % 1) * DRIPS.LIFE); this.pos = new Float32Array(n * 3).fill(1e6);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('age', new THREE.BufferAttribute(this.age, 1));
    for (const a of Object.values(g.attributes)) a.setUsage(THREE.DynamicDrawUsage);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { color: { value: new THREE.Color(0.75, 0.78, 0.82) }, high: { value: 720 } },
      vertexShader: `attribute float age; uniform float high; varying float vT; varying vec3 vS;
        void main() { vS = fract(position.xzx * vec3(7.3, 5.9, 3.1)); vT = age / ${DRIPS.LIFE.toFixed(2)}; vec4 v = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = clamp(${DRIPS.SIZE.toFixed(3)} * (0.5 + vT) * projectionMatrix[1][1] * high / max(-v.z, 0.1), 2.0, 64.0); }`,
      // seen from the side: a few drops thrown up, no two splashes alike, and the thin ring they leave, flat on the ground
      fragmentShader: `uniform vec3 color; varying float vT; varying vec3 vS;
        float fleck(vec2 p, float x, float top) { float up = 4.0 * vT * (1.0 - vT) * top; return 1.0 - smoothstep(0.05, 0.13, length((p - vec2(x * (0.4 + vT), up - 0.6)) * vec2(1.0, 0.55))); }
        void main() {
          vec2 p = vec2(gl_PointCoord.x * 2.0 - 1.0, 1.0 - gl_PointCoord.y * 2.0); float r = 0.15 + 0.7 * vT;
          float ring = 1.0 - smoothstep(0.03, 0.14, abs(length(p * vec2(1.0, 3.4) + vec2(0.0, 2.3)) - r));
          float drops = max(fleck(p, vS.x * 0.9 - 0.7, 0.5 + vS.y), max(fleck(p, vS.y * 0.6 - 0.1, 0.7 + vS.z * 0.7), fleck(p, 0.2 + vS.z * 0.5, 0.3 + vS.x * 0.8)));
          float a = max(ring * 0.4 * (1.0 - vT), drops * (1.0 - vT * 0.6)) * ${DRIPS.ALPHA.toFixed(2)}; if (a < 0.02) discard; gl_FragColor = vec4(color, a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 3; this.points.visible = false; this.points.name = 'drips';
    const size = new THREE.Vector2(); this.points.onBeforeRender = (r) => { const t = r.getRenderTarget(); this.mat.uniforms.high.value = t ? t.height : r.getDrawingBufferSize(size).y; };
    scene.add(this.points);
  }
  // p, look: the camera; ground(x, z): what the drops fall on (NaN: nothing there yet); sky: the haze's colour
  update(dt, p, look, ground, sky, n = this.n) {
    const on = WET[1] > 0 && !snowing(); this.points.visible = on; if (!on) return; n = Math.min(n, this.n); this.points.geometry.setDrawRange(0, n);
    const l = Math.hypot(look.x, look.z) || 1, fx = look.x / l, fz = look.z / l;
    for (let i = 0; i < n; i++) {
      if ((this.age[i] += dt) < DRIPS.LIFE) continue;
      this.age[i] = this.age[i] < 2 * DRIPS.LIFE ? this.age[i] - DRIPS.LIFE : Math.random() * DRIPS.LIFE;
      const [a, b] = dripAt(Math.random(), Math.random()), x = p.x + fx * a - fz * b, z = p.z + fz * a + fx * b, y = Math.random() < WET[1] ? ground(x, z) : NaN;
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = Number.isFinite(y) ? y + 0.02 : 1e6; this.pos[i * 3 + 2] = z;
    }
    if (sky) this.mat.uniforms.color.value.copy(sky).multiplyScalar(1.2);
    this.points.geometry.attributes.position.needsUpdate = this.points.geometry.attributes.age.needsUpdate = true;
  }
}
