// Draws the trail's rocks and roots (src/detail.js) near the rider: two instanced draw calls, refilled as
// the rider moves. Each sits on the surface the tyres touch, so what you see is what the bike rides over.
import * as THREE from '../vendor/three.module.min.js';
import { wettenAs } from './rain.js';
import { ROOT_DIVE, ROOTS } from './detail.js';
import { SOIL, SOIL_U } from './soil.js';
import { stoneColor } from './cliff.js';

// Facets softened: every corner's normal leans from its own face's (hard 1) to the mean of the faces that meet there, so
// a stone has worn edges instead of a cut gem's.
export function wornNormals(g, hard) {
  g.computeVertexNormals();
  const P = g.attributes.position, N = g.attributes.normal, sum = new Map(), at = (i) => `${P.getX(i).toFixed(3)},${P.getY(i).toFixed(3)},${P.getZ(i).toFixed(3)}`;
  for (let i = 0; i < P.count; i++) { const k = at(i), s = sum.get(k) || [0, 0, 0]; s[0] += N.getX(i); s[1] += N.getY(i); s[2] += N.getZ(i); sum.set(k, s); }
  for (let i = 0; i < P.count; i++) {
    const s = sum.get(at(i)), l = Math.hypot(...s) || 1, n = [N.getX(i), N.getY(i), N.getZ(i)].map((v, k) => v * hard + s[k] / l * (1 - hard)), m = Math.hypot(...n) || 1;
    N.setXYZ(i, n[0] / m, n[1] / m, n[2] / m);
  }
  return g;
}
// A rock: a ball with flat faces split off it (seeded), a little uneven, whole underneath too
// (on a steep slope its lower side comes out of the ground), darker there.
// Its top is at 1, so a trail stone stands exactly as high as the bump the tyres feel. One shape, varied per instance by
// scale and yaw.
const CUTS = [[0.25, 1, 0.1, 0.72], [0.95, 0.35, 0.2, 0.74], [-0.7, 0.45, 0.6, 0.7], [-0.35, 0.5, -0.85, 0.66], [0.6, 0.3, -0.75, 0.82], [0.3, 0.25, 0.95, 0.8], [-1, 0.1, -0.15, 0.86], [-0.35, 0.9, 0.3, 0.8]];
export function rockGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 2), P = g.attributes.position; let top = 0;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
    let k = 1; for (const [a, b, c, d] of CUTS) { const l = Math.hypot(a, b, c), t = (x * a + y * b + z * c) / l; if (t > 0.05) k = Math.min(k, d / t); }
    k *= 0.97 + 0.06 * (h - Math.floor(h)); P.setXYZ(i, x * k * 1.12, y * k, z * k * 1.12); top = Math.max(top, y * k);
  }
  for (let i = 0; i < P.count; i++) if (P.getY(i) > 0) P.setY(i, P.getY(i) / top);
  wornNormals(g, 0.4);
  const col = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) { const v = 0.62 + 0.38 * Math.max(0, Math.min(1, (P.getY(i) + 0.35) / 1.2)); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = v; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return faceWays(g);
}
// Which way each triangle of a stone looks most (0 x, 1 y, 2 z), so that its texture is laid on it square and no side
// smears it. Worked out once for the shape: the change-over always runs along an edge.
export function faceWays(g) {
  const P = g.attributes.position, way = new Float32Array(P.count), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < P.count; i += 3) {
    a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1).sub(a); c.fromBufferAttribute(P, i + 2).sub(a); b.cross(c);
    const n = [Math.abs(b.x), Math.abs(b.y), Math.abs(b.z)], k = n.indexOf(Math.max(...n)); way[i] = way[i + 1] = way[i + 2] = k;
  }
  g.setAttribute('way', new THREE.BufferAttribute(way, 1)); return g;
}
// The face of a stone (src/rock-paint.js): chips, cracks and minerals close to, blotches and lichen at a larger size, and the
// local dirt dusted up its foot. Laid on at its true size whatever the stone's, and no two stones show the same piece.
export const STONE_MAP = { value: null };   // (src/world.js puts it here)
export const STONE_LOOK = { FINE: 0.95, COARSE: 0.33, GRAIN: 0.85, BLOTCH: 0.55, LICHEN: 0.5, DIRT: [0.42, 0.75] };
// size: how many times bigger all of it is, for bigger rocks
export function stoneLook(m, size = 1) {
  const was = m.onBeforeCompile, K = STONE_LOOK, f = (v) => v.toFixed(3);
  m.onBeforeCompile = (sh, r) => {
    was.call(m, sh, r); sh.uniforms.stoneMap = STONE_MAP; sh.uniforms.soilK = SOIL_U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float way;\nvarying vec3 vStone;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  { vec3 sp = transformed * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    vStone = vec3((way < 0.5 ? sp.zy : way < 1.5 ? sp.xz : sp.xy) + fract(instanceMatrix[3].xz * 0.371) * ${f(size * 7)}, position.y); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vStone;\nuniform sampler2D stoneMap;\nuniform vec3 soilK;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  { float fine = texture2D(stoneMap, vStone.xy * ${f(K.FINE / size)}).r - 0.5; vec4 far = texture2D(stoneMap, vStone.xy * ${f(K.COARSE / size)} + 0.31);
    diffuseColor.rgb *= (1.0 + ${f(2 * K.GRAIN)} * fine) * (1.0 + ${f(2 * K.BLOTCH)} * (far.b - 0.5));
    float lich = far.g * ${f(K.LICHEN)} * smoothstep(-0.3, 0.05, fine);
    diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * vec3(1.42, 1.46, 1.24), lich);
    float foot = 1.0 - smoothstep(-0.05, ${f(K.DIRT[0])}, vStone.z - fine * 0.5);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${SOIL.REF.map((v) => v.toFixed(4)).join(', ')}) * soilK, foot * ${f(K.DIRT[1])}); }`);
  };
  const key = m.customProgramCacheKey; m.customProgramCacheKey = () => key.call(m) + '-rock' + size;
  return m;
}
// A root: a tube along x (thick end at -x), scaled to its length and thickness; the shader bends it, thins it and takes
// its ends down into the soil exactly as the bump the tyres feel does (src/detail.js itemHeight). LOOKS.FLAT: its width
// against its height, as wide as the bump is at half its height. Two or three thin feeders split off it and wander away
// over the dirt ([where, to which side, how far along] in FEED): too thin to feel, and only drawn.
export const ROOT_LOOK = { FLAT: 0.74, KNOB: 0.16, FEED: [[-0.2, 1, 0.3], [0.02, -1, 0.34], [0.16, 1, 0.26]], THIN: 0.3, AWAY: 0.55, FAR: [4, 7.5] };
export function rootGeometry() {
  const pos = [], side = [], idx = [], ring = (n, x, r, feed) => { for (let j = 0; j < n; j++) { const a = (j / n) * Math.PI * 2; pos.push(x, Math.sin(a) * r, Math.cos(a) * r); side.push(...feed); } };
  const tube = (n, segs, x0, x1, r, feed) => {
    const o = pos.length / 3; for (let i = 0; i <= segs; i++) ring(n, x0 + (x1 - x0) * (i / segs), r, feed(i / segs));
    for (let i = 0; i < segs; i++) for (let j = 0; j < n; j++) { const p = o + i * n + j, q = o + i * n + (j + 1) % n; idx.push(p, p + n, q, q, p + n, q + n); }
  };
  tube(6, 18, -0.5, 0.5, 1, () => [0, 0]);
  for (const [at, s, l] of ROOT_LOOK.FEED) tube(3, 5, at, at + l, ROOT_LOOK.THIN, (k) => [s, k]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aFeed', new THREE.Float32BufferAttribute(side, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// aRoot: bow and wave against the thickness, thinning, the diving ends' share of the length. aRootY: how the ground curves
// along it, against the thickness (at t = 1/2 it lies a quarter of this higher than a straight line)
export const rootShape = (it, o, k) => { o[k] = (it.bow || 0) / it.th; o[k + 1] = (it.wave || 0) / it.th; o[k + 2] = it.thin || 0; o[k + 3] = ROOT_DIVE / it.len; };
// how a root lies: the ground's rise along it (m a metre) and its curve (m at t = 1, from ends a and b, at t = -ENDS and ENDS)
export const ENDS = 0.4;
export const rootLie = (len, y, a, b) => [(b - a) / (2 * ENDS * len), ((a + b) / 2 - y) / (ENDS * ENDS)];
export const ROOT_GLSL = `
  { float t = position.x, rl = length(instanceMatrix[0].xyz), rt = length(instanceMatrix[2].xyz), seedR = aRoot.x + aRoot.y,
      in_ = min(min(1.0, (0.5 - abs(t)) / aRoot.w), max(0.0, ${ROOTS.OUT.toFixed(3)} + ${ROOTS.SWING.toFixed(3)} * sin(t * ${(ROOT_DIVE * 6.2832 / ROOTS.WAVE).toFixed(4)} / aRoot.w + aRoot.x + aRoot.y)));
    vRoot = vec4(t * rl, position.z, position.y, seedR);
    float knob = sin(t * rl * 9.0 + seedR * 3.0) * 0.6 + sin(t * rl * 21.0 + seedR) * 0.4;
    transformed.yz *= (1.0 - aRoot.z * t) * (0.4 + 0.6 * in_);
    transformed.z *= ${ROOT_LOOK.FLAT.toFixed(2)} * (1.0 + knob * ${ROOT_LOOK.KNOB.toFixed(2)});
    transformed.y -= (1.0 - in_) * 0.75;
    { float e = 1.0 - min(1.0, (0.5 - abs(t)) / aRoot.w); transformed.y -= e * e * (0.5 + 0.05 / rt); }   // (and its very ends well under, turf lies lower than the trail)
    transformed.z += aRoot.x * 4.0 * t * t + aRoot.y * sin(t * 6.2832) + sin(t * rl * 5.3 + seedR * 2.0) * 0.2;
    if (aFeed.x != 0.0) {
      // a feeder: from the root's side out over the dirt, wandering, thinner to its end, which goes under
      // (gone past FAR metres, where it is thinner than a pixel and would come out as dots)
      float k = aFeed.y, gone = smoothstep(${ROOT_LOOK.FAR.map((v) => v.toFixed(1)).join(', ')}, distance(cameraPosition, instanceMatrix[3].xyz)); vRoot.yz = position.zy / ${ROOT_LOOK.THIN.toFixed(2)};
      transformed.yz = position.yz * min(1.0, 0.035 / rt * ${(1 / ROOT_LOOK.THIN).toFixed(2)}) * (1.0 - 0.55 * k) * (1.0 - gone);
      transformed.y += 0.1 - 0.45 * k * k * k - gone * 0.6;
      transformed.z += aRoot.x * 4.0 * t * t + aRoot.y * sin(t * 6.2832) + aFeed.x * (k * (0.6 + 0.4 * fract(seedR * 7.3)) * ${ROOT_LOOK.AWAY.toFixed(2)} + sin(k * 7.0 + seedR) * 0.04 * k) / rt;
    }
    transformed.y += aRootY * t * t; }`;
// Worn pale and smooth on top, where tyres polish it; furrowed bark down its sides, dark with soil where it goes under
export const ROOT_BARK = `
  { float a = atan(vRoot.y, vRoot.z), up = vRoot.z;
    vec2 bp = vec2(vRoot.x * 7.0 + vRoot.w * 13.0 + a * 0.6, a * 2.6);
    float grain = rtN(bp), worn = smoothstep(0.35, 0.95, up) * smoothstep(0.3, 0.7, rtN(vec2(vRoot.x * 2.3 + vRoot.w * 5.0, 3.0)));
    float crack = smoothstep(0.0, 0.3, abs(rtN(bp * vec2(1.0, 1.9) + 7.0) * 2.0 - 1.0));
    diffuseColor.rgb *= mix(0.3, 1.0, smoothstep(-0.25, 0.65, up)) * mix(0.62 + 0.55 * grain, 1.0, worn * 0.7) * mix(0.55 + 0.45 * crack, 1.0, worn * 0.6);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.2 + vec3(0.055, 0.045, 0.033), worn); }`;
function rootMaterial() {
  const m = wettenAs(new THREE.MeshLambertMaterial({ color: '#7d6a57' }), 'wood'), was = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    was.call(m, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aRoot; attribute float aRootY; attribute vec2 aFeed; varying vec4 vRoot;').replace('#include <begin_vertex>', '#include <begin_vertex>' + ROOT_GLSL);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vRoot;
float rtH(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float rtN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(rtH(i), rtH(i + vec2(1, 0)), f.x), mix(rtH(i + vec2(0, 1)), rtH(i + vec2(1, 1)), f.x), f.y); }`).replace('#include <color_fragment>', '#include <color_fragment>' + ROOT_BARK);
  };
  m.customProgramCacheKey = () => key.call(m) + '-root2';
  return m;
}

