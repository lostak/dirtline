// What stands along a village's roads: cars in the bays of its car parks, at the kerb and at the ends of drives, and street
// lamps, lit when the windows are. Every game puts the same ones in the same places (they go by the road, not by chance), and
// a parked car is as solid as it looks. A road's own are planned when you first come near it, a few roads a frame; what is drawn
// changes only as you move. planStreet is pure (tested); Street wires it to the world and three.js.
import { withPlain, castPlain } from './nearcast.js';
import { sent } from './sent.js';
import * as THREE from '../vendor/three.module.min.js';
import { wettenAs } from './rain.js';
import { grained } from './woodgrain.js';
import { windowLight } from './scene.js';
import { ROAD } from './roads.js';
import { lot } from './house-style.js';
import { CARS, carShape, carBlock, bikesShape, softGeometry } from './cars.js';
import { carBody } from './carbody.js';
import { Shape, carrierMaterial } from './lifts.js';
import { AFTER_PARS } from './skyline.js';
import { cabOf, wheelsOf, WHEEL_NORMAL, PAINT_VERT_PARS, PAINT_VERT, PAINT_FRAG_PARS, PAINT_COLOUR, PAINT_FUNCS, PAINT_LIGHT } from './carpaint.js';
import { SEE_U, SEE_PARS, SEE_MAP } from './seethrough.js';
import { Traffic, lightsGeometry, lightsMaterial } from './traffic.js';
import { POLES, planPoles, poleShape, joinPoles, dropAt, hooks, Wires } from './poles.js';
import { Roadside, planRoadside, solids } from './roadside.js';

