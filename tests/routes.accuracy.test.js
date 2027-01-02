// Trails without a name of their own: they go by the bike route they are part of, or by the lift they start at, and are there to be picked (Jan 2 2027)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseArea, routesOf, areaQuery, isLine, isRidden, riddenNames, KNOWN } from '../src/trails.js';
import { mergeRoutes, listable, liftName, NAMELESS } from '../src/runs.js';
import { dailyRoute, LATE } from '../src/daily.js';
import { cupStages } from '../src/cup.js';
import { makeFrame, unpackPark } from '../src/geo.js';
import { giveWays, slim } from '../scripts/bake-spots.mjs';

const frame = makeFrame(46, 7), geo = (pts) => pts.map(([x, z]) => frame.toGeo(x, z)), way = (id, pts, tags = {}) => ({ type: 'way', id, tags: { highway: 'path', ...tags }, geometry: geo(pts) }), rel = (id, ways, tags) => ({ type: 'relation', id, tags: { route: 'mtb', ...tags }, ways });
const read = (els) => { const a = parseArea(els, frame); return { ...a, routes: mergeRoutes(a.trails, 4, a.lifts) }; }, by = (R, name) => R.find((r) => r.name === name);

test('the query asks for the ways a route runs over (out body), and for ways with their shape', () => {
  const q = areaQuery(46, 7, 5000); assert.match(q, /\);out geom tags qt 25000;\s*relation\["route"="mtb"\]\(around:5000,46\.00000,7\.00000\);out body qt \d+;$/); assert.equal(q.split('relation[').length, 2);
});
test('a path without a name goes by its route; one with its own name keeps it; a forest road and a path closed to bikes stay what they were', () => {
  const els = [way(1, [[0, 0], [0, 200]]), way(2, [[0, 200], [0, 400]]), way(3, [[500, 0], [500, 400]], { name: 'Old Path' }), way(4, [[900, 0], [900, 400]], { highway: 'track' }), way(5, [[1300, 0], [1300, 400]], { bicycle: 'no' }), rel(90, [1, 2, 3, 4, 5], { name: 'Piste des écureuils', 'mtb:type': 'downhill', 'mtb:scale:imba': '1' })];
  const { trails, routes } = read(els), t = (id) => trails.find((q) => q.id === `way/${id}`); assert.deepEqual([t(1).name, t(1).kind, t(1).diff, t(1).gravity, t(1).via], ['Piste des écureuils', 'mtb', 0, true, true]); assert.deepEqual([t(3).name, t(3).kind, t(3).via], ['Old Path', 'mtb', undefined]); assert.deepEqual([t(4).name, t(4).kind], ['', 'track']); assert.equal(t(5), undefined);
  const r = by(routes, 'Piste des écureuils'); assert.ok(Math.abs(r.len - 400) < 1); assert.equal(r.parts, 2); assert.equal(r.via, true); assert.ok(listable(r));
});
test('of several routes over one path the downhill piste names it, then the shorter one, whatever order they come in', () => {
  const R = [rel(1, [7, 8, 9], { name: 'Alpine Bike' }), rel(2, [7, 8], { name: 'Valley Tour' }), rel(3, [7, 8, 9, 10, 11], { name: 'La Canyon', 'mtb:type': 'downhill' }), rel(4, [8], { ref: '12' })];
  for (const L of [R, R.slice().reverse()]) { const of = routesOf(L); assert.equal(of.get(7).tags.name, 'La Canyon'); assert.equal(routesOf(L.filter((r) => r.id !== 3)).get(7).tags.name, 'Valley Tour'); assert.equal(routesOf(L.filter((r) => r.id !== 3)).get(8).tags.name, 'Valley Tour', 'a name before a number'); }
  assert.equal(routesOf([{ type: 'relation', id: 5, tags: { route: 'mtb', name: 'X' }, members: [{ type: 'way', ref: 3 }, { type: 'node', ref: 4 }] }]).size, 1, 'as Overpass says it, too');
});
test('a route in pieces: the longest has the name, the others a number, and none takes a name that is there', () => {
  const { routes } = read([way(1, [[0, 0], [0, 200]]), way(2, [[300, 0], [300, 500]]), way(3, [[600, 0], [600, 300]]), way(4, [[900, 0], [900, 50]]), way(5, [[1200, 0], [1200, 600]], { name: 'Rosta', 'mtb:scale': '1' }), rel(9, [1, 2, 3, 4], { name: 'Rosta' })]);
  const got = Object.fromEntries(routes.filter(listable).map((r) => [r.name, Math.round(r.len)])); assert.deepEqual(got, { Rosta: 600, 'Rosta 2': 500, 'Rosta 3': 300, 'Rosta 4': 200 }); assert.equal(by(routes, 'Rosta').via, undefined);
});
test('bike trails nobody named: whole lines, straight on where trails part, called after the lift they start at', () => {
  const mtb = { 'mtb:scale': '2' }, lift = { type: 'way', id: 50, tags: { aerialway: 'chair_lift', name: 'Nyon' }, geometry: geo([[0, 900], [20, -10]]) };
  const els = [way(3, [[0, 200], [120, 260]], mtb), way(1, [[0, 0], [0, 200]], mtb), way(2, [[0, 200], [5, 500]], mtb), way(4, [[2000, 0], [2000, 400]], mtb), way(5, [[2500, 0], [2500, 100]], mtb), way(6, [[3000, 0], [3000, 900]], { ...mtb, highway: 'track' }), lift];
  const { routes } = read(els), N = routes.filter((r) => r.nameless); assert.deepEqual(N.map((r) => [r.name, Math.round(r.len), r.id]), [['Nyon trail 1', 500, 'way/1'], ['Trail 1', 400, 'way/4']]); assert.ok(NAMELESS.LEN > 250);
  assert.deepEqual(read(els.slice().reverse()).routes.filter((r) => r.nameless).map((r) => r.name), ['Nyon trail 1', 'Trail 1'], 'in whatever order the map sends them');
});
test('the daily and the cup never fall on one of them, so what is planned stays', () => {
  const r = (name, o = {}) => ({ id: name, name, kind: 'mtb', len: 900, drop: 200, diff: 1, ...o }), own = ['A', 'B', 'C', 'D'].map((n) => r(n)), more = [...own, r('Nyon trail 1', { nameless: true }), r('Tour', { via: true })];
  for (let d = 1; d < 29; d++) { const k = `2027-02-${String(d).padStart(2, '0')}`; assert.equal(dailyRoute(k, more).name, dailyRoute(k, own).name); assert.deepEqual(cupStages(k, more).map((q) => q.name), cupStages(k, own).map((q) => q.name)); } assert.equal(dailyRoute('2027-02-01', more.slice(4)), null);
});
test('a park\'s file keeps which of its own ways a route runs over, and no more', () => {
  const s = slim({ elements: [{ type: 'way', id: 1, tags: { highway: 'path' }, geometry: geo([[0, 0], [0, 200]]) }, { type: 'relation', id: 2, tags: { route: 'mtb', name: 'T', network: 'x' }, members: [{ type: 'way', ref: 1 }, { type: 'way', ref: 77 }, { type: 'node', ref: 5 }] }, { type: 'relation', id: 3, tags: { route: 'mtb', name: 'Elsewhere' }, members: [{ type: 'way', ref: 78 }] }] });
  assert.deepEqual(s.elements.filter((e) => e.type === 'relation'), [{ type: 'relation', id: 2, tags: { route: 'mtb', name: 'T' }, ways: [1] }]); assert.equal(read(s.elements).trails[0].name, 'T');
});
test('the parks of the Alps have trails to pick: Les Gets, Livigno, Lenzerheide, Winterberg', () => {
  for (const [id, km] of [['morzine', 35], ['livigno', 70], ['lenzerheide', 80], ['winterberg', 30]]) { const j = unpackPark(JSON.parse(readFileSync(new URL(`../data/trails/${id}.json`, import.meta.url), 'utf8'))), a = parseArea(j.elements, makeFrame(j.lat, j.lon)), R = mergeRoutes(a.trails, 4, a.lifts).filter((r) => r.kind === 'mtb' && listable(r)), have = R.reduce((s, r) => s + r.len, 0) / 1000; assert.ok(have > km, `${id} ${have.toFixed(0)} km`); const names = R.filter((r) => r.via || r.nameless).map((r) => r.name); assert.equal(new Set(names).size, names.length, `${id}: every one has a name of its own`); assert.ok(names.every(Boolean)); }
});

