// Dry country (src/scrub.js, src/soil.js, src/grass.js): sagebrush out to the horizon on the same spots as the shrubs round
// the rider, one coming up as the other goes down; dusty trails; most of the ground bare.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { Scrub, SCRUB, CHUNK, FADE, THIN, BIG, scrubChunk, scrubGeometry, scrubMaterial } from '../src/scrub.js';
import { plantUnder, sageColor, shrubColor, habitOf, UNDER, PLANT, C } from '../src/understory.js';
import { Grass, STEPPE } from '../src/grass.js';
import { dirtTint, SOIL } from '../src/soil.js';
import { SAGE, sageShare } from '../src/kin.js';

const view = (dry = 1, o = {}) => ({ canopyAt: () => 0, dryAt: () => dry, has: () => true, ground: (x, z) => 900 + x * 0.1, normalY: () => 1, trailEdge: (x) => Math.abs(x) - 0.8, blocked: (x, z) => x > 40 && x < 60, ...o });
const world = (dry = 1) => ({ dryAt: () => dry, canopyAt: () => 0, terrain: { has: () => true }, ground: (x) => 900 + x * 0.1, normal: () => ({ x: 0, y: 1, z: 0 }), index: { nearest: (x, z, r) => (Math.abs(x) < r ? { dist: Math.abs(x), trail: { width: 1.6 } } : null) }, features: { height: () => 0, grown: () => true }, wet: () => false, nearLift: () => false, bridges: null, tintAt: () => [150, 130, 95], coverAt: () => [150, 130, 95] });
const list = (a, n) => { const o = new Set(); for (let i = 0; i < a.length; i += n) o.add(`${a[i].toFixed(2)} ${a[i + 2].toFixed(2)}`); return o; };

test('the far shrubs are the near ones: the same spots, sizes and colours, on the ground, off the trail', () => {
  for (const q of ['low', 'medium', 'high']) {
    const S = UNDER[q].S, near = new Set(), far = new Set(), size = new Map(); let n = 0;
    for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) { const p = plantUnder(view(), i, j, S); for (const s of list(p.shrubs, 6)) near.add(s); for (let k = 0; k < p.shrubs.length; k += 6) size.set(`${p.shrubs[k].toFixed(2)} ${p.shrubs[k + 2].toFixed(2)}`, p.shrubs[k + 3]); }
    for (let i = -2; i < 2; i++) for (let j = -2; j < 2; j++) {
      const c = scrubChunk(view(), i, j, S); for (const s of list(c.at, 4)) far.add(s); n += c.n;
      for (let k = 0; k < c.n; k++) { const [x, y, z, s] = c.at.subarray(k * 4, k * 4 + 4); assert.ok(Math.abs(y - (900 + x * 0.1 - 0.08)) < 1e-3); assert.ok(Math.abs(x) - 0.8 >= PLANT.TRAIL_GAP - 1e-3); assert.ok(!(x > 40 && x < 60)); assert.equal(Math.abs(s), size.get(`${x.toFixed(2)} ${z.toFixed(2)}`)); assert.equal(Math.abs(c.look[k * 4 + 3]), 1); }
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
    for (let i = 0; i < g.instanceCount; i++) { const dx = at[i * 4] - 300, dz = at[i * 4 + 2], d = Math.hypot(dx, dz); assert.ok(d >= UNDER[q].R - 11.01 && d <= (at[i * 4 + 3] < 0 ? SCRUB[q].FAR : SCRUB[q].R) + 3.01); assert.ok(dz < 12, 'behind the camera'); }
    W.update(world(), 300, 0, 1e9, null); assert.ok(g.instanceCount <= SCRUB[q].MAX);
    if (q === 'low') { const all = g.instanceCount, area = Math.PI * (SCRUB.low.R ** 2 - 22 ** 2); assert.ok(all === SCRUB.low.MAX || Math.abs(all / area * UNDER.low.S ** 2 - PLANT.SAGE / 2) < 0.06, `${all}`); assert.ok(g.index.count / 3 * 1400 < 25000, 'triangles'); }
    W.reset(); W.update(wood, 300, 0, 1e9, cam); assert.equal(W.mesh.visible, false); W.setQuality('off'); assert.equal(s.children.length, 0);
  }
});

