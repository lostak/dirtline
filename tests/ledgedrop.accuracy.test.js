// Drops (src/drops.js): which rollers may be one, what the land makes of it, what riding off or rolling down one is like, when one counts,
// and that what is drawn is what is ridden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DROP, EDGE, LEDGE_JUMP, LEDGE_SNOW, SLIP, before, dropProfile, edgeOf, flown, lipOf, may, reach, runAt, shape } from '../src/drops.js';
import { AHEAD, FeatureIndex, belowLip, featureHeight, featureProfile, gapAhead, parseArea, planFeatures } from '../src/trails.js';
import { areaSteps } from '../src/area.js';
import { makeFrame } from '../src/geo.js';
import { newBike, placeBike, step } from '../src/bike.js';
import { Terrain, TestTerrain } from '../src/terrain.js';
import { featureGrid } from '../src/lod.js';
import { LADDER, onPlanks, planked, stakesOf, woodJump } from '../src/woodjump.js';
import { parts } from '../src/bridges.js';
import { BOOK, TRICKS, describeLanding, packTrick, trickPoints, unpackTrick } from '../src/tricks.js';
import { Progress } from '../src/progress.js';

const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`);
const roller = (o = {}) => ({ kind: 'roller', h: 0.5, len: 6, halfW: 1.1, x: 0, z: -30, dx: 0, dz: -1, trail: 't1', step: 0.5, ...o });
const SLOPES = [0.12, 0.18, 0.25, 0.33, 0.4], WISH = [0.01, 0.5, 1], all = (fn) => { for (const s of SLOPES) for (const w of WISH) fn(s, w, Object.assign(roller({ step: w }), shape(roller({ step: w }), (x, z) => z * s))); };

test('which rollers may be one: the share asked for, only on a straight, the same for everybody', () => {
  let n = 0, yes = 0, none = 0; const T = 3000, K = 9, line = (s) => ({ x: s * 0.6, z: s * 0.8 });
  for (let t = 0; t < T; t++) { const id = 'way/' + (5e7 + t * 17); let any = 0; for (let k = 0; k < K; k++) { const m = may(id, k, line); n++; assert.equal(m, may(id, k, line)); assert.ok(m >= 0 && m <= 1); if (m) { yes++; any++; } } if (!any) none++; }
  near(yes / n, DROP.TRAILS * DROP.SHARE, 0.02, 'share'); near(none / T, 1 - DROP.TRAILS + DROP.TRAILS * (1 - DROP.SHARE) ** K, 0.03, 'trails with none');
  const on = (at) => { let c = 0; for (let t = 0; t < 400; t++) if (may('w' + t, 0, at)) c++; return c; };
  assert.ok(on(line) > 140); assert.equal(on((s) => ({ x: 20 * Math.cos(s / 20), z: 20 * Math.sin(s / 20) })), 0, 'in a corner'); assert.equal(on((s) => (s < 6 ? { x: 0, z: s } : { x: 0, z: 6 })), 0, 'at the end of a trail');
});

test('in two real parks: planning them moves nothing, and each has the room it asks for', () => {
  for (const spot of ['whistler', 'bigsky']) {
    const e = JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/${spot}.json.gz`, import.meta.url)))).elements; let lat = 0, lon = 0, n = 0;
    for (const x of e) if (x.lat) { lat += x.lat; lon += x.lon; n++; } else if (x.geometry) for (const g of x.geometry) { lat += g.lat; lon += g.lon; n++; }
    const area = parseArea(e, makeFrame(lat / n, lon / n)); for (const s of areaSteps(area)) s();
    const P = area.prepared, L = P.featureList, M = L.filter((f) => f.step); assert.ok(M.length > (spot === 'whistler' ? 25 : 8), `${spot}: ${M.length}`);
    for (const f of M) {
      assert.equal(f.kind, 'roller'); assert.equal(reach(f), DROP.ROOM); for (const o of L) if (o !== f) assert.ok(Math.hypot(o.x - f.x, o.z - f.z) >= DROP.ROOM + o.len / 2, `${f.trail} by a ${o.kind}`);
      const t = area.trails.find((t) => t.id === f.trail); assert.ok(!t.build); for (const o of area.trails) if (o !== t && o.samples && o.kind !== 'run') for (const p of o.samples) assert.ok(Math.hypot(p.x - f.x, p.z - f.z) >= DROP.ROOM + DROP.CLEAR - 1e-6, `${f.trail} crossed by ${o.id}`);
      // found from anywhere within its reach
      for (const a of [-DROP.ROOM, 0, DROP.ROOM]) assert.ok(P.features.at(f.x + f.dx * a, f.z + f.dz * a).includes(f));
    }
  }
});

