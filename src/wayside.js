// What stands by the way, where the map has it: signposts with the real names, pointing the real way, with how long it takes on foot (or
// how far it is, where the signs of the country say so); bus stops by their names; benches at the viewpoints with a panorama of the summits
// and villages one sees; picnic tables, troughs with running water, boards with the trails on them, and huts and shelters. Each country has
// its own. All of it goes by the map alone, so every game puts up the same, and nothing of it stands on a trail, a road or in a house.
// Placing, pointing and counting is pure (tested); Wayside draws what is near you as one mesh, and the lettering of the few things you can read.
import * as THREE from '../vendor/three.module.min.js';
import { pxToLat, pxToLon } from './geo.js';
import { lot } from './house-style.js';
import { Shape } from './lifts.js';
import { wettenAs } from './rain.js';
import { grained } from './woodgrain.js';
import { windowLight } from './scene.js';
import { CAMP, CAMP_DRAW, CAMP_THINGS, allPitches, campSort, lies, vanPaint } from './camp.js';
import { painted, pen } from './pen.js';

export const WAYSIDE = {
  R: { low: 90, medium: 140, high: 200 },   // m: drawn within
  MOVE: 24, READ: { low: 26, medium: 34, high: 45 }, FACES: 6,   // m you move before it is gathered again; how near, and how many at once, have their lettering
  CELL: 32, HIGH: 2.6,                      // m
  STEPS: [0, 0.8, 1.5, 2.2, 3, 4, 5.5], TURNS: 12,   // where its own spot is taken: so far off it, all the way round
  STOP: 14,                                 // m: a shelter this close to a bus stop is the stop's
  ARROWS: 4, APART: 0.35, SECTOR: 2,        // plates on a post; rad: two pointing this close to each other are one way, which gets so many
  // how far a sign tells of something (m), and how much farther it may be than the next kind and still come first
  FAR: { city: 26000, town: 16000, village: 9000, hamlet: 4500, peak: 7000, lake: 5000, lift: 3000, trail: 1500 }, WEIGH: { city: 5, town: 3.2, village: 1.9, hamlet: 1, peak: 1.6, lake: 1, lift: 0.8, trail: 0.55 },
  LEAST: 180, ROUND: 1.35,                  // m: nearer, one sees it; a path is so much longer than the straight line
};
// r: m kept clear round it; open: so far no tree grows; hit: m from its middle one runs into it; h: how high it is; dark: [m, how dark] its shadow on the ground
export const THINGS = {
  post: { r: 0.45, hit: 0.1, h: 2.5, name: 'a signpost' }, stop: { r: 0.35, hit: 0.1, h: 2.6, name: 'a bus stop' }, view: { r: 1.7, hit: 1.1, h: 1.1, open: 6, name: 'a bench', dark: [0.9, 0.3] },
  picnic: { r: 1.5, hit: 0.95, h: 0.85, name: 'a picnic table', dark: [1.1, 0.4] }, water: { r: 1.1, hit: 0.65, h: 0.8, name: 'a trough', dark: [0.9, 0.35] }, board: { r: 0.95, hit: 0.7, h: 2.2, name: 'a board', dark: [0.7, 0.3] },
  hut: { r: 2.1, hit: 1.5, h: 2.7, name: 'a shelter', dark: [1.9, 0.5] }, wait: { r: 1.7, hit: 1.2, h: 2.5, name: 'a bus shelter', dark: [1.4, 0.4] },
  gate: { r: 2.6, hit: 0, h: 1.25, name: 'a gate' }, bar: { r: 1.6, hit: 0, h: 1.1, name: 'a barrier' },
  ...CAMP_THINGS,
};
const KIND = { guidepost: 'post', bus_stop: 'stop', viewpoint: 'view', picnic_site: 'picnic', picnic_table: 'picnic', drinking_water: 'water', board: 'board', map: 'board', shelter: 'hut', camp_site: 'camp', caravan_site: 'camp', gate: 'gate', lift_gate: 'bar', swing_gate: 'bar' };

// ---------- countries ----------
// how their signs look: plate, letters, the tip and the tail of an arrow, the post; says: 'time' on foot, 'km' or 'mi'; bus: 'H' or a picture, its ground and its letters
const YELLOW = { plate: '#f2c200', ink: '#14120c', post: '#8b8f92', says: 'time' };
export const SIGNS = {
  swiss: { ...YELLOW, tip: '#c8201c', bus: ['#1d4fa0', '#ffffff'] }, austria: { ...YELLOW, plate: '#efbd0a', post: '#6d5138', wood: true, bus: ['#f2c200', '#1c6b34', 'H'] }, france: { ...YELLOW, plate: '#f0cb1e', tail: '#2f7a3b', post: '#7b5a3a', wood: true, bus: ['#1d5fae', '#ffffff'] },
  italy: { plate: '#f1efe6', ink: '#17150f', tip: '#c4281f', tail: '#c4281f', post: '#7b5a3a', wood: true, says: 'time', bus: ['#1b4f9c', '#ffffff'] }, germany: { plate: '#f3f2ea', ink: '#17301f', tail: '#2c7a45', post: '#6d5138', wood: true, says: 'km', bus: ['#f2c200', '#1c6b34', 'H'] },
  britain: { plate: '#8a6a45', ink: '#f6f0dc', post: '#7d5f3d', wood: true, says: 'mi', bus: ['#c8201c', '#ffffff'] }, newzealand: { plate: '#1f4a35', ink: '#f7e9a0', post: '#4a3b2a', wood: true, says: 'time', bus: ['#1f3f78', '#ffffff'] }, australia: { plate: '#5b3a22', ink: '#f7ecc4', post: '#4a3524', wood: true, says: 'km', bus: ['#1f3f78', '#ffffff'] },
  // white on green on posts with a red top (the Norwegian marking handbook), white on dark blue on iron pipes (the Swedish mountain trails' sign manual), red boards (Slovenia), carved wood (Japan)
  norway: { plate: '#1f5a3a', ink: '#f4f4ee', tail: '#b3261e', post: '#7d6a50', wood: true, says: 'km', bus: ['#1d4fa0', '#ffffff'] }, sweden: { plate: '#003b5c', ink: '#ffffff', post: '#9a9fa2', says: 'km', bus: ['#1d4fa0', '#f2c200'] },
  slovenia: { plate: '#b8281f', ink: '#ffffff', post: '#6d5138', wood: true, says: 'time', bus: ['#1d4fa0', '#ffffff'] }, japan: { plate: '#6a4a2e', ink: '#f6f0dc', post: '#5a4330', wood: true, says: 'km', bus: ['#1f3f78', '#ffffff'] },
  southafrica: { plate: '#4a5230', ink: '#f2ecd2', post: '#5a4330', wood: true, says: 'km', bus: ['#1d5fae', '#ffffff'] },
  canada: { plate: '#5a4126', ink: '#f4e8c6', post: '#6b4f33', wood: true, says: 'km', bus: ['#1d5fae', '#ffffff'] }, america: { plate: '#5f3f22', ink: '#f6e6b4', post: '#5f452c', wood: true, says: 'mi', bus: ['#1d5fae', '#ffffff'] },
};
const LANDS = [   // [who, south, north, west, east], the first that fits
  ['newzealand', -48, -34, 166, 179], ['australia', -44, -10, 112, 154], ['southafrica', -35, -22, 16, 33], ['britain', 49.9, 61, -8.5, 1.8], ['norway', 57.9, 60, 4, 11.7], ['norway', 60, 61.9, 4, 12.7], ['norway', 61.9, 64.5, 4, 12.05], ['norway', 64.5, 71.5, 9, 15.4], ['norway', 68.5, 71.5, 9, 31.5], ['sweden', 55.3, 69.1, 11.1, 24.2], ['japan', 30, 46, 129, 146.5],
  ['slovenia', 46.3, 46.53, 13.6, 16.6], ['slovenia', 45.7, 46.3, 13.68, 15.7], ['italy', 46.38, 46.64, 9.98, 10.4], ['italy', 45.66, 45.83, 6.9, 7.05], ['swiss', 46.42, 47.6, 8.5, 10.48], ['swiss', 45.9, 47.6, 6.84, 8.5], ['italy', 36, 46.42, 7.05, 14], ['france', 42, 49, -5, 7.5],
  ['austria', 46.4, 47.72, 9.53, 17], ['germany', 47.5, 55, 6, 15], ['canada', 49, 72, -141, -95], ['canada', 45.02, 62, -80, -66.9], ['america', 24, 72, -170, -60],
];
export const landOf = (lat, lon) => (LANDS.find(([, s, n, w, e]) => lat >= s && lat <= n && lon >= w && lon <= e) || ['austria'])[0];

