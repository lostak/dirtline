// People beside the trails: who stands where, whom they look at, when they cheer, and that their bodies are whole.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CROWD, planCrowd, settle, roomFor, watch, neckOf, folkMaterial, PER, Crowd, shapeOf } from '../src/crowd.js';
import { bakeFolk, bakeClose } from '../scripts/bake-folk.mjs';
import { POSES, RIDE, CLOSE, STRIDE, MM, packFolk, unpackFolk } from '../src/folk.js';
import { CALL, callGain } from '../src/sound.js';

const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`), angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const run = (i, o = {}) => ({ id: `way/${i}`, kind: 'mtb', width: 1.4, len: 600, pts: [{ x: i * 50, z: 0 }, { x: i * 50, z: -600 }], ...o });
const table = (i, k) => ({ kind: 'table', trail: `way/${i}`, x: i * 50, z: -60 - k * 60, dx: 0, dz: -1, h: 1.5, ramp: 4, len: 12, halfW: 1.4 });
const person = (o = {}) => ({ x: 0, z: 0, x0: 0, z0: 0, yaw: 0, look: 0, cheer: 0, glad: 0, rest: 0, wait: 0, t: 0, u: 0.5, ...o });

test('who is there: the shares asked for, the same for everybody, off the trail and looking at it', () => {
  const runs = Array.from({ length: 2000 }, (_, i) => run(i)), feats = runs.flatMap((_, i) => [table(i, 0), table(i, 1), { ...table(i, 2), kind: 'roller' }]), P = planCrowd(runs, feats);
  const top = P.filter((p) => p.pose === 'astride'), jumps = P.filter((p) => p.jump);
  near(new Set(top.map((p) => p.by)).size / 2000, CROWD.HEAD, 0.04, 'trailheads'); near(new Set(jumps.map((p) => p.jump)).size / 4000, CROWD.JUMP, 0.03, 'jumps'); assert.equal(top.length + jumps.length, P.length);
  assert.deepEqual(planCrowd(runs.slice(0, 40), feats), planCrowd(runs.slice(0, 40), feats));
  for (const p of top) { const t = runs[+p.by.slice(4)], off = Math.abs(p.x - t.pts[0].x); assert.ok(off > 0.7 + 0.9 && off < 0.7 + 2.2, `${off} m off`); assert.ok(p.z <= 0 && p.z > -7); assert.ok(p.x < t.pts[0].x === true, 'left of the way in, the board is on the right'); assert.ok(Math.cos(p.yaw) > 0.4 && Math.sin(p.yaw) < 0, 'down the trail and in to it'); }
  for (const p of jumps) {
    const f = p.jump, b = Math.abs(p.x - f.x); assert.ok(f.kind === 'table' && b >= f.halfW + 1.6 + CROWD.SIDE - 1e-9 && b < 5, 'clear of the bank'); assert.ok(['film', 'sit'].includes(p.pose));
    for (const down of [1, -1]) { settle(p, (x, z) => down * z * 0.2); const lip = f.z + 1.5 * down; near(angle(p.yaw - Math.atan2(p.x - f.x, p.z - lip)), 0, 1e-9, 'facing the end riders take off from'); }
  }
  for (const p of P) assert.ok(p.kit.every((k) => k >= 0 && k < CROWD.KITS.length && Number.isInteger(k)));
  assert.equal(planCrowd([run(1, { len: 90 }), run(2, { kind: 'path' })], []).length, 0);
});

test('nobody in a tree, on a road, in the water, on a cliff or on another trail; and no answer before the land is in', () => {
  const land = { has: () => true, canopy: () => 0.2, shut: () => false, trunk: () => false, edge: () => 1.3, road: () => false }, up = () => 0.95, ask = (o, u = up) => roomFor({ x: 0, z: 0 }, { ...land, ...o }, u);
  assert.equal(ask({}), true); assert.equal(ask({ has: () => false }), undefined); assert.equal(ask({ canopy: () => undefined }), undefined);
  for (const o of [{ shut: () => true }, { trunk: (x, z, r) => r >= 1.5 }, { edge: () => 0.2 }, { road: () => true }]) assert.equal(ask(o), false); assert.equal(ask({}, () => 0.6), false);
});

test('they watch whoever comes by, as far as a neck turns', () => {
  const p = person(); for (let i = 0; i < 90; i++) watch(p, [{ x: 5, z: -10, speed: 3, air: 0 }], 1 / 60);
  near(p.look, Math.atan2(-5, 10), 0.01, 'facing north, a rider to the right and ahead: to the right is minus, as for a yaw');
  for (let i = 0; i < 90; i++) watch(p, [{ x: 10, z: 10, speed: 3, air: 0 }], 1 / 60); near(p.look, -CROWD.TURN, 0.01);
  for (let i = 0; i < 90; i++) watch(p, [{ x: 0, z: -30, speed: 3, air: 0 }, { x: -6, z: -6, speed: 3, air: 0 }], 1 / 60); near(p.look, Math.PI / 4, 0.01, 'the nearest one');
  assert.equal(p.cheer < 1e-3, true, 'nothing to cheer about');
});

test('they cheer a rider in the air or flying past, once, and are still again after', () => {
  const cheers = (r, secs, p = person()) => { let n = 0, most = 0; for (let i = 0; i < secs * 60; i++) { if (watch(p, [r], 1 / 60)) n++; most = Math.max(most, p.cheer); } return { n, most, p }; };
  const up = { x: 10, z: -15, speed: 9, air: 0.6 }, by = { x: 6, z: -6, speed: 10, air: 0 };
  for (const r of [up, by]) { const c = cheers(r, 3); assert.equal(c.n, 1); assert.ok(c.most > 0.97); }
  for (const r of [{ ...up, air: 0.1 }, { ...up, x: 30 }, { ...by, speed: 4 }, { ...by, x: 14 }]) assert.equal(cheers(r, 3).n, 0);
  const c = cheers(up, 2); for (let i = 0; i < 240; i++) watch(c.p, [{ x: 80, z: 0, speed: 9, air: 0 }], 1 / 60); assert.ok(c.p.cheer < 0.01);
  // someone who hangs about in the air is not cheered without end
  assert.ok(cheers(up, 30).n <= Math.ceil(30 / (CROWD.CHEER * 0.8 + CROWD.AGAIN)));
  // the same at any frame rate
  const at = (hz) => { const p = person(); let t = 0; while (!watch(p, [up], 1 / hz)) t += 1 / hz; return t; }; near(at(30), at(120), 0.05);
});

test('they step out of the way of a wheel, and back', () => {
  const p = person(); let close = Infinity; for (let i = 0; i < 180; i++) { const r = { x: 0.2, z: 6 - i * 0.1, speed: 6, air: 0 }; watch(p, [r], 1 / 60); close = Math.min(close, Math.hypot(r.x - p.x, r.z - p.z)); }
  assert.ok(close > CROWD.APART - 1e-6, `${close} m`); for (let i = 0; i < 400; i++) watch(p, [{ x: 0, z: -40, speed: 6, air: 0 }], 1 / 60); assert.deepEqual([p.x, p.z, p.moved], [0, 0, false]);
});

const bytes = readFileSync(new URL('../data/folk.bin', import.meta.url)), F = unpackFolk(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
test('the bodies: whole, the right size, on the ground, light enough for a phone', () => {
  assert.equal(F.length, POSES.length * 2 + 1); assert.ok(bytes.length < 9.6e5);
  F.slice(0, RIDE).forEach((g, i) => {
    const pose = POSES[i % 3], far = i >= 3, box = (P) => { const lo = [9, 9, 9], hi = [-9, -9, -9]; for (let k = 0; k < g.n * 3; k++) { lo[k % 3] = Math.min(lo[k % 3], P[k]); hi[k % 3] = Math.max(hi[k % 3], P[k]); } return { lo, hi }; };
    const T = g.index.length / 3; assert.ok(T < (far ? 2600 : 7500) && T > 1000, `${pose}: ${T} triangles`); assert.ok(g.index.every((k) => k < g.n));
    const a = box(g.position), b = box(g.cheer); near(a.hi[1], pose === 'sit' ? 1.05 : pose === 'film' ? 1.95 : 1.8, 0.12, `${pose} height`); assert.ok(b.hi[1] > a.hi[1] + 0.12, 'arms up'); assert.ok(a.lo[1] > -0.2 && a.lo[1] < 0.08 && b.lo[1] > -0.2, 'on the ground');
    // going from rest to a cheer never tears it: no edge gets much longer than it was at either end
    let worst = 0; for (let t = 0; t < g.index.length; t += 3) for (let e = 0; e < 3; e++) { const u = g.index[t + e] * 3, v = g.index[t + (e + 1) % 3] * 3, L = (P) => Math.hypot(P[u] - P[v], P[u + 1] - P[v + 1], P[u + 2] - P[v + 2]); worst = Math.max(worst, L(g.cheer) - L(g.position)); } assert.ok(worst < (far ? 0.3 : 0.16), `${pose}: an edge ${worst} m longer`);
    const N = neckOf(g); near(N[0][0], 0, 0.03); assert.ok(Math.abs(N[0][1]) < 0.5);
    // its bike lies or stands where its shadow is drawn
    let x = 0, z = 0, n = 0; for (let k = 0; k < g.n; k++) if (g.part[k * 4] === 2) { x += g.position[k * 3]; z += g.position[k * 3 + 2]; n++; } const S = CROWD.SHADE[pose]; if (pose === 'astride') near(x / n, 0, 0.05); else assert.ok(Math.hypot(x / n - S[1][0], z / n - S[1][1]) < 0.2, `${pose} bike at ${x / n}, ${z / n}`);
  });
});

const near2 = readFileSync(new URL('../data/folk-close.bin', import.meta.url)), C = unpackFolk(near2.buffer.slice(near2.byteOffset, near2.byteOffset + near2.length));
test('a step away they are as finely made as you are: fetched then, read one at a time, in the same place as the plainer shape', () => {
  assert.equal(C.length, POSES.length); assert.ok(near2.length < 1.35e6); const buf = near2.buffer.slice(near2.byteOffset, near2.byteOffset + near2.length);
  C.forEach((g, i) => {
    const pose = POSES[i], T = g.index.length / 3; assert.ok(T > 2 * F[i].index.length / 3 && T < 19500, `${pose}: ${T} triangles`); assert.ok(g.index.every((k) => k < g.n));
    const one = unpackFolk(buf, i); assert.deepEqual(one.map((x) => !!x), POSES.map((_, k) => k === i)); assert.deepEqual(one[i].position, g.position); assert.deepEqual(one[i].index, g.index);
    // going from one shape to the other moves nobody: the same box round them, the same neck to turn on
    for (const k of ['position', 'cheer']) for (let a = 0; a < 3; a++) { const of = (P) => { let lo = 9, hi = -9; for (let j = a; j < P.length; j += 3) { lo = Math.min(lo, P[j]); hi = Math.max(hi, P[j]); } return [lo, hi]; }, [p, q] = [of(g[k]), of(F[i][k])]; near(p[0], q[0], 0.05, `${pose} ${k} ${a}`); near(p[1], q[1], 0.05, `${pose} ${k} ${a}`); }
    neckOf(g).flat().forEach((v, k) => near(v, neckOf(F[i]).flat()[k], 0.03, 'neck'));
    for (const t of [1, 2, 3]) assert.ok(g.part.some((v, k) => k % 4 === 0 && v === t), `${pose}: something in each of the three colours of a kit`);
  });
  for (const q of ['low', 'medium', 'high'].map((k) => CROWD[k])) { assert.ok(q.CLOSE < q.NEAR && CROWD.FETCH > q.CLOSE + 30); assert.equal(shapeOf('film', q.CLOSE + 0.1, q), 1); assert.equal(shapeOf('film', q.NEAR, q), 1 + POSES.length); assert.equal(shapeOf('ride', 1, q), RIDE); }
  assert.equal(shapeOf('sit', 2, CROWD.high), CLOSE + 2); assert.equal(shapeOf('sit', 2, CROWD.low), 2, 'the slowest devices do without');
});

test('the baked people are today\'s rider: bake them again (node scripts/bake-folk.mjs) when the rider or the bike changes', () => {
  for (const [baked, file, name] of [[bakeFolk(), F, 'folk.bin'], [bakeClose(), C, 'folk-close.bin']]) baked.forEach((g, i) => {
    near(file[i].n / g.verts.length, 1, 0.01, `${name} ${i}: corners`); near(file[i].index.length / g.idx.length, 1, 0.01, `${name} ${i}: triangles`);
    const mid = (n, at) => [0, 1, 2].map((a) => { let s = 0; for (let k = 0; k < n; k++) s += at(k, a); return s / n; });
    mid(file[i].n, (k, a) => file[i].position[k * 3 + a]).forEach((v, a) => near(v, mid(g.verts.length, (k, b) => g.verts[k].p[b])[a], 0.003, `${name} ${i}: where it is`)); mid(file[i].n, (k, a) => Math.sqrt(file[i].color[k * 3 + a])).forEach((v, a) => near(v, mid(g.verts.length, (k, b) => Math.sqrt(Math.min(4, g.verts[k].c[b])))[a], 0.01, `${name} ${i}: colours`));
  });
});

test('somebody riding past: one light shape, upright and crouched, wheels on the ground and feet on the pedals', () => {
  const g = F[RIDE], T = g.index.length / 3; assert.ok(T > 1000 && T < 5200, `${T} triangles`); assert.ok(g.index.every((k) => k < g.n));
  const lo = [9, 9, 9], hi = [-9, -9, -9], wheels = []; let top = -9; for (let k = 0; k < g.n; k++) { for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], g.position[k * 3 + i]); hi[i] = Math.max(hi[i], g.position[k * 3 + i]); } top = Math.max(top, g.cheer[k * 3 + 1]); if (g.position[k * 3 + 1] < 0.1) wheels.push(g.position[k * 3 + 2]); }
  near(lo[1], 0, 0.06, 'on the ground'); near(hi[1], 1.7, 0.2, 'their height'); assert.ok(hi[0] - lo[0] < 1 && hi[2] - lo[2] < 2.1 && hi[2] - lo[2] > 1.6, 'no stray stick: as wide as the bar, as long as the bike');
  assert.ok(top < hi[1] - 0.05, 'lower when crouched'); near(Math.max(...wheels) - Math.min(...wheels), 1.18 + 0.5, 0.1, 'both wheels, a wheelbase apart');
});

test('on the judges\' stand without a bike: the bike beside whoever films or sits is left out whole, and nothing of their own', () => {
  for (const [name, file] of [['plain', 'folk'], ['near', 'folk-close']]) {
    const b = readFileSync(new URL(`../data/${file}.bin`, import.meta.url)), F = unpackFolk(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); for (const k of name === 'plain' ? [1, 2, 1 + POSES.length, 2 + POSES.length] : [1, 2]) {
      const g = F[k], right = (i) => g.part[i * 4 + 2] === 1, sit = k % POSES.length === 2; for (let t = 0; t < g.index.length; t += 3) assert.ok(right(g.index[t]) === right(g.index[t + 1]) && right(g.index[t]) === right(g.index[t + 2]), 'no face torn in two');
      let high = 0, own = 0, wide = 0, near1 = 9; for (let i = 0; i < g.n; i++) { if (right(i)) { high = Math.max(high, g.position[i * 3 + 1]); near1 = Math.min(near1, Math.abs(g.position[i * 3])); assert.equal(g.part[i * 4 + 1], 0, 'no part of a head'); } else { own = Math.max(own, g.position[i * 3 + 1]); wide = Math.max(wide, Math.abs(g.position[i * 3])); } } assert.ok(high < 1.1 && own > (sit ? 0.95 : 1.6), `${k} ${high.toFixed(2)} ${own.toFixed(2)}`); assert.ok(wide < 0.4 && near1 > 0.28, `${k} ${wide.toFixed(2)} ${near1.toFixed(2)}`);
    }
  }
});
test('the file: what is packed comes out again', () => {
  const v = { p: [0.5, 1.25, -0.75], q: [1, 2, -1], n: [0, 1, 0], m: [0, 0, -1], c: [0.25, 1, 2], tint: 2, head: 1 }, o = { ...v, tint: 0, head: 0, p: [0, 0, 0] }, b = packFolk([{ verts: [v, o, o], idx: [0, 1, 2] }, { verts: [o], idx: [0, 0, 0] }]), [g, h] = unpackFolk(b.buffer);
  assert.equal(b.length, 4 + 8 + 3 * STRIDE + 8 + 8 + STRIDE + 8); v.p.forEach((x, i) => near(g.position[i], x, MM)); v.q.forEach((x, i) => near(g.cheer[i], x, MM)); v.c.forEach((x, i) => near(g.color[i], x, 0.03)); assert.deepEqual([...g.normal.slice(0, 3), ...g.cheerNormal.slice(0, 3)], [0, 127, 0, 0, 0, -127]); assert.deepEqual([...g.part.slice(0, 2), ...g.index], [2, 1, 0, 1, 2]); assert.equal(h.n, 1);
});

test('drawing them: the shader has all its parts, and nothing is left behind when a mountain is left', () => {
  const m = folkMaterial({ value: 0 }, [[0, -0.1], [0, 0]]); assert.ok(m.customProgramCacheKey().includes('crowd')); assert.equal(m.customProgramCacheKey(), folkMaterial({ value: 0 }, [[1, 1], [2, 2]]).customProgramCacheKey(), 'one program for all of them'); assert.deepEqual(Object.keys(PER), ['at', 'pose', 'lie', 'kitA', 'kitB', 'kitC']);
  const scene = { add() {}, remove() {} }, c = new Crowd(scene, { value: null }); c.setQuality('low'); c.meet([]); c.update(0.016, null, { x: 0, z: 0 }, []); c.reset(); assert.equal(c.runs, null); assert.equal(c.count, 0);
  assert.ok(CROWD.low.R < CROWD.medium.R && CROWD.medium.R < CROWD.high.R && CROWD.low.MAX < CROWD.high.MAX);
  assert.ok(callGain('cheer', 10) === CALL.cheer.vol && callGain('cheer', 100) < CALL.cheer.vol / 3);
});
