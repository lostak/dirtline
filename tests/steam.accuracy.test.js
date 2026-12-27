// Steam vents, hot springs, mud pools and geysers: read from the map as they are, off the trails, the geysers' clock, and what is laid on the ground.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { KINDS, STEAM, readSteam, besides, geyserAt, geyserIn, putSpot, steamGeo, Steam } from '../src/steam.js';
import { steamAt } from '../src/steam-at.js';
import { packSteam } from '../scripts/bake-steam.mjs';
import { makeFrame, unpackPark } from '../src/geo.js';

const data = new URL('../data/', import.meta.url), ids = readdirSync(new URL('steam/', data)).map((f) => f.replace('.json', '')), read = (f) => JSON.parse(readFileSync(new URL(f, data), 'utf8'));
const root = () => { const kids = new Set(); return { kids, add: (m) => kids.add(m), remove: (m) => kids.delete(m) }; };

test('the parks the game asks for steam are the ones that have a file', () => {
  assert.ok(ids.includes('rotorua')); for (const id of ids) assert.ok(existsSync(new URL(`trails/${id}.json`, data)), id); for (const f of readdirSync(new URL('trails/', data))) { const id = f.replace('.json', ''); assert.equal(steamAt(id), ids.includes(id), id); } assert.equal(steamAt('nowhere'), false);
});

test('Rotorua: the vents by the hundred, its geysers in their valley, some right by the trails, each with a size of its kind', () => {
  const p = read('trails/rotorua.json'), F = makeFrame(p.lat, p.lon), L = readSteam(read('steam/rotorua.json'), F), n = (k) => L.filter((v) => KINDS[v.kind] === k).length; assert.ok(n('fumarole') > 60 && n('hot_spring') > 20 && n('mud') > 4 && n('geyser') >= 2, JSON.stringify(KINDS.map(n)));
  assert.equal(new Set(L.map((v) => v.id)).size, L.length); for (const v of L) { assert.ok(Math.hypot(v.x, v.z) < 7100); const [a] = STEAM.SIZE[v.kind]; assert.ok(v.r >= Math.min(a, 0.45) && v.r <= STEAM.MOST); }
  // the Prince of Wales Feathers, 38.1630 S 176.2533 E as the map has it
  const g = L.filter((v) => v.kind === 3), pw = F.toLocal(-38.163, 176.2533); assert.ok(g.every((v) => Math.hypot(v.x - pw.x, v.z - pw.z) < 90), JSON.stringify(g)); assert.deepEqual(readSteam(read('steam/rotorua.json'), F), L);
  const pts = unpackPark(p).elements.flatMap((e) => (e.geometry || []).map((q) => F.toLocal(q.lat, q.lon))); assert.ok(L.filter((v) => pts.some((q) => Math.hypot(q.x - v.x, q.z - v.z) < 60)).length > 25, 'beside the trails');
});

test('what the map says comes back out; a mud flat by the sea with no vents near is none', () => {
  const j = { lat: -38, lon: 176 }, V = { type: 'node', lat: -38.001, lon: 176.002, tags: { natural: 'fumarole' } }, m = { type: 'way', center: { lat: -38.002, lon: 176 }, bounds: { minlat: -38.00209, minlon: 175.9999, maxlat: -38.00191, maxlon: 176.0001 }, tags: { natural: 'mud' } };
  const got = packSteam(j, [V, m, { ...V, lat: -39 }, { type: 'node', lat: -38, lon: 176, tags: { natural: 'tree' } }]); assert.deepEqual(got.map((s) => s[0]), [2, 0]); assert.ok(got[0][3] > 7 && got[0][3] < 10, `${got[0][3]} m`); assert.deepEqual(packSteam(j, [m]), []);
  const [a] = readSteam({ spots: [[0, -38.001, 176.002, 0]] }, makeFrame(j.lat, j.lon)); assert.ok(Math.abs(a.z - 111) < 1.5 && Math.abs(a.x - 175.4) < 1.5, `${a.x} ${a.z}`);
});

test('one on a trail stands beside it, on its own side; one that is clear stays where it is', () => {
  const need = 1 + STEAM.OFF + 0.6; assert.deepEqual(besides(5, 3, 0.6, null), [5, 3]); assert.deepEqual(besides(5, 3, 0.6, { dist: 4, x: 1, z: 3, half: 1 }), [5, 3]); const [x, z] = besides(0.4, 0, 0.6, { dist: 0.4, x: 0, z: 0, half: 1 }); assert.ok(Math.abs(x - need) < 1e-9 && z === 0); assert.ok(besides(-0.4, 0, 0.6, { dist: 0.4, x: 0, z: 0, half: 1 })[0] < 0); assert.ok(besides(0, 0, 0.6, { dist: 0, x: 0, z: 0, half: 1 }).every(Number.isFinite));
});