test('the land decides: level, too steep, humpy or climbing out below it stays a roller; the way the trail was mapped makes no difference', () => {
  const on = (g, o) => shape(roller(o), g); assert.equal(on(() => 7), null); assert.equal(on((x, z) => z * (DROP.SLOPE[0] - 0.01)), null); assert.equal(on((x, z) => z * (DROP.SLOPE[1] + 0.01)), null);
  assert.equal(on((x, z) => z * 0.25 + Math.sin(z / 2) * 1.6), null, 'humps'); assert.equal(on((x, z) => (z > -30 ? z * 0.25 : -7.5 + (-30 - z) * 0.1)), null, 'up again below it');
  all((s, w, f) => {
    const g = shape(roller({ step: w, dz: 1 }), (x, z) => z * s); for (const k of ['h', 'run', 'face', 'len', 'x', 'z', 'dx', 'dz', 'wood']) near(g[k], f[k], 1e-9, k); near(f.dz, -1, 1e-9, 'down it');
    assert.ok(f.h >= DROP.HIGH[0] - 1e-9 && f.h <= DROP.HIGH[1] + 1e-9 && f.run >= DROP.RUN[0] && f.run <= DROP.RUN[1] + 1e-9, JSON.stringify(f)); assert.ok(f.len / 2 + Math.hypot(f.x, f.z + 30) <= DROP.ROOM, 'within its reach');
    near(Math.hypot(f.x + f.dx * edgeOf(f), f.z + f.dz * edgeOf(f) + 30), 0, 1e-9, 'its edge stands where the roller stood');
  });
  let wood = 0; for (let t = 0; t < 2000; t++) wood += shape(roller({ trail: 't' + t }), (x, z) => z * 0.25).wood; near(wood / 2000, DROP.WOOD, 0.04, 'planked');
});

test('its shape: out of the ground without a kink, a run-up nearly level, its edge the highest spot, a face a tyre can roll down', () => {
  all((s, w, f) => {
    const E = edgeOf(f), at = (a) => featureProfile(f, a), slope = (a) => (at(a + 1e-4) - at(a - 1e-4)) / 2e-4; near(at(E), f.h, 1e-9); near(at(-f.len / 2), 0, 1e-9); near(at(f.len / 2), 0, 1e-9); assert.equal(at(f.len), 0); near(slope(-f.len / 2 + 0.002), 0, 0.01); near(slope(f.len / 2 - 0.002), 0, 0.02);
    for (let a = -f.len / 2; a < f.len / 2; a += 0.05) { assert.ok(at(a) <= f.h + 1e-9); if (a < E - 0.1) { assert.ok(slope(a) >= -1e-9 && slope(a) < s + 0.08, `never uphill by more than a hint: ${slope(a) - s}`); } else if (a > E + 0.1) assert.ok(-slope(a) - 1e-6 < DROP.FACE / (1 - DROP.FOOT / 2), `face ${slope(a)}`); }
    for (const h of [0.05, 0.12, f.h * 0.5, f.h]) near(at(runAt(f, h)), h, 1e-6, 'so high there'); near(belowLip(f, E), 0, 1e-9);
  });
});

test('settled once the land is in, and no sooner; once, and only where nothing is in the way', () => {
  const mk = () => roller({ x: 300, z: -300 }), T = new Terrain(makeFrame(46, 7)), f = mk(), F = T.features = new FeatureIndex([f]); assert.ok(T.whole(300, -300, 17)); F.at(300, -300); assert.equal(f.kind, 'roller'); assert.ok(f.step);
  const [px, py] = T.toPx(300, -300), tx = Math.floor(px / 256), ty = Math.floor(py / 256), H = new Float32Array(65536).map((_, i) => (256 - (i >> 8)) * 0 + (i >> 8) * 0.25 / T.pxPerM * 1); T.setTile(tx, ty, H);
  const laid = []; T.laid = (g) => laid.push(g); T.height(300, -300); assert.equal(f.kind, 'drop'); assert.equal(f.step, 0); assert.deepEqual(laid, [f]); F.at(300, -300); assert.equal(laid.length, 1);
  const g = mk(); T.fits = () => false; T.features = new FeatureIndex([g]); T.height(300, -300); assert.equal(g.kind, 'roller'); assert.equal(g.step, 0); near(g.h, 0.5, 0); near(g.len, 6, 0); assert.ok(!('run' in g)); assert.equal(laid.length, 1);
  // by a tile's edge it would go by what came first: never there
  let x = 300; while (T.whole(x, -300, DROP.ROOM + 2)) x += 1; const e = roller({ x, z: -300 }); T.fits = null; T.features = new FeatureIndex([e]); T.height(x, -300); assert.equal(e.kind, 'roller');
  // (a list that no land was given to, as in the worker)
  const w = mk(); new FeatureIndex([w]).height(300, -300); assert.ok(w.step);
});

