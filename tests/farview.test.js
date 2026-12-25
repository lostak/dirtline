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
  assert.equal(hazeAt(40000, 100, dens), 1, 'with no far view flat land is gone, as before');
  assert.ok(close(hazeAt(20000, 1200, dens), 1 - HAZE.KEEP, 1e-9), 'a range beyond the edge is a faint shape on the sky, not nothing');
  for (let up = -200, was = hazeAt(20000, up, dens); up < 1500; up += 10) { const v = hazeAt(20000, up, dens); assert.ok(v <= was + 1e-9 && was - v < 0.006, `no line across a mountain at ${up} m`); was = v; }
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
  assert.ok(THREE.ShaderChunk.fog_fragment.includes('hazeSun.w * ' + SUN_GLOW) && src.includes('${SKY_AZ_GLSL}${SKY_CLEAR_GLSL}'), 'by the same rule');
  assert.ok(THREE.ShaderChunk.fog_fragment.includes('mix(gl_FragColor.rgb, hazeLit(hzColor), fogFactor)'), 'only through the haze: near ground keeps its colour');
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

test('sky round the horizon: warm toward a low sun, cool and darker away, a pink belt at dusk; the haze matches the sky', async () => {
  const THREE = await import('../vendor/three.module.min.js');
  const { skyAz, SKY_AZ_GLSL } = await import('../src/scene.js');
  const src = await (await import('node:fs/promises')).readFile(new URL('../src/scene.js', import.meta.url), 'utf8');
  const unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const at = (sun, az, el) => { const h = Math.hypot(sun[0], sun[2]), sx = sun[0] / h, sz = sun[2] / h, c = Math.cos(az), s = Math.sin(az), ce = Math.cos(el);
    return [(sx * c - sz * s) * ce, Math.sin(el), (sx * s + sz * c) * ce]; };   // az: radians round from the sun's azimuth
  const day = unit([-0.45, 0.62, 0.64]), golden = unit([-0.78, 0.2, 0.6]), dusk = unit([0.7, 0.07, 0.7]);
  // a high sun: the same sky all the way round
  for (const az of [0, 1, 2, 3]) assert.deepEqual(skyAz(at(day, az, 0.02), day), [1, 1, 1]);
  // golden hour at the horizon: toward the sun warmer (red up, blue down), away cooler and darker
  const to = skyAz(at(golden, 0, 0.01), golden), away = skyAz(at(golden, Math.PI, 0.01), golden);
  assert.ok(to[0] > 1.05 && to[2] < 0.95, `toward ${to.map((v) => v.toFixed(2))}`);
  assert.ok(away[2] > away[0] + 0.1 && lum(away) < 0.92, `away ${away.map((v) => v.toFixed(2))}`);
  // the whole sky away from a low sun is cooler, less so higher up, and the zenith is untouched (every azimuth
  // meets there: no seam); the change fades smoothly with height and azimuth
  const mid = skyAz(at(golden, Math.PI, 0.6), golden);
  assert.ok(mid[2] > mid[0] && mid[2] - mid[0] < away[2] - away[0], `cooler up the sky, less than at the horizon ${mid.map((v) => v.toFixed(2))}`);
  assert.ok(Math.max(...skyAz(at(golden, Math.PI, Math.PI / 2 - 1e-4), golden).map((v) => Math.abs(v - 1))) < 1e-3, 'zenith');
  for (let az = 0; az < 6.3; az += 0.05) for (let el = 0; el < 0.5; el += 0.02) {
    const a = skyAz(at(golden, az, el), golden), b = skyAz(at(golden, az + 0.05, el + 0.02), golden);
    assert.ok(Math.max(...a.map((v, k) => Math.abs(v - b[k]))) < 0.03, `smooth at ${az.toFixed(2)},${el.toFixed(2)}`);
  }
  // dusk: away from the sun the earth's shadow (cool) right at the horizon, the pink belt ~7° above it
  const shadow = skyAz(at(dusk, Math.PI, 0.0), dusk), belt = skyAz(at(dusk, Math.PI, 0.12), dusk);
  assert.ok(shadow[2] > shadow[0], 'earth shadow: blue');
  assert.ok(belt[0] > belt[1] * 1.08 && belt[0] / belt[2] > shadow[0] / shadow[2] + 0.15, `belt pink ${belt.map((v) => v.toFixed(2))}`);
  assert.ok(belt[0] > belt[2], 'rose over the blue shadow');
  const g12 = skyAz(at(golden, Math.PI, 0.12), golden); assert.ok(g12[0] < g12[2], 'no belt before dusk (sun at 11°)');
  // one function, used by both: the sky multiplies its gradient, the haze its colour, by the same skyAz
  assert.ok(THREE.ShaderChunk.fog_pars_fragment.includes(SKY_AZ_GLSL));
  assert.ok(src.includes('${SKY_AZ_GLSL}') && src.includes(' c = skyClear(h, hor, zen, mid) * az;') && THREE.ShaderChunk.fog_fragment.includes('hzColor = skyClear(max(hzD.y, 0.0), hazeHor, hazeZen, hazeMid) * hzAz + hzGlow'));
});

