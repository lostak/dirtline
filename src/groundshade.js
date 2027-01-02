// The shadows of what stands beside the trail: rocks and shrubs, near enough to see one. The shadow map does not know them on
// any setting and the tree shade is too coarse for them, so they looked like cut-outs set down on the ground. Each gets a
// soft patch on the ground: a leafy or stony round, drawn out away from the sun by its height, and darker close under it
// where the sky is hidden too. One draw call, six triangles each; the light and the colours are those of the riders' shadows
// (darkMaterial, src/castshade.js).
import { WET } from './rain.js';
import { sent } from './sent.js';
import * as THREE from '../vendor/three.module.min.js';
import { darkMaterial, CAST } from './castshade.js';
import { UNDER, BUSHY, DUCK_GLSL } from './understory.js';
import { SEE_U } from './foliage.js';
import { PULL } from './rocks.js';
import { sprigWide } from './strew.js';

// R: how far from the eye (m), MAX: how many at most
export const GSHADE = {
  low: { R: 55, MAX: 1000 }, medium: { R: 75, MAX: 1800 }, high: { R: 95, MAX: 2900 },
  FADE: 14,                    // m: they fade out over the last of the way
  RUN: 4,                      // m of shadow per m of height at most
  SHRUB: { R: 0.56, H: 0.6 },  // a shrub of size 1: its shadow's half width, and how high the middle of its crown is
  SPRIG: { R: 0.25, H: 0.1, REACH: 13, FADE: 5 },   // the ankle-high plants, of size 1: only those close by, where they looked stuck on
  SKY: 0.55, WIDE: 1.6,        // share of the sky's light hidden right under it, and how far round it that reaches (half widths)
  STANDS: 0.004, PULL: [0.08, 0.01],   // what mark a thing has that is drawn where it is (in a garden, a yard, a graveyard: src/gardens.js), and how much nearer the eye its shadow is then: m, and per m. As near as a rock's it lay over the thing's own foot, which looked as if it stood in black water
  BLADES: 0.009,               // ... and the mark of a yucca: a star of blades, each throwing its own
  MOVE: 3,                     // m the eye travels before they are gathered again
};
const f = (v, n = 2) => v.toFixed(n);
const MAIN = `
  // from its foot to where the top of it falls: how far this spot is from that line, in half widths
  // (along a log, vSpot.w below 0: the half of its length: the same all the way to its ends)
  float side = vSpot.w < 0.0 ? max(0.0, abs(vSpot.y) + vSpot.w) : vSpot.y;
  vec2 r = vec2(vSpot.x - clamp(vSpot.x, min(0.25, vSpot.z), vSpot.z), side); float d = length(r);
  // a leafy one has a ragged edge: five waves round it and eleven. The angle is never worked out: turning by it five times over is three products,
  // where atan() and two sin() for every dot under every plant were a tenth of a frame
  if (vSpot.w > 0.01) {
    vec2 z = r / max(d, 1e-4), z2 = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y), z4 = vec2(z2.x * z2.x - z2.y * z2.y, 2.0 * z2.x * z2.y), z5 = vec2(z4.x * z.x - z4.y * z.y, z4.x * z.y + z4.y * z.x), z6 = vec2(z5.x * z.x - z5.y * z.y, z5.x * z.y + z5.y * z.x);
    d += 0.1 * dot(z5, vRag.xy) + 0.07 * dot(vec2(z5.x * z6.x - z5.y * z6.y, z5.x * z6.y + z5.y * z6.x), vRag.zw);
  }
  hit = vFar.x * (1.0 - smoothstep(vSpot.w > 0.01 ? 0.62 : 0.82, 1.0, d));
  // (there are a few dozen at most, so these may have their angle) the blades fan out from the foot, drawn out with the shadow, each narrower toward its tip
  if (vSpot.w > ${f(GSHADE.BLADES - 0.002, 4)} && vSpot.w < 0.01) {
    vec2 b = vec2(vSpot.x / (vSpot.x > 0.0 ? 1.0 + vSpot.z : 1.0), vSpot.y); float o = length(b), a = atan(b.y, b.x);
    float blade = max(0.5 + 0.5 * cos(a * 21.0 + vSpot.z * 7.0), 0.9 * (0.5 + 0.5 * cos(a * 13.0 - 1.3)));
    hit = vFar.x * (1.0 - smoothstep(0.86, 1.0, o)) * smoothstep(o * 1.15 - 0.5, o * 1.15 - 0.1, blade);
  }
  sky = 1.0 - ${f(GSHADE.SKY)} * vFar.y * (1.0 - smoothstep(0.5, ${f(GSHADE.WIDE)}, length(vec2(vSpot.x, side))));`;
