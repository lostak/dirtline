// The foot of a tree (src/treefoot.js): does it fit the trunk, lie on the ground whatever the slope, and does the trunk end there?
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { nearness, roomed, SPARE } from '../src/forest.js';
import { FOOT, footPoints, footGeometry, girth, setFoot, footing, STANDS_GLSL, STANDS_READ, FOOT_GLSL, BURIED, buriedAt } from '../src/treefoot.js';
import { SPRUCE, PINE, KINDS, spruce, pine, leafyTree, barkOf, FLARE } from '../src/foliage.js';
import { Forest, FOREST } from '../src/forest.js';
import { treeMaterial, treeGeometries } from '../src/world.js';
import { habitOf, wideAt } from '../src/stature.js';

const near = (a, b, d, m) => assert.ok(Math.abs(a - b) <= d, `${m || ''} ${a} / ${b}`);

test('the shape: out of the trunk, wider all the way down, five roots to the ground and nothing under it', () => {
  const P = footPoints(), R = P.map((row) => row.map((p) => Math.hypot(p[0], p[2]))), n = P[0].length; assert.equal(n, 20); assert.ok(R[0].every((r) => r < 0.17 * 0.95), 'its top ring lies inside the trunk');
  for (let j = 1; j < P.length; j++) for (let k = 0; k < n; k++) { assert.ok(R[j][k] >= R[j - 1][k] - 1e-9 && P[j][k][1] <= P[j - 1][k][1] + 1e-9, `${j} ${k}`); assert.ok(P[j][k][1] >= 0); }
  assert.ok(Math.max(...P.at(-1).map((p) => p[1])) < 0.02, 'it ends on the ground'); const last = R.at(-1); let tips = 0; for (let k = 0; k < n; k++) if (last[k] > last[(k + 1) % n] && last[k] > last[(k + n - 1) % n]) tips++; assert.equal(tips, 5); assert.ok(Math.max(...last) < 0.9 && Math.max(...last) > 0.6);
});

test('no root is a spike: its end is round and as wide as a hand, it bends aside, and soil or snow lies over it there, never at the trunk', () => {
  const P = footPoints(), last = P.at(-1), d = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]), lost = (p) => Math.min(1, Math.max(0, 1 - p[1] / FOOT.LOST[0])) * Math.min(1, Math.max(0, (Math.hypot(p[0], p[2]) - FOOT.LOST[1]) / FOOT.LOST[2]));
  for (let i = 0; i < 5; i++) {
    const [a, tip, b] = last.slice(i * 4, i * 4 + 3), w = d(a, b); near(w, 2 * FOOT.ROWS.at(-1)[3] * 0.17, 1e-6, 'its width'); assert.ok(w > 0.08 && w < 0.13, `${w}`);
    const back = Math.hypot(tip[0], tip[2]) - Math.hypot((a[0] + b[0]) / 2, (a[2] + b[2]) / 2); assert.ok(back > 0.02 && back < w * 0.7, `a round end: ${back} of ${w}`);
    const before = P.at(-2)[i * 4 + 1], turned = Math.abs(Math.atan2(Math.sin(Math.atan2(tip[2], tip[0]) - Math.atan2(before[2], before[0])), Math.cos(Math.atan2(tip[2], tip[0]) - Math.atan2(before[2], before[0])))); assert.ok(turned > 0.1 && turned < 0.5, `${turned}`);
    assert.ok(lost(tip) > 0.7, `its end is under the soil: ${lost(tip)}`); assert.ok(lost(last[i * 4 + 3]) < 0.01, 'between the roots the foot reaches the ground whole, or the trunk would show under it');
  }
  for (const row of P.slice(0, 3)) for (const p of row) assert.ok(lost(p) < 0.01); assert.match(FOOT_GLSL, /stands\.x > 0\.5/);
});