// ---------- from the map ----------
// One decoded tile -> [{ kind, x, z, id, name }]; what lies in the rim is the next one's
export function waysideFromTile(layers, z, tx, ty, frame) {
  const L = layers.poi, out = [];
  for (const f of L ? L.features : []) {
    const kind = KIND[f.tags.subclass], p = f.geom[0] && f.geom[0][0], E = L.extent; if (!kind || f.type !== 1 || !p || p[0] < 0 || p[1] < 0 || p[0] >= E || p[1] >= E) continue;
    const l = frame.toLocal(pxToLat((ty + p[1] / E) * 256, z), pxToLon((tx + p[0] / E) * 256, z));
    out.push({ kind, x: l.x, z: l.z, name: String(f.tags['name:latin'] || f.tags.name || '').trim(), id: (Math.imul(tx, 73856093) ^ Math.imul(ty, 19349663) ^ Math.imul(Math.round(p[0]), 83492791) ^ Math.round(p[1])) >>> 0 }); if (kind === 'camp') { const o = out[out.length - 1]; o.sort = campSort(f.tags.subclass, o.name); }
  }
  return out;
}
// The same thing twice (both ends of a bench, a board and its map) is there once; a shelter by a bus stop is where one waits for the bus.
export function sortOut(list) {
  const out = [], C = 16, G = new Map(), key = (i, j) => i * 65536 + j;
  for (const a of [...list].sort((p, q) => p.id - q.id)) {
    const i = Math.floor(a.x / C), j = Math.floor(a.z / C); let twin = false;
    for (let u = i - 1; u <= i + 1 && !twin; u++) for (let v = j - 1; v <= j + 1 && !twin; v++) for (const b of G.get(key(u, v)) || []) if (b.kind === a.kind && Math.hypot(b.x - a.x, b.z - a.z) < (THINGS[a.kind] ? THINGS[a.kind].r * 2 + 1 : C)) { if (!b.name) b.name = a.name; twin = true; break; }
    if (twin) continue; const o = { ...a }, k = key(i, j); out.push(o); if (G.has(k)) G.get(k).push(o); else G.set(k, [o]);
  }
  for (const a of out) if (a.kind === 'hut') { const i = Math.floor(a.x / C), j = Math.floor(a.z / C); for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) for (const b of G.get(key(u, v)) || []) if (b.kind === 'stop' && Math.hypot(b.x - a.x, b.z - a.z) < WAYSIDE.STOP) a.kind = 'wait'; }
  return out;
}
// A gate stands across a road or a trail, and it stands open: its posts a little to each side, its leaf swung back along the edge. across: the
// road there { x, z, dx, dz, w }. -> { x, z, w: m from the middle to a post }, or null where there is no road, or one too wide for a gate. The way it opens is up to its number
export const GATE = { ROOM: 0.4, WIDEST: 7.5, LEAST: 1.7 };
export function hang(a, across, free = () => true) {
  const r = across(a.x, a.z); if (!r || r.w > GATE.WIDEST) return null; const w = Math.max(GATE.LEAST, r.w) / 2 + GATE.ROOM, first = lot(a.id, 4) < 0.5 ? 1 : -1;
  // (neither its posts nor its open leaf may stand on another trail or road that meets this one here)
  for (const s of [first, -first]) { const dx = r.dx * s, dz = r.dz * s, at = (X, Z) => free(r.x + dz * X + dx * Z, r.z - dx * X + dz * Z, 0.05); let ok = at(w, 0) && at(-w, 0); if (a.kind === 'gate') for (let q = 0.6; q < 2 * w && ok; q += 0.6) ok = at(-w, q); if (ok) { a.way = [dx, dz]; return { x: r.x, z: r.z, w }; } }
  return null;
}
// does one run into it at (X across, Z along) from its middle? its posts, its leaf and the rails beside it, or the post of a barrier and its box
export const gateHit = (kind, w, X, Z, rails = [], r = 0.2) => rails.some(([s, n]) => Math.abs(Z) < 0.05 + r && X * s > w && X * s < w + n * 1.9 + r) || (kind === 'gate' ? Math.hypot(X - w, Z) < 0.1 + r || Math.abs(X + w) < 0.08 + r && Z > -0.1 - r && Z < 2 * w - 0.1 + r : Math.hypot(X + w, Z) < 0.2 + r);
// Its own spot, or the nearest free one round it: a signpost is often mapped in the middle of the crossing. null: there is none
export function standAt(a, free) {
  const { r, near = Infinity } = THINGS[a.kind], t0 = lot(a.id, 3) * Math.PI * 2;
  for (const d of WAYSIDE.STEPS) if (d <= near) for (let i = 0; i < (d ? WAYSIDE.TURNS : 1); i++) { const t = t0 + i / WAYSIDE.TURNS * Math.PI * 2, x = a.x + Math.cos(t) * d, z = a.z + Math.sin(t) * d; if (free(x, z, r)) return { x, z }; }
  return null;
}

