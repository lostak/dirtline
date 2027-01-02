// Renderer, sky, light and fog.
import * as THREE from '../vendor/three.module.min.js';
import { asksWhy } from './ready.js';
import { setWeather } from './rain.js';
import { CLOUD_AT, setClouds, driftClouds } from './cloudshade.js';
import { CLOUD_SKY_GLSL, CLOUD_U, SKYC, fadeClouds, heaps } from './clouds.js';
import { MIST, MIST_P, MIST_GLSL, setMist } from './mist.js';
import { installTerrainShade } from './terrainshade.js';
installTerrainShade();   // after the cloud shadows: it hooks in beside them
import { installTreeShade } from './treeshade.js';
import { installHouseShade } from './houseshade.js';
import { installLightField } from './lightfield.js';
import { installLandLight } from './landlight.js';
installTreeShade(); installHouseShade(); installLightField(); installLandLight();      // after the terrain shadows: trees' shadows and the canopy's shade over the forest floor
import { installLamp, LAMP_P, MOON_GLSL } from './night.js';
import { starsFor, showStars, turnStars, MILKY_U, MILKY_GLSL } from './stars.js';
installLamp();           // the helmet lamp at night, on every lit material
import { SKY_L, SKYLIGHT, aim, fitLight, installSkyLight } from './skylight.js';
import { installSoftShadow } from './softshade.js';
import { installSpeckGuard } from './speck.js';
installSpeckGuard();     // no lit surface gives out a colour that is no number
installSoftShadow();     // the shadow map's edges widen with the way from what throws them
import { installMatter } from './matter.js';
import { installSubsurface } from './subsurface.js';
installSubsurface();     // sunlight under the skin and in the snow
installMatter();         // and what each surface makes of it: roughness, metal, how much it mirrors
installSkyLight();       // the sky's light by which way a surface faces, and the sky mirrored in what shines
import { FARV } from './farview.js';
import { SKYFIT } from './atmosphere.js';
import { clock } from './clock.js';
import { SKY_F, SKY_GLSL, Skies, means } from './sky.js';
import { HAZE_LIT_GLSL, LOOK, SKY_SHOWN_GLSL, TONE } from './look.js';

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
// KEEP: how much of a mountain always comes through where it stands above the horizon (sine KEEP_UP[0] .. [1] over it), so a
// range at the edge is a faint blue shape on the sky. Flat land goes in the haze altogether, or its end would be a line.
export const HAZE = { H: 2000, VALLEY: 1000, A_LO: 0.5, A_HI: 1.6, LO: 0.2, HI: 2.5, KEEP: 0.14, KEEP_UP: [0.004, 0.035], OVER: 0.07 };
// edge (m), scale height (m), base height (m; 0 = none: eye-level air everywhere), and what the sky is exposed with where nothing comes after it (under 0: the post pass does that; less it, how much of the sky's light)
export const HAZE_P = new Float32Array([HAZE_EDGE, HAZE.H, 0, 1.05]);
// how many windows are lit (0 bright day .. 1 dusk): building facades read it (src/buildings.js)
export const windowLight = { value: 0 };
export const nightTime = { value: 0 };   // 0 by day .. 1 by night (what blooms then: src/bloom.js)
// The sun's glow in the sky (forward scattering round the sun) and the same glow in the haze, so far ridges
// toward the sun fade into a bright sky instead of standing out as dark cut-outs. s: cos(angle to the sun).
export const SUN_GLOW = 'skyF[14] * (pow(s, 12.0) * 0.18 + pow(s, 3.0) * 0.06)';
// world direction toward the sun (xyz), glow on (w): set with the light
export const HAZE_SUN = new Float32Array([0, 1, 0, 1]);
// light shafts' strength for the current light preset (src/post.js reads it): sunbeams through trees and over ridges
export const RAYS = new Float32Array([0]);
// (the 1.18 offsets the post pass's tone curve, which dims it)
export const SKY_POST = LOOK.SKY;
if (!THREE.ShaderChunk.fog_vertex.includes('vFogV')) {
  THREE.ShaderChunk.fog_pars_vertex += '\n#ifdef USE_FOG\n\tvarying vec3 vFogV;\n#endif';
  // the vertex's offset from the eye in world axes (view matrix is rigid: R^T of the view-space position)
  THREE.ShaderChunk.fog_vertex += '\n#ifdef USE_FOG\n\tvFogV = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;\n#endif';
  THREE.ShaderChunk.fog_pars_fragment += '\n#ifdef USE_FOG\n\tvarying vec3 vFogV;\n\tuniform vec4 hazeParams;\n\tuniform vec4 hazeSun;\n' + SKY_GLSL + SKY_SHOWN_GLSL + HAZE_LIT_GLSL + MIST_GLSL + '\n#endif';
  for (const k of ['basic', 'lambert', 'phong', 'standard', 'physical', 'toon', 'matcap', 'points', 'sprite', 'dashed']) {
    if (!THREE.ShaderLib[k]) continue;
    THREE.ShaderLib[k].uniforms.hazeParams = { value: HAZE_P }; THREE.ShaderLib[k].uniforms.hazeSun = { value: HAZE_SUN }; THREE.ShaderLib[k].uniforms.mistP = { value: MIST_P };
    THREE.ShaderLib[k].uniforms.skyF = { value: SKY_F };
  }
}
// draw order: the sky (and the far view) after every solid thing in front of it; SPLIT: the near scene's share of the depth range
const LAST = 0.9; export const SPLIT = 0.95;
export const HAZE_SEEN = 0.0013;   // shares of haze or mist too thin to see are not worked out
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    vec3 hzColor = fogColor, hzMist = fogColor;
    float hzEdge = hazeParams.x > 0.0 ? hazeParams.x : ${HAZE_EDGE}.0;
    float hzK = hazeParams.y > 0.0 ? vFogV.y / hazeParams.y : 0.0;
    float hzF = abs(hzK) < 1e-3 ? 1.0 - 0.5 * hzK : (1.0 - exp(-hzK)) / hzK;
    hzF = clamp(hzF, ${HAZE.LO.toFixed(2)}, ${HAZE.HI.toFixed(2)});
    if (hazeParams.z != 0.0) hzF *= clamp(exp((hazeParams.z - cameraPosition.y) / hazeParams.y), ${HAZE.A_LO.toFixed(2)}, ${HAZE.A_HI.toFixed(2)});
    float hzT = fogDensity * 1.9 * vFogDepth * hzF, fogFactor = 1.0 - exp(-hzT), hzFar = smoothstep(hzEdge * 0.62, hzEdge, vFogDepth);
    // valley mist (src/mist.js): a brighter layer pooled in the low ground
    float mistK = 1.0 - exp(-mistDepth(cameraPosition, vFogV));
    // near the eye the air is clear (under a third of one display step): most of a forest's pixels stop here
    if (max(fogFactor, mistK) > ${HAZE_SEEN}) {
      // the sky it is seen against, made up the way the sky makes it (in display colour), with the sun's glow. The mist keeps
      // the horizon's colour: it is white of itself
      vec3 hzD = normalize(vFogV); float s = max(dot(hzD, hazeSun.xyz), 0.0);
      // the air takes out blue first and red last (src/sky.js hazeTint), so what shows through it goes blue before it goes pale
      vec3 hzC = min(max((1.0 - exp(-hzT * skyF[13])) * 0.92, hzFar), 1.0 - ${HAZE.KEEP.toFixed(2)} * smoothstep(${HAZE.KEEP_UP[0].toFixed(3)}, ${HAZE.KEEP_UP[1].toFixed(3)}, hzD.y));
      vec3 hzGlow = hazeSun.w * ${SUN_GLOW};
      // (a mountain not so far off takes the sky just over the horizon, not the deep red or the glare right on it: that is a hundred kilometres of air)
      hzColor = skyClear(vec3(hzD.x, max(hzD.y, ${HAZE.OVER.toFixed(3)} * (1.0 - hzFar)), hzD.z)) + hzGlow; if (mistK > 0.0) hzMist = skyF[12].z > 0.0 ? mix(skyLow(hzD) + hzGlow, skyClear(vec3(0.0, 0.85, 0.52)), skyF[12].z) : skyLow(hzD) + hzGlow;
      // with the post pass the frame is still linear light here, as the sky's is; without it, this is the screen (w: the exposure then)
      if (hazeParams.w > 0.0) { hzColor = skyShown(hzColor, hazeParams.w); if (mistK > 0.0) hzMist = skyShown(hzMist, hazeParams.w); }
      else { hzColor = pow(hzColor, vec3(2.2)) * (${SKY_POST.toFixed(2)} * -hazeParams.w); hzMist = pow(hzMist, vec3(2.2)) * (${SKY_POST.toFixed(2)} * -hazeParams.w); }
      // haze is light added to what comes through it (HAZE_LIT_GLSL)
      gl_FragColor.rgb = hazeLit(gl_FragColor.rgb);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeLit(hzColor), hzC);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeLit(hzMist * (skyF[12].z > 0.0 ? ${MIST.GLOW.toFixed(2)} : ${MIST.GREY.toFixed(2)})), mistK);
      gl_FragColor.rgb = hazeShown(gl_FragColor.rgb);
    }
  #else
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(fogNear, fogFar, vFogDepth));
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
  return Math.min(1 - HAZE.KEEP * ss(...HAZE.KEEP_UP, dh / Math.hypot(depth, dh)), Math.max((1 - Math.exp(-density * 1.9 * depth * f)) * 0.92, ss(edge * 0.62, edge, depth)));
}
// the haze edge, eased by the caller (src/farview.js easeEdge)
export function setHazeEdge(m) { HAZE_P[0] = m; }
// whether a post pass encodes the frame (Medium and High), or it goes straight to the screen (Low)
// exposure: what it is drawn with then
// eye: how far it is up for the shade the rider is in (src/eye.js). The sky goes up with it only in part, or it would be white over every
// forest and an evening lose its gold
export const SKY_HELD = 0.7;
let skyK = 1;   // the light's own `sky` (LIGHTS), set by setLight
export function setHazePost(on, exposure = 1.05, eye = 1) { const held = skyK * eye ** -SKY_HELD; HAZE_P[3] = on ? -held : exposure * held; SKY_L[21] = LOOK.SKY * held; }
// the haze's reference level for this place (0: none). Kept off exactly 0 so a sea-level base still counts.
export function setHazeBase(h) { HAZE_P[2] = h == null ? 0 : h || 0.01; }

