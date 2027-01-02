// Green summers (src/greenup.js): brown hay in the photo of a rainy country turns the green it has in the riding season; roads, rock, woods, roofs and dry countries stay
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { GREENUP, greenAt, hayOf, greenUp } from '../src/greenup.js';
import { coverOf } from '../src/groundcover.js';

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }, lum = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;
const turned = (h, k = 0.85) => [...greenUp(new Uint8ClampedArray([...rgb(h), 255]), k)].slice(0, 3);

test('the parks of rainy countries have it, and the mountains whose photo was taken in autumn; the dry ones and those with a summer photo do not', () => {
  const green = new Set(['killington', 'thunder', 'kingdom', 'mtstanne', 'snowshoe', 'pisgah', 'fortwilliam', 'bpw', 'winterberg', 'rotorua', 'derby', 'bromont', 'highland', 'glentress', 'mountaincreek', 'dyfi', 'nelsonnz', 'serfaus', 'soelden', 'schladming', 'fujimi', 'crestedbutte', 'trestle', 'keystone', 'angelfire']), all = readdirSync(new URL('../data/trails/', import.meta.url)).filter((f) => f.endsWith('.json')); let n = 0;
  for (const f of all) { const p = JSON.parse(readFileSync(new URL('../data/trails/' + f, import.meta.url))); if (!Number.isFinite(p.lat)) continue; const id = f.slice(0, -5), k = greenAt(p.lat, p.lon); assert.equal(k > 0, green.has(id), `${id} ${k}`); if (k) n++; } assert.equal(n, green.size);
  for (const [, , , , k] of GREENUP.BOXES) assert.ok(k >= 0.4 && k <= 0.9);
});
test('hay turns to grass as bright as it was, and the ground shader then takes it for grass', () => {
  for (const h of ['#82786b', '#8f7f69', '#7a6d58', '#6b5f4e', '#958a72']) {
    const c = turned(h), was = rgb(h); assert.ok(Math.abs(lum(c) - lum(was)) < lum(was) * 0.035, `${h}: ${lum(was)} -> ${lum(c)}`); assert.ok(c[1] > c[0] && c[0] > c[2], `${h}: ${c}`);
    assert.ok(coverOf(...c.map(lin)).veg > 0.5 && coverOf(...was.map(lin)).veg < 0.1, `${h}: ${JSON.stringify(coverOf(...c.map(lin)))}`);
  }
});
test('a meadow, a wood, a road, a gravel lot, a rock face, a red roof, turned leaves and shadows stay as they are to the byte', () => {
  for (const [what, h] of [['meadow', '#6f8a48'], ['wood', '#2f4028'], ['road', '#7d7d7c'], ['concrete', '#c4beb4'], ['rock', '#8c8d92'], ['tiles', '#a3563e'], ['maple in fall', '#c4692f'], ['shadow', '#1d1a18'], ['water', '#3a4f5c'], ['snow', '#f2f3f6']]) assert.deepEqual(turned(h), rgb(h), what);
  assert.deepEqual(turned('#82786b', 0), rgb('#82786b'), 'nor anything elsewhere');
});
test('it goes evenly: a shade browner is never much greener, and the picture keeps its folds', () => {
  let last = null; for (let g = 110; g < 150; g++) { const c = [...greenUp(new Uint8ClampedArray([130, g, 100, 255]), 0.85)]; if (last) for (let i = 0; i < 3; i++) assert.ok(Math.abs(c[i] - last[i]) < 9, `${g}: ${last} ${c}`); last = c; }
  for (let v = 40; v < 200; v++) { const a = lum(turned('#' + [v * 1.05, v, v * 0.85].map((x) => Math.round(x).toString(16).padStart(2, '0')).join(''))), b = lum(turned('#' + [(v + 4) * 1.05, v + 4, (v + 4) * 0.85].map((x) => Math.round(x).toString(16).padStart(2, '0')).join(''))); assert.ok(b > a, `${v}`); }
});
test('colours of three bytes turn like the photo, and the worker does it once the woods have been read', () => {
  assert.deepEqual([...greenUp(new Uint8Array([130, 120, 107, 47, 64, 40]), 0.85, 3)], [...turned('#82786b').map((v, i) => [...greenUp(new Uint8Array([130, 120, 107]), 0.85, 3)][i]), 47, 64, 40]); assert.equal(greenUp(null, 0.8, 3), null); assert.ok(hayOf(130, 120, 107) > 0.9);
  const w = readFileSync(new URL('../src/tiles.worker.js', import.meta.url), 'utf8'), at = w.indexOf('greenUp(px, k);'); assert.ok(at > w.indexOf('paintAutumn(px, N') && at > w.indexOf('markFields(px, N') && at > w.indexOf('canopyGrid(px') && at < w.indexOf('createImageBitmap(shot'));
});