test('a trail goes by its lift\'s name as one says it, whatever else the map wrote there', () => {
  for (const [map, said] of [['Carosello 3000 II (12)', 'Carosello 3000 II'], ['7 (Versant du Midi)', 'Versant du Midi'], ['1a (Tapis Magique)', 'Tapis Magique'], ['13 - Nordhanglift', 'Nordhanglift'], ['Shedhorn 4 - High Speed', 'Shedhorn 4'], ['Talstation Brembergkopf 2', 'Brembergkopf 2'], ['Golden Eagle Express Lower Station', 'Golden Eagle Express'], ['Highlands Gondola Upper Lift House', 'Highlands Gondola'], ['Revelation Gondola - Upper', 'Revelation Gondola'],
    ['Rothorn 2', 'Rothorn 2'], ['Mont Chéry', 'Mont Chéry'], ['Prati di Gaggia - Paganella 2', 'Prati di Gaggia - Paganella 2'], ['12er Express', '12er Express'], ['Chair 25', 'Chair 25'], ['(3)', '(3)']]) assert.equal(liftName(map), said);
});

test('the routes\' ways can be added to a file that is there, and no way on the map changes', () => {
  const ways = [way(1, [[0, 0], [0, 400]]), way(2, [[50, 0], [50, 400]])], park = { elements: [...ways, { type: 'relation', id: 5, tags: { route: 'mtb', name: 'A' } }, { type: 'relation', id: 6, tags: { route: 'mtb', name: 'B' } }, { type: 'relation', id: 7, tags: { route: 'mtb', name: 'C' } }] }, was = JSON.stringify(ways);
  assert.equal(giveWays(park, new Map([[5, { id: 5, members: [{ type: 'way', ref: 2 }, { type: 'node', ref: 1 }, { type: 'way', ref: 99 }] }], [6, { id: 6, members: [{ type: 'way', ref: 98 }] }]])), 2);
  assert.deepEqual(park.elements.filter((e) => e.type === 'relation').map((e) => [e.id, e.ways]), [[5, [2]], [7, undefined]], 'one with none of its ways here goes, one not answered for waits'); assert.equal(JSON.stringify(park.elements.slice(0, 2)), was);
});

