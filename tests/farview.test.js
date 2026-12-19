// The far view (src/farview.js): mountains out to 50-75 km in their own pass, a haze that thins with height and
// recedes smoothly once the far ring is in, and an adaptive far mesh that stays accurate where it shows and
// spends nothing under the nearer backdrop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FARV, ringSquare, farEdge, easeEdge } from '../src/farview.js';
import { makeFrame, tileAt, tileRect, lonToPx, latToPx } from '../src/geo.js';
import { buildAdaptive } from '../src/grid.js';
import { hazeAt, HAZE_EDGE, HAZE } from '../src/scene.js';
import { PEAKS, labelReach, labelFar } from '../src/peaks.js';

const lat = 50.08, lon = -122.95, frame = makeFrame(lat, lon);
const close = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;

test('ringSquare is exactly the 3x3 tiles around the centre (north is -z)', () => {
  for (const z of [FARV.Z, FARV.BZ]) {
    const c = tileAt(frame, z, 0, 0), s = ringSquare(frame, c, z);
    const nw = tileRect(frame, z, c.tx - 1, c.ty - 1), se = tileRect(frame, z, c.tx + 1, c.ty + 1);
    assert.ok(close(s.x0, nw.x0) && close(s.z0, nw.z0) && close(s.x1, se.x1) && close(s.z1, se.z1));
    assert.ok(s.x0 < 0 && s.x1 > 0 && s.z0 < 0 && s.z1 > 0, 'the rider is inside');
    const k = ringSquare(frame, c, z, 300);
    assert.ok(close(k.x0, s.x0 + 300) && close(k.z1, s.z1 - 300), 'inset shrinks every side');
  }
  // a z9 tile is ~50 km across here: the ring reaches 50 km or more in every direction from anywhere in the middle
  const f = ringSquare(frame, tileAt(frame, FARV.Z, 0, 0), FARV.Z);
  assert.ok(f.x1 - f.x0 > 3 * 49000 && f.x1 - f.x0 < 3 * 52000, `${((f.x1 - f.x0) / 3000).toFixed(1)} km a tile`);
});

test('farEdge: the haze closes just inside the ring\'s nearest outer border, within 14-70 km', () => {
  const fc = tileAt(frame, FARV.Z, 0, 0), s = ringSquare(frame, fc, FARV.Z);
  const mid = { x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2 };
  const half = Math.min(mid.x - s.x0, mid.z - s.z0);
  assert.ok(half > 74000, `${half}`);
  assert.ok(close(farEdge(frame, fc, mid.x, mid.z), Math.min(FARV.EDGE_MAX, half * FARV.EDGE_K), 1e-6), 'in the middle, ~75 km each way');
  assert.ok(farEdge(frame, fc, mid.x, mid.z) > 65000);
  // near the centre tile's west edge the west border is ~1 tile away
  const x = (s.x0 + (s.x1 - s.x0) / 3) + 500, d = x - s.x0;
  assert.ok(close(farEdge(frame, fc, x, mid.z), Math.min(FARV.EDGE_MAX, d * FARV.EDGE_K), 1e-6));
  assert.ok(farEdge(frame, fc, x, mid.z) < d, 'never past the drawn ground');
  assert.equal(farEdge(frame, fc, s.x0 + 2000, mid.z), FARV.EDGE_MIN, 'never nearer than the old edge');
  assert.equal(FARV.EDGE_MIN, HAZE_EDGE);
});

test('easeEdge: the haze edge moves smoothly, never overshoots, ~95% of the way in REVEAL seconds', () => {
  let e = 14000; const target = 60000, seen = [];
  for (let t = 0; t < FARV.REVEAL; t += 1 / 60) { e = easeEdge(e, target, 1 / 60); seen.push(e); }
  assert.ok(seen.every((v, i) => v <= target && (i === 0 || v >= seen[i - 1])), 'monotone, no overshoot');
  assert.ok(Math.max(...seen.slice(1).map((v, i) => v - seen[i])) < 1500, 'no frame jumps more than 1.5 km');
  assert.ok(close((e - 14000) / (target - 14000), 0.95, 0.01));
  assert.equal(easeEdge(30000, 60000, 0), 30000);
  assert.ok(easeEdge(60000, 14000, 0.1) < 60000, 'and back in when the far view goes');
});