// Vertical field of view: narrower than before (wide angles stretch everything near the screen edges),
// and capped so the horizontal view never passes ~92 degrees on wide or ultra-wide screens.
export const VIEW = { FOV: 0 };   // degrees the rider wants more (src/graphics.js)
export function baseFov(aspect) {
  const v = (aspect < 1 ? 68 : 56) + VIEW.FOV;
  const capV = (2 * Math.atan(Math.tan(((92 + VIEW.FOV) * Math.PI) / 360) / Math.max(0.3, aspect)) * 180) / Math.PI;
  return Math.min(v, capV);
}

// Light presets: sun direction/colour/strength, sky, fog density, sky-light, exposure.
// mid: display colour added half way up a low sun's sky. Gold mixed straight into blue comes out mauve; a real evening sky
// goes through cream and pale turquoise.
// mist: valley mist [density at its floor (1/m), thickness (m)] (src/mist.js): none on a clear day, light at golden
// hour and dusk (cooling air), more under cloud, most in rain (visibility in it ~1 km).
// up: how much more light the land gets than its aerial photo was taken in. That photo is exposed for a whole country seen from the
// air and is dark; somebody standing there, or a camera on their helmet, sees the ground in front of them. The sky, the haze and the
// clouds keep their own colours. sky: how bright those are shown: the film's curve makes any bright colour pale, and an evening's
// gold came out cream. Pale land and snow get less of it (src/eye.js Meter), or they would be white all over.
export const LIGHTS = {
  day: { dir: [-0.45, 0.62, 0.64], sun: '#fff1dc', si: 1.55, up: 1.7, sky: 0.86, zen: '#3a5e9d', hor: '#c9d7e0', fog: 0.000045, hs: '#dfe9f3', hg: '#5b5040', hi: 1.25, exp: 1.05, cloud: 0.55, lit: 0, rays: 0.22, disc: 1, air: [38, 0.369] },
  golden: { dir: [-0.78, 0.2, 0.6], sun: '#ffc687', si: 3.6, up: 1.35, sky: 0.68, zen: '#3f6399', hor: '#f7b56e', mid: [0.04, 0.09, 0.09], fog: 0.00006, hs: '#d6d6dc', hg: '#7a614a', hi: 1.35, exp: 1.2, cloud: 0.45, lit: 0.3, rays: 0.6, mist: [0.0009, 90], disc: 1, air: [2.8, 0.28] },
  overcast: { dir: [-0.3, 0.85, 0.42], sun: '#e8eef2', si: 0.55, up: 1.6, zen: '#8d9aa6', hor: '#c4ccd2', fog: 0.00011, hs: '#e6ecf0', hg: '#5d5a52', hi: 1.75, exp: 1.0, cloud: 1.0, lit: 0.2, mist: [0.0016, 110], disc: 1 },
  // rain: low cloud, flat light, short visibility, wet ground and falling rain (wet/rain: see src/rain.js)
  rain: { dir: [-0.25, 0.9, 0.35], sun: '#d9e0e6', si: 0.32, up: 1.5, zen: '#68747f', hor: '#a1a9b0', fog: 0.00024, hs: '#cdd5dc', hg: '#45433e', hi: 1.6, exp: 1.05, cloud: 1.0, lit: 0.45, wet: 1, rain: 1, mist: [0.003, 140], disc: 1 },
  // dusk: the sun is on the summits and the trail lies in the shade, lit by a sky that is still bright, with the helmet lamp on
  dusk: { dir: [0.7, 0.07, 0.7], sun: '#ff9a66', si: 1.1, up: 1.25, sky: 0.6, zen: '#29406f', hor: '#dc986e', mid: [0.03, 0.1, 0.13], fog: 0.00007, hs: '#9fb0d6', hg: '#3a322c', hi: 1.3, exp: 1.42, cloud: 0.35, lit: 1, rays: 0.38, mist: [0.0012, 80], disc: 1, lamp: 0.42, air: [0.8, 0.25] },
  // night (src/night.js): moonlight (a full moon, high; Live uses the real one), stars, the town's windows lit,
  // and the rider's helmet lamp (lamp: its strength, 0..1). night: the sky's night look (moon disc, dark clouds)
  night: { dir: [0.42, 0.62, 0.66], sun: '#a9bde6', si: 0.3, up: 1, zen: '#0c1633', hor: '#232c48', fog: 0.00007, hs: '#6079b0', hg: '#1c1d26', hi: 0.62, exp: 1.45, cloud: 0.3, lit: 1, rays: 0, mist: [0.0012, 80], disc: 1, night: 1, stars: 1, lamp: 1, phase: [1, 1] },
};
// lightning: how much brighter the picture is for a moment, by day and by night
export const FLASH = [0.85, 3.2];
// how much light falls on the land in a preset, against a clear day (sun x its share + sky x its share), 0.1..1
export function lightLevelOf(L) {
  const D = LIGHTS.day, v = (L.si * 0.45 + L.hi * 0.55) / (D.si * 0.45 + D.hi * 0.55);
  return Math.max(0.1, Math.min(1, v));
}
export function createScene(canvas, { antialias = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias, powerPreference: 'high-performance', stencil: false }); renderer.debug.checkShaderErrors = asksWhy(globalThis.navigator, globalThis.location);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = TONE;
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
    uniforms: { zenith: { value: zenith }, horizon: { value: horizon }, sun: { value: sunDir }, cloud: { value: 0.55 }, time: { value: 0 }, post: { value: 0 }, disc: { value: 1 }, night: { value: 0 }, stars: { value: 0 }, phase: { value: new THREE.Vector2(1, 1) }, mid: { value: new THREE.Vector3() }, hazeParams: { value: HAZE_P }, skyF: { value: SKY_F }, ...CLOUD_U, ...MILKY_U },
    // the sky composes in display colour; the uniforms are linear (three converts the preset hex codes), so take them
    // back to display first, here at the corners, once. (They were once used as is, and squaring the gamma made every
    // saturated sky garish: a pure red dusk with a black zenith, and a horizon that didn't match the haze.)
    vertexShader: 'uniform vec3 zenith; uniform vec3 horizon; varying vec3 vDir; varying vec3 hor; varying vec3 zen; void main(){ hor = pow(max(horizon, 0.0), vec3(1.0 / 2.2)); zen = pow(max(zenith, 0.0), vec3(1.0 / 2.2)); vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
    // gradient sky, sun disc + soft glow, and drifting clouds (src/clouds.js)
    fragmentShader: `uniform vec3 sun; uniform float cloud; uniform float time; uniform float post; uniform float disc; uniform float night; uniform float stars; uniform vec2 phase; uniform vec3 mid; uniform vec4 hazeParams; varying vec3 vDir; varying vec3 hor; varying vec3 zen;
      ${SKY_SHOWN_GLSL}
      float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0, 1.0)), f.x), f.y); }
      ${SKY_GLSL}
      ${MILKY_GLSL}
      ${MOON_GLSL}
      ${CLOUD_SKY_GLSL}
      void main(){ vec3 d = normalize(vDir); float h = max(d.y, 0.0), up = pow(h, ${SKYFIT.UP});
        vec3 c = skyClear(d), az = clamp(c / max(mix(hor, zen, up) + mid * (4.0 * up * (1.0 - up)), 0.05), 0.6, 1.5);   // (az: this way against all round, for the clouds)
        if (cloud < ${SKYC.DECK[1].toFixed(2)}) {   // (under a closed lid of cloud nothing of this shows)
        float s = max(dot(d, sun), 0.0);
        // the sun (a bright disc and its glow), or at night the moon: small, sharp, cool white, a faint halo
        if (disc > 0.0 && night < 1.0) c += disc * (1.0 - night) * (vec3(1.0,0.85,0.6) * pow(s, 900.0) * 6.0 + ${SUN_GLOW});
        // the Milky Way (clouds drift over it; the stars themselves are points: src/stars.js)
        if (stars > 0.0 && d.y > 0.0) c += stars * milkyWay(d) * vec3(0.75, 0.82, 1.0) * (0.5 + veil(d.xz * 7.0));
        if (disc > 0.0 && night > 0.0) c = moonOver(c, d, sun, phase, disc * night);
        }
        c = cloudOver(c, d, sun, hor + mid, zen + mid, az, cloud, night, time);
        if (d.y < 0.0) c = skyLow(d) * mix(1.0, 0.8, min(1.0, -d.y * 4.0));
        // the post pass tone-maps and sRGB-encodes everything; the sky was tuned as display colour, so hand it over
        // in the same linear space as the rest of the frame
        // (without that pass it does here what the pass would do to it)
        c = hazeParams.w > 0.0 ? skyShown(c, hazeParams.w) : pow(max(c, 0.0), vec3(2.2)) * (${SKY_POST.toFixed(2)} * -hazeParams.w);
        gl_FragColor = vec4(c, 1.0); }`,
  }));
  sky.frustumCulled = false; sky.renderOrder = LAST;   // its clouds and stars cost a lot per pixel: only where nothing stands before it
  scene.add(sky); const nearStars = starsFor(scene);
  scene.fog = new THREE.FogExp2(horizon.clone(), 0.000045);
  scene.background = horizon.clone();

  const hemi = new THREE.HemisphereLight('#dfe9f3', '#5b5040', 1.25);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1dc', 1.55);
  sun.position.copy(sunDir).multiplyScalar(80);
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera; sc.left = -14; sc.right = 14; sc.top = 14; sc.bottom = -14; sc.near = 1; sc.far = 200; sun.shadow.radius = 2;   // (SOFT's box; radius 2: soft)
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

  // The far view's own pass (src/farview.js): the sky and the far mountain ring, drawn with a camera whose near
  // plane is 1 km (depth stays exact out to 250 km), lit by twins of the main lights. The main scene is nearer
  // along any sight line (the far ring has a hole under it), so it has the front of the depth range (up to SPLIT)
  // and the far view the rest. The far view is drawn from inside the main scene's pass, by a gate object after its
  // last solid thing and before its first see-through one: in a forest most of it is behind trees and never shaded.
  const farScene = new THREE.Scene(); farScene.fog = scene.fog;
  farScene.onBeforeRender = scene.onBeforeRender = (r, s, cam) => aim(cam.matrixWorldInverse.elements);
  const farCam = new THREE.PerspectiveCamera(64, 1, FARV.NEAR, FARV.FAR);
  farCam.matrixAutoUpdate = false; farCam.matrixWorldAutoUpdate = false;
  const farSky = new THREE.Mesh(sky.geometry, sky.material); farSky.frustumCulled = false; farSky.renderOrder = LAST;
  const farHemi = new THREE.HemisphereLight(), farSun = new THREE.DirectionalLight();
  farScene.add(farSky, farHemi, farSun, farSun.target); starsFor(farScene);
  const gl = renderer.getContext();
  const gate = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, fog: false }));
  // the shadow map has the whole depth range: it is drawn from inside render(), where the near scene's share was set, and in 0..SPLIT
  // everything in it stood a twentieth nearer the sun, 4 m, so walls, roofs and jumps near the rider lay in their own shade
  let near = 0, far = 1; const range = (a, b) => { gl.depthRange(near = a, far = b); };
  const wholeShadows = () => { const map = renderer.shadowMap, shadows = map.render; map.render = (...a) => { if (near === 0 && far === 1) return shadows.apply(map, a); gl.depthRange(0, 1); shadows.apply(map, a); gl.depthRange(near, far); }; }; wholeShadows();
  gate.name = 'farGate'; gate.userData.soon = gate.userData.untried = true; gate.frustumCulled = false; gate.renderOrder = LAST; gate.visible = false; gate.matrixAutoUpdate = false;
  gate.onBeforeRender = () => {
    if (!gate.visible) return;
    range(SPLIT, 1); renderer.render(farScene, farCam); range(0, SPLIT);
  };
  scene.add(gate);
  // what is drawn into target, for its programs to be built beforehand (src/ready.js)
  function passes(target, farRoot) { if (farRoot && farRoot.parent !== farScene) farScene.add(farRoot); return [[scene, camera, target], [farScene, farCam, target]]; }
  // draw the frame into target (null: the screen). farRoot: the world's far ring (drawn only when it's ready)
  function draw(target, farRoot) {
    renderer.setRenderTarget(target);
    if (!farRoot || !farRoot.visible || !farRoot.children.length) { range(0, SPLIT); renderer.render(scene, camera); range(0, 1); return false; }   // (the same share while the far view loads: src/ao.js and src/lastlook.js read distances from it)
    if (farRoot.parent !== farScene) farScene.add(farRoot);
    camera.updateMatrixWorld(); if (farRoot.userData.aim) farRoot.userData.aim(camera);
    farCam.matrixWorld.copy(camera.matrixWorld); farCam.matrixWorldInverse.copy(camera.matrixWorldInverse);
    if (farCam.fov !== camera.fov || farCam.aspect !== camera.aspect || farCam.zoom !== camera.zoom || farCam.view !== camera.view) {
      farCam.fov = camera.fov; farCam.aspect = camera.aspect; farCam.zoom = camera.zoom; farCam.view = camera.view; farCam.updateProjectionMatrix();
    }
    farSky.position.copy(sky.position); farSky.updateMatrixWorld();
    farHemi.color.copy(hemi.color); farHemi.groundColor.copy(hemi.groundColor); farHemi.intensity = hemi.intensity;
    farSun.color.copy(sun.color); farSun.intensity = sun.intensity; farSun.position.copy(sunDir); farSun.target.position.set(0, 0, 0);
    const ac = renderer.autoClear, bg = scene.background;
    renderer.autoClear = false; renderer.clear();
    sky.visible = nearStars.visible = false; scene.background = null; gate.visible = true;
    range(0, SPLIT);
    renderer.render(scene, camera);
    range(0, 1);
    gate.visible = false; sky.visible = true; scene.background = bg; renderer.autoClear = ac;
    return true;
  }


  let cloudSky = 0.55, cloudsOn = true, lightName = 'day', lampLevel = 0, lightLevel = 1, baseExp = 1.05, eyeK = 1, lightK = 1, flashK = 1;
  let dark = 0; const light0 = [1, 1]; let landUp = 1, landK = 1;
  function lightLand() { const k = 1 + (landUp - 1) * landK; sun.intensity = light0[0] * k; hemi.intensity = light0[1] * k; }
  // the sky's colours where one has to do for all of it: the clouds', the water's, the fog's
  const skies = new Skies(); let skyT = 0;
  let litT = 0; const lin3 = (c) => [c.r, c.g, c.b];
  function lightSky() { fitLight(SKY_F, lin3(hemi.color), lin3(hemi.groundColor), Math.min(1, cloudSky), skies.clear(skies.L)); }
  function skyNow() { const { hor, zen, mid } = means(SKY_F), lin = (c, v) => c.setRGB(...v.map((x) => x ** 2.2)); lin(horizon, hor); lin(zenith, zen); scene.fog.color.copy(horizon); scene.background.copy(horizon); sky.material.uniforms.mid.value.set(...mid); }
  // name: a preset; custom: a preset-like object (Live light, src/live.js) with name the nearest preset
  function setLight(name, custom = null) {
    const L = custom || LIGHTS[name] || LIGHTS.day;
    lightName = LIGHTS[name] ? name : 'day';
    sunDir.set(...L.dir).normalize();
    HAZE_SUN[0] = sunDir.x; HAZE_SUN[1] = sunDir.y; HAZE_SUN[2] = sunDir.z;
    sun.color.set(L.sun); light0[0] = L.si; light0[1] = L.hi; landUp = L.up ?? 1; skyK = L.sky ?? 1;
    const shown = (c) => { horizon.set(c); return [horizon.r, horizon.g, horizon.b].map((v) => v ** (1 / 2.2)); };
    skies.set(L, shown(L.hor), shown(L.zen), L.mid || [0, 0, 0]); scene.fog.density = L.fog; skyNow();
    hemi.color.set(L.hs); hemi.groundColor.set(L.hg);
    lightLand();
    baseExp = L.exp; dark = L.night || 0; renderer.toneMappingExposure = baseExp * eyeK * lightK * flashK;
    sky.material.uniforms.cloud.value = (L.cloud ?? 0.5) + (L.rain ? SKYC.RAIN : 0); CLOUD_U.volK.value.z = 1 - THREE.MathUtils.smoothstep(L.cloud ?? 0.5, ...SKYC.DECK);
    cloudSky = L.cloud ?? 0.5; setClouds(cloudSky, cloudsOn, sunDir.toArray()); lightSky();
    windowLight.value = L.lit || 0; nightTime.value = L.night || 0;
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
    renderer, scene, camera, sky, sun, sunDir, hemi, setLight, turnStars, LIGHTS, draw, passes, farScene, farCam,
    // the eye's adjustment to the shade (src/eye.js), on top of the preset's exposure
    setEye(k) { eyeK = k; renderer.toneMappingExposure = baseExp * k * lightK * flashK; },
    // lightning (src/storm.js), 0 .. 1: more of it by night
    setFlash(v) { const k = 1 + v * (FLASH[0] + (FLASH[1] - FLASH[0]) * dark); if (k === flashK) return; flashK = k; renderer.toneMappingExposure = baseExp * eyeK * lightK * k; },
    // the picture brighter or darker, as the player likes it
    setBright(k) { lightK = k; renderer.toneMappingExposure = baseExp * eyeK * k * flashK; },
    get eye() { return eyeK; },
    // how much of the land's extra light it gets here, 0..1 (src/eye.js Meter)
    setLand(k) { if (Math.abs(k - landK) > 1e-4) { landK = k; lightLand(); } },
    // what comes from the sun and from the sky on flat ground, and the plain light off the ground (linear r g b), for src/landlight.js
    sums() { const y = Math.max(0, sunDir.y), of = (c, k) => [c.r * k, c.g * k, c.b * k]; return { sunIn: of(sun.color, sun.intensity * y), skyIn: of(hemi.color, hemi.intensity), ground: of(hemi.groundColor, hemi.intensity) }; },
    get light() { return lightName; },
    get sharp() { return cloudSky >= 1 ? 0.45 : 1; },   // how clear the shadows' edges are: under full cloud there is hardly one
    get lamp() { return lampLevel; },     // the helmet lamp's strength in this light (0: off)
    get level() { return lightLevel; },   // how much light there is (1 a clear day): for unlit effects such as dust
    setShadows(on) { renderer.shadowMap.enabled = on; sun.castShadow = on; },
    // cloud shadows drift with the wind; on: the quality has them (not on Low)
    drift(dt, on) { if (on !== cloudsOn) { cloudsOn = on; setClouds(cloudSky, on); } driftClouds(dt); },
    follow(p) { const now = clock.now(), dt = Math.min(0.1, (now - skyT) / 1000); skyT = now; if (skies.tick(dt, p.y, () => performance.now())) { skyNow(); if ((litT += dt) > SKYLIGHT.EVERY) { litT = 0; lightSky(); } } fadeClouds(); sky.material.uniforms.time.value = clock.now() / 1000; sky.position.set(p.x, 0, p.z); showStars(sky.material.uniforms, sky.position, sunDir, this.ratio || renderer.getPixelRatio()); sun.target.position.set(p.x, p.y, p.z); sun.position.set(p.x + sunDir.x * 80, p.y + sunDir.y * 80, p.z + sunDir.z * 80); },
    // the clouds of fair weather, a little more of the next picture of them a frame (src/cloudmarch.js). p: where you are; under a closed lid there are none
    march(p, yaw, tier, dt) { return cloudSky < SKYC.DECK[1] && cloudSky > 0 && heaps.tend(renderer, { x: p.x + CLOUD_AT.x, z: p.z + CLOUD_AT.z, sun: sunDir, edge: CLOUD_AT.edge, time: clock.now() / 1000, yaw, tier }, dt); },
    // the browser gave the graphics back after a crash (src/regain.js): three.js has a new shadow map by then, and the clouds' pictures are empty
    lost() { near = 0; far = 1; wholeShadows(); heaps.lost(); },
    size: null,                           // [w, h] pixels: a picture of its own size instead of the screen's (a film: src/filming.js)
    resize(dprCap) {
      const [w, h] = this.size || [innerWidth, innerHeight];
      renderer.setPixelRatio(this.size ? 1 : Math.min(devicePixelRatio || 1, dprCap));
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.fov = baseFov(w / h); camera.updateProjectionMatrix();
    },
  };
}
