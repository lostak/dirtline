// One sky for a crew (src/crewsky.js): everybody ends up under the same light and season, whoever changes what when
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OneSky, cleanSky, skyWords, skyLine, LIGHTS, SEASONS } from '../src/crewsky.js';
import { Crew } from '../src/crew.js';

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
test('it knows every light and season one can pick, and refuses anything else off the wire', () => {
  const of = (k) => [...page.match(new RegExp(`data-set="${k}">(.*?)</div>`))[1].matchAll(/data-v="(\w+)"/g)].map((m) => m[1]); assert.deepEqual(of('light').sort(), Object.keys(LIGHTS).sort()); assert.deepEqual(of('season').sort(), Object.keys(SEASONS).sort());
  const ok = { l: 'rain', s: 'winter', v: 3, b: 'ann' }; assert.deepEqual(cleanSky({ ...ok, type: 'sky', n: 540, x: 1 }), ok);
  for (const bad of [null, {}, { ...ok, l: 'constructor' }, { ...ok, l: 'x' }, { ...ok, s: 'spring' }, { ...ok, v: 0 }, { ...ok, v: 1.5 }, { ...ok, v: 1e9 }, { ...ok, b: '' }, { ...ok, b: 'x'.repeat(65) }, { ...ok, l: ['day'] }]) assert.equal(cleanSky(bad), null);
});
test('the last change wins; two at the same moment, and late ones in any order, end the same for everybody', () => {
  const A = new OneSky(), B = new OneSky(), C = new OneSky(), a1 = A.pick('day', 'summer', 'ann'); assert.equal(A.pick('day', 'summer', 'ann'), null, 'no news'); assert.deepEqual(B.hear(a1), { l: true, s: true }); C.hear(a1); assert.equal(B.hear(a1), null);
  const a2 = A.pick('rain', 'summer', 'ann'), b2 = B.pick('night', 'summer', 'ben'); A.hear(b2); B.hear(a2); for (const m of [b2, a2, a1]) C.hear(m); assert.deepEqual(A.now, B.now); assert.deepEqual(A.now, C.now);
  const c3 = C.pick(C.now.l, 'winter', 'cy'); assert.deepEqual(A.hear(c3), { l: false, s: true }); assert.equal(A.now.s, 'winter'); assert.equal(A.pick('x', 'winter', 'ann'), null);
  assert.equal(skyWords('Cy', c3, { l: false, s: true }), 'Cy changed the season for the crew: Winter'); assert.equal(skyWords('Cy', c3, { l: true, s: true }), `Cy changed the sky for the crew: ${LIGHTS[c3.l]}, Winter`); assert.match(skyLine(c3), /winter\. Anyone/);
});
test('one rider tells a newcomer: whoever set it, or when they have left the first of those there', () => {
  const S = new OneSky(); assert.equal(S.tells('ann', ['ben']), false, 'nothing to tell'); S.hear({ l: 'day', s: 'live', v: 1, b: 'cy' });
  const tellers = (here) => here.filter((me) => S.tells(me, here.filter((id) => id !== me))); assert.deepEqual(tellers(['ann', 'ben', 'cy']), ['cy']); assert.deepEqual(tellers(['ben', 'ann']), ['ann']); assert.deepEqual(tellers(['zed']), ['zed']);
});
test('in a crew: a pick goes out, is heard by a crew only, a newcomer is told, and it is gone with the crew', async () => {
  const heard = {}, sent = {}, make = (id, crew) => { heard[id] = []; sent[id] = []; const c = new Crew(() => ({ send() {}, close() {}, on() {} }), { id, name: id, frame: 'orange', jersey: 'red' }, { clock: () => 1e6, onChange: (k, d) => { if (k === 'sky') heard[id].push(d); } }); c.crew = crew; c.send = (m, to) => sent[id].push([m, to]); return c; };
  const a = make('ann', 'ABCDEF'), b = make('ben', 'ABCDEF'), p = make('pub', null), peer = (id, name) => ({ id, name, interp: { latest: null }, main: true }); a.peers.set('ben', peer('ben', 'Ben')); b.peers.set('ann', peer('ann', 'Ann')); p.peers.set('ann', peer('ann', 'Ann'));
  assert.equal(p.pickSky('rain', 'summer'), false); assert.equal(a.pickSky('rain', 'summer'), true); assert.equal(a.pickSky('rain', 'summer'), false); assert.equal(sent.ann.length, 1); const m = { ...sent.ann[0][0], n: 171 }; assert.ok(!('n' in sent.ann[0][0]), 'n is the network\'s own number');
  b.receive(m, 'ann'); p.receive(m, 'ann'); assert.equal(heard.ben.length, 1); assert.equal(heard.ben[0].name, 'Ann'); assert.deepEqual(b.sky.now, a.sky.now); assert.equal(heard.pub.length, 0); assert.equal(p.sky.now, null);
  a.tellSky('cy'); b.tellSky('cy'); assert.equal(sent.ann.length, 2); assert.equal(sent.ann[1][1], 'cy'); assert.equal(sent.ben.length, 0); a.peers.clear(); b.peers.clear(); b.tellSky('cy'); assert.equal(sent.ben.length, 1, 'Ann has left');
  b.switchTo = async () => {}; await b.setCrew('ABCDEF', 1, 1); assert.ok(b.sky.now); await b.setCrew(null, 1, 1); assert.equal(b.sky.now, null); assert.equal(heard.ben.at(-1), null);
});
test('the page rides under the crew\'s sky and keeps your own choice for after', () => {
  assert.equal((main.match(/settings\.light\b/g) || []).length, 2, 'only skySet and mySky read your own'); assert.equal((main.match(/settings\.season\b/g) || []).length, 2); assert.match(main, /crewSky: '1'/); assert.ok(page.includes('data-set="crewSky"'));
});
test('a newcomer who is in the room before they can hear is told once more', () => {
  const jobs = [], sent = [], told = [], c = new Crew(() => ({ send() {}, close() {}, on() {} }), { id: 'ann', name: 'Ann', frame: 'orange', jersey: 'red' }, { clock: () => 1e6, onChange: (k, d) => { if (k === 'newcomer') told.push(d); } }); c.send = (m, to) => sent.push([m.type, to]); c.later = (f) => jobs.push(f);
  c.greet('cy'); assert.equal(jobs.length, 0, 'strangers are told nothing'); c.crew = 'ABCDEF'; c.peers.set('cy', { id: 'cy', name: 'Cy', interp: { latest: null } }); c.pickSky('rain', 'winter'); sent.length = 0; c.greet('cy'); assert.deepEqual([sent, told], [[['sky', 'cy']], ['cy']]);
  jobs[0](); assert.equal(sent.length, 2); assert.equal(told.length, 2); c.greet('cy'); c.peers.clear(); jobs[1](); assert.equal(sent.length, 3, 'gone meanwhile');
});
test('a friend who rode beside you and then joins your crew is told its sky, though you knew them already', () => {
  const sent = [], t = {}, c = new Crew(() => t, { id: 'ann', name: 'Ann', frame: 'orange', jersey: 'red' }, { clock: () => 1e6, mesh: false }); c.send = (m, to) => sent.push([m.type, to]); c.later = () => {}; c.t = t; c.crew = 'ABCDEF'; c.room = 'crew-ABCDEF';
  // heard over the direct link they still have, before they are in the crew's room: what goes out now is lost on them
  c.receive({ type: 's', d: [] }, 'ben'); c.peers.set('ben', { id: 'ben', name: 'Rider', interp: { latest: null }, unlisted: true, recv: 1e6 }); c.pickSky('rain', 'winter'); const skies = () => sent.filter((m) => m[0] === 'sky'); assert.deepEqual(skies(), [['sky', undefined]]);
  const ben = { id: 'ben', name: 'Ben' }; c.syncPeers([ben], t); assert.deepEqual(skies(), [['sky', undefined], ['sky', 'ben']]); c.syncPeers([ben], t); c.syncPeers([ben, { id: 'cy', name: 'Cy' }], t); assert.deepEqual(skies().slice(2), [['sky', 'cy']], 'once each');
  // among strangers nobody is greeted
  sent.length = 0; c.crew = null; c.peers.clear(); c.syncPeers([ben], t); assert.equal(skies().length, 0);
});
