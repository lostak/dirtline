// Yucca, prickly pear and claret cup (src/desert.js): only in the American Southwest and only on dry ground, the same for everyone, never
// near a trail; the plants stand on the ground at their true size; no more of them than the phone was promised; red blocks under red walls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from '../vendor/three.module.min.js';
import { readFileSync } from 'node:fs';
import { southwest } from '../src/geo.js';
import { DESERT, driftOf, planted, yuccaGeometry, pearGeometry, claretGeometry, Desert } from '../src/desert.js';
import { cragColor, CRAGS } from '../src/crags.js';
import { redStone } from '../src/soil.js';

const run = (it) => { let s; while (!(s = it.next()).done); return s.value; };
const land = (o = {}) => ({ dryAt: () => 1, canopyAt: () => 0, has: () => true, ground: (x, z) => 1400 + x * 0.1, at: () => 1, trailEdge: () => 99, normalY: () => 0.99, blocked: () => false, ...o });
const all = (w, n = 12) => { const o = [[], [], []]; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) run(planted(w, i, j)).out.forEach((a, k) => { for (let q = 0; q < a.length; q += 6) o[k].push([...a.subarray(q, q + 6)]); }); return o; };

test('they grow in the Southwest, thin out up high, and nowhere else', () => {
  for (const [name, lat, lon, y] of [['Moab', 38.57, -109.55, 1300], ['Sedona', 34.86, -111.76, 1300], ['Fruita', 39.32, -108.7, 1500]]) assert.equal(southwest(lat, lon, y), 1, name);
  for (const [name, lat, lon] of [['Whistler', 50.1, -122.95], ['Bend', 44, -121.5], ['Finale', 44.17, 8.34], ['Queenstown', -45, 168.6], ['Bentonville', 36.37, -94.2]]) assert.equal(southwest(lat, lon, 500), 0, name);
  const up = [2000, 2200, 2400, 2600].map((y) => southwest(38.5, -109.3, y)); assert.ok(up[0] === 1 && up[1] > up[2] && up[2] > 0 && up[3] === 0, `${up}`);
});

test('planted by the ground alone: the same for everyone, on the ground, clear of trails, trees, water and steep ground', () => {
  const a = all(land()), b = all(land()); assert.deepEqual(a, b);
  const ha = (12 * DESERT.C) ** 2 / 1e4; a.forEach((l, k) => { const n = l.length / ha; assert.ok(n > 5 && n < 260, `${DESERT.KINDS[k][0]} ${n.toFixed(0)} a hectare`); for (const [x, y, z, s, yaw, d] of l) { assert.ok(Math.abs(y - 1400 - x * 0.1) < 1e-3 && z >= 0); assert.ok(s >= DESERT.KINDS[k][2] - 1e-6 && s <= DESERT.KINDS[k][3] + 1e-6 && yaw >= 0 && yaw < 6.284 && d >= 0 && d < 1); } });
  assert.ok(a[2].length < a[0].length && a[2].length < a[1].length, 'claret cup is the rare one');
  for (const [why, o] of [['wet country', { dryAt: () => 0 }], ['forest', { canopyAt: () => 1 }], ['another part of the world', { at: () => 0 }], ['a wall', { normalY: () => 0.3 }], ['water or a house', { blocked: () => true }]]) assert.equal(all(land(o), 6).flat().length, 0, why);
  const near = all(land({ trailEdge: (x) => Math.abs(x - 90) - 1 })); near.forEach((l, k) => { for (const [x, , , s] of l) assert.ok(Math.abs(x - 90) - 1 >= DESERT.GAP + DESERT.KINDS[k][4] * s, 'none reaches the trail'); }); assert.ok(near.flat().length > 20);
  const un = run(planted(land({ has: () => false }), 1, 1)); assert.ok(un.incomplete && !un.out.flat().some((l) => l.length), 'ground not in yet: asked again later');
  const d = []; for (let i = 0; i < 4000; i++) d.push(driftOf(i % 3, i * 3.7, i * 1.9)); assert.ok(Math.min(...d) < 0.05 && Math.max(...d) > 1.2 && Math.max(...d) <= 1.6, 'drifts: bare ground and thick patches');
});

test('the plants: true size, standing on the ground, every normal whole, and light enough for a phone', () => {
  for (const [name, g, tris, high, wide] of [['yucca', yuccaGeometry(), 260, [0.9, 1.4], [0.35, 0.62]], ['pear', pearGeometry(), 520, [0.25, 0.55], [0.3, 0.75]], ['claret', claretGeometry(), 760, [0.12, 0.28], [0.15, 0.4]]]) {
    g.computeBoundingBox(); const b = g.boundingBox, n = g.attributes.normal, p = g.attributes.position, c = g.attributes.color; assert.ok(p.count / 3 <= tris, `${name} ${p.count / 3} triangles`);
    assert.ok(b.max.y >= high[0] && b.max.y <= high[1] && b.min.y > -0.14 && b.min.y < 0.02, `${name} ${b.min.y.toFixed(2)} to ${b.max.y.toFixed(2)} m`); const r = Math.max(b.max.x, -b.min.x, b.max.z, -b.min.z); assert.ok(r >= wide[0] && r <= wide[1], `${name} reaches ${r.toFixed(2)}`);
    for (let i = 0; i < n.count; i++) assert.ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 1e-3, `${name} normal ${i}`); for (const a of [p, c, g.attributes.part]) assert.ok(a.array.every(Number.isFinite), name); assert.ok(c.array.every((v) => v > 0 && v < 1.6), `${name} colours`);
  }
});

