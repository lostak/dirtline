// Olive groves and vineyards (src/grove.js): from the map, every tree in its row, every wall level along the slope, the woods kept out, green all year.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { GROVE, readGroves, depthIn, olives, inWall, wallTop, levels, buildWall, vineRows, buildVine, Groves } from '../src/grove.js';
import { grovesAt, OLIVE } from '../src/grove-at.js';
import { makeFrame, unpackPark } from '../src/geo.js';
import { plantChunk, CHUNK, HUE } from '../src/forest.js';
import { EVERGREEN, wearFoliage } from '../src/foliage.js';
import { REGIONS as WOODS } from '../src/woods.js';
import { JUNIPER } from '../src/foliage.js';
import { COAT } from '../src/facade-paint.js';

const data = new URL('../data/', import.meta.url), read = (f) => JSON.parse(readFileSync(new URL(f, data), 'utf8')), ids = readdirSync(new URL('groves/', data)).map((f) => f.replace('.json', ''));
const park = read('trails/finale.json'), F = makeFrame(park.lat, park.lon), G = readGroves(read('groves/finale.json'), F);
const field = (id, w, d, o = {}) => ({ id, vines: false, rings: [[[0, 0], [w, 0], [w, d], [0, d]]], box: [0, 0, w, d], u: [1, 0], ...o });
const all = (g, box = [-1e4, 1e4, -1e4, 1e4]) => { const L = []; olives(g, ...box, (x, z, s) => L.push([x, z, s])); return L; };
const mesh = () => { const L = []; return { L, put: (M, S, P, f, o) => L.push({ P, f, o }) }; };
const outward = (P, c) => { for (let i = 0; i < P.length; i += 3) { const [a, b, d] = P.slice(i, i + 3), e = b.map((v, k) => v - a[k]), f = d.map((v, k) => v - a[k]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; if (Math.hypot(...n) < 1e-9) continue; if (!(n[0] * (a[0] - c[0]) + n[1] * (a[1] - c[1]) + n[2] * (a[2] - c[2]) > 0)) return false; } return true; };

test('the file: asked for where there is one, small, and every grove by a trail', () => {
  for (const f of readdirSync(new URL('trails/', data))) { const id = f.replace('.json', ''); assert.equal(grovesAt(id), ids.includes(id), id); } assert.ok(readFileSync(new URL('groves/finale.json', data)).length < 40000);
  const trails = unpackPark(park).elements.flatMap((e) => (e.geometry || []).map((p) => F.toLocal(p.lat, p.lon))); assert.ok(G.length > 150 && G.filter((g) => g.vines).length > 10); assert.equal(new Set(G.map((g) => g.id)).size, G.length);
  for (const g of G) { assert.ok(g.rings.every((r) => r.length > 2)); assert.ok(Math.abs(Math.hypot(...g.u) - 1) < 1e-9); assert.ok(trails.some((p) => p.x > g.box[0] - 175 && p.x < g.box[2] + 175 && p.z > g.box[1] - 175 && p.z < g.box[3] + 175)); }
});

test('the trees: in rows, apart from each other, inside the grove, and the same ones however the land is cut up', () => {
  const g = field(3, 120, 90, { u: [0.8, 0.6] }), L = all(g), want = (120 - 2 * GROVE.IN) * (90 - 2 * GROVE.IN) / GROVE.ROW ** 2 * (1 - GROVE.GAPS); assert.ok(Math.abs(L.length / want - 1) < 0.06, `${L.length} for ${want}`);
  const least = GROVE.ROW - 2 * Math.SQRT2 * GROVE.STAGGER; for (let i = 0; i < L.length; i++) { assert.ok(depthIn(g, L[i][0], L[i][1]) >= GROVE.IN); assert.ok(L[i][2] >= GROVE.SIZE[0] && L[i][2] <= GROVE.SIZE[1]); for (let j = 0; j < i; j++) assert.ok(Math.hypot(L[i][0] - L[j][0], L[i][1] - L[j][1]) >= least); }
  // (out of its row by no more than STAGGER)
  for (const [x, z] of L) { const b = (-x * 0.6 + z * 0.8) / GROVE.ROW; assert.ok(Math.abs(b - Math.round(b)) * GROVE.ROW <= GROVE.STAGGER + 1e-9); }
  const cut = []; for (let x = -32; x < 160; x += 32) for (let z = -32; z < 128; z += 32) cut.push(...all(g, [x, x + 32, z, z + 32])); const key = (a) => a.map((t) => t.map((v) => v.toFixed(6)).join()).sort(); assert.deepEqual(key(cut), key(L)); assert.equal(all({ ...g, vines: true }).length, 0);
});

test('the forest plants them: no other tree or log among them, none in a wall or on a trail; outside it is as it was', () => {
  const g = field(4, 300, 300, { box: [-10, -10, 290, 290], rings: [[[-10, -10], [290, -10], [290, 290], [-10, 290]]] }), ground = (x) => x * 0.3, w = { canopyAt: () => 0.9, has: () => true, ground, clear: (x, z) => Math.abs(z - 100) > 4 }, on = { ...w, grove: (x, z) => depthIn(g, x, z) > 0, olives: (...a) => olives(g, ...a), inWall };
  let n = 0; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const a = plantChunk(on, i, j, 3.5); for (let k = 0; k < a.trees.length; k += 5) { const [x, y, z, s, kind] = a.trees.subarray(k, k + 5); assert.equal(kind, 5); n++; assert.ok(Math.abs(z - 100) > 4 && s < 0.6 && Math.abs(y - x * 0.3) < 1e-4 && a.lone[k / 5] === 1); const f = y / GROVE.STEP; assert.ok(Math.abs(f - Math.round(f)) * GROVE.STEP / 0.3 > 0.74, 'clear of the walls'); } assert.equal(a.debris.length, 0); } assert.ok(n > 900, `${n}`);
  assert.deepEqual(plantChunk(on, -3, -3, 3.5), plantChunk(w, -3, -3, 3.5)); assert.ok(plantChunk({ ...on, has: () => false }, 1, 1, 3.5).incomplete);
});

