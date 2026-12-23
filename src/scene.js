// Renderer, sky, light and fog.
import * as THREE from '../vendor/three.module.min.js';
import { setWeather } from './rain.js';
import { setClouds, driftClouds } from './cloudshade.js';
import { MIST, MIST_P, MIST_GLSL, setMist } from './mist.js';
import { installTerrainShade } from './terrainshade.js';
installTerrainShade();   // after the cloud shadows: it hooks in beside them
import { installTreeShade } from './treeshade.js';
installTreeShade();      // after the terrain shadows: trees' shadows and the canopy's shade over the forest floor
import { installLamp, LAMP_P, STAR_GLSL, MOON_GLSL } from './night.js';
installLamp();           // the helmet lamp at night, on every lit material
import { FARV } from './farview.js';

// Aerial perspective: haze builds linearly with distance (exp, not exp2), so ridges a few km away already
// turn pale and blue while the trail stays crisp. The air thins with height (scale height HAZE.H): a sight line
// climbing to a far summit crosses less haze than one at the eye's level, one dropping into a valley more, as
// real haze sits in the valleys. With no far view the haze closes at HAZE_EDGE (14 km), where the nearer backdrop
// ends; with the far view (src/farview.js) the edge moves out to 50-70 km. One shared uniform (hazeParams: edge,
// scale height) reaches every built-in material by reference, as the cloud shadows do.
export const HAZE_EDGE = 14000;
// H: scale height (m). VALLEY: the haze's reference level sits this far under the ride's start (the valley floor,
// roughly): at the eye the air is exp(-(eye - base) / H) as thick, within A_LO..A_HI, so a summit view is clearer
// than one from the valley. LO/HI clamp the sight line's own climb/drop factor.
export const HAZE = { H: 2000, VALLEY: 1000, A_LO: 0.5, A_HI: 1.6, LO: 0.2, HI: 2.5 };
// edge (m), scale height (m), base height (m; 0 = none: eye-level air everywhere), unused
export const HAZE_P = new Float32Array([HAZE_EDGE, HAZE.H, 0, 0]);
// how many windows are lit (0 bright day .. 1 dusk): building facades read it (src/buildings.js)
export const windowLight = { value: 0 };
// The sun's glow in the sky (forward scattering round the sun) and the same glow in the haze, so far ridges
// toward the sun fade into a bright sky instead of standing out as dark cut-outs. s: cos(angle to the sun).
export const SUN_GLOW = 'vec3(1.0, 0.85, 0.6) * (pow(s, 12.0) * 0.18 + pow(s, 3.0) * 0.06)';
// world direction toward the sun (xyz), glow on (w): set with the light
export const HAZE_SUN = new Float32Array([0, 1, 0, 1]);
// light shafts' strength for the current light preset (src/post.js reads it): sunbeams through trees and over ridges
export const RAYS = new Float32Array([0]);
// The sky round the horizon is not the same colour all the way round when the sun is low: toward the sun it is
// brighter and warmer, away from it darker and bluer (the light there crossed more air; at dusk the earth's own
// shadow rises there), and at dusk a pink band (the Belt of Venus) sits a few degrees above that shadow. A
// colour multiplier by view direction d and sun direction sn, 1 when the sun is high. Shared by the sky and the
// haze, so a far ridge fades into exactly the sky behind it, whichever way you look. JS twin: skyAz().
export const SKY_AZ = { LOW: [0.45, 0.05], BAND: 0.25, FLOOR: 0.55, WARM: [1.12, 1.0, 0.86], COOL: [0.8, 0.86, 1.02], DUSK: [0.14, 0.04], BELT: [0.02, 0.08, 0.12, 0.32], PINK: [1.22, 0.92, 1.02], BELT_K: 1 };
const v3 = (a) => `vec3(${a.map((x) => x.toFixed(3)).join(', ')})`;
export const SKY_AZ_GLSL = `
vec3 skyAz(vec3 d, vec3 sn) {
  float low = smoothstep(${SKY_AZ.LOW[0].toFixed(3)}, ${SKY_AZ.LOW[1].toFixed(3)}, sn.y);
  if (low <= 0.0) return vec3(1.0);
  float c = dot(normalize(d.xz + vec2(1e-6, 0.0)), normalize(sn.xz + vec2(1e-6, 0.0)));   // 1 toward the sun's azimuth, -1 away
  // strongest along the horizon, and over the whole sky less so (fading to nothing at the zenith, where every
  // azimuth meets)
  float band = max(1.0 - smoothstep(0.0, ${SKY_AZ.BAND.toFixed(3)}, abs(d.y)), ${SKY_AZ.FLOOR.toFixed(3)} * length(d.xz));
  vec3 m = mix(vec3(1.0), mix(${v3(SKY_AZ.COOL)}, ${v3(SKY_AZ.WARM)}, 0.5 + 0.5 * c), low * band);
  float dusk = smoothstep(${SKY_AZ.DUSK[0].toFixed(3)}, ${SKY_AZ.DUSK[1].toFixed(3)}, sn.y);
  float belt = smoothstep(${SKY_AZ.BELT[0].toFixed(3)}, ${SKY_AZ.BELT[1].toFixed(3)}, d.y) * (1.0 - smoothstep(${SKY_AZ.BELT[2].toFixed(3)}, ${SKY_AZ.BELT[3].toFixed(3)}, d.y)) * max(-c, 0.0);
  return m * mix(vec3(1.0), ${v3(SKY_AZ.PINK)}, dusk * belt * ${SKY_AZ.BELT_K.toFixed(3)});
}`;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// JS twin of skyAz: d, sn unit [x, y, z]; returns the [r, g, b] multiplier
export function skyAz(d, sn) {
  const low = sstep(SKY_AZ.LOW[0], SKY_AZ.LOW[1], sn[1]);
  if (low <= 0) return [1, 1, 1];
  const dl = Math.hypot(d[0] + 1e-6, d[2]), sl = Math.hypot(sn[0] + 1e-6, sn[2]), c = ((d[0] + 1e-6) * (sn[0] + 1e-6) + d[2] * sn[2]) / (dl * sl);
  const band = Math.max(1 - sstep(0, SKY_AZ.BAND, Math.abs(d[1])), SKY_AZ.FLOOR * Math.hypot(d[0], d[2])), t = 0.5 + 0.5 * c, w = low * band;
  const dusk = sstep(SKY_AZ.DUSK[0], SKY_AZ.DUSK[1], sn[1]);
  const belt = sstep(SKY_AZ.BELT[0], SKY_AZ.BELT[1], d[1]) * (1 - sstep(SKY_AZ.BELT[2], SKY_AZ.BELT[3], d[1])) * Math.max(-c, 0);
  return [0, 1, 2].map((k) => (1 + (SKY_AZ.COOL[k] + (SKY_AZ.WARM[k] - SKY_AZ.COOL[k]) * t - 1) * w) * (1 + (SKY_AZ.PINK[k] - 1) * dusk * belt * SKY_AZ.BELT_K));
}
if (!THREE.ShaderChunk.fog_vertex.includes('vFogV')) {
  THREE.ShaderChunk.fog_pars_vertex += '\n#ifdef USE_FOG\n\tvarying vec3 vFogV;\n#endif';
  // the vertex's offset from the eye in world axes (view matrix is rigid: R^T of the view-space position)
  THREE.ShaderChunk.fog_vertex += '\n#ifdef USE_FOG\n\tvFogV = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;\n#endif';
  THREE.ShaderChunk.fog_pars_fragment += '\n#ifdef USE_FOG\n\tvarying vec3 vFogV;\n\tuniform vec4 hazeParams;\n\tuniform vec4 hazeSun;\n' + SKY_AZ_GLSL + MIST_GLSL + '\n#endif';
  for (const k of ['basic', 'lambert', 'phong', 'standard', 'physical', 'toon', 'matcap', 'points', 'sprite', 'dashed']) {
    if (!THREE.ShaderLib[k]) continue;
    THREE.ShaderLib[k].uniforms.hazeParams = { value: HAZE_P }; THREE.ShaderLib[k].uniforms.hazeSun = { value: HAZE_SUN }; THREE.ShaderLib[k].uniforms.mistP = { value: MIST_P };
  }
}
// draw order: the sky (and the far view) after every solid thing in front of it; SPLIT: the near scene's share of the depth range
const LAST = 0.9, SPLIT = 0.95;
export const HAZE_SEEN = 0.0013;   // shares of haze or mist too thin to see are not worked out
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  vec3 hzColor = fogColor;
  #ifdef FOG_EXP2
    float hzEdge = hazeParams.x > 0.0 ? hazeParams.x : ${HAZE_EDGE}.0;
    float hzK = hazeParams.y > 0.0 ? vFogV.y / hazeParams.y : 0.0;
    float hzF = abs(hzK) < 1e-3 ? 1.0 - 0.5 * hzK : (1.0 - exp(-hzK)) / hzK;
    hzF = clamp(hzF, ${HAZE.LO.toFixed(2)}, ${HAZE.HI.toFixed(2)});
    if (hazeParams.z != 0.0) hzF *= clamp(exp((hazeParams.z - cameraPosition.y) / hazeParams.y), ${HAZE.A_LO.toFixed(2)}, ${HAZE.A_HI.toFixed(2)});
    float fogFactor = 1.0 - exp(-fogDensity * 1.9 * vFogDepth * hzF);
    fogFactor = max(fogFactor * 0.92, smoothstep(hzEdge * 0.62, hzEdge, vFogDepth));
    // valley mist (src/mist.js): a brighter layer pooled in the low ground
    float mistK = 1.0 - exp(-mistDepth(cameraPosition, vFogV));
    // near the eye the air is clear (under a third of one display step): most of a forest's pixels stop here
    if (max(fogFactor, mistK) > ${HAZE_SEEN}) {
      // the haze lit by the sun behind it: the sky's glow, added the way the sky adds it (in display colour)
      if (hazeSun.w > 0.0) {
        vec3 hzD = normalize(vFogV);
        float s = max(dot(hzD, hazeSun.xyz), 0.0);
        hzColor = pow(pow(max(fogColor, 0.0), vec3(1.0 / 2.2)) * skyAz(hzD, hazeSun.xyz) + hazeSun.w * ${SUN_GLOW}, vec3(2.2));
      }
      gl_FragColor.rgb = mix(gl_FragColor.rgb, hzColor, fogFactor);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, hzColor * ${MIST.GLOW.toFixed(2)}, mistK);
    }
  #else
    gl_FragColor.rgb = mix(gl_FragColor.rgb, hzColor, smoothstep(fogNear, fogFar, vFogDepth));
  #endif
