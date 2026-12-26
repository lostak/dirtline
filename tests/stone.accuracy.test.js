// Loose stone (src/rocks.js, src/cliff.js stoneColor): the colour of the local rock, a worn shape that is still as high as
// the bump the tyres feel, one look for trail stones, boulders and crags; and the colour of land not loaded yet.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { stoneColor, STONE, bedShare, rockColor, CLIFF, CLIFF_PARS, CLIFF_MAP } from '../src/cliff.js';
import { srgbToLinear } from '../src/phototrue.js';
import { lie, rockGeometry, wornNormals, cutBelow, seatY, MOSS, stoneLook, faceWays, STONE_MAP, STONE_LOOK, TrailDetailView } from '../src/rocks.js';
import { Forest, FOREST } from '../src/forest.js';
import { paintRock, ROCK } from '../src/rock-paint.js';
import { rockTexture, growRock } from '../src/sward.js';
import { DEBRIS } from '../src/forest.js';
import { cragGeometry, Crags, CRAGS } from '../src/crags.js';
import { SOIL_U } from '../src/soil.js';
globalThis.document ||= { createElement: () => ({ getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) }) };
const { unseen, woodedShare } = await import('../src/world.js');

const lum = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b, lin = (...c) => c.map((v) => srgbToLinear(v / 255));
test('a stone is the local rock: red in red country, never green or blue, grey before the photo is in', () => {
  const red = stoneColor([196, 120, 80], 0.5), wood = stoneColor([70, 95, 50], 0.5), shade = stoneColor([40, 60, 95], 0.5), none = stoneColor(null, 0.5);
  assert.ok(red[0] > red[1] * 1.6 && red[1] > red[2], `red rock: ${red}`); assert.ok(wood[1] <= wood[0] && shade[2] <= shade[0] * 1.03, `${wood} / ${shade}`);
  assert.ok(Math.max(...none) / Math.min(...none) < 1.2, `grey: ${none}`);
  for (const t of [[0, 0, 0], [255, 255, 255], [196, 120, 80], [70, 95, 50]]) { let last = 0; for (let k = 0; k <= 10; k++) { const l = lum(stoneColor(t, k / 10)); assert.ok(l >= STONE.LUM[0] - 1e-9 && l <= STONE.LUM[1] + 1e-9, `${t} ${l}`); assert.ok(l >= last - 1e-9); last = l; } }
  assert.ok(lum(stoneColor([196, 160, 120], 0.5)) > lum(stoneColor([90, 75, 60], 0.5)) * 1.3, 'pale rock is pale, dark rock dark');
});

test('the drawn trail stones take that colour where they lie', () => {
  const v = new TrailDetailView(new THREE.Group(), 60), it = { kind: 'rock', x: 3, z: 4, r: 0.3, h: 0.12, yaw: 1, tone: 0.4 };
  v.setIndex({ near: () => [it] }); v.update(0, 0, () => 10, () => [196, 120, 80]);
  const c = new THREE.Color(), m = new THREE.Matrix4(); v.rocks.getColorAt(0, c); const want = stoneColor([196, 120, 80], 0.4); [c.r, c.g, c.b].forEach((a, i) => assert.ok(Math.abs(a - want[i]) < 1e-6));
  // and its top stands as high over the trail as the bump
  v.rocks.getMatrixAt(0, m); const P = v.rocks.geometry.attributes.position, p = new THREE.Vector3(); let top = -1e9; for (let i = 0; i < P.count; i++) top = Math.max(top, p.fromBufferAttribute(P, i).applyMatrix4(m).y);
  assert.ok(Math.abs(top - (10 + it.h)) < 1e-6, `top at ${top}`); v.dispose();
});

test('a worn shape: flat faces with softened edges, about a metre round for a radius of one, few triangles', () => {
  const g = rockGeometry(), P = g.attributes.position, N = g.attributes.normal; let wide = 0;
  assert.ok(P.count / 3 <= 180, `${P.count / 3} triangles`);
  for (let i = 0; i < P.count; i++) { wide = Math.max(wide, Math.hypot(P.getX(i), P.getZ(i))); assert.ok(P.getY(i) >= -1.05 && P.getY(i) <= 1 + 1e-6); assert.ok(Math.abs(Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) - 1) < 1e-5); }
  assert.ok(wide > 0.85 && wide < 1.2, `radius ${wide}`);
  // the angle between the normals where faces meet: none when soft, all of it when hard
  const spread = (hard) => { const q = wornNormals(new THREE.IcosahedronGeometry(1, 0), hard), n = q.attributes.normal, p = q.attributes.position; let most = 0; for (let i = 0; i < p.count; i++) for (let j = 0; j < i; j++) if (Math.hypot(p.getX(i) - p.getX(j), p.getY(i) - p.getY(j), p.getZ(i) - p.getZ(j)) < 1e-6) most = Math.max(most, Math.acos(Math.min(1, n.getX(i) * n.getX(j) + n.getY(i) * n.getY(j) + n.getZ(i) * n.getZ(j)))); return most; };
  assert.ok(spread(0) < 1e-3); assert.ok(spread(0.4) > 0.2 && spread(0.4) < spread(1) * 0.6);
});

