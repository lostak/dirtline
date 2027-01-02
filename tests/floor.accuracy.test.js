// The floor of the woods: the painted sheet (src/floor-paint.js), how the ground wears it (src/groundcover.js) and the grass there (src/grass.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOOR, paintFloor } from '../src/floor-paint.js';
import { LYING, LITTER, LITTER_K, LITTER_MAP, GRAIN_MAP, RAGGED, ragged, leavesLie, floorOf, MOSSY, DAMP_U, mossy, mossShare } from '../src/groundcover.js';
import { UNDER, SUNLIT, underTrees, seenHere, Grass } from '../src/grass.js';

const N = FLOOR.SIZE, px = paintFloor(), ch = (c) => { const o = new Float32Array(N * N); for (let i = 0; i < N * N; i++) o[i] = px[i * 4 + c] / 255; return o; }, mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const spread = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length); };
// the sheet's softer copies: every dot the mean of k x k
const softer = (a, k) => { const n = N / k, o = new Float32Array(n * n); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) o[((y / k) | 0) * n + ((x / k) | 0)] += a[y * N + x] / k / k; return o; };

test('the painted floor keeps the colour, tiles, and still shows from some way off', () => {
  const [R, G, , A] = [0, 1, 2, 3].map(ch);
  for (const [name, F] of [['needles', R], ['leaves', G]]) {
    assert.ok(Math.abs(mean(F) - 0.5) < 0.01, `${name} average ${mean(F)}`); assert.ok(spread(F) > 0.14, `${name}: ${spread(F)}`);
    // 10 cm a dot: single needles and leaves are gone, the heaps are not
    assert.ok(spread(softer(F, 16)) > 0.05, `${name} from afar: ${spread(softer(F, 16))}`);
    // no seam: across the edge it changes no more than anywhere else
    let edge = 0, inside = 0; for (let i = 0; i < N; i++) { edge += Math.abs(F[i * N] - F[i * N + N - 1]) + Math.abs(F[i] - F[(N - 1) * N + i]); for (let c = 100; c < N; c += 100) inside += (Math.abs(F[i * N + c] - F[i * N + c - 1]) + Math.abs(F[c * N + i] - F[(c - 1) * N + i])) / Math.floor((N - 1) / 100); }
    assert.ok(edge < inside * 1.35 && edge > inside * 0.65, `${name} seam ${edge / inside}`);
  }
  const twigs = A.filter((v) => v > 0.5).length / A.length; assert.ok(twigs > 0.003 && twigs < 0.06, `${twigs} of it twigs`);
  assert.deepEqual(paintFloor(), px, 'the same every time');
});

test('the leaves are of a leaf\'s size, of many tones, and none so pale that a heap of them is one flat patch', () => {
  const G = ch(1); assert.ok(G.filter((v) => v > 0.997).length / G.length < 0.005, 'nothing burnt out'); const s = [...G].sort((a, b) => a - b); assert.ok(s[N * N * 0.1 | 0] < 0.36 && s[N * N * 0.9 | 0] > 0.68, `${s[N * N * 0.1 | 0]} to ${s[N * N * 0.9 | 0]}`);
  // how far one has to go for another tone: two spots a leaf apart have no more to do with each other than any two, two dots do
  const d = (k) => { let t = 0, n = 0; for (let y = 0; y < N; y += 3) for (let x = 0; x < N - k; x += 3) { t += Math.abs(G[y * N + x] - G[y * N + x + k]); n++; } return t / n; }, cm = FLOOR.M / N * 100, leaf = d(Math.round(5 / cm)), any = d(Math.round(60 / cm));
  assert.ok(d(1) < any * 0.65, `${d(1)} of ${any}`); assert.ok(leaf > any * 0.8, `5 cm on: ${leaf} of ${any}`);
});

test('leaves lie under broad-leaved trees, needles under conifers, in drifts of their own where both grow', () => {
  assert.equal(leavesLie(0, 0.6), 0); assert.equal(leavesLie(1, 0.4), 1); assert.ok(leavesLie(0.5, 0.75) > 0.9 && leavesLie(0.5, 0.25) < 0.1);
  const U = new Float32Array([0, 0, 0, 0]); floorOf(() => 0.9, 0, 0, false, U); assert.ok(Math.abs(U[0] - 0.9) < 1e-6, 'another place: at once'); assert.ok(Math.abs(U[1] - LYING.TAN[0]) < 1e-6);
  floorOf(() => 0.5, 0, 0, true, U); assert.ok(U[0] < 0.9 && U[0] > 0.8, 'riding on: little by little'); assert.ok(Math.abs(U[3] - LYING.GUM[2]) < 1e-6); for (let i = 0; i < 60; i++) floorOf(() => 0.5, 0, 0, true, U); assert.ok(Math.abs(U[0] - 0.5) < 0.01);
  assert.ok(LITTER_MAP.includes(`floorK.x + (dn - 0.5) * ${LYING.PATCH.toFixed(2)}`) && LITTER_MAP.includes(`vWorldP.xz * ${(1 / FLOOR.M).toFixed(5)}, keen`));
});