test('one comes up as the other goes down, and the far edge never shows', () => {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }, U = { value: new THREE.Vector3(30, 130, 300) }; scrubMaterial(U).onBeforeCompile(sh);
  const e = /float size = abs\(at\.w\) \* clamp\((.*?), 0\.0, 1\.0\) \* clamp\((.*?), 0\.0, 1\.0\);/.exec(sh.vertexShader), cl = (v) => Math.min(1, Math.max(0, v)), f = new Function('camD', 'scrubR', `const at = { w: scrubR.w }; return [${e[1]}, ${e[2]}]`);
  for (let d = 0; d < 140; d += 0.5) { const [a, b] = f(d, { x: 30, y: 130, z: 300, w: 1 }).map(cl), near = cl((30 - d) / 8); if (d <= 100) assert.ok(Math.abs(near + a * b - 1) < 1e-9, `${d}`); if (d >= 130) assert.equal(a * b, 0); }
  for (let d = 30; d < 310; d += 0.5) { const b = cl(f(d, { x: 30, y: 130, z: 300, w: -1 })[1]); if (d <= 275) assert.equal(b, 1); if (d >= 300) assert.equal(b, 0); }   // those that stand on
  assert.ok(sh.vertexShader.includes(`if (at.w < 0.0) size *= 1.0 + ${(BIG - 1).toFixed(2)} * smoothstep(`));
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
  const count = (dry, ground = [118, 126, 84]) => { const at = { ...world(dry), tintAt: () => ground, coverAt: () => ground }, G = new Grass(new THREE.Scene()); G.setQuality('low'); let n = 0, far = 0; for (let i = 2; i < 8; i++) for (let j = 0; j < 6; j++) { n += G.buildChunk(at, i, j).n; far += G.beyond.buildChunk(at, i, j).n; } return [n, far]; };
  const wet = count(0), dry = count(1); for (const k of [0, 1]) assert.ok(Math.abs(dry[k] / wet[k] - STEPPE) < 0.05, `${dry[k]} of ${wet[k]}`);
  // (tan ground in green country is hay: nearly as thick as a green meadow, but only there)
  const hay = count(0, [150, 130, 95]), sage = count(1, [150, 130, 95]); assert.ok(hay[0] > sage[0] * 1.3 && hay[0] < wet[0] * 1.1, `${hay[0]} ${wet[0]}`); assert.ok(sage[0] / hay[0] < STEPPE + 0.02, `${sage[0]} ${hay[0]}`);
});

test('on open slopes that are no desert the far shrubs are the near ones too, in the same greens', () => {
  const S = UNDER.low.S, v = view(0, { bareAt: () => 0.8 }), near = new Map(); let n = 0;
  for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) { const p = plantUnder(v, i, j, S).shrubs; for (let k = 0; k < p.length; k += 6) near.set(`${p[k].toFixed(2)} ${p[k + 2].toFixed(2)}`, p.subarray(k, k + 6)); }
  for (let i = -2; i < 2; i++) for (let j = -2; j < 2; j++) { const c = scrubChunk(v, i, j, S); n += c.n; for (let k = 0; k < c.n; k++) { const p = near.get(`${c.at[k * 4].toFixed(2)} ${c.at[k * 4 + 2].toFixed(2)}`); assert.ok(p && p[5] < 1); assert.ok(Math.abs(p[3] * habitOf(p[4], c.at[k * 4], c.at[k * 4 + 2])[2] - Math.abs(c.at[k * 4 + 3])) < 1e-6); const g = shrubColor(p[5]); assert.ok(Math.abs(c.look[k * 4 + 1] / c.look[k * 4] - (0.142 * g[1]) / (0.105 * g[0])) < 1e-3); } }
  assert.equal(n, near.size); assert.ok(n > 100);
});

