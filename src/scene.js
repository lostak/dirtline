// Renderer, sky, light and fog.
import * as THREE from '../vendor/three.module.min.js';

export function createScene(canvas, { antialias = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias, powerPreference: 'high-performance', stencil: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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

  return {
    renderer, scene, camera, sky, sun, sunDir,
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
