// The low growth on open hillsides past the grass (src/hillside.js): painted at true size, photo's brightness kept, only where something grows
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { shaded, standAt, HILL, HILL_MAP, paintHill, growth, hillShare } from '../src/hillside.js';
import { paintDetail, DETAIL_N } from '../src/detail-paint.js';
import { detailTexture } from '../src/sward.js';
import { srgbToLinear } from '../src/phototrue.js';
import { COVER } from '../src/groundcover.js';

const N = 256, H = paintHill(N), lin = (hex) => [1, 3, 5].map((i) => srgbToLinear(parseInt(hex.slice(i, i + 2), 16) / 255)), mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

test('the painted growth keeps the photo\'s brightness, whole and in every quarter, and as it shrinks', () => {
  assert.ok(Math.abs(mean([...H.light]) - 0.5) < 0.002, `mean ${mean([...H.light]).toFixed(4)}`);
  for (const [qx, qy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const a = []; for (let y = 0; y < N / 2; y++) for (let x = 0; x < N / 2; x++) a.push(H.light[(y + qy * N / 2) * N + x + qx * N / 2]); assert.ok(Math.abs(mean(a) - 0.5) < 0.06, `${qx} ${qy}: ${mean(a).toFixed(3)}`); }
  const sd = Math.sqrt(mean([...H.light].map((v) => (v - 0.5) ** 2))); assert.ok(sd > 0.08 && sd < 0.2, `light and dark ${sd.toFixed(3)}`);
});

test('shrubs are the size of shrubs, lit on the sunny side, their shadows on the other', () => {
  // connected patches of shrub: how wide, in metres
  const on = (x, y) => H.shrub[((y + N) % N) * N + ((x + N) % N)] > 0.5, seen = new Uint8Array(N * N), wide = []; const [sx, sz] = HILL.SUN; let sunny = 0, dim = 0, n = 0, behind = 0, front = 0, m = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!on(x, y) || seen[y * N + x]) continue; const S = [[x, y]]; seen[y * N + x] = 1; let area = 0;
    while (S.length) { const [a, b] = S.pop(); area++; for (const [p, q] of [[a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]]) { const k = ((q + N) % N) * N + ((p + N) % N); if (on(p, q) && !seen[k]) { seen[k] = 1; S.push([p, q]); } } }
    wide.push(2 * Math.sqrt(area / Math.PI) * HILL.M / N);
  }
  wide.sort((a, b) => a - b); const mid = wide[wide.length >> 1]; assert.ok(mid > 0.5 && mid < 2.5 && wide[Math.floor(wide.length * 0.95)] < 9, `middle one ${mid.toFixed(2)} m`); assert.ok(wide.length > 150, `${wide.length} stands of shrubs`);
  const share = mean([...H.shrub]); assert.ok(share > 0.06 && share < 0.25, `${(share * 100).toFixed(0)}% of the ground`);
  const at = (x, y) => H.light[((Math.round(y) + N) % N) * N + ((Math.round(x) + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const inS = on(x, y), toSun = on(x + Math.round(sx * 2), y + Math.round(sz * 2)), away = on(x - Math.round(sx * 2), y - Math.round(sz * 2));
    if (inS && !toSun && away) { sunny += at(x, y); n++; } if (inS && toSun && !away) dim += at(x, y);
    if (!inS && toSun && !away) { behind += at(x, y); m++; } if (!inS && !toSun && away) front += at(x, y);
  }
  assert.ok(sunny > dim * 1.15, `sunny side ${(sunny / n).toFixed(2)}, other ${(dim / n).toFixed(2)}`); assert.ok(front > behind * 1.4, `ground in front ${(front / m).toFixed(2)}, in the shadow ${(behind / m).toFixed(2)}`);
});

test('the tile repeats without a seam', () => {
  const diff = (a, b) => mean(Array.from({ length: N }, (_, y) => Math.abs(H.light[y * N + a] - H.light[y * N + b]))), row = (a, b) => mean(Array.from({ length: N }, (_, x) => Math.abs(H.light[a * N + x] - H.light[b * N + x])));
  const inner = mean(Array.from({ length: N - 1 }, (_, x) => diff(x, x + 1))); assert.ok(diff(N - 1, 0) < inner * 1.5 && row(N - 1, 0) < inner * 1.5, `seam ${diff(N - 1, 0).toFixed(3)}, inside ${inner.toFixed(3)}`);
});

test('it grows on open ground, not on woods, snow, water, asphalt or roofs', () => {
  for (const c of ['#7f9154', '#b4b48a', '#8a7458', '#d9cfae', '#b0603c']) assert.ok(growth(lin(c)) > 0.6, `${c}: ${growth(lin(c)).toFixed(2)}`);
  for (const c of ['#1d2a1a', '#eef2fa', '#2a4a66', '#77787a', '#5f6165']) assert.ok(growth(lin(c)) < 0.15, `${c}: ${growth(lin(c)).toFixed(2)}`);
});

test('it takes over where the drawn grass and the near ground\'s colour end, and goes with distance and from high above', () => {
  assert.equal(hillShare(15), 0); assert.equal(hillShare(120), 1); assert.equal(hillShare(1500), 0); assert.ok(hillShare(1000) > 0.3, 'still there across a valley'); assert.equal(hillShare(120, 1), 0); assert.equal(hillShare(300, -0.2), 1);
  assert.ok(HILL.FROM[0] >= COVER.NEAR[0] && Math.abs(HILL.FROM[1] - COVER.NEAR[1]) <= 5, 'no pale ring between the two');
  let last = 0; for (let d = 20; d <= 100; d += 5) { assert.ok(hillShare(d) >= last); last = hillShare(d); }
});

test('the shader does what the twins say, in the ground of every distance', () => {
  for (const v of [HILL.FROM, HILL.TO, HILL.LEVEL, HILL.LUM, HILL.SAT, HILL.PALE, HILL.WARM, HILL.SIDE, HILL.SLANT]) assert.ok(HILL_MAP.includes(`RAMP(${v[0].toFixed(3)}, ${v[1].toFixed(3)}`), String(v));
  const src = fs.readFileSync(new URL('../src/world.js', import.meta.url), 'utf8'), i = src.indexOf('${COVER_MAP}'), j = src.indexOf('${HILL_MAP}'); assert.ok(i > 0 && j > i && src.indexOf('${LITTER_MAP}') > j && src.indexOf('${CLIFF_MAP}') > j);
  // the tile the worker paints: the growth in green and blue, rows from the bottom up; noise in red round a half; until it is there, plain ground
  const px = paintDetail(), N = DETAIL_N, hill = paintHill(N); let red = 0, lo = 255, hi = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = ((N - 1 - y) * N + x) * 4, i = y * N + x; assert.equal(px[k + 1], Math.round(hill.light[i] * 255)); assert.equal(px[k + 2], Math.round(hill.shrub[i] * 255)); red += px[k]; lo = Math.min(lo, px[k]); hi = Math.max(hi, px[k]); }
  assert.ok(Math.abs(red / N / N - 128) < 12 && lo < 60 && hi > 195, `${red / N / N}, ${lo} to ${hi}`);
  const plain = detailTexture().image; assert.equal(plain.width, N); const mean = (c) => { let t = 0; for (let k = c; k < px.length; k += 4) t += px[k]; return t / N / N; }; for (let c = 0; c < 4; c++) assert.ok(Math.abs(plain.data[c] - mean(c)) <= 1, `the stand-in is what the tile comes to: ${c}`);
  assert.ok(!/detailMap[^;]*\)\.(g|b)\b/.test(src.replace(/HILL_MAP/g, '')), 'nothing else reads the two channels');
});

