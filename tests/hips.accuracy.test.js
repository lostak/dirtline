// Hips (src/hips.js): tabletops built in a bend. Where they stand, their bent shape, that what is drawn is what is ridden, and what the bike does over one
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { HIP, along, bendFor, carried, carve, easy, hipAhead, hipOff, isHip, leftOf, spotOn } from '../src/hips.js';
import { AHEAD, FeatureIndex, TREAD, belowLip, cleared, featureHeight, grownSide, parseArea, planFeatures, pointAt } from '../src/trails.js';
import { newBike, placeBike, step } from '../src/bike.js';
import { TestTerrain } from '../src/terrain.js';
import { coarsePick, featureGrid } from '../src/lod.js';
import { featureProfile } from '../src/trails.js';
import { FAR, flagAt, measure } from '../src/farflag.js';
import { makeFrame, unpackPark } from '../src/geo.js';
import { describeLanding, trickPoints, packTrick, BOOK, TRICKS } from '../src/tricks.js';
import { World } from '../src/world.js';
import { Progress } from '../src/progress.js';

const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// turn: rad to the right
const hip = (turn, o = {}) => ({ kind: 'table', h: 1.25, ramp: 3.9, len: 11, halfW: HIP.HALF, wood: 0, gap: 0, x: 0, z: -20, dx: 0, dz: -1, ex: Math.sin(turn), ez: -Math.cos(turn), trail: 'a', ...o });
const TURNS = [-0.62, -0.45, 0.36, 0.5, 0.62];
const park = (id) => { const d = unpackPark(JSON.parse(readFileSync(new URL(`../data/trails/${id}.json`, import.meta.url)))); return parseArea(d.elements, makeFrame(d.lat, d.lon)).trails; };

test('a bend is a hip\'s when its two straights meet at the right angle, and not when it is a curve, a kink in one or a hairpin', () => {
  // straight, a round corner of radius R, straight
  const way = (turn, R) => (s) => { const a = R * Math.abs(turn), S = Math.sign(turn), q = Math.min(1, Math.max(0, (s + a / 2) / a)) * Math.abs(turn); let x = R * (1 - Math.cos(q)), z = -R * Math.sin(q); const o = Math.max(0, s - a / 2); x += Math.sin(Math.abs(turn)) * o; z -= Math.cos(turn) * o; if (s < -a / 2) z += -a / 2 - s; return { x: x * S, z }; };
  for (const t of TURNS) { const at = way(t, 14), b = bendFor(at, 0); assert.ok(b, `${t}`); near(b.turn, t, 0.02, 'turn'); near(b.dx, 0, 0.02); near(b.ex, Math.sin(t), 0.02); const m = at(0); near(Math.hypot(b.x - m.x, b.z - m.z), 14 * (1 / Math.cos(t / 2) - 1), 0.05, 'the corner lies outside of the trail'); }
  for (const t of [0.1, 0.25, 0.8, 1.6, -2.6]) assert.equal(bendFor(way(t, 10), 0), null, `${t}`);
  assert.equal(bendFor(way(0.6, 60), 0), null, 'one long curve'); assert.equal(bendFor(way(0.5, 14), 7), null, 'not in the middle of it');
});