test('the other shape in it, a block: as high as the first, flatter on top and steeper at the sides, its rim in the ground', () => {
  const g = rockGeometry(), P = g.attributes.position, A = g.attributes.alt, N = g.attributes.altN, W = g.attributes.altWay; assert.equal(A.count, P.count); assert.equal(W.count, P.count);
  let top = 0, wide = 0; for (let i = 0; i < A.count; i++) { top = Math.max(top, A.getY(i)); wide = Math.max(wide, Math.hypot(A.getX(i), A.getZ(i))); assert.ok(Math.abs(Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) - 1) < 1e-5); } assert.ok(Math.abs(top - 1) < 1e-6 && wide > 0.8 && wide < 1.2, `${top} high, ${wide} wide`);
  const flat = (B) => { let a = 0, all = 0; const v = (i) => new THREE.Vector3().fromBufferAttribute(B, i); for (let i = 0; i < B.count; i += 3) { const c = v(i + 1).sub(v(i)).cross(v(i + 2).sub(v(i))), l = c.length(); if (v(i).y < 0.35) continue; all += l; if (c.y / l > 0.95) a += l; } return a / all; }; assert.ok(flat(A) > flat(P) * 1.3, `flat on top: ${flat(A).toFixed(2)} and ${flat(P).toFixed(2)}`);
  for (const at of [seatY, DEBRIS.SUNK - 0.04]) { const c = cutBelow(g, at), p = c.attributes.position, a = c.attributes.alt; let rim = 0; for (let i = 0; i < p.count; i++) if (p.getY(i) < at + 1e-5) { rim++; assert.ok(a.getY(i) <= at + 1e-5, `its rim is ${a.getY(i) - at} over the ground`); } assert.ok(rim > 20); }
});

test('moss on the stones of a trail in the woods, more on the big ones nobody rides over, none in the open', () => {
  const v = new TrailDetailView(new THREE.Group(), 60), at = (x, r) => ({ kind: 'rock', x, z: 4, r, h: 0.12, yaw: 1, tone: 0.4 }), M = () => Array.from(v.moss.array.slice(0, 3)); v.setIndex({ near: () => [at(3, 0.2), at(4, 0.7), at(-3, 0.7)] });
  v.update(0, 0, () => 10, () => null); assert.deepEqual(M(), [0, 0, 0], 'nobody knows of woods'); v.mossy = (x) => (x > 0 ? 1 : 0); v.setIndex(v.index); v.update(0, 0, () => 10, () => null);
  const m = M(); assert.ok(m[0] > 0 && m[1] > m[0] && m[1] <= 1 && m[2] === 0, m.join(' ')); assert.ok(Math.abs(m[0] - (MOSS.TRAIL[0] + 0.4 * MOSS.TRAIL[1] + 0.2 * MOSS.TRAIL[2])) < 1e-6); v.dispose();
});

test('stones lie on the slope and have an underside, so none hangs over the ground like a cap', () => {
  const P = rockGeometry().attributes.position; let low = 0; for (let i = 0; i < P.count; i++) low = Math.min(low, P.getY(i)); assert.ok(low < -0.75, `reaches ${low} down`);
  const q = new THREE.Quaternion(), up = (fx, fz, d) => new THREE.Vector3(0, 1, 0).applyQuaternion(lie(q, fx, fz, d));
  assert.ok(up(0, 0, 0.4).distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-9); const n = up(0.2, 0, 0.4); assert.ok(Math.abs(n.x / n.y - 0.5) < 1e-6 && Math.abs(n.z) < 1e-9, 'square to a slope falling 1 in 2 along x');
  const s = up(0, 5, 0.4); assert.ok(Math.abs(s.z / s.y - 1) < 1e-6, '45 degrees at most');
  // drawn on that slope, the lowest edge of a trail stone is in the ground all round
  const v = new TrailDetailView(new THREE.Group(), 60), it = { kind: 'rock', x: 0, z: 0, r: 0.3, h: 0.12, yaw: 0.7, tone: 0.4 }, fall = (x) => 10 - x * 0.5; v.setIndex({ near: () => [it] }); v.update(0, 0, (x) => fall(x), () => null);
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), G = v.rocks.geometry.attributes.position; v.rocks.getMatrixAt(0, m); for (let i = 0; i < G.count; i++) { p.fromBufferAttribute(G, i); const y = p.y; p.applyMatrix4(m); if (y < -0.4) assert.ok(p.y < fall(p.x) + 1e-3, `a low corner ${p.y - fall(p.x)} m over the ground`); } v.dispose();
});

