// One cheap full-screen pass after the scene: colour grading (gentle contrast, a touch more saturation,
// warm highlights and cool shadows), a soft vignette, and sun glare that only shows when the sun's
// spot on screen is actually open sky (sampled from the frame, so a ridge or a tree blocks it), and a speed
// blur at the edges of the view when you're flying (post.blur, 0..1, set by the game from your speed).
// The scene renders into a half-float target with MSAA; tone mapping and sRGB happen here. Light shafts: below.
import * as THREE from '../vendor/three.module.min.js';
import { AO, AO_GLSL, Occlusion } from './ao.js';
import { LastLook } from './lastlook.js';
import { RAYS, SPLIT, windowLight, nightTime } from './scene.js';
import { GRADE_GLSL } from './look.js';
import { SKY_F } from './sky.js';
import { Bloom, BLOOM } from './bloom.js';
import { SPECK_GLSL } from './speck.js';

// Light shafts (god rays): a quarter-size pass marches from each pixel toward the sun's spot on screen and adds up
// how much open, bright sky it crosses (the frame itself is the occluder: trees, ridges and the rider block it),
// fading with each step. Added in the sun's glare colour at the preset's strength (RAYS, scene.js LIGHTS).
export const SHAFTS = { STEPS: 28, SCALE: 4, DECAY: 0.955, REACH: 0.85, LUM: [1.0, 2.6], FALL: 1.4, GAIN: 1.6 };
// the march's weights, step by step (JS twin): later steps (nearer the sun) count for less
export const shaftWeights = () => { const w = []; let k = 1; for (let i = 0; i < SHAFTS.STEPS; i++) { w.push(k); k *= SHAFTS.DECAY; } return w; };
export const SHAFT_FRAG = `uniform sampler2D tScene; uniform vec3 sun; uniform float aspect; varying vec2 vUv; ${SPECK_GLSL}
  void main() {
    if (sun.z <= 0.0) { gl_FragColor = vec4(0.0); return; }
    vec2 d = (sun.xy - vUv) * ${SHAFTS.REACH.toFixed(2)} / ${SHAFTS.STEPS.toFixed(1)}, uv = vUv;
    float w = 1.0, acc = 0.0;
    for (int i = 0; i < ${SHAFTS.STEPS}; i++) {
      uv += d;
      vec3 s = sound(texture2D(tScene, clamp(uv, 0.001, 0.999)).rgb);
      acc += smoothstep(${SHAFTS.LUM[0].toFixed(2)}, ${SHAFTS.LUM[1].toFixed(2)}, dot(s, vec3(0.2126, 0.7152, 0.0722))) * w;
      w *= ${SHAFTS.DECAY.toFixed(3)};
    }
    float r = length((vUv - sun.xy) * vec2(aspect, 1.0));
    gl_FragColor = vec4(vec3(acc / ${SHAFTS.STEPS.toFixed(1)} * exp(-r * ${SHAFTS.FALL.toFixed(2)})), 1.0);
  }`;

