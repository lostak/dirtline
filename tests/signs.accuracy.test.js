// Boards and gates along the trails (src/signs.js): where they stand, that a name is never cut, that the gates are on the
// clock's own lines; and the loose ends of trails (src/world.js looseEnd).
import test from 'node:test';
import assert from 'node:assert/strict';
import { SIGN, ARCH, Signs, signSpot, runLines, fitName, archHalf, boardShape } from '../src/signs.js';
import { gateShape, GATE } from '../src/gate.js';
import { Run } from '../src/runs.js';
import { polyLen, TrailIndex } from '../src/trails.js';
import { World } from '../src/world.js';

const ctx = () => new Proxy({ getImageData: (x, y, width, height) => ({ width, height }), measureText: (t) => ({ width: t.length * 20 }), createLinearGradient: () => ({ addColorStop() {} }) }, { get: (o, k) => o[k] ?? (() => {}), set: (o, k, v) => { o[k] = v; return true; } });
globalThis.document ||= {}; globalThis.document.createElement = () => ({ getContext: ctx });
const route = (pts, o = {}) => ({ name: 'Crank It Up', kind: 'mtb', diff: 1, width: 1.4, pts, len: polyLen(pts), ...o });
const line = (dx, dz, n = 40, step = 10) => Array.from({ length: n }, (_, i) => ({ x: dx * i * step, z: dz * i * step }));

test('a board stands beside its trail, off the dirt, on the right, its face to the rider rolling in', () => {
  for (const [dx, dz] of [[0, -1], [1, 0], [0, 1], [0.6, 0.8]]) {
    const r = route(line(dx, dz)), s = signSpot(r, () => true), across = (x, z) => x * -dz + z * dx, along = s.x * dx + s.z * dz;
    assert.equal(s.side, 1); assert.ok(along > 5 && along < 17); const ends = [-1, 1].map((k) => across(s.x + Math.cos(s.yaw) * k * SIGN.W / 2, s.z - Math.sin(s.yaw) * k * SIGN.W / 2)); assert.ok(Math.min(...ends) > r.width / 2 + 0.25, `clear of the tread: ${ends}`);
    const face = [Math.sin(s.yaw), Math.cos(s.yaw)]; assert.ok(face[0] * -dx + face[1] * -dz > 0.9, 'towards the start'); assert.ok(across(face[0], face[1]) < 0, 'and a little in to the trail');
    // seen from 4 m behind the line no post of the start gate stands before it
    const eye = 4, post = archHalf(r) / (2.5 + eye), T = [-1, 1].map((k) => { const x = s.x + Math.cos(s.yaw) * k * SIGN.W / 2, z = s.z - Math.sin(s.yaw) * k * SIGN.W / 2; return across(x, z) / (x * dx + z * dz + eye); }); assert.ok(post < Math.min(...T) || post > Math.max(...T), `${post} ${T}`);
  }
});

test('a board gives way: another trail on the right sends it left, a jump further in; no room, no board', () => {
  const r = route(line(0, -1));
  assert.equal(signSpot(r, (x) => x < 0.7).side, -1); assert.ok(signSpot(r, (x, z) => z < -10).s > 10); assert.equal(signSpot(r, () => false), null);
  assert.equal(signSpot(route(line(0, -1, 2, 7)), () => true), null, 'a trail too short to need one');
});

test('a name is never cut off: smaller, then on two lines', () => {
  const m = (t, px) => t.length * px * 0.42, W = 334;
  for (const n of ['A-Line', 'Crank It Up', 'Upper Freight Train', 'Lower Whistler Downhill Extension', 'Hangman’s Hollow and the Very Long Way Round to the Village', 'Donaudampfschifffahrtsweg']) {
    const f = fitName(n, W, m); assert.equal(f.lines.join(' '), n); assert.ok(f.lines.every((l) => m(l, f.px) <= W), `${n}: ${f.px}`); assert.ok(f.lines.length <= 2 && f.px >= 12);
  }
  assert.ok(fitName('A-Line', W, m).px === 74 && fitName('Lower Whistler Downhill Extension', W, m).lines.length === 2);
});

