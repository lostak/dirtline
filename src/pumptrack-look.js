// What a pump track looks like (src/pumptrack.js has its shape): fine black asphalt with white edges, orange where one pushes down, turf on the
// banks and in the middle, the line with its two flags. Fetched when the first one goes up.
import * as THREE from '../vendor/three.module.min.js';
import { LOOP, PUMP, bendAt, onLoop, shapeAt, spotOn, topOf } from './pumptrack.js';
import { Shape } from './lifts.js';
import { wettenAs } from './rain.js';
import { featherFlag } from './featherflag.js';

const f = (v) => v.toFixed(4), RIM = PUMP.HALF + PUMP.EDGE;
// points across: the asphalt, close together where a turn is steep; and its side, down to the turf
const ACROSS = [-1, -0.94, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 0.94, 1].map((k) => k * PUMP.HALF), SIDE = [0, 0.12, 0.3, 0.5, 0.7, 0.88, 1].map((k) => PUMP.HALF + k * PUMP.EDGE);
const at = (i) => { const k = (i + LOOP.N) % LOOP.N; return { s: i * LOOP.step, i: k, t: 0, p: LOOP.pts[k], d: LOOP.dir[k] }; };

// { tar, turf }: two meshes by (x, y, z) from the middle of it, y over its own height there; spot: m along and across
// land: [r, g, b, how dry]: the country's own colour
export function pumpGeometry(b, land = [0.09, 0.14, 0.035, 0], fine = true) {
  const tar = { pos: [], spot: [], idx: [] }, turf = { pos: [], spot: [], idx: [] }, step = fine ? 1 : 2, y0 = b.bed.y, flat = (a, e) => b.bed.ga * a + b.bed.ge * e;
  const put = (M, o, c, drop = 0) => { const a = o.p[0] + o.d[1] * c, e = o.p[1] - o.d[0] * c, p = spotOn(b, a, e); M.pos.push(p.x - b.x, flat(a, e) + (Math.abs(c) < RIM ? shapeAt(o, c) : 0) - drop, p.z - b.z); M.spot.push(o.s, c); return M.pos.length / 3 - 1; };
  const sheet = (M, cs, drop, flip) => { let was = null; for (let i = 0; i <= LOOP.N; i += step) { const o = at(i), bend = LOOP.turn[o.i], row = cs.map((c, k) => { if (drop && bend > 0.02) c = RIM + (c - RIM) * Math.min(1, (0.96 / bend - RIM) / (cs.at(-1) - RIM)); return put(M, o, c, drop ? drop(k, c) : 0); });   // (round the inner turn the bank meets itself: no further than its middle)
    if (was) for (let k = 0; k + 1 < row.length; k++) { const q = [was[k], was[k + 1], row[k + 1], row[k]]; if (flip) q.reverse(); M.idx.push(q[0], q[1], q[2], q[0], q[2], q[3]); } was = row; } };
  sheet(tar, ACROSS, null, false);
  sheet(turf, SIDE, null, false); sheet(turf, SIDE.map((c) => -c), null, true);                                        // both sides of the asphalt
  const out = [0, 1, 2, 3].map((k) => RIM + k * (PUMP.FILL + 0.4) * PUMP.BANKS / 3); sheet(turf, out, (k, c) => (c - RIM) / PUMP.BANKS, false);   // and the bank round all of it, into the hill
  // the middle: one flat piece
  const ring = []; for (let i = 0; i < LOOP.N; i += 3) { const { p, d } = at(i); ring.push(new THREE.Vector2(p[0] - d[1] * RIM, p[1] + d[0] * RIM)); }
  const from = turf.pos.length / 3; for (const q of ring) { const p = spotOn(b, q.x, q.y); turf.pos.push(p.x - b.x, flat(q.x, q.y), p.z - b.z); turf.spot.push(0, -RIM - 1); } for (const [p, q, r] of THREE.ShapeUtils.triangulateShape(ring, [])) turf.idx.push(from + p, from + q, from + r);
  const made = (M) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(M.pos, 3)); g.setAttribute('spot', new THREE.Float32BufferAttribute(M.spot, 2)); g.setIndex(M.idx); g.computeVertexNormals(); join(g, M === tar ? [ACROSS.length] : [SIDE.length, SIDE.length, out.length]); if (M === turf) { const L = new Float32Array(M.pos.length / 3 * 4); for (let i = 0; i < L.length; i++) L[i] = land[i % 4]; g.setAttribute('land', new THREE.BufferAttribute(L, 4)); } g.computeBoundingSphere(); return g; };
  // (the first row of a sheet is its last: one normal for both, or a crease would show across the line)
  const join = (g, widths) => { const n = g.attributes.normal, rows = Math.floor(LOOP.N / step) + 1; let o = 0; for (const w of widths) { for (let k = 0; k < w; k++) { const i = o + k, j = o + (rows - 1) * w + k, v = [n.getX(i) + n.getX(j), n.getY(i) + n.getY(j), n.getZ(i) + n.getZ(j)], L = Math.hypot(...v) || 1; n.setXYZ(i, v[0] / L, v[1] / L, v[2] / L); n.setXYZ(j, v[0] / L, v[1] / L, v[2] / L); } o += rows * w; } };
  return { tar: made(tar), turf: made(turf), y0 };
}

