// Where the ground steams: the vents, hot springs, mud pools and geysers the map has beside the trails (Rotorua), each where it is. A vent has
// its crust of sulphur and silica, a spring its blue water in a white rim, mud bubbles; steam stands over all of them and goes with the wind. A
// geyser goes off by the clock, so everybody sees it at the same moment. Baked for the featured parks (scripts/bake-steam.mjs), and only
// fetched there (src/steam-at.js). Placing and the geysers' clock are pure (tested); Steam draws the nearest: one mesh for what lies on the
// ground, one for the steam.
import { ASH_U } from './ash.js';
import * as THREE from '../vendor/three.module.min.js';
import { lot } from './house-style.js';
import { WET_U } from './rain.js';
import { windowLight } from './scene.js';

export const KINDS = ['fumarole', 'hot_spring', 'mud', 'geyser'];
const VENT = 0, SPRING = 1, MUD = 2, GEYSER = 3;
export const STEAM = {
  SIZE: [[0.45, 1.1], [1.3, 2.6], [1.2, 2.6], [1.3, 1.8]], MOST: 9,   // m: half as wide as one is, this .. that, where the map has a point; and at the most
  CRUST: 1.9,                                                    // and how far the crust round it goes, times that
  OFF: 1.3,                                                      // m it keeps from a trail's edge (the map's trails and vents are each a few metres out)
  PLUME: [[0.5, 2.6, 6.5, 0.85], [1.3, 3.6, 5.5, 0.7], [1.1, 2.8, 4, 0.55], [1, 4.6, 11, 0.95]],   // m: a sheet of steam, half as wide down and up, how high, how thick
  EVERY: 13 * 60, LAST: 150, JET: [11, 19],                         // s from one eruption to the next, how long one lasts; m a geyser throws its water
  DRAW: { low: [14, 260], medium: [26, 420], high: [40, 600] }, GROUND: 130, MOVE: 12,   // so many plumes, so far (m); what lies on the ground so far; looked at again after so many m
};
const S = STEAM;

// ---------- where (pure) ----------
// raw: the file; frame: the park's; push(x, z, r) -> [x, z] off the trails. [{ id, kind, x, z, r }]
export function readSteam(raw, frame, push = (x, z) => [x, z]) {
  return raw.spots.map(([kind, lat, lon, size]) => {
    const p = frame.toLocal(lat, lon), id = Math.round(lat * 1e6) * 31 + Math.round(lon * 1e6) | 0, [a, b] = S.SIZE[kind], r = Math.min(S.MOST, size || a + (b - a) * lot(id, 1)), [x, z] = push(p.x, p.z, r); return { id, kind, x, z, r };
  });
}
// off the line of the next trail: n: { dist, x, z (the nearest place on it), half } or null
export function besides(x, z, r, n) { const need = n ? n.half + S.OFF + Math.min(r, 2.5) : 0; if (!n || n.dist >= need) return [x, z]; const d = n.dist > 0.05 ? [(x - n.x) / n.dist, (z - n.z) / n.dist] : [1, 0]; return [n.x + d[0] * need, n.z + d[1] * need]; }
// how far geyser id has gone off at time t (s, the wall clock): 0 .. 1, in bursts
export function geyserAt(t, id) {
  const at = ((t + lot(id, 9) * S.EVERY) % S.EVERY + S.EVERY) % S.EVERY; if (at > S.LAST) return 0; const up = Math.min(1, at / 7), down = Math.min(1, (S.LAST - at) / 25), beat = 0.78 + 0.14 * Math.sin(at * 1.9 + id % 7) + 0.08 * Math.sin(at * 4.7); return up * up * (3 - 2 * up) * down * beat;
}
// s until it goes off (0 while it does)
export const geyserIn = (t, id) => { const at = ((t + lot(id, 9) * S.EVERY) % S.EVERY + S.EVERY) % S.EVERY; return at <= S.LAST ? 0 : S.EVERY - at; };

