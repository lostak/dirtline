// The way on after a run (src/onward.js): a trail you have not ridden, as hard as suits you, near by; then medals; then the next map.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nextMap, nextTrail, suits } from '../src/onward.js';
import { parseArea } from '../src/trails.js';
import { makeFrame } from '../src/geo.js';
import { FUN, funArea } from '../src/funmaps.js';

const T = (name, diff, x = 0, o = {}) => ({ name, diff, kind: 'mtb', len: 1500, gravity: true, pts: [{ x, z: 0 }, { x, z: 1000 }], ...o }), no = () => false, none = () => 0, go = (r, all, o = {}) => nextTrail(r, all, { ridden: no, medalOf: none, ...o });
test('a grade up after a good clean run, the same after a bad day, a grade down after crashes without a medal, and never off the scale', () => {
  assert.equal(suits(1, 3, 0), 2); assert.equal(suits(1, 2, 1), 1); assert.equal(suits(1, 1, 0), 1); assert.equal(suits(1, 0, 3), 0); assert.equal(suits(0, 0, 5), 0); assert.equal(suits(4, 3, 0), 4); assert.equal(suits(-1, 1, 0), 1);
  const r = T('A', 1), all = [r, T('Green', 0), T('Blue', 1, 100), T('Black', 2)]; assert.equal(go(r, all, { medal: 1 }).route.name, 'Blue'); assert.equal(go(r, all, { medal: 3 }).route.name, 'Black'); assert.equal(go(r, all, { medal: 0, falls: 4 }).route.name, 'Green');
});
test('not the trail itself or a piece of it, no link, no nameless one, no ski run, and the near one before the far one', () => {
  const r = T('A', 1), all = [r, T('A', 1, 5), T('Link', 1, 0, { len: 120 }), T('', 1), T('Piste', 1, 0, { kind: 'run' }), T('Far', 1, 6000), T('Near', 1, 300)]; const n = go(r, all); assert.deepEqual([n.route.name, n.why], ['Near', 'new']); assert.equal(go(r, all.slice(0, 5)), null);
  const foot = T('Foot', 1, 0, { pts: [{ x: 0, z: 1050 }, { x: 0, z: 2000 }] }); assert.equal(go(r, [r, T('Side', 1, 900), foot]).route.name, 'Foot', 'one that goes on from the finish is near'); assert.equal(go(r, [r, T('Path', 1, 0, { gravity: false }), T('Flow', 1, 600)]).route.name, 'Flow');
});
test('with all of them ridden: the medal that is furthest from gold, and nothing once all are gold', () => {
  const r = T('A', 1), B = T('B', 1), C = T('C', 2), m = { A: 3, B: 2, C: 1 }, got = go(r, [r, B, C], { ridden: () => true, medalOf: (t) => m[t.name] }); assert.deepEqual([got.route.name, got.why], ['C', 'medal']); assert.equal(go(r, [r, B, C], { ridden: () => true, medalOf: () => 3 }), null);
});
test('the made-up maps lead through all their trails, each once, and then to the next map, until there is none', () => {
  for (const map of FUN) { const all = parseArea(funArea(map).elements, makeFrame(map.lat, map.lon)).trails.filter((t) => t.kind === 'mtb' && t.name), done = new Set(); let r = all.find((t) => t.name === map.trail); assert.ok(r, map.id); for (let i = 0; i < all.length; i++) { done.add(r.name); const n = nextTrail(r, all, { medal: 1, ridden: (t) => done.has(t.name), medalOf: () => 1 }); if (done.size === new Set(all.filter((t) => t.len >= 250).map((t) => t.name)).size) { assert.equal(n.why, 'medal'); break; } assert.ok(n.why === 'new' && !done.has(n.route.name)); r = n.route; } }
  const seen = new Set([FUN[0].id]); let at = FUN[0]; for (let i = 1; i < FUN.length; i++) { at = nextMap(FUN, at.id, (m) => seen.has(m.id)); assert.ok(at && !seen.has(at.id)); seen.add(at.id); } assert.equal(nextMap(FUN, at.id, (m) => seen.has(m.id)), null); assert.equal(nextMap(FUN, 'whistler', no), null);
});
test('on the card it is the first thing, and has a key of its own', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'); assert.ok(html.indexOf('id="resOn"') < html.indexOf('id="resChallenge"')); assert.ok(main.includes("code === 'KeyO' && shownCard()"));
});
