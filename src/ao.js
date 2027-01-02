// Ambient occlusion on High: corners, gaps and the ground close under things see less of the sky, so they are darker: under a saddle, between
// two stones, where a post stands in the grass, behind a balcony. (Trees, eaves and rocks have their own wide, soft shade already: treeshade.js,
// buildings.js, groundshade.js. This is for what is too small and too many for those.)
// From the frame's depth alone, at half its size a side. What the depth buffer holds goes evenly across any flat surface, however it leans, so the mean of two
// places on opposite sides less the one between is exactly nothing on it: no surface normals are needed.
// The lines are turned from pixel to pixel in a square of two by two, and the frame reads the mean of such a square: a thin thing's shade is one soft patch, not six copies of it. In a hollow the mean lies nearer.
import * as THREE from '../vendor/three.module.min.js';

export const AO = { R: 0.42, MIN: 2, MOST: 34, REACH: [26, 52], GAIN: 2, LEAST: 0.4, FALL: [0.55, 1.15], SIDE: 2, BASE: 0.05 };   // R: m round a place that counts; MIN, MOST: pixels of the small picture it may be; REACH: m from the eye it fades over; LEAST: the darkest it gets; FALL: x R nearer than the surface: from here on it is something else in front, not a corner; SIDE: smaller than the frame by so much a side; BASE: x R of hollow that is not one yet
// three lines through the place, near and far, each seen both ways
export const LINES = [[1, 0, 1], [-0.5, 0.866, 0.62], [0.5, 0.866, 0.32]];
const f = (v) => v.toFixed(4);
// how dark one line makes it (JS twin): d0 the depth there, d1 and d2 at either end, k: m per unit of depth at this distance, r: m to either end
export function lineShade(d0, d1, d2, k, r) { const a = (d0 - d1) * k, b = (d0 - d2) * k, hollow = (a + b) / 2 / r - AO.BASE; const front = Math.max(a, b) / AO.R; return Math.min(1, Math.max(0, hollow)) * Math.min(1, Math.max(0, (AO.FALL[1] - front) / (AO.FALL[1] - AO.FALL[0]))); }
// the pattern: four turns, one for each pixel of a square of two by two (JS twin)
export const turnOf = (x, y) => ((x & 1) * 2 + (y & 1)) / 4;
export class Occlusion {
  // depth: the frame's; split: the near scene's share of its range (the far view has the rest and gets no shade)
  constructor(depth, split) {
    this.rt = new THREE.WebGLRenderTarget(1, 1, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: false });
    this.mat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false, uniforms: { tDepth: { value: depth }, size: { value: new THREE.Vector4() } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      // size: a metre at a metre off, in this picture's pixels; the camera's near plane; a pixel
      fragmentShader: `uniform highp sampler2D tDepth; uniform vec4 size; varying vec2 vUv;
        void main() {
          float d0 = texture2D(tDepth, vUv).r, room = 1.0 - d0 * ${(1 / split).toFixed(9)}; gl_FragColor = vec4(1.0);
          if (room <= 0.0) return; float z = size.y / room; if (z > ${f(AO.REACH[1])}) return;
          float k = z * z / size.y * ${f(1 / split)}, px = clamp(${f(AO.R)} * size.x / z, ${f(AO.MIN)}, ${f(AO.MOST)}), r = px * z / size.x, sum = 0.0; vec2 a, o; ivec2 at = ivec2(gl_FragCoord.xy) & 1;
          float turn = float(at.x * 2 + at.y) * ${f(Math.PI / 3 / 4)}; vec2 cs = vec2(cos(turn), sin(turn)) * px;
          ${LINES.map(([x, y, l]) => `o = vec2(${f(x * l)} * cs.x - ${f(y * l)} * cs.y, ${f(x * l)} * cs.y + ${f(y * l)} * cs.x) * size.zw; a = (d0 - vec2(texture2D(tDepth, vUv + o).r, texture2D(tDepth, vUv - o).r)) * k;
          sum += clamp((a.x + a.y) * 0.5 / (r * ${f(l)}) - ${f(AO.BASE)}, 0.0, 1.0) * clamp(${f(AO.FALL[1] / (AO.FALL[1] - AO.FALL[0]))} - max(a.x, a.y) * ${f(1 / AO.R / (AO.FALL[1] - AO.FALL[0]))}, 0.0, 1.0);`).join('\n          ')}
          gl_FragColor.r = max(${f(AO.LEAST)}, 1.0 - sum * ${f(AO.GAIN / LINES.length)} * (1.0 - smoothstep(${f(AO.REACH[0])}, ${f(AO.REACH[1])}, z)));
        }`,
    });
  }
  get texture() { return this.rt.texture; }
  render(draw, W, H, camera) {
    const w = Math.max(1, Math.round(W / AO.SIDE)), h = Math.max(1, Math.round(H / AO.SIDE)); if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    this.mat.uniforms.size.value.set(camera.projectionMatrix.elements[5] * h / 2, camera.near, 1 / w, 1 / h); draw(this.mat, this.rt);
  }
  dispose() { this.rt.dispose(); this.mat.dispose(); }
}
// what is left of the light: in full where the sky's light is most of it, less in the sun, which comes from one side and is not hidden by a hollow
export const AO_GLSL = `float aoAt(sampler2D t, vec2 uv, vec2 px) { return 0.5 * (texture2D(t, uv + px).r + texture2D(t, uv - px).r); }   // (px: half of one of the small picture's)
vec3 shaded(vec3 c, float ao) { return c * mix(ao, 1.0, 0.55 * smoothstep(0.12, 0.6, dot(c, vec3(0.3, 0.59, 0.11)))); }`;
