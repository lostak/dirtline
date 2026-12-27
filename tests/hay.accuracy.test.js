// The hay meadows beside the trails: read from the map as they are, how far each is, where the bales, the poles and the rows lie, and what they are made of.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { HAY, lookOf, readHay, stageAt, depthOf, mownAlong, planBales, putBale, putBlock, putPole, putRows, hayGeo, hayPixels, Hay } from '../src/hay.js';
import { hayAt } from '../src/hay-at.js';
import { makeFrame } from '../src/geo.js';

const data = new URL('../data/', import.meta.url), ids = readdirSync(new URL('hay/', data)).map((f) => f.replace('.json', '')), read = (f) => JSON.parse(readFileSync(new URL(f, data), 'utf8'));
const fieldsOf = (id) => { const p = read(`trails/${id}.json`); return readHay(read(`hay/${id}.json`), makeFrame(p.lat, p.lon)); };
const field = (id, stage, w = 90, d = 60, x = 0, z = 0) => ({ id, stage, big: false, way: [1, 0], rings: [[[x, z], [x + w, z], [x + w, z + d], [x, z + d]]], box: [x, z, x + w, z + d] });
const flat = { ground: () => 10, free: () => true, look: lookOf('alps', 7) }, some = (f, o, n = 40) => { for (let id = 1; id < n; id++) { const r = f(id); if (r) return r; } return null; };

test('the parks the game asks meadows for are the ones that have a file, and every file is a park\'s and small', () => {
  assert.ok(ids.length >= 10); for (const id of ids) { assert.ok(hayAt(id) && existsSync(new URL(`trails/${id}.json`, data)), id); assert.ok(readFileSync(new URL(`hay/${id}.json`, data)).length < 60000, id); }
  for (const f of readdirSync(new URL('trails/', data))) { const id = f.replace('.json', ''); assert.equal(hayAt(id), ids.includes(id), id); } assert.equal(hayAt('nowhere'), false);
});

test('every meadow makes sense: an outline round some ground, within reach of the park, mown along itself, known by a number of its own', () => {
  const stages = {}; let n = 0; for (const id of ids) {
    const F = fieldsOf(id); assert.ok(F.length, id); assert.equal(new Set(F.map((f) => f.id)).size, F.length, `${id}: one number each`);
    for (const f of F) { n++; stages[f.stage] = (stages[f.stage] || 0) + 1; assert.ok(f.rings.every((r) => r.length >= 3 && r.every((p) => p.every(Number.isFinite)))); assert.ok(Math.max(...f.box.map(Math.abs)) < 9000, `${id} ${f.box}`); assert.ok(Math.abs(Math.hypot(...f.way) - 1) < 1e-9); }
  }
  if (n > 60) for (const [k, s] of HAY.STAGE) assert.ok(Math.abs(stages[k] / n - s) < 0.16, `${k}: ${stages[k]} of ${n}`);
});

test('how far inside, and how far the mowing is: a big one is several people\'s', () => {
  const f = field(5, 'rows'); assert.equal(depthOf(f, 45, 30), 30); assert.equal(depthOf(f, 2, 30), 2); assert.equal(depthOf(f, -3, 30), -3); assert.equal(depthOf(f, 94, 63), -5);
  f.rings.push([[40, 25], [50, 25], [50, 35], [40, 35]]); assert.equal(depthOf(f, 45, 30), -5, 'an island in it is not it'); assert.equal(depthOf(f, 38, 30), 2);
  assert.equal(stageAt(f, 10, 10), 'rows'); const big = { ...field(7, 'rows', 900, 600), big: true }, seen = new Set(); for (let x = 5; x < 900; x += 20) for (let z = 5; z < 600; z += 20) seen.add(stageAt(big, x, z)); assert.equal(seen.size, 3); assert.equal(stageAt(big, 100, 30), stageAt(big, 110, 35), 'and one of them goes on for a while');
});

test('mown across the slope, along itself on the flat; it waits for the ground', () => {
  const f = field(1, 'bales'); assert.deepEqual(mownAlong(f, () => 3), [1, 0]); const [x, z] = mownAlong(f, (a, b) => a * 0.3); assert.ok(Math.abs(x) < 1e-9 && Math.abs(Math.abs(z) - 1) < 1e-9); assert.equal(mownAlong(f, () => null), null);
  assert.equal(planBales(f, { ...flat, ground: () => null }), null);
});

