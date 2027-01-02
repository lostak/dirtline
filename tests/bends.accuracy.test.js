// Trails in curves (src/bends.js): through the map's own points, on across a joint, straight where the map is straight.
import { readFile, readdir } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import assert from 'node:assert/strict';
import { bend, bendAll, radiusAt, relax, tight, turn, BEND } from '../src/bends.js';
import { parseArea, polyLen } from '../src/trails.js';
import { mergeRoutes } from '../src/runs.js';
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
      assert.ok(Math.abs(t.len - polyLen(t.pts)) < 1e-6); for (const p of R) { const o = off(p, t.pts); assert.ok(o < 1.1 + (t.kind === 'mtb' ? BEND.SHIFT : 0), `${t.id} ${o}`); far += o > 0.6; }
      for (const p of t.pts) assert.ok(off(p, R) < 2.2 + (t.kind === 'mtb' ? BEND.SHIFT / 2 : 0), `${t.id} ${off(p, R)}`);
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

test('a hairpin is as round as a bike can turn: its ends, and what lies further off, stay where they were', () => {
  const pin = () => P([0, 0], [20, -0.8], [40, -1.2], [42, 0], [40, 1.2], [20, 0.8], [0, 0.4]), lay = (pts, kind, ...more) => { const t = [{ id: 'a', kind, pts }, ...more]; bendAll(t); return t[0].pts; }, before = lay(pin(), 'hike'), after = lay(pin(), 'mtb');
  assert.ok(tight(before).length === 1 && !tight(after).length, `${JSON.stringify(tight(after))}`); assert.deepEqual([after[0], after[after.length - 1]], [before[0], before[before.length - 1]]);
  for (const p of after) { assert.ok(off(p, before) < BEND.SHIFT); if (p.x < 28) assert.ok(off(p, before) < 0.02, `${p.x}`); } assert.ok(Math.abs(polyLen(after) / polyLen(before) - 1) < 0.02);
  // wider than it was, out to both sides alike
  const z = after.map((p) => p.z); assert.ok(Math.max(...z) - Math.min(...z) > 3.6 && Math.abs(Math.max(...z) - 0.2 + Math.min(...z)) < 0.5, `${Math.min(...z)} ${Math.max(...z)}`);
  // a bend a bike can turn is not touched, nor one without room: another trail close by stays as far off as it was
  const wide = () => P([0, 0], [20, 0], [26, 3], [26, 9], [20, 12], [0, 12]); assert.deepEqual(lay(wide(), 'mtb'), lay(wide(), 'hike'));
  const by = (d) => ({ id: 'b', kind: 'hike', pts: P([20, d], [60, d]) }), near = (L, d) => Math.min(...L.map((p) => Math.abs(p.z - d))), tightly = lay(pin(), 'mtb', by(2.2)); assert.ok(near(tightly, 2.2) >= Math.min(BEND.ROOM, near(before, 2.2)) - 0.02, `${near(tightly, 2.2)}`);
  // a trail that joins in the bend still does
  const tip = before.reduce((a, b) => (b.x > a.x ? b : a)), joined = lay(pin(), 'mtb', { id: 'c', kind: 'mtb', pts: [{ ...tip }, { x: 80, z: 5 }] }); assert.ok(off(tip, joined) < 0.35, `${off(tip, joined)}`);
});
test('relax: no point moves that is held, the spacing stays, the radius comes', () => {
  const G = []; for (let i = 0; i <= 15; i++) G.push({ x: i * 0.6, z: 0 }); for (let i = 1; i <= 6; i++) G.push({ x: 9 + Math.sin(i / 7 * Math.PI) * 1.35, z: 1.35 - Math.cos(i / 7 * Math.PI) * 1.35 }); for (let i = 0; i <= 15; i++) G.push({ x: 9 - i * 0.6, z: 2.7 });
  const H = G.map((_, i) => i < 2 || i > G.length - 3), W = relax(G, 2.6, H); H.forEach((h, i) => { if (h) assert.ok(hyp(G[i], W[i]) < 1e-9); }); for (let i = 1; i < W.length; i++) assert.ok(Math.abs(hyp(W[i], W[i - 1]) / hyp(G[i], G[i - 1]) - 1) < 0.06); assert.ok(Math.min(...G.map((_, i) => radiusAt(G, i))) < 1.5); assert.ok(Math.min(...W.map((_, i) => radiusAt(W, i))) > 2.3);
});
test('every park: nine in ten of the hairpins no bike could turn are wide enough, in no time', async () => {
  const dir = new URL('../data/trails/', import.meta.url), was = BEND.ROUND; let a = 0, b = 0, ms = 0, parks = 0; for (const f of (await readdir(dir)).filter((n) => /^[a-z0-9]+\.json$/.test(n))) {
    parks++; const d = unpackPark(JSON.parse(await readFile(new URL(f, dir)))), F = makeFrame(d.lat, d.lon), run = (R) => { BEND.ROUND = R; const t0 = performance.now(), T = parseArea(d.elements, F).trails; ms += (performance.now() - t0) * (R.length ? 1 : -1); return T; }; let A, B; try { A = run([]); B = run(was); } finally { BEND.ROUND = was; }
    A.forEach((t, i) => { const u = B[i]; assert.ok(hyp(t.pts[0], u.pts[0]) < 1e-9 && hyp(t.pts[t.pts.length - 1], u.pts[u.pts.length - 1]) < 1e-9); if (t.kind !== 'mtb') { assert.equal(u.len, t.len); return; } assert.ok(Math.abs(u.len - t.len) < Math.max(0.03 * t.len, 2.5), `${f} ${t.id} ${t.len} -> ${u.len}`); a += tight(t.pts).length; b += tight(u.pts).length; });
  }
  assert.ok(a > 6000 && b < a * 0.1, `${a} -> ${b}`); assert.ok(ms < parks * 150, `${ms} ms at ${parks} parks`);
});
test('two pieces of one trail that meet in a hairpin go round it together, and meet where they did; so does a trail another joins there', () => {
  const two = (...more) => { const a = { id: 'a', kind: 'mtb', name: 'Long way down', pts: P([0, 0], [20, -0.8], [40, -1.2], [42, 0]) }, b = { id: 'b', kind: 'mtb', name: 'Long way down', pts: P([0, 0.4], [20, 0.8], [40, 1.2], [42, 0]) }; bendAll([a, b, ...more]); return [a.pts, b.pts]; };
  const whole = ([a, b]) => a.concat(b.slice(0, -1).reverse()), worst = (L) => { const was = BEND.TIGHT; BEND.TIGHT = 1.7; const n = tight(L).length; BEND.TIGHT = was; return n; };
  const hike = [P([0, 0], [20, -0.8], [40, -1.2], [42, 0]), P([0, 0.4], [20, 0.8], [40, 1.2], [42, 0])].map((pts, i) => ({ id: `h${i}`, kind: 'hike', pts })); bendAll(hike); assert.equal(worst(whole(hike.map((t) => t.pts))), 1, 'a hairpin on the map');
  for (const more of [[], [{ id: 'c', kind: 'mtb', name: 'Another', pts: P([42, 0], [60, 3], [80, 5]) }]]) {
    const L = two(...more); assert.equal(worst(whole(L)), 0); for (const Q of L) { assert.ok(hyp(Q[Q.length - 1], { x: 42, z: 0 }) < 1e-9); assert.ok(kink(Q) < 40 * deg, `${kink(Q) / deg}`); } assert.deepEqual(L[0][0], { x: 0, z: 0 }); assert.deepEqual(L[1][0], { x: 0, z: 0.4 });
    for (const p of whole(L)) { assert.ok(off(p, whole(hike.map((t) => t.pts))) < BEND.SHIFT + 0.01); if (p.x < 22) assert.ok(off(p, whole(hike.map((t) => t.pts))) < 0.02); }
  }
  // two trails that only share an end, with a third there, are nobody's hairpin
  const x = [{ id: 'a', kind: 'mtb', name: 'One', pts: P([0, 0], [20, -0.8], [42, 0]) }, { id: 'b', kind: 'mtb', name: 'Two', pts: P([0, 0.4], [20, 0.8], [42, 0]) }, { id: 'c', kind: 'mtb', name: 'Three', pts: P([42, 0], [60, 3]) }], alone = bend(x[0].pts); bendAll(x); assert.deepEqual(x[0].pts, alone);
});
test('every park: of the corners left in whole trails that no bike can turn, three in five are gone', async () => {
  const dir = new URL('../data/trails/', import.meta.url), was = BEND.TIGHT; let n = 0; for (const f of (await readdir(dir)).filter((n) => /^[a-z0-9]+\.json$/.test(n))) {
    const d = unpackPark(JSON.parse(await readFile(new URL(f, dir)))), A = parseArea(d.elements, makeFrame(d.lat, d.lon)); BEND.TIGHT = 1.6; try { for (const r of mergeRoutes(A.trails, 4, A.lifts)) { assert.ok(r.pts.every((p) => Number.isFinite(p.x + p.z))); if (r.kind === 'mtb') n += tight(r.pts).length; } } finally { BEND.TIGHT = was; }
  }
  assert.ok(n < 262, `${n} (540 before pieces that meet were rounded together, at the 58 parks of then; now 210 there, and 33 at the 19 since)`);
});