test('trail stones, boulders and crags share one look, bigger on bigger rocks; the shaders can not be mixed up', () => {
  const root = new THREE.Group(), w = { has: () => true, ground: () => 0, clear: () => true, open: () => true, canopyAt: () => 0 };
  const trail = new TrailDetailView(root, 60), forest = new Forest(root, w, FOREST.low, { conifer: new THREE.BoxGeometry(), broadleaf: new THREE.BoxGeometry(), coniferLight: new THREE.BoxGeometry(), broadleafLight: new THREE.BoxGeometry(), log: new THREE.BoxGeometry(), boulder: rockGeometry() }, () => new THREE.MeshLambertMaterial()), crags = new Crags(root, w, CRAGS.low);
  const mats = [trail.rocks.material, forest.debris[1].material, crags.meshes[0].material], keys = new Set(mats.map((m) => m.customProgramCacheKey())); assert.equal(keys.size, 3);
  const src = mats.map((m) => { const L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; m.onBeforeCompile(sh); assert.equal(sh.uniforms.stoneMap, STONE_MAP); assert.equal(sh.uniforms.soilK, SOIL_U); assert.ok(sh.vertexShader.includes('vStone = ') && sh.fragmentShader.includes('float lich')); return sh.fragmentShader; });
  assert.deepEqual(src.map((s) => +s.match(/texture2D\(stoneMap, vStone\.xy \* ([\d.]+)\)/)[1]), [1, 3, 9].map((k) => +(STONE_LOOK.FINE / k).toFixed(3))); for (const s of src) assert.equal(s.split('texture2D(stoneMap').length - 1, 4, 'four look-ups: its face near and far, and how it slopes two ways');
});

test('beds only in warm rock: sandstone has them, granite has none, and it goes over smoothly', () => {
  const share = (...c) => bedShare(rockColor(lin(...c)));
  assert.equal(share(196, 120, 80), 1); assert.equal(share(141, 139, 134), 0); assert.equal(share(90, 100, 90), 0); assert.ok(share(205, 178, 140) > 0.5, 'Moab\'s pale sandstone');
  for (let r = 0.9; r < 1.8; r += 0.01) assert.ok(Math.abs(bedShare([r, 1]) - bedShare([r + 0.01, 1])) < 0.07);
  for (const v of CLIFF.RED) assert.ok(CLIFF_MAP.includes(v.toFixed(3))); for (const v of [...CLIFF.CRACK, ...CLIFF.RAGGED, CLIFF.LEAN]) assert.ok(CLIFF_PARS.includes(v.toFixed(3)));
});

test('land not loaded yet is the colour of the land around: tan in the desert, darker and greener in the woods', () => {
  const rgb = (seen) => Array.from(unseen(seen)).slice(0, 3), start = rgb([]);
  const desert = rgb([{ tint: [200, 160, 120], wooded: 0 }, { tint: [180, 140, 100], wooded: 0 }]); assert.deepEqual(desert, [190, 150, 110]);
  const forest = rgb([{ tint: [170, 160, 130], wooded: 0.8 }]); assert.ok(lum(forest) < 100 && forest[1] > forest[0], `${forest}`);
  assert.deepEqual(rgb([]), start, 'a new place starts plain again');
  assert.equal(woodedShare(new Uint8Array(65536)), 0); assert.equal(woodedShare(new Uint8Array(65536).fill(255)), 1);
  const half = new Uint8Array(65536); for (let j = 0; j < 256; j++) half.fill(255, j * 256, j * 256 + 128); assert.ok(Math.abs(woodedShare(half) - 0.5) < 0.02);
});

test('roots show once it is known that trees grow there; stones do not wait', () => {
  const v = new TrailDetailView(new THREE.Group(), 60), root = { kind: 'root', x: 2, z: 0, dx: 1, dz: 0, len: 1, th: 0.05, tone: 0.5 }, rock = { kind: 'rock', x: 3, z: 4, r: 0.3, h: 0.12, yaw: 1, tone: 0.4 }; let known = false;
  const index = { near: () => [root, rock] }, draw = () => { v.setIndex(index); v.update(0, 0, () => 10, () => null); return [v.rocks.count, v.roots.count]; };
  assert.deepEqual(draw(), [1, 1], 'without the question, all of them'); v.known = (x) => { assert.equal(x, 2); return known; }; assert.deepEqual(draw(), [1, 0]); known = true; assert.deepEqual(draw(), [1, 1]); v.dispose();
});