// over one on a hillside s m down a metre, v m/s, from 2 m before it. o: { up: from below, pedal, hold: m/s it is braked to }
const NONE = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
function ride(s, wish, v, o = {}) {
  const w = new TestTerrain((x, z) => z * s + (o.rough ? 0.05 * Math.sin(z * 1.3) : 0)), f = roller({ step: wish }), F = w.features = new FeatureIndex([f]); F.at(0, -30); assert.equal(f.kind, 'drop'); w.surface = () => ({ grip: 1, roll: 0.012, onTrail: false, dir: null, dist: 99 });
  const k = o.up ? -1 : 1, b = newBike(0, 0, 0, 0), out = { f, crash: null, flown: 0, q: [], air: 0, impact: 0, through: false }; placeBike(w, b, o.x || 0, f.z + k * (f.len / 2 + 2), o.up ? Math.PI : 0); b.v = { x: 0, y: -v * s * k, z: -v * k }; let from = null;
  for (let t = 0; t < 30 && !out.through; t += 1 / 120) {
    for (const e of step(w, b, { ...NONE, pedal: o.pedal ?? 1, brake: o.hold && b.speed > o.hold ? 0.6 : 0 }, 1 / 120)) { if (e.type === 'launch') from = { ...b.p }; if (e.type === 'crash') out.crash = e.why || 'yes'; if (e.type === 'land') { out.q.push(e.quality); out.air = Math.max(out.air, e.airtime); out.impact = Math.max(out.impact, e.impact); if (from && flown(F, from, b.p) === f) out.flown++; } }
    out.through = o.up ? b.p.z > f.z + f.len / 2 + 3 : b.p.z < f.z - f.len / 2 - 25;
  }
  return out;
}
test('ridden: off it with any speed you fly, further the faster, as long as a stone would fall, and land; held back you roll down it; and from below you get up it', () => {
  for (const s of SLOPES) for (const w of WISH) {
    let was = 0; for (const v of [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]) {
      const r = ride(s, w, v), m = `slope ${s} wish ${w} ${v} m/s ${JSON.stringify(r)}`; assert.equal(r.crash, null, m); assert.ok(r.through, m); assert.equal(r.flown, 1, m); assert.ok(r.q.every((q) => q !== 'sketchy'), m); assert.ok(r.air > was - 0.03, m); was = r.air;
      // off the edge at v or a little more, as steeply as the run-up ends, down to a slope of s: 4.9 t² = h + (s - its slope) v t
      const k = r.f.h / r.f.run / (1 - DROP.TOE / 2), fall = (u) => (k * u + Math.sqrt((k * u) ** 2 + 4 * 4.905 * r.f.h)) / 9.81; assert.ok(r.air > fall(v) * 0.86 && r.air < fall(v + 3) * 1.1, `${fall(v)} ${m}`);
    }
    for (const x of [0, 1]) { const r = ride(s, w, 1.5, { pedal: 0, hold: 2, x }), m = `rolled ${s} ${w} ${JSON.stringify(r)}`; assert.equal(r.crash, null, m); assert.equal(r.flown, 0, m); assert.ok(r.through && r.air < 0.2, m); }
    for (const v of [1, 4, 8]) { const r = ride(s, w, v, { up: true }), m = `up ${s} ${w} ${v} ${JSON.stringify(r)}`; assert.equal(r.crash, null, m); assert.ok(r.through, m); assert.equal(r.flown, 0, m); }
    if (s < 0.18 || s > 0.34) continue; const r = ride(s, w, 8, { rough: true }); assert.equal(r.crash, null); assert.equal(r.flown, 1, JSON.stringify(r));
  }
});

