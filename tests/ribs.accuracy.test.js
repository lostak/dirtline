// The mountains across the valley: a sheet of ribs and gullies (src/ribs-paint.js) and how it is laid on (src/farslope.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { RIBSHEET, carve, paintRibs } from '../src/ribs-paint.js';
import { RIBS, RIBS_MAP } from '../src/farslope.js';
import { HILL } from '../src/hillside.js';

const n = RIBSHEET.N, px = paintRibs(), { h, w } = carve(), at = (x, y) => ((y + n) % n) * n + (x + n) % n;
const mean = (f) => { let s = 0; for (let i = 0; i < n * n; i++) s += f(i); return s / (n * n); };

test('the photo keeps its brightness: the light\'s mean is a half, and little of it is clipped', () => {
  assert.ok(Math.abs(mean((i) => px[i * 4]) - 127.5) < 3, `${mean((i) => px[i * 4])}`); assert.ok(mean((i) => (px[i * 4] === 0 || px[i * 4] === 255 ? 1 : 0)) < 0.03);
  assert.ok(Math.sqrt(mean((i) => (px[i * 4] / 255 - 0.5) ** 2)) > 0.08, 'and there is something to see');
});

test('water runs down and gathers: streams lie deeper than the ground beside them, and there are few big ones', () => {
  let deeper = 0, all = 0, big = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = at(x, y); if (w[i] < 60) continue; big++; all++; if (h[i] < (h[at(x - 5, y)] + h[at(x + 5, y)]) / 2) deeper++; }
  assert.ok(big > n * 3 && big < n * n * 0.1, `${big}`); assert.ok(deeper / all > 0.9, `${(deeper / all).toFixed(2)}`);
  // green is that hollow: more of it in the streams than elsewhere
  let g = 0; for (let i = 0; i < n * n; i++) if (w[i] >= 60) g += px[i * 4 + 1] / big; assert.ok(g > mean((i) => px[i * 4 + 1]) + 25, `${g}`);
});

test('gullies run down the sheet, not across it, and it tiles without a seam', () => {
  const d = (dx, dy) => mean((i) => Math.abs(px[i * 4 + 1] - px[at(i % n + dx, Math.floor(i / n) + dy) * 4 + 1])); assert.ok(d(3, 0) > d(0, 3) * 1.5, `${d(3, 0)} ${d(0, 3)}`);
  const row = (y) => { let s = 0; for (let x = 0; x < n; x++) s += Math.abs(px[at(x, y) * 4 + 1] - px[at(x, y + 1) * 4 + 1]) / n; return s; }, col = (x) => { let s = 0; for (let y = 0; y < n; y++) s += Math.abs(px[at(x, y) * 4 + 1] - px[at(x + 1, y) * 4 + 1]) / n; return s; };
  const usual = (f) => { let s = 0; for (let k = 0; k < n - 1; k++) s += f(k) / (n - 1); return s; }; assert.ok(row(n - 1) < usual(row) * 1.6, 'foot to top'); assert.ok(col(n - 1) < usual(col) * 1.6, 'side to side');
});

test('laid on: from where the hillside growth goes, on steep open land, downhill the way the land falls', () => {
  assert.ok(RIBS.FROM[0] < HILL.TO[0] && RIBS.FROM[1] <= HILL.TO[1], 'one takes over from the other'); assert.ok(RIBS.STEEP[0] > 0.08, 'none on a valley floor');
  const [, rx, ry, rz] = RIBS_MAP.match(/vWorldP \* vec3\(([-\d.]+), ([-\d.]+), ([-\d.]+)\)/).map(Number); assert.ok(Math.abs(1 / rx - RIBSHEET.WIDE) < 2 && rx === rz); assert.ok(ry < 0, 'lower land, further down the sheet'); assert.ok(Math.abs(-1 / ry - RIBSHEET.HIGH * RIBS.LEAN) < 2);
  assert.equal(RIBS_MAP.match(/texture2D\(/g).length, 2); assert.match(RIBS_MAP, /if \(east < 1\.0\)[^\n]*\n\s*if \(east > 0\.0\)/);   // one look, two along the seam
  assert.ok(!/undefined|NaN/.test(RIBS_MAP)); assert.equal((RIBS_MAP.match(/\{/g) || []).length, (RIBS_MAP.match(/\}/g) || []).length);
});