test('a bike park\'s line the map has as a cycle path is a bike trail; the cycle paths of towns and valleys are not', () => {
  const c = (t) => ({ highway: 'cycleway', ...t });
  // as they stand on the map: Leogang, Winterberg, Schladming, Glentress
  for (const [n, t] of [['Voltage Line', { access: 'no', bicycle: 'designated' }], ['Bongo Bongo', { bicycle: 'designated', foot: 'no' }], ['Mini Shred Line', {}], ['Fairy Trail', { bicycle: 'designated', surface: 'ground', foot: 'no', oneway: 'yes' }], ['Worldcup Downhill', { oneway: 'yes' }], ['Plan B', { access: 'no', bicycle: 'designated', surface: 'unpaved', oneway: 'yes' }], ['X', { bicycle: 'customers' }]]) assert.ok(isLine(c(t), n), n);
  for (const [n, t] of [['Poison Creek Trail', { surface: 'paved', bicycle: 'designated' }], ['Farm Trail', { surface: 'asphalt', oneway: 'yes' }], ['Park City Trail', { bicycle: 'designated', surface: 'unpaved', foot: 'designated' }], ['Olympic Parkway Trail', { bicycle: 'designated' }], ['Flow', { bicycle: 'no' }], ['Linear Park', {}]]) assert.ok(!isLine(c(t), n), n);
  assert.ok(!isLine({ highway: 'path', oneway: 'yes' }, 'Line'), 'a path goes by the rules it had');
  const R = read([way(1, [[0, 0], [0, 900]], { highway: 'cycleway', name: 'Voltage Line', access: 'no', bicycle: 'designated' }), way(2, [[90, 0], [90, 900]], { highway: 'cycleway', name: 'Valley Path', bicycle: 'designated' }), way(3, [[200, 0], [200, 900]], { name: 'Old One', 'mtb:scale': '1' })]).routes;
  assert.deepEqual([by(R, 'Voltage Line').kind, by(R, 'Voltage Line').late, by(R, 'Valley Path').kind, by(R, 'Old One').late], ['mtb', true, 'path', undefined]);
  // the days that were planned keep their trail; from LATE on they all have their turn
  for (const r of R) r.fall = 90; const days = (from, n) => Array.from({ length: n }, (_, i) => new Date(Date.parse(from) + i * 864e5).toISOString().slice(0, 10)), on = (d) => new Set(d.map((k) => dailyRoute(k, R).name));
  assert.deepEqual([...on(days('2026-12-01', 36))], ['Old One']); assert.equal(days('2026-12-01', 36).at(-1) < LATE, true); assert.deepEqual([...on(days(LATE, 40))].sort(), ['Old One', 'Voltage Line']);
  for (const tag of ['"oneway"="yes"', '"foot"="no"', '"access"~', '"bicycle"="customers"']) assert.ok(areaQuery(46, 7, 5000).includes(`way["highway"="cycleway"][${tag}`), tag);
});