export const shadeMaterial = (U) => darkMaterial('dirtline-gshade8', U, {
  // spot: x, y, z, half width; tilt: how the ground falls per m along x and z, the height that throws, 0 stone / STANDS what stands where it is drawn / 0.05..1 leafy / 1..2 a sprig / BLADES a yucca / below 0 a log (logTilt)
  pars: 'attribute vec4 spot, tilt; uniform vec4 gSun; uniform vec2 gFar; varying vec4 vSpot, vRag; varying vec2 vFar;' + DUCK_GLSL,
  // as much nearer the eye as the stones are: a stone's foot still stands before its shadow
  pull: `(tilt.w > 0.0 && tilt.w < 0.01 ? ${f(GSHADE.PULL[0], 3)} + ${f(GSHADE.PULL[1], 3)} * length(mvPosition.xyz) : min(${f(PULL[2])}, ${f(PULL[0], 3)} + ${f(PULL[1], 4)} * dot(mvPosition.xyz, mvPosition.xyz)))`,
  normal: 'vec3 objectNormal = normalize(vec3(tilt.x, 1.0, tilt.y));',
  begin: `
    // away from the sun the ground falls off and the shadow runs on, or rises and cuts it short
    float up = tilt.w > 0.01 ? standing(spot.xyz - cameraPosition, spot.w * (tilt.w > 1.0 ? ${f(1 / GSHADE.SPRIG.R)} : ${f(1 / GSHADE.SHRUB.R)})) : 1.0, wide = spot.w * max(up, 0.05);   // a plant that sinks out of the camera's way takes its shadow along
    float down = dot(tilt.xy, -gSun.xy), len = tilt.z * up * gSun.z / clamp(1.0 - gSun.z * down, 0.35, 2.5);
    float edge = wide * ${f(GSHADE.WIDE)}, al = position.y * len + position.z * edge, ac = position.x * edge;
    vec2 off = -gSun.xy * al + vec2(-gSun.y, gSun.x) * ac; float kindS = tilt.w;
    if (tilt.w < 0.0) {
      // a log lies along its own line: its shadow is as long as it is, and falls square to it, the less the nearer the sun is to that line
      float code = -tilt.w - 1.0, half_ = floor(code) * 0.05, yawS = fract(code) * 3.14159265; vec2 ax = vec2(cos(yawS), -sin(yawS)), sq = vec2(-ax.y, ax.x); float to = -dot(gSun.xy, sq); if (to < 0.0) { sq = -sq; to = -to; }
      len *= to; al = position.y * len + position.z * edge; ac = position.x * edge + sign(position.x) * half_; if (dot(vec2(-gSun.y, gSun.x), ax) < 0.0) ax = -ax; off = sq * al + ax * ac; kindS = -half_ / wide;
    }
    vec3 transformed = vec3(spot.x + off.x, spot.y - dot(tilt.xy, off), spot.z + off.y);
    vec2 far = tilt.w > 1.0 ? vec2(${f(GSHADE.SPRIG.REACH)}, ${f(GSHADE.SPRIG.FADE)}) : gFar;
    float gone = 1.0 - smoothstep(far.x - far.y, far.x, distance(cameraPosition.xz, spot.xz));
    gone *= min(1.0, up * 1.5);
    vSpot = vec4(al / wide, ac / wide, len / wide, kindS); vFar = vec2(gSun.w * gone, gone);
    vRag = vec4(sin(vSpot.w * 40.0), cos(vSpot.w * 40.0), sin(vSpot.w * 90.0), cos(vSpot.w * 90.0));`,
}, { pars: 'varying vec4 vSpot, vRag; varying vec2 vFar;', main: MAIN });

// A patch: half an octagon round its foot and half round where its top falls, as nothing is drawn in a square's corners.
// x: across, y: 0 at the foot, 1 at the far end, z: along from there; x and z in half widths of what is drawn
const K = Math.SQRT2 - 1;
export const PATCH = [-1, 0, -K, -K, 0, -1, K, 0, -1, 1, 0, -K, 1, 1, K, K, 1, 1, -K, 1, 1, -1, 1, K];

// a log's half length in steps of 5 cm and its heading (0..pi), in the one number there is room for: -1 - steps - share of pi
export const logTilt = (long, yaw) => -1 - Math.round(long * 10) - Math.min(0.999, Math.max(0, yaw / Math.PI));

