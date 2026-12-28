// Moor and tussock (src/kin.js MOORS, src/groundcover.js MOOR): in cool, wet uplands the photo's brown open ground is moor grass and heather, not bare earth and gravel
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { moorAt, MOORS, bloomsAt } from '../src/kin.js';
import { MOOR, MOOR_U, moored, coverOf, COVER_MAP, COVER_PARS, HAY, hayShare, hayed } from '../src/groundcover.js';
import { STAND } from '../src/grass.js';
import { HILL_MAP } from '../src/hillside.js';

const lin = (h) => [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }), lum = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, at = (h, k) => moored(coverOf(...lin(h)), lum(lin(h)), k);
test('where it is: the Highlands, Wales, Norway and Queenstown, not the Alps, Utah or Whistler', () => {
  for (const [lat, lon] of [[56.845, -5.005], [51.7, -3.4], [61.4, 8.8], [-45.03, 168.65]]) assert.ok(moorAt(lat, lon)[3] >= 0.7, `${lat}, ${lon}`);
  for (const [lat, lon] of [[46.2, 6.8], [38.6, -109.5], [50.1, -122.95], [-42.9, 147.2], [37.8, -119]]) assert.equal(moorAt(lat, lon)[3], 0, `${lat}, ${lon}`);
  for (const b of MOORS) { const l = lum(b[4]); assert.ok(l > 0.94 && l < 1.1, `as bright as the photo has the ground: ${l.toFixed(2)}`); assert.ok(b[4][0] >= b[4][1] * 0.97 && b[4][2] < b[4][1] * 0.65, 'straw to olive'); }
  assert.ok(bloomsAt(56.8, -5)[1][1] > bloomsAt(56.8, -5)[0][1] * 3, 'far more heather than gorse');
});
test('the brown ground there is mostly moor grass; a gravel road, a car park and green grass stay what they are; elsewhere nothing changes', () => {
  for (const h of ['#82786b', '#6f5e4c', '#8f7f69']) { const w = at(h, 0.92); assert.ok(w.moor > 0.75, `${h}: ${JSON.stringify(w)}`); assert.ok(Math.abs(w.moor + w.veg + w.stone + w.soil + w.litter - 1) < 1e-6); }
  assert.ok((at('#c4beb4', 0.92).moor || 0) < 0.05, 'gravel'); assert.ok(at('#6f8a48', 0.92).moor < 0.05, 'a meadow'); const c = lin('#82786b'); assert.deepEqual(moored(coverOf(...c), lum(c), 0), coverOf(...c)); assert.equal(MOOR_U.value[3], 0, 'none until a place says so');
  assert.ok(STAND.moor > STAND.soil, 'and more tufts stand on it than on earth');
});
test('the ground shader does the same on every quality, near and far', () => {
  assert.match(COVER_PARS, /uniform vec4 moorK;/); const s = `smoothstep(${MOOR.PALE[0].toFixed(3)}, ${MOOR.PALE[1].toFixed(3)}, lumC)`; assert.equal(COVER_MAP.split(s).length, 3, 'High and Low'); assert.ok(HILL_MAP.includes('mix(earthK, moorK.rgb, moorK.w)'));
  const w = readFileSync(new URL('../src/world.js', import.meta.url), 'utf8'); assert.match(w, /sh\.uniforms\.moorK = MOOR_U;/); assert.match(w, /MOOR_U\.value\.set\(frame && !this\.fun \? moorAt/);
});

test('hay: tan open ground in green country is a dry meadow; red earth, grey gravel and the desert stay what they are', () => {
  const tan = [0.2, 0.165, 0.105], red = [0.3, 0.17, 0.1], grey = [0.2, 0.19, 0.185], full = hayShare(tan, 1, 1); assert.ok(full > 0.75 && full <= HAY.MOST, `${full}`); assert.equal(hayShare(red, 1, 1), 0); assert.equal(hayShare(grey, 1, 1), 0); assert.equal(hayShare(tan, 0, 1), 0, 'a desert'); assert.equal(hayShare(tan, 1, 0.2), 0, 'earth shows between the stands');
  let was = 2; for (let r = 0.16; r < 0.3; r += 0.005) { const v = hayShare([r, 0.165, 0.105], 1, 1); assert.ok(v <= was + 1e-12 && was - v < 0.3 || was === 2, 'no edge'); was = v; }
  const w = { veg: 0.1, stone: 0.2, litter: 0.1, soil: 0.6 }, h = hayed(w, tan, 1), sum = (q) => q.veg + q.stone + q.litter + q.soil + (q.moor || 0); assert.ok(Math.abs(sum(h) - 1) < 1e-9 && h.moor > 0.3 && h.stone === w.stone && h.veg === w.veg); assert.equal(hayed(w, red, 1), w); assert.equal(hayed(w, tan, 0), w);
  const m = hayed({ ...w, moor: 0.3, soil: 0.3 }, tan, 1); assert.ok(m.moor > 0.3 && Math.abs(m.moor + m.soil - 0.6) < 1e-9, 'on top of moor grass'); assert.ok(STAND.moor > STAND.soil, 'grass stands on it');
});
test('hay: the ground\'s shader says the same as the script, in full detail and plain, and the uniform is there', () => {
  const [fine, plain] = COVER_MAP.split('#else'), G = (v) => v.toFixed(3); for (const half of [fine, plain]) { assert.match(half, /float hay = /); for (const e of [HAY.RED, HAY.YELLOW, HAY.PATCH]) assert.ok(half.includes(`smoothstep(${G(e[0])}, ${G(e[1])}, `)); assert.ok(half.includes('turfy * ' + G(HAY.MOST))); }
  assert.match(COVER_PARS, /uniform float turfy;/); assert.match(readFileSync(new URL('../src/world.js', import.meta.url), 'utf8'), /uniforms\.turfy = TURF_U/); assert.match(readFileSync(new URL('../src/grass.js', import.meta.url), 'utf8'), /hayed\(moored\(coverOf/);
});
