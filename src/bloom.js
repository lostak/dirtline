// What glows, blooms: a lamp, a lit window or the setting sun is so much brighter than all round it that its light spreads in the eye
// and in the lens. The frame's brightest parts (over CUT, as the film sees them) go into a picture a quarter of its size, that into one half as big, and
// so on for LEVELS; then they are added up again from the smallest: a bright core with a wide faint halo. Only by a light in which something
// glows (on: src/post.js), so a clear day pays nothing for it.
import * as THREE from '../vendor/three.module.min.js';
import { SPECK_GLSL } from './speck.js';

export const BLOOM = { LEVELS: 4, FIRST: 4, CUT: [1.1, 0.62], KNEE: 0.4, MOST: 6, GAIN: 0.9, SPREAD: 0.85, FROM: [0.22, 0.6] };   // FIRST: the first picture's share of the frame's side; MOST: brighter than this counts as this; CUT: by the last daylight, and at night, when the eye is used to the dark; SPREAD: of a smaller picture that is added to the next; FROM: how many lamps and windows are lit, from none of it to all
// how much of a colour blooms (JS twin of the shader's): none under the cut less KNEE, all that is over it past the cut plus KNEE
export function bright(v, cut = BLOOM.CUT[0]) { const { KNEE, MOST } = BLOOM, x = Math.min(MOST, v), soft = Math.min(2 * KNEE, Math.max(0, x - cut + KNEE)); return Math.max(x - cut, soft * soft / (4 * KNEE), 0); }
const f = (v) => v.toFixed(4), VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (uniforms, fragmentShader, more = {}) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms, vertexShader: VERT, fragmentShader, ...more });
export class Bloom {
  constructor(scene) {
    this.sets = Array.from({ length: BLOOM.LEVELS }, () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })); this.w = this.h = 0;
    this.pick = pass({ t: { value: scene }, px: { value: new THREE.Vector2() }, ex: { value: 1 }, cut: { value: BLOOM.CUT[0] } }, `uniform sampler2D t; uniform vec2 px; uniform float ex, cut; varying vec2 vUv; ${SPECK_GLSL}
      // four looks, a bright speck in one of them counting for less: it would flicker as it goes from one pixel to the next
      vec4 one(vec2 o) { vec3 c = sound(texture2D(t, vUv + o * px).rgb * ex); float m = max(c.r, max(c.g, c.b)), x = min(m, ${f(BLOOM.MOST)}), s = clamp(x - cut + ${f(BLOOM.KNEE)}, 0.0, ${f(2 * BLOOM.KNEE)}); return vec4(c * (max(max(x - cut, s * s * ${f(1 / (4 * BLOOM.KNEE))}), 0.0) / max(m, 0.001)), 1.0) / (1.0 + x); }
      void main() { vec4 c = one(vec2(-1.0, -1.0)) + one(vec2(1.0, -1.0)) + one(vec2(-1.0, 1.0)) + one(vec2(1.0, 1.0)); gl_FragColor = vec4(c.rgb / c.a, 1.0); }`);
    this.down = pass({ t: { value: null }, px: { value: new THREE.Vector2() } }, `uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
      void main() { gl_FragColor = vec4(texture2D(t, vUv).rgb * 0.4 + 0.15 * (texture2D(t, vUv + px * vec2(1.3, 1.3)).rgb + texture2D(t, vUv + px * vec2(-1.3, 1.3)).rgb + texture2D(t, vUv + px * vec2(1.3, -1.3)).rgb + texture2D(t, vUv + px * vec2(-1.3, -1.3)).rgb), 1.0); }`);
    this.up = pass({ t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: BLOOM.SPREAD } }, `uniform sampler2D t; uniform vec2 px; uniform float k; varying vec2 vUv;
      void main() { gl_FragColor = vec4(k * 0.25 * (texture2D(t, vUv + px * vec2(0.75, 0.75)).rgb + texture2D(t, vUv + px * vec2(-0.75, 0.75)).rgb + texture2D(t, vUv + px * vec2(0.75, -0.75)).rgb + texture2D(t, vUv + px * vec2(-0.75, -0.75)).rgb), 1.0); }`, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  }
  get texture() { return this.sets[0].texture; }
  // draw(material, target): the frame-filling square. W, H: the frame's size; ex: what the film multiplies it by; night: 0 by the last daylight .. 1
  render(draw, W, H, ex, night = 0) {
    if (W !== this.w || H !== this.h) { this.w = W; this.h = H; this.sets.forEach((s, i) => { const k = BLOOM.FIRST * 2 ** i; s.setSize(Math.max(1, Math.round(W / k)), Math.max(1, Math.round(H / k))); }); }
    this.pick.uniforms.px.value.set(1 / W, 1 / H); this.pick.uniforms.ex.value = ex; this.pick.uniforms.cut.value = BLOOM.CUT[0] + (BLOOM.CUT[1] - BLOOM.CUT[0]) * night; draw(this.pick, this.sets[0]);
    for (let i = 1; i < this.sets.length; i++) { const from = this.sets[i - 1]; this.down.uniforms.t.value = from.texture; this.down.uniforms.px.value.set(1 / from.width, 1 / from.height); draw(this.down, this.sets[i]); }
    for (let i = this.sets.length - 1; i > 0; i--) { const from = this.sets[i]; this.up.uniforms.t.value = from.texture; this.up.uniforms.px.value.set(1 / from.width, 1 / from.height); draw(this.up, this.sets[i - 1], true); }
  }
  mats() { return [this.pick, this.down, this.up]; }
  dispose() { for (const s of this.sets) s.dispose(); for (const m of this.mats()) m.dispose(); }
}
