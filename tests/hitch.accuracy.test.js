// What is built while you ride is built a little a frame, and comes out the same as when it was built in one go; what is asked
// every frame gives the numbers it always gave.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { placeSpires, spiring, spireGeometry } from '../src/farforest.js';
import { progressAlong, stretchesNear, alongAt } from '../src/trails.js';
import { Grass } from '../src/grass.js';
import { Strew, strewChunk, sprigAt } from '../src/strew.js';
import { Understory } from '../src/understory.js';
import { Scrub } from '../src/scrub.js';
import { Terrain } from '../src/terrain.js';
import { World } from '../src/world.js';

const rng = (s) => () => ((s = (s * 48271) % 2147483647) / 2147483647);
const winding = (n, r) => { const pts = []; let x = 0, z = 0, a = 0; for (let i = 0; i < n; i++) { pts.push({ x, z, y: 0 }); a += (r() - 0.5) * 0.9; const s = 1 + r() * 4; x += Math.cos(a) * s; z += Math.sin(a) * s; } return pts; };

test('the far forest: a few trees at a time, the same trees in the same places', () => {
  const r = rng(7), n = 1000, raw = Uint16Array.from({ length: n * 6 }, () => Math.floor(r() * 256)); for (let i = 0; i < n; i++) { raw[i * 6] = r() * 65535; raw[i * 6 + 1] = r() * 65535; }
  const place = (u, v, i) => (i % 7 ? [u * 900, 40 * v, v * 900, i % 3 === 0, 1, 0.2, -0.1] : null), o = [450, 20, 450], job = placeSpires(raw, place); let turns = 1, s;
  while (!(s = job.next()).done) turns++;
  assert.ok(turns >= n / 40, `${turns} turns for ${n} trees`);
  const build = spiring(raw, s.value, o); let steps = 1, g; while (!(g = build.next()).done) steps++; assert.ok(steps >= s.value.at.length / 70, `their cards too: ${steps} turns for ${s.value.at.length}`);
  const a = g.value, b = spireGeometry(raw, place, o);
  for (const k of ['position', 'tint', 'form', 'lean']) assert.deepEqual(a.attributes[k].array, b.attributes[k].array); assert.deepEqual(a.index.array, b.index.array); assert.equal(a.userData.stay, b.userData.stay); assert.ok(b.attributes.position.count > 3000);
});

test('how far along a trail you are: as measured segment by segment', () => {
  const r = rng(11), pts = winding(900, r), t = { pts };
  for (let k = 0; k < 400; k++) {
    const p = pts[Math.floor(r() * pts.length)], x = p.x + (r() - 0.5) * 30, z = p.z + (r() - 0.5) * 30; let best = Infinity, at = 0, acc = 0;
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.z - a.z), u = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / (L * L))), d = Math.hypot(x - a.x - u * (b.x - a.x), z - a.z - u * (b.z - a.z)); if (d < best - 1e-9) { best = d; at = acc + u * L; } acc += L; }
    const q = progressAlong(t, x, z); assert.ok(Math.abs(q.dist - best) < 1e-6 && Math.abs(q.at - at) < 1e-2, `${q.at} ${q.dist}, not ${at} ${best}`);
  }
  assert.equal(progressAlong({ pts: [{ x: 1, z: 1 }, { x: 1, z: 1 }, { x: 5, z: 1 }] }, 3, 1).at, 2, 'two points in one place do no harm');
});