#endif`;
// JS twin of the haze above, for tests: depth (m, view space), dh = fragment height - eye height (m)
// above: eye height over the haze base (null: no base, eye-level air)
export function hazeAt(depth, dh, density, edge = HAZE_EDGE, above = null, H = HAZE.H) {
  const k = dh / H;
  let f = Math.abs(k) < 1e-3 ? 1 - 0.5 * k : (1 - Math.exp(-k)) / k;
  f = Math.min(HAZE.HI, Math.max(HAZE.LO, f));
  if (above != null) f *= Math.min(HAZE.A_HI, Math.max(HAZE.A_LO, Math.exp(-above / H)));
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return Math.max((1 - Math.exp(-density * 1.9 * depth * f)) * 0.92, ss(edge * 0.62, edge, depth));
}
// the haze edge, eased by the caller (src/farview.js easeEdge)
export function setHazeEdge(m) { HAZE_P[0] = m; }
// the haze's reference level for this place (0: none). Kept off exactly 0 so a sea-level base still counts.
export function setHazeBase(h) { HAZE_P[2] = h == null ? 0 : h || 0.01; }

// Vertical field of view: narrower than before (wide angles stretch everything near the screen edges),
// and capped so the horizontal view never passes ~92 degrees on wide or ultra-wide screens.
export function baseFov(aspect) {
  const v = aspect < 1 ? 68 : 56;
  const capV = (2 * Math.atan(Math.tan((92 * Math.PI) / 360) / Math.max(0.3, aspect)) * 180) / Math.PI;
  return Math.min(v, capV);
}

