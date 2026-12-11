// Renderer, sky, light and fog.
import * as THREE from '../vendor/three.module.min.js';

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
    uniforms: { zenith: { value: zenith }, horizon: { value: horizon }, sun: { value: sunDir } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
    fragmentShader: `uniform vec3 zenith; uniform vec3 horizon; uniform vec3 sun; varying vec3 vDir;
      void main(){ float h = max(vDir.y, 0.0); vec3 c = mix(horizon, zenith, pow(h, 0.55));
        float s = max(dot(normalize(vDir), sun), 0.0); c += vec3(1.0,0.85,0.6) * (pow(s, 900.0) * 6.0 + pow(s, 12.0) * 0.18);
        if (vDir.y < 0.0) c = mix(horizon, horizon * 0.8, min(1.0, -vDir.y * 4.0));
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
    day: { dir: [-0.45, 0.62, 0.64], sun: '#fff1dc', si: 1.55, zen: '#3f74b8', hor: '#c9d7e0', fog: 0.000045, hs: '#dfe9f3', hg: '#5b5040', hi: 1.25, exp: 1.05 },
    golden: { dir: [-0.78, 0.2, 0.6], sun: '#ffb26b', si: 1.9, zen: '#4a6a9e', hor: '#f0c49a', fog: 0.00006, hs: '#ffd9b3', hg: '#4a3a2c', hi: 0.95, exp: 1.12 },
    overcast: { dir: [-0.3, 0.85, 0.42], sun: '#e8eef2', si: 0.55, zen: '#8d9aa6', hor: '#c4ccd2', fog: 0.00011, hs: '#e6ecf0', hg: '#5d5a52', hi: 1.75, exp: 1.0 },
    dusk: { dir: [0.7, 0.07, 0.7], sun: '#ff8a5c', si: 1.1, zen: '#1f2f5a', hor: '#e58f6e', fog: 0.00008, hs: '#9fb0d6', hg: '#2c2622', hi: 0.8, exp: 1.25 },
  };
  function setLight(name) {
    const L = LIGHTS[name] || LIGHTS.day;
    sunDir.set(...L.dir).normalize();
    sun.color.set(L.sun); sun.intensity = L.si;
    zenith.set(L.zen); horizon.set(L.hor);
    scene.fog.color.set(L.hor); scene.fog.density = L.fog; scene.background.set(L.hor);
    hemi.color.set(L.hs); hemi.groundColor.set(L.hg); hemi.intensity = L.hi;
    renderer.toneMappingExposure = L.exp;
  }

  return {
    renderer, scene, camera, sky, sun, sunDir, setLight, LIGHTS,
    setShadows(on) { renderer.shadowMap.enabled = on; sun.castShadow = on; },
    follow(p) { sky.position.set(p.x, 0, p.z); sun.target.position.set(p.x, p.y, p.z); sun.position.set(p.x + sunDir.x * 80, p.y + sunDir.y * 80, p.z + sunDir.z * 80); },
    resize(dprCap) {
      const w = innerWidth, h = innerHeight;
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprCap));
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.fov = w < h ? 72 : 64; camera.updateProjectionMatrix();
    },
  };
}