const NOISE = `
  float hashP(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float noiseP(vec2 p) { vec2 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u); return mix(mix(hashP(i), hashP(i + vec2(1.0, 0.0)), u.x), mix(hashP(i + vec2(0.0, 1.0)), hashP(i + vec2(1.0, 1.0)), u.x), u.y); }`;
function painted(body, key, kind, snow, land = false) {
  const m = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute vec2 spot; varying vec2 vSpot; varying vec3 vLies;${land ? ' attribute vec4 land; varying vec4 vLand;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvSpot = spot; vLies = position;${land ? ' vLand = land;' : ''}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vSpot; varying vec3 vLies;${land ? ' varying vec4 vLand;' : ''}${NOISE}\nfloat over(float e, float v) { float w = fwidth(v) * 0.75 + 1e-4; return smoothstep(e - w, e + w, v); }`).replace('#include <color_fragment>', `#include <color_fragment>\n{ ${body} }`);
  };
  m.customProgramCacheKey = () => key; return wettenAs(m, kind, snow);
}
export const tarMaterial = () => painted(`
  float s = vSpot.x, c = vSpot.y, a = abs(c), near = clamp(1.0 - fwidth(c) * 22.0, 0.0, 1.0);
  // fine black asphalt: chips up close, rolled lanes and a little dust further off, paler where everybody rides
  float chips = hashP(floor(vLies.xz * 210.0)), lanes = noiseP(vec2(s * 0.35, c * 2.3)), dust = noiseP(vLies.xz * 1.7);
  vec3 tar = vec3(0.034, 0.035, 0.038) * (0.86 + 0.28 * lanes) * mix(1.0, 0.72 + 0.62 * chips, near * 0.75); tar += vec3(0.020, 0.018, 0.014) * smoothstep(0.35, 0.95, dust) + vec3(0.012) * (1.0 - smoothstep(0.15, 0.55, a));
  float worn = 0.82 + 0.18 * smoothstep(0.25, 0.6, noiseP(vLies.xz * 9.0));
  // where one pushes: bars pointing the way you go, from the hollow up the face
  float w = s * ${f(PUMP.WAVES / LOOP.len)}, u = fract(w - ${f(PUMP.PUSH[0] % 1)}) / ${f(PUMP.PUSH[1] - PUMP.PUSH[0])}, on = (1.0 - over(1.0, u)) * (1.0 - over(${f(PUMP.HALF * 0.62)}, a));
  float q = (s + a * 0.55) / 0.62, k = fract(q), e = fwidth(q) + 1e-4, bar = smoothstep(0.0, e, k) * (1.0 - smoothstep(0.52 - e, 0.52, k)); bar = mix(bar, 0.52, smoothstep(0.35, 1.0, e));
  tar = mix(tar, vec3(0.90, 0.17, 0.016) * worn, on * bar * step(u, 1.5));
  // its edges, and the line: two rows of squares
  tar = mix(tar, vec3(0.62, 0.63, 0.61) * worn, over(${f(PUMP.HALF - 0.16)}, a) * (1.0 - over(${f(PUMP.HALF - 0.07)}, a)));
  float l = s < ${f(LOOP.len / 2)} ? s : s - ${f(LOOP.len)}; if (abs(l) < 0.34) { float sq = mod(floor(c / 0.3) + floor(l / 0.3), 2.0); tar = mix(tar, mix(vec3(0.02), vec3(0.66), sq) * worn, 1.0 - over(0.3, abs(l))); }
  diffuseColor.rgb = tar;`, 'dirtline-pump-tar', 'asphalt', 0);
