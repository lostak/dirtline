// Riding that flows: nobody is stuck on a ramp or on what was built for another trail, and trail assist turns the bike without a jerk.
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ASSIST, newBike, placeBike, step, WALK } from '../src/bike.js';
import { blocking, featureHeight, FeatureIndex, parseArea, planFeatures, TrailIndex } from '../src/trails.js';
import { bend } from '../src/bends.js';
import { prepareArea, resample } from '../src/world.js';
import { makeFrame } from '../src/geo.js';

const NONE = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false }, dt = 1 / 60;
// ground by a height function, a trail on it or none
const land = (h, index = null) => ({ height: h, ground: h, has: () => true, normal: (x, z) => { const e = 0.3, a = h(x + e, z) - h(x - e, z), b = h(x, z + e) - h(x, z - e), l = Math.hypot(a, 2 * e, b); return { x: -a / l, y: 2 * e / l, z: -b / l }; },
  surface: (x, z) => { const n = index && index.nearest(x, z, 6); return n ? { onTrail: n.dist < 1.2, grip: 1, roll: 0.012, dir: n.dir, dist: n.dist, cx: n.x, cz: n.z } : { onTrail: false, grip: 1, roll: 0.012, dir: null, dist: 99 }; } });
const go = (w, b, inp, secs, each) => { for (let i = 0; i < secs * 60; i++) { step(w, b, { ...NONE, ...(typeof inp === 'function' ? inp(i * dt) : inp) }, dt); if (each) each(b, i * dt); } };

test('out of speed on a take-off ramp you push the bike up it at a walk; without a push it stays put; on the flat nothing changes', () => {
  for (const deg of [15, 30, 42]) {
    const k = Math.tan(deg * Math.PI / 180), w = land((x, z) => -z * k), b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0);   // (north is up the hill)
    go(w, b, { pedal: 1 }, 1); const y1 = b.p.y; go(w, b, { pedal: 1 }, 3); const v = Math.hypot(b.v.x, b.v.y, b.v.z); assert.ok(v > WALK.V * 0.5, `${deg}: ${v} m/s`); assert.ok(b.p.y > y1 + 0.5, `${deg}: up ${b.p.y - y1}`); if (deg > 25) assert.ok(v < WALK.V * 1.3, `a walk: ${v}`);
    const c = newBike(0, 0, 0, 0); placeBike(w, c, 0, 0, 0); go(w, c, {}, 3); if (deg <= 30) assert.ok(Math.abs(c.p.z) < 0.3, `${deg}: ${c.p.z}`);
  }
  const w = land(() => 0), b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0); go(w, b, { pedal: 1 }, 0.25); assert.ok(b.speed < 0.75, `no push on the flat: ${b.speed}`);
});

test('the way a trail goes turns evenly along it, and in its stretches\' middles it is theirs', () => {
  const pts = Array.from({ length: 8 }, (_, i) => ({ x: 20 * Math.sin(i * 0.25), z: -20 * Math.cos(i * 0.25) })), I = new TrailIndex([{ id: 'a', kind: 'mtb', width: 1.3, pts }]); let was = null, most = 0;
  for (let a = 0.05; a < 1.7; a += 0.005) { const d = I.nearest(20 * Math.sin(a), -20 * Math.cos(a), 5).dir, y = Math.atan2(d.x, -d.z); assert.ok(Math.abs(Math.hypot(d.x, d.z) - 1) < 1e-9); if (was != null) most = Math.max(most, Math.abs(Math.atan2(Math.sin(y - was), Math.cos(y - was)))); was = y; if (a > 0.2 && a < 1.5) assert.ok(Math.abs(Math.sin(y - (a + Math.PI / 2))) < 0.06, `${y} at ${a}`); }
  assert.ok(most < 0.02, `${most} rad in 10 cm`); const m = I.nearest((pts[2].x + pts[3].x) / 2, (pts[2].z + pts[3].z) / 2, 5), L = Math.hypot(pts[3].x - pts[2].x, pts[3].z - pts[2].z); assert.ok(Math.abs(m.dir.x - (pts[3].x - pts[2].x) / L) < 1e-6);
});

