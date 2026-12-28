// People on foot (src/walkers.js, src/walkbody.js): where they may walk, the same for all friends, never jumping; feet that do not slide;
// they look, step aside, wave, their dogs bark; and the shader bends the joints the way the sums here do.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { WALK, walksOf, groupsOn, strollAt, onWalk, heed, barks, roundThem, sitter, Walkers } from '../src/walkers.js';
import { personShape, dogShape, walkMaterial, sitting, swing, bent, evenly, GAIT, DOG, TINT, WEARS, LEAD } from '../src/walkbody.js';
import { Shape } from '../src/lifts.js';
import { seatsOf, buildThing } from '../src/outside.js';
import { baseShape } from '../src/base.js';
import { draw as drawThing } from '../src/wayside.js';

const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`);
const road = (o = {}) => ({ id: 7, cls: 'minor', w: 5, paved: true, pts: [[0, 0], [60, 0], [120, 30]], s0: 0, ...o }), at = (o = {}) => ({ town: () => 1, yard: () => 1, free: () => true, ...o });
const toRoad = (r, x, z) => { let d = Infinity; for (let i = 1; i < r.pts.length; i++) { const [ax, az] = r.pts[i - 1], dx = r.pts[i][0] - ax, dz = r.pts[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return d; };

test('they walk beside the road, on both sides, where there is room and houses are near', () => {
  const r = road(), W = walksOf(r, at()); assert.equal(W.length, 2); assert.deepEqual(W.map((w) => w.side), [1, -1]); assert.notEqual(W[0].seed, W[1].seed);
  for (const w of W) { near(w.len, 127, 6); for (let i = 0; i < w.x.length; i++) { const d = toRoad(r, w.x[i], w.z[i]); assert.ok(d > r.w / 2 + 0.3 && d < r.w / 2 + 1.5, `${d} m from the middle`); } }
  assert.deepEqual(walksOf(r, at()), W, 'the same every time');
  for (const o of [{ cls: 'trunk' }, { paved: false }, { bridge: 1 }, { lot: true }, { yard: true }]) assert.equal(walksOf(road(o), at()).length, 0); assert.equal(walksOf(r, at({ yard: () => 0 })).length, 0, 'nobody out in the wild');
  // something in the way: further out, and round it not at all if there is no room: two walks, one each side of it
  for (const w of walksOf(road({ pts: [[0, 0], [120, 0]] }), at({ free: (x, z) => Math.abs(z) > 2.5 + 0.8 }))) for (const z of w.z) near(Math.abs(z), 2.5 + WALK.OFF[1], 0.01);
  const cut = walksOf(r, at({ free: (x, z, q, s) => s < 50 || s > 70 })); assert.equal(cut.length, 4); for (const w of cut) for (const x of w.x) assert.ok(x < 51 || x > 67); assert.equal(walksOf(road({ pts: [[0, 0], [20, 0]] }), at()).length, 0, 'too short a stretch');
});

test('more people the more of a town it is, of every kind, and the same ones for everybody', () => {
  const N = [0, 1, 2].map((town) => { let n = 0; for (let i = 0; i < 400; i++) n += groupsOn({ seed: i * 7919, town, len: 100 }).length; return n / 400; }); N.forEach((n, i) => near(n, WALK.MANY[i], 0.1));
  const G = []; for (let i = 0; i < 900; i++) G.push(...groupsOn({ seed: i * 104729, town: 2, len: 100 })); const share = (f) => G.filter(f).length / G.length; near(share((g) => g.one.length === 1), WALK.GROUP[0], 0.05); near(share((g) => g.one.length === 3), 1 - WALK.GROUP[1], 0.04); near(share((g) => g.one[0].dog), WALK.DOG, 0.04);
  for (const g of G) { assert.ok(g.v <= WALK.GO[1] && g.v >= WALK.GO[0] * 0.85); g.one.forEach((p, i) => { assert.ok(i === 2 ? p.size === WALK.CHILD : p.size > 0.9 && p.size < 1.06); for (const q of g.one) if (q !== p) assert.ok(Math.hypot(q.a - p.a, q.b - p.b) > 0.4, 'not in each other'); }); }
  assert.ok(new Set(G.map((g) => `${g.one[0].coat}/${g.one[0].legs}/${g.one[0].hair}`)).size > 200); assert.deepEqual(groupsOn({ seed: 5, town: 2, len: 200 }), groupsOn({ seed: 5, town: 2, len: 200 }));
});

test('there and back again with a stop at either end, no jumps, at their own pace', () => {
  const w = walksOf(road(), at())[0], g = { v: 1.3, stand: [20, 35], off: 0.37 }, all = 2 * w.len / g.v + 55; let was = null, stood = 0, far = 0;
  for (let t = 5e8; t < 5e8 + all; t += 0.1) { const a = strollAt(w, g, t, {}), p = onWalk(w, a.s, {}); assert.ok(a.s >= 0 && a.s <= w.len + 1e-9 && a.go >= 0 && a.go <= 1); if (!a.go) stood += 0.1; if (was) { const d = Math.hypot(p.x - was.x, p.z - was.z); assert.ok(d < g.v * 0.1 + 0.01, `${d}`); far += d; } was = p; }
  near(stood, 55, 0.5); near(far, 2 * w.len, 1); assert.deepEqual(strollAt(w, g, 1234.5, {}), strollAt(w, g, 1234.5, {})); near(strollAt(w, g, 1000, {}).s, strollAt(w, g, 1000 + all, {}).s, 1e-6);
});

test('a foot on the ground stays where it is, near enough', () => {
  // the sole under the ankle, from the joints' own sums: while it is the lower foot it goes back as fast as the body goes on
  const shape = personShape(), J = shape.attributes.hip, K = shape.attributes.knee, P = shape.attributes.position, tint = shape.attributes.part; const sole = [1, -1].map((s) => { for (let i = 0; i < P.count; i++) if (tint.getX(i) === TINT.SHOE && P.getY(i) === 0 && Math.sign(P.getX(i)) === s) return i; });
  const foot = (i, ph) => { const v = (A, i) => [A.getX(i), A.getY(i), A.getZ(i), A.getW(i)]; let q = [P.getX(i), 0, 0.01]; q = swing(q, v(K, i), bent(v(K, i), ph, 1, true)); q = swing(q, v(J, i), bent(v(J, i), ph, 1, false)); q[1] -= GAIT.SINK * evenly(ph) ** 2; return q; };
  let slide = 0, n = 0, low = 1, high = -1; const step = 0.05; for (let ph = 0; ph < 6.28; ph += step) { const a = sole.map((i) => foot(i, ph)), b = sole.map((i) => foot(i, ph + step)), k = Math.cos(ph) < 0 ? 0 : 1; if (Math.cos(ph) * Math.cos(ph + step) <= 0) continue; const back = (b[k][2] - a[k][2]) / (GAIT.STRIDE * step / 6.2832); slide += Math.abs(back - 1); n++; low = Math.min(low, a[k][1]); high = Math.max(high, a[k][1]); }
  assert.ok(slide / n < 0.2, `slides ${slide / n} of its way`); assert.ok(low > -0.01 && high < 0.03, `sole ${low} .. ${high}`);
});

test('they look at who comes, step aside for a wheel and back, wave now and then; the dog barks once', () => {
  const one = (o = {}) => ({ x: 0, z: 0, yaw: 0, px: 0, pz: 0, look: 0, waving: 0, seen: false, wave: true, u: 0.5, ...o });
  let p = one(); for (let i = 0; i < 60; i++) heed(p, [{ x: 5, z: -5, speed: 3 }], 1 / 60); near(p.look, -Math.PI / 4, 0.02, 'towards them'); for (let i = 0; i < 90; i++) heed(p, [{ x: 60, z: 0, speed: 3 }], 1 / 60); near(p.look, 0, 0.01);
  p = one(); let least = 9; for (let t = 0; t < 3; t += 1 / 60) { const r = { x: 0.3, z: -8 + t * 6, speed: 6 }; heed(p, [r], 1 / 60); least = Math.min(least, Math.hypot(p.px - r.x, p.pz - r.z)); } assert.ok(least > 0.75, `${least} m from the wheel`); for (let i = 0; i < 400; i++) heed(p, [{ x: 40, z: 0, speed: 6 }], 1 / 60); assert.ok(p.px === 0 && p.pz === 0);
  p = one(); let waved = 0; for (let t = 0; t < 12; t += 0.05) { heed(p, [{ x: 6, z: 0, speed: 2 }], 0.05); if (p.waving > 0) waved += 0.05; } near(waved, WALK.WAVES, 0.1, 'once'); p = one({ wave: false }); heed(p, [{ x: 6, z: 0, speed: 2 }], 0.05); assert.equal(p.waving, 0);
  p = one({ dog: { size: 1 } }); let n = 0; for (let t = 0; t < 15; t += 0.05) if (barks(p, [{ x: 4, z: 0, speed: 8 }], 0.05)) n++; assert.equal(n, 1); assert.ok(!barks(one({ dog: { size: 1 } }), [{ x: 4, z: 0, speed: 1 }], 0.05) && !barks(one(), [{ x: 4, z: 0, speed: 9 }], 0.05));
});

test('round a tree or a post, not through it', () => {
  const w = walksOf(road(), at())[0], T = [w.x[14] + 0.1, w.z[14]], shut = (x, z) => Math.hypot(x - T[0], z - T[1]) < WALK.CLEAR, o = roundThem(w, shut), q = {}; assert.ok(o.some((v) => v)); assert.equal(o[0], 0);
  for (let i = 0; i < o.length; i++) { onWalk(w, w.S[i], q); assert.ok(!shut(w.x[i] - q.dz * o[i], w.z[i] + q.dx * o[i])); }
});

test('the shapes: a person of ordinary size, a dog; every part has its joint, light enough for a phone', () => {
  for (const [g, tall, most] of [[personShape(), [1.7, 1.82], 1500], [personShape(true), [1.7, 1.82], 760], [dogShape(), [0.8, 0.9], 900]]) {
    g.computeBoundingBox(); assert.ok(g.boundingBox.max.y > tall[0] && g.boundingBox.max.y < tall[1] && g.boundingBox.min.y >= -1e-6); assert.ok(g.index.count / 3 < most, `${g.index.count / 3} triangles`);
    const P = g.attributes.position, N = g.attributes.normal, I = g.index.array; let bad = 0; for (let i = 0; i < I.length; i += 3) { const v = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(P, I[i + k])), f = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])), m = new THREE.Vector3(); for (let k = 0; k < 3; k++) m.add(new THREE.Vector3().fromBufferAttribute(N, I[i + k])); if (f.dot(m) < 0) bad++; } assert.equal(bad, 0, 'all faces look outward');
  }
  // the lead reaches the hand
  const d = dogShape(), P = d.attributes.position, W = d.attributes.part; let best = 9; for (let i = 0; i < P.count; i++) if (W.getY(i) === LEAD) best = Math.min(best, Math.hypot(P.getX(i) + DOG.AT[0] - DOG.HAND[0], P.getY(i) - DOG.HAND[1], P.getZ(i) - DOG.AT[1] - DOG.HAND[2])); assert.ok(best < 0.02);
});

test('the shader walks them by the same sums, and what somebody does not wear is not there', () => {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; walkMaterial(GAIT.SINK).onBeforeCompile(sh); const V = sh.vertexShader.replace(/\s+/g, ' ');
  for (const s of ['mat2 r = mat2(c, s, -s, c); q.yz = p + r * (q.yz - p)', 'knee.z * go * max(0.0, sin(ph + knee.w))', 'hip.z * go * evenly(ph + hip.w)', `q.y -= ${GAIT.SINK.toFixed(3)} * go * evenly(ph) * evenly(ph)`, 'mod(floor(more.z / part.y + 0.01), 2.0)']) assert.ok(V.includes(s), s); assert.ok(V.indexOf('turnX(q, n, knee.xy') < V.indexOf('turnX(q, n, hip.xy'), 'the knee first, then the hip it hangs from');
  // mat2(c, s, -s, c) times (y, z), written out, is swing()
  const a = 0.7, [y, z] = [0.3, -0.4], q = swing([0, 1 + y, z], [1, 0], a); near(q[1] - 1, Math.cos(a) * y - Math.sin(a) * z, 1e-12); near(q[2], Math.sin(a) * y + Math.cos(a) * z, 1e-12); assert.ok(swing([0, 0, 0], [0.9, 0], 0.4)[2] < 0, 'a leg swings ahead, to -z');
  for (const b of Object.values(WEARS)) assert.equal(Math.log2(b) % 1, 0);
});

test('in a village: drawn near you and nowhere else, fewer after dark on every phone alike, gone with the place', () => {
  const r = road({ pts: [[-200, 0], [200, 0]] }), list = [r], world = { roads: { list, index: {} }, buildings: { yards: {} }, pave: { town: () => 2, at: () => 0.11, o: { yard: () => 1, free: () => true } }, terrain: { has: () => true }, ground: () => 50, drawnGround: () => 50, trunkNear: () => false }, S = new THREE.Scene(), W = new Walkers(S, { value: new THREE.Vector3(0, 1, 0) });
  W.setQuality('high'); for (let i = 0; i < 5; i++) W.update(0.016, 1e9 + i * 0.016, world, { x: 0, z: 0 }, [{ x: 0, z: 0, speed: 0 }]); assert.ok(W.count > 3 && W.count <= WALK.high.MAX, `${W.count}`); assert.equal(S.children.length, 4, 'four draw calls'); assert.equal(W.people.geometry.instanceCount + W.far.geometry.instanceCount, W.count); const A = W.far.geometry.attributes.at; for (let i = 0; i < W.far.geometry.instanceCount; i++) { assert.ok(Math.hypot(A.getX(i), A.getZ(i)) >= WALK.high.NEAR - 0.01); near(A.getY(i), 50.11, 1e-3, 'on the pavement'); assert.ok(Math.abs(A.getX(i)) < WALK.high.R + 2); }
  const V = new Walkers(new THREE.Scene(), { value: new THREE.Vector3(0, 1, 0) }); V.setQuality('high'); for (let i = 0; i < 5; i++) V.update(0.016, 1e9 + i * 0.016, world, { x: 0, z: 0 }, [{ x: 500, z: 0, speed: 0 }]); assert.deepEqual([...V.far.geometry.attributes.at.array.slice(0, 12)], [...A.array.slice(0, 12)], 'a friend sees them in the same places');
  W.update(0.016, 1e9 + 1, world, { x: 3000, z: 0 }, []); assert.equal(W.count, 0); assert.ok(!W.people.visible); W.reset(); W.setQuality('nothing'); assert.equal(S.children.length, 0);
});

test('who sits: on the seat, soles on the ground, whatever its height and theirs, and the shader does the same turns', () => {
  const shape = personShape(), A = shape.attributes, V = (a, i) => [a.getX(i), a.getY(i), a.getZ(i), a.itemSize > 3 ? a.getW(i) : 0];
  for (const size of [0.93, 1, 1.05]) for (const h of [0.36, 0.41, 0.47, 0.49]) {
    const [up, a, b] = sitting(h, size); let low = 9, seat = 9, knee = 0, top = 0; assert.ok(b < 0, 'told from one who walks');
    for (let i = 0; i < A.position.count; i++) { if (A.part.getY(i)) continue; let q = V(A.position, i).slice(0, 3); const j = V(A.hip, i), k = V(A.knee, i); if (j[0] < 1) { if (k[2]) q = swing(q, k, b); if (j[2]) q = swing(q, j, a); }
      const y = h + up + q[1] * size; if (A.part.getX(i) === TINT.SHOE) low = Math.min(low, y); else if (!j[2] && A.part.getX(i) === TINT.LEGS) seat = Math.min(seat, y); if (k[2] < 0) knee = Math.max(knee, -q[2]); top = Math.max(top, y); }
    assert.ok(low > -0.12 && low < 0.06, `soles at ${low} (seat ${h}, size ${size})`); near(seat, h, 0.035, 'on the seat'); assert.ok(knee > 0.3); near(top, h + 0.94 * size, 0.06);
  }
  const m = walkMaterial(GAIT.SINK), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; m.onBeforeCompile(sh); for (const s of ['turnX(q, n, knee.xy, pose.w)', 'turnX(q, n, hip.xy, ph)', 'go = max(0.0, pose.w)']) assert.ok(sh.vertexShader.includes(s), s);
});

test('the same people sit there for everybody, others an hour later, more round a fire after dark, and a table is taken or free', () => {
  const seats = (kind, n, per) => Array.from({ length: n * per }, (_, i) => ({ kind, id: Math.floor(i / per) * 7919 + 3, k: i % per, x: i, z: 0, fx: 0.6, fz: 0.8, y: 5 })), share = (kind, per, dark) => { const S = seats(kind, 700, per); return S.filter((s) => sitter(s, 5e8, dark)).length / S.length; };
  for (const [k, per] of [['fire', 6], ['chair', 2], ['bench', 2]]) for (const d of [0, 1]) near(share(k, per, !!d), WALK.SIT[k][d], 0.05, k); assert.ok(share('fire', 6, true) > 2 * share('fire', 6, false)); near(share('picnic', 4, false), WALK.SIT.picnic[0] * 0.7, 0.05);
  const S = seats('fire', 200, 6), at = (t) => S.map((s) => { const p = sitter(s, t, true); return p ? `${p.coat}/${p.hair}/${p.size.toFixed(3)}` : '-'; }); assert.deepEqual(at(7e8), at(7e8)); assert.notDeepEqual(at(7e8), at(7e8 + 2 * WALK.HOUR));
  const T = seats('picnic', 300, 4), tables = Array.from({ length: 300 }, (_, i) => T.slice(i * 4, i * 4 + 4).filter((s) => sitter(s, 6e8, false)).length); assert.ok(tables.filter((n) => !n).length > 150 && tables.filter((n) => n > 1).length > 60);
  const p = S.map((s) => sitter(s, 7e8, true)).find(Boolean); near(-Math.sin(p.yaw), 0.6, 1e-9); near(-Math.cos(p.yaw), 0.8, 1e-9, 'looks where the seat does'); assert.equal(sitter({ ...S[0], kind: 'rock' }, 0, true), null);
});

test('seats are where they are drawn: turned and lying as the thing they belong to, looking to the fire and over the table', () => {
  for (const [kind, want] of [['fire', 6], ['picnic', 4], ['view', 2]]) for (const lie of [null, [0.1, -0.06]]) {
    const o = { kind, id: 11, x: 40, y: 7, z: -20, dx: 0.6, dz: 0.8, lie, seen: [], plates: [] }, S = drawThing(new Shape(true), o, {}); assert.equal(S.seats.length, want, kind);
    for (const s of S.seats) {
      assert.equal(s.id, 11); near(Math.hypot(s.fx, s.fz), 1, 1e-9); const lay = lie ? (s.x - 40) * lie[0] + (s.z + 20) * lie[1] : 0; assert.ok(s.y - 7 - lay > 0.3 && s.y - 7 - lay < 0.5); if (kind !== 'view') assert.ok((40 - s.x) * s.fx + (-20 - s.z) * s.fz > 0.5, 'looks to its middle');
      // the highest of what is built within a hand of it is the seat's own top (log, plank)
      let top = -9; for (let i = 0; i < S.pos.length; i += 9) { const P = [0, 3, 6].map((k) => S.pos.slice(i + k, i + k + 3)), d = (a, b) => (b[0] - a[0]) * (s.z - a[2]) - (b[2] - a[2]) * (s.x - a[0]), q = [d(P[0], P[1]), d(P[1], P[2]), d(P[2], P[0])]; if (q.every((v) => v >= -1e-9) || q.every((v) => v <= 1e-9)) { const D = (P[1][2] - P[2][2]) * (P[0][0] - P[2][0]) + (P[2][0] - P[1][0]) * (P[0][2] - P[2][2]); if (Math.abs(D) < 1e-9) continue; const u = ((P[1][2] - P[2][2]) * (s.x - P[2][0]) + (P[2][0] - P[1][0]) * (s.z - P[2][2])) / D, v = ((P[2][2] - P[0][2]) * (s.x - P[2][0]) + (P[0][0] - P[2][0]) * (s.z - P[2][2])) / D; top = Math.max(top, u * P[0][1] + v * P[1][1] + (1 - u - v) * P[2][1]); } }
      near(top, s.y, 0.04, `${kind}: its top`);
    }
  }
});

test('garden tables, benches by the door and café tables: seats on both sides looking over the table, away from the wall; every table has guests of its own', () => {
  const u = [0.8, 0.6], T = seatsOf({ kind: 'table', x: 10, z: 20, u, id: 9 }, 3), B = seatsOf({ kind: 'bench', x: 10, z: 20, u, id: 9 }, 3); assert.equal(T.length, 4); assert.equal(B.length, 2); assert.equal(seatsOf({ kind: 'shed', x: 0, z: 0, u, id: 1 }, 0).length, 0);
  for (const s of [...T, ...B]) { near(Math.hypot(s.fx, s.fz), 1, 1e-9); near(s.y, 3.46, 1e-9); } for (const s of T) assert.ok((10 - s.x) * s.fx + (20 - s.z) * s.fz > 0.6); for (const s of B) { near(s.fx, -0.6, 1e-9); near(s.fz, 0.8, 1e-9); near((s.x - 10) * s.fx + (s.z - 20) * s.fz, 0.27, 1e-9, 'in front of its back'); }
  // built by the same hands: a seat's top is where the bench is
  const M = [], put = (m, S, pts) => m.push(...pts); for (const [kind, S] of [['table', T], ['bench', B]]) { M.length = 0; buildThing({ kind, x: 10, z: 20, u, id: 9 }, 3, {}, M, put); for (const s of S) { let d = 9; for (let i = 0; i < M.length; i += 3) { const P = M.slice(i, i + 3); if (P.every((p) => Math.abs(p[1] - s.y) < 0.02)) { const o = (a, b) => (b[0] - a[0]) * (s.z - a[2]) - (b[2] - a[2]) * (s.x - a[0]), q = [o(P[0], P[1]), o(P[1], P[2]), o(P[2], P[0])]; if (q.every((v) => v >= -1e-9) || q.every((v) => v <= 1e-9)) d = 0; } } assert.equal(d, 0, kind); } }
  const table = (x) => ({ kind: 'table', what: 'a café table', x, y: 5, z: 2, yaw: 0.4, seed: 77 }), C = baseShape({ x: 0, y: 4, z: 0, things: [table(0), table(3.5), { ...table(9), what: 'a picnic table' }] }).seats; assert.equal(C.length, 12); assert.equal(new Set(C.map((s) => s.id)).size, 3); assert.deepEqual(C.map((s) => s.kind), [...Array(8).fill('cafe'), ...Array(4).fill('picnic')]); for (const s of C) near(s.y, 1.47, 1e-9);
});
