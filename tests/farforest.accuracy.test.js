// The far forest (src/spires.js, src/farforest.js): trees where the photo shows canopy, in its colours, facing you.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { findSpires, spireThick, spireBlocks, FARF } from '../src/spires.js';
import { clings, onSteep, STEEP, spireGeometry, spireHeight, cardOf, cardTexture, growCards, spireMaterial, LEAF } from '../src/farforest.js';
import { CARD, PAINT, paintCards, toneOf } from '../src/farpaint.js';
import { QUALITY, DRAW, World, leafyShare } from '../src/world.js';
import { FOREST } from '../src/forest.js';
import { spruce, pine, leafyTree, SPRUCE, spruceRadius } from '../src/foliage.js';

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
  const px = paintCards(), N = CARD.PX, U = N / 128, WW = N * CARD.COLS; assert.equal(px.length, WW * N * CARD.ROWS * 4);
  const at = (cell, x, y) => { const k = ((Math.floor(cell / CARD.COLS) * N + y) * WW + (cell % CARD.COLS) * N + x) * 4; return [px[k] / 255, px[k + 3] / 255]; };
  const used = new Set([...CARD.spruce, ...CARD.leafy, ...CARD.pine].map((c) => c[0]));
  for (let cell = 0; cell < CARD.COLS * CARD.ROWS; cell++) {
    const wide = []; let area = 0, lo = [0, 0], hi = [0, 0], rough = 0;
    for (let y = 0; y < N; y++) { let n = 0; for (let x = 0; x < N; x++) { const [l, a] = at(cell, x, y); if (x < CARD.EDGE || x >= N - CARD.EDGE || y >= N - CARD.EDGE + 1) assert.equal(a, 0, 'sky at the edge'); if (a > 0.5) { n++; const t = y < N / 2 ? lo : hi; t[0] += l; t[1]++; } } wide.push(n); area += n; }
    if (cell === CARD.leafy[0][0] + CARD.BARE || cell === CARD.leafy[1][0] + CARD.BARE) {
      // the same broadleaf in winter: as tall and as round, most of it sky, on a trunk of its own, and much finer than leaves
      const green = cell - CARD.BARE; let mine = 0, leaves = 0, all = 0, soft = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = at(cell, x, y)[1]; mine += a; leaves += at(green, x, y)[1]; if (a > 0) { all++; if (a < 1) soft++; } }
      assert.ok(mine < leaves * 0.7 && mine > leaves * 0.3, `cell ${cell}: ${(mine / leaves).toFixed(2)} of the leaves' cover`); assert.ok(soft > all * 0.3, 'twigs finer than a dot');
      const span = (c, y0, y1) => { let a = N, b = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < N; x++) if (at(c, x, y)[1] > 0.3) { a = Math.min(a, x); b = Math.max(b, x); } return b - a; }, top = (c) => { for (let y = N - 1; y > 0; y--) for (let x = 0; x < N; x++) if (at(c, x, y)[1] > 0.3) return y; return 0; };
      assert.ok(Math.abs(top(cell) - top(green)) < 8 * U && Math.abs(span(cell, N / 2, N) - span(green, N / 2, N)) < 16 * U, 'the same crown'); if (cell < CARD.COLS) assert.ok(span(cell, 4 * U, 24 * U) < 12 * U && span(cell, 4 * U, 24 * U) > 3 * U, 'one trunk'); continue;
    }
    if (!used.has(cell)) { assert.equal(area, 0); continue; }
    assert.ok(area > N * N * 0.25 && area < N * N * 0.85, `cell ${cell} covers ${area / N / N}`); assert.ok(hi[0] / hi[1] > lo[0] / lo[1] * 1.1, 'lit from above');
    if (cell === CARD.spruce[0][0]) { assert.ok(wide[Math.round(N * 0.9)] < N * 0.15 && Math.max(...wide.slice(0, Math.round(N * 0.1))) > N * 0.6, 'a spire'); for (let y = 1; y < N * 0.93; y++) if (wide[y] > wide[y - 1]) rough++; assert.ok(rough > 8, 'with boughs'); }
    if (cell === CARD.leafy[0][0]) assert.ok(wide[N / 2] > wide[N / 16] && wide[N / 2] > wide[N * 7 / 8], 'a round crown');
    // leaves, not a smooth ball: from one spot to the next few the light changes
    let step = 0, n = 0; for (let y = 8; y < N - 12; y++) for (let x = 8; x < N - 12; x++) { const [l, a] = at(cell, x, y), [m, b] = at(cell, x + 4, y); if (a && b) { step += Math.abs(l - m); n++; } }
    assert.ok(step / n > 0.045, `cell ${cell}: ${(step / n).toFixed(3)} from spot to spot`);
  }
  assert.deepEqual(paintCards(), px, 'the same every time');
  // every kind as lit as the others on the whole, so no hillside turns darker for the trees on it, and with real light and shade in each
  const seen = (cell) => { let n = 0, t = 0, q = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const [l, a] = at(cell, x, y); if (a >= LEAF.CUT) { n++; t += l; q += l * l; } } return [t / n, Math.sqrt(q / n - (t / n) ** 2)]; };
  for (const cell of used) { const [mean, spread] = seen(cell); assert.ok(Math.abs(mean - PAINT.MEAN) < 0.04, `cell ${cell}: ${mean}`); assert.ok(spread > 0.15, `cell ${cell}: ${spread}, it was 0.11 .. 0.12 for a tree on its own`); }
  // sky between a spruce's boughs out at their tips (it was a solid bullet); its tip holds on to the rest, also when the card is drawn 32 pixels tall
  const edge = []; for (let y = 6; y < N * 0.85; y++) { let x = 0; while (x < N / 2 && at(CARD.spruce[0][0], x, y)[1] < LEAF.CUT) x++; edge.push(N / 2 - x); }
  let notches = 0; for (let y = 2; y < edge.length - 2; y++) if (edge[y] < edge[y - 2] - 1 || edge[y] < edge[y + 2] - 1) notches++; assert.ok(notches >= 12, `${notches} notches`);
  for (const [cell, u] of [[CARD.spruce[0][0], 0.5], [CARD.spruce[1][0], 0.6]]) { const S = 4, X = Math.round(CARD.EDGE + u * (N - 2 * CARD.EDGE)) - S / 2; let gaps = 0, met = false; for (let y = Math.floor((N - CARD.EDGE) / S) - 1; y > 8; y--) { let most = 0; for (const x of [X - 2, X, X + 2]) { let a = 0; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) a += at(cell, x + i, y * S + j)[1] / S / S; most = Math.max(most, a); } if (most >= LEAF.CUT) met = true; else if (met) gaps++; } assert.ok(met && gaps === 0, `cell ${cell}: ${gaps} gaps up its stem`); }
  // the drawn card stops short of its top edge: the feet of the row above in the sheet showed there, a dash over every tree
  assert.match(readFileSync(new URL('../src/farforest.js', import.meta.url), 'utf8'), /up \* \$\{CARD\.HIGH\.toFixed\(4\)\}/);
  for (const cell of used) { const y = CARD.HIGH * N - 0.5, y0 = Math.floor(y), f = y - y0, row = Math.floor(cell / CARD.COLS) * N, a = (x, j) => { const J = Math.min(row + j, N * CARD.ROWS - 1); return px[(J * WW + (cell % CARD.COLS) * N + x) * 4 + 3] / 255; };
    for (let x = 0; x < N; x++) assert.ok(a(x, y0) * (1 - f) + a(x, y0 + 1) * f < 0.05, `cell ${cell} at ${x}`); }
});