// The scene may be drawn at fewer pixels than the screen has (Post.scale, set by src/perf.js ResScaler): most of a frame's cost goes with their number.
// It is brought up to size here with a cardinal cubic (Catmull-Rom is TENSION 0.5; more is crisper) in five reads that let the texture unit do the
// blending, on colours pressed into 0..1 so that a bright sky doesn't bleed over a dark twig, and kept within what was read so that no edge rings.
export const UPSCALE = { TENSION: 0.72 };
// the four weights at f (0..1 from the second to the third of four pixels) (JS twin)
export const cubicWeights = (f, a = UPSCALE.TENSION) => [-a * f + 2 * a * f * f - a * f ** 3, 1 + (a - 3) * f * f + (2 - a) * f ** 3, a * f + (3 - 2 * a) * f * f + (a - 2) * f ** 3, -a * f * f + a * f ** 3];
const UP_GLSL = `vec3 press(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
  vec3 sceneAt(vec2 at) {
    if (res.z > 0.5) return sound(texture2D(tScene, at).rgb);   // drawn at the screen's own size
    vec2 p = at * res.xy, q = floor(p - 0.5) + 0.5, f = p - q; const float a = ${UPSCALE.TENSION.toFixed(3)};
    vec2 w0 = f * (-a + f * (2.0 * a - a * f)), w1 = 1.0 + f * f * (a - 3.0 + (2.0 - a) * f), w2 = f * (a + f * (3.0 - 2.0 * a + (a - 2.0) * f)), w3 = f * f * a * (f - 1.0), w = w1 + w2;
    vec2 t0 = (q - 1.0) / res.xy, t1 = (q + w2 / w) / res.xy, t3 = (q + 2.0) / res.xy;
    vec3 m = press(texture2D(tScene, t1).rgb), n = press(texture2D(tScene, vec2(t1.x, t0.y)).rgb), s = press(texture2D(tScene, vec2(t1.x, t3.y)).rgb), l = press(texture2D(tScene, vec2(t0.x, t1.y)).rgb), r = press(texture2D(tScene, vec2(t3.x, t1.y)).rgb);
    float wm = w.x * w.y, wn = w.x * w0.y, ws = w.x * w3.y, wl = w0.x * w.y, wr = w3.x * w.y;
    vec3 c = (m * wm + n * wn + s * ws + l * wl + r * wr) / (wm + wn + ws + wl + wr);
    c = clamp(c, min(m, min(min(n, s), min(l, r))), max(m, max(max(n, s), max(l, r))));
    c /= max(1.0 - max(c.r, max(c.g, c.b)), 0.002); return broken(c) ? sound(texture2D(tScene, at + vec2(2.0, 0.0) / res.xy).rgb) : c;
  }`;