test('a wall runs level, on the slope\'s own contour, and its pieces meet from square to square', () => {
  const ground = (x, z) => 40 + 0.22 * x + 0.1 * z + 1.5 * Math.sin(x / 19) * Math.cos(z / 23), C = GROVE.CELL, S = []; for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) levels(i * C, j * C, [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => ground((i + a) * C, (j + b) * C)), S);
  const ends = new Map(), key = (x, z) => `${x.toFixed(4)} ${z.toFixed(4)}`; assert.ok(S.length > 200); for (const [ax, az, bx, bz, L] of S) { assert.ok(Math.abs(L / GROVE.STEP - Math.round(L / GROVE.STEP)) < 1e-9); for (const [x, z] of [[ax, az], [bx, bz]]) { assert.ok(Math.abs(ground(x, z) - L) < 0.06, `${ground(x, z) - L}`); ends.set(key(x, z), (ends.get(key(x, z)) || 0) + 1); } }
  for (const [k, n] of ends) { const [x, z] = k.split(' ').map(Number), rim = x < 0.01 || z < 0.01 || x > 20 * C - 0.01 || z > 20 * C - 0.01; const s = Math.hypot((ground(x + 2, z) - ground(x - 2, z)) / 4, (ground(x, z + 2) - ground(x, z - 2)) / 4); if (!rim && s > GROVE.STEEP + 0.05 && s < GROVE.STEEPER - 0.05) assert.equal(n, 2, k); }
  assert.equal(levels(0, 0, [10, 10.1, 10.1, 10.2]).length, 0, 'no terraces on the flat'); const steep = new Set(levels(0, 0, [0.1, 5.1, 0.1, 5.1].map((v) => v * 2)).map((s) => Math.round(s[4] / GROVE.STEP))); assert.ok(steep.size && [...steep].every((k) => k % 2 === 0), 'every other one where it is steep');
});

test('its shape: as high at a joint from both sides, each face looks out, closed at its ends, foot in the ground', () => {
  for (let n = 0; n < 60; n++) { const a = n * 0.7, s = [n, 2 * n, n + 3 * Math.cos(a), 2 * n + 3 * Math.sin(a), 12], m = mesh(); buildWall(null, s, { colour: '#999999', coat: COAT.STONE }, 3, m.put); assert.equal(m.L.length, 5); const c = [(s[0] + s[2]) / 2, 11.5, (s[1] + s[3]) / 2]; for (const q of m.L) { assert.ok(outward(q.P, c), `${n}`); assert.equal(q.o.coat, COAT.STONE); }
    const Y = m.L.flatMap((q) => q.P.map((p) => p[1])); assert.equal(Math.min(...Y), 12 - GROVE.DEEP); assert.equal(Math.max(...Y), 12 + Math.max(wallTop(s[0], s[1]), wallTop(s[2], s[3]))); const o = mesh(); buildWall(null, s, {}, 0, o.put); assert.equal(o.L.length, 3); }
  let lo = 9, hi = 0; for (let x = -90; x < 90; x += 1.3) for (let z = -90; z < 90; z += 2.1) { const h = wallTop(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); assert.ok(Math.abs(wallTop(x + 0.01, z) - h) < 0.01); } assert.ok(lo >= GROVE.WALL[0] && hi <= GROVE.WALL[0] + GROVE.WALL[1] && hi - lo > 0.3);
});

