// Draws the trail's rocks and roots (src/detail.js) near the rider: two instanced draw calls, refilled as
// the rider moves. Each sits on the surface the tyres touch, so what you see is what the bike rides over.
import * as THREE from '../vendor/three.module.min.js';
import { finer } from './finer.js';
import { partOf } from './matter.js';
import { sent } from './sent.js';
import { wettenAs } from './rain.js';
import { ROOT_DIVE, ROOTS } from './detail.js';
import { SOIL, SOIL_U } from './soil.js';
import { stoneColor } from './cliff.js';
import { overShade } from './castshade.js';
import { ROCK } from './rock-paint.js';
import { LOG, MOSS_U } from './deadwood.js';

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
// Its top is at 1, so a trail stone stands exactly as high as the bump the tyres feel. There are two: a rounded one, and one
// split along its beds, flat on top with steep sides (BLOCK). Both are in the one geometry, corner by corner (alt, altN: the
// other one's), and each stone is one or the other by where it lies (TWO_GLSL); scale and yaw do the rest.
const ROUND = [[0.25, 1, 0.1, 0.72], [0.95, 0.35, 0.2, 0.74], [-0.7, 0.45, 0.6, 0.7], [-0.35, 0.5, -0.85, 0.66], [0.6, 0.3, -0.75, 0.82], [0.3, 0.25, 0.95, 0.8], [-1, 0.1, -0.15, 0.86], [-0.35, 0.9, 0.3, 0.8]];
const BLOCK = [[0.14, 1, 0.06, 0.6], [1, 0.16, 0.12, 0.74], [-0.9, 0.12, 0.42, 0.78], [0.12, 0.1, 1, 0.68], [0.25, 0.14, -1, 0.72], [-0.6, 0.55, -0.55, 0.76], [0.75, 0.7, 0.6, 0.86]];
function stoneShape(cuts, fine = 1) {
  let g = new THREE.IcosahedronGeometry(1, 2), P = g.attributes.position, top = 0;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
    let k = 1; for (const [a, b, c, d] of cuts) { const l = Math.hypot(a, b, c), t = (x * a + y * b + z * c) / l; if (t > 0.05) k = Math.min(k, d / t); }
    k *= 0.97 + 0.06 * (h - Math.floor(h)); P.setXYZ(i, x * k * 1.12, y * k, z * k * 1.12); top = Math.max(top, y * k);
  }
  const stand = () => { for (let i = 0; i < P.count; i++) if (P.getY(i) > 0) P.setY(i, P.getY(i) / top); }; stand(); if (fine <= 1) return faceWays(wornNormals(g, 0.4));
  // near you (src/finer.js): its edges rounded, just as tall, each face with the texture the plain one has
  for (const n of ['normal', 'uv']) g.deleteAttribute(n); g = finer(faceWays(g), fine); P = g.attributes.position; top = 0; for (let i = 0; i < P.count; i++) top = Math.max(top, P.getY(i)); stand(); return wornNormals(g, 0.12);
}
export function rockGeometry(fine = 1) {
  const g = stoneShape(ROUND, fine), P = g.attributes.position, b = stoneShape(BLOCK, fine), W = g.attributes.way, col = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) { const v = 0.62 + 0.38 * Math.max(0, Math.min(1, (P.getY(i) + 0.35) / 1.2)); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = v; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('alt', b.attributes.position); g.setAttribute('altN', b.attributes.normal);
  g.setAttribute('altWay', b.attributes.way); return g;
}
// is the stone at (x, z) a block? The same in the shader (stones lie on a grid of their own, so a plain share of their place will do)
const TWO_GLSL = 'fract(instanceMatrix[3].x * 0.731 + instanceMatrix[3].z * 0.417) > 0.5';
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
// DEEP: m from its deepest crack to its highest edge, for a stone's own size; MOSS: from how far up it looks, .. all of it
export const STONE_LOOK = { FINE: 0.95, COARSE: 0.33, GRAIN: 0.85, BLOTCH: 0.55, LICHEN: 0.5, DIRT: [0.42, 0.75], DEEP: 0.034, STEEP: 1.1, MOSS: [0.3, 0.62] };
// size: how many times bigger all of it is, for bigger rocks. two: the shape has another in it. Moss grows on those that say so (aMoss, 0 .. 1), as much as
// the logs round there have
// foot: where in the shape's own measure it comes out of the ground
// moss and lichen on a stone mirror nothing, and its deep cracks little
export const MOSSED = `${partOf('bark', 'stoneMoss')} matK *= 0.4 + 0.6 * stoneH;`;
export function stoneLook(m, size = 1, two = false, foot = 0) {
  const was = m.onBeforeCompile, K = STONE_LOOK, f = (v) => v.toFixed(3), e = 1.5 / ROCK.SIZE;
  m.onBeforeCompile = (sh, r) => {
    was.call(m, sh, r); sh.uniforms.stoneMap = STONE_MAP; sh.uniforms.soilK = SOIL_U; sh.uniforms.mossK = MOSS_U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute float way; attribute float aMoss;\nvarying vec4 vStone;${two ? '\nattribute vec3 alt; attribute vec3 altN; attribute float altWay;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  { ${two ? `bool two = ${TWO_GLSL}; if (two) transformed = alt; float to = two ? altWay : way;` : 'float to = way;'}
    vec3 sp = transformed * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    vStone = vec4((to < 0.5 ? sp.zy : to < 1.5 ? sp.xz : sp.xy) + fract(instanceMatrix[3].xz * 0.371) * ${f(size * 7)}, transformed.y, aMoss); }`);
    if (two) sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n  if (${TWO_GLSL}) objectNormal = altN;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vStone;\nuniform sampler2D stoneMap;\nuniform vec3 soilK; uniform float mossK; float stoneH = 0.5, stoneMoss = 0.0;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  { vec4 near = texture2D(stoneMap, vStone.xy * ${f(K.FINE / size)}), far = texture2D(stoneMap, vStone.xy * ${f(K.COARSE / size)} + 0.31); float fine = near.r - 0.5; stoneH = near.a;
    diffuseColor.rgb *= (1.0 + ${f(2 * K.GRAIN)} * fine) * (1.0 + ${f(2 * K.BLOTCH)} * (far.b - 0.5));
    float lich = far.g * ${f(K.LICHEN)} * smoothstep(-0.3, 0.05, fine);
    diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * vec3(1.42, 1.46, 1.24), lich);
    // cushions of it on top, thinning out into the hollows down its sides
    if (vStone.w > 0.0) { float up = dot(normalize(vNormal), viewMatrix[1].xyz); stoneMoss = mossK * smoothstep(${f(K.MOSS[0])}, ${f(K.MOSS[1])}, 0.72 * up * vStone.w + 0.45 * (far.b - 0.5) + 0.5 * (0.5 - near.a) + 0.3 * (far.a - 0.5));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${LOG.MOSS.map((v) => v.toFixed(4)).join(', ')}) * (0.2 + 1.3 * near.r) * (0.35 + 1.1 * far.a) * vec3(0.8 + 0.7 * far.b, 1.0, 1.0), stoneMoss); }
    float foot = 1.0 - smoothstep(${f(foot - 0.05)}, ${f(foot + K.DIRT[0] * (1 - foot))}, vStone.z - fine * 0.5 - 0.25 * (far.b - 0.5));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${SOIL.REF.map((v) => v.toFixed(4)).join(', ')}) * soilK, foot * ${f(K.DIRT[1])} * (1.0 - wetP.w)); }`)   // (in winter there is snow at its foot, not mud)
      // its cracks and chips in the light: how steep they are along and across the painted face, and which way those run on the screen
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
  { vec2 at = vStone.xy * ${f(K.FINE / size)}, lean = clamp((vec2(texture2D(stoneMap, at + vec2(${e.toFixed(6)}, 0.0)).a, texture2D(stoneMap, at + vec2(0.0, ${e.toFixed(6)})).a) - stoneH) * ${f(K.DEEP * K.FINE / e)}, -${f(K.STEEP)}, ${f(K.STEEP)}) * (1.0 - 0.6 * stoneMoss);
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); vec2 ux = dFdx(vStone.xy), uy = dFdy(vStone.xy); float det = dot(px, r1);
    normal = normalize((abs(det) + 1e-9) * normal - sign(det) * (lean.x * (ux.x * r1 + uy.x * r2) + lean.y * (ux.y * r1 + uy.y * r2))); }`);
  };
  const key = m.customProgramCacheKey; m.customProgramCacheKey = () => key.call(m) + '-rock3' + size + (two ? 'b' : '');
  return m;
}
// A root: only what shows of it, a strip along x (thick end at -x) with a crest and sides that run out flat over the dirt,
// scaled to its length and thickness. The shader bends it, thins it and takes it under where the bump the tyres feel goes
// down (src/detail.js itemHeight). Past EDGE of its half width it is no longer wood but the dark damp line where wood meets
// soil, which fades into the trail: no outline, so it lies in the ground and not on it. PROFILE: [sideways, up] against
// the thickness, as wide as the bump is at half its height. Two or three thin feeders split off it and wander away over
// the dirt ([where, to which side, how far along] in FEED): too thin to feel, and only drawn.
export const ROOT_LOOK = { PROFILE: [[-1.7, -0.14], [-1, 0.12], [-0.62, 0.72], [0, 1], [0.62, 0.72], [1, 0.12], [1.7, -0.14]], EDGE: 1, KNOB: 0.2, WANDER: 0.3, DARK: 0.62, FEED: [[-0.2, 1, 0.3], [0.02, -1, 0.34], [0.16, 1, 0.26]], THIN: 0.3, AWAY: 0.55, FAR: [3, 6], SIDE: 0.62, BLUR: [0.05, 0.35], MEAN: 0.68 };
export function rootGeometry() {
  const pos = [], side = [], idx = [];
  const strip = (prof, segs, x0, x1, r, feed) => {
    const o = pos.length / 3, n = prof.length;
    for (let i = 0; i <= segs; i++) for (const [z, y] of prof) { pos.push(x0 + (x1 - x0) * (i / segs), y * r, z * r); side.push(...feed(i / segs)); }
    for (let i = 0; i < segs; i++) for (let j = 0; j < n - 1; j++) { const p = o + i * n + j, q = p + 1; idx.push(p, q, p + n, q, q + n, p + n); }
  };
  strip(ROOT_LOOK.PROFILE, 18, -0.5, 0.5, 1, () => [0, 0]);
  for (const [at, s, l] of ROOT_LOOK.FEED) strip([[-1.5, -0.1], [0, 1], [1.5, -0.1]], 7, at, at + l, ROOT_LOOK.THIN, (k) => [s, k]);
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
    vRoot = vec4(t * rl, position.z, in_, seedR);
    float knob = sin(t * rl * 9.0 + seedR * 3.0) * 0.6 + sin(t * rl * 21.0 + seedR) * 0.4,
      way = aRoot.x * 4.0 * t * t + aRoot.y * sin(t * 6.2832) + (sin(t * rl * 5.3 + seedR * 2.0) + 0.6 * sin(t * rl * 11.0 + seedR * 5.0)) * ${ROOT_LOOK.WANDER.toFixed(2)};
    transformed.y *= (1.0 - aRoot.z * t) * (0.15 + 0.85 * in_);
    transformed.z *= (1.0 - aRoot.z * t) * (0.7 + 0.3 * in_) * ${(1.3 * Math.sqrt(1 - Math.sqrt(0.5))).toFixed(3)} * (1.0 + knob * ${ROOT_LOOK.KNOB.toFixed(2)});
    transformed.z += way;
    if (aFeed.x != 0.0) {
      // a feeder: from the root's side out over the dirt, wandering, thinner to its end, which goes under
      // (gone past FAR metres, where it is thinner than a pixel and would come out as dots)
      float k = aFeed.y, gone = smoothstep(${ROOT_LOOK.FAR.map((v) => v.toFixed(1)).join(', ')}, distance(cameraPosition, instanceMatrix[3].xyz));
      vRoot.y = position.z * ${(1 / ROOT_LOOK.THIN / 1.5 * 1.7).toFixed(3)}; vRoot.z = min(1.0, (1.2 - 1.2 * k) * (0.7 + 0.5 * sin(k * 8.0 + seedR * 3.0 + aFeed.x))) * (1.0 - gone) * smoothstep(0.0, 0.3, in_ + k);
      transformed.yz = position.yz * min(1.0, 0.036 / rt * ${(1 / ROOT_LOOK.THIN).toFixed(2)}) * (1.0 - 0.5 * k);
      transformed.y += 0.05;
      transformed.z += way + aFeed.x * (k * (0.6 + 0.4 * fract(seedR * 7.3)) * ${ROOT_LOOK.AWAY.toFixed(2)} + (sin(k * 6.0 + seedR) - sin(seedR) + 0.5 * sin(k * 13.0 + seedR * 3.0) * k) * 0.06) / rt;
    }
    transformed.y += aRootY * t * t; }`;
