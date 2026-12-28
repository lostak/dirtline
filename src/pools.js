// Swimming pools, as hotels in every resort have them: clear blue water in a rim of pale stone. They were drawn as lakes, and a lake
// ends where the land comes out of it: beside a hotel on a slope the water ran out over the street below. A pool ends at its wall, and
// where the ground falls away the wall goes down with it. All of a place's pools are one mesh in one draw call.
// poolSkin is pure (tested); src/water.js finds the pools and their level.
import * as THREE from '../vendor/three.module.min.js';
import { wettenAs } from './rain.js';

export const POOL = {
  RIM: 0.5, UP: 0.3, WATER: 0.14,       // m: how wide the stone round it is, how high over the pool's level its top is, and the water
  DOWN: [0.8, 5],                       // m the wall goes into the ground, and at most how far down it goes
  LEAST: 6,                             // m²: less is a tub
  STONE: [0.56, 0.52, 0.45], WALL: [0.4, 0.37, 0.32], TILE: [0.1, 0.32, 0.4], BLUE: [0.045, 0.3, 0.36],   // linear
};
export const isPool = (p) => p.cls === 'swimming_pool';
const area = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
// the ring d m further out, corners kept sharp but none longer than twice that
export function widen(ring, d) {
  const n = ring.length, s = area(ring) > 0 ? 1 : -1, out = [];
  for (let i = 0; i < n; i++) {
    const a = ring[(i + n - 1) % n], p = ring[i], b = ring[(i + 1) % n], N = (u, v) => { const x = v[0] - u[0], z = v[1] - u[1], L = Math.hypot(x, z) || 1; return [z / L * s, -x / L * s]; };
    const m = N(a, p), q = N(p, b), k = 1 + m[0] * q[0] + m[1] * q[1], t = d / Math.max(k, 0.5); out.push([p[0] + (m[0] + q[0]) * t, p[1] + (m[1] + q[1]) * t]);
  }
  return out;
}
// one pool { outer: [[x, z] ..], level } as triangles: { pos, col, pool: 1 a corner of the water, 0 of the stone, -1 of the wall }. ground(x, z) -> m or null
export function poolSkin(p, ground, o = { pos: [], col: [], pool: [] }) {
  const ring = p.outer.filter((q, i, L) => { const b = L[(i + 1) % L.length]; return Math.hypot(q[0] - b[0], q[1] - b[1]) > 0.05; }); if (ring.length < 3 || Math.abs(area(ring)) < POOL.LEAST) return o;
  const rim = widen(ring, POOL.RIM), n = ring.length, top = p.level + POOL.UP, wet = p.level + POOL.WATER, s = area(ring) > 0 ? 1 : -1;
  const tri = (a, b, c, col, w) => { for (const v of [a, b, c]) { o.pos.push(...v); o.col.push(...col); o.pool.push(w); } };
  const face = (a, b, c, d, col, w = 0) => (s > 0 ? (tri(a, b, c, col, w), tri(a, c, d, col, w)) : (tri(a, c, b, col, w), tri(a, d, c, col, w)));
  // (x to the right and z down the page: counted the other way round for a face to look up)
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), [])) { const A = ring[i], B = ring[j], C = ring[k], up = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) < 0, P = ([x, z]) => [x, wet, z]; tri(P(A), P(up ? B : C), P(up ? C : B), POOL.BLUE, 1); }
  const foot = rim.map(([x, z]) => { const g = ground(x, z); return Math.max(top - POOL.DOWN[1], Math.min(top, g ?? p.level) - POOL.DOWN[0]); });
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = ring[i], b = ring[j], A = rim[i], B = rim[j];
    face([a[0], wet - 0.1, a[1]], [b[0], wet - 0.1, b[1]], [b[0], top, b[1]], [a[0], top, a[1]], POOL.TILE);          // the tiles over the water
    face([a[0], top, a[1]], [b[0], top, b[1]], [B[0], top, B[1]], [A[0], top, A[1]], POOL.STONE);
    face([A[0], top, A[1]], [B[0], top, B[1]], [B[0], foot[j], B[1]], [A[0], foot[i], A[1]], POOL.WALL, -1);
  }
  return o;
}
// is (x, z) on a pool's water or its stone?
export const onRim = (p, x, z) => { const r = p.rim ||= widen(p.outer, POOL.RIM); let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };

export function poolMaterial(time) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.time = time;
    sh.vertexShader = 'attribute float pool;\nvarying float vPool; varying vec3 vAt;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPool = pool; vAt = position;');
    sh.fragmentShader = 'uniform float time;\nvarying float vPool; varying vec3 vAt;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float poolFar = max(fwidth(vAt.x), fwidth(vAt.z));
      if (vPool > 0.5) {
        // the net of light the ripples throw on the floor, and the floor's tiles
        vec2 q = vAt.xz * 1.7; q += 0.6 * vec2(sin(q.y * 1.3 + time * 0.9), cos(q.x * 1.1 - time * 0.7)); q += 0.3 * vec2(sin(q.y * 2.9 - time * 1.1), cos(q.x * 2.7 + time * 1.3));
        float net = 1.0 - min(abs(sin(q.x)), abs(sin(q.y))); net *= net; net *= net; vec2 t = abs(fract(vAt.xz * 2.0) - 0.5);
        diffuseColor.rgb *= 1.0 + (0.9 * net * net - 0.12) * clamp(1.4 - poolFar * 6.0, 0.0, 1.0) - 0.16 * step(0.46, max(t.x, t.y)) * clamp(1.0 - poolFar * 25.0, 0.0, 1.0);
      } else {
        // flagstones, and courses of blocks in the wall
        vec2 w = vec2((vAt.x + vAt.z) * 0.9, vAt.y * 3.0); w.x += 0.5 * mod(floor(w.y), 2.0); vec2 t = abs(fract(vPool < -0.5 ? w : vAt.xz * 1.6) - 0.5); diffuseColor.rgb *= 1.0 - 0.22 * step(0.475, max(t.x, t.y)) * clamp(1.0 - poolFar * 20.0, 0.0, 1.0);
      }`).replace('#include <opaque_fragment>', `
      #ifdef USE_FOG
      if (vPool > 0.5) { vec3 toEye = normalize(vViewPosition); float flat1 = 1.0 - clamp(dot(normal, toEye), 0.0, 1.0); outgoingLight = mix(outgoingLight, fogColor * vec3(0.7, 0.85, 1.05), 0.04 + 0.7 * flat1 * flat1 * flat1 * flat1); }
      #endif
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'dl-pool-1'; return wettenAs(m, 'roof', undefined, 'rock', 'if (vPool > 0.5) matR = 0.0;');   // (the water mirrors for itself)
}
// all of them, whose level is known, as one mesh; null when there is none
export function poolMesh(pools, ground, mat) {
  const o = { pos: [], col: [], pool: [] }; for (const p of pools) if (p.level != null) poolSkin(p, ground, o); if (!o.pos.length) return null;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3)); g.setAttribute('pool', new THREE.Float32BufferAttribute(o.pool, 1)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.name = 'pools'; m.receiveShadow = true; m.matrixAutoUpdate = false; return m;
}
