// A trail of your own, piece by piece: what you put there is what is built, where you put it, and a link brings every piece of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PIECES, KIND, BUILT, WHY, halfOf, fits, place, refit, filled, ownDecks, ownFeatures, piecesText, piecesFrom, bendAt } from '../src/pieces.js';
import { codeOf, decodeTrail, encodeTrail, wayOf, STYLES, DRAWN } from '../src/drawn.js';
import { parseArea, planFeatures, FeatureIndex, TrailIndex, TreadIndex, blocking, pointAt, apexes, featureHeight } from '../src/trails.js';
import { laddersOf } from '../src/area.js';
import { resolveSaw } from '../src/seesaw.js';
import { resolveLog } from '../src/logs.js';
import { resolveDeck } from '../src/ladders.js';
import { dropProfile } from '../src/drops.js';
import { makeFrame, rng } from '../src/geo.js';
import { TestTerrain } from '../src/terrain.js';
import { newBike, placeBike, step } from '../src/bike.js';

const FR = makeFrame(50.1, -122.95), OWN = STYLES.findIndex((s) => s.id === 'own'), near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''}: ${a} vs ${b}`);
// down a hill of 15 in 100 towards -z: bends of some 10 m round, with straights between them
const line = (n = 7, straight = 74, R = 11, turn = 0.85) => {
  const P = [{ x: 0, z: 0 }]; let a = -Math.PI / 2 - turn / 2, x = 0, z = 0, side = 1; const go = (L, k) => { for (let s = 0; s < L; s += 1) { a += k; x += Math.cos(a); z += Math.sin(a); P.push({ x, z }); } };
  for (let i = 0; i < n; i++) { go(straight, 0); go(R * turn, side / R); side = -side; } go(straight, 0); return P;
};
const hill = (x, z) => 900 + z * 0.15 + 0.12 * Math.sin(x / 7) * Math.sin(z / 9), LAND = { ground: hill, other: () => false };
const make = (pieces, P = line(), o = {}) => { const t = decodeTrail(codeOf(P, { name: 'Mine', style: OWN, grade: 2, down: true, pieces, ...o }, FR)), area = parseArea([wayOf(t)], FR); return { t, area, trail: area.trails[0] }; };
const T = make([]).trail, p = (id, s, size = 1) => ({ k: KIND[id], size: PIECES[KIND[id]].sizes.length > 1 ? size : 0, s });

test('the code tells of every piece, and only of what there is', () => {
  const r = rng(5), P = filled(T, 2, r, LAND); assert.ok(P.length >= 8, `${P.length} pieces on ${T.len.toFixed(0)} m`); const a = make(P); assert.deepEqual(a.t.pieces, P); assert.deepEqual(a.trail.own, P); assert.deepEqual(piecesFrom(piecesText(P)), P);
  assert.notEqual(make(P.slice(1)).t.id, a.t.id, 'another trail with another piece'); assert.equal(make(P, line(), { name: 'Else' }).t.id, a.t.id); assert.ok(a.t.code.length < 500, `${a.t.code.length} letters`);
  // opened again and built as it is, it is the same trail to the last letter, however its line runs
  for (let i = 0; i < 25; i++) { const { t } = make([], line(3 + i % 5, 40 + 7 * (i % 9), 8 + i % 7, 0.5 + 0.05 * i)), Q = t.pts.map((g) => FR.toLocal(g.lat, g.lon)); assert.equal(codeOf(Q, { name: t.name, style: t.style, grade: t.grade, down: true, pieces: [], same: true }, FR), t.code); }
  const big = Array.from({ length: BUILT.MOST + 1 }, (_, i) => p('saw', 20 + i * 9)); assert.equal(make(big.slice(1)).t.pieces.length, BUILT.MOST); assert.equal(decodeTrail(codeOf(line(), { name: 'x', style: OWN, grade: 0, pieces: big }, FR)), null);
  for (const bad of [{ k: 9, size: 0, s: 50 }, { k: 0, size: 0, s: -20 }, { k: 0, size: 0, s: DRAWN.MAX * 2 }]) assert.equal(decodeTrail(encodeTrail({ name: 'x', style: OWN, grade: 0, pts: a.t.pts, pieces: [bad] })), null, JSON.stringify(bad));
  assert.equal(decodeTrail(codeOf(line(), { name: 'x', style: 0, grade: 0, pieces: P }, FR)).pieces, undefined, 'the other styles hold none'); assert.deepEqual(piecesFrom('0.1.50 junk 99.0.4 1.7.3 2.2.NaN'), [{ k: 0, size: 1, s: 50 }]);
  for (let i = 0; i < 1500; i++) { const c = a.t.code.split(''); c[Math.floor(r() * c.length)] = 'ABCxyz09-_'[Math.floor(r() * 10)]; const t = decodeTrail(c.join('')); if (t && t.pieces) assert.ok(t.pieces.every((q) => PIECES[q.k] && q.s >= 0 && q.s <= DRAWN.MAX * 1.1 && q.size < 3)); }
});

test('what you put there is what is built, and where', () => {
  const P = filled(T, 3, rng(8), LAND), { trail } = make(P), F = planFeatures([trail]), idx = new FeatureIndex(F); assert.equal(blocking([trail], idx).size, 0);
  const want = { table: P.filter((q) => ['jump', 'gap', 'kicker'].includes(PIECES[q.k].id)).length, roller: P.filter((q) => PIECES[q.k].id === 'rollers').reduce((n, q) => n + PIECES[q.k].sizes[q.size], 0) + P.filter((q) => PIECES[q.k].id === 'drop').length };
  for (const k in want) assert.equal(F.filter((f) => f.kind === k).length, want[k], k); assert.equal(F.filter((f) => f.wall).length, P.filter((q) => PIECES[q.k].id === 'wall').length, 'walls'); assert.equal(ownDecks([trail]).length, P.filter((q) => ['bridge', 'log', 'saw'].includes(PIECES[q.k].id)).length, 'decks');
  for (const q of P) { const id = PIECES[q.k].id, m = pointAt(trail.pts, q.s), d = Math.min(...F.map((f) => Math.hypot(f.x - m.x, f.z - m.z)), ...ownDecks([trail]).map((b) => Math.hypot(b.cx - m.x, b.cz - m.z))); assert.ok(d < (id === 'rollers' ? 3.3 : id === 'log' ? 2.2 : id === 'bridge' ? 3 : 1.2), `${id} at ${q.s} is ${d.toFixed(2)} m off`); }
  // nothing else: no jump by luck. With none at all there are only the berms in its bends
  const bare = planFeatures([T]); assert.ok(bare.length >= 5 && bare.every((f) => f.kind === 'berm' && !f.wall)); assert.deepEqual(ownDecks([T]), []);
  // and the park's own count of decks has them too
  const index = new TrailIndex([trail]); assert.equal(laddersOf([trail], { features: idx, index }, { lat0: 46, lon0: 8 }).filter((b) => b.id === trail.id).length, ownDecks([trail]).length);
});

test('sizes: each bigger one is bigger', () => {
  const one = (id, size) => { const q = place(T, p(id, id === 'wall' ? [...apexes(T)][1][0] : 120, size), [], LAND, 60); assert.ok(q.p, `${id} ${size}: ${q.why}`); return make([q.p]).trail; };
  const h = (id) => [0, 1, 2].map((z) => planFeatures([one(id, z)]).find((f) => f.trail && f.kind !== 'berm' || f.wall)); const J = h('jump'), G = h('gap'), W = h('wall');
  for (const A of [J, G, W]) assert.ok(A[0].h < A[1].h && A[1].h < A[2].h); assert.ok(J.every((f) => !f.gap && f.kind === 'table')); assert.ok(G.every((f) => f.gap > 0.5 && f.gap < f.h && f.wood !== 1), 'a pit, and never under planks');
  assert.deepEqual([0, 1, 2].map((z) => planFeatures([one('rollers', z)]).filter((f) => f.kind === 'roller').length), [2, 3, 5]); for (const id of ['bridge', 'log']) { const L = [0, 1, 2].map((z) => ownDecks([one(id, z)])[0].L); assert.ok(L[0] < L[1] && L[1] < L[2]); }
  // the jumps' way over is a smooth one: no step in it
  for (const f of [...J, ...G]) { let was = 0; for (let a = -f.len / 2; a <= f.len / 2; a += 0.05) { const y = featureHeight(f, f.x + f.dx * a, f.z + f.dz * a); assert.ok(Math.abs(y - was) < 0.09, `${f.h} m jump steps ${y - was} at ${a}`); was = y; } }
});

test('only where it fits, and it says why not', () => {
  const ask = (q, o = [], at = LAND) => fits(T, q, o, at), apex = [...apexes(T)].map(([s]) => Math.round(s)), mid = Math.round((apex[1] + apex[2]) / 2);
  assert.equal(ask(p('jump', 10)), 'ends'); assert.equal(ask(p('jump', T.len - 10)), 'ends'); assert.equal(ask(p('jump', mid)), ''); assert.equal(ask(p('jump', apex[1])), 'bend'); assert.equal(ask(p('gap', apex[1] + 4)), 'bend'); assert.equal(ask(p('wall', mid)), 'straight');
  assert.equal(ask(p('jump', mid + 8), [p('jump', mid)]), 'close'); assert.equal(ask(p('drop', mid)), ''); assert.equal(ask(p('drop', mid), [], { ground: () => 900 }), 'drop'); assert.equal(ask(p('saw', mid), [], { ground: (x, z) => 900 + z * 0.9 }), 'rough'); assert.equal(ask(p('log', mid), [], { ...LAND, other: () => true }), 'trail'); assert.equal(ask(p('jump', mid), [], { ...LAND, creek: () => true }), 'creek');
  assert.equal(ask(p('log', mid), [], { ground: () => NaN }), 'rough', 'ground that is not known'); const b = bendAt(T, apex[2] + 5); assert.equal(b.s, apex[2]); assert.equal(ask(p('wall', b.s)), ''); assert.equal(bendAt(T, mid), null);
  for (const k of ['ends', 'bend', 'straight', 'close', 'drop', 'rough', 'trail', 'creek', 'many']) assert.ok(WHY[k].length > 10); assert.equal(ask(p('saw', mid), Array(BUILT.MOST).fill(p('saw', 1))), 'many');
  // put down in a bend it goes to the straight beside it; a wall goes to its bend; with nowhere near to go it is not built
  const q = place(T, p('jump', apex[1]), [], LAND); assert.equal(q.why, ''); assert.ok(Math.abs(q.p.s - apex[1]) <= BUILT.SNAP && fits(T, q.p, [], LAND) === ''); assert.equal(place(T, p('wall', apex[1] + 9), [], LAND).p.s, apex[1]); assert.deepEqual(place(T, p('drop', mid), [], { ground: () => 900 }), { p: null, why: 'drop' });
  // the line drawn on: what was there stays where it still fits
  const P = filled(T, 2, rng(3), LAND), L = make([], line(4)).trail, K = refit(L, P, LAND); assert.ok(K.length > 2 && K.length < P.length); K.forEach((q, i) => assert.equal(fits(L, q, K.filter((_, j) => j !== i), LAND), '')); assert.deepEqual(refit(T, P, LAND), P);
});

test('a whole trail of them: all fit, no two alike in a row, a new one each time, easy ones on an easy trail', () => {
  const seen = new Set(), kinds = new Set(); let n = 0;
  for (let i = 0; i < 12; i++) {
    const g = i % 4, P = filled(T, g, rng(100 + i), LAND); seen.add(piecesText(P)); n += P.length; P.forEach((q, j) => { kinds.add(q.k); assert.equal(fits(T, q, P.filter((_, k) => k !== j), LAND), '', `${PIECES[q.k].id} at ${q.s}`); });
    const S = P.filter((q) => q.k !== KIND.wall); for (let j = 1; j < S.length; j++) assert.notEqual(S[j].k, S[j - 1].k); if (!g) assert.ok(P.every((q) => q.k !== KIND.gap && q.k !== KIND.saw));
    for (const d of ownDecks([make(P).trail])) { const base = (x, z) => hill(x, z), ok = d.saw ? resolveSaw(d, base) : d.log ? resolveLog(d, base) : resolveDeck(d, base); assert.ok(ok && !d.none, 'it stands on that ground'); }
  }
  assert.equal(seen.size, 12); assert.equal(kinds.size, PIECES.length, 'every kind comes up'); assert.ok(n / 12 > T.len / 75, `${(n / 12).toFixed(1)} on ${T.len.toFixed(0)} m`);
});

test('it rides: down a full one with the trail\'s help, over everything, without a fall', () => {
  let falls = 0, air = 0, rides = 0, drops = 0;
  for (let i = 0; i < 5; i++) {
    const P = filled(T, 2, rng(40 + i), LAND), { area, trail } = make(P), w = new TestTerrain(hill), F = planFeatures(area.trails); w.features = new FeatureIndex(F); w.tread = new TreadIndex(area.trails); const index = new TrailIndex(area.trails);
    w.surface = (x, z) => { const n = index.nearest(x, z, 6), on = n && n.dist < n.trail.width / 2 + 0.5; return on ? { onTrail: true, grip: 1, roll: 0.012, dir: n.dir, dist: n.dist, trail: n.trail } : { onTrail: false, grip: 0.8, roll: 0.03, dir: null, dist: 99 }; };
    for (const f of F) if (f.step) w.features.at(f.x, f.z); drops += F.filter((f) => f.kind === 'drop').length;
    const a = pointAt(trail.pts, 3), b = newBike(a.x, 0, a.z, 0); placeBike(w, b, a.x, a.z, Math.atan2(-a.dx, -a.dz)); b.v = { x: a.dx * 4, y: 0, z: a.dz * 4 }; let s = 3; rides++;
    for (let k = 0; k < 120 * 200 && s < trail.len - 12; k++) {
      let m = Infinity; for (let q = Math.max(0, s - 4), at = s; q < at + 9; q += 0.5) { const e = pointAt(trail.pts, q), d = Math.hypot(e.x - b.p.x, e.z - b.p.z); if (d < m) { m = d; s = q; } } const look = pointAt(trail.pts, s + 3 + b.speed * 0.5), e = Math.atan2(-(look.x - b.p.x), -(look.z - b.p.z)) - b.yaw, off = Math.atan2(Math.sin(e), Math.cos(e));
      for (const ev of step(w, b, { pedal: b.speed < 9 ? 1 : 0, brake: b.speed > 10 ? 0.6 : 0, steer: Math.max(-1, Math.min(1, -off * 2.2)), lean: 0, hop: false, trick: false, tuck: false, sprint: false }, 1 / 120)) { if (ev.type === 'crash') { falls++; if (process.env.SAY) console.log('FALL', i, ev.why, 'at', s.toFixed(0), b.speed.toFixed(1), 'near', P.filter((q) => Math.abs(q.s - s) < 25).map((q) => `${PIECES[q.k].id}${q.size}@${q.s}`).join(' ')); } if (ev.type === 'land') air++; }
    }
    assert.ok(s >= trail.len - 12.5, `trail ${i}: got to ${s.toFixed(0)} of ${trail.len.toFixed(0)} m`);
  }
  assert.equal(falls, 0, `${falls} falls`); assert.ok(air > rides * 3, `${air} times in the air`); assert.ok(drops > 0, 'the drops became drops');
});
test('a kicker throws higher and longer than a jump as high, comes down on a landing of its own, and forgives every speed', () => {
  const H = (x, z) => 900 + z * 0.14, pts = Array.from({ length: 60 }, (_, i) => ({ x: 0, z: -i * 10 })), fly = (k, size, v) => { const q = { k: KIND[k], size, s: 60 }, w = new TestTerrain(H); w.features = new FeatureIndex(ownFeatures({ id: 't', pts, own: [q] })); w.surface = () => ({ grip: 1, roll: 0.02, onTrail: true, dir: null, dist: 0 });
    const b = newBike(0, 0, 0, 0), from = -60 + halfOf(q) + 3; placeBike(w, b, 0, from, 0); b.v = { x: 0, y: -v * 0.14, z: -v }; let air = 0, high = 0, down = 0; for (let t = 0; t < 7; t += 1 / 120) for (const e of step(w, b, { pedal: b.grounded && b.speed < v ? 1 : 0, brake: 0, steer: 0, lean: b.grounded ? 0 : 1, hop: false, trick: false }, 1 / 120)) { assert.notEqual(e.type, 'crash', `${k} ${size} at ${v}: ${e.why}`); if (e.type === 'land' && e.airtime > air) { air = e.airtime; high = e.height ?? 0; down = -b.p.z; } } return { air, high, down }; };
  const of = PIECES[KIND.kicker].sizes; assert.deepEqual(of, [...of].sort((a, b) => a - b)); for (const size of [0, 1, 2]) { for (let v = 2; v <= 15; v += 1) fly('kicker', size, v); const a = fly('kicker', size, 11 + size); assert.ok(a.air > 0.85 && a.air < 1.8, `${size}: ${a.air}`); }
  const j = PIECES[KIND.jump].sizes.indexOf(of[0]), a = fly('kicker', 0, 13), b = fly('jump', j, 13); assert.ok(j >= 0, 'one as high'); assert.ok(a.air > b.air * 1.15, `${a.air.toFixed(2)} s against ${b.air.toFixed(2)} s`);
  const [f] = ownFeatures({ id: 't', pts, own: [{ k: KIND.kicker, size: 1, s: 60 }] }); near(f.len, 2 * halfOf({ k: KIND.kicker, size: 1 }), 1e-6); let top = 0; for (let s = 0; s <= f.len; s += 0.1) top = Math.max(top, featureHeight(f, f.x + f.dx * (s - f.len / 2), f.z + f.dz * (s - f.len / 2))); near(top, of[1], 0.02, 'as high as it says');
});
