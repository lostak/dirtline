// Larches (src/larch.js): where they grow, how many, what they look like by the season, and that the shaders say the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { readFileSync } from 'node:fs';
import '../src/terrainshade.js';
import '../src/scene.js';
import { LARCH, LARCH_GLSL, LARCH_U, larchesAt, larchLook, larchShare, paintLarches, setLarches } from '../src/larch.js';
import { FALL, turnLeaf } from '../src/autumn.js';
import { FEATURED as SPOTS } from '../src/spots.js';
import { spireMaterial } from '../src/farforest.js';
import { foliageParams, wearFoliage } from '../src/foliage.js';

const of = (id) => { const s = SPOTS.find((q) => q.id === id); assert.ok(s, id); return larchesAt(s.lat, s.lon); }, hue = ([r, g, b]) => { const M = Math.max(r, g, b), d = M - Math.min(r, g, b); return (M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60; };
test('they grow where they do: many round Livigno, more the higher up, in Nagano, a few in Wales, none on the Pacific coast, in the Rockies\' aspens or in the south', () => {
  assert.ok(larchShare(of('livigno'), 1900) > 0.6 && larchShare(of('livigno'), 1200) < 0.3); for (const id of ['verbier', 'lathuile', 'tignes', 'les2alpes', 'serfaus']) assert.ok(larchShare(of(id), 1900) >= 0.36 && larchShare(of(id), 900) <= 0.25, id);
  assert.equal(larchShare(of('fujimi'), 1200), 0.5); assert.ok(larchShare(of('dyfi'), 200) > 0.1 && larchShare(of('nelsonbc'), 900) > 0.2 && larchShare(of('kickinghorse'), 1400) === 0 && larchShare(of('kickinghorse'), 2200) > 0.25);
  for (const id of ['whistler', 'squamish', 'killington', 'snowmass', 'thredbo', 'queenstown', 'maydena', 'hafjell', 'pisgah', 'finale']) assert.deepEqual(of(id).slice(0, 2), [0, 0], id);
  for (let y = 0; y < 3000; y += 50) for (const b of LARCH.BOXES) { const s = larchShare(b.slice(4), y); assert.ok(s >= 0 && s <= 0.7); }
});
test('as many trees are larches as the place says, one tree is one all year, and in October no two are quite alike', () => {
  const L = of('livigno'); for (const y of [1300, 1600, 1900]) { let n = 0; const N = 20000; for (let i = 0; i < N; i++) { const x = i * 7.31 - 3000, z = i * 3.77 + 41, a = larchLook(x, y, z, true, L), b = larchLook(x, y, z, false, L); assert.equal(!a, !b); if (a) n++; } assert.ok(Math.abs(n / N - larchShare(L, y)) < 0.03, `${y}: ${n / N}`); }
  const fir = [0.045, 0.085, 0.04], all = new Set(); let late = 0, n = 0; for (let i = 0; i < 4000; i++) { const c = larchLook(i * 5.13, 1900, i * 8.7, true, L); if (!c) continue; n++; const h = hue(turnLeaf(fir, c)); assert.ok(h > 24 && h < 62, `${h}`); if (h > 46) late++; all.add(c.map((v) => v.toFixed(2)).join()); } assert.ok(all.size > 20 && late / n > 0.1 && late / n < 0.4, `${all.size} ${late / n}`);
  const green = hue(turnLeaf(fir, larchLook(...Array.from({ length: 200 }, (_, i) => [i * 5.13, 1900, i]).find((p) => larchLook(...p, false, L)), false, L))); assert.ok(green > 70 && green < 130, `${green}`);
});
test('the photo under them turns with them, by height, and leaves meadows alone', () => {
  const N = 64, G = 16, wood = (r, g, b) => { const p = new Uint8ClampedArray(N * N * 4); for (let i = 0; i < N * N; i++) p.set([r, g, b, 255], i * 4); return p; }, box = [46.55, 46.54, 10.15, 10.16], none = new Float32Array(G * G), trees = (r) => (r < 100 ? 1 : 0), red = (p) => { let s = 0; for (let i = 0; i < p.length; i += 4) s += p[i]; return s / (N * N); }, flat = (y) => new Float32Array(256).fill(y);
  const gold = (y, mpp, b = box, leafy = none) => { const p = wood(40, 62, 36); paintLarches(p, N, b, flat(y), leafy, mpp, 4096, 512, trees); let k = 0; for (let i = 0; i < p.length; i += 4) if (p[i] > p[i + 1]) k++; return [k / (N * N), red(p)]; };
  const [high, hr] = gold(1900, 1.2), [low] = gold(1250, 1.2); assert.ok(Math.abs(high - 0.68) < 0.16 && low < 0.4 && low > 0.08, `${high} ${low}`); const [, far] = gold(1900, 40); assert.ok(Math.abs(far - hr) < 14, `${far} ${hr}`);
  assert.equal(gold(1900, 1.2, [50.1, 50.09, -122.96, -122.95])[0], 0); assert.equal(gold(1900, 1.2, box, none.map(() => 1))[0], 0, 'broadleaf woods have turned already'); const m = wood(150, 160, 90), was = m.slice(); paintLarches(m, N, box, flat(1900), none, 1.2, 0, 0, trees); assert.deepEqual(m, was);
  // a tile's edge does not show: two side by side are one
  const a = wood(40, 62, 36), b = wood(40, 62, 36); paintLarches(a, N, box, flat(1900), none, 1.2, 0, 0, trees); paintLarches(b, N, box, flat(1900), none, 1.2, 32, 0, trees); let bad = 0; for (let y = 0; y < N; y++) for (let x = 0; x < 32; x++) if (a[(y * N + x + 32) * 4] !== b[(y * N + x) * 4]) bad++; assert.equal(bad, 0);
});
test('the shaders ask the same: same draw, same colours, and the far forest and the near trees share the numbers', () => {
  for (const v of [...FALL.PER_M.map((q) => q.toFixed(4)), ...FALL.MIX.map((q) => q.toFixed(1))]) assert.ok(LARCH_GLSL.includes(v), v); setLarches([0.1, 0.5, 1100, 1900]); assert.equal(LARCH_U.value[1], 0.5); setLarches([0, 0, 0, 1]);
  const plain = () => ({ uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }), sh = plain(), low = plain();
  wearFoliage(sh); wearFoliage(low, false); assert.equal(sh.uniforms.uLarch, LARCH_U); assert.ok(sh.vertexShader.includes('larchOf(instanceMatrix[3].xyz)') && sh.fragmentShader.includes('vFol.z > 2.5')); assert.ok(!low.fragmentShader.includes('vFol.z > 2.5'), 'bushes are not larches'); assert.ok(foliageParams(true).alphaToCoverage);
  const far = plain(); spireMaterial({ value: [1, 1] }).onBeforeCompile(far); assert.equal(far.uniforms.uLarch, LARCH_U); assert.ok(far.vertexShader.includes('larchOf(standsAt)'));
  const w = readFileSync(new URL('../src/tiles.worker.js', import.meta.url), 'utf8'); assert.ok(w.indexOf('paintLarches(px, N') > w.indexOf('paintAutumn(px, N'));
});
