// Fall: which places turn and when, how much of a wood turns, that near trees, far trees and the photo agree, and that what
// stays green (conifers, junipers, meadows, evergreen countries, summer) does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { FALL, FALLS, FALL_U, FALL_GLSL, fallAt, fallNow, seasonFall, setFall, turnedAt, fallenAt, drawAt, turnLeaf, thicketOf, THICKET, turningShare, paintAutumn } from '../src/autumn.js';
import { canopy } from '../src/decode.js';
import { OPEN } from '../src/fields.js';
import { strewChunk, LEAVES } from '../src/strew.js';

const spot = (id) => { const j = JSON.parse(readFileSync(new URL(`../data/trails/${id}.json`, import.meta.url))); return [j.lat, j.lon]; };
const lum = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
const hue = ([r, g, b]) => { const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m || 1e-9; return 60 * (M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4); };

test('every featured park has the fall of its own part of the world', () => {
  const want = { crestedbutte: 'aspen', steamboat: 'aspen', trestle: 'aspen', killington: 'new-england', kingdom: 'new-england', mtstanne: 'new-england', pisgah: 'smokies', snowshoe: 'smokies', livigno: 'alps', saalbach: 'alps', morzine: 'alps', fortwilliam: 'europe', bpw: 'europe', whistler: 'northwest', queenstown: 'arrowtown', thredbo: null, derby: null, rotorua: null };
  for (const [id, f] of Object.entries(want)) assert.equal(fallAt(...spot(id))?.id ?? null, f, id);
  for (const file of readdirSync(new URL('../data/trails/', import.meta.url))) assert.doesNotThrow(() => fallAt(...spot(file.replace('.json', ''))));
  for (const f of FALLS) if (f.of) { assert.ok(f.of.length <= 4 && f.low.length <= 4); const all = f.of.reduce((a, c) => a + c[1], 0); assert.ok(all > 0.6 && all <= 0.95, `${f.id}: ${all}`); }
});

test('Live follows the calendar on both halves of the globe; the setting overrides it', () => {
  const on = (m, d) => new Date(2026, m - 1, d);
  assert.deepEqual([[9, 19], [9, 20], [10, 10], [11, 5], [11, 6], [4, 15]].map(([m, d]) => fallNow(43, on(m, d))), [false, true, true, true, false, false]);
  assert.deepEqual([[3, 24], [3, 25], [4, 15], [5, 20], [5, 21], [10, 10]].map(([m, d]) => fallNow(-45, on(m, d))), [false, true, true, true, false, false]);
  const K = spot('killington');
  assert.equal(seasonFall('summer', ...K, on(10, 10)), null); assert.equal(seasonFall('fall', ...K, on(7, 1)).id, 'new-england');
  assert.equal(seasonFall('live', ...K, on(7, 1)), null); assert.equal(seasonFall('live', ...K, on(10, 10)).id, 'new-england');
  assert.equal(seasonFall('fall', ...spot('thredbo')), null, 'gum trees do not turn');
});

test('trees turn in the shares given, wherever in the park you are, and neighbours differ', () => {
  for (const f of FALLS.filter((x) => x.of)) for (const [x0, z0] of [[0, 0], [-4000, 2500], [6200, -7100]]) {
    setFall(f); let turned = 0, first = 0, alike = 0; const N = 6000, U = FALL_U.TREES.value;
    for (let i = 0; i < N; i++) { const x = x0 + (i % 80) * 5.3 + (i * 0.377) % 2, z = z0 + Math.floor(i / 80) * 4.9 + (i * 0.713) % 2, h = drawAt(x, z); if (turnedAt(x, z)) turned++; if (h < U[3]) first++; if (Math.abs(h - drawAt(x + 5, z)) < 0.05) alike++; }
    const all = f.of.reduce((a, c) => a + c[1], 0);
    assert.ok(Math.abs(turned / N - all) < 0.05, `${f.id}: ${turned / N} for ${all}`); assert.ok(Math.abs(first / N - f.of[0][1]) < 0.06, `${f.id}: ${first / N} first`); assert.ok(alike / N < 0.2, `${alike / N} alike`);
  }
  setFall(null); assert.equal(turnedAt(12, 40), null); assert.equal(fallenAt(12, 40, 0.5), null);
});