// Jan 2 2027: whole parks were footpaths to the game, because the map says no more of their trails than a name, or that bikes may go there
test('a path with a name that bikes may ride is a bike trail; town paths, ski tracks, closed and nameless ones are not', () => {
  const yes = [{ bicycle: 'yes', surface: 'ground' }, { bicycle: 'permissive' }, { bicycle: 'yes', surface: 'dirt', oneway: 'yes' }], no = [{}, { bicycle: 'no' }, { bicycle: 'yes', surface: 'asphalt' }, { bicycle: 'yes', surface: 'fine_gravel' }, { bicycle: 'yes', access: 'private' }, { bicycle: 'yes', 'piste:type': 'nordic' }];
  for (const g of yes) assert.equal(isRidden({ highway: 'path', name: 'Squirrel Gap', ...g }), true, JSON.stringify(g)); for (const g of no) assert.equal(isRidden({ highway: 'path', name: 'Squirrel Gap', ...g }), false, JSON.stringify(g));
  assert.equal(isRidden({ highway: 'path', bicycle: 'yes' }), false); assert.equal(isRidden({ highway: 'track', name: 'Forest Road', bicycle: 'yes' }), false); assert.equal(isRidden({ highway: 'path', name: 'Panorama Mountain Bike Loop' }), true); assert.equal(isRidden({ highway: 'path', name: 'Panorama Dome Trail' }), false);
});
test('such a trail is one over its bridges and the pieces the map says less of; it takes what its bike route says; rated ones stay as they were', () => {
  const els = [way(1, [[0, 0], [0, 200]], { name: 'Avery Creek', bicycle: 'yes', surface: 'ground' }), way(2, [[0, 200], [0, 210]], { name: 'Avery Creek', bridge: 'yes', surface: 'wood' }), way(3, [[0, 210], [0, 500]], { name: 'Avery Creek' }), way(4, [[500, 0], [500, 400]], { name: 'Ohn Line', surface: 'ground' }), way(5, [[900, 0], [900, 400]], { name: 'Summit Walk' }), way(6, [[1300, 0], [1300, 400]], { name: 'Old One', bicycle: 'yes', 'mtb:scale': '2' }), rel(9, [4], { name: 'Ohn Line', 'mtb:type': 'downhill', 'mtb:scale': '1' })];
  const { routes, trails } = read(els), r = (n) => by(routes, n); assert.ok(Math.abs(r('Avery Creek').len - 500) < 1); assert.deepEqual([r('Avery Creek').kind, r('Avery Creek').parts, r('Avery Creek').late], ['mtb', 3, true]);
  assert.deepEqual([r('Ohn Line').kind, r('Ohn Line').diff, r('Ohn Line').gravity, r('Ohn Line').late], ['mtb', 1, true, true]); assert.equal(r('Summit Walk').kind, 'path'); assert.deepEqual([r('Old One').kind, r('Old One').diff, r('Old One').late], ['mtb', 2, undefined]); assert.equal(trails.find((t) => t.id === 'way/4').via, undefined, 'its own name');
});
test('the bike parks the map only has names of: each list holds near its park and nowhere else', () => {
  for (const k of KNOWN) { const here = riddenNames([], k.lat, k.lon), far = riddenNames([], k.lat + k.km / 111 + 0.1, k.lon); assert.equal(here.size, k.of.reduce((n, [a]) => n + a.length, 0)); assert.equal(far.size, 0); }
});
test('the parks that were footpaths have their trails: Silver Star, Pisgah, Kicking Horse, Highland', () => {
  const park = (id) => { const j = unpackPark(JSON.parse(readFileSync(new URL(`../data/trails/${id}.json`, import.meta.url), 'utf8'))); return { j, R: mergeRoutes(parseArea(j.elements, makeFrame(j.lat, j.lon)).trails).filter(listable) }; };
  for (const [id, names, km] of [['silverstar', ['Jedi Mind Trick', 'Pipe Dream', 'Shazam', 'Snake Pit', 'Super Star'], 60], ['pisgah', ['Black Mountain Trail', 'Squirrel Gap', 'Bennet Gap', 'Avery Creek'], 100], ['kickinghorse', ["Devil's Disco", 'Arm Pumper', 'Lippy Punk'], 40], ['highland', ['Ye North trail', 'Pass the Buck'], 18], ['soelden', ['Ohn Line (6007)', 'Hupfar Line'], 75]]) {
    const { j, R } = park(id), mtb = R.filter((r) => r.kind === 'mtb'); for (const n of names) { const r = mtb.find((q) => q.name === n); assert.ok(r, `${id} ${n}`); assert.ok(Number.isFinite(j.drops[r.id]), `${n} has its drop`); } const sum = mtb.reduce((a, r) => a + r.len, 0) / 1000; assert.ok(sum > km, `${id} ${sum}`); }
  const S = park('silverstar').R.filter((r) => r.kind === 'mtb'), g = (n) => S.find((r) => r.name === n); assert.deepEqual([g('Challenger').diff, g('Jedi Mind Trick').diff, g('Pipe Dream').diff], [0, 1, 2]); assert.ok(g('Pipe Dream').gravity);
});