test('in every park: in the bends of gravity trails, clear of all else that is built, and nothing that stood there before has moved', () => {
  let hips = 0, tables = 0, parks = 0;
  for (const file of readdirSync(new URL('../data/trails/', import.meta.url))) {
    const T = park(file.slice(0, -5)), F = planFeatures(T), H = F.filter(isHip), by = new Map(T.map((t) => [t.id, t])); tables += F.filter((f) => f.kind === 'table').length - H.length; hips += H.length; if (H.length) parks++;
    assert.equal(F.findIndex(isHip), H.length ? F.length - H.length : -1, 'after all the others');
    for (const f of H) {
      const t = by.get(f.trail), turn = Math.abs(Math.atan2(f.dx * f.ez - f.dz * f.ex, f.dx * f.ex + f.dz * f.ez)); assert.ok(t.gravity || t.diff >= 2); assert.ok(!t.build); assert.ok(turn >= HIP.TURN[0] - 1e-9 && turn <= HIP.TURN[1] + 1e-9);
      assert.ok(f.h >= HIP.H[0] && f.h <= HIP.H[1] && f.len > 2 * f.ramp + 2.5 && f.len < 13); near(Math.hypot(f.dx, f.dz), 1, 1e-9); near(Math.hypot(f.ex, f.ez), 1, 1e-9);
      for (const o of F) if (o !== f && Math.abs(o.x - f.x) < HIP.ROOM && Math.hypot(o.x - f.x, o.z - f.z) < HIP.ROOM) assert.fail(`${file}: ${o.kind} ${Math.hypot(o.x - f.x, o.z - f.z).toFixed(1)} m from a hip`);
    }
    // the trail runs over it from foot to foot, where it is as high as its middle
    for (const f of H.slice(0, 12)) { const t = by.get(f.trail); let best = 0, bd = 1e9; for (let s = 0; s < t.len; s += 0.5) { const p = pointAt(t.pts, s), d = Math.hypot(p.x - f.x, p.z - f.z); if (d < bd) { bd = d; best = s; } } for (let a = -f.len / 2; a <= f.len / 2; a += 0.5) { const p = pointAt(t.pts, best + a), [, c] = along(f, p.x, p.z); assert.ok(Math.abs(c) < f.halfW + 0.2, `${file}: ${c.toFixed(2)} m beside it`); } }
  }
  assert.ok(parks >= 38, `${parks} parks`); assert.ok(hips > tables * 0.15 && hips < tables * 0.45, `${hips} hips, ${tables} tabletops`);
  // the same for everybody, every time
  const a = planFeatures(park('leogang')).filter(isHip), b = planFeatures(park('leogang')).filter(isHip); assert.deepEqual(a, b); assert.ok(a.length > 10);
});

test('its shape: a tabletop bent in the middle, with no step where the halves meet, and both ways the same', () => {
  for (const t of TURNS) {
    const f = hip(t), lip = f.len / 2 - f.ramp; near(featureHeight(f, 0, -20 + lip), f.h, 1e-9, 'lip'); near(featureHeight(f, 0, -20 + f.len / 2 + 0.01), 0, 1e-4);
    for (let a = -6; a <= 6; a += 0.37) near(featureHeight(f, ...spotOn(f, a, 0)), featureProfile(f, a), 1e-9, `${a}`);
    for (let x = -7; x <= 7; x += 0.23) for (let z = -27; z <= -13; z += 0.23) { const h = featureHeight(f, x, z), d = Math.max(Math.abs(featureHeight(f, x + 0.02, z) - h), Math.abs(featureHeight(f, x, z + 0.02) - h)); assert.ok(d < 0.045, `a step of ${d.toFixed(3)} at ${x.toFixed(1)}, ${z.toFixed(1)}`); }
    // turned round: the landing is the kicker
    const g = hip(t, { dx: -f.ex, dz: -f.ez, ex: -f.dx, ez: -f.dz }); for (let x = -6; x <= 6; x += 0.7) for (let z = -26; z <= -14; z += 0.7) near(featureHeight(f, x, z), featureHeight(g, x, z), 1e-9);
    assert.ok(grownSide(f, ...spotOn(f, 4, f.halfW * 1.3)) && grownSide(f, ...spotOn(f, 4, -f.halfW * 1.3)) && !grownSide(f, ...spotOn(f, 4, 0.5)) && !grownSide(f, ...spotOn(f, -4, 0.5)));
  }
});

