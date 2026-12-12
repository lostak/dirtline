// One cheap full-screen pass after the scene: colour grading (gentle contrast, a touch more saturation,
// warm highlights and cool shadows), a soft vignette, and sun glare that only shows when the sun's
// spot on screen is actually open sky (sampled from the frame, so a ridge or a tree blocks it).
// The scene renders into a half-float target with MSAA; tone mapping and sRGB happen here.
import * as THREE from '../vendor/three.module.min.js';

export class Post {
  constructor(renderer) {
    this.r = renderer; this.size = new THREE.Vector2();
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthBuffer: true });
    this.mat = new THREE.ShaderMaterial({
      toneMapped: true, depthTest: false, depthWrite: false,
      uniforms: { tScene: { value: this.rt.texture }, sun: { value: new THREE.Vector3(0, 0, -1) }, aspect: { value: 1 }, glare: { value: new THREE.Color(1, 0.9, 0.75) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D tScene; uniform vec3 sun; uniform float aspect; uniform vec3 glare; varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tScene, vUv).rgb;
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(l), c, 1.12);                                        // a little more colour
          c *= mix(vec3(0.96, 0.99, 1.05), vec3(1.04, 1.01, 0.95), smoothstep(0.05, 0.6, l));   // cool shadows, warm light
          c = max(c, 0.0); c = c * c * (3.0 - 2.0 * min(c, 1.0)) * 0.12 + c * 0.88;           // gentle S-curve
          // sun glare: sun.xy is its spot in uv, sun.z > 0 when it is in front of the camera
          if (sun.z > 0.0) {
            vec3 sky = vec3(0.0);
            for (int i = 0; i < 5; i++) { vec2 o = vec2(float(i - 2) * 0.006, float((i * 3) % 5 - 2) * 0.006); sky += texture2D(tScene, clamp(sun.xy + o, 0.001, 0.999)).rgb; }
            float open = smoothstep(0.9, 2.2, dot(sky / 5.0, vec3(0.333)));
            vec2 d = (vUv - sun.xy) * vec2(aspect, 1.0);
            float r = length(d);
            c += glare * open * sun.z * (exp(-r * 9.0) * 0.35 + exp(-r * 2.6) * 0.08);
          }
          vec2 v = (vUv - 0.5) * vec2(aspect, 1.0) / max(aspect, 1.0);
          c *= 1.0 - smoothstep(0.35, 0.95, length(v)) * 0.28;             // soft vignette
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.v = new THREE.Vector3();
  }
  render(scene, camera, sunDir) {
    const r = this.r;
    r.getDrawingBufferSize(this.size);
    if (this.rt.width !== this.size.x || this.rt.height !== this.size.y) this.rt.setSize(this.size.x, this.size.y);
    // where the sun is on screen
    const p = this.v.copy(sunDir).multiplyScalar(1000).add(camera.position).project(camera);
    const fwd = camera.getWorldDirection(new THREE.Vector3()).dot(sunDir);
    this.mat.uniforms.sun.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, fwd > 0 && p.z < 1 ? Math.min(1, fwd * 1.5) : 0);
    this.mat.uniforms.aspect.value = this.size.x / this.size.y;
    r.setRenderTarget(this.rt); r.render(scene, camera);
    r.setRenderTarget(null); r.render(this.scene, this.cam);
  }
  dispose() { this.rt.dispose(); this.mat.dispose(); this.quad.geometry.dispose(); }
}
