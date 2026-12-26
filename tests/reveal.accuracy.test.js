// Windows set back in the wall (src/reveal.js): the openings are where the paint has them, a look into one ends where a ray through a real
// box ends, and the sun reaches exactly what no wall's edge is in the way of.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REVEAL, OPENINGS, OPENING_U, REVEAL_GLSL, depthOf, lookIn, sunIn } from '../src/reveal.js';
import { BAY, COAT, paintBays } from '../src/facade-paint.js';
import { underGable, buildingMesh, mesh, facadeMaterial } from '../src/buildings.js';
import { placeAt } from '../src/house-style.js';

const N = BAY.N, px = paintBays(N), glass = (l, x, y) => { const i = Math.floor((x / BAY.W + 0.5) * N), j = Math.floor(y / BAY.H * N); return px[(l * N * N + j * N + i) * 4 + 1]; };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

test('every pane lies in its opening, a hand from its edge at most, and none is outside one', () => {
  for (const [k, [cx, cy, hw, hh, twice]] of Object.entries(OPENINGS)) {
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = ((i + 0.5) / N - 0.5) * BAY.W, y = (j + 0.5) / N * BAY.H; if (glass(+k, x, y) < 200) continue; if (+k === BAY.ENTRY && x > 0.4) continue;   // (the shop's door beside its window lies flat)
      const X = twice ? Math.abs(x) - cx : x - cx; assert.ok(Math.abs(X) <= hw + 0.012 && Math.abs(y - cy) <= hh + 0.012, `bay ${k}: glass at ${x.toFixed(2)} ${y.toFixed(2)}`); x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (![BAY.DOOR, BAY.PLANK, BAY.PANEL, BAY.GLAZED].includes(+k)) assert.ok(x0 + hw < 0.2 && hw - x1 < 0.2 && y1 > cy + hh - 0.3, `bay ${k}: glass ${x0} .. ${x1}, up to ${y1}`);
    const u = OPENING_U.value[k]; assert.ok(Math.abs(u.z * BAY.W - hw) < 1e-9 && Math.abs(u.w * BAY.H - hh) < 1e-9 && cy - hh >= 0 && cy + hh <= BAY.H && cx + hw <= BAY.W / 2);
  }
  assert.ok(!OPENINGS[BAY.BARN] && OPENING_U.value[BAY.BARN].z === 0);
});
test('a look into the opening ends where the first wall of the box is, and never outside it', () => {
  for (let n = 0; n < 4000; n++) {
    const o = [0.3 + rnd(), 0.3 + rnd()], D = 0.05 + rnd() * 0.15, r = [(rnd() * 2 - 1) * o[0], (rnd() * 2 - 1) * o[1]], d = [rnd() * 2 - 1, rnd() * 2 - 1, 0.03 + rnd()], e = lookIn(r, o, d, D);
    // step by step along the ray
    let t = 0; const l = Math.hypot(...d), step = 0.0004; while (t < 40 && Math.abs(r[0] + d[0] / l * t) <= o[0] && Math.abs(r[1] + d[1] / l * t) <= o[1] && d[2] / l * t <= D) t += step;
    assert.ok(Math.abs(e.x - (r[0] + d[0] / l * t)) < 0.001 && Math.abs(e.y - (r[1] + d[1] / l * t)) < 0.001 && Math.abs(e.deep - d[2] / l * t) < 0.001); assert.ok(Math.abs(e.x) <= o[0] + 1e-9 && Math.abs(e.y) <= o[1] + 1e-9);
    if (e.on === 1) assert.ok(Math.abs(Math.abs(e.x) - o[0]) < 1e-9); if (e.on === 2) assert.ok(Math.abs(Math.abs(e.y) - o[1]) < 1e-9);
  }
});
test('the sun gets in where its ray leaves through the opening, and not from behind the wall', () => {
  let lit = 0, dark = 0;
  for (let n = 0; n < 4000; n++) {
    const o = [0.5, 0.65], p = { x: (rnd() * 2 - 1) * o[0], y: (rnd() * 2 - 1) * o[1], deep: rnd() * REVEAL.THICK }, s = [rnd() * 2 - 1, rnd(), rnd() * 1.2 - 0.2], k = sunIn(p, o, s); if (s[2] <= 0) { assert.equal(k, 0); continue; }
    const X = p.x + s[0] / s[2] * p.deep, Y = p.y + s[1] / s[2] * p.deep, m = Math.min(o[0] - Math.abs(X), o[1] - Math.abs(Y)), soft = REVEAL.EDGE + REVEAL.PEN * p.deep / s[2]; if (m > soft) { assert.equal(k, 1); lit++; } else if (m < -soft) { assert.equal(k, 0); dark++; }
  }
  assert.ok(lit > 800 && dark > 300, `${lit} ${dark}`);
  // a high sun over a window in plaster: a band of shade as deep as its slope says
  const band = REVEAL.THICK * 0.8 / 0.6, at = (y) => sunIn({ x: 0, y, deep: REVEAL.THICK }, [0.5, 0.65], [0, 0.8, 0.6]); assert.ok(at(0.65 - band + 0.03) < 0.5 && at(0.65 - band - 0.03) > 0.5);
});
test('thick walls have deep windows, boards shallow ones, and the shader has the same numbers', () => {
  assert.equal(depthOf(COAT.PLASTER), REVEAL.THICK); assert.equal(depthOf(COAT.STONE), REVEAL.THICK); assert.equal(depthOf(COAT.BRICK), REVEAL.THICK); assert.equal(depthOf(COAT.LOGS), REVEAL.LOGS); assert.equal(depthOf(COAT.SIDING), REVEAL.THIN); assert.equal(depthOf(COAT.BOARDS), REVEAL.THIN);
  for (const v of [REVEAL.THICK, REVEAL.LOGS, REVEAL.THIN, REVEAL.FADE, REVEAL.FAR, REVEAL.EDGE, REVEAL.PEN]) assert.ok(REVEAL_GLSL.includes(v.toFixed(4)), String(v)); assert.ok(facadeMaterial().customProgramCacheKey().includes('dl-facade-20'));
});
test('a wall with a gable over it has no eaves to shade it, the two beside it have', () => {
  const b = { id: 5, outer: [[0, 0], [14, 0], [14, 8], [0, 8]], h: 5.6, kind: 'house' }, M = mesh(); let id = 1; for (; id < 60; id++) { b.id = id; const m = mesh(); buildingMesh(b, 0, m, placeAt(46, 10)); if (b.roof === 'gable') { M.pos = m.pos; M.col = m.col; break; } }
  assert.equal(b.roof, 'gable'); let ends = 0, sides = 0;
  for (let i = 0; i < M.pos.length; i += 18) {
    const X = [0, 3, 6, 9, 12, 15].map((k) => M.pos[i + k]), Z = [2, 5, 8, 11, 14, 17].map((k) => M.pos[i + k]), Y = M.pos[i + 1], open = M.col[i / 3 * 4 + 3] > 127; if (Y > 5 || M.pos.length - i < 18) continue; const flat = (a) => Math.max(...a) - Math.min(...a) < 0.01;
    if (flat(X)) { assert.ok(open); ends++; } else if (flat(Z)) { assert.ok(!open); sides++; }
  }
  assert.ok(ends >= 2 && sides >= 2, `${ends} ${sides}`); const g = [{ c: [0, 0], u: [1, 0], v: [0, 1], hl: 7, hw: 4 }]; assert.ok(underGable(g, [7, -4], [7, 4])); assert.ok(!underGable(g, [-7, 4], [7, 4])); assert.ok(!underGable(g, [2, -4], [2, 4]));
});

test('no frame round nothing: a wall gets its openings together with the paint of its windows, not before', async () => {
  const { growFacades, OPEN_U, FACADE_U } = await import('../src/buildings.js'), jobs = [];
  for (const v of OPEN_U.value) assert.ok(v.z === 0 && v.w === 0 && v.x < -8 && v.y < -8, 'nowhere near its bay'); assert.equal(OPEN_U.value.length, OPENING_U.value.length);
  growFacades({ request: () => Promise.resolve({ ok: true, coats: new Uint8Array(4), bays: new Uint8Array(4) }) }, (fn) => jobs.push(fn)); await null; await null;
  const before = FACADE_U.bays.value; assert.equal(jobs.length, 2); jobs[0](); assert.notEqual(OPEN_U.value, OPENING_U.value); assert.equal(FACADE_U.bays.value, before);
  jobs[1](); assert.equal(OPEN_U.value, OPENING_U.value); assert.notEqual(FACADE_U.bays.value, before);
});
