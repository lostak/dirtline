// The skins of walls and roofs (src/skins.js): a dot shows exactly what lies in it, a slope is the slope of the shape it stands for, the
// shade lies where a ray to the sun meets a rib, a plank or a lap, and the shader reckons with the same numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SKIN, share, skinAt, SKIN_PARS, SKIN_NORMAL, SKIN_SHEEN, skinLights, skinNormal, jointShade, leanOf } from '../src/skins.js';
import { COAT, RELIEF, paintCoats } from '../src/facade-paint.js';
import { facadeMaterial } from '../src/buildings.js';
import { eaveLights } from '../src/eaveshade.js';
import * as THREE from '../vendor/three.module.min.js';

let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, fr = (x) => x - Math.floor(x);
const sunOf = () => { const a = rnd() * 6.283, h = 0.15 + rnd() * 0.85, s = Math.sqrt(1 - h * h); return [s * Math.cos(a), s * Math.sin(a), h]; };

test('the share of a dot is what counting points in it gives, for dots of any size', () => {
  for (let n = 0; n < 400; n++) {
    const E = 0.05 + rnd(), a = rnd() * E * 0.6, b = a + rnd() * (E - a), w = 0.001 + rnd() * E * 3, x = rnd() * 40 - 20; let c = 0;
    for (let i = 0; i < 2000; i++) { const t = fr((x + ((i + 0.5) / 2000 - 0.5) * w) / E) * E; if (t >= a && t < b) c++; }
    const s = share(x, a, b, w, E); assert.ok(Math.abs(s - c / 2000) < 0.004, `${s} ${c / 2000}`); assert.ok(s >= -1e-9 && s <= 1 + 1e-9);
  }
  for (const w of [1, 7.3, 50]) assert.ok(Math.abs(share(0.37, 0.01, 0.03, w, 0.1) - 0.2) < 0.021 / w * 1.01, 'from afar: the mean');
});
test('tin waves and roof tiles lean as steeply as the shape they stand for', () => {
  const T = SKIN.TILES, I = SKIN.IRON, s = [0, -0.5, 0.8], tile = (u) => T.HIGH * Math.sin(Math.PI * fr(u / T.EVERY)), tin = (u) => I.HIGH * Math.sin(2 * Math.PI * u / I.EVERY), d = 1e-6;
  for (let n = 0; n < 500; n++) {
    const u = rnd() * 4; if (Math.min(fr(u / T.EVERY), 1 - fr(u / T.EVERY)) > 0.001) assert.ok(Math.abs(skinAt(COAT.TILES, u, 0.1, s).gu - (tile(u + d) - tile(u - d)) / 2 / d) < 1e-3);
    assert.ok(Math.abs(skinAt(COAT.IRON, u, 0.1, s).gu - (tin(u + d) - tin(u - d)) / 2 / d) < 1e-3);
  }
  // logs: up on the lower half of each leans down, the upper half up, the middle looks straight out
  const L = SKIN.LOGS.EVERY; for (const f of [0.1, 0.3]) { const a = skinAt(COAT.LOGS, 0, L * (3 + f), s).gv, b = skinAt(COAT.LOGS, 0, L * (4 - f), s).gv; assert.ok(a > 0.1 && Math.abs(a + b) < 1e-9); }
  assert.ok(Math.abs(skinAt(COAT.LOGS, 0, L * 3.5, s).gv) < 1e-9);
});
test('ribs and planks: shade just where the way to the sun meets one, on the side away from it', () => {
  for (const [coat, R] of [[COAT.SEAM, SKIN.SEAM], [COAT.BOARDS, SKIN.BOARDS]]) { let lit = 0, dark = 0;
    for (let n = 0; n < 3000; n++) {
      const u = rnd() * R.EVERY, s = sunOf(), on = u < R.WIDE; let hit = false;
      if (!on) for (let t = 0; t < R.HIGH / s[2] && !hit; t += 0.0004) { const x = u + s[0] * t; hit = fr(x / R.EVERY) * R.EVERY < R.WIDE; }
      const edge = Math.abs(Math.abs(s[0]) * R.HIGH / s[2] - (s[0] > 0 ? R.EVERY - u : u - R.WIDE)); if (!on && edge < 0.001) continue;
      const got = skinAt(coat, u + 6 * R.EVERY, 0, s, 1e-5).dark; assert.ok(Math.abs(got - (hit ? SKIN.MOST : 0)) < 1e-4, `${coat}: ${u} ${s} ${got}`); if (hit) dark++; else lit++;
    }
    assert.ok(lit > 500 && dark > 200, `${lit} ${dark}`);
    // its two flanks lean away from one another, its top and the sheet between lie flat
    const g = (u) => skinAt(coat, u, 0, [0, 0, 1], 1e-5).gu; assert.ok(g(R.EDGE / 2) > 0.5 && g(R.WIDE - R.EDGE / 2) < -0.5 && Math.abs(g((R.WIDE + R.EVERY) / 2)) < 1e-9); if (coat === COAT.BOARDS) assert.ok(Math.abs(g(R.WIDE / 2)) < 1e-9);
  }
});
test('laps: the board above shades the top of the one below when the sun stands above, never when it stands below', () => {
  for (const [coat, E, T] of [[COAT.SIDING, SKIN.SIDING.COURSE, SKIN.SIDING.THICK], [COAT.SLATE, SKIN.SLATE.COURSE, SKIN.SLATE.THICK], [COAT.TILES, SKIN.TILES.COURSE, SKIN.TILES.THICK]]) for (let n = 0; n < 1500; n++) {
    const v = rnd() * E, s = sunOf(), up = E - v, reach = s[1] / s[2] * T; if (Math.abs(up - reach) < 0.0005 || reach > E - T) continue;
    const got = skinAt(coat, 0.01, v + 5 * E, s, 1e-5, 1e-5); assert.ok(Math.abs(got.dark - (up < reach ? SKIN.MOST : 0)) < 1e-4, `${coat} ${v} ${s} ${got.dark}`);
    if (v < T * 0.9) assert.ok(Math.abs(got.gv - SKIN.LIP) < 1e-4); else if (v > T * 1.1 && v < E - 1e-4) assert.ok(Math.abs(got.gv) < 1e-4);
  }
});
test('from afar a skin is even: no slope is left, and the shade is its mean wherever the dot lies', () => {
  for (const coat of [COAT.SEAM, COAT.BOARDS, COAT.IRON, COAT.TILES, COAT.LOGS, COAT.SIDING, COAT.SLATE]) { const s = [0.5, 0.5, 0.7071], all = []; for (let i = 0; i < 60; i++) all.push(skinAt(coat, i * 0.173, i * 0.131, s, 4, 4)); for (const k of ['gu', 'gv', 'dark']) { const v = all.map((o) => o[k]), d = Math.max(...v) - Math.min(...v); assert.ok(d < 0.04, `${coat} ${k} ${d}`); } }
  for (const coat of [COAT.PLASTER, COAT.STONE, COAT.BRICK, COAT.LEAVES, COAT.LAWN]) assert.deepEqual(skinAt(coat, 0.3, 0.4, [0.5, 0.5, 0.7]), { gu: 0, gv: 0, dark: 0 });
});
test('ribs, planks and courses lie where the paint has them', () => {
  const N = COAT.N, px = paintCoats(N), at = (c, i, j) => px[(c * N * N + j * N + i) * 4], M = COAT.M;
  // the brightest line of a tin roof is its rib, the darkest of a boarded wall the joints: at every plank's edge
  const col = (c) => Array.from({ length: N }, (_, i) => { let s = 0; for (let j = 0; j < N; j++) s += at(c, i, j); return s / N; }), row = (c) => Array.from({ length: N }, (_, j) => { let s = 0; for (let i = 0; i < N; i++) s += at(c, i, j); return s / N; });
  const mean = (a, f) => { const v = a.filter((_, i) => f((i + 0.5) / N * M)); return v.reduce((s, x) => s + x, 0) / v.length; };
  const seam = col(COAT.SEAM), S = SKIN.SEAM; assert.ok(mean(seam, (u) => fr(u / S.EVERY) * S.EVERY < S.WIDE) > mean(seam, (u) => fr(u / S.EVERY) > 0.3) * 1.02);
  const wood = col(COAT.BOARDS), W = SKIN.BOARDS.WIDE; assert.ok(Math.abs(SKIN.BOARDS.EVERY / W - 2) < 1e-9 && mean(wood, (u) => fr(u / W) < 0.06 || fr(u / W) > 0.96) < mean(wood, (u) => fr(u / W) > 0.2 && fr(u / W) < 0.8) * 0.75);
  for (const [c, E] of [[COAT.SIDING, SKIN.SIDING.COURSE], [COAT.SLATE, SKIN.SLATE.COURSE], [COAT.TILES, SKIN.TILES.COURSE]]) { const r = row(c); assert.ok(Math.abs(M / E - Math.round(M / E)) < 1e-9 && mean(r, (v) => fr(v / E) > 0.9) < mean(r, (v) => fr(v / E) > 0.2 && fr(v / E) < 0.8) * 0.97, `${c}`); }
});
test('the slopes in the paint: stones, bricks, plaster and hedges have some, every other coat is level, and from afar all are', () => {
  const N = COAT.N, px = paintCoats(N), M = COAT.M, rough = [COAT.PLASTER, COAT.STONE, COAT.BRICK, COAT.LEAVES, COAT.FLOWERS];
  for (let c = 0; c < COAT.COUNT; c++) {
    const S = []; let su = 0, sv = 0, sq = 0, curl = 0; for (let i = 0; i < N * N; i++) { const p = (c * N * N + i) * 4, g = leanOf(px[p + 2], px[p + 3]); S.push(g); su += g[0]; sv += g[1]; sq += g[0] ** 2 + g[1] ** 2; }
    const all = Math.sqrt(sq / N / N); if (!rough.includes(c)) { assert.equal(all, 0, `${c} is level`); continue; }
    assert.ok(all > 0.03 && all < 0.6, `${c}: ${all}`); assert.ok(Math.hypot(su, sv) / N / N < 0.02 && Math.hypot(su, sv) / N / N < all * 0.1, `${c}: level on the whole`);
    // they are the slopes of one surface: up and down add to nothing along every row and column (where none is steeper than a byte can say)
    const d = M / N; for (let j = 0; j < N; j += 7) { let a = 0, b = 0; for (let i = 0; i < N; i++) { a += S[j * N + i][0] * d; b += S[i * N + j][1] * d; } assert.ok(Math.abs(a) < 0.022 && Math.abs(b) < 0.022, `${c} ${j}: ${a} ${b}`); }
  }
  // a brick's lower edge leans down, its upper edge up, its middle nearly out: 26 courses, joint below
  const row = (f) => { let s = 0, n = 0; for (let k = 0; k < 26; k++) { const j = Math.floor((k + f) / 26 * N); for (let i = 0; i < N; i++) { s += leanOf(128, px[(COAT.BRICK * N * N + j * N + i) * 4 + 3])[1]; n++; } } return s / n; };
  assert.ok(row(0.13) > 0.15 && row(1) < -0.15 && Math.abs(row(0.6)) < 0.03, `${row(0.13)} ${row(1)} ${row(0.6)}`);
});
test('joints: the lower the sun over the wall the less of it gets into them, none is lost on a stone', () => {
  for (const c of [COAT.STONE, COAT.BRICK]) { let was = -1; for (const t of [0, 0.3, 1, 2, 20]) { const s = [t * 0.6, t * 0.8, 1], d = jointShade(c, 1, s); assert.ok(d >= was && d <= SKIN.MOST); was = d; assert.equal(jointShade(c, 0, s), 0); assert.ok(Math.abs(d - SKIN.MOST * Math.min(1, t * RELIEF.JOINT[c])) < 1e-9); assert.ok(SKIN_NORMAL.includes(RELIEF.JOINT[c].toFixed(5))); } assert.equal(was, SKIN.MOST); }
  assert.equal(jointShade(COAT.PLASTER, 1, [1, 1, 0.1]), 0); assert.ok(SKIN_NORMAL.includes(`(coat.ba * 255.0 - 128.0) * ${(RELIEF.MOST / 127).toFixed(5)}`));
});
test('the shader has the same numbers, reads the sun before the light is added, and looks at no picture more', () => {
  const n = (v) => v.toFixed(5), all = SKIN_NORMAL; for (const R of [SKIN.SEAM, SKIN.BOARDS]) for (const v of [R.EVERY, R.WIDE, R.HIGH, R.EDGE, R.LEAN, R.EVERY - R.WIDE]) assert.ok(all.includes(n(v)), `${v}`);
  for (const [E, T] of [[SKIN.SIDING.COURSE, SKIN.SIDING.THICK], [SKIN.SLATE.COURSE, SKIN.SLATE.THICK], [SKIN.TILES.COURSE, SKIN.TILES.THICK]]) assert.ok(all.includes(`* ${n(T)} / l.z, ${n(E - T)})`) && all.includes(`skinShare(vFac.y, ${n(E)} - L, ${n(E)}, w.y, ${n(E)})`));
  assert.ok(all.includes(n(2 * Math.PI * SKIN.IRON.HIGH / SKIN.IRON.EVERY)) && all.includes(n(Math.PI * SKIN.TILES.HIGH / SKIN.TILES.EVERY)) && !/texture/.test(all + SKIN_PARS + SKIN_SHEEN));
  const lit = skinLights(eaveLights(THREE.ShaderChunk.lights_fragment_begin)), a = lit.indexOf('treeSS.x *= skinSun'), b = lit.indexOf('RE_Direct( directLight', a); assert.ok(a > 0 && b > a && lit.split('treeSS.x *= skinSun').length === 2); assert.ok(skinNormal('X').startsWith('X'));
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }, m = facadeMaterial(); m.onBeforeCompile(sh, { capabilities: { isWebGL2: true } });
  for (const t of ['float skinBare = 1.0', 'skinBare *= 1.0 - max(b.a', 'treeSS.x *= skinSun', 'skinSun = 1.0 -', 'directionalLights[0].color * treeSS.x * k']) assert.equal(sh.fragmentShader.split(t).length, 2, t);
  assert.ok(sh.fragmentShader.indexOf('skinBare *= 1.0 - max') < sh.fragmentShader.indexOf('skinSun = 1.0 -') && sh.fragmentShader.indexOf('skinSun = 1.0 -') < sh.fragmentShader.indexOf('treeSS.x *= skinSun'));
});
test('a metal roof mirrors little, the more the flatter one looks along it', () => { const S = SKIN.SHEEN; assert.ok(S.LOW < S.HIGH && S.HIGH < 0.2 && S.GREY > 0.5); });
