// Trails you draw yourself (src/drawn.js, src/relief.js): the line, what is said of it, its code, and what is built from it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRAWN, STYLES, SAYS, Sketchbook, codeOf, decodeTrail, encodeTrail, every, fewer, hereOf, isDrawn, joined, laid, lengthOf, nameOf, survey, toneOf, wayOf } from '../src/drawn.js';
import { RELIEF, contours, fallLines, heightsOf, shadeOf, shades, stepAt } from '../src/relief.js';
import { makeFrame, closestOnSeg, rng } from '../src/geo.js';
import { parseArea, planFeatures } from '../src/trails.js';
import { mergeRoutes, listRoutes, gradeOf } from '../src/runs.js';
import { cleanDrawn, Crew, TRAIL_MS } from '../src/crew.js';

const slope = (g) => (x, z) => 1000 - g * z, at = (height, o = {}) => ({ height, house: () => false, wet: () => false, edge: 6300, ...o });
const off = (p, L) => { let d = Infinity; for (let i = 1; i < L.length; i++) d = Math.min(d, Math.sqrt(closestOnSeg(p.x, p.z, L[i - 1].x, L[i - 1].z, L[i].x, L[i].z).d2)); return d; };
const snake = (n = 400, len = 1200, w = 60, k = 5) => Array.from({ length: n }, (_, i) => ({ x: w * Math.sin(i / n * Math.PI * 2 * k), z: len * i / n }));
const straight = (L, n = 60) => Array.from({ length: n + 1 }, (_, i) => ({ x: 0, z: L * i / n }));

test('a trembling finger draws a smooth trail that goes where it was drawn, ends and all', () => {
  const r = rng(7), want = snake(), raw = want.map((p) => ({ x: p.x + (r() - 0.5) * 5, z: p.z + (r() - 0.5) * 5 })), L = laid(raw, 8);
  assert.deepEqual([L[0], L[L.length - 1]], [raw[0], raw[raw.length - 1]].map(({ x, z }) => ({ x, z })));
  const worst = Math.max(...L.slice(5, -5).map((p) => off(p, want))); assert.ok(worst < 4, `off by ${worst.toFixed(2)} m`);
  const turn = (P) => { let m = 0; const Q = every(P, 6); for (let i = 3; i < Q.length - 3; i++) { const a = Math.atan2(Q[i].z - Q[i - 1].z, Q[i].x - Q[i - 1].x), b = Math.atan2(Q[i + 1].z - Q[i].z, Q[i + 1].x - Q[i].x); m = Math.max(m, Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)))); } return m; };
  assert.ok(turn(L) < 0.62 && turn(L) < turn(raw) * 0.6, `kinks: ${turn(raw).toFixed(2)} became ${turn(L).toFixed(2)}`);
  assert.ok(Math.abs(lengthOf(L) - lengthOf(want)) < lengthOf(want) * 0.03);
});
test('points every so many metres, and as few as the line needs', () => {
  const P = snake(), E = every(P, 5); for (let i = 2; i < E.length; i++) assert.ok(Math.abs(Math.hypot(E[i].x - E[i - 1].x, E[i].z - E[i - 1].z) - 5) < 0.4);
  const F = fewer(P, 0.6); assert.ok(F.length < P.length / 3, `${F.length} of ${P.length}`); assert.ok(Math.max(...P.map((p) => off(p, F))) <= 0.6 + 1e-9); assert.equal(fewer(straight(500), 0.6).length, 2);
});
test('a second stroke goes on from the end it starts nearer to', () => {
  const a = straight(200), b = straight(100).map((p) => ({ x: p.x, z: p.z + 205 })), c = straight(100).map((p) => ({ x: p.x, z: -5 - p.z }));
  assert.equal(joined(a, b).at(-1).z, 305); assert.equal(joined(a, b)[0].z, 0); assert.equal(joined(a, c)[0].z, -105); assert.equal(joined(a, c).at(-1).z, 200); assert.equal(joined([], a), a); assert.equal(joined(a, []), a);
});
test('what is said of a line is true of it', () => {
  const s = survey(straight(800), at(slope(0.12))); assert.ok(Math.abs(s.len - 800) < 1e-6 && Math.abs(s.drop - 96) < 1e-6 && s.climb === 0 && Math.abs(s.steep - 0.12) < 1e-9); assert.equal(s.grade, gradeOf(12 + 3.6)); assert.deepEqual([s.bad, s.note, s.down], ['', '', true]);
  const up = survey([...straight(800)].reverse(), at(slope(0.12))); assert.equal(up.down, false); assert.ok(Math.abs(up.drop - 96) < 1e-6, 'drawn from the bottom: the same way down');
  const hump = survey(straight(800), at((x, z) => 1000 - 0.1 * z + (z > 300 && z < 500 ? 40 * Math.sin((z - 300) / 200 * Math.PI) : 0))); assert.ok(hump.climb > 25 && hump.climb < 36, `${hump.climb}`); assert.equal(hump.note, 'climb');
  assert.equal(survey(straight(800), at(slope(0.01))).note, 'flat'); assert.equal(survey(straight(800), at(slope(0.7))).note, 'steep'); assert.ok(survey(straight(800), at(slope(0.4))).grade > survey(straight(800), at(slope(0.05))).grade);
  const bad = (P, o, h = slope(0.1)) => survey(P, at(h, o)); assert.equal(bad(straight(100)).bad, 'short'); assert.equal(bad(straight(4200, 300)).bad, 'long'); assert.equal(bad(straight(800), { edge: 700 }).bad, 'edge');
  const w = bad(straight(800), { wet: (x, z) => z > 400 && z < 440 }); assert.equal(w.bad, 'wet'); assert.ok(w.where.z >= 400 && w.where.z < 406, 'and where'); assert.equal(bad(straight(800), { house: (x, z) => z > 200 && z < 212 }).bad, 'house', 'no house slips through between two looks');
  const far = bad(straight(800), {}, (x, z) => (z > 600 ? NaN : 1000 - z)); assert.deepEqual([far.known, far.bad], [false, 'far']); for (const k of ['short', 'long', 'edge', 'house', 'wet', 'far', 'climb', 'flat', 'steep']) assert.ok(SAYS[k].length > 10, k);
});
test('the colours tell the way down from the way up', () => {
  const h = (x, z) => (z < 200 ? -0.1 * z : z < 400 ? -20 + 0.1 * (z - 200) : z < 600 ? 0 : -0.5 * (z - 600)), P = straight(800, 160), T = toneOf(P, h), of = (z) => T[Math.round(z / 5)];
  assert.deepEqual([of(100), of(300), of(500), of(700)], ['down', 'up', 'flat', 'steep']); assert.equal(toneOf([...P].reverse(), h, false)[100], 'up'); assert.equal(toneOf(P, () => NaN)[3], 'steep');
});