// ---------- what a signpost says ----------
// (a sign says Squamish, not District of Squamish)
export const plainName = (t) => t.replace(/^(the )?((resort )?municipality|district|city|town|township|village|commune|corporation) of (the )?(?=\S)/i, '');
// Minutes on foot, as the signs of the Alps count them: 4 km an hour along, 300 m up or 500 m down an hour, the longer of the two and half the other
export function walkMinutes(d, up = 0) { const a = d / 4000, b = up > 0 ? up / 300 : -up / 500; return (Math.max(a, b) + Math.min(a, b) / 2) * 60; }
export const roundMinutes = (m) => (m < 60 ? Math.max(5, Math.round(m / 5) * 5) : m < 180 ? Math.round(m / 15) * 15 : Math.round(m / 30) * 30);
export function sayFar(d, up, says) {
  if (says === 'time') { const m = roundMinutes(walkMinutes(d, up)), h = Math.floor(m / 60), r = m % 60; return h ? `${h} h${r ? ` ${r}` : ''}` : `${m} min`; }
  const v = says === 'mi' ? d / 1609.34 : d / 1000; return `${v < 9.95 ? Math.max(0.1, v).toFixed(1) : Math.round(v)} ${says}`;
}
// names: [{ name, x, z, kind, cls, ele }] -> the plates of a post at (x, z), uppermost first: [{ name, far, dx, dz }]. y: how high it stands, or null
export function plates(names, x, z, y, says, own = '') {
  const W = WAYSIDE, all = [];
  for (const n of names) {
    const k = n.kind === 'place' ? n.cls : n.kind, far = W.FAR[k], d = Math.hypot(n.x - x, n.z - z); if (!far || d > far || d < W.LEAST || !n.name || n.name === own) continue;
    all.push({ n, d, w: d / W.WEIGH[k], a: Math.atan2(n.z - z, n.x - x) });
  }
  all.sort((p, q) => p.w - q.w || (p.n.name < q.n.name ? -1 : 1)); const out = [];
  for (const c of all) {
    if (out.some((o) => o.n.name === c.n.name)) continue; const same = out.filter((o) => Math.abs(Math.atan2(Math.sin(o.a - c.a), Math.cos(o.a - c.a))) < W.APART); if (same.length >= W.SECTOR || c.n.kind === 'trail' && out.some((o) => o.n.kind === 'trail')) continue;
    out.push(c); if (out.length === W.ARROWS) break;
  }
  return out.sort((p, q) => p.d - q.d).map(({ n, d, a }) => ({ name: n.name, far: sayFar(d * W.ROUND, n.ele != null && y != null ? n.ele - y : 0, says), dx: Math.cos(a), dz: Math.sin(a), kind: n.kind }));
}
// What one sees from (x, z) at height y looking along (dx, dz): [{ name, u: -1 (left) .. 1, up: rad above level, ele }], the nearest and highest first, none beside another
export function panorama(names, x, z, y, dx, dz, half = 1.05) {
  const out = []; for (const n of names) {
    if (n.kind !== 'peak' && n.cls !== 'village' && n.cls !== 'town') continue; const d = Math.hypot(n.x - x, n.z - z); if (d < 400 || d > 16000) continue;
    const X = n.x - x, Z = n.z - z, t = Math.atan2(X * -dz + Z * dx, X * dx + Z * dz); if (Math.abs(t) > half) continue; const up = n.ele != null && y != null ? Math.atan2(n.ele - y, d) : n.kind === 'peak' ? 0.05 : -0.06; out.push({ name: n.name, u: t / half, up, ele: n.ele, peak: n.kind === 'peak', w: d / (n.kind === 'peak' ? 1.6 : 1) });
  }
  const kept = []; for (const o of out.sort((a, b) => a.w - b.w)) if (kept.length < 7 && !kept.some((k) => Math.abs(k.u - o.u) < 0.2 || k.name === o.name)) kept.push(o);
  return kept.sort((a, b) => a.u - b.u);
}
// the way the land falls away from (x, z): where one looks from a bench. null while the ground there is not in
export function lookOut(x, z, ground) {
  let best = null, low = Infinity; for (let i = 0; i < 12; i++) { const t = i / 6 * Math.PI, dx = Math.cos(t), dz = Math.sin(t); let s = 0; for (const [d, w] of [[12, 1.5], [45, 1], [140, 0.6]]) { const h = ground(x + dx * d, z + dz * d); if (h == null) { if (d > 20) continue; return null; } s += h * w; } if (s < low - 0.01) { low = s; best = [dx, dz]; } }
  return best;
}