test('the painted rock: keeps the stone its colour, has no seam, dark cracks and pale edges, and lichen on a little of it', () => {
  const px = paintRock(), N = ROCK.SIZE, ch = (c) => Array.from({ length: N * N }, (_, i) => px[i * 4 + c] / 255), mean = (a) => a.reduce((p, v) => p + v) / a.length; assert.equal(px.length, N * N * 4);
  const [R, G, B] = [0, 1, 2].map(ch); for (const c of [R, B]) assert.ok(Math.abs(mean(c) - 0.5) < 0.004); const share = G.filter((v) => v > 0.3).length / G.length; assert.ok(share > 0.04 && share < 0.3, `lichen on ${share.toFixed(2)}`);
  const dark = R.filter((v) => v < 0.25).length / R.length, pale = R.filter((v) => v > 0.75).length / R.length; assert.ok(dark > 0.01 && dark < 0.15 && pale > 0.01 && pale < 0.15, `${dark.toFixed(3)} ${pale.toFixed(3)}`);
  // how far it stands out: all of a byte's range, dark where it is deep, and no step from one dot to the next steeper than the shader takes
  const A = ch(3); assert.ok(Math.min(...A.slice(0, 1e5)) < 0.15 && Math.max(...A.slice(0, 1e5)) > 0.85); let hollow = 0, high = 0, n = 0, m = 0, steep = 0; for (let i = 0; i < A.length; i++) { const d = Math.abs(A[i] - A[i % N ? i - 1 : i + N - 1]) * STONE_LOOK.DEEP * STONE_LOOK.FINE * N; if (d > STONE_LOOK.STEEP) steep++; if (A[i] < 0.3) { hollow += R[i]; n++; } else if (A[i] > 0.7) { high += R[i]; m++; } } assert.ok(hollow / n < high / m - 0.1, `${hollow / n} ${high / m}`); assert.ok(steep / A.length < 0.05, `${steep}`);
  // grain and broken edges, not a net of black lines drawn round every plate
  const black = R.filter((v) => v < 0.15).length / R.length; assert.ok(black < 0.012, `black on ${black.toFixed(4)}`);
  for (const F of [R, G, B, A]) { let edge = 0, inside = 0; for (let k = 0; k < N; k++) { edge += Math.abs(F[k * N] - F[k * N + N - 1]) + Math.abs(F[k] - F[(N - 1) * N + k]); for (const m of [40, 90, 150, 200]) inside += (Math.abs(F[k * N + m] - F[k * N + m + 1]) + Math.abs(F[m * N + k] - F[(m + 1) * N + k])) / 4; } assert.ok(edge < inside * 1.6 + 1, `edge ${edge.toFixed(1)}, inside ${inside.toFixed(1)}`); }
});

test('no side of a stone smears its face: every triangle is textured from the way it looks most, one way for all its corners', () => {
  for (const g of [rockGeometry(), cragGeometry(1), cragGeometry(0)]) {
    const P = g.attributes.position, W = g.attributes.way, v = (i) => new THREE.Vector3().fromBufferAttribute(P, i); let worst = 0; assert.equal(W.count, P.count);
    for (let i = 0; i < P.count; i += 3) { const n = v(i + 1).sub(v(i)).cross(v(i + 2).sub(v(i))).normalize(), k = W.getX(i); assert.ok(k === W.getX(i + 1) && k === W.getX(i + 2)); worst = Math.max(worst, 1 / Math.abs(n.getComponent(k))); }
    assert.ok(worst < 1.74, `drawn out ${worst.toFixed(2)} times at most`);
  }
  const g = faceWays(new THREE.BoxGeometry().toNonIndexed()), W = g.attributes.way, N = g.attributes.normal; for (let i = 0; i < W.count; i++) assert.equal(Math.abs(N.getComponent(i, W.getX(i))), 1);
});

test('a rock is plain until the worker has painted it, once; a failed paint is tried again', async () => {
  const t = rockTexture(), tick = () => new Promise((r) => setTimeout(r)), px = new Uint8Array(4), jobs = [], loader = { request: (j) => { jobs.push(j.kind); return Promise.resolve(jobs.length === 1 ? { ok: false } : { ok: true, px }); } };
  assert.ok(t.image.data.every((v, i) => v === [128, 0, 128, 255][i % 4])); for (let k = 0; k < 4; k++) { growRock(loader); await tick(); } assert.deepEqual(jobs, ['rock', 'rock']); assert.equal(t.image.data, px);
});
