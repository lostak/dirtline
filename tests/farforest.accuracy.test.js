// The far forest (src/spires.js, src/farforest.js): trees where the photo shows canopy, in its colours, facing you.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findSpires, spireThick, FARF } from '../src/spires.js';
import { spireGeometry, spireHeight, cardOf, cardTexture, growCards, spireMaterial } from '../src/farforest.js';
import { CARD, paintCards } from '../src/farpaint.js';
import { QUALITY, DRAW, leafyShare } from '../src/world.js';
import { FOREST } from '../src/forest.js';

const W = 512, photo = (paint) => { const px = new Uint8ClampedArray(W * W * 4); for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) px.set([...paint(x, y), 255], (y * W + x) * 4); return px; };
const WOOD = [38, 58, 34], MEADOW = [140, 160, 96], ROCK = [150, 146, 140];

test('one tree a cell under canopy, none on meadow or rock, each with the canopy\'s own colour', () => {
  const px = photo((x, y) => (x < W / 2 ? WOOD : y < W / 2 ? MEADOW : ROCK)), n = 60, s = findSpires(px, W, W, n, 7);
  const trees = s.length / 6; assert.ok(Math.abs(trees - n * n / 2) < n * 1.5, `${trees} trees for ${n * n / 2} wooded cells`);
  for (let i = 0; i < trees; i++) { assert.ok(s[i * 6] / 65535 < 0.51, 'only on the wooded side'); if (s[i * 6] / 65535 < 0.49) assert.deepEqual(Array.from(s.slice(i * 6 + 3, i * 6 + 6)), WOOD); }
  // spread evenly: every eighth of the wood holds its share
  for (let q = 0; q < 8; q++) { let c = 0; for (let i = 0; i < trees; i++) if (Math.floor(s[i * 6 + 1] / 65536 * 8) === q) c++; assert.ok(Math.abs(c / trees - 1 / 8) < 0.03, `strip ${q}: ${c}`); }
  assert.deepEqual(findSpires(px, W, W, n, 7), s, 'the same tile grows the same forest'); assert.notDeepEqual(findSpires(px, W, W, n, 8), s);
});

test('how thick the woods are comes with each tree: full where every place tried is canopy, none for a crown on its own', () => {
  const full = findSpires(photo(() => WOOD), W, W, 40, 3); for (let i = 0; i < full.length; i += 6) assert.equal(spireThick(full[i + 2]), 1);
  // crowns 14 px wide, 60 px apart: at most one place in a cell of 13 px finds one, now and then two
  const lone = findSpires(photo((x, y) => (Math.hypot((x % 60) - 30, (y % 60) - 30) < 7 ? WOOD : MEADOW)), W, W, 20, 3); let t = 0, n = 0;
  for (let i = 0; i < lone.length; i += 6) { t += spireThick(lone[i + 2]) >= FARF.STAND ? 1 : 0; n++; } assert.ok(n > 5 && t / n < 0.15, `${t} stands of ${n}`);
});

test('each tree stands on its spot: a card, a stand where the woods are thick, none where it may not stand, bounds hold them all', () => {
  const px = photo(() => WOOD), s = findSpires(px, W, W, 20, 3), o = [1000, 50, -2000];
  for (let i = 0; i < s.length / 6; i += 3) s[i * 6 + 2] &= 255;      // every third one on its own
  const g = spireGeometry(s, (u, v, i) => (u < 0.25 ? null : [1000 + u * 800, 50 + v * 90, -2000 + v * 800, i % 2 === 0, 1, 0.5, -0.25]), o);
  const P = g.attributes.position, F = g.attributes.form, T = g.attributes.tint, L = g.attributes.lean; let k = 0;
  for (let i = 0; i < s.length / 6; i++) {
    const u = s[i * 6] / 65535, v = s[i * 6 + 1] / 65535; if (u < 0.25) continue;
    const [cell, half] = CARD[i % 2 === 0 ? 'leafy' : 'spruce'][i % 3 ? 1 : 0];
    for (let c = 0; c < 4; c++, k++) {
      assert.ok(Math.abs(P.getX(k) - u * 800) < 1e-3 && Math.abs(P.getY(k) - v * 90) < 1e-3 && Math.abs(P.getZ(k) - v * 800) < 1e-3);
      assert.ok(Math.abs(F.getX(k) / 80 - (c % 2 ? half : -half)) < 0.01); assert.equal(F.getY(k), c > 1 ? 80 : 0); assert.equal(F.getZ(k), cell); assert.equal(Math.abs(F.getW(k)), 1);
      assert.equal(L.getX(k), 20); assert.equal(L.getY(k), -10); assert.equal(Math.round(T.getX(k) * 255), WOOD[0]); assert.equal(Math.round(T.getW(k) * 255), s[i * 6 + 2] & 255);
    }
    assert.equal(F.getW(k - 1), -F.getW(k - 2), 'the two sides read the two sides of the card');
  }
  assert.equal(P.count, k); assert.equal(g.index.count, k / 4 * 6); assert.equal(Math.max(...g.index.array), k - 1);
  const b = g.boundingSphere; for (let i = 0; i < P.count; i++) assert.ok(Math.hypot(P.getX(i) - b.center.x, P.getY(i) + FARF.H[1] - b.center.y, P.getZ(i) - b.center.z) < b.radius + 1e-3);
  assert.equal(spireHeight(0), FARF.H[0]); assert.equal(spireHeight(1), FARF.H[1]);
  assert.equal(spireGeometry(new Uint16Array(0), () => null, o).attributes.position.count, 0, 'a bare tile is fine');
  assert.equal(cardOf(true, 0), CARD.leafy[0]); assert.equal(cardOf('pine', 1), CARD.pine[1]);
});