const FR = makeFrame(50.1, -122.95), draw = (P, o = {}) => codeOf(P, { name: 'Snake Pit', style: 0, grade: 2, down: true, ...o }, FR);
test('the code brings the same line to anybody, to within a metre, and is short enough for a link', () => {
  const P = laid(snake(600, 2400, 70, 12), 8), code = draw(P), t = decodeTrail(code); assert.match(code, /^[\w-]+$/); assert.ok(code.length < 1300, `${code.length} letters for ${Math.round(lengthOf(P))} m`);
  assert.deepEqual([t.name, t.style, t.grade], ['Snake Pit', 0, 2]); const Q = t.pts.map((g) => FR.toLocal(g.lat, g.lon)); assert.ok(Math.max(...P.map((p) => off(p, Q))) < 1.2); assert.ok(Math.abs(lengthOf(Q) - lengthOf(P)) < lengthOf(P) * 0.01);
  assert.deepEqual(decodeTrail(encodeTrail(t)), t, 'and again, from what came out'); const up = decodeTrail(draw([...P].reverse(), { down: false })); assert.equal(up.id, t.id, 'drawn from the bottom up it is the same trail');
  const wild = laid(Array.from({ length: 700 }, (_, i) => ({ x: 14 * Math.sin(i / 3.1) + i / 2, z: i * 1.5 + 12 * Math.cos(i / 2.7) })), 2); assert.ok(decodeTrail(draw(wild)).pts.length <= DRAWN.POINTS);
});
test('it is known by where it runs and what is on it, not by its name', () => {
  const P = snake(), a = decodeTrail(draw(P)); assert.equal(decodeTrail(draw(P, { name: 'Other' })).id, a.id); assert.notEqual(decodeTrail(draw(P, { style: 1 })).id, a.id); assert.notEqual(decodeTrail(draw(snake(400, 1201))).id, a.id);
  const ids = new Set(Array.from({ length: 300 }, (_, i) => decodeTrail(draw(snake(400, 900 + i))).id)); assert.equal(ids.size, 300);
});
test('a link may hold anything: only a trail comes out', () => {
  const good = draw(snake()); for (const bad of [null, undefined, 5, '', 'AAAA', 'x'.repeat(5000), `${good}!`, `<${good}`, good.slice(0, 14), `A${good.slice(1)}`, 'EAAAAAAAAAAAAAAA', encodeTrail({ name: 'a', style: 3, grade: 0, pts: decodeTrail(good).pts, pieces: [{ k: 40, size: 0, s: 50 }] })]) assert.equal(decodeTrail(bad), null, String(bad).slice(0, 30));
  const r = rng(3), L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'; for (let i = 0; i < 4000; i++) { const s = i % 2 ? good.slice(0, 20 + r() * 40) + Array.from({ length: 30 }, () => L[Math.floor(r() * 64)]).join('') : Array.from({ length: 12 + r() * 100 }, () => L[Math.floor(r() * 64)]).join(''); const t = decodeTrail(s); if (!t) continue; assert.ok(t.pts.length >= 2 && t.pts.every((p) => Math.abs(p.lat) <= 85 && Math.abs(p.lon) <= 180) && STYLES[t.style] && t.name.length <= DRAWN.NAME); }
  assert.equal(nameOf(' <img src=x onerror=1>\u202e\n "hi" & `so` '), 'img src=x onerror=1 hi so'); assert.equal(nameOf(''), 'My trail'); assert.equal(nameOf('Größte Abfahrt 山'), 'Größte Abfahrt 山');
});

