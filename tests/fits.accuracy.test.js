// Saved setups, follows (progress.js) and you-vs-them + head to head (riderpage.js): numbers and merge rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Progress, GEAR, mergePresets, mergeFollows, cleanFit, PRESET_N, FOLLOW_MAX, levelOf } from '../src/progress.js';
import { cardFrom, compareCards, COMPARE, compareHTML, followingHTML } from '../src/riderpage.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };
const free = (k) => GEAR[k].find((g) => g.free).id;
const locked = (k) => GEAR[k].find((g) => !g.free && g.level > 5);

test('a saved setup stores real gear only and plans which pieces go on', () => {
  const p = new Progress(mem());
  const kit = { frame: free('frame'), jersey: free('jersey'), helmet: free('helmet'), rims: free('rims') };
  assert.ok(p.savePreset(2, { ...kit, jersey: 'not-a-jersey', bogus: 'x' }, 10));
  assert.deepEqual(p.preset(2).ids, { frame: kit.frame, helmet: kit.helmet, rims: kit.rims });
  assert.equal(p.preset(0), null); assert.equal(p.presets.length, 3);
  assert.equal(p.matchPreset(kit), 2, 'a setup matches when every saved piece is on');
  assert.equal(p.matchPreset({ ...kit, frame: GEAR.frame.find((g) => g.id !== kit.frame).id }), -1);
  p.savePreset(0, { frame: locked('frame').id, rims: kit.rims }, 11);
  const plan = p.presetPlan(0);
  assert.deepEqual(plan.put, [['rims', kit.rims]]); assert.deepEqual(plan.locked, [['frame', locked('frame').id]]);
  assert.equal(p.savePreset(PRESET_N, kit), false); assert.equal(p.savePreset(0, { frame: 'nope' }), false);
});

test('setups survive a save and reload, merge slot by slot, clears win when newer', () => {
  const st = mem(), p = new Progress(st);
  p.savePreset(1, { frame: free('frame') }, 50); p.save(true);
  const q = new Progress(st);
  assert.deepEqual(q.preset(1), { ids: { frame: free('frame') }, t: 50 });
  q.merge({ presets: [{ ids: { rims: free('rims') }, t: 5 }, { ids: null, t: 60 }] });
  assert.deepEqual(q.preset(0).ids, { rims: free('rims') }); assert.equal(q.preset(1), null, 'a later clear wins');
  q.merge({ presets: [null, { ids: { helmet: free('helmet') }, t: 40 }] });
  assert.equal(q.preset(1), null, 'an older save does not undo the clear');
  assert.deepEqual(mergePresets([], null), []); assert.equal(cleanFit({}), null);
  assert.ok(q.clearPreset(0, 70)); assert.equal(q.clearPreset(0, 71), false);
});

test('follows: case-insensitive, newest wins between devices, capped at 100', () => {
  const p = new Progress(mem());
  assert.ok(p.follow('Rad Rider', true, 100)); assert.equal(p.follow('rad rider', true, 101), false);
  assert.equal(p.follow('<b>', true, 102), false); assert.equal(p.follow('ab', true, 102), false);
  assert.ok(p.follow('Zed', true, 103)); assert.deepEqual(p.following(), ['Zed', 'Rad Rider']);
  assert.ok(p.follow('RAD RIDER', false, 104)); assert.deepEqual(p.following(), ['Zed']);
  p.merge({ follows: [{ n: 'Rad Rider', t: 100 }] }); assert.deepEqual(p.following(), ['Zed'], 'stale follow from another device stays unfollowed');
  p.merge({ follows: [{ n: 'Rad Rider', t: 999 }] }); assert.deepEqual(p.following(), ['Rad Rider', 'Zed']);
  const many = mergeFollows(Array.from({ length: 120 }, (_, i) => ({ n: `rider${i}`, t: i })));
  assert.equal(many.length, FOLLOW_MAX); assert.equal(many[0].n, 'rider119');
});

test('the public card never carries setups or follows', () => {
  const p = new Progress(mem()); p.savePreset(0, { frame: free('frame') }); p.follow('Somebody');
  const c = cardFrom(p);
  assert.equal('presets' in c, false); assert.equal('follows' in c, false);
});

test('you vs them: higher wins, bars scale to the leader, trail head-to-heads by name', () => {
  const me = cardFrom({ stats: { topSpeed: 20, dist: 50000, bigAir: 1.2 }, trails: 30, places: 4, medals: { gold: 3, silver: 1 }, unlocked: ['first-run'], pbs: [{ name: 'A-Line', secs: 80.5 }, { name: 'Dirt Merchant', secs: 120 }, { name: 'Unnamed trail', secs: 9 }] });
  const them = cardFrom({ stats: { topSpeed: 25, dist: 50000 }, trails: 12, places: 9, medals: { gold: 1, bronze: 4 }, pbs: [{ name: 'a-line', secs: 82 }, { name: 'Crank It', secs: 60 }, { name: 'Dirt Merchant', secs: 118.25 }, { name: 'Unnamed trail', secs: 8 }] });
  const c = compareCards(me, them, false);
  const row = (l) => c.rows.find((r) => r.label === l);
  assert.equal(c.rows.length, COMPARE.length);
  assert.deepEqual([row('Top speed').fa, row('Top speed').fb, row('Top speed').win, row('Top speed').pa], ['72 km/h', '90 km/h', 'them', 80]);
  assert.equal(row('Distance').win, 'tie');
  assert.deepEqual([row('Trails ridden').win, row('Places').win, row('Gold medals').win], ['me', 'them', 'me']);
  assert.deepEqual([row('Trail medals').a, row('Trail medals').b], [4, 5]);
  assert.equal(row('Level').a, levelOf(row('XP').a).level);
  assert.deepEqual(c.trails.map((t) => [t.name, t.fa, t.fb, t.gap, t.win]), [['a-line', '1:20.50', '1:22.00', '−1.50 s', 'me'], ['Dirt Merchant', '2:00.00', '1:58.25', '+1.75 s', 'them']], 'unnamed trails and unshared ones are left out');
  assert.equal(c.me + c.them + c.ties, COMPARE.length + c.trails.length);
  assert.equal(compareCards(me, them, true).rows.find((r) => r.label === 'Top speed').fa, '45 mph');
  const html = compareHTML(c, 'Big <Al>');
  assert.match(html, /You vs Big &lt;Al&gt;/); assert.match(html, /You're 1\.50 s faster/); assert.match(html, /Big &lt;Al&gt; is 1\.75 s faster/);
  assert.match(followingHTML(['Zed']), /data-rider="Zed"/);
});
