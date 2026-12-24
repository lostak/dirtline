// Trails and roads far across a valley are thinner than a pixel, and a strip that thin is drawn only where it happens to
// cover a pixel's middle: a broken row of dashes that crawls as you ride. Here a strip never gets thinner than a pixel or
// two: past the distance where it would, the vertex shader pushes its sides apart, square to the way it runs, and the
// strip gets as much fainter as it was made wider (a little less, so that you can still follow a trail with the eye).
export const SLENDER = { TRAIL: 2.4, ROAD: 2.4, MAX: 14, FAINT: 0.6 };   // px at least; how far along the ground (times its width) its depth is taken from at most; how much fainter: coverage to the power of
export const LINE_PX = { value: 800 };   // how many pixels high the picture is

// The outward half of the strip for every vertex, from its own cross-sections of n vertices each: x, y, z from the middle to
// the side, and how far along that the vertex is: 1 at the side, 0 in the middle, which stays where it is but has to know.
// share: that number for each of the n
export function sidesOf(pos, share) {
  const n = share.length, V = pos.length / 3, out = new Float32Array(V * 4), mid = n >> 1;
  for (let i = 0; i + n <= V; i += n) for (let q = 0; q < n; q++) {
    const c = (i + mid) * 3, e = (i + (q < mid ? 0 : n - 1)) * 3, p = i + q; for (let k = 0; k < 3; k++) out[p * 4 + k] = pos[e + k] - pos[c + k]; out[p * 4 + 3] = share[q];
  }
  return out;
}

// How much further out a side goes. mid: from the eye to the strip's middle; a: from there to the side; px: radians a pixel
// covers; least: px the strip takes at least. out: square to the way it runs as seen from the eye, so a bend stays a bend;
// k: how many times further along the ground that spot is, which says how near it is (the land there must not hide it).
// The JS twin of the shader below.
export function wider(mid, a, px, least) {
  const d = Math.hypot(...mid), v = mid.map((c) => c / d), l = Math.hypot(a[0], a[2]) || 1, t = [a[2] / l, 0, -a[0] / l];   // t: along the strip
  const n = [v[1] * t[2] - v[2] * t[1], v[2] * t[0] - v[0] * t[2], v[0] * t[1] - v[1] * t[0]], L = Math.hypot(...n); if (L < 1e-3) return { out: [0, 0, 0], k: 1, faint: 1 };
  const on = (n[0] * a[0] + n[1] * a[1] + n[2] * a[2]) / L, has = Math.max(Math.abs(on), 1e-6), want = Math.max(has, least * 0.5 * px * d), e = (want - has) * (on < 0 ? -1 : 1) / L;
  return { out: n.map((c) => c * e), k: Math.min(SLENDER.MAX, want / has), faint: Math.max(0.12, (has / want) ** SLENDER.FAINT) };
}
const WIDER = `
attribute vec4 side; uniform float linePx; varying float vFaint;`;
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`slender: ${a} is not in the shader any more`); return s.replace(a, b); };
// Inside onBeforeCompile, once its own begin_vertex and color_fragment are in. The mesh moves but never turns.
export function slender(sh, least) {
  sh.uniforms.linePx = LINE_PX;
  sh.vertexShader = swap(swap(sh.vertexShader, '#include <common>', `#include <common>${WIDER}`), '#include <project_vertex>', `
    #include <project_vertex>
    vFaint = 1.0;
    if (dot(side.xyz, side.xyz) > 0.0) {
      vec3 mid = (modelMatrix * vec4(position - side.xyz * side.w, 1.0)).xyz - cameraPosition; float d = length(mid);
      vec3 n = cross(mid / d, vec3(side.z, 0.0, -side.x) / max(length(side.xz), 1e-4)); float L = length(n);
      if (L > 1e-3) {
        float on = dot(n, side.xyz) / L, has = max(abs(on), 1e-6), want = max(has, d * ${least.toFixed(2)} / (projectionMatrix[1][1] * linePx));
        if (want > has) {
          vec4 g = projectionMatrix * (mvPosition + viewMatrix * vec4(side.xyz * side.w * (min(want / has, ${SLENDER.MAX.toFixed(1)}) - 1.0), 0.0));
          gl_Position = projectionMatrix * (mvPosition + viewMatrix * vec4(n / L * (on < 0.0 ? has - want : want - has) * side.w, 0.0));
          gl_Position.z = g.z / g.w * gl_Position.w; vFaint = max(0.12, pow(has / want, ${SLENDER.FAINT.toFixed(2)}));
        }
      }
    }`);
  sh.fragmentShader = swap(swap(sh.fragmentShader, '#include <common>', '#include <common>\nvarying float vFaint;'), '#include <opaque_fragment>', 'diffuseColor.a *= vFaint;\n#include <opaque_fragment>');
}