// a z9 tile with a jagged range on a rolling base
const z = FARV.Z, ftx = Math.floor(lonToPx(lon, z) / 256), fty = Math.floor(latToPx(lat, z) / 256);
const H = (px, py) => 900 + 400 * Math.sin(px * 0.09) * Math.cos(py * 0.07) + 700 * Math.max(0, 1 - Math.abs(py - fty * 256 - 60 - 0.4 * (px - ftx * 256)) / 9);
const store = { fallback: 0, atPx: (px, py) => H(px, py) };
// largest |mesh - DEM| at every grid point outside `skip` (grid units), from the mesh's own triangles
function worstOutside(g, skip) {
  const n = 257, uv = g.uv, P = g.pos, nIn = g.idx.length, err = new Float64Array(n * n).fill(-1);
  for (let t = 0; t < nIn; t += 3) {
    const v = [g.idx[t], g.idx[t + 1], g.idx[t + 2]].map((k) => [uv[k * 2] * 256, uv[k * 2 + 1] * 256, P[k * 3 + 1]]);
    const x0 = Math.floor(Math.min(...v.map((p) => p[0]))), x1 = Math.ceil(Math.max(...v.map((p) => p[0])));
    const y0 = Math.floor(Math.min(...v.map((p) => p[1]))), y1 = Math.ceil(Math.max(...v.map((p) => p[1])));
    const [[ax, ay, ah], [bx, by, bh], [cx, cy, ch]] = v, D = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(D) < 1e-9) continue;   // a skirt quad (vertical): not ground
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const l1 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / D, l2 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / D, l3 = 1 - l1 - l2;
      if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
      err[y * n + x] = Math.max(err[y * n + x], Math.abs(l1 * ah + l2 * bh + l3 * ch - H(ftx * 256 + x, fty * 256 + y)));
    }
  }
  let worst = 0, covered = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (skip && x > skip[0] && x < skip[2] && y > skip[1] && y < skip[3]) continue;
    if (err[y * n + x] >= 0) { covered++; worst = Math.max(worst, err[y * n + x]); }
  }
  return { worst, covered };
}

test('far mesh: within tolerance everywhere (no skipped middle, so the hole can move), coarser with distance', () => {
  const flat = buildAdaptive(frame, store, z, ftx, fty, 256, 0, { fx: 128, fy: 128, floor: FARV.TOL, perM: 0 });
  const a = worstOutside(flat, null);
  assert.ok(a.worst <= FARV.TOL + 1e-3, `off by ${a.worst.toFixed(1)} m`);
  assert.equal(a.covered, 257 * 257, 'every grid point covered');
  assert.ok(flat.idx.length / 3 < 2 * 256 * 256 * 0.25, `${flat.idx.length / 3} triangles vs ${2 * 256 * 256} at full detail`);
  // with distance: a point d metres out may be off by floor + perM x d, never more
  const far = buildAdaptive(frame, store, z, ftx, fty, 256, 0, { fx: 0, fy: 0, floor: FARV.TOL, perM: FARV.PER_M });
  assert.ok(far.idx.length < flat.idx.length, 'coarser away from the rider');
  const mpp = (40075016 * Math.cos((lat * Math.PI) / 180)) / (256 * 2 ** z);
  assert.ok(worstOutside(far, null).worst <= FARV.TOL + FARV.PER_M * 256 * Math.SQRT2 * mpp + 1e-3);
});