test('New England is red and orange, Colorado is gold, and a leaf keeps its light and shade', () => {
  const reds = (id) => { setFall(FALLS.find((f) => f.id === id)); let r = 0, n = 0; for (let i = 0; i < 4000; i++) { const c = turnedAt(i * 3.71, i * 1.93); if (!c) continue; n++; const h = hue(turnLeaf([0.05, 0.11, 0.03], c)); if (h < 22 || h > 350) r++; assert.ok(h < 62 || h > 350, `hue ${h}`); } return r / n; };
  assert.ok(reds('new-england') > 0.35); assert.ok(reds('aspen') < 0.05);
  const c = turnedAt(3.71, 1.93) || turnedAt(7.42, 3.86), dark = turnLeaf([0.02, 0.05, 0.015], c), lit = turnLeaf([0.06, 0.15, 0.045], c);
  assert.ok(Math.abs(lum(lit) / lum(dark) - 3) < 1e-6); assert.deepEqual(turnLeaf([0.1, 0.2, 0.05], null), [0.1, 0.2, 0.05]); setFall(null);
});

test('the shader draws lots with the same numbers as the code here', () => {
  for (const v of [...FALL.PER_M.map((x) => x.toFixed(4)), ...FALL.MIX.map((x) => x.toFixed(1)), FALL.VARY.toFixed(2)]) assert.ok(FALL_GLSL.includes(v), v);
  assert.deepEqual(FALL.PER_M.map((v) => +v.toFixed(4)), FALL.PER_M); assert.deepEqual(FALL.MIX.map((v) => +v.toFixed(1)), FALL.MIX); assert.ok(!/sin\(/.test(FALL_GLSL));
});

const N = 128, wood = (r, g, b, a = 255) => { const px = new Uint8ClampedArray(N * N * 4); for (let i = 0; i < N * N; i++) { const k = 0.7 + 0.6 * ((i * 7919) % 101) / 101; px.set([r * k, g * k, b * k, a], i * 4); } return px; };
const mean = (px) => { const o = [0, 0, 0]; for (let i = 0; i < px.length; i += 4) for (let c = 0; c < 3; c++) o[c] += px[i + c]; return o.map((v) => v / (px.length / 4)); };
test('the photo of a leafy wood turns, near and far off alike; conifer woods, meadows and marked fields do not', () => {
  const all = new Float32Array(64).fill(1), none = new Float32Array(64);
  for (const id of ['new-england', 'aspen', 'europe']) {
    const near = wood(48, 66, 34), far = wood(48, 66, 34), was = mean(near); paintAutumn(near, N, id, all, 1.2, 5000, 9000, canopy); paintAutumn(far, N, id, all, 40, 500, 900, canopy);
    const a = mean(near), b = mean(far); assert.ok(was[1] > was[0] && a[0] > a[1] * 1.12 && b[0] > b[1] * 1.12, `${id}: ${a} ${b}`);
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(a[c] - b[c]) < 16, `${id}: near ${a}, far ${b}`);
    const fir = wood(48, 66, 34), as = fir.slice(); paintAutumn(fir, N, id, none, 1.2, 0, 0, canopy); assert.deepEqual(fir, as);
    const grass = wood(150, 158, 96), g0 = grass.slice(); paintAutumn(grass, N, id, all, 1.2, 0, 0, canopy); assert.deepEqual(grass, g0);
    const field = wood(48, 66, 34, OPEN), f0 = field.slice(); paintAutumn(field, N, id, all, 1.2, 0, 0, canopy); assert.deepEqual(field, f0);
  }
});

test('the pattern in the photo runs on across the edge of a tile', () => {
  const all = new Float32Array(64).fill(1), both = new Uint8ClampedArray(4 * N * N * 4), big = 2 * N; for (let i = 0; i < big * big; i++) both.set([48, 66, 34, 255], i * 4);
  for (const id of ['new-england', 'aspen']) {
  const two = both.slice(); paintAutumn(two, big, id, all, 1.2, 0, 0, canopy); const right = new Uint8ClampedArray(N * N * 4); for (let i = 0; i < N * N; i++) right.set([48, 66, 34, 255], i * 4); paintAutumn(right, N, id, all, 1.2, N, 0, canopy);
  for (let y = 0; y < N; y += 5) for (let x = 0; x < N; x += 5) assert.equal(right[(y * N + x) * 4], two[(y * big + x + N) * 4]);
  }
});