// Light presets: sun direction/colour/strength, sky, fog density, sky-light, exposure.
// mist: valley mist [density at its floor (1/m), thickness (m)] (src/mist.js): none on a clear day, light at golden
// hour and dusk (cooling air), more under cloud, most in rain (visibility in it ~1 km).
export const LIGHTS = {
  day: { dir: [-0.45, 0.62, 0.64], sun: '#fff1dc', si: 1.55, zen: '#3a5e9d', hor: '#c9d7e0', fog: 0.000045, hs: '#dfe9f3', hg: '#5b5040', hi: 1.25, exp: 1.05, cloud: 0.55, lit: 0, rays: 0.22, disc: 1 },
  golden: { dir: [-0.78, 0.2, 0.6], sun: '#ffb26b', si: 1.9, zen: '#405683', hor: '#eaa276', fog: 0.00006, hs: '#ffd9b3', hg: '#4a3a2c', hi: 0.95, exp: 1.12, cloud: 0.45, lit: 0.3, rays: 0.6, mist: [0.0009, 90], disc: 1 },
  overcast: { dir: [-0.3, 0.85, 0.42], sun: '#e8eef2', si: 0.55, zen: '#8d9aa6', hor: '#c4ccd2', fog: 0.00011, hs: '#e6ecf0', hg: '#5d5a52', hi: 1.75, exp: 1.0, cloud: 1.0, lit: 0.2, mist: [0.0016, 110], disc: 1 },
  // rain: low cloud, flat light, short visibility, wet ground and falling rain (wet/rain: see src/rain.js)
  rain: { dir: [-0.25, 0.9, 0.35], sun: '#d9e0e6', si: 0.32, zen: '#68747f', hor: '#a1a9b0', fog: 0.00024, hs: '#cdd5dc', hg: '#45433e', hi: 1.6, exp: 1.05, cloud: 1.0, lit: 0.45, wet: 1, rain: 1, mist: [0.003, 140], disc: 1 },
  // dusk: the sun is on the summits and the trail lies in the shade, lit by a sky that is still bright, with the helmet lamp on
  dusk: { dir: [0.7, 0.07, 0.7], sun: '#ff8a5c', si: 1.1, zen: '#2c3b68', hor: '#d07a60', fog: 0.00008, hs: '#9fb0d6', hg: '#3a322c', hi: 1.3, exp: 1.42, cloud: 0.35, lit: 1, rays: 0.38, mist: [0.0012, 80], disc: 1, lamp: 0.42 },
  // night (src/night.js): moonlight (a full moon, high; Live uses the real one), stars, the town's windows lit,
  // and the rider's helmet lamp (lamp: its strength, 0..1). night: the sky's night look (moon disc, dark clouds)
  night: { dir: [0.42, 0.62, 0.66], sun: '#a9bde6', si: 0.3, zen: '#0c1633', hor: '#232c48', fog: 0.00007, hs: '#6079b0', hg: '#1c1d26', hi: 0.62, exp: 1.45, cloud: 0.3, lit: 1, rays: 0, mist: [0.0012, 80], disc: 1, night: 1, stars: 1, lamp: 1, phase: [1, 1] },
};
// how much light falls on the land in a preset, against a clear day (sun x its share + sky x its share), 0.1..1
export function lightLevelOf(L) {
  const D = LIGHTS.day, v = (L.si * 0.45 + L.hi * 0.55) / (D.si * 0.45 + D.hi * 0.55);
  return Math.max(0.1, Math.min(1, v));
}
export function createScene(canvas, { antialias = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias, powerPreference: 'high-performance', stencil: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(64, 1, 0.3, 60000);
  camera.rotation.order = 'YXZ';

  // late-afternoon sun from the south-west
  const sunDir = new THREE.Vector3(-0.45, 0.62, 0.64).normalize();
  const horizon = new THREE.Color('#c9d7e0'), zenith = new THREE.Color('#3a5e9d');
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50000, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { zenith: { value: zenith }, horizon: { value: horizon }, sun: { value: sunDir }, cloud: { value: 0.55 }, time: { value: 0 }, post: { value: 0 }, disc: { value: 1 }, night: { value: 0 }, stars: { value: 0 }, phase: { value: new THREE.Vector2(1, 1) } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
    // gradient sky, sun disc + soft glow, and a thin drifting cloud layer (fbm noise projected onto a dome)
    fragmentShader: `uniform vec3 zenith; uniform vec3 horizon; uniform vec3 sun; uniform float cloud; uniform float time; uniform float post; uniform float disc; uniform float night; uniform float stars; uniform vec2 phase; varying vec3 vDir;
      float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0, 1.0)), f.x), f.y); }
      float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * n2(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
      ${SKY_AZ_GLSL}
      ${STAR_GLSL}
      ${MOON_GLSL}
      void main(){ vec3 d = normalize(vDir); float h = max(d.y, 0.0); vec3 az = skyAz(d, sun);
        // the sky composes in display colour; the uniforms are linear (three converts the preset hex codes), so
        // take them back to display first. (They were once used as is, and squaring the gamma made every
        // saturated sky garish: a pure red dusk with a black zenith, and a horizon that didn't match the haze.)
        vec3 hor = pow(max(horizon, 0.0), vec3(1.0 / 2.2)), zen = pow(max(zenith, 0.0), vec3(1.0 / 2.2));
        vec3 c = mix(hor, zen, pow(h, 0.55)) * az;
        float s = max(dot(d, sun), 0.0);
        // the sun (a bright disc and its glow), or at night the moon: small, sharp, cool white, a faint halo
        if (disc > 0.0 && night < 1.0) c += disc * (1.0 - night) * (vec3(1.0,0.85,0.6) * pow(s, 900.0) * 6.0 + ${SUN_GLOW});
        // the stars and the Milky Way (clouds drift over them)
        if (stars > 0.0 && d.y > 0.0) c += stars * (starField(d, time) + milkyWay(d) * vec3(0.75, 0.82, 1.0) * (0.5 + fbm(d.xz * 7.0)));
        if (disc > 0.0 && night > 0.0) c = moonOver(c, d, sun, phase, disc * night);
        if (d.y > 0.0 && cloud > 0.0) {
          vec2 uv = d.xz / (d.y + 0.12) * 0.9 + vec2(time * 0.004, time * 0.002);
          float n = fbm(uv); float k = smoothstep(0.58 - cloud * 0.2, 0.88, n) * smoothstep(0.0, 0.1, d.y);
          vec3 lit = mix(hor * 1.08, vec3(1.0, 0.96, 0.9), 0.55 + 0.45 * pow(s, 3.0)) * az;   // clouds away from a low sun: cooler too
          lit *= 1.0 - night * 0.82;                                                         // at night: dark shapes on the stars
          c = mix(c, mix(lit, lit * 0.74, smoothstep(0.66, 1.0, n)), k * 0.8);
        }
        if (d.y < 0.0) c = mix(hor, hor * 0.8, min(1.0, -d.y * 4.0)) * az;
        // the post pass tone-maps and sRGB-encodes everything; the sky was tuned as display colour, so hand it over
        // in the same linear space as the rest of the frame (the 1.18 offsets the tone curve's dimming)
        if (post > 0.5) c = pow(max(c, 0.0), vec3(2.2)) * 1.18;
        gl_FragColor = vec4(c, 1.0); }`,
  }));
  sky.frustumCulled = false; sky.renderOrder = LAST;   // its clouds and stars cost a lot per pixel: only where nothing stands before it
  scene.add(sky);
  scene.fog = new THREE.FogExp2(horizon.clone(), 0.000045);
  scene.background = horizon.clone();

  const hemi = new THREE.HemisphereLight('#dfe9f3', '#5b5040', 1.25);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1dc', 1.55);
  sun.position.copy(sunDir).multiplyScalar(80);
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera; sc.left = -14; sc.right = 14; sc.top = 14; sc.bottom = -14; sc.near = 1; sc.far = 200;
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

  // The far view's own pass (src/farview.js): the sky and the far mountain ring, drawn with a camera whose near
  // plane is 1 km (depth stays exact out to 250 km), lit by twins of the main lights. The main scene is nearer
  // along any sight line (the far ring has a hole under it), so it has the front of the depth range (up to SPLIT)
  // and the far view the rest. The far view is drawn from inside the main scene's pass, by a gate object after its
  // last solid thing and before its first see-through one: in a forest most of it is behind trees and never shaded.
  const farScene = new THREE.Scene(); farScene.fog = scene.fog;
  const farCam = new THREE.PerspectiveCamera(64, 1, FARV.NEAR, FARV.FAR);
  farCam.matrixAutoUpdate = false; farCam.matrixWorldAutoUpdate = false;
  const farSky = new THREE.Mesh(sky.geometry, sky.material); farSky.frustumCulled = false; farSky.renderOrder = LAST;
  const farHemi = new THREE.HemisphereLight(), farSun = new THREE.DirectionalLight();
  farScene.add(farSky, farHemi, farSun, farSun.target);
  const gl = renderer.getContext();
  const gate = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, fog: false }));
  gate.name = 'farGate'; gate.frustumCulled = false; gate.renderOrder = LAST; gate.visible = false; gate.matrixAutoUpdate = false;
  gate.onBeforeRender = () => {
    if (!gate.visible) return;
    gl.depthRange(SPLIT, 1); renderer.render(farScene, farCam); gl.depthRange(0, SPLIT);
  };
  scene.add(gate);
  // draw the frame into target (null: the screen). farRoot: the world's far ring (drawn only when it's ready)
  function draw(target, farRoot) {
    renderer.setRenderTarget(target);
    if (!farRoot || !farRoot.visible || !farRoot.children.length) { renderer.render(scene, camera); return false; }
    if (farRoot.parent !== farScene) farScene.add(farRoot);
    camera.updateMatrixWorld();
    farCam.matrixWorld.copy(camera.matrixWorld); farCam.matrixWorldInverse.copy(camera.matrixWorldInverse);
    if (farCam.fov !== camera.fov || farCam.aspect !== camera.aspect || farCam.zoom !== camera.zoom || farCam.view !== camera.view) {
      farCam.fov = camera.fov; farCam.aspect = camera.aspect; farCam.zoom = camera.zoom; farCam.view = camera.view; farCam.updateProjectionMatrix();
    }
    farSky.position.copy(sky.position); farSky.updateMatrixWorld();
    farHemi.color.copy(hemi.color); farHemi.groundColor.copy(hemi.groundColor); farHemi.intensity = hemi.intensity;
    farSun.color.copy(sun.color); farSun.intensity = sun.intensity; farSun.position.copy(sunDir); farSun.target.position.set(0, 0, 0);
    const ac = renderer.autoClear, bg = scene.background;
    renderer.autoClear = false; renderer.clear();
    sky.visible = false; scene.background = null; gate.visible = true;
    gl.depthRange(0, SPLIT);
    renderer.render(scene, camera);
    gl.depthRange(0, 1);
    gate.visible = false; sky.visible = true; scene.background = bg; renderer.autoClear = ac;
    return true;
  }


  let cloudSky = 0.55, cloudsOn = true, lightName = 'day', lampLevel = 0, lightLevel = 1, baseExp = 1.05, eyeK = 1;
  // name: a preset; custom: a preset-like object (Live light, src/live.js) with name the nearest preset
  function setLight(name, custom = null) {
    const L = custom || LIGHTS[name] || LIGHTS.day;
    lightName = LIGHTS[name] ? name : 'day';
    sunDir.set(...L.dir).normalize();
    HAZE_SUN[0] = sunDir.x; HAZE_SUN[1] = sunDir.y; HAZE_SUN[2] = sunDir.z;
    sun.color.set(L.sun); sun.intensity = L.si;
    zenith.set(L.zen); horizon.set(L.hor);
    scene.fog.color.set(L.hor); scene.fog.density = L.fog; scene.background.set(L.hor);
    hemi.color.set(L.hs); hemi.groundColor.set(L.hg); hemi.intensity = L.hi;
    baseExp = L.exp; renderer.toneMappingExposure = baseExp * eyeK;
    sky.material.uniforms.cloud.value = L.cloud ?? 0.5;
    cloudSky = L.cloud ?? 0.5; setClouds(cloudSky, cloudsOn);
    windowLight.value = L.lit || 0;
    setWeather(L.wet || 0, L.rain || 0);
    setMist(...(L.mist || [0, 100]));
    RAYS[0] = L.rays || 0;
    const u = sky.material.uniforms;
    u.disc.value = L.disc ?? 1; u.night.value = L.night || 0; u.stars.value = L.stars || 0; u.phase.value.set(...(L.phase || [1, 1]));
    HAZE_SUN[3] = (L.disc ?? 1) * (1 - 0.85 * (L.night || 0));   // the haze's glow round a low sun; barely any round the moon
    lampLevel = L.lamp || 0; if (!lampLevel) LAMP_P[3] = 0;
    lightLevel = lightLevelOf(L);
  }

  return {
    renderer, scene, camera, sky, sun, sunDir, hemi, setLight, LIGHTS, draw, farScene, farCam,
    // the eye's adjustment to the shade (src/eye.js), on top of the preset's exposure
    setEye(k) { eyeK = k; renderer.toneMappingExposure = baseExp * k; },
    get light() { return lightName; },
    get sharp() { return cloudSky >= 1 ? 0.45 : 1; },   // how clear the shadows' edges are: under full cloud there is hardly one
    get lamp() { return lampLevel; },     // the helmet lamp's strength in this light (0: off)
    get level() { return lightLevel; },   // how much light there is (1 a clear day): for unlit effects such as dust
    setShadows(on) { renderer.shadowMap.enabled = on; sun.castShadow = on; },
    // cloud shadows drift with the wind; on: the quality has them (not on Low)
    drift(dt, on) { if (on !== cloudsOn) { cloudsOn = on; setClouds(cloudSky, on); } driftClouds(dt); },
    follow(p) { sky.material.uniforms.time.value = performance.now() / 1000; sky.position.set(p.x, 0, p.z); sun.target.position.set(p.x, p.y, p.z); sun.position.set(p.x + sunDir.x * 80, p.y + sunDir.y * 80, p.z + sunDir.z * 80); },
    resize(dprCap) {
      const w = innerWidth, h = innerHeight;
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprCap));
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.fov = baseFov(w / h); camera.updateProjectionMatrix();
    },
  };
}
