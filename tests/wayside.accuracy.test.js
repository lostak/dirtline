// What stands by the way (src/wayside.js): the right things from the map, never on a trail or a road, signposts that name what is really there,
// point to it and say how long it takes, the way the signs of that country do; lettering that lies on its plate the right way round
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { GATE, PLATE, SIGNS, THINGS, WAYSIDE, Wayside, draw, fitText, gateHit, hang, landOf, lettered, lookOut, panorama, plainName, plates, reliefAt, roundMinutes, sayFar, sortOut, standAt, walkMinutes, waysideFromTile } from '../src/wayside.js';
import { Shape } from '../src/lifts.js';
import { makeFrame, lonToPx, latToPx } from '../src/geo.js';
import { FEATURED } from '../src/spots.js';

const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`), thing = (kind, x, z, id = 7, name = '') => ({ kind, x, z, id, name });

test('from the tile: signposts, stops, viewpoints and so on where they are; what lies in the rim is the next one\'s', () => {
  const lat = 46.73, lon = 9.55, z = 14, tx = Math.floor(lonToPx(lon, z) / 256), ty = Math.floor(latToPx(lat, z) / 256), frame = makeFrame(lat, lon), poi = (subclass, x, y, name) => ({ type: 1, tags: { class: 'x', subclass, name }, geom: [[[x, y]]] });
  const got = waysideFromTile({ poi: { extent: 4096, features: [poi('guidepost', 1000, 2000, 'Tgantieni'), poi('bus_stop', 10, 10, 'Post'), poi('viewpoint', 5, 4000), poi('picnic_site', 9, 9), poi('drinking_water', 8, 8), poi('map', 7, 7), poi('shelter', 6, 6), poi('atm', 5, 5), poi('guidepost', -3, 50), poi('guidepost', 4096, 50)] } }, z, tx, ty, frame);
  assert.deepEqual(got.map((a) => a.kind), ['post', 'stop', 'view', 'picnic', 'water', 'board', 'hut']); assert.equal(got[0].name, 'Tgantieni'); assert.equal(new Set(got.map((a) => a.id)).size, 7); assert.deepEqual(waysideFromTile({}, z, tx, ty, frame), []);
  const px = frame.toLocal(lat, lon), a = got[0], mpp = 40075016 * Math.cos(lat * Math.PI / 180) / 2 ** 14 / 4096, ex = (lonToPx(lon, z) / 256 - tx) * 4096, ey = (latToPx(lat, z) / 256 - ty) * 4096; near(a.x - px.x, (1000 - ex) * mpp, 6); near(a.z - px.z, (2000 - ey) * mpp, 6);
});
test('twice the same is one, and it keeps the name; a shelter at a bus stop is where one waits; the order they come in does not matter', () => {
  const L = [thing('post', 0, 0, 1), thing('post', 1, 0, 2, 'Sporz'), thing('post', 9, 0, 3), thing('stop', 50, 0, 4), thing('hut', 58, 3, 5), thing('hut', 90, 0, 6), thing('board', 0.5, 0, 9)], a = sortOut(L), b = sortOut([...L].reverse());
  assert.deepEqual(a.map((o) => [o.kind, o.id, o.name]), [['post', 1, 'Sporz'], ['post', 3, ''], ['stop', 4, ''], ['wait', 5, ''], ['hut', 6, ''], ['board', 9, '']]); assert.deepEqual(a, b);
});
test('it stands on its own spot, or on the nearest free one round it; the same for everybody, and nowhere if there is none', () => {
  const a = thing('post', 10, 20, 99); assert.deepEqual(standAt(a, () => true), { x: 10, z: 20 });
  const trail = (x, z, r) => Math.abs(x - 10) > 0.6 + r, p = standAt(a, trail); assert.ok(trail(p.x, p.z, THINGS.post.r)); assert.ok(Math.hypot(p.x - 10, p.z - 20) <= 1.51, 'close by'); assert.deepEqual(p, standAt({ ...a }, trail)); assert.equal(standAt(a, () => false), null);
});
test('time on foot as the signs of the Alps count it: 4 km an hour, 300 m up, 500 m down, the longer and half the other', () => {
  near(walkMinutes(4000), 60); near(walkMinutes(0, 300), 60); near(walkMinutes(4000, 300), 90); near(walkMinutes(4000, 600), 150); near(walkMinutes(4000, -500), 90); near(walkMinutes(2000, -1000), 135);
  assert.deepEqual([2, 7, 8, 52, 58, 67, 68, 110, 185, 200].map(roundMinutes), [5, 5, 10, 50, 60, 60, 75, 105, 180, 210]);
  assert.equal(sayFar(1000, 0, 'time'), '15 min'); assert.equal(sayFar(4000, 0, 'time'), '1 h'); assert.equal(sayFar(4000, 300, 'time'), '1 h 30'); assert.equal(sayFar(3218.7, 0, 'mi'), '2.0 mi'); assert.equal(sayFar(3420, 500, 'km'), '3.4 km'); assert.equal(sayFar(14600, 0, 'km'), '15 km'); assert.equal(sayFar(20, 0, 'mi'), '0.1 mi');
});
test('a signpost names what is there, points to it, nearest at the top, and does not say the same way three times', () => {
  const N = [{ name: 'Sporz', x: 0, z: -1900, kind: 'place', cls: 'hamlet' }, { name: 'Lenzerheide', x: 3000, z: 0, kind: 'place', cls: 'village' }, { name: 'Rothorn', x: -2000, z: 0, kind: 'peak', ele: 2861 }, { name: 'Chur', x: 100, z: -15000, kind: 'place', cls: 'town' }, { name: 'Here', x: 50, z: 0, kind: 'place', cls: 'hamlet' },
    { name: 'Flow', x: 400, z: 400, kind: 'trail' }, { name: 'Jump', x: 420, z: 300, kind: 'trail' }, { name: 'Far', x: 0, z: 9000, kind: 'peak', ele: 3000 }, { name: 'Zurich', x: 0, z: 90000, kind: 'place', cls: 'city' }], P = plates(N, 0, 0, 1861, 'time');
  assert.deepEqual(P.map((p) => p.name).slice(1), ['Sporz', 'Rothorn', 'Lenzerheide']); assert.ok(['Flow', 'Jump'].includes(P[0].name)); assert.equal(P.length, WAYSIDE.ARROWS);
  for (const p of P) { const n = N.find((o) => o.name === p.name), d = Math.hypot(n.x, n.z); near(p.dx, n.x / d); near(p.dz, n.z / d); }
  assert.equal(P.find((p) => p.name === 'Rothorn').far, sayFar(2000 * WAYSIDE.ROUND, 1000, 'time')); assert.equal(P.find((p) => p.name === 'Rothorn').far, '3 h 30');   // (1000 m up: 200 min, and half of 41 along)
  assert.ok(!plates(N, 0, 0, null, 'km', 'Sporz').some((p) => p.name === 'Sporz'), 'not the place it stands in'); assert.deepEqual(plates([], 0, 0, 0, 'km'), []);
  const same = plates([1, 2, 3].map((i) => ({ name: `V${i}`, x: 1000 * i, z: 0, kind: 'place', cls: 'village' })), 0, 0, 0, 'km'); assert.equal(same.length, WAYSIDE.SECTOR);
  assert.equal(plainName('District of Squamish'), 'Squamish'); assert.equal(plainName('Resort Municipality of Whistler'), 'Whistler'); assert.equal(plainName('City of Rocks'), 'Rocks'); assert.equal(plainName('Village'), 'Village'); assert.equal(plainName('Isle of Man'), 'Isle of Man');
});
test('the signs of the country it is in, at every featured place', () => {
  const want = { stellenbosch: 'southafrica', dyfi: 'britain', smithfield: 'australia', christchurch: 'newzealand', nelsonnz: 'newzealand', tignes: 'france', cumberland: 'canada', nelsonbc: 'canada', laguna: 'america', hafjell: 'norway', kranjska: 'slovenia', fujimi: 'japan', lathuile: 'italy', verbier: 'swiss', glentress: 'britain', maydena: 'australia', revelstoke: 'canada', highland: 'america', whistler: 'canada', trestle: 'america', snowshoe: 'america', mtstanne: 'canada', moab: 'america', morzine: 'france', leogang: 'austria', saalbach: 'austria', lenzerheide: 'swiss', livigno: 'italy', finale: 'italy', les2alpes: 'france', winterberg: 'germany', fortwilliam: 'britain', bpw: 'britain', queenstown: 'newzealand', rotorua: 'newzealand', chatel: 'france', derby: 'australia', thredbo: 'australia', sunpeaks: 'canada', kingdom: 'america', northshore: 'canada', squamish: 'canada' };
  let n = 0; for (const s of FEATURED) { const w = want[s.id]; assert.ok(SIGNS[landOf(s.lat, s.lon)], s.id); if (w) { n++; assert.equal(landOf(s.lat, s.lon), w, s.id); } } assert.equal(n, Object.keys(want).length);
});
test('the panorama shows what lies before the bench, left to the left, and a summit as high as it stands', () => {
  // looking north (-z): east is to the right
  const N = [{ name: 'West', x: -3000, z: -5000, kind: 'peak', ele: 2500 }, { name: 'East', x: 3000, z: -5000, kind: 'peak', ele: 3000 }, { name: 'Behind', x: 0, z: 5000, kind: 'peak', ele: 3000 }, { name: 'Dorf', x: 0, z: -2000, kind: 'place', cls: 'village' }], P = panorama(N, 0, 0, 2000, 0, -1);
  assert.deepEqual(P.map((p) => p.name), ['West', 'Dorf', 'East']); assert.ok(P[0].u < 0 && P[2].u > 0); near(P[0].u, -P[2].u); near(P[0].up, Math.atan2(500, Math.hypot(3000, 5000))); assert.ok(P[2].up > P[0].up && P[1].up < 0);
  const [dx, dz] = lookOut(0, 0, (x, z) => 100 + z * 0.3); near(dx, 0, 0.05); near(dz, -1, 0.05); assert.equal(lookOut(0, 0, () => null), null);
  assert.equal(reliefAt(0, 0, 10, () => 5), 1); assert.ok(reliefAt(0, 0, 10, (x) => x) > 1 && reliefAt(0, 0, 10, (x) => -x) < 1, 'light from the north-west: a slope that rises to the east faces it'); assert.equal(reliefAt(0, 0, 10, () => null), 1);
});
test('a plate points where it says, and its lettering lies just on it, to be read from both sides', () => {
  for (const C of [SIGNS.swiss, SIGNS.america]) for (const a of [0, 1.1, 2.9, -2]) {
    const o = { kind: 'post', id: 1, x: 0, y: 0, z: 0, dx: 0, dz: 1, plates: [{ name: 'A', far: '1 h', dx: Math.cos(a), dz: Math.sin(a) }] }, S = draw(new Shape(), o, C); let tip = [0, 0, 0]; for (let i = 0; i < S.pos.length; i += 3) { const d = Math.hypot(S.pos[i], S.pos[i + 2]); if (d > Math.hypot(tip[0], tip[2])) tip = S.pos.slice(i, i + 3); }
    near(Math.atan2(tip[2], tip[0]), a, 0.03); near(tip[1], PLATE.TOP); const Q = lettered(o, C); assert.equal(Q.length, 2);
    for (const { p, r, dx, dz } of Q) { const w = p.map((q) => new THREE.Vector3(q[0] * dz + q[2] * dx, q[1], -q[0] * dx + q[2] * dz)), n = new THREE.Vector3().crossVectors(w[1].clone().sub(w[0]), w[3].clone().sub(w[0])).normalize(), mid = w[0].clone().add(w[2]).multiplyScalar(0.5), right = w[1].clone().sub(w[0]).normalize();
      near(mid.y, PLATE.TOP); near(Math.atan2(mid.z, mid.x), a, 0.06); assert.ok(n.dot(mid) > 0, 'faces away from its board'); near(new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), n).dot(right), 1); assert.deepEqual(r, [0, 0, 1, 0.25]); }
  }
  for (const kind of Object.keys(THINGS)) if (kind !== 'post' && kind !== 'gate') { const S = draw(new Shape(), { kind, id: 1, x: 5, y: 2, z: 5, dx: 1, dz: 0, alps: true, spot: { x: 5, z: 5, w: 1.6 } }, SIGNS.swiss); assert.ok(S.pos.length > 0 && S.pos.every(Number.isFinite), kind); let r = 0, h = 0; for (let i = 0; i < S.pos.length; i += 3) { r = Math.max(r, Math.hypot(S.pos[i] - 5, S.pos[i + 2] - 5)); h = Math.max(h, S.pos[i + 1] - 2); } assert.ok(r < THINGS[kind].r + 0.65, `${kind} keeps to its room: ${r}`); assert.ok(h < (kind === 'bar' ? 5 : THINGS[kind].h + 0.65) && h > THINGS[kind].h - 0.5, `${kind} as high as one runs into it: ${h}`); }
  const g = { font: '', measureText(t) { return { width: t.length * parseFloat(this.font) * 0.5 }; } }, F = (px) => `${px}px x`; assert.equal(fitText(g, 'Sporz', 232, 30, 17, F), 'Sporz'); assert.equal(g.font, '30px x'); assert.equal(fitText(g, 'A'.repeat(20), 232, 30, 17, F).length, 20); const cut = fitText(g, 'B'.repeat(60), 232, 30, 17, F); assert.ok(cut.endsWith('…')); assert.ok(g.measureText(cut).width <= 232);
});
test('in the world: put up near you and taken down behind you; one runs into it, nothing grows on it, and the trails keep clear', () => {
  const root = new THREE.Group(), W = new Wayside(root, { land: 'swiss', alps: true, ground: () => 50, free: (x, z, r) => Math.abs(z) > 0.6 + r, toward: () => [0, 1], trails: () => [], map: () => ({}), place: '' }), run = (x, z) => { W.update(x, z); for (let i = 0; i < 50 && W.work; i++) if (W.work.next().done) W.work = null; };
  W.set([thing('post', 0, 0, 1), thing('picnic', 20, 8, 2), thing('water', 600, 9, 3), thing('view', 0, 30, 4)]); W.tell([{ name: 'City of X', x: 900, z: 0, kind: 'place', cls: 'village' }]); assert.equal(W.names[0].name, 'X'); run(0, 0); assert.equal(root.children.length, 1); const P = W.list[0].spot; assert.ok(Math.abs(P.z) > 1);
  assert.equal(W.up.length, 3); assert.equal(W.hit(P.x, 50.5, P.z), 'a signpost'); assert.equal(W.hit(P.x, 53, P.z), null, 'over it'); assert.equal(W.hit(P.x + 0.5, 50.5, P.z), null, 'beside it'); assert.equal(W.hit(20, 50.3, 8), 'a picnic table'); assert.equal(W.hit(600, 50.3, 9), 'a trough');
  assert.ok(W.on(20.5, 8)); assert.ok(!W.on(23, 8)); assert.ok(W.on(4, 30, 0.9) && !W.on(4, 30), 'no tree before the bench, but grass'); assert.equal(W.darks(20, 8, 5).length, 1);
  run(600, 0); assert.equal(root.children.length, 1); assert.deepEqual(W.up.map((a) => a.kind), ['water']); W.set(); assert.equal(root.children.length, 0); W.dispose(); assert.equal(W.hit(20, 50.3, 8), null);
});
test('a gate stands across the road it is on, open: the road is free, its posts, its leaf and its rails are not', () => {
  const road = (w, a = 0.7) => (x, z) => ({ x: x + 0.3, z, dx: Math.cos(a), dz: Math.sin(a), w }), g = thing('gate', 10, 20, 5), h = hang(g, road(3)); near(h.x, 10.3); near(h.w, 1.5 + GATE.ROOM); near(Math.abs(g.way[0] * Math.cos(0.7) + g.way[1] * Math.sin(0.7)), 1); assert.equal(hang(thing('gate', 0, 0), road(9)), null, 'none across a wide road'); assert.equal(hang(thing('gate', 0, 0), () => null), null); near(hang(thing('gate', 0, 0), road(0.9)).w, GATE.LEAST / 2 + GATE.ROOM);
  for (let id = 0; id < 20; id++) { const b = thing('gate', 0, 0, id); assert.ok(hang(b, road(3, 0), (x) => x < 0.9)); assert.ok(b.way[0] < 0, 'swung to where there is room'); assert.equal(hang(thing('gate', 0, 0, id), road(3, 0), (x) => Math.abs(x) < 2.5), null); }
  for (const land of ['swiss', 'america', 'britain', 'newzealand']) for (const id of [1, 2, 3, 4]) {
    const root = new THREE.Group(), w = new Wayside(root, { land, alps: land === 'swiss', place: '', ground: (x) => x * 0.1, free: (x, z, r) => Math.abs(z) > 1.5 + r && z < 4, across: (x) => ({ x, z: 0, dx: 1, dz: 0, w: 3 }), toward: () => null, trails: () => [], map: () => ({}) }); w.set([thing('gate', 0, 0.4, id), thing('bar', 60, 0, id)]); w.setQuality('high'); w.update(0, 0); for (let i = 0; i < 99 && w.work; i++) w.tick(0, 0);
    const a = w.list[0], s = a.way[0], on = (x, z) => w.hit(x, x * 0.1 + 0.4, z); for (let x = -6; x <= 6; x += 0.2) for (const z of [-1.4, -0.7, 0, 0.7, 1.4]) assert.equal(on(x, z), null, `the road is free at ${x}, ${z}`); for (let x = 57; x < 63; x += 0.2) for (const z of [-1.2, 0, 1.2]) assert.equal(on(x, z), null);
    // the leaf lies along one side of the road, as long as the road is wide; rails go off to where there is room
    const side = [1, -1].filter((k) => on(s * 1.8, k * a.spot.w) === 'a gate'); assert.equal(side.length, 1); assert.equal(on(0, 1.9), 'a gate'); assert.equal(on(0, -1.9), 'a gate'); assert.equal(on(-s * 1.8, side[0] * a.spot.w), null); assert.deepEqual([...a.rails.map((r) => r[1])].sort(), [1, 2]); assert.equal(on(0, -5), 'a gate'); assert.equal(on(0, 5.2), null);
    const P = w.mesh.geometry.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), y = P.getY(i) - x * 0.1; if (Math.abs(x) < 20 && Math.abs(z) < 1.5) assert.fail(`something on the road at ${x}, ${z}`); if (Math.abs(x) < 20) assert.ok(y > -0.45 && y < 1.5, `${y} m over the ground`); } assert.equal(w.on(0, 0), true, 'nothing grows in it'); w.dispose();
  }
});
