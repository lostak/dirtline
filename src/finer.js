// High-poly shapes, made from the plain ones: what stands close to you is cut into smaller triangles that follow a curve where the plain shape has an edge, so an
// outline against the sky bends and is not cut with a knife. Flat faces stay flat (they are what makes a stone a stone); only toward an edge, where the
// faces' ways out differ, does the surface round off (Phong tessellation, Boubekeur and Alexa 2008), and a little unevenness finer than the plain
// shape could hold breaks the long straight edges. Everything a corner knows (color, which way its texture lies) comes along.
// Pure: worked out once for a shape, never for each stone.
import * as THREE from '../vendor/three.module.min.js';

// ROUND: how far the surface goes to the curve; ROUGH: how uneven, of the shape's radius; FINE: how many times finer near you, by the picture's quality (1: not)
export const FINER = { ROUND: 0.72, ROUGH: 0.016, OFTEN: 6.5, FINE: { low: 1, medium: 2, high: 3 } };

const key = (P, i) => `${P[i * 3].toFixed(3)},${P[i * 3 + 1].toFixed(3)},${P[i * 3 + 2].toFixed(3)}`;
/** The way out at each corner, shared by all the triangles that meet there (each counts by its size): the same for all of them, so no gap opens */
export function outward(P) {
  const n = P.length / 3, sum = new Map(), out = new Float32Array(n * 3), K = Array.from({ length: n }, (_, i) => key(P, i));
  for (let t = 0; t < n; t += 3) {
    const a = t * 3, u = [0, 1, 2].map((j) => P[a + 3 + j] - P[a + j]), v = [0, 1, 2].map((j) => P[a + 6 + j] - P[a + j]), f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (let c = 0; c < 3; c++) { const s = sum.get(K[t + c]) || [0, 0, 0]; for (let j = 0; j < 3; j++) s[j] += f[j]; sum.set(K[t + c], s); }
  }
  for (let i = 0; i < n; i++) { const s = sum.get(K[i]), l = Math.hypot(...s) || 1; for (let j = 0; j < 3; j++) out[i * 3 + j] = s[j] / l; }
  return out;
}
/** Smooth and never the same twice: -1..1 */
export const uneven = (x, y, z, k = FINER.OFTEN) => (Math.sin(x * k + 1.7 * Math.sin(y * k * 0.7 + 0.6)) + Math.sin(y * k * 1.13 + 1.9 * Math.sin(z * k * 0.8 + 2.1)) + Math.sin(z * k * 0.93 + 1.6 * Math.sin(x * k * 0.75 + 4.2))) / 3;

/** g (triangles with corners of their own) with every triangle cut into m x m, rounded and a little rough. Its attributes come along; the normals are the caller's to work out */
export function finer(g, m, { round = FINER.ROUND, rough = FINER.ROUGH } = {}) {
  if (m <= 1) return g; if (g.index) throw new Error('finer: a shape without an index');
  const P = g.attributes.position.array, N = outward(P), names = Object.keys(g.attributes).filter((n) => n !== 'position' && n !== 'normal'), tris = P.length / 9, at = [], out = new Float32Array(tris * m * m * 9), more = names.map((n) => new g.attributes[n].array.constructor(tris * m * m * 3 * g.attributes[n].itemSize));
  for (let i = 0; i < m; i++) for (let j = 0; j < m - i; j++) { at.push([i, j], [i + 1, j], [i, j + 1]); if (j < m - i - 1) at.push([i + 1, j], [i + 1, j + 1], [i, j + 1]); }
  let v = 0; for (let t = 0; t < tris; t++) for (const [i, j] of at) {
    const w = [1 - (i + j) / m, i / m, j / m], p = [0, 0, 0], n = [0, 0, 0], q = [0, 0, 0]; for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) { p[k] += w[c] * P[(t * 3 + c) * 3 + k]; n[k] += w[c] * N[(t * 3 + c) * 3 + k]; }
    // where the three corners' own planes have this spot, and the mean of that
    for (let c = 0; c < 3; c++) { const o = (t * 3 + c) * 3; let d = 0; for (let k = 0; k < 3; k++) d += (p[k] - P[o + k]) * N[o + k]; for (let k = 0; k < 3; k++) q[k] += w[c] * (p[k] - d * N[o + k]); }
    const l = Math.hypot(...n) || 1, e = rough * uneven(p[0], p[1], p[2]); for (let k = 0; k < 3; k++) out[v * 3 + k] = p[k] + (q[k] - p[k]) * round + n[k] / l * e;
    names.forEach((name, a) => { const s = g.attributes[name].itemSize, A = g.attributes[name].array; for (let k = 0; k < s; k++) { let x = 0; for (let c = 0; c < 3; c++) x += w[c] * A[(t * 3 + c) * s + k]; more[a][v * s + k] = x; } }); v++;
  }
  const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.BufferAttribute(out, 3)); names.forEach((n, a) => f.setAttribute(n, new THREE.BufferAttribute(more[a], g.attributes[n].itemSize, g.attributes[n].normalized))); return f;
}