const world = (o = {}) => ({ index: {}, dryAt: () => 1, redLand: () => 1, frame: { lat0: 38.57, lon0: -109.5, kz: 111000, kx: 87000 }, ground: () => 1400, ...o });
test('drawn round the rider: within the ring and the numbers, gone in other places, and gone at once with a new place', () => {
  const S = new THREE.Scene(), D = new Desert(S); D.w = land({ ground: () => 1400 }); const w = world(); D.of = w; for (const q of ['low', 'medium', 'high']) {
    D.setQuality(q); D.w = land({ ground: () => 1400 }); D.of = w; for (let i = 0; i < 400; i++) D.update(w, 0, 0, 5); const n = D.meshes.map((m) => m.count); n.forEach((c, k) => assert.ok(c > 0 && c <= DESERT.MAX[q][k], `${q} ${DESERT.KINDS[k][0]} ${c}`));
    const m = new THREE.Matrix4(); D.meshes.forEach((im) => { for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m); assert.ok(Math.hypot(m.elements[12], m.elements[14]) <= DESERT.R[q] + 5.1 && Math.abs(m.elements[13] - 1399.99) < 1e-3); } });
    const t = D.turn, held = D.meshes[0].instanceMatrix.version; for (let i = 0; i < 20; i++) D.update(w, 0.5, 0, 5); assert.ok(D.turn === t && D.meshes[0].instanceMatrix.version === held, 'standing still costs nothing');
  }
  assert.ok(D.lying.length > 5 && D.lying.every((s) => s.r > 0 && s.h > 0 && Math.hypot(s.x, s.z) <= 36), 'and they throw shadows'); D.update(world({ frame: { lat0: 50.1, lon0: -122.9, kz: 111000, kx: 71000 } }), 0, 0, 5); assert.ok(!D.lying.length && D.meshes.every((m) => !m.visible), 'none at Whistler');
  const E = new Desert(S); E.setQuality('high'); E.update(world({ frame: { lat0: 50.1, lon0: -122.9, kz: 111000, kx: 71000 } }), 0, 0, 5); assert.equal(E.meshes, null, 'not even made there');
});

test('blocks under a red wall are red, however grey the photo has them; others keep the photo\'s colour', () => {
  const grey = [150, 150, 158], red = Object.assign([...grey], { red: 1 }), r = (c) => c[0] / c[2]; assert.ok(r(cragColor(grey, 0.5)) < 1.3); assert.ok(r(cragColor(red, 0.5)) > 2, `${cragColor(red, 0.5)}`);
  const dark = cragColor(Object.assign([40, 40, 46], { red: 1 }), 0); assert.ok(0.3 * dark[0] + 0.59 * dark[1] + 0.11 * dark[2] > CRAGS.RED[0] * 0.8, 'not black either'); const pale = cragColor(Object.assign([245, 235, 228], { red: 1 }), 1); assert.ok(pale[0] < 0.75 && pale[0] > pale[1] * 1.4, `a pale one does not shine pink: ${pale}`); assert.ok(cragColor(red, 1)[0] > cragColor(red, 0)[0] * 1.2, 'some lighter than others');
});

test('where the rock of the place has a colour of its own, what broke off it has that one', () => {
  const g = [170, 150, 130], a = redStone(g, 0.75), b = redStone(g, 0.75, [1.6, 0.8, 0.5]), r = (c) => c[0] / c[2]; assert.ok(r(b) > 1.3 && r(b) < r(a) && b.hue[2] === 0.5); assert.ok(r(cragColor(b, 0.5)) < r(cragColor(a, 0.5)) && r(cragColor(b, 0.5)) > 1.5);
});

test('wired into the game: planted, reset with the place, shaded, and loaded beforehand', async () => {
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8'), html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(/desert\.update\(world, S\.camera\.position\.x/.test(main) && (main.match(/desert\.reset\(\)/g) || []).length >= 2 && /again\('plants'\)[^\n]*for \(const o of \[[^\]]*\bdesert\b[^\]]*\]\) o\.setQuality\(P\.plants\);[^\n]*for \(const o of \[[^\]]*\bdesert\b[^\]]*\]\) o\.reset\(\)/.test(main) && /groundShade\.update\([^;]*, desert, /.test(main)); assert.ok(html.includes('src/desert.js'));
});

test('a yucca throws the shadow of a star of blades, a cactus a round one', async () => {
  const { GSHADE } = await import('../src/groundshade.js'), { Desert } = await import('../src/desert.js'), a = [3, 10, 4, 1.1, 0, 0], flat = () => 10;
  const of = (k) => Desert.prototype.shade.call({}, {}, k, 0, { subarray: (i, j) => a.slice(i, j) }, flat), [yucca, pear] = [of(0), of(1)];
  assert.ok(yucca.blades && !pear.blades); assert.ok(Math.abs(yucca.r - DESERT.KINDS[0][4] * 1.1) < 1e-9, 'out to the tips of its blades');
  assert.ok(GSHADE.BLADES > GSHADE.STANDS && GSHADE.BLADES < 0.01, 'a mark of its own, which never sinks out of the camera\'s way');
  const src = readFileSync(new URL('../src/groundshade.js', import.meta.url), 'utf8'); assert.ok(src.includes("s.blades ? GSHADE.BLADES : 0") && src.includes('GSHADE.BLADES - 0.002') && GSHADE.BLADES - 0.002 > GSHADE.STANDS, 'the shader tells it from what stands in a garden');
});
