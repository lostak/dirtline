// How trees grow up where they stand: low branches in the open and none in the woods, never over a trail; young ones between the old.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STATURE as T, openness, isYoung, seedling, youngSize, fitted, letDown, uneven } from '../src/stature.js';
import { plantChunk, CHUNK } from '../src/forest.js';
import { SPRUCE, PINE, LEAFY } from '../src/foliage.js';
import { treeGeometries } from '../src/world.js';

const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`);
const all = (w, S = 4.4, n = 7) => { const out = []; for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) { const a = plantChunk(w, i, j, S).trees; for (let k = 0; k < a.length; k += 5) out.push({ x: a[k], y: a[k + 1], z: a[k + 2], s: a[k + 3], kind: a[k + 4] }); } return out; };
const world = (canopy, o = {}) => ({ canopyAt: canopy, clear: () => true, has: () => true, ground: () => 100, leafyAt: () => 0, ...o });

test('open or in the woods: by the canopy round about, all the way between, and what is not known yet is woods', () => {
  assert.equal(openness(() => 0, 0, 0), 1); assert.equal(openness(() => 1, 0, 0), 0); assert.equal(openness(() => undefined, 0, 0), 0);
  let was = 2; for (let c = 0; c <= 1; c += 0.05) { const o = openness(() => c, 5, 5); assert.ok(o <= was); was = o; }
  const edge = (x) => (x > 0 ? 1 : 0), at = [-20, -10, 0, 10, 20].map((x) => openness(edge, x, 0)); assert.equal(at[0], 1); assert.equal(at[4], 0); for (let i = 1; i < 5; i++) assert.ok(at[i] <= at[i - 1], 'less and less over the edge'); assert.ok(at[2] > 0.05 && at[2] < 0.95);
});

test('let down, the lowest branches of each kind reach the ground, and none of its crown is lost under it', () => {
  // the lowest green of the shapes themselves, up close
  const low = (g) => { const P = g.attributes.position.array; let y = 99; for (let i = 0; i < P.length; i += 3) if (Math.hypot(P[i], P[i + 2]) > 0.75) y = Math.min(y, P[i + 1]); return y; };
  for (const [sort, g, top] of [[0, treeGeometries(false).coniferHero, SPRUCE.TOP], [1, treeGeometries(true).coniferHero, PINE.TOP], [2, treeGeometries(false).broadHero, LEAFY.C[1] + LEAFY.R[1]]]) {
    const foot = low(g), down = letDown(sort, true, 0, 1) + 0.3;   // (0.3: every tree is planted that deep)
    near(foot - down, 0, 0.9, `kind ${sort}: its lowest branches over the ground, m at full size`); assert.ok(down < top * 0.4, 'most of it stands above ground');
  }
});

test('grown trees: branches to the ground in the open, bare trunks in the woods; pines shed theirs anywhere', () => {
  assert.equal(letDown(0, false, 0, 1.2), 0); near(letDown(0, false, 1, 1.2), T.LOW[0][1] * 1.2, 1e-9); assert.ok(letDown(1, false, 1, 1) < PINE.BASE / 3);
  const open = all(world(() => 0.12)), woods = all(world(() => 1)); assert.ok(open.length > 60 && woods.length > 5000);
  for (const t of open) if (t.s >= 0.8) near(100 - t.y, T.LOW[0][1] * t.s, 1e-3); for (const t of woods) if (t.s >= 0.8) near(t.y, 100, 1e-3);
});

test('by a trail: no branch hangs over it at a rider\'s height, and a spruce with little room is a smaller one', () => {
  for (let room = 1.6; room <= 5; room += 0.1) for (const s0 of [0.2, 0.5, 0.8, 1, 1.35]) for (const open of [0, 0.5, 1]) {
    const s = fitted(open, s0, room); assert.ok(s <= s0 && s >= s0 * T.LEAST - 1e-9); if (!open) assert.equal(s, s0, 'in the woods they stay as they are');
    if (letDown(0, false, open, s, room) > 0) assert.ok(SPRUCE.R * s <= room + 0.15, `${SPRUCE.R * s} m of branches with ${room} m of room`);
  }
  near(letDown(0, false, 1, fitted(1, 1.2, 1.8), 1.8), T.LOW[0][1] * fitted(1, 1.2, 1.8), 1e-6, 'a small one beside the trail has its low branches');
  // planted: the same along a real edge
  const w = world(() => 0.12, { room: (x) => Math.min(5, Math.abs(x)), clear: (x) => Math.abs(x) > 1.7 }); let by = 0; for (const t of all(w)) if (Math.abs(t.x) < 3.5 && 100 - t.y > 0.05) { by++; assert.ok(SPRUCE.R * t.s <= Math.abs(t.x) + 0.15); } assert.ok(by > 0);
});

test('young trees: the share there should be, more of them in the light, many small, the same every time', () => {
  const N = 20000, share = (o) => { let n = 0; for (let i = 0; i < N; i++) if (isYoung(o, (i + 0.5) / N)) n++; return n / N; }; near(share(0), T.YOUNG[0], 1e-3); near(share(1), T.YOUNG[1], 1e-3);
  const woods = all(world(() => 1)), y = woods.filter((t) => t.s < 0.75); near(y.length / woods.length, T.YOUNG[0], 0.015); assert.ok(y.every((t) => t.s >= 0.8 * T.SIZE[0] - 1e-6)); y.sort((a, b) => a.s - b.s); assert.ok(y[y.length >> 1].s < 0.36, 'half of them under 4.5 m');
  near(youngSize(0), T.SIZE[0], 1e-9); near(youngSize(1), T.SIZE[1], 1e-9); assert.deepEqual(all(world(() => 0.5), 4.4, 2), all(world(() => 0.5), 4.4, 2));
  // more at the edge of the woods, none far out on a meadow
  assert.ok(!seedling(1, 0) && !seedling(0, 0) && seedling(0.5, T.MORE * 0.99)); const e = all(world((x) => (x > 0 ? 1 : 0))); assert.ok(e.some((t) => t.x < 0 && t.x > -13)); assert.ok(e.every((t) => t.x > -14));
});

test('no junipers\' land, no canopy yet: nothing extra is planted', () => {
  assert.equal(all(world(() => undefined), 4.4, 2).length, 0); const dry = all(world((x) => (x > 0 ? 1 : 0), { dryAt: () => 1 })); assert.ok(dry.length && dry.every((t) => t.kind === 2 && t.x > -1e-6));
});

test('in the woods the crowns do not all begin at one height, and none hangs into the trail for it', () => {
  for (const sort of [1, 2]) { const d = Array.from({ length: 50 }, (_, i) => uneven(sort, i / 49, 1.2)); assert.equal(d[0], 0); near(d[49], T.UNEVEN * 1.2, 1e-9); assert.ok(d.every((v, i) => !i || v > d[i - 1])); }
  assert.equal(uneven(0, 1, 1.2), 0, 'a spruce is green to the ground already'); assert.equal(uneven(2, 1, 1.2, 1.2 * T.CROWN + T.CUT[0]), 0, 'nor one whose crown is over the trail'); assert.ok(T.UNEVEN < PINE.BASE / 3);
});
