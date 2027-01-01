// What a trail is made of (src/treadface.js): loam and needles in the woods, sand in dry country, stones by difficulty.
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { WAY, WAY_LAY, woodsRound, stony } from '../src/treadface.js';
import { World, trailMaterial, jumpMaterial } from '../src/world.js';
import { kick, KICK } from '../src/fx.js';
import { crunchGain, LOAM } from '../src/sound.js';

globalThis.document ||= { createElement: () => ({ getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) }) };

// the shader's own lines, run here: GLSL that is also JavaScript once its types are gone (the colour line aside)
const lay = new Function('i', `const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const { vWay, turfy, line, edge, wander, blotch, ragged, near } = i, e1 = { ...i.e1 }, e2 = { ...i.e2 };
  ${WAY_LAY.split('\n').filter((l) => !l.includes('diffuseColor')).join('\n').replace(/float /g, 'let ')}
  return { left, ndl, sand, crumb, e1, e2 };`);
const spot = (o) => lay({ vWay: { x: 0, y: 1 }, turfy: 1, line: 0, edge: 0.5, wander: 0.5, blotch: 0.5, ragged: 0.5, near: 1, e1: { r: 0.5, g: 0.8, b: 0.5, a: 1 }, e2: { r: 0.5, g: 0.8, b: 0.5, a: 1 }, ...o });

const run0 = (m) => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; m.onBeforeCompile(sh); return sh.fragmentShader; };

test('how deep in the woods: by the trees round the trail, not the gap it is; unknown until the photo is in', () => {
  const gap = (x, z) => (Math.abs(x) < 2 ? 0 : 1);   // a ride cut through solid forest
  assert.ok(woodsRound(gap, 0, 0) > 0.9); assert.equal(gap(0, 0), 0);
  assert.equal(woodsRound(() => 0, 0, 0), 0); assert.equal(woodsRound(() => 1, 0, 0), 1);
  assert.equal(woodsRound(() => undefined, 0, 0), undefined);
  assert.equal(woodsRound((x) => (x > 0 ? undefined : 1), 0, 0), 1, 'half of it known: that half decides');
  let last = 0; for (let c = 0; c <= 1; c += 0.05) { const w = woodsRound(() => c, 0, 0); assert.ok(w >= last); last = w; }
});

test('stones: an easy trail is groomed, a hard one is not, a fire road is gravel', () => {
  const by = (diff, kind = 'mtb') => stony({ kind, diff });
  assert.ok(by(0) < by(1) && by(1) < by(2) && by(2) === by(3) && by(4) < by(2)); assert.equal(by(0, 'track'), 1); assert.equal(by(-1), 0.8); assert.equal(stony({ kind: 'mtb' }), 0.8);
  // the shader: more of the painted stones show on the hard trail; the woods' loam swallows them; they come and go along it
  const left = (w, st, wander) => spot({ vWay: { x: w, y: st }, wander }).left;
  assert.ok(left(0, 1, 0.5) > left(0, 0.4, 0.5) * 2 && left(1, 1, 0.5) < left(0, 1, 0.5) * 0.6); assert.ok(left(0, 1, 0.9) === 1 && left(0, 1, 0.1) === 0.25);
  // where a stone is gone, so is its light and shade: plain earth
  const none = spot({ vWay: { x: 0, y: 0 } }); assert.equal(none.e1.a, 0); assert.equal(none.e1.g, 0.5);
  const all = spot({ wander: 0.9 }); assert.equal(all.e1.a, 1); assert.ok(Math.abs(all.e1.g - 0.8) < 1e-9);
});

test('needles only in the woods, more at the edge than on the riding line; sand only in dry country, swept off the line', () => {
  for (const blotch of [0.2, 0.5, 0.8]) for (const edge of [0, 0.5, 1]) {
    assert.equal(spot({ blotch, edge }).ndl, 0, 'none in the open'); assert.equal(spot({ blotch, edge }).sand, 0, 'no sand in green country');
    const w = { vWay: { x: 1, y: 1 }, blotch }; assert.ok(spot({ ...w, edge: 1 }).ndl >= spot({ ...w, edge: 0 }).ndl);
  }
  const at = { vWay: { x: 1, y: 1 }, blotch: 0.6, edge: 0.6 }; assert.ok(spot(at).ndl > 0.5 && spot({ ...at, line: 1 }).ndl < 0.05);
  const dry = { turfy: 0, blotch: 0.8 }; assert.ok(spot(dry).sand > 0.6); assert.ok(spot({ ...dry, line: 1 }).sand < spot(dry).sand * 0.3); assert.ok(spot(dry).left < spot({ turfy: 0, blotch: 0.2 }).left, 'and stones are buried in it');
});

test('shaded dirt in the woods has stronger crumbs near you, less on the packed line; open dirt is as it was', () => {
  const W = { vWay: { x: 1, y: 1 } }; assert.equal(spot({}).crumb, 1); assert.equal(spot({ ...W, near: 0 }).crumb, 1);
  assert.ok(spot(W).crumb > 1.5 && spot(W).crumb < 2.2); assert.ok(spot({ ...W, line: 1 }).crumb < spot(W).crumb && spot({ ...W, line: 1 }).crumb > 1);
  assert.match(run0(trailMaterial()), /crumb \* \(loose \* \(e1\.g - 0\.5\) \+ deepIn \* \(e2\.g - 0\.5\)\)/);
});