test('the cards are painted by the tile worker once, and nothing is drawn before they come', async () => {
  const t = cardTexture(); assert.ok(t.image.data.every((v) => v === 0)); const jobs = [], sheet = paintCards(), answers = [{ ok: false }, { ok: true, px: sheet }];
  const loader = { request: (j) => { jobs.push(j.kind); return Promise.resolve(answers.shift()); } };
  for (let i = 0; i < 3; i++) { growCards(loader); await new Promise((r) => setTimeout(r)); }
  assert.deepEqual(jobs, ['cards', 'cards'], 'asked again after a failure, then never more'); assert.equal(t.image.data, sheet);
});

test('it takes over past the planted forest, before the ground, on every quality, within a phone\'s triangle budget', () => {
  for (const q of ['low', 'medium', 'high']) {
    const S = QUALITY[q].spires; assert.ok(S.NEAR >= FOREST[q].R && S.NEAR <= FOREST[q].R * 1.1, `${q}: starts about where the planted ring ends: later leaves a bare belt on every hillside (Pisgah, Rotorua)`);
    const tiles = (2 * QUALITY[q].radius + 1) ** 2; assert.ok(tiles * S.N * S.N * 2 < { low: 110e3, medium: 270e3, high: 730e3 }[q], `${q}: at most ${tiles * S.N * S.N * 2} triangles if everything were wooded`);
  }
  assert.ok(DRAW.spires < DRAW.ground && DRAW.spires > DRAW.trees(1e9));
  assert.equal(leafyShare(1500), 0); assert.equal(leafyShare(200), 0.5); assert.ok(Math.abs(leafyShare(1000) - 0.5) < 0.01);
});

