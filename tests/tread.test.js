// The tread: trails are benched into the hillside (src/trails.js treadHeight / TreadIndex), so a rider on a
// side slope rides a level, slightly outsloped tread with a worn rut, and the shoulders meet the natural
// ground. Checked against hand-worked numbers on planar slopes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { treadHeight, treadAt, TreadIndex, TREAD } from '../src/trails.js';
import { TestTerrain } from '../src/terrain.js';

const close = (a, b, e, msg) => assert.ok(Math.abs(a - b) <= e, `${msg}: ${a} vs ${b}`);
// a trail running north-south (along z) through x = 0; ground rises toward +x with slope g
const line = (kind = 'mtb', width = 1.3) => ({ id: 'way/1', kind, width, pts: [{ x: 0, z: -60 }, { x: 0, z: 60 }] });
const slope = (g) => (x) => 100 + g * x;

test('a 30% side slope: the tread levels to a 4% outslope, raised on the downhill side only', () => {
  const ground = (x, z) => slope(0.3)(x);
  const half = 0.65, rut = TREAD.RUT.mtb, a = { x: 0, z: -60 }, b = { x: 0, z: 60 };
  const h = (x) => treadHeight(ground, a, b, half, rut, x, 0);
  // edges (no rut there): 4% across 1.3 m
  close(h(half) - h(-half), 0.04 * 1.3, 1e-9, 'edge-to-edge drop is the outslope');
  // the uphill edge sits on the natural ground, the downhill edge is built up by (0.30 - 0.04) * 0.65 * 2
  close(h(half), ground(half, 0), 1e-9, 'uphill edge flush with the hillside');
  close(h(-half) - ground(-half, 0), (0.3 - 0.04) * 2 * half, 1e-9, 'fill on the downhill edge');
  // the rut: centre lower than the tread plane by RUT
  close((h(half) + h(-half)) / 2 - h(0), rut, 1e-9, 'rut depth at the centre');
  // never under the natural hillside across the tread, outside the rut's own depth
  for (let x = -half; x <= half; x += 0.05) assert.ok(h(x) >= ground(x, 0) - rut - 1e-9, `tread under the hill at ${x}`);
  // beyond the shoulder: untouched
  assert.equal(h(half + TREAD.SH + 0.01), ground(half + TREAD.SH + 0.01, 0));
  close(h(half + TREAD.SH - 1e-6), ground(half + TREAD.SH, 0), 1e-4, 'shoulder ends on the natural ground');
});

test('a 100% sidehill: fill stops at LMAX and the tread keeps the rest of the cross-slope', () => {
  const ground = (x) => slope(1.0)(x), half = 0.65, a = { x: 0, z: -60 }, b = { x: 0, z: 60 };
  const h = (x) => treadHeight(ground, a, b, half, 0, x, 0);
  close(h(-half) - ground(-half), 2 * TREAD.LMAX, 1e-9, 'fill capped');
  close((h(half) - h(-half)) / (2 * half), 1 - TREAD.LMAX / half, 1e-9, 'remaining cross-slope');
});

test('flat ground: only the rut, edges stay on the ground', () => {
  const ground = () => 50, a = { x: 0, z: -60 }, b = { x: 0, z: 60 };
  const h = (x, z = 0) => treadHeight(ground, a, b, 1.5, 0.05, x, z);
  close(h(0), 49.95, 1e-9, 'centre'); close(h(1.5), 50, 1e-9, 'edge'); close(h(2.2), 50, 1e-9, 'shoulder');
  // past the end of the trail the rut fades out over one shoulder width
  close(h(0, 60 + TREAD.SH / 2), 50 - 0.05 * 0.5, 1e-9, 'half-way out of the end'); close(h(0, 60 + TREAD.SH), 50, 1e-9, 'gone');
});

test('continuous across the tread, the shoulders and where two trails cross', () => {
  const g = (x, z) => 100 + 0.35 * x + 0.12 * z + 0.4 * Math.sin(x * 0.2) * Math.cos(z * 0.13);
  const trails = [line(), { id: 'way/2', kind: 'path', width: 1.3, pts: [{ x: -40, z: -30 }, { x: 40, z: 25 }] }, { id: 'way/3', kind: 'track', width: 3, pts: [{ x: -50, z: 10 }, { x: 0, z: 12 }, { x: 30, z: 40 }] }];
  const idx = new TreadIndex(trails);
  // a step: the height changing more over 1 mm than the steepest real slope here allows (fill 1:1)
  let worst = 0;
  for (let z = -20; z <= 30; z += 0.25) {
    let prev = idx.height(g, -6, z);
    for (let x = -6 + 0.001; x <= 6; x += 0.001) { const v = idx.height(g, x, z); worst = Math.max(worst, Math.abs(v - prev)); prev = v; }
  }
  assert.ok(worst < 0.003, `largest change over 1 mm of travel: ${worst} m`);
});

test('TreadIndex gives the same height as checking every segment', () => {
  const g = (x, z) => 20 + 0.5 * x - 0.2 * z;
  const trails = [line(), { id: 'way/4', kind: 'mtb', width: 1.3, pts: [{ x: -30, z: -30 }, { x: -5, z: -2 }, { x: 4, z: 2 }, { x: 60, z: 50 }] }, { id: 'r', kind: 'run', width: 6, pts: [{ x: -50, z: 0 }, { x: 50, z: 0 }] }];
  const idx = new TreadIndex(trails);
  const brute = (x, z) => {
    let h = g(x, z), r = 0; const o = {};
    for (const t of trails) { if (t.kind === 'run') continue; for (let i = 1; i < t.pts.length; i++) if (treadAt(g, t.pts[i - 1], t.pts[i], t.width / 2, TREAD.RUT[t.kind] ?? 0, x, z, o)) { h = Math.max(h, o.h); r = Math.max(r, o.r); } }
    return h - r;
  };
  let n = 0;
  for (let x = -40; x <= 40; x += 0.73) for (let z = -40; z <= 40; z += 0.61) { close(idx.height(g, x, z), brute(x, z), 1e-9, `at ${x},${z}`); n++; }
  assert.ok(n > 10000);
  // ski runs are not benched
  close(idx.height(g, 20, 0), g(20, 0), 0, 'ski run untouched');
});

test('physics rides the tread: Terrain.height and the surface normal across a benched sidehill', () => {
  const T = new TestTerrain((x) => slope(0.4)(x));
  const raw = T.normal(0, 0);
  T.tread = new TreadIndex([line()]);
  const n = T.normal(0, 5);
  // the natural hillside tips the bike 22° toward the valley; the tread a couple of degrees at most
  assert.ok(Math.abs(raw.x) > 0.35, `hillside normal ${raw.x}`);
  assert.ok(Math.abs(n.x) < 0.09, `tread normal ${n.x}`);
  // height() is the tread, base() the same without jumps, ground() the untouched DEM
  close(T.height(0, 0), T.base(0, 0), 0, 'no features: height = base');
  assert.ok(T.base(-0.6, 0) > T.ground(-0.6, 0) + 0.3, 'built up on the downhill side');
});
