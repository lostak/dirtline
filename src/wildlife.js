// Animals beside the trails. Herds stand on fixed spots worked out from the land itself, so friends on the same mountain see
// the same ones: cows on the Alps' open pastures, sheep in New Zealand and Britain, wild horses in the Australian Alps, deer
// at the edge of the woods everywhere else and between the junipers in the desert. They graze, lift their heads and watch you
// come, and the shy ones run, away from you and round water, houses and trees. The bodies are src/beasts.js.
import { WET } from './rain.js';
import * as THREE from '../vendor/three.module.min.js';
import { BEASTS, beastMesh } from './beasts.js';
import { shadeMaterial } from './groundshade.js';
import { coverOf } from './groundcover.js';
import { BRIDGE } from './bridges.js';
import { inView, viewOf } from './grass.js';

export const WILD = {
  low: { R: 150, MAX: 14 }, medium: { R: 190, MAX: 20 }, high: { R: 240, MAX: 30 },
  CELL: 96,                    // m: at most one herd to a square of
  OPEN: 0.2,                   // forest round about from which only those that live in it are found
  TRAIL: [9, 46], WOODS: 24,   // m from the edge of the nearest trail to a herd's middle: near enough to be met, out of the way; at most in the woods, where you see less far
  FADE: 18,                    // m over which they come up at the far end
  STEP: 24, TRY: 1,            // m ridden before the squares are gone through again; squares worked out a frame
  // per kind. chance: how many of the squares with room for them have them; n: how many; spread: m between them; off: m from a trail's edge; flat: how level the ground (its normal's y) and
  // wood: how much forest they put up with; wary, flee: m at which they look up and at which they go (0: never); calm: m at which
  // they stop; walk, run: m/s; turn: rad/s; stride: m a step covers walking (as far as the hooves on the ground go back under it, so none slides) and running; shade: [half width, height, where along it] of what throws the shadow
  KIND: {
    deer: { chance: 0.28, n: [2, 4], spread: 5, off: 7, flat: 0.8, wood: 1, wary: 38, flee: 16, calm: 55, walk: 0.8, run: 10.5, turn: 3.2, stride: [1.21, 4.6], size: [0.86, 1.08], shade: [[0.2, 0.85, 0.3], [0.21, 0.85, -0.35]] },
    cow: { chance: 0.36, n: [4, 8], spread: 7.5, off: 6, flat: 0.86, wood: 0.3, wary: 16, flee: 5.5, calm: 14, walk: 0.7, run: 2.6, turn: 1.1, stride: [1.6, 2.6], size: [0.92, 1.06], shade: [[0.36, 1.05, 0.5], [0.38, 1.05, -0.45]] },
    sheep: { chance: 0.42, n: [5, 9], spread: 3.6, off: 5, flat: 0.82, wood: 0.3, wary: 24, flee: 12, calm: 32, walk: 0.6, run: 5.5, turn: 2.6, stride: [0.7, 2.2], size: [0.88, 1.1], shade: [[0.25, 0.6, 0.2], [0.26, 0.6, -0.25]] },
    horse: { chance: 0.34, n: [3, 5], spread: 6.5, off: 7, flat: 0.86, wood: 1, wary: 32, flee: 15, calm: 50, walk: 0.9, run: 9.5, turn: 2.2, stride: [1.59, 5.2], size: [0.9, 1.04], shade: [[0.28, 1.15, 0.45], [0.3, 1.15, -0.45]] },
  },
  BELL: [0.5, 2.6], BLEAT: [6, 17], HEAR: 130,   // s between a herd's bells and between its bleats; m they are heard
};
// a number in 0..1 for a square, the same for everyone
const hash = (i, j, k) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647 - 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), between = ([a, b], t) => a + (b - a) * t;
export const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// who grazes on open land here; the deer keep to the edge of the woods. Null: nobody but them
export function grazerAt(lat, lon) {
  if (lat > 44.6 && lat < 49 && lon > 5 && lon < 17) return 'cow';                       // the Alps
  if ((lat > 49.5 && lat < 61 && lon > -11 && lon < 2) || (lat < -33 && lon > 165)) return 'sheep';   // Britain and Ireland, New Zealand
  if (lat < -10 && lon > 110 && lon < 155) return 'horse';                              // brumbies
  return null;
}
const DEERLESS = (lat, lon) => lat < -10 && lon > 110 && lon < 155;