export const turfMaterial = () => painted(`
  // laid turf: blades up close, its rolls further off, a strip of bare earth against the asphalt
  vec2 p = vLies.xz; float near = clamp(1.0 - fwidth(p.x) * 14.0, 0.0, 1.0), a = abs(vSpot.y);
  float blades = noiseP(p * vec2(58.0, 41.0)) * 0.6 + noiseP(p.yx * vec2(97.0, 71.0)) * 0.4, tufts = noiseP(p * 5.3), fields = noiseP(p * 0.33 + 7.0), rolls = noiseP(vec2(floor(p.x / 0.6) * 3.1, floor(p.y / 1.9 + hashP(vec2(floor(p.x / 0.6), 3.0))) * 7.7));
  // laid turf where the land is green; where it is dry, the country's own earth, raked, with its gravel
  float dry = smoothstep(0.25, 0.75, vLand.w), grit = hashP(floor(p * 26.0)) * 0.5 + hashP(floor(p * 71.0)) * 0.5, rake = noiseP(vec2(p.x * 9.0 + p.y * 2.0, p.y * 0.7));
  vec3 turf = mix(vec3(0.060, 0.115, 0.024), vec3(0.125, 0.165, 0.045), fields * 0.6 + tufts * 0.4); turf = mix(turf, vLand.rgb * (0.8 + 0.4 * tufts), 0.45) * (0.92 + 0.16 * rolls) * mix(1.0, 0.55 + 0.9 * blades, near * 0.8);
  vec3 earth = vLand.rgb * (0.82 + 0.2 * fields + 0.1 * rake) * mix(1.0, 0.72 + 0.56 * grit, near); vec3 green = mix(turf, earth, dry);
  float bare = (1.0 - smoothstep(0.02, 0.2, a - ${f(PUMP.HALF)} + (tufts - 0.5) * 0.16)) * step(${f(PUMP.HALF - 0.01)}, a); vec3 soil = vec3(0.115, 0.075, 0.045) * (0.75 + 0.5 * blades);
  diffuseColor.rgb = mix(green, soil, bare);`, 'dirtline-pump-turf', 'soil', 0.95, true);

// the flags at the line
function lineShape(b) {
  const M = new Shape(), o = at(0), [dx, dz] = b.d, way = [dx * o.d[1] - dz * o.d[0], dz * o.d[1] + dx * o.d[0]]; M.at(0, 0, 0);
  for (const k of [-1, 1]) { const c = k * (RIM + 0.15), a = o.p[0] + o.d[1] * c, e = o.p[1] - o.d[0] * c, p = spotOn(b, a, e); featherFlag(M, [p.x - b.x, b.bed.ga * a + b.bed.ge * e, p.z - b.z], way, k > 0); } return M;
}

export class PumpLook {
  constructor(scene) { this.scene = scene; this.at = new Map(); this.tar = this.turf = this.cloth = null; }
  // pumps: those that stand (with their bed); how one is built goes by its bed, so once more when better heights moved that
  // land(b): { rgb, dry } of the country round it, or null
  show(pumps, land = () => null) {
    for (const [key, o] of this.at) if (!pumps.some((b) => b.key === key)) this.off(key, o);
    for (const b of pumps) {
      const was = this.at.get(b.key); if (!b.bed || was && Math.abs(was.y - b.bed.y) < 0.01) continue; if (was) this.off(b.key, was);
      const L = land(b), g = pumpGeometry(b, L ? [...L.rgb, L.dry] : undefined), M = [new THREE.Mesh(g.tar, this.tar ||= tarMaterial()), new THREE.Mesh(g.turf, this.turf ||= turfMaterial()), new THREE.Mesh(lineShape(b).geometry('#ffffff'), this.cloth ||= wettenAs(new THREE.MeshLambertMaterial({ vertexColors: true }), 'roof', 0))];
      ['pump track', 'pump turf', 'pump flags'].forEach((n, i) => { const m = M[i]; m.name = n; m.position.set(b.x, b.bed.y, b.z); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); this.scene.add(m); }); this.at.set(b.key, { y: b.bed.y, M });
    }
  }
  off(key, o) { for (const m of o.M) { this.scene.remove(m); m.geometry.dispose(); } this.at.delete(key); }
  clear() { for (const [k, o] of this.at) this.off(k, o); }
}