test('woods as thick in Carolina as at Whistler, though a map tile is a quarter wider there', async () => {
  const { closeCells } = await import('../src/world.js'), width = (lat) => 40075016.7 * Math.cos(lat * Math.PI / 180) / 2 ** 14;
  for (const q of ['low', 'medium', 'high']) {
    const S = FARF[q], cell = (lat) => width(lat) / closeCells(S, lat); for (const lat of [-45, -38, 35.3, 38.6, 47.4]) { assert.equal(closeCells(S, lat) % FARF.BLOCKS, 0); assert.ok(Math.abs(cell(lat) / cell(50) - 1) < 0.04, `${q} at ${lat}: ${cell(lat).toFixed(1)} m`); }
    assert.equal(closeCells(S, 57), S.CLOSE, 'never fewer');
  }
});

test('the tiles round the rider: planted close enough to hide the hillside, in blocks that thin out evenly far off', () => {
  // the biggest tile a rider meets is about 2 km across (Carolina): a stand of trees is some 20 m wide, so cells of about 21 m close up
  for (const q of ['low', 'medium', 'high']) {
    const S = FARF[q]; assert.ok(2000 / S.CLOSE < 21.5 && S.CLOSE > S.N, `${q}: a tree every ${(2000 / S.CLOSE).toFixed(0)} m`);
    assert.ok(S.CLOSE / 2 > S.N * 0.7 && S.CLOSE / 2 < S.N * 1.2, 'thinned, it is as thick as the tiles beyond');
    assert.ok(FARF.THIN[0] > S.NEAR + S.FADE && FARF.THIN[1] > FARF.THIN[0]);
  }
  const n = FARF.low.CLOSE, s = findSpires(photo(() => WOOD), W, W, n, 5), parts = spireBlocks(s, n); assert.equal(parts.length, FARF.BLOCKS ** 2);
  const all = parts.flatMap((p) => p.ids).sort((a, b) => a - b); assert.equal(all.length, n * n); assert.ok(all.every((v, i) => v === i), 'every tree once');
  parts.forEach((p, b) => {
    assert.ok(Math.abs(p.stay / p.ids.length - 0.25) < 0.03, `one in four stays: ${p.stay} of ${p.ids.length}`);
    for (const i of p.ids) { const c = Math.min(3, Math.floor(s[i * 6] / 65535 * 4)), r = Math.min(3, Math.floor(s[i * 6 + 1] / 65535 * 4)); assert.equal(r * 4 + c, b, 'in its own block'); }
    // those that stay are spread out: no empty quarter
    for (let k = 0; k < 4; k++) assert.ok(p.ids.slice(0, p.stay).filter((i) => Math.floor(s[i * 6] / 65535 * 8) % 2 === k % 2 && Math.floor(s[i * 6 + 1] / 65535 * 8) % 2 === k >> 1).length > p.stay * 0.15);
  });
  // in the geometry: the ones that stay first, marked, also when some have no place to stand
  const g = spireGeometry(s, (u, v, i) => (i % 3 ? [u, 0, v, false] : null), [0, 0, 0], parts[5]), L = g.attributes.lean, want = parts[5].ids.slice(0, parts[5].stay).filter((i) => i % 3).length;
  assert.equal(g.userData.stay, want); for (let k = 0; k < L.count; k++) assert.equal(L.getZ(k), k < want * 4 ? 0 : 1);
});