// The trail's surface is drawn a little nearer than it is (polygonOffset, src/world.js trailMaterial), more the lower the
// look along it: a root 5 cm high crossing the trail was hidden by it, but not from the wheels. So rocks and roots are
// tested as if nearer too: PULL[0] m + PULL[1] m a metre squared away, PULL[2] m at most.
export const PULL = [0.06, 0.003, 1.5];
export const pullAt = (d) => Math.min(PULL[2], PULL[0] + PULL[1] * d * d);
const nearer = (m) => {
  const was = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => { was.call(m, sh, r); sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  { float pd = length(mvPosition.xyz), pg = min(${PULL[2].toFixed(2)}, ${PULL[0].toFixed(3)} + ${PULL[1].toFixed(4)} * pd * pd); gl_Position.z += projectionMatrix[3][2] * pg / max(pd - pg, 0.1); }`); };
  m.customProgramCacheKey = () => key.call(m) + '-near';
  return m;
};

// the turn that lays a stone on a slope: how far the ground falls over d metres along x and along z (45 degrees at most)
const FWD = new THREE.Vector3(0, 0, 1), LIE_UP = new THREE.Vector3(0, 1, 0), LIE_N = new THREE.Vector3();
export function lie(q, fx, fz, d) { const k = Math.min(1, d / Math.max(1e-9, Math.hypot(fx, fz))); return q.setFromUnitVectors(LIE_UP, LIE_N.set(fx * k, d, fz * k).normalize()); }

export class TrailDetailView {
  // R: draw radius around the rider (m)
  constructor(root, R) {
    this.root = root; this.R = R; this.cx = Infinity; this.cz = Infinity; this.index = null;
    const mat = nearer(stoneLook(wettenAs(new THREE.MeshLambertMaterial({ vertexColors: true }), 'rock')));
    this.rocks = new THREE.InstancedMesh(rockGeometry(), mat, 4000);
    this.roots = new THREE.InstancedMesh(rootGeometry(), nearer(rootMaterial()), 2500);
    this.shape = new THREE.InstancedBufferAttribute(new Float32Array(2500 * 4), 4); this.shape.setUsage(THREE.DynamicDrawUsage); this.roots.geometry.setAttribute('aRoot', this.shape);
    this.curve = new THREE.InstancedBufferAttribute(new Float32Array(2500), 1); this.curve.setUsage(THREE.DynamicDrawUsage); this.roots.geometry.setAttribute('aRootY', this.curve);
    for (const im of [this.rocks, this.roots]) {
      im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      root.add(im);
    }
    this.rocks.setColorAt(0, new THREE.Color(1, 1, 1)); this.rocks.instanceColor.setUsage(THREE.DynamicDrawUsage);
  }
  turn = 0; lying = [];   // where the stones lie, and how the ground falls there: their shadows (src/groundshade.js)
  setIndex(index) { this.index = index; this.cx = this.cz = Infinity; }
  // known(x, z), when given: is it known yet whether trees grow there? A desert trail must not start out full of roots
  known = null;
  more = null;    // (x, z, R) -> stones to draw that are not the trails' (a creek's, src/creek.js): only looked at, never ridden over
  // base(x, z): the drawn trail under the item; tint(x, z): the imagery's ground colour
  // (sRGB 0..255) or null: rocks are the local stone (red in Sedona, grey granite in Tahoe; src/cliff.js stoneColor)
  update(x, z, base, tint) {
    if (!this.index || (x - this.cx) ** 2 + (z - this.cz) ** 2 < 25) return;
    this.cx = x; this.cz = z;
    const items = this.more ? [...this.index.near(x, z, this.R), ...this.more(x, z, this.R)] : this.index.near(x, z, this.R);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), tip = new THREE.Quaternion();
    let nr = 0, nt = 0; const lying = [];
    for (const it of items) {
      if (it.kind === 'root' && this.known && !this.known(it.x, it.z)) continue;
      const y = base(it.x, it.z);
      if (it.kind === 'rock') {
        if (nr >= this.rocks.instanceMatrix.count) continue;
        // lying on the slope, not standing up from it
        q.setFromAxisAngle(up, it.yaw); const fx = y - base(it.x + 0.4, it.z), fz = y - base(it.x, it.z + 0.4); q.premultiply(lie(tip, fx, fz, 0.4)); if (it.h > 0.04) lying.push({ x: it.x, y, z: it.z, r: it.r, h: it.h, fx: fx / 0.4, fz: fz / 0.4 });
        // ellipsoid r x 1.6h x r, sunk so its top stands h above the surface, as the physics bump does
        s.set(it.r, it.h * 1.6, it.r * (0.8 + it.tone * 0.4)); p.set(it.x, y - it.h * 0.6, it.z);
        m.compose(p, q, s); this.rocks.setMatrixAt(nr, m);
        c.setRGB(...stoneColor(tint(it.x, it.z), it.tone)); this.rocks.setColorAt(nr, c); nr++;
      } else {
        if (nt >= this.roots.instanceMatrix.count) continue;
        // lying along the ground, down its slope and over its curve: a level one stood out of a bank at one end
        const e = it.len * ENDS, [rise, curve] = rootLie(it.len, y, base(it.x - it.dx * e, it.z - it.dz * e), base(it.x + it.dx * e, it.z + it.dz * e));
        q.setFromAxisAngle(up, -Math.atan2(it.dz, it.dx)).multiply(tip.setFromAxisAngle(FWD, Math.atan(rise))); this.curve.array[nt] = curve / it.th;
        s.set(it.len, it.th, it.th); p.set(it.x, y - it.th * 0.15, it.z);
        m.compose(p, q, s); this.roots.setMatrixAt(nt, m); rootShape(it, this.shape.array, nt * 4); const v = 0.72 + it.tone * 0.5; c.setRGB(v, v, v); this.roots.setColorAt(nt, c); nt++;
      }
    }
    this.rocks.count = nr; this.roots.count = nt;
    this.rocks.instanceMatrix.needsUpdate = true; this.rocks.instanceColor.needsUpdate = true; this.roots.instanceMatrix.needsUpdate = this.shape.needsUpdate = this.curve.needsUpdate = true; if (this.roots.instanceColor) this.roots.instanceColor.needsUpdate = true;
    this.shown = nr + nt; this.lying = lying; this.turn++;
  }
  dispose() { for (const im of [this.rocks, this.roots]) { this.root.remove(im); im.geometry.dispose(); im.material.dispose(); im.dispose(); } }
}
