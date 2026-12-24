// Dry country (src/scrub.js, src/soil.js, src/grass.js): sagebrush out to the horizon on the same spots as the shrubs round
// the rider, one coming up as the other goes down; dusty trails; most of the ground bare.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { Scrub, SCRUB, CHUNK, FADE, scrubChunk, scrubGeometry, scrubMaterial } from '../src/scrub.js';
import { plantUnder, sageColor, shrubColor, UNDER, PLANT, C } from '../src/understory.js';
import { Grass, STEPPE } from '../src/grass.js';
import { dirtTint, SOIL } from '../src/soil.js';

const view = (dry = 1, o = {}) => ({ canopyAt: () => 0, dryAt: () => dry, has: () => true, ground: (x, z) => 900 + x * 0.1, normalY: () => 1, trailEdge: (x) => Math.abs(x) - 0.8, blocked: (x, z) => x > 40 && x < 60, ...o });
const world = (dry = 1) => ({ dryAt: () => dry, canopyAt: () => 0, terrain: { has: () => true }, ground: (x) => 900 + x * 0.1, normal: () => ({ x: 0, y: 1, z: 0 }), index: { nearest: (x, z, r) => (Math.abs(x) < r ? { dist: Math.abs(x), trail: { width: 1.6 } } : null) }, features: { height: () => 0 }, wet: () => false, nearLift: () => false, bridges: null, tintAt: () => [150, 130, 95], coverAt: () => [150, 130, 95] });
const list = (a, n) => { const o = new Set(); for (let i = 0; i < a.length; i += n) o.add(`${a[i].toFixed(2)} ${a[i + 2].toFixed(2)}`); return o; };

test('the far shrubs are the near ones: the same spots, sizes and colours, on the ground, off the trail', () => {
  for (const q of ['low', 'medium', 'high']) {
    const S = UNDER[q].S, near = new Set(), far = new Set(), size = new Map(); let n = 0;
    for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) { const p = plantUnder(view(), i, j, S); for (const s of list(p.shrubs, 6)) near.add(s); for (let k = 0; k < p.shrubs.length; k += 6) size.set(`${p.shrubs[k].toFixed(2)} ${p.shrubs[k + 2].toFixed(2)}`, p.shrubs[k + 3]); }
    for (let i = -2; i < 2; i++) for (let j = -2; j < 2; j++) {
      const c = scrubChunk(view(), i, j, S); for (const s of list(c.at, 4)) far.add(s); n += c.n;
      for (let k = 0; k < c.n; k++) { const [x, y, z, s] = c.at.subarray(k * 4, k * 4 + 4); assert.ok(Math.abs(y - (900 + x * 0.1 - 0.08)) < 1e-3); assert.ok(Math.abs(x) - 0.8 >= PLANT.TRAIL_GAP - 1e-3); assert.ok(!(x > 40 && x < 60)); assert.equal(s, size.get(`${x.toFixed(2)} ${z.toFixed(2)}`)); assert.equal(Math.abs(c.look[k * 4 + 3]), 1); }
    }
    assert.deepEqual([...far].sort(), [...near].sort(), q); assert.ok(n > 300);
  }
  assert.equal(scrubChunk(view(0, { canopyAt: () => 0.6 }), 0, 0, 2.6).n, 0, 'none in the woods'); assert.equal(scrubChunk(view(1, { canopyAt: () => undefined }), 0, 0, 2.6).incomplete, true);
});

test('round the rider: only the ring past the near shrubs, only what is in view, within budget; nothing in a wood', () => {
  for (const q of ['low', 'medium', 'high']) {
    const s = new THREE.Scene(), W = new Scrub(s), cam = new THREE.PerspectiveCamera(70, 0.5); cam.position.set(300, 901, 0); cam.updateMatrixWorld(); W.setQuality(q);
    const wood = { ...world(0), canopyAt: () => 0.8 }; W.update(wood, 300, 0, 1e9, cam); assert.ok(!W.mesh.visible && W.mesh.geometry.instanceCount === 0); W.reset();
    W.update(world(), 300, 0, 1e9, cam); const g = W.mesh.geometry, at = g.attributes.at.array; assert.ok(W.mesh.visible && g.instanceCount > 60 && g.instanceCount <= SCRUB[q].MAX, `${q}: ${g.instanceCount}`);
    for (let i = 0; i < g.instanceCount; i++) { const dx = at[i * 4] - 300, dz = at[i * 4 + 2], d = Math.hypot(dx, dz); assert.ok(d >= UNDER[q].R - 11.01 && d <= SCRUB[q].R + 3.01); assert.ok(dz < 12, 'behind the camera'); }
    W.update(world(), 300, 0, 1e9, null); assert.ok(g.instanceCount <= SCRUB[q].MAX);
    if (q === 'low') { const all = g.instanceCount, area = Math.PI * (SCRUB.low.R ** 2 - 22 ** 2); assert.ok(all === SCRUB.low.MAX || Math.abs(all / area * UNDER.low.S ** 2 - PLANT.SAGE / 2) < 0.06, `${all}`); assert.ok(g.index.count / 3 * 1400 < 25000, 'triangles'); }
    W.reset(); W.update(wood, 300, 0, 1e9, cam); assert.equal(W.mesh.visible, false); W.setQuality('off'); assert.equal(s.children.length, 0);
  }
});

