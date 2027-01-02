// People beside the trails, so a bike park isn't empty when you ride it alone: riders waiting astride their bikes at the top
// of a trail, others sat by a jump or filming it. They turn their heads to follow whoever comes by, and cheer when you fly
// past or take off in front of them, with a cowbell. Where they stand comes from the trails' own names, so friends on the same
// mountain see the same people. The bodies are the game's own rider, baked light (scripts/bake-folk.mjs, src/folk.js).
import * as THREE from '../vendor/three.module.min.js';
import { POSES, RIDE, CLOSE, unpackFolk } from './folk.js';
import { pointAt } from './trails.js';
import { dropOf } from './woodjump.js';
import { spotOn } from './hips.js';
import { hashStr, rng } from './geo.js';
import { overShade } from './castshade.js';
import { lightOnce, hazeOnce } from './leaflight.js';
import { inView, viewOf } from './grass.js';
import { shadeMaterial } from './groundshade.js';
import { landOf } from './wildlife.js';
import { WET_U } from './rain.js';
import { LEG_WARM } from './winter.js';

export const CROWD = {
  low: { R: 130, NEAR: 16, CLOSE: 0, MAX: 6 }, medium: { R: 180, NEAR: 32, CLOSE: 6, MAX: 10 }, high: { R: 240, NEAR: 45, CLOSE: 9, MAX: 16 },   // m drawn to, m in full detail, m within which every finger and spoke is there (0: never), how many at once
  FETCH: 60,                        // m from somebody at which those closest shapes are fetched
  HEAD: 0.5, HEAD_N: [1, 3],        // share of trails with riders waiting at the top, and how many
  JUMP: 0.13, JUMP_N: [1, 2],       // share of tabletops with somebody by them
  LEN: 150,                         // m: shorter trails have nobody
  OFF: 1.35, SIDE: 0.9,             // m from a trail's edge to who waits there, and from the foot of a jump's bank to who watches it
  FLAT: 0.82, ROOM: 1.5,            // how level the ground (its normal's y), m to the nearest trunk
  PASSING: 8,                       // riders going by, over and above those
  FADE: 14, STEP: 20,               // m over which they come up far off; m ridden before who is near is gone through again
  LOOK: 45, TURN: 1.2,              // m from which they follow you with their eyes; how far a head turns (rad)
  AIR: [26, 0.25], PASS: [11, 7],   // cheering: this near when you have been in the air so long (m, s); passing this near this fast (m, m/s)
  CHEER: 2.2, AGAIN: 6,             // s it lasts, and before the same person does it again
  APART: 1.25,                      // m: someone steps back when a wheel comes this near
  KITS: ['#c8372d', '#2f6fd0', '#e2a72e', '#3a8f5c', '#7a4bb0', '#d9d6cc', '#22262e', '#e0672b', '#3aa3a8', '#c44f86'],
  SHADE: { astride: [[0, 0, 0.23, 1.55], [0, -0.42, 0.1, 0.8], [0, 0.42, 0.1, 0.75]], film: [[0, 0, 0.22, 1.7], [0.94, 0.66, 0.5, 0.16]], sit: [[0, 0.05, 0.25, 0.75], [-0.9, 0.37, 0.5, 0.16]], ride: [[0, 0.05, 0.22, 1.5], [0, -0.42, 0.1, 0.8], [0, 0.42, 0.1, 0.75]] },   // per pose, what throws the shadow: right, back, half width, height
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), angle = (a) => Math.atan2(Math.sin(a), Math.cos(a)), between = ([a, b], t) => Math.round(a + (b - a) * t);