test('the small map draws every point of a line that is in its circle, and little else', () => {
  const r = rng(5); let drawn = 0, whole = 0;
  for (let k = 0; k < 40; k++) {
    const pts = winding(2 + Math.floor(r() * 2000), r), c = pts[Math.floor(r() * pts.length)], S = stretchesNear(pts, c.x, c.z, 60), has = new Set();
    for (let i = 0; i < S.length; i += 2) { assert.ok(S[i] < S[i + 1] && (i === 0 || S[i] > S[i - 1]), 'one after the other, joined where they touch'); for (let j = S[i]; j < S[i + 1]; j++) has.add(j); }
    // every piece (j to j + 1) with an end in the circle
    for (let j = 0; j < pts.length - 1; j++) if (Math.hypot(pts[j].x - c.x, pts[j].z - c.z) < 60 || Math.hypot(pts[j + 1].x - c.x, pts[j + 1].z - c.z) < 60) assert.ok(has.has(j), `piece ${j} of ${pts.length}`);
    drawn += has.size; whole += pts.length;
  }
  assert.ok(drawn < whole * 0.5, `${drawn} of ${whole}`);
  const pts = [{ x: 0, z: 0 }, { x: 3, z: 4 }, { x: 3, z: 10 }]; assert.equal(alongAt(pts, 2), 11); assert.deepEqual(stretchesNear(pts, 500, 0, 60), []);
});

test('near a lift: the same answer as from every span of its line', () => {
  const r = rng(3), lifts = [0, 1, 2].map(() => ({ pts: Array.from({ length: 5 }, () => ({ x: r() * 800, z: r() * 800 })) })), w = Object.create(World.prototype); w.lifts = lifts; let yes = 0;
  for (let k = 0; k < 3000; k++) {
    const x = r() * 900 - 50, z = r() * 900 - 50, d = 4 + r() * 20;
    const want = lifts.some((l) => l.pts.slice(1).some((b, i) => { const a = l.pts[i], dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a.x - t * dx, z - a.z - t * dz) < d; }));
    assert.equal(w.nearLift(x, z, d), want); yes += want;
  }
  assert.ok(yes > 100 && yes < 2000);
});

// a world where everything grows, and every question takes its time
const slow = (us) => { const t = performance.now(); while (performance.now() - t < us / 1000); };
const meadow = { ground: (x, z) => Math.sin(x / 9) + z * 0.1, normal: () => ({ x: 0, y: 1, z: 0 }), tintAt: () => [84, 118, 58], canopyAt: () => { slow(4); return 0; }, terrain: { has: () => true }, index: { nearest: () => null }, features: null };

test('a square of grass that does not fit a frame goes on in the next: no frame overruns, and the grass is the same', () => {
  const g = new Grass({ add() {}, remove() {} }); g.setQuality('high'); g.beyond = null; let worst = 0, n = 0;
  const whole = (() => { const t = performance.now(); g.buildChunk(meadow, 0, 0); return performance.now() - t; })();
  const over = []; for (; n < 4000 && (n === 0 || g.job || g.chunks.size < 9); n++) { const t = performance.now(); g.update(meadow, 8, 8, 0.6); over.push(performance.now() - t); }
  over.sort((a, b) => a - b); worst = over[Math.floor(over.length * 0.95)]; assert.ok(g.chunks.size >= 9, 'they do get done'); assert.ok(worst < Math.max(2.5, whole * 0.7), `${worst.toFixed(1)} ms a frame, a whole square is ${whole.toFixed(1)}`);
  const C = g.q.C || 16; for (const [key, ch] of g.chunks) { const ci = Math.round(key / 100003), cj = key - ci * 100003, w = g.buildChunk(meadow, ci, cj); assert.deepEqual(ch.mat, w.mat); assert.deepEqual(ch.col, w.col); assert.equal(ch.fn, w.fn); } assert.ok(C > 0);
});