export class GroundShade {
  constructor(scene) { this.scene = scene; this.q = null; this.mesh = null; this.U = { gSun: { value: new THREE.Vector4() }, gFar: { value: new THREE.Vector2() }, uSee: SEE_U }; this.cx = this.cz = Infinity; this.seen = ''; }
  setQuality(name) {
    const q = GSHADE[name] || null; if (q === this.q) return;
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh = null; }
    this.q = q; this.name = name; this.reset(); if (!q) return;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(PATCH, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(PATCH.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]);
    for (const k of ['spot', 'tilt']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(q.MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    g.instanceCount = 0; const m = this.mesh = new THREE.Mesh(g, shadeMaterial(this.U)); m.name = 'ground shade'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 1.9; this.scene.add(m);   // (before the tyre tracks)
    this.U.gFar.value.set(q.R, GSHADE.FADE);
  }
  reset() { this.cx = this.cz = Infinity; this.seen = ''; if (this.mesh) this.mesh.geometry.instanceCount = 0; }
  // stones: src/rocks.js TrailDetailView; near: the shrubs round the rider (src/understory.js), far: those past them (src/scrub.js)
  // low: the ankle-high plants (src/strew.js)
  // posts: what stands along the roads (src/street.js)
  // fallen: the logs and boulders in the woods (src/forest.js), or several such: with the log rides (src/bridges.js shade); kept: what stands in the gardens (src/gardens.js)
  update(x, z, sun, sharp, ground, stones, near, far, low = null, fallen = null, kept = null, cacti = null, posts = null) {
    if (!this.mesh) return;
    const l = Math.hypot(sun.x, sun.z) || 1, up = Math.max(0, Math.min(1, (sun.y - CAST.SUN[0]) / (CAST.SUN[1] - CAST.SUN[0])));
    this.U.gSun.value.set(sun.x / l, sun.z / l, Math.min(GSHADE.RUN, l / Math.max(0.05, sun.y)), up * sharp * (1 - 0.55 * WET[3]));   // (bare twigs under snow keep little of the sun off)
    const down = (Array.isArray(fallen) ? fallen : [fallen]).filter(Boolean);
    // gathered again when the eye has moved on, or something came up that was not there, or a square was planted anew (its houses came in: a bush in a garden goes)
    const seen = `${stones ? stones.turn : 0},${near.turn ?? near.chunks.size},${far.close ?? far.chunks.size},${low ? low.turn ?? low.chunks.size : 0},${down.map((o) => o.turn)},${kept ? kept.turn : 0},${cacti ? cacti.turn : 0},${posts ? posts.turn : 0}`;
    if ((x - this.cx) ** 2 + (z - this.cz) ** 2 < GSHADE.MOVE ** 2 && seen === this.seen) return;
    this.cx = x; this.cz = z; this.seen = seen;
    const { R, MAX } = this.q, S = this.mesh.geometry.attributes.spot, T = this.mesh.geometry.attributes.tilt, mid = Math.min(UNDER[this.name].R - 4, R); let n = 0;
    const put = (px, py, pz, r, fx, fz, h, leaf) => { if (n >= MAX) return; S.setXYZW(n, px, py, pz, r); T.setXYZW(n, Math.max(-1.2, Math.min(1.2, fx)), Math.max(-1.2, Math.min(1.2, fz)), h, leaf); n++; };
    if (stones) for (const s of stones.lying) put(s.x, s.y, s.z, s.r, s.fx, s.fz, s.h, 0);
    for (const o of [kept, cacti, posts]) if (o) for (const s of o.lying) put(s.x, s.y, s.z, s.r, s.fx, s.fz, s.h, o === kept ? GSHADE.STANDS : s.blades ? GSHADE.BLADES : 0);   // (cacti: src/desert.js)
    for (const o of down) for (const s of o.lying) if ((s.x - x) ** 2 + (s.z - z) ** 2 < R * R) put(s.x, s.y, s.z, s.r, s.fx, s.fz, s.h, s.long ? logTilt(s.long, s.yaw) : 0);
    for (const [set, a0, a1, w, k] of [[near, 0, mid, 6, 'shrubs'], [far, mid, R, 4, 'at']]) for (const ch of set.chunks.values()) {
      const A = ch[k]; if (!A || !A.length || Math.hypot(ch.mx - x, ch.mz - z) > a1 + 24) continue;   // (24: from the middle of a square of the far ones to its corner)
      // how the ground lies under each, worked out once
      const lie = ch.lie ||= new Float32Array(A.length / w * 2).fill(NaN);
      for (let i = 0, j = 0; i < A.length && n < MAX; i += w, j += 2) {
        const px = A[i], pz = A[i + 2], d = Math.hypot(px - x, pz - z); if (d < a0 || d >= a1) continue;
        if (lie[j] !== lie[j]) { const y = ground(px, pz); lie[j] = (y - ground(px + 0.6, pz)) / 0.6; lie[j + 1] = (y - ground(px, pz + 0.6)) / 0.6; }
        const sc = Math.abs(A[i + 3]) * (w === 6 && A[i + 5] >= 1 ? BUSHY : 1); put(px, A[i + 1] + (w === 4 ? 0.08 : 0), pz, sc * GSHADE.SHRUB.R, lie[j], lie[j + 1], sc * GSHADE.SHRUB.H, 0.05 + 0.95 * Math.abs((px * 0.37 + pz * 0.71) % 1));
      }
    }
    const G = GSHADE.SPRIG, reach = G.REACH + GSHADE.MOVE; if (low) for (const ch of low.chunks.values()) for (let i = 0, A = ch.sprigs; i < A.length; i += 8) {
      const px = A[i], pz = A[i + 2], s = A[i + 3], ny = Math.sqrt(Math.max(0.1, 1 - A[i + 4] ** 2 - A[i + 5] ** 2)); if ((px - x) ** 2 + (pz - z) ** 2 < reach * reach) put(px, A[i + 1], pz, sprigWide(s, A[i + 7]) * G.R, A[i + 4] / ny, A[i + 5] / ny, s * G.H, 1.05 + 0.95 * A[i + 7]);
    }
    this.mesh.geometry.instanceCount = n; this.mesh.visible = n > 0; sent(n, S, T);
  }
}