test('vines: rows as far apart as written, inside the field, leaves off the ground, turned in fall and gone in winter', () => {
  const g = field(9, 60, 40, { vines: true, u: [0.6, 0.8] }), L = []; vineRows(g, 30, 20, 25, (...a) => L.push(a)); assert.ok(L.length > 200); for (const [ax, az, bx, bz] of L) { assert.ok(depthIn(g, ax, az) > GROVE.VINE.IN && depthIn(g, bx, bz) > GROVE.VINE.IN); assert.ok(Math.abs(Math.hypot(bx - ax, bz - az) - GROVE.VINE.LONG) < 1e-9); const q = (-ax * 0.8 + az * 0.6) / GROVE.VINE.ROW; assert.ok(Math.abs(q - Math.round(q)) < 1e-9); }
  const ground = (x) => 5 + x * 0.1, colours = new Set(), turned = new Set(); for (const s of L.slice(0, 60)) for (const near of [true, false]) { const m = mesh(), t = mesh(), w = mesh(); assert.ok(buildVine(null, s, ground, near, '', m.put)); buildVine(null, s, ground, near, 'fall', t.put); buildVine(null, s, ground, near, 'winter', w.put);
    const leaves = (q) => q.L.filter((p) => p.o.coat === COAT.LEAVES); assert.equal(leaves(m).length, 5 * (near ? GROVE.VINE.LUMPS : 1)); assert.equal(leaves(w).length, 0); assert.equal(w.L.length, 4); leaves(m).forEach((p) => colours.add(p.o.colour)); leaves(t).forEach((p) => turned.add(p.o.colour));
    for (const p of leaves(m)) for (const [x, y] of p.P) assert.ok(y - ground(x) > GROVE.VINE.FROM - 0.18 && y - ground(x) < GROVE.VINE.TOP + 0.4, `${y - ground(x)}`); }
  assert.deepEqual([...colours].sort(), [...GROVE.VINE.GREEN].sort()); assert.deepEqual([...turned].sort(), [...GROVE.VINE.FALL].sort()); assert.equal(buildVine(null, L[0], () => null), false);
});

test('an olive tree keeps its leaves: told by its tint, which no other broadleaf has', () => {
  assert.ok(OLIVE.TINT[2] / OLIVE.TINT[0] > EVERGREEN + 0.1); assert.ok(JUNIPER.TINT[2] / JUNIPER.TINT[0] < 0.76); const k = HUE.WARM * 0.7, most = 0.9 * (1 + k) / (1 - k); for (const t of [[1, 1, 1], ...WOODS.map((w) => w.tint).filter(Boolean)]) assert.ok(most * t[2] / t[0] < EVERGREEN, `${most * t[2] / t[0]}`);
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <normal_fragment_begin>' }; wearFoliage(sh); assert.ok(sh.vertexShader.includes(`instanceColor.b > instanceColor.r * ${EVERGREEN.toFixed(2)}`) && sh.vertexShader.includes(`instanceColor.b <= instanceColor.r * ${EVERGREEN.toFixed(2)}`));
});

test('round the rider: walls end short of the trail, stop a bike, are built bit by bit, and none beyond reach', () => {
  const added = []; const root = { add: (m) => added.push(m), remove: (m) => added.splice(added.indexOf(m), 1) }, ground = (x) => 20 + x * 0.25, w = new Groves(root, { ground, free: (x, z, r) => Math.abs(z - 60) > 1 + r, season: () => '', mat: null }); w.set([field(2, 200, 160)]); assert.ok(w.on(50, 50) && !w.on(-5, 50) && w.at(50, 50).id === 2);
  w.update(80, 60); let steps = 0; while (w.work) { w.tick(); assert.ok(++steps < 5000); } assert.equal(added.length, 1); const P = added[0].geometry.attributes.position; let far = 0; for (let i = 0; i < P.count; i++) { far = Math.max(far, Math.hypot(P.getX(i) - 80, P.getZ(i) - 60)); assert.ok(Math.abs(P.getZ(i) - 60) > 1 + GROVE.ROOM - 0.01); } assert.ok(far > GROVE.R.low - 8 && far < GROVE.R.low + 6, `${far}`);
  const x = (9 * GROVE.STEP - 20 + GROVE.STEP * 2) / 0.25; assert.equal(w.hit(x, ground(x) + 0.1, 90), 'a dry stone wall'); assert.equal(w.hit(x + 3, ground(x + 3) + 0.1, 90), null); assert.equal(w.hit(x, ground(x) + 1.2, 90), null, 'over it'); assert.equal(w.hit(x, ground(x), 60), null, 'the trail goes through');
  w.dispose(); assert.equal(added.length, 0);
});