// ---------- what lies on the ground ----------
const RINGS = [0, 0.45, 0.85, 1.1, 1.45, S.CRUST], SEG = 14;
export const steamGeo = () => ({ pos: [], nor: [], at: [], idx: [] });
// one of them laid on the ground. false while the ground is not in. at: how far out (1: its rim), kind, seed, m to the rim
export function putSpot(g, v, ground) {
  const P = [], base = g.pos.length / 3; for (const [q, k] of RINGS.entries()) for (let i = 0; i < SEG; i++) { const a = i / SEG * Math.PI * 2, R = v.r * k * (1 + 0.3 * (lot(v.id, 20 + i % SEG) - 0.5) * Math.min(1, k * 1.5)), x = v.x + Math.cos(a) * R, z = v.z + Math.sin(a) * R, y = ground(x, z); if (y == null) return false; P.push([x, y + 0.05, z, k, q]); }
  const e = 1, G = [ground(v.x + e, v.z), ground(v.x - e, v.z), ground(v.x, v.z + e), ground(v.x, v.z - e)]; if (G.some((h) => h == null)) return false; const n = [(G[1] - G[0]) / 2, 1, (G[3] - G[2]) / 2], l = Math.hypot(...n);
  for (const [x, y, z, k] of P) { g.pos.push(x, y, z); g.nor.push(n[0] / l, n[1] / l, n[2] / l); g.at.push(k, v.kind, (v.id & 1023) / 64, v.r); }
  for (let q = 0; q + 1 < RINGS.length; q++) for (let i = 0; i < SEG; i++) { const a = base + q * SEG + i, b = base + q * SEG + (i + 1) % SEG, c = a + SEG, d = b + SEG; if (q) g.idx.push(a, b, c); g.idx.push(b, d, c); } return true;
}
const NOISE = `
      float sh(ivec2 p) { uint n = uint(p.x & 1023) * 1597u + uint(p.y & 1023) * 51749u; n = (n << 13u) ^ n; n = n * (n * n * 15731u + 789221u) + 1376312589u; return float(n & 65535u) / 65535.0; }
      float sn(vec2 p) { vec2 i = floor(p), q = p - i; q = q * q * (3.0 - 2.0 * q); ivec2 k = ivec2(i); return mix(mix(sh(k), sh(k + ivec2(1, 0)), q.x), mix(sh(k + ivec2(0, 1)), sh(k + ivec2(1, 1)), q.x), q.y); }`;