test('a near tile stands block by block: out of view a block is skipped, far off only the trees that stay are drawn, replaced as a whole', () => {
  const n = FARF.low.CLOSE, raw = findSpires(photo(() => WOOD), W, W, n, 5), queue = [], root = new Set();
  const w = Object.assign(Object.create(World.prototype), { q: { spires: FARF.low }, root: { add: (o) => root.add(o), remove: (o) => root.delete(o) }, terrain: { ground: () => 5 }, water: { wet: () => false, creeks: { near: () => false } }, nearLift: () => false, liftFoot: () => false, dryAt: () => 0, leafyAt: () => 0.5, upload: (pri, fn) => queue.push(fn), focus: { x: 100, z: 100 } });
  const t = { ring: 0, key: 'a', bounds: [0, 1600, 0, 1600] }; w.standSpires(t, raw, n); const drain = () => { let k = 0; while (queue.length) { queue.shift()(); k++; } return k; }; assert.ok(t.spires.children.length < 2 && queue.length >= 15, 'one block a turn, or less of one'); assert.ok(drain() >= 15);
  const m = t.spires.children; assert.equal(m.length, 16); assert.equal(t.spireN, n); assert.equal(root.size, 1);
  assert.equal(m.reduce((c, o) => c + o.geometry.index.count, 0), n * n * 6);
  for (const o of m) {
    const g = o.geometry, s = g.boundingSphere, b = o.userData.b; assert.ok(s.radius < 400 && Math.abs(s.center.x + o.position.x - (b[0] + b[1]) / 2) < 60, 'bounds of its own block');
    assert.equal(g.drawRange.count, Math.hypot(Math.max(0, b[0] - 100), Math.max(0, b[2] - 100)) > FARF.THIN[1] ? g.userData.stay * 6 : Infinity);
  }
  // (which block is up first is not told: one that did not fit its turn goes on after the others)
  const over = (x, z) => m.find(({ userData: { b } }) => x > b[0] && x < b[1] && z > b[2] && z < b[3]).geometry.drawRange.count;
  assert.ok(m.some((o) => o.geometry.drawRange.count < Infinity)); w.lodSpires(t, 1500, 1500); assert.equal(over(1500, 1500), Infinity); assert.ok(over(100, 100) < Infinity);
  // planted again before the first planting is through: the old blocks never show
  w.standSpires(t, raw, n); const old = queue.splice(0); w.standSpires(t, raw.slice(0, 600), 46); old.forEach((f) => f()); drain();   // (a far tile: one piece)
  assert.equal(t.spires.children.length, 1); assert.equal(root.size, 1); w.dropSpires(t); assert.equal(root.size, 0); assert.equal(t.spires, null);
});

test('the shader patches land in the current three.js chunks', async () => {
  const THREE = await import('../vendor/three.module.min.js'), L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader };
  spireMaterial({ value: new Float32Array([200, 90]) }).onBeforeCompile(sh);
  for (const s of ['attribute vec4 tint, form', 'smoothstep(farfNear.x', '1.0 - lean.z * smoothstep(450.0, 650.0, camDist)', 'photoTrue(pow(tint.rgb', 'vSpire = leaf']) assert.ok(sh.vertexShader.includes(s), s);
  assert.ok(sh.fragmentShader.includes('discard;') && sh.fragmentShader.includes('diffuseColor.rgb = leafC * ('));
});

