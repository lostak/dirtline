// Renderer, sky, light and fog.
import * as THREE from '../vendor/three.module.min.js';
import { setClouds, driftClouds } from './cloudshade.js';

// Aerial perspective: haze builds linearly with distance (exp, not exp2), so ridges a few km away already
// turn pale and blue while the trail stays crisp, and the edge of the backdrop terrain melts into the horizon.
export const HAZE_EDGE = 14000;
// how many windows are lit (0 bright day .. 1 dusk): building facades read it (src/buildings.js)
export const windowLight = { value: 0 };
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp(-fogDensity * 1.9 * vFogDepth);
    fogFactor = max(fogFactor * 0.92, smoothstep(${Math.round(HAZE_EDGE * 0.62)}.0, ${HAZE_EDGE}.0, vFogDepth));
  #else
    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
#endif`;

// Vertical field of view: narrower than before (wide angles stretch everything near the screen edges),
// and capped so the horizontal view never passes ~92 degrees on wide or ultra-wide screens.
export function baseFov(aspect) {
  const v = aspect < 1 ? 68 : 56;
  const capV = (2 * Math.atan(Math.tan((92 * Math.PI) / 360) / Math.max(0.3, aspect)) * 180) / Math.PI;
  return Math.min(v, capV);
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
  const horizon = new THREE.Color('#c9d7e0'), zenith = new THREE.Color('#3f74b8');
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50000, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { zenith: { value: zenith }, horizon: { value: horizon }, sun: { value: sunDir }, cloud: { value: 0.55 }, time: { value: 0 }, post: { value: 0 } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
    // gradient sky, sun disc + soft glow, and a thin drifting cloud layer (fbm noise projected onto a dome)
    fragmentShader: `uniform vec3 zenith; uniform vec3 horizon; uniform vec3 sun; uniform float cloud; uniform float time; uniform float post; varying vec3 vDir;
      float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0, 1.0)), f.x), f.y); }
      float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * n2(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
      void main(){ vec3 d = normalize(vDir); float h = max(d.y, 0.0); vec3 c = mix(horizon, zenith, pow(h, 0.55));
        float s = max(dot(d, sun), 0.0); c += vec3(1.0,0.85,0.6) * (pow(s, 900.0) * 6.0 + pow(s, 12.0) * 0.18 + pow(s, 3.0) * 0.06);
        if (d.y > 0.0 && cloud > 0.0) {
          vec2 uv = d.xz / (d.y + 0.12) * 0.9 + vec2(time * 0.004, time * 0.002);
          float n = fbm(uv); float k = smoothstep(0.58 - cloud * 0.2, 0.88, n) * smoothstep(0.0, 0.1, d.y);
          vec3 lit = mix(horizon * 1.08, vec3(1.0, 0.96, 0.9), 0.55 + 0.45 * pow(s, 3.0));
          c = mix(c, mix(lit, lit * 0.74, smoothstep(0.66, 1.0, n)), k * 0.8);
        }
        if (d.y < 0.0) c = mix(horizon, horizon * 0.8, min(1.0, -d.y * 4.0));
        // the post pass tone-maps and sRGB-encodes everything; the sky was tuned as display colour, so hand it over
        // in the same linear space as the rest of the frame (the 1.18 offsets the tone curve's dimming)
        if (post > 0.5) c = pow(max(c, 0.0), vec3(2.2)) * 1.18;
        gl_FragColor = vec4(c, 1.0); }`,
  }));
  sky.frustumCulled = false; sky.renderOrder = -1;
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

  // Light presets: sun direction/colour/strength, sky, fog density, sky-light, exposure.
  const LIGHTS = {
    day: { dir: [-0.45, 0.62, 0.64], sun: '#fff1dc', si: 1.55, zen: '#3f74b8', hor: '#c9d7e0', fog: 0.000045, hs: '#dfe9f3', hg: '#5b5040', hi: 1.25, exp: 1.05, cloud: 0.55, lit: 0 },
    golden: { dir: [-0.78, 0.2, 0.6], sun: '#ffb26b', si: 1.9, zen: '#4a6a9e', hor: '#f0c49a', fog: 0.00006, hs: '#ffd9b3', hg: '#4a3a2c', hi: 0.95, exp: 1.12, cloud: 0.45, lit: 0.3 },
    overcast: { dir: [-0.3, 0.85, 0.42], sun: '#e8eef2', si: 0.55, zen: '#8d9aa6', hor: '#c4ccd2', fog: 0.00011, hs: '#e6ecf0', hg: '#5d5a52', hi: 1.75, exp: 1.0, cloud: 1.0, lit: 0.2 },
    dusk: { dir: [0.7, 0.07, 0.7], sun: '#ff8a5c', si: 1.1, zen: '#1f2f5a', hor: '#e58f6e', fog: 0.00008, hs: '#9fb0d6', hg: '#2c2622', hi: 0.8, exp: 1.25, cloud: 0.35, lit: 1 },
  };
  let cloudSky = 0.55, cloudsOn = true;
  function setLight(name) {
    const L = LIGHTS[name] || LIGHTS.day;
    sunDir.set(...L.dir).normalize();
    sun.color.set(L.sun); sun.intensity = L.si;
    zenith.set(L.zen); horizon.set(L.hor);
    scene.fog.color.set(L.hor); scene.fog.density = L.fog; scene.background.set(L.hor);
    hemi.color.set(L.hs); hemi.groundColor.set(L.hg); hemi.intensity = L.hi;
    renderer.toneMappingExposure = L.exp;
    sky.material.uniforms.cloud.value = L.cloud ?? 0.5;
    cloudSky = L.cloud ?? 0.5; setClouds(cloudSky, cloudsOn);
    windowLight.value = L.lit || 0;
  }

  return {
    renderer, scene, camera, sky, sun, sunDir, setLight, LIGHTS,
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