test('what lies on the forest floor: the same bits whether laid in one go or in rows', () => {
  const s = new Strew({ add() {}, remove() {} }); s.setQuality('medium'); const w = { ...meadow, canopyAt: () => 0.9, wet: () => false, nearLift: () => false, liftFoot: () => false, tableNear: () => false, leafyAt: () => 0.4, dryAt: null };
  let frames = 0; for (; frames < 6000 && (frames === 0 || s.job || s.chunks.size < 12); frames++) s.update(w, 4, 4, 0.02);
  assert.ok(s.chunks.size >= 12 && frames > s.chunks.size * 2, `${s.chunks.size} squares in ${frames} frames`); let bits = 0;
  for (const [key, ch] of s.chunks) { const ci = Math.round(key / 100003), cj = key - ci * 100003, one = strewChunk(Strew.view(w), ci, cj, s.q.S); assert.deepEqual([...ch.at], [...one.at]); assert.deepEqual([...ch.sprigs], [...one.sprigs]); bits += one.n + one.sprigs.length / 8; }
  assert.ok(bits > 50, `${bits}`);
  // and drawn just as each was laid: nearest squares first, the stones and sticks only close by
  const stones = [], sprigs = [], m = new THREE.Matrix4(), col = new THREE.Color(), { R, NEAR } = s.q, seen = s.chunks.values();
  for (const ch of seen) { for (let i = 0; i < ch.n; i++) if (Math.hypot(ch.at[i * 4] - 4, ch.at[i * 4 + 2] - 4) <= NEAR) stones.push([...ch.at.subarray(i * 4, i * 4 + 4), ...ch.lie.subarray(i * 4, i * 4 + 4), ...ch.look.subarray(i * 3, i * 3 + 3)].join());
    for (let i = 0; i < ch.sprigs.length; i += 8) if (Math.hypot(ch.sprigs[i] - 4, ch.sprigs[i + 2] - 4) <= R) { sprigAt(ch.sprigs, i, m, col); sprigs.push([...m.elements, col.r, col.g, col.b].map(Math.fround).join()); } }
  s.dirty = true; s.update(w, 4, 4, 0.02); const A = s.mesh.geometry.attributes, n = s.mesh.geometry.instanceCount, k = s.sprigs.count, cut = (a, i, c) => a.array.slice(i * c, i * c + c);
  assert.ok(n < s.q.MAX && k < s.q.SPRIGS && n > 20 && k > 20, `${n} stones, ${k} sprigs`);
  assert.deepEqual(Array.from({ length: n }, (_, i) => [...cut(A.at, i, 4), ...cut(A.lie, i, 4), ...cut(A.look, i, 3)].join()).sort(), stones.sort());
  assert.deepEqual(Array.from({ length: k }, (_, i) => [...cut(s.sprigs.instanceMatrix, i, 16), ...cut(s.sprigs.instanceColor, i, 3)].join()).sort(), sprigs.sort());
});

test('a phone so slow that only looking takes all the time there is still gets its plants, a little every frame', () => {
  const was = performance.now; let t = 0; performance.now = () => (t += 5);
  try {
    const none = { add() {}, remove() {} }, w = { ...meadow, canopyAt: () => 0.9, wet: () => false, nearLift: () => false, liftFoot: () => false, tableNear: () => false, leafyAt: () => 0.4, dryAt: null };
    for (const what of [new Strew(none), new Understory(none), new Scrub(none)]) { what.setQuality('medium'); let n = 0; for (; n < 4000 && what.chunks.size < 3; n++) what.update(what instanceof Scrub ? { ...w, dryAt: () => 0.9 } : w, 4, 4, 1); assert.ok(what.chunks.size >= 3, `${what.constructor.name}: ${what.chunks.size} squares in ${n} frames`); }
  } finally { performance.now = was; }
});

test('the height map says where it has ground', () => {
  const frame = { lat0: 50.1, lon0: -122.95, kx: 71400, kz: 111200 }, t = new Terrain(frame, 14), h = new Float32Array(65536), at = (x, z) => t.toPx(x, z).map((v) => Math.floor(v / 256)), [tx, ty] = at(0, 0);
  assert.equal(t.has(0, 0), false); t.setTile(tx, ty, h);
  for (let x = -3000; x <= 3000; x += 190) for (let z = -3000; z <= 3000; z += 190) { const [a, b] = at(x, z); assert.equal(t.has(x, z), a === tx && b === ty); }
  t.dropTile(tx, ty); assert.equal(t.has(0, 0), false);
});