test('the far trees wear the near ones\' greens: dark spruce, olive pine, lighter broadleaf, so nothing brightens where they hand over', () => {
  const mean = (g) => { const c = g.attributes.color, f = g.attributes.aFol, m = [0, 0, 0]; let n = 0; for (let i = 0; i < c.count; i++) if (f.getZ(i) > 0.5) { m[0] += c.getX(i); m[1] += c.getY(i); m[2] += c.getZ(i); n++; } return m.map((v) => v / n); };
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], near = [spruce(9, 7, 2), leafyTree(9), pine(12, 3, 4)].map(mean);
  LEAF.COLOR.forEach((c, k) => { const r = lum(c) / lum(near[k]); assert.ok(r > 0.6 && r < 1.45, `kind ${k}: ${r.toFixed(2)} of the near trees' own green`); assert.ok(c[1] > c[0] && c[0] > c[2], 'a green'); });
  assert.ok(lum(LEAF.COLOR[0]) < 0.8 * lum(LEAF.COLOR[2]) && lum(LEAF.COLOR[2]) < 0.8 * lum(LEAF.COLOR[1]));
  // which green goes by the column of the card's cell
  for (const [k, name] of [[0, 'spruce'], [1, 'leafy'], [2, 'pine']]) for (const [cell] of CARD[name]) assert.equal(cell % CARD.COLS, k);
});
test('far eucalypts wear a gum\'s own green, other woods the photo\'s and a leaf\'s', async () => {
  const { crownTint, GUM } = await import('../src/farforest.js'), { regionAt } = await import('../src/woods.js'), { kinAt } = await import('../src/kin.js'), L = THREE.ShaderLib.lambert;
  const vs = (lat, lon) => { const own = crownTint(regionAt(lat, lon), kinAt(lat, lon)), m = spireMaterial({ value: new Float32Array([200, 90]) }, false, own), sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; m.onBeforeCompile(sh); return [own, sh.vertexShader, m.customProgramCacheKey()]; };
  const [own, derby, key] = vs(-41.15, 147.8), [none, whistler, key2] = vs(50.1, -122.95); assert.equal(none, null); assert.notEqual(key, key2);
  const got = /if \(kind > 0\.5 && kind < 1\.5\) leaf \*= vec3\(([\d.]+), ([\d.]+), ([\d.]+)\);/.exec(derby).slice(1).map(Number); got.forEach((v, i) => assert.ok(Math.abs(v - own[i]) < 1e-3)); assert.ok(!/leaf \*= vec3/.test(whistler));
  assert.ok(own[2] / own[1] > 1.1 && own[1] < 1, `bluer and duller than a maple's: ${own.map((v) => v.toFixed(2))}`); assert.equal(GUM.length, 3);
});

test('a stand has no flat bottom: its trees are rooted at different heights, one of them at the foot of the card', () => {
  const px = paintCards(), { PX, COLS } = CARD; for (const cell of [4, 5, 6]) {
    const x0 = (cell % COLS) * PX, y0 = Math.floor(cell / COLS) * PX, feet = []; for (let x = 0; x < PX; x++) for (let y = 0; y < PX * 0.5; y++) if (px[((y0 + y) * PX * COLS + x0 + x) * 4 + 3] > 128) { feet.push(y / PX); break; }
    feet.sort((a, b) => a - b); assert.ok(feet[0] < 0.03, `${cell} stands on the ground: ${feet[0]}`); assert.ok(feet[Math.floor(feet.length * 0.8)] - feet[Math.floor(feet.length * 0.1)] > 0.045, `${cell}: ${feet[Math.floor(feet.length * 0.1)]} .. ${feet[Math.floor(feet.length * 0.8)]}`);
  }
});

