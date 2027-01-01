// Trails in curves (src/bends.js): through the map's own points, on across a joint, straight where the map is straight.
import { readFile, readdir } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import assert from 'node:assert/strict';
import { bend, bendAll, turn, BEND } from '../src/bends.js';
import { parseArea, polyLen } from '../src/trails.js';
import { makeFrame, closestOnSeg, unpackPark } from '../src/geo.js';

const P = (...a) => a.map(([x, z]) => ({ x, z })), hyp = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const off = (p, L) => { let d = Infinity; for (let i = 1; i < L.length; i++) d = Math.min(d, closestOnSeg(p.x, p.z, L[i - 1].x, L[i - 1].z, L[i].x, L[i].z).d2); return Math.sqrt(d); };
const kink = (L) => { let m = 0; for (let i = 1; i < L.length - 1; i++) m = Math.max(m, turn(L[i - 1], L[i], L[i + 1])); return m; };
const deg = Math.PI / 180;

test('turn: the angle a line turns by, either way round', () => {
  assert.ok(Math.abs(turn({ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 2, z: 0 })) < 1e-12);
  for (const s of [1, -1]) assert.ok(Math.abs(turn({ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: s }) - Math.PI / 2) < 1e-12);
});

test('points taken from a circle give the circle back', () => {
  const R = 14, ring = Array.from({ length: 9 }, (_, i) => ({ x: R * Math.cos(i * 25 * deg), z: R * Math.sin(i * 25 * deg) })), out = bend(ring);
  for (const p of ring) assert.ok(off(p, out) < 1e-9, 'every point of the map is on it');
  for (const p of out.filter((q) => hyp(q, ring[0]) > 7 && hyp(q, ring[8]) > 7)) assert.ok(Math.abs(Math.hypot(p.x, p.z) - R) < 0.06, `${Math.hypot(p.x, p.z)}`);
  assert.ok(kink(ring) > 24 * deg && kink(out) < 13 * deg, `${kink(out) / deg}`); assert.ok(out.length < ring.length * 4);
});

test('straight stays straight, and costs no points', () => {
  const s = P([0, 0], [10, 0], [22, 0], [90, 0]); assert.ok(bend(s).every((p) => p.z === 0)); assert.ok(bend(s).length <= s.length + 2);
  assert.deepEqual(bend(P([0, 0], [5, 5])), P([0, 0], [5, 5]));
  // a long straight between two bends is a straight in its middle
  const L = bend(P([0, 0], [10, 10], [110, 10], [120, 0])); for (const p of L) if (p.x > 10 + BEND.ARM && p.x < 110 - BEND.ARM) assert.ok(Math.abs(p.z - 10) < 0.05, `${p.z}`);
});

test('a sharp corner is cut by little more than half a metre, a hairpin makes no loop, a doubled point no hole', () => {
  const c = P([0, 0], [12, 0], [12, 12]), o = bend(c); assert.ok(off(c[1], o) < 0.65 && off(c[1], o) > 0.05); assert.ok(kink(o) < 40 * deg); for (const p of o) assert.ok(off(p, c) < 0.9);
  const h = bend(P([0, 0], [15, 0], [17, 1.5], [15, 3], [0, 3])); for (const p of h) assert.ok(p.x < 17.4 && p.z > -0.5 && p.z < 3.5); let back = 0; for (let i = 1; i < h.length; i++) if (h[i].z < h[i - 1].z - 0.02) back++; assert.ok(back < h.length / 2);
  for (const p of bend(P([0, 0], [8, 1], [8, 1], [15, 6]))) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z));
});