test('the gates stand on the lines the clock goes by: you are timed out within a metre of the finish arch', () => {
  for (const pts of [line(0, -1), line(0.6, 0.8, 90, 8), Array.from({ length: 200 }, (_, i) => ({ x: Math.sin(i / 9) * 30, z: -i * 4 }))]) {
    const r = route(pts), L = runLines(r), run = new Run(r); run.start(); let at = null;
    for (let d = 0; d < r.len && !at; d += 0.25) { let k = 0, acc = 0; while (k < pts.length - 2) { const l = Math.hypot(pts[k + 1].x - pts[k].x, pts[k + 1].z - pts[k].z); if (acc + l > d) break; acc += l; k++; } const l = Math.hypot(pts[k + 1].x - pts[k].x, pts[k + 1].z - pts[k].z), t = (d - acc) / l, p = { x: pts[k].x + (pts[k + 1].x - pts[k].x) * t, y: 0, z: pts[k].z + (pts[k + 1].z - pts[k].z) * t }; if (run.tick(1 / 60, { p, yaw: 0 }) === 'finished') at = p; }
    assert.ok(at && Math.hypot(at.x - L.finish.x, at.z - L.finish.z) < 1, JSON.stringify([at, L.finish])); assert.ok(Math.hypot(pts[0].x - L.start.x, pts[0].z - L.start.z) <= 2.51);
  }
});

test('room to ride through: nothing of an arch within the trail, the banner well overhead, posts in the ground on a slope', () => {
  for (const w of [1.2, 2.4, 5]) { const half = archHalf({ width: w }), g = gateShape(half, [-0.8, 0]), low = [Infinity, Infinity]; let over = Infinity;
    for (let i = 0; i < g.p.length; i += 3) { const [x, y] = [g.p[i], g.p[i + 1]]; if (Math.abs(x) < w / 2 + 0.3) over = Math.min(over, y); low[x < 0 ? 0 : 1] = Math.min(low[x < 0 ? 0 : 1], y); }
    assert.ok(over >= ARCH.HIGH - GATE.SAG, `${w}: ${over}`); assert.ok(low[0] < -1.1 && low[1] < -0.3); }
  // every triangle faces out: along its own normals (so nothing is seen through)
  for (const s of [boardShape(), gateShape(1.6, [-0.2, 0.1], [[[-1.4, 0, -2.2], [-1.5, 0.1, -4.4]], [[1.4, 0, -2.2]]])]) for (let i = 0; i < s.i.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => s.p.slice(s.i[i + k] * 3, s.i[i + k] * 3 + 3)), u = b.map((v, k) => v - a[k]), v = c.map((q, k) => q - a[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], m = s.n.slice(s.i[i] * 3, s.i[i] * 3 + 3); assert.ok(n[0] * m[0] + n[1] * m[1] + n[2] * m[2] > -1e-9, `triangle ${i / 3}`); }
});

test('boards come and go with you, one painted at a time, and nothing is left behind', () => {
  const root = { kids: new Set(), add(m) { this.kids.add(m); }, remove(m) { this.kids.delete(m); } }, S = new Signs(root, { ground: () => 5, has: () => true, trail: () => 5, clear: () => true });
  const R = [0, 100, 200, 1000].map((x) => route(line(0, -1).map((p) => ({ x: p.x + x, z: p.z })), { name: `T${x}` })); S.set([...R, route(line(1, 0), { kind: 'path' })], () => '1 mi'); assert.equal(S.list.length, 4);
  S.update(0, 0); assert.equal(root.kids.size, 1); assert.equal([...root.kids][0].position.x < 10, true, 'the nearest first'); S.update(0, 0); S.update(0, 0); S.update(0, 0); assert.equal(root.kids.size, 3);
  S.update(1000, 0); assert.equal(root.kids.size, 1); assert.ok([...root.kids][0].position.x > 900);
  S.run(R[3]); assert.equal(root.kids.size, 2, 'the start first, the finish next time round'); S.update(1000, 0); assert.deepEqual([...root.kids].map((m) => m.name).sort(), ['gate', 'gate', 'sign']); S.run(null); assert.equal(root.kids.size, 1);
  S.refresh([R[3]]); assert.equal(root.kids.size, 0); S.update(1000, 0); assert.equal(root.kids.size, 1); S.dispose(); assert.equal(root.kids.size, 0);
});