test('a stand is several trees: neighbours in it differ in tone, a tree on its own has the middle one, and no sky colours them', () => {
  for (const n of [2, 3, 5, 6, 7]) { const t = Array.from({ length: n }, (_, q) => toneOf(q, n)); assert.equal(new Set(t).size, n, `${t}`); assert.ok(Math.min(...t) === 0 && Math.max(...t) === 1, `${t}`); for (let q = 1; q < n; q++) assert.ok(n < 4 || Math.abs(t[q] - t[q - 1]) > 0.3, `${t}`); }
  assert.equal(toneOf(0, 1), 0.5);
  const px = paintCards(), { PX: N, COLS } = CARD, W = N * COLS, of = (cell) => { const h = new Map(); let n = 0, s = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = ((Math.floor(cell / COLS) * N + y) * W + (cell % COLS) * N + x) * 4; if (px[k + 3] < 255) { if (!px[k + 3]) assert.equal(px[k + 1], 128); continue; } h.set(px[k + 1], (h.get(px[k + 1]) || 0) + 1); n++; s += px[k + 1] / 255; } return [[...h.values()].filter((v) => v > n * 0.04).length, s / n]; };
  for (const kind of ['spruce', 'leafy', 'pine']) { const [one] = of(CARD[kind][0][0]), [many, mean] = of(CARD[kind][1][0]); assert.equal(one, 1, kind); assert.ok(many >= 4, `${kind}: ${many}`); assert.ok(Math.abs(mean - 0.5) < 0.17, `${kind}: as light as before on the whole, ${mean}`); }
  // turned leaves: one crown is redder, the next more golden; green ones only a little warmer or cooler
  const hue = (c, g) => { const own = g - 0.5, [A, B, C] = LEAF.CROWN, d = c.map((v) => v * (1 + A * own)); d[0] *= 1 + C * own; d[1] *= 1 + B * own * Math.min(1, Math.max(0, 1 - d[1] / d[0])); return d[1] / d[0]; };
  const gold = [0.62, 0.25, 0.03], green = [0.075, 0.118, 0.036]; assert.ok(hue(gold, 1) > hue(gold, 0) * 1.25, `${hue(gold, 0)} .. ${hue(gold, 1)}`); assert.ok(hue(green, 0) > 1.2 && hue(green, 1) > 1.2, 'green stays green');
});
test('a broadleaf far off is clouds of leaves with shade between them, not one lit ball', () => {
  // how much the light differs from one patch of a crown (a twelfth of it across) to the next, against within the patches
  const px = paintCards(), { PX: N, COLS } = CARD, W = N * COLS, S = 20, M = []; for (let y = 60; y < N - 40; y += S) for (let x = 40; x < N - 40 - S; x += S) { let s = 0, n = 0; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const k = ((y + j) * W + COLS / 4 * N + x + i) * 4; if (px[k + 3] > 200) { s += px[k] / 255; n++; } } if (n > S * S * 0.8) M.push(s / n); }
  const mean = M.reduce((a, b) => a + b, 0) / M.length, dev = Math.sqrt(M.reduce((a, b) => a + (b - mean) ** 2, 0) / M.length); assert.ok(M.length > 40 && dev / mean > 0.16, `${M.length}: ${dev / mean}`);
});