test('sky colours: the horizon is the haze colour, and every preset reads as a real sky once tone-mapped', async () => {
  const THREE = await import('../vendor/three.module.min.js');
  const { LIGHTS } = await import('../src/scene.js');
  const src = await (await import('node:fs/promises')).readFile(new URL('../src/scene.js', import.meta.url), 'utf8');
  // the sky takes its (linear) uniforms back to display colour before composing, then the post path re-linearises
  // with the 1.18 lift: so at the horizon it hands on 1.18 x the fog colour, and the haze with it
  assert.ok(src.includes('hor = pow(max(horizon, 0.0), vec3(1.0 / 2.2)); zen = pow(max(zenith, 0.0), vec3(1.0 / 2.2));'));   // (at the corners)
  assert.ok(src.includes('c = hazeParams.w > 0.0 ? skyShown(c, hazeParams.w) : pow(max(c, 0.0), vec3(2.2)) * (${SKY_POST.toFixed(2)} * -hazeParams.w);'));
  // what the screen shows: post grade (saturation 1.12), three's ACES filmic at the preset's exposure, sRGB
  const IN = [[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]];
  const OUT = [[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]];
  const mul = (M, v) => M.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
  const fit = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
  const enc = (c) => { c = Math.min(1, Math.max(0, c)); return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055); };
  const screen = (lin, exp) => { const l = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2], g = lin.map((v) => l + (v - l) * 1.12);
    return mul(OUT, mul(IN, g.map((v) => (v * exp) / 0.6)).map(fit)).map(enc); };
  const skyLin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b].map((v) => (v ** (1 / 2.2)) ** 2.2 * 1.18); };
  const fogLin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
  const hue = (c) => { const m = Math.max(...c); return c.map((v) => v / m); };
  for (const [name, L] of Object.entries(LIGHTS)) {
    const sky = screen(skyLin(L.hor), L.exp), haze = screen(fogLin(L.hor), L.exp), zen = screen(skyLin(L.zen), L.exp);
    assert.ok(Math.max(...hue(sky).map((v, k) => Math.abs(v - hue(haze)[k]))) < 0.08, `${name}: horizon ${sky.map(Math.round)} vs haze ${haze.map(Math.round)}`);
    if (L.night) {
      // a night sky: deep blue overhead (not black, not day-blue), paler toward the horizon's glow
      assert.ok(zen[2] > zen[0] + 15 && Math.max(...zen) > 20 && Math.max(...zen) < 90, `${name}: a deep blue night zenith: ${zen.map(Math.round)}`);
      assert.ok(sky.reduce((a, b) => a + b) > zen.reduce((a, b) => a + b) && Math.max(...sky) < 120, `${name}: horizon glow ${sky.map(Math.round)} over zenith`);
      continue;
    }
    const grey = L.cloud >= 1;   // overcast and rain: a full cloud deck
    assert.ok(zen[2] > zen[0] + (grey ? 10 : 25) && Math.max(...zen) > 60, `${name}: the zenith is a blue sky, not black: ${zen.map(Math.round)}`);
    if (grey) assert.ok(Math.max(...zen) - Math.min(...zen) < 40, `${name}: grey`);
    else assert.ok(Math.max(...zen) - Math.min(...zen) > 50, `${name}: a clear sky's zenith is saturated`);
    assert.ok(sky[1] > sky[0] * 0.55, `${name}: horizon ${sky.map(Math.round)} is not a pure red`);
  }
  // dusk and golden hour horizons are warm; the day horizon is a pale blue-white
  const warm = (n) => { const c = screen(skyLin(LIGHTS[n].hor), LIGHTS[n].exp); return c[0] - c[2]; };
  assert.ok(warm('dusk') > 80 && warm('golden') > 50 && warm('day') < 0 && warm('rain') < 0);
  // rain is the dimmest daytime sky: darker than overcast at the zenith
  const lum = (n) => screen(skyLin(LIGHTS[n].zen), LIGHTS[n].exp).reduce((a, b) => a + b);
  assert.ok(lum('rain') < lum('overcast') && lum('rain') > lum('dusk'));
  // night is the darkest sky of all
  assert.ok(lum('night') < lum('dusk') * 0.6);
});