test('bales lie in the meadow, off its edge, apart from each other, not on a trail, not where they would roll off; the same for everybody', () => {
  for (let id = 1; id < 40; id++) for (const [region, lon] of [['alps', 7], ['alps', 12], ['highlands', -5], ['riviera', 8], ['somewhere', 0]]) {
    const o = { ...flat, look: lookOf(region, lon), free: (x, z, r) => Math.abs(x - 45) > 2 + r }, f = field(id, 'bales', 120, 90), L = planBales(f, o), kinds = o.look.map((l) => l[0]); assert.ok(L.length >= 4 && L.length < 160, `${L.length}`);
    for (const b of L) { assert.ok(kinds.includes(b.kind)); assert.ok(depthOf(f, b.x, b.z) >= HAY.EDGE); assert.ok(Math.abs(b.x - 45) > 2.8); assert.equal(b.kind, L[0].kind, 'one way of doing it to a meadow'); }
    const near = Math.min(...L.flatMap((a, i) => L.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.z - b.z)))); assert.ok(near > 1.2, `${near}`); assert.deepEqual(planBales({ ...f, lies: null }, o), L);
  }
  assert.deepEqual(planBales(field(3, 'rows'), flat), []); assert.deepEqual(planBales(field(3, 'stands'), flat), []);
  assert.equal(planBales(field(3, 'bales'), { ...flat, ground: (x) => x * 0.7 }).length, 0, 'too steep for any'); const half = planBales(field(3, 'bales', 200, 90), { ...flat, look: lookOf('riviera'), ground: (x) => (x < 100 ? 0 : (x - 100) * 0.4) }); assert.ok(half.length && half.every((b) => b.x < 102));
});

// (inside(m): what a piece at m must face away from; null where the hay is too shaggy to say)
const wound = (g, inside) => { for (let i = 0; i < g.idx.length; i += 3) {
  const [a, b, c] = [0, 1, 2].map((k) => g.pos.slice(g.idx[i + k] * 3, g.idx[i + k] * 3 + 3)), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n); if (l < 1e-7) continue;
  const m = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3), I = inside && inside(m), out = !inside ? [0, 1, 0] : I ? m.map((v, k) => v - I[k]) : [0, 0, 0]; assert.ok(n[0] * out[0] + n[1] * out[1] + n[2] * out[2] > -1e-6 * l, `piece ${i / 3} faces in`);
  const N = g.nor.slice(g.idx[i] * 3, g.idx[i] * 3 + 3); assert.ok((n[0] * N[0] + n[1] * N[1] + n[2] * N[2]) / l > 0.1, `piece ${i / 3} is lit from the wrong side`);
} };
test('the shapes: whole, facing out, standing on the ground, of the size such a thing has', () => {
  const ground = (x, z) => 50 + x * 0.1 - z * 0.05; for (const [kind, put, high] of [['bale', putBale, 1.3], ['wrap', putBale, 1.3], ['block', putBlock, 0.9], ['pole', putPole, 2]]) for (const near of [true, false]) for (const yaw of [0, 0.7, 2.4, -1.9]) {
    const g = hayGeo(), b = { kind, x: 20, z: -8, yaw, hue: '#cdb67c', big: 1 }; assert.equal(put(g, b, ground, near), true); const n = g.pos.length / 3; assert.equal(g.nor.length, n * 3); assert.equal(g.col.length, n * 3); assert.equal(g.uv.length, n * 2); assert.ok([...g.pos, ...g.nor, ...g.col, ...g.uv].every(Number.isFinite)); assert.ok(g.idx.every((i) => i < n)); assert.ok(n < (near ? 130 : 70), `${n}`);
    for (let i = 0; i < g.nor.length; i += 3) assert.ok(Math.abs(Math.hypot(...g.nor.slice(i, i + 3)) - 1) < 0.02);
    const Y = g.pos.filter((_, i) => i % 3 === 1), y = ground(20, -8), top = Math.max(...Y) - y, foot = Math.min(...Y) - y; assert.ok(Math.abs(top - high) < 0.25, `${kind} ${top}`); assert.ok(foot < 0.02 && foot > -0.35, `${kind} foot ${foot}`);
    wound(g, kind === 'pole' ? () => null : () => [20, y + (kind === 'block' ? 0.41 : 0.61), -8]); assert.equal(put(hayGeo(), b, () => null, near), false);
  }
});