// What the animals know of the land. fits: may one of this kind stand here (null: not loaded yet)
export function landOf(world) {
  const edge = (x, z, r) => { const n = world.index.nearest(x, z, r, (t) => t.kind !== 'run'); return n ? n.dist - n.trail.width / 2 : Infinity; };
  const shut = (x, z) => (world.features && world.features.height(x, z) > 0.01) || world.wet(x, z) || world.nearLift(x, z, 4) || !!(world.bridges && world.bridges.on(x, z, BRIDGE.RAMP + 1)) || world.trunkNear(x, z, 1.1);
  return {
    edge, shut, ground: (x, z) => world.ground(x, z), has: (x, z) => world.terrain.has(x, z), canopy: (x, z) => world.canopyAt(x, z),
    fits: (K, x, z) => { if (!world.terrain.has(x, z)) return null; const c = world.canopyAt(x, z); if (c === undefined) return null; return c <= K.wood && world.normal(x, z).y >= K.flat && edge(x, z, K.off + 6) >= K.off && !shut(x, z); },
    // how much of the ground is something that grows, not bare rock, 0..1 (dry grass and bare soil look alike from above)
    green: (x, z) => { const o = world.coverAt(x, z); if (!o) return 0.5; const w = coverOf(...o.map((v) => ((v / 255 + 0.055) / 1.055) ** 2.4)); return (1 - w.stone) * (1 - WET[3]); },   // (in winter the herds are in their barns, and only the deer are out)
    dry: (x, z) => (world.dryAt ? world.dryAt(x, z) : 0),
  };
}

const coats = {}; const coatOf = (kind, t) => { const L = coats[kind] ||= BEASTS[kind].coat.map((c) => new THREE.Color(c)); return L[Math.min(L.length - 1, Math.floor(t * L.length))]; };

// The herd of one square: null where there is none, undefined while the land is not in yet
export function herdAt(land, grazer, deer, ci, cj) {
  const C = WILD.CELL, r = (k) => hash(ci, cj, k);
  for (let t = 0; t < 9; t++) {
    const x = (ci + 0.08 + 0.84 * r(10 + t)) * C, z = (cj + 0.08 + 0.84 * r(20 + t)) * C; if (!land.has(x, z)) return undefined;
    const e = land.edge(x, z, WILD.TRAIL[1] + 4); if (e < WILD.TRAIL[0] || e > WILD.TRAIL[1]) continue;
    let wood = 0; for (const [a, b] of [[0, 0], [18, 0], [-18, 0], [0, 18], [0, -18]]) { const c = land.canopy(x + a, z + b); if (c === undefined) return undefined; wood += c / 5; }
    const kind = grazer && (wood < WILD.OPEN || WILD.KIND[grazer].wood === 1) && land.dry(x, z) < 0.4 && land.green(x, z) > 0.55 ? grazer : deer && (wood > 0.06 || !grazer) ? 'deer' : null; if (!kind || (wood > 0.5 && e > WILD.WOODS)) continue;
    const K = WILD.KIND[kind]; if (r(0) > K.chance) return null;
    const n = Math.round(between(K.n, r(1))), all = [], way = r(2) * Math.PI * 2;
    // round the middle like the seeds of a sunflower: all as far from one another, and none in rows
    for (let i = 0; i < n * 3 && all.length < n; i++) {
      const a = way + i * 2.39996, d = K.spread * (0.45 + Math.sqrt(i)) * (0.85 + 0.3 * r(40 + i)), ax = x + Math.sin(a) * d, az = z + Math.cos(a) * d, ok = land.fits(K, ax, az); if (ok === null) return undefined; if (!ok) continue;
      const u = r(70 + i), v = r(100 + i), c = coatOf(kind, r(130 + i)), k = 0.86 + 0.28 * v;
      all.push({ x: ax, z: az, hx: ax, hz: az, y: land.ground(ax, az), sx: 0, sz: 0, h: way + (u - 0.5) * 3.4, size: between(K.size, v), c: [c.r * k, c.g * k, c.b * k], patch: r(160 + i) < BEASTS[kind].patch ? 1 + 40 * u : -1,
        horned: kind === 'cow' ? (v > 0.3 ? 1 : 0) : kind === 'deer' && !all.length && u > 0.35 ? 1 : 0, do: 'graze', t: 1 + u * 9, neck: 1, look: 0, pace: 0, v: 0, phase: v, gone: 0, u, v0: v });
    }
    if (all.length < Math.min(2, n)) continue;
    for (const b of all) slope(land, b);
    return { kind, K, x, z, all, bell: r(3), n: 0 };
  }
  return null;
}
function slope(land, b) { const e = 0.7; b.y = land.ground(b.x, b.z); b.sx = clamp((land.ground(b.x + e, b.z) - land.ground(b.x - e, b.z)) / (2 * e), -0.9, 0.9); b.sz = clamp((land.ground(b.x, b.z + e) - land.ground(b.x, b.z - e)) / (2 * e), -0.9, 0.9); }