test('a trail fades in where it starts on open ground or out of a trail running through, not where two halves meet', () => {
  const T = (...p) => ({ kind: 'mtb', width: 1.2, pts: p.map(([x, z]) => ({ x, z })) }), a = T([0, 0], [0, 50]), b = T([0, 50], [0, 100]), c = T([-50, 100], [50, 100]), d = T([200, 0], [240, 0], [240, 40], [200, 0]);
  const w = Object.create(World.prototype); w.index = new TrailIndex([a, b, c, d]);
  assert.deepEqual([a, b, c, d].map((t) => [w.looseEnd(t, 0), w.looseEnd(t, 1)]), [[true, false], [false, true], [true, true], [false, false]]);
});

test('two trails that meet round a corner, or not quite, are rounded off there; one that runs straight on is not', () => {
  const T = (...p) => { const pts = p.map(([x, z]) => ({ x, z })); return { kind: 'mtb', width: 1.2, pts, samples: pts.map((q, i) => ({ ...q, s: i * 10 })) }; }, a = T([0, 0], [0, 10]), b = T([0, 10], [0, 20]), c = T([0, 20], [10, 20]), d = T([10.6, 20], [20, 20]);
  const w = Object.create(World.prototype); w.index = new TrailIndex([a, b, c, d]); w.terrain = { built: () => 0 }; w.trailY = () => 3;
  assert.deepEqual([a, b, c, d].map((t) => [w.roundEnd(t, 0), w.roundEnd(t, 1)]), [[false, false], [false, true], [true, true], [true, false]]);
  // straight on: each reaches over the joint, also when the map leaves a gap of some centimetres
  const g = T([0, 0], [0, 10]), h = T([0.02, 10.12], [0.8, 20]); w.index = new TrailIndex([g, h]); assert.equal(w.roundEnd(g, 1), false); const reach = [[g, 1], [h, 0]].map(([t, end]) => { const pos = []; w.ribbon(t.samples, t, pos, [], [], [], { r: 1, g: 1, b: 1 }); const z = pos.filter((_, i) => i % 3 === 2); return end ? Math.min(...z.slice(-5)) : Math.max(...z.slice(-5)); }); assert.ok(reach[0] > 10.6 && reach[1] < 9.6, reach.join()); w.index = new TrailIndex([a, b, c, d]);
  for (const far of [false, true]) for (const [t, end] of [[b, 1], [c, 0], [c, 1]]) {
    const n = far ? 3 : 5, pos = [], col = [], idx = [], trl = []; w.ribbon(t.samples, t, pos, col, idx, trl, { r: 1, g: 1, b: 1 }, far); const e = t.pts[end ? 1 : 0], o = t.pts[end ? 0 : 1], L = Math.hypot(e.x - o.x, e.z - o.z), dx = (e.x - o.x) / L, dz = (e.z - o.z) / L; let past = 0;
    assert.equal(pos.length / 3 % n, 0, 'whole rows'); assert.equal(trl.length, pos.length); assert.equal(col.length / 4, pos.length / 3); assert.ok(Math.max(...idx) < pos.length / 3);
    for (let i = 0; i < pos.length / 3; i++) { const x = pos[i * 3] - e.x, z = pos[i * 3 + 2] - e.z, f = x * dx + z * dz; if (f > 1e-6) { past = Math.max(past, f); assert.ok(Math.abs(Math.hypot(x, z) - Math.abs(trl[i * 3])) < 1e-6, 'as far from the end as the shader is told: a true half circle'); assert.ok(col[i * 4 + 3] > 0.9); } }
    assert.ok(Math.abs(past - Math.max(...trl.filter((_, i) => i % 3 === 0))) < 1e-6);
    for (let i = 0; i < idx.length; i += 3) { const [A, B, C] = [0, 1, 2].map((k) => idx[i + k] * 3), up = (pos[B + 2] - pos[A + 2]) * (pos[C] - pos[A]) - (pos[B] - pos[A]) * (pos[C + 2] - pos[A + 2]); assert.ok(up > -1e-9, 'faces the sky'); }
  }
});
