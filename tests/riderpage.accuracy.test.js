// Rider profile page (src/riderpage.js): exact numbers, the same XP as the game, no trail or place
// lists in the public card, and local personal bests read right.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Progress, xpFrom, levelOf } from '../src/progress.js';
import { cardFrom, profileModel, profileHTML, localBests, routeName, titleFor, fmtDist, fmtVert, fmtSpeed, fmtDur, fmtRun, parseRiderParam, riderLink } from '../src/riderpage.js';

const mem = (init = {}) => { const m = new Map(Object.entries(init)); return { get length() { return m.size; }, key: (i) => [...m.keys()][i], getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

function rider() {
  const p = new Progress(mem());
  Object.assign(p.stats, { dist: 182000, vert: 21400, air: 640, bigAir: 2.84, topSpeed: 19.7, runs: 64, perfects: 30, flips: 12, spins: 9, whips: 22, lifts: 31, bests: 14, daily: 5, groupRuns: 2, groupWins: 1 });
  for (const t of 'abcdefghijk') p.trails.add(t);
  for (const t of ['p1', 'p2', 'p3', 'p4']) p.places.add(t);
  p.medals = { a: 3, b: 3, c: 2, d: 1 };
  p.unlocked = { runs1: 1, trails1: 1, vert1: 1 };
  p.dailyDays = new Set(['2026-12-17', '2026-12-18']);
  return p;
}

test('the card carries counts, never the trail or place lists, and gives the same XP as the game', () => {
  const p = rider(), c = cardFrom(p);
  assert.equal(c.trails, 11); assert.equal(c.places, 4); assert.equal(c.daily, 2);
  assert.deepEqual(c.medals, { gold: 2, silver: 1, bronze: 1 });
  assert.ok(!JSON.stringify(c).includes('"p1"'), 'place keys leak');
  assert.equal(xpFrom({ stats: c.stats, trails: c.trails, places: c.places, medals: c.medals, unlocked: c.unlocked }), p.xp);
  // a server card (plain object) reads the same
  const s = cardFrom({ stats: p.stats, unlocked: Object.keys(p.unlocked), trails: 11, places: 4, daily: 2, medals: { gold: 2, silver: 1, bronze: 1 } });
  assert.equal(profileModel(s).xp, p.xp);
});

test('profile numbers are exact, metric and imperial', () => {
  const p = rider(), m = profileModel({ ...cardFrom(p), gear: { frame: 'pink' } }, { name: 'Gnar Bear' });
  const L = levelOf(p.xp);
  assert.equal(m.level, L.level); assert.equal(m.into, L.into); assert.equal(m.title, titleFor(L.level));
  const S = Object.fromEntries(m.stats), R = Object.fromEntries(m.records);
  assert.equal(S.Distance, '182 km'); assert.equal(S.Descended, '21,400 m'); assert.equal(S.Airtime, '10:40');
  assert.equal(S['Trails ridden'], '11'); assert.equal(S['Group runs'], '2 · 1 won');
  assert.equal(R['Top speed'], '71 km/h'); assert.equal(R['Biggest air'], '2.8 s'); assert.equal(R['Gold medals'], '2'); assert.equal(R['Trail medals'], '4');
  assert.equal(m.gear.frame.name, 'Hot pink'); assert.equal(m.gear.jersey.name, 'Blue');   // unknown/missing ids fall back to the first
  const im = profileModel(cardFrom(p), {}, true);
  assert.equal(Object.fromEntries(im.stats).Distance, '113 mi'); assert.equal(Object.fromEntries(im.stats).Descended, '70,213 ft');
  assert.equal(Object.fromEntries(im.records)['Top speed'], '44 mph');
});

test('local personal bests: one row per trail (fastest), newest first, names from the route key', () => {
  const st = mem({
    'dirtline:best:50.1,-122.9:mtb:a-line': JSON.stringify({ time: 142.37, at: 100 }),
    'dirtline:best:pinkey:mtb:a-line': JSON.stringify({ time: 150, at: 300 }),          // old pin-keyed copy, slower
    'dirtline:best:50.1,-122.9:mtb:dirt merchant': JSON.stringify({ time: 201.9, at: 200 }),
    'dirtline:best:x:mtb:broken': 'not json',
    'dirtline:progress': '{}',
  });
  const b = localBests(st);
  assert.deepEqual(b.map((r) => [r.name, r.secs]), [['Dirt merchant', 201.9], ['A-line', 142.37]]);
  assert.equal(routeName('mtb:way123'), 'Unnamed trail'); assert.equal(routeName('ski:the face'), 'The face');
});

test('formatters, titles and links', () => {
  assert.equal(fmtRun(142.37), '2:22.37'); assert.equal(fmtRun(59.5), '0:59.50');
  assert.equal(fmtDur(3725), '1 h 02 m'); assert.equal(fmtDist(1609.34, true), '1.0 mi'); assert.equal(fmtVert(10, true), '33 ft'); assert.equal(fmtSpeed(10), '36 km/h');
  assert.equal(titleFor(1), 'Rookie'); assert.equal(titleFor(12), 'Shredder'); assert.equal(titleFor(99), 'Legend');
  assert.equal(parseRiderParam('?rider=Gnar%20Bear'), 'Gnar Bear'); assert.equal(parseRiderParam('?rider=ab'), null); assert.equal(parseRiderParam('?at=1,2'), null);
  assert.equal(riderLink('https://lostak.github.io/dirtline/?at=1,2&n=X#m', 'Gnar Bear'), 'https://lostak.github.io/dirtline/?rider=Gnar%20Bear');
});

test('the page escapes names and lists every trail best', () => {
  const html = profileHTML(profileModel({ ...cardFrom(null), pbs: [{ name: '<b>A</b>', secs: 61.2, at: 1 }] }, { name: '<img src=x>' }));
  assert.ok(!html.includes('<img src=x>')); assert.ok(html.includes('&lt;b&gt;A&lt;/b&gt;')); assert.ok(html.includes('1:01.20'));
});