test('a trail mesh knows its woods when the photo comes in, the same right across; jumps do too', () => {
  const w = Object.create(World.prototype); let photo = false; w.canopyAt = (x, z) => (photo ? (z > 50 ? 1 : 0) : undefined);
  for (const across of [3, 5]) {
    const g = new THREE.BufferGeometry(), P = [], W = []; for (const z of [0, 100]) for (let k = 0; k < across; k++) { P.push(k - (across >> 1), 0, z); W.push(0, 0.4); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('way', new THREE.Float32BufferAttribute(W, 2)); g.userData.across = across;
    photo = false; w.layWay(g); const A = g.attributes.way.array; for (let i = 0; i < A.length; i += 2) assert.equal(A[i], 0);
    photo = true; w.layWay(g); for (let i = 0; i < across * 2; i++) { assert.equal(A[i * 2], i < across ? 0 : 1); assert.ok(Math.abs(A[i * 2 + 1] - 0.4) < 1e-6, 'stones stay'); }
  }
  w.coverAt = () => null; const g = new THREE.BufferGeometry(); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12), 4)); g.setAttribute('ride', new THREE.BufferAttribute(new Float32Array(9), 3)); g.userData.turf = [[{ x: 0, z: 0, dx: 1, dz: 0, halfW: 1 }, 1], [{ x: 0, z: 100, dx: 1, dz: 0, halfW: 1 }, 2]];
  w.growTurf(g); assert.deepEqual([2, 5, 8].map((i) => g.attributes.ride.array[i]), [0, 1, 1]);
  assert.equal(w.loamAt(0, 100), 1); assert.equal(w.loamAt(0, 0), 0); photo = false; assert.equal(w.loamAt(0, 100), 0);
});

test('both materials carry it, and the trail pays for no more noise or texture reads than it had', () => {
  const run = (m) => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; m.onBeforeCompile(sh); return sh; };
  const t = run(trailMaterial()), j = run(jumpMaterial());
  assert.match(t.vertexShader, /vWay = vec3\(way, bmp\);/); assert.ok(t.fragmentShader.includes(WAY_LAY)); assert.match(j.fragmentShader, /float woodsy = clamp\(vRide\.w, 0\.0, 1\.0\);/);
  assert.ok(!/\btn\(|texture2D/.test(WAY_LAY)); const body = t.fragmentShader.split('diffuseColor.rgb *= soilK;')[1].split('if (wetP.x > 0.0)')[0];
  assert.equal(body.match(/texture2D\(/g).length, 2); assert.ok(body.match(/\btn\(/g).length <= 4);
  // the riding line and what it needs are known before the ground is laid
  for (const v of ['float line =', 'blotch =', 'wander =', 'float edge =']) { const at = body.indexOf(v); assert.ok(at >= 0 && at < body.indexOf('float woodsy'), v); }
});

test('loam under the tyres: little dust, a skid tears less, the grit goes quiet', () => {
  const at = (o) => kick({ speed: 12, ...o }).rate;
  assert.ok(Math.abs(at({ loam: 1 }) - at({}) * (1 - KICK.LOAM)) < 1e-9); assert.ok(at({ loam: 1, skid: 1 }) > at({ skid: 1 }) / 2 && at({ loam: 1, skid: 1 }) < at({ skid: 1 }));
  assert.equal(at({ loam: 0 }), at({}));
  assert.ok(Math.abs(crunchGain(0.5, 9, true, 1) - crunchGain(0.5, 9, true) * (1 - LOAM.HUSH)) < 1e-12); assert.equal(crunchGain(0.5, 9, true, 0), crunchGain(0.5, 9, true));
});

test('a trail dries to pale dust in the sun, palest on the line, and is damp loam under trees, in rain and under snow', async () => {
  const { WAY, WAY_OPEN, WAY_DUST, dusted } = await import('../src/treadface.js'), lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], red = (c) => c[0] / c[2], brown = [0.107, 0.0612, 0.0331], close = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
  assert.ok(close(dusted(brown, 0, 1), brown), 'not in the woods'); const side = dusted(brown, 1, 0), line = dusted(brown, 1, 1);
  assert.ok(lum(side) > lum(brown) * 1.3 && lum(line) > lum(side) * 1.2 && lum(line) < 0.16, `${[brown, side, line].map(lum)}`); assert.ok(red(line) < red(side) && red(side) < red(brown) && line[0] > line[1] && line[1] > line[2], 'greyer, still earth');
  const rust = [0.2, 0.08, 0.035]; assert.ok(red(dusted(rust, 1, 1)) < red(rust) * 0.6, 'no orange glow'); { const moab = [3.4851, 2.8934, 2.8075], d = dusted(rust, 1, 1, moab); assert.ok(red(d) > red(dusted(rust, 1, 1)) * 1.1 && red(d) > 2.3 && Math.abs(lum(d) / lum(dusted(rust, 1, 1)) - 1) < 0.06, 'red ground, red dust, as bright'); } assert.ok(Math.abs(lum(WAY.DUST.DIRT) - 1) < 0.01, 'a hue, no light of its own');
  { const { SOIL } = await import('../src/soil.js'), l = lum(SOIL.REF); assert.ok(SOIL.REF.every((v, i) => Math.abs(v / l - WAY.DUST.DIRT[i]) < 0.01), 'the dirt it comes from'); const grey = [1.2, 1.68, 2.1], c = SOIL.REF.map((v, i) => v * grey[i]), d = dusted(c, 1, 1, grey); assert.ok(d[0] > d[1] * 1.03 && d[1] > d[2], `grey earth makes no green dust: ${d}`); }
  const g = WAY_DUST(WAY_OPEN('w'), 'l'); assert.ok(g.includes('(1.0 - w) * (1.0 - wetP.x) * (1.0 - wetP.w)')); const w = await readFile(new URL('../src/world.js', import.meta.url), 'utf8'); assert.equal((w.match(/\$\{WAY_DUST\(/g) || []).length, 2, 'the trail and the jumps on it');
});