export const STREET = {
  PLAN: 640,                         // m: roads this near are planned
  NEAR: { low: 28, medium: 55, high: 90 }, FAR: { low: 380, medium: 600, high: 900 }, CLOSE: { low: 11, medium: 14, high: 17 }, BLOCK: 2.3, LAMPS: 420,   // m: how far each is drawn (within CLOSE with every detail: src/carbody.js; BLOCK times NEAR on, a car is a block)
  MOVE: 10,                          // m you move before it is sorted anew
  FULL: [0.25, 0.85],                // how full car parks are
  KERB: [7.5, 0.17], DRIVE: 0.6,     // a car every so many m of village street, at this chance; the share of drives with one at their end
  LAMP: { EVERY: 34, H: 5.4, ARM: 1.1, BAYS: 9, LOT: 0.5 }, CLEAR: 2.3, SLOPE: 0.2, // m (BAYS: in a car park, one every so many; LOT: how strong against one in the street; CLEAR: no car's middle closer to one); and no car where the ground is steeper than this
  SHADE: { R: 0.09, H: 1.5, MOVE: 8 },   // m: the shade at the foot of what stands there: how wide at least, how high it is taken to be at most; gathered anew after so far
};
const COLOURS = ['#e4e4e0', '#d9dad8', '#24272a', '#1d1f22', '#5b6066', '#868c91', '#a9aeb2', '#2f4a63', '#1f3a5a', '#7a2320', '#8f2f26', '#3d4a3a', '#6b6048', '#b5a88c', '#c56a2a', '#3f6f7a'];
const NO_TURN = [0, 0, 0];
const BIKES = ['#d8662a', '#2a8f7a', '#c9c02f', '#8a2f8a', '#2f6fd8', '#d83a3a'];
const seedOf = (x, z) => (Math.round(x * 4) * 73856093 ^ Math.round(z * 4) * 19349663) | 0;
// which car, its paint and the bikes on it, by a number. region: 'west' and the like (src/house-style.js): pickups stand in America, vans anywhere
function carLook(s, region) {
  const r = lot(s, 1), us = region === 'west' || region === 'east' || region === 'desert', kind = r < (us ? 0.22 : 0.5) ? 'hatch' : r < (us ? 0.6 : 0.82) ? 'wagon' : r < (us ? 0.9 : 0.85) ? 'pickup' : 'van';
  return { kind, tint: kind === 'van' && lot(s, 2) < 0.6 ? COLOURS[0] : COLOURS[Math.floor(lot(s, 3) * COLOURS.length)], bikes: CARS[kind].bikes && lot(s, 4) < 0.45 ? BIKES[Math.floor(lot(s, 5) * BIKES.length)] : null };
}
const car = (x, z, yaw, region) => ({ x, z, yaw, ...carLook(seedOf(x, z), region) });
// What stands along one road r (a piece as layRoads makes them) -> { cars, lamps: [{ x, z, dx, dz: towards the road, k: how strong, 1 without it }] }.
// at: { yard(x, z) -> 0..2 (Buildings.yard), free(x, z, r, road) -> is there room for something r m round, off other roads, houses and trails }
export function planStreet(r, at, region = 'west') {
  const cars = [], lamps = [], P = r.pts, S = [0]; if (r.bridge || !r.paved && !r.lot) return { cars, lamps };
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const len = S[S.length - 1]; if (len < 3) return { cars, lamps };
  // a point s m along, lat m to the left of it (as roadEdges counts), and the way the road goes there
  let i = 1; const on = (s, lat) => { if (S[i - 1] > s) i = 1; while (i < P.length - 1 && S[i] < s) i++; const L = S[i] - S[i - 1] || 1, dx = (P[i][0] - P[i - 1][0]) / L, dz = (P[i][1] - P[i - 1][1]) / L, t = s - S[i - 1]; return { x: P[i - 1][0] + dx * t - dz * lat, z: P[i - 1][1] + dz * t + dx * lat, dx, dz }; };
  const yaw = (dx, dz) => Math.atan2(dx, dz), id = seedOf(...P[0]);
  if (r.lot) {
    // bay by bay as the lines are painted (they count from the road's beginning), nose in or backed in
    const full = STREET.FULL[0] + (STREET.FULL[1] - STREET.FULL[0]) * lot(id, 11), W = ROAD.STALL, s0 = r.s0 || 0;
    for (let k = Math.ceil((s0 + 1) / W); (k + 0.5) * W < s0 + len - 1; k++) for (const sd of [1, -1]) {
      const o = on((k + 0.5) * W - s0, sd * (ROAD.AISLE / 2 + ROAD.BAY / 2 - 0.1)), q = seedOf(o.x, o.z); if (lot(q, 12) > full) continue;
      const out = lot(q, 13) < 0.25 ? -1 : 1, c = car(o.x, o.z, yaw(-o.dz * sd * out, o.dx * sd * out) + (lot(q, 14) - 0.5) * 0.07, region); if (c.kind === 'van' && lot(q, 15) < 0.5) c.kind = 'wagon'; if (at.free(o.x, o.z, 1.5, r, (k + 0.5) * W)) cars.push(c);
    }
    // where there are houses it is lit: a lamp every so many bays, at the far end of the line between two of them, along one side
    const { BAYS } = STREET.LAMP, sd = lot(r.id | 0, 19) < 0.5 ? 1 : -1; let near = false; for (let s = 0; s < len + 10 && !near; s += 10) { const o = on(Math.min(s, len), 0); near = at.yard(o.x, o.z) > 0; }
    if (near && r.paved) for (let k = Math.ceil((s0 + 2) / W / BAYS - 0.5); (k + 0.5) * BAYS * W < s0 + len - 2; k++) { const at0 = Math.round((k + 0.5) * BAYS) * W, o = on(at0 - s0, sd * (r.w / 2 - 0.15)); if (at0 > s0 + 1 && at0 < s0 + len - 1 && at.free(o.x, o.z, 0.4, r, at0)) lamps.push({ x: o.x, z: o.z, dx: o.dz * sd, dz: -o.dx * sd, k: STREET.LAMP.LOT }); }
  } else if (r.cls === 'service') {
    // a drive that ends at a house: a car stands at its end
    for (const e of [0, 1]) { if (len < 9 || (e ? r.post : r.pre)) continue; const p = on(e ? len - 0.4 : 0.4, 0); if (at.yard(p.x, p.z) < 2 || !at.free(p.x, p.z, 1.2, r, (r.s0 || 0) + (e ? len : 0))) continue; const o = on(e ? len - 2.6 : 2.6, 0), q = seedOf(o.x, o.z), s = lot(q, 16) < 0.7 === !!e ? 1 : -1; if (lot(q, 17) < STREET.DRIVE && at.free(o.x, o.z, 1.6, r, (r.s0 || 0) + (e ? len : 0))) cars.push(car(o.x, o.z, yaw(o.dx * s, o.dz * s), region)); }
  } else if ((r.cls === 'minor' || r.cls === 'tertiary') && r.w >= 5) {
    const [step, share] = STREET.KERB, last = [-99, -99]; for (let s = 9; s < len - 9; s += step) for (const sd of [1, -1]) { if (s - last[sd > 0 ? 1 : 0] < 13) continue; const o = on(s, sd * (r.w / 2 - 0.95)), q = seedOf(o.x, o.z); if (lot(q, 18) > share || at.yard(o.x, o.z) < 2 || !at.free(o.x, o.z, 2.2, r, (r.s0 || 0) + s)) continue; const c = car(o.x, o.z, yaw(o.dx * sd * (at.left ? -1 : 1), o.dz * sd * (at.left ? -1 : 1)), region); last[sd > 0 ? 0 : 1] = s; cars.push(c); }
  }
  if (!r.lot && r.cls !== 'service' && r.cls !== 'motorway' && !(r.cls === 'trunk')) {
    const { EVERY } = STREET.LAMP, s0 = r.s0 || 0, sd = lot(r.id | 0, 19) < 0.5 ? 1 : -1;
    for (let k = Math.ceil((s0 + 4) / EVERY); k * EVERY < s0 + len - 2; k++) { const o = on(k * EVERY - s0, sd * (r.w / 2 + 0.9)); if (at.yard(o.x, o.z) && at.free(o.x, o.z, 0.5, r, k * EVERY)) lamps.push({ x: o.x, z: o.z, dx: o.dz * sd, dz: -o.dx * sd }); }
  }
  return { cars, lamps };
}

