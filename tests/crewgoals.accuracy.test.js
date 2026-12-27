// Crew goals (src/crewgoals.js): the same three for everybody that day, measured rightly on the crew's sums, reached once
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GOALS, CREW, goalsOf, standing, farWords, CrewGoals } from '../src/crewgoals.js';
import { SUMS, NONE } from '../src/crewday.js';
import { Progress, ACH, GEAR } from '../src/progress.js';

const f = { len: (m) => `${(m / 1000).toFixed(1)} km`, alt: (m) => `${m} m`, near: (m) => `${m.toFixed(1)} m`, speed: (v) => `${Math.round(v * 3.6)} km/h` };
const row = (id, o, more = {}) => ({ id, sums: o && { ...NONE(), ...o }, you: id === 'me', ...more }), of = (id) => GOALS.find((g) => g.id === id);
const box = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('three different goals a day, two for the crew and one for each rider; every one comes up, and the day alone decides', () => {
  const n = new Map(); for (let i = 0; i < 400; i++) { const day = new Date(Date.UTC(2026, 11, 1) + i * 864e5).toISOString().slice(0, 10), G = goalsOf(day); assert.equal(new Set(G).size, 3); assert.ok(G[0].per && G[1].per && G[2].each); assert.deepEqual(goalsOf(day), G); for (const g of G) n.set(g.id, (n.get(g.id) || 0) + 1); }
  for (const g of GOALS) { assert.ok(n.get(g.id) > 60, `${g.id} ${n.get(g.id)}`); assert.ok(SUMS.some(([k]) => k === g.k)); }
});
test('a goal between you grows with the crew up to six, adds everybody up, those who left too, and is reached to the metre', () => {
  const g = of('dist'), a = standing(g, [row('me', { dist: 2500 }), row('b', { dist: 1500 })]); assert.deepEqual([a.goal, a.at, a.share.toFixed(3), a.done], [6437.376, 4000, '0.621', false]);
  assert.equal(standing(g, [row('me', { dist: 2500 }), row('b', { dist: 3937 })]).done, false); assert.equal(standing(g, [row('me', { dist: 2500 }), row('b', { dist: 3938 }, { here: false })]).done, true);
  assert.equal(standing(g, Array.from({ length: 8 }, (_, i) => row('r' + i, { dist: 10 }))).goal, 3218.688 * CREW.MOST); assert.equal(standing(g, [row('me', { dist: 9e5 })]).done, false, 'not on your own'); assert.equal(standing(g, [row('me', { dist: 3000 }), row('b', null)]).at, 3000);
});
test('what everybody has to do waits for everybody who is here, and for nobody who has left', () => {
  const g = of('fly'), hi = { fly: 76 }, lo = { fly: 75 }; assert.deepEqual(((s) => [s.at, s.of, s.done])(standing(g, [row('me', hi), row('b', lo)])), [1, 2, false]); assert.equal(standing(g, [row('me', hi), row('b', hi)]).done, true);
  assert.equal(standing(g, [row('me', hi), row('b', hi), row('c', null)]).done, false, 'one whose sums have not come'); assert.equal(standing(g, [row('me', hi), row('b', hi), row('c', lo, { here: false })]).done, true); assert.equal(standing(g, [row('me', hi), row('b', lo, { here: false })]).done, false, 'alone');
});
test('reached once a day: told once, known after a reload, the size it had is kept, and gone the day after', () => {
  let t = Date.UTC(2026, 11, 27, 9); const store = box(), make = () => new CrewGoals({ store, now: () => new Date(t) }), G = make(), all = { dist: 9e4, down: 9000, pts: 90000, gaps: 90, fly: 300, top: 200, man: 900 }, rows = [row('me', all), row('b', all)];
  assert.deepEqual(G.look(null), []); const got = G.look(rows); assert.equal(got.length, 3); assert.ok(G.all); assert.deepEqual(G.look(rows), []); assert.deepEqual(make().look(rows), []); assert.ok(make().all);
  const later = make().list([row('me', {}), row('b', {}), row('c', {})]); for (const [i, s] of later.entries()) assert.ok(s.done && s.share === 1 && s.goal === got[i].goal);
  // past midnight what was done before does not count again towards what you do between you
  t += 864e5; const next = G.list(rows); for (const s of next) if (s.g.per) assert.deepEqual([s.at, s.done], [0, false]); const g = next[0].g, more = [row('me', { ...all, [g.k]: all[g.k] + 7 }), rows[1]]; assert.equal(G.list(more)[0].at, 7);
  const broken = box(); broken.setItem(CREW.KEY, '{"day":'); assert.equal(new CrewGoals({ store: broken }).done.size, 0);
});
test('the words are in the reader\'s units, short, and name no key', () => {
  const s = standing(of('dist'), [row('me', { dist: 2500 }), row('b', { dist: 1500 })]); assert.equal(of('dist').words(s.goal, f), 'Ride 6.4 km together'); assert.equal(farWords(of('dist'), s, f), '4.0 km of 6.4 km'); assert.equal(of('fly').words(76, f), 'Everyone flies 7.6 m'); assert.equal(of('top').words(110, f), 'Everyone reaches 40 km/h'); assert.equal(of('man').words(150, f), 'Everyone holds a manual for 1.5 s');
  assert.equal(farWords(of('fly'), standing(of('fly'), [row('me', { fly: 90 }), row('b', {})]), f), '1 of 2 riders'); for (const g of GOALS) assert.ok(g.words(g.each || g.per * 6, f).length < 44 && !/press|key|click/i.test(g.words(g.each || g.per * 6, f)));
});
test('they count for your own page: two things to earn, and a jersey', () => {
  const p = new Progress(); let got = p.crewGoal(); assert.ok(got.some((x) => x.id === 'goals1' || (x.ach && x.ach.id === 'goals1') || JSON.stringify(x).includes('goals1') || JSON.stringify(x).includes('Team player'))); for (let i = 0; i < 14; i++) got = p.crewGoal(); assert.equal(p.stats.crewGoals, 15); assert.ok(ACH.some((a) => a.id === 'goals2' && a.goal === 15)); assert.equal(GEAR.jersey.find((j) => j.unlock === 'goals2').id, 'coral');
  const m = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'); assert.match(m, /goal: \(\) => award\(progress\.crewGoal\(\)\)/);
});