// Colours are cut off, not rounded, on their way into the small format (6 bits of fraction for red and green, 5 for blue): on average half a step
// too dark, blue twice as much. That half step is given back.
export const ROUND = [6, 6, 5].map((bits) => 1 + 0.5 / 2 ** bits * Math.LN2);
// can it draw into the small format, four samples to the pixel?
export function small(renderer) {
  try { const gl = renderer.getContext(); if (!gl.getExtension('EXT_color_buffer_float')) return false; const n = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.R11F_G11F_B10F, gl.SAMPLES); return !!n && Array.from(n).includes(4); } catch { return false; }
}
export class Post {
  // ao: with ambient occlusion (src/ao.js); samples: looks a pixel, for smooth edges (0, 2, 4)
  constructor(renderer, { ao = false, samples = 4 } = {}) {
    this.r = renderer; this.size = new THREE.Vector2();
    this.scale = 1; this.beams = this.glow = true;   // (either can be turned off: src/graphics.js)
    // 11 bits of red and green, 10 of blue, where the device can: half of what a half-float picture moves through the memory, four samples to the pixel
    this.rt = new THREE.WebGLRenderTarget(1, 1, { ...((this.small = small(renderer)) ? { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type, internalFormat: 'R11F_G11F_B10F' } : { type: THREE.HalfFloatType }), samples, depthBuffer: true });
    // nothing reads the depth or stencil after the scene: skip resolving them out of MSAA (about 2 ms a frame of
    // GPU time on a desktop, with not one pixel changed; measured in Kickline, same target)
    this.rt.resolveDepthBuffer = false; this.rt.resolveStencilBuffer = false;
    if (ao) { this.rt.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType); this.rt.resolveDepthBuffer = true; this.occlusion = new Occlusion(this.rt.depthTexture, SPLIT); this.look = new LastLook(this.rt.texture, this.rt.depthTexture, SPLIT, SPECK_GLSL); }
    this.mat = new THREE.ShaderMaterial({
      toneMapped: true, depthTest: false, depthWrite: false, defines: { GRADED: 1, ...(ao ? { AO: 1 } : {}) },
      uniforms: { tScene: { value: this.rt.texture }, res: { value: new THREE.Vector3(1, 1, 1) }, blur: { value: 0 }, sun: { value: new THREE.Vector3(0, 0, -1) }, aspect: { value: 1 }, glare: { value: new THREE.Color(1, 0.9, 0.75) }, tShafts: { value: null }, rays: { value: 0 }, tBloom: { value: null }, bloom: { value: 0 }, tAo: { value: ao ? this.occlusion.texture : null } },
      // (how open the sky is at the sun's spot is the same for the whole picture: read at its corners, not for every pixel)
      vertexShader: `uniform sampler2D tScene; uniform vec3 sun; varying vec2 vUv; varying float vOpen; ${SPECK_GLSL}
        void main() {
          vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); vOpen = 0.0;
          if (sun.z > 0.0) { vec3 sky = vec3(0.0); for (int i = 0; i < 5; i++) { vec2 o = vec2(float(i - 2) * 0.006, float((i * 3) % 5 - 2) * 0.006); sky += sound(textureLod(tScene, clamp(sun.xy + o, 0.001, 0.999), 0.0).rgb); } vOpen = smoothstep(0.9, 2.2, dot(sky / 5.0, vec3(0.333))); }
        }`,
      fragmentShader: `uniform sampler2D tScene; uniform vec3 res; uniform float blur; uniform vec3 sun; uniform float aspect; uniform vec3 glare; varying vec2 vUv; varying float vOpen;
        uniform sampler2D tShafts; uniform float rays; uniform sampler2D tBloom; uniform float bloom;
        ${SPECK_GLSL}${UP_GLSL}${GRADE_GLSL}
        #ifdef AO
        uniform sampler2D tAo; ${AO_GLSL}
        #endif
        void main() {
          vec3 c = sceneAt(vUv)${this.small ? ` * vec3(${ROUND.map((v) => v.toFixed(5)).join(', ')})` : ''};
          #ifdef AO
          c = shaded(c, aoAt(tAo, vUv, ${(AO.SIDE / 2).toFixed(1)} / res.xy));
          #endif
          // light shafts, before the grade so they take its warmth
          if (rays > 0.0 && sun.z > 0.0) c += glare * texture2D(tShafts, vUv).r * rays * sun.z * ${SHAFTS.GAIN.toFixed(2)};
          if (bloom > 0.0) c += texture2D(tBloom, vUv).rgb * bloom;   // (src/bloom.js)
          // speed blur: at pace the edges of the view streak toward the centre; the middle stays sharp
          if (blur > 0.001) {
            vec2 toC = (vec2(0.5) - vUv);
            float edge = smoothstep(0.12, 0.62, length(toC * vec2(aspect, 1.0) / max(aspect, 1.0))) * blur;
            if (edge > 0.002) {
              vec3 acc = c;
              for (int i = 1; i <= 4; i++) acc += sound(texture2D(tScene, vUv + toC * edge * 0.014 * float(i)).rgb);
              c = acc / 5.0;
            }
          }
          c = gradeOf(c);   // (src/look.js)
          // sun glare: sun.xy is its spot in uv, sun.z > 0 when it is in front of the camera
          if (sun.z > 0.0) {
            vec2 d = (vUv - sun.xy) * vec2(aspect, 1.0);
            float r = length(d);
            c += glare * vOpen * sun.z * (exp(-r * 9.0) * 0.35 + exp(-r * 2.6) * 0.08);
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
    this.shaftRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.shaftMat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { tScene: { value: this.rt.texture }, sun: this.mat.uniforms.sun, aspect: this.mat.uniforms.aspect },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: SHAFT_FRAG,
    });
    this.mat.uniforms.tShafts.value = this.shaftRT.texture;
    this.bloom = new Bloom(this.rt.texture); this.mat.uniforms.tBloom.value = this.bloom.texture;
    this.square = (m, to, add = false) => { const was = this.r.autoClear; if (add) this.r.autoClear = false; this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); this.quad.material = this.mat; this.r.autoClear = was; };
  }
  // its own pictures, for their programs to be built beforehand (src/ready.js)
  passes() { const s = new THREE.Scene(); for (const m of [this.shaftMat, ...this.bloom.mats(), ...(this.occlusion ? [this.occlusion.mat, this.look.mat] : [])]) s.add(new THREE.Mesh(this.quad.geometry, m)); return [[this.scene, this.cam, null], [s, this.cam, this.shaftRT]]; }
  // shafts are drawn this frame: the preset has them and the sun is ahead
  shaftsOn() { return this.beams && RAYS[0] > 0 && this.mat.uniforms.sun.value.z > 0; }
  // how much of it blooms: as many lamps and windows are lit
  glows() { const [a, b] = BLOOM.FROM; return this.glow ? Math.min(1, Math.max(0, (windowLight.value - a) / (b - a))) : 0; }
  set blur(v) { this.mat.uniforms.blur.value = v; }
  get blur() { return this.mat.uniforms.blur.value; }
  // draw(target): how the frame is drawn (scene.js draw: the far view, then the scene); default one plain pass
  render(scene, camera, sunDir, draw = null) {
    const r = this.r;
    r.getDrawingBufferSize(this.size);
    const W = Math.max(1, Math.round(this.size.x * this.scale)), H = Math.max(1, Math.round(this.size.y * this.scale));
    if (this.rt.width !== W || this.rt.height !== H) this.rt.setSize(W, H);
    this.mat.uniforms.res.value.set(W, H, W === this.size.x && H === this.size.y ? 1 : 0);
    // where the sun is on screen
    const p = this.v.copy(sunDir).multiplyScalar(1000).add(camera.position).project(camera);
    const fwd = camera.getWorldDirection(new THREE.Vector3()).dot(sunDir);
    this.mat.uniforms.sun.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, fwd > 0 && p.z < 1 ? Math.min(1, fwd * 1.5) : 0);
    this.mat.uniforms.glare.value.setRGB(SKY_F[42] ** 1.5, SKY_F[43] ** 1.5, SKY_F[44] ** 1.5);   // (the sun's own colour, as linear light)
    this.mat.uniforms.aspect.value = this.size.x / this.size.y;
    if (draw) draw(this.rt); else { r.setRenderTarget(this.rt); r.render(scene, camera); }
    this.mat.uniforms.rays.value = this.shaftsOn() ? RAYS[0] : 0;
    if (this.mat.uniforms.rays.value > 0) {
      const w = Math.max(1, Math.round(W / SHAFTS.SCALE)), h = Math.max(1, Math.round(H / SHAFTS.SCALE));
      if (this.shaftRT.width !== w || this.shaftRT.height !== h) this.shaftRT.setSize(w, h);
      this.quad.material = this.shaftMat; r.setRenderTarget(this.shaftRT); r.render(this.scene, this.cam);
      this.quad.material = this.mat;
    }
    if (this.occlusion) this.occlusion.render(this.square, W, H, camera);
    if (this.look) this.look.render(this.square, W, H, camera);   // (for the next frame's lakes)
    const glow = this.glows(), ex = r.toneMappingExposure; this.mat.uniforms.bloom.value = glow * BLOOM.GAIN / ex;
    if (glow > 0) this.bloom.render(this.square, W, H, ex, nightTime.value);
    r.setRenderTarget(null); r.render(this.scene, this.cam);
  }
  dispose() { this.rt.dispose(); this.shaftRT.dispose(); this.mat.dispose(); this.shaftMat.dispose(); this.bloom.dispose(); if (this.occlusion) { this.occlusion.dispose(); this.look.dispose(); } this.quad.geometry.dispose(); }
}
