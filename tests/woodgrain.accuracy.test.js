// Real wood, round poles, stones and tent cloth on what is built of plain boxes and poles (src/woodgrain.js, src/lifts.js Shape, src/camp.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { GRAIN, WOOD_GLSL, WOODS, grained, isWood } from '../src/woodgrain.js';
import { Shape } from '../src/lifts.js';
import { CAMP_DRAW } from '../src/camp.js';
import { poleShape } from '../src/poles.js';
import { setDown, sideParts } from '../src/roadside.js';

const rows = (g, n, s) => { const A = g.attributes[n].array, o = []; for (let i = 0; i < A.length; i += s) o.push([...A.subarray(i, i + s)]); return o; };
const len = (v) => Math.hypot(...v), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], near = (a, b, e = 1e-4) => Math.abs(a - b) < e;
const flat = (P, t) => { const [a, b, c] = [P[t], P[t + 1], P[t + 2]], u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]); return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; };

test('wood is told from steel, stone, paint, cloth and lamps by its colour', () => {
  for (const c of ['#7c6a55', '#64543f', '#8a6c4b', '#7a5a3b', '#7d6f60', '#6f6256', '#5f452c', '#3a2a20', '#6a543d', '#85735d']) assert.ok(isWood(c), c);
  for (const c of ['#8a8e90', '#33363a', '#8d8880', '#a9bcc2', '#5f8591', '#f2c200', '#f7e3b4', '#c8201c', '#eeede8', '#1d4fa0', '#26292c', '#77726a', '#4d7a4a']) assert.ok(!isWood(c), c);
  for (const c of [undefined, null, 'tint', '#fff', { front: true }]) assert.ok(!isWood(c));
});

test('a board: its grain runs the way it is long, in metres, rings where it is cut, the same piece at the same place', () => {
  for (const [h, l] of [[[0.8, 0.05, 0.1], 0], [[0.04, 1.1, 0.06], 1], [[0.05, 0.05, 1.4], 2]]) {
    const S = new Shape(true); S.at(0, 0, 0).box(0, 0, 0, ...h, '#7c6a55'); const g = S.geometry(), P = rows(g, 'position', 3), G = rows(g, 'grain', 4), N = rows(g, 'normal', 3); assert.equal(P.length, 36);
    P.forEach((p, i) => { const cut = Math.abs(N[i][l]) > 0.9; assert.equal(G[i][3], cut ? GRAIN.END : GRAIN.WOOD); if (!cut) assert.ok(near(G[i][0], p[l]), 'metres along it'); });
    for (let t = 0; t < 36; t += 3) if (G[t][3] === GRAIN.WOOD) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) assert.ok(near(Math.hypot(G[t + a][0] - G[t + b][0], G[t + a][1] - G[t + b][1]), len(P[t + a].map((v, i) => v - P[t + b][i]))), 'nothing is stretched');
    assert.equal(new Set(G.map((q) => q[2])).size, 1);
  }
  const id = (x) => { const S = new Shape(true); S.at(x, 5, 9).box(0, 1, 0, 1, 0.1, 0.1, '#7c6a55'); return S.gra[3]; }; assert.equal(id(3), id(3)); assert.notEqual(id(3), id(4)); assert.ok(id(-812.3) > 0 && id(-812.3) < 1);
  const S = new Shape(true); S.box(0, 0, 0, 1, 1, 1, '#8a8e90'); assert.ok(rows(S.geometry(), 'grain', 4).every((q) => q[3] === GRAIN.NONE)); assert.equal(new Shape().box(0, 0, 0, 1, 1, 1, '#7c6a55').geometry().attributes.grain, undefined, 'only where it is asked for');
});

test('a pole is round: lit the way out from its middle, also when it stands turned, and its ends are flat', () => {
  for (const [dx, dz] of [[0, 1], [0.6, 0.8]]) for (const [a, b] of [[[0, 0, 0], [0, 2, 0]], [[-1, 0.2, 0], [1, 0.2, 0.4]]]) {
    const S = new Shape(true); S.at(10, 3, -4, dx, dz).tube(a, b, 0.2, 0.2, 9, '#7a6146', true, GRAIN.BARK); const g = S.geometry(), P = rows(g, 'position', 3), N = rows(g, 'normal', 3), G = rows(g, 'grain', 4);
    const at = (p) => [10 + p[0] * dz + p[2] * dx, 3 + p[1], -4 - p[0] * dx + p[2] * dz], A = at(a), B = at(b), w = B.map((v, i) => (v - A[i]) / len(B.map((q, j) => q - A[j]))); let side = 0;
    P.forEach((p, i) => { assert.ok(near(len(N[i]), 1, 1e-3)); const r = p.map((v, k) => v - A[k]), s = dot(r, w), out = r.map((v, k) => v - w[k] * s); if (G[i][3] === GRAIN.BARK) { side++; assert.ok(dot(N[i], out) / 0.2 > 0.9999, 'straight out'); assert.ok(near(G[i][0], s, 1e-3)); } else { assert.equal(G[i][3], GRAIN.END); assert.ok(Math.abs(dot(N[i], w)) > 0.999); assert.ok(near(Math.hypot(G[i][0], G[i][1]), len(out), 1e-3)); } });
    assert.equal(side, 54);
  }
  { const b = sideParts('bench', 'alps'), r = sideParts('rail', 'west'), out = { pos: [], nor: [], col: [], gra: new Float32Array(b.n * 4 + 8) }; assert.equal(r.gra, null, 'a rusty rail is no wood'); setDown({ x: 5, z: 6, dx: 0, dz: 1 }, b, 1, 1, out, 2); assert.deepEqual([...out.gra.subarray(8)], [...b.gra]); assert.ok(b.gra.some((v, i) => i % 4 === 3 && v === GRAIN.WOOD)); }
  const T = new Shape(); T.tube([0, 0, 0], [0, 1, 0], 0.5, 0.1, 12, '#8a8e90'); for (const n of rows(T.geometry(), 'normal', 3)) assert.ok(n[1] > 0.3, 'a taper looks up a little');
  const p = poleShape().geometry(), k = rows(p, 'grain', 4).filter((q) => q[3] === GRAIN.WOOD).length; assert.ok(k > 60 && k < p.attributes.position.count, 'a power pole is wood, its fittings are not');
});