// Paint that mirrors the sky at a flat angle, glass more so
// near: one that may stand between the camera and you (src/seethrough.js); the others can do without the test
export function carMaterial(near = false) {
  const m = carrierMaterial(false), base = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    base(sh, r); if (near) { sh.uniforms.seeU = SEE_U; sh.fragmentShader = SEE_PARS + sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>' + SEE_MAP); }
    sh.vertexShader = sh.vertexShader.replace('attribute float tinted;', 'attribute float tinted;' + PAINT_VERT_PARS).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>' + WHEEL_NORMAL).replace('#include <begin_vertex>', '#include <begin_vertex>' + PAINT_VERT);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + PAINT_FRAG_PARS).replace(AFTER_PARS, AFTER_PARS + PAINT_FUNCS).replace('#include <color_fragment>', '#include <color_fragment>' + PAINT_COLOUR).replace('#include <opaque_fragment>', PAINT_LIGHT + '\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'dl-car-5' + (near ? '-near' : ''); return wettenAs(m, 'roof', undefined, null);   // (its lacquer and glass: src/carpaint.js)
}
// the measures of its cabin and wheels at every corner of g (0: no looking through its windows)
function withCab(g, kind) {
  const n = g.attributes.position.count, c = kind ? cabOf(kind) : [0, 0, 0, 0, 0, 0], w = kind ? wheelsOf(kind) : [0, 0, 0, 0], A = new Float32Array(n * 4), B = new Float32Array(n * 2), W = new Float32Array(n * 4); for (let i = 0; i < n; i++) { A.set(c.slice(0, 4), i * 4); B.set(c.slice(4), i * 2); W.set(w, i * 4); }
  g.setAttribute('cabA', new THREE.BufferAttribute(A, 4)); g.setAttribute('cabB', new THREE.BufferAttribute(B, 2)); g.setAttribute('cabW', new THREE.BufferAttribute(W, 4)); return g;
}
export function lampShape() { const { H, ARM } = STREET.LAMP, S = new Shape(), C = '#4a5054'; S.tube([0, -0.6, 0], [0, 0.8, 0], 0.085, 0.075, 8, C).tube([0, 0.8, 0], [0, H, 0], 0.05, 0.038, 7, C).tube([0, H - 0.02, -0.02], [0, H + 0.12, ARM], 0.032, 0.028, 6, C); return S.box(0, H + 0.13, ARM + 0.12, 0.11, 0.045, 0.24, C).box(0, H + 0.08, ARM + 0.14, 0.085, 0.012, 0.19, '#f4ead0'); }
// the glow round a lamp's head, as strong as the windows' light (what it throws on the ground: src/lightfield.js)
function lightMaterial() {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uLit: windowLight },
    vertexShader: `varying vec2 vP; varying float vFar; void main() { vP = position.xy; vec4 p = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); p.xy += position.xy * 0.95; vFar = -p.z; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec2 vP; varying float vFar; uniform float uLit; void main() { float r = length(vP), k = max(0.0, 1.0 - r); vec3 c = vec3(1.0, 0.66, 0.3) * (0.22 * k * k + 1.5 * smoothstep(0.8, 0.97, k)) * (1.0 - smoothstep(280.0, 420.0, vFar)); gl_FragColor = vec4(c * uLit, 1.0); }` });
  return m;
}
// the dark under a car: soft edges, over the road and under everything that rides
function underMaterial() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
    vertexShader: 'varying vec2 vP; varying float vFar; void main() { vP = position.xy; vec4 p = modelViewMatrix * instanceMatrix * vec4(position.x, 0.02, position.y, 1.0); vFar = -p.z; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying vec2 vP; varying float vFar; void main() { vec2 q = smoothstep(vec2(1.35, 2.75), vec2(0.7, 1.95), abs(vP)); gl_FragColor = vec4(0.012, 0.014, 0.02, 0.72 * q.x * q.y * (1.0 - smoothstep(100.0, 175.0, vFar))); }' });
}
// A car on its wheels at (x, y, z), its nose to (dx, dz): F forwards, X to its left, U up. s, t: how the ground climbs those two ways
function seat(x, y, z, dx, dz, s, t) {
  const F = new THREE.Vector3(dx, s, dz).normalize(), X = new THREE.Vector3(dz, t, -dx), U = new THREE.Vector3().crossVectors(F, X).normalize(); X.crossVectors(U, F); return new THREE.Matrix4().makeBasis(X, U, F).setPosition(x, y, z);
}
const CELL = 8, ck = (a, b) => a * 73856093 ^ b * 19349663;
export class Street {
  // o: { ground(x, z) -> m or null, at(x, z, skip) -> another road there, roads: Roads, free(x, z, r): no house, trail, lift or water, yard(x, z), region }
  constructor(root, o) { this.root = root; this.o = o; this.guests = []; this.sets = new Map(); this.q = 'low'; this.made = new Map(); this.wires = new Wires(root); this.side = new Roadside(root, { ground: o.ground, deck: o.deck, region: o.region }); this.traffic = new Traffic({ roads: o.roads, ground: o.ground, yard: o.yard, left: o.left, shut: o.shut, look: (s) => carLook(s, o.region), parked: (x, z, r) => this.parked(x, z, r) }); this.reset(); }
  setQuality(name) { this.q = STREET.NEAR[name] ? name : 'low'; this.last = null; this.side.setQuality(this.q); }
  reset() { this.plans = new Map(); this.grid = new Map(); this.poles = new Map(); this.posts = new Map(); this.shaded = null; this.wires.begin(); this.wires.end(); this.side.reset(); this.traffic.reset(); this.last = null; for (const s of this.sets.values()) { s.im.count = 0; s.im.visible = false; } }
  // Vans that stand somewhere else than by a road, at a camp (src/wayside.js): { kind, x, y, z, dx, dz: the way it looks, lie: how the ground
  // climbs to the east and to the south, tint }. They are drawn with the rest, in every detail when you stand beside one
  host(vans) {
    if (!vans.length && !this.guests.length) return; this.guests = vans; this.last = null;
    for (const c of vans) { const [a, b] = c.lie || [0, 0]; c.m = seat(c.x, c.y, c.z, c.dx, c.dz, a * c.dx + b * c.dz, a * c.dz - b * c.dx); c.color = new THREE.Color(c.tint); }
  }
  // room for a car at (x, z) that no other has taken
  taken(x, z, r) { const i = Math.floor(x / CELL), j = Math.floor(z / CELL); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const c of this.grid.get(ck(a, b)) || []) if (Math.hypot(c.x - x, c.z - z) < r) return true; return false; }
  // a lamp or a pole within r of (x, z)
  beside(x, z, r) { const i = Math.floor(x / CELL), j = Math.floor(z / CELL); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const c of this.posts.get(ck(a, b)) || []) if (Math.hypot(c.x - x, c.z - z) < r) return true; return false; }
  // the plan of road piece r; null while its ground is not in
  plan(r) {
    const o = this.o, G = o.ground, m = r.pts[r.pts.length >> 1]; if (G(...r.pts[0]) == null || G(...m) == null || G(...r.pts[r.pts.length - 1]) == null) return null;
    const free = (x, z, w, road, s) => { const n = o.other(x, z, road, w, s); return !n && o.free(x, z, w); }, p = planStreet(r, { yard: o.yard, free, left: o.left }, o.region), keep = [];
    // (all of its ground first: half a plan would leave cars behind that the next try finds in its way)
    for (const c of p.cars) { const C = CARS[c.kind], a = Math.sin(c.yaw), b = Math.cos(c.yaw); for (const [u, v] of [[C.L * 0.3, 0], [-C.L * 0.3, 0], [0, C.W / 2], [0, -C.W / 2]]) if (G(c.x + a * u + b * v, c.z + b * u - a * v) == null) return null; }
    const poles = []; for (const l of planPoles(r, { yard: o.yard, town: o.town, free }, o.region)) {
      l.y = G(l.x, l.z); if (l.y == null) return null; poles.push(l);
      l.m = new THREE.Matrix4().makeBasis(new THREE.Vector3(-l.dz, 0, l.dx), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-l.dx, 0, -l.dz)).setPosition(l.x, l.y, l.z); l.age = new THREE.Color().setScalar(0.72 + 0.4 * lot((r.id | 0) + l.k * 13, 83));
    }
    // the rest of what stands there, clear of this road's own lamps and poles (other roads' may not count: they come in any order)
    let gap = false; const H = (x, z) => { const y = G(x, z); if (y == null) gap = true; return y; }, side = planRoadside(r, { yard: o.yard, town: o.town || (() => 0), free, ground: H, house: o.inside || (() => false), door: o.door, left: o.left }, o.region).filter((t) => t.to || ![...p.lamps, ...poles].some((l) => Math.hypot(l.x - t.x, l.z - t.z) < 1.1));
    if (gap || side.some((t) => G(t.x, t.z) == null || t.to && G(...t.to) == null)) return null;   // (all of its ground first here too)
    for (const c of p.cars) {
      const C = CARS[c.kind], sx = Math.sin(c.yaw), cz = Math.cos(c.yaw), h = (a, b) => G(c.x + sx * a + cz * b, c.z + cz * a - sx * b), f = h(C.L * 0.3, 0), b = h(-C.L * 0.3, 0), l = h(0, C.W / 2), q = h(0, -C.W / 2);
      const s = (f - b) / (C.L * 0.6), t = (l - q) / C.W; if (Math.abs(s) > STREET.SLOPE || Math.abs(t) > STREET.SLOPE || this.taken(c.x, c.z, r.lot ? 2.1 : 5.2) || r.lot && this.beside(c.x, c.z, STREET.CLEAR)) continue;
      c.y = (f + b) / 2 + ROAD.LIFT + (r.rank || 0); c.m = seat(c.x, c.y, c.z, sx, cz, s, t); c.color = new THREE.Color(c.tint); c.bike = c.bikes && new THREE.Color(c.bikes); keep.push(c);
      const k = ck(Math.floor(c.x / CELL), Math.floor(c.z / CELL)); let a = this.grid.get(k); if (!a) this.grid.set(k, (a = [])); a.push(c);
    }
    for (const l of p.lamps) { if (r.lot && this.taken(l.x, l.z, STREET.CLEAR)) { l.y = null; continue; } const y = G(l.x, l.z); l.y = y;   // (two rows of bays may lie across each other on the map)
      const g = G(l.x + l.dx * 1.4, l.z + l.dz * 1.4), a = [G(l.x + 2, l.z), G(l.x - 2, l.z), G(l.x, l.z + 2), G(l.x, l.z - 2)]; if (y == null || g == null || a.some((v) => v == null)) { l.y = null; continue; } l.m = new THREE.Matrix4().makeBasis(new THREE.Vector3(l.dz, 0, -l.dx), new THREE.Vector3(0, 1, 0), new THREE.Vector3(l.dx, 0, l.dz)).setPosition(l.x, y, l.z); l.head = new THREE.Matrix4().makeTranslation(l.x + l.dx * (STREET.LAMP.ARM + 0.14), y + STREET.LAMP.H + 0.06, l.z + l.dz * (STREET.LAMP.ARM + 0.14)); }
    for (const l of poles) this.poles.set(`${l.id}:${l.k}`, l);
    const lamps = p.lamps.filter((l) => l.y != null); for (const [L, r, tall] of [[poles, 0.15, POLES.H], [lamps, 0.08, STREET.LAMP.H]]) for (const l of L) { const k = ck(Math.floor(l.x / CELL), Math.floor(l.z / CELL)); let a = this.posts.get(k); if (!a) this.posts.set(k, (a = [])); a.push({ x: l.x, y: l.y, z: l.z, r, tall }); }
    for (const t of side) { const y = G(t.x, t.z); for (const c of solids(t)) { const k = ck(Math.floor(c.x / CELL), Math.floor(c.z / CELL)); let a = this.posts.get(k); if (!a) this.posts.set(k, (a = [])); a.push({ ...c, y }); } }
    return { cars: keep, lamps, poles, side };
  }
  set(name) {
    let s = this.sets.get(name); if (s) return s; const [k, how, nigh] = name.split(' '); let geo, mat;
    if (k === 'lights') { geo = lightsGeometry(); mat = this.beamMat ||= lightsMaterial(windowLight); }
    else if (k === 'under') { geo = new THREE.PlaneGeometry(2.8, 5.6); mat = this.underMat ||= underMaterial(); mat.side = THREE.DoubleSide; }
    else if (k === 'pole') { geo = poleShape(how === 'can', how === 'far').geometry(); mat = this.poleMat ||= wettenAs(grained(carrierMaterial(false)), 'roof'); }
    else if (k === 'lamp') { geo = how ? new THREE.CircleGeometry(1, 12) : lampShape().geometry(); mat = how ? (this[how + 'Mat'] ||= lightMaterial()) : (this.lampMat ||= wettenAs(carrierMaterial(false), 'roof')); }
    else { geo = how === 'close' ? this.made.get(k).geo : softGeometry(how === 'bikes' ? bikesShape(k, !!nigh) : how === 'block' ? carBlock(k) : carShape(k, how === 'far')); if (!how || how === 'close') withPlain(geo, softGeometry(carShape(k, true))); if (nigh) withPlain(geo, softGeometry(bikesShape(k, false))); withCab(geo, !how || how === 'close' ? k : null); mat = !how || how === 'bikes' || how === 'close' ? (this.nearMat ||= carMaterial(true)) : (this.carMat ||= carMaterial()); }
    s = { geo, mat, im: null, cap: 0, n: 0, mv: 0, tint: k !== 'under' && k !== 'lights' && !(k === 'lamp' && how), turns: k in CARS && (!how || how === 'close'), near: !how || how === 'bikes' || how === 'close' || how === 'can', order: k === 'under' ? 1.89 : how === 'glow' || k === 'lights' ? 2.6 : 0 }; this.sets.set(name, s); this.grow(s, 16); return s;
  }
  grow(s, cap) {
    const old = s.im, im = new THREE.InstancedMesh(s.geo, s.mat, cap); im.frustumCulled = false; im.name = 'street'; im.renderOrder = s.order; im.castShadow = im.receiveShadow = s.tint && s.near; castPlain(im); if (s.tint) im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    if (s.turns) { const t = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); if (s.turn) t.array.set(s.turn.array); s.geo.setAttribute('turn', s.turn = t); }
    if (old) { im.instanceMatrix.array.set(old.instanceMatrix.array); if (s.tint) im.instanceColor.array.set(old.instanceColor.array); this.root.remove(old); old.dispose(); } s.im = im; s.cap = cap; this.root.add(im);
  }
  // how car c is drawn from d m away
  look(c, d) { const near = STREET.NEAR[this.q], close = STREET.CLOSE[this.q]; if (d < close * 4 && !this.made.has(c.kind)) this.made.set(c.kind, null); return d < close && this.made.get(c.kind)?.done ? c.kind + ' close' : d < near ? c.kind : c.kind + (d < near * STREET.BLOCK ? ' far' : ' block'); }
  // its bikes: spokes and rims from close by, a tyre with a few corners further off
  rack(c, d) { return c.kind + (d < STREET.CLOSE[this.q] * 1.5 ? ' bikes near' : ' bikes'); }
  // The detailed bodies are worked out once each, when the first of a kind comes in sight: a step every few frames, or the picture would halt
  make() {
    if ((this.beat = (this.beat || 0) + 1) % 4) return; for (const [k, m] of this.made) { if (!m) { this.made.set(k, { body: carBody(k) }); return; } if (!m.done) { m.geo = softGeometry(m.body); m.body = null; m.done = true; this.last = null; return; } }
  }
  put(name, m, c, turn = null) { const s = this.set(name); if (s.n >= s.cap) this.grow(s, s.cap * 2); this.lay(s, s.n++, m, c, turn); }
  // (turn: how far its wheels are round, how far they are steered, and 1 when it brakes)
  lay(s, i, m, c, turn) { m.toArray(s.im.instanceMatrix.array, i * 16); if (s.tint) c.toArray(s.im.instanceColor.array, i * 3); if (s.turns) s.turn.array.set(turn || NO_TURN, i * 3); }
  // the rider is at (x, z); ms to spend on planning. Nearest roads first
  update(x, z, budget = 1) {
    const L = this.o.roads.list; if (!L.length && !this.guests.length) return; this.make(); const t0 = performance.now(), lit = windowLight.value > 0.02; let fresh = false, news = false;
    if (!this.near || this.of !== L || Math.hypot(this.near.x - x, this.near.z - z) > 60) {
      if (this.of !== L) this.reset(); this.of = L; const a = []; for (const r of L) { if (r.yard) continue; const m = r.pts[r.pts.length >> 1], d = Math.hypot(m[0] - x, m[1] - z); if (d < STREET.PLAN + ROAD.PIECE / 2) a.push([d, r]); } a.sort((p, q) => p[0] - q[0]); this.near = { x, z, a: a.map((p) => p[1]), i: 0 };
    }
    const n = this.near; while (n.i < n.a.length && performance.now() - t0 < budget) { const r = n.a[n.i++]; if (this.plans.has(r)) continue; const p = this.plan(r); if (p) { this.plans.set(r, p); if (p.cars.length || p.lamps.length || p.poles.length) fresh = true; if (p.side.length) news = true; } }
    if (n.i >= n.a.length && !(this.wait > 0)) { this.wait = 90; if (n.a.some((r) => !this.plans.has(r))) n.i = 0; } else if (n.i >= n.a.length) this.wait--;   // (ground still coming in: asked again a little later)
    this.side.update(x, z, () => n.a.flatMap((r) => this.plans.get(r)?.side || []), news);
    if (this.last && !fresh && lit === this.lit && Math.hypot(this.last.x - x, this.last.z - z) < STREET.MOVE || fresh && this.last && n.i < n.a.length && (this.hold = (this.hold || 0) + 1) % 20) return;
    this.last = { x, z }; this.lit = lit; for (const s of this.sets.values()) s.n = 0; const near = STREET.NEAR[this.q], far = STREET.FAR[this.q], white = new THREE.Color(1, 1, 1);
    const turnOf = (c) => (c.turn ||= [lot(seedOf(c.x, c.z), 21) * 6.28, lot(seedOf(c.x, c.z), 22) < 0.4 ? (lot(seedOf(c.x, c.z), 23) - 0.5) * 0.9 : 0, 0]);
    for (const c of this.guests) this.put(this.look(c, Math.hypot(c.x - x, c.z - z)), c.m, c.color, turnOf(c));
    for (const r of n.a) {
      const p = this.plans.get(r); if (!p) continue;
      for (const c of p.cars) { const d = Math.hypot(c.x - x, c.z - z); if (d > far) continue; this.put(this.look(c, d), c.m, c.color, turnOf(c)); if (d < 180) this.put('under', c.m); if (c.bike && d < near) this.put(this.rack(c, d), c.m, c.bike); }
      for (const l of p.lamps) { const d = Math.hypot(l.x - x, l.z - z); if (d > STREET.LAMPS) continue; this.put('lamp', l.m, white); if (lit) this.put('lamp glow', l.head); }
    }
    this.hang(x, z, n.a, white);
    for (const s of this.sets.values()) { s.im.count = s.n; s.im.visible = s.n > 0; sent(s.n, s.im.instanceMatrix); if (s.tint) sent(s.n, s.im.instanceColor); if (s.turns) sent(s.n, s.turn); }
  }
  // the poles near you, the wires from each to the next, and one to the house it stands by
  hang(x, z, near, white) {
    const R = POLES.R[this.q], W = POLES.WIRES[this.q], of = (id, k) => this.poles.get(`${id}:${k}`), inside = this.o.inside || (() => false); let look = 6; this.wires.begin();   // (houses are looked for from a few poles at a time)
    for (const r of near) { const p = this.plans.get(r); if (!p) continue; for (const l of p.poles) {
      const d = Math.hypot(l.x - x, l.z - z); if (d > R) continue; this.put(d < POLES.NEAR[this.q] ? (l.can ? 'pole can' : 'pole') : 'pole far', l.m, l.age); if (d > W) continue;
      const q = (l.next ||= joinPoles(l, of, inside)); if (q) { const a = hooks(l), b = hooks(q); a.forEach((h, i) => this.wires.put(h, b[i])); }
      if (l.wall === undefined && this.o.house && look-- > 0) l.wall = dropAt(l, this.o.house);
      if (l.wall && !l.drop && l.wall.b.top != null) l.drop = [l.wall.x, Math.min(l.wall.b.top - 0.35, l.y + POLES.LOW - 0.2), l.wall.z];
      if (l.drop) this.wires.put(hooks(l)[3], l.drop);
    } }
    this.wires.end(); if (look < 0) this.last = null;   // the rest with the next frame
  }
  // What stands along the roads near (x, z), for the shade at its foot and the shadow it throws (src/groundshade.js): poles and lamp posts
  // as well as the bins, benches and mailboxes. A pole's shadow runs over more ground than one patch can follow: only its first few metres.
  // cast: the shadow map has their shadows (High): the foot alone
  shade(x, z, R, cast) {
    const S = this.shaded ||= { turn: 0, lying: [], n: -1 }; if (S.n === this.plans.size && S.cast === cast && Math.hypot(S.x - x, S.z - z) < STREET.SHADE.MOVE) return S;
    S.n = this.plans.size; S.cast = cast; S.x = x; S.z = z; S.turn++; S.lying = []; const G = this.o.ground, r = R + STREET.SHADE.MOVE, i = Math.floor(x / CELL), j = Math.floor(z / CELL), k = Math.ceil(r / CELL);
    for (let a = i - k; a <= i + k; a++) for (let b = j - k; b <= j + k; b++) for (const c of this.posts.get(ck(a, b)) || []) {
      if (Math.floor(c.x / CELL) !== a || Math.floor(c.z / CELL) !== b || Math.hypot(c.x - x, c.z - z) > r) continue;   // (two squares can share a key)
      if (!c.lie) { const u = G(c.x + 0.6, c.z), v = G(c.x, c.z + 0.6); c.lie = u == null || v == null ? [0, 0] : [(c.y - u) / 0.6, (c.y - v) / 0.6]; }
      S.lying.push({ x: c.x, y: c.y, z: c.z, r: Math.max(STREET.SHADE.R, c.r * 1.15), fx: c.lie[0], fz: c.lie[1], h: cast ? 0 : Math.min(STREET.SHADE.H, c.tall) });
    }
    return S;
  }
  // the pole or lamp post within r of (x, y, z), or null
  post(x, y, z, r = 0.38) {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const c of this.posts.get(ck(a, b)) || []) if (Math.hypot(x - c.x, z - c.z) < r + c.r && y > c.y - 0.5 && y < c.y + c.tall) return c;
    return null;
  }
  // Every frame: the cars on the move, after the parked ones in the same draw calls. t: s on the wall's clock; riders: see Traffic.update
  drive(dt, t, x, z, riders) {
    const lit = windowLight.value > 0.02, near = STREET.NEAR[this.q], cars = this.traffic.update(dt, t, x, z, riders, this.q), used = this.used ||= new Set(), was = [...used]; used.clear(); if (!cars.length && !was.length) return;
    for (const s of this.sets.values()) s.mv = 0;
    const put = (name, m, c, turn) => { const s = this.set(name), i = s.n + s.mv; if (i >= s.cap) this.grow(s, s.cap * 2); this.lay(s, i, m, c, turn); s.mv++; used.add(s); };
    for (const c of cars) {
      c.color ||= new THREE.Color(c.tint); if (c.bikes && !c.bike) c.bike = new THREE.Color(c.bikes); const d = Math.hypot(c.x - x, c.z - z); put(this.look(c, d), c.m, c.color, c.turn); if (d < 180) put('under', c.m); if (c.bike && d < near * STREET.BLOCK) put(this.rack(c, d), c.m, c.bike); if (lit) put('lights', c.m);
    }
    for (const s of new Set([...was, ...used])) { s.im.count = s.n + s.mv; s.im.visible = s.im.count > 0; sent(s.im.count, s.im.instanceMatrix); if (s.tint) sent(s.im.count, s.im.instanceColor); if (s.turns) sent(s.im.count, s.turn); }
  }
  // the car standing with its middle within r of (x, z), or null
  parked(x, z, r) { const i = Math.floor(x / CELL), j = Math.floor(z / CELL); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const c of this.grid.get(ck(a, b)) || []) if (Math.hypot(c.x - x, c.z - z) < r) return c; return null; }
  // does a rider at (x, y, z) run into a parked car? (tall: up to its roof, for the camera's line of sight)
  hit(x, y, z, tall = 0.8) {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const c of this.grid.get(ck(a, b)) || []) {
      const dx = x - c.x, dz = z - c.z, C = CARS[c.kind], s = Math.sin(c.yaw), k = Math.cos(c.yaw); if (Math.abs(dx * s + dz * k) < C.L / 2 && Math.abs(dx * k - dz * s) < C.W / 2 && y > c.y - 0.5 && y < c.y + C.H * tall) return true;
    }
    return false;
  }
  dispose() { this.wires.dispose(); this.side.dispose(); this.made.clear(); for (const s of this.sets.values()) { this.root.remove(s.im); s.im.dispose(); s.geo.dispose(); } this.sets.clear(); for (const m of ['carMat', 'nearMat', 'lampMat', 'poleMat', 'glowMat', 'underMat', 'beamMat']) if (this[m]) this[m].dispose(); }
}
