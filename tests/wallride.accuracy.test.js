// Wall rides (src/wallride.js): which berms are walls of planks, their shape, that the planks drawn are the ones ridden, and what the bike does on one
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { WALL, onBend, planks, rideWall, turned, wallAhead, wallAt, wallOf } from '../src/wallride.js';
import { AHEAD, FeatureIndex, bermHeight, featureHeight, featureProfile, parseArea, planFeatures, pointAt } from '../src/trails.js';
import { newBike, placeBike, step } from '../src/bike.js';
import { TestTerrain } from '../src/terrain.js';
import { coarsePick, featureCells, featureGrid } from '../src/lod.js';
import { LADDER, woodWall } from '../src/woodjump.js';
import { parts } from '../src/bridges.js';
import { makeFrame, unpackPark } from '../src/geo.js';
import { BOOK, TRICKS, describeLanding, packTrick, trickPoints, trickWords, unpackTrick, worthTelling } from '../src/tricks.js';
import { Progress } from '../src/progress.js';
import { World } from '../src/world.js';

const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`);
const park = (id) => { const d = unpackPark(JSON.parse(readFileSync(new URL(`../data/trails/${id}.json`, import.meta.url)))); return parseArea(d.elements, makeFrame(d.lat, d.lon)).trails; };
// the bend's middle at (0, 0), ridden along -z, its centre R m to the right (side 1) or the left
const wall = (o = {}, R = 10, side = 1) => ({ kind: 'berm', h: 2.3, w: WALL.TOP, low: WALL.LOW, wall: 1, R, cx: R * side, cz: 0, a0: side > 0 ? Math.PI : 0, x: 0, z: 0, dx: 0, dz: -1, len: 15, halfW: 3.8, trail: 'a', ...o });
const spot = (f, a, b) => { const th = f.a0 + a / f.R; return [f.cx + Math.cos(th) * (f.R + b), f.cz + Math.sin(th) * (f.R + b)]; };

test('in every park: some of the berms, always the same ones, in bends that are long and round enough; nothing else has moved', () => {
  let walls = 0, berms = 0, parks = 0;
  for (const file of readdirSync(new URL('../data/trails/', import.meta.url))) {
    const T = park(file.slice(0, -5)), F = planFeatures(T), W = F.filter((f) => f.wall), by = new Map(T.map((t) => [t.id, t])); walls += W.length; berms += F.filter((f) => f.kind === 'berm').length; if (W.length) parks++;
    for (const f of W) { assert.equal(f.kind, 'berm'); assert.ok(f.R >= WALL.R[0] && f.R <= WALL.R[1] && f.len >= WALL.LEN && f.h >= WALL.H[0] && f.h <= WALL.H[1]); assert.ok(by.get(f.trail).gravity || by.get(f.trail).diff >= 2); }
    if (file === 'leogang.json') {
      const share = WALL.SHARE; WALL.SHARE = 0; const G = planFeatures(park('leogang')); WALL.SHARE = share; assert.equal(G.length, F.length); assert.ok(W.length > 15);
      F.forEach((f, i) => { const g = G[i]; if (f.wall) { const { wall: _, low: __, h: ___, w: ____, ...rest } = f, { h, w, ...was } = g; assert.deepEqual(rest, was); } else assert.deepEqual(f, g); }); assert.deepEqual(planFeatures(park('leogang')), F);
      // rolled along the trail's own line it is as gentle as a berm: nobody has to go up it
      for (const f of W) { const t = by.get(f.trail); let at = 0, d = 1e9; for (let s = 0; s < t.len; s += 0.5) { const p = pointAt(t.pts, s), q = Math.hypot(p.x - f.x, p.z - f.z); if (q < d) { d = q; at = s; } } for (let m = -9, last = null; m <= 9; m += 0.5) { const p = pointAt(t.pts, at + m), h = featureHeight(f, p.x, p.z); assert.ok(h < 0.75, `${h} m on the line`); if (last !== null) assert.ok(Math.abs(h - last) < 0.15); last = h; } }
    }
  }
  assert.ok(parks >= 38, `${parks} parks`); assert.ok(walls > berms * 0.08 && walls < berms * 0.22, `${walls} of ${berms}`);
  // too tight, too wide, too short, or a trail that leaves the circle: a berm
  const f = { ...wall(), h: 1, w: 1.3 }, on = (m) => { const [x, z] = spot(f, m, 0); return { x, z }; }, yes = () => 0; assert.ok(wallOf(f, 0, yes, on)); assert.equal(wallOf({ ...f, R: 5 }, 0, yes, on), null); assert.equal(wallOf({ ...f, R: 25 }, 0, yes, on), null); assert.equal(wallOf({ ...f, len: 9 }, 0, yes, on), null); assert.equal(wallOf(f, 0, () => 0.99, on), null);
  assert.equal(wallOf(f, 0, yes, (m) => ({ x: 0, z: -m })), null, 'a straight one');
});

test('its shape: a berm\'s foot, 2 m and more at the top, steep there, and no step anywhere but in its slope', () => {
  for (const side of [1, -1]) {
    const f = wall({}, 10, side), h = (a, b) => bermHeight(f, ...spot(f, a, b)); near(h(0, WALL.TOP), 2.3, 1e-9, 'top'); near(h(0, -WALL.LOW), 0, 1e-9); near(h(0, 0), 2.3 * (WALL.LOW / (WALL.LOW + WALL.TOP)) ** 2, 1e-9); assert.ok(h(0, 0) < 0.35, 'low on the trail\'s line'); near(h(7.5, 1), 0, 1e-9); near(h(0, WALL.TOP + 1.5), 0, 1e-9);
    const slope = (h(0, WALL.TOP) - h(0, WALL.TOP - 0.1)) / 0.1; assert.ok(slope > 1.2 && slope < 1.9, `${slope}: about 55 degrees`);
    for (let a = -8; a <= 8; a += 0.31) for (let b = -1.5; b < 4; b += 0.17) assert.ok(Math.abs(h(a, b + 0.02) - h(a, b)) < 0.065 && Math.abs(h(a + 0.02, b) - h(a, b)) < 0.012);
    for (const [a, b] of [[3, 1.2], [-5, -0.4], [0, 2]]) { const [A, B] = onBend(f, ...spot(f, a, b)); near(A, a, 1e-9); near(B, b, 1e-9); }
  }
  // a berm has not changed
  const g = { kind: 'berm', h: 1, w: 1.3, R: 10, cx: 10, cz: 0, a0: Math.PI, len: 12, x: 0, z: 0 }; near(bermHeight(g, -1.3, 0), 1, 1e-12); near(bermHeight(g, 0, 0), 0.25, 1e-12);
});

test('the planks drawn lie where they are ridden, face the rider, cover the soil under them and leave no gap to it', () => {
  for (const side of [1, -1]) for (const far of [false, true]) {
    const f = wall({}, 11, side), base = (x, z) => 100 + x * 0.1 - z * 0.15, gr = featureGrid(f, far, featureProfile, featureHeight), g = woodWall(parts(), f, gr, base, far), hid = (k) => planks(f, gr.as[k], gr.ls[k] * f.w);
    let up = 0, top = 0; const P = g.pos, N = g.nrm;
    for (let i = 0; i < P.length; i += 9) { const c = [0, 1, 2].map((k) => (P[i + k] + P[i + 3 + k] + P[i + 6 + k]) / 3); top = Math.max(top, P[i + 1] - base(P[i], P[i + 2]));
      const u = [0, 1, 2].map((k) => P[i + 3 + k] - P[i + k]), v = [0, 1, 2].map((k) => P[i + 6 + k] - P[i + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], dot = n[0] * N[i] + n[1] * N[i + 1] + n[2] * N[i + 2]; assert.ok(dot > 0, 'wound the way it faces');
      const [a, b] = onBend(f, c[0], c[2]); if (N[i + 1] > 0.3 && planks(f, a, b) && g.wood[i + 2] === 1) { const over = c[1] - base(c[0], c[2]) - featureHeight(f, c[0], c[2]); if (Math.abs(over - LADDER.UP) < (far ? 0.2 : 0.06)) up++; const L = Math.hypot(c[0] - f.cx, c[2] - f.cz); assert.ok(Math.abs(a) > 4 || N[i] * (f.cx - c[0]) / L + N[i + 2] * (f.cz - c[2]) / L > 0.02, 'into the bend'); } }
    assert.ok(up >= (far ? 8 : 60), `${up} triangles of planks on the wall`); assert.ok(top < f.h + 0.5);
    // the soil stops where they begin, all the way round
    const all = featureCells(gr, 0, []).length / 6, left = featureCells(gr, 0, [], hid).length / 6, rough = featureCells(gr, 0, [], hid, coarsePick(gr)).length / 6, cols = gr.as.slice(0, gr.na).filter((a) => planks(f, a, f.w)).length, rows = [...Array(gr.nb).keys()].filter((j) => planks(f, 0, gr.ls[j * gr.na] * f.w)).length;
    assert.ok(cols > 3 && all - left >= (cols - 1) * (rows - 1 - (far ? 0 : 1)) && left > 0 && rough <= left, `${all} ${left} ${rough} ${cols} ${rows}`); near(Math.min(...[...Array(gr.nb).keys()].map((j) => Math.abs(gr.ls[j * gr.na] * f.w - WALL.FOOT))), 0, 1e-9, 'a row of the mesh runs along their foot');
  }
});

// round a bend of a real trail, hands off but for a push out toward the wall
const ride = (f, v, steer = () => 0, o = {}) => {
  const w = new TestTerrain((x, z) => 500 + z * 0.1), X = w.features = new FeatureIndex([f]), side = Math.sign(f.cx), A = f.len / 2 + 2, R = f.R;
  const pts = []; for (let s = -40; s <= 40; s += 1) { const q = Math.max(-A, Math.min(A, s)) / R * 1, e = s - Math.max(-A, Math.min(A, s)); pts.push({ x: side * (R - R * Math.cos(q)) + side * Math.sin(q) * e, z: -(R * Math.sin(q)) - Math.cos(q) * e }); }
  const line = (x, z) => { let b = null; for (let i = 1; i < pts.length; i++) { const p = pts[i - 1], q = pts[i], dx = q.x - p.x, dz = q.z - p.z, L = Math.hypot(dx, dz), t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / L / L)), cx = p.x + dx * t, cz = p.z + dz * t, d = Math.hypot(x - cx, z - cz); if (!b || d < b.dist) b = { dist: d, cx, cz, dir: { x: dx / L, z: dz / L }, s: i - 41 + t }; } return b; };
  w.surface = (x, z) => { const n = line(x, z), on = wallAt(X, x, z); return { onTrail: !!on || n.dist < 1.2, grip: on ? WALL.GRIP : 1.05, roll: 0.014, rough: 0.08, ...n, ...(on ? { wall: on } : {}) }; };
  const b = newBike(0, 0, 0, 0), p = pts[24], q = pts[25], d = { x: q.x - p.x, z: q.z - p.z }, L = Math.hypot(d.x, d.z); placeBike(w, b, p.x, p.z, Math.atan2(-d.x, -d.z)); b.v = { x: d.x / L * v, y: 0, z: d.z / L * v };
  const out = { up: 0, off: 0, got: [], crash: null, jerk: 0, air: 0 }; let yr = 0;
  for (let i = 0; i < 400; i++) { const n = line(b.p.x, b.p.z); if (n.s > f.len / 2 + 6) break; for (const e of step(w, b, { pedal: 0.5, brake: 0, steer: steer(n.s, -side), lean: 0, hop: false, trick: false, tuck: false, sprint: false, ...o }, 1 / 60)) { if (e.type === 'wall') out.got.push(e); if (e.type === 'crash') out.crash = e.why; } if (b.grounded && b.boards) out.up = Math.max(out.up, b.boards.up); if (!b.grounded) out.air++; out.off = Math.max(out.off, n.dist); out.jerk = Math.max(out.jerk, Math.abs((b.yawRate || 0) - yr)); yr = b.yawRate || 0; }
  for (let i = 0; i < 30; i++) { const e = rideWall(b, null, 1 / 60); if (e) out.got.push(e); } return out;
};
const push = (s, out) => (s > -8 && s < -5 ? out * 0.5 : 0);

test('ridden: the faster the higher it carries you, hands off; pushed out you go nearly to its top, and it holds you and is told once', () => {
  for (const side of [1, -1]) {
    let last = 0; for (const v of [6, 8, 10, 12]) { const a = ride(wall({}, 11, side), v); assert.ok(!a.crash && a.air === 0 && a.up > last + 0.05 && a.up < 2.1, `${v} m/s: ${a.up} m up`); last = a.up; assert.ok(a.off < WALL.TOP + 1.1, `held: ${a.off} m from the line`); assert.ok(a.jerk < 0.2, `smoothly: ${a.jerk}`); } assert.ok(last > WALL.TOLD[1]);
    for (const v of [6, 8, 10, 12]) {
      const a = ride(wall({}, 14, side), v, push), free = ride(wall({}, 14, side), v); assert.equal(a.crash, null); assert.equal(a.air, 0); assert.ok(a.up > 1.8 && a.up > free.up + 0.5 && a.up <= 2.3, `${v} m/s: ${a.up} m up, ${free.up} without`); assert.ok(a.off < WALL.TOP + 0.6, `${a.off} m from the line`); assert.equal(a.got.length, 1, JSON.stringify(a)); assert.ok(a.got[0].time >= 1 && a.got[0].time < 2.5); near(a.got[0].up, a.up, 0.02);
    }
    // a berm in the same bend is no wall ride
    const g = ride({ ...wall({}, 14, side), wall: undefined, low: undefined, h: 1.15, w: 1.3 }, 8, push); assert.equal(g.got.length, 0); assert.equal(g.up, 0);
  }
  // steered down off it you come down
  const d = ride(wall({}, 14), 9, (q, out) => (q > -8 && q < -5 ? out * 0.5 : q > -1 ? -out : 0)), k = ride(wall({}, 14), 9, push); assert.ok(!d.crash && (d.got[0] ? d.got[0].time : 0) < k.got[0].time - 0.1);
});

test('how it turns you: as far as its bend goes, more the higher you are up to HOLD, harder if you head over its top, and toward its centre', () => {
  const f = wall({}, 10), p = { x: -1, z: 0 }, d = { x: 0, z: -1 }, a = Math.asin(0.3), o = { x: -0.3, z: -Math.cos(a) }; near(turned({ f, b: 1, up: WALL.HOLD }, p, d, 9), 9 / 11, 1e-9); near(turned({ f, b: 1, up: WALL.HOLD / 2 }, p, d, 9), 4.5 / 11, 1e-9); assert.ok(turned({ f, b: 1, up: 1 }, p, { x: 0, z: 1 }, 9) < 0, 'ridden the other way: to the left');
  near(turned({ f, b: 1, up: 1 }, p, o, 9), 9 / 11 + WALL.BACK * (0.3 - WALL.OUT), 1e-9); near(turned({ f, b: 1, up: 1 }, p, { x: 0.3, z: o.z }, 9), 9 / 11, 1e-9, 'coming down it');
});

test('a ride counts from so long and so high on, survives a hop, and a crash ends it', () => {
  const b = { crashed: 0, wall: null }, on = (up) => ({ up }), run = (L) => { let got = null; for (const [w, t] of L) for (let i = 0; i < Math.round(t * 60); i++) got = rideWall(b, w, 1 / 60) || got; return got; };
  const g = run([[on(0.6), 0.3], [on(1.7), 0.5], [null, 0.1], [on(1.1), 0.2], [null, 0.4]]); assert.equal(g.type, 'wall'); near(g.time, 1, 0.02); near(g.up, 1.7, 1e-9); assert.equal(b.wall, null);
  assert.equal(run([[on(0.8), 1.5], [null, 0.4]]), null, 'too low'); assert.equal(run([[on(2), 0.3], [null, 0.4]]), null, 'too short'); run([[on(2), 1]]); b.crashed = 1; assert.equal(run([[null, 0.5]]), null); b.crashed = 0; assert.equal(run([[null, 0.5]]), null);
});

test('found under the tyres and ahead, on which side; the page knows it as its ground does', () => {
  const f = wall(), I = new FeatureIndex([f]); assert.equal(wallAt(I, ...spot(f, 0, 0)), null, 'the dirt below the planks'); const a = wallAt(I, ...spot(f, 2, 1.5)); near(a.b, 1.5, 1e-9); near(a.up, featureHeight(f, ...spot(f, 2, 1.5)), 1e-9); assert.equal(wallAt(I, ...spot(f, 0, 2.2)), null); assert.equal(wallAt(I, ...spot(f, 7, 1.5)), null); assert.equal(wallAt(null, 0, 0), null);
  const go = (z, dz, g = f) => wallAhead(new FeatureIndex([g]), { x: 0, z }, { x: 0, z: dz }, AHEAD); assert.equal(go(30, -1).right, false); assert.equal(go(-30, 1).right, true); assert.equal(go(30, -1, wall({}, 10, -1)).right, true); assert.equal(go(30, 1), null); assert.equal(go(60, -1), null);
  const w = { features: I }; near(World.prototype.wall.call(w, ...spot(f, 2, 1.5)).up, a.up, 1e-9); assert.ok(World.prototype.onWood.call({ ...w, wall: World.prototype.wall, bridges: { on: () => false } }, ...spot(f, 2, 1.5)));
});

test('told, counted and sent: its points, its medals, and five numbers an older game leaves alone', () => {
  const ev = { type: 'wall', time: 1.4, up: 1.6, quality: 'clean' }; assert.deepEqual(describeLanding(ev), ['Wall ride']); assert.equal(trickWords(ev), 'Wall ride 1.4 s'); assert.equal(trickPoints(ev), TRICKS.POINTS.wall + 140); assert.equal(trickPoints({ ...ev, link: 2 }), Math.round(290 * 1.5 / 10) * 10); assert.ok(worthTelling(ev));
  const k = packTrick(ev); assert.deepEqual(k, [0, 0, 512, 14, 1]); const u = unpackTrick(k, 2); assert.equal(trickWords(u), 'Wall ride 1.4 s'); assert.equal(trickPoints(u), trickPoints({ ...ev, link: 2 })); assert.ok(k[2] > 511, 'older games take nothing over 511');
  for (const bad of [[1, 0, 512, 14, 1], [0, 1, 512, 14, 1], [0, 0, 512, 2, 1], [0, 0, 513, 14, 1]]) assert.equal(unpackTrick(bad), null, `${bad}`);
  const p = new Progress({ getItem: () => null, setItem: () => {} }); const got = p.wall({ ...ev, link: 3 }); assert.equal(p.stats.walls, 1); assert.equal(p.stats.bigLine, 4); assert.ok(p.unlocked.wall1 && !p.unlocked.wall2, JSON.stringify(got)); assert.ok(BOOK.some((b) => b.stat === 'walls'));
});
