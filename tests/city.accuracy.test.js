// City downhills (src/city.js, src/lane.js): the lines fall all the way, what is underfoot is what the map says, the stones lie where the tyres roll, and nothing solid stands in the lane
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CITY, GRADE, STAIR, WIDE, cityWays, withCity, gradeAt, gradePoints, gradeTile, kindAt, laneFrom, stair } from '../src/city.js';
import { LANE, paving, sittersOf, topsOf, wallsOf, walling } from '../src/lane.js';
import { parseArea, pointAt } from '../src/trails.js';
import { makeFrame, tileAt, unpackPark } from '../src/geo.js';
import { FEATURED } from '../src/spots.js';
import { newBike, step } from '../src/bike.js';
import { shutFor } from '../src/traffic.js';
import { BUILT, fits, ownFeatures } from '../src/pieces.js';
import { placeTrades } from '../src/trades.js';
import { freeTrails } from '../src/buildings.js';
import { TrailIndex } from '../src/trails.js';

const spot = FEATURED.find((f) => f.id === 'genoa'), F = makeFrame(spot.lat, spot.lon), own = () => parseArea(cityWays('genoa'), F).trails.filter((t) => t.lane);
test('the lines: in the park as it is baked, paved from top to bottom or a street, and as long as it says', () => {
  const T = own(); assert.equal(T.length, CITY.genoa.length); const park = unpackPark(JSON.parse(readFileSync(new URL('../data/trails/genoa.json', import.meta.url), 'utf8')));
  for (const c of CITY.genoa) { const w = park.elements.find((e) => e.id === c.id); assert.equal(w.tags['dirtline:lane'], c.lane, 'the baked file is of this town'); assert.equal(w.tags.name, c.name); }
  const bare = park.elements.filter((e) => !CITY.genoa.some((c) => c.id === e.id)); assert.equal(withCity(bare, 'genoa').length, bare.length + 2, 'fresh map data gets them too'); assert.equal(withCity(park.elements, 'genoa'), park.elements); assert.equal(withCity(bare, 'moab'), bare);
  for (const t of T) {
    assert.equal(t.kind, 'mtb'); assert.equal(t.width, WIDE); assert.ok(t.len > 1700 && t.len < 2400, `${t.len}`); assert.ok(t.lane[0].s === 0); for (let i = 1; i < t.lane.length; i++) { assert.ok(t.lane[i].s > t.lane[i - 1].s && t.lane[i].k !== t.lane[i - 1].k); } assert.ok(t.lane.at(-1).s < t.len);
    let steps = 0; for (let s = 0; s < t.len; s++) steps += kindAt(t.lane, s) === 's'; assert.ok(steps > 400, `${steps} m of steps`);
  }
});
test('kinds: read as written, the nearest mark above counts, anything else is a street', () => {
  const l = laneFrom('p0 s188 r743 x9 s'); assert.deepEqual(l, [{ k: 'p', s: 0 }, { k: 's', s: 188 }, { k: 'r', s: 743 }]); assert.deepEqual([0, 187.9, 188, 742, 743, 9999].map((s) => kindAt(l, s)), ['p', 'p', 's', 's', 'r', 'r']); assert.equal(kindAt([], 5), 'r');
});
test('a step: level with the hill in the middle of its tread, a full step from nose to foot, and it comes round again', () => {
  const T = STAIR.TREAD, lo = Math.min(...Array.from({ length: 1400 }, (_, i) => stair(i / 1000))), hi = Math.max(...Array.from({ length: 1400 }, (_, i) => stair(i / 1000))); assert.ok(Math.abs(hi - lo - STAIR.RISE) < 0.002); assert.ok(Math.abs(stair(0)) - STAIR.RISE / 2 < 1e-9); assert.ok(Math.abs(stair((T - STAIR.EDGE) / 2)) < 1e-9);
  for (const s of [0.3, 1.1, 1.39]) { assert.ok(Math.abs(stair(s) - stair(s + 7 * T)) < 1e-6); assert.equal(stair(s, -1), -stair(s)); }
});
test('the ground is put right near the lines and nowhere else, the tile and the point agree', () => {
  const P = gradePoints(F); assert.ok(P.length > 300); assert.equal(gradePoints(makeFrame(46, 7)).length, 0); const far = { x: P[0].x + 4000, z: P[0].z }; assert.equal(gradeAt(P, far.x, far.z), 0); assert.ok(P.every((p) => Math.abs(p.d) < 10));
  const one = [{ x: 0, z: 0, d: 3 }, { x: 10, z: 0, d: 3 }]; assert.ok(Math.abs(gradeAt(one, 5, 8) - 3) < 1e-9, 'whole within FULL'); assert.equal(gradeAt(one, 5, GRADE.OUT + 1), 0); assert.ok(gradeAt(one, 5, 30) > 0 && gradeAt(one, 5, 30) < 3);
  const m = P[120], c = tileAt(F, 14, m.x, m.z), H = new Float32Array(65536).fill(100), d = gradeTile(H, F, 14, c.tx, c.ty, P); assert.ok(d && d.idx.length > 200 && d.idx.length < 20000); d.idx.forEach((k, i) => assert.equal(H[k], d.h[i])); let moved = 0; for (let i = 0; i < 65536; i++) moved += H[i] !== 100; assert.ok(moved <= d.idx.length && moved > d.idx.length * 0.95); assert.equal(gradeTile(H, F, 14, c.tx + 40, c.ty, P), null);
});