// Everybody there might be on these trails: { x, z, yaw, pose, kit: [jersey, bike, helmet] (numbers of KITS), u, by }. yaw: the way
// they face (0: north, -z). runs: the trails, each from its top down (src/runs.js listRoutes). Whether there is room for them is only
// known when the land under them is in (roomFor)
export function planCrowd(runs, features) {
  const out = [], K = CROWD.KITS.length, person = (r, x, z, yaw, pose, by) => ({ x, z, yaw, pose, by, u: r(), kit: [Math.floor(r() * K), Math.floor(r() * K), Math.floor(r() * K)] });
  for (const t of runs) {
    if (t.kind !== 'mtb' || !(t.len > CROWD.LEN)) continue;
    const r = rng(hashStr(`${t.id}/top`)); if (r() >= CROWD.HEAD) continue;
    const n = between(CROWD.HEAD_N, r()), half = (t.width || 1.2) / 2, pts = t.pts;
    for (let i = 0; i < n; i++) {
      // in a loose line on the left of the way in (the board stands on the right), looking down the trail and a little in to it
      const p = pointAt(pts, 0.8 + i * 1.9 + r() * 0.5), off = half + CROWD.OFF + (r() - 0.3) * 0.7, x = p.x + p.dz * off, z = p.z - p.dx * off;
      out.push(person(r, x, z, Math.atan2(-p.dx, -p.dz) - 0.35 - r() * 0.75, 'astride', t.id));
    }
  }
  const nth = new Map();
  for (const f of features) {
    if (f.kind !== 'table') continue;
    const k = nth.get(f.trail) || 0; nth.set(f.trail, k + 1);
    const r = rng(hashStr(`${f.trail}/watch/${k}`)); if (r() >= CROWD.JUMP) continue;
    const n = between(CROWD.JUMP_N, r()), side = r() < 0.5 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const pose = r() < 0.5 ? 'film' : 'sit', a = (r() - 0.5) * 2.5 + (i ? 2.7 : 0), b = side * (f.halfW + 1.6 + CROWD.SIDE + r() * 0.8), [x, z] = spotOn(f, a, b);
      // looking at the lip riders come over: which one that is, the lie of the land says (settle)
      out.push(Object.assign(person(r, x, z, 0, pose, f.trail), { jump: f }));
    }
  }
  return out;
}
// who watches a jump faces the end riders take off from
export function settle(p, ground) { if (!p.jump) return; const f = p.jump, s = dropOf(f, ground) >= 0 ? -1.5 : 1.5; const [x, z] = spotOn(f, s, 0); p.yaw = Math.atan2(p.x - x, p.z - z); }
// may this one be there? undefined: the land is not in yet
export function roomFor(p, land, up) {
  if (!land.has(p.x, p.z) || land.canopy(p.x, p.z) === undefined) return undefined; if (p.base) return true;   // (src/base.js has looked)
  return !land.shut(p.x, p.z) && !land.trunk(p.x, p.z, CROWD.ROOM) && land.edge(p.x, p.z, 6) >= 0.7 && up(p.x, p.z) >= CROWD.FLAT && !land.road(p.x, p.z);
}

// One person, dt on. riders: [{ x, z, speed, air: s in the air }], you first. Returns true when they start to cheer
export function watch(p, riders, dt) {
  let near = null, d = Infinity, thrill = false;
  for (const r of riders) {
    const q = Math.hypot(r.x - p.x, r.z - p.z); if (q < d) { d = q; near = r; }
    if ((q < CROWD.AIR[0] && r.air > CROWD.AIR[1]) || (q < CROWD.PASS[0] && r.speed > CROWD.PASS[1])) thrill = true;
  }
  p.rest = Math.max(0, p.rest - dt); let began = false;
  if (thrill && p.glad <= 0 && p.rest <= 0) { p.wait = p.wait > 0 ? p.wait - dt : 0.02 + p.u * 0.3; if (p.wait <= 0) { p.glad = CROWD.CHEER * (0.8 + 0.4 * p.u); p.rest = p.glad + CROWD.AGAIN; began = true; } } else if (!thrill) p.wait = 0;
  p.glad = Math.max(0, p.glad - dt); p.t += dt;
  p.cheer += ((p.glad > 0 ? 1 : 0) - p.cheer) * Math.min(1, dt * (p.glad > 0 ? 9 : 4));
  // heads follow who comes by; with nobody about they look round now and then
  const want = near && d < CROWD.LOOK ? clamp(angle(Math.atan2(p.x - near.x, p.z - near.z) - p.yaw), -CROWD.TURN, CROWD.TURN) : 0.6 * Math.sin(p.t * 0.23 + p.u * 9) * Math.max(0, Math.sin(p.t * 0.11 + p.u * 20));
  p.look += (want - p.look) * Math.min(1, dt * 5);
  // out of the way of a wheel, and back when it has gone
  if (near && d < CROWD.APART && p.top === undefined) { const k = (CROWD.APART - d) / Math.max(d, 0.05); p.x += (p.x - near.x) * k; p.z += (p.z - near.z) * k; p.moved = true; }
  else if (p.moved && (!near || Math.hypot(near.x - p.x0, near.z - p.z0) > CROWD.APART + 0.8)) { const k = Math.min(1, dt * 1.5); p.x += (p.x0 - p.x) * k; p.z += (p.z0 - p.z) * k; if (Math.hypot(p.x - p.x0, p.z - p.z0) < 0.01) { p.x = p.x0; p.z = p.z0; p.moved = false; } }
  return began;
}

