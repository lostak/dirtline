// No two trees alike (src/stature.js habit): each with an outline of its own, the same for everybody, drawn as it is reckoned, its shadow as wide
// as itself, and no wider beside a trail than there is room for.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { HABIT, HABIT_GLSL, habit, habitOf, wideAt, roomFor, outgrown, STATURE } from '../src/stature.js';
import { treeMaterial, treeGeometries } from '../src/world.js';
import { plantChunk } from '../src/forest.js';
import { SPRUCE } from '../src/foliage.js';

const spots = Array.from({ length: 900 }, (_, i) => [-3000 + (i % 30) * 4.3 + ((i * 7) % 5) * 0.3, 1200 + Math.floor(i / 30) * 4.1 + ((i * 3) % 7) * 0.2]);

test('the numbers of a tree cover their whole range evenly, and neighbours differ', () => {
  const all = spots.map(([x, z]) => habitOf(x, z)); for (const [k, lo, hi] of [['wide', ...HABIT.WIDE], ['taper', -HABIT.TAPER, HABIT.TAPER], ['hang', ...HABIT.HANG], ['way', 0, 6.2832]]) {
    const v = all.map((o) => (o[k] - lo) / (hi - lo)); assert.ok(v.every((q) => q >= 0 && q <= 1)); const n = [0, 0, 0, 0]; for (const q of v) n[Math.min(3, Math.floor(q * 4))]++; assert.ok(Math.min(...n) > 900 / 4 * 0.6, `${k}: ${n}`);
    let d = 0; for (let i = 1; i < v.length; i++) d += Math.abs(v[i] - v[i - 1]); assert.ok(d / v.length > 0.15, `${k}: neighbours alike`); }
  assert.deepEqual(habitOf(12.5, -7), habitOf(12.5, -7));
});

test('the trunk stands where it stood, nothing goes far, the top leans no more than a wind would bend it', () => {
  for (const [x, z] of spots.slice(0, 200)) { const f = habit([0, 0, 0], x, z); assert.ok(Math.hypot(...f) < 1e-9); const top = habit([0, HABIT.H, 0], x, z); assert.ok(Math.hypot(top[0], top[2]) < 0.5 && Math.abs(top[1] - HABIT.H) < 1e-9);
    for (const h of [2, 5, 9]) for (const a of [0, 1.5, 3, 4.5]) { const r = SPRUCE.R * (1 - h / 14), p = habit([Math.cos(a) * r, h, Math.sin(a) * r], x, z), o = Math.hypot(p[0], p[2]); assert.ok(o > r * 0.4 && o < r * 1.6, `${o} of ${r}`); assert.ok(p[1] > h - 0.32 * r && p[1] < h + 0.08 * r); } }
});

test('the outlines of a wood differ: as slim as a pole, as wide as the shape, pointed and blunt', () => {
  const g = treeGeometries().coniferHero.attributes.position, ratio = spots.slice(0, 120).map(([x, z]) => { let low = 0, up = 0; for (let i = 0; i < g.count; i += 2) { const p = habit([g.getX(i), g.getY(i), g.getZ(i)], x, z), r = Math.hypot(p[0], p[2]); if (g.getY(i) < 6) low = Math.max(low, r); else if (g.getY(i) > 8) up = Math.max(up, r); } return [low, up / low]; });
  for (const k of [0, 1]) { const v = ratio.map((q) => q[k]).sort((a, b) => a - b); assert.ok(v[108] / v[12] > 1.25, `${v[12]} .. ${v[108]}`); }
});

// the shader's few lines, run as JS
test('the shader does the same sums', () => {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; treeMaterial().onBeforeCompile(sh); assert.ok(sh.vertexShader.includes(HABIT_GLSL)); assert.ok(sh.vertexShader.indexOf('transformed = habit(') < sh.vertexShader.indexOf('float bend'));
  const nums = (re) => HABIT_GLSL.match(re).slice(1).map((s) => s.split(',').map(Number)); const [ax, az] = nums(/at\.x \* vec4\(([^)]+)\) \+ at\.y \* vec4\(([^)]+)\)/); assert.deepEqual(ax.map((v, i) => [v, az[i]]), HABIT.AT);
  const has = (s) => assert.ok(HABIT_GLSL.replace(/\s+/g, ' ').includes(s), s); has(`mix(${HABIT.WIDE.map((v) => v.toFixed(2)).join(', ')}, q.x)`); has(`${HABIT.TAPER} * (q.y * 2.0 - 1.0) * (0.5 - clamp(p.y / ${HABIT.H}, 0.0, 1.0))`); has(`${HABIT.SIDE} * dot(p.xz, vec2(cos(a), sin(a))) / max(r, 0.01)`); has(`way + p.y * ${HABIT.TURN}`); has(`mix(${HABIT.HANG.join(', ')}, q.z) * mix(1.0, ${HABIT.LEAF}, leaf) * r).xzy`);
});

test('beside a trail one that spreads wide counts with its own width; the tallest stand out over the wood', () => {
  let less = 0; for (const [x, z] of spots) { const r = roomFor(3, x, z); assert.ok(r <= 3 && r > 1.9); if (r < 3) less++; assert.ok(SPRUCE.R * wideAt(habitOf(x, z), 1) * (1 + HABIT.SIDE) * r / 3 <= SPRUCE.R + 1e-9); } assert.ok(less > 90 && less < 800, `${less}`); assert.equal(roomFor(Infinity, 1, 2), Infinity);
  assert.equal(outgrown(0.5), 1); assert.equal(outgrown(STATURE.TALL[0]), 1); assert.ok(Math.abs(outgrown(1) - 1 - STATURE.TALL[1]) < 1e-9);
  const s = []; for (let i = -6; i < 6; i++) for (let j = -6; j < 6; j++) { const t = plantChunk({ canopyAt: () => 1, clear: () => true, has: () => true, ground: () => 0, leafyAt: () => 0 }, i, j, 4.4).trees; for (let k = 0; k < t.length; k += 5) s.push(t[k + 3]); } const tall = s.filter((v) => v > 1.36).length / s.length; assert.ok(tall > 0.05 && tall < 0.17, `${tall}`); assert.ok(Math.max(...s) <= 1.35 * (1 + STATURE.TALL[1]) + 1e-6);
});