// Which way to run from (x, z): away, but not into water, a house or a tree, off the edge of the loaded land, or onto the trail
export function escape(land, K, b, x, z) {
  const away = Math.atan2(b.x - x, b.z - z); let best = away, most = -Infinity;
  for (let i = 0; i < 11; i++) {
    const a = away + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.42; let s = Math.cos(a - away) - 0.15 * Math.abs(angle(a - b.h)) / Math.PI;
    for (const [d, w] of [[3, 1.4], [8, 1], [16, 0.6]]) {
      const px = b.x + Math.sin(a) * d, pz = b.z + Math.cos(a) * d; if (!land.has(px, pz)) { s -= w; continue; }
      if (land.shut(px, pz)) s -= w * 1.6; if (land.edge(px, pz, 4) < 2.5) s -= w * 0.7; if (Math.abs(land.ground(px, pz) - b.y) > d * 0.75) s -= w;
    }
    if (s > most) { most = s; best = a; }
  }
  return best;
}

// One animal, dt on. from: the nearest rider { x, z, d, speed }
export function tend(b, herd, land, from, dt) {
  const K = herd.K, near = from ? from.d : Infinity, fright = K.flee * (1 + 0.6 * Math.min(1, (from ? from.speed : 0) / 12));
  b.t -= dt; let neck = b.neck > 0.5 ? 1 : 0, look = 0, v = 0, way = b.h;
  if (b.do !== 'flee' && K.flee && (near < fright || (herd.scared > 0 && near < fright * 1.8 && herd.scared < 1.2 - b.u * 0.7))) { b.do = 'flee'; b.t = 0; b.gone = 0; if (!(herd.scared > 0)) herd.scared = 1.2; }
  if (b.do === 'flee') {
    if (b.t <= 0 && from) { b.way = escape(land, K, b, from.x, from.z); b.t = 0.45 + b.u * 0.2; }
    neck = 0; way = b.way; v = K.run * (0.86 + 0.14 * b.u);
    if (near > K.calm * (1 - b.gone / (K.calm * 2.5))) {   // (the further it has run, the sooner it has had enough)
      b.do = 'watch'; b.t = 2.5 + b.u * 4; b.hx = b.x; b.hz = b.z; }
  } else if (near < K.wary * (0.8 + 0.4 * b.v0)) { if (b.do !== 'watch') { b.do = 'watch'; } b.t = Math.max(b.t, 1.2 + b.u * 2); neck = 0; }
  else if (b.t <= 0) {
    // back to grazing, a few steps on to better grass, or a look round
    const r = (b.phase * 7919 + b.u * 13) % 1, far = Math.hypot(b.hx - b.x, b.hz - b.z);
    if (b.do === 'graze' && r < 0.55) { b.do = 'walk'; b.t = 1.2 + r * 4; b.way = far > herd.K.spread * 0.7 ? Math.atan2(b.hx - b.x, b.hz - b.z) : b.h + (r - 0.27) * 5; }
    else if (b.do === 'graze' && r < 0.8) { b.do = 'watch'; b.t = 2 + r * 3; } else { b.do = 'graze'; b.t = 4 + b.u * 9; }
    b.phase += 0.0137;
  }
  if (b.do === 'graze') neck = 1; else if (b.do === 'watch') { neck = 0; if (from && near < K.wary * 1.6) look = clamp(angle(Math.atan2(from.x - b.x, from.z - b.z) - b.h), -1.25, 1.25); }
  else if (b.do === 'walk') { neck = 0.8; way = b.way; v = K.walk; const px = b.x + Math.sin(b.h) * 1.5, pz = b.z + Math.cos(b.h) * 1.5; if (!land.has(px, pz) || land.shut(px, pz) || land.edge(px, pz, K.off + 4) < K.off * 0.7) { v = 0; b.do = 'graze'; b.t = 4; } }
  b.neck += (neck - b.neck) * Math.min(1, dt * (neck ? 1.6 : 4.5)); b.look += (look - b.look) * Math.min(1, dt * 4);
  if (v || b.v > 0.02) {
    b.v += clamp(v - b.v, -K.run * 0.9 * dt, K.run * 1.1 * dt); const off = angle(way - b.h); b.h += clamp(off, -K.turn * dt, K.turn * dt);
    const s = b.v * dt * (Math.abs(off) > 1.6 ? 0.35 : 1), nx = b.x + Math.sin(b.h) * s, nz = b.z + Math.cos(b.h) * s;
    if (land.has(nx, nz) && !land.shut(nx, nz)) { b.x = nx; b.z = nz; b.gone += s; } else { b.v *= 0.5; b.t = Math.min(b.t, 0); }
    const run = clamp((b.v - K.walk) / (K.run - K.walk), 0, 1); b.phase += s / between(K.stride, run); if (b.phase > 1e4) b.phase -= 1e4;
    b.pace = b.v < 0.03 ? 0 : b.do === 'flee' || run > 0.15 ? 0.35 + 0.65 * run : 0.35 * b.v / K.walk; slope(land, b);
  } else { b.v = 0; b.pace = 0; }
}