test('the painted trees: crowns with sky round them, pointed spruces, lighter towards the top, and nothing in the spare cells', () => {
  const px = paintCards(), N = CARD.PX, WW = N * CARD.COLS; assert.equal(px.length, WW * N * CARD.ROWS * 4);
  const at = (cell, x, y) => { const k = ((Math.floor(cell / CARD.COLS) * N + y) * WW + (cell % CARD.COLS) * N + x) * 4; return [px[k] / 255, px[k + 3] / 255]; };
  const used = new Set([...CARD.spruce, ...CARD.leafy, ...CARD.pine].map((c) => c[0]));
  for (let cell = 0; cell < CARD.COLS * CARD.ROWS; cell++) {
    const wide = []; let area = 0, lo = [0, 0], hi = [0, 0], rough = 0;
    for (let y = 0; y < N; y++) { let n = 0; for (let x = 0; x < N; x++) { const [l, a] = at(cell, x, y); if (x < CARD.EDGE || x >= N - CARD.EDGE || y >= N - CARD.EDGE + 1) assert.equal(a, 0, 'sky at the edge'); if (a > 0.5) { n++; const t = y < N / 2 ? lo : hi; t[0] += l; t[1]++; } } wide.push(n); area += n; }
    if (!used.has(cell)) { assert.equal(area, 0); continue; }
    assert.ok(area > N * N * 0.25 && area < N * N * 0.85, `cell ${cell} covers ${area / N / N}`); assert.ok(hi[0] / hi[1] > lo[0] / lo[1] * 1.1, 'lit from above');
    if (cell === CARD.spruce[0][0]) { assert.ok(wide[58] < N * 0.15 && wide[4] > N * 0.6, 'a spire'); for (let y = 1; y < 60; y++) if (wide[y] > wide[y - 1]) rough++; assert.ok(rough > 8, 'with boughs'); }
    if (cell === CARD.leafy[0][0]) assert.ok(wide[32] > wide[4] && wide[32] > wide[56], 'a round crown');
  }
  assert.deepEqual(paintCards(), px, 'the same every time');
});

test('the cards are painted by the tile worker once, and nothing is drawn before they come', async () => {
  const t = cardTexture(); assert.ok(t.image.data.every((v) => v === 0)); const jobs = [], sheet = paintCards(), answers = [{ ok: false }, { ok: true, px: sheet }];
  const loader = { request: (j) => { jobs.push(j.kind); return Promise.resolve(answers.shift()); } };
  for (let i = 0; i < 3; i++) { growCards(loader); await new Promise((r) => setTimeout(r)); }
  assert.deepEqual(jobs, ['cards', 'cards'], 'asked again after a failure, then never more'); assert.equal(t.image.data, sheet);
});

test('it takes over past the planted forest, before the ground, on every quality, within a phone\'s triangle budget', () => {
  for (const q of ['low', 'medium', 'high']) {
    const S = QUALITY[q].spires; assert.ok(S.NEAR > FOREST[q].R * 1.5, `${q}: starts beyond the planted ring`);
    const tiles = (2 * QUALITY[q].radius + 1) ** 2; assert.ok(tiles * S.N * S.N * 2 < { low: 110e3, medium: 270e3, high: 730e3 }[q], `${q}: at most ${tiles * S.N * S.N * 2} triangles if everything were wooded`);
  }
  assert.ok(DRAW.spires < DRAW.ground && DRAW.spires > DRAW.trees(1e9));
  assert.equal(leafyShare(1500), 0); assert.equal(leafyShare(200), 0.5); assert.ok(Math.abs(leafyShare(1000) - 0.5) < 0.01);
});

test('the shader patches land in the current three.js chunks', async () => {
  const THREE = await import('../vendor/three.module.min.js'), L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader };
  spireMaterial({ value: new Float32Array([200, 90]) }).onBeforeCompile(sh);
  for (const s of ['attribute vec4 tint, form', 'smoothstep(farfNear.x', 'photoTrue(pow(tint.rgb', 'vSpire = leaf']) assert.ok(sh.vertexShader.includes(s), s);
  assert.ok(sh.fragmentShader.includes('discard;') && sh.fragmentShader.includes('diffuseColor.rgb = vSpire * ('));
});