// ---------- shapes ----------
const WOOD = '#7c6a55', WOOD2 = '#64543f', AGED = ['#7c6a55', '#71604c', '#85735d', '#6a5a47', '#786750'], STEEL = '#8a8e90', DARK = '#33363a', STONE = '#8d8880', GLASS = '#a9bcc2', WATER = '#5f8591', ROOF = '#54483d';
export const PLATE = { L: 0.62, H: 0.14, TIP: 0.09, GAP: 0.165, TOP: 2.3, ON: 0.03 };
const plateY = (i) => PLATE.TOP - i * PLATE.GAP;
// a wall of boards side by side (upright: along x, else one above the other), no two quite the same grey: half sizes hx, hy, hz about (x, y, z); `turn`: along z
function boards(S, x, y, z, hx, hy, hz, n, upright, turn = false) {
  for (let i = 0; i < n; i++) { const t = -1 + (2 * i + 1) / n, c = AGED[(i * 3 + (n & 3)) % 5], d = (i & 1) * 0.004, a = upright ? t * hx : 0, b = upright ? 0 : t * hy, w = upright ? hx / n : hx, h = upright ? hy : hy / n; if (turn) S.box(x + d, y + b, z + a, hz, h, w, c); else S.box(x + a, y + b, z + d, w, h, hz, c); }
}
// (dx, dz): the way +x of the shape goes, for S.at, whose own way is +z's
const along = (S, x, y, z, dx, dz) => S.at(x, y, z, -dz, dx);
function bench(S, x, z, back = true) {
  for (const q of [-0.36, 0.36]) S.seat('bench', x + q, 0.47, z - 0.02, 0, 1);
  for (const s of [-1, 1]) S.box(x + s * 0.55, 0.2, z, 0.04, 0.24, 0.17, STEEL); for (const q of [-1, 0, 1]) S.box(x, 0.45, z + q * 0.13, 0.75, 0.02, 0.058, WOOD);
  if (back) { for (const s of [-1, 1]) S.box(x + s * 0.55, 0.62, z - 0.23, 0.03, 0.24, 0.02, STEEL, 0.15); for (const h of [0.64, 0.8]) S.box(x, h, z - 0.235, 0.75, 0.055, 0.015, WOOD, 0.15); }
}
const DRAW = {
  post(S, o, C) {
    const w = C.wood; if (w) S.box(0, 1.05, 0, 0.055, 1.4, 0.055, C.post).box(0, 2.46, 0, 0.065, 0.012, 0.065, C.post); else S.tube([0, -0.35, 0], [0, 2.44, 0], 0.03, 0.03, 7, C.post, true);
    o.plates.forEach((p, i) => {
      along(S, o.x, o.y, o.z, p.dx, p.dz); const y = plateY(i), h = PLATE.H / 2, t = w ? 0.016 : 0.006, a = PLATE.ON + (w ? 0.03 : 0), b = a + PLATE.L, e = b + PLATE.TIP, tip = C.tip || C.plate;
      S.box((a + b) / 2, y, 0, PLATE.L / 2, h, t, C.plate); if (C.tail) S.box(a - 0.02, y, 0, 0.02, h, t, C.tail);
      for (const s of [1, -1]) { const A = [b, y - h, s * t], B = [b, y + h, s * t], T = [e, y, s * t]; for (const q of s > 0 ? [A, T, B] : [A, B, T]) S.v(q, tip); } S.quad([b, y + h, t], [e, y, t], [e, y, -t], [b, y + h, -t], tip).quad([b, y - h, -t], [e, y, -t], [e, y, t], [b, y - h, t], tip);
    });
  },
  stop(S, o, C) { S.tube([0, -0.3, 0], [0, 2.62, 0], 0.03, 0.03, 7, STEEL, true).box(0, 2.38, 0.036, 0.21, 0.21, 0.006, C.bus[0]).box(0, 2.08, 0.036, 0.3, 0.065, 0.006, '#f4f4f0').box(0, 1.42, 0.036, 0.16, 0.23, 0.008, '#e9e9e4').box(0.44, 0.62, 0, 0.012, 0.012, 0.012, STEEL); },
  view(S, o) { bench(S, 0.8, -0.35); for (const s of [-1, 1]) S.box(-0.75 + s * 0.4, 0.3, 0.55, 0.04, 0.62, 0.04, WOOD2); lectern(S); },
  picnic(S) {
    for (const s of [-1, 1]) for (const q of [-0.45, 0.45]) S.seat('picnic', q, 0.47, s * 0.74, 0, -s);
    for (let i = 0; i < 5; i++) S.box(0, 0.74, -0.31 + i * 0.155, 0.95, 0.02, 0.07, i & 1 ? WOOD : WOOD2);
    for (const s of [-1, 1]) { for (const q of [0, 1]) S.box(0, 0.45, s * (0.66 + q * 0.14), 0.95, 0.02, 0.062, q ? WOOD : WOOD2); for (const e of [-1, 1]) S.tube([e * 0.68, -0.05, s * 0.72], [e * 0.68, 0.72, s * 0.22], 0.04, 0.04, 4, WOOD2); }
    for (const e of [-1, 1]) S.box(e * 0.68, 0.41, 0, 0.03, 0.045, 0.8, WOOD2).box(e * 0.68, 0.69, 0, 0.03, 0.04, 0.36, WOOD2);
  },
  // a hollowed log under a spout in the Alps, elsewhere a tap on a post
  water(S, o) {
    if (!o.alps) { S.tube([0, -0.1, 0], [0, 0.82, 0], 0.16, 0.12, 8, STONE, true).tube([0, 0.82, 0], [0, 0.92, 0], 0.19, 0.24, 10, STEEL, true).tube([-0.1, 0.92, 0], [-0.1, 1.04, 0], 0.014, 0.014, 5, STEEL).tube([-0.1, 1.04, 0], [0, 1.03, 0], 0.014, 0.014, 5, STEEL).box(0, 0.925, 0, 0.13, 0.004, 0.13, WATER); return; }
    for (const s of [-1, 1]) S.box(0.1 + s * 0.6, 0.06, 0, 0.09, 0.14, 0.26, STONE).box(0.1 + s * 0.98, 0.42, 0, 0.05, 0.2, 0.27, WOOD2); for (const s of [-1, 1]) boards(S, 0.1, 0.4, s * 0.25, 0.98, 0.21, 0.045, 3, false); S.box(0.1, 0.24, 0, 0.96, 0.04, 0.22, WOOD2).box(0.1, 0.54, 0, 0.93, 0.006, 0.21, WATER);
    S.box(-1.02, 0.55, 0, 0.09, 0.75, 0.09, WOOD).box(-1.02, 1.31, 0, 0.11, 0.02, 0.11, WOOD2).tube([-1, 0.98, 0], [-0.6, 0.94, 0], 0.02, 0.02, 5, DARK).tube([-0.6, 0.94, 0], [-0.54, 0.55, 0], 0.014, 0.022, 5, '#c5d8dd');
  },
  board(S) { for (const s of [-1, 1]) S.box(s * 0.72, 1, 0, 0.055, 1.25, 0.055, WOOD2); S.box(0, 1.4, 0, 0.67, 0.5, 0.025, WOOD); for (const s of [-1, 1]) S.box(0, 2.2, s * 0.16, 0.92, 0.02, 0.2, ROOF, -s * 0.5); },
  hut(S) {
    for (const s of [-1, 1]) { for (const t of [-1, 1]) S.box(s * 1.45, 1, t * 1.05, 0.07, 1.25, 0.07, WOOD2); boards(S, s * 1.45, 0.55, -0.1, 0.95, 0.5, 0.02, 4, false, true); } boards(S, 0, 1.1, -1.05, 1.45, 1.15, 0.02, 12, true); S.box(0, 0.45, -0.75, 1.3, 0.025, 0.2, WOOD2).box(0, 2.2, 1.05, 1.5, 0.06, 0.05, WOOD2).box(0, 2.2, -1.05, 1.5, 0.06, 0.05, WOOD2);
    for (const s of [-1, 1]) S.box(0, 2.56, s * 0.72, 1.85, 0.03, 0.84, ROOF, -s * 0.46); for (const s of [-1, 1]) for (const [a, b, c] of [[[s * 1.45, 2.2, 1.05], [s * 1.45, 2.2, -1.05], [s * 1.45, 2.78, 0]]]) for (const q of s > 0 ? [a, b, c] : [b, a, c]) S.v(q, WOOD);
  },
  // of steel tube, or of boards where the signs are of wood; +z is the way its leaf is swung back
  gate(S, o, C) {
    const w = o.spot.w, L = 2 * w - 0.15, wood = C.wood && lot(o.id, 6) < 0.65, P = wood ? WOOD2 : STEEL, Y = (x) => (o.rise ? Math.max(-1.2, Math.min(1.2, o.rise(x))) : 0), e = Y(-w), y = (h) => h + e; for (const s of [-1, 1]) S.box(s * w, 0.5 + Y(s * w), 0, wood ? 0.09 : 0.055, 0.85, wood ? 0.09 : 0.055, P);
    if (wood) { for (let i = 0; i < 4; i++) S.box(-w, y(0.3 + i * 0.26), L / 2, 0.018, 0.05, L / 2, i & 1 ? WOOD : AGED[2]); for (const q of [0.06, 0.5, 0.96]) S.box(-w + 0.03, y(0.7), L * q, 0.02, 0.48, 0.045, WOOD2); S.tube([-w + 0.03, y(0.28), 0.08], [-w + 0.03, y(1.08), L * 0.94], 0.035, 0.035, 4, WOOD2); }
    else { for (let i = 0; i < 5; i++) S.tube([-w, y(0.28 + i * 0.21), 0.08], [-w, y(0.28 + i * 0.21), L], 0.018, 0.018, 5, STEEL); for (const q of [0.08, L / 2, L]) S.tube([-w, y(0.27), q], [-w, y(1.13), q], 0.022, 0.022, 5, STEEL); }
    for (const [s, n] of o.rails || []) for (let i = 0; i < n; i++) { const a = s * (w + i * 1.9), b = s * (w + (i + 1) * 1.9); S.box(b, 0.45 + Y(b), 0, 0.055, 0.8, 0.055, WOOD2); for (const h of [0.45, 0.95]) S.quad([a, h - 0.06 + Y(a), 0.05], [b, h - 0.06 + Y(b), 0.05], [b, h + 0.06 + Y(b), 0.05], [a, h + 0.06 + Y(a), 0.05], WOOD).quad([a, h + 0.06 + Y(a), 0.05], [b, h + 0.06 + Y(b), 0.05], [b, h + 0.06 + Y(b), 0.02], [a, h + 0.06 + Y(a), 0.02], AGED[2]); }
  },
  // a barrier with its arm up, red and white
  bar(S, o) { const w = o.spot.w, n = 7, L = Math.min(2 * w, 5), a = 1.36, at = (t) => [-w + Math.cos(a) * t, 1 + Math.sin(a) * t, 0.16]; S.box(-w, 0.5, 0, 0.14, 0.6, 0.13, '#d8d5cb').box(-w, 1.12, 0, 0.16, 0.03, 0.15, DARK); for (let i = 0; i < n; i++) S.tube(at(L * i / n), at(L * (i + 1) / n), 0.04, 0.04, 5, i & 1 ? '#eceae4' : '#b3261e', i === n - 1); S.tube(at(-0.5), at(0), 0.045, 0.045, 5, DARK, true).box(w, 0.45, 0.16, 0.05, 0.55, 0.05, STEEL); },
  wait(S, o) {
    const wood = o.alps, P = wood ? WOOD2 : DARK, F = wood ? WOOD : GLASS; for (const s of [-1, 1]) { S.box(s * 1.35, 1.1, -0.6, 0.04, 1.35, 0.04, P).box(s * 1.35, 1.1, 0.55, 0.04, 1.35, 0.04, P); if (wood) boards(S, s * 1.35, 1.2, -0.03, 0.55, 0.85, 0.014, 5, true, true); else S.box(s * 1.35, 1.2, -0.1, 0.012, 0.85, 0.42, F); }
    if (wood) boards(S, 0, 1.25, -0.6, 1.3, 0.9, 0.014, 12, true); else S.box(0, 1.25, -0.6, 1.3, 0.9, 0.012, F); S.box(0, 0.45, -0.32, 0.95, 0.025, 0.17, WOOD).box(-0.7, 0.2, -0.32, 0.03, 0.24, 0.12, P).box(0.7, 0.2, -0.32, 0.03, 0.24, 0.12, P); if (!wood) for (const s of [-1, 0, 1]) S.box(s * 0.66, 1.25, -0.585, 0.02, 0.9, 0.012, P); S.box(0, 2.46, 0, 1.55, 0.05, 0.85, wood ? ROOF : DARK, 0.06);
  },
};
// the panorama's table, tilted to who stands before it (at -z, looking along +z)
const DESK = { x: -0.75, y: 0.98, z: 0.5, w: 0.58, d: 0.24, a: 0.6 };
const desk = (u, v, up = 0) => { const D = DESK, c = Math.cos(D.a), s = Math.sin(D.a); return [D.x - u * D.w, D.y + v * D.d * s + up * c, D.z + v * D.d * c - up * s]; };   // u: to the right of who looks along +z, v: away from them
function lectern(S) { const q = (a, u, v, w, x) => S.quad(desk(...u, a), desk(...v, a), desk(...w, a), desk(...x, a), '#5b5f60'); q(0, [-1, -1], [1, -1], [1, 1], [-1, 1]); q(-0.03, [-1, 1], [1, 1], [1, -1], [-1, -1]); for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) S.quad(desk(...a, -0.03), desk(...b, -0.03), desk(...b, 0), desk(...a, 0), '#4b4f50'); }
export function draw(S, o, C) {
  const n = S.pos.length, m = S.seats ? S.seats.length : 0; S.at(o.x, o.y, o.z, o.dx, o.dz); (DRAW[o.kind] || CAMP_DRAW[o.kind])(S, o, C);
  if (o.lie) for (let i = n; i < S.pos.length; i += 3) S.pos[i + 1] += (S.pos[i] - o.x) * o.lie[0] + (S.pos[i + 2] - o.z) * o.lie[1];   // as the ground lies
  if (S.seats) for (let i = m; i < S.seats.length; i++) { const s = S.seats[i]; if (o.lie) s.y += (s.x - o.x) * o.lie[0] + (s.z - o.z) * o.lie[1]; s.id = o.id; s.k = i - m; }
  return S;
}
// a tent's cloth with a lamp in it, a caravan's windows after dark
function litMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => { sh.uniforms.uLit = windowLight; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow; varying float vGlow;').replace('#include <color_vertex>', '#include <color_vertex>\nvGlow = glow;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow; uniform float uLit;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (vGlow > 0.0) totalEmissiveRadiance += vColor.rgb * vec3(0.72, 0.5, 0.3) * vGlow * uLit; else totalEmissiveRadiance += vec3(1.0, 0.66, 0.34) * 0.6 * -vGlow * uLit;'); };
  m.customProgramCacheKey = () => 'dl-wayside-1'; return wettenAs(grained(m), 'roof');
}

