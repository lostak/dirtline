// Brush: the closed blanket of shrubs on the dry hills of mild coasts. Where it grows, what of the photo it covers, how dense and high it stands, and that it leaves the trail free.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BRUSH, brushShare, brushy } from '../src/kin.js';
import { UNDERBRUSH, COVER_MAP, BRUSH_FAR } from '../src/groundcover.js';
import { BRUSHY, BUSHY, C, PLANT, UNDER, brushColor, habitOf, plantUnder } from '../src/understory.js';
import { FEATURED } from '../src/spots.js';

const lin = (r, g, b) => [r, g, b].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
test('it grows at Laguna, Stellenbosch and Finale, and at no other mountain of ours', () => {
  assert.deepEqual(FEATURED.filter((s) => brushShare(s.lat, s.lon) > 0).map((s) => s.id).sort(), ['finale', 'laguna', 'stellenbosch']);
  assert.equal(brushShare(33.58, -117.77, BRUSH.TOP), 0); assert.ok(brushShare(33.58, -117.77, BRUSH.TOP - BRUSH.FADE / 2) < brushShare(33.58, -117.77, 300));
});
test('the photo says where: on sage scrub and chaparral, not on dry grass, a path, a lawn or a roof', () => {
  // (colours read off the aerial photo of Laguna Ridge)
  for (const c of [[118, 120, 112], [84, 96, 84], [128, 130, 96], [70, 86, 92], [126, 120, 116]]) assert.ok(brushy(...lin(...c)) > 0.85, `brush ${c}: ${brushy(...lin(...c))}`);
  for (const c of [[168, 126, 88], [214, 176, 140], [230, 228, 222], [90, 150, 60]]) assert.ok(brushy(...lin(...c)) < 0.15, `none ${c}: ${brushy(...lin(...c))}`);
});
const flat = (o = {}) => ({ canopyAt: () => 0, has: () => true, ground: () => 100, normalY: () => 1, trailEdge: () => Infinity, blocked: () => false, bareAt: () => 0.5, brushAt: () => 0.92, ...o });
const field = (w, S = UNDER.high.S) => { const L = []; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { const s = plantUnder(w, i, j, S).shrubs; for (let k = 0; k < s.length; k += 6) L.push(s.subarray(k, k + 6)); } return L; };
test('a closed blanket: most of the ground lies under a shrub, hip to head high', () => {
  const L = field(flat()), area = (6 * C) ** 2; let hit = 0, n = 0;
  for (let x = 8; x < 6 * C - 8; x += 1.3) for (let z = 8; z < 6 * C - 8; z += 1.3) { n++; if (L.some(([a, , b, s, , t]) => Math.hypot(a - x, b - z) < 0.5 * s * (t < 2 ? BUSHY : BRUSHY[1]))) hit++; }
  assert.ok(hit / n > 0.45, `${(hit / n * 100).toFixed(0)} % covered`); assert.ok(L.length / area > 3 * field(flat({ brushAt: null })).length / area, 'three times as dense as open ground elsewhere');
  const high = L.map(([, , , s, , t]) => s * (t < 2 ? BUSHY : BRUSHY[2])).sort((a, b) => a - b); assert.ok(high[0] >= 1 && high.at(-1) <= 2.6, `${high[0]} to ${high.at(-1)} m`);
  const grey = L.filter(([, , , , , t]) => t < 2).length / L.length; assert.ok(Math.abs(grey - PLANT.GREY) < 0.06 && L.every(([, , , , , t]) => t >= 1 && t < 3));
});
test('beside a trail they are low, and the trail itself is free', () => {
  const L = field(flat({ trailEdge: (x) => Math.abs(x - 40) - 0.6 })); assert.ok(L.length > 100);
  for (const [x, , , s, , t] of L) { const pe = Math.abs(x - 40) - 0.6; assert.ok(pe >= PLANT.TRAIL_GAP); assert.ok(s * (t < 2 ? BUSHY : 1) <= PLANT.SIDE[0] + PLANT.SIDE[1] * pe + 1e-5); }
});
test('none under a wood, none where the world says none; far off the same shrubs stand', () => {
  assert.ok(field(flat({ canopyAt: () => 0.7 })).every((s) => s[5] < 2)); const a = field(flat({ brushAt: () => 0 })), b = field(flat({ brushAt: null })); assert.deepEqual(a.map((s) => [...s]), b.map((s) => [...s]));
  const near = plantUnder(flat(), 3, 2, 2.1).shrubs, far = plantUnder(flat(), 3, 2, 2.1, C, true).shrubs; let same = 0; for (let k = 0; k < near.length; k += 6) for (let q = 0; q < far.length; q += 6) if (near[k] === far[q] && near[k + 2] === far[q + 2] && near[k + 3] === far[q + 3]) same++; assert.equal(same, near.length / 6);
});
test('olive and blue-green, never bright; no orange or yellow sprites from flowers', () => { for (let t = 0; t < 1; t += 0.01) { const [r, g, b] = brushColor(t); assert.ok(g < 1.1 && r < 1.5 && b < 1.7 && Math.min(r, g, b) > 0.5); } assert.equal(habitOf.length, 3); });
test('the ground under it: dead leaves, for near and far, only where brush grows', () => {
  assert.equal(COVER_MAP.split('if (brushK > 0.0)').length, 3); assert.ok(BRUSH_FAR.includes('if (brushK > 0.0 &&')); const [r, g, b] = UNDERBRUSH.HUE; assert.ok(r > g && g > b && r < 0.25);
  const l = UNDERBRUSH.FAR.reduce((s, v, i) => s + v * [0.3, 0.59, 0.11][i], 0); assert.ok(Math.abs(l - 1) < 0.04, `as light as the photo: ${l}`);
});