test('haze: the old look at eye level, thinner on a sight line climbing to a summit, thicker down into a valley', () => {
  const dens = 0.000045, old = (d) => Math.max((1 - Math.exp(-dens * 1.9 * d)) * 0.92, ((t) => t * t * (3 - 2 * t))(Math.min(1, Math.max(0, (d - HAZE_EDGE * 0.62) / (HAZE_EDGE * 0.38)))));
  for (const d of [500, 3000, 8000, 10000, 13000, 20000]) assert.ok(close(hazeAt(d, 0, dens), old(d), 1e-9), `level at ${d} m`);
  assert.ok(hazeAt(8000, 1500, dens) < hazeAt(8000, 0, dens) * 0.85, 'a summit 1.5 km above the eye stands out');
  assert.ok(hazeAt(8000, -1200, dens) > hazeAt(8000, 0, dens) * 1.2, 'the valley floor below sits in thicker haze');
  // up high the air is thinner: a park's start ~1 km over the valley sees less haze than the valley floor does
  assert.ok(hazeAt(5000, 0, dens, HAZE_EDGE, 1000) < hazeAt(5000, 0, dens) * 0.7);
  assert.ok(hazeAt(5000, 0, dens, HAZE_EDGE, -800) > hazeAt(5000, 0, dens), 'below the base: thicker');
  assert.ok(hazeAt(5000, 0, dens, HAZE_EDGE, 9000) === hazeAt(5000, 0, dens, HAZE_EDGE, 3000), 'clamped: never clear air');
  // the far view: a summit 40 km off and 1 km over a viewpoint 1 km above the valley shows (not washed out)
  assert.ok(hazeAt(40000, 1000, dens, 60000, 1000) < 0.8, `${hazeAt(40000, 1000, dens, 60000, 1000).toFixed(2)}`);
  assert.equal(hazeAt(40000, 1000, dens), 1, 'with no far view it is gone, as before');
  assert.ok(hazeAt(60000, 0, dens, 60000) > 0.999, 'and the far ring\'s own edge melts into the sky');
  // continuous across dh = 0 (the near-level branch in the shader)
  assert.ok(close(hazeAt(6000, 0.000999 * HAZE.H, dens), hazeAt(6000, 0.001001 * HAZE.H, dens), 1e-6), "no seam where the shader switches formula");
});

test('peak labels reach farther with the far view, valley towns still stop at 9 km', () => {
  assert.equal(labelReach(HAZE_EDGE), PEAKS.FAR, 'no far view: as before');
  assert.equal(labelReach(60000), 36000);
  assert.equal(labelReach(200000), PEAKS.REACH_MAX);
  assert.ok(PEAKS.RADIUS_FAR > PEAKS.REACH_MAX, 'loaded farther than ever labelled');
  assert.equal(labelFar({ kind: 'peak' }, 36000), 36000);
  assert.equal(labelFar({ kind: 'place' }, 36000), PEAKS.PLACE_FAR);
  assert.equal(labelFar({ kind: 'place' }, 5000), 5000);
});

test('sun glow: the haze toward the sun brightens exactly as the sky round the sun does, shared by every material', async () => {
  const THREE = await import('../vendor/three.module.min.js');
  const { SUN_GLOW, HAZE_SUN, HAZE_P } = await import('../src/scene.js');
  const src = await (await import('node:fs/promises')).readFile(new URL('../src/scene.js', import.meta.url), 'utf8');
  assert.ok(src.includes('pow(s, 900.0) * 6.0 + ${SUN_GLOW}'), 'the sky adds SUN_GLOW');
  assert.ok(THREE.ShaderChunk.fog_fragment.includes(SUN_GLOW), 'the haze adds the same');
  assert.ok(/hzColor = pow\(pow\(max\(fogColor, 0\.0\), vec3\(1\.0 \/ 2\.2\)\) \+ hazeSun\.w \*/.test(THREE.ShaderChunk.fog_fragment), 'in display colour, as the sky composes it');
  assert.ok(THREE.ShaderChunk.fog_fragment.includes('mix(gl_FragColor.rgb, hzColor, fogFactor)'), 'only through the haze: near ground keeps its colour');
  for (const k of ['lambert', 'basic', 'standard']) {
    const u = THREE.UniformsUtils.clone(THREE.ShaderLib[k].uniforms);
    assert.equal(u.hazeSun.value, HAZE_SUN); assert.equal(u.hazeParams.value, HAZE_P);
  }
  // the glow itself (JS twin): strongest at the sun, a quarter by ~25°, faint at 90° and nothing behind
  const glow = (s) => Math.pow(Math.max(s, 0), 12) * 0.18 + Math.pow(Math.max(s, 0), 3) * 0.06;
  assert.ok(Math.abs(glow(1) - 0.24) < 1e-9);
  assert.ok(glow(Math.cos(0.45)) < 0.25 * 0.24 * 1.6 && glow(Math.cos(0.45)) > 0.03);
  assert.equal(glow(0), 0); assert.equal(glow(-0.5), 0);
});