test('every surface looks up and out, in the colour and the bark of its own trunk, for few triangles', () => {
  for (const sort of ['spruce', 'pine', 'maple', 'birch', 'aspen', 'gum']) {
    const g = footGeometry(sort), P = g.attributes.position, N = g.attributes.normal, F = g.attributes.aFol, C = g.attributes.color; assert.ok(g.index.count / 3 <= 160, `${g.index.count / 3}`);
    for (let i = 0; i < P.count; i++) { assert.ok(N.getY(i) >= 0 && N.getX(i) * P.getX(i) + N.getZ(i) * P.getZ(i) + N.getY(i) * Math.hypot(P.getX(i), P.getZ(i)) > 0, `${sort} ${i}`); assert.equal(F.getZ(i), barkOf(sort).id); }
    let top = 0; for (let i = 0; i < P.count; i++) if (P.getY(i) > P.getY(top)) top = i; barkOf(sort).up.forEach((c, k) => near([C.getX(top), C.getY(top), C.getZ(top)][k], c, 1e-3));
  }
});

test('girth is how thick the drawn trunk is', () => {
  const at = (g, y) => { const P = g.attributes.position, F = g.attributes.aFol, I = g.index; let r = 0; for (let t = 0; t < (I ? I.count : P.count); t += 3) for (let e = 0; e < 3; e++) { const v = (k) => (I ? I.getX(t + k) : t + k), a = v(e), b = v((e + 1) % 3); if (F.getZ(a) > -0.5 || (P.getY(a) - y) * (P.getY(b) - y) >= 0) continue; const f = (y - P.getY(a)) / (P.getY(b) - P.getY(a)), q = Math.hypot(P.getX(a) + (P.getX(b) - P.getX(a)) * f, P.getZ(a) + (P.getZ(b) - P.getZ(a)) * f); if (Math.hypot(P.getX(a), P.getZ(a)) < 0.3 && Math.hypot(P.getX(b), P.getZ(b)) < 0.3) r = Math.max(r, q); } return r; };
  for (const y of [0.6, 1.2, 1.9]) { near(girth('spruce', y), at(spruce(11, 8, 7, 6, 4, 3, 0.54), y), 0.012, 'spruce'); near(girth('pine', y), at(pine(17, 3, 11, 1, 5, 2), y), 0.012, 'pine'); for (const kind of Object.keys(KINDS)) near(girth(kind, y), at(leafyTree(11, { trunkSides: 5, kind }), y), 0.012, kind); }
  assert.equal(girth('spruce', 0), SPRUCE.TRUNK); assert.equal(girth('pine', -1), PINE.TRUNK);
});

test('laid on a slope every end of it touches the ground, turned any way', () => {
  const m = new THREE.Matrix4(), v = new THREE.Vector3(), a = new Float32Array(16), ends = footPoints().at(-1);
  for (const [sx, sz] of [[0, 0], [0.4, 0], [-0.3, 0.5], [0.1, -0.9]]) for (const turn of [0, 1, 2.7, 5]) {
    setFoot(a, 0, 10, 50, -20, sx, sz, 0.2, turn, 1); assert.equal(a[3], 1, 'known as a foot'); a[3] = 0; m.fromArray(a);
    for (const p of ends) { v.set(...p).applyMatrix4(m); near(v.y, 50 + (v.x - 10) * sx + (v.z + 20) * sz, 0.02, `${sx} ${sz} ${turn}`); near(Math.hypot(v.x - 10, v.z + 20), Math.hypot(p[0], p[2]) * 0.2 / 0.17, 1e-4); }
  }
  setFoot(a, 0, 0, 0, 0, 4, 0, 0.17, 0, 1); near(a[1], FOOT.STEEP, 1e-6, 'no steeper than it can follow');
});