// at: x, y, z, size. pose: which way they face (sin, cos), look, cheer. lie: the rise of the ground to their right and behind them, their own place in time, how far over they lean.
// Two shapes a corner, and the shader goes from one to the other; the head turns about the neck
export const NO_BIKE = 0.3;   // m: whoever films has the bike lying further to the right than this, and nothing of their own; a size below zero leaves it out
export function folkMaterial(U, neck) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), NECK = { value: new THREE.Vector4(...neck.flat()) };   // (not written into the shader: all of them share one program)
  m.onBeforeCompile = (sh) => {
    sh.uniforms.crowdT = U; sh.uniforms.neckA = NECK; sh.uniforms.wetP = WET_U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 cheer, cheerNormal, hue; attribute vec2 part; attribute vec4 at, pose; attribute vec4 lie; attribute vec3 kitA, kitB, kitC; uniform float crowdT; uniform vec4 neckA; uniform vec4 wetP; varying vec3 vHue;`)
      .replace('#include <beginnormal_vertex>', `
        float hop = lie.w == 0.0 ? pose.w : 0.0, t = crowdT * 9.0 + lie.z * 6.28, up = pose.w - hop * (0.07 - 0.07 * sin(t * 1.7)); vec3 q = at.w < 0.0 && position.x > ${NO_BIKE.toFixed(2)} ? vec3(0.0) : mix(position, cheer, up), objectNormal = normalize(mix(normal, cheerNormal, up) + vec3(0.0, 1e-4, 0.0));
        if (part.y > 0.5) { float c = cos(pose.z), s = sin(pose.z); mat2 r = mat2(c, -s, s, c); vec2 o = mix(neckA.xy, neckA.zw, up); q.xz = o + r * (q.xz - o); objectNormal.xz = r * objectNormal.xz; }
        q.y += 0.035 * hop * abs(sin(t * 0.8)) * step(0.35, q.y);
        q.y += lie.x * q.x + lie.y * q.z; q.x += lie.w * q.y;
        vHue = hue * (part.x < 0.5 ? vec3(1.0) : part.x < 1.5 ? kitA : part.x < 2.5 ? kitB : kitC);
        if (part.x < 0.5 && part.y < 0.5 && position.y < 0.95) { ${LEG_WARM('vHue')} }
        objectNormal = vec3(objectNormal.x * pose.y + objectNormal.z * pose.x, objectNormal.y, objectNormal.z * pose.y - objectNormal.x * pose.x);`)
      .replace('#include <begin_vertex>', 'vec3 transformed = at.xyz + vec3(q.x * pose.y + q.z * pose.x, q.y, q.z * pose.y - q.x * pose.x) * abs(at.w);');
    lightOnce(sh, true); hazeOnce(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHue;').replace('#include <color_fragment>', 'diffuseColor.rgb = vHue;');
  };
  m.customProgramCacheKey = () => 'dirtline-crowd5';
  return m;
}
export const PER = { at: 4, pose: 4, lie: 4, kitA: 3, kitB: 3, kitC: 3 };
// the middle of the head, seen from above, at rest and cheering
export function neckOf(g) { const o = [[0, 0], [0, 0]]; let n = 0; for (let i = 0; i < g.n; i++) if (g.part[i * 4 + 1]) { n++; for (const [k, P] of [[0, g.position], [1, g.cheer]]) { o[k][0] += P[i * 3]; o[k][1] += P[i * 3 + 2]; } } return o.map((v) => v.map((x) => x / (n || 1))); }
function folkMesh(g, U, max, name) {
  const G = new THREE.InstancedBufferGeometry(), byte = (a) => { const b = new THREE.InterleavedBuffer(a, 4); return new THREE.InterleavedBufferAttribute(b, 3, 0, true); };
  G.setAttribute('position', new THREE.BufferAttribute(g.position, 3)); G.setAttribute('cheer', new THREE.BufferAttribute(g.cheer, 3)); G.setAttribute('normal', byte(g.normal)); G.setAttribute('cheerNormal', byte(g.cheerNormal)); G.setAttribute('hue', new THREE.BufferAttribute(g.color, 3));
  G.setAttribute('part', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(g.part, 4), 2, 0, false)); G.setIndex(new THREE.BufferAttribute(g.index, 1));
  for (const k in PER) { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * PER[k]), PER[k]); a.setUsage(THREE.DynamicDrawUsage); G.setAttribute(k, a); }
  G.instanceCount = 0; const m = new THREE.Mesh(G, folkMaterial(U, neckOf(g))); m.name = name; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; return overShade(m);
}
let asked = null, folk = null;
export function loadFolk(url = 'data/folk.bin') { return asked ||= fetch(url).then((r) => { if (!r.ok) throw new Error(`folk ${r.status}`); return r.arrayBuffer(); }).then((b) => (folk = unpackFolk(b))).catch(() => { asked = null; return null; }); }
// the same people for a step away: fetched once somebody is that near, then read a pose a call. -> the pose's shape, or null: not here yet
let closeAsked = null, closeBuf = null; const close = [];
export function closeFolk(k = -1, url = 'data/folk-close.bin') {
  if (k >= 0 && close[k]) return close[k]; if (closeBuf) return k < 0 ? null : (close[k] = unpackFolk(closeBuf, k)[k]);
  closeAsked ||= fetch(url).then((r) => { if (!r.ok) throw new Error(`folk ${r.status}`); return r.arrayBuffer(); }).then((b) => { closeBuf = b; }).catch(() => { setTimeout(() => { closeAsked = null; }, 30000); }); return null;
}
// which shape somebody d metres from the eye is drawn with, at this quality
export const shapeOf = (pose, d, q) => pose === 'ride' ? RIDE : POSES.indexOf(pose) + (d < q.CLOSE ? CLOSE : d < q.NEAR ? 0 : POSES.length);

export class Crowd {
  constructor(scene, sun) {
    this.more = [];
    this.scene = scene; this.q = null; this.on = true; this.meshes = []; this.T = { value: 0 }; this.calls = []; this.count = 0; this.plan = null; this.kits = CROWD.KITS.map((c) => new THREE.Color(c).toArray());
    this.U = { gSun: sun, gFar: { value: new THREE.Vector2(1, 1) }, uSee: { value: new THREE.Vector4() } }; this.reset();
  }
  // runs: src/runs.js listRoutes. Whenever they are listed anew
  meet(runs) { this.runs = runs; this.plan = null; }
  // people who stand somewhere for a reason of their own (src/courseside.js); top: m they stand at, where that is not the ground
  also(people) { if (people.length || this.more.length) { this.more = people; this.plan = null; } }
  reset() { this.more = []; this.plan = this.runs = null; this.world = null; this.near = []; this.cx = Infinity; this.calls.length = 0; this.count = 0; for (const m of this.meshes) if (m) m.visible = false; if (this.shade) this.shade.visible = false; }
  setQuality(name) { const q = CROWD[name] && CROWD[name].R ? CROWD[name] : null; if (q === this.q) return; this.q = q; for (const m of this.meshes) if (m) this.drop(m); this.meshes = []; if (this.shade) this.drop(this.shade); this.shade = null; if (q) this.U.gFar.value.set(q.R, CROWD.FADE); }
  drop(m) { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
  mesh(i) { let m = this.meshes[i]; if (!m) { m = this.meshes[i] = folkMesh(i >= CLOSE ? closeFolk(i - CLOSE) : folk[i], this.T, this.q.MAX + CROWD.PASSING, `crowd ${i === RIDE ? 'ride' : POSES[(i >= CLOSE ? i - CLOSE : i) % POSES.length]}`); this.scene.add(m); } return m; }
  shadows() {
    if (this.shade) return this.shade;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(4).fill([0, 1, 0]).flat(), 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
    for (const k of ['spot', 'tilt']) { const a = new THREE.InstancedBufferAttribute(new Float32Array((this.q.MAX + CROWD.PASSING) * 12), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    const m = this.shade = new THREE.Mesh(g, shadeMaterial(this.U)); m.name = 'crowd shade'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 1.9; this.scene.add(m); return m;
  }
  // at: who is followed { x, z }; riders: whom they watch (watch, above); camera: only who may show in its view is drawn; passing: who
  // rides by far off (src/locals.js, src/field.js), drawn along with them
  update(dt, world, at, riders, camera = null, passing = []) {
    this.calls.length = 0; if (!this.q || !this.on || !world || !world.index || !world.featureList || !this.runs) return;
    if (!folk) { loadFolk(); return; }
    this.T.value = (this.T.value + dt) % 1000; const { R, MAX } = this.q;
    if (this.world !== world) { this.world = world; this.land = { ...landOf(world), trunk: (x, z, r) => world.trunkNear(x, z, r), road: (x, z) => !!world.roads.at(x, z) }; }
    const folk0 = world.bases ? world.bases.folk : null; if (!this.plan || folk0 !== this.base) { this.base = folk0; this.plan = planCrowd(this.runs, world.featureList).concat(folk0 || [], this.more); this.near = []; this.cx = Infinity; }
    if (!((at.x - this.cx) ** 2 + (at.z - this.cz) ** 2 < CROWD.STEP ** 2)) {
      this.cx = at.x; this.cz = at.z; const far = (R + CROWD.STEP) ** 2;
      this.near = this.plan.filter((p) => (p.x - at.x) ** 2 + (p.z - at.z) ** 2 < far);
      for (const p of this.near) if (p.x0 === undefined) Object.assign(p, { x0: p.x, z0: p.z, look: 0, cheer: 0, glad: 0, rest: 0, wait: 0, t: p.u * 60, ok: undefined });
    }
    const view = camera && viewOf(camera), ex = camera ? camera.position.x : at.x, ez = camera ? camera.position.z : at.z, n = [], put = []; let asks = 2;
    for (const p of this.near) {
      if (p.ok === false) continue;
      if (p.ok === undefined) { if (!asks) continue; asks--; const ok = roomFor(p, this.land, (x, z) => world.normal(x, z).y); if (ok === undefined) continue; p.ok = ok; if (!ok) continue; settle(p, this.land.ground); }
      if (watch(p, riders, Math.min(dt, 0.1))) this.calls.push({ kind: 'cheer', x: p.x, y: (p.top ?? world.ground(p.x, p.z)) + 1.5, z: p.z, n: Math.floor(p.u * 97) });
      const dx = p.x - ex, dz = p.z - ez, d = Math.hypot(dx, dz); if (d >= R || (view && !inView(dx, dz, 2.2, view))) continue; put.push([d, p]);
    }
    if (put.length > MAX) { put.sort((a, b) => a[0] - b[0]); put.length = MAX; }
    for (const p of passing.slice(0, CROWD.PASSING)) { const d = Math.hypot(p.x - ex, p.z - ez); if (d < R) put.push([d, p]); }
    let shades = 0, read = 1; this.count = put.length; if (this.q.CLOSE && put.some(([d, p]) => d < CROWD.FETCH && p.pose !== 'ride')) closeFolk();
    for (const [d, p] of put) {
      let k = shapeOf(p.pose, d, this.q); if (k >= CLOSE && !this.meshes[k] && !(read-- > 0 && closeFolk(k - CLOSE))) k -= CLOSE;   // (not here yet: as from further off)
      const G = this.mesh(k).geometry.attributes, i = n[k] = n[k] || 0; n[k]++;
      if (p.top !== undefined) { p.y = p.top; p.right = p.back = 0; } else if (p.y === undefined || (p.moved && !p.lean)) { const e = 0.9, g = (x, z) => world.drawnGround(x, z) ?? world.ground(x, z), c = Math.cos(p.yaw), s = Math.sin(p.yaw); p.y = g(p.x, p.z); p.right = clamp((g(p.x + c * e, p.z - s * e) - g(p.x - c * e, p.z + s * e)) / (2 * e), -0.6, 0.6); p.back = clamp((g(p.x + s * e, p.z + c * e) - g(p.x - s * e, p.z - c * e)) / (2 * e), -0.6, 0.6); }
      const s = Math.sin(p.yaw), c = Math.cos(p.yaw), size = clamp((R - d) / CROWD.FADE, 0, 1) * (0.95 + 0.09 * p.u);
      G.at.setXYZW(i, p.x, p.y, p.z, p.top !== undefined ? -size : size); G.pose.setXYZW(i, s, c, p.look, p.cheer); G.lie.setXYZW(i, p.right, p.back, p.u, p.lean || 0);
      G.kitA.setXYZ(i, ...this.kits[p.kit[0]]); G.kitB.setXYZ(i, ...this.kits[p.kit[1]]); G.kitC.setXYZ(i, ...this.kits[p.kit[2]]);
      // the rise of the ground in the world's own x and z, for the shadow
      const gx = p.right * c + p.back * s, gz = -p.right * s + p.back * c, S = this.shadows().geometry.attributes;
      for (const [r, b, w, h] of CROWD.SHADE[p.pose]) { if (p.top !== undefined && r) continue; const ox = r * c + b * s, oz = -r * s + b * c; S.spot.setXYZW(shades, p.x + ox * size, p.y + (gx * ox + gz * oz) * size, p.z + oz * size, w * size); S.tilt.setXYZW(shades, -gx, -gz, h * size, 0); shades++; }
    }
    const send = (g, names, count) => { g.instanceCount = count; for (const a of names) { const A = g.attributes[a]; A.clearUpdateRanges(); A.addUpdateRange(0, count * A.itemSize); A.needsUpdate = true; } };
    this.meshes.forEach((m, k) => { if (!m) return; m.visible = !!n[k]; if (n[k]) send(m.geometry, Object.keys(PER), n[k]); });
    if (this.shade) { this.shade.visible = shades > 0; if (shades) send(this.shade.geometry, ['spot', 'tilt'], shades); }
  }
}