test('rows of cut hay: a low bank over the ground, the rows one mower apart, only in the meadow and off the trail', () => {
  const ground = (x, z) => 5 + x * 0.06 + Math.sin(z / 20), o = { ...flat, ground, free: (x) => Math.abs(x - 40) > 2 }, f = field(9, 'rows', 120, 80), g = hayGeo(); assert.equal(putRows(g, f, 60, 40, 100, o), true); assert.ok(g.idx.length > 300); wound(g);
  let top = 0; for (let i = 0; i < g.pos.length; i += 3) { const [x, y, z] = g.pos.slice(i, i + 3), d = y - ground(x, z); assert.ok(d > -0.01 && d < 0.45, `${d}`); top = Math.max(top, d); assert.ok(depthOf(f, x, z) > 1); assert.ok(Math.abs(x - 40) > 0.9); } assert.ok(top > 0.2);
  // no piece joins two rows, or goes over the trail
  for (let i = 0; i < g.idx.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const p = g.idx[i + a] * 3, q = g.idx[i + b] * 3; assert.ok(Math.hypot(g.pos[p] - g.pos[q], g.pos[p + 2] - g.pos[q + 2]) < 3.6); }
  const none = hayGeo(); putRows(none, field(9, 'bales'), 60, 40, 100, o); assert.equal(none.idx.length, 0); assert.equal(putRows(hayGeo(), f, 60, 40, 100, { ...o, ground: (x, z) => (x > 90 ? null : ground(x, z)) }), false, 'asked again when the ground is in');
});

test('the picture: grey, its hay meets itself above and below, the film is smooth and the hay is not', () => {
  const N = 128, px = hayPixels(N), at = (x, y) => px[(y * N + x) * 4], spread = (x0, y0) => { let s = 0; for (let y = y0; y < y0 + 60; y++) for (let x = x0; x < x0 + 60; x++) s += Math.abs(at(x, y) - at(x + 1, y)); return s / 3600; }; assert.equal(px.length, N * N * 4);
  for (let i = 0; i < px.length; i += 4) assert.ok(px[i] === px[i + 1] && px[i] === px[i + 2] && px[i + 3] === 255); assert.ok(spread(2, 2) > 3 * spread(N / 2 + 2, 2));
  let seam = 0, inner = 0; for (let x = 0; x < N / 2; x++) { seam += Math.abs(at(x, 0) - at(x, N - 1)); inner += Math.abs(at(x, 50) - at(x, 51)); } assert.ok(seam < inner * 1.6, `${seam} ${inner}`);
});

test('put up round the rider a little at a time; gone under snow; where the grass is short; what you hit; none in the wood', () => {
  const kids = new Set(), root = { add: (m) => kids.add(m), remove: (m) => kids.delete(m) }; let snow = false, wood = () => 0;
  const h = new Hay(root, { ...flat, look: lookOf('riviera'), snow: () => snow, wood: (x, z) => wood(x, z) }), F = [field(1, 'bales', 120, 90), field(2, 'rows', 120, 90, 0, 200), field(3, 'stands', 120, 90, 0, 400), field(4, 'bales', 120, 90, 3000, 0)]; h.setQuality('high'); h.set(F);
  const go = (x, z) => { h.here = null; h.update(x, z); let n = 0; while (h.work && n++ < 1e5) h.tick(); assert.ok(n < 1e5); }; go(60, 45);
  assert.equal(kids.size, 1); assert.ok(h.out.length > 4 && h.out.every((b) => b.x < 200)); assert.deepEqual([h.mown(60, 45), h.mown(60, 245), h.mown(60, 445), h.mown(60, 150)], [true, true, false, false]);
  const b = h.out[0]; assert.equal(h.hit(b.x, 10.5, b.z), 'a hay bale'); assert.equal(h.hit(b.x + 3, 10.5, b.z), null); assert.equal(h.hit(b.x, 12.5, b.z), null, 'over it'); assert.ok(h.darks(b.x, b.z, 2).length === 1);
  const was = h.out.length; wood = (x) => (x < 60 ? 1 : 0); go(60, 45); assert.ok(h.out.length < was && h.out.every((q) => q.x > 60)); wood = () => undefined; go(60, 45); assert.equal(h.out.length, 0); assert.ok(h.wait > 0, 'asks again when the photo is in'); for (let i = 0; i < HAY.TRIES; i++) go(60, 45); assert.ok(h.out.length === was && !h.wait, 'and goes without one that never comes');
  wood = () => 0; go(60, 45); assert.equal(h.out.length, was); snow = true; h.update(60, 45); while (h.work) h.tick(); assert.equal(kids.size, 0); assert.equal(h.out.length, 0); assert.equal(h.mown(60, 45), false); snow = false; go(5000, 5000); assert.equal(kids.size, 0); h.dispose(); assert.equal(h.fields.length, 0);
});