// a wood on a hillside, laid out by the forest itself
const box = new THREE.BoxGeometry(1, 1, 1), hill = (x, z) => 100 + 0.3 * x - 0.2 * z;
const build = (feet, q = FOREST.medium) => { const f = new Forest(new THREE.Group(), { canopyAt: () => 0.9, clear: () => true, has: () => true, ground: hill, pine: () => false }, q, { ...treeGeometries(false), log: box, boulder: box, feet }, () => new THREE.MeshBasicMaterial()); for (let k = 0; k < 60; k++) f.update(0, 0, 50); f.look(null); return f; };
test('every tree near you has a foot on the ground and a trunk that ends there; those further off, and saplings, have none', () => {
  const f = build(['spruce', 'maple']), R = f.feetR; assert.equal(R, FOOT.NEAR.medium); assert.equal(build(['spruce', 'maple'], FOREST.low).feetR, FOOT.NEAR.low); assert.equal(build(undefined).feet.length, 0);
  let feet = 0, trees = 0;
  for (const im of f.feet) for (let i = 0; i < im.count; i++) { const M = im.instanceMatrix.array, o = i * 16, x = M[o + 12], z = M[o + 14]; assert.ok(Math.hypot(x, z) <= R + 1e-3); near(M[o + 13], hill(x, z), 1e-3); assert.equal(M[o + 3], 1); feet++; }
  for (const [k, im] of f.meshes.entries()) for (let i = 0; i < im.count; i++) {
    const M = im.instanceMatrix.array, o = i * 16, x = M[o + 12], z = M[o + 14], sc = Math.hypot(M[o], M[o + 2]), inside = Math.hypot(x, z) <= R && sc >= FOOT.LEAST; assert.equal(M[o + 3], 0); if (!inside) { assert.equal(M[o + 7], 0); continue; }
    trees++; const end = M[o + 13] + M[o + 7] * M[o + 5]; if (M[o + 7] > 0.002) { const low = hill(x, z) - girth(k & 1 ? 'maple' : 'spruce', (hill(x, z) - M[o + 13]) / M[o + 5]) * sc * Math.hypot(0.3, 0.2); assert.ok(end > low && end < low + 0.3, `over the ground on its lowest side, and inside the foot: ${end - low}`); }
    // and as thick as this very tree is there
    const j = [...Array(f.feet[k & 1].count).keys()].find((q) => Math.hypot(f.feet[k & 1].instanceMatrix.array[q * 16 + 12] - x, f.feet[k & 1].instanceMatrix.array[q * 16 + 14] - z) < 1e-3); assert.ok(j !== undefined, 'its own foot');
    const F = f.feet[k & 1].instanceMatrix.array, r = Math.hypot(F[j * 16], F[j * 16 + 2]) * 0.17, up = (hill(x, z) - M[o + 13]) / M[o + 5]; near(r, girth(k & 1 ? 'maple' : 'spruce', up) * wideAt(habitOf(x, z), up) * sc, 2e-3);
    for (let c = 0; c < 3; c++) assert.equal(f.feet[k & 1].instanceColor.array[j * 3 + c], im.instanceColor.array[i * 3 + c], 'and its own shade');
  }
  assert.equal(feet, trees); assert.ok(feet > 60, `${feet}`);
});

test('other trees after all: their feet change with them, junipers have none', () => {
  const f = build(['spruce', 'maple']); f.sorts('pine', null); assert.equal(f.feet[0].sort, 'pine'); assert.equal(f.feet[1].visible, false); f.dirty = true; f.update(0, 0, 50); f.look(null); assert.equal(f.feet[1].count, 0); assert.ok(f.feet[0].count > 10);
});

test('the shader: the tags in the last row never reach a position, a trunk stops at its mark, a foot is not bent', () => {
  const L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; treeMaterial({ value: new THREE.Vector2(85, 14), center: { value: new THREE.Vector2() } }).onBeforeCompile(sh); const V = sh.vertexShader;
  assert.ok(V.includes(STANDS_GLSL) && V.indexOf(STANDS_GLSL) < V.indexOf('instanceMatrix', V.indexOf(STANDS_GLSL) + STANDS_GLSL.length), 'before anything uses it');
  assert.ok(/plainMatrix\[0\]\.w = 0\.0; plainMatrix\[1\]\.w = 0\.0;/.test(STANDS_GLSL) && STANDS_GLSL.includes('#define instanceMatrix plainMatrix\n') && V.includes('void main() {' + STANDS_READ)); assert.ok(V.includes('if (stands.x < 0.5) transformed = habit(')); assert.ok(V.includes('transformed.y = max(transformed.y, stands.y)') && V.includes(`transformed.xz /= ${FLARE.toFixed(2)}`));
});