export class Wildlife {
  constructor(scene, sun) {
    // sun: the ground shade's own light (src/groundshade.js), so their shadows fall as the bushes' do
    this.scene = scene; this.q = null; this.herds = new Map(); this.meshes = {}; this.T = { value: 0 }; this.calls = []; this.count = 0; this.on = true;
    this.U = { gSun: sun, gFar: { value: new THREE.Vector2(1, 1) }, uSee: { value: new THREE.Vector4() } }; this.reset();
  }
  reset() { this.herds.clear(); this.todo = []; this.cx = this.cz = Infinity; this.was = null; this.calls.length = 0; this.count = 0; for (const k in this.meshes) this.meshes[k].visible = false; if (this.shade) this.shade.visible = false; }
  setQuality(name) {
    const q = WILD[name] && WILD[name].R ? WILD[name] : null; if (q === this.q) return; this.q = q; this.clear(); if (q) this.U.gFar.value.set(q.R, WILD.FADE);
  }
  clear() { for (const k in this.meshes) this.drop(this.meshes[k]); this.meshes = {}; if (this.shade) this.drop(this.shade); this.shade = null; }
  drop(m) { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
  mesh(kind) { let m = this.meshes[kind]; if (!m) { m = this.meshes[kind] = beastMesh(kind, this.T, this.q.MAX); this.scene.add(m); } return m; }
  shadows() {
    if (this.shade) return this.shade;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(4).fill([0, 1, 0]).flat(), 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
    for (const k of ['spot', 'tilt']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.q.MAX * 8), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    const m = this.shade = new THREE.Mesh(g, shadeMaterial(this.U)); m.name = 'wildlife shade'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 1.9; this.scene.add(m); return m;
  }
  // at: who is followed; others: [{ x, z }] that frighten them too; camera: only what may show in its view is drawn
  update(dt, world, at, others = [], camera = null) {
    this.calls.length = 0; if (!this.q || !this.on || !world || !world.index) return;
    this.T.value = (this.T.value + dt) % 1000; const { R, MAX } = this.q, C = WILD.CELL;
    if (this.world !== world) { this.world = world; this.land = landOf(world); const { lat0, lon0 } = world.frame; this.grazer = grazerAt(lat0, lon0); this.deer = !DEERLESS(lat0, lon0); }
    const land = this.land, was = this.was, speed = was && dt > 0 ? Math.min(25, Math.hypot(at.x - was.x, at.z - was.z) / dt) : 0; this.was = { x: at.x, z: at.z };
    if (!((at.x - this.cx) ** 2 + (at.z - this.cz) ** 2 < WILD.STEP ** 2)) {
      this.cx = at.x; this.cz = at.z; this.todo = []; const far = R + C * 0.75;
      for (let cj = Math.floor((at.z - far) / C); cj <= Math.floor((at.z + far) / C); cj++) for (let ci = Math.floor((at.x - far) / C); ci <= Math.floor((at.x + far) / C); ci++) { const d = Math.hypot((ci + 0.5) * C - at.x, (cj + 0.5) * C - at.z), key = ci * 100003 + cj; if (d < far && !this.herds.has(key)) this.todo.push([d, ci, cj, key]); }
      this.todo.sort((a, b) => b[0] - a[0]);   // (the nearest is taken first, from the end)
      for (const [key, h] of this.herds) { const [x, z] = h ? [h.all[0].x, h.all[0].z] : [(Math.round(key / 100003) + 0.5) * C, (key - Math.round(key / 100003) * 100003 + 0.5) * C]; if (Math.hypot(x - at.x, z - at.z) > R * 2) this.herds.delete(key); }
    }
    for (let k = 0; k < WILD.TRY && this.todo.length; k++) { const s = this.todo.pop(), h = herdAt(land, this.grazer, this.deer, s[1], s[2]); if (h === undefined) { this.late = (this.late || 0) + dt; if (this.late > 1) { this.late = 0; this.cx = Infinity; } this.todo.unshift(s); } else this.herds.set(s[3], h); }
    const view = camera && viewOf(camera), ex = camera ? camera.position.x : at.x, ez = camera ? camera.position.z : at.z, n = {}; let shades = 0, drawn = 0;
    for (const h of this.herds.values()) {
      if (!h) continue; const a0 = h.all[0], hd = Math.hypot(a0.x - at.x, a0.z - at.z); if (hd > R + 60) continue;
      if (h.scared > 0) h.scared -= dt;
      for (const b of h.all) {
        let from = { x: at.x, z: at.z, d: Math.hypot(at.x - b.x, at.z - b.z), speed }; for (const o of others) { const d = Math.hypot(o.x - b.x, o.z - b.z); if (d < from.d) from = { x: o.x, z: o.z, d, speed: 6 }; }
        tend(b, h, land, from, Math.min(dt, 0.1));
        const dx = b.x - ex, dz = b.z - ez, d = Math.hypot(dx, dz), up = clamp((R - d) / WILD.FADE, 0, 1); if (!up || drawn >= MAX || (view && !inView(dx, dz, 3, view))) continue;
        const m = this.mesh(h.kind), G = m.geometry.attributes, i = n[h.kind] = (n[h.kind] || 0), s = Math.sin(b.h), c = Math.cos(b.h), z = b.size * up; n[h.kind]++; drawn++;
        const along = b.sx * s + b.sz * c, across = b.sx * c - b.sz * s;
        G.at.setXYZW(i, b.x, b.y, b.z, z); G.pose.setXYZW(i, s, c, b.neck, b.look); G.gait.setXYZW(i, b.phase % 1, b.pace, along, across); G.coat.setXYZW(i, ...b.c, b.patch); G.horned.setX(i, b.horned);
        const S = this.shadows().geometry.attributes; for (const [r, high, on] of h.K.shade) { const px = b.x + s * on * z, pz = b.z + c * on * z; S.spot.setXYZW(shades, px, b.y + b.sx * (px - b.x) + b.sz * (pz - b.z), pz, r * z); S.tilt.setXYZW(shades, -b.sx, -b.sz, high * z, 0); shades++; }
      }
      this.sing(h, hd, dt);
    }
    this.count = drawn;
    for (const k in this.meshes) { const m = this.meshes[k], g = m.geometry; g.instanceCount = n[k] || 0; m.visible = !!n[k]; if (n[k]) for (const a of ['at', 'pose', 'gait', 'coat', 'horned']) { const A = g.attributes[a]; A.clearUpdateRanges(); A.addUpdateRange(0, n[k] * A.itemSize); A.needsUpdate = true; } }
    if (this.shade) { const g = this.shade.geometry; g.instanceCount = shades; this.shade.visible = shades > 0; if (shades) for (const a of ['spot', 'tilt']) { const A = g.attributes[a]; A.clearUpdateRanges(); A.addUpdateRange(0, shades * 4); A.needsUpdate = true; } }
  }
  // bells round the cows' necks, now and then a bleat
  sing(h, d, dt) {
    const every = h.kind === 'cow' ? WILD.BELL : h.kind === 'sheep' ? WILD.BLEAT : null; if (!every) return;
    h.bell -= dt * (h.kind === 'cow' && h.scared > 0 ? 3 : 1); if (h.bell > 0) return;
    h.n++; const r = hash(h.n, Math.round(h.x), Math.round(h.z)), b = h.all[Math.floor(r * h.all.length)]; h.bell = between(every, r);
    if (d < WILD.HEAR) this.calls.push({ kind: h.kind === 'cow' ? 'bell' : 'bleat', x: b.x, y: b.y + 1, z: b.z, n: Math.floor(b.u * 5) });
  }
}
