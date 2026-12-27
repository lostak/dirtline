// Camp sites (src/camp.js, put up by src/wayside.js): as many pitches as such a site has, the same for everybody, clear of each other and of
// the trails, level enough to sleep on; no tents in the snow; light after dark in some; everything it draws in its room
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { CAMP, CAMP_THINGS, allPitches, campSort, lies, pitches } from '../src/camp.js';
import { SIGNS, THINGS, Wayside, draw, waysideFromTile } from '../src/wayside.js';
import { Shape } from '../src/lifts.js';
import { makeFrame } from '../src/geo.js';

const site = (id, sort = 'site', x = 0, z = 0) => ({ kind: 'camp', id, x, z, sort, name: 'Camp' }), ids = Array.from({ length: 60 }, (_, i) => i * 7919 + 13), gap = (L) => { let m = Infinity; L.forEach((a, i) => { for (let j = 0; j < i; j++) m = Math.min(m, Math.hypot(a.x - L[j].x, a.z - L[j].z)); }); return m; };

test('camps: from the map by their tag, and what sort of place it is by its name', () => {
  const poi = (subclass, name) => ({ type: 1, tags: { class: 'campsite', subclass, name }, geom: [[[100, 100]]] }), got = waysideFromTile({ poi: { extent: 4096, features: [poi('camp_site', 'Jim Creek Campground'), poi('caravan_site', 'Trepalle'), poi('camp_site', 'Biwakplatz an der Hütte'), poi('camp_site')] } }, 14, 8500, 5700, makeFrame(48, 7));
  assert.deepEqual(got.map((a) => [a.kind, a.sort]), [['camp', 'site'], ['camp', 'park'], ['camp', 'wild'], ['camp', 'site']]);
  assert.equal(campSort('camp_site', 'Birralee Bush Camp'), 'wild'); assert.equal(campSort('camp_site', 'Desert Dispersed Camping'), 'wild'); assert.equal(campSort('caravan_site', 'Qbox Motorhome'), 'park');
});
test('camps: so many pitches, each clear of the next, the same for everybody; a fire ring where people have them', () => {
  for (const sort of ['site', 'park', 'wild']) for (const id of ids) { const P = pitches(site(id, sort)), Q = pitches(site(id, sort, 500, -300)); assert.deepEqual(P, pitches(site(id, sort))); assert.equal(P.filter((p) => p.kind !== 'fire').length + P.filter((p) => p.kind === 'fire').length, CAMP.ALL[sort] + (sort === 'wild' ? 2 : 0));
    assert.ok(gap(P) > 6.4, `${gap(P)} m apart`); assert.ok(P.every((p) => Math.hypot(p.x, p.z) < 50)); assert.equal(new Set(P.map((p) => p.id)).size, P.length); P.forEach((p, i) => { assert.ok(Math.abs(p.x + 500 - Q[i].x) < 1e-6 && Math.abs(p.z - 300 - Q[i].z) < 1e-6); assert.ok(CAMP_THINGS[p.kind], p.kind); assert.ok(Math.abs(Math.hypot(...p.way) - 1) < 1e-9); }); }
  const count = (sort, land) => { const n = {}; for (const id of ids) for (const p of pitches(site(id, sort), land)) n[p.kind] = (n[p.kind] || 0) + 1; return n; }, alps = count('site', 'swiss'), us = count('site', 'america'), park = count('park', 'france'), wild = count('wild', 'austria');
  assert.equal(alps.fire, undefined, 'no open fires in the Alps'); assert.equal(us.fire, 2 * ids.length); assert.ok(alps.tent + alps.tunnel > 1.6 * (alps.van + alps.caravan)); assert.ok(park.van + park.caravan > 6 * park.tunnel && !park.tent); assert.ok(wild.tent > 3 * wild.van && !wild.caravan);
});
test('camps: two sites side by side do not pitch in each other', () => {
  for (const id of ids) { const L = allPitches([site(id), site(id + 1, 'park', 25, 10)], 'france'); assert.ok(gap(L) > 6.4); assert.ok(L.length > CAMP.ALL.site && L.length < CAMP.ALL.site + CAMP.ALL.park, `${L.length}`); }
});
test('camps: nobody sleeps on a slope; on a gentle one it stands as the ground lies', () => {
  const g = lies(3, 4, 2, (x, z) => 10 + 0.1 * x - 0.05 * z); assert.ok(Math.abs(g[0] - 0.1) < 1e-9 && Math.abs(g[1] + 0.05) < 1e-9); assert.equal(lies(0, 0, 2, (x) => x * 0.25), false); assert.equal(lies(0, 0, 2, () => null), null); assert.ok(lies(0, 0, 2, (x) => x * 0.15)); assert.equal(lies(0, 0, 2, (x) => x * 0.15, CAMP.STEEP.wheels), false, 'a van wants it flatter');
  const o = { kind: 'tent', id: 4, x: 3, y: 1, z: 4, dx: 0, dz: 1 }, a = draw(new Shape(), o, SIGNS.swiss), b = draw(new Shape(), { ...o, lie: g }, SIGNS.swiss); for (let i = 0; i < a.pos.length; i += 3) assert.ok(Math.abs(b.pos[i + 1] - a.pos[i + 1] - (a.pos[i] - 3) * 0.1 + (a.pos[i + 2] - 4) * 0.05) < 1e-9);
});
test('camps: in the world: off the trail, light in some of them, no tents, awnings or chairs in the snow, and one runs into a van along its whole length', () => {
  let snow = false; const root = new THREE.Group(), w = new Wayside(root, { land: 'america', alps: false, place: '', snow: () => snow, ground: () => 5, free: (x, z, r) => Math.abs(x - 4) > 1 + r, toward: () => null, trails: () => [], map: () => ({}) }); w.setQuality('high');
  const build = () => { w.here = w.work = null; w.update(0, 0); for (let i = 0; i < 3000 && w.work; i++) w.tick(0, 0); return w.mesh; };
  w.set([site(77), site(1234, 'park', 90, 0)]); assert.ok(w.raw.every((a) => a.kind !== 'camp')); let m = build(); const kinds = () => new Set(w.up.map((a) => a.kind)), summer = m.geometry.attributes.position.count; assert.ok(kinds().has('tent') && kinds().has('van') && kinds().has('caravan'));
  for (const a of w.up) assert.ok(Math.abs(a.spot.x - 4) > 1 + THINGS[a.kind].r); const glow = m.geometry.attributes.glow; assert.equal(glow.count, summer); assert.ok(glow.array.some((v) => v > 0) && glow.array.some((v) => v < 0) && glow.array.filter((v) => v === 0).length > glow.count * 0.3);
  const lit = w.up.filter((a) => w.plan(a).litUp).length / w.up.length; assert.ok(lit > 0.35 && lit < 0.85, `${lit}`);
  const v = w.up.find((a) => a.kind === 'van'), at = (s, q) => w.hit(v.spot.x + v.way[0] * s - v.way[1] * q, 5.5, v.spot.z + v.way[1] * s + v.way[0] * q); assert.equal(at(0, 0), 'a van'); assert.equal(at(2.5, 0), 'a van'); assert.equal(at(-2.5, 0), 'a van'); assert.equal(at(0, 2.2), null); assert.equal(w.hit(v.spot.x, 9, v.spot.z), null, 'over it');
  snow = true; m = build(); assert.ok(![...kinds()].some((k) => CAMP_THINGS[k].summer), [...kinds()].join()); assert.ok(kinds().has('van')); assert.ok(m.geometry.attributes.position.count < summer * 0.7); const t = w.list.find((a) => a.kind === 'tent' && a.spot); assert.equal(w.hit(t.spot.x, 5.5, t.spot.z), null, 'no tent there in winter');
  w.dispose(); assert.equal(root.children.length, 0);
});
