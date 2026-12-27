// The golf courses beside the trails: read from the map as they are, what lies where, what grows there and how it rides.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { GOLF, FAIRWAY, TEE, GREEN, BUNKER, readCourse, Course, depthIn, layPart, golfGeo, surfaceOn, cartAt, wayOf } from '../src/golf.js';
import { golfAt } from '../src/golf-at.js';
import { packCourse, thin } from '../scripts/bake-golf.mjs';
import { makeFrame } from '../src/geo.js';
import { step, newBike } from '../src/bike.js';

const data = new URL('../data/', import.meta.url), ids = readdirSync(new URL('golf/', data)).map((f) => f.replace('.json', '')), read = (f) => JSON.parse(readFileSync(new URL(f, data), 'utf8'));
const courseOf = (id) => { const p = read(`trails/${id}.json`); return new Course(readCourse(read(`golf/${id}.json`), makeFrame(p.lat, p.lon))); };
const ring = (r, n = 24, x = 0, z = 0) => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * Math.PI * 2) * r, z + Math.sin(i / n * Math.PI * 2) * r]);
const part = (kind, id, ...rings) => { const P = rings.flat(), X = P.map((p) => p[0]), Z = P.map((p) => p[1]); return { id, kind, rings, box: [Math.min(...X), Math.min(...Z), Math.max(...X), Math.max(...Z)], u: wayOf(rings[0]) }; };

test('the parks the game asks a course for are the ones that have a file, and every file is a park\'s', () => {
  assert.ok(ids.length >= 20); for (const id of ids) assert.ok(golfAt(id) && existsSync(new URL(`trails/${id}.json`, data)), id);
  for (const f of readdirSync(new URL('trails/', data))) { const id = f.replace('.json', ''); assert.equal(golfAt(id), ids.includes(id), id); } assert.equal(golfAt('nowhere'), false);
});

test('every course makes sense: greens of a green\'s size, fairways of a fairway\'s, flags on greens, all within reach of the park', () => {
  let pins = 0, on = 0; for (const id of ids) {
    const c = courseOf(id), size = (p) => (p.box[2] - p.box[0]) * (p.box[3] - p.box[1]);
    for (const p of c.parts) { assert.ok(p.kind >= FAIRWAY && p.kind <= BUNKER && p.rings.every((r) => r.length >= 3 && r.every((q) => q.every(Number.isFinite)))); assert.ok(Math.max(...p.box.map(Math.abs)) < 7500, `${id} ${p.box}`); if (p.kind === GREEN) assert.ok(size(p) > 60 && size(p) < 6500, `${id} green ${size(p)}`); }
    for (const p of c.pins) { pins++; if (c.at(p.x, p.z, 1) === GREEN) on++; } assert.ok(readFileSync(new URL(`golf/${id}.json`, data)).length < 60000, id);
  }
  assert.ok(pins > 500 && on / pins > 0.7, `${on} of ${pins} flags on a green`);
});

test('what the map says comes back out of the file, to a hand\'s width, islands and all', () => {
  const j = { lat: 50.1, lon: -122.95 }, F = makeFrame(j.lat, j.lon);
  const G = (P) => [...P, P[0]].map(([x, z]) => { const q = F.toGeo(x, z); return { lat: +q.lat.toFixed(7), lon: +q.lon.toFixed(7) }; });
  const outer = ring(40, 90), hole = ring(10, 40), got = readCourse(packCourse(j, [{ type: 'way', tags: { golf: 'green' }, geometry: G(ring(12, 40, 100, 0)) }, { type: 'node', tags: { golf: 'pin' }, ...G([[101, 2]])[0] }, { type: 'way', tags: { golf: 'hole' }, geometry: G([[0, 0], [104, 1]]).slice(0, 2) }, { type: 'way', tags: { golf: 'cartpath' }, geometry: G(outer) },
    { type: 'relation', tags: { golf: 'fairway' }, members: [{ geometry: G(outer).slice(0, 46) }, { geometry: G(outer).slice(45).reverse() }, { geometry: G(hole) }] }]), F);
  assert.deepEqual(got.parts.map((p) => [p.kind, p.rings.length]), [[FAIRWAY, 2], [GREEN, 1]]); assert.equal(got.pins.length, 1, 'the hole that ends by the flag is that flag\'s'); assert.ok(Math.hypot(got.pins[0].x - 101, got.pins[0].z - 2) < 0.15);
  const [f] = got.parts; for (const [x, z, d] of [[25, 0, 15], [0, 0, -10], [39, 0, 1], [50, 0, -10], [0, -14, 4]]) assert.ok(Math.abs(depthIn(f, x, z)[0] - d) < 0.9, `${x},${z}: ${depthIn(f, x, z)[0]} for ${d}`);
  const L = Array.from({ length: 50 }, (_, i) => [i, Math.sin(i) * 0.05]); assert.equal(thin(L, 0.2).length <= 4, true);
});