test('the litter thins out in patches, not as a veil, and a pixel wholly under it skips the look at the grass', () => {
  assert.equal(ragged(0, 1), 0); assert.equal(ragged(LITTER.K, 0.3), LITTER.K); let was = 0; for (let k = 0; k <= LITTER.K; k += 0.02) { const v = ragged(k, 0.5); assert.ok(v >= was); was = v; }
  // most of a half-covered place is one or the other
  // the edge follows the tufts: grass where the blades stand high, leaves between them, and it moves nothing where either is alone
  assert.ok(ragged(LITTER.K * 0.47, 0.5, 0.85) < 0.1 && ragged(LITTER.K * 0.47, 0.5, 0.15) > LITTER.K * 0.9); assert.equal(ragged(0, 0.5, 0), 0); assert.ok(ragged(LITTER.K, 0.5, 1) >= LITTER.K * 0.98); assert.ok(LITTER_K.includes(RAGGED.FINE.toFixed(2)) && LITTER_K.includes(`* ${RAGGED.SIZE.toFixed(2)}`));
  let mid = 0, all = 0; for (let k = 0.1; k < 0.8; k += 0.05) for (let d = 0.2; d < 0.81; d += 0.02) { all++; const v = ragged(k, d); if (v > 0 && v < LYING.WHOLE) mid++; } assert.ok(mid / all < 0.55, `${mid / all}`);
  assert.ok(LYING.WHOLE < LITTER.K); assert.ok(GRAIN_MAP.includes(`duffK < ${LYING.WHOLE.toFixed(2)}`)); assert.ok(LITTER_K.includes(`(dn - 0.5) * ${RAGGED.PATCH.toFixed(2)}`));
});

test('grass stands along a trail through the woods, also where the whole tile is woods', () => {
  assert.equal(underTrees(9), UNDER); assert.ok(Math.abs(underTrees(0) - SUNLIT.EDGE) < 1e-9); assert.ok(underTrees(1.7) > UNDER && underTrees(1.7) < SUNLIT.EDGE);
  assert.deepEqual(seenHere({ coverAt: () => [60, 80, 40] }, 0, 0, 5), [60, 80, 40]); assert.equal(seenHere({ coverAt: () => null }, 0, 0, 5), null);
  const g = Object.assign(Object.create(Grass.prototype), { q: { S: 0.4, C: 16, open: 0.5 }, far: 0 });
  const world = (tint, cover, canopy = 0.95) => ({ tintAt: () => tint, coverAt: () => cover, canopyAt: () => canopy, terrain: { has: () => true }, ground: () => 5, normal: () => ({ x: 0, y: 1, z: 0 }), index: { nearest: (x) => ({ dist: Math.abs(x - 8), trail: { width: 2 } }) } });
  const count = (w) => { const c = g.buildChunk(w, 0, 0); let by = 0, off = 0; for (let i = 0; i < c.n; i++) { const d = Math.abs(c.mat[i * 16 + 12] - 8) - 1; assert.ok(d > 0); if (d < 1) by++; else if (d > 3) off++; } return { n: c.n, by: by / (2 * 1), off: off / (2 * 4), incomplete: c.incomplete }; };
  const woods = count(world(null, [70, 78, 52])); assert.ok(woods.n > 60, `${woods.n} tufts`); assert.ok(woods.by > woods.off * 1.8, `by the trail ${woods.by}, among the trees ${woods.off} a m of it`);
  assert.equal(count(world(null, [200, 200, 205])).n, 0, 'rock and snow stay bare'); assert.equal(count(world(null, null)).n, 0);
  const later = count(world(undefined, [70, 78, 52])); assert.equal(later.n, 0); assert.ok(later.incomplete, 'its photo is not in yet: asked again');
});

test('a wood floor is as wet as its climate: half moss and dark on a rain coast, dry and pale in the Rockies, and as it was in between', () => {
  const share = (moss) => { mossy(moss); let s = 0, k = 0; for (let dn = 0.2; dn <= 0.8; dn += 0.01) for (let lies = 0.2; lies <= 0.8; lies += 0.02) { s += mossShare(dn, lies); k++; } return s / k; };
  const coast = share(1), alps = share(0.72), rockies = share(0.16); assert.ok(coast > alps * 1.8 && alps > rockies * 2, `${coast.toFixed(2)} ${alps.toFixed(2)} ${rockies.toFixed(2)}`); assert.ok(coast < 0.55);
  mossy(1); assert.equal(DAMP_U.value, 1); assert.equal(mossShare(0.9, 0.5), 0); assert.ok(mossShare(0.3, 0.2) > 0.89);
  for (const v of [MOSSY.UP[0].toFixed(2), MOSSY.UP[1].toFixed(2), `upK + ${MOSSY.BAND.toFixed(2)}, dn`, `- 0.5) * ${MOSSY.BARE.toFixed(2)}`, `${MOSSY.DAMP.toFixed(2)} * mossK`, `duff *= 1.0 - ${MOSSY.DARK.toFixed(2)} * mossK * (1.0 - leaf)`]) assert.ok(LITTER_MAP.includes(v), v);
});