test('which of the trees read from the photograph get their full shape: the nearest, no more than there is room for, and the plain ones are left out at just that line', () => {
  assert.equal(nearness(30, 1, 60), 0.5); assert.ok(nearness(30, 0.2, 60) > nearness(30, 1, 60), 'a small one has to be nearer');
  const list = [[0.1, 0], [0.2, 1], [0.4, 0], [0.8, 0], [0.99, 1], [1.02, 0]];
  const all = roomed(list, [9, 9]); assert.equal(all.count, 5); assert.ok(all.reach > 0.99 && all.reach < 1.02);
  const few = roomed(list, [2, 9]); assert.equal(few.count, 3, 'full after two conifers'); assert.ok(few.reach > 0.4 && few.reach < 0.8);
  const none = roomed(list, [0, 0]); assert.equal(none.count, 0); assert.ok(none.reach < 0.1, 'nothing is left out that isn\'t drawn');
  assert.deepEqual(roomed([], [3, 3]).count, 0); assert.ok(roomed([[0.5, 0]], [3, 3]).reach <= SPARE);
  // whatever the room: drawn in full if and only if the plain one is left out
  for (let r = 0; r < 6; r++) { const { count, reach } = roomed(list, [r, r]); list.forEach(([q], i) => assert.equal(i < count, q < reach, `${r} ${q}`)); }
});

test('an old tree stands on the ground its own roots reach, and is let down where that falls away all round', () => {
  const plane = (x, z) => 3 + 0.4 * x - 0.2 * z; for (const r of [0.1, 0.5]) { const [y, a, b] = footing(plane, 2, 1, r); assert.ok(Math.abs(y - plane(2, 1)) < 1e-9); assert.ok(Math.abs(a - 0.4) < 1e-9 && Math.abs(b + 0.2) < 1e-9); }
  const knoll = (x, z) => -0.25 * (x * x + z * z), dip = (x, z) => -knoll(x, z), at = (r) => footing(knoll, 0, 0, r)[0]; assert.ok(at(0.1) < 0 && at(0.5) < at(0.1) && at(0.5) >= -0.5); assert.equal(footing(dip, 0, 0, 0.5)[0], 0);
  const kerb = (x) => (x > 0.8 ? 0 : 1); assert.equal(footing(kerb, 0, 0, 0.1)[1], 0); assert.ok(footing(kerb, 0, 0, 0.5)[1] < 0);   // (a bank just past a young tree's roots is under an old one's)
});
test('a bush throws its shade on the ground, not over the foot of the tree beside it: near by the foot is always the nearer one', async () => {
  const { pullAt } = await import('../src/rocks.js'), { frontAt, FRONT, FRONT_GLSL } = await import('../src/treefoot.js');
  for (let d = 1; d < 9; d += 0.5) assert.ok(frontAt(d) > pullAt(d) + 0.01, `${d}`);
  for (let d = 0; d < 60; d += 5) assert.ok(frontAt(d) <= FRONT.MOST, 'and never so much that it shows through a bush in front of it');
  assert.ok(FRONT_GLSL.includes('stands.x > 0.5') && FRONT_GLSL.includes('aFol.z < -0.5'), 'the crown stays where it is');
});