test('past the others one shrub in THIN stands on, spread evenly over the land, and no far square is gone through for the rest', () => {
  const c = scrubChunk(view(), 3, 3, UNDER.low.S); assert.equal(c.far, Math.ceil(c.n / THIN)); for (let i = 0; i < c.n; i++) assert.equal(c.at[i * 4 + 3] < 0, i < c.far, 'those first, marked by their sign');
  // in each quarter of a square about a quarter of them, over many squares
  const q = [0, 0, 0, 0]; for (let i = -12; i < 0; i++) for (let j = -12; j < 0; j++) { const k = scrubChunk(view(), i, j, UNDER.low.S); for (let a = 0; a < k.far; a++) q[(k.at[a * 4] - i * CHUNK > CHUNK / 2 ? 1 : 0) + (k.at[a * 4 + 2] - j * CHUNK > CHUNK / 2 ? 2 : 0)]++; }
  const all = q.reduce((a, b) => a + b); for (const v of q) assert.ok(Math.abs(v / all - 0.25) < 0.05, `${q}`);
  const W = new Scrub(new THREE.Scene()); W.setQuality('low'); W.update(world(), -600, 0, 1e9, null); const g = W.mesh.geometry, at = g.attributes.at.array; let past = 0; for (let i = 0; i < g.instanceCount; i++) if (Math.hypot(at[i * 4] + 600, at[i * 4 + 2]) > SCRUB.low.R + 4) { past++; assert.ok(at[i * 4 + 3] < 0); }
  const cam = new THREE.PerspectiveCamera(70, 0.5); cam.position.set(-600, 901, 0); cam.updateMatrixWorld(); W.reset(); W.update(world(), -600, 0, 1e9, cam); let far = 0; for (let i = 0; i < g.instanceCount; i++) far = Math.max(far, Math.hypot(at[i * 4] + 600, at[i * 4 + 2])); assert.ok(g.instanceCount < SCRUB.low.MAX && far > SCRUB.low.FAR - 25, `in view there is room for all of them: ${g.instanceCount}, ${far}`);
});

test('sagebrush covers the dry open slopes of the mountain West too, up to the alpine, and stays out of green meadows and other mountains', () => {
  // Sun Valley, Park City, Steamboat, Crested Butte, Mammoth, Bend: most of the shrubs; the Alps, Whistler, New Zealand, Vermont, the Sierra's west side: none
  for (const [lat, lon, y, least] of [[43.69, -114.36, 2000, 0.8], [40.65, -111.5, 2300, 0.8], [40.45, -106.8, 2300, 0.8], [38.9, -106.96, 2800, 0.8], [37.65, -119.03, 2800, 0.6], [43.98, -121.6, 1400, 0.4]]) assert.ok(sageShare(lat, lon, y) >= least, `${lat} ${lon}`);
  for (const [lat, lon] of [[46.53, 10.13], [50.11, -122.95], [-45.02, 168.65], [43.6, -72.8], [37.5, -120.5], [35.6, -82.5]]) assert.equal(sageShare(lat, lon, 1500), 0, `${lat} ${lon}`);
  const T = SAGE.TOP(39); assert.equal(sageShare(39, -107, T), 0); assert.ok(Math.abs(sageShare(39, -107, T - SAGE.FADE / 2) - SAGE.BOXES[0][4] / 2) < 1e-9); assert.ok(SAGE.TOP(45) < T);
  const share = (o) => { let sage = 0, n = 0; const S = UNDER.low.S; for (let i = -16; i < 0; i++) for (let j = -16; j < 0; j++) { const s = plantUnder(view(0, o), i, j, S).shrubs; for (let k = 0; k < s.length; k += 6) { n++; if (s[k + 5] >= 1) sage++; } } return [sage / n, n]; };
  const [bare, many] = share({ bareAt: () => 0.8, sageAt: () => 0.88 }), [green] = share({ bareAt: () => 0.02, sageAt: () => 0.88 }), [none, all] = share({ bareAt: () => 0.8 });
  assert.ok(Math.abs(bare - 0.88) < 0.05, `${bare}`); assert.equal(green, 0); assert.equal(none, 0); assert.ok(Math.abs(many / all - 1) < 0.3, `${many} against ${all}: no more of them to draw`);
  // (never asked for in the woods)
  assert.equal(share({ canopyAt: () => 0.6, bareAt: () => 0.8, sageAt: () => assert.fail('asked') })[0], 0);
  // the far ones are the near ones here as well
  const v = view(0, { bareAt: () => 0.8, sageAt: () => 0.88 }), near = new Set(); for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) for (const s of list(plantUnder(v, i, j, UNDER.low.S).shrubs, 6)) near.add(s);
  const far = new Set(); for (let i = -2; i < 2; i++) for (let j = -2; j < 2; j++) for (const s of list(scrubChunk(v, i, j, UNDER.low.S).at, 4)) far.add(s); assert.deepEqual([...far].sort(), [...near].sort());
});