test('two ways that meet end to end are one line: no corner at the joint; a fork leaves each as it came', () => {
  const a = { pts: P([0, 0], [10, 0], [20, 3]) }, b = { pts: P([34, 20], [28, 10], [20, 3]) };   // (the second drawn the other way round)
  bendAll([a, b]); const e = a.pts.length - 1, f = b.pts.length - 1; assert.deepEqual(a.pts[e], { x: 20, z: 3 }); assert.deepEqual(b.pts[f], { x: 20, z: 3 });
  assert.ok(turn(a.pts[e - 1], a.pts[e], b.pts[f - 1]) < 12 * deg, `${turn(a.pts[e - 1], a.pts[e], b.pts[f - 1]) / deg}`);
  const three = [P([0, 0], [10, 0], [20, 3]), P([20, 3], [28, 10], [34, 20]), P([20, 3], [30, 0], [40, 0])].map((pts) => ({ pts })), alone = bend(three[0].pts); bendAll(three); assert.deepEqual(three[0].pts, alone);
  const ring = { pts: P([0, 0], [10, 0], [10, 10], [0, 10], [0, 0]) }; bendAll([ring]); assert.ok(turn(ring.pts[ring.pts.length - 2], ring.pts[0], ring.pts[1]) < 40 * deg, 'a loop closes round');
});

test('the parks: every trail keeps its ends, its way and its length; hard corners go', async () => {
  for (const n of ['whistler', 'bigsky']) {
    const j = JSON.parse(gunzipSync(await readFile(new URL(`./fixtures/${n}.json.gz`, import.meta.url)))), f = makeFrame(j.lat, j.lon), raw = new Map(j.elements.filter((e) => e.type === 'way').map((e) => [`way/${e.id}`, e.geometry.map((g) => f.toLocal(g.lat, g.lon))])), { trails, lifts } = parseArea(j.elements, f);
    let far = 0, was = 0, now = 0, wasPts = 0, pts = 0, a = 0, b = 0; const corners = (L) => { let k = 0; for (let i = 1; i < L.length - 1; i++) if (turn(L[i - 1], L[i], L[i + 1]) > 25 * deg) k++; return k; };
    for (const t of trails) {
      const R = raw.get(t.id); if (!R) continue; assert.ok(hyp(R[0], t.pts[0]) < 1e-9 && hyp(R[R.length - 1], t.pts[t.pts.length - 1]) < 1e-9, t.id);
      assert.ok(Math.abs(t.len - polyLen(t.pts)) < 1e-6); for (const p of R) { const o = off(p, t.pts); assert.ok(o < 1.1, `${t.id} ${o}`); far += o > 0.6; }
      for (const p of t.pts) assert.ok(off(p, R) < 2.2, `${t.id} ${off(p, R)}`);
      was += polyLen(R); now += t.len; wasPts += R.length; pts += t.pts.length; if (t.kind === 'mtb') { a += corners(R); b += corners(t.pts); }
    }
    assert.ok(Math.abs(now / was - 1) < 0.01, `${was} ${now}`); assert.ok(far < wasPts * 0.02, `${far} of ${wasPts}`); assert.ok(b < a * 0.35, `${n}: ${a} -> ${b}`); assert.ok(pts < wasPts * 4.5, `${wasPts} -> ${pts}`);
    for (const l of lifts) assert.equal(l.pts.length, raw.get(l.id).length, 'a cable is straight');
  }
});
test('a path that goes out and straight back on itself keeps its tip, and every trail of every park is a line of real points', async () => {
  const P = bend([{ x: 0, z: 0 }, { x: 10, z: 4 }, { x: 0, z: 0 }, { x: -8, z: -6 }, { x: -12, z: -6 }]); assert.ok(P.every((p) => Number.isFinite(p.x + p.z))); assert.ok(P.some((p) => hyp(p, { x: 10, z: 4 }) < 0.01), 'the tip'); assert.ok(polyLen(P) > 20);
  const dir = new URL('../data/trails/', import.meta.url); for (const f of (await readdir(dir)).filter((n) => /^[a-z0-9]+\.json$/.test(n))) { const d = unpackPark(JSON.parse(await readFile(new URL(f, dir)))); for (const t of parseArea(d.elements, makeFrame(d.lat, d.lon)).trails) assert.ok(t.len > 0 && t.pts.every((p) => Number.isFinite(p.x + p.z)), `${f} ${t.id}`); }
});