test('the look at the ground before its edge: only there, only on the way off it, and never over it', () => {
  const f = Object.assign(roller(), shape(roller(), (x, z) => z * 0.25)), F = new FeatureIndex([f]), E = edgeOf(f), p = (a, b = 0) => ({ x: f.x - f.dz * b, z: f.z + f.dz * a }), off = { x: 0, z: -1 };
  for (let a = -f.len / 2; a < f.len / 2; a += 0.05) { const q = lipOf(F, p(a), off), is = a > E - EDGE + 1e-9 && a <= E + 1e-9; if (Math.abs(a - E) > 1e-6 && Math.abs(a - E + EDGE) > 1e-6) assert.equal(!!q, is, `${a - E}`); if (q) near((q.z - f.z) * f.dz, E - EDGE, 1e-9); }
  assert.ok(EDGE > 0.6, 'src/terrain.js normal looks 0.6 m either way'); assert.equal(lipOf(F, p(E - 0.2), { x: 0, z: 1 }), null, 'from below'); assert.equal(lipOf(F, p(E - 0.2, 2), off), null, 'beside it'); assert.equal(lipOf(null, p(0), off), null); assert.equal(lipOf(new FeatureIndex([roller()]), p(E - 0.2), off), null, 'a roller');
});

test('flown: off its edge and down beyond its face; not rolled, not beside it, not up it. You are told of one ahead', () => {
  const f = Object.assign(roller(), shape(roller(), (x, z) => z * 0.25)), F = new FeatureIndex([f]), E = edgeOf(f), p = (a, b = 0) => ({ x: -b * f.dz, z: f.z + f.dz * a }), past = f.len / 2;
  for (const [a, c, ok] of [[E, past + 1, true], [E + 0.1, past, true], [E - SLIP + 0.01, past + 9, true], [E - SLIP - 0.01, past + 1, false], [E, past - 0.2, false], [past + 1, E, false]]) assert.equal(!!flown(F, p(a), p(c)), ok, `${a} to ${c}`);
  assert.equal(flown(F, p(E, 2), p(past + 1, 2)), null, 'beside it'); assert.equal(flown(new FeatureIndex([roller()]), p(E), p(past + 1)), null, 'a roller');
  const told = []; for (let d = 60; d > -10; d -= 1) if (gapAhead(F, p(E - d), { x: 0, z: -1 }) === f) { told.push(d); near(before(f, p(E - d), { x: 0, z: -1 }), d, 1e-9); } assert.ok(told.length > 8 && Math.min(...told) >= AHEAD[0] && Math.max(...told) <= AHEAD[1], told.join(' ')); assert.equal(gapAhead(F, p(past + 20), { x: 0, z: 1 }), null, 'from below');
});

test('it is worth points, in your own count, your medals and your book, and older games still take the jump', () => {
  const ev = { airtime: 0.8, quality: 'clean', drop: true }, plain = { airtime: 0.8, quality: 'clean' }; assert.deepEqual(describeLanding(ev), ['Drop']); assert.equal(trickPoints(ev) - trickPoints(plain), TRICKS.POINTS.drop);
  assert.deepEqual(packTrick(ev), packTrick(plain)); assert.ok(unpackTrick(packTrick({ ...ev, airtime: 1 }))); assert.ok(BOOK.some((b) => b.stat === 'drops'));
  const P = new Progress({ getItem: () => null, setItem() {} }), got = P.landed({ ...ev, type: 'land', height: 1 }); assert.equal(P.stats.drops, 1); assert.ok(JSON.stringify(got).includes('drop1')); P.landed({ ...plain, type: 'land', height: 1 }); assert.equal(P.stats.drops, 1);
});

