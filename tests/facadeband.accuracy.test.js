// The frames painted round windows on plaster (src/facade-band.js): where they lie, who has them, and that the shader has the same numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BAND, bandAt, trimOf, BAND_GLSL } from '../src/facade-band.js';
import { BAY, COAT, paintBays } from '../src/facade-paint.js';
import { OPENINGS } from '../src/reveal.js';
import { PLACES, houseStyle } from '../src/house-style.js';
import { mesh, piece } from '../src/buildings.js';

const KINDS = [BAY.SHUTTERS, BAY.CASEMENT, BAY.FRENCH, BAY.PAIR, BAY.PICTURE, BAY.SASH, BAY.SMALL, BAY.DOOR, BAY.PLANK, BAY.PANEL, BAY.GLAZED], wide = (k) => OPENINGS[k][2];

test('a frame begins where the woodwork ends, as wide all round, and there is nothing of it further out', () => {
  for (const k of KINDS) for (const style of [BAND.PALE, BAND.MARGIN]) {
    const t = trimOf(k), at = (x, y, over = true) => bandAt(x, y, over, wide(k), k, style);
    assert.deepEqual(at(t + BAND.W / 2, -0.3), [1, 0]); assert.deepEqual(at(-0.2, t + BAND.W / 2), [1, 0]); assert.equal(at(t + BAND.W + 0.01, -0.3)[0], 0); assert.equal(at(-0.2, t + BAND.W + 0.01)[0], 0); assert.equal(at(t + 0.05, t + 0.05)[0], 1, 'round the corner too');
    assert.equal(at(-0.2, t + BAND.W / 2, false)[0], k >= BAY.DOOR ? 0 : 1, 'under a window, not under a door');
  }
});

test('the painted woodwork stays inside that: no frame shows through a gap beside a window', () => {
  const N = 128, px = paintBays(N), dot = (l, x, y) => { const i = Math.floor((x / BAY.W + 0.5) * N), j = Math.floor(y / BAY.H * N); return px[(l * N * N + j * N + i) * 4 + 3] / 255; };
  for (const k of KINDS) { const [mx, my, hw, hh] = OPENINGS[k], t = trimOf(k), s = 1; if (t) assert.ok(dot(k, mx + s * (hw + t - 0.03), my) > 0.6, `${k}: its frame reaches ${t} m out`); assert.ok(dot(k, mx + s * (hw + t + BAND.W / 2 + 0.03), my + hh * 0.5) < (k === BAY.SHUTTERS ? 2 : 0.3), `${k}: there is wall beside it`); }
});

test('the painted one of the Alps: ears at its head, a coloured line in it and a gable over it, inside its own storey; none over a stairwell', () => {
  const S = BAND.PAINTED;
  for (const k of KINDS.filter((q) => q !== BAY.PANEL && q !== BAY.SASH)) {
    const t = trimOf(k), w = wide(k), at = (x, y, over = true) => bandAt(x, y, over, w, k, S);
    assert.equal(at(t + BAND.W + BAND.EAR / 2, t - 0.05)[0], 1, 'an ear'); assert.equal(at(t + BAND.W + BAND.EAR / 2, t - BAND.EARS - 0.05)[0], 0); assert.equal(at(t + BAND.W + BAND.EAR / 2, t - 0.05, false)[0], 0, 'none at its foot'); assert.equal(at(t + (BAND.LINE[0] + BAND.LINE[1]) / 2, -0.3)[1], 1); assert.equal(at(t + 0.02, -0.3)[1], 0);
    let top = 0; for (let y = 0; y < 0.8; y += 0.005) if (at(-w, y)[0] > 0) top = y; assert.ok(Math.abs(top - (k === BAY.SMALL ? t + BAND.W : t + BAND.W + BAND.GABLE)) < 0.011, `${k}: ${top}`); assert.ok(OPENINGS[k][1] + OPENINGS[k][3] + top < BAY.H, `${k} reaches the next storey`);
    if (k !== BAY.SMALL) { let last = 1e9; for (let x = -w; x < t + BAND.W + BAND.EAR; x += 0.05) { let y = 0; for (let v = 0; v < 0.8; v += 0.005) if (at(x, v)[0] > 0) y = v; assert.ok(y <= last + 1e-9, 'highest over the middle'); last = y; } }
  }
});

test('whose houses have them: most of the Alps and the Riviera, dark margins only in the Highlands, none in timber country, none on a shed', () => {
  const share = (name) => { const p = PLACES.find((q) => q.name === name), n = {}; for (let id = 1; id < 1500; id++) { const s = houseStyle(p, id * 7919, 120, 6); n[s.band] = (n[s.band] || 0) + 1 / 1499; } return n; };
  const A = share('alps'), R = share('riviera'), H = share('highlands'); assert.ok(1 - A[0] > 0.7 && A[BAND.PAINTED] > A[BAND.PALE] && !A[BAND.MARGIN], JSON.stringify(A)); assert.ok(1 - R[0] > 0.65 && !R[BAND.PAINTED]); assert.ok(H[BAND.MARGIN] > 0.3 && !H[BAND.PAINTED], JSON.stringify(H));
  for (const n of ['desert', 'south', 'east', 'west']) assert.deepEqual(Object.keys(share(n)), ['0'], n); assert.equal(houseStyle(PLACES[1], 5, 20, 3).band, 0, 'a shed');
});

test('only a plastered wall carries it, and its coat is still read from the same number', () => {
  const S = houseStyle(PLACES[1], 7, 120, 6), go = (coat, storeys) => { const M = mesh(); piece(M, { ...S, band: 2 }, [[0, 0, 0], [1, 0, 0], [1, 1, 0]], [[0, 0], [1, 0], [1, 1]], { colour: '#ffffff', coat, storeys, n: 1 }); return M.sty[0]; };
  assert.equal(go(COAT.PLASTER, 2), COAT.PLASTER + 64); assert.equal(go(COAT.PLASTER, 0), COAT.PLASTER, 'a roof or a chimney'); for (const c of [COAT.BOARDS, COAT.STONE, COAT.BRICK]) assert.equal(go(c, 2), c); assert.ok(COAT.COUNT <= 32 && 3 * 32 + COAT.COUNT < 256);
});

test('the shader has the same numbers; under a landing window there is wall, not the head of the door below', () => {
  for (const v of [BAND.W, BAND.EAR, BAND.EARS, ...BAND.LINE, BAND.GABLE, BAND.W + BAND.EAR]) assert.ok(BAND_GLSL.includes(v.toFixed(3)), String(v));
  const src = readFileSync(new URL('../src/buildings.js', import.meta.url), 'utf8'); assert.ok(src.includes('cell.y < on - 0.5) role =') && src.includes('* (1.0 - step(0.5, on))'));
});