const hill = (x, z) => 200 - 0.16 * Math.hypot(x, z) * 0.9 - 0.02 * x, line = (kinds = 'p0 s40 r110 p130') => { const pts = Array.from({ length: 41 }, (_, i) => ({ x: i * 4, z: 10 * Math.sin(i / 7) })); let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); return { id: 'way/1', name: 'T', kind: 'mtb', width: WIDE, pts, len, lane: laneFrom(kinds) }; };
const mesh = () => ({ pos: [], nor: [], uv: [], kd: [], ix: [] }), facing = (g) => { let bad = 0; for (let i = 0; i < g.ix.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => g.pos.slice(g.ix[i + k] * 3, g.ix[i + k] * 3 + 3)), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], q = g.nor.slice(g.ix[i] * 3, g.ix[i] * 3 + 3), L = Math.hypot(...n); if (L > 1e-5 && (n[0] * q[0] + n[1] * q[1] + n[2] * q[2]) / L < 0.2) bad++; } return bad; };
test('the stones: as wide as the lane, over the ground and under no tyre, none on a street, every face seen from outside', () => {
  const t = line(), g = mesh(); for (let a = 0; a < t.len; a += LANE.CHUNK) for (const _ of paving(g, t, a, Math.min(t.len, a + LANE.CHUNK), hill)); assert.ok(Math.abs(LANE.CHUNK / STAIR.TREAD % 1) < 1e-9 || LANE.CHUNK / STAIR.TREAD % 1 > 1 - 1e-9, 'a stretch ends where a tread does'); assert.ok(g.ix.length > 3000); assert.equal(facing(g), 0);
  const seat = LANE.LIFT + LANE.RISE / 2; let steps = 0, street = 0, wide = 0; for (let i = 0; i < g.pos.length / 3; i++) {
    if (g.kd[i * 2] !== 0) continue; const [x, y, z] = g.pos.slice(i * 3, i * 3 + 3), s = g.uv[i * 2 + 1], up = y - hill(x, z), k = kindAt(t.lane, s - 0.01); assert.ok(up > 0.02 && up < LANE.LIFT + LANE.RISE + 0.02, `${up} at ${s}`); wide = Math.max(wide, Math.abs(g.uv[i * 2]));
    if (k === 'r' && s > 111 && s < 129) street++; if (k === 's' && s > 42) steps = Math.max(steps, Math.abs(up - seat)); if (k === 'p' && s < 39) assert.ok(Math.abs(up - seat) < 1e-6);
  }
  // no slit between two treads, whatever the slope: each row along the middle begins where one ends
  const mid = []; for (let i = 0; i < g.ix.length; i += 6) { const S = [0, 1, 2, 3].map((k) => g.uv[(g.ix[i] + k) * 2 + 1]), x = g.uv[g.ix[i] * 2]; if (g.kd[g.ix[i] * 2] < 2 && Math.abs(x) < 1e-9) mid.push([Math.min(...S), Math.max(...S)]); } mid.sort((p, q) => p[0] - q[0]); let end = mid[0][0]; for (const [u, v] of mid) { if (!(u > 111 && u < 131)) assert.ok(u <= end + 1e-6, `a slit at ${u}`); end = Math.max(end, v); }
  assert.equal(street, 0); assert.ok(steps > LANE.RISE * 0.35, `${steps}`); assert.ok(Math.abs(wide - WIDE / 2 - LANE.OUT) < 1e-9);
  // where the map's street is not to be seen it is paved too, and a street it runs across is left alone
  const all = mesh(), none = mesh(); for (const _ of paving(all, t, 110, 130, hill, () => false)); for (const _ of paving(none, t, 0, t.len, hill, () => true)); assert.ok(all.ix.length > 100); assert.equal(none.ix.length, 0);
});
test('the walls: beside the lane and never in it, as high as they should be, stepped with the hill, and not where there is no room', () => {
  const t = line('s0'), W = wallsOf(t, () => true); assert.ok(W.length >= 6); const half = t.width / 2;
  for (const w of W) { assert.ok(w.high >= LANE.WALL.HIGH[0] && w.high <= LANE.WALL.HIGH[1]); for (const a of w.at) { let d = Infinity; for (let s = 0; s < t.len; s += 0.25) { const p = pointAt(t.pts, s); d = Math.min(d, Math.hypot(p.x - a.x, p.z - a.z)); } assert.ok(d > half + 0.2, `${d}`); } topsOf(w, hill).forEach((y, i) => { const a = w.at[i]; assert.ok(y - hill(a.x, a.z) >= w.high - 1e-9 && y - hill(a.x, a.z) < w.high + 1.6); }); const g = mesh(); walling(g, w, hill); assert.equal(facing(g), 0, 'seen from outside'); }
  assert.deepEqual(wallsOf(t, () => true).map((w) => [w.id, w.high]), W.map((w) => [w.id, w.high]), 'the same for everybody'); assert.equal(wallsOf(t, () => false).length, 0); assert.ok(wallsOf(t, (x) => x < 60).every((w) => w.at.every((a) => a.x < 60))); assert.equal(wallsOf(line('r0'), () => true).length, 0, 'none along a street');
});
// down a slope of 20 % in steps, v m/s
const ride = (on, v, dir = -1) => { const S = 0.2, w = { height: (x, z) => z * S, normal: () => { const l = Math.hypot(1, S); return { x: 0, y: 1 / l, z: -S / l }; }, surface: (x, z) => ({ onTrail: true, paved: true, grip: LANE.GRIP, roll: LANE.ROLL, rough: LANE.ROUGH[on ? 1 : 0], dir: { x: 0, z: -1 }, dist: Math.abs(x), ...(on && { bumps: { k: 1, s: -z, stair: true } }) }), obstacles: () => [] }; const b = newBike(0, 0, 0, 0, 'trail'); b.v = { x: 0, y: v * S * dir, z: v * dir }; b.speed = v; const sus = [], ev = []; for (let i = 0; i < 150; i++) { ev.push(...step(w, b, { pedal: 0, brake: 0, steer: 0, lean: 0 }, 1 / 120)); sus.push(b.suspF); } return { b, ev, swing: Math.max(...sus.slice(30)) - Math.min(...sus.slice(30)) }; };
test('the bike feels the steps and rides them: its fork works, it stays upright and on the ground', () => { for (const v of [3, 6, 10, 14]) { const a = ride(true, v), b = ride(false, v); assert.ok(a.swing > b.swing + 0.015, `${v}: ${a.swing} ${b.swing}`); assert.ok(a.swing < 0.19); assert.ok(a.b.grounded && !a.b.crashed); assert.ok(a.b.speed > v * 0.8); assert.ok(!a.ev.some((e) => e.type === 'crash')); } });
test('a street the course runs down is shut to cars, one it crosses is not', () => { const l = { parts: [{ pts: [[0, 0], [100, 0]] }] }; assert.ok(shutFor(l, (x, z, dx) => x > 20 && x < 60 && Math.abs(dx) > 0.8)); assert.ok(!shutFor(l, (x) => x > 20 && x < 28)); assert.ok(!shutFor(l, () => false)); });
test('no house stands in a lane: a corner that reaches into it is cut off, and on a dirt trail it stays as it was', () => {
  const box = (x0, x1, z0, z1) => ({ id: 1, outer: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], holes: [] }), road = (o) => ({ id: 'way/1', kind: 'mtb', width: WIDE, len: 100, pts: [{ x: 0, z: 0 }, { x: 50, z: 0 }, { x: 100, z: 0 }], ...o });
  for (const [b, lane, cut] of [[box(40, 60, 1.2, 15), true, true], [box(40, 60, 1.2, 15), false, false], [box(40, 60, 2.3, 15), true, false], [box(40, 60, -15, -1), true, true]]) {
    const out = freeTrails([b], new TrailIndex([road(lane ? { lane: laneFrom('p0') } : {})])); assert.equal(out.length, 1); if (!cut) { assert.equal(out[0], b); continue; } assert.ok(out[0].outer.every(([, z]) => Math.abs(z) >= WIDE / 2 + 0.2), JSON.stringify(out[0].outer));
  }
});
test('a house that is cut back has its shops found anew: their walls are not the old ones', () => {
  const b = { id: 7, outer: [[40, 1.2], [60, 1.2], [60, 15], [40, 15]], holes: [] }, tr = [{ kind: 'food', name: 'Bar', x: 41, z: 8 }], none = () => false, at = (h) => (x, z) => (x > 40 && x < 60 && z > 0 && z < 15 ? h : null); placeTrades(tr, at(b), none); assert.equal(b.trades.length, 1); b.trades[0].i = 9;
  const t = { id: 'way/1', kind: 'mtb', width: WIDE, len: 100, lane: laneFrom('p0'), pts: [{ x: 0, z: 0 }, { x: 50, z: 0 }, { x: 100, z: 0 }] }, [c] = freeTrails([b], new TrailIndex([t])); assert.notEqual(c, b); assert.equal(c.trades, null); placeTrades(tr, at(c), none); assert.ok(c.trades.length === 1 && c.trades[0].i < c.outer.length);
  const w = readFileSync(new URL('../src/world.js', import.meta.url), 'utf8'); assert.match(w, /this\.setHouses\(\); if \(this\.houses && this\.buildings\.index\) \{ if \(this\.trades && this\.trades\.length\) this\.openShops\(\); this\.setTables\(\)/, 'when the trails come after the houses');
});
test('the ramps: of planks, where the lane is straight and no street is, with room beside them, and apart', () => {
  for (const t of own()) {
    assert.ok(t.own.length >= 6); t.own.forEach((p, i) => { assert.equal(fits(t, p, t.own.filter((_, k) => k !== i)), '', `${t.name} ${p.s}`); for (const q of [-5, 0, 5]) assert.notEqual(kindAt(t.lane, p.s + q), 'r', `${t.name} ${p.s}: on a street`); });
    const F2 = ownFeatures(t); assert.equal(F2.length, t.own.length); for (const f of F2) { assert.equal(f.wood, 1); assert.ok(f.town); assert.equal(f.halfW, BUILT.TOWN); assert.ok(f.halfW < t.width / 2); } assert.ok(ownFeatures({ ...t, lane: undefined }).every((f) => !f.town && f.halfW > BUILT.TOWN));
  }
});
test('who sits on the walls: up on the cap, looking at the lane, apart from each other, the same for everybody, and never in the lane', () => {
  const t = line('s0'), W = wallsOf(t, () => true).map((w) => ({ ...w, t })), at = [40, 90].map((s) => { const p = pointAt(t.pts, s); return { id: `${t.id}/${s}`, trail: t.id, x: p.x, z: p.z, most: 5 }; }), F2 = sittersOf(W, at, hill); assert.ok(F2.length >= 6 && F2.length <= 10, `${F2.length}`);
  assert.deepEqual(sittersOf(W, at, hill), F2); assert.equal(sittersOf(W, [{ ...at[0], trail: 'way/2' }], hill).length, 0);
  for (const p of F2) {
    let d = Infinity, q = null; for (let s = 0; s < t.len; s += 0.25) { const e = pointAt(t.pts, s), h = Math.hypot(e.x - p.x, e.z - p.z); if (h < d) { d = h; q = e; } } assert.ok(d > t.width / 2 + 0.3 && d < t.width / 2 + 0.8, `${d}`); const up = p.top - hill(p.x, p.z); assert.ok(up > 1.3 && up < LANE.SIT.HIGH + 0.1, `${up}`);
    assert.ok((-Math.sin(p.yaw) * (q.x - p.x) - Math.cos(p.yaw) * (q.z - p.z)) / d > 0.85, 'facing it'); assert.ok(F2.every((o) => o === p || Math.hypot(o.x - p.x, o.z - p.z) >= LANE.SIT.APART)); assert.ok(p.base && p.kit.every((k) => k >= 0 && k < 10));
  }
});
