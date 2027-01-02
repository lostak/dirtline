// The tiles of the Riders panel (src/doings.js): all there once, each says what it is in a line that fits, and when one can't be had it says why, truly
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DOINGS, TABS, doingsHtml, tabOf, whyNot } from '../src/doings.js';

const src = readFileSync(new URL('../src/together.js', import.meta.url), 'utf8'), html = doingsHtml(), all = { joined: true, alone: false, crew: true, route: true, night: false, other: null };
test('every tile is there once, in one of the tabs, with a line, a picture that can be drawn, and something that happens on a tap', () => {
  assert.equal(new Set(DOINGS.map((d) => d[0])).size, DOINGS.length); assert.deepEqual([...html.matchAll(/class="do" id="(\w+)"/g)].map((m) => m[1]).sort(), DOINGS.map((d) => d[0]).sort());
  for (const [id, tab, name, line, long, pic] of DOINGS) {
    assert.ok(TABS.some((t) => t[0] === tab)); assert.equal(tabOf(id), tab); assert.ok(name.length <= 15 && line.length >= 12 && line.length <= 44, `${name}: ${line}`); assert.ok(long.length > line.length); assert.ok(src.includes(`$('${id}').onclick`) || src.includes(`['${id}', '`), id);
    assert.match(pic, /^M[\d\sMLHVCSAQZmlhvcsaqz.,-]+$/); for (const n of pic.match(/M[\d.]+[ ,][\d.]+/g)) for (const v of n.slice(1).split(/[ ,]/)) assert.ok(+v >= 1 && +v <= 23, `${id} ${n}`);
  }
  for (const [k] of TABS) assert.ok(DOINGS.filter((d) => d[1] === k).length >= 4); assert.ok(!/—|undefined|NaN/.test(html));
});
test('why not: nothing is in the way with friends in a crew beside a trail; alone only what needs somebody waits, and it says for what', () => {
  for (const [id] of DOINGS) assert.equal(whyNot(id, all), null, id); const no = (o) => Object.fromEntries(DOINGS.map(([id]) => [id, whyNot(id, { ...all, ...o })]).filter((r) => r[1]));
  assert.deepEqual(no({ alone: true, crew: false }), { crewRelay: 'With a friend near you', crewNight: 'With a friend near you', crewFox: 'With a friend near you', crewHide: 'With a friend near you', crewBike: 'With a friend near you', crewPhoto: 'In a private crew', crewNote: 'In a private crew' });
  assert.deepEqual(no({ route: false }), { crewGroupGo: 'Ride near a trail first', crewFair: 'Ride near a trail first', crewEnduro: 'Ride near a trail first', crewRelay: 'Ride near a trail first' }); assert.deepEqual(Object.keys(no({ alone: true })), ['crewRelay', 'crewNight', 'crewFox', 'crewHide', 'crewBike', 'crewPhoto']);
  const on = no({ other: 'trick jam' }); assert.equal(Object.keys(on).length, 9); assert.ok(Object.values(on).every((w) => w === 'After the trick jam')); const night = no({ night: true, other: 'relay' }); assert.equal(night.crewFox, 'After the game night'); assert.equal(night.crewNight, 'After the relay');
  const off = no({ joined: false, alone: true }); assert.equal(off.crewFox, 'Connecting…'); for (const id of ['crewJam', 'crewShow', 'crewSlalom', 'crewDash', 'crewBag', 'crewPump', 'crewFire']) assert.equal(off[id], undefined, `${id} you can do on your own`);
});