test('a geyser goes off by the clock: once a turn, for as long as it lasts, up quickly and down slowly, the same for everybody', () => {
  for (const id of [-1006813011, -1006808365, 7]) {
    let on = 0, starts = 0, was = geyserAt(1.8e9, id) > 0, most = 0; for (let t = 0; t < STEAM.EVERY * 3; t++) { const v = geyserAt(1.8e9 + t, id), now = v > 0; assert.ok(v >= 0 && v <= 1); on += now; starts += now && !was; was = now; most = Math.max(most, v); if (now) assert.equal(geyserIn(1.8e9 + t, id), 0); else assert.ok(geyserIn(1.8e9 + t, id) >= 0); }
    assert.ok(starts === 3, `${starts}`); assert.ok(Math.abs(on / 3 - STEAM.LAST) <= 2, `${on / 3} s`); assert.ok(most > 0.9); const wait = geyserIn(1.8e9, id), go = 1.8e9 + wait; if (wait) { assert.equal(geyserAt(go - 1, id), 0); assert.ok(geyserAt(go + 8, id) > 0.5); assert.ok(geyserAt(go + STEAM.LAST - 3, id) < 0.3); }
  }
  assert.notEqual(geyserIn(1.8e9, -1006813011), geyserIn(1.8e9, -1006808365));
});

test('laid on the ground: a hand over it, facing up, as wide as it is; it waits for the ground', () => {
  const ground = (x, z) => 300 + x * 0.1 - z * 0.05; for (const kind of [0, 1, 2, 3]) { const g = steamGeo(), v = { id: 77 + kind, kind, x: 12, z: -7, r: 2 }; assert.equal(putSpot(g, v, ground), true); const n = g.pos.length / 3; assert.equal(g.at.length, n * 4); assert.ok(g.idx.every((i) => i < n)); let far = 0, area = 0;
    for (let i = 0; i < n; i++) { const [x, y, z] = g.pos.slice(i * 3, i * 3 + 3); assert.ok(Math.abs(y - ground(x, z) - 0.05) < 1e-6); far = Math.max(far, Math.hypot(x - 12, z + 7)); } assert.ok(far > 2 * STEAM.CRUST * 0.85 && far < 2 * STEAM.CRUST * 1.16);
    for (let i = 0; i < g.idx.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => g.pos.slice(g.idx[i + k] * 3, g.idx[i + k] * 3 + 3)), up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]); assert.ok(up > -1e-9, 'seen from above'); area += up / 2; } assert.ok(Math.abs(area / (Math.PI * (2 * STEAM.CRUST) ** 2) - 1) < 0.2, `${area}`);
    assert.equal(putSpot(steamGeo(), v, (x) => (x > 12 ? null : 1)), false); }
});

test('the nearest are drawn, the furthest of them first, more of them on High; geysers go by the clock; nothing grows on them', () => {
  const list = Array.from({ length: 90 }, (_, i) => ({ id: i * 7919, kind: i === 3 ? 3 : i % 3, x: i * 9, z: 0, r: 1 })), r = root(); let t = 0; const s = new Steam(r, { ground: () => 5, now: () => t }); s.set(list); s.update(0, 0); assert.equal(s.out.length, STEAM.DRAW.low[0]); assert.ok(s.out[0].x > s.out.at(-1).x && s.out.at(-1).x === 0); assert.equal(r.kids.size, 2); assert.ok([...r.kids].some((m) => m.name === 'steam' && m.geometry.instanceCount === STEAM.DRAW.low[0]));
  s.setQuality('high'); s.update(0, 0); assert.equal(s.out.length, STEAM.DRAW.high[0]); const i = s.out.findIndex((v) => v.kind === 3), w = () => s.plumes.geometry.attributes.spot.getW(i); t = 0; while (geyserAt(t, 3 * 7919) > 0) t++; s.update(1, 0); assert.equal(w(), 3); t += geyserIn(t, 3 * 7919) + 20; s.update(1, 0); assert.ok(w() > 3.5 && w() < 4, `${w()}`);
  assert.equal(s.on(9, 1), true); assert.equal(s.on(4.5, 3), false); s.update(5000, 0); assert.equal(s.out.length, 0); assert.equal(s.plumes.visible, false); assert.equal(s.ground, null); s.dispose(); assert.equal(r.kids.size, 0);
  const late = new Steam(root(), { ground: () => null }); late.set(list); late.update(0, 0); assert.equal(late.out.length, 0); assert.ok(late.wait > 0, 'asks again when the ground is in');
});