test('the dead ones too: a grey foot of their own, as thick as their trunk, which ends at the ground', async () => {
  const { SNAG, snagGeometry } = await import('../src/snag.js'), { deadFoot } = await import('../src/treefoot.js'), { barkOf } = await import('../src/foliage.js');
  const g = snagGeometry(), P = g.attributes.position.array, F0 = g.attributes.aFol.array; let n = 0, r = 0; for (let i = 0; i < P.length; i += 3) if (F0[i + 2] < -0.5 && Math.abs(P[i + 1] - 0.5) < 1e-6) { n++; r += Math.hypot(P[i], P[i + 2]); } near(girth('snag', 0.5), r / n, 0.015, 'as thick as it is drawn');
  const f = new Forest(new THREE.Group(), { canopyAt: () => 0.95, leafyAt: () => 0, snags: 0.1, clear: () => true, has: () => true, ground: hill, pine: () => false }, FOREST.medium, { ...treeGeometries(false), log: box, boulder: box, feet: ['spruce', 'maple'], snag: g }, () => new THREE.MeshBasicMaterial()); for (let k = 0; k < 60; k++) f.update(0, 0, 50); f.look(null);
  const M = f.snags.instanceMatrix.array, F = f.feet[0].instanceMatrix.array, C = f.feet[0].instanceColor.array, S = f.snags.instanceColor.array; let feet = 0;
  for (let i = 0; i < f.snags.count; i++) {
    const o = i * 16, x = M[o + 12], z = M[o + 14], sc = Math.hypot(M[o], M[o + 2]); if (Math.hypot(x, z) > f.feetR || sc < FOOT.LEAST) { assert.equal(M[o + 7], 0); continue; }
    const j = [...Array(f.feet[0].count).keys()].find((q) => Math.hypot(F[q * 16 + 12] - x, F[q * 16 + 14] - z) < 1e-3); assert.ok(j !== undefined, 'its own foot'); near(F[j * 16 + 13], hill(x, z), 1e-3); assert.ok(M[o + 7] > 0 && M[o + 7] * M[o + 5] <= FOOT.INSIDE + 1e-3, 'it stands on the ground, so it ends there, inside its foot');
    near(Math.hypot(F[j * 16], F[j * 16 + 2]) * 0.17, girth('snag', 0) * wideAt(habitOf(x, z), 0) * sc, 2e-3); for (let c = 0; c < 3; c++) near(C[j * 3 + c], S[i * 3 + c] * deadFoot('spruce')[c], 1e-5); feet++;
  }
  assert.ok(feet >= 3, `${feet}`); for (const sort of ['spruce', 'pine']) { const b = barkOf(sort), c = new THREE.Color(SNAG.BARK), k = deadFoot(sort); assert.ok(c.r > 0 && k.every((v) => v > 0.3 && v < 3)); near(k[0] * (b.foot[0] + b.up[0]) / 2, c.r, 1e-9); }
});

test('in winter snow is heaped round the trunk and the roots are gone under it; in summer their ends are under the soil', async () => {
  const P = footPoints(), out = (p) => Math.hypot(p[0], p[2]); assert.ok(P[0].every((p) => buriedAt(out(p)) < 0.05), 'the trunk over it is bare'); for (const row of P.slice(3)) for (const [k, p] of row.entries()) if (k % 4 === 1) assert.ok(buriedAt(out(p)) > 0.99 && out(p) > BURIED.ENDS[0], `${out(p)}`);
  assert.equal(buriedAt(1, 0), 0, 'none of it in summer'); assert.ok(P.at(-1).filter((p, k) => k % 4 === 1).every((p) => out(p) > BURIED.ENDS[1]), 'no root end is left');
  // the order in the program the trees are drawn with: how far a root has gone under is set after the leaves' own start values, or those wipe it out
  const THREE = await import('../vendor/three.module.min.js'), { treeMaterial } = await import('../src/world.js'), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; globalThis.document ||= { createElement: () => ({ getContext: () => null }) };
  treeMaterial().onBeforeCompile(sh); const v = sh.vertexShader, start = v.indexOf('vFall = vec3(-1.0'), foot = v.indexOf('if (stands.x > 0.5) vFall.z ='), laid = v.indexOf('if (buried > 0.0) { vSnow'), snow = v.indexOf('vSnow = wetP.w'); assert.ok(start > 0 && foot > start && laid > snow && laid > v.indexOf('float buried ='), `${start} ${foot} ${snow} ${laid}`);
});
