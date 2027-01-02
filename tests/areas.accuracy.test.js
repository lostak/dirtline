// The mountains by part of the world: every one in the part it lies in, the nearest part first, nothing lost.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AREAS, areaOf, homeArea, byArea } from '../src/areas.js';
import { FEATURED } from '../src/spots.js';

const at = (id) => areaOf(FEATURED.find((s) => s.id === id)).id;
test('every mountain is in the part its address names', () => {
  const BY = [[/New Zealand|Australia|Tasmania/, 'south'], [/Japan|South Africa/, 'world'], [/Colorado$/, 'colorado'], [/British Columbia|BC$|Canada|Quebec|Québec/, 'canada'], [/Utah|Wyoming|Idaho|Montana|New Mexico|Arizona/, 'west'], [/California|Washington|Oregon/, 'pacific'],
    [/Vermont|Massachusetts|New Hampshire|Maine|New York|New Jersey|Virginia|Carolina|Arkansas|Michigan|Minnesota|Pennsylvania|Tennessee/, 'east'], [/Austria|Switzerland|Slovenia/, 'alps'], [/Scottish|Germany|Andorra|Liguria|Scotland|Wales|England|Ireland|Spain|Norway|Sweden|Finland|Czech|Poland/, 'europe']];
  let n = 0; for (const s of FEATURED) { const w = BY.find(([r]) => r.test(s.place)); if (!w) continue; n++; assert.equal(areaOf(s).id, w[1], `${s.name}, ${s.place}`); }
  assert.ok(n > FEATURED.length * 0.8, `${n} of ${FEATURED.length} have an address that says it`);
});
test('the ones whose address leaves it open', () => { assert.equal(at('golden'), 'colorado'); assert.equal(at('chatel'), 'alps'); assert.equal(at('fortwilliam'), 'europe'); assert.equal(at('stellenbosch'), 'world'); });
test('no part is empty, and no mountain is lost or listed twice, whatever the home', () => {
  for (const home of [null, ...AREAS.map((a) => a.id)]) { const L = byArea(FEATURED, home); assert.equal(L.length, AREAS.length); assert.deepEqual(L.flatMap((a) => a.spots.map((s) => s.id)).sort(), FEATURED.map((s) => s.id).sort()); assert.equal(L[0].id, home || 'colorado'); }
});
test('the nearest parts come first', () => {
  const o = (h) => byArea(FEATURED, h).map((a) => a.id);
  assert.deepEqual(o('colorado').slice(0, 3), ['colorado', 'west', 'pacific']); assert.deepEqual(o('alps').slice(0, 2), ['alps', 'europe']); assert.deepEqual(o('europe').slice(0, 2), ['europe', 'alps']); assert.equal(o('south')[1], 'world'); assert.equal(o('colorado').at(-1), 'south');
});
test('new ones lead their part, the rest keep their order', () => {
  const S = ['a', 'b', 'c'].map((id) => ({ id, place: 'X, Colorado', lat: 39, lon: -106 })); assert.deepEqual(byArea(S, null, (s) => s.id === 'b')[0].spots.map((s) => s.id), ['b', 'a', 'c']);
});
test('the clock says where home is', () => {
  for (const [z, a] of [['America/Denver', 'colorado'], ['US/Mountain', 'colorado'], ['America/Vancouver', 'canada'], ['America/Los_Angeles', 'pacific'], ['America/Boise', 'west'], ['America/New_York', 'east'], ['America/Chicago', 'east'], ['Europe/Zurich', 'alps'], ['Europe/London', 'europe'], ['Pacific/Auckland', 'south'], ['Australia/Hobart', 'south'], ['Asia/Tokyo', 'world'], ['Africa/Johannesburg', 'world'], ['UTC', null], ['', null], [undefined, null]]) assert.equal(homeArea(z), a, z);
});