test('what is on top: a bunker over a green over a fairway; the short grass round them reaches just so far', () => {
  const c = new Course({ parts: [part(FAIRWAY, 0, ring(60)), part(GREEN, 1, ring(12)), part(BUNKER, 2, ring(4, 24, 14, 0))], pins: [] });
  assert.equal(c.at(0, 0), GREEN); assert.equal(c.at(12, 0), BUNKER); assert.equal(c.at(30, 0), FAIRWAY); assert.equal(c.at(70, 0), -1); assert.equal(c.at(60.3, 0), -1); assert.equal(c.at(60.3, 0, 0.6), FAIRWAY);
  assert.ok(c.near(60 + GOLF.ROUGH - 4, 0) > 0); assert.equal(c.near(60 + GOLF.ROUGH + 4, 0), 0); assert.equal(c.near(500, 500), 0);
  // the quick answer never hides a part: the same as asking every outline, all over a real course
  const w = courseOf('whistler'), p = w.parts.find((q) => q.kind === GREEN), o = []; for (let i = 0; i < 3000; i++) { const x = p.box[0] - 60 + (i * 37 % 160), z = p.box[1] - 60 + (i * 61 % 163), all = Math.max(-1, ...w.parts.filter((q) => depthIn(q, x, z, o)[0] > -0.3).map((q) => q.kind)); assert.equal(w.at(x, z, 0.3), all); }
});

test('laid on the ground: over it by a finger, whole, facing up, and it stops short of a trail', () => {
  const ground = (x, z) => 100 + x * 0.05 + Math.sin(z / 9); for (const [kind, r] of [[FAIRWAY, 30], [TEE, 5], [GREEN, 12], [BUNKER, 4]]) {
    const p = part(kind, 1, ring(r, 40)), g = golfGeo(); assert.equal(layPart(p, ground, () => 9, g), true); let area = 0;
    for (let i = 0; i < g.pos.length; i += 3) assert.ok(Math.abs(g.pos[i + 1] - ground(g.pos[i], g.pos[i + 2]) - GOLF.UP[kind]) < 1e-6);
    for (let i = 0; i < g.idx.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => g.pos.slice(g.idx[i + k] * 3, g.idx[i + k] * 3 + 3)), up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]); assert.ok(up > 0, 'seen from above'); const m = (n) => (g.at[g.idx[i] * 4 + n] + g.at[g.idx[i + 1] * 4 + n] + g.at[g.idx[i + 2] * 4 + n]) / 3; if (m(0) > 0) area += up / 2; }
    assert.ok(Math.abs(area / (Math.PI * r * r) - 1) < (kind === BUNKER || kind === TEE ? 0.2 : 0.12), `${kind}: ${area} m2 of ${Math.PI * r * r}`);
  }
  const g = golfGeo(), p = part(FAIRWAY, 1, ring(30, 40)); layPart(p, ground, (x) => Math.abs(x) - 0.6, g); for (let i = 0; i < g.pos.length / 3; i++) if (Math.abs(g.pos[i * 3]) < 0.6) assert.ok(g.at[i * 4] <= -GOLF.CLEAR + 1e-6, 'nothing of it on the trail');
  assert.equal(layPart(p, (x) => (x > 20 ? null : 1), () => 9, golfGeo()), false, 'waits for the ground');
});

test('soft sand takes the speed out of a bike, a green gives it back', () => {
  const s = { onTrail: false, grip: 0.86, roll: 0.045, rough: 0.6, dir: null, dist: 99 }, roll = (surface) => { const world = { height: () => 0, normal: () => ({ x: 0, y: 1, z: 0 }), surface: () => surface, treeHit: () => false }, b = newBike(0, 0, 0, 0); b.v.z = -9; b.speed = 9; for (let i = 0; i < 240; i++) step(world, b, { pedal: 0, brake: 0, steer: 0, lean: 0 }, 1 / 120); return Math.hypot(b.v.x, b.v.z); };
  const grass = roll(s), sand = roll(surfaceOn(BUNKER, s)), green = roll(surfaceOn(GREEN, s)); assert.ok(sand < grass - 1 && green > grass + 0.2, `${sand} ${grass} ${green}`); assert.ok(sand > 3, 'but it is no wall');
  assert.equal(surfaceOn(BUNKER, s).dist, 99);
});

test('the carts stand by greens, off the grass that is cut, the same for everybody, and never in a trail', () => {
  let n = 0, greens = 0; for (const id of ['whistler', 'steamboat', 'sunvalley']) { const c = courseOf(id), open = { free: (x) => Math.floor(x / 50) % 4 !== 0 }; for (const p of c.parts) { if (p.kind === GREEN) greens++; const q = cartAt(c, p, open); assert.deepEqual(q, cartAt(c, p, open)); if (!q) continue; n++; assert.equal(p.kind, GREEN); assert.equal(c.at(q.x, q.z, 0.9), -1); assert.ok(open.free(q.x)); const d = -depthIn(p, q.x, q.z)[0]; assert.ok(d > 3 && d < 8, `${d}`); assert.ok(Math.abs(Math.hypot(q.dx, q.dz) - 1) < 1e-9); } }
  assert.ok(n / greens > 0.25 && n / greens < 0.6, `${n} of ${greens}`); assert.equal(cartAt(courseOf('bend'), part(GREEN, 1, ring(12)), { free: () => false }), null);
});