const build = (codes, f = FR, h = slope(0.15)) => { const area = parseArea(codes.map((c) => wayOf(decodeTrail(c))), f), F = planFeatures(area.trails), L = listRoutes(mergeRoutes(area.trails), h, () => true); return { area, F, L }; };
test('it becomes a trail like the mapped ones, with what was asked for on it', () => {
  const P = laid(snake(600, 1600, 24, 16), 4), kinds = (style) => { const { F, L } = build([draw(P, { style })]); assert.equal(L.length, 1); assert.equal(L[0].name, 'Snake Pit'); assert.equal(L[0].diff, 2); assert.equal(L[0].diffEst, undefined, 'rated by its slope as drawn, the same for all'); assert.ok(isDrawn(L[0].id)); assert.ok(L[0].pts[0].z < L[0].pts.at(-1).z, 'from the top'); return F; };
  const n = (F, k) => F.filter((f) => f.kind === k), flow = kinds(0), jumps = kinds(1), nat = kinds(2);
  assert.ok(n(flow, 'berm').length >= 12, `a berm in every tight bend: ${n(flow, 'berm').length} of 32`); assert.ok(n(jumps, 'table').length > 5 * Math.max(1, n(jumps, 'roller').length)); const high = (F) => n(F, 'table').reduce((s, f) => s + f.h, 0) / n(F, 'table').length; assert.ok(high(jumps) > high(flow) + 0.4, `${high(jumps)} ${high(flow)}`);
  assert.ok(Math.max(...jumps.map((f) => f.h)) < 2.6); assert.ok(nat.length > 0 && nat.every((f) => f.kind === 'roller' && f.h < 0.5) && nat.length < flow.length / 4, `natural: ${nat.length}, flow: ${flow.length}`);
  const [t] = build([draw(P, { style: 2, name: 'Flow jump dh' })]).area.trails; assert.equal(t.gravity, false, 'what it is called builds nothing'); assert.ok(t.width < 1.5, 'a singletrack'); assert.equal(build([draw(P, { grade: 0, style: 2 })]).area.trails[0].diff, 0);
});
test('two friends who came in from different pins have the same trail', () => {
  const code = draw(laid(snake(), 6)), a = build([code]), f2 = makeFrame(50.108, -122.941), b = build([code], f2); assert.equal(a.F.length, b.F.length); assert.ok(a.F.length > 10);
  for (let i = 0; i < a.F.length; i++) { const p = FR.toGeo(a.F[i].x, a.F[i].z), q = f2.toGeo(b.F[i].x, b.F[i].z); assert.equal(a.F[i].kind, b.F[i].kind); assert.ok(Math.hypot((p.lat - q.lat) * 111000, (p.lon - q.lon) * 71000) < 0.6, `${i}: apart`); assert.ok(Math.abs(a.F[i].h - b.F[i].h) < 0.02); }
});
test('two trails of one name stay two, end to end or not', () => {
  const a = straight(400), b = straight(400).map((p) => ({ x: p.x, z: p.z + 400 })), { L } = build([draw(a), draw(b)]); assert.equal(L.length, 2); assert.equal(new Set(L.map((r) => r.id)).size, 2);
});
test('yours are kept in this browser, and only those of this place come up', () => {
  const m = new Map(), store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }, S = new Sketchbook(store), t = decodeTrail(draw(snake())), u = decodeTrail(codeOf(snake(), { name: 'Far', style: 1, grade: 1, down: true }, makeFrame(46, 7)));
  S.add(t); S.add(u); S.add(t); assert.deepEqual(new Sketchbook(store).all, [t, u]); assert.ok(S.has(t.id) && S.has(`way/${t.id}`)); assert.deepEqual(hereOf(S.all, 50.1, -122.95), [t]); assert.deepEqual(hereOf(S.all, 46.01, 7), [u]); S.drop(`way/${t.id}`); assert.deepEqual(S.all, [u]);
  for (let i = 0; i < DRAWN.KEEP + 5; i++) S.add(decodeTrail(draw(snake(400, 900 + i)))); assert.equal(S.all.length, DRAWN.KEEP); m.set('dirtline:drawn', '{oops'); assert.deepEqual(S.all, []); m.set('dirtline:drawn', '["x",4,null]'); assert.deepEqual(S.all, []);
  const full = new Sketchbook({ getItem: () => null, setItem: () => { throw new Error('full'); } }); assert.equal(full.add(t), false, 'a full store loses the keeping, not the ride');
});
test('your other devices get your trails, and one taken off the mountain stays off', () => {
  const book = (at) => { const m = new Map(), clock = { t: at }, S = new Sketchbook({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }, () => clock.t); return { S, clock, m }; }, wire = (o) => JSON.parse(JSON.stringify(o));
  const phone = book(100), desk = book(100), [a, b, c] = [900, 950, 990].map((x) => decodeTrail(draw(snake(500, x)))); assert.equal(new Set([a.id, b.id, c.id]).size, 3);
  phone.S.add(a); phone.clock.t = 200; phone.S.add(b); desk.clock.t = 150; desk.S.add(c); assert.equal(desk.S.take(wire(phone.S.out())), true); assert.deepEqual(desk.S.all.map((t) => t.id), [b.id, c.id, a.id], 'the newest first'); assert.equal(desk.S.take(wire(phone.S.out())), false, 'nothing new');
  desk.clock.t = 300; desk.S.drop(`way/${a.id}`); assert.equal(phone.S.take(wire(desk.S.out())), true); assert.deepEqual(phone.S.all.map((t) => t.id), [b.id, c.id], 'gone there as well'); assert.equal(desk.S.take(wire({ t: [a.code], log: { [a.id]: 100 } })), false, 'an old copy does not bring it back');
  phone.clock.t = 400; phone.S.add(a); assert.equal(desk.S.take(wire(phone.S.out())), true); assert.ok(desk.S.has(a.id), 'drawn again it is there again');
  const old = book(500); old.m.set('dirtline:drawn', JSON.stringify([a.code])); assert.equal(phone.S.take(wire(old.S.out())), false); assert.equal(old.S.take(wire(phone.S.out())), true); assert.equal(old.S.all.length, 3, 'one from before there was a log');
  for (const bad of [null, 7, {}, { t: 'x' }, { t: [1, '<b>', null], log: { '<b>': 9, [a.id]: 'x' } }, { t: [], log: [1] }]) assert.equal(phone.S.take(bad), false, JSON.stringify(bad)); assert.equal(phone.S.all.length, 3);
});
test('a crew hears of each trail you drew here once, and a public room of none', () => {
  const T = [900, 950].map((x) => decodeTrail(draw(snake(500, x)))), clock = { t: 1e4 }, sent = [], got = [], make = (id, crew, peers) => Object.assign(Object.create(Crew.prototype), { me: { id, name: id }, crew, peers: new Map(peers.map((p) => [p, { id: p, name: p }])), clock: () => clock.t, now: () => clock.t, send: (m) => sent.push(m), onChange: (k, d) => got.push([k, d]) });
  const a = make('ana', 'ABCDEF', ['ben']); assert.equal(a.trail(T[0]), true); assert.equal(a.trail(T[1]), false, 'not both at once'); clock.t += TRAIL_MS; assert.equal(a.trail(T[0]), false, 'he knows'); assert.equal(a.trail(T[1]), true); a.peers.set('cy', { id: 'cy' }); clock.t += TRAIL_MS; assert.equal(a.trail(T[0]), true, 'cy came later'); assert.equal(make('ana', '', ['ben']).trail(T[0]), false); assert.equal(make('ana', 'ABCDEF', []).trail(T[0]), false);
  assert.deepEqual(sent.map((m) => [m.type, m.w]), [['trail', T[0].code], ['trail', T[1].code], ['trail', T[0].code]]);
});