test('one comes up as the other goes down, and the far edge never shows', () => {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }, U = { value: new THREE.Vector2(30, 130) }; scrubMaterial(U).onBeforeCompile(sh);
  const e = /float size = at\.w \* clamp\((.*?), 0\.0, 1\.0\) \* clamp\((.*?), 0\.0, 1\.0\);/.exec(sh.vertexShader), cl = (v) => Math.min(1, Math.max(0, v)), f = new Function('camD', 'scrubR', `return [${e[1]}, ${e[2]}]`);
  for (let d = 0; d < 140; d += 0.5) { const [a, b] = f(d, { x: 30, y: 130 }).map(cl), near = cl((30 - d) / 8); if (d <= 100) assert.ok(Math.abs(near + a * b - 1) < 1e-9, `${d}`); if (d >= 130) assert.equal(a * b, 0); }
  assert.equal(FADE, 25); assert.equal(CHUNK % C, 0); assert.ok(!sh.fragmentShader.includes('#include <color_fragment>'));
});

test('a shrub: a closed leafy outline about as wide as it is high, dark at the foot and light on top, facing you', () => {
  const g = scrubGeometry(), p = g.attributes.position, s = g.attributes.shade, id = g.index.array; let area = 0; const edge = new Map();
  for (let i = 0; i < id.length; i += 3) { const [a, b, c] = [id[i], id[i + 1], id[i + 2]], cr = (p.getX(b) - p.getX(a)) * (p.getY(c) - p.getY(a)) - (p.getY(b) - p.getY(a)) * (p.getX(c) - p.getX(a)); assert.ok(cr > 0, 'no fold'); area += cr / 2; for (const [u, v] of [[a, b], [b, c], [c, a]]) edge.set(u < v ? `${u} ${v}` : `${v} ${u}`, (edge.get(u < v ? `${u} ${v}` : `${v} ${u}`) || 0) + 1); }
  assert.ok([...edge].every(([k, n]) => (k.startsWith('0 ') ? n === 2 : n === 1)), 'no gap'); assert.ok(area > 0.5 && area < 0.8, `${area}`);
  let lo = 0, hi = 0; for (let i = 1; i < p.count; i++) { if (p.getY(i) === 0) lo = Math.max(lo, s.getX(i)); if (p.getY(i) > 0.6) hi = hi ? Math.min(hi, s.getX(i)) : s.getX(i); } assert.ok(hi > lo * 2);
  const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]; assert.ok(lum(sageColor(0.1)) < lum(sageColor(0.6)) * 0.75, 'blackbrush among the sage'); assert.ok(sageColor(0.6)[2] > sageColor(0.6)[1] * 1.5, 'silver, not lawn green');
});

test('a dusty trail is nearly as light as the ground beside it; damp country keeps its dark earth', () => {
  // (tan earth: red rock is tests/soil.accuracy.test.js)
  const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b, sums = [[60, 47, 29, 200, 60, 47, 29, 200, 400]], tone = (dry) => { const t = dirtTint(sums, dry); return SOIL.REF.map((v, i) => v * t[i]); }, wet = tone(0), dry = tone(1);
  assert.deepEqual(dirtTint(sums), dirtTint(sums, 0)); const r = lum(...dry) / lum(...wet); assert.ok(r > 1.3 && r < 2, `${r}`); assert.ok(lum(...tone(0.5)) > lum(...wet) && lum(...tone(0.5)) < lum(...dry)); assert.ok(dry[0] > dry[1] && dry[1] > dry[2]); assert.ok(dry[0] / dry[1] <= wet[0] / wet[1] + 1e-9, 'no pinker than damp earth');
  assert.deepEqual(dirtTint([], 1), [1, 1, 1]);
});

test('between the shrubs most of the ground is bare: a third of the grass', () => {
  const count = (dry) => { const G = new Grass(new THREE.Scene()); G.setQuality('low'); let n = 0, far = 0; for (let i = 2; i < 8; i++) for (let j = 0; j < 6; j++) { n += G.buildChunk(world(dry), i, j).n; far += G.beyond.buildChunk(world(dry), i, j).n; } return [n, far]; };
  const wet = count(0), dry = count(1); for (const k of [0, 1]) assert.ok(Math.abs(dry[k] / wet[k] - STEPPE) < 0.05, `${dry[k]} of ${wet[k]}`);
});

test('on open slopes that are no desert the far shrubs are the near ones too, in the same greens', () => {
  const S = UNDER.low.S, v = view(0, { bareAt: () => 0.8 }), near = new Map(); let n = 0;
  for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) { const p = plantUnder(v, i, j, S).shrubs; for (let k = 0; k < p.length; k += 6) near.set(`${p[k].toFixed(2)} ${p[k + 2].toFixed(2)}`, p.subarray(k, k + 6)); }
  for (let i = -2; i < 2; i++) for (let j = -2; j < 2; j++) { const c = scrubChunk(v, i, j, S); n += c.n; for (let k = 0; k < c.n; k++) { const p = near.get(`${c.at[k * 4].toFixed(2)} ${c.at[k * 4 + 2].toFixed(2)}`); assert.ok(p && p[5] < 1); assert.equal(p[3], c.at[k * 4 + 3]); const g = shrubColor(p[5]); assert.ok(Math.abs(c.look[k * 4 + 1] / c.look[k * 4] - (0.142 * g[1]) / (0.105 * g[0])) < 1e-3); } }
  assert.equal(n, near.size); assert.ok(n > 100);
});