test('what is drawn is what is ridden: the mesh follows the bend, folds nowhere, and a spot on it knows where it is', () => {
  // how far the middle of a mesh's cells is off, at worst
  const worst = (f, g) => { let o = 0; for (let r = 0; r < g.nb - 1; r++) for (let c = 0; c < g.na - 1; c++) { const q = [0, 1, g.na, g.na + 1].map((k) => r * g.na + c + k), m = (A) => q.reduce((s, k) => s + A[k], 0) / 4; o = Math.max(o, Math.abs(m(g.hs) - featureHeight(f, m(g.xs), m(g.zs)))); } return o; };
  const { ex, ez, ...flat } = hip(0.5), usual = worst(flat, featureGrid(flat, false, featureProfile, featureHeight)); assert.ok(ex && ez);
  for (const t of TURNS) for (const far of [false, true]) {
    const f = hip(t), g = featureGrid(f, far, featureProfile, featureHeight), side = (i, j, k) => (g.xs[j] - g.xs[i]) * (g.zs[k] - g.zs[i]) - (g.zs[j] - g.zs[i]) * (g.xs[k] - g.xs[i]); let sign = 0;
    for (let r = 0; r < g.nb - 1; r++) for (let c = 0; c < g.na - 1; c++) { const i = r * g.na + c; for (const s of [side(i, i + 1, i + g.na), side(i + g.na + 1, i + g.na, i + 1)]) { assert.ok(Math.abs(s) > 1e-4, 'flat to nothing'); sign ||= Math.sign(s); assert.equal(Math.sign(s), sign, `folded over, ${t} ${far}`); } }
    for (let i = 0; i < g.hs.length; i++) near(g.hs[i], featureHeight(f, g.xs[i], g.zs[i]), 1e-9);
    assert.equal(g.as[g.mid], 0); assert.ok(coarsePick(g).cols.includes(g.mid), 'seen from further off it is bent as well');
    if (!far) assert.ok(worst(f, g) < usual * 1.5, `${worst(f, g).toFixed(3)} m, a straight one ${usual.toFixed(3)}`);
  }
  for (const t of TURNS) { const f = hip(t); for (let a = -5; a <= 5; a += 0.5) for (const b of [-1, 0, 1]) { const [x, z] = spotOn(f, a, b), [A, B] = along(f, x, z); near(B, b, 1e-9, 'beside'); near(A, a, Math.abs(b) * Math.tan(0.33) + 1e-9, 'along'); } }
});

// down a gentle hill at it with speed v; steer(b, t): the stick
const fly = (f, v, steer, slope = 0.1) => {
  const w = new TestTerrain((x, z) => slope * z), b = newBike(0, 0, 0, 0), N = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false }; w.features = new FeatureIndex([f]); placeBike(w, b, 0, -8, 0); b.v = { x: 0, y: 0, z: -v };
  let took = null; for (let i = 0; i < 260; i++) { const was = b.air, yaw = b.yaw; for (const e of step(w, b, { ...N, steer: b.air ? steer(b) : 0 }, 1 / 60)) if (e.type === 'land' || e.type === 'crash') return { e, b, took, goes: Math.atan2(b.v.x, -b.v.z), v: Math.hypot(b.v.x, b.v.z), from: yaw }; if (b.air && !was) took = { ...b.air, v: Math.hypot(b.v.x, b.v.z) }; }
  return { e: null, b };
};
const round = (turn) => (b) => (Math.sign(turn) * -b.yaw < Math.abs(turn) ? Math.sign(turn) : 0), off = () => 0;