test('across a valley the growth is bigger, so a phone still sees it, with one look-up, as bright as the photo', () => {
  const pxM = (d) => d * 2 * Math.tan(25 * Math.PI / 180) / 412, texel = HILL.M / 256;    // m a pixel of a phone 412 wide covers; m a texel does
  assert.ok(pxM(HILL.OVER[1]) > 1.5 * texel, 'by there the small growth is a blur'); assert.ok(pxM(HILL.TO[0]) < 1.6 * texel * HILL.BIG, 'the big one is not');
  assert.ok(HILL.OVER[0] > HILL.FROM[1] && HILL.OVER[1] < HILL.TO[0] && HILL.SHARP < 0 && HILL.SHARP > -2);
  const far = HILL_MAP.match(/farK > 0\.0 \? texture2D\(detailMap, vWorldP\.xz \* ([\d.]+), (-[\d.]+)\)\.gb \* farK/); assert.ok(far); assert.ok(Math.abs(1 / Number(far[1]) - HILL.M * HILL.BIG) < 1 && Number(far[2]) === HILL.SHARP);
  const near = HILL_MAP.slice(HILL_MAP.indexOf('if (farK < 1.0) {')); assert.equal((near.match(/texture2D/g) || []).length, 3); assert.equal((HILL_MAP.match(/texture2D/g) || []).length, 4); assert.ok(near.includes('grown += low * (1.0 - farK)'), 'the two hand over: together always one whole');
});