// how light the land at (x, z) is on a map, the light from the north-west: 1 where it is level, and where the ground is not in
export function reliefAt(x, z, e, ground) { const a = ground(x - e, z), b = ground(x + e, z), c = ground(x, z - e), d = ground(x, z + e); if (a == null || b == null || c == null || d == null) return 1; const p = (b - a) / (2 * e), q = (d - c) / (2 * e); return Math.max(0.62, Math.min(1.08, 1 + (p + q) * 0.5 / Math.sqrt(1 + p * p + q * q))); }

// ---------- lettering ----------
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
// the biggest letters up to `big` that fit into `wide`; under `least` the name is cut short
export function fitText(g, text, wide, big, least, font) { let px = big; for (; px > least; px -= 2) { g.font = font(px); if (g.measureText(text).width <= wide) return text; } g.font = font(least); let t = text; while (t.length > 3 && g.measureText(`${t}…`).width > wide) t = t.slice(0, -1).trimEnd(); return t === text ? t : `${t}…`; }
const SANS = (b) => (px) => `${b} ${px}px "Helvetica Neue", Arial, sans-serif`;
const PAINT = {
  post(o, C) { const c = canvas(256, 256), g = pen(c); o.plates.forEach((p, i) => { const y = i * 64; g.fillStyle = C.plate; g.fillRect(0, y, 256, 64); g.fillStyle = C.ink; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(fitText(g, p.name, 232, 30, 17, SANS('bold')), 128, y + 23); g.font = SANS('bold')(23); g.fillText(p.far, 128, y + 49); }); return c; },
  stop(o, C) {
    const c = canvas(256, 256), g = pen(c), [bg, ink, H] = C.bus; g.fillStyle = bg; g.fillRect(0, 0, 160, 160); g.fillStyle = ink; g.strokeStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (H) { g.lineWidth = 12; g.beginPath(); g.arc(80, 80, 66, 0, 7); g.stroke(); g.font = SANS('bold')(92); g.fillText('H', 80, 86); }
    else { g.fillRect(34, 36, 92, 82); g.fillRect(44, 118, 18, 14); g.fillRect(98, 118, 18, 14); g.fillStyle = bg; g.fillRect(43, 50, 74, 34); g.fillRect(46, 98, 14, 9); g.fillRect(100, 98, 14, 9); }
    g.fillStyle = '#f4f4f0'; g.fillRect(0, 192, 256, 64); g.fillStyle = '#1b1d20'; g.fillText(fitText(g, o.name || 'Bus', 244, 34, 17, SANS('bold')), 128, 225);
    g.fillStyle = '#fbfbf7'; g.fillRect(160, 0, 96, 138); g.fillStyle = bg; g.fillRect(160, 0, 96, 18); g.fillStyle = '#3a3d42'; for (let i = 0; i < 11; i++) { g.fillRect(166, 26 + i * 10, 12, 3); for (let k = 0; k < 6; k++) if (lot(o.id, i * 7 + k) < 0.75) g.fillRect(184 + k * 11, 26 + i * 10, 7, 3); } return c;
  },
  view(o) {
    const c = canvas(512, 256), g = pen(c), P = o.seen, H = 256, s = g.createLinearGradient(0, 0, 0, H); s.addColorStop(0, '#cfe0ea'); s.addColorStop(1, '#eef0e6'); g.fillStyle = s; g.fillRect(0, 0, 512, H); if (!P.length) return c;
    const ups = P.map((p) => p.up), lo = Math.min(-0.05, ...ups), hi = Math.max(0.1, ...ups), X = (u) => 256 + u * 236, Y = (a) => 205 - (a - lo) / (hi - lo) * 80, pts = [[0, Y(lo) - 12], ...P.flatMap((p, i) => [[X(p.u), Y(p.up)], ...(i < P.length - 1 ? [[(X(p.u) + X(P[i + 1].u)) / 2, Math.max(Y(p.up), Y(P[i + 1].up)) + 10 + 12 * lot(o.id, i)]] : [])]), [512, Y(lo) - 6]];
    for (const [k, col] of [[-10, '#a9bcc6'], [12, '#6f8a7a'], [38, '#4f6d51']]) { g.fillStyle = col; g.beginPath(); g.moveTo(0, H); for (const [x, y] of pts) g.lineTo(x, k < 0 ? y + 0 : y + k + 8 * Math.sin(x * 0.03 + k)); g.lineTo(512, H); g.fill(); }
    g.fillStyle = '#1d2a33'; g.strokeStyle = '#1d2a33'; g.lineWidth = 1.5; for (const p of P) { const x = X(p.u), y = Y(p.up); g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 12); g.stroke(); g.save(); g.translate(x + 3, y - 14); g.rotate(-0.72); g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(`${fitText(g, p.name, 130, 19, 13, SANS('bold'))}${p.peak && p.ele ? ` ${Math.round(p.ele)}` : ''}`, 0, 0); g.restore(); }
    return c;
  },
  // the trails round about, north up, and where you are
  board(o, C, W) {
    const w = 512, h = 384, c = canvas(w, h), g = pen(c), R = 1100, k = w / 2 / R, y0 = 218; g.fillStyle = '#dfe6cf'; g.fillRect(0, 0, w, h); const X = (x) => w / 2 + (x - o.x) * k, Y = (z) => y0 + (z - o.z) * k;
    { const n = 64, m = 48, f = canvas(n, m), q = f.getContext('2d'), I = q.createImageData(n, m), e = 2 * R / n; for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const t = reliefAt(o.x + (i + 0.5) / n * 2 * R - R, o.z + ((j + 0.5) / m * h - y0) / k, e, W.ground); I.data.set([223 * t, 230 * t, 207 * t, 255], (j * n + i) * 4); } q.putImageData(I, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(f, 0, 0, w, h); }
    const M = W.map, off = (p) => Math.abs(p[0] - o.x) > R * 1.4 || Math.abs(p[1] - o.z) > R * 1.4, line = (P, on) => { g.beginPath(); P.forEach((q, i) => (i ? g.lineTo(X(q[0]), Y(q[1])) : g.moveTo(X(q[0]), Y(q[1])))); if (on) g.fill(); else g.stroke(); }; g.lineJoin = g.lineCap = 'round';
    g.fillStyle = '#9cc4d8'; for (const P of M.lakes) if (!P.every(off)) line(P, true); for (const pass of [0, 1]) for (const r of M.roads) { if (r.pts.every(off)) continue; g.lineWidth = Math.max(2, r.w * k * 1.5) + (pass ? 0 : 1.6); g.strokeStyle = pass ? '#ffffff' : '#a8a698'; line(r.pts, false); }
    g.fillStyle = '#8d7f73'; for (const p of M.houses) if (!off(p)) g.fillRect(X(p[0]) - 2, Y(p[1]) - 2, 4, 4);
    for (const pass of [0, 1]) for (const t of W.trails) { const p = t.pts[0]; if (Math.hypot(p.x - o.x, p.z - o.z) > R * 3) continue; g.lineWidth = t.kind === 'mtb' ? (pass ? 3.4 : 6.5) : 2; if (!pass && t.kind !== 'mtb') continue; g.strokeStyle = pass ? t.colour : '#ffffff'; g.beginPath(); t.pts.forEach((q, i) => (i ? g.lineTo(X(q.x), Y(q.z)) : g.moveTo(X(q.x), Y(q.z)))); g.stroke(); }
    g.fillStyle = '#c8201c'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(w / 2, y0, 9, 0, 7); g.fill(); g.stroke(); g.fillStyle = C.wood ? '#5b4128' : C.plate; g.fillRect(0, 0, w, 54); g.fillStyle = C.wood ? '#f6eccb' : C.ink; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(fitText(g, o.name || plainName(W.place) || 'Trails', w - 40, 32, 18, SANS('bold')), w / 2, 28); g.fillStyle = '#2a3a2c'; g.textAlign = 'left'; g.font = SANS('bold')(18); g.fillText('N', w - 30, 78); g.fillRect(w - 25, 88, 3, 26); return c;
  },
};
// where the lettering lies: quads [four corners in the shape's own frame, its rect in the picture (u0, v0, u1, v1, from the top left)], and the way +z of that frame goes
export function lettered(o, C) {
  const Q = [], flat = (x0, x1, y0, y1, z, r, back = false) => Q.push({ p: back ? [[x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z]] : [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], r, dx: o.dx, dz: o.dz });
  if (o.kind === 'post') { const t = (C.wood ? 0.016 : 0.006) + 0.003, a = PLATE.ON + (C.wood ? 0.03 : 0), h = PLATE.H / 2; o.plates.forEach((p, i) => { for (const b of [false, true]) { flat(a, a + PLATE.L, plateY(i) - h, plateY(i) + h, b ? -t : t, [0, i / 4, 1, (i + 1) / 4], b); Object.assign(Q[Q.length - 1], { dx: -p.dz, dz: p.dx }); } }); }
  if (o.kind === 'stop') { flat(-0.21, 0.21, 2.17, 2.59, 0.045, [0, 0, 0.625, 0.625]); flat(-0.3, 0.3, 2.015, 2.145, 0.045, [0, 0.75, 1, 1]); flat(-0.16, 0.16, 1.19, 1.65, 0.048, [0.625, 0, 1, 0.539]); }
  if (o.kind === 'board') flat(-0.62, 0.62, 0.935, 1.865, 0.029, [0, 0, 1, 1]);
  if (o.kind === 'view') Q.push({ p: [desk(-0.96, -0.94, 0.004), desk(0.96, -0.94, 0.004), desk(0.96, 0.94, 0.004), desk(-0.96, 0.94, 0.004)], r: [0, 0, 1, 1], dx: o.dx, dz: o.dz });
  return Q;
}
function faceGeometry(o, C) {
  const pos = [], uv = [], idx = []; for (const { p, r: [u0, v0, u1, v1], dx, dz } of lettered(o, C)) { const n = pos.length / 3; p.forEach((q, i) => { pos.push(q[0] * dz + q[2] * dx, q[1], -q[0] * dx + q[2] * dz); uv.push(i === 1 || i === 2 ? u1 : u0, 1 - (i < 2 ? v1 : v0)); }); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.setIndex(idx); G.computeVertexNormals(); G.computeBoundingSphere(); return G;
}

// ---------- in the world ----------
export class Wayside {
  // o: { land, alps, ground(x, z) -> m or null, free(x, z, r), toward(x, z) -> [dx, dz] or null: the way to the trail or the road it stands by, trails() -> [{ pts, kind, colour }], map() -> { lakes: [ring], roads: [{ pts, w }], houses: [[x, z]] }, place }
  constructor(root, o) { this.root = root; this.o = o; this.C = SIGNS[o.land] || SIGNS.austria; this.list = []; this.names = []; this.cells = new Map(); this.mesh = null; this.faces = new Map(); this.here = this.work = null; this.q = 'low'; this.raw = []; }
  setQuality(name) { const q = WAYSIDE.R[name] ? name : 'low'; if (q !== this.q) { this.q = q; this.here = null; } }
  // got: what the map has; left out: the trails changed, so look again where there is room
  set(got) {
    if (got) { const L = sortOut(got); this.raw = [...L.filter((a) => a.kind !== 'camp'), ...allPitches(L.filter((a) => a.kind === 'camp'), this.o.land)]; } this.list = this.raw.map((a) => ({ ...a, spot: undefined })); this.cells = new Map(); const C = WAYSIDE.CELL;
    for (const a of this.list) { const k = Math.floor(a.x / C) * 65536 + Math.floor(a.z / C); if (this.cells.has(k)) this.cells.get(k).push(a); else this.cells.set(k, [a]); } this.clear();
  }
  // more of them, later (the benches with the best views: src/lookout.js)
  add(items) { this.raw.push(...items); this.set(); }
  // where one stands: its own place or the nearest free one; null: nowhere
  stands(a) { return a.spot === undefined ? (a.spot = standAt(a, this.o.free)) : a.spot; }
  // the names the signs may tell of (src/peaks.js, the lifts, the trails)
  tell(names) { this.names = names.map((n) => ({ ...n, name: plainName(n.name) })); for (const a of this.list) a.plates = a.seen = undefined; this.clear(); }
  *near(x, z, r) { const C = WAYSIDE.CELL, m = r + 6, snow = !!this.o.snow && this.o.snow(); for (let i = Math.floor((x - m) / C); i <= Math.floor((x + m) / C); i++) for (let j = Math.floor((z - m) / C); j <= Math.floor((z + m) / C); j++) for (const a of this.cells.get(i * 65536 + j) || []) { if (a.spot === undefined) a.spot = a.kind === 'gate' || a.kind === 'bar' ? this.o.across ? hang(a, this.o.across, this.o.free) : null : standAt(a, this.o.free); if (a.spot && !(snow && THINGS[a.kind].summer) && Math.hypot(a.spot.x - x, a.spot.z - z) < r) yield a; } }
  // nothing grows there (room 0); no tree so near (more)
  on(x, z, room = 0) { if (!this.list.length) return false; for (const a of this.near(x, z, room ? 6 + room : 2.8)) if (Math.hypot(a.spot.x - x, a.spot.z - z) < (room && THINGS[a.kind].open || THINGS[a.kind].r * 0.8) + room) return true; return false; }
  darks(x, z, r) { const out = []; if (this.mesh) for (const a of this.near(x, z, r)) if (THINGS[a.kind].dark) out.push({ x: a.spot.x, z: a.spot.z, up: 0.02, dark: THINGS[a.kind].dark }); return out; }
  hit(x, y, z) { if (!this.list.length) return null; for (const a of this.near(x, z, 9)) { const T = THINGS[a.kind]; let X = x - a.spot.x, Z = z - a.spot.z; if (T.long) { const s = Math.max(-T.long, Math.min(T.long, X * a.way[0] + Z * a.way[1])); X -= a.way[0] * s; Z -= a.way[1] * s; } if (a.spot.w ? !gateHit(a.kind, a.spot.w, X * a.way[1] - Z * a.way[0], X * a.way[0] + Z * a.way[1], a.rails) : Math.hypot(X, Z) > T.hit + 0.15) continue; const g = this.o.ground(a.spot.x, a.spot.z); if (g != null && y < g + T.h - 0.1 && y > g - 1.5) return a.kind === 'water' && !this.o.alps ? 'a tap' : T.name; } return null; }
  // everything about one that is drawn: where, which way it looks, what it says. null while the ground is not in
  plan(a) {
    const { x, z } = a.spot, y = this.o.ground(x, z); if (y == null) return null; const o = { ...a, x, z, y, alps: this.o.alps };
    if (CAMP_THINGS[a.kind]) { const g = lies(x, z, THINGS[a.kind].r * 0.7, this.o.ground, THINGS[a.kind].long ? CAMP.STEEP.wheels : CAMP.STEEP.tent); if (g === null) return null; if (!g) return a.spot = false; Object.assign(o, { lie: g, litUp: lot(a.id, 9) < CAMP.LIT, summer: !(this.o.snow && this.o.snow()) }); }   // (too steep: nobody camps there)
    if (!a.way) { const w = a.kind === 'view' ? lookOut(x, z, this.o.ground) : this.o.toward(x, z); if (a.kind === 'view' && !w) return null; const t = lot(a.id, 5) * Math.PI * 2; a.way = w || [Math.cos(t), Math.sin(t)]; } [o.dx, o.dz] = a.way;
    // (fence rails go off to both sides of a gate, as far as nothing is in their way)
    if (a.kind === 'gate') { const w = a.spot.w, at = (s) => [x + o.dz * s, z - o.dx * s], up = (s) => { const g = this.o.ground(...at(s)); return g == null ? 0 : g - y; }; o.rails = [-1, 1].map((s) => { let n = 0; while (n < 2 && this.o.free(...at(s * (w + n * 1.9 + 1.1)), 0.7) && Math.abs(up(s * (w + (n + 1) * 1.9))) < 1.2) n++; return [s, n]; }); o.rise = up; a.rails = o.rails; }
    if (a.spot.w) { const p = this.o.ground(x + o.dx * 2, z + o.dz * 2), q = this.o.ground(x - o.dx * 2, z - o.dz * 2); if (p != null && q != null) o.lie = [o.dx * (p - q) / 4, o.dz * (p - q) / 4]; }   // (up the road as the road goes)
    if (a.kind === 'stop') { const s = lot(a.id, 1) < 0.5 ? 1 : -1; [o.dx, o.dz] = [-a.way[1] * s, a.way[0] * s]; }   // (seen by who comes along the road)
    if (a.kind === 'post') o.plates = a.plates ||= plates(this.names, x, z, y, this.C.says, a.name); if (a.kind === 'view') o.seen = a.seen ||= panorama(this.names, x, z, y, o.dx, o.dz); return o;
  }
  update(x, z) { if (!this.list.length || this.work || this.here && Math.hypot(x - this.here[0], z - this.here[1]) < WAYSIDE.MOVE && !(this.wait && performance.now() > this.wait)) return; this.here = [x, z]; this.wait = 0; this.work = this.make(x, z); }
  tick(x, z) { if (this.work) { if (this.work.next().done) this.work = null; } else if (this.mesh) this.letter(x, z); }
  *make(x, z) {
    const S = new Shape(true), R = WAYSIDE.R[this.q]; let all = true, t0 = performance.now(); const L = [], vans = [];
    for (const a of this.near(x, z, R)) { const o = this.plan(a); if (o === null) all = false; else if (o) { if (a.kind === 'van' && this.o.vans) { o.given = true; vans.push({ kind: 'van', x: o.x, y: o.y, z: o.z, dx: o.dx, dz: o.dz, lie: o.lie, tint: vanPaint(o) }); } draw(S, o, this.C); L.push(a); } if (performance.now() - t0 > 0.6) { yield; t0 = performance.now(); } }
    yield; const old = this.mesh; this.mesh = null; this.up = L; { const had = new Map((this.seats || []).map((s) => [`${s.id}/${s.k}`, s])); this.seats = (S.seats || []).map((s) => Object.assign(s, (({ who, at }) => ({ who, at }))(had.get(`${s.id}/${s.k}`) || {}))); }   // (whoever sits there stays)
    if (this.o.vans) this.o.vans(vans);
    if (S.pos.length) { const G = S.geometry('#ffffff'), glow = new Float32Array(S.col.length); for (const [i, j, v] of S.lit || []) for (let q = i; q < j; q++) glow[q] = v; G.setAttribute('glow', new THREE.BufferAttribute(glow, 1)); const m = this.mesh = new THREE.Mesh(G, this.mat ||= litMaterial()); m.name = 'wayside'; m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = true; this.root.add(m); }
    if (old) { this.root.remove(old); old.geometry.dispose(); } if (!all) this.wait = performance.now() + 1500;
  }
  // the lettering of the nearest few: one is painted at a time
  letter(x, z) {
    const R = WAYSIDE.READ[this.q], N = []; for (const a of this.up) { if (!PAINT[a.kind]) continue; const d = Math.hypot(a.spot.x - x, a.spot.z - z); if (d < R) N.push([d, a]); } N.sort((p, q) => p[0] - q[0]); const want = new Set(N.slice(0, WAYSIDE.FACES).map((n) => n[1]));
    for (const [a, m] of this.faces) if (!want.has(a)) { this.drop(m); this.faces.delete(a); }
    for (const a of want) if (!this.faces.has(a)) {
      const o = this.plan(a); if (!o || a.kind === 'post' && !o.plates.length || a.kind === 'view' && !o.seen.length) continue; const map = painted(PAINT[a.kind](o, this.C, { ...(a.kind === 'board' ? { trails: this.o.trails(), map: this.o.map(), ground: this.o.ground } : {}), place: this.o.place })); map.anisotropy = 4;
      const m = new THREE.Mesh(faceGeometry(o, this.C), wettenAs(new THREE.MeshLambertMaterial({ map }), 'roof', 0)); m.name = 'lettering'; m.position.set(o.x, o.y, o.z); m.updateMatrix(); m.matrixAutoUpdate = false; this.root.add(m); this.faces.set(a, m); break;
    }
  }
  drop(m) { this.root.remove(m); m.geometry.dispose(); m.material.map.dispose(); m.material.dispose(); }
  clear() { if (this.mesh) { this.root.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; } for (const m of this.faces.values()) this.drop(m); this.faces.clear(); this.here = this.work = null; this.wait = 0; this.up = []; this.seats = []; if (this.o.vans) this.o.vans([]); }
  dispose() { this.clear(); this.list = []; this.cells = new Map(); if (this.mat) this.mat.dispose(); this.mat = null; }
}