test('turned in the air, the bike rides away the way the trail goes; hands off it goes part of the way; and it never snaps back', () => {
  for (const t of TURNS) for (const v of [9, 10, 11]) {
    const a = fly(hip(t), v, round(t)), b = fly(hip(t), v, off), M = `${t} at ${v} m/s`;
    assert.equal(a.e.type, 'land', M); assert.ok(a.e.hip, `${M}: it counts`); near(a.goes, t, 0.09, M); assert.ok(a.e.quality !== 'sketchy', M);
    assert.equal(b.e.type, 'land', M); assert.ok(!b.e.hip, `${M}: not by itself`); near(b.goes / t, HIP.LEAD + (1 - HIP.LEAD) * HIP.EASY, 0.14, M);
    assert.ok(Math.abs(a.b.yawOff) < 0.12 && Math.abs(b.b.yawOff) < 0.12, `${M}: the bike keeps the way it points`); assert.ok(a.v > a.took.v * 0.6, M);
  }
  // steered off it the other way: as on any jump
  const no = fly(hip(0.5), 10, (b) => (b.yaw < 0.4 ? -1 : -0.25)); assert.ok(!no.e.hip && no.goes <= 0.06, `${no.goes}`);
});

test('the same hip ridden back up its trail, and a straight tabletop as it always was', () => {
  const t = 0.5, f = hip(t), back = { ...f, x: 0, z: -20, dx: -f.ex, dz: -f.ez, ex: 0, ez: 1 };   // (built the other way, so that it is met from its far end)
  const spun = { ...back, dx: Math.sin(t), dz: Math.cos(t), ex: 0, ez: 1 }; assert.ok(isHip(spun)); const r = fly(spun, 10, round(-Math.atan2(0, 1) + 0)); assert.ok(r.e, 'over it');
  const w = [{ x: 0, z: -18.4 }, { x: 0, y: 1, z: -10 }], on = hipOff(new FeatureIndex([spun]), ...w); assert.equal(on.s, -1); near(wrap(on.way - Math.atan2(Math.sin(t), Math.cos(t))), 0, 1e-9);
  assert.equal(hipOff(new FeatureIndex([hip(0.5)]), { x: 0, z: -18.4 }, { x: 10, y: 0, z: 0 }), null, 'across it'); assert.equal(hipOff(new FeatureIndex([hip(0.5)]), { x: 0, z: -12 }, { x: 0, y: 0, z: -10 }), null, 'before it'); assert.equal(hipOff(null, { x: 0, z: 0 }, { x: 1, z: 0 }), null);
  const { ex, ez, ...flat } = hip(0.5), s = fly(flat, 10, off); assert.ok(ex && ez); assert.equal(s.took.hip, null); assert.ok(!s.e.hip); near(s.goes, 0, 1e-6);
});

test('the tyres take you round no further than you turned the bike or the trail goes, and not when you come down beside it', () => {
  const H = { f: hip(0.5), s: 1, way: -0.5 }, on = spotOn(H.f, 4, -1).reduce((x, z) => ({ x, z }));
  near(carried(H, on, 0, -0.25).by, -0.25, 1e-9); near(carried(H, on, 0, -0.5).by, -0.5, 1e-9); near(carried(H, on, 0, -1.2).by, -0.5, 1e-9, 'no further'); assert.equal(carried(H, on, 0, 0.3).by, -0, 'the wrong way');
  for (const [a, b] of [[-2, 0], [H.f.len / 2 + HIP.PAST + 0.1, 0], [3, H.f.halfW + HIP.WIDE + 0.1]]) { const [x, z] = spotOn(H.f, a, b); assert.equal(carried(H, { x, z }, 0, -0.5).by, 0, `${a}, ${b}`); }
  assert.equal(leftOf(0), 1); assert.ok(leftOf(0.64) > 0.88 && leftOf(0.64) < 0.92); near(easy(H, 0, 0), -0.5 * HIP.EASY, 1e-9); H.mine = true; near(easy(H, 0, -0.4), -0.4, 1e-9); near(easy(H, 0, -0.9), -0.5, 1e-9, 'back to the landing\'s line when it is too much');
});

