// What stands by a lake, mirrored in it (src/mirror.js): held against the real thing, a ray followed from the eye to the water and up from there
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MIRROR, mirrorOf, meets, shapeOf, TreeMirror, MIRROR_GLSL } from '../src/mirror.js';
import { calmOf, CALM } from '../src/water.js';

const L = 100, eye = { x: 0, y: L + 2.4, z: 0 }, out = () => new Float32Array(MIRROR.N * 12);
const tree = (x, z, foot, s = 1, kind = 0, wide = 1) => [x, z, foot, s, kind, wide];
// where the eye sees the dot of water that mirrors the point (x, y, z), and the ray that leaves it
const spot = (x, y, z) => { const t = (eye.y - L) / (eye.y - L + y - L), w = [eye.x + (x - eye.x) * t, eye.z + (z - eye.z) * t]; return { w, d: [w[0] - eye.x, eye.y - L, w[1] - eye.z] }; };
const sees = (o, x, y, z, yaw = 0) => { const { w, d } = spot(x, y, z); return meets(o, eye, yaw, w[0], w[1], ...d); };

test('a tree over there is seen upside down where the mirror has it: to its tip and no higher, as wide as it is and no wider', () => {
  for (const [x, z, foot] of [[0, -60, L + 1], [14, -40, L + 3], [-50, -100, L + 9]]) for (const kind of [0, 1]) {
    const S = shapeOf(kind), o = mirrorOf(tree(x, z, foot, 1.2, kind), [], eye, L, 0, out()), top = foot + S.top * 1.2, d = Math.hypot(x, z), px = -z / d, pz = x / d;
    assert.ok(sees(o, x, top - 0.6, z) >= 0, 'just under its tip'); assert.equal(sees(o, x, top + 0.5, z), -1, 'over it: sky'); assert.ok(sees(o, x, foot + 1, z) >= 0);
    const R = S.R * 1.2, low = foot + S.T[4] * 1.2 * 0.6; assert.ok(sees(o, x + px * R * 0.45, low, z + pz * R * 0.45) >= 0); assert.equal(sees(o, x + px * (R + 0.8), low, z + pz * (R + 0.8)), -1, 'beside it: sky');
  }
});
test('the way you look does not move it, and what is behind you is not in it', () => {
  const T = tree(20, -50, L + 2, 1), y = L + 8; for (const yaw of [0, 0.5, -0.9]) assert.ok(sees(mirrorOf(T, [], eye, L, yaw, out()), 20, y, -50, yaw) >= 0, `${yaw}`);
  assert.ok(mirrorOf(T, [], eye, L, Math.PI, out()).every((v, i) => i % 4 > 1 || v === -9));
});
test('a near tree stands before a far one, and only what is past the water is mirrored in it', () => {
  const o = mirrorOf([...tree(0, -20, L + 1, 0.6), ...tree(0, -105, L + 4, 5)], [], eye, L, 0, out()); assert.equal(sees(o, 0, L + 3, -20), 0); assert.equal(sees(o, 0, L + 62, -105), 1, 'over the near one, the far one');
  assert.equal(meets(o, eye, 0, 0, -30, 0, 0.02, -1), 1, 'water behind the near tree does not show that tree');
});
test('a house: its wall from corner to corner, to its roof', () => {
  const wall = [[-6, -45, 6, -40, L + 1, L + 8, 0.5]], o = mirrorOf([], wall, eye, L, 0, out()); for (const k of [0.05, 0.5, 0.95]) { const x = -6 + 12 * k, z = -45 + 5 * k; assert.ok(sees(o, x, L + 7.6, z) >= 0, `${k}`); assert.equal(sees(o, x, L + 8.5, z), -1); }
  assert.equal(sees(o, -7.5, L + 4, -45.6), -1); assert.equal(sees(o, 7.5, L + 4, -39.4), -1);
});
const world = (n = 400) => { const T = Array.from({ length: n }, (_, i) => [((i * 37) % 200) - 100, L + 2, -40 - ((i * 53) % 120), 1, i % 2]); return { T, eachTree: (a, b, c, d, f) => { for (const t of T) if (t[0] >= a && t[0] <= b && t[2] >= c && t[2] <= d) f(...t); }, treeCount: () => T.length, buildings: { built: 1, list: [{ outer: [[[30, -50], [38, -50], [38, -42], [30, -42]]], base: L + 1, top: L + 6, roofY: L + 9 }] }, terrain: { has: () => true, ground: (x, z) => (z < -35 ? L + 2 : L - 3) }, coverAt: () => [128, 128, 64], tintAt: () => null }; };
const lake = (o = {}) => ({ flat: true, level: L, cls: 'lake', box: [-60, 60, -35, -4], outer: [[-60, -4], [60, -4], [60, -35], [-60, -35]], holes: [], ...o });
test('gathered a little a frame, every tree once, the land and its colour too; nothing without a lake near, under ice or from below', () => {
  const m = new TreeMirror(), W = world(), P = [lake()], at = { x: 0, y: L + 2.4, z: 0 }; let n = 0; while ((m.job || !n) && n < 500) { m.update(W, P, at, 0, 1, () => false, n * 16); n++; } m.update(W, P, at, 0, 1, () => false, n * 16);
  const kinds = [0, 0, 0, 0]; for (let i = 4; i < m.trees.length; i += 6) kinds[m.trees[i]]++; assert.equal(kinds[0] + kinds[1], 400); assert.ok(kinds[3] > 100); assert.equal(m.walls.length, 4); assert.ok(Math.abs(m.uniforms.mirG.value.r - (128 / 255) ** 2.2 * MIRROR.LIT) < 1e-6); assert.ok(m.uniforms.mirC.value.w === 1 && m.out.some((v) => v > 0));
  const C = m.uniforms.mirC.value; m.update(W, P, at, 0, 0); assert.equal(C.w, 0); m.update(W, P, at, 0, 1); assert.equal(C.w, 1); m.update(W, P, { ...at, y: L - 1 }, 0, 1); assert.equal(C.w, 0); m.update(W, [lake({ cls: 'ocean' })], at, 0, 1); assert.equal(C.w, 0); m.update(W, P, { ...at, z: 300 }, 0, 1); assert.equal(C.w, 0);
});
test('made again only when the eye has moved or turned, every other frame at most', () => {
  const m = new TreeMirror(), W = world(50), P = [lake()], at = { x: 0, y: L + 2.4, z: 0 }; for (let i = 0; i < 300; i++) m.update(W, P, at, 0, 1, () => false, i); let made = 0; for (let i = 0; i < 20; i++) made += m.update(W, P, at, 0.05, 1, () => false, 300 + i); assert.equal(made, 0, 'standing still costs nothing');
  for (let i = 0; i < 20; i++) made += m.update(W, P, { ...at, x: i * 0.2 }, 0, 1, () => false, 330 + i); assert.ok(made >= 9 && made <= 11, `${made}`); assert.equal(m.update(W, P, { ...at, x: 3.8 }, 0.5, 1, () => false, 360), true, 'turned: at once');
});
test('a pond lies calm, a big lake has all its waves', () => {
  const sq = (s, o) => ({ flat: true, outer: [[0, 0], [s, 0], [s, s], [0, s]], holes: [], ...o }); assert.equal(calmOf(sq(20)), 1); assert.equal(calmOf(sq(CALM.LAKE + 1)), 0); assert.ok(calmOf(sq(60)) > calmOf(sq(150)) && calmOf(sq(150)) > 0.2); const a = sq(300), b = sq(300); a.parts = b.parts = [a, b]; assert.equal(calmOf(a), 0, 'a lake in two pieces is one lake');
});
test('wired in: drawn into every lake, for the camera as it is, before the frame', () => {
  const w = readFileSync(new URL('../src/water.js', import.meta.url), 'utf8'), main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'); assert.ok(w.includes('standing(vWP, Rf, uHorizon, low)') && /SKY_THERE_GLSL [^;]*\+ MIRROR_GLSL/.test(w)); assert.ok(main.indexOf('world.water.reflect(world, S.camera)') < main.indexOf('post.render(S.scene')); assert.equal((MIRROR_GLSL.match(/texture2D/g) || []).length, 1);
});