function groundMaterial() {
  const m = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.wetP = WET_U; sh.uniforms.onAsh = ASH_U; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 at; varying vec4 vAt; varying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vAt = at; vP = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec4 wetP; uniform float onAsh; varying vec4 vAt; varying vec2 vP;${NOISE}`).replace('#include <color_fragment>', `
      float n = sn(vP * 1.3 + vAt.z), fine = sn(vP * 9.0), grit = sn(vP * 31.0), k = vAt.x + (n - 0.5) * 0.3 + (fine - 0.5) * 0.12, t = mod(wetP.z, 512.0);
      vec3 pale = mix(vec3(0.42, 0.39, 0.34), vec3(0.62, 0.6, 0.55), fine) * (0.75 + 0.5 * grit), sulphur = mix(vec3(0.62, 0.5, 0.09), vec3(0.72, 0.64, 0.24), fine) * (0.75 + 0.5 * grit), c = pale; float a = 1.0 - smoothstep(1.15, ${S.CRUST.toFixed(2)}, k + (grit - 0.5) * 0.25);
      if (vAt.y < 0.5 || vAt.y > 2.5) {   // a hole, yellow round it
        c = mix(sulphur, pale, smoothstep(0.5, 1.05, k + (n - 0.5) * 0.5)); c *= mix(0.12, 1.0, smoothstep(0.12, 0.42, k));
        // on a volcano's ash no white crust: sulphur in patches that thins out between the cinders
        if (onAsh > 0.5) { float patchy = sn(vP * 2.7 + 11.0) * 0.55 + fine * 0.45; c = mix(sulphur, vec3(0.34, 0.2, 0.05) * (0.7 + 0.6 * grit), smoothstep(0.55, 1.2, k + (patchy - 0.5) * 0.6)) * mix(0.1, 0.8, smoothstep(0.12, 0.42, k)); a = smoothstep(0.0, 0.35, patchy + 0.95 - k * 0.95 + (grit - 0.5) * 0.35) * (1.0 - smoothstep(1.2, 1.75, k)); }
      } else if (vAt.y < 1.5) {            // hot water: blue where it is deep, milky at the rim, rust where it runs over
        vec3 blue = mix(vec3(0.02, 0.17, 0.24), vec3(0.16, 0.48, 0.5), smoothstep(0.1, 0.95, k)); blue *= 0.92 + 0.16 * sn(vP * 2.2 + vec2(t * 0.4, -t * 0.3));
        c = mix(mix(blue, vec3(0.6, 0.62, 0.57), smoothstep(0.9, 1.0, k)), mix(vec3(0.36, 0.17, 0.06), pale, fine * 0.6), smoothstep(1.12, 1.3, k) * smoothstep(0.35, 0.6, n));
      } else {                             // mud, with bubbles that open and close
        c = vec3(0.23, 0.225, 0.21) * (0.85 + 0.3 * n); vec2 cell = vP * 1.7; ivec2 i = ivec2(floor(cell)); float ph = sh(i + 77), go = fract(t * (0.16 + 0.2 * ph) + ph * 9.0); vec2 mid = 0.3 + 0.4 * vec2(sh(i + 5), sh(i + 31)); float d = length(fract(cell) - mid), R = go * 0.34; float ring = smoothstep(0.05, 0.0, abs(d - R)) * (1.0 - go); c *= 1.0 + (0.9 * ring - 0.5 * smoothstep(0.1, 0.0, d) * step(go, 0.12)) * step(k, 0.95);
        c = mix(c, pale * 0.8, smoothstep(0.95, 1.15, k)); }
      diffuseColor = vec4(c, a);`);
  };
  m.customProgramCacheKey = () => 'dl-steamground-2'; return m;
}

// ---------- the steam ----------
// a sheet in ROWS pieces one over the other (as wide up as it is, a square of two triangles showed its diagonal)
const ROWS = 7, sheet = (z) => Array.from({ length: ROWS + 1 }, (_, i) => [-1, i / ROWS, z, 1, i / ROWS, z]).flat(), rungs = (b) => Array.from({ length: ROWS }, (_, i) => { const a = b + i * 2; return [a, a + 1, a + 3, a, a + 3, a + 2]; }).flat(), arr = (l) => `vec4[4](${l.map((v) => `vec4(${v.map((q) => q.toFixed(2)).join(', ')})`).join(', ')})`;
function plumeMaterial() {
  const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.wetP = WET_U; sh.uniforms.dark = windowLight; sh.uniforms.reach = m.userData.reach;
    // spot: where, and its kind plus how far it has gone off (0 .. 0.99). The water (z 1) is a sheet of its own in front of the steam
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 spot; attribute vec2 seed; uniform float reach; varying vec3 vF; varying vec3 vK;').replace('#include <begin_vertex>', `
      const vec4 PL[4] = ${arr(S.PLUME)}; int kind = int(spot.w); float go = fract(spot.w), far = distance(cameraPosition.xz, spot.xz), jet = position.z; vec4 pl = PL[kind];
      vec2 look = cameraPosition.xz - spot.xz; look /= max(length(look), 0.01); vec3 side = vec3(look.y, 0.0, -look.x); float big = (0.75 + 0.5 * seed.x) * (1.0 + go * 1.6), on = smoothstep(2.0, 8.0, far) * (1.0 - smoothstep(reach * 0.75, reach, far));
      vec3 transformed = spot.xyz + side * position.x * mix(pl.x, pl.y, pow(position.y, 0.65)) * big + vec3(0.48, 0.0, 0.877) * position.y * position.y * pl.z * 0.42 + vec3(0.0, position.y * pl.z * big, 0.0);
      if (jet > 0.5) { transformed = spot.xyz + side * position.x * (0.5 + 2.0 * position.y) + vec3(look.x, 0.0, look.y) * 0.4 + vec3(0.0, position.y * seed.y * go * 1.12, 0.0); on *= smoothstep(0.02, 0.1, go); }
      if (on <= 0.0) transformed = spot.xyz;
      vF = vec3(position.xy, seed.x * 37.0); vK = vec3(on * pl.w * (1.0 + 0.45 * go), jet, seed.y * go);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec4 wetP; uniform float dark; varying vec3 vF; varying vec3 vK;${NOISE}`).replace('#include <opaque_fragment>', `
      highp float t = mod(wetP.z, 512.0); float y = vF.y, s = vF.z, a; vec3 c = mix(vec3(0.9, 0.91, 0.93), vec3(0.13, 0.14, 0.18), smoothstep(0.1, 0.8, dark));
      if (vK.y > 0.5) {   // water thrown up: a white core that breaks into drops on their way down
        float x = vF.x * (0.5 + 2.0 * y), up = sn(vec2(x * 5.0 + s, y * vK.z * 0.55 - t * 6.0)), drops = sn(vec2(x * 11.0 - s, y * vK.z * 1.5 + t * 7.0));
        float fine = sn(vec2(x * 17.0 + s, y * vK.z * 2.2 - t * 9.0)), core = 1.0 - smoothstep(0.02 + 0.1 * y, 0.36 + 0.75 * y, abs(x) + (up - 0.5) * 0.4 + (fine - 0.5) * 0.35), fall = smoothstep(0.62, 0.8, drops) * (1.0 - smoothstep(0.5, 0.5 + 1.5 * (1.0 - y) + 0.2, abs(x)));
        a = vK.x * 1.5 * max(core * (0.55 + 0.6 * up), fall * 0.6) * smoothstep(1.0, 0.45, y + (up - 0.5) * 0.3) * (0.6 + 0.6 * fine); c *= 0.7 + 0.2 * up + 0.14 * fine;
      } else {
        float x = vF.x * 1.12 + (sn(vec2(s, y * 2.6 - t * 0.42)) - 0.5) * 0.9 * y, n = sn(vec2(x * 1.7 * (0.5 + y) + s, y * 3.4 - t * 0.5)) * 0.55 + sn(vec2(x * 4.0 * (0.5 + y) - s, y * 7.5 - t * 0.8)) * 0.45;
        a = vK.x * pow(max(0.0, 1.0 - x * x), 1.5) * smoothstep(0.0, 0.3, y + 0.04) * (1.0 - y) * smoothstep(0.16, 0.7, n) * (1.0 + 0.35 * wetP.x); c *= 0.86 + 0.2 * n;
      }
      a = min(a, 0.95); gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor = vec4(gl_FragColor.rgb * a, a);`).replace(/#include <tonemapping_fragment>\s*#include <colorspace_fragment>\s*#include <fog_fragment>/, '#include <fog_fragment>');
  };
  m.userData.reach = { value: 260 }; m.customProgramCacheKey = () => 'dl-steam-1'; return m;
}

export class Steam {
  // o: { ground(x, z) -> m or null, now() -> s, the wall clock (default) }
  constructor(root, o) { this.root = root; this.o = { now: () => Date.now() / 1000, ...o }; this.list = []; this.out = []; this.ground = this.plumes = this.mat = this.air = this.here = null; this.q = 'low'; this.wait = 0; }
  setQuality(name) { const q = S.DRAW[name] ? name : 'low'; if (q !== this.q) { this.q = q; this.here = null; } }
  set(list) { if (list) this.list = list; this.here = null; }
  // nothing grows there
  on(x, z, r = 0) { return this.list.some((v) => Math.abs(v.x - x) < 20 && Math.hypot(v.x - x, v.z - z) < v.r * 1.5 + r); }
  update(x, z) {
    if (!this.list.length) return; if (this.out.some((v) => v.kind === GEYSER)) this.blow(); if (this.here && Math.hypot(x - this.here[0], z - this.here[1]) < S.MOVE && !(this.wait && performance.now() > this.wait)) return; this.here = [x, z]; this.wait = 0;
    const [N, R] = S.DRAW[this.q], near = this.list.map((v) => [Math.hypot(v.x - x, v.z - z), v]).filter(([d]) => d < R + S.MOVE).sort((a, b) => a[0] - b[0]).slice(0, N), key = near.filter(([d]) => d < S.GROUND).map(([, v]) => v.id).sort().join();
    this.out = []; for (const [, v] of near.reverse()) { v.y = this.o.ground(v.x, v.z); if (v.y == null) this.wait = performance.now() + 1200; else this.out.push(v); }   // (the furthest first: they are see-through)
    this.rise(R); if (key !== this.laid) this.lay(near, key);
  }
  rise(R) {
    if (!this.plumes) {
      if (!this.out.length) return; const g = new THREE.InstancedBufferGeometry(), n = S.DRAW.high[0]; g.setAttribute('position', new THREE.Float32BufferAttribute([...sheet(0), ...sheet(1)], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array((ROWS + 1) * 12).fill(0), 3)); g.setIndex([...rungs(0), ...rungs((ROWS + 1) * 2)]);
      g.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); g.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2)); this.plumes = new THREE.Mesh(g, this.air ||= plumeMaterial()); this.plumes.name = 'steam'; this.plumes.frustumCulled = false; this.plumes.renderOrder = 3; this.plumes.matrixAutoUpdate = false; this.root.add(this.plumes);
    }
    const g = this.plumes.geometry, { spot, seed } = g.attributes; this.air.userData.reach.value = R; this.out.forEach((v, i) => { spot.setXYZW(i, v.x, v.y, v.z, v.kind); seed.setXY(i, lot(v.id, 3), S.JET[0] + (S.JET[1] - S.JET[0]) * lot(v.id, 4)); }); spot.needsUpdate = seed.needsUpdate = true; g.instanceCount = this.out.length; this.plumes.visible = this.out.length > 0; this.blow();
  }
  // the geysers' clock
  blow() { if (!this.plumes) return; const { spot } = this.plumes.geometry.attributes, t = this.o.now(); this.out.forEach((v, i) => { if (v.kind !== GEYSER) return; v.go = geyserAt(t, v.id); const w = GEYSER + Math.min(0.99, v.go); if (Math.abs(spot.getW(i) - w) > 1e-3) { spot.setW(i, w); spot.needsUpdate = true; } }); }
  lay(near, key) {
    const g = steamGeo(); for (const [d, v] of near) if (d < S.GROUND && !putSpot(g, v, this.o.ground)) { this.wait = performance.now() + 1200; key = null; } this.laid = key; if (this.ground) { this.root.remove(this.ground); this.ground.geometry.dispose(); this.ground = null; } if (!g.idx.length) return;
    const G = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', g.pos, 3], ['normal', g.nor, 3], ['at', g.at, 4]]) G.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); G.setIndex(g.idx); G.computeBoundingSphere(); const m = this.ground = new THREE.Mesh(G, this.mat ||= groundMaterial()); m.name = 'steam-ground'; m.matrixAutoUpdate = false; m.receiveShadow = true; m.renderOrder = 1; this.root.add(m);
  }
  dispose() { for (const k of ['ground', 'plumes']) if (this[k]) { this.root.remove(this[k]); this[k].geometry.dispose(); this[k] = null; } for (const k of ['mat', 'air']) { if (this[k]) this[k].dispose(); this[k] = null; } this.list = []; this.out = []; }
}
