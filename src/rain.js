// Rain: falling rain around the camera, wet ground and trails, puddles in the ruts, rings on puddles and lakes,
// mud instead of dust. The weather comes with the light preset (LIGHTS.rain in scene.js sets WET).
//
// WET is one Float32Array shared by reference with every material that reads it (a ShaderLib-style
// { value: number } would be copied into each material when it compiles and never change again).
import * as THREE from '../vendor/three.module.min.js';

export const RAIN = {
  BOX: 34,              // m: the cube of rain kept centred on the camera
  N: { low: 1400, medium: 3200, high: 6000 },   // drops in the cube by quality (one draw call)
  FALL: 8.5,            // m/s: a ~2 mm raindrop's terminal speed
  SHUTTER: 0.045,       // s: streak length = how far a drop falls in this time (≈ 0.4 m, what a camera sees)
  WIDTH: 0.007,         // m: half-width of a streak
  WIND: [1.4, 0.5],     // m/s drift (x, z): rain slants a little
  NEAR: [0.6, 2.2],     // m: drops closer than this fade (they'd fill the screen)
  ALPHA: 0.26,
  DARK: 0.6,            // wet soil and rock reflect ~60% of the light dry ground does
  SHEEN: 0.14,          // the water film's sky reflection on flat wet ground, at most (Schlick, F0 0.02)
  PUDDLE: [0.56, 0.72],   // noise band where the ruts hold standing water
  RINGS: 1.6,           // raindrop rings per second per cell
};

export const WET = new Float32Array([0, 0, 0, 0]);      // [wetness 0..1, rain 0..1, time (s), 0]
export const WET_U = { value: WET };
export function setWeather(wet = 0, rain = 0) { WET[0] = wet; WET[1] = rain; }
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
export const kickup = (wet) => (wet > 0.5 ? MUD : DUST);

// ---------- GLSL ----------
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
  vec3 wetSky = fogColor;
  #else
  vec3 wetSky = vec3(0.55, 0.6, 0.65);
  #endif
`;

// Make any lit material get wet: darker albedo (k: wet/dry albedo, 1 = no change) and a water film that mirrors
// the sky on its flatter faces (sheen: strength; smooth asphalt and roofs shine more than soil). Chains onto
// the material's own onBeforeCompile and keeps its program key apart.
export function wetten(m, k = RAIN.DARK, sheen = RAIN.SHEEN) {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  const base = prevKey && prevKey !== THREE.Material.prototype.customProgramCacheKey ? prevKey.call(m) : prev ? prev.toString() : '';
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r);
    (sh.uniforms = sh.uniforms || {}).wetP = WET_U;
    // darkened after the material's own colour code (which may set diffuseColor outright after color_fragment)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + WET_PARS)
      .replace('#include <alphamap_fragment>', `diffuseColor.rgb *= 1.0 - ${(1 - k).toFixed(2)} * wetP.x;\n  #include <alphamap_fragment>`)
      .replace('#include <opaque_fragment>', WET_SKY + `
  if (wetP.x > 0.0) {
    float wetFlatG = smoothstep(0.7, 0.95, (vec4(normal, 0.0) * viewMatrix).y);
    outgoingLight = mix(outgoingLight, wetSky, wetP.x * wetFlatG * ${sheen.toFixed(2)} * wetFres(dot(normal, normalize(vViewPosition))));
  }
  #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `${base}|wet${k}/${sheen}`;
  m.userData.wet = { k, sheen };
  return m;
}
// how wet things look, by surface (wet/dry albedo, sheen)
export const WET_LOOK = { soil: [RAIN.DARK, RAIN.SHEEN], rock: [0.68, 0.2], wood: [0.62, 0.1], asphalt: [0.55, 0.45], roof: [0.75, 0.35], wall: [0.85, 0.05] };
export const wettenAs = (m, kind) => wetten(m, ...WET_LOOK[kind]);

// ---------- three.js: the rain itself ----------
// One instanced quad per drop. The vertex shader moves each drop (time, wind), wraps it into the cube round the
// camera and turns it into a thin streak facing the camera, so the CPU does nothing per drop per frame.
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
    this.cam = new THREE.Vector3();
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,   // a streak faces either way
      uniforms: { wetP: WET_U, camP: { value: this.cam }, color: { value: new THREE.Color(0.75, 0.78, 0.82) } },
      vertexShader: `
        uniform vec4 wetP; uniform vec3 camP; attribute vec4 seed; varying float vA;
        void main() {
          float box = ${RAIN.BOX.toFixed(1)};
          vec3 vel = vec3(${RAIN.WIND[0].toFixed(2)}, ${(-RAIN.FALL).toFixed(2)}, ${RAIN.WIND[1].toFixed(2)}) * (0.85 + seed.w * 0.3);
          vec3 p = seed.xyz * box + vel * wetP.z;
          p = camP + mod(p - camP + box * 0.5, box) - box * 0.5;
          vec3 toCam = cameraPosition - p; float d = length(toCam);
          vec3 side = normalize(cross(normalize(vel), toCam / max(d, 1e-3))) * ${RAIN.WIDTH.toFixed(4)} * (1.0 + d * 0.02);
          vec3 wp = p - vel * ${RAIN.SHUTTER.toFixed(3)} * position.y + side * position.x;
          vA = ${RAIN.ALPHA.toFixed(2)} * step(seed.w, wetP.y) * smoothstep(${RAIN.NEAR[0].toFixed(1)}, ${RAIN.NEAR[1].toFixed(1)}, d)
            * (1.0 - smoothstep(box * 0.3, box * 0.5, d)) * (0.4 + 0.6 * position.y);
          gl_Position = vA > 0.0 ? projectionMatrix * viewMatrix * vec4(wp, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: 'uniform vec3 color; varying float vA; void main() { gl_FragColor = vec4(color, vA);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.visible = false; this.mesh.name = 'rain';
    scene.add(this.mesh);
  }
  // p: camera position; sky: the horizon colour (rain is lit by the sky, a little brighter); n: drops for the quality
  update(p, sky, n = RAIN.N.medium) {
    this.mesh.visible = WET[1] > 0;
    this.mesh.geometry.instanceCount = Math.min(n, this.n);
    if (!this.mesh.visible) return;
    this.cam.copy(p);
    if (sky) this.mat.uniforms.color.value.copy(sky).multiplyScalar(1.15);
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mat.dispose(); }
}