test('painted growth is gone where the land is seen at a slant, whole where you look down on it, and shrubs stand there instead', async () => {
  const { SCRUB } = await import('../src/scrub.js'), at = HILL_MAP.match(/eyeS = dot\(cameraPosition - vWorldP, wn\) \/ camD, flat_ = RAMP\([\d., ]+eyeS\)/); assert.ok(at && at.index < HILL_MAP.indexOf('pc *= mix(1.0, 2.0 * grown.x'), 'before it is laid on');
  const [a, b] = HILL.SLANT, k = (deg) => Math.min(1, Math.max(0, (Math.sin(deg * Math.PI / 180) - a) / (b - a)));
  assert.equal(k(3), 0); assert.equal(k(14), 0, 'level land ahead, and a mountainside going away from you: there a shrub would be four times as wide as it is high'); assert.ok(k(20) < 0.3 && k(30) > 0.6, 'the far side of a valley'); assert.equal(k(40), 1);
  for (const q of ['low', 'medium', 'high']) assert.ok(SCRUB[q].FAR > HILL.FROM[1] + 100, 'they reach well into it');
});
test('ground that lay in the woods\' shade in the photo has the undergrowth\'s colour from the saddle, water and open ground keep their own', () => {
  const lum = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, dark = [0.012, 0.018, 0.012], U = HILL.UNDER;
  assert.ok(shaded(dark, 90) > 0.75 && shaded(dark, U.TO[1]) === 0 && shaded(dark, U.TO[0]) === shaded(dark, 90)); assert.equal(shaded([0.12, 0.16, 0.06], 90), 0, 'a meadow'); assert.equal(shaded([0.01, 0.018, 0.03], 90), 0, 'deep water is blue');
  assert.ok(lum(U.HUE) > lum(dark) * 2 && lum(U.HUE) < 0.09 && U.HUE[1] > U.HUE[0] && U.HUE[0] > U.HUE[2] * 1.5, 'lighter than the shade, darker than a meadow, green over brown'); assert.ok(U.TO[1] < HILL.TO[1], 'gone before the hillside is the photo again');
  for (const s of [`RAMP(${U.TO[0].toFixed(3)}, ${U.TO[1].toFixed(3)}, camD)`, `RAMP(${U.BLUE[0].toFixed(3)}, ${U.BLUE[1].toFixed(3)}, max(pc.r, pc.g) / max(pc.b, 1e-4))`, `(dn - 0.5) * ${U.GRAIN.toFixed(3)}`, 'hillK = max(hillK, under)']) assert.ok(HILL_MAP.includes(s), s);
});

test('growth seen at a slant stands: as high as it is wide on the screen, its lit side up, it holds still as you ride by, and costs one look', () => {
  const S = HILL.STAND, M = HILL.M * S.SIZE, [ux, uz] = HILL.SUN, L = Math.hypot(ux, uz); let turned = 0;
  for (const [ex, ez] of [[0, -200], [180, 90], [-90, 260], [140, -140]]) for (const s of [0.08, 0.2, 0.5]) {
    const at = (x, z, dx = 0, dz = 0) => standAt(x, z, ex + dx, ez + dz, s), C = S.CELL / 2, a = at(C, C), l = Math.hypot(C - ex, C - ez), d = [(C - ex) / l, (C - ez) / l];
    // a metre further is s of a metre higher on the screen, and that is what it is in the painting, towards its light
    const up = at(C + d[0] * 4, C + d[1] * 4).map((v, k) => (v - a[k]) * M / 4), across = at(C - d[1] * 4, C + d[0] * 4).map((v, k) => (v - a[k]) * M / 4);
    assert.ok(Math.abs(Math.hypot(...up) - s) < 1e-6 && Math.abs(Math.hypot(...across) - 1) < 1e-6 && Math.abs(up[0] * across[0] + up[1] * across[1]) < 1e-6); assert.ok((up[0] * ux + up[1] * uz) / L > s * 0.999, 'the lit side up');
    // half a second's ride moves nothing by more than a hand, seen from there
    for (const [x, z] of [[2, 2], [2, 42], [42, 42], [30, 10]]) { const p = at(x, z), q = at(x, z, 4, 3); turned = Math.max(turned, Math.hypot(p[0] - q[0], p[1] - q[1]) * M); }
  }
  assert.ok(turned > 0 && turned < 1.1, `${turned}`); assert.deepEqual(standAt(3, 3, 100, 100, 0.001), standAt(3, 3, 100, 100, S.LEAST));
  assert.ok(S.TO[0] > 300 && S.TO[1] <= HILL.TO[0] + 50, 'by there each is under a pixel, and the look is saved'); assert.notDeepEqual(standAt(22, 22, 0, 300, 0.2), standAt(66, 22, 0, 300, 0.2), 'no two squares alike');
  assert.equal(HILL_MAP.split('textureLod(detailMap').length, 2); assert.match(HILL_MAP, /if \(upK > 0\.0\)/); assert.match(HILL_MAP, /if \(flat_ \* hillK > 0\.0\)/, 'and the lying growth is not looked at there'); assert.ok(HILL_MAP.indexOf('dFdx(vWorldP.xz)') < HILL_MAP.indexOf('  if ('), 'the pixel\'s size is taken outside of any branch');
});
