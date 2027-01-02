// What the lake shows of its shore on High: the picture before this one. Whatever stands over there and is on the screen was drawn a moment ago, with its
// bark, windows and shade, so the ray that leaves the water is followed through that picture until it gets behind something in it (src/mirror.js knows the
// rest: what is off the screen). The picture is kept at half its size a side, with the distance to everything in its alpha, and only while there is a lake by.
import * as THREE from '../vendor/three.module.min.js';

export const LOOK = {
  SIDE: 2,                 // it is kept so many times smaller, a side
  STEPS: 13, FROM: 1.6, GROW: 1.47,   // looks along the ray: the first so many m from the water, each so much farther than the one before
  REFINE: 4,               // times the last stretch is halved
  THICK: [0.7, 0.16],      // m, and a share of the distance: a ray farther than that behind what is seen there goes on behind it (the rider in front of the lake is not in it)
  OVER: [0.12, 3.3],       // m, and pixels of the whole picture more: what is seen no higher than that over the water is the water itself (its depth is offset by two: src/water.js)
  EDGE: 0.07,              // share of the screen over which it fades out at its sides
  MOST: 6,                 // brighter than that nothing is mirrored
  SKY: 6e4,                // the distance of what has none
};
export const wanted = { on: false };   // is there a lake to see it in? (src/water.js reflect)
export const LOOK_U = { lastT: { value: null }, lastM: { value: new THREE.Matrix4() }, lastOn: { value: 0 }, lastH: { value: new THREE.Vector4() }, lastS: { value: new THREE.Vector2(1, 1) } };   // lastH: how high a point of it lies: across, up, the middle (m each m of distance), and the eye; lastS: the whole picture's size
const f = (v) => v.toFixed(4);

export class LastLook {
  // picture, depth: the frame's; split: the near scene's share of the depth range; sound: GLSL that drops broken pixels
  constructor(picture, depth, split, sound) {
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false });
    this.mat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false, uniforms: { tScene: { value: picture }, tDepth: { value: depth }, near: { value: 0.1 } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D tScene; uniform highp sampler2D tDepth; uniform float near; ${sound}
        void main() { ivec2 at = ivec2(gl_FragCoord.xy) * ${LOOK.SIDE} + 1; float room = 1.0 - texelFetch(tDepth, at, 0).r * ${(1 / split).toFixed(9)}; gl_FragColor = vec4(min(sound(texelFetch(tScene, at, 0).rgb), vec3(${f(LOOK.MOST)})), room > 0.0 ? min(near / room, ${f(LOOK.SKY)}) : ${f(LOOK.SKY)}); }`,
    });
  }
  render(draw, W, H, camera) {
    if (!wanted.on) { LOOK_U.lastOn.value = 0; return; }
    W = Math.round(W); H = Math.round(H); const w = Math.max(1, Math.floor(W / LOOK.SIDE)), h = Math.max(1, Math.floor(H / LOOK.SIDE)); if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    this.mat.uniforms.near.value = camera.near; LOOK_U.lastS.value.set(W, H); draw(this.mat, this.rt);   // (one of the four pixels in its place, and it is known which)
    const e = camera.matrixWorld.elements, P = camera.projectionMatrix.elements; LOOK_U.lastH.value.set(e[1] / P[0], e[5] / P[5], -e[9] + (e[1] * P[8]) / P[0] + (e[5] * P[9]) / P[5], e[13]);
    LOOK_U.lastT.value = this.rt.texture; LOOK_U.lastM.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); LOOK_U.lastOn.value = 1;
  }
  dispose() { this.rt.dispose(); this.mat.dispose(); if (LOOK_U.lastT.value === this.rt.texture) { LOOK_U.lastT.value = null; LOOK_U.lastOn.value = 0; } }
}

// the ray from p to d (long 1) through it: its colour and how sure that is; alpha -1: open sky all the way, as far as the picture shows
export const LOOK_GLSL = `
uniform sampler2D lastT; uniform mat4 lastM; uniform float lastOn; uniform vec4 lastH; uniform vec2 lastS;
ivec2 lastAt(vec2 uv) { return min(ivec2(uv * lastS * ${f(1 / LOOK.SIDE)}), textureSize(lastT, 0) - 1); }
float lastFar(vec2 uv) { return texelFetch(lastT, lastAt(uv), 0).a; }   // (never a mean of two: it would lie between a trunk and the hill behind it)
vec4 seenIn(vec3 p, vec3 d) {
  if (lastOn < 0.5) return vec4(0.0);
  float was = 0.0, t = ${f(LOOK.FROM)}; vec3 at = vec3(0.0);   // at: where on the screen, and how far
  for (int i = 0; i < ${LOOK.STEPS}; i++) {
    vec4 c = lastM * vec4(p + d * t, 1.0); at = vec3(c.xy / c.w * 0.5 + 0.5, c.w);
    if (c.w < 0.3 || at.x < 0.0 || at.x > 1.0 || at.y < 0.0 || at.y > 1.0) return vec4(0.0);
    if (at.z > lastFar(at.xy)) {
      float a = was, b = t;
      for (int k = 0; k < ${LOOK.REFINE}; k++) { float m = 0.5 * (a + b); c = lastM * vec4(p + d * m, 1.0); if (c.w > lastFar(c.xy / c.w * 0.5 + 0.5)) b = m; else a = m; }
      c = lastM * vec4(p + d * b, 1.0); at = vec3(c.xy / c.w * 0.5 + 0.5, c.w); vec4 s = vec4(textureLod(lastT, at.xy, 0.0).rgb, lastFar(at.xy)); vec2 px = (vec2(lastAt(at.xy) * ${LOOK.SIDE}) + 1.5) / lastS * 2.0 - 1.0; float high = lastH.w + s.a * (dot(px, lastH.xy) + lastH.z) - p.y;
      if (high > ${f(LOOK.OVER[0])} + ${f(2 * LOOK.OVER[1])} * lastH.y / lastS.y * s.a && at.z - s.a < ${f(LOOK.THICK[0])} + ${f(LOOK.THICK[1])} * at.z) { vec2 e = min(at.xy, 1.0 - at.xy); return vec4(s.rgb, smoothstep(0.0, ${f(LOOK.EDGE)}, min(e.x, e.y))); }
    }
    was = t; t *= ${f(LOOK.GROW)};
  }
  return vec4(0.0, 0.0, 0.0, -1.0);
}`;
// (pixel: how high one of the picture is, m each m of distance)
// the same in JS. cast(x, y, z) -> [across, up, distance] on the screen, or null behind the eye; far(across, up): how far off what is seen there is; high(across, up): and at what height
export function follow(cast, far, high, p, d, pixel = 0.002) {
  let was = 0, t = LOOK.FROM; const look = (k) => cast(p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k);
  for (let i = 0; i < LOOK.STEPS; i++) {
    const q = look(t); if (!q || q[2] < 0.3 || q[0] < 0 || q[0] > 1 || q[1] < 0 || q[1] > 1) return { off: true };
    if (q[2] > far(q[0], q[1])) { let a = was, b = t; for (let k = 0; k < LOOK.REFINE; k++) { const m = (a + b) / 2, r = look(m); if (r[2] > far(r[0], r[1])) b = m; else a = m; } const r = look(b), s = far(r[0], r[1]); if (high(r[0], r[1]) - p[1] > LOOK.OVER[0] + LOOK.OVER[1] * pixel * s && r[2] - s < LOOK.THICK[0] + LOOK.THICK[1] * r[2]) return { t: b, at: r }; }
    was = t; t *= LOOK.GROW;
  }
  return { sky: true };
}