test('aspens turn in their height belt only, and maples up to the height where spruces take over', () => {
  const box = ([lat, lon]) => [lat + 0.01, lat - 0.01, lon - 0.01, lon + 0.01], at = (id, f, y) => { const s = turningShare(f, box(spot(id)), new Float32Array(1024).fill(y)); return s.reduce((a, v) => a + v, 0) / s.length; };
  assert.ok(at('crestedbutte', 'aspen', 2850) > 0.3); assert.ok(at('crestedbutte', 'aspen', 3750) < 0.05);
  assert.ok(at('killington', 'new-england', 400) > at('killington', 'new-england', 1200) + 0.25);
});

test('more leaves lie on the ground in fall, in the colours of the trees', () => {
  const w = { has: () => true, ground: () => 0, canopyAt: () => 0.8, leafyAt: () => 1, trailEdge: (x) => Math.abs(x - 40) - 0.6, normal: () => ({ x: 0, y: 1, z: 0 }), blocked: () => false };
  const lay = () => { let n = 0, red = 0, tread = 0; for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) { const c = strewChunk(w, i, j, 0.85); for (let k = 0; k < c.n; k++) if (c.lie[k * 4 + 3] === LEAVES) { n++; if (c.look[k * 3] > c.look[k * 3 + 1] * 4) red++; if (Math.abs(c.at[k * 4] - 40) < 0.4) tread++; } } return { n, red, tread }; };
  setFall(null); const s = lay(); setFall(fallAt(...spot('killington'))); const f = lay(); setFall(null);
  assert.ok(f.n > s.n * 1.4, `${f.n} against ${s.n}`); assert.ok(f.red > f.n * 0.2 && f.red > s.red); assert.ok(f.tread > s.tread, 'some blow in over the tread');
});

test('the setting is there to pick, defaults to Live, and reaches the park', () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'), row = read('index.html').match(/data-set="season">(.*?)<\/div>/)[1];
  assert.deepEqual([...row.matchAll(/data-v="(\w+)"/g)].map((m) => m[1]), ['summer', 'fall', 'winter', 'live']);
  assert.match(read('src/main.js'), /season: 'live'/); assert.match(read('src/main.js'), /new World\([^\n]*season: skySet\(\)\.season/);
});
test('in fall a thicket turns as one, but for a few bushes, and as many bushes have each colour as before; trees go their own way', () => {
  setFall(fallAt(50.11, -122.95)); const key = (c) => (c ? c.map((v) => v.toFixed(5)).join() : 'green'); let same = 0, n = 0, turned = 0, all = 0; const first = (c) => (c ? (c[0] > c[1] * 2.2 ? 'red' : 'gold') : 'green');
  for (let i = 0; i < 6000; i++) { const x = ((i * 137.13) % 4000) - 2000, z = ((i * 91.77) % 4000) - 2000, c = turnedAt(x, z, true), q = thicketOf(x, z); all++; if (c) turned++; assert.ok(Math.hypot(q[0] - x, q[1] - z) < THICKET.M * 1.5); const o = turnedAt(x + 0.9, z + 0.6, true); n++; if (first(c) === first(o)) same++; }
  const share = fallAt(50.11, -122.95).low.reduce((a, c) => a + c[1], 0); assert.ok(Math.abs(turned / all - share) < 0.04, `${turned / all} of ${share}`); assert.ok(same / n > 0.6, `${same / n}`); let trees = 0; for (let i = 0; i < 4000; i++) { const x = i * 3.37 - 6000, z = i * 1.91 - 3000; if (key(turnedAt(x, z)) === key(turnedAt(x + 0.9, z + 0.6))) trees++; } assert.ok(trees / 4000 < 0.3, `${trees / 4000}`);
  for (const v of [THICKET.M.toFixed(2), THICKET.BEND[0].toFixed(2), THICKET.BEND[1].toFixed(3), THICKET.OWN.toFixed(2)]) assert.ok(FALL_GLSL.includes(v), v); assert.equal(+THICKET.BEND[1].toFixed(3), THICKET.BEND[1]); setFall(null);
});