test('trail assist takes you round a bend by itself, and comes and goes with your hands without a jerk', () => {
  const R = 30, pts = bend([{ x: 0, z: 40 }, { x: 0, z: 20 }, ...Array.from({ length: 7 }, (_, i) => ({ x: R - R * Math.cos(i * 0.25), z: -R * Math.sin(i * 0.25) }))]), I = new TrailIndex([{ id: 'a', kind: 'mtb', width: 1.3, pts }]), w = land(() => 0, I), b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 30, 0); b.v.z = -6;
  let was = null, most = 0, off = 0; go(w, b, { pedal: 0.4 }, 9, (q) => { if (was != null) most = Math.max(most, Math.abs(q.yawRate - was) / dt); was = q.yawRate; const n = I.nearest(q.p.x, q.p.z, 9); off = Math.max(off, n ? n.dist : 9); if (q.p.x > 24) was = null; });
  assert.ok(off < 2.2, `${off} m off the line`); assert.ok(most < 6, `${most} rad/s²`);
  // on a straight trail, off its direction: your hands turn slowly from nothing to more than it gives way to, and back
  const S = land(() => 0, new TrailIndex([{ id: 's', kind: 'mtb', width: 1.3, pts: [{ x: 0, z: 100 }, { x: 0, z: -400 }] }])), c = newBike(0, 0, 0, 0); placeBike(S, c, 0, 90, 0.3); c.v.x = -Math.sin(0.3) * 7; c.v.z = -Math.cos(0.3) * 7; let r0 = null, jump = 0;
  go(S, c, (t) => ({ pedal: 0.5, steer: 0.5 * Math.sin(t * 2.5) }), 6, (q) => { if (r0 != null) jump = Math.max(jump, Math.abs(q.yawRate - r0) / dt); r0 = q.yawRate; }); assert.ok(jump < 9, `${jump} rad/s²`); assert.ok(ASSIST.GIVE[0] < ASSIST.GIVE[1]);
});

const line = (id, pts, more = {}) => { const t = { id, kind: 'mtb', pts, width: 1.3, ...more }; t.samples = resample(pts, 1.5); let s = 0; t.samples.forEach((p, i) => { if (i) s += Math.hypot(p.x - t.samples[i - 1].x, p.z - t.samples[i - 1].z); p.s = s; }); return t; };
test('what stands in another trail\'s way is not built: from the side, or where it starts; along its own trail, and beside others, it is', () => {
  const jump = { kind: 'table', x: 0, z: 0, dx: 0, dz: -1, h: 1.5, ramp: 4, len: 11, halfW: 1.4, trail: 'a' }, own = line('a', [{ x: 0, z: 50 }, { x: 0, z: -50 }]), of = (...T) => blocking(T, new FeatureIndex([jump])).size;
  assert.equal(of(own), 0); assert.equal(of(own, line('b', [{ x: -40, z: 0 }, { x: 40, z: 0 }])), 1); assert.equal(of(own, line('b', [{ x: 0, z: 0 }, { x: 0, z: -80 }])), 1); assert.equal(of(own, line('b', [{ x: 6, z: 50 }, { x: 6, z: -50 }])), 0);
  assert.equal(of(own, line('r', [{ x: -40, z: 0 }, { x: 40, z: 0 }], { kind: 'run' })), 0, 'skiers go over the lot');
});

test('the parks: no bike trail starts on another\'s jump or climbs over one from the side, and nearly all of them are still there', async () => {
  for (const n of ['whistler', 'bigsky']) {
    const j = JSON.parse(gunzipSync(await readFile(new URL(`./fixtures/${n}.json.gz`, import.meta.url)))), area = parseArea(j.elements, makeFrame(j.lat, j.lon)); prepareArea(area); const P = area.prepared, all = planFeatures(area.trails).length;
    assert.equal(blocking(area.trails, P.features).size, 0); assert.ok(P.featureList.length > all * 0.94 && P.featureList.length < all, `${P.featureList.length} of ${all}`);
    for (const t of area.trails) if (t.kind === 'mtb') for (const f of P.features.at(t.pts[0].x, t.pts[0].z)) if (f.trail !== t.id) assert.ok(featureHeight(f, t.pts[0].x, t.pts[0].z) <= 0.121, `${t.name} starts on a ${f.kind}`);
  }
});