// Seen along the ground or from afar, a pixel takes in most of its width (BLUR: how much of it, half widths a pixel). It is
// then one plain colour, the mean of all this (MEAN), with no dark line round it: each pixel took its dark side or the
// dark line whole, and roots down a banked trail were black shards.
// Worn pale and smooth on top, where tyres polish it; furrowed bark down its sides, dark with soil where it goes under
export const ROOT_BARK = `
  { float w = abs(vRoot.y), up = 1.0 - min(1.0, w), blur = smoothstep(${ROOT_LOOK.BLUR.map((v) => v.toFixed(2)).join(', ')}, fwidth(vRoot.y));
    vec2 bp = vec2(vRoot.x * 7.0 + vRoot.w * 13.0 + vRoot.y * 0.6, vRoot.y * 3.4);
    float grain = rtN(bp), soil = rtN(vec2(vRoot.x * 19.0 + vRoot.w * 7.0, vRoot.y * 2.5 + 3.0)), worn = smoothstep(0.35, 0.95, up) * smoothstep(0.3, 0.7, rtN(vec2(vRoot.x * 2.3 + vRoot.w * 5.0, 3.0)));
    float crack = smoothstep(0.0, 0.3, abs(rtN(bp * vec2(1.0, 1.9) + 7.0) * 2.0 - 1.0));
    // how much of its width is clear of the dirt here, with a ragged edge
    float clear = vRoot.z * 1.35 + (soil - 0.5) * 0.35, wood = 1.0 - smoothstep(-0.16, 0.1, w - ${ROOT_LOOK.EDGE.toFixed(1)} * min(1.0, clear));
    diffuseColor.rgb *= mix(mix(${ROOT_LOOK.SIDE.toFixed(2)}, 1.0, smoothstep(0.0, 0.55, up)) * mix(0.62 + 0.55 * grain, 1.0, worn * 0.7) * mix(0.55 + 0.45 * crack, 1.0, worn * 0.6), ${ROOT_LOOK.MEAN.toFixed(2)}, blur);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.2 + vec3(0.055, 0.045, 0.033), worn);
    float damp = ${ROOT_LOOK.DARK.toFixed(2)} * (1.0 - smoothstep(0.55, 1.65, w)) * smoothstep(0.05, 0.6, clear) * (1.0 - blur);
    diffuseColor.rgb = mix(vec3(0.022, 0.015, 0.010), diffuseColor.rgb, wood / max(1e-3, wood + damp * (1.0 - wood)));
    diffuseColor.a = wood + damp * (1.0 - wood); if (diffuseColor.a < 0.02) discard; }`;