test('a call to ride tells the trail along, and nothing but a code gets through', () => {
  const code = draw(snake()); assert.equal(cleanDrawn(code), code); for (const bad of ['', 'short', '<b>'.repeat(9), 7, null, {}, 'a'.repeat(3000)]) assert.equal(cleanDrawn(bad), '');
  const sent = [], me = Object.create(Crew.prototype); Object.assign(me, { me: { id: 'a', name: 'A' }, now: () => 1000, clock: () => 1000, send: (m) => sent.push(m), onChange() {} }); me.callGroup('way/x', 'Snake Pit', undefined, null, null, null, code); assert.equal(sent[0].w, code); assert.equal(me.heardGroup(sent[0], 'way/x', 2000, 'A', 'a', false).drawn, code); assert.equal(me.heardGroup({ ...sent[0], w: '<x>' }, 'way/x', 2000, 'A', 'a', false).drawn, '');
});

test('the map\'s height lines lie at their heights, its arrows point down, its light comes from the top left', () => {
  const f = (x, z) => 500 - 0.2 * z + 30 * Math.sin(x / 90) * Math.cos(z / 70), cell = 10, nx = 80, nz = 90, h = heightsOf(f, -400, -300, cell, nx, nz); let n = 0, bold = 0, L = 0;
  contours(h, nx, nz, -400, -300, cell, 10, (a, b, c, d, strong) => { n++; const v = f(a, b), k = Math.round(v / 10); assert.ok(Math.abs(v - k * 10) < 0.6, `${v}`); assert.ok(Math.abs(f(c, d) - k * 10) < 0.6); assert.equal(strong, k % 5 === 0); bold += strong; L += Math.hypot(c - a, d - b); }); assert.ok(n > 500 && bold > 50 && L > 8000, `${n} pieces, ${Math.round(L)} m`);
  let m = 0; fallLines(h, nx, nz, -400, -300, cell, 6, (x, z, dx, dz, g) => { m++; assert.ok(f(x + dx * 5, z + dz * 5) < f(x, z)); assert.ok(Math.abs(Math.hypot(dx, dz) - 1) < 1e-6 && g > 0.03); }); assert.ok(m > 100); fallLines(new Float32Array(400), 20, 20, 0, 0, 10, 4, () => assert.fail('nothing is down on the flat'));
  assert.equal(shadeOf(0, 0), 0); assert.ok(shadeOf(0.4, 0) > 0.1, 'a slope that faces the left is lit'); assert.ok(shadeOf(-0.4, 0) < -0.1 && shadeOf(0, 0.4) > 0.1 && shadeOf(0, -0.4) < -0.1);
  const px = shades(heightsOf((x) => (x > 50 ? NaN : x), 0, 0, 10, 10, 4), 10, 4, 10, new Uint8ClampedArray(160)); assert.equal(px[4 * 8 + 3], 0, 'nothing where the ground is not known'); assert.ok(px[4 * 2 + 3] > 0 && px[4 * 2] === 255);
  for (const s of [0.04, 0.1, 0.25, 0.5, 1, 4]) { const e = stepAt(s); assert.ok(RELIEF.STEPS.includes(e) && (e === 200 || e / 0.3 * s >= RELIEF.APART)); }
});