test('haze takes the colour of the sky behind it: no pale slab in front of a blue sky, by any light', async () => {
  const THREE = await import('../vendor/three.module.min.js');
  const { LIGHTS, skyClear, SKY_CLEAR_GLSL, SKY_POST, HAZE_HOR, HAZE_ZEN, HAZE_MID } = await import('../src/scene.js');
  const src = await (await import('node:fs/promises')).readFile(new URL('../src/scene.js', import.meta.url), 'utf8'), fog = THREE.ShaderChunk.fog_fragment, rgb = (c) => { const k = new THREE.Color(c); return [k.r, k.g, k.b].map((v) => v ** (1 / 2.2)); };
  for (const [name, L] of Object.entries(LIGHTS)) {
    const hor = rgb(L.hor), zen = rgb(L.zen), at = (h) => skyClear(h, hor, zen, L.mid);
    for (let k = 0; k < 3; k++) { assert.ok(Math.abs(at(0)[k] - hor[k]) < 1e-9, `${name}: the horizon's own colour at the horizon`); assert.ok(Math.abs(at(1)[k] - zen[k]) < 1e-9, `${name}: the zenith's overhead`); }
  }
  // a range 4 degrees up on a clear day: the haze used to be a good deal brighter than the sky there
  const D = LIGHTS.day, hor = rgb(D.hor), sky = skyClear(Math.sin(4 / 57.3), hor, rgb(D.zen)), L = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]; assert.ok(L(hor) - L(sky) > 0.06, `${L(hor)} against ${L(sky)}`);
  // one formula for both, from the same three colours, handed to every material by reference; and in the space the frame is in
  assert.ok(THREE.ShaderChunk.fog_pars_fragment.includes(SKY_CLEAR_GLSL)); assert.ok(src.includes('[[HAZE_HOR, horizon], [HAZE_ZEN, zenith]]') && src.includes('HAZE_MID.set(L.mid || [0, 0, 0])'));
  for (const k of ['lambert', 'basic', 'standard']) { const u = THREE.UniformsUtils.clone(THREE.ShaderLib[k].uniforms); assert.ok(u.hazeHor.value === HAZE_HOR && u.hazeZen.value === HAZE_ZEN && u.hazeMid.value === HAZE_MID); }
  assert.ok(fog.includes('if (hazeParams.w > 0.0) { hzColor = skyShown(hzColor, hazeParams.w);') && fog.includes(`else { hzColor = pow(hzColor, vec3(2.2)) * (${SKY_POST.toFixed(2)} * -hazeParams.w);`), 'as the sky hands it over');
  const main = await (await import('node:fs/promises')).readFile(new URL('../src/main.js', import.meta.url), 'utf8'); assert.ok(main.includes('uniforms.post.value = Q.post ? 1 : 0; setHazePost(Q.post, S.renderer.toneMappingExposure, S.eye);'), 'sky and haze are told together');
  assert.ok(!/pow\(max\(fogColor/.test(fog), "three hands fogColor over in the screen's own space on Low: it is not taken through the curve again");
});