function rootMaterial() {
  const m = wettenAs(new THREE.MeshLambertMaterial({ color: '#7d6a57', transparent: true, depthWrite: false }), 'wood', undefined, 'bark'), was = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    was.call(m, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aRoot; attribute float aRootY; attribute vec2 aFeed; varying vec4 vRoot;').replace('#include <begin_vertex>', '#include <begin_vertex>' + ROOT_GLSL);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vRoot;
float rtH(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float rtN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(rtH(i), rtH(i + vec2(1, 0)), f.x), mix(rtH(i + vec2(0, 1)), rtH(i + vec2(1, 1)), f.x), f.y); }`).replace('#include <color_fragment>', '#include <color_fragment>' + ROOT_BARK);
  };
  m.customProgramCacheKey = () => key.call(m) + '-root4';
  return m;
}

// The trail's surface is drawn a little nearer than it is (polygonOffset, src/world.js trailMaterial), more the lower the
// look along it: a root 5 cm high crossing the trail was hidden by it, but not from the wheels. So rocks and roots are
// tested as if nearer too: PULL[0] m + PULL[1] m a metre squared away, PULL[2] m at most.
export const PULL = [0.06, 0.003, 1.5];
export const pullAt = (d) => Math.min(PULL[2], PULL[0] + PULL[1] * d * d);
// But off the trail nothing else is, and the buried half of a stone came out through the grass as a ball of mud. So a stone
// ends just under the ground: it is cut off flat UNDER of its height below it (its middle is SUNK of the height it stands under the ground)
export const SEAT = { SUNK: 0.6, TALL: 1.6, UNDER: 0.05 };
export const seatY = (SEAT.SUNK - SEAT.UNDER) / SEAT.TALL;   // in the shape's own measure
// the shape g without all of it below y = at: the triangles that go through it are cut where they do, so the stone's sides run on straight into the ground
export function cutBelow(g, at) {
  const P = g.attributes.position, names = Object.keys(g.attributes), out = {}; for (const n of names) out[n] = [];
  const put = (n, a, b, t) => { const A = g.attributes[n], k = A.itemSize; for (let c = 0; c < k; c++) out[n].push(A.array[a * k + c] * (1 - t) + A.array[b * k + c] * t); };
  for (let i = 0; i < P.count; i += 3) {
    const ring = []; for (let e = 0; e < 3; e++) { const a = i + e, b = i + (e + 1) % 3, ya = P.getY(a) - at, yb = P.getY(b) - at; if (ya >= 0) ring.push([a, a, 0]); if (ya * yb < 0) ring.push(a < b ? [a, b, ya / (ya - yb)] : [b, a, yb / (yb - ya)]); }
    for (let k = 1; k < ring.length - 1; k++) for (const r of [ring[0], ring[k], ring[k + 1]]) for (const n of names) put(n, ...r);
  }
  if (out.alt) for (let i = 1; i < out.alt.length; i += 3) if (out.position[i] < at + 1e-6) out.alt[i] = Math.min(out.alt[i], at);   // (the other shape's rim is in the ground too)
  const c = new THREE.BufferGeometry(); for (const n of names) c.setAttribute(n, new THREE.BufferAttribute(new g.attributes[n].array.constructor(out[n]), g.attributes[n].itemSize, g.attributes[n].normalized)); return c;
}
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

// moss on a trail's stones, where they lie in the woods: tyres and boots keep it off the small ones ([all, by chance, a metre of radius])
export const MOSS = { TRAIL: [0.25, 0.35, 0.9] };

// the stones right by you have rounder shapes: within R m (looked at anew every 5 m you ride), of LEAST m radius, so many at most
export const CLOSE = { R: 17, LEAST: 0.07, MOST: 90 };

export class TrailDetailView {
  // R: draw radius around the rider (m)
  constructor(root, R, fine = 1) {
    this.root = root; this.R = R; this.cx = Infinity; this.cz = Infinity; this.index = null;
    const mat = nearer(stoneLook(wettenAs(new THREE.MeshLambertMaterial({ vertexColors: true }), 'rock', undefined, 'rock', MOSSED), 1, true, seatY));
    this.rocks = new THREE.InstancedMesh(cutBelow(rockGeometry(), seatY), mat, 4000);
    this.close = fine > 1 ? new THREE.InstancedMesh(cutBelow(rockGeometry(fine), seatY), mat, CLOSE.MOST) : null; this.all = [this.rocks, this.close].filter(Boolean);   // (those right by you)
    this.roots = new THREE.InstancedMesh(rootGeometry(), nearer(rootMaterial()), 2500);
    this.shape = new THREE.InstancedBufferAttribute(new Float32Array(2500 * 4), 4); this.shape.setUsage(THREE.DynamicDrawUsage); this.roots.geometry.setAttribute('aRoot', this.shape);
    this.curve = new THREE.InstancedBufferAttribute(new Float32Array(2500), 1); this.curve.setUsage(THREE.DynamicDrawUsage); this.roots.geometry.setAttribute('aRootY', this.curve);
    for (const im of [...this.all, this.roots]) {
      im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      root.add(im);
    }
    for (const im of this.all) { overShade(im); im.geometry.setAttribute('aMoss', new THREE.InstancedBufferAttribute(new Float32Array(im.instanceMatrix.count), 1).setUsage(THREE.DynamicDrawUsage)); } this.moss = this.rocks.geometry.attributes.aMoss;
    this.roots.renderOrder = 1.2;   // they fade into the dirt: after the trails (1) and roads (1.1), before tracks and shadows (2)
    for (const im of this.all) { im.setColorAt(0, new THREE.Color(1, 1, 1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); }
  }
  turn = 0; lying = [];   // where the stones lie, and how the ground falls there: their shadows (src/groundshade.js)
  setIndex(index) { this.index = index; this.cx = this.cz = Infinity; }
  // known(x, z), when given: is it known yet whether trees grow there? A desert trail must not start out full of roots
  known = null;
  mossy = null;   // (x, z) -> 0 .. 1: how much moss a stone there may have
  more = null;    // (x, z, R) -> stones to draw that are not the trails' (a creek's, src/creek.js): only looked at, never ridden over
  // base(x, z): the drawn trail under the item; tint(x, z): the imagery's ground colour
  // (sRGB 0..255) or null: rocks are the local stone (red in Sedona, grey granite in Tahoe; src/cliff.js stoneColor)
  update(x, z, base, tint) {
    if (!this.index || (x - this.cx) ** 2 + (z - this.cz) ** 2 < 25) return;
    this.cx = x; this.cz = z;
    const items = this.more ? [...this.index.near(x, z, this.R), ...this.more(x, z, this.R)] : this.index.near(x, z, this.R);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), tip = new THREE.Quaternion();
    let nr = 0, nt = 0, nc = 0; const lying = [];
    for (const it of items) {
      if (it.kind === 'root' && this.known && !this.known(it.x, it.z)) continue;
      const y = base(it.x, it.z);
      if (it.kind === 'rock') {
        const by = this.close && nc < CLOSE.MOST && it.r > CLOSE.LEAST && (it.x - x) ** 2 + (it.z - z) ** 2 < CLOSE.R ** 2, im = by ? this.close : this.rocks, at = by ? nc : nr; if (at >= im.instanceMatrix.count) continue;
        // lying on the slope, not standing up from it
        q.setFromAxisAngle(up, it.yaw); const fx = y - base(it.x + 0.4, it.z), fz = y - base(it.x, it.z + 0.4); q.premultiply(lie(tip, fx, fz, 0.4)); if (it.h > 0.04) lying.push({ x: it.x, y, z: it.z, r: it.r, h: it.h, fx: fx / 0.4, fz: fz / 0.4 });
        // ellipsoid r x 1.6h x r, sunk so its top stands h above the surface, as the physics bump does
        s.set(it.r, it.h * SEAT.TALL, it.r * (0.8 + it.tone * 0.4)); p.set(it.x, y - it.h * SEAT.SUNK, it.z);
        m.compose(p, q, s); im.setMatrixAt(at, m);
        c.setRGB(...stoneColor(tint(it.x, it.z), it.tone)); im.setColorAt(at, c); im.geometry.attributes.aMoss.array[at] = this.mossy ? this.mossy(it.x, it.z) * Math.min(1, MOSS.TRAIL[0] + it.tone * MOSS.TRAIL[1] + it.r * MOSS.TRAIL[2]) : 0; if (by) nc++; else nr++;
      } else {
        if (nt >= this.roots.instanceMatrix.count) continue;
        // lying along the ground, down its slope and over its curve: a level one stood out of a bank at one end
        const e = it.len * ENDS, [rise, curve] = rootLie(it.len, y, base(it.x - it.dx * e, it.z - it.dz * e), base(it.x + it.dx * e, it.z + it.dz * e));
        q.setFromAxisAngle(up, -Math.atan2(it.dz, it.dx)).multiply(tip.setFromAxisAngle(FWD, Math.atan(rise))); this.curve.array[nt] = curve / it.th;
        s.set(it.len, it.th, it.th); p.set(it.x, y, it.z);
        m.compose(p, q, s); this.roots.setMatrixAt(nt, m); rootShape(it, this.shape.array, nt * 4); const v = 0.72 + it.tone * 0.5; c.setRGB(v, v, v); this.roots.setColorAt(nt, c); nt++;
      }
    }
    this.rocks.count = nr; this.roots.count = nt;
    if (this.close) { this.close.count = nc; if (nc) sent(nc, this.close.instanceMatrix, this.close.instanceColor, this.close.geometry.attributes.aMoss); }
    if (nr) sent(nr, this.rocks.instanceMatrix, this.rocks.instanceColor, this.moss); if (nt) sent(nt, this.roots.instanceMatrix, this.shape, this.curve, this.roots.instanceColor);
    this.shown = nr + nt + nc; this.lying = lying; this.turn++;
  }
  dispose() { for (const im of [...this.all, this.roots]) { this.root.remove(im); im.geometry.dispose(); im.material.dispose(); im.dispose(); } }
}