test('drawn as it is ridden, near and far, a stake by either corner of its edge, and its planks lie on the run-up', () => {
  all((s, w, f) => {
    for (const [far, tol] of [[false, 0.03], [true, 0.16]]) {
      const g = featureGrid(f, far, featureProfile, featureHeight); assert.ok([...g.hs, ...g.xs, ...g.zs, ...g.as].every(Number.isFinite)); const j = g.ls.findIndex((l) => Math.abs(l) < 1e-6) / g.na | 0, A = g.as.slice(j * g.na, (j + 1) * g.na), H = g.hs.slice(j * g.na, (j + 1) * g.na); assert.ok(A.some((a) => Math.abs(a - edgeOf(f)) < 1e-9), 'a corner right on its edge');
      for (let a = -f.len / 2; a < f.len / 2; a += 0.1) { const i = Math.max(1, A.findIndex((v) => v >= a)), t = (a - A[i - 1]) / (A[i] - A[i - 1]); near(H[i - 1] + (H[i] - H[i - 1]) * t, dropProfile(f, a), tol, `${s} at ${a.toFixed(1)} ${far ? 'far' : 'near'}`); }
    }
    const S = stakesOf(f); assert.equal(S.length, 2); for (const [a, b] of S) { assert.ok(Math.abs(b) > f.halfW + 0.1); near(featureProfile(f, a), f.h, 0.06); }
    const k = { ...f, wood: 1 }, [p, q] = planked(k), base = (x, z) => z * s, on = (a) => onPlanks(k, k.x + k.dx * a, k.z + k.dz * a, base); near(featureProfile(k, p), LADDER.FOOT, 1e-6); near(q, edgeOf(k), 1e-9); assert.ok(on(q - 0.1) && on(p + 0.1) && !on(q + 0.1) && !on(p - 0.1)); assert.equal(planked({ ...f, wood: 0 }), null);
    const g = woodJump(parts(), k, featureGrid(k, false, featureProfile, featureHeight).as.slice(0, 6), base, (x, z) => featureHeight(k, x, z, base)); assert.ok(g.pos.length > 100 && g.pos.every(Number.isFinite)); for (let i = 0; i < g.pos.length; i += 3) assert.ok((g.pos[i + 2] - k.z) * k.dz < q + 0.35, 'nothing sticks out over the edge');
  });
});

test('one plan for everybody: what the plan says of a roller never goes by what was asked first', () => {
  const pts = Array.from({ length: 200 }, (_, i) => ({ x: Math.sin(i / 60) * 30, z: -i * 10 })); let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  const plan = () => planFeatures([{ id: 'way/77', kind: 'mtb', gravity: true, diff: 2, len, pts, width: 1.4 }]); assert.deepEqual(plan(), plan());
  let n = 0; for (let i = 0; i < 30; i++) for (const f of planFeatures([{ id: 'd' + i, kind: 'mtb', gravity: true, diff: 2, len, pts, width: 1.4 }])) if (f.step) n++; assert.ok(n > 30, `${n}`);
  for (const f of planFeatures([{ id: 'way/77', kind: 'mtb', gravity: true, diff: 2, len, pts, width: 1.4, build: [1, 2, 20, 40, 0.5] }])) assert.ok(!f.step, 'a made-up map says itself what is built on it');
});

test('in winter its rock shows through: painted after the snow, kept to its face, and white where its beds hold snow', () => {
  const world = readFileSync(new URL('../src/world.js', import.meta.url), 'utf8');
  assert.ok(world.includes('${SNOW_JUMP}${LEDGE_SNOW}'), 'after the snow, or the snow covers it');
  assert.match(LEDGE_SNOW, /if \(wetP\.w > 0\.0\)/);                          // no snow, no change
  assert.match(LEDGE_JUMP, /^\s*vec3 ledgeC = vec3\(0\.0\); float ledgeK = 0\.0;/);   // declared for every jump, nothing on any but a drop
  const m = /ledgeK = on \* foot \* smoothstep\(0\.0, ([\d.]+), vLip\) \* \(1\.0 - ([\d.]+) \* smoothstep\(([\d.]+), ([\d.]+), ([\d.]+) \* rag \+ ([\d.]+) \* top \+ ([\d.]+) \* abs\(vRide\.x\)\)\)/.exec(LEDGE_JUMP);
  assert.ok(m, 'the rule for what snow slides off');
  const [, , most, lo, hi, kr, kt, kx] = m.map(Number), at = (rag, top, x) => { const q = Math.min(1, Math.max(0, (kr * rag + kt * top + kx * x - lo) / (hi - lo))); return 1 - most * q * q * (3 - 2 * q); };
  let sum = 0, n = 0; for (let r = 0.05; r < 1; r += 0.1) for (let t = 0.05; t < 1; t += 0.1) { sum += at(r, t, 0.4); n++; }
  assert.ok(sum / n > 0.5 && sum / n < 0.95, `mostly rock, some snow: ${(sum / n).toFixed(2)}`);
  assert.ok(at(0.2, 0.1, 0) > 0.99 && at(0.95, 0.95, 1) < 0.2);
});