test('on a steep hillside the trees of a stand stand upright, each on its own card, with its foot on the slope; a cliff\'s are small', () => {
  const at = (sx, sz, thick = 1, size = 1, i = 5) => [...onSteep([100, 50, -30, true, size, sx, sz], thick, i)], some = (sx, sz) => { for (let i = 0; i < 500; i++) { const P = at(sx, sz, 1, 1, i); if (P.length) return P; } };
  assert.deepEqual(at(0.4, 0.3), [[100, 50, -30, true, 1, 0.4, 0.3]], 'a gentle slope keeps its stand'); assert.equal(at(0.8, 0.2).length, 3); assert.equal(at(0.8, 0.2, 0).length, 1, 'a tree on its own stays one'); assert.equal(at(0.8, 0.2, 1, 0.5).length, 1);
  for (const [sx, sz] of [[0.8, 0.2], [-0.9, 0.7]]) { const P = at(sx, sz); for (const [x, y, z, , size] of P) { assert.ok(Math.abs(y - (50 + (x - 100) * sx + (z + 30) * sz)) < 1e-9, 'on the slope'); assert.ok(size < 1, 'one tree, not a stand'); } for (let a = 0; a < 3; a++) for (let b = 0; b < a; b++) assert.ok(Math.hypot(P[a][0] - P[b][0], P[a][2] - P[b][2]) > 5, 'apart'); }
  assert.ok(some(1.75, 0)[0][4] < at(0.8, 0)[0][4] * 0.7);
  // no card is pulled further askew than its slope allows, and a steep one hardly at all
  const raw = new Uint16Array([20000, 20000, 128 + 256 * 3, 60, 80, 40]), g = spireGeometry(raw, () => [0, 0, 0, true, 1, 0.9, 0.7], [0, 0, 0]), L = g.attributes.lean, F = g.attributes.form; assert.equal(F.count, 12);
  for (let k = 0; k < 12; k++) { assert.ok(Math.hypot(L.getX(k), L.getY(k)) / 40 < STEEP.LEAN + 0.03); assert.equal(F.getZ(k), CARD.leafy[0][0]); }
});

test('rock walls are bare but for a tree here and there; woods up to 49 degrees stay whole', () => {
  const left = (s) => { let n = 0; for (let i = 0; i < 2000; i++) n += [...onSteep([0, 0, 0, true, 1, s, 0], 1, i)].length; return n / 6000; };
  for (const s of [0.7, 1, STEEP.WALL[0]]) assert.equal(left(s), 1, `${s}`); for (const s of [STEEP.WALL[1], 3]) assert.ok(Math.abs(left(s) - STEEP.CLING) < 0.03, `${s}: ${left(s)}`);
  let was = 1; for (let s = 1.2; s < 1.8; s += 0.1) { const n = left(s); assert.ok(n < was); was = n; } assert.ok(Math.abs(left((STEEP.WALL[0] + STEEP.WALL[1]) / 2) - (1 + STEEP.CLING) / 2) < 0.04);
  assert.ok(clings(0, 0.9999) && clings(9, 0) && !clings(9, 0.5)); assert.ok(STEEP.WALL[0] >= Math.tan(48 * Math.PI / 180));
  assert.deepEqual([...onSteep([0, 0, 0, true, 1, 1.5, 0], 1, 8)], [...onSteep([0, 0, 0, true, 1, 1.5, 0], 1, 8)], 'the same ones in every game');
});

test('a spruce near you: its trunk narrows all the way up into the tree, no post sawn off flat where the boughs fold away', () => {
  for (const [name, g] of [['whole', spruce(11, 8, 7, 11, 8, 3, 0.54)], ['a little way off', spruce(0, 6, 0, 4, 0, 2)]]) {
    const P = g.attributes.position, F = g.attributes.aFol, rim = new Map(); for (let i = 0; i < P.count; i++) if (F.getZ(i) < -0.5) { const y = P.getY(i).toFixed(2); rim.set(y, Math.max(rim.get(y) || 0, Math.hypot(P.getX(i), P.getZ(i)))); }
    const L = [...rim].map(([y, r]) => [+y, r]).sort((a, b) => a[0] - b[0]), top = L[L.length - 1]; assert.ok(top[0] > SPRUCE.TOP - 1 && top[1] < 0.03, `${name}: ends ${top[1]} m thick at ${top[0]} m`); for (let i = 1; i < L.length; i++) assert.ok(L[i][1] <= L[i - 1][1] + 1e-6, name);
    for (const [y, r] of L) if (y > SPRUCE.BASE) assert.ok(r < Math.max(0.03, spruceRadius(y)), `${name}: inside its boughs at ${y} m`);
  }
});