test('off the lip it carves into the bend: part of it, smoothly, and not when you steer the other way', () => {
  const H = hipOff(new FeatureIndex([hip(0.5)]), { x: 0, z: -18.4 }, { x: 0, y: 3, z: -10 }); near(H.lead, -0.5 * HIP.LEAD, 1e-9); let sum = 0, most = 0; for (let t = 0; t < 1; t += 1 / 120) { const r = carve(H, t, 1 / 120); sum += r; most = Math.max(most, Math.abs(r)); }
  near(sum, H.lead, Math.abs(H.lead) * 0.05); assert.ok(most * 120 * 11 < 9.81, `${(most * 120 * 11).toFixed(1)} m/s2 to the side at 11 m/s`);
  assert.equal(carve(H, 0.1, 0.01, -1), 0, 'held to the left'); assert.ok(carve(H, 0.1, 0.01, 1) < 0);
  // at any frame rate, and further down a steep hill it still comes down on the trail's side of things
  for (const slope of [0.05, 0.2, 0.35]) for (const t of TURNS) { const r = fly(hip(t), 10.5, round(t), slope); assert.equal(r.e.type, 'land', `${slope} ${t}`); assert.ok(r.e.hip, `${slope} ${t}: ${r.goes.toFixed(2)}`); const [a, b] = along(hip(t), r.b.p.x, r.b.p.z); assert.ok(a > 0 && Math.abs(b) < 4.2, `${b.toFixed(1)} m beside it`); }
});

test('the game\'s world hands hips on to the bike, as it does drops', () => {
  const f = hip(0.5), T = new TestTerrain((x, z) => 0.1 * z); T.features = new FeatureIndex([f]); const w = Object.assign(Object.create(World.prototype), { terrain: T }); assert.equal(w.hip({ x: 0, z: -18.4 }, { x: 0, y: 3, z: -10 }).f, f);
});

test('told in time and the right way round; counted, worth points, in the book and with medals; its flag stands on the landing', () => {
  for (const t of [-0.5, 0.5]) { const f = hip(t), I = new FeatureIndex([f]), h = hipAhead(I, { x: 0, z: 0 }, { x: 0, z: -1 }, AHEAD); assert.equal(h.f, f); assert.equal(h.right, t > 0); assert.equal(hipAhead(I, { x: 0, z: 0 }, { x: 0, z: 1 }, AHEAD), null);
    const [x, z] = spotOn(f, 22, 0), r = hipAhead(I, { x, z }, { x: -f.ex, z: -f.ez }, AHEAD); assert.equal(r.right, t < 0, 'the other way through it');
    const p = { x: 0, z: -20 + f.len / 2 - f.ramp }, [qx, qz] = spotOn(f, 4, 0.5), m = measure(I, p, { x: qx, z: qz }); assert.equal(m.f, f); near(m.d, 4 + f.len / 2 - f.ramp, 0.2); const g = flagAt(f, 1, m.d, true), [a, b] = along(f, g.x, g.z); near(Math.abs(b), f.halfW + FAR.OUT, 1e-9); assert.ok(a > 2); }
  const ev = { type: 'land', airtime: 0.8, quality: 'clean', hip: true }; assert.deepEqual(describeLanding(ev), ['Hip']); assert.ok(trickPoints(ev) > trickPoints({ ...ev, hip: false }) && TRICKS.POINTS.hip > 0); assert.deepEqual(packTrick(ev), packTrick({ ...ev, hip: false }), 'nothing new over the wire'); assert.ok(BOOK.some((b) => b.stat === 'hips'));
  const m = new Map(), P = new Progress({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }); assert.equal(P.stats.hips, 0); P.landed ? P.landed(ev) : P.land(ev); assert.equal(P.stats.hips, 1);
  assert.equal(belowLip(hip(0.5), 1.6), 1.6 - (11 / 2 - 3.9)); assert.equal(cleared(new FeatureIndex([hip(0.5)]), { x: 0, z: -16 }, { x: 0, z: -24 }), null, 'not a gap'); assert.ok(TREAD);
});
