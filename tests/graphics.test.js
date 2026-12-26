// Custom graphics (src/graphics.js): each row changes its own part and nothing else, and a ready mix taken row by row is that mix to the last number.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BRIGHT, FIELDS, FOV, GROUPS, Pace, ROWS, TIERS, cleanMix, markOf, mixOf, partsFrom, qualityFrom, sameWorld, tierOf } from '../src/graphics.js';
import { QUALITY } from '../src/world.js';
import { Post } from '../src/post.js';
import { VIEW, baseFov } from '../src/scene.js';
import { effectiveQuality } from '../src/gpu.js';
import { slotsFor } from '../src/birds.js';

test('Low, Medium and High taken row by row are what they always were', () => {
  for (const t of TIERS) {
    const q = qualityFrom(mixOf(t), QUALITY), was = { ...QUALITY[t] }; assert.equal(q.samples, t === 'low' ? 0 : 4); delete q.samples; assert.deepEqual({ ...q, post: !!q.post, ao: !!q.ao }, { ...was, post: !!was.post, ao: !!was.ao }, t); assert.equal(tierOf(mixOf(t)), t); assert.equal(markOf(mixOf(t)), t);
    const p = partsFrom(mixOf(t)); for (const k of ['plants', 'towns', 'life', 'weather', 'shade', 'trees']) assert.equal(p[k], t, k); assert.deepEqual([p.glow, p.beams, p.limit, p.fov, p.bright], [true, true, 0, 0, 1]);
  }
  const all = new Set(Object.values(FIELDS).flat()); for (const t of TIERS) for (const k of Object.keys(QUALITY[t])) assert.ok(all.has(k) || ['shadows', 'shade', 'dpr', 'sharp', 'post', 'ao'].includes(k), `${k} belongs to no row: Custom would lose it`);
});
test('a row changes its own part only, and every option of every row changes something', () => {
  for (const t of TIERS) for (const r of ROWS) {
    const seen = new Set(), base = mixOf(t); assert.ok(r.opts.some(([v]) => v === base[r.k]), `${r.k} of ${t} can be shown`);
    for (const [v] of r.opts) { const g = { ...base, [r.k]: v }, q = qualityFrom(g, QUALITY), p = partsFrom(g); seen.add(JSON.stringify([q, p])); for (const [row, keys] of Object.entries(FIELDS)) if (row !== r.k) for (const k of keys) assert.deepEqual(q[k], QUALITY[t][k], `${r.k} ${v} changed ${k}`); }
    assert.equal(seen.size, r.opts.length, `${r.k}: an option that does nothing`);
  }
});
test('the pass over the frame is there when something needs it, and only then', () => {
  const low = mixOf('low'), on = (o) => !!qualityFrom({ ...low, ...o }, QUALITY).post; assert.equal(on({}), false); for (const o of [{ smooth: '2' }, { ao: '1' }, { blur: '1' }]) assert.equal(on(o), true); assert.equal(on({ glow: '0' }), false); assert.equal(on({ trees: 'high' }), false);
  const q = qualityFrom({ ...mixOf('high'), res: '75' }, QUALITY); assert.equal(q.res, 0.75); assert.equal('res' in qualityFrom(mixOf('high'), QUALITY), false);
});
test('what was stored is made whole: junk, an older list, a value from a later version', () => {
  assert.deepEqual(cleanMix(undefined, 'low'), mixOf('low')); assert.deepEqual(cleanMix('x', 'high'), mixOf('high')); assert.deepEqual(cleanMix({ base: 'nope', trees: 'ultra', plants: 'low', smooth: 2, evil: '<b>' }, 'medium'), { ...mixOf('medium'), plants: 'low', smooth: '2' });
  assert.equal(effectiveQuality('custom', { touch: false, cores: 8 }), 'high', 'an older version of the game takes Auto for it');
});
test('what needs the place built again, and what does not', () => {
  const m = mixOf('medium'); for (const r of ROWS) { const other = r.opts.find(([v]) => v !== m[r.k])[0]; assert.equal(sameWorld(m, { ...m, [r.k]: other }), !r.later, r.k); } for (const k of Object.keys(FIELDS)) assert.ok(ROWS.find((r) => r.k === k).later, `${k} is built into the world`);
  assert.notEqual(markOf({ ...m, trees: 'low' }), markOf({ ...m, trees: 'high' }));
});
test('a frame limit keeps to it on any screen, without a stutter', () => {
  for (const [hz, limit, want] of [[120, 60, 60], [60, 30, 30], [90, 60, 60], [144, 30, 30], [60, 60, 60], [120, 0, 120], [48, 60, 48]]) { const p = new Pace(); let n = 0, last = 0, most = 0; for (let i = 0; i < hz * 20; i++) { const t = 1000 + i * 1000 / hz + (i % 3) * 0.4; if (p.go(t, limit)) { n++; if (last) most = Math.max(most, t - last); last = t; } } assert.ok(Math.abs(n / 20 - want) <= want * 0.03, `${hz} Hz held at ${limit}: ${n / 20}`); assert.ok(most <= 1000 / want + 1000 / hz + 2, `${hz}/${limit}: ${most} ms`); }
  const p = new Pace(); p.go(0, 30); assert.equal(p.go(5000, 30), true); assert.equal(p.go(5010, 30), false, 'after a pause it does not catch up');
});
test('field of view, brightness, birds', () => {
  const [a, b] = [baseFov(0.46), baseFov(1.78)]; VIEW.FOV = FOV.wide; assert.ok(baseFov(0.46) === a + 10 && baseFov(1.78) === b + 10); VIEW.FOV = FOV.narrow; assert.ok(baseFov(0.46) === a - 8); VIEW.FOV = 0; assert.equal(baseFov(0.46), a); assert.ok(BRIGHT.dark < 1 && BRIGHT.normal === 1 && BRIGHT.bright > 1); assert.deepEqual(slotsFor('none', 'day'), [0, 0, 0]);
});
test('the words fit a phone, and name no key and no kind of device', () => { for (const r of [...ROWS, ...GROUPS]) { assert.ok(r.name.length <= 22, r.name); if (r.hint) assert.ok(r.hint.length <= 72 && !/\b(key|click|mouse|computer|phone|desktop)\b/i.test(r.hint), r.hint); } });