test('everything on a camp site: sound corners, lit from outside, cloth that bends', () => {
  for (const kind of Object.keys(CAMP_DRAW)) for (const id of [77, 4321, 99991]) {
    const S = new Shape(true); CAMP_DRAW[kind](S, { id, litUp: true, summer: true }); const g = S.geometry('#ffffff'), P = rows(g, 'position', 3); assert.ok([...g.attributes.normal.array].every(Number.isFinite) && P.flat().every(Number.isFinite)); assert.ok(P.length / 3 < 1700, `${kind}: ${P.length / 3} triangles`);
    for (let i = 0; i < S.nor.length; i += 4) { const f = flat(P, Math.floor(S.nor[i] / 3) * 3); assert.ok(dot(f, S.nor.slice(i + 1, i + 4)) >= -1e-9, `${kind}: a corner lit from behind`); }
    if (kind === 'tent' || kind === 'tunnel' || kind === 'bell') {   // neighbours on one curve: far fewer hard folds than faces
      const at = new Map(); rows(g, 'normal', 3).forEach((n, i) => { const k = P[i].map((v) => v.toFixed(4)).join(); (at.get(k) || at.set(k, []).get(k)).push(n); }); let soft = 0, all = 0; for (const L of at.values()) for (let i = 1; i < L.length; i++) { all++; if (dot(L[0], L[i]) > 0.94) soft++; } assert.ok(soft / all > 0.6, `${kind}: ${(soft / all).toFixed(2)}`);
    }
  }
  const S = new Shape(true); CAMP_DRAW.fire(S, { id: 5 }); const kinds = new Set(rows(S.geometry(), 'grain', 4).map((q) => q[3])); for (const k of [GRAIN.BARK, GRAIN.END, GRAIN.STONE]) assert.ok(kinds.has(k));
});

test('the stones of a fire ring: no two alike, none bigger than asked', () => {
  const one = (seed) => { const S = new Shape(true); S.stone(1, 2, 3, 0.2, 0.15, 0.1, '#77726a', seed); return S.pos; }, a = one(0.1), b = one(0.7); assert.equal(a.length, 80 * 9); assert.notDeepEqual(a, b); assert.deepEqual(a, one(0.1));
  for (const P of [a, b]) for (let i = 0; i < P.length; i += 3) { const d = Math.hypot((P[i] - 1) / 0.2, (P[i + 1] - 2) / 0.15, (P[i + 2] - 3) / 0.1); assert.ok(d > 0.45 && d < 1.5, `${d}`); }
});

test('the shader goes into three.js, once, keeps what was there, and is gone where a grain is finer than a dot', () => {
  let was = 0; const m = new THREE.MeshLambertMaterial({ vertexColors: true }); m.onBeforeCompile = () => was++; m.customProgramCacheKey = () => 'mine'; grained(m); assert.equal(m.customProgramCacheKey(), 'mine|grain-3');
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; m.onBeforeCompile(sh); assert.equal(was, 1);
  assert.ok(sh.vertexShader.includes('vGrain = grain;')); assert.equal(sh.fragmentShader.split('float woodTone(').length, 2); assert.ok(sh.fragmentShader.indexOf('woodTone(vGrain') > sh.fragmentShader.indexOf('#include <color_fragment>')); assert.ok(!/texture|sampler/.test(WOOD_GLSL), 'nothing to load'); assert.ok(WOODS.FAR[1] < 40);
  assert.throws(() => { const q = grained(new THREE.MeshLambertMaterial()); q.onBeforeCompile({ uniforms: {}, vertexShader: '', fragmentShader: '' }); });
});

test('wood, bark and stone among painted things are rough: no log shines like a bus stop', async () => {
  const { wettenAs } = await import('../src/rain.js'), { MATTER, GRAINED } = await import('../src/matter.js');
  const make = (g) => { const m = new THREE.MeshLambertMaterial({ vertexColors: true }), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; wettenAs(g ? grained(m) : m, 'roof').onBeforeCompile(sh, null); return sh.fragmentShader; };
  const a = make(true), b = make(false); assert.equal(a.split(GRAINED).length, 2); assert.ok(!b.includes('vGrain')); assert.ok(a.indexOf(GRAINED) > a.indexOf('matter(vec4(') && a.indexOf(GRAINED) < a.indexOf('matR *= 1.0 -'), 'after the paint, before the rain');
  assert.ok(MATTER.wood.R > MATTER.paint.R + 0.2 && MATTER.bark.R > MATTER.wood.R && MATTER.wall.R > MATTER.wood.R);
});
